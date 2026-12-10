import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import ApostinhaCampos from './ApostinhaCampos';
import {
  ApostaForm, MIN_APOSTAS, apostasValidas, apostasVazias, moeda, novoId, paraEnvio,
} from '../lib/apostinha';

interface InfoBolao { titulo: string; valor_aposta: number; aberto: boolean }
interface Comprovante {
  nome: string;
  quantidade_apostas: number;
  valor_total: number;
  protocolo: string;
  ja_registrado: boolean;
}
interface Rascunho { envioId: string; nome: string; apostas: ApostaForm[]; comprovante: Comprovante | null }

const novoRascunho = (): Rascunho => ({ envioId: novoId(), nome: '', apostas: apostasVazias(), comprovante: null });

// O rascunho fica no navegador: recarregar a página não apaga o que foi digitado
// nem gera um segundo envio.
const lerRascunho = (chave: string): Rascunho => {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(chave) || 'null');
    if (salvo?.envioId && Array.isArray(salvo.apostas)) return salvo;
  } catch { /* armazenamento indisponível */ }
  return novoRascunho();
};

const Moldura: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="h-full w-full overflow-y-auto overflow-x-hidden bg-background-light dark:bg-background-dark">
    <main className="mx-auto w-full max-w-lg px-4 py-6 pb-12 text-gray-900 dark:text-white">
      <p className="flex items-center justify-center gap-2 mb-5 text-sm font-extrabold text-primary-dark dark:text-green-300">
        <span aria-hidden="true" className="material-symbols-outlined icon-filled">savings</span>
        Meu Dindin · Apostinha
      </p>
      {children}
    </main>
  </div>
);

const Aviso: React.FC<{ icone: string; titulo: string; texto: string; children?: React.ReactNode }> = ({ icone, titulo, texto, children }) => (
  <div className="flex flex-col items-center gap-3 text-center rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-8">
    <span aria-hidden="true" className="material-symbols-outlined text-[48px] text-gray-500 dark:text-gray-300">{icone}</span>
    <h1 className="text-xl font-extrabold">{titulo}</h1>
    <p className="text-sm text-gray-600 dark:text-gray-300">{texto}</p>
    {children}
  </div>
);

const CHAVE_PIX = 'enviarpixprabia@gmail.com';
const PRAZO_PAGAMENTO = '20 de dezembro';

const PagamentoPix: React.FC<{ valor: number }> = ({ valor }) => {
  const [situacao, setSituacao] = useState<'' | 'copiada' | 'falha'>('');

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(CHAVE_PIX);
      setSituacao('copiada');
    } catch {
      setSituacao('falha');
    }
  };

  return (
    <section aria-labelledby="pagamento-titulo" className="w-full flex flex-col gap-3 rounded-2xl border-2 border-primary bg-primary/5 dark:bg-primary/10 p-4">
      <h2 id="pagamento-titulo" className="text-base font-extrabold">Agora falta o pagamento</h2>
      <p className="text-sm">
        Faça um Pix de <strong>{moeda(valor)}</strong> até <strong>{PRAZO_PAGAMENTO}</strong>.
      </p>
      <div className="rounded-xl bg-white dark:bg-background-dark border border-gray-200 dark:border-white/10 p-3">
        <p className="text-xs text-gray-600 dark:text-gray-300">Chave Pix (e-mail)</p>
        <p className="font-bold break-all select-all">{CHAVE_PIX}</p>
      </div>
      <button
        type="button"
        onClick={copiar}
        className="h-12 rounded-xl bg-primary-dark text-white font-bold flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <span aria-hidden="true" className="material-symbols-outlined text-[20px]">{situacao === 'copiada' ? 'check' : 'content_copy'}</span>
        {situacao === 'copiada' ? 'Chave copiada!' : 'Copiar chave Pix'}
      </button>
      {situacao === 'falha' && (
        <p role="alert" className="text-sm font-semibold text-red-700 dark:text-red-400">
          Não foi possível copiar. Toque na chave acima para selecionar e copiar.
        </p>
      )}
      <p role="status" className="sr-only">{situacao === 'copiada' ? 'Chave Pix copiada' : ''}</p>
      <p className="text-sm font-semibold">Depois de pagar, envie o comprovante pelo WhatsApp.</p>
    </section>
  );
};

const ApostinhaPublica: React.FC = () => {
  const { token = '' } = useParams();
  const chave = `apostinha:${token}`;

  const [info, setInfo] = useState<InfoBolao | null>(null);
  const [carga, setCarga] = useState<'carregando' | 'ok' | 'indisponivel' | 'falha'>('carregando');
  const [rascunho, setRascunho] = useState<Rascunho>(() => lerRascunho(chave));
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const emEnvio = useRef(false);
  const nomeRef = useRef<HTMLInputElement>(null);
  const sucessoRef = useRef<HTMLHeadingElement>(null);

  const { nome, apostas, comprovante } = rascunho;
  const nomeInvalido = nome.trim().length < 2;

  const carregar = async () => {
    setCarga('carregando');
    const { data, error } = await supabase.rpc('apostinha_publica', { p_token: token });
    if (error) setCarga('falha');
    else if (!data) setCarga('indisponivel');
    else { setInfo(data as InfoBolao); setCarga('ok'); }
  };

  useEffect(() => { carregar(); }, [token]);

  useEffect(() => {
    try { sessionStorage.setItem(chave, JSON.stringify(rascunho)); } catch { /* ignora */ }
  }, [chave, rascunho]);

  // O app bloqueia o zoom; nesta página ele é liberado (WCAG 1.4.4).
  useEffect(() => {
    const meta = document.querySelector('meta[name="viewport"]');
    const original = meta?.getAttribute('content') ?? '';
    meta?.setAttribute('content', 'width=device-width, initial-scale=1.0');
    const tituloOriginal = document.title;
    document.title = 'Apostinha · Meu Dindin';
    return () => {
      meta?.setAttribute('content', original);
      document.title = tituloOriginal;
    };
  }, []);

  useEffect(() => { if (comprovante) sucessoRef.current?.focus(); }, [comprovante?.protocolo]);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emEnvio.current) return;
    setTentou(true);
    setErro('');

    if (nomeInvalido) {
      setErro('Digite seu nome completo.');
      nomeRef.current?.focus();
      return;
    }
    if (!apostasValidas(apostas)) {
      setErro('Há apostas incompletas ou com dezenas inválidas. Corrija os campos destacados.');
      setTimeout(() => document.querySelector<HTMLInputElement>('input[data-dezena][aria-invalid="true"]')?.focus(), 0);
      return;
    }

    emEnvio.current = true;
    setEnviando(true);
    try {
      const { data, error } = await supabase.rpc('apostinha_enviar', {
        p_token: token,
        p_envio_id: rascunho.envioId,
        p_nome: nome.trim(),
        p_apostas: paraEnvio(apostas),
      });
      if (error) {
        // P0001 = mensagem de validação escrita no banco; o resto é falha técnica
        setErro(error.code === 'P0001'
          ? error.message
          : 'Não foi possível enviar. Verifique sua conexão e toque em enviar novamente: suas apostas não serão duplicadas.');
        if (error.code === 'P0001') carregar();
        return;
      }
      setRascunho(r => ({ ...r, comprovante: data as Comprovante }));
    } finally {
      emEnvio.current = false;
      setEnviando(false);
    }
  };

  const outraParticipacao = () => {
    setRascunho(novoRascunho());
    setTentou(false);
    setErro('');
  };

  if (comprovante) {
    return (
      <Moldura>
        <div className="flex flex-col items-center gap-4 text-center rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-6">
          <span aria-hidden="true" className="material-symbols-outlined icon-filled text-[56px] text-primary dark:text-green-300">check_circle</span>
          <h1 ref={sucessoRef} tabIndex={-1} className="text-xl font-extrabold focus:outline-none">
            Suas apostas foram recebidas com sucesso! 🍀
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">Boa sorte!</p>
          <PagamentoPix valor={comprovante.valor_total} />
          {comprovante.ja_registrado && (
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
              Este envio já tinha sido registrado. Os dados abaixo são os que o organizador recebeu.
            </p>
          )}
          <dl className="w-full divide-y divide-gray-200 dark:divide-white/10 text-sm text-left">
            {[
              ['Nome', comprovante.nome],
              ['Quantidade de apostas', String(comprovante.quantidade_apostas)],
              ['Valor total', moeda(comprovante.valor_total)],
              ['Protocolo', comprovante.protocolo],
            ].map(([rotulo, valor]) => (
              <div key={rotulo} className="flex justify-between gap-4 py-3">
                <dt className="text-gray-600 dark:text-gray-300">{rotulo}</dt>
                <dd className="font-bold text-right break-all">{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-gray-600 dark:text-gray-300">Tire um print desta tela para guardar o protocolo.</p>
          {info?.aberto && (
            <button
              type="button"
              onClick={outraParticipacao}
              className="text-sm font-bold text-primary-dark dark:text-green-300 underline underline-offset-4 p-2"
            >
              Enviar outra participação
            </button>
          )}
        </div>
      </Moldura>
    );
  }

  if (carga === 'carregando') {
    return (
      <Moldura>
        <div role="status" className="flex flex-col items-center gap-3 py-20">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-primary" />
          <span className="text-sm text-gray-600 dark:text-gray-300">Carregando bolão...</span>
        </div>
      </Moldura>
    );
  }

  if (carga === 'falha') {
    return (
      <Moldura>
        <Aviso icone="wifi_off" titulo="Não foi possível carregar" texto="Verifique sua conexão e tente novamente.">
          <button type="button" onClick={carregar} className="h-12 px-6 rounded-xl bg-primary-dark text-white font-bold">
            Tentar novamente
          </button>
        </Aviso>
      </Moldura>
    );
  }

  if (carga === 'indisponivel' || !info) {
    return (
      <Moldura>
        <Aviso icone="link_off" titulo="Link indisponível" texto="Este link não existe ou foi desativado. Peça um novo ao organizador do bolão." />
      </Moldura>
    );
  }

  if (!info.aberto) {
    return (
      <Moldura>
        <Aviso icone="lock" titulo="Bolão encerrado" texto={`O bolão "${info.titulo}" não está mais recebendo apostas.`} />
      </Moldura>
    );
  }

  const total = apostas.length * Number(info.valor_aposta);

  return (
    <Moldura>
      <header className="rounded-3xl bg-primary-dark text-white p-6 text-center">
        <span aria-hidden="true" className="material-symbols-outlined text-[40px]">casino</span>
        <h1 className="text-3xl font-extrabold tracking-tight">{info.titulo}</h1>
        <p className="mt-2 inline-block rounded-full bg-white px-4 py-1.5 text-sm font-extrabold text-primary-dark">
          {moeda(info.valor_aposta)} por aposta
        </p>
      </header>

      <section aria-label="Instruções" className="mt-4 flex flex-col gap-2 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
        <p className="font-bold">Escolha seus números para participar!</p>
        <p>Cada aposta deve ter exatamente <strong>6 números diferentes, entre 01 e 60</strong>. Exemplo: <span className="font-bold tabular-nums whitespace-nowrap">05 - 12 - 23 - 34 - 45 - 58</span></p>
        <p>Cada jogo custa {moeda(info.valor_aposta)}. Você pode cadastrar quantas apostas quiser, mas é necessário preencher <strong>pelo menos {MIN_APOSTAS}</strong> para enviar.</p>
      </section>

      <form onSubmit={enviar} noValidate className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="apostinha-nome" className="text-sm font-bold">Nome do participante (obrigatório)</label>
          <input
            id="apostinha-nome"
            ref={nomeRef}
            value={nome}
            onChange={e => setRascunho(r => ({ ...r, nome: e.target.value }))}
            placeholder="Digite seu nome completo"
            autoComplete="name"
            maxLength={80}
            required
            disabled={enviando}
            aria-invalid={(tentou && nomeInvalido) || undefined}
            aria-describedby={tentou && nomeInvalido ? 'apostinha-nome-erro' : undefined}
            className={`h-12 w-full rounded-xl border-2 bg-white dark:bg-surface-dark px-4 font-medium text-gray-900 dark:text-white placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-primary ${tentou && nomeInvalido ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`}
          />
          {tentou && nomeInvalido && (
            <p id="apostinha-nome-erro" className="text-xs font-semibold text-red-700 dark:text-red-400">Digite seu nome completo.</p>
          )}
        </div>

        <h2 className="text-base font-extrabold mt-2">Suas apostas</h2>
        <ApostinhaCampos
          apostas={apostas}
          onChange={novas => setRascunho(r => ({ ...r, apostas: novas }))}
          mostrarIncompletas={tentou}
          disabled={enviando}
        />

        <section aria-labelledby="apostinha-resumo" className="rounded-2xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-4">
          <h2 id="apostinha-resumo" className="text-base font-extrabold mb-2">Resumo</h2>
          <dl className="text-sm flex flex-col gap-1">
            <div className="flex justify-between gap-4"><dt className="text-gray-600 dark:text-gray-300">Participante</dt><dd className="font-bold text-right break-all">{nome.trim() || '—'}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-600 dark:text-gray-300">Quantidade de apostas</dt><dd className="font-bold">{apostas.length}</dd></div>
            <div className="flex justify-between"><dt className="text-gray-600 dark:text-gray-300">Valor por aposta</dt><dd className="font-bold">{moeda(info.valor_aposta)}</dd></div>
          </dl>
          <div aria-live="polite" className="mt-3 pt-3 border-t border-gray-200 dark:border-white/10 flex justify-between items-end">
            <span className="text-sm font-bold">Total a pagar</span>
            <span className="text-2xl font-extrabold text-primary-dark dark:text-green-300">{moeda(total)}</span>
          </div>
          <p className="text-xs text-right text-gray-600 dark:text-gray-300">{apostas.length} apostas × {moeda(info.valor_aposta)}</p>
        </section>

        {erro && (
          <p role="alert" className="rounded-xl bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300 text-sm font-semibold p-3">{erro}</p>
        )}

        <button
          type="submit"
          disabled={enviando}
          className="h-14 rounded-xl bg-primary-dark text-white text-base font-extrabold shadow-lg flex items-center justify-center gap-2 active:scale-[0.98] transition-transform focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-70"
        >
          {enviando && <span aria-hidden="true" className="size-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
          {enviando ? 'Enviando...' : 'Enviar minhas apostas'}
        </button>
      </form>
    </Moldura>
  );
};

export default ApostinhaPublica;
