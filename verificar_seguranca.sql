-- ============================================================
-- Verificação de segurança do banco (SOMENTE LEITURA)
-- Execute no SQL Editor do Supabase. Não altera nada.
-- ============================================================

-- Uma linha por regra de acesso; tabelas sem regra aparecem uma vez.
SELECT
  t.tablename                      AS tabela,
  t.rowsecurity                    AS rls_ativo,
  p.policyname                     AS regra,
  p.cmd                            AS operacao,
  p.roles                          AS quem,
  p.qual                           AS condicao_leitura,
  p.with_check                     AS condicao_escrita
FROM pg_tables t
LEFT JOIN pg_policies p
  ON p.schemaname = t.schemaname AND p.tablename = t.tablename
WHERE t.schemaname = 'public'
ORDER BY t.rowsecurity, t.tablename, p.cmd;

-- Como ler o resultado:
--   rls_ativo = false              -> PROBLEMA: tabela aberta para quem tiver a chave pública
--   condição "true"                -> PROBLEMA em dados pessoais: qualquer usuário logado acessa tudo
--   condição "auth.uid() = ..."    -> correto: cada usuário só acessa o que é dele
