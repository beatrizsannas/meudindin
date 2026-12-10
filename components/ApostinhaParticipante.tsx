import React, { useState } from 'react';
import ApostinhaModal from './ApostinhaModal';
import ApostinhaCampos from './ApostinhaCampos';
import { DadosParticipante } from '../hooks/useApostinha';
import {
  ApostaForm, MAX_APOSTAS, MIN_APOSTAS, Participante, StatusPagamento, apostasValidas,
  apostasVazias, dataBR, doisDigitos, hoje, moeda, novoId, ordenarDezenas, paraEnvio,
} from '../lib/apostinha';

export const SeloPagamento: React.FC<{ status: StatusPagamento }> = ({ status }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${status === 'pago'
    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
    : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'}`}>
    <span aria-hidden="true" className="material-symbols-outlined text-[14px]">{status === 'pago' ? 'check_circle' : 'schedule'}</span>
    {status === 'pago' ? 'Pago' : 'Pendente'}
  </span>
);

// ------------------------------------------------------------------ Detalhes

interface DetalhesProps {
  participante: Participante;
  onClose: () => void;
  onEditar: () => void;
  onAlternarPagamento: () => void;
  onExcluir: () => void;
  alterando: boolean;
}

export const DetalhesParticipante: React.FC<DetalhesProps> = ({ participante: p, onClose, onEditar, onAlternarPagamento, onExcluir, alterando }) => (
  <ApostinhaModal titulo={p.nome} onClose={onClose}>
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-gray-600 dark:text-gray-300">Apostas</dt><dd className="font-bold">{p.quantidade_apostas}</dd></div>
      <div><dt className="text-gray-600 dark:text-gray-300">Valor total</dt><dd className="font-bold">{moeda(p.valor_total)}</dd></div>
      <div>
        <dt className="text-gray-600 dark:text-gray-300">Pagamento</dt>
        <dd className="mt-0.5"><SeloPagamento status={p.status_pagamento} />{p.data_pagamento && <span className="ml-1 text-xs">em {dataBR(p.data_pagamento)}</span>}</dd>
      </div>
      <div><dt className="text-gray-600 dark:text-gray-300">Cadastro</dt><dd className="font-bold">{p.origem === 'publico' ? 'Link público' : 'Manual'} · {new Date(p.criado_em).toLocaleDateString('pt-BR')}</dd></div>
      <div className="col-span-2"><dt className="text-gray-600 dark:text-gray-300">Protocolo</dt><dd className="font-bold">{p.protocolo}</dd></div>
    </dl>

    <button
      type="button"
      onClick={onAlternarPagamento}
      disabled={alterando}
      className="mt-4 w-full h-12 rounded-xl bg-primary-dark text-white font-bold disabled:opacity-60"
    >
      {p.status_pagamento === 'pago' ? 'Marcar como pendente' : 'Marcar como pago'}
    </button>
    <div className="mt-2 grid grid-cols-2 gap-2">
      <button type="button" onClick={onEditar} className="h-11 rounded-xl bg-gray-200 dark:bg-gray-800 font-bold text-sm">Editar</button>
      <button type="button" onClick={onExcluir} className="h-11 rounded-xl bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300 font-bold text-sm">Excluir</button>
    </div>

    <h3 className="mt-5 mb-2 font-bold">Apostas</h3>
    <ul className="flex flex-col divide-y divide-gray-200 dark:divide-white/10">
      {p.apostas.map(a => (
        <li key={a.numero} className="flex flex-wrap items-center justify-between gap-2 py-2">
          <span className="text-sm text-gray-600 dark:text-gray-300">Aposta {doisDigitos(a.numero)}</span>
          <span className="font-bold tabular-nums">{ordenarDezenas(a.dezenas).join(' - ')}</span>
        </li>
      ))}
    </ul>
  </ApostinhaModal>
);

// ------------------------------------------------------------------ Cadastro / edição

interface FormProps {
  participante: Participante | null;
  valorAposta: number;
  onClose: () => void;
  onSalvar: (dados: DadosParticipante) => Promise<unknown>;
}

export const FormParticipante: React.FC<FormProps> = ({ participante, valorAposta, onClose, onSalvar }) => {
  const [envioId] = useState(novoId);
  const [nome, setNome] = useState(participante?.nome ?? '');
  const [status, setStatus] = useState<StatusPagamento>(participante?.status_pagamento ?? 'pendente');
  const [dataPagamento, setDataPagamento] = useState(participante?.data_pagamento ?? hoje());
  const [apostas, setApostas] = useState<ApostaForm[]>(() =>
    participante
      ? participante.apostas.map(a => ({ id: novoId(), dezenas: ordenarDezenas(a.dezenas) }))
      : apostasVazias());
  const [quantidade, setQuantidade] = useState(String(apostas.length));
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const mudarApostas = (novas: ApostaForm[]) => {
    setApostas(novas);
    setQuantidade(String(novas.length));
  };

  const aplicarQuantidade = () => {
    const alvo = Math.min(MAX_APOSTAS, Math.max(MIN_APOSTAS, Number(quantidade) || MIN_APOSTAS));
    if (alvo > apostas.length) {
      mudarApostas([...apostas, ...apostasVazias(alvo - apostas.length)]);
    } else {
      // só descarta blocos vazios, do fim para o começo, para não perder o que foi digitado
      const novas = [...apostas];
      for (let i = novas.length - 1; i >= 0 && novas.length > alvo; i--) {
        if (novas[i].dezenas.every(d => d === '')) novas.splice(i, 1);
      }
      mudarApostas(novas);
    }
  };

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (salvando) return;
    setTentou(true);
    setErro('');
    if (nome.trim().length < 2) { setErro('Informe o nome do participante.'); return; }
    if (!apostasValidas(apostas)) { setErro('Há apostas incompletas ou com dezenas inválidas.'); return; }
    setSalvando(true);
    try {
      await onSalvar({
        participanteId: participante?.id ?? null,
        envioId,
        nome: nome.trim(),
        apostas: paraEnvio(apostas),
        status,
        dataPagamento: status === 'pago' ? dataPagamento || null : null,
      });
    } catch (e: any) {
      setErro('Não foi possível salvar: ' + e.message);
      setSalvando(false);
    }
  };

  const campo = 'h-12 w-full rounded-xl border-2 border-gray-300 dark:border-gray-600 bg-white dark:bg-surface-dark px-4 font-medium text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <ApostinhaModal titulo={participante ? 'Editar participante' : 'Adicionar participante'} onClose={onClose}>
      <form onSubmit={salvar} noValidate className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Nome do participante</span>
          <input className={campo} value={nome} maxLength={80} onChange={e => setNome(e.target.value)} placeholder="Digite o nome completo" />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">Quantidade de apostas</span>
            <input
              className={campo}
              type="text"
              inputMode="numeric"
              value={quantidade}
              onChange={e => setQuantidade(e.target.value.replace(/\D/g, '').slice(0, 3))}
              onBlur={aplicarQuantidade}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); aplicarQuantidade(); } }}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">Pagamento</span>
            <select className={campo} value={status} onChange={e => setStatus(e.target.value as StatusPagamento)}>
              <option value="pendente">Pendente</option>
              <option value="pago">Pago</option>
            </select>
          </label>
        </div>

        {status === 'pago' && (
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">Data do pagamento (opcional)</span>
            <input className={campo} type="date" value={dataPagamento} onChange={e => setDataPagamento(e.target.value)} />
          </label>
        )}

        <ApostinhaCampos apostas={apostas} onChange={mudarApostas} mostrarIncompletas={tentou} disabled={salvando} />

        <div className="sticky -bottom-4 -mx-6 -mb-4 px-6 py-3 bg-background-light dark:bg-[#1c2e24] border-t border-gray-200 dark:border-white/10 flex flex-col gap-2">
          {erro && <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">{erro}</p>}
          <div className="flex justify-between text-sm">
            <span>{apostas.length} apostas × {moeda(valorAposta)}</span>
            <strong>{moeda(apostas.length * Number(valorAposta))}</strong>
          </div>
          <button type="submit" disabled={salvando} className="h-12 rounded-xl bg-primary-dark text-white font-bold disabled:opacity-60">
            {salvando ? 'Salvando...' : 'Salvar'}
          </button>
        </div>
      </form>
    </ApostinhaModal>
  );
};
