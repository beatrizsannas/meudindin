import React, { useId, useRef, useState } from 'react';
import ApostinhaModal from './ApostinhaModal';
import Seletor from './Seletor';
import { CampoData } from './CamposData';
import { SeloPagamento } from './AuloesUi';
import { DadosInscricao } from '../hooks/useAuloes';
import {
  Aulao, Inscricao, ModalidadeInscricao, ROTULO_INSCRICAO, StatusPagamento, dataCurta, hoje, mascaraTelefone,
  moeda, nomeValido, novoId, telefoneValido, temOnline, temPresencial,
} from '../lib/auloes';

const campo = 'h-12 w-full rounded-xl border-2 bg-white dark:bg-surface-dark px-4 font-medium focus:outline-none focus:ring-2 focus:ring-primary';

// ------------------------------------------------------------------ Detalhes

interface DetalhesProps {
  inscricao: Inscricao;
  onClose: () => void;
  onEditar: () => void;
  onAlternarPagamento: () => void;
  onAlternarSituacao: () => void;
  ocupado: boolean;
}

export const DetalhesInscricao: React.FC<DetalhesProps> = ({ inscricao: i, onClose, onEditar, onAlternarPagamento, onAlternarSituacao, ocupado }) => (
  <ApostinhaModal titulo={i.nome} onClose={onClose}>
    <dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-gray-600 dark:text-gray-300">Telefone</dt><dd className="font-bold">{mascaraTelefone(i.telefone)}</dd></div>
      <div><dt className="text-gray-600 dark:text-gray-300">Modalidade</dt><dd className="font-bold">{ROTULO_INSCRICAO[i.modalidade]}</dd></div>
      <div><dt className="text-gray-600 dark:text-gray-300">Valor</dt><dd className="font-bold">{moeda(i.valor)}</dd></div>
      <div>
        <dt className="text-gray-600 dark:text-gray-300">Pagamento</dt>
        <dd className="mt-0.5"><SeloPagamento status={i.status_pagamento} />{i.data_pagamento && <span className="ml-1 text-xs">em {dataCurta(i.data_pagamento)}</span>}</dd>
      </div>
      <div><dt className="text-gray-600 dark:text-gray-300">Inscrição</dt><dd className="font-bold">{i.status === 'ativa' ? 'Ativa' : i.cancelada_por_prazo ? 'Cancelada automaticamente (pagamento não feito no prazo)' : 'Cancelada'}</dd></div>
      <div><dt className="text-gray-600 dark:text-gray-300">Cadastro</dt><dd className="font-bold">{i.origem === 'publico' ? 'Link público' : 'Manual'} · {new Date(i.criado_em).toLocaleDateString('pt-BR')}</dd></div>
      <div className="col-span-2"><dt className="text-gray-600 dark:text-gray-300">Identificador</dt><dd className="font-bold">{i.protocolo}</dd></div>
    </dl>
    {i.status === 'ativa' && (
      <button type="button" onClick={onAlternarPagamento} disabled={ocupado} className="mt-4 w-full h-12 rounded-xl bg-primary-dark text-white font-bold disabled:opacity-60">
        {i.status_pagamento === 'pago' ? 'Marcar como pendente' : 'Marcar como pago'}
      </button>
    )}
    <div className="mt-2 grid grid-cols-2 gap-2">
      <button type="button" onClick={onEditar} className="h-11 rounded-xl bg-gray-200 dark:bg-gray-800 font-bold text-sm">Editar</button>
      <button type="button" onClick={onAlternarSituacao} disabled={ocupado}
        className={`h-11 rounded-xl font-bold text-sm disabled:opacity-60 ${i.status === 'ativa' ? 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300' : 'bg-gray-200 dark:bg-gray-800'}`}>
        {i.status === 'ativa' ? 'Cancelar inscrição' : 'Reativar inscrição'}
      </button>
    </div>
  </ApostinhaModal>
);

// ------------------------------------------------------------------ Formulário

interface FormProps {
  aulao: Aulao;
  inscricao: Inscricao | null;
  onClose: () => void;
  onSalvar: (d: DadosInscricao) => Promise<void>;
}

export const FormInscricao: React.FC<FormProps> = ({ aulao, inscricao, onClose, onSalvar }) => {
  const envioId = useRef(novoId()).current;
  const uid = useId();
  const [nome, setNome] = useState(inscricao?.nome ?? '');
  const [telefone, setTelefone] = useState(inscricao ? mascaraTelefone(inscricao.telefone) : '');
  const [modalidade, setModalidade] = useState<ModalidadeInscricao | ''>(
    inscricao?.modalidade ?? (aulao.modalidade === 'hibrido' ? '' : (aulao.modalidade as ModalidadeInscricao)));
  const [status, setStatus] = useState<StatusPagamento>(inscricao?.status_pagamento ?? 'pendente');
  const [data, setData] = useState(inscricao?.data_pagamento ?? hoje());
  const [tentou, setTentou] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  const opcoes = ([['presencial', temPresencial(aulao.modalidade)], ['online', temOnline(aulao.modalidade)]] as const)
    .filter(([, ok]) => ok).map(([m]) => ({ valor: m, rotulo: ROTULO_INSCRICAO[m] }));

  const erros: Record<string, string> = {};
  if (!nomeValido(nome)) erros.nome = 'Informe o nome completo (2 a 80 caracteres).';
  if (!telefoneValido(telefone)) erros.telefone = 'Informe um telefone com DDD.';
  if (!modalidade) erros.modalidade = 'Escolha a modalidade.';
  const e = (k: string) => (tentou ? erros[k] : undefined);

  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTentou(true);
    setErro('');
    if (Object.keys(erros).length || salvando || !modalidade) {
      setTimeout(() => (document.querySelector('dialog [aria-invalid="true"]') as HTMLElement | null)?.focus(), 0);
      return;
    }
    setSalvando(true);
    try {
      await onSalvar({
        inscricaoId: inscricao?.id ?? null, envioId, nome: nome.trim(), telefone, modalidade,
        status, dataPagamento: status === 'pago' ? data || hoje() : null,
      });
    } catch (x: any) {
      setErro(x.message || 'Não foi possível salvar.');
      setSalvando(false);
    }
  };

  return (
    <ApostinhaModal titulo={inscricao ? 'Editar participante' : 'Adicionar participante'} onClose={onClose}>
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}n`} className="text-sm font-bold">Nome completo</label>
          <input id={`${uid}n`} value={nome} maxLength={80} autoComplete="off" onChange={x => setNome(x.target.value)} aria-invalid={!!e('nome')}
            className={`${campo} ${e('nome') ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`} />
          {e('nome') && <span role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('nome')}</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${uid}t`} className="text-sm font-bold">Telefone / WhatsApp</label>
          <input id={`${uid}t`} type="tel" inputMode="tel" autoComplete="off" value={telefone} onChange={x => setTelefone(mascaraTelefone(x.target.value))} placeholder="(81) 99999-9999" aria-invalid={!!e('telefone')}
            className={`${campo} ${e('telefone') ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`} />
          {e('telefone') && <span role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('telefone')}</span>}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">Modalidade</span>
          <Seletor rotulo="Modalidade" variante="campo" placeholder="Selecione" opcoes={opcoes} valor={modalidade} invalido={!!e('modalidade')} onChange={v => setModalidade(v as ModalidadeInscricao)} />
          {e('modalidade') && <span role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('modalidade')}</span>}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-bold mb-1">Pagamento ({moeda(inscricao?.valor ?? aulao.valor)})</legend>
          <div className="grid grid-cols-2 gap-2">
            {(['pendente', 'pago'] as StatusPagamento[]).map(s => (
              <label key={s} className={`h-12 rounded-xl border-2 flex items-center justify-center gap-2 font-bold cursor-pointer focus-within:ring-2 focus-within:ring-primary ${status === s ? 'border-primary bg-primary/10' : 'border-gray-300 dark:border-gray-600'}`}>
                <input type="radio" name={`${uid}p`} checked={status === s} onChange={() => setStatus(s)} className="sr-only" />
                {s === 'pago' ? 'Pago' : 'Pendente'}
              </label>
            ))}
          </div>
          {status === 'pago' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${uid}d`} className="text-sm font-bold">Data do pagamento</label>
              <CampoData id={`${uid}d`} rotulo="Data do pagamento" valor={data} max={hoje()} onChange={setData} />
            </div>
          )}
        </fieldset>
        {erro && <p role="alert" className="rounded-xl bg-red-100 dark:bg-red-900/30 text-red-900 dark:text-red-200 p-3 text-sm font-bold">{erro}</p>}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="h-12 rounded-xl bg-gray-200 dark:bg-gray-800 font-bold">Cancelar</button>
          <button type="submit" disabled={salvando} className="h-12 rounded-xl bg-primary-dark text-white font-bold disabled:opacity-60">{salvando ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </form>
    </ApostinhaModal>
  );
};
