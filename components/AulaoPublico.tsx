import React, { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Aviso, Carregando, DisciplinasLista, Moldura, usePaginaPublica } from './AuloesPublicoUi';
import { BotaoCopiar } from './AuloesUi';
import Seletor from './Seletor';
import {
  Modalidade, ModalidadeInscricao, Ocupacao, ROTULO_INSCRICAO, ROTULO_MODALIDADE, dataLonga, esgotada, horario,
  dataCurta, mascaraTelefone, moeda, nomeValido, novoId, telefoneValido, textoVagas,
} from '../lib/auloes';

interface Info {
  titulo: string;
  descricao: string;
  disciplinas: string[];
  data: string;
  hora_inicio: string;
  hora_fim: string;
  modalidade: Modalidade;
  endereco: string | null;
  valor: number;
  prazo_inscricao: string | null;
  prazo_pagamento: string | null;
  prazo_encerrado: boolean;
  aberto: boolean;
  encerrado: boolean;
  presencial: Ocupacao | null;
  online: Ocupacao | null;
}
interface Comprovante {
  nome: string;
  modalidade: ModalidadeInscricao;
  valor: number;
  protocolo: string;
  chave_pix: string | null;
  titular_pix: string | null;
  prazo_pagamento: string | null;
  cancelada: boolean;
  ja_registrado: boolean;
}
interface Rascunho { envioId: string; nome: string; telefone: string; modalidade: ModalidadeInscricao | ''; comprovante: Comprovante | null }

const novoRascunho = (): Rascunho => ({ envioId: novoId(), nome: '', telefone: '', modalidade: '', comprovante: null });

// O rascunho fica no navegador: recarregar a página não apaga o que foi digitado
// nem gera uma segunda inscrição.
const lerRascunho = (chave: string): Rascunho => {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(chave) || 'null');
    if (salvo?.envioId && typeof salvo.nome === 'string') return salvo;
  } catch { /* armazenamento indisponível */ }
  return novoRascunho();
};

const campo = 'h-12 w-full rounded-xl border-2 bg-white dark:bg-surface-dark px-4 font-medium focus:outline-none focus:ring-2 focus:ring-primary';
const cartao = 'rounded-3xl bg-white dark:bg-surface-dark border border-gray-200 dark:border-white/10 p-5';

const AulaoPublico: React.FC = () => {
  const { token = '' } = useParams();
  const chave = `aulao:${token}`;
  usePaginaPublica('Inscrição · Meu Dindin');

  const [info, setInfo] = useState<Info | null>(null);
  const [carga, setCarga] = useState<'carregando' | 'ok' | 'indisponivel' | 'falha'>('carregando');
  const [rascunho, setRascunho] = useState<Rascunho>(() => lerRascunho(chave));
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const emEnvio = useRef(false);
  const nomeRef = useRef<HTMLInputElement>(null);
  const sucessoRef = useRef<HTMLHeadingElement>(null);
  const { nome, telefone, comprovante } = rascunho;

  const carregar = async () => {
    const { data, error } = await supabase.rpc('aulao_publico', { p_token: token });
    if (error) setCarga('falha');
    else if (!data) setCarga('indisponivel');
    else { setInfo(data as Info); setCarga('ok'); }
  };
  useEffect(() => { setCarga('carregando'); carregar(); }, [token]);
  useEffect(() => { try { sessionStorage.setItem(chave, JSON.stringify(rascunho)); } catch { /* ignora */ } }, [chave, rascunho]);
  useEffect(() => { if (comprovante) sucessoRef.current?.focus(); }, [comprovante?.protocolo]);

  // modalidades que a pessoa pode escolher
  const opcoes = info
    ? (['presencial', 'online'] as const).filter(m => info[m]).map(m => ({ m, ocup: info[m]!, cheia: esgotada(info[m]) }))
    : [];
  const livres = opcoes.filter(o => !o.cheia);
  // com uma única modalidade livre, ela já vem escolhida
  const modalidade: ModalidadeInscricao | '' =
    rascunho.modalidade && livres.some(o => o.m === rascunho.modalidade) ? rascunho.modalidade : livres.length === 1 ? livres[0].m : '';

  const erros: Record<string, string> = {};
  if (!nomeValido(nome)) erros.nome = 'Digite seu nome completo.';
  if (!telefoneValido(telefone)) erros.telefone = 'Digite um telefone com DDD, por exemplo (81) 99999-9999.';
  if (!modalidade) erros.modalidade = 'Escolha uma modalidade.';
  const e = (k: string) => (tentou ? erros[k] : undefined);
  const completo = Object.keys(erros).length === 0;

  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (emEnvio.current) return;
    setTentou(true);
    setErro('');
    if (!completo) {
      setTimeout(() => (document.querySelector('main [aria-invalid="true"]') as HTMLElement | null)?.focus(), 0);
      return;
    }
    emEnvio.current = true;
    setEnviando(true);
    try {
      const { data, error } = await supabase.rpc('aulao_inscrever', {
        p_token: token, p_envio_id: rascunho.envioId, p_nome: nome.trim(), p_telefone: telefone, p_modalidade: modalidade,
      });
      if (error) {
        // P0001 = mensagem de validação escrita no banco; o resto é falha técnica
        setErro(error.code === 'P0001'
          ? error.message
          : 'Não foi possível enviar. Verifique sua conexão e toque em confirmar novamente: sua inscrição não será duplicada.');
        if (error.code === 'P0001') carregar();
        return;
      }
      setRascunho(r => ({ ...r, comprovante: data as Comprovante }));
    } finally {
      emEnvio.current = false;
      setEnviando(false);
    }
  };

  const outraInscricao = () => { setRascunho(novoRascunho()); setTentou(false); setErro(''); carregar(); };

  if (comprovante) {
    const pago = comprovante.valor > 0 && !comprovante.cancelada;
    return (
      <Moldura>
        <div className={`${cartao} flex flex-col items-center gap-4 text-center`}>
          <span aria-hidden="true" className="material-symbols-outlined icon-filled text-[56px] text-primary dark:text-green-300">check_circle</span>
          <h1 ref={sucessoRef} tabIndex={-1} className="text-xl font-extrabold focus:outline-none">Inscrição realizada com sucesso! 🎉</h1>
          <p className="text-sm text-gray-600 dark:text-gray-300">
            {pago ? 'Agora falta apenas realizar o pagamento para garantir sua participação.' : 'Sua vaga está garantida. Este aulão é gratuito.'}
          </p>
          {comprovante.cancelada && <p role="alert" className="rounded-xl bg-red-100 dark:bg-red-900/30 text-red-900 dark:text-red-200 p-3 text-sm font-bold">Esta inscrição foi cancelada porque o pagamento não foi feito até a data limite. Fale com o organizador se ainda quiser participar.</p>}
          {comprovante.ja_registrado && !comprovante.cancelada && <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Esta inscrição já tinha sido registrada. Estes são os dados que o organizador recebeu.</p>}

          {pago && (
            <section aria-labelledby="pix-titulo" className="w-full flex flex-col gap-3 rounded-2xl border-2 border-primary bg-primary/5 dark:bg-primary/10 p-4 text-left">
              <h2 id="pix-titulo" className="text-base font-extrabold">Pagamento via Pix</h2>
              <p className="text-sm">Valor da inscrição: <strong>{moeda(comprovante.valor)}</strong></p>
              {comprovante.prazo_pagamento && (
                <p className="text-sm">Data limite para pagamento: <strong>{dataCurta(comprovante.prazo_pagamento)}</strong></p>
              )}
              {comprovante.chave_pix ? (
                <>
                  <div className="rounded-xl bg-white dark:bg-background-dark border border-gray-200 dark:border-white/10 p-3">
                    <p className="text-xs text-gray-600 dark:text-gray-300">Chave Pix</p>
                    <p className="font-bold break-all select-all">{comprovante.chave_pix}</p>
                    {comprovante.titular_pix && <p className="mt-1 text-xs text-gray-600 dark:text-gray-300">Titular: <strong className="text-gray-900 dark:text-white">{comprovante.titular_pix}</strong></p>}
                  </div>
                  <BotaoCopiar texto={comprovante.chave_pix} rotulo="Copiar chave Pix"
                    className="h-12 rounded-xl bg-primary-dark text-white font-bold flex items-center justify-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" />
                </>
              ) : <p className="text-sm">Fale com o organizador para combinar o pagamento.</p>}
              <p className="text-sm font-semibold">Sua inscrição fica como <strong>pagamento pendente</strong> até o organizador confirmar o recebimento.</p>
              {comprovante.prazo_pagamento && (
                <p role="note" className="rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-900 dark:text-amber-100 p-3 text-sm font-bold">
                  Atenção: se o pagamento não for feito até {dataCurta(comprovante.prazo_pagamento)}, sua inscrição será cancelada automaticamente e sua vaga será liberada.
                </p>
              )}
            </section>
          )}

          <dl className="w-full divide-y divide-gray-200 dark:divide-white/10 text-sm text-left">
            {[['Nome', comprovante.nome], ['Aulão', info?.titulo ?? ''], ['Modalidade', ROTULO_INSCRICAO[comprovante.modalidade]],
              ...(comprovante.modalidade === 'presencial' && info?.endereco ? [['Local', info.endereco]] : []),
              ['Identificador da inscrição', comprovante.protocolo]].filter(([, v]) => v).map(([r, v]) => (
              <div key={r} className="flex justify-between gap-4 py-3">
                <dt className="text-gray-600 dark:text-gray-300">{r}</dt>
                <dd className="font-bold text-right break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-gray-600 dark:text-gray-300">Tire um print desta tela para guardar o identificador.</p>
          {info?.aberto && <button type="button" onClick={outraInscricao} className="text-sm font-bold text-primary-dark dark:text-green-300 underline underline-offset-4 p-2">Inscrever outra pessoa</button>}
        </div>
      </Moldura>
    );
  }

  if (carga === 'carregando') return <Moldura><Carregando texto="Carregando aulão..." /></Moldura>;
  if (carga === 'falha') {
    return (
      <Moldura>
        <Aviso alerta icone="wifi_off" titulo="Não foi possível carregar" texto="Verifique sua conexão e tente novamente.">
          <button type="button" onClick={() => { setCarga('carregando'); carregar(); }} className="h-12 px-6 rounded-xl bg-primary-dark text-white font-bold">Tentar novamente</button>
        </Aviso>
      </Moldura>
    );
  }
  if (carga === 'indisponivel' || !info) return <Moldura><Aviso icone="link_off" titulo="Link indisponível" texto="Este link não existe ou foi desativado. Peça um novo ao organizador." /></Moldura>;

  const lotado = opcoes.length > 0 && livres.length === 0;
  const podeInscrever = info.aberto && !lotado;

  return (
    <Moldura>
      <div className="flex flex-col gap-4">
        <section className={`${cartao} flex flex-col gap-3`}>
          <h1 className="text-2xl font-extrabold">{info.titulo}</h1>
          {info.descricao && <p className="text-sm text-gray-700 dark:text-gray-200 whitespace-pre-line">{info.descricao}</p>}
          <DisciplinasLista disciplinas={info.disciplinas} />
          <dl className="grid gap-2 text-sm">
            <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Data:</dt><dd className="font-bold">{dataLonga(info.data)}</dd></div>
            <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Horário:</dt><dd className="font-bold">{horario(info)}</dd></div>
            <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Modalidade:</dt><dd className="font-bold">{ROTULO_MODALIDADE[info.modalidade]}</dd></div>
            {info.prazo_inscricao && <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Inscrições até:</dt><dd className="font-bold">{dataCurta(info.prazo_inscricao)}</dd></div>}
            {info.prazo_pagamento && <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Pagamento até:</dt><dd className="font-bold">{dataCurta(info.prazo_pagamento)}</dd></div>}
            {info.endereco && <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Local:</dt><dd className="font-bold">{info.endereco}</dd></div>}
            <div className="flex gap-2"><dt className="text-gray-600 dark:text-gray-300">Valor da inscrição:</dt><dd className="font-bold">{info.valor > 0 ? moeda(info.valor) : 'Gratuito'}</dd></div>
          </dl>
        </section>

        <section aria-labelledby="vagas-titulo" className={`${cartao} flex flex-col gap-2`}>
          <h2 id="vagas-titulo" className="font-extrabold">Vagas</h2>
          {opcoes.map(o => (
            <p key={o.m} className="flex items-center justify-between gap-2 text-sm">
              <strong>{ROTULO_INSCRICAO[o.m]}</strong>
              <span className={`rounded-full px-3 py-1 text-xs font-bold ${o.cheia ? 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300' : 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-200'}`}>{textoVagas(o.ocup)}</span>
            </p>
          ))}
        </section>

        {!podeInscrever ? (
          <Aviso icone={!info.aberto ? 'lock' : 'event_busy'} titulo={!info.aberto ? (info.encerrado ? 'Inscrições encerradas' : info.prazo_encerrado ? 'Prazo de inscrição encerrado' : 'Inscrições pausadas') : 'Vagas esgotadas'}
            texto={!info.aberto ? (info.encerrado ? 'Este aulão não recebe mais inscrições.' : info.prazo_encerrado && info.prazo_inscricao ? `O prazo para se inscrever terminou em ${dataCurta(info.prazo_inscricao)}.` : 'As inscrições estão temporariamente fechadas. Volte mais tarde ou fale com o organizador.') : 'Todas as vagas deste aulão foram preenchidas.'} />
        ) : (
          <form onSubmit={enviar} noValidate className={`${cartao} flex flex-col gap-4`}>
            <h2 className="font-extrabold">Faça sua inscrição</h2>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ins-nome" className="text-sm font-bold">Nome completo</label>
              <input id="ins-nome" ref={nomeRef} value={nome} maxLength={80} autoComplete="name" aria-invalid={!!e('nome')} aria-describedby={e('nome') ? 'ins-nome-erro' : undefined}
                onChange={x => setRascunho(r => ({ ...r, nome: x.target.value }))} className={`${campo} ${e('nome') ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`} />
              {e('nome') && <span id="ins-nome-erro" role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('nome')}</span>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="ins-tel" className="text-sm font-bold">Telefone / WhatsApp</label>
              <input id="ins-tel" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="(81) 99999-9999" value={telefone} aria-invalid={!!e('telefone')} aria-describedby={e('telefone') ? 'ins-tel-erro' : undefined}
                onChange={x => setRascunho(r => ({ ...r, telefone: mascaraTelefone(x.target.value) }))} className={`${campo} ${e('telefone') ? 'border-red-600' : 'border-gray-300 dark:border-gray-600'}`} />
              {e('telefone') && <span id="ins-tel-erro" role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('telefone')}</span>}
            </div>

            {opcoes.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-bold">Como você vai participar?</span>
                <Seletor
                  rotulo="Modalidade desejada"
                  variante="campo"
                  placeholder="Selecione a modalidade"
                  invalido={!!e('modalidade')}
                  valor={modalidade}
                  opcoes={opcoes.map(o => ({ valor: o.m, rotulo: ROTULO_INSCRICAO[o.m], detalhe: textoVagas(o.ocup) }))
                    .filter(o => !esgotada(info[o.valor as ModalidadeInscricao]))}
                  onChange={v => setRascunho(r => ({ ...r, modalidade: v as ModalidadeInscricao }))}
                />
                {e('modalidade') && <span role="alert" className="text-xs font-bold text-red-700 dark:text-red-300">{e('modalidade')}</span>}
                {opcoes.some(o => o.cheia) && <p className="text-xs text-gray-600 dark:text-gray-300">Modalidade com vagas esgotadas não aparece na lista.</p>}
              </div>
            )}

            {completo && (
              <section aria-labelledby="resumo-titulo" className="rounded-2xl bg-gray-50 dark:bg-background-dark border border-gray-200 dark:border-white/10 p-4 text-sm">
                <h3 id="resumo-titulo" className="font-extrabold mb-2">Resumo da inscrição</h3>
                <dl className="grid gap-1">
                  <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-300">Participante</dt><dd className="font-bold text-right break-words">{nome.trim()}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-300">Aulão</dt><dd className="font-bold text-right break-words">{info.titulo}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-300">Disciplinas</dt><dd className="font-bold text-right break-words">{info.disciplinas.join(', ')}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-300">Modalidade</dt><dd className="font-bold text-right">{modalidade && ROTULO_INSCRICAO[modalidade]}</dd></div>
                  <div className="flex justify-between gap-3"><dt className="text-gray-600 dark:text-gray-300">Valor</dt><dd className="font-bold text-right">{info.valor > 0 ? moeda(info.valor) : 'Gratuito'}</dd></div>
                </dl>
              </section>
            )}

            {erro && <p role="alert" className="rounded-xl bg-red-100 dark:bg-red-900/30 text-red-900 dark:text-red-200 p-3 text-sm font-bold">{erro}</p>}
            <button type="submit" disabled={enviando} className="h-14 rounded-xl bg-primary-dark text-white font-extrabold text-base disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              {enviando ? 'Enviando...' : 'Confirmar minha inscrição'}
            </button>
          </form>
        )}
      </div>
    </Moldura>
  );
};

export default AulaoPublico;
