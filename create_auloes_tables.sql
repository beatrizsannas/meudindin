-- ==============================================================================
-- Módulo Aulões (inscrições, vagas por modalidade e pagamentos via Pix)
-- Execute este script inteiro no SQL Editor do Supabase (Dashboard -> SQL Editor).
-- Cria somente objetos novos, com o prefixo "aulao_" / "auloes". Pode ser
-- executado mais de uma vez.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------ Funções auxiliares

-- 1 a 20 disciplinas, cada uma com 1 a 60 caracteres.
CREATE OR REPLACE FUNCTION public.auloes_disciplinas_validas(d text[])
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT COALESCE(
    array_ndims(d) = 1
    AND cardinality(d) BETWEEN 1 AND 20
    AND (SELECT bool_and(char_length(btrim(x)) BETWEEN 1 AND 60) FROM unnest(d) AS x),
    false
  )
$$;

-- Telefone brasileiro: só dígitos, DDD + 8 ou 9 dígitos (10 ou 11 no total).
CREATE OR REPLACE FUNCTION public.auloes_telefone(p_telefone text)
RETURNS text
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  v text := regexp_replace(COALESCE(p_telefone, ''), '\D', '', 'g');
BEGIN
  IF v ~ '^55[0-9]{10,11}$' THEN
    v := substr(v, 3);
  END IF;
  IF v !~ '^[0-9]{10,11}$' THEN
    RAISE EXCEPTION 'Informe um telefone válido com DDD.';
  END IF;
  RETURN v;
END;
$$;

-- ------------------------------------------------------------------ Tabelas

CREATE TABLE IF NOT EXISTS public.auloes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  titulo              text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 3 AND 100),
  descricao           text NOT NULL DEFAULT '' CHECK (char_length(descricao) <= 2000),
  disciplinas         text[] NOT NULL CHECK (public.auloes_disciplinas_validas(disciplinas)),
  data                date NOT NULL,
  hora_inicio         time NOT NULL,
  hora_fim            time NOT NULL,
  modalidade          text NOT NULL CHECK (modalidade IN ('presencial', 'online', 'hibrido')),
  vagas_presencial    integer CHECK (vagas_presencial BETWEEN 1 AND 100000),
  vagas_online        integer CHECK (vagas_online BETWEEN 1 AND 100000),   -- NULL = sem limite
  endereco            text CHECK (char_length(endereco) <= 300),
  link_transmissao    text CHECK (char_length(link_transmissao) <= 500),
  valor               numeric(10,2) NOT NULL CHECK (valor >= 0),
  chave_pix           text CHECK (char_length(chave_pix) <= 140),
  titular_pix         text CHECK (char_length(titular_pix) <= 100),
  status              text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativo', 'encerrado')),
  inscricoes_abertas  boolean NOT NULL DEFAULT true,
  token_inscricao       text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  token_acompanhamento  text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  criado_em           timestamptz NOT NULL DEFAULT now(),
  CHECK (hora_fim > hora_inicio),
  -- presencial e híbrido: vagas presenciais e endereço são obrigatórios
  CHECK (modalidade = 'online' OR (vagas_presencial IS NOT NULL AND btrim(COALESCE(endereco, '')) <> '')),
  -- com cobrança, a chave Pix é obrigatória
  CHECK (valor = 0 OR btrim(COALESCE(chave_pix, '')) <> '')
);

CREATE TABLE IF NOT EXISTS public.auloes_inscricoes (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  aulao_id          uuid NOT NULL REFERENCES public.auloes(id) ON DELETE CASCADE,
  nome              text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 2 AND 80),
  telefone          text NOT NULL CHECK (telefone ~ '^[0-9]{10,11}$'),
  modalidade        text NOT NULL CHECK (modalidade IN ('presencial', 'online')),
  valor             numeric(10,2) NOT NULL CHECK (valor >= 0),
  status_pagamento  text NOT NULL DEFAULT 'pendente' CHECK (status_pagamento IN ('pago', 'pendente')),
  data_pagamento    date,
  status            text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa', 'cancelada')),
  protocolo         text NOT NULL UNIQUE
                    DEFAULT 'AU-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  origem            text NOT NULL CHECK (origem IN ('publico', 'manual')),
  envio_id          uuid NOT NULL,
  criado_em         timestamptz NOT NULL DEFAULT now(),
  -- impede registro duplicado do mesmo envio (clique duplo, queda de conexão)
  UNIQUE (aulao_id, envio_id),
  CHECK (status_pagamento = 'pago' OR data_pagamento IS NULL)
);

-- Prazos: data limite de inscrição e data limite de pagamento (o dia informado vale até 23:59, horário de Brasília).
ALTER TABLE public.auloes ADD COLUMN IF NOT EXISTS prazo_inscricao date;
ALTER TABLE public.auloes ADD COLUMN IF NOT EXISTS prazo_pagamento date;
ALTER TABLE public.auloes DROP CONSTRAINT IF EXISTS auloes_prazos_check;
ALTER TABLE public.auloes ADD CONSTRAINT auloes_prazos_check CHECK (
  (prazo_inscricao IS NULL OR prazo_inscricao <= data)
  AND (prazo_pagamento IS NULL OR prazo_pagamento <= data)
);

-- Cancelamento automático por falta de pagamento.
-- isento_prazo: cadastro manual ou inscrição reativada pelo organizador não é cancelada pelo prazo.
ALTER TABLE public.auloes_inscricoes ADD COLUMN IF NOT EXISTS cancelada_por_prazo boolean NOT NULL DEFAULT false;
ALTER TABLE public.auloes_inscricoes ADD COLUMN IF NOT EXISTS isento_prazo boolean NOT NULL DEFAULT false;

-- Uma inscrição ativa por telefone em cada aulão.
CREATE UNIQUE INDEX IF NOT EXISTS auloes_inscricoes_telefone_uq
  ON public.auloes_inscricoes (aulao_id, telefone) WHERE status = 'ativa';
CREATE INDEX IF NOT EXISTS auloes_user_idx ON public.auloes (user_id);
CREATE INDEX IF NOT EXISTS auloes_inscricoes_aulao_idx ON public.auloes_inscricoes (aulao_id);

-- ------------------------------------------------------------------ Prazos

-- "Hoje" no horário de Brasília (os prazos valem até o fim do dia).
CREATE OR REPLACE FUNCTION public.auloes_hoje()
RETURNS date
LANGUAGE sql STABLE
AS $$ SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date $$;

-- Cancela inscrições com pagamento pendente depois da data limite de pagamento.
-- Roda sempre que alguém abre as páginas públicas ou o painel, então os números
-- e as vagas ficam corretos sem precisar de agendador.
CREATE OR REPLACE FUNCTION public.auloes_cancelar_vencidas()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_qtd integer;
BEGIN
  UPDATE public.auloes_inscricoes i
     SET status = 'cancelada', cancelada_por_prazo = true
    FROM public.auloes a
   WHERE a.id = i.aulao_id
     AND i.status = 'ativa'
     AND i.status_pagamento = 'pendente'
     AND i.valor > 0
     AND NOT i.isento_prazo
     AND a.prazo_pagamento IS NOT NULL
     AND a.prazo_pagamento < public.auloes_hoje();
  GET DIAGNOSTICS v_qtd = ROW_COUNT;
  RETURN v_qtd;
END;
$$;

-- Inscrição reativada pelo organizador deixa de ser cancelada pelo prazo.
CREATE OR REPLACE FUNCTION public.auloes_reativar_inscricao()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.status = 'cancelada' AND NEW.status = 'ativa' THEN
    NEW.isento_prazo := true;
    NEW.cancelada_por_prazo := false;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auloes_inscricoes_reativar ON public.auloes_inscricoes;
CREATE TRIGGER auloes_inscricoes_reativar
  BEFORE UPDATE ON public.auloes_inscricoes
  FOR EACH ROW EXECUTE FUNCTION public.auloes_reativar_inscricao();

-- ------------------------------------------------------------------ Controle de vagas

-- Ao inscrever, reativar ou trocar de modalidade, confere a vaga. O bloqueio da linha
-- do aulão enfileira pedidos simultâneos, então nunca passa da capacidade.
CREATE OR REPLACE FUNCTION public.auloes_checar_vaga()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_aulao  public.auloes;
  v_limite integer;
  v_ocup   integer;
BEGIN
  IF NEW.status <> 'ativa' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'ativa' AND OLD.modalidade = NEW.modalidade THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_aulao FROM public.auloes WHERE id = NEW.aulao_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aulão não encontrado.';
  END IF;
  IF v_aulao.modalidade <> 'hibrido' AND v_aulao.modalidade <> NEW.modalidade THEN
    RAISE EXCEPTION 'Este aulão não oferece a modalidade escolhida.';
  END IF;

  v_limite := CASE NEW.modalidade WHEN 'presencial' THEN v_aulao.vagas_presencial ELSE v_aulao.vagas_online END;
  IF v_limite IS NOT NULL THEN
    SELECT count(*) INTO v_ocup FROM public.auloes_inscricoes
     WHERE aulao_id = NEW.aulao_id AND modalidade = NEW.modalidade AND status = 'ativa' AND id <> NEW.id;
    IF v_ocup >= v_limite THEN
      RAISE EXCEPTION 'Vagas esgotadas nesta modalidade.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auloes_inscricoes_vaga ON public.auloes_inscricoes;
CREATE TRIGGER auloes_inscricoes_vaga
  BEFORE INSERT OR UPDATE ON public.auloes_inscricoes
  FOR EACH ROW EXECUTE FUNCTION public.auloes_checar_vaga();

-- Ao editar o aulão, respeita as inscrições que já existem.
CREATE OR REPLACE FUNCTION public.auloes_checar_edicao()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_pres integer;
  v_onl  integer;
BEGIN
  SELECT count(*) FILTER (WHERE modalidade = 'presencial'),
         count(*) FILTER (WHERE modalidade = 'online')
    INTO v_pres, v_onl
    FROM public.auloes_inscricoes WHERE aulao_id = NEW.id AND status = 'ativa';

  IF NEW.modalidade = 'online' AND v_pres > 0 THEN
    RAISE EXCEPTION 'Existem % inscrições presenciais ativas. Cancele-as antes de tornar o aulão somente online.', v_pres;
  END IF;
  IF NEW.modalidade = 'presencial' AND v_onl > 0 THEN
    RAISE EXCEPTION 'Existem % inscrições online ativas. Cancele-as antes de tornar o aulão somente presencial.', v_onl;
  END IF;
  IF NEW.modalidade <> 'online' AND NEW.vagas_presencial < v_pres THEN
    RAISE EXCEPTION 'Já existem % inscrições presenciais ativas: as vagas presenciais não podem ser menores.', v_pres;
  END IF;
  IF NEW.modalidade <> 'presencial' AND NEW.vagas_online IS NOT NULL AND NEW.vagas_online < v_onl THEN
    RAISE EXCEPTION 'Já existem % inscrições online ativas: as vagas online não podem ser menores.', v_onl;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS auloes_edicao ON public.auloes;
CREATE TRIGGER auloes_edicao
  BEFORE UPDATE ON public.auloes
  FOR EACH ROW EXECUTE FUNCTION public.auloes_checar_edicao();

-- ------------------------------------------------------------------ Segurança

ALTER TABLE public.auloes            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auloes_inscricoes ENABLE ROW LEVEL SECURITY;

-- Visitantes sem login não têm acesso direto a nenhuma tabela.
REVOKE ALL ON public.auloes, public.auloes_inscricoes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.auloes, public.auloes_inscricoes TO authenticated;

DROP POLICY IF EXISTS "auloes_dono" ON public.auloes;
CREATE POLICY "auloes_dono" ON public.auloes
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "auloes_inscricoes_dono" ON public.auloes_inscricoes;
CREATE POLICY "auloes_inscricoes_dono" ON public.auloes_inscricoes
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.auloes a WHERE a.id = aulao_id AND a.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.auloes a WHERE a.id = aulao_id AND a.user_id = auth.uid()));

-- ------------------------------------------------------------------ Funções públicas

-- Dados da página de inscrição. Não expõe participantes, chave Pix nem link da transmissão.
CREATE OR REPLACE FUNCTION public.aulao_publico(p_token text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.auloes_cancelar_vencidas();
  RETURN (
    SELECT json_build_object(
      'titulo', a.titulo,
      'descricao', a.descricao,
      'disciplinas', a.disciplinas,
      'data', a.data,
      'hora_inicio', a.hora_inicio,
      'hora_fim', a.hora_fim,
      'modalidade', a.modalidade,
      'endereco', CASE WHEN a.modalidade <> 'online' THEN a.endereco END,
      'valor', a.valor,
      'prazo_inscricao', a.prazo_inscricao,
      'prazo_pagamento', CASE WHEN a.valor > 0 THEN a.prazo_pagamento END,
      'prazo_encerrado', a.prazo_inscricao IS NOT NULL AND a.prazo_inscricao < public.auloes_hoje(),
      'aberto', a.status = 'ativo' AND a.inscricoes_abertas
                AND (a.prazo_inscricao IS NULL OR a.prazo_inscricao >= public.auloes_hoje()),
      'encerrado', a.status = 'encerrado',
      'presencial', CASE WHEN a.modalidade <> 'online' THEN json_build_object(
          'vagas', a.vagas_presencial,
          'ocupadas', (SELECT count(*) FROM public.auloes_inscricoes i
                        WHERE i.aulao_id = a.id AND i.status = 'ativa' AND i.modalidade = 'presencial')) END,
      'online', CASE WHEN a.modalidade <> 'presencial' THEN json_build_object(
          'vagas', a.vagas_online,
          'ocupadas', (SELECT count(*) FROM public.auloes_inscricoes i
                        WHERE i.aulao_id = a.id AND i.status = 'ativa' AND i.modalidade = 'online')) END
    )
    FROM public.auloes a
    WHERE a.token_inscricao = p_token AND a.status <> 'rascunho'
  );
END;
$$;

-- Página pública de acompanhamento: somente números, nada pessoal.
CREATE OR REPLACE FUNCTION public.aulao_acompanhamento(p_token text)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.auloes_cancelar_vencidas();
  RETURN (
    SELECT json_build_object(
      'titulo', a.titulo,
      'descricao', a.descricao,
      'disciplinas', a.disciplinas,
      'data', a.data,
      'hora_inicio', a.hora_inicio,
      'hora_fim', a.hora_fim,
      'modalidade', a.modalidade,
      'prazo_inscricao', a.prazo_inscricao,
      'encerrado', a.status = 'encerrado',
      'total', (SELECT count(*) FROM public.auloes_inscricoes i WHERE i.aulao_id = a.id AND i.status = 'ativa'),
      'presencial', CASE WHEN a.modalidade <> 'online' THEN json_build_object(
          'vagas', a.vagas_presencial,
          'ocupadas', (SELECT count(*) FROM public.auloes_inscricoes i
                        WHERE i.aulao_id = a.id AND i.status = 'ativa' AND i.modalidade = 'presencial')) END,
      'online', CASE WHEN a.modalidade <> 'presencial' THEN json_build_object(
          'vagas', a.vagas_online,
          'ocupadas', (SELECT count(*) FROM public.auloes_inscricoes i
                        WHERE i.aulao_id = a.id AND i.status = 'ativa' AND i.modalidade = 'online')) END
    )
    FROM public.auloes a
    WHERE a.token_acompanhamento = p_token AND a.status <> 'rascunho'
  );
END;
$$;

-- Inscrição pela página pública.
CREATE OR REPLACE FUNCTION public.aulao_inscrever(
  p_token text, p_envio_id uuid, p_nome text, p_telefone text, p_modalidade text
)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_aulao public.auloes;
  v_insc  public.auloes_inscricoes;
  v_tel   text;
  v_limite integer;
  v_ocup   integer;
  v_novo   boolean := false;
BEGIN
  -- libera as vagas de quem passou do prazo de pagamento antes de contar
  PERFORM public.auloes_cancelar_vencidas();

  -- o bloqueio da linha enfileira inscrições simultâneas do mesmo aulão
  SELECT * INTO v_aulao FROM public.auloes
   WHERE token_inscricao = p_token AND status <> 'rascunho'
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este link não está disponível.';
  END IF;

  -- reenvio: devolve a inscrição já feita
  SELECT * INTO v_insc FROM public.auloes_inscricoes
   WHERE aulao_id = v_aulao.id AND envio_id = p_envio_id;
  IF NOT FOUND THEN
    IF v_aulao.status <> 'ativo' OR NOT v_aulao.inscricoes_abertas THEN
      RAISE EXCEPTION 'As inscrições deste aulão estão encerradas.';
    END IF;
    IF v_aulao.prazo_inscricao IS NOT NULL AND v_aulao.prazo_inscricao < public.auloes_hoje() THEN
      RAISE EXCEPTION 'O prazo de inscrição deste aulão terminou.';
    END IF;
    IF char_length(btrim(COALESCE(p_nome, ''))) NOT BETWEEN 2 AND 80 THEN
      RAISE EXCEPTION 'Informe seu nome completo (2 a 80 caracteres).';
    END IF;
    v_tel := public.auloes_telefone(p_telefone);
    IF p_modalidade IS NULL OR p_modalidade NOT IN ('presencial', 'online')
       OR (v_aulao.modalidade <> 'hibrido' AND v_aulao.modalidade <> p_modalidade) THEN
      RAISE EXCEPTION 'Escolha uma modalidade disponível.';
    END IF;

    v_limite := CASE p_modalidade WHEN 'presencial' THEN v_aulao.vagas_presencial ELSE v_aulao.vagas_online END;
    IF v_limite IS NOT NULL THEN
      SELECT count(*) INTO v_ocup FROM public.auloes_inscricoes
       WHERE aulao_id = v_aulao.id AND modalidade = p_modalidade AND status = 'ativa';
      IF v_ocup >= v_limite THEN
        RAISE EXCEPTION 'Vagas esgotadas nesta modalidade.';
      END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM public.auloes_inscricoes
                WHERE aulao_id = v_aulao.id AND telefone = v_tel AND status = 'ativa') THEN
      RAISE EXCEPTION 'Já existe uma inscrição com este telefone. Fale com o organizador se precisar alterá-la.';
    END IF;
    IF (SELECT count(*) FROM public.auloes_inscricoes WHERE aulao_id = v_aulao.id) >= 5000 THEN
      RAISE EXCEPTION 'Este aulão atingiu o limite de inscrições. Fale com o organizador.';
    END IF;

    INSERT INTO public.auloes_inscricoes (aulao_id, nome, telefone, modalidade, valor, origem, envio_id)
    VALUES (v_aulao.id, btrim(p_nome), v_tel, p_modalidade, v_aulao.valor, 'publico', p_envio_id)
    RETURNING * INTO v_insc;
    v_novo := true;
  END IF;

  RETURN json_build_object(
    'nome', v_insc.nome,
    'modalidade', v_insc.modalidade,
    'valor', v_insc.valor,
    'protocolo', v_insc.protocolo,
    'chave_pix', CASE WHEN v_insc.valor > 0 THEN v_aulao.chave_pix END,
    'titular_pix', CASE WHEN v_insc.valor > 0 THEN v_aulao.titular_pix END,
    'prazo_pagamento', CASE WHEN v_insc.valor > 0 THEN v_aulao.prazo_pagamento END,
    'cancelada', v_insc.status = 'cancelada',
    'ja_registrado', NOT v_novo
  );
END;
$$;

-- ------------------------------------------------------------------ Painel (usuário logado)

-- Cadastro manual e edição de participante. Roda com as permissões do usuário (RLS).
CREATE OR REPLACE FUNCTION public.aulao_salvar_inscricao(
  p_aulao_id        uuid,
  p_inscricao_id    uuid,      -- NULL para novo cadastro
  p_envio_id        uuid,
  p_nome            text,
  p_telefone        text,
  p_modalidade      text,
  p_status_pagamento text,
  p_data_pagamento  date
)
RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp
AS $$
DECLARE
  v_aulao public.auloes;
  v_tel   text;
  v_data  date;
  v_id    uuid;
BEGIN
  SELECT * INTO v_aulao FROM public.auloes WHERE id = p_aulao_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Aulão não encontrado.';
  END IF;
  IF char_length(btrim(COALESCE(p_nome, ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Informe o nome completo (2 a 80 caracteres).';
  END IF;
  v_tel := public.auloes_telefone(p_telefone);
  v_data := CASE WHEN p_status_pagamento = 'pago' THEN COALESCE(p_data_pagamento, current_date) END;

  IF p_inscricao_id IS NULL THEN
    SELECT id INTO v_id FROM public.auloes_inscricoes WHERE aulao_id = p_aulao_id AND envio_id = p_envio_id;
    IF FOUND THEN
      RETURN v_id;
    END IF;
    INSERT INTO public.auloes_inscricoes
      (aulao_id, nome, telefone, modalidade, valor, status_pagamento, data_pagamento, origem, envio_id, isento_prazo)
    VALUES
      (p_aulao_id, btrim(p_nome), v_tel, p_modalidade, v_aulao.valor, p_status_pagamento, v_data, 'manual', p_envio_id, true)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.auloes_inscricoes
       SET nome = btrim(p_nome), telefone = v_tel, modalidade = p_modalidade,
           status_pagamento = p_status_pagamento, data_pagamento = v_data
     WHERE id = p_inscricao_id AND aulao_id = p_aulao_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Participante não encontrado.';
    END IF;
  END IF;
  RETURN v_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Já existe uma inscrição ativa com este telefone neste aulão.';
END;
$$;

REVOKE ALL ON FUNCTION public.auloes_checar_vaga() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.auloes_checar_edicao() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.aulao_salvar_inscricao(uuid, uuid, uuid, text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aulao_salvar_inscricao(uuid, uuid, uuid, text, text, text, text, date) TO authenticated;
REVOKE ALL ON FUNCTION public.auloes_reativar_inscricao() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auloes_cancelar_vencidas() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aulao_publico(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aulao_acompanhamento(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.aulao_inscrever(text, uuid, text, text, text) TO anon, authenticated;

COMMIT;

-- Atualiza o cache da API do Supabase para enxergar os objetos novos.
NOTIFY pgrst, 'reload schema';
