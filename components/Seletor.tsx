import React, { useEffect, useId, useRef, useState } from 'react';

export interface OpcaoSeletor {
  valor: string;
  rotulo: string;
  detalhe?: string;
}

interface Props {
  opcoes: OpcaoSeletor[];
  valor: string;
  onChange: (valor: string) => void;
  /** Texto lido por leitores de tela, ex.: "Modalidade". */
  rotulo: string;
  /** Mostrado quando nenhuma opção está escolhida. */
  placeholder?: string;
  /** Estilo do botão: "campo" (formulários) ou "destaque" (cabeçalhos). */
  variante?: 'campo' | 'destaque' | 'filtro';
  invalido?: boolean;
  desabilitado?: boolean;
}

/** Lista suspensa no visual do app (a nativa do navegador não segue o design). */
const Seletor: React.FC<Props> = ({ opcoes, valor, onChange, rotulo, placeholder = 'Selecione', variante = 'destaque', invalido, desabilitado }) => {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const listaId = useId();
  const atual = opcoes.find(o => o.valor === valor);

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false); };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // não fecha o modal que contém o seletor
        e.preventDefault();
        e.stopPropagation();
        setAberto(false);
        botao.current?.focus();
      }
    };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla, true);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla, true); };
  }, [aberto]);

  const estilo = variante === 'filtro'
    ? 'h-10 rounded-xl border border-gray-300 dark:border-gray-600 bg-white dark:bg-background-dark px-3 text-sm font-semibold'
    : variante === 'campo'
    ? `h-12 rounded-xl border-2 bg-white dark:bg-surface-dark px-4 font-medium ${invalido ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`
    : 'h-10 rounded-xl bg-gray-100 dark:bg-gray-800 px-3 text-base font-extrabold hover:bg-gray-200 dark:hover:bg-gray-700';

  return (
    <div ref={raiz} className="relative">
      <button
        ref={botao}
        type="button"
        disabled={desabilitado}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? listaId : undefined}
        aria-label={`${rotulo}. ${atual ? `Atual: ${atual.rotulo}` : 'Nenhuma opção escolhida'}`}
        onClick={() => setAberto(v => !v)}
        className={`flex w-full items-center justify-between gap-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${estilo}`}
      >
        <span className={`truncate ${atual ? '' : 'text-gray-500 dark:text-gray-400 font-normal'}`}>{atual ? atual.rotulo : placeholder}</span>
        <span aria-hidden="true" className={`material-symbols-outlined text-[20px] shrink-0 transition-transform ${aberto ? 'rotate-180' : ''}`}>expand_more</span>
      </button>
      {aberto && (
        <ul id={listaId} role="listbox" aria-label={rotulo} className="absolute left-0 right-0 z-30 mt-2 max-h-64 overflow-y-auto rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-1.5 shadow-xl">
          {opcoes.map(o => {
            const ativo = o.valor === valor;
            return (
              <li key={o.valor} role="option" aria-selected={ativo}>
                <button
                  type="button"
                  autoFocus={ativo}
                  onClick={() => { onChange(o.valor); setAberto(false); botao.current?.focus(); }}
                  className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left hover:bg-gray-100 dark:hover:bg-gray-800 ${ativo ? 'bg-emerald-50 dark:bg-emerald-900/20' : ''}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{o.rotulo}</span>
                    {o.detalhe && <span className="block text-xs text-gray-600 dark:text-gray-300">{o.detalhe}</span>}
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

export default Seletor;
