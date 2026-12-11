import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useApostinhaAcoes, useBoloes, useParticipantes } from '../hooks/useApostinha';
import { Bolao, Participante, StatusPagamento, linkApostasRealizadas, linkPublico, moeda, resumoFinanceiro } from '../lib/apostinha';
import { pdfApostas, pdfFinanceiro } from '../lib/apostinhaPdf';
import { DetalhesParticipante, FormParticipante, SeloPagamento } from './ApostinhaParticipante';
import ApostinhaModal from './ApostinhaModal';
import ConfirmModal from './ConfirmModal';

type Filtro = 'todos' | StatusPagamento;
const CORES = { pago: '#15803d', pendente: '#dc2626' };
const cartao = 'rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-4';
const botaoSecundario = 'inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm font-bold hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50';
const botaoPrincipal = 'inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl bg-primary-dark text-white text-sm font-bold shadow-sm disabled:opacity-50';

const Icone: React.FC<{ nome: string }> = ({ nome }) => (
  <span aria-hidden="true" className="material-symbols-outlined text-[18px]">{nome}</span>
);

const SeletorBolao: React.FC<{ boloes: Bolao[]; selecionado: Bolao; onChange: (id: string) => void }> = ({ boloes, selecionado, onChange }) => {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false); };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberto]);

  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-label={`Selecionar bolão. Atual: ${selecionado.titulo}`}
        onClick={() => setAberto(v => !v)}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-xl bg-gray-100 dark:bg-gray-800 px-3 text-left text-base font-extrabold hover:bg-gray-200 dark:hover:bg-gray-700"
      >
        <span className="truncate">{selecionado.titulo}</span>
        <span aria-hidden="true" className={`material-symbols-outlined text-[20px] transition-transform ${aberto ? 'rotate-180' : ''}`}>expand_more</span>
      </button>
      {aberto && (
        <ul role="listbox" aria-label="Seus bolões" className="absolute left-0 right-0 z-30 mt-2 max-h-64 overflow-y-auto rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-1.5 shadow-xl">
          {boloes.map(b => {
            const ativo = b.id === selecionado.id;
            return (
              <li key={b.id} role="option" aria-selected={ativo}>
                <button
                  type="button"
                  autoFocus={ativo}
                  onClick={() => { onChange(b.id); setAberto(false); }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 ${ativo ? 'bg-emerald-50 dark:bg-emerald-900/20' : ''}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{b.titulo}</span>
                    <span className="block text-xs text-gray-600 dark:text-gray-300">
                      {b.status === 'ativo' ? 'Ativo' : 'Encerrado'} · criado em {new Date(b.criado_em).toLocaleDateString('pt-BR')}
                    </span>
                  </span>
                  {ativo && <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary-dark dark:text-green-300">check</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const Apostinha: React.FC = () => {
  const navigate = useNavigate();
  const { session } = useAuth();
  const { showToast } = useToast();
  const userId = session?.user.id;

  const boloes = useBoloes(userId);
  const [bolaoId, setBolaoId] = useState<string | null>(null);
  const bolao = boloes.data?.find(b => b.id === bolaoId) ?? boloes.data?.[0];
  const consulta = useParticipantes(bolao?.id);
  const participantes = consulta.data ?? [];
  const resumo = resumoFinanceiro(participantes);
  const acoes = useApostinhaAcoes(userId, bolao?.id);

  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [verId, setVerId] = useState<string | null>(null);
  // null = fechado; 'novo' = cadastro; id = edição
  const [editando, setEditando] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<Participante | null>(null);
  const [confirmarEncerrar, setConfirmarEncerrar] = useState(false);
  const [confirmarRealizada, setConfirmarRealizada] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [novoTitulo, setNovoTitulo] = useState('Mega da Virada');
  const [novoValor, setNovoValor] = useState(600); // em centavos
  const [criando, setCriando] = useState(false);

  const emDetalhe = participantes.find(p => p.id === verId);
  const emEdicao = participantes.find(p => p.id === editando) ?? null;

  const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const visiveis = participantes.filter(p =>
    (filtro === 'todos' || p.status_pagamento === filtro) &&
    normalizar(p.nome).includes(normalizar(busca.trim())));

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

  const alternarPagamento = (p: Participante) => {
    const status: StatusPagamento = p.status_pagamento === 'pago' ? 'pendente' : 'pago';
    executar(acoes.alterarPagamento.mutateAsync({ id: p.id, status }), `${p.nome}: pagamento ${status}.`);
  };

  const criar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoTitulo.trim() || novoValor < 1 || acoes.criarBolao.isPending) return;
    try {
      const novo = await acoes.criarBolao.mutateAsync({ titulo: novoTitulo.trim(), valor: novoValor / 100 });
      setBolaoId(novo.id);
      setCriando(false);
      showToast('Bolão criado! Copie o link e compartilhe.', 'success');
    } catch (e: any) {
      showToast('Não foi possível criar o bolão: ' + e.message, 'error');
    }
  };

  const copiarLink = async () => {
    try {
      await navigator.clipboard.writeText(linkPublico(bolao!.token));
      showToast('Link copiado!', 'success');
    } catch {
      showToast('Não foi possível copiar. Selecione o link e copie manualmente.', 'warning');
    }
  };

  const copiarLinkApostas = async () => {
    try {
      await navigator.clipboard.writeText(linkApostasRealizadas(bolao!.token));
      showToast('Link das apostas copiado!', 'success');
    } catch {
      showToast('Não foi possível copiar. Selecione o link e copie manualmente.', 'warning');
    }
  };

  const exportar = (gerar: typeof pdfApostas) => {
    try {
      gerar(bolao!, participantes);
      setExportando(false);
      showToast('PDF gerado com sucesso!', 'success');
    } catch (e: any) {
      setExportando(false);
      showToast('Erro ao gerar PDF: ' + e.message, 'error');
    }
  };

  const formularioNovoBolao = (
    <form onSubmit={criar} className="flex flex-col gap-3 w-full">
      <label className="flex flex-col gap-1.5 text-left">
        <span className="text-sm font-bold">Nome do bolão</span>
        <input
          value={novoTitulo}
          maxLength={80}
          onChange={e => setNovoTitulo(e.target.value)}
          className="h-12 w-full rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-surface-dark px-4 font-medium focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-left">
        <span className="text-sm font-bold">Valor por aposta</span>
        <input
          inputMode="numeric"
          autoComplete="off"
          value={moeda(novoValor / 100)}
          onChange={e => setNovoValor(Math.min(Number(e.target.value.replace(/\D/g, '')) || 0, 9999999))}
          onFocus={e => { const el = e.target; setTimeout(() => el.setSelectionRange(el.value.length, el.value.length), 0); }}
          className="h-12 w-full rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-surface-dark px-4 font-medium focus:outline-none focus:ring-2 focus:ring-primary"
        />
        {novoValor < 1 && <span role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">Informe um valor maior que zero.</span>}
      </label>
      <button type="submit" disabled={acoes.criarBolao.isPending || !novoTitulo.trim() || novoValor < 1} className={botaoPrincipal}>
        {acoes.criarBolao.isPending ? 'Criando...' : 'Criar bolão'}
      </button>
    </form>
  );

  const bancoNaoPreparado = ['PGRST205', '42P01'].includes((boloes.error as any)?.code);

  const percentualPago = resumo.participantes ? Math.round((resumo.pagos.length / resumo.participantes) * 100) : 0;
  const fatias = [
    { chave: 'pago' as const, nome: 'Pagaram', lista: resumo.pagos, percentual: percentualPago },
    { chave: 'pendente' as const, nome: 'Não pagaram', lista: resumo.pendentes, percentual: resumo.participantes ? 100 - percentualPago : 0 },
  ];

  const botaoStatus = (p: Participante) => (
    <button
      type="button"
      onClick={() => alternarPagamento(p)}
      disabled={acoes.alterarPagamento.isPending}
      aria-label={`${p.nome}: ${p.status_pagamento}. Marcar como ${p.status_pagamento === 'pago' ? 'pendente' : 'pago'}`}
      title="Clique para alterar"
      className="rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
    >
      <SeloPagamento status={p.status_pagamento} />
    </button>
  );

  const botoesAcao = (p: Participante) => (
    <div className="flex gap-1 justify-end">
      {[
        { icone: 'visibility', rotulo: 'Visualizar', acao: () => setVerId(p.id) },
        { icone: 'edit', rotulo: 'Editar', acao: () => setEditando(p.id) },
        { icone: 'delete', rotulo: 'Excluir', acao: () => setExcluir(p) },
      ].map(b => (
        <button
          key={b.rotulo}
          type="button"
          onClick={b.acao}
          aria-label={`${b.rotulo} ${p.nome}`}
          title={b.rotulo}
          className={`size-9 flex items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 ${b.rotulo === 'Excluir' ? 'text-red-700 dark:text-red-400' : 'text-gray-700 dark:text-gray-200'}`}
        >
          <Icone nome={b.icone} />
        </button>
      ))}
    </div>
  );

  return (
    <div className="min-h-full bg-background-light dark:bg-background-dark pb-28 md:pb-8 text-gray-900 dark:text-white">
      <header className="sticky top-0 z-10 bg-background-light/90 dark:bg-background-dark/90 backdrop-blur-md px-4 md:px-8 py-4 flex items-center gap-3">
        <button type="button" onClick={() => navigate('/')} aria-label="Voltar ao início" className="size-10 flex items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/10">
          <span aria-hidden="true" className="material-symbols-outlined">arrow_back</span>
        </button>
        <div className="min-w-0">
          <h1 className="text-xl font-bold">Apostinha</h1>
          <p className="text-xs text-gray-600 dark:text-gray-300">Gerencie suas apostas e organize seus bolões.</p>
        </div>
      </header>

      <div className="px-4 md:px-8 w-full max-w-5xl mx-auto flex flex-col gap-4">
        {boloes.isLoading ? (
          <p role="status" className="text-center text-gray-600 dark:text-gray-300 py-12">Carregando...</p>
        ) : boloes.error ? (
          <div role="alert" className={`${cartao} flex flex-col gap-3 text-sm`}>
            {bancoNaoPreparado ? (
              <p><strong>Falta preparar o banco de dados.</strong> Execute o arquivo <code>create_apostinha_tables.sql</code> no SQL Editor do Supabase e tente novamente.</p>
            ) : (
              <p>Não foi possível carregar seus bolões. Verifique sua conexão.</p>
            )}
            <button type="button" onClick={() => boloes.refetch()} className={botaoSecundario}>Tentar novamente</button>
          </div>
        ) : !bolao ? (
          <div className={`${cartao} flex flex-col items-center gap-4 text-center max-w-md w-full mx-auto mt-6 !p-6`}>
            <span aria-hidden="true" className="material-symbols-outlined text-[48px] text-primary">casino</span>
            <div>
              <h2 className="text-lg font-bold">Crie seu primeiro bolão</h2>
              <p className="text-sm text-gray-600 dark:text-gray-300">Você recebe um link para os participantes enviarem as apostas.</p>
            </div>
            {formularioNovoBolao}
          </div>
        ) : (
          <>
            {/* Bolão e link público */}
            <section aria-label="Bolão" className={`${cartao} flex flex-col gap-3`}>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  {boloes.data!.length > 1 ? (
                    <SeletorBolao
                      boloes={boloes.data!}
                      selecionado={bolao}
                      onChange={id => { setBolaoId(id); setBusca(''); setFiltro('todos'); }}
                    />
                  ) : (
                    <h2 className="text-lg font-extrabold truncate">{bolao.titulo}</h2>
                  )}
                </div>
                <button type="button" onClick={() => setCriando(true)} className={`${botaoSecundario} shrink-0`}><Icone nome="add" />Novo bolão</button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${bolao.status === 'ativo' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100'}`}>
                  {bolao.status === 'ativo' ? 'Ativo' : 'Encerrado'}
                </span>
                {bolao.apostas_realizadas_em && (
                  <span className="rounded-full px-2.5 py-1 text-xs font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">Aposta realizada</span>
                )}
                {!bolao.link_ativo && (
                  <span className="rounded-full px-2.5 py-1 text-xs font-bold bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">Link desativado</span>
                )}
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs font-bold text-gray-600 dark:text-gray-300">Link público para os participantes</span>
                <input
                  readOnly
                  value={linkPublico(bolao.token)}
                  onFocus={e => e.target.select()}
                  className="h-10 w-full rounded-xl border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-background-dark text-sm"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copiarLink} disabled={!bolao.link_ativo} className={botaoSecundario}><Icone nome="content_copy" />Copiar link</button>
                {bolao.link_ativo && (
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(`Participe do bolão "${bolao.titulo}"! Envie suas apostas aqui: ${linkPublico(bolao.token)}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={botaoSecundario}
                  >
                    <Icone nome="share" />WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  disabled={acoes.atualizarBolao.isPending}
                  onClick={() => executar(acoes.atualizarBolao.mutateAsync({ link_ativo: !bolao.link_ativo }), bolao.link_ativo ? 'Link desativado.' : 'Link reativado.')}
                  className={botaoSecundario}
                >
                  <Icone nome={bolao.link_ativo ? 'link_off' : 'link'} />{bolao.link_ativo ? 'Desativar link' : 'Ativar link'}
                </button>
                <button
                  type="button"
                  disabled={acoes.atualizarBolao.isPending}
                  onClick={() => bolao.status === 'ativo'
                    ? setConfirmarEncerrar(true)
                    : executar(acoes.atualizarBolao.mutateAsync({ status: 'ativo' }), 'Bolão reaberto.')}
                  className={botaoSecundario}
                >
                  <Icone nome={bolao.status === 'ativo' ? 'lock' : 'lock_open'} />{bolao.status === 'ativo' ? 'Encerrar bolão' : 'Reabrir bolão'}
                </button>
                {!bolao.apostas_realizadas_em && (
                  <button type="button" disabled={acoes.atualizarBolao.isPending || !participantes.length} onClick={() => setConfirmarRealizada(true)} className={botaoSecundario}>
                    <Icone nome="task_alt" />Aposta realizada
                  </button>
                )}
              </div>

              {bolao.apostas_realizadas_em && (
                <div className="flex flex-col gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 p-3">
                  <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                    Aposta realizada em {new Date(bolao.apostas_realizadas_em).toLocaleDateString('pt-BR')}
                  </p>
                  <label className="flex flex-col gap-1">
                    <span className="text-xs font-bold text-gray-700 dark:text-gray-200">Link com todas as apostas (sem nomes)</span>
                    <input
                      readOnly
                      value={linkApostasRealizadas(bolao.token)}
                      onFocus={e => e.target.select()}
                      className="h-10 w-full rounded-xl border-gray-300 dark:border-gray-600 bg-white dark:bg-background-dark text-sm"
                    />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={copiarLinkApostas} className={botaoSecundario}><Icone nome="content_copy" />Copiar link</button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(`As apostas do bolão "${bolao.titulo}" foram feitas! Veja todas as dezenas aqui: ${linkApostasRealizadas(bolao.token)}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={botaoSecundario}
                    >
                      <Icone nome="share" />WhatsApp
                    </a>
                    <button
                      type="button"
                      disabled={acoes.atualizarBolao.isPending}
                      onClick={() => executar(acoes.atualizarBolao.mutateAsync({ apostas_realizadas_em: null }), 'Link das apostas desativado.')}
                      className={botaoSecundario}
                    >
                      <Icone nome="undo" />Desfazer
                    </button>
                  </div>
                </div>
              )}
            </section>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => setEditando('novo')} className={botaoPrincipal}><Icone nome="person_add" />Adicionar participante</button>
              <button type="button" onClick={() => setExportando(true)} disabled={!participantes.length} className={`${botaoSecundario} !h-11`}><Icone nome="picture_as_pdf" />Exportar PDF</button>
            </div>

            {consulta.error ? (
              <div role="alert" className={`${cartao} flex flex-col gap-3 text-sm`}>
                <p>Não foi possível carregar os participantes.</p>
                <button type="button" onClick={() => consulta.refetch()} className={botaoSecundario}>Tentar novamente</button>
              </div>
            ) : consulta.isLoading ? (
              <p role="status" className="text-center text-gray-600 dark:text-gray-300 py-12">Carregando participantes...</p>
            ) : (
              <>
                <dl className="grid grid-cols-2 md:grid-cols-5 gap-3">
                  {[
                    { rotulo: 'Participantes', valor: resumo.participantes, icone: 'group' },
                    { rotulo: 'Total de apostas', valor: resumo.apostas, icone: 'confirmation_number' },
                    { rotulo: 'Valor arrecadado', valor: moeda(resumo.esperado), icone: 'payments', nota: 'total a receber' },
                    { rotulo: 'Valor recebido', valor: moeda(resumo.recebido), icone: 'check_circle', nota: 'já pago' },
                    { rotulo: 'Pendentes', valor: resumo.pendentes.length, icone: 'schedule', nota: moeda(resumo.pendente) },
                  ].map(i => (
                    <div key={i.rotulo} className={`${cartao} last:col-span-2 md:last:col-span-1`}>
                      <dt className="flex items-center gap-1.5 text-xs font-bold text-gray-600 dark:text-gray-300"><Icone nome={i.icone} />{i.rotulo}</dt>
                      <dd className="mt-1 text-xl font-extrabold break-words">{i.valor}</dd>
                      {i.nota && <dd className="text-xs text-gray-600 dark:text-gray-300">{i.nota}</dd>}
                    </div>
                  ))}
                </dl>

                {participantes.length === 0 ? (
                  <div className={`${cartao} text-center py-10`}>
                    <p className="font-bold">Nenhuma aposta ainda</p>
                    <p className="text-sm text-gray-600 dark:text-gray-300">Compartilhe o link ou adicione um participante manualmente.</p>
                  </div>
                ) : (
                  <>
                    <section aria-labelledby="grafico-titulo" className={cartao}>
                      <h2 id="grafico-titulo" className="font-bold">Pagamentos</h2>
                      <p className="text-xs text-gray-600 dark:text-gray-300">Toque em uma categoria para ver quem está nela.</p>
                      <div className="mt-2 flex flex-col sm:flex-row items-center gap-4">
                        <div className="relative w-44 h-44 shrink-0" aria-hidden="true">
                          <ResponsiveContainer width="100%" height="100%">
                            {/* decorativo: as mesmas informações e ações estão nos botões ao lado */}
                            <PieChart accessibilityLayer={false}>
                              <Pie
                                data={fatias.map(f => ({ chave: f.chave, name: f.nome, value: f.lista.length }))}
                                dataKey="value"
                                innerRadius={55}
                                outerRadius={82}
                                isAnimationActive={false}
                                rootTabIndex={-1}
                                onClick={(_: unknown, i: number) => setFiltro(filtro === fatias[i].chave ? 'todos' : fatias[i].chave)}
                                className="cursor-pointer"
                              >
                                {fatias.map(f => (
                                  <Cell key={f.chave} fill={CORES[f.chave]} opacity={filtro === 'todos' || filtro === f.chave ? 1 : 0.35} />
                                ))}
                              </Pie>
                              <Tooltip formatter={(v) => `${v} participante(s)`} />
                            </PieChart>
                          </ResponsiveContainer>
                          <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                            <span className="text-2xl font-extrabold">{percentualPago}%</span>
                            <span className="text-xs text-gray-600 dark:text-gray-300">pagos</span>
                          </div>
                        </div>
                        <div className="flex flex-col gap-2 w-full">
                          {fatias.map(f => (
                            <button
                              key={f.chave}
                              type="button"
                              aria-pressed={filtro === f.chave}
                              onClick={() => setFiltro(filtro === f.chave ? 'todos' : f.chave)}
                              className={`flex items-center gap-3 rounded-xl border-2 p-3 text-left ${filtro === f.chave ? 'border-primary bg-primary/5' : 'border-gray-200 dark:border-white/10'}`}
                            >
                              <span aria-hidden="true" className="size-3 rounded-full shrink-0" style={{ background: CORES[f.chave] }} />
                              <span className="flex-1 min-w-0">
                                <span className="block text-sm font-bold">{f.nome}: {f.lista.length} ({f.percentual}%)</span>
                                <span className="block text-xs text-gray-600 dark:text-gray-300 truncate">
                                  {f.lista.length ? f.lista.map(p => p.nome).join(', ') : 'Ninguém'}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </section>

                    <section aria-labelledby="lista-titulo" className={cartao}>
                      <h2 id="lista-titulo" className="font-bold mb-3">Participantes</h2>
                      <div className="flex flex-col sm:flex-row gap-2 mb-3">
                        <input
                          type="search"
                          value={busca}
                          onChange={e => setBusca(e.target.value)}
                          placeholder="Pesquisar pelo nome"
                          aria-label="Pesquisar participante pelo nome"
                          className="h-10 flex-1 rounded-xl border-gray-300 dark:border-gray-600 bg-white dark:bg-background-dark text-sm"
                        />
                        <div role="group" aria-label="Filtrar por pagamento" className="flex gap-1">
                          {([['todos', 'Todos'], ['pago', 'Pagos'], ['pendente', 'Pendentes']] as [Filtro, string][]).map(([valor, rotulo]) => (
                            <button
                              key={valor}
                              type="button"
                              aria-pressed={filtro === valor}
                              onClick={() => setFiltro(valor)}
                              className={`h-10 px-3 rounded-xl text-sm font-bold ${filtro === valor ? 'bg-primary-dark text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-200'}`}
                            >
                              {rotulo}
                            </button>
                          ))}
                        </div>
                      </div>

                      {visiveis.length === 0 ? (
                        <p role="status" className="text-sm text-gray-600 dark:text-gray-300 py-6 text-center">Nenhum participante encontrado.</p>
                      ) : (
                        <>
                          {/* Celular: cartões */}
                          <ul className="md:hidden flex flex-col divide-y divide-gray-200 dark:divide-white/10">
                            {visiveis.map(p => (
                              <li key={p.id} className="py-3 flex flex-col gap-2">
                                <div className="flex items-start justify-between gap-2">
                                  <button type="button" onClick={() => setVerId(p.id)} className="text-left min-w-0">
                                    <span className="block font-bold break-words">{p.nome}</span>
                                    <span className="block text-xs text-gray-600 dark:text-gray-300">{p.quantidade_apostas} apostas · {moeda(p.valor_total)}</span>
                                  </button>
                                  {botaoStatus(p)}
                                </div>
                                {botoesAcao(p)}
                              </li>
                            ))}
                          </ul>
                          {/* Desktop: tabela */}
                          <table className="hidden md:table w-full text-sm">
                            <thead>
                              <tr className="text-left text-xs text-gray-600 dark:text-gray-300 border-b border-gray-200 dark:border-white/10">
                                <th scope="col" className="py-2">Participante</th>
                                <th scope="col" className="py-2 text-right">Apostas</th>
                                <th scope="col" className="py-2 text-right">Valor devido</th>
                                <th scope="col" className="py-2 pl-6">Pagamento</th>
                                <th scope="col" className="py-2 text-right">Ações</th>
                              </tr>
                            </thead>
                            <tbody>
                              {visiveis.map(p => (
                                <tr key={p.id} className="border-b border-gray-100 dark:border-white/5">
                                  <td className="py-2">
                                    <button type="button" onClick={() => setVerId(p.id)} className="font-bold text-left hover:underline">{p.nome}</button>
                                  </td>
                                  <td className="py-2 text-right tabular-nums">{p.quantidade_apostas}</td>
                                  <td className="py-2 text-right tabular-nums">{moeda(p.valor_total)}</td>
                                  <td className="py-2 pl-6">{botaoStatus(p)}</td>
                                  <td className="py-2">{botoesAcao(p)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </>
                      )}
                    </section>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>

      {emDetalhe && (
        <DetalhesParticipante
          participante={emDetalhe}
          onClose={() => setVerId(null)}
          onEditar={() => { setVerId(null); setEditando(emDetalhe.id); }}
          onExcluir={() => { setVerId(null); setExcluir(emDetalhe); }}
          onAlternarPagamento={() => alternarPagamento(emDetalhe)}
          alterando={acoes.alterarPagamento.isPending}
        />
      )}

      {bolao && (editando === 'novo' || emEdicao) && (
        <FormParticipante
          participante={emEdicao}
          valorAposta={bolao.valor_aposta}
          onClose={() => setEditando(null)}
          onSalvar={async dados => {
            // erros sobem para o formulário, que os mostra dentro do modal
            await acoes.salvarParticipante.mutateAsync(dados);
            setEditando(null);
            showToast('Participante salvo!', 'success');
          }}
        />
      )}

      {exportando && (
        <ApostinhaModal titulo="Exportar PDF" onClose={() => setExportando(false)}>
          <div className="flex flex-col gap-3">
            {[
              { titulo: 'Todas as apostas', texto: 'Dezenas de cada participante, para registrar na lotérica.', icone: 'confirmation_number', gerar: pdfApostas },
              { titulo: 'Controle financeiro', texto: 'Quem pagou, quem deve e os totais.', icone: 'payments', gerar: pdfFinanceiro },
            ].map(o => (
              <button key={o.titulo} type="button" onClick={() => exportar(o.gerar)} className={`${cartao} flex items-center gap-3 text-left hover:border-primary`}>
                <span aria-hidden="true" className="material-symbols-outlined text-primary">{o.icone}</span>
                <span>
                  <span className="block font-bold">{o.titulo}</span>
                  <span className="block text-sm text-gray-600 dark:text-gray-300">{o.texto}</span>
                </span>
              </button>
            ))}
          </div>
        </ApostinhaModal>
      )}

      {criando && (
        <ApostinhaModal titulo="Novo bolão" onClose={() => setCriando(false)}>
          {formularioNovoBolao}
        </ApostinhaModal>
      )}

      <ConfirmModal
        isOpen={!!excluir}
        onClose={() => setExcluir(null)}
        onConfirm={async () => {
          if (await executar(acoes.excluirParticipante.mutateAsync(excluir!.id), 'Participante excluído.')) setExcluir(null);
        }}
        isLoading={acoes.excluirParticipante.isPending}
        isDestructive
        title="Excluir participante"
        description={`Excluir "${excluir?.nome}" e suas ${excluir?.quantidade_apostas} apostas? Esta ação não pode ser desfeita.`}
        confirmText="Excluir"
      />
      <ConfirmModal
        isOpen={confirmarRealizada}
        onClose={() => setConfirmarRealizada(false)}
        onConfirm={async () => {
          const ok = await executar(
            acoes.atualizarBolao.mutateAsync({ apostas_realizadas_em: new Date().toISOString(), status: 'encerrado' }),
            'Aposta marcada como realizada! Copie o link para compartilhar.',
          );
          if (ok) setConfirmarRealizada(false);
        }}
        isLoading={acoes.atualizarBolao.isPending}
        title="Aposta realizada"
        description="Isso gera um link público com todas as dezenas apostadas e o valor total, sem os nomes. O bolão também será encerrado e não receberá novas apostas. Você pode desfazer depois."
        confirmText="Confirmar"
      />
      <ConfirmModal
        isOpen={confirmarEncerrar}
        onClose={() => setConfirmarEncerrar(false)}
        onConfirm={async () => {
          if (await executar(acoes.atualizarBolao.mutateAsync({ status: 'encerrado' }), 'Bolão encerrado.')) setConfirmarEncerrar(false);
        }}
        isLoading={acoes.atualizarBolao.isPending}
        isDestructive
        title="Encerrar bolão"
        description="O link público deixará de receber apostas. Você pode reabrir depois."
        confirmText="Encerrar"
      />
    </div>
  );
};

export default Apostinha;
