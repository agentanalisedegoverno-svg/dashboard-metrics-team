-- 031: login local do servidor da empresa (on-prem, AUTENTICACAO=local): senha por pessoa, guardada SÓ como hash (scrypt, calculado no servidor).
--  - credenciais_locais: uma linha por e-mail de usuarios. NENHUM papel tem privilégio de tabela; tudo passa pelas funções abaixo
--    (SECURITY DEFINER, só radar_app executa). Não há chave estrangeira de propósito: a cópia de dados do Azure esvazia `usuarios` com
--    CASCADE e não pode apagar as senhas.
--  - O perfil (administrador, editor, visualizador) continua vindo de `usuarios`; aqui só existe a prova de identidade.
--  - Só usuário ATIVO e com e-mail em `usuarios` consegue credencial e entra.
--  - `trocar` = true quando um administrador define uma senha temporária: a pessoa é obrigada a trocá-la no primeiro acesso.
--  - Na nuvem (Cloudflare Access) esta tabela existe mas não é usada.

CREATE TABLE IF NOT EXISTS credenciais_locais (
  email text PRIMARY KEY CHECK (email = lower(email)),
  senha_hash text NOT NULL CHECK (senha_hash ~ '^scrypt\$[0-9]+\$[0-9]+\$[0-9]+\$[A-Za-z0-9_-]+\$[A-Za-z0-9_-]+$'),
  trocar boolean NOT NULL DEFAULT false,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_por text
);;
REVOKE ALL ON credenciais_locais FROM PUBLIC;;

-- Devolve {hash, trocar} do usuário ativo, ou NULL (sem credencial, inativo ou inexistente: o servidor trata os três igual).
CREATE OR REPLACE FUNCTION obter_credencial_local(p_email text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('hash', c.senha_hash, 'trocar', c.trocar)
  FROM credenciais_locais c JOIN usuarios u ON u.email = c.email
  WHERE c.email = lower(p_email) AND u.ativo
$$;;

-- A própria pessoa troca a senha (o servidor já conferiu a senha atual) ou o operador define a primeira (comando radar-senha).
CREATE OR REPLACE FUNCTION trocar_credencial_local(p_email text, p_hash text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE email = lower(p_email) AND ativo) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0404', MESSAGE = 'Usuário ativo com este e-mail não encontrado';
  END IF;
  INSERT INTO credenciais_locais (email, senha_hash, trocar, atualizado_por) VALUES (lower(p_email), p_hash, false, lower(p_email))
  ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, trocar = false, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por;
END $$;;

-- Administrador define uma senha temporária para outra pessoa (a pessoa terá de trocá-la ao entrar).
CREATE OR REPLACE FUNCTION redefinir_credencial_local(p_alvo text, p_hash text, p_por text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT eh_admin(p_por) THEN RAISE EXCEPTION USING ERRCODE = 'P0403', MESSAGE = 'Só administradores redefinem senhas'; END IF;
  IF NOT EXISTS (SELECT 1 FROM usuarios WHERE email = lower(p_alvo) AND ativo) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0404', MESSAGE = 'Usuário ativo com este e-mail não encontrado';
  END IF;
  INSERT INTO credenciais_locais (email, senha_hash, trocar, atualizado_por) VALUES (lower(p_alvo), p_hash, true, lower(p_por))
  ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, trocar = true, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por;
END $$;;

REVOKE ALL ON FUNCTION obter_credencial_local(text), trocar_credencial_local(text, text), redefinir_credencial_local(text, text, text) FROM PUBLIC;;
GRANT EXECUTE ON FUNCTION obter_credencial_local(text), trocar_credencial_local(text, text), redefinir_credencial_local(text, text, text) TO radar_app;;
