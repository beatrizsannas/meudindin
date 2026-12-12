// Regras, tipos e formatação do módulo Aulões.
// As mesmas regras são validadas no banco (create_auloes_tables.sql).
export { moeda, novoId, hoje } from './apostinha';

export type Modalidade = 'presencial' | 'online' | 'hibrido';
export type ModalidadeInscricao = 'presencial' | 'online';
export type StatusAulao = 'rascunho' | 'ativo' | 'encerrado';
export type StatusPagamento = 'pago' | 'pendente';

export const ROTULO_MODALIDADE: Record<Modalidade, string> = {
  presencial: 'Presencial',
  online: 'Online',
  hibrido: 'Presencial e Online',
};
export const ROTULO_INSCRICAO: Record<ModalidadeInscricao, string> = { presencial: 'Presencial', online: 'Online' };

export interface Aulao {
  id: string;
  user_id: string;
  titulo: string;
  descricao: string;
  disciplinas: string[];
  data: string;
  hora_inicio: string;
  hora_fim: string;
  modalidade: Modalidade;
  vagas_presencial: number | null;
  vagas_online: number | null;
  endereco: string | null;
  link_transmissao: string | null;
  valor: number;
  chave_pix: string | null;
  titular_pix: string | null;
  status: StatusAulao;
  inscricoes_abertas: boolean;
  prazo_inscricao: string | null;
  prazo_pagamento: string | null;
  token_inscricao: string;
  token_acompanhamento: string;
  criado_em: string;
}

export interface Inscricao {
  id: string;
  aulao_id: string;
  nome: string;
  telefone: string;
  modalidade: ModalidadeInscricao;
  valor: number;
  status_pagamento: StatusPagamento;
  data_pagamento: string | null;
  status: 'ativa' | 'cancelada';
  protocolo: string;
  origem: 'publico' | 'manual';
  cancelada_por_prazo: boolean;
  isento_prazo: boolean;
  criado_em: string;
}

/** Vagas de uma modalidade. `vagas` nulo = sem limite. */
export interface Ocupacao { vagas: number | null; ocupadas: number }

export const temPresencial = (m: Modalidade) => m !== 'online';
export const temOnline = (m: Modalidade) => m !== 'presencial';

export const hora = (h: string) => h.slice(0, 5);
export const dataLonga = (iso: string) => {
  const t = new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
export const dataCurta = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR');
export const horario = (a: { hora_inicio: string; hora_fim: string }) => `${hora(a.hora_inicio)} às ${hora(a.hora_fim)}`;

export const soDigitos = (v: string) => v.replace(/\D/g, '');

export const telefoneValido = (v: string) => /^\d{10,11}$/.test(soDigitos(v));

/** (81) 99999-9999 enquanto a pessoa digita. */
export const mascaraTelefone = (v: string) => {
  const d = soDigitos(v).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

export const nomeValido = (v: string) => v.trim().length >= 2 && v.trim().length <= 80;

export const restantes = (o: Ocupacao | null | undefined): number | null =>
  !o || o.vagas === null ? null : Math.max(o.vagas - o.ocupadas, 0);
export const esgotada = (o: Ocupacao | null | undefined) => restantes(o) === 0;

export const textoVagas = (o: Ocupacao | null | undefined) => {
  const r = restantes(o);
  if (r === null) return 'Vagas ilimitadas';
  if (r === 0) return 'Vagas esgotadas';
  return `${r} ${r === 1 ? 'vaga disponível' : 'vagas disponíveis'}`;
};

export const linkInscricao = (token: string) =>
  `${window.location.origin}${window.location.pathname}#/auloes/inscricao/${token}`;
export const linkAcompanhamento = (token: string) =>
  `${window.location.origin}${window.location.pathname}#/auloes/participantes/${token}`;

export const ativas = (lista: Inscricao[]) => lista.filter(i => i.status === 'ativa');

export const ocupacaoDe = (a: Aulao, lista: Inscricao[], m: ModalidadeInscricao): Ocupacao => ({
  vagas: m === 'presencial' ? a.vagas_presencial : a.vagas_online,
  ocupadas: ativas(lista).filter(i => i.modalidade === m).length,
});

/** Vagas livres somadas; `null` quando alguma modalidade é ilimitada. */
export const vagasLivres = (a: Aulao, lista: Inscricao[]): number | null => {
  let total = 0;
  for (const m of ['presencial', 'online'] as const) {
    if (m === 'presencial' && !temPresencial(a.modalidade)) continue;
    if (m === 'online' && !temOnline(a.modalidade)) continue;
    const r = restantes(ocupacaoDe(a, lista, m));
    if (r === null) return null;
    total += r;
  }
  return total;
};

export type SituacaoAulao = 'rascunho' | 'ativo' | 'lotado' | 'encerrado';
export const situacao = (a: Aulao, lista: Inscricao[]): SituacaoAulao => {
  if (a.status !== 'ativo') return a.status;
  return vagasLivres(a, lista) === 0 ? 'lotado' : 'ativo';
};
export const ROTULO_SITUACAO: Record<SituacaoAulao, string> = {
  rascunho: 'Rascunho', ativo: 'Ativo', lotado: 'Lotado', encerrado: 'Encerrado',
};

export const resumoFinanceiro = (lista: Inscricao[]) => {
  const a = ativas(lista);
  const pagos = a.filter(i => i.status_pagamento === 'pago');
  const pendentes = a.filter(i => i.status_pagamento !== 'pago');
  const soma = (l: Inscricao[]) => l.reduce((s, i) => s + Number(i.valor), 0);
  return {
    inscritos: a.length,
    presenciais: a.filter(i => i.modalidade === 'presencial').length,
    online: a.filter(i => i.modalidade === 'online').length,
    pagos, pendentes,
    esperado: soma(a), recebido: soma(pagos), pendente: soma(pendentes),
  };
};

/** Valor em centavos -> número em reais. */
export const centavosParaReais = (c: number) => c / 100;
