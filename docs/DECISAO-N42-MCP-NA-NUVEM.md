# Decisão N42: o MCP do Radar fica acessível pela internet?

> **Status: proposta, aguardando decisão.** Escrita em 28/12/2026. Decisor: a confirmar (responsável pela segurança e dono do Radar). Este documento reúne os fatos verificados, as opções, a recomendação e o roteiro de validação. Itens relacionados no [ROADMAP.md](ROADMAP.md): **N42** (decisão e validação) e **N43** (restringir o alcance público e OAuth).

## 1. Contexto

O Radar tem um MCP somente leitura em `/api/externo/mcp` ([MCP-REMOTO.md](MCP-REMOTO.md), [MANUAL-MCP.md](MANUAL-MCP.md)). Quem usa Claude Code na empresa alcança o servidor pela rede interna ou pela VPN. Quem usa IA **no navegador** (claude.ai, ChatGPT) não alcança: a chamada parte da nuvem do fornecedor, que não enxerga `10.10.101.172`, nem com VPN no computador do usuário.

Fatos verificados:

| Fato | Como foi conferido |
|---|---|
| O Worker público `radar-api-externa.agentanalisedegoverno.workers.dev` **já repassa** `POST /api/externo/mcp` e `GET /api/externo/resumo-executivo` ao servidor. Sem chave, responde 401 | Chamadas reais em 27/12/2026 |
| O Worker repassa **qualquer** `GET`/`POST` em `/api/externo/*`, não só o MCP (a API de leitura também responde 401 pelo Worker) | Chamadas reais |
| A chave tem escopo: `escrita`, `leitura` ou `executivo` (perfil **Diretoria**). Chave Diretoria só alcança `resumo_executivo` e `GET /api/externo/resumo-executivo`; o resto responde 403 ou "desconhecida" | Código e testes (migração 035) |
| O MCP só lê (papel `radar_leitor` no banco); não cria, altera nem apaga | Código |
| O código do Worker **não está neste repositório**; o token do túnel e o Worker ficam com o responsável | [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md), roadmap |
| Claude aceita cabeçalho fixo `Authorization: Bearer <chave>`; o ChatGPT só aceita OAuth ou nenhuma autenticação, por isso entra por Actions (REST) | Documentação dos fornecedores |
| Anthropic publica as faixas de saída `160.79.104.0/21` e `153.61.216.0/21` | Documentação do fornecedor |

**Então o caminho técnico já existe.** A decisão é de política: aceitar ou não que o resumo executivo seja consultável da internet por chave, e com quais controles.

## 2. O que sai do servidor, se for liberado

Com a chave Diretoria: totais por status, win rate, No Go por motivo e por certificação (com valores em reais), as lacunas de dados (só contagens) e até 10 concorrentes que venceram, **cada um com o nome, as vitórias, o valor vencido, o desconto médio e até 3 órgãos onde venceu**. Ou seja, nomes de concorrentes e de órgãos saem. **Não** saem oportunidades individuais (código, objeto, processo, contatos ou campos livres). Esses agregados passam pelo fornecedor da IA (Anthropic ou OpenAI) e ficam sujeitos ao contrato e à política de retenção do plano usado. **Conferir esse ponto antes de liberar** (plano de empresa com retenção e treinamento desligados).

## 3. Opções

| | Opção | O que significa | Alcance | Risco principal |
|---|---|---|---|---|
| **A** | **Não expor** | MCP só na rede interna/VPN; navegador fica sem acesso | Claude Code interno | Nenhum novo; diretoria sem IA no navegador |
| **B** | **Expor só o perfil Diretoria**, com controles | Worker passa o MCP e o resumo; chave por consumidor; limite de uso; idealmente só IPs do fornecedor | claude.ai (e ChatGPT via Actions) com o resumo | Chave vazada lê o resumo executivo |
| **C** | Expor Leitura completa | Navegador lê oportunidades completas | Tudo | Chave vazada lê todas as oportunidades. **Não recomendado** |
| **D** | **OAuth** (N43) | Login por usuário em vez de chave fixa | Conector MCP nativo do ChatGPT e identidade por pessoa | Obra maior: exige um servidor OAuth e mudança no Worker |

## 4. Recomendação

**Opção B, como piloto com prazo, e D no roadmap.**

1. **Só chave Diretoria na internet.** Uma por consumidor (ex.: `diretoria-claude`, `diretoria-gpt`), para revogar uma sem derrubar as outras.
2. **Fechar o Worker ao necessário (N43).** Hoje ele repassa tudo em `/api/externo/*`. Para o piloto, permitir pela internet só `POST /api/externo/mcp` e `GET /api/externo/resumo-executivo`.
3. **Limitar origem e uso** no Worker ou no WAF da Cloudflare: faixas de IP do fornecedor (Anthropic acima; para a OpenAI, usar as faixas que ela publica, a conferir) e limite de requisições por chave.
4. **Revisar o contrato de dados** do plano de cada fornecedor (seção 2).
5. **Prazo do piloto:** 30 dias, depois reavaliar com o uso real. Se não houver uso, voltar à opção A.
6. **Opção C fica fora.** Quem precisa de oportunidades completas usa o Claude Code na rede interna.
7. **Opção D** (OAuth) entra no roadmap para dar identidade por pessoa e conector nativo no ChatGPT; não bloqueia o piloto.

Por que não A: deixa a diretoria sem acesso e o Radar sem a vantagem que motivou o MCP. Por que não C: o ganho não compensa ampliar a superfície; o navegador não precisa de mais que o resumo.

## 5. Consequências

- **Fica mais fácil:** diretoria consulta o resumo pelo navegador; uma chave por consumidor dá rastreio e revogação.
- **Fica mais difícil:** há uma entrada pública a mais para monitorar; a manutenção do Worker (fora do repositório) passa a fazer parte da segurança do Radar.
- **A revisitar:** HTTPS na rede interna (N41); OAuth (N43); monitor externo (N14); registro de uso por chave.

## 6. Roteiro de validação (antes de declarar "no ar")

| # | Verificação | Como | Esperado |
|---|---|---|---|
| 1 | Chave Diretoria funciona pelo Worker | `$env:RADAR_URL="https://radar-api-externa.agentanalisedegoverno.workers.dev"; node scripts/teste-mcp.mjs` | `RESULTADO: o MCP está funcionando` |
| 2 | Diretoria **não** alcança oportunidades pelo Worker | O mesmo script (perfil Diretoria) | `✔ perfil Diretoria não lista oportunidades` |
| 3 | Sem chave, 401; chave de escrita, 403 | Chamada direta | 401 e 403 |
| 4 | Revogar uma chave vale na hora | Revogar em *IA (MCP)* e repetir o teste | 401 logo em seguida |
| 5 | claude.ai alcança o MCP | Conector personalizado com a URL do Worker e o cabeçalho Bearer | Pergunta de resumo responde |
| 6 | ChatGPT alcança a Action | GPT com [`api-resumo-executivo.openapi.json`](api-resumo-executivo.openapi.json) | Pergunta de resumo responde |
| 7 | O Worker só deixa passar o previsto (após o item 2 da recomendação) | `GET /api/externo/oportunidades` pelo Worker | Bloqueado |
| 8 | Limite de uso e de origem funcionam | Muitas chamadas e chamada de IP fora da lista | Barradas |

Os itens 1 a 3 já podem ser rodados hoje. Os itens 5 e 6 **ainda não foram testados** com clientes reais. Os itens 7 e 8 dependem de mudança no Worker.

## 7. Registro da decisão

| Campo | Valor |
|---|---|
| Decisão | _pendente_ (A, B, C ou D) |
| Decisor | _a preencher_ |
| Data | _a preencher_ |
| Condições impostas | _a preencher_ (proposta do João Costa em 28/12/2026, ainda não registrada como decisão: acesso só de visualização e chaves de IA com validade de 48 horas, renovadas pelo administrador no Radar, dentro da rede ou VPN; já implementado na migração 036) |
| Revisão do piloto | _a preencher_ |
