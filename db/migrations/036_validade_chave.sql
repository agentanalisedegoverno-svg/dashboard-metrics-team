-- 036: validade das chaves da API externa (chaves de IA/MCP expiram em 48 horas).
--  - api_clientes.expira_em: NULL = sem validade (todas as chaves existentes e as de escrita de sistemas seguem como estão).
--  - autenticar_api_chave: chave com expira_em vencido deixa de autenticar (mesmo 401 de chave revogada).
--  - criar_api_cliente ganha p_validade_horas (padrão NULL = sem validade, compatível com quem chama com 4 argumentos).
--    A tela IA (MCP) e o perfil diretoria criam com 48 horas; o limite do banco é de 1 ano.
--  - listar_api_clientes mostra expira_em.
--  - renovar_api_chave: o administrador (logado no Radar, portanto na rede interna ou VPN) estende a validade por mais 48 horas.
--    Só chaves com validade; o total nunca passa de 90 dias desde a criação (depois, criar chave nova).
-- Aditiva: o código publicado antes desta migração segue funcionando durante o deploy.

ALTER TABLE api_clientes ADD COLUMN IF NOT EXISTS expira_em timestamptz;;

CREATE OR REPLACE FUNCTION autenticar_api_chave(p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_id bigint; v_nome text; v_escopo text; v_uso timestamptz;
BEGIN
  SELECT id, nome, escopo, ultimo_uso_em INTO v_id, v_nome, v_escopo, v_uso FROM api_clientes
    WHERE chave_hash = p_hash AND ativo AND revogado_em IS NULL AND (expira_em IS NULL OR expira_em > now());
  IF v_id IS NULL THEN RETURN NULL; END IF;
  IF v_uso IS NULL OR v_uso < now() - interval '1 minute' THEN UPDATE api_clientes SET ultimo_uso_em = now() WHERE id = v_id; END IF;
  RETURN jsonb_build_object('nome', v_nome, 'escopo', v_escopo);
END $$;;

DROP FUNCTION IF EXISTS criar_api_cliente(text, text, text, text);;
CREATE OR REPLACE FUNCTION criar_api_cliente(p_nome text, p_hash text, p_email text, p_escopo text DEFAULT 'escrita', p_validade_horas integer DEFAULT NULL) RETURNS jsonb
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
  IF p_validade_horas IS NOT NULL AND (p_validade_horas < 1 OR p_validade_horas > 8760) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"validade_horas","mensagem":"Use de 1 a 8760 horas"}]';
  END IF;
  IF EXISTS (SELECT 1 FROM api_clientes WHERE nome = p_nome) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"nome","mensagem":"Já existe um cliente com este nome"}]';
  END IF;
  INSERT INTO api_clientes (nome, chave_hash, criado_por, escopo, expira_em)
    VALUES (p_nome, p_hash, lower(p_email), p_escopo, CASE WHEN p_validade_horas IS NULL THEN NULL ELSE now() + make_interval(hours => p_validade_horas) END)
    RETURNING * INTO v;
  RETURN jsonb_build_object('id', v.id, 'nome', v.nome, 'escopo', v.escopo, 'ativo', v.ativo, 'criado_em', v.criado_em, 'expira_em', v.expira_em);
END $$;;

CREATE OR REPLACE FUNCTION listar_api_clientes(p_email text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT eh_admin(p_email) THEN RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'Só administradores gerenciam as chaves da API'; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'escopo', escopo, 'ativo', ativo, 'criado_em', criado_em, 'criado_por', criado_por,
                                                       'ultimo_uso_em', ultimo_uso_em, 'revogado_em', revogado_em, 'expira_em', expira_em) ORDER BY id) FROM api_clientes), '[]'::jsonb);
END $$;;

REVOKE ALL ON FUNCTION criar_api_cliente(text, text, text, text, integer) FROM PUBLIC;;
GRANT EXECUTE ON FUNCTION criar_api_cliente(text, text, text, text, integer) TO radar_app;;

CREATE OR REPLACE FUNCTION renovar_api_chave(p_id bigint, p_email text, p_horas integer DEFAULT 48) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v api_clientes; v_nova timestamptz;
BEGIN
  IF NOT eh_admin(p_email) THEN RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'Só administradores gerenciam as chaves da API'; END IF;
  IF p_horas IS NULL OR p_horas < 1 OR p_horas > 168 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"horas","mensagem":"Use de 1 a 168 horas"}]';
  END IF;
  SELECT * INTO v FROM api_clientes WHERE id = p_id;
  IF v.id IS NULL THEN RAISE EXCEPTION USING ERRCODE = 'P0404', MESSAGE = 'Cliente da API não encontrado'; END IF;
  IF NOT v.ativo OR v.revogado_em IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"chave","mensagem":"Chave revogada não pode ser renovada"}]';
  END IF;
  IF v.expira_em IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"chave","mensagem":"Esta chave não tem validade"}]';
  END IF;
  v_nova := now() + make_interval(hours => p_horas);
  IF v_nova > v.criado_em + interval '90 days' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0422', MESSAGE = '[{"campo":"chave","mensagem":"Limite de 90 dias desde a criação: crie uma chave nova"}]';
  END IF;
  UPDATE api_clientes SET expira_em = v_nova WHERE id = p_id RETURNING * INTO v;
  RETURN jsonb_build_object('id', v.id, 'nome', v.nome, 'expira_em', v.expira_em);
END $$;;

REVOKE ALL ON FUNCTION renovar_api_chave(bigint, text, integer) FROM PUBLIC;;
GRANT EXECUTE ON FUNCTION renovar_api_chave(bigint, text, integer) TO radar_app;;