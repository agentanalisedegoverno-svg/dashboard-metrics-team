# MCP remoto: liberar a consulta das oportunidades para outras pessoas e outras IAs

Atualizado em 28/12/2026. Servidor MCP **somente leitura**, hospedado no próprio Radar. Ninguém instala nada: o agente aponta para uma URL e envia a chave de leitura.

```
Agente (Claude.ai, Copilot Studio, Claude Code, Gemini CLI, Cursor...)
   --POST + "Authorization: Bearer rdr_..."-->  http://10.10.101.172/api/externo/mcp            (rede interna/VPN)
                                           ou  https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/mcp  (Worker público)
        --> banco, pelo papel radar_leitor (só SELECT)
```

| | |
|---|---|
| **URL** | `http://10.10.101.172/api/externo/mcp` (rede interna/VPN) ou `https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/mcp` (Worker público, HTTPS) |
| **Autenticação** | `Authorization: Bearer rdr_...` com uma chave de **Leitura completa** ou **Diretoria** (Administração → IA (MCP)) |
| **Transporte** | MCP "Streamable HTTP", sem sessão, respostas em JSON |
| **Ferramentas** | `listar_oportunidades`, `ver_oportunidade`, `listar_campos` e `resumo_executivo` (todas somente leitura; a chave Diretoria só enxerga a última) |
| **Dados** | todos os campos, **inclusive valores e custos internos** (decisão atual: sem "leitura restrita") |

## Caminhos de acesso

- **Rede interna/VPN:** direto no servidor, `http://10.10.101.172/api/externo/mcp`.
- **Worker público:** o Worker da Cloudflare `radar-api-externa` já repassa o MCP ao servidor (sem chave responde 401). Por esse caminho o Worker só repassa GET e POST. O acesso é em HTTPS, com a chave Bearer.
- **Ainda não foi validado com um cliente de IA na nuvem** (ChatGPT, Claude no navegador, Gemini). Expor o MCP a esses clientes é uma **decisão de segurança** (itens N42 e N43 do [ROADMAP.md](ROADMAP.md)); o perfil **Diretoria** limita o que a chave enxerga ao resumo executivo.

Para quem prefere instalar localmente, existe o [servidor MCP local](../mcp/README.md) (mesmas ferramentas).

## Antes de liberar para alguém

1. **Uma chave por pessoa ou agente**, criada em Administração → **IA (MCP)** → aba Chaves (sempre de leitura; escolha o perfil Diretoria ou Leitura completa), com o nome de quem usa (ex.: `maria-claude`). Assim dá para revogar uma sem afetar as outras.
2. A chave aparece **uma única vez**: a pessoa guarda no cofre de senhas, nunca em chat, e-mail ou planilha.
3. Quem tem uma chave de **Leitura completa** vê **todos os dados**, inclusive valores e custos (a de **Diretoria** vê só o resumo executivo). Trate-a como senha.
4. Ao usar IA de terceiros (Anthropic, Microsoft, Google, OpenAI), os dados das oportunidades passam por esses provedores. Use **contas corporativas** (que, em geral, não treinam com seus dados) e confirme a política de segurança/LGPD da empresa.
5. Limite: 60 requisições por minuto por chave. Não há ainda registro de quem consultou o quê.

## Perfil "diretoria": só o resumo executivo

Ao criar a chave (Administração → IA (MCP) → Chaves) há dois perfis:

| Perfil | O que a IA enxerga |
|---|---|
| **Diretoria** (`executivo`, o padrão; o perfil indicado para qualquer IA fora da empresa) | **Só** a ferramenta `resumo_executivo` (e `GET /api/externo/resumo-executivo`): números agregados por status, motivos de No Go (todos), valor barrado por certificação, concorrentes que venceram e lacunas de dados. **Nunca** oportunidades individuais, pessoas, margem ou custos. |
| **Leitura completa** (`leitura`) | As 4 ferramentas, com todos os campos de cada oportunidade. |

Como a separação é garantida: a chave `executivo` só vê `resumo_executivo` no `tools/list`; qualquer outra ferramenta responde "Ferramenta desconhecida" (não revela o que existe além do perfil) e a API de leitura devolve 403. Testes: `functions/api/seguranca.test.ts` e `db/testes/api-externa.test.ts` (migração 035).

## Como conectar cada IA

> Os menus dos provedores mudam com frequência; use o que está abaixo como guia e confira a documentação oficial se algo não bater.

### Claude.ai (e Claude Desktop pelo conector remoto)
Configurações → Conectores → **Adicionar conector personalizado**. URL acima. Em **cabeçalhos da requisição** (opções avançadas), informe `Authorization` com o valor `Bearer rdr_SUA_CHAVE`. Em planos de equipe, normalmente o administrador do workspace adiciona o conector.

### Claude Code
```bash
claude mcp add --transport http radar-prevendas http://10.10.101.172/api/externo/mcp --header "Authorization: Bearer rdr_SUA_CHAVE"
```

### Microsoft Copilot Studio
Agente → Ferramentas → Adicionar ferramenta → **Model Context Protocol**. URL do servidor acima; autenticação **Chave de API**, local **Cabeçalho**, nome do cabeçalho `Authorization`, valor `Bearer rdr_SUA_CHAVE`.

### Gemini CLI, Cursor e outros clientes MCP
Qualquer cliente que aceite um servidor MCP HTTP com cabeçalho personalizado funciona: informe a URL e o cabeçalho `Authorization: Bearer rdr_SUA_CHAVE`. Os nomes dos campos variam por ferramenta (`url` ou `httpUrl`, `headers`); consulte a documentação do cliente.

### ChatGPT (usa a API, não o MCP)
Os conectores MCP do ChatGPT só aceitam **OAuth** ou **sem autenticação**; um servidor com chave fixa como este não se conecta ali (e "sem autenticação" **não** é aceitável para estes dados). O caminho é um **GPT personalizado com Actions**:

1. Criar GPT → Configurar → **Criar nova ação**.
2. Importar o esquema. **Recomendado, só a visão executiva:** colar o conteúdo de [`api-resumo-executivo.openapi.json`](api-resumo-executivo.openapi.json) (um único `GET /resumo-executivo`, servidor = Worker público em HTTPS) e usar uma chave do perfil **Diretoria**. Alternativa, só se o GPT precisar das oportunidades completas: [`api-leitura.openapi.json`](api-leitura.openapi.json) com uma chave de **Leitura completa** (expõe os dados completos à OpenAI).
3. Autenticação: **Chave de API** → tipo **Bearer** → colar a chave.
4. Compartilhar o GPT só com o workspace da empresa (nunca público).

O esquema do resumo é mantido à mão; `src/api-resumo-doc.test.ts` garante que ele continue expondo só esse caminho e que servidor, operação e parâmetros batam com a API de leitura. Não foi validado com o ChatGPT real nem com uma chave real.

## Documentação Swagger e API REST

Quem prefere REST em vez de MCP usa o mesmo conteúdo em OpenAPI: página interativa em `/api-docs/index.html` e especificações em `/api-docs/leitura.json` e `/api-docs/completa.json`. O resumo executivo também existe em REST (`GET /api/externo/resumo-executivo`). Detalhes em [API-LEITURA.md](API-LEITURA.md).

## Teste rápido (sem agente)

```powershell
$k = Read-Host "Chave" -AsSecureString
$k = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($k)).Trim()
$corpo = '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
(Invoke-RestMethod "http://10.10.101.172/api/externo/mcp" -Method Post -ContentType application/json -Body $corpo -Headers @{ Authorization = "Bearer $k" }).result.tools.name
```
Deve listar as quatro ferramentas (listar_oportunidades, ver_oportunidade, listar_campos e resumo_executivo). Sem chave, 401; com chave de escrita, 403.

**Roteiro pronto:** [`scripts/teste-mcp.mjs`](../scripts/teste-mcp.mjs) faz o *initialize*, lista as ferramentas, detecta o perfil da chave (Diretoria ou Leitura completa), chama `resumo_executivo` e confere que o perfil Diretoria não alcança `listar_oportunidades`. A chave vem da variável `CHAVE_RADAR` e nunca é impressa. Para testar o caminho público, aponte `RADAR_URL` para o Worker.

```powershell
$env:CHAVE_RADAR = Read-Host "Chave"   # digite a chave rdr_...; não vai para o histórico nem para o chat
node scripts/teste-mcp.mjs
```

## Perguntas de exemplo para testar

Cada pergunta indica a ferramenta que o agente deve usar. Troque o ano e a torre conforme o recorte desejado. Comece pelas perguntas 1 e 4 e compare com a aba **Executiva** do Radar: os números devem bater, porque usam o mesmo cálculo.

### Diretoria

**Panorama e meta**

1. "Qual o resumo executivo de 2026? Quantas oportunidades por status e qual o Win Rate sobre disputas encerradas?" → `resumo_executivo`
2. "Compare o resumo executivo das torres ITS e DIGITAL em 2026. Onde perdemos mais valor por No Go?" → `resumo_executivo` (uma chamada por torre)
3. "Quais são os cinco motivos de No Go que mais deixaram valor de orçamento de fora em 2026?" → `resumo_executivo`

**Certificações (decisão de investimento)**

4. "Quanto de orçamento deixamos de disputar em 2026 por falta de certificação? Detalhe por CMMI/MPS.BR, ISO 27001, ISO 20000 e ISO 9001." → `resumo_executivo`
5. "Qual certificação barrou mais valor? Liste as oportunidades que exigiam essa certificação, com órgão, valor e data do pregão." → `resumo_executivo` e depois `listar_oportunidades`
6. "Se tivéssemos ISO 27001, quantas oportunidades de 2026 teríamos podido disputar? Aponte as maiores." → `resumo_executivo` e `listar_oportunidades`

**Concorrentes**

7. "Quem são os concorrentes que mais venceram onde não vencemos em 2026? Qual o desconto médio deles sobre o orçamento?" → `resumo_executivo`
8. "Em quais órgãos o concorrente líder mais vence?" → `resumo_executivo`
9. "Quais oportunidades Lost de 2026 foram para o concorrente líder? Mostre valor vencedor e órgão." → `listar_oportunidades`

### Pré-vendas

**Rotina**

10. "Quais oportunidades Go têm pregão nos próximos 7 dias? Ordene por data e mostre órgão, valor e quem é o pré-vendas." → `listar_oportunidades`
11. "Liste as oportunidades Go acima de R$ 1 milhão de orçamento e a situação de cada uma." → `listar_oportunidades`
12. "Mostre a oportunidade 2026-0001 completa." (use um código real) → `ver_oportunidade`
13. "Quais oportunidades foram atualizadas desde ontem?" → `listar_oportunidades` com `atualizado_desde`

**Aprendizado de perdas**

14. "Das oportunidades Lost de 2026, quantas têm motivo de perda e empresa vencedora preenchidos? O que falta preencher?" → `resumo_executivo` (bloco de lacunas)
15. "Liste as oportunidades No Go por margem baixa com órgão e valor, para eu revisar se a regra de margem está correta." → `listar_oportunidades`

**Qualidade dos dados**

16. "Quão confiáveis são os números de No Go de 2026? Há muitos sem motivo ou sem orçamento?" → `resumo_executivo`
17. "Quais valores aceitos existem para status, torre e linha de serviço?" → `listar_campos`

### Como conduzir o teste

- Peça ao agente que diga o que **não** conseguiu responder. O `resumo_executivo` só devolve agregados; perguntas sobre uma oportunidade específica usam `listar_oportunidades` ou `ver_oportunidade`.
- Desconfie de qualquer valor que o agente cite sem ter vindo de uma ferramenta: peça a origem.
- A certificação exigida é lida do texto do motivo e da descrição do No Go; confirme no edital antes de decidir investimento.
- O desconto médio só considera disputas com orçamento e valor vencedor preenchidos.
## Segurança do servidor

- Só POST com chave válida **de leitura** (401 sem chave, 403 com chave de escrita); GET e DELETE respondem 405.
- Consultas pelo papel `radar_leitor` (só `SELECT`): nem um erro no código consegue gravar. Não existe ferramenta de escrita.
- Os filtros usam a **mesma validação rígida** da [API de leitura](API-LEITURA.md): parâmetro desconhecido ou inválido é recusado, tudo vai como parâmetro vinculado (nunca concatenado no SQL).
- Requisição de navegador de **outro site** (cabeçalho `Origin` diferente do Radar) é recusada. Agentes chamam de servidor e não enviam `Origin`.
- Corpo de até 64 KB, páginas de até 100 itens, respostas sem cache, erros sem detalhes internos, chave nunca devolvida nem registrada.
- Testes: `functions/_lib/mcpRemoto.test.ts`, bloco "MCP remoto" em `functions/api/seguranca.test.ts` e `mcp/remoto.e2e.test.mjs` (cliente MCP oficial contra o handler).

## Revogar

Administração → IA (MCP) → **Revogar** a chave da pessoa. Vale na hora para todos os caminhos (REST, MCP local e MCP remoto).
