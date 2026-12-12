import React, { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAuloes, useAuloesAcoes, useTodasInscricoes } from '../hooks/useAuloes';
import {
  Inscricao, ModalidadeInscricao, ROTULO_MODALIDADE, dataCurta, ROTULO_INSCRICAO, StatusPagamento, ativas, dataLonga, horario,
  linkAcompanhamento, linkInscricao, mascaraTelefone, moeda, ocupacaoDe, resumoFinanceiro, restantes, situacao, temOnline, temPresencial,
} from '../lib/auloes';
import { FiltroRelatorio, pdfFinanceiro, pdfParticipantes } from '../lib/auloesPdf';
import AulaoForm from './AulaoForm';
import { DetalhesInscricao, FormInscricao } from './AulaoParticipante';
import ApostinhaModal from './ApostinhaModal';
import ConfirmModal from './ConfirmModal';
import Seletor from './Seletor';
import { Icone, LinkCompartilhavel, SeloPagamento, SeloSituacao, botaoPrincipal, botaoSecundario, campoBusca, cartao } from './AuloesUi';

const COR_PAGAMENTO = { pago: '#15803d', pendente: '#dc2626' };
const COR_MODALIDADE = { presencial: '#1b6d2f', online: '#2563eb' };

const Segmentos = <T extends string>({ rotulo, valor, opcoes, onChange }: { rotulo: string; valor: T; opcoes: [T, string][]; onChange: (v: T) => void }) => (
  <div role="group" aria-label={rotulo} className="flex flex-wrap gap-1">
    {opcoes.map(([v, r]) => (
      <button key={v} type="button" aria-pressed={valor === v} onClick={() => onChange(v)}
        className={`h-10 px-3 rounded-xl text-sm font-bold ${valor === v ? 'bg-primary-dark text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200'}`}>{r}</button>
    ))}
  </div>
);

const AulaoGerenciar: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { session } = useAuth();
  const { showToast } = useToast();
  const userId = session?.user.id;

  const consulta = useAuloes(userId);
  const todas = useTodasInscricoes(userId);
  const acoes = useAuloesAcoes(userId);

  const [busca, setBusca] = useState('');
  const [fMod, setFMod] = useState<'todas' | ModalidadeInscricao>('todas');
  const [fPag, setFPag] = useState<'todos' | StatusPagamento>('todos');
  const [mostrarCanceladas, setMostrarCanceladas] = useState(false);
  const [verId, setVerId] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [editarAulao, setEditarAulao] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [relatorio, setRelatorio] = useState<FiltroRelatorio>({ modalidade: 'todas', pagamento: 'todos' });
  const [cancelar, setCancelar] = useState<Inscricao | null>(null);

  const aulao = consulta.data?.find(a => a.id === id);
  const lista = useMemo(() => (todas.data ?? []).filter(i => i.aulao_id === id), [todas.data, id]);
  const resumo = resumoFinanceiro(lista);

  const executar = async (acao: Promise<unknown>, sucesso: string) => {
    try {
      await acao;
      showToast(sucesso, 'success');
      return true;
    } catch (e: any) {
      showToast('Não foi possível concluir: ' + e.message, 'error');
      return false;
    }
  };

  const voltar = () => navigate('/auloes');
  const cabecalho = (titulo: string) => (
    <header className="sticky top-0 z-10 bg-background-light/90 dark:bg-background-dark/90 backdrop-blur-md px-4 md:px-8 py-4 flex items-center gap-3">
      <button type="button" onClick={voltar} aria-label="Voltar para Aulões" className="size-10 flex items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10">
        <span aria-hidden="true" className="material-symbols-outlined">arrow_back</span>
      </button>
      <h1 className="text-xl font-bold min-w-0 break-words">{titulo}</h1>
    </header>
  );

  if (consulta.isLoading || todas.isLoading) {
    return <div className="min-h-full bg-background-light dark:bg-background-dark text-gray-900 dark:text-white">{cabecalho('Aulão')}<p role="status" className="text-center py-12">Carregando...</p></div>;
  }
  if (!aulao) {
    return (
      <div className="min-h-full bg-background-light dark:bg-background-dark text-gray-900 dark:text-white">
        {cabecalho('Aulão')}
        <div className={`${cartao} max-w-md mx-auto mt-6 text-center flex flex-col gap-3`}>
          <p className="font-bold">Aulão não encontrado.</p>
          <button type="button" onClick={voltar} className={botaoPrincipal}>Ver meus aulões</button>
        </div>
      </div>
    );
  }

  const sit = situacao(aulao, lista);
  const modalidades = ([['presencial', temPresencial(aulao.modalidade)], ['online', temOnline(aulao.modalidade)]] as const).filter(([, ok]) => ok).map(([m]) => m);
  const ocupacoes = modalidades.map(m => ({ m, o: ocupacaoDe(aulao, lista, m) }));

  const texto = busca.trim().toLowerCase();
  const visiveis = lista.filter(i =>
    (mostrarCanceladas ? true : i.status === 'ativa') &&
    (fMod === 'todas' || i.modalidade === fMod) &&
    (fPag === 'todos' || i.status_pagamento === fPag) &&
    (!texto || i.nome.toLowerCase().includes(texto) || i.telefone.includes(texto.replace(/\D/g, '') || '§')));

  const pctPago = resumo.inscritos ? Math.round((resumo.pagos.length / resumo.inscritos) * 100) : 0;
  const fatiasPag = [
    { chave: 'pago' as const, nome: 'Pagaram', n: resumo.pagos.length, pct: pctPago },
    { chave: 'pendente' as const, nome: 'Pendentes', n: resumo.pendentes.length, pct: resumo.inscritos ? 100 - pctPago : 0 },
  ];
  const fatiasMod = ocupacoes.map(({ m, o }) => ({ chave: m, nome: ROTULO_INSCRICAO[m], n: o.ocupadas, vagas: o.vagas }));

  const alternarPagamento = (i: Inscricao) => {
    const status: StatusPagamento = i.status_pagamento === 'pago' ? 'pendente' : 'pago';
    executar(acoes.alterarPagamento.mutateAsync({ id: i.id, status }), `${i.nome}: pagamento ${status}.`);
  };
  const reativar = (i: Inscricao) => executar(acoes.alterarSituacao.mutateAsync({ id: i.id, status: 'ativa' }), `Inscrição de ${i.nome} reativada.`);

  const emDetalhe = lista.find(i => i.id === verId);
  const emEdicao = lista.find(i => i.id === editando) ?? null;
  const toast = (t: string, tipo: 'success' | 'warning') => showToast(t, tipo);

  const exportar = (gerar: () => void) => {
    try {
      gerar();
      setExportando(false);
      showToast('PDF gerado com sucesso!', 'success');
    } catch (e: any) {
      setExportando(false);
      showToast('Erro ao gerar PDF: ' + e.message, 'error');
    }
  };

  const botaoStatus = (i: Inscricao) => i.status === 'ativa' ? (
    <button type="button" onClick={() => alternarPagamento(i)} disabled={acoes.alterarPagamento.isPending}
      aria-label={`${i.nome}: ${i.status_pagamento}. Marcar como ${i.status_pagamento === 'pago' ? 'pendente' : 'pago'}`} title="Clique para alterar"
      className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50">
      <SeloPagamento status={i.status_pagamento} />
    </button>
  ) : <span className="rounded-full px-2.5 py-1 text-xs font-bold bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100">{i.cancelada_por_prazo ? 'Cancelada (prazo)' : 'Cancelada'}</span>;

  const botoesAcao = (i: Inscricao) => (
    <div className="flex gap-1 justify-end">
      {[
        { icone: 'visibility', rotulo: 'Visualizar', acao: () => setVerId(i.id) },
        { icone: 'edit', rotulo: 'Editar', acao: () => setEditando(i.id) },
        i.status === 'ativa'
          ? { icone: 'person_remove', rotulo: 'Cancelar inscrição de', acao: () => setCancelar(i), perigo: true }
          : { icone: 'restore', rotulo: 'Reativar inscrição de', acao: () => reativar(i) },
      ].map(b => (
        <button key={b.rotulo} type="button" onClick={b.acao} aria-label={`${b.rotulo} ${i.nome}`} title={b.rotulo.replace(/ de$/, '')}
          className={`size-9 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 ${(b as any).perigo ? 'text-red-700 dark:text-red-400' : 'text-gray-700 dark:text-gray-200'}`}>
          <Icone nome={b.icone} />
        </button>
      ))}
    </div>
  );

  const cardsFin = [
    { rotulo: 'Inscritos', valor: resumo.inscritos, icone: 'group' },
    { rotulo: 'Pagos', valor: resumo.pagos.length, icone: 'check_circle' },
    { rotulo: 'Pendentes', valor: resumo.pendentes.length, icone: 'schedule' },
    { rotulo: 'Valor esperado', valor: moeda(resumo.esperado), icone: 'payments' },
    { rotulo: 'Valor recebido', valor: moeda(resumo.recebido), icone: 'savings' },
    { rotulo: 'Valor pendente', valor: moeda(resumo.pendente), icone: 'hourglass_top' },
  ];

  return (
    <div className="min-h-full bg-background-light dark:bg-background-dark pb-28 md:pb-8 text-gray-900 dark:text-white">
      {cabecalho(aulao.titulo)}

      <div className="px-4 md:px-8 w-full max-w-5xl mx-auto flex flex-col gap-4">
        {/* Resumo */}
        <section aria-label="Dados do aulão" className={`${cartao} flex flex-col gap-3`}>
          <div className="flex flex-wrap items-center gap-2">
            <SeloSituacao situacao={sit} />
            {aulao.status === 'ativo' && !aulao.inscricoes_abertas && (
              <span className="rounded-full px-2.5 py-1 text-xs font-bold bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">Inscrições pausadas</span>
            )}
            <button type="button" onClick={() => setEditarAulao(true)} className={`${botaoSecundario} ml-auto`}><Icone nome="edit" />Editar aulão</button>
          </div>
          <p className="text-sm"><strong>{dataLonga(aulao.data)}</strong> · {horario(aulao)} · {ROTULO_MODALIDADE[aulao.modalidade]} · {aulao.valor > 0 ? moeda(aulao.valor) : 'Gratuito'}</p>
          {(aulao.prazo_inscricao || (aulao.prazo_pagamento && aulao.valor > 0)) && (
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {aulao.prazo_inscricao && <div><dt className="inline text-gray-600 dark:text-gray-300">Inscrições até: </dt><dd className="inline font-bold">{dataCurta(aulao.prazo_inscricao)}</dd></div>}
              {aulao.prazo_pagamento && aulao.valor > 0 && <div><dt className="inline text-gray-600 dark:text-gray-300">Pagamento até: </dt><dd className="inline font-bold">{dataCurta(aulao.prazo_pagamento)}</dd></div>}
            </dl>
          )}
          {aulao.descricao && <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-line">{aulao.descricao}</p>}
          <ul aria-label="Disciplinas" className="flex flex-wrap gap-1.5">
            {aulao.disciplinas.map(d => <li key={d} className="rounded-full bg-gray-100 dark:bg-gray-800 px-2.5 py-0.5 text-xs font-bold">{d}</li>)}
          </ul>
          {(aulao.endereco || aulao.link_transmissao) && (
            <dl className="text-sm grid gap-1">
              {aulao.endereco && <div><dt className="inline text-gray-600 dark:text-gray-300">Local: </dt><dd className="inline font-bold">{aulao.endereco}</dd></div>}
              {aulao.link_transmissao && <div><dt className="inline text-gray-600 dark:text-gray-300">Transmissão: </dt><dd className="inline font-bold break-all">{aulao.link_transmissao}</dd></div>}
            </dl>
          )}
          <div className="flex flex-wrap gap-3">
            {ocupacoes.map(({ m, o }) => {
              const r = restantes(o);
              return <p key={m} className="rounded-xl bg-gray-50 dark:bg-background-dark border border-gray-200 dark:border-white/10 px-3 py-2 text-sm"><strong>{ROTULO_INSCRICAO[m]}:</strong> {o.ocupadas}/{o.vagas ?? '∞'} vagas {r === 0 && <span className="font-bold text-amber-800 dark:text-amber-300">· esgotadas</span>}</p>;
            })}
          </div>
        </section>

        {/* Links */}
        <section aria-labelledby="links-titulo" className={`${cartao} flex flex-col gap-4`}>
          <h2 id="links-titulo" className="font-bold">Links do aulão</h2>
          {aulao.status === 'rascunho' && <p role="status" className="text-sm rounded-xl bg-blue-50 dark:bg-blue-900/20 p-3">Este aulão é um rascunho: os links só funcionam depois que você mudar o status para Ativo (em Editar aulão).</p>}
          <LinkCompartilhavel
            titulo="Link de inscrição"
            url={linkInscricao(aulao.token_inscricao)}
            mensagemWhatsapp={`Inscreva-se no aulão "${aulao.titulo}"!`}
            onToast={toast}
          />
          {aulao.status === 'ativo' && (
            <div>
              <button type="button" disabled={acoes.atualizarAulao.isPending}
                onClick={() => executar(acoes.atualizarAulao.mutateAsync({ id: aulao.id, mudancas: { inscricoes_abertas: !aulao.inscricoes_abertas } }), aulao.inscricoes_abertas ? 'Inscrições pausadas.' : 'Inscrições reabertas.')}
                className={botaoSecundario}>
                <Icone nome={aulao.inscricoes_abertas ? 'pause_circle' : 'play_circle'} />{aulao.inscricoes_abertas ? 'Pausar inscrições' : 'Reabrir inscrições'}
              </button>
            </div>
          )}
          <hr className="border-gray-200 dark:border-white/10" />
          <LinkCompartilhavel
            titulo="Link de acompanhamento de participantes"
            url={linkAcompanhamento(aulao.token_acompanhamento)}
            mensagemWhatsapp={`Veja quantas pessoas já confirmaram presença no aulão "${aulao.titulo}":`}
            aviso="Mostra só os números (sem nomes, telefones ou pagamentos). Continua no ar mesmo com as inscrições pausadas."
            onToast={toast}
          />
        </section>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setEditando('novo')} className={botaoPrincipal}><Icone nome="person_add" />Adicionar participante</button>
          <button type="button" onClick={() => setExportando(true)} className={`${botaoSecundario} !h-11`}><Icone nome="picture_as_pdf" />Exportar PDF</button>
        </div>

        {(todas.error as any) && <div role="alert" className={`${cartao} text-sm`}>Não foi possível carregar os participantes. <button type="button" className="underline font-bold" onClick={() => todas.refetch()}>Tentar novamente</button></div>}

        <dl className="grid grid-cols-2 md:grid-cols-6 gap-3">
          {cardsFin.map(i => (
            <div key={i.rotulo} className={cartao}>
              <dt className="flex items-center gap-1.5 text-xs font-bold text-gray-600 dark:text-gray-300"><Icone nome={i.icone} />{i.rotulo}</dt>
              <dd className="mt-1 text-xl font-extrabold break-words">{i.valor}</dd>
            </div>
          ))}
        </dl>

        {resumo.inscritos > 0 && (
          <div className="grid md:grid-cols-2 gap-4">
            <section aria-labelledby="graf-pag" className={cartao}>
              <h2 id="graf-pag" className="font-bold">Pagamentos</h2>
              <p className="text-xs text-gray-600 dark:text-gray-300">Toque em uma categoria para ver quem está nela.</p>
              <div className="mt-2 flex flex-col items-center gap-4">
                <div className="relative w-40 h-40 shrink-0" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart accessibilityLayer={false}>
                      <Pie data={fatiasPag.map(f => ({ name: f.nome, value: f.n }))} dataKey="value" innerRadius={50} outerRadius={75} isAnimationActive={false} rootTabIndex={-1}
                        onClick={(_: unknown, i: number) => setFPag(fPag === fatiasPag[i].chave ? 'todos' : fatiasPag[i].chave)} className="cursor-pointer">
                        {fatiasPag.map(f => <Cell key={f.chave} fill={COR_PAGAMENTO[f.chave]} opacity={fPag === 'todos' || fPag === f.chave ? 1 : 0.35} />)}
                      </Pie>
                      <Tooltip formatter={(v) => `${v} participante(s)`} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-extrabold">{pctPago}%</span>
                    <span className="text-xs text-gray-600 dark:text-gray-300">pagos</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 w-full">
                  {fatiasPag.map(f => (
                    <button key={f.chave} type="button" aria-pressed={fPag === f.chave} onClick={() => setFPag(fPag === f.chave ? 'todos' : f.chave)}
                      className={`flex items-center gap-3 rounded-xl border-2 p-3 text-left ${fPag === f.chave ? 'border-primary bg-primary/5' : 'border-gray-200 dark:border-white/10'}`}>
                      <span aria-hidden="true" className="size-3 rounded-full shrink-0" style={{ background: COR_PAGAMENTO[f.chave] }} />
                      <span className="text-sm font-bold">{f.nome}: {f.n} ({f.pct}%)</span>
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section aria-labelledby="graf-mod" className={cartao}>
              <h2 id="graf-mod" className="font-bold">Modalidades</h2>
              <p className="text-xs text-gray-600 dark:text-gray-300">Toque em uma modalidade para filtrar a lista.</p>
              <div className="mt-2 flex flex-col items-center gap-4">
                <div className="relative w-40 h-40 shrink-0" aria-hidden="true">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart accessibilityLayer={false}>
                      <Pie data={fatiasMod.map(f => ({ name: f.nome, value: f.n }))} dataKey="value" innerRadius={50} outerRadius={75} isAnimationActive={false} rootTabIndex={-1}
                        onClick={(_: unknown, i: number) => setFMod(fMod === fatiasMod[i].chave ? 'todas' : fatiasMod[i].chave)} className="cursor-pointer">
                        {fatiasMod.map(f => <Cell key={f.chave} fill={COR_MODALIDADE[f.chave]} opacity={fMod === 'todas' || fMod === f.chave ? 1 : 0.35} />)}
                      </Pie>
                      <Tooltip formatter={(v) => `${v} inscrito(s)`} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-extrabold">{resumo.inscritos}</span>
                    <span className="text-xs text-gray-600 dark:text-gray-300">inscritos</span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 w-full">
                  {fatiasMod.map(f => {
                    const livres = f.vagas === null ? null : Math.max(f.vagas - f.n, 0);
                    return (
                      <button key={f.chave} type="button" aria-pressed={fMod === f.chave} onClick={() => setFMod(fMod === f.chave ? 'todas' : f.chave)}
                        className={`flex items-center gap-3 rounded-xl border-2 p-3 text-left ${fMod === f.chave ? 'border-primary bg-primary/5' : 'border-gray-200 dark:border-white/10'}`}>
                        <span aria-hidden="true" className="size-3 rounded-full shrink-0" style={{ background: COR_MODALIDADE[f.chave] }} />
                        <span>
                          <span className="block text-sm font-bold">{f.nome}: {f.n} inscritos</span>
                          <span className="block text-xs text-gray-600 dark:text-gray-300">{f.vagas === null ? 'Vagas ilimitadas' : `${f.n} ocupadas · ${livres} disponíveis de ${f.vagas}`}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* Participantes */}
        <section aria-labelledby="lista-titulo" className={cartao}>
          <h2 id="lista-titulo" className="font-bold mb-3">Participantes</h2>
          {lista.length === 0 ? (
            <p className="text-sm text-gray-600 dark:text-gray-300 py-6 text-center">Nenhuma inscrição ainda. Compartilhe o link de inscrição ou adicione um participante manualmente.</p>
          ) : (
            <>
              <div className="flex flex-col gap-2 mb-3">
                <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Pesquisar por nome ou telefone" aria-label="Pesquisar participante" className={campoBusca} />
                <div className={`grid gap-2 ${modalidades.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                  {modalidades.length > 1 && (
                    <div className="flex flex-col gap-1 min-w-0">
                      <span className="text-xs font-bold text-gray-600 dark:text-gray-300">Modalidade</span>
                      <Seletor variante="filtro" rotulo="Filtrar por modalidade" valor={fMod} onChange={v => setFMod(v as typeof fMod)}
                        opcoes={[{ valor: 'todas', rotulo: 'Todas' }, { valor: 'presencial', rotulo: 'Presencial' }, { valor: 'online', rotulo: 'Online' }]} />
                    </div>
                  )}
                  <div className="flex flex-col gap-1 min-w-0">
                    <span className="text-xs font-bold text-gray-600 dark:text-gray-300">Pagamento</span>
                    <Seletor variante="filtro" rotulo="Filtrar por pagamento" valor={fPag} onChange={v => setFPag(v as typeof fPag)}
                      opcoes={[{ valor: 'todos', rotulo: 'Todos' }, { valor: 'pago', rotulo: 'Pagos' }, { valor: 'pendente', rotulo: 'Pendentes' }]} />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={mostrarCanceladas} onChange={e => setMostrarCanceladas(e.target.checked)} className="size-4 rounded" />Mostrar inscrições canceladas</label>
              </div>
              {visiveis.length === 0 ? (
                <p role="status" className="text-sm text-gray-600 dark:text-gray-300 py-6 text-center">Nenhum participante encontrado.</p>
              ) : (
                <>
                  <ul className="md:hidden flex flex-col divide-y divide-gray-200 dark:divide-white/10">
                    {visiveis.map(i => (
                      <li key={i.id} className={`py-3 flex flex-col gap-2 ${i.status === 'cancelada' ? 'opacity-70' : ''}`}>
                        <div className="flex items-start justify-between gap-2">
                          <button type="button" onClick={() => setVerId(i.id)} className="text-left min-w-0">
                            <span className="block font-bold break-words">{i.nome}</span>
                            <span className="block text-xs text-gray-600 dark:text-gray-300">{mascaraTelefone(i.telefone)} · {ROTULO_INSCRICAO[i.modalidade]} · {moeda(i.valor)}</span>
                          </button>
                          {botaoStatus(i)}
                        </div>
                        {botoesAcao(i)}
                      </li>
                    ))}
                  </ul>
                  <table className="hidden md:table w-full text-sm">
                    <thead>
                      <tr className="text-left text-xs text-gray-600 dark:text-gray-300 border-b border-gray-200 dark:border-white/10">
                        <th scope="col" className="py-2">Participante</th>
                        <th scope="col" className="py-2">Telefone</th>
                        <th scope="col" className="py-2">Modalidade</th>
                        <th scope="col" className="py-2 text-right">Valor</th>
                        <th scope="col" className="py-2 pl-6">Pagamento</th>
                        <th scope="col" className="py-2 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visiveis.map(i => (
                        <tr key={i.id} className={`border-b border-gray-100 dark:border-white/5 ${i.status === 'cancelada' ? 'opacity-70' : ''}`}>
                          <td className="py-2"><button type="button" onClick={() => setVerId(i.id)} className="font-bold text-left hover:underline">{i.nome}</button></td>
                          <td className="py-2 tabular-nums">{mascaraTelefone(i.telefone)}</td>
                          <td className="py-2">{ROTULO_INSCRICAO[i.modalidade]}</td>
                          <td className="py-2 text-right tabular-nums">{moeda(i.valor)}</td>
                          <td className="py-2 pl-6">{botaoStatus(i)}</td>
                          <td className="py-2">{botoesAcao(i)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </>
          )}
        </section>
      </div>

      {emDetalhe && (
        <DetalhesInscricao
          inscricao={emDetalhe}
          onClose={() => setVerId(null)}
          onEditar={() => { setVerId(null); setEditando(emDetalhe.id); }}
          onAlternarPagamento={() => alternarPagamento(emDetalhe)}
          onAlternarSituacao={() => emDetalhe.status === 'ativa' ? (setVerId(null), setCancelar(emDetalhe)) : reativar(emDetalhe)}
          ocupado={acoes.alterarPagamento.isPending || acoes.alterarSituacao.isPending}
        />
      )}

      {(editando === 'novo' || emEdicao) && (
        <FormInscricao
          aulao={aulao}
          inscricao={emEdicao}
          onClose={() => setEditando(null)}
          onSalvar={async d => {
            await acoes.salvarInscricao.mutateAsync({ aulaoId: aulao.id, d });
            setEditando(null);
            showToast('Participante salvo!', 'success');
          }}
        />
      )}

      {editarAulao && (
        <AulaoForm
          aulao={aulao}
          onClose={() => setEditarAulao(false)}
          onSalvar={async dados => {
            await acoes.salvarAulao.mutateAsync({ id: aulao.id, dados });
            setEditarAulao(false);
            showToast('Aulão atualizado!', 'success');
          }}
        />
      )}

      {exportando && (
        <ApostinhaModal titulo="Exportar PDF" onClose={() => setExportando(false)}>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <h3 className="font-bold">Relatório de participantes</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300">Nomes, telefones e pagamento. Filtre antes de exportar:</p>
              {modalidades.length > 1 && <Segmentos rotulo="Modalidade do relatório" valor={relatorio.modalidade} onChange={v => setRelatorio(r => ({ ...r, modalidade: v }))} opcoes={[['todas', 'Todas'], ['presencial', 'Presencial'], ['online', 'Online']]} />}
              <Segmentos rotulo="Pagamento do relatório" valor={relatorio.pagamento} onChange={v => setRelatorio(r => ({ ...r, pagamento: v }))} opcoes={[['todos', 'Todos'], ['pago', 'Pagos'], ['pendente', 'Pendentes']]} />
              <button type="button" onClick={() => exportar(() => pdfParticipantes(aulao, lista, relatorio))} className={botaoPrincipal}><Icone nome="groups" />Gerar relatório de participantes</button>
            </div>
            <hr className="border-gray-200 dark:border-white/10" />
            <div className="flex flex-col gap-2">
              <h3 className="font-bold">Relatório financeiro</h3>
              <p className="text-sm text-gray-600 dark:text-gray-300">Totais esperado, recebido e pendente, com a lista de quem pagou e quem deve.</p>
              <button type="button" onClick={() => exportar(() => pdfFinanceiro(aulao, lista))} className={botaoPrincipal}><Icone nome="payments" />Gerar relatório financeiro</button>
            </div>
          </div>
        </ApostinhaModal>
      )}

      <ConfirmModal
        isOpen={!!cancelar}
        onClose={() => setCancelar(null)}
        isLoading={acoes.alterarSituacao.isPending}
        isDestructive
        onConfirm={async () => {
          if (await executar(acoes.alterarSituacao.mutateAsync({ id: cancelar!.id, status: 'cancelada' }), 'Inscrição cancelada. A vaga foi liberada.')) setCancelar(null);
        }}
        title="Cancelar inscrição"
        description={`Cancelar a inscrição de "${cancelar?.nome}"? A vaga fica livre para outra pessoa. Você pode reativá-la depois, se ainda houver vaga.`}
        confirmText="Cancelar inscrição"
        cancelText="Voltar"
      />
    </div>
  );
};

export default AulaoGerenciar;
