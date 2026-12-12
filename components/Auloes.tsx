import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAuloes, useAuloesAcoes, useTodasInscricoes } from '../hooks/useAuloes';
import {
  Aulao, Inscricao, ROTULO_MODALIDADE, SituacaoAulao, ativas, dataCurta, horario, hoje, moeda,
  ocupacaoDe, resumoFinanceiro, situacao, temOnline, temPresencial,
} from '../lib/auloes';
import AulaoForm from './AulaoForm';
import ConfirmModal from './ConfirmModal';
import { Icone, SeloSituacao, botaoPrincipal, botaoSecundario, campoBusca, cartao } from './AuloesUi';

type Filtro = 'todos' | SituacaoAulao;
const FILTROS: [Filtro, string][] = [['todos', 'Todos'], ['ativo', 'Ativos'], ['lotado', 'Lotados'], ['encerrado', 'Encerrados'], ['rascunho', 'Rascunhos']];

const Auloes: React.FC = () => {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { showToast } = useToast();
  const userId = session?.user.id;

  const consulta = useAuloes(userId);
  const todasInsc = useTodasInscricoes(userId);
  const acoes = useAuloesAcoes(userId);

  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [formulario, setFormulario] = useState<'novo' | string | null>(null);
  const [excluir, setExcluir] = useState<Aulao | null>(null);
  const [encerrar, setEncerrar] = useState<Aulao | null>(null);

  const auloes = consulta.data ?? [];
  const inscricoes = todasInsc.data ?? [];
  const porAulao = useMemo(() => {
    const mapa = new Map<string, Inscricao[]>();
    for (const i of inscricoes) mapa.set(i.aulao_id, [...(mapa.get(i.aulao_id) ?? []), i]);
    return mapa;
  }, [inscricoes]);
  const de = (a: Aulao) => porAulao.get(a.id) ?? [];

  const indicadores = useMemo(() => {
    const meus = inscricoes.filter(i => auloes.some(a => a.id === i.aulao_id));
    const fin = resumoFinanceiro(meus);
    const hojeIso = hoje();
    const proximo = auloes
      .filter(a => a.status === 'ativo' && a.data >= hojeIso)
      .sort((x, y) => x.data.localeCompare(y.data) || x.hora_inicio.localeCompare(y.hora_inicio))[0] ?? null;
    return {
      fin,
      ativos: auloes.filter(a => a.status === 'ativo').length,
      encerrados: auloes.filter(a => a.status === 'encerrado').length,
      proximo,
    };
  }, [auloes, inscricoes]);

  const visiveis = auloes.filter(a => {
    if (filtro !== 'todos' && situacao(a, de(a)) !== filtro) return false;
    const t = busca.trim().toLowerCase();
    return !t || a.titulo.toLowerCase().includes(t) || a.disciplinas.some(d => d.toLowerCase().includes(t));
  });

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

  const bancoNaoPreparado = ['PGRST205', '42P01'].includes((consulta.error as any)?.code);
  const emEdicao = auloes.find(a => a.id === formulario) ?? null;

  const cards = [
    { rotulo: 'Total de aulões', valor: auloes.length, icone: 'school' },
    { rotulo: 'Ativos', valor: indicadores.ativos, icone: 'event_available', nota: 'recebendo inscrições' },
    { rotulo: 'Encerrados', valor: indicadores.encerrados, icone: 'event_busy' },
    {
      rotulo: 'Próximo aulão', icone: 'calendar_month',
      valor: indicadores.proximo ? dataCurta(indicadores.proximo.data) : '—',
      nota: indicadores.proximo ? indicadores.proximo.titulo : 'nenhum agendado',
    },
    { rotulo: 'Total arrecadado', valor: moeda(indicadores.fin.recebido), icone: 'savings', nota: 'em todos os aulões' },
  ];

  return (
    <div className="min-h-full bg-background-light dark:bg-background-dark pb-28 md:pb-8 text-gray-900 dark:text-white">
      <header className="sticky top-0 z-10 bg-background-light/90 dark:bg-background-dark/90 backdrop-blur-md px-4 md:px-8 py-4 flex items-center gap-3">
        <button type="button" onClick={() => navigate('/')} aria-label="Voltar ao início" className="size-10 flex items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10">
          <span aria-hidden="true" className="material-symbols-outlined">arrow_back</span>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold">Aulões</h1>
          <p className="text-xs text-gray-600 dark:text-gray-300">Crie aulões, gerencie inscrições e acompanhe pagamentos.</p>
        </div>
      </header>

      <div className="px-4 md:px-8 w-full max-w-5xl mx-auto flex flex-col gap-4">
        {consulta.isLoading ? (
          <p role="status" className="text-center text-gray-600 dark:text-gray-300 py-12">Carregando...</p>
        ) : consulta.error ? (
          <div role="alert" className={`${cartao} flex flex-col gap-3 text-sm`}>
            {bancoNaoPreparado
              ? <p><strong>Falta preparar o banco de dados.</strong> Execute o arquivo <code>create_auloes_tables.sql</code> no SQL Editor do Supabase e tente novamente.</p>
              : <p>Não foi possível carregar seus aulões. Verifique sua conexão.</p>}
            <button type="button" onClick={() => consulta.refetch()} className={botaoSecundario}>Tentar novamente</button>
          </div>
        ) : (
          <>
            <div>
              <button type="button" onClick={() => setFormulario('novo')} className={`${botaoPrincipal} w-full md:w-auto`}><Icone nome="add" />Criar novo aulão</button>
            </div>

            <dl className="grid grid-cols-2 md:grid-cols-5 gap-3">
              {cards.map(i => (
                <div key={i.rotulo} className={`${cartao} last:col-span-2 md:last:col-span-1`}>
                  <dt className="flex items-center gap-1.5 text-xs font-bold text-gray-600 dark:text-gray-300"><Icone nome={i.icone} />{i.rotulo}</dt>
                  <dd className="mt-1 text-xl font-extrabold break-words">{i.valor}</dd>
                  {i.nota && <dd className="text-xs text-gray-600 dark:text-gray-300 truncate">{i.nota}</dd>}
                </div>
              ))}
            </dl>

            {auloes.length === 0 ? (
              <div className={`${cartao} flex flex-col items-center gap-3 text-center py-10`}>
                <span aria-hidden="true" className="material-symbols-outlined text-[48px] text-primary">school</span>
                <p className="font-bold">Nenhum aulão ainda</p>
                <p className="text-sm text-gray-600 dark:text-gray-300 max-w-sm">Crie seu primeiro aulão para gerar o link de inscrição e acompanhar os pagamentos.</p>
              </div>
            ) : (
              <section aria-labelledby="lista-auloes" className={cartao}>
                <h2 id="lista-auloes" className="font-bold mb-3">Seus aulões</h2>
                <div className="flex flex-col sm:flex-row gap-2 mb-3">
                  <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Pesquisar por nome ou disciplina" aria-label="Pesquisar aulões" className={campoBusca} />
                  <div role="group" aria-label="Filtrar por status" className="flex flex-wrap gap-1">
                    {FILTROS.map(([v, r]) => (
                      <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)}
                        className={`h-10 px-3 rounded-xl text-sm font-bold ${filtro === v ? 'bg-primary-dark text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200'}`}>{r}</button>
                    ))}
                  </div>
                </div>

                {visiveis.length === 0 ? (
                  <p role="status" className="text-sm text-gray-600 dark:text-gray-300 py-6 text-center">Nenhum aulão encontrado.</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {visiveis.map(a => {
                      const lista = de(a);
                      const sit = situacao(a, lista);
                      const n = ativas(lista).length;
                      const pres = temPresencial(a.modalidade) ? ocupacaoDe(a, lista, 'presencial') : null;
                      const onl = temOnline(a.modalidade) ? ocupacaoDe(a, lista, 'online') : null;
                      const vagas = (rot: string, o: typeof pres) => o && `${rot} ${o.ocupadas}/${o.vagas ?? '∞'}`;
                      return (
                        <li key={a.id} className="rounded-2xl border border-gray-200 dark:border-white/10 p-4 flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-extrabold break-words">{a.titulo}</h3>
                              <p className="text-sm text-gray-600 dark:text-gray-300">{dataCurta(a.data)} · {horario(a)}</p>
                            </div>
                            <SeloSituacao situacao={sit} />
                          </div>
                          <ul aria-label="Disciplinas" className="flex flex-wrap gap-1.5">
                            {a.disciplinas.map(d => <li key={d} className="rounded-full bg-gray-100 dark:bg-gray-800 px-2.5 py-0.5 text-xs font-bold">{d}</li>)}
                          </ul>
                          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                            <div><dt className="text-xs text-gray-600 dark:text-gray-300">Modalidade</dt><dd className="font-bold">{ROTULO_MODALIDADE[a.modalidade]}</dd></div>
                            <div><dt className="text-xs text-gray-600 dark:text-gray-300">Inscritos</dt><dd className="font-bold">{n}</dd></div>
                            <div className="col-span-2"><dt className="text-xs text-gray-600 dark:text-gray-300">Vagas ocupadas</dt><dd className="font-bold">{[vagas('Presencial', pres), vagas('Online', onl)].filter(Boolean).join(' · ')}</dd></div>
                          </dl>
                          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1 [&>*]:w-full sm:[&>*]:w-auto [&>*]:!h-10">
                            <button type="button" onClick={() => navigate(`/auloes/${a.id}`)} className={botaoPrincipal}><Icone nome="tune" />Gerenciar</button>
                            <button type="button" onClick={() => setFormulario(a.id)} className={botaoSecundario}><Icone nome="edit" />Editar</button>
                            {a.status === 'ativo' && (
                              <button type="button" onClick={() => setEncerrar(a)} aria-label={`Encerrar inscrições de ${a.titulo}`} className={botaoSecundario}><Icone nome="lock" />Encerrar</button>
                            )}
                            <button type="button" onClick={() => setExcluir(a)} aria-label={`Excluir ${a.titulo}`} className={`${botaoSecundario} !text-red-700 dark:!text-red-300`}><Icone nome="delete" />Excluir</button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>

      {(formulario === 'novo' || emEdicao) && (
        <AulaoForm
          aulao={emEdicao}
          onClose={() => setFormulario(null)}
          onSalvar={async dados => {
            const salvo = await acoes.salvarAulao.mutateAsync({ id: emEdicao?.id ?? null, dados });
            setFormulario(null);
            if (emEdicao) {
              showToast('Aulão atualizado!', 'success');
            } else {
              showToast('Aulão criado! Os links de inscrição e de acompanhamento já estão prontos.', 'success');
              navigate(`/auloes/${salvo.id}`);
            }
          }}
        />
      )}

      <ConfirmModal
        isOpen={!!encerrar}
        onClose={() => setEncerrar(null)}
        isLoading={acoes.atualizarAulao.isPending}
        onConfirm={async () => {
          if (await executar(acoes.atualizarAulao.mutateAsync({ id: encerrar!.id, mudancas: { status: 'encerrado' } }), 'Inscrições encerradas.')) setEncerrar(null);
        }}
        title="Encerrar inscrições"
        description={`O aulão "${encerrar?.titulo}" deixará de receber inscrições. O link de acompanhamento continua no ar. Você pode reabrir editando o aulão.`}
        confirmText="Encerrar"
      />
      <ConfirmModal
        isOpen={!!excluir}
        onClose={() => setExcluir(null)}
        isLoading={acoes.excluirAulao.isPending}
        isDestructive
        onConfirm={async () => {
          if (await executar(acoes.excluirAulao.mutateAsync(excluir!.id), 'Aulão excluído.')) setExcluir(null);
        }}
        title="Excluir aulão"
        description={`Excluir "${excluir?.titulo}" e todas as inscrições? Os links deixarão de funcionar. Esta ação não pode ser desfeita.`}
        confirmText="Excluir"
      />
    </div>
  );
};

export default Auloes;
