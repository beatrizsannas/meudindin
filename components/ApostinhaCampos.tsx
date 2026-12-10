import React, { useRef } from 'react';
import {
  ApostaForm, MAX_APOSTAS, MIN_APOSTAS, doisDigitos, novaAposta, validarAposta,
} from '../lib/apostinha';

interface Props {
  apostas: ApostaForm[];
  onChange: (apostas: ApostaForm[]) => void;
  /** Depois de uma tentativa de envio, aponta também os campos vazios. */
  mostrarIncompletas: boolean;
  disabled?: boolean;
}

/** Blocos de apostas, usados na página pública e no painel. */
const ApostinhaCampos: React.FC<Props> = ({ apostas, onChange, mostrarIncompletas, disabled }) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const campos = (): HTMLInputElement[] =>
    Array.prototype.slice.call(containerRef.current?.querySelectorAll('input[data-dezena]') ?? []);

  const focarVizinho = (atual: HTMLInputElement, passo: 1 | -1) => {
    const lista = campos();
    lista[lista.indexOf(atual) + passo]?.focus();
  };

  const definir = (apostaId: string, dezenas: string[]) =>
    onChange(apostas.map(a => (a.id === apostaId ? { ...a, dezenas } : a)));

  const digitar = (aposta: ApostaForm, i: number, input: HTMLInputElement, apagando: boolean) => {
    let valor = input.value.replace(/\D/g, '').slice(0, 2);
    // 7, 8 e 9 não podem iniciar uma dezena válida: completa com zero
    const completaSozinho = !apagando && valor.length === 1 && Number(valor) >= 7;
    if (completaSozinho) valor = doisDigitos(valor);
    // atualiza o campo antes de mudar o foco: o onBlur lê o valor direto dele
    input.value = valor;
    definir(aposta.id, aposta.dezenas.map((d, j) => (j === i ? valor : d)));
    if (valor.length === 2 && Number(valor) >= 1 && Number(valor) <= 60) focarVizinho(input, 1);
  };

  const completar = (aposta: ApostaForm, i: number, valor: string) => {
    if (valor.length === 1 && valor !== '0') {
      definir(aposta.id, aposta.dezenas.map((d, j) => (j === i ? doisDigitos(valor) : d)));
    }
  };

  // permite colar "05 12 23 34 45 58" de uma vez
  const colar = (aposta: ApostaForm, i: number, e: React.ClipboardEvent) => {
    const numeros = e.clipboardData.getData('text').match(/\d{1,2}/g);
    if (!numeros || numeros.length < 2) return;
    e.preventDefault();
    const inicio = numeros.length >= 6 ? 0 : i;
    const dezenas = [...aposta.dezenas];
    numeros.slice(0, 6 - inicio).forEach((n, k) => { dezenas[inicio + k] = doisDigitos(n); });
    definir(aposta.id, dezenas);
  };

  const adicionar = () => onChange([...apostas, novaAposta()]);
  const remover = (id: string) => onChange(apostas.filter(a => a.id !== id));

  return (
    <div ref={containerRef} className="flex flex-col gap-3">
      {apostas.map((aposta, n) => {
        const erro = validarAposta(aposta.dezenas, mostrarIncompletas);
        const rotulo = `Aposta ${doisDigitos(n + 1)}`;
        const erroId = `erro-${aposta.id}`;
        return (
          <fieldset
            key={aposta.id}
            disabled={disabled}
            className={`min-w-0 rounded-2xl border bg-white dark:bg-surface-dark p-4 ${erro ? 'border-red-600 dark:border-red-400' : 'border-gray-200 dark:border-white/10'}`}
          >
            <legend className="sr-only">{rotulo}</legend>
            <div className="flex items-center justify-between mb-3 min-h-6">
              <span aria-hidden="true" className="text-sm font-bold text-gray-900 dark:text-white">{rotulo}</span>
              {apostas.length > MIN_APOSTAS && (
                <button
                  type="button"
                  onClick={() => remover(aposta.id)}
                  aria-label={`Remover ${rotulo}`}
                  className="flex items-center gap-1 text-xs font-bold text-red-700 dark:text-red-400 rounded-lg px-2 py-1 hover:bg-red-50 dark:hover:bg-red-900/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-600"
                >
                  <span aria-hidden="true" className="material-symbols-outlined text-[16px]">delete</span>
                  Remover
                </button>
              )}
            </div>
            <div className="grid grid-cols-6 gap-1.5 sm:gap-2">
              {aposta.dezenas.map((valor, i) => (
                <input
                  key={i}
                  data-dezena
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  autoComplete="off"
                  maxLength={2}
                  placeholder="––"
                  value={valor}
                  aria-label={`${rotulo}, dezena ${i + 1} de 6`}
                  aria-invalid={erro?.campos[i] || undefined}
                  aria-describedby={erro ? erroId : undefined}
                  onChange={e => digitar(aposta, i, e.target, !!(e.nativeEvent as InputEvent).inputType?.startsWith('delete'))}
                  onBlur={e => completar(aposta, i, e.target.value)}
                  onPaste={e => colar(aposta, i, e)}
                  onFocus={e => e.target.select()}
                  // tocar num campo já preenchido permite digitar por cima
                  onClick={e => e.currentTarget.select()}
                  onKeyDown={e => {
                    if (e.key === 'Backspace' && valor === '') { e.preventDefault(); focarVizinho(e.currentTarget, -1); }
                    if (e.key === 'Enter') { e.preventDefault(); focarVizinho(e.currentTarget, 1); }
                  }}
                  className={`w-full min-w-0 h-12 p-0 text-center text-lg font-bold tabular-nums rounded-full border-2 bg-gray-50 dark:bg-background-dark text-gray-900 dark:text-white placeholder:text-gray-400 focus:outline-none focus:border-primary-dark focus:ring-2 focus:ring-primary ${erro?.campos[i] ? 'border-red-600 dark:border-red-400' : 'border-gray-300 dark:border-gray-600'}`}
                />
              ))}
            </div>
            {erro && (
              <p id={erroId} role="alert" className="mt-2 flex items-center gap-1 text-xs font-semibold text-red-700 dark:text-red-400">
                <span aria-hidden="true" className="material-symbols-outlined text-[16px]">error</span>
                {erro.mensagem}
              </p>
            )}
          </fieldset>
        );
      })}

      <button
        type="button"
        onClick={adicionar}
        disabled={disabled || apostas.length >= MAX_APOSTAS}
        className="flex items-center justify-center gap-2 h-12 rounded-xl border-2 border-dashed border-primary text-primary-dark dark:text-green-300 font-bold text-sm hover:bg-primary/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
      >
        <span aria-hidden="true" className="material-symbols-outlined">add</span>
        Adicionar outra aposta
      </button>
    </div>
  );
};

export default ApostinhaCampos;
