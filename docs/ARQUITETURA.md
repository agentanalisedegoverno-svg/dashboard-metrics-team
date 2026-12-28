# Arquitetura do Radar Pré-Vendas: regras de negócio, cadastro, dados e segurança

> Atualizado em 28/12/2026. Este documento guarda o que **não depende de onde o sistema roda**: a entrada de dados, a API de cadastro, as camadas de proteção, o modelo de dados, os privilégios por papel e as decisões de projeto. **Como a produção está montada** (servidor da empresa, nginx, login local, timers, backup, entrega, API externa pelo Worker) está em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md); a operação, em [OPERACAO.md](OPERACAO.md) e [ONPREM.md](ONPREM.md); o que vem a seguir, em [ROADMAP.md](ROADMAP.md). Catálogo de diagramas: [DIAGRAMAS.md](DIAGRAMAS.md).

Painel interno de pré-vendas (licitações) **e** cadastro de oportunidades. O banco **PostgreSQL** (17, local no servidor da empresa) é a fonte da verdade e é alimentado **só pelo Radar web e pela API externa** (desde 27/10/2026 a planilha *BaseLicitacao.xlsx* deixou de alimentá-lo).

## 1. Ideia central

Cada componente conecta ao banco com um **papel de menor privilégio** e só consegue o que precisa: quem lê não escreve; quem cadastra só chama funções que validam e auditam; quem faz backup só lê; o painel de status só lê estatísticas. As regras de negócio moram **no banco** (a fonte da verdade da validação); o formato é validado também no navegador e na API com o mesmo esquema Zod.

## 2. Entrada de dados

```mermaid
sequenceDiagram
  autonumber
  actor U as Pessoa ou aplicação externa
  participant WEB as Aba Oportunidades / API
  participant DB as PostgreSQL

  U->>WEB: cadastra / edita (Zod + regras)
  WEB->>DB: criar_/atualizar_oportunidade (versão otimista)
  DB->>DB: valida, grava, registra histórico (quem, quando, campo, de→para)
  DB->>DB: gatilho enfileira o e-mail (nova ou mudança de status)
  Note over DB: o timer radar-emails envia a fila (até 5 min)
```

Regras de projeto:

- **Nada é apagado na tela:** "excluir" é **arquivar** (só administrador, reversível). O expurgo agendado apaga arquivadas há 10 dias ou mais ([OPERACAO.md](OPERACAO.md) §6).
- **Código da oportunidade** (`codigo`, `AAAA-NNNN`): identificador de negócio, único e imutável, numerado por ano da data do pregão.
- **Legado da planilha (sem uso):** função `sincronizar_planilha`, tabela `carga_status`, colunas `chave_planilha` e `ausente_na_planilha`, e `fonte = 'planilha'` nas linhas antigas. A carga total antiga (`carregar_oportunidades`) segue bloqueada pelo banco.

Detalhes e campos: [CADASTRO-OPORTUNIDADES.md](CADASTRO-OPORTUNIDADES.md).

## 3. API de cadastro e administração

| Rota | Método | Quem | O que faz |
|---|---|---|---|
| `/api/rows`, `/api/status` | GET | qualquer pessoa autenticada | dados do painel (papel `radar_leitor`) |
| `/api/me` | GET | autenticado | e-mail, nome, perfil (administrador, editor ou visualizador) |
| `/api/oportunidades` | GET / POST | todos leem; **editor e admin** cadastram | grade e cadastro (aviso de duplicata) |
| `/api/oportunidades/:id` | GET / PUT | todos leem; **editor e admin** editam | leitura e edição com versão otimista (409 em conflito) |
| `/api/oportunidades/:id/historico` | GET | todos | trilha de alterações |
| `/api/oportunidades/:id/arquivar` · `/restaurar` · `/api/oportunidades/arquivar-lote` | POST | **admin** | exclusão lógica reversível (o lote só aceita Radar-TIC) |
| `/api/opcoes` | GET / PUT | todos leem; **admin** altera | listas fechadas e pré-vendas |
| `/api/linhas-torre` | PUT | **admin** | linha de serviço → torre |
| `/api/usuarios` | PUT | **admin** | usuários, perfis e e-mails |
| `/api/auth/redefinir-senha` | POST | **admin** | senha temporária de uma pessoa (login local) |
| `/api/email-config`, `/api/email-config/teste` | GET / PUT, POST | **admin** | regras do e-mail de nova oportunidade ([EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md)) |
| `/api/api-clientes` | GET, POST, DELETE | só administrador | cria e revoga as chaves da API externa e do MCP (Administração → API e IA (MCP)) |
| `/api/metas-quarter` | GET / PUT / DELETE | todos leem; **admin** cadastra e exclui | meta do quarter (bloco no topo do Monitoramento) |
| `/api/monitor-licitacoes*` | GET e escritas do vínculo | autenticado | monitoramento de licitações ([MONITORAMENTO-LICITACOES.md](MONITORAMENTO-LICITACOES.md)) |
| `/api/cnpj/:cnpj` | GET | autenticado | razão social e matriz/filial na Receita Federal, com 4 fontes públicas em sequência (não usa o banco) |
| `/api/diagnostico` | GET | autenticado | teste de configuração e banco ([DIAGNOSTICO.md](DIAGNOSTICO.md)) |
| `/api/externo/*` | GET / POST | **aplicação ou IA com chave `rdr_...`** | criar oportunidades (escopo escrita), consultar (leitura), resumo executivo (leitura ou diretoria) e MCP remoto; ver [API-EXTERNA.md](API-EXTERNA.md), [API-LEITURA.md](API-LEITURA.md) e [MCP-REMOTO.md](MCP-REMOTO.md) |

Camadas de proteção:

1. **Rede:** o nginx só aceita redes internas/VPN; a única entrada pela internet é o Worker da API externa.
2. **Identidade:** login local (e-mail e senha, hash scrypt); cookie de sessão assinado (HMAC, 8 h); o **autor** vem da sessão, nunca do corpo da requisição. A API externa usa a chave `rdr_...` (hash no banco, escopo, revogação, 60 chamadas por minuto).
3. **CSRF:** escritas exigem o cabeçalho `x-radar-csrf` e `Origin` igual ao endereço do site.
4. **Formato:** esquema Zod compartilhado entre navegador e API (`src/domain/oportunidade.ts`), descartando campos desconhecidos.
5. **Regras de negócio no banco:** `validar_oportunidade` (obrigatórios, listas fechadas, Lost/No Go com motivo, Win com Valor CTC, datas, valores) é a **fonte da verdade**; erros voltam campo a campo (HTTP 422).
6. **Torre e empresa vencedora:** a torre é recalculada no banco pela linha de serviço (`linhas_torre`); razão social e matriz/filial são preenchidas pelo servidor com a consulta à Receita, ignorando o que vier do navegador.
7. **Banco:** a API de cadastro usa `radar_app`, que só executa as funções de cadastro (não faz `INSERT` direto).
8. **Cabeçalhos:** CSP restritiva, `X-Frame-Options: DENY`, `nosniff` e `noindex`.

## 4. Modelo de dados e privilégios
```mermaid
erDiagram
  oportunidades ||--o{ oportunidades_historico : "audita"
  oportunidades ||--o| planner_exportacao : "exportada"
  oportunidades ||--o{ email_fila : "pede aviso"
  oportunidades {
    bigint id PK
    text status
    text torre
    text orgao
    text sigla "até 20 caracteres"
    text descritivo "até 60 caracteres"
    text objeto "o que se contrata"
    int duracao_contrato_meses "1 a 600, opcional"
    text codigo "AAAA-NNNN, único e imutável"
    text empresa_vencedora_cnpj "14 dígitos"
    text empresa_vencedora_razao "da Receita"
    text empresa_vencedora_tipo "Matriz ou Filial"
    text processo
    text uasg
    date data_pregao_dt
    text analista
    numeric orcamento
    bool orcamento_sigiloso
    numeric valor_ctc
    text fonte "web (planilha: legado)"
    text chave_planilha
    bool editado_na_web
    bool ausente_na_planilha
    int versao "bloqueio otimista"
    text[] pendencias
    timestamptz arquivado_em
  }
  oportunidades_historico {
    bigint id PK
    bigint oportunidade_id FK
    int versao
    text acao "criou editou arquivou sincronizou"
    text por
    jsonb alteracoes "campo: antes, depois"
  }
  opcoes {
    text lista PK
    text valor PK
    bool ativo
    int ordem
  }
  usuarios {
    int id PK
    text nome
    text email
    bool admin
    bool somente_leitura "perfil visualizador"
    bool pre_vendas
    bool ativo
  }
  planner_marco {
    int id PK "sempre 1"
    timestamptz marco "NULL = desligado"
  }
  planner_exportacao {
    bigint oportunidade_id PK
    int versao_exportada
    text chave
  }
  planner_auto_estado {
    text nome PK "token_cache.json ou estado_radar.json"
    text conteudo "cifrado"
    timestamptz atualizado_em
  }
  email_fila {
    bigint id PK
    text tipo "nova, status ou teste"
    bigint oportunidade_id FK
    text situacao
    text status_anterior
    text status_novo
    text alterado_por
  }
  linhas_torre {
    text linha PK
    text torre "DIGITAL ou HEALTH; as demais linhas são ITS"
  }
  carga_status {
    int id PK "legado, sem uso"
    timestamptz ultima_carga_em
    int total_linhas
    text fonte
    text erro
  }
```

(A tabela `oportunidades` tem dezenas de colunas: as 34 originais da planilha, as derivadas `ano`, `mes`, `sla` e os metadados de auditoria. As tabelas `planner_*` existem no esquema, mas não são usadas hoje porque o Planner não roda. Há ainda `api_clientes`, `api_idempotencia`, `credenciais_locais`, `email_config`, `email_destinatarios`, `metas_quarter`, `expurgo_arquivadas_log`, `codigo_sequencia` e as tabelas `monitor_licitacoes*`. Esquema completo em [`db/migrations/`](../db/migrations/), hoje até a migração 035.)

| Papel | Quem usa | Pode | Não pode |
|---|---|---|---|
| `radar_leitor` | serviço `radar`: painel, API e MCP de leitura | `SELECT` nas tabelas de leitura | escrever, apagar |
| `radar_app` | serviço `radar`: cadastro e API externa | `SELECT` + `EXECUTE` das funções de cadastro | `INSERT` direto |
| `radar_email` | `radar-emails.timer` | lê o necessário e atualiza só a fila | alterar oportunidades |
| `radar_expurgo` | `radar-expurgo.timer` | só executa `expurgar_arquivadas` | ler ou apagar tabelas diretamente |
| `radar_monitor` | `radar-monitor.timer` (desligado) | só as tabelas do monitor e as colunas `id` e `arquivado_em` de oportunidades | o resto |
| `radar_backup` | backup (como usuário `postgres` local) | leitura de tudo (`pg_read_all_data`) | gravar |
| `radar_planner`, `radar_escritor` | **sem uso** (Planner fora; carga da planilha encerrada), sem login | — | — |
| `radar_owner` | só o deploy (migrações) | tudo | — (uso excepcional; login só em `deploy.env`) |

As funções de cadastro são `SECURITY DEFINER`: rodam com o privilégio do dono, então os papéis acima não precisam de acesso direto às tabelas para escrever. RLS está ligado nas tabelas (sem políticas): só papéis com `BYPASSRLS` leem. Funções de escrita não são executáveis por `PUBLIC`; um teste (`db/testes/seguranca.test.ts`) falha se uma função nova ficar sem política declarada.

## 5. Decisões de arquitetura

| Decisão | Motivo | Alternativa descartada |
|---|---|---|
| Painel e cadastro leem/gravam num **banco** | Independe das permissões do Microsoft 365; rápido e estável; uma fonte da verdade | Leitura direta da planilha pelo Graph |
| **Fim da carga da planilha** (27/10/2026) | A migração para o Radar web terminou; a carga era paliativa e dependia de uma máquina | Manter a convivência planilha ↔ web |
| **Servidor da empresa** (16/12/2026) em vez de nuvem gerenciada | Dados dentro da empresa, custo fixo, sem dependência de planos gratuitos nem de assinatura de teste | Cloudflare Pages + Azure PostgreSQL + GitHub Actions (sistema anterior, congelado) |
| **Deploy por puxada** | O GitHub nunca entra na rede da empresa; só vira versão o que foi aprovado | Runner próprio ou empurrar o código ao servidor |
| **Login local** (e-mail e senha, scrypt) | Perfil por pessoa sem depender de DNS, certificado nem da TI | Login Microsoft (Entra ID), implementado e desligado; link aberto sem login (só emergência) |
| **Regras de negócio no banco**, formato no Zod | Uma única fonte da verdade; vale para qualquer cliente (API, agente) | Validar só no navegador ou só na API |
| **Bloqueio otimista** (`versao`) + histórico por gatilho | Detecta edição simultânea; auditoria que não depende da aplicação | Última gravação vence |
| **Arquivar** em vez de excluir | Reversível e auditável | `DELETE` |
| Papéis separados por função | Privilégio mínimo | Uma conexão com poder total |
| **API externa só pelo Worker** (`GET`/`POST`) | Única superfície na internet, com chave, escopo e limite; o resto fica na rede interna | Abrir o servidor para a internet |
| Backup por `pg_dump` + Veeam | Restaura tudo (esquema, funções, gatilhos); o dump consistente é o que o Veeam leva | Copiar o disco de um banco em uso |

## 6. Limites e riscos conhecidos

- **Servidor único**, sem alta disponibilidade: o plano de recuperação é o backup ([BACKUP.md](BACKUP.md)); riscos e mitigações em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md) §11.
- **Senha em `http`:** na rede interna/VPN a senha trafega sem criptografia até haver DNS e certificado (N18).
- **Planner:** não roda; a integração e sua documentação ficam como referência ([INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md)).
- **Consulta de CNPJ:** depende de serviços públicos. Se estiverem fora do ar, o cadastro continua e a razão social é consultada de novo no próximo salvamento.
- **Nova linha de serviço:** ela só vira DIGITAL/HEALTH se for mapeada em *Administração → Linha → Torre* (`linhas_torre`); sem isso, resulta em ITS.
- **Perfis:** administrador (tudo), editor (cadastra e edita) e visualizador (só consulta, aplicado no banco). Só o administrador gerencia usuários; o banco recusa cadastro/edição do visualizador e a remoção do último administrador.
- **E-mail:** sai no próximo ciclo do timer (até 5 minutos), não na hora.