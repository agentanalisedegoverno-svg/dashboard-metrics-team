-- 034: certificacoes exigidas pelo edital (CMMI/MPS.BR, ISO 27001, ISO 20000, ISO 9001), para a visao executiva dimensionar o mercado
-- barrado por certificacao. Coluna estruturada em vez de ler texto livre a cada consulta.
--  - certificacoes_exigidas text[]: vazio = nenhuma identificada. Preenchida automaticamente (gatilho) quando a oportunidade e No Go e o motivo
--    ou a descricao do No Go citam a certificacao; nunca sobrescreve o que ja estiver preenchido (futura edicao manual prevalece).
--  - Legado: o mesmo criterio e aplicado uma vez, atribuido a "migracao-034" no historico. Aditiva e idempotente.
--  - Nao mexe nas funcoes de cadastro (criar/atualizar/validar): o campo e derivado e somente leitura por enquanto.
ALTER TABLE oportunidades ADD COLUMN IF NOT EXISTS certificacoes_exigidas text[] NOT NULL DEFAULT '{}';;

CREATE OR REPLACE FUNCTION classificar_certificacoes(p_texto text) RETURNS text[]
LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(array_remove(ARRAY[
    CASE WHEN p_texto ~* '(cmmi|\ymps\y)' THEN 'CMMI/MPS.BR' END,
    CASE WHEN p_texto ~* '27(0{1,3}1|701|017|018)' THEN 'ISO 27001' END,
    CASE WHEN p_texto ~* '(iso|iec)[^0-9]{0,12}20\.?000' THEN 'ISO 20000' END,
    CASE WHEN p_texto ~* '(iso|nbr)[^0-9]{0,12}9001' THEN 'ISO 9001' END
  ], NULL), '{}'::text[])
$$;;

REVOKE ALL ON FUNCTION classificar_certificacoes(text) FROM PUBLIC;;

CREATE OR REPLACE FUNCTION preencher_certificacoes() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'No Go' AND cardinality(coalesce(NEW.certificacoes_exigidas, '{}')) = 0 THEN
    NEW.certificacoes_exigidas := classificar_certificacoes(coalesce(NEW.motivo_no_go, '') || ' ' || coalesce(NEW.detalhe_no_go, ''));
  END IF;
  RETURN NEW;
END $$;;

DROP TRIGGER IF EXISTS oportunidades_certificacoes ON oportunidades;;
CREATE TRIGGER oportunidades_certificacoes BEFORE INSERT OR UPDATE OF status, motivo_no_go, detalhe_no_go ON oportunidades
  FOR EACH ROW EXECUTE FUNCTION preencher_certificacoes();;

DO $$
BEGIN
  PERFORM set_config('app.usuario', 'migracao-034', true);
  UPDATE oportunidades SET certificacoes_exigidas = classificar_certificacoes(coalesce(motivo_no_go, '') || ' ' || coalesce(detalhe_no_go, ''))
  WHERE status = 'No Go' AND cardinality(certificacoes_exigidas) = 0
    AND cardinality(classificar_certificacoes(coalesce(motivo_no_go, '') || ' ' || coalesce(detalhe_no_go, ''))) > 0;
END $$;;