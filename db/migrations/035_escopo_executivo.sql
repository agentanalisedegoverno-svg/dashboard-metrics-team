-- 035: perfil "diretoria" das chaves da API externa (escopo `executivo`).
--  - Uma chave `executivo` só enxerga os agregados do resumo executivo (ferramenta `resumo_executivo` do MCP e
--    GET /api/externo/resumo-executivo). Não lista, não detalha e não cria oportunidades: é o que se entrega a uma IA na nuvem.
--  - A separação é exigida pela API (rotaExterna) e pelo MCP (lista e execução de ferramentas); aqui o banco só passa a aceitar o valor.
--  - criar_api_cliente aceita o novo escopo (mesma assinatura, então os GRANT da 029 continuam valendo).
--  - Aditiva: chaves existentes (escrita/leitura) não mudam.

ALTER TABLE api_clientes DROP CONSTRAINT IF EXISTS api_clientes_escopo_ck;;
ALTER TABLE api_clientes ADD CONSTRAINT api_clientes_escopo_ck CHECK (escopo IN ('escrita', 'leitura', 'executivo'));;

CREATE OR REPLACE FUNCTION criar_api_cliente(p_nome text, p_hash text, p_email text, p_escopo text DEFAULT 'escrita') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v api_clientes;
BEGIN
  IF NOT eh_admin(p_email) THEN RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'Só administradores gerenciam as chaves da API'; END IF;
  IF p_nome IS NULL OR p_nome !~ '^[a-z0-9][a-z0-9_-]{2,39}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"nome","mensagem":"Use de 3 a 40 caracteres: letras minúsculas, números, - e _"}]';
  END IF;
  IF p_hash IS NULL OR p_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"chave","mensagem":"Hash inválido"}]';
  END IF;
  IF p_escopo IS NULL OR p_escopo NOT IN ('escrita', 'leitura', 'executivo') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"escopo","mensagem":"Use escrita, leitura ou executivo"}]';
  END IF;
  IF EXISTS (SELECT 1 FROM api_clientes WHERE nome = p_nome) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"nome","mensagem":"Já existe um cliente com este nome"}]';
  END IF;
  INSERT INTO api_clientes (nome, chave_hash, criado_por, escopo) VALUES (p_nome, p_hash, lower(p_email), p_escopo) RETURNING * INTO v;
  RETURN jsonb_build_object('id', v.id, 'nome', v.nome, 'escopo', v.escopo, 'ativo', v.ativo, 'criado_em', v.criado_em);
END $$;;