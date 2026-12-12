import React, { useEffect, useId, useRef, useState } from 'react';

// Calendário e seletor de horário no visual do app (os nativos do navegador não seguem o design).

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const DIAS_LONGOS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const p2 = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${p2(m + 1)}-${p2(d)}`;
const doIso = (s: string) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), 12);
const hojeIso = () => { const d = new Date(); return iso(d.getFullYear(), d.getMonth(), d.getDate()); };

const estiloCampo = (invalido?: boolean) =>
  `flex h-12 w-full items-center justify-between gap-2 rounded-xl border-2 bg-white dark:bg-surface-dark px-4 text-left font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 ${invalido ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`;

/** Fecha ao clicar fora ou apertar Esc (sem fechar o modal que contém o campo). */
const useFechar = (aberto: boolean, fechar: () => void, raiz: React.RefObject<HTMLElement>) => {
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) fechar(); };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar(); } };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', tecla, true);
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla, true); };
  }, [aberto]); // eslint-disable-line react-hooks/exhaustive-deps
};

// ------------------------------------------------------------------ Data

interface PropsData {
  id?: string;
  valor: string;                 // AAAA-MM-DD ou ''
  onChange: (valor: string) => void;
  rotulo: string;
  min?: string;
  max?: string;
  invalido?: boolean;
  descrito?: string;
}

export const CampoData: React.FC<PropsData> = ({ id, valor, onChange, rotulo, min, max, invalido, descrito }) => {
  const uid = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const [aberto, setAberto] = useState(false);
  const inicial = valor || hojeIso();
  const [mes, setMes] = useState({ a: Number(inicial.slice(0, 4)), m: Number(inicial.slice(5, 7)) - 1 });
  const [foco, setFoco] = useState(inicial);
  const moverPorTeclado = useRef(false);

  const fechar = () => { setAberto(false); botao.current?.focus(); };
  useFechar(aberto, fechar, raiz);

  const abrir = () => {
    const base = valor || hojeIso();
    setMes({ a: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 });
    setFoco(base);
    moverPorTeclado.current = true;
    setAberto(v => !v);
  };

  useEffect(() => {
    if (aberto && moverPorTeclado.current) {
      document.getElementById(`${uid}-${foco}`)?.focus();
      moverPorTeclado.current = false;
    }
  }, [aberto, foco, mes]); // eslint-disable-line react-hooks/exhaustive-deps

  const bloqueado = (d: string) => (!!min && d < min) || (!!max && d > max);
  const irMes = (delta: number) => setMes(({ a, m }) => { const x = new Date(a, m + delta, 1); return { a: x.getFullYear(), m: x.getMonth() }; });

  const mover = (dias: number) => {
    const d = doIso(foco); d.setDate(d.getDate() + dias);
    const novo = iso(d.getFullYear(), d.getMonth(), d.getDate());
    setFoco(novo);
    setMes({ a: d.getFullYear(), m: d.getMonth() });
    moverPorTeclado.current = true;
  };

  const teclas = (e: React.KeyboardEvent) => {
    const passo: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    if (e.key in passo) { e.preventDefault(); mover(passo[e.key]); }
  };

  const primeiro = new Date(mes.a, mes.m, 1).getDay();
  const total = new Date(mes.a, mes.m + 1, 0).getDate();
  const celulas: (number | null)[] = [...Array(primeiro).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  const semanas: (number | null)[][] = [];
  for (let i = 0; i < celulas.length; i += 7) {
    const linha = celulas.slice(i, i + 7);
    while (linha.length < 7) linha.push(null);
    semanas.push(linha);
  }
  const hoje = hojeIso();
  const mostrado = valor ? `${valor.slice(8, 10)}/${valor.slice(5, 7)}/${valor.slice(0, 4)}` : '';
  // o dia que recebe Tab: o focado, se estiver neste mês; senão o dia 1
  const alvoTab = foco.slice(0, 7) === `${mes.a}-${p2(mes.m + 1)}` ? foco : iso(mes.a, mes.m, 1);

  return (
    <div ref={raiz} className="relative">
      <button ref={botao} id={id} type="button" onClick={abrir} aria-haspopup="dialog" aria-expanded={aberto}
        aria-invalid={invalido || undefined} aria-describedby={descrito}
        aria-label={`${rotulo}${mostrado ? `: ${mostrado}` : ': nenhuma data escolhida'}`} className={estiloCampo(invalido)}>
        <span className={mostrado ? '' : 'font-normal text-gray-500 dark:text-gray-400'}>{mostrado || 'Selecione a data'}</span>
        <span aria-hidden="true" className="material-symbols-outlined text-[20px] shrink-0">calendar_month</span>
      </button>
      {aberto && (
        <div role="dialog" aria-label={`Escolher ${rotulo.toLowerCase()}`} className="absolute left-0 z-30 mt-2 w-[19rem] max-w-full rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-3 shadow-xl">
          <div className="flex items-center justify-between gap-2 mb-2">
            <button type="button" onClick={() => irMes(-1)} aria-label="Mês anterior" className="size-10 rounded-full flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800">
              <span aria-hidden="true" className="material-symbols-outlined">chevron_left</span>
            </button>
            <p aria-live="polite" className="font-extrabold">{MESES[mes.m].charAt(0).toUpperCase() + MESES[mes.m].slice(1)} de {mes.a}</p>
            <button type="button" onClick={() => irMes(1)} aria-label="Próximo mês" className="size-10 rounded-full flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800">
              <span aria-hidden="true" className="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
          <div role="grid" aria-label={`${MESES[mes.m]} de ${mes.a}`} onKeyDown={teclas}>
            <div role="row" className="grid grid-cols-7 mb-1">
              {DIAS.map((d, i) => <span key={i} role="columnheader" aria-label={DIAS_LONGOS[i]} className="h-8 flex items-center justify-center text-xs font-bold text-gray-600 dark:text-gray-300">{d}</span>)}
            </div>
            <div className="flex flex-col gap-y-1">
              {semanas.map((semana, w) => (
                <div key={w} role="row" className="grid grid-cols-7">
                  {semana.map((dia, i) => {
                    if (dia === null) return <span key={`v${i}`} role="gridcell" aria-hidden="true" />;
                    const d = iso(mes.a, mes.m, dia);
                    const sel = d === valor;
                    const off = bloqueado(d);
                    return (
                      <button
                        key={d}
                        id={`${uid}-${d}`}
                        type="button"
                        role="gridcell"
                        tabIndex={d === alvoTab ? 0 : -1}
                        disabled={off}
                        aria-selected={sel}
                        aria-current={d === hoje ? 'date' : undefined}
                        aria-label={`${dia} de ${MESES[mes.m]} de ${mes.a}`}
                        onClick={() => { onChange(d); fechar(); }}
                        className={`mx-auto size-10 rounded-full text-sm font-bold flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed
                          ${sel ? 'bg-primary-dark text-white' : d === hoje ? 'border-2 border-primary-dark text-primary-dark dark:text-green-300 dark:border-green-300' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}
                      >
                        {dia}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex justify-between">
            <button type="button" onClick={() => { onChange(''); fechar(); }} className="h-10 px-3 rounded-xl text-sm font-bold text-gray-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800">Limpar</button>
            <button type="button" disabled={bloqueado(hoje)} onClick={() => { onChange(hoje); fechar(); }} className="h-10 px-3 rounded-xl text-sm font-bold text-primary-dark dark:text-green-300 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40">Hoje</button>
          </div>
        </div>
      )}
    </div>
  );
};

// ------------------------------------------------------------------ Horário

export const horarioValido = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

const mascaraHora = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
};

interface PropsHora {
  id?: string;
  valor: string;                 // HH:MM (pode estar incompleto enquanto digita)
  onChange: (valor: string) => void;
  rotulo: string;
  invalido?: boolean;
  descrito?: string;
}

const HORAS = Array.from({ length: 24 }, (_, i) => p2(i));
const MINUTOS = Array.from({ length: 12 }, (_, i) => p2(i * 5));

export const CampoHora: React.FC<PropsHora> = ({ id, valor, onChange, rotulo, invalido, descrito }) => {
  const raiz = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const [aberto, setAberto] = useState(false);
  useFechar(aberto, () => { setAberto(false); entrada.current?.focus(); }, raiz);

  const [hh, mm] = horarioValido(valor) ? valor.split(':') : ['', ''];
  const escolher = (h: string, m: string) => onChange(`${h || '00'}:${m || '00'}`);
  const minutos = mm && !MINUTOS.includes(mm) ? [...MINUTOS, mm].sort() : MINUTOS;

  const coluna = (titulo: string, itens: string[], atual: string, aoEscolher: (v: string) => void) => (
    <div className="flex-1 min-w-0">
      <p className="text-xs font-bold text-gray-600 dark:text-gray-300 text-center mb-1">{titulo}</p>
      <ul aria-label={titulo} className="max-h-52 overflow-y-auto flex flex-col gap-1 pr-1">
        {itens.map(v => (
          <li key={v}>
            <button type="button" aria-pressed={v === atual} onClick={() => aoEscolher(v)}
              className={`w-full h-10 rounded-xl text-sm font-bold ${v === atual ? 'bg-primary-dark text-white' : 'hover:bg-gray-100 dark:hover:bg-gray-800'}`}>{v}</button>
          </li>
        ))}
      </ul>
    </div>
  );

  return (
    <div ref={raiz} className="relative">
      <div className="relative">
        <input
          ref={entrada}
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder="00:00"
          maxLength={5}
          value={valor}
          aria-label={undefined}
          aria-invalid={invalido || undefined}
          aria-describedby={descrito}
          onChange={e => onChange(mascaraHora(e.target.value))}
          className={`${estiloCampo(invalido)} pr-12`}
        />
        <button type="button" onClick={() => setAberto(v => !v)} aria-haspopup="dialog" aria-expanded={aberto} aria-label={`Escolher ${rotulo.toLowerCase()} na lista`}
          className="absolute right-1 top-1 size-10 rounded-lg flex items-center justify-center hover:bg-gray-100 dark:hover:bg-gray-800">
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">schedule</span>
        </button>
      </div>
      {aberto && (
        <div role="dialog" aria-label={`Escolher ${rotulo.toLowerCase()}`} className="absolute right-0 z-30 mt-2 w-60 max-w-full rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-3 shadow-xl">
          <div className="flex gap-2">
            {coluna('Hora', HORAS, hh, h => escolher(h, mm))}
            {coluna('Minuto', minutos, mm, m => escolher(hh, m))}
          </div>
          <button type="button" onClick={() => { setAberto(false); entrada.current?.focus(); }} className="mt-3 w-full h-10 rounded-xl bg-primary-dark text-white text-sm font-bold">Pronto</button>
        </div>
      )}
    </div>
  );
};
