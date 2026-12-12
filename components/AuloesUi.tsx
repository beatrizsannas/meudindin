import React, { useState } from 'react';
import { StatusPagamento, SituacaoAulao, ROTULO_SITUACAO } from '../lib/auloes';

export const cartao = 'rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-4';
export const botaoSecundario = 'inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-100 text-sm font-bold hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50';
export const botaoPrincipal = 'inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-xl bg-primary-dark text-white text-sm font-bold shadow-sm disabled:opacity-50';
export const campoBusca = 'h-10 flex-1 rounded-xl border-gray-300 dark:border-gray-600 bg-white dark:bg-background-dark text-sm';

export const Icone: React.FC<{ nome: string; className?: string }> = ({ nome, className = '' }) => (
  <span aria-hidden="true" className={`material-symbols-outlined text-[18px] ${className}`}>{nome}</span>
);

export const SeloPagamento: React.FC<{ status: StatusPagamento }> = ({ status }) => (
  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${status === 'pago'
    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
    : 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300'}`}>
    <Icone nome={status === 'pago' ? 'check_circle' : 'schedule'} className="!text-[14px]" />
    {status === 'pago' ? 'Pago' : 'Pendente'}
  </span>
);

const CORES_SITUACAO: Record<SituacaoAulao, string> = {
  ativo: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  lotado: 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200',
  encerrado: 'bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100',
  rascunho: 'bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-200',
};

export const SeloSituacao: React.FC<{ situacao: SituacaoAulao }> = ({ situacao }) => (
  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${CORES_SITUACAO[situacao]}`}>{ROTULO_SITUACAO[situacao]}</span>
);

/** Campo somente leitura com o link e os botões copiar / WhatsApp. */
export const LinkCompartilhavel: React.FC<{
  titulo: string;
  url: string;
  mensagemWhatsapp: string;
  aviso?: string;
  onToast: (texto: string, tipo: 'success' | 'warning') => void;
}> = ({ titulo, url, mensagemWhatsapp, aviso, onToast }) => {
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(url);
      onToast('Link copiado!', 'success');
    } catch {
      onToast('Não foi possível copiar. Selecione o link e copie manualmente.', 'warning');
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-xs font-bold text-gray-700 dark:text-gray-200">{titulo}</span>
        <input readOnly value={url} onFocus={e => e.target.select()} className="h-10 w-full rounded-xl border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-background-dark text-sm" />
      </label>
      {aviso && <p className="text-xs text-gray-600 dark:text-gray-300">{aviso}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={copiar} className={botaoSecundario}><Icone nome="content_copy" />Copiar link</button>
        <a href={`https://wa.me/?text=${encodeURIComponent(`${mensagemWhatsapp} ${url}`)}`} target="_blank" rel="noopener noreferrer" className={botaoSecundario}>
          <Icone nome="share" />WhatsApp
        </a>
      </div>
    </div>
  );
};

/** Botão de copiar com retorno visível ("Copiado!") e leitura para leitores de tela. */
export const BotaoCopiar: React.FC<{ texto: string; rotulo: string; className?: string }> = ({ texto, rotulo, className }) => {
  const [situacao, setSituacao] = useState<'' | 'copiada' | 'falha'>('');
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setSituacao('copiada');
    } catch {
      setSituacao('falha');
    }
  };
  return (
    <>
      <button type="button" onClick={copiar} className={className}>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{situacao === 'copiada' ? 'check' : 'content_copy'}</span>
        {situacao === 'copiada' ? 'Chave copiada!' : rotulo}
      </button>
      {situacao === 'falha' && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">Não foi possível copiar. Toque na chave acima para selecioná-la e copie.</p>
      )}
      <p role="status" className="sr-only">{situacao === 'copiada' ? 'Chave Pix copiada' : ''}</p>
    </>
  );
};
