import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Aviso, Carregando, DisciplinasLista, Moldura, usePaginaPublica } from './AuloesPublicoUi';
import { Modalidade, Ocupacao, ROTULO_MODALIDADE, dataCurta, dataLonga, horario, restantes } from '../lib/auloes';

interface Dados {
  titulo: string;
  descricao: string;
  disciplinas: string[];
  data: string;
  hora_inicio: string;
  hora_fim: string;
  modalidade: Modalidade;
  encerrado: boolean;
  prazo_inscricao: string | null;
  total: number;
  presencial: Ocupacao | null;
  online: Ocupacao | null;
}

const ATUALIZA_A_CADA = 15_000;
const cartao = 'rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-5';

const Barra: React.FC<{ rotulo: string; o: Ocupacao }> = ({ rotulo, o }) => {
  const pct = o.vagas ? Math.min(Math.round((o.ocupadas / o.vagas) * 100), 100) : 0;
  const livres = restantes(o);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="flex justify-between gap-2 text-sm">
        <strong>{rotulo}</strong>
        <span>{o.vagas === null ? `${o.ocupadas} inscritos · sem limite de vagas` : `${o.ocupadas}/${o.vagas} vagas preenchidas`}</span>
      </p>
      {o.vagas !== null && (
        <>
          <div role="progressbar" aria-label={`${rotulo}: vagas preenchidas`} aria-valuemin={0} aria-valuemax={o.vagas} aria-valuenow={Math.min(o.ocupadas, o.vagas)} className="h-3 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
            <div className="h-full rounded-full bg-primary-dark" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-gray-600 dark:text-gray-300">{livres === 0 ? 'Vagas esgotadas' : `${livres} ${livres === 1 ? 'vaga disponível' : 'vagas disponíveis'}`}</p>
        </>
      )}
    </div>
  );
};

const AulaoAcompanhamento: React.FC = () => {
  const { token = '' } = useParams();
  usePaginaPublica('Participantes · Meu Dindin');
  const [dados, setDados] = useState<Dados | null>(null);
  const [carga, setCarga] = useState<'carregando' | 'ok' | 'indisponivel' | 'falha'>('carregando');

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('aulao_acompanhamento', { p_token: token });
    if (error) setCarga(c => (c === 'ok' ? c : 'falha')); // mantém os números já exibidos se uma atualização falhar
    else if (!data) setCarga('indisponivel');
    else { setDados(data as Dados); setCarga('ok'); }
  }, [token]);

  // Os números se atualizam sozinhos enquanto a página está aberta.
  useEffect(() => {
    setCarga('carregando');
    carregar();
    const t = setInterval(() => { if (!document.hidden) carregar(); }, ATUALIZA_A_CADA);
    const voltou = () => { if (!document.hidden) carregar(); };
    document.addEventListener('visibilitychange', voltou);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', voltou); };
  }, [carregar]);

  if (carga === 'carregando') return <Moldura><Carregando texto="Carregando..." /></Moldura>;
  if (carga === 'falha') {
    return (
      <Moldura>
        <Aviso alerta icone="wifi_off" titulo="Não foi possível carregar" texto="Verifique sua conexão e tente novamente.">
          <button type="button" onClick={() => { setCarga('carregando'); carregar(); }} className="h-12 px-6 rounded-xl bg-primary-dark text-white font-bold">Tentar novamente</button>
        </Aviso>
      </Moldura>
    );
  }
  if (carga === 'indisponivel' || !dados) return <Moldura><Aviso icone="link_off" titulo="Link indisponível" texto="Este link não existe ou foi desativado. Peça um novo ao organizador." /></Moldura>;

  const indicadores = [
    { rotulo: 'Total de participantes', valor: dados.total, icone: 'groups', destaque: true },
    ...(dados.presencial ? [{ rotulo: 'Presencial', valor: dados.presencial.ocupadas, icone: 'location_on', destaque: false }] : []),
    ...(dados.online ? [{ rotulo: 'Online', valor: dados.online.ocupadas, icone: 'videocam', destaque: false }] : []),
  ];

  return (
    <Moldura>
      <div className="flex flex-col gap-4">
        <section className={`${cartao} flex flex-col gap-3 !bg-primary-dark !text-white !border-transparent`}>
          <h1 className="text-2xl font-extrabold">{dados.titulo}</h1>
          <p className="text-sm font-semibold">{dataLonga(dados.data)} · {horario(dados)}</p>
          <p className="text-sm">{ROTULO_MODALIDADE[dados.modalidade]}</p>
          {dados.prazo_inscricao && <p className="text-sm font-semibold">Inscrições até {dataCurta(dados.prazo_inscricao)}</p>}
          <ul aria-label="Disciplinas" className="flex flex-wrap gap-1.5">
            {dados.disciplinas.map(d => <li key={d} className="rounded-full bg-white text-primary-dark px-3 py-1 text-xs font-bold">{d}</li>)}
          </ul>
        </section>

        {dados.encerrado && <p role="status" className="rounded-2xl bg-amber-100 dark:bg-amber-900/30 text-amber-900 dark:text-amber-200 p-3 text-sm font-bold text-center">As inscrições deste aulão foram encerradas.</p>}

        <dl className="grid grid-cols-2 gap-3">
          {indicadores.map(i => (
            <div key={i.rotulo} className={`${cartao} ${i.destaque ? 'col-span-2' : ''}`}>
              <dt className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
                <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-primary-dark dark:text-green-300">{i.icone}</span>
                {i.rotulo}
              </dt>
              <dd className="mt-1 text-3xl font-extrabold">{i.valor}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="vagas-titulo" className={`${cartao} flex flex-col gap-4`}>
          <h2 id="vagas-titulo" className="font-extrabold">Acompanhamento de vagas</h2>
          {dados.presencial && <Barra rotulo="Presencial" o={dados.presencial} />}
          {dados.online && <Barra rotulo="Online" o={dados.online} />}
          <p role="status" className="text-xs text-gray-600 dark:text-gray-300">Os números se atualizam automaticamente.</p>
        </section>
      </div>
    </Moldura>
  );
};

export default AulaoAcompanhamento;
