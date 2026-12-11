import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import { Bolao, Participante, StatusPagamento, hoje } from '../lib/apostinha';

export const useBoloes = (userId: string | undefined) =>
  useQuery({
    queryKey: ['apostinha_boloes', userId],
    enabled: !!userId,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('apostinha_boloes')
        .select('*')
        .eq('user_id', userId)
        .order('criado_em', { ascending: false });
      if (error) throw error;
      return data as Bolao[];
    },
  });

export const useParticipantes = (bolaoId: string | undefined) =>
  useQuery({
    queryKey: ['apostinha_participantes', bolaoId],
    enabled: !!bolaoId,
    // novos envios pelo link público aparecem sem recarregar a página
    staleTime: 0,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('apostinha_participantes')
        .select('*, apostas:apostinha_apostas(numero, dezenas)')
        .eq('bolao_id', bolaoId)
        .order('criado_em', { ascending: false });
      if (error) throw error;
      return (data as Participante[]).map(p => ({
        ...p,
        apostas: [...p.apostas].sort((a, b) => a.numero - b.numero),
      }));
    },
  });

export interface DadosParticipante {
  participanteId: string | null;
  envioId: string;
  nome: string;
  apostas: number[][];
  status: StatusPagamento;
  dataPagamento: string | null;
}

export const useApostinhaAcoes = (userId: string | undefined, bolaoId: string | undefined) => {
  const queryClient = useQueryClient();
  const atualizarBoloes = () => queryClient.invalidateQueries({ queryKey: ['apostinha_boloes', userId] });
  const atualizarParticipantes = () =>
    queryClient.invalidateQueries({ queryKey: ['apostinha_participantes', bolaoId] });

  const criarBolao = useMutation({
    mutationFn: async ({ titulo, valor }: { titulo: string; valor: number }) => {
      const { data, error } = await supabase
        .from('apostinha_boloes')
        .insert({ titulo, valor_aposta: valor, user_id: userId })
        .select()
        .single();
      if (error) throw error;
      return data as Bolao;
    },
    onSuccess: atualizarBoloes,
  });

  const atualizarBolao = useMutation({
    mutationFn: async (mudancas: Partial<Pick<Bolao, 'status' | 'link_ativo' | 'titulo' | 'apostas_realizadas_em'>>) => {
      const { error } = await supabase.from('apostinha_boloes').update(mudancas).eq('id', bolaoId);
      if (error) throw error;
    },
    onSuccess: atualizarBoloes,
  });

  const salvarParticipante = useMutation({
    mutationFn: async (d: DadosParticipante) => {
      const { error } = await supabase.rpc('apostinha_salvar_participante', {
        p_bolao_id: bolaoId,
        p_participante_id: d.participanteId,
        p_envio_id: d.envioId,
        p_nome: d.nome,
        p_apostas: d.apostas,
        p_status: d.status,
        p_data_pagamento: d.dataPagamento,
      });
      if (error) throw error;
    },
    onSuccess: atualizarParticipantes,
  });

  const alterarPagamento = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: StatusPagamento }) => {
      const { error } = await supabase
        .from('apostinha_participantes')
        .update({ status_pagamento: status, data_pagamento: status === 'pago' ? hoje() : null })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: atualizarParticipantes,
  });

  const excluirParticipante = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('apostinha_participantes').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: atualizarParticipantes,
  });

  return { criarBolao, atualizarBolao, salvarParticipante, alterarPagamento, excluirParticipante };
};
