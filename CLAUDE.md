# Meu Dindin

App de finanças pessoais (gastos, receitas, cartões, compras de terceiros, imóveis, compromissos). Interface e textos em português (pt-BR).

## Stack

- React 19 + TypeScript 5.8, build com Vite 6
- React Router 7 (`HashRouter`), TanStack Query 5, Recharts
- Supabase (autenticação e banco Postgres); não há backend próprio
- Tailwind via CDN, configurado inline em `index.html` (sem PostCSS nem `tailwind.config.js`)
- jsPDF, jspdf-autotable e SheetJS via CDN, acessados por `window.*`
- Deploy na Vercel (`vercel.json`)

## Comandos

Node 20 ou superior, com npm.

```bash
npm ci              # instala conforme o lockfile
npm run dev         # servidor local em http://localhost:3000
npm run typecheck   # checagem de tipos
npm run build       # build de produção em dist/
npm run preview     # serve o build
```

Não há testes automatizados nem linter. Para validar uma mudança: `npm run typecheck && npm run build` e conferir no navegador.

## Estrutura

```
index.html      Tailwind (config e CSS global) e scripts de CDN
index.tsx       entrada React e QueryClient
App.tsx         rotas, sidebar (desktop), bottom nav (mobile), MenuContext
components/     telas e modais, um arquivo por componente
contexts/       AuthContext (sessão Supabase), ToastContext
hooks/          acesso a dados: transações, cartões, perfil, carteira, notificações
lib/            supabaseClient.ts
public/         ícones, manifest, mascote
*.sql           migrações avulsas, aplicadas à mão no SQL Editor do Supabase
check_*, insert_*, restore_*, query_*   scripts pontuais de diagnóstico e correção
```

O alias `@/` aponta para a raiz do projeto.

## Módulo Apostinha (bolão)

- Painel em `/#/apostinha` (logado); página pública em `/#/apostinha/<token>` (sem login).
- Arquivos: `components/Apostinha*.tsx`, `hooks/useApostinha.ts`, `lib/apostinha.ts`, `lib/apostinhaPdf.ts`.
- Banco: `create_apostinha_tables.sql` (tabelas `apostinha_*`, RLS e funções). Precisa ser executado no SQL Editor do Supabase.
- Visitantes não acessam tabelas: só as funções `apostinha_publica` e `apostinha_enviar`.
- As regras (6 dezenas distintas de 01 a 60, mínimo de 5 apostas, máximo de 500 por envio) existem no frontend (`lib/apostinha.ts`) e no SQL. Alterar nos dois.

## Módulo Aulões

- Painel em `/#/auloes` e gerenciamento em `/#/auloes/<id>` (logado). Páginas públicas, sem login: inscrição em `/#/auloes/inscricao/<token>` e acompanhamento (só números) em `/#/auloes/participantes/<token>`.
- Arquivos: `components/Aulao*.tsx`, `components/Auloes*.tsx`, `components/Seletor.tsx` (lista suspensa compartilhada com a Apostinha), `hooks/useAuloes.ts`, `lib/auloes.ts`, `lib/auloesPdf.ts`.
- Banco: `create_auloes_tables.sql` (tabelas `auloes` e `auloes_inscricoes`, RLS, gatilhos de vagas e funções). Precisa ser executado no SQL Editor do Supabase.
- Visitantes não acessam tabelas: só as funções `aulao_publico`, `aulao_inscrever` e `aulao_acompanhamento`. A chave Pix só é devolvida depois da inscrição; o link da transmissão nunca é público.
- Prazos: `prazo_inscricao` fecha a inscrição pública; `prazo_pagamento` cancela automaticamente inscrições pendentes (`auloes_cancelar_vencidas`, chamada pelas páginas públicas e pelo painel; sem agendador). Cadastro manual e inscrição reativada pelo organizador ficam isentos; aulão gratuito nunca cancela. Prazos valem até 23:59 no horário de Brasília.
- As vagas por modalidade são garantidas por gatilho no banco (nunca passam do limite, nem em cadastro manual ou reativação). Alterar regras de vaga no SQL e conferir `lib/auloes.ts`.

## Variáveis de ambiente

Definidas em `.env` (ignorado pelo Git). Modelo em `.env.example`.

| Variável | Obrigatória | Uso |
|---|---|---|
| `VITE_SUPABASE_URL` | sim | URL do projeto Supabase |
| `VITE_SUPABASE_ANON_KEY` | sim | chave anônima do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | não | apenas `query_ghost_txs.js`; nunca usar no frontend |

Sem as duas obrigatórias o app lança erro ao carregar.

## Banco de dados

Tabelas usadas: `categories`, `commitments`, `credit_cards`, `giro_contas`, `profiles`, `properties`, `property_payments`, `third_party_purchases`, `transactions`.

Os arquivos `.sql` do repositório cobrem só parte do esquema (criação de `commitments` e `giro_contas`, e alguns ajustes). Eles não bastam para recriar o banco do zero.

## Cuidados

- O `.env` local aponta para um banco Supabase real. Ações feitas no app local alteram esses dados.
- Os scripts `insert_avulsas.*`, `restore_compras.ts` e `check_schema.ts` **inserem registros** no banco. Não executar para testar.
- Não colocar chaves secretas no frontend: tudo que o app usa vai para o navegador.
- `vercel.json` define um Content-Security-Policy. Um novo domínio externo (script, API, fonte) precisa ser liberado ali.
- Os scripts de CDN em `index.html` têm `integrity`. Ao mudar a versão, recalcular o hash, senão o navegador bloqueia o script.
- O dev server escuta só em `localhost`. Para testar pelo celular: `npm run dev -- --host`.
- Várias atualizações e exclusões filtram só por `id`; o isolamento entre usuários depende do Row Level Security. `verificar_seguranca.sql` lista as regras ativas.
