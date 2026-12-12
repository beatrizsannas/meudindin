import React, { useEffect } from 'react';

export const Moldura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="h-full w-full overflow-y-auto overflow-x-hidden bg-background-light dark:bg-background-dark">
    <main className="mx-auto w-full max-w-lg px-4 py-6 pb-12 text-gray-900 dark:text-white">
      <p className="flex items-center justify-center gap-2 mb-5 text-sm font-extrabold text-primary-dark dark:text-green-300">
        <span aria-hidden="true" className="material-symbols-outlined icon-filled">school</span>
        Meu Dindin · Aulões
      </p>
      {children}
    </main>
  </div>
);

export const Aviso: React.FC<{ icone: string; titulo: string; texto: string; alerta?: boolean; children?: React.ReactNode }> = ({ icone, titulo, texto, alerta, children }) => (
  <div role={alerta ? 'alert' : undefined} className="flex flex-col items-center gap-3 text-center rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-8">
    <span aria-hidden="true" className="material-symbols-outlined text-[48px] text-gray-500 dark:text-gray-300">{icone}</span>
    <h1 className="text-xl font-extrabold">{titulo}</h1>
    <p className="text-sm text-gray-600 dark:text-gray-300">{texto}</p>
    {children}
  </div>
);

export const Carregando: React.FC<{ texto: string }> = ({ texto }) => (
  <div role="status" className="flex flex-col items-center gap-3 py-20">
    <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
    <span className="text-sm text-gray-600 dark:text-gray-300">{texto}</span>
  </div>
);

/** O app bloqueia o zoom; nas páginas públicas ele é liberado (WCAG 1.4.4) e o título é ajustado. */
export const usePaginaPublica = (titulo: string) => {
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    const original = meta?.getAttribute('content') ?? '';
    meta?.setAttribute('content', 'width=device-width, initial-scale=1.0');
    const tituloOriginal = document.title;
    document.title = titulo;
    return () => {
      meta?.setAttribute('content', original);
      document.title = tituloOriginal;
    };
  }, [titulo]);
};

export const DisciplinasLista: React.FC<{ disciplinas: string[] }> = ({ disciplinas }) => (
  <ul aria-label="Disciplinas" className="flex flex-wrap gap-1.5">
    {disciplinas.map(d => <li key={d} className="rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-900 dark:text-emerald-200 px-3 py-1 text-xs font-bold">{d}</li>)}
  </ul>
);
