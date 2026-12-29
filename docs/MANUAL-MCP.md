# Manual: como usar o MCP do Radar Pré-Vendas

> Atualizado em 28/12/2026. Para quem administra o Radar e quer consultar as oportunidades pela IA (Claude Code, claude.ai, ChatGPT). O guia técnico, com a lista de clientes e as perguntas de exemplo, está em [MCP-REMOTO.md](MCP-REMOTO.md); este manual é o passo a passo.

## 1. O que é

O MCP é uma porta de **somente leitura** que deixa uma IA consultar o Radar por conversa, sem abrir a tela. Fica no próprio servidor da empresa, em `/api/externo/mcp`. Cada acesso usa uma **chave** (começa com `rdr_`), criada por um administrador, com um perfil:

| Perfil | O que enxerga | Use para |
|---|---|---|
| **Diretoria** (padrão) | Só o resumo executivo: totais, status, win rate, motivos de No Go, concorrentes e lacunas de dados | Diretoria e qualquer IA na nuvem |
| **Leitura completa** | Todas as oportunidades, todos os campos | Pré-vendas e gestão, em rede interna |

Ferramentas: `resumo_executivo` (os dois perfis), `listar_oportunidades`, `ver_oportunidade` e `listar_campos` (só Leitura completa). Chave de **escrita** (a da API de cadastro) **não** funciona no MCP: responde 403.

## 2. Por onde se chega

| Caminho | Endereço | Quando usar |
|---|---|---|
| Rede interna ou VPN | `http://10.10.101.172/api/externo/mcp` | Uso do dia a dia na empresa |
| Internet, via Worker | `https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/mcp` | IA na nuvem (ex.: claude.ai) |

O caminho pela internet existe e responde (401 sem chave), mas **abrir o MCP para a internet é decisão de segurança** (item N42 do [roadmap](ROADMAP.md)). Com a chave Diretoria, uma chave vazada só alcança o resumo executivo. Ainda não foi validado com um cliente de IA na nuvem.

## 3. Criar a chave

1. Entre no Radar como administrador.
2. Vá em **Administração → IA (MCP)** (não é a tela *API (sistemas)*).
3. Crie a chave, escolha o perfil (**Diretoria** ou **Leitura completa**) e dê um nome que diga quem usa (ex.: `diretoria-claude`).
4. **Copie a chave na hora**: ela só aparece uma vez. Guarde em gerenciador de senhas; não cole em chat, e-mail nem no Git.

Regra prática: uma chave por pessoa ou sistema, para poder revogar uma sem afetar as outras.

**Validade: cada chave de IA vale 48 horas** (migração 036). Depois disso a IA recebe `401`, igual a uma chave revogada. Para continuar, o administrador entra no Radar (com a senha, na rede da empresa ou VPN), abre **Administração → IA (MCP)** e clica em **Renovar +48 h** na chave. A chave é a mesma: não precisa reconfigurar o Claude Code, o claude.ai nem o ChatGPT. O total não passa de **90 dias** desde a criação; depois disso, crie uma chave nova. A renovação só existe dentro do Radar (não passa pelo endereço público da internet), então quem está de fora, mesmo com a chave, não consegue estender o prazo.

## 4. Testar antes de conectar a IA

Pré-requisito: Node instalado e o repositório atualizado (`git pull`). Na pasta do projeto, no PowerShell:

**Pela rede interna (empresa ou VPN):**

```powershell
$env:CHAVE_RADAR = Read-Host "Chave"
node scripts/teste-mcp.mjs
```

**Pela internet (via Worker):**

```powershell
$env:RADAR_URL = "https://radar-api-externa.agentanalisedegoverno.workers.dev"
node scripts/teste-mcp.mjs
```

O `Read-Host` pede a chave sem deixá-la no histórico, e o script nunca a imprime ([`scripts/teste-mcp.mjs`](../scripts/teste-mcp.mjs)).

**Resultado esperado**
- `✔ initialize`, `✔ tools/list` e o perfil detectado (Diretoria ou Leitura completa).
- Perfil Diretoria: um resumo (oportunidades, status, win rate, No Go por motivo) e `✔ perfil Diretoria não lista oportunidades`.
- Perfil Leitura completa: `✔ listar_campos`.
- Última linha: `RESULTADO: o MCP está funcionando.`

Se algo falhar, veja a seção 9.

## 5. Conectar o Claude Code

O guia na tela **Administração → IA (MCP)** traz o comando pronto para cada ferramenta. Para o Claude Code:

```powershell
claude mcp add --transport http --scope user radar-prevendas http://10.10.101.172/api/externo/mcp --header "Authorization: Bearer <sua chave>"
```

Fora da rede da empresa, troque o endereço pelo do Worker (seção 2).

Se já existir um `radar-prevendas` antigo (o cliente local que apontava para o site desligado), remova antes:

```powershell
claude mcp remove radar-prevendas
```

Depois reinicie o Claude Code e confira com `claude mcp list`: o `radar-prevendas` deve aparecer conectado. A chave fica na configuração do seu usuário; trate esse arquivo como segredo.

Primeira pergunta para validar: "Faça o resumo executivo das oportunidades de 2026."

## 6. Conectar o claude.ai (IA na nuvem)

O claude.ai chama o Radar **de fora da empresa**, então só alcança o endereço público (Worker), nunca o IP interno. Adotar isso como padrão da empresa é a decisão N42 ([DECISAO-N42-MCP-NA-NUVEM.md](DECISAO-N42-MCP-NA-NUVEM.md)). Use **sempre a chave Diretoria**, porque o claude.ai é um serviço de terceiros.

**Antes: teste o caminho pela internet, com a VPN desligada.** Rode o roteiro da seção 4 apontando para o Worker. Se ele falhar, não adianta conectar o claude.ai. Em 28/12/2026 esse caminho foi testado com chave real (Leitura completa): `initialize`, as quatro ferramentas e `resumo_executivo` responderam 200 pelo Worker, sem VPN.

Dados da conexão:

| Item | Valor |
|---|---|
| URL | `https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo/mcp` |
| Cabeçalho | `Authorization` = `Bearer <sua chave Diretoria>` |

Passos:

1. Em claude.ai: **Configurações → Conectores → Adicionar conector personalizado**.
2. **Nome:** `Radar Pré-Vendas`. **URL:** a da tabela.
3. Nas **opções avançadas**, procure a seção **Request headers** (cabeçalhos da requisição) e adicione o cabeçalho `authorization` com o valor `Bearer <chave>`. O `Bearer` seguido de **um espaço** é obrigatório: sem ele o Radar responde 401. **Não** preencha client ID nem secret (isso é OAuth, que o Radar não usa).
4. Salve e **ative o conector** na conversa.
5. Pergunte: "Faça o resumo executivo das oportunidades de 2026." O esperado é ele chamar `resumo_executivo` e responder com os números do Radar.
6. Em planos de equipe ou empresa, quem adiciona o conector normalmente é o administrador do workspace, em **Configurações da organização → Conectores**.

**Ainda não validado na prática:** a documentação do fornecedor ([cabeçalhos em conectores personalizados](https://claude.com/docs/connectors/building/authentication)) diz que o claude.ai aceita um cabeçalho fixo, e não só OAuth, mas ninguém da equipe conectou ainda. Se o formulário **não tiver** o campo de cabeçalhos e só pedir OAuth (client ID e secret), o claude.ai não consegue autenticar com a chave Bearer, e o caminho fica bloqueado até o OAuth (N43). Registre como o formulário aparece.

## 7. Conectar o ChatGPT (só o resumo executivo)

O conector MCP do ChatGPT só aceita OAuth ou nenhuma autenticação; o Radar usa chave Bearer, então o caminho é um **GPT personalizado com Actions**, só com o resumo. Use a chave **Diretoria**, e faça antes o teste pela internet da seção 4.

Passos:

1. Em chatgpt.com: **Explorar GPTs → Criar** (exige um plano que permita criar GPTs, como Plus, Team ou Enterprise).
2. Na aba **Configurar**, dê o nome `Radar Pré-Vendas (Diretoria)` e uma instrução curta, por exemplo: "Responda só com base no resumo executivo do Radar, em português. Se faltar dado, diga que falta."
3. Em **Ações → Criar nova ação**.
4. Em **Esquema**, cole o conteúdo de [`api-resumo-executivo.openapi.json`](api-resumo-executivo.openapi.json): um único `GET /resumo-executivo` pelo Worker, em HTTPS.
5. Em **Autenticação**: **Chave de API** → tipo **Bearer** → cole a chave **Diretoria**.
6. Em **compartilhamento**, escolha **só você** ou o **workspace da empresa**, nunca público.
7. Teste no painel de visualização: "Faça o resumo executivo das oportunidades de 2026." A primeira chamada pede permissão para usar a ação; aceite.

Por que é seguro: com a chave Diretoria o servidor só atende o resumo; as outras rotas respondem 403, mesmo que o esquema fosse alterado. O que passa pela OpenAI são os agregados (valores em reais, concorrentes com até 3 órgãos cada, e lacunas de dados), então vale conferir o contrato e a política do plano.

Não use o esquema `api-leitura.openapi.json` no ChatGPT, a menos que o GPT precise das oportunidades completas; ele exige chave de Leitura completa e expõe os dados completos à OpenAI. O OAuth, que permitiria o conector MCP nativo, é o item N43 do roadmap.

O esquema do resumo foi escrito à mão e é protegido por teste (`src/api-resumo-doc.test.ts`). **Não foi validado com o ChatGPT real**: se o editor recusar o esquema, registre a mensagem de erro.

### Se algo falhar na nuvem

| Sintoma | Causa provável |
|---|---|
| 401 | Chave errada, com espaço, ou revogada: criar outra |
| 403 | Chave de escrita (a da API de cadastro) em vez da chave do MCP |
| Timeout | Worker ou servidor fora do ar |
| claude.ai não lista as ferramentas | Cabeçalho não aceito, ou formulário que só aceita OAuth |
| ChatGPT não consegue chamar a ação | Esquema inválido, ou chave não salva |

### O que já foi testado (28/12/2026)

Pela rede interna, com chaves temporárias já revogadas: o perfil Diretoria lista só `resumo_executivo`, devolve o resumo de 2026 e é barrado em `listar_oportunidades` (403 no REST); o perfil Leitura completa lista as quatro ferramentas e todas funcionam; sem chave, 401, inclusive pelo Worker. **Não testado:** chamadas pelo Worker com chave, o claude.ai real e o ChatGPT real.

## 8. O que perguntar

**Diretoria**
- "Faça o resumo executivo das oportunidades de 2026."
- "Qual o win rate nas disputas encerradas?"
- "Quais os principais motivos de No Go e quanto em reais eles barraram?"
- "Quantas oportunidades foram barradas por falta de certificação?"
- "Quais concorrentes venceram mais disputas?"
- "Quais lacunas de dados atrapalham essa análise?"

**Leitura completa (pré-vendas e gestão)**
- "Liste as oportunidades Go com pregão nas próximas duas semanas."
- "Mostre a oportunidade 2026-0001 com todos os campos."
- "Quais oportunidades do órgão X mudaram desde ontem?"
- "Quais valores válidos existem para status e torre?" (usa `listar_campos`)

Peça sempre o recorte (ano, torre, status): o resumo informa qual recorte usou. Os números de valor e de win rate vêm do Radar, não da IA; se algo parecer estranho, peça "mostre os dados brutos que usou".

## 9. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| `401` | Chave ausente, errada, revogada ou **vencida** (48 horas) | Conferir em *IA (MCP)* se a chave está **ativa** e não aparece como "EXPIRADA" (se estiver, clique em **Renovar +48 h**) (a lista mostra "revogada" ao lado das revogadas); conferir se copiou a chave inteira (`rdr_…`); criar outra |
| Claude Code mostra `radar-prevendas` com erro 401 | A chave da configuração foi revogada (aconteceu com a `mcp-gestao`) | Criar chave nova, `claude mcp remove radar-prevendas` e `claude mcp add …` de novo |
| `403` | Chave de escrita (a da API de cadastro) | Criar a chave em *IA (MCP)* |
| Perfil Diretoria só vê uma ferramenta | É assim mesmo | Para ver oportunidades, usar Leitura completa |
| Timeout em `10.10.101.172` | Fora da rede da empresa e da VPN | Conectar a VPN ou usar o Worker |
| "Não foi possível falar com o Radar (rede ou endereço)" | Cliente **local** antigo (`mcp/`) em versão anterior à correção do endereço padrão | Trocar para o MCP remoto (seção 5) ou atualizar o repositório; o cliente local só aceita `https` |
| `teste-mcp.mjs` diz que a chave não tem o formato esperado | Chave com espaço ou quebra de linha | Digitar de novo; o formato é `rdr_` mais letras, números, `-` e `_` |
| ChatGPT recusa o esquema | Formato ou limite de tamanho | Registrar a mensagem de erro e abrir um chamado |

Se continuar, envie a **saída do script (sem a chave)** para quem mantém o Radar.

## 10. Segurança e revogação

- A chave é uma senha de leitura: gerenciador de senhas, nunca chat, e-mail ou Git.
- O MCP só lê; não cria, altera nem apaga oportunidades.
- **Revogar:** em Administração → IA (MCP), revogue a chave. Vale na hora. Faça isso se a chave vazar, se a pessoa sair ou ao trocar de dispositivo.
- **Validade de 48 horas:** a chave de IA expira sozinha; renovar exige o administrador logado no Radar (rede da empresa ou VPN), até 90 dias no total.
- Revise de tempos em tempos as chaves criadas e revogue as que ninguém usa.
- Na rede interna o servidor responde em `http` (o HTTPS interno é o item N41): não digite a chave em redes que você não controla.

## 11. Referências

- [MCP-REMOTO.md](MCP-REMOTO.md): guia técnico, outros clientes e perguntas de exemplo.
- [API-EXTERNA.md](API-EXTERNA.md) e [API-LEITURA.md](API-LEITURA.md): a API REST equivalente (Swagger em `/api-docs/index.html`).
- [`api-resumo-executivo.openapi.json`](api-resumo-executivo.openapi.json): a Action do ChatGPT.
- [ROADMAP.md](ROADMAP.md): N41 (HTTPS interno), N42 (exposição na nuvem) e N43 (OAuth para o ChatGPT).
