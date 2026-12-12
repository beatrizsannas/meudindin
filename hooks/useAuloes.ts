import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import { Aulao, Inscricao, ModalidadeInscricao, StatusPagamento, hoje } from '../lib/auloes';

export type DadosAulao = Omit<Aulao, 'id' | 'user_id' | 'token_inscricao' | 'token_acompanhamento' | 'criado_em'>;

export const useAuloes = (userId: string | undefined) =>
  useQuery({
    queryKey: ['auloes', userId],
    enabled: !!userId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.from('auloes').select('*').eq('user_id', userId).order('data', { ascending: false });
      if (error) throw error;
      return data as Aulao[];
    },
  });

/** Inscrições de todos os aulões do usuário (a RLS já filtra); usadas nos indicadores. */
export const useTodasInscricoes = (userId: string | undefined) =>
  useQuery({
    queryKey: ['auloes_inscricoes', 'todas', userId],
    enabled: !!userId,
    retry: false,
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      // cancela as inscrições que passaram da data limite de pagamento antes de listar
      await supabase.rpc('auloes_cancelar_vencidas');
      const { data, error } = await supabase.from('auloes_inscricoes').select('*').order('criado_em', { ascending: false });
      if (error) throw error;
      return data as Inscricao[];
    },
  });

export interface DadosInscricao {
  inscricaoId: string | null;
  envioId: string;
  nome: string;
  telefone: string;
  modalidade: ModalidadeInscricao;
  status: StatusPagamento;
  dataPagamento: string | null;
}

export const useAuloesAcoes = (userId: string | undefined) => {
  const qc = useQueryClient();
  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ['auloes', userId] });
    qc.invalidateQueries({ queryKey: ['auloes_inscricoes'] });
  };

  const salvarAulao = useMutation({
    mutationFn: async ({ id, dados }: { id: string | null; dados: DadosAulao }) => {
      const q = id
        ? supabase.from('auloes').update(dados).eq('id', id)
        : supabase.from('auloes').insert({ ...dados, user_id: userId });
      const { data, error } = await q.select().single();
      if (error) throw error;
      return data as Aulao;
    },
    onSuccess: atualizar,
  });

  const atualizarAulao = useMutation({
    mutationFn: async ({ id, mudancas }: { id: string; mudancas: Partial<Pick<Aulao, 'status' | 'inscricoes_abertas'>> }) => {
      const { error } = await supabase.from('auloes').update(mudancas).eq('id', id);
      if (error) throw error;
    },
    onSuccess: atualizar,
  });

  const excluirAulao = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('auloes').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: atualizar,
  });

  const salvarInscricao = useMutation({
    mutationFn: async ({ aulaoId, d }: { aulaoId: string; d: DadosInscricao }) => {
      const { error } = await supabase.rpc('aulao_salvar_inscricao', {
        p_aulao_id: aulaoId,
        p_inscricao_id: d.inscricaoId,
        p_envio_id: d.envioId,
        p_nome: d.nome,
        p_telefone: d.telefone,
        p_modalidade: d.modalidade,
        p_status_pagamento: d.status,
        p_data_pagamento: d.dataPagamento,
      });
      if (error) throw error;
    },
    onSuccess: atualizar,
  });

  const alterarPagamento = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: StatusPagamento }) => {
      const { error } = await supabase
        .from('auloes_inscricoes')
        .update({ status_pagamento: status, data_pagamento: status === 'pago' ? hoje() : null })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: atualizar,
  });

  const alterarSituacao = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: 'ativa' | 'cancelada' }) => {
      const { error } = await supabase.from('auloes_inscricoes').update({ status }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: atualizar,
  });

  return { salvarAulao, atualizarAulao, excluirAulao, salvarInscricao, alterarPagamento, alterarSituacao };
};
