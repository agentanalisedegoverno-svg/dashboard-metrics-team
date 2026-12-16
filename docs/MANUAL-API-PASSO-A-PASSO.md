# Manual: como chamar a API do Radar Pré-Vendas (passo a passo)

Para quem vai **ajustar a outra solução** que envia oportunidades para o Radar (ou consultá-las). Funciona como uma página de Swagger: endereço, autenticação, cada chamada com exemplo e a lista de respostas. Os detalhes de cada campo estão em [API-EXTERNA.md](API-EXTERNA.md) (criar), [API-LEITURA.md](API-LEITURA.md) (consultar) e na especificação [api-externa.openapi.json](api-externa.openapi.json) (importe no Postman, Insomnia ou no editor do Swagger).

> **Importante: a URL mudou.** Com a migração para o servidor da CTC, o endereço antigo (`https://radar-prevendas.pages.dev/api/externo`) foi **fechado em 16/12/2026** (qualquer chamada recebe um redirecionamento ao login do Cloudflare Access e nada chega ao Radar). A chave de API **não muda**: continua valendo a mesma. Só troque a URL base.

## 1. Resumo (uma tela)

| | |
|---|---|
| **URL base (nova)** | `https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo` |
| **URL base (antiga, já fechada)** | `https://radar-prevendas.pages.dev/api/externo` |
| **Autenticação** | cabeçalho `Authorization: Bearer rdr_...` (ou `x-api-key: rdr_...`) |
| **Métodos aceitos** | **`GET`** e **`POST`**. **Não existe `PUT`** nem `PATCH`/`DELETE`: qualquer outro método recebe `405` |
| **Criar oportunidade** | `POST /oportunidades` (chave de escrita) |
| **Consultar** | `GET /oportunidades`, `GET /oportunidades/{codigo}` (chave de leitura) |
| **Listas válidas** | `GET /campos` (qualquer uma das duas chaves) |
| **Formato** | JSON, UTF-8, `Content-Type: application/json` |
| **Limite de corpo** | 64 KB |
| **Limite de uso** | 60 chamadas por minuto (`429` com `Retry-After`) |

Só os caminhos que começam por `/api/externo/` passam pela URL acima. Qualquer outro caminho devolve `404`.

## 2. Como funciona o caminho da chamada

```
Sua aplicação (internet)
   └─▶ Worker da Cloudflare  (só aceita GET/POST em /api/externo/*)
         └─▶ Túnel seguro (cloudflared, conexão de saída do servidor)
               └─▶ Radar no servidor da CTC (srv-radar-prevendas)
                     └─▶ Banco PostgreSQL local
```

- O servidor da CTC **não abre nenhuma porta para a internet**. Quem conecta é o servidor, saindo para a Cloudflare.
- O painel do Radar (`http://10.10.101.172`) continua acessível só pela rede interna/VPN. Pela internet chega **apenas** a API.
- A proteção da API é a **chave**. Sem chave válida, a resposta é `401`.

## 3. Criar a chave de API

Faça isso uma vez por aplicação. **Se a aplicação já tem uma chave cadastrada, não crie outra:** a chave existente foi copiada para o servidor novo junto com o banco e continua valendo (só o hash dela fica guardado).

1. Entre no Radar pela rede interna/VPN: `http://10.10.101.172`, com seu e-mail e senha (veja [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md)). É preciso ser **administrador**.
2. Abra **Administração → API**.
3. Informe o **nome da aplicação** (ex.: `sistema-contratos`; ele aparece como autor `api:sistema-contratos` nas oportunidades) e escolha o tipo:
   - **Escrita**: cria oportunidades (`POST`).
   - **Leitura**: só consulta (`GET`).
   Uma chave nunca faz o que é da outra (`403`). Se a aplicação precisa criar **e** consultar, crie duas chaves.
4. Clique em **Criar chave**. A chave (`rdr_...`) aparece **uma única vez**. Copie e guarde em cofre de senhas. O banco guarda só o hash: ela **não pode ser recuperada**.
5. Entregue a chave à equipe da outra solução por um canal seguro (nunca por e-mail ou chat em texto aberto).
6. **Trocar ou desligar:** na mesma tela, crie a nova e **revogue** a antiga. A revogação vale na hora.

## 4. Chamadas

Nos exemplos, `BASE` é a URL base nova e `CHAVE` é a chave `rdr_...`.

### 4.1 `GET /campos`: listas e campos válidos

Devolve os campos aceitos, o que é obrigatório e as **listas de valores válidos** (status, UF, modalidade, linha de serviço, etc.). Consulte este endpoint em vez de fixar listas no código: o administrador pode editar as listas no Radar.

```bash
curl -s "$BASE/campos" -H "Authorization: Bearer $CHAVE"
```

### 4.2 `POST /oportunidades`: criar uma oportunidade

Campos obrigatórios: `status`, `orgao`, `descritivo`, `data_pregao_dt` (`AAAA-MM-DD`), e `torre` quando não enviar `linha_servico`. Todos os demais campos estão em [API-EXTERNA.md](API-EXTERNA.md#campos). Campos desconhecidos são ignorados.

Cabeçalhos:

| Cabeçalho | Obrigatório | Para quê |
|---|---|---|
| `Authorization: Bearer rdr_...` | sim | identifica a aplicação |
| `Content-Type: application/json` | sim | formato do corpo |
| `Idempotency-Key: <id do pedido na origem>` | recomendado | repetir a mesma chamada (timeout, erro de rede) **não duplica**: devolve a mesma oportunidade |

Exemplo:

```bash
curl -X POST "$BASE/oportunidades" \
  -H "Authorization: Bearer $CHAVE" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: pedido-2026-000123" \
  -d '{
    "solicitante": "Maria Souza (Contratos)",
    "status": "Prospect",
    "orgao": "Prefeitura de Exemplo",
    "descritivo": "Link dedicado de 1 Gbps",
    "data_pregao_dt": "2026-12-10",
    "hora_pregao": "10:00",
    "processo": "45/2026",
    "uf": "DF",
    "linha_servico": "Conectividade",
    "analista": "Ana",
    "orcamento": 120000.50,
    "duracao_contrato_meses": 24
  }'
```

PowerShell:

```powershell
$h = @{ Authorization = "Bearer $env:CHAVE_RADAR"; "Idempotency-Key" = "pedido-2026-000123" }
$corpo = @{ status="Prospect"; orgao="Prefeitura de Exemplo"; descritivo="Link dedicado de 1 Gbps"; data_pregao_dt="2026-12-10"; linha_servico="Conectividade" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "$BASE/oportunidades" -Headers $h -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($corpo))
```

Python:

```python
import os, requests
r = requests.post(
    f"{BASE}/oportunidades",
    headers={"Authorization": f"Bearer {os.environ['CHAVE_RADAR']}", "Idempotency-Key": "pedido-2026-000123"},
    json={"status": "Prospect", "orgao": "Prefeitura de Exemplo", "descritivo": "Link dedicado de 1 Gbps",
          "data_pregao_dt": "2026-12-10", "linha_servico": "Conectividade"},
    timeout=30,
)
print(r.status_code, r.json())
```

**Respostas**

| Código | Quando | O que fazer |
|---|---|---|
| `201` | Criada. Vem `id`, `codigo` (`AAAA-NNNN`) e `versao` | **Guarde o `codigo`**: é a identificação da oportunidade no Radar |
| `200` com `"idempotente": true` | Mesma `Idempotency-Key` repetida | Já estava criada; trate como sucesso |
| `400` | Corpo não é um objeto JSON | Corrija o envio |
| `401` | Chave ausente, inválida ou revogada | Confira a chave |
| `403` | Chave de leitura tentando criar | Use a chave de escrita |
| `405` | Método diferente de `GET`/`POST` (ex.: `PUT`) | Use `POST` para criar |
| `413` | Corpo maior que 64 KB | Reduza o corpo |
| `422` | Dados inválidos: lista `erros` com `campo` e `mensagem` | Corrija e repita com a mesma `Idempotency-Key` |
| `429` | Muitas chamadas | Espere os segundos de `Retry-After` |
| `502` / `503` | Servidor ou túnel indisponível | Repita depois com a mesma `Idempotency-Key` |

Depois de criar, o Radar faz o mesmo que no cadastro manual: histórico (autor `api:<aplicação>`), aviso por e-mail de nova oportunidade (se o módulo de e-mails estiver ligado) e cartão no Planner (se a integração do Planner estiver ativa).

### 4.3 Testar sem gravar nada: `?simular=true`

Acrescente `?simular=true` à URL do `POST`. O Radar executa tudo (validações, regras, código) e **desfaz no fim**: não grava, não envia e-mail e não cria cartão. Devolve `200` com `"simulado": true`, os dados como ficariam e a prévia do e-mail e do cartão.

```bash
curl -X POST "$BASE/oportunidades?simular=true" \
  -H "Authorization: Bearer $CHAVE" -H "Content-Type: application/json" \
  -d '{"status":"Prospect","orgao":"Teste","descritivo":"Simulação","data_pregao_dt":"2026-12-10","linha_servico":"Conectividade"}'
```

> **Não existe ambiente de teste separado.** Sem `?simular=true`, toda chamada cria uma oportunidade **real**. Use a simulação para homologar a integração.

### 4.4 `GET /oportunidades`: listar (chave de leitura)

```bash
curl -s "$BASE/oportunidades?status=Go&limite=50&offset=0" -H "Authorization: Bearer $CHAVE_LEITURA"
```

Filtros: `q`, `status`, `torre`, `uf`, `linha_servico`, `segmento`, `analista`, `orgao`, `pregao_de`, `pregao_ate`, `valor_min`, `valor_max`, `atualizado_desde`, `arquivadas`, `limite` (1 a 500), `offset`. Parâmetro desconhecido devolve `422`. A resposta traz `total`, `limite`, `offset`, `proximo_offset` e `itens`. Detalhes em [API-LEITURA.md](API-LEITURA.md).

### 4.5 `GET /oportunidades/{codigo}`: uma oportunidade (chave de leitura)

```bash
curl -s "$BASE/oportunidades/2026-0001" -H "Authorization: Bearer $CHAVE_LEITURA"
```

## 5. Checklist para ajustar a outra solução

1. Troque a **URL base** pela nova (seção 1).
2. Mantenha a **mesma chave** (se ela já existia). Não é preciso gerar outra.
3. Confirme que a solução usa **`POST`** para criar. Se ela usa `PUT`, ajuste para `POST` (`PUT` devolve `405`).
4. Envie o cabeçalho `Content-Type: application/json` e, de preferência, `Idempotency-Key`.
5. Faça uma chamada com `?simular=true` e confira o `200` com `"simulado": true`.
6. Só então envie uma oportunidade real e confira o `201` e o `codigo` devolvido.
7. Trate `429`, `502` e `503` repetindo depois, com a mesma `Idempotency-Key`.
8. A chave fica **só no servidor** da outra solução, nunca no navegador nem em repositório.

## 6. Problemas comuns

| Sintoma | Causa provável |
|---|---|
| `401` com a chave certa | chave revogada, ou copiada com espaço/quebra de linha; confira em *Administração → API* o último uso |
| `403` | chave do tipo errado (escrita × leitura) |
| `404` | caminho fora de `/api/externo/...` |
| `405` | método diferente de `GET`/`POST` |
| `422` | valor fora das listas (consulte `GET /campos`) ou data em formato errado (`AAAA-MM-DD`) |
| `502` | o túnel ou o servidor está fora do ar; avise o responsável pelo Radar (veja *Operação* abaixo) |

## 7. Operação (para quem mantém o servidor)

- Serviço do túnel: `systemctl is-active cloudflared` deve responder `active`.
- Saúde do Radar: `curl -s http://127.0.0.1:3000/healthz`.
- Painel Cloudflare: *Networking → Tunnels → `radar-onprem`* deve estar **Healthy**; *Workers → VPC* mostra o serviço `radar-app`; o Worker é `radar-api-externa`.
- Se o túnel cair, a API responde `502`; o painel interno continua funcionando.
- O Worker é a única peça exposta à internet e só repassa `GET`/`POST` em `/api/externo/*`, com corpo de até 64 KB.
