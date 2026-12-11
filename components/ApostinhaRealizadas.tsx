import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { moeda, ordenarDezenas } from '../lib/apostinha';

interface Dados {
  titulo: string;
  valor_aposta: number;
  realizada_em: string;
  total_apostas: number;
  valor_total: number;
  apostas: number[][];
}

// Página pública (sem login): mostra só as dezenas e o valor total, nunca nomes.
const ApostinhaRealizadas: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [dados, setDados] = useState<Dados | null>(null);
  const [estado, setEstado] = useState<'carregando' | 'ok' | 'indisponivel' | 'erro'>('carregando');

  useEffect(() => {
    let ativo = true;
    setEstado('carregando');
    supabase.rpc('apostinha_apostas_publicas', { p_token: token }).then(({ data, error }) => {
      if (!ativo) return;
      if (error) return setEstado('erro');
      if (!data) return setEstado('indisponivel');
      setDados(data as Dados);
      setEstado('ok');
    });
    return () => { ativo = false; };
  }, [token]);

  return (
    <div className="h-full w-full overflow-y-auto overflow-x-hidden bg-background-light dark:bg-background-dark">
      <main className="mx-auto w-full max-w-lg px-4 py-6 pb-12 text-gray-900 dark:text-white">
        <p className="flex items-center justify-center gap-2 mb-5 text-sm font-extrabold text-primary-dark dark:text-green-300">
          <span aria-hidden="true" className="material-symbols-outlined icon-filled">savings</span>
          Meu Dindin · Apostinha
        </p>

        {estado === 'carregando' && <p role="status" className="text-center text-sm">Carregando apostas…</p>}

        {(estado === 'indisponivel' || estado === 'erro') && (
          <div role={estado === 'erro' ? 'alert' : undefined} className="flex flex-col items-center gap-3 text-center rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-8">
            <h1 className="text-xl font-extrabold">{estado === 'erro' ? 'Não foi possível carregar' : 'Apostas ainda não disponíveis'}</h1>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {estado === 'erro'
                ? 'Verifique sua conexão e tente de novo.'
                : 'O organizador ainda não confirmou que a aposta foi realizada, ou este link foi desativado.'}
            </p>
          </div>
        )}

        {estado === 'ok' && dados && (
          <div className="flex flex-col gap-4">
            <div className="text-center">
              <h1 className="text-2xl font-extrabold">{dados.titulo}</h1>
              <p className="text-sm text-gray-600 dark:text-gray-300">
                Aposta realizada em {new Date(dados.realizada_em).toLocaleDateString('pt-BR')}
              </p>
            </div>

            <dl className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-4">
                <dt className="text-sm font-bold text-gray-600 dark:text-gray-300">Total de apostas</dt>
                <dd className="text-2xl font-extrabold">{dados.total_apostas}</dd>
              </div>
              <div className="rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-4">
                <dt className="text-sm font-bold text-gray-600 dark:text-gray-300">Valor total apostado</dt>
                <dd className="text-2xl font-extrabold">{moeda(dados.valor_total)}</dd>
              </div>
            </dl>

            <section aria-labelledby="titulo-dezenas" className="rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-4">
              <h2 id="titulo-dezenas" className="text-base font-extrabold mb-3">Dezenas escolhidas</h2>
              <ol className="flex flex-col gap-2">
                {dados.apostas.map((dezenas, i) => (
                  <li key={i} className="flex items-center gap-3">
                    <span className="w-8 shrink-0 text-right text-xs font-bold text-gray-600 dark:text-gray-300">{i + 1}.</span>
                    <span className="flex flex-wrap gap-1.5" aria-label={`Aposta ${i + 1}: ${ordenarDezenas(dezenas).join(', ')}`}>
                      {ordenarDezenas(dezenas).map(d => (
                        <span key={d} aria-hidden="true" className="inline-flex items-center justify-center size-9 rounded-full bg-primary-dark text-white text-sm font-extrabold">{d}</span>
                      ))}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export default ApostinhaRealizadas;
