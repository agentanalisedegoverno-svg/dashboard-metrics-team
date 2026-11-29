-- 030: expurgo das oportunidades arquivadas (workflow "Expurgo de arquivadas", secret DATABASE_URL_EXPURGO).
--  - Apaga DE VEZ as oportunidades arquivadas há mais de N dias (padrão 10) e os rastros delas: histórico, fila de e-mail,
--    vínculo de exportação do Planner e chaves de idempotência da API. O monitor de licitações sai em cascata (FK ON DELETE CASCADE).
--    Os cartões do Planner NÃO são apagados (o Radar nunca apaga cartão).
--  - O apagamento acontece DENTRO da função (SECURITY DEFINER): o papel radar_expurgo só pode executá-la; não tem nenhum privilégio
--    de tabela (continua valendo "nenhum papel da aplicação apaga ou trunca nada" direto).
--  - Começa em SIMULAÇÃO (p_simular = true): só conta o que apagaria. O apagamento real é pedido por quem chama (script, com EXPURGO_REAL).
--  - Intervalo: a função recusa rodar de novo antes de p_intervalo_dias do último registro do mesmo modo (o workflow roda todo dia).
--  - Retenção mínima de 7 dias, para um erro de digitação (0, 1...) não apagar arquivadas recentes.
--  - O registro (expurgo_arquivadas_log) guarda só contagens, nunca dados das oportunidades.
--  - radar_expurgo começa NOLOGIN: o login e a senha são definidos à parte (fora do Git).

DO $$ BEGIN
  CREATE ROLE radar_expurgo NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;;

CREATE TABLE IF NOT EXISTS expurgo_arquivadas_log (
  id bigserial PRIMARY KEY,
  executado_em timestamptz NOT NULL DEFAULT now(),
  simulacao boolean NOT NULL,
  dias int NOT NULL,
  oportunidades int NOT NULL,
  historico int NOT NULL DEFAULT 0,
  fila_email int NOT NULL DEFAULT 0,
  planner int NOT NULL DEFAULT 0,
  idempotencia int NOT NULL DEFAULT 0
);;
REVOKE ALL ON expurgo_arquivadas_log FROM PUBLIC;;

CREATE OR REPLACE FUNCTION expurgar_arquivadas(p_dias int DEFAULT 10, p_simular boolean DEFAULT true, p_intervalo_dias int DEFAULT 10)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  ids bigint[];
  ultimo timestamptz;
  n_op int := 0; n_hist int := 0; n_fila int := 0; n_plan int := 0; n_idem int := 0;
BEGIN
  IF p_dias IS NULL OR p_dias < 7 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = 'Retenção mínima de 7 dias';
  END IF;
  IF p_intervalo_dias IS NULL OR p_intervalo_dias < 0 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = 'Intervalo inválido';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('expurgar_arquivadas'));

  SELECT max(executado_em) INTO ultimo FROM expurgo_arquivadas_log WHERE simulacao = p_simular;
  IF p_intervalo_dias > 0 AND ultimo IS NOT NULL AND ultimo > now() - make_interval(days => p_intervalo_dias) + interval '6 hours' THEN
    RETURN jsonb_build_object('pulado', true, 'simulacao', p_simular, 'ultimo', ultimo);
  END IF;

  SELECT coalesce(array_agg(a.id), '{}'::bigint[]) INTO ids FROM (
    SELECT id FROM oportunidades
    WHERE arquivado_em IS NOT NULL AND arquivado_em <= now() - make_interval(days => p_dias)
    FOR UPDATE
  ) a;
  n_op := coalesce(cardinality(ids), 0);

  IF p_simular THEN
    SELECT count(*) INTO n_hist FROM oportunidades_historico WHERE oportunidade_id = ANY (ids);
    SELECT count(*) INTO n_fila FROM email_fila WHERE oportunidade_id = ANY (ids);
    SELECT count(*) INTO n_plan FROM planner_exportacao WHERE oportunidade_id = ANY (ids);
    SELECT count(*) INTO n_idem FROM api_idempotencia WHERE oportunidade_id = ANY (ids);
  ELSE
    DELETE FROM email_fila WHERE oportunidade_id = ANY (ids);
    GET DIAGNOSTICS n_fila = ROW_COUNT;
    DELETE FROM planner_exportacao WHERE oportunidade_id = ANY (ids);
    GET DIAGNOSTICS n_plan = ROW_COUNT;
    DELETE FROM api_idempotencia WHERE oportunidade_id = ANY (ids);
    GET DIAGNOSTICS n_idem = ROW_COUNT;
    DELETE FROM oportunidades_historico WHERE oportunidade_id = ANY (ids);
    GET DIAGNOSTICS n_hist = ROW_COUNT;
    DELETE FROM oportunidades WHERE id = ANY (ids);
    GET DIAGNOSTICS n_op = ROW_COUNT;
  END IF;

  INSERT INTO expurgo_arquivadas_log (simulacao, dias, oportunidades, historico, fila_email, planner, idempotencia)
  VALUES (p_simular, p_dias, n_op, n_hist, n_fila, n_plan, n_idem);

  RETURN jsonb_build_object('pulado', false, 'simulacao', p_simular, 'dias', p_dias, 'oportunidades', n_op,
    'historico', n_hist, 'fila_email', n_fila, 'planner', n_plan, 'idempotencia', n_idem);
END $$;;

REVOKE ALL ON FUNCTION expurgar_arquivadas(int, boolean, int) FROM PUBLIC;;
GRANT USAGE ON SCHEMA public TO radar_expurgo;;
GRANT EXECUTE ON FUNCTION expurgar_arquivadas(int, boolean, int) TO radar_expurgo;;
