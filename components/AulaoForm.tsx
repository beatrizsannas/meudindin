import React, { useId, useState } from 'react';
import ApostinhaModal from './ApostinhaModal';
import Seletor from './Seletor';
import { CampoData, CampoHora, horarioValido } from './CamposData';
import { DadosAulao } from '../hooks/useAuloes';
import { Aulao, Modalidade, ROTULO_MODALIDADE, StatusAulao, moeda, temOnline, temPresencial } from '../lib/auloes';

const campo = 'h-12 w-full rounded-xl border-2 bg-white dark:bg-surface-dark px-4 font-medium focus:outline-none focus:ring-2 focus:ring-primary';
const borda = (erro?: string) => (erro ? 'border-red-600' : 'border-gray-300 dark:border-gray-600');

const Campo: React.FC<{ rotulo: string; erro?: string; dica?: string; obrigatorio?: boolean; children: (p: { id: string; descrito?: string }) => React.ReactNode }> =
  ({ rotulo, erro, dica, obrigatorio, children }) => {
    const id = useId();
    const msgId = `${id}-msg`;
    return (
      <div className="flex flex-col gap-1.5 text-left">
        <label htmlFor={id} className="text-sm font-bold">{rotulo}{obrigatorio && <span aria-hidden="true" className="text-red-700"> *</span>}</label>
        {children({ id, descrito: erro || dica ? msgId : undefined })}
        {erro
          ? <span id={msgId} role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{erro}</span>
          : dica && <span id={msgId} className="text-xs text-gray-600 dark:text-gray-300">{dica}</span>}
      </div>
    );
  };

const OPCOES_MODALIDADE = (['presencial', 'online', 'hibrido'] as Modalidade[]).map(m => ({ valor: m, rotulo: ROTULO_MODALIDADE[m] }));
const OPCOES_STATUS: { valor: StatusAulao; rotulo: string; detalhe: string }[] = [
  { valor: 'rascunho', rotulo: 'Rascunho', detalhe: 'Os links ainda não funcionam' },
  { valor: 'ativo', rotulo: 'Ativo', detalhe: 'Recebe inscrições' },
  { valor: 'encerrado', rotulo: 'Encerrado', detalhe: 'Não recebe mais inscrições' },
];

interface Props {
  aulao: Aulao | null;
  onClose: () => void;
  onSalvar: (dados: DadosAulao) => Promise<void>;
}

const AulaoForm: React.FC<Props> = ({ aulao, onClose, onSalvar }) => {
  const [titulo, setTitulo] = useState(aulao?.titulo ?? '');
  const [descricao, setDescricao] = useState(aulao?.descricao ?? '');
  const [disciplinas, setDisciplinas] = useState<string[]>(aulao?.disciplinas ?? []);
  const [novaDisciplina, setNovaDisciplina] = useState('');
  const [data, setData] = useState(aulao?.data ?? '');
  const [inicio, setInicio] = useState(aulao?.hora_inicio.slice(0, 5) ?? '');
  const [fim, setFim] = useState(aulao?.hora_fim.slice(0, 5) ?? '');
  const [modalidade, setModalidade] = useState<Modalidade | ''>(aulao?.modalidade ?? '');
  const [vagasPres, setVagasPres] = useState(aulao?.vagas_presencial?.toString() ?? '');
  const [vagasOnl, setVagasOnl] = useState(aulao?.vagas_online?.toString() ?? '');
  const [endereco, setEndereco] = useState(aulao?.endereco ?? '');
  const [transmissao, setTransmissao] = useState(aulao?.link_transmissao ?? '');
  const [centavos, setCentavos] = useState(aulao ? Math.round(Number(aulao.valor) * 100) : 0);
  const [pix, setPix] = useState(aulao?.chave_pix ?? '');
  const [titular, setTitular] = useState(aulao?.titular_pix ?? '');
  const [prazoInsc, setPrazoInsc] = useState(aulao?.prazo_inscricao ?? '');
  const [prazoPag, setPrazoPag] = useState(aulao?.prazo_pagamento ?? '');
  const [status, setStatus] = useState<StatusAulao>(aulao?.status ?? 'ativo');
  const [abertas, setAbertas] = useState(aulao?.inscricoes_abertas ?? true);
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState('');

  const pres = modalidade !== '' && temPresencial(modalidade);
  const onl = modalidade !== '' && temOnline(modalidade);

  const adicionarDisciplinas = (texto: string) => {
    const novas = texto.split(/[,;\n]/).map(t => t.trim()).filter(Boolean);
    if (!novas.length) return;
    setDisciplinas(atual => {
      const lista = [...atual];
      for (const n of novas) {
        if (n.length <= 60 && lista.length < 20 && !lista.some(d => d.toLowerCase() === n.toLowerCase())) lista.push(n);
      }
      return lista;
    });
    setNovaDisciplina('');
  };

  const inteiro = (v: string) => (/^\d+$/.test(v.trim()) ? Number(v) : NaN);
  const erros: Record<string, string> = {};
  if (titulo.trim().length < 3) erros.titulo = 'Informe o título (mínimo 3 letras).';
  if (disciplinas.length === 0) erros.disciplinas = 'Adicione pelo menos uma disciplina.';
  if (!data) erros.data = 'Informe a data.';
  if (!horarioValido(inicio)) erros.inicio = 'Informe um horário válido, ex.: 08:00.';
  if (!horarioValido(fim)) erros.fim = 'Informe um horário válido, ex.: 12:00.';
  else if (horarioValido(inicio) && fim <= inicio) erros.fim = 'O término deve ser depois do início.';
  if (!modalidade) erros.modalidade = 'Escolha a modalidade.';
  if (pres) {
    const n = inteiro(vagasPres);
    if (!(n >= 1 && n <= 100000)) erros.vagasPres = 'Informe as vagas presenciais (mínimo 1).';
    if (!endereco.trim()) erros.endereco = 'Informe o endereço ou local.';
  }
  if (onl && vagasOnl.trim() !== '' && !(inteiro(vagasOnl) >= 1 && inteiro(vagasOnl) <= 100000)) {
    erros.vagasOnl = 'Use um número a partir de 1, ou deixe em branco para sem limite.';
  }
  if (centavos > 0 && !pix.trim()) erros.pix = 'Informe a chave Pix para receber os pagamentos.';
  if (!prazoInsc) erros.prazoInsc = 'Informe a data limite de inscrição.';
  else if (data && prazoInsc > data) erros.prazoInsc = 'A data limite de inscrição deve ser até o dia do aulão.';
  if (centavos > 0) {
    if (!prazoPag) erros.prazoPag = 'Informe a data limite de pagamento.';
    else if (data && prazoPag > data) erros.prazoPag = 'A data limite de pagamento deve ser até o dia do aulão.';
  }

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setTentou(true);
    setErroEnvio('');
    if (Object.keys(erros).length || salvando || !modalidade) {
      // leva o foco ao primeiro campo com erro
      setTimeout(() => (document.querySelector('dialog [aria-invalid="true"]') as HTMLElement | null)?.focus(), 0);
      return;
    }
    setSalvando(true);
    try {
      await onSalvar({
        titulo: titulo.trim(),
        descricao: descricao.trim(),
        disciplinas,
        data,
        hora_inicio: inicio,
        hora_fim: fim,
        modalidade,
        vagas_presencial: pres ? Number(vagasPres) : null,
        vagas_online: onl && vagasOnl.trim() !== '' ? Number(vagasOnl) : null,
        endereco: pres ? endereco.trim() : null,
        link_transmissao: onl && transmissao.trim() ? transmissao.trim() : null,
        valor: centavos / 100,
        chave_pix: pix.trim() || null,
        titular_pix: titular.trim() || null,
        prazo_inscricao: prazoInsc,
        prazo_pagamento: centavos > 0 ? prazoPag : null,
        status,
        inscricoes_abertas: abertas,
      });
    } catch (e: any) {
      setErroEnvio(e.message || 'Não foi possível salvar.');
      setSalvando(false);
    }
  };

  const e = (k: string) => (tentou ? erros[k] : undefined);

  return (
    <ApostinhaModal titulo={aulao ? 'Editar aulão' : 'Novo aulão'} onClose={onClose}>
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <Campo rotulo="Título do aulão" obrigatorio erro={e('titulo')}>
          {p => <input id={p.id} value={titulo} maxLength={100} onChange={x => setTitulo(x.target.value)} placeholder="Ex.: Aulão Intensivo PMPE" aria-invalid={!!e('titulo')} aria-describedby={p.descrito} className={`${campo} ${borda(e('titulo'))}`} />}
        </Campo>

        <Campo rotulo="Descrição" dica="Conte o que será abordado e como será o aulão.">
          {p => <textarea id={p.id} value={descricao} maxLength={2000} rows={3} onChange={x => setDescricao(x.target.value)} aria-describedby={p.descrito} className="w-full rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-surface-dark px-4 py-3 font-medium focus:outline-none focus:ring-2 focus:ring-primary" />}
        </Campo>

        <Campo rotulo="Disciplinas" obrigatorio erro={e('disciplinas')} dica="Digite e aperte Enter (ou vírgula) para adicionar.">
          {p => (
            <>
              <div className="flex gap-2">
                <input
                  id={p.id}
                  value={novaDisciplina}
                  maxLength={60}
                  onChange={x => setNovaDisciplina(x.target.value)}
                  onKeyDown={x => { if (x.key === 'Enter' || x.key === ',') { x.preventDefault(); adicionarDisciplinas(novaDisciplina); } }}
                  onBlur={() => adicionarDisciplinas(novaDisciplina)}
                  placeholder="Ex.: Português"
                  aria-invalid={!!e('disciplinas')}
                  aria-describedby={p.descrito}
                  className={`${campo} ${borda(e('disciplinas'))}`}
                />
                <button type="button" onClick={() => adicionarDisciplinas(novaDisciplina)} className="h-12 px-4 shrink-0 rounded-xl bg-gray-200 dark:bg-gray-800 font-bold text-sm">Adicionar</button>
              </div>
              {disciplinas.length > 0 && (
                <ul aria-label="Disciplinas adicionadas" className="flex flex-wrap gap-2">
                  {disciplinas.map(d => (
                    <li key={d} className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 pl-3 pr-1 py-1 text-sm font-bold">
                      {d}
                      <button type="button" onClick={() => setDisciplinas(l => l.filter(x => x !== d))} aria-label={`Remover ${d}`} className="size-6 rounded-full flex items-center justify-center hover:bg-emerald-200 dark:hover:bg-emerald-800">
                        <span aria-hidden="true" className="material-symbols-outlined text-[16px]">close</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </Campo>

        <Campo rotulo="Data" obrigatorio erro={e('data')}>
          {p => <CampoData id={p.id} rotulo="Data" valor={data} onChange={setData} invalido={!!e('data')} descrito={p.descrito} />}
        </Campo>
        <div className="grid grid-cols-2 gap-3">
          <Campo rotulo="Início" obrigatorio erro={e('inicio')}>
            {p => <CampoHora id={p.id} rotulo="Horário de início" valor={inicio} onChange={setInicio} invalido={!!e('inicio')} descrito={p.descrito} />}
          </Campo>
          <Campo rotulo="Término" obrigatorio erro={e('fim')}>
            {p => <CampoHora id={p.id} rotulo="Horário de término" valor={fim} onChange={setFim} invalido={!!e('fim')} descrito={p.descrito} />}
          </Campo>
        </div>

        <Campo rotulo="Data limite de inscrição" obrigatorio erro={e('prazoInsc')} dica="Depois desta data, a página de inscrição fecha sozinha.">
          {p => <CampoData id={p.id} rotulo="Data limite de inscrição" valor={prazoInsc} max={data || undefined} onChange={setPrazoInsc} invalido={!!e('prazoInsc')} descrito={p.descrito} />}
        </Campo>

        <div className="flex flex-col gap-1.5 text-left">
          <span className="text-sm font-bold">Modalidade<span aria-hidden="true" className="text-red-700"> *</span></span>
          <Seletor rotulo="Modalidade" variante="campo" placeholder="Selecione a modalidade" opcoes={OPCOES_MODALIDADE} valor={modalidade} invalido={!!e('modalidade')} onChange={v => setModalidade(v as Modalidade)} />
          {e('modalidade') && <span role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('modalidade')}</span>}
        </div>

        {pres && (
          <>
            <Campo rotulo="Vagas presenciais" obrigatorio erro={e('vagasPres')}>
              {p => <input id={p.id} inputMode="numeric" value={vagasPres} onChange={x => setVagasPres(x.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={!!e('vagasPres')} aria-describedby={p.descrito} className={`${campo} ${borda(e('vagasPres'))}`} />}
            </Campo>
            <Campo rotulo="Endereço ou local do evento" obrigatorio erro={e('endereco')}>
              {p => <input id={p.id} value={endereco} maxLength={300} onChange={x => setEndereco(x.target.value)} aria-invalid={!!e('endereco')} aria-describedby={p.descrito} className={`${campo} ${borda(e('endereco'))}`} />}
            </Campo>
          </>
        )}
        {onl && (
          <>
            <Campo rotulo="Vagas online" erro={e('vagasOnl')} dica="Deixe em branco para não limitar.">
              {p => <input id={p.id} inputMode="numeric" value={vagasOnl} onChange={x => setVagasOnl(x.target.value.replace(/\D/g, '').slice(0, 6))} aria-invalid={!!e('vagasOnl')} aria-describedby={p.descrito} className={`${campo} ${borda(e('vagasOnl'))}`} />}
            </Campo>
            <Campo rotulo="Link da transmissão" dica="Pode ser preenchido depois. Não aparece nas páginas públicas.">
              {p => <input id={p.id} type="url" value={transmissao} maxLength={500} onChange={x => setTransmissao(x.target.value)} placeholder="https://" aria-describedby={p.descrito} className={`${campo} ${borda()}`} />}
            </Campo>
          </>
        )}

        <Campo rotulo="Valor da inscrição" obrigatorio dica="R$ 0,00 para aulão gratuito.">
          {p => (
            <input
              id={p.id}
              inputMode="numeric"
              autoComplete="off"
              value={moeda(centavos / 100)}
              onChange={x => setCentavos(Math.min(Number(x.target.value.replace(/\D/g, '')) || 0, 9999999))}
              onFocus={x => { const el = x.target; setTimeout(() => el.setSelectionRange(el.value.length, el.value.length), 0); }}
              aria-describedby={p.descrito}
              className={`${campo} ${borda()}`}
            />
          )}
        </Campo>
        <Campo rotulo="Chave Pix" obrigatorio={centavos > 0} erro={e('pix')} dica="CPF, CNPJ, e-mail, telefone ou chave aleatória. Só aparece para quem concluir a inscrição.">
          {p => <input id={p.id} value={pix} maxLength={140} onChange={x => setPix(x.target.value)} aria-invalid={!!e('pix')} aria-describedby={p.descrito} className={`${campo} ${borda(e('pix'))}`} />}
        </Campo>
        <Campo rotulo="Titular da chave Pix">
          {p => <input id={p.id} value={titular} maxLength={100} onChange={x => setTitular(x.target.value)} className={`${campo} ${borda()}`} />}
        </Campo>
        {centavos > 0 && (
          <Campo rotulo="Data limite de pagamento" obrigatorio erro={e('prazoPag')} dica="Quem não pagar até esta data tem a inscrição cancelada automaticamente e a vaga liberada.">
            {p => <CampoData id={p.id} rotulo="Data limite de pagamento" valor={prazoPag} max={data || undefined} onChange={setPrazoPag} invalido={!!e('prazoPag')} descrito={p.descrito} />}
          </Campo>
        )}

        <div className="flex flex-col gap-1.5 text-left">
          <span className="text-sm font-bold">Status do aulão</span>
          <Seletor rotulo="Status do aulão" variante="campo" opcoes={OPCOES_STATUS} valor={status} onChange={v => setStatus(v as StatusAulao)} />
        </div>
        <label className="flex items-center gap-3 text-sm font-bold">
          <input type="checkbox" checked={abertas} onChange={x => setAbertas(x.target.checked)} className="size-5 rounded border-gray-400 text-primary" />
          Inscrições abertas
        </label>

        {erroEnvio && <p role="alert" className="rounded-xl bg-red-100 dark:bg-red-900/30 text-red-900 dark:text-red-200 p-3 text-sm font-bold">{erroEnvio}</p>}
        {tentou && Object.keys(erros).length > 0 && <p role="alert" className="text-sm font-bold text-red-700 dark:text-red-300">Revise os campos destacados.</p>}

        <div className="grid grid-cols-2 gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-12 rounded-xl bg-gray-200 dark:bg-gray-800 font-bold">Cancelar</button>
          <button type="submit" disabled={salvando} className="h-12 rounded-xl bg-primary-dark text-white font-bold disabled:opacity-60">{salvando ? 'Salvando...' : aulao ? 'Salvar' : 'Criar aulão'}</button>
        </div>
      </form>
    </ApostinhaModal>
  );
};

export default AulaoForm;
