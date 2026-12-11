// Regras, tipos e formatação do módulo Apostinha.
// As mesmas regras são validadas no banco (create_apostinha_tables.sql).

export const MIN_APOSTAS = 5;
export const MAX_APOSTAS = 500;
export const DEZENAS_POR_APOSTA = 6;
export const MAIOR_DEZENA = 60;

export interface Bolao {
  id: string;
  user_id: string;
  titulo: string;
  valor_aposta: number;
  token: string;
  status: 'ativo' | 'encerrado';
  link_ativo: boolean;
  criado_em: string;
  apostas_realizadas_em: string | null;
}

export type StatusPagamento = 'pago' | 'pendente';

export interface Participante {
  id: string;
  bolao_id: string;
  nome: string;
  quantidade_apostas: number;
  valor_total: number;
  status_pagamento: StatusPagamento;
  data_pagamento: string | null;
  origem: 'publico' | 'manual';
  protocolo: string;
  criado_em: string;
  apostas: { numero: number; dezenas: number[] }[];
}

/** Aposta em edição no formulário. */
export interface ApostaForm {
  id: string;
  dezenas: string[];
}

export interface ErroAposta {
  mensagem: string;
  campos: boolean[];
}

/** UUID v4; funciona também fora de HTTPS (ex.: teste pelo celular na rede local). */
export const novoId = (): string => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

export const novaAposta = (): ApostaForm => ({ id: novoId(), dezenas: Array(DEZENAS_POR_APOSTA).fill('') });

export const apostasVazias = (quantidade = MIN_APOSTAS): ApostaForm[] =>
  Array.from({ length: quantidade }, novaAposta);

export const doisDigitos = (n: number | string) => String(n).padStart(2, '0');

/**
 * Valida uma aposta. Com `exigirCompleta` falso, só aponta erros nos campos
 * já preenchidos (retorno imediato enquanto a pessoa digita).
 */
export const validarAposta = (dezenas: string[], exigirCompleta: boolean): ErroAposta | null => {
  const numeros = dezenas.map(d => (d === '' ? null : Number(d)));

  const foraDaFaixa = numeros.map(n => n !== null && (n < 1 || n > MAIOR_DEZENA));
  // "0" sozinho ainda pode virar "05"
  const digitando = dezenas.map(d => d === '0' && !exigirCompleta);
  const invalidos = foraDaFaixa.map((v, i) => v && !digitando[i]);
  if (invalidos.some(Boolean)) {
    return { mensagem: 'Use apenas números de 01 a 60.', campos: invalidos };
  }

  const repetidos = numeros.map((n, i) =>
    // com um único dígito a pessoa ainda pode estar digitando (ex.: "1" antes de "12")
    n !== null && n > 0 && (exigirCompleta || dezenas[i].length === 2) &&
    numeros.some((m, j) => j !== i && m === n && (exigirCompleta || dezenas[j].length === 2)));
  if (repetidos.some(Boolean)) {
    return { mensagem: 'Não repita dezenas na mesma aposta.', campos: repetidos };
  }

  if (exigirCompleta && numeros.some(n => n === null)) {
    return { mensagem: 'Preencha as 6 dezenas.', campos: numeros.map(n => n === null) };
  }
  return null;
};

export const apostasValidas = (apostas: ApostaForm[]) =>
  apostas.length >= MIN_APOSTAS && apostas.every(a => !validarAposta(a.dezenas, true));

/** Formato enviado ao banco. */
export const paraEnvio = (apostas: ApostaForm[]) =>
  apostas.map(a => a.dezenas.map(Number).sort((x, y) => x - y));

export const ordenarDezenas = (dezenas: number[]) => [...dezenas].sort((a, b) => a - b).map(doisDigitos);

export const moeda = (v: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v));

/** Data local no formato AAAA-MM-DD. */
export const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
};

export const dataBR = (iso: string) => new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR');

export const linkPublico = (token: string) =>
  `${window.location.origin}${window.location.pathname}#/apostinha/${token}`;

export const linkApostasRealizadas = (token: string) => `${linkPublico(token)}/apostas`;

export const resumoFinanceiro = (participantes: Participante[]) => {
  const pagos = participantes.filter(p => p.status_pagamento === 'pago');
  const pendentes = participantes.filter(p => p.status_pagamento !== 'pago');
  const soma = (lista: Participante[]) => lista.reduce((s, p) => s + Number(p.valor_total), 0);
  return {
    participantes: participantes.length,
    apostas: participantes.reduce((s, p) => s + p.quantidade_apostas, 0),
    esperado: soma(participantes),
    recebido: soma(pagos),
    pendente: soma(pendentes),
    pagos,
    pendentes,
  };
};
