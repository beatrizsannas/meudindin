-- ==============================================================================
-- Módulo Apostinha (bolão da Mega da Virada)
-- Execute este script inteiro no SQL Editor do Supabase (Dashboard -> SQL Editor).
-- Cria somente objetos novos, com o prefixo "apostinha_". Pode ser executado
-- mais de uma vez.
-- ==============================================================================

BEGIN;

-- Uma aposta válida tem exatamente 6 dezenas diferentes entre 1 e 60.
CREATE OR REPLACE FUNCTION public.apostinha_dezenas_validas(d smallint[])
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
  SELECT COALESCE(
    array_ndims(d) = 1
    AND cardinality(d) = 6
    AND (SELECT count(DISTINCT x) = 6 AND min(x) >= 1 AND max(x) <= 60 FROM unnest(d) AS x),
    false
  )
$$;

-- ------------------------------------------------------------------ Tabelas

CREATE TABLE IF NOT EXISTS public.apostinha_boloes (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  titulo        text NOT NULL CHECK (char_length(btrim(titulo)) BETWEEN 1 AND 80),
  valor_aposta  numeric(10,2) NOT NULL DEFAULT 6.00 CHECK (valor_aposta > 0),
  token         text NOT NULL UNIQUE DEFAULT replace(gen_random_uuid()::text, '-', ''),
  status        text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'encerrado')),
  link_ativo    boolean NOT NULL DEFAULT true,
  criado_em     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.apostinha_participantes (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bolao_id            uuid NOT NULL REFERENCES public.apostinha_boloes(id) ON DELETE CASCADE,
  nome                text NOT NULL CHECK (char_length(btrim(nome)) BETWEEN 2 AND 80),
  quantidade_apostas  integer NOT NULL CHECK (quantidade_apostas >= 5),
  valor_total         numeric(12,2) NOT NULL CHECK (valor_total > 0),
  status_pagamento    text NOT NULL DEFAULT 'pendente' CHECK (status_pagamento IN ('pago', 'pendente')),
  data_pagamento      date,
  origem              text NOT NULL CHECK (origem IN ('publico', 'manual')),
  protocolo           text NOT NULL UNIQUE
                      DEFAULT 'MD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  envio_id            uuid NOT NULL,
  criado_em           timestamptz NOT NULL DEFAULT now(),
  -- impede registro duplicado do mesmo envio
  UNIQUE (bolao_id, envio_id),
  CHECK (status_pagamento = 'pago' OR data_pagamento IS NULL)
);

-- Mínimo de 5 apostas: atualiza também bancos criados com a regra anterior.
ALTER TABLE public.apostinha_participantes
  DROP CONSTRAINT IF EXISTS apostinha_participantes_quantidade_apostas_check;
ALTER TABLE public.apostinha_participantes
  ADD CONSTRAINT apostinha_participantes_quantidade_apostas_check CHECK (quantidade_apostas >= 5);

CREATE TABLE IF NOT EXISTS public.apostinha_apostas (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participante_id  uuid NOT NULL REFERENCES public.apostinha_participantes(id) ON DELETE CASCADE,
  numero           integer NOT NULL CHECK (numero >= 1),
  dezenas          smallint[] NOT NULL CHECK (public.apostinha_dezenas_validas(dezenas)),
  criado_em        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (participante_id, numero)
);

-- Quando o organizador marca "aposta realizada", as dezenas (sem nomes) ficam visíveis em um link público.
ALTER TABLE public.apostinha_boloes ADD COLUMN IF NOT EXISTS apostas_realizadas_em timestamptz;

CREATE INDEX IF NOT EXISTS apostinha_boloes_user_idx ON public.apostinha_boloes (user_id);

-- ------------------------------------------------------------------ Segurança

ALTER TABLE public.apostinha_boloes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apostinha_participantes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apostinha_apostas       ENABLE ROW LEVEL SECURITY;

-- Visitantes sem login não têm acesso direto a nenhuma tabela.
REVOKE ALL ON public.apostinha_boloes, public.apostinha_participantes, public.apostinha_apostas FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.apostinha_boloes, public.apostinha_participantes, public.apostinha_apostas TO authenticated;

DROP POLICY IF EXISTS "apostinha_boloes_dono" ON public.apostinha_boloes;
CREATE POLICY "apostinha_boloes_dono" ON public.apostinha_boloes
  FOR ALL TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "apostinha_participantes_dono" ON public.apostinha_participantes;
CREATE POLICY "apostinha_participantes_dono" ON public.apostinha_participantes
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.apostinha_boloes b
                 WHERE b.id = bolao_id AND b.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.apostinha_boloes b
                      WHERE b.id = bolao_id AND b.user_id = auth.uid()));

DROP POLICY IF EXISTS "apostinha_apostas_dono" ON public.apostinha_apostas;
CREATE POLICY "apostinha_apostas_dono" ON public.apostinha_apostas
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.apostinha_participantes p
                 JOIN public.apostinha_boloes b ON b.id = p.bolao_id
                 WHERE p.id = participante_id AND b.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.apostinha_participantes p
                      JOIN public.apostinha_boloes b ON b.id = p.bolao_id
                      WHERE p.id = participante_id AND b.user_id = auth.uid()));

-- ------------------------------------------------------------------ Funções

-- Valida e grava as apostas de um participante. Formato: [[5,12,23,34,45,58], ...]
CREATE OR REPLACE FUNCTION public.apostinha_gravar_apostas(p_participante uuid, p_apostas jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp
AS $$
DECLARE
  v_item    jsonb;
  v_numero  integer := 0;
  v_dezenas smallint[];
BEGIN
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_apostas) LOOP
    v_numero := v_numero + 1;
    BEGIN
      SELECT array_agg(value::smallint ORDER BY value::smallint)
        INTO v_dezenas
        FROM jsonb_array_elements_text(v_item);
    EXCEPTION WHEN OTHERS THEN
      v_dezenas := NULL;
    END;

    IF NOT public.apostinha_dezenas_validas(v_dezenas) THEN
      RAISE EXCEPTION 'Aposta % inválida: informe 6 dezenas diferentes entre 01 e 60.', v_numero;
    END IF;

    INSERT INTO public.apostinha_apostas (participante_id, numero, dezenas)
    VALUES (p_participante, v_numero, v_dezenas);
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.apostinha_checar_envio(p_nome text, p_apostas jsonb)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  v_qtd integer;
BEGIN
  IF char_length(btrim(COALESCE(p_nome, ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'Informe um nome com 2 a 80 caracteres.';
  END IF;
  IF p_apostas IS NULL OR jsonb_typeof(p_apostas) <> 'array' THEN
    RAISE EXCEPTION 'Apostas não informadas.';
  END IF;
  v_qtd := jsonb_array_length(p_apostas);
  IF v_qtd < 5 THEN
    RAISE EXCEPTION 'Cadastre pelo menos 5 apostas.';
  END IF;
  -- trava técnica contra abuso do link público
  IF v_qtd > 500 THEN
    RAISE EXCEPTION 'Máximo de 500 apostas por envio. Faça um segundo envio com as restantes.';
  END IF;
  RETURN v_qtd;
END;
$$;

-- Dados exibidos na página pública. Não expõe participantes nem apostas.
CREATE OR REPLACE FUNCTION public.apostinha_publica(p_token text)
RETURNS json
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT json_build_object('titulo', titulo, 'valor_aposta', valor_aposta, 'aberto', status = 'ativo')
  FROM public.apostinha_boloes
  WHERE token = p_token AND link_ativo
$$;

-- Lista pública das apostas realizadas: só dezenas e totais, sem nomes.
-- Só responde depois que o organizador marcar "aposta realizada".
-- A ordem é por dezenas (não por participante), para não identificar ninguém.
CREATE OR REPLACE FUNCTION public.apostinha_apostas_publicas(p_token text)
RETURNS json
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT json_build_object(
    'titulo', b.titulo,
    'valor_aposta', b.valor_aposta,
    'realizada_em', b.apostas_realizadas_em,
    'total_apostas', (SELECT count(*) FROM public.apostinha_apostas a
                        JOIN public.apostinha_participantes p ON p.id = a.participante_id
                       WHERE p.bolao_id = b.id),
    'valor_total', b.valor_aposta * (SELECT count(*) FROM public.apostinha_apostas a
                        JOIN public.apostinha_participantes p ON p.id = a.participante_id
                       WHERE p.bolao_id = b.id),
    'apostas', COALESCE((SELECT json_agg(a.dezenas ORDER BY a.dezenas)
                           FROM public.apostinha_apostas a
                           JOIN public.apostinha_participantes p ON p.id = a.participante_id
                          WHERE p.bolao_id = b.id), '[]'::json)
  )
  FROM public.apostinha_boloes b
  WHERE b.token = p_token AND b.apostas_realizadas_em IS NOT NULL
$$;

-- Envio de apostas pela página pública.
CREATE OR REPLACE FUNCTION public.apostinha_enviar(p_token text, p_envio_id uuid, p_nome text, p_apostas jsonb)
RETURNS json
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_bolao public.apostinha_boloes;
  v_part  public.apostinha_participantes;
  v_qtd   integer;
BEGIN
  -- o bloqueio da linha enfileira envios simultâneos do mesmo bolão
  SELECT * INTO v_bolao FROM public.apostinha_boloes
   WHERE token = p_token AND link_ativo
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este link não está disponível.';
  END IF;

  -- reenvio (clique duplo, queda de conexão): devolve o registro já feito
  SELECT * INTO v_part FROM public.apostinha_participantes
   WHERE bolao_id = v_bolao.id AND envio_id = p_envio_id;
  IF FOUND THEN
    RETURN json_build_object('nome', v_part.nome, 'quantidade_apostas', v_part.quantidade_apostas,
      'valor_total', v_part.valor_total, 'protocolo', v_part.protocolo, 'ja_registrado', true);
  END IF;

  IF v_bolao.status <> 'ativo' OR v_bolao.apostas_realizadas_em IS NOT NULL THEN
    RAISE EXCEPTION 'Este bolão já foi encerrado e não recebe novas apostas.';
  END IF;

  v_qtd := public.apostinha_checar_envio(p_nome, p_apostas);

  IF (SELECT count(*) FROM public.apostinha_participantes WHERE bolao_id = v_bolao.id) >= 2000 THEN
    RAISE EXCEPTION 'Este bolão atingiu o limite de participantes. Fale com o organizador.';
  END IF;

  INSERT INTO public.apostinha_participantes
    (bolao_id, nome, quantidade_apostas, valor_total, origem, envio_id)
  VALUES
    (v_bolao.id, btrim(p_nome), v_qtd, v_qtd * v_bolao.valor_aposta, 'publico', p_envio_id)
  RETURNING * INTO v_part;

  PERFORM public.apostinha_gravar_apostas(v_part.id, p_apostas);

  RETURN json_build_object('nome', v_part.nome, 'quantidade_apostas', v_part.quantidade_apostas,
    'valor_total', v_part.valor_total, 'protocolo', v_part.protocolo, 'ja_registrado', false);
END;
$$;

-- Cadastro e edição pelo painel. Roda com as permissões do usuário logado (RLS).
CREATE OR REPLACE FUNCTION public.apostinha_salvar_participante(
  p_bolao_id        uuid,
  p_participante_id uuid,   -- NULL para novo cadastro
  p_envio_id        uuid,
  p_nome            text,
  p_apostas         jsonb,
  p_status          text,
  p_data_pagamento  date
)
RETURNS uuid
LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp
AS $$
DECLARE
  v_bolao public.apostinha_boloes;
  v_id    uuid;
  v_qtd   integer;
  v_data  date;
BEGIN
  SELECT * INTO v_bolao FROM public.apostinha_boloes WHERE id = p_bolao_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bolão não encontrado.';
  END IF;

  v_qtd  := public.apostinha_checar_envio(p_nome, p_apostas);
  v_data := CASE WHEN p_status = 'pago' THEN p_data_pagamento END;

  IF p_participante_id IS NULL THEN
    SELECT id INTO v_id FROM public.apostinha_participantes
     WHERE bolao_id = p_bolao_id AND envio_id = p_envio_id;
    IF FOUND THEN
      RETURN v_id;
    END IF;

    INSERT INTO public.apostinha_participantes
      (bolao_id, nome, quantidade_apostas, valor_total, status_pagamento, data_pagamento, origem, envio_id)
    VALUES
      (p_bolao_id, btrim(p_nome), v_qtd, v_qtd * v_bolao.valor_aposta, p_status, v_data, 'manual', p_envio_id)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.apostinha_participantes
       SET nome = btrim(p_nome),
           quantidade_apostas = v_qtd,
           valor_total = v_qtd * v_bolao.valor_aposta,
           status_pagamento = p_status,
           data_pagamento = v_data
     WHERE id = p_participante_id AND bolao_id = p_bolao_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'Participante não encontrado.';
    END IF;
    DELETE FROM public.apostinha_apostas WHERE participante_id = v_id;
  END IF;

  PERFORM public.apostinha_gravar_apostas(v_id, p_apostas);
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.apostinha_gravar_apostas(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apostinha_salvar_participante(uuid, uuid, uuid, text, jsonb, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apostinha_gravar_apostas(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apostinha_salvar_participante(uuid, uuid, uuid, text, jsonb, text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.apostinha_publica(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apostinha_apostas_publicas(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apostinha_enviar(text, uuid, text, jsonb) TO anon, authenticated;

COMMIT;

-- Atualiza o cache da API do Supabase para enxergar os objetos novos.
NOTIFY pgrst, 'reload schema';
