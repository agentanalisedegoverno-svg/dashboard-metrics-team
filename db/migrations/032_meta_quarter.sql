-- 032: meta do quarter (trimestre), cadastrada pela administracao e exibida na aba Monitoramento das oportunidades.
--  - metas_quarter: uma linha por (ano, trimestre). Valor da meta em R$ (Valor CTC das oportunidades Win do trimestre) e, opcionalmente,
--    a quantidade de oportunidades Win. O acompanhamento (realizado x meta) e calculado na tela a partir das oportunidades.
--  - Nenhum papel tem privilegio direto na tabela: tudo passa pelas funcoes abaixo (SECURITY DEFINER, so radar_app executa).
--  - Qualquer pessoa autenticada LE as metas (listar_metas_quarter); so administrador GRAVA ou EXCLUI (P0403 para os demais).
--  - Aditiva: nao altera nada que ja existe.

CREATE TABLE IF NOT EXISTS metas_quarter (
  ano smallint NOT NULL CHECK (ano BETWEEN 2020 AND 2100),
  trimestre smallint NOT NULL CHECK (trimestre BETWEEN 1 AND 4),
  titulo text NOT NULL DEFAULT '' CHECK (char_length(titulo) <= 120),
  valor_meta numeric(16,2) NOT NULL CHECK (valor_meta >= 0),
  qtd_meta integer CHECK (qtd_meta IS NULL OR qtd_meta >= 0),
  observacao text NOT NULL DEFAULT '' CHECK (char_length(observacao) <= 500),
  atualizado_por text NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ano, trimestre)
);;
REVOKE ALL ON metas_quarter FROM PUBLIC;;

CREATE OR REPLACE FUNCTION listar_metas_quarter() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'ano', ano, 'trimestre', trimestre, 'titulo', titulo, 'valor_meta', valor_meta, 'qtd_meta', qtd_meta,
    'observacao', observacao, 'atualizado_por', atualizado_por, 'atualizado_em', atualizado_em
  ) ORDER BY ano DESC, trimestre DESC), '[]'::jsonb)
  FROM metas_quarter
$$;;

CREATE OR REPLACE FUNCTION salvar_meta_quarter(p_ano int, p_trimestre int, p_titulo text, p_valor numeric, p_qtd int, p_obs text, p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT eh_admin(p_email) THEN RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'Somente administradores cadastram a meta do quarter'; END IF;
  IF p_ano IS NULL OR p_ano NOT BETWEEN 2020 AND 2100 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"ano","mensagem":"Informe um ano entre 2020 e 2100"}]';
  END IF;
  IF p_trimestre IS NULL OR p_trimestre NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"trimestre","mensagem":"O trimestre vai de 1 a 4"}]';
  END IF;
  IF p_valor IS NULL OR p_valor < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"valor_meta","mensagem":"Informe o valor da meta (zero ou mais)"}]';
  END IF;
  IF p_qtd IS NOT NULL AND p_qtd < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"qtd_meta","mensagem":"A quantidade nao pode ser negativa"}]';
  END IF;
  INSERT INTO metas_quarter (ano, trimestre, titulo, valor_meta, qtd_meta, observacao, atualizado_por)
  VALUES (p_ano, p_trimestre, left(btrim(coalesce(p_titulo, '')), 120), p_valor, p_qtd, left(btrim(coalesce(p_obs, '')), 500), lower(p_email))
  ON CONFLICT (ano, trimestre) DO UPDATE SET titulo = EXCLUDED.titulo, valor_meta = EXCLUDED.valor_meta, qtd_meta = EXCLUDED.qtd_meta,
    observacao = EXCLUDED.observacao, atualizado_por = EXCLUDED.atualizado_por, atualizado_em = now();
END $$;;

CREATE OR REPLACE FUNCTION excluir_meta_quarter(p_ano int, p_trimestre int, p_email text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT eh_admin(p_email) THEN RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'Somente administradores excluem a meta do quarter'; END IF;
  DELETE FROM metas_quarter WHERE ano = p_ano AND trimestre = p_trimestre;
END $$;;

REVOKE ALL ON FUNCTION listar_metas_quarter() FROM PUBLIC;;
REVOKE ALL ON FUNCTION salvar_meta_quarter(int, int, text, numeric, int, text, text) FROM PUBLIC;;
REVOKE ALL ON FUNCTION excluir_meta_quarter(int, int, text) FROM PUBLIC;;
GRANT EXECUTE ON FUNCTION listar_metas_quarter() TO radar_app;;
GRANT EXECUTE ON FUNCTION salvar_meta_quarter(int, int, text, numeric, int, text, text) TO radar_app;;
GRANT EXECUTE ON FUNCTION excluir_meta_quarter(int, int, text) TO radar_app;;
