# Radar Pré-Vendas — front-end React

Reescrita do painel atual (HTML único) em **React 19 + TypeScript + Tailwind v4 + componentes no padrão shadcn/ui**, preservando 100% da usabilidade e das regras já validadas.

## Documentação

Atualizado em 28/12/2026. Índice completo e agrupado em [docs/README.md](docs/README.md). Para quem chega agora: leia a [história da solução](docs/HISTORIA-DA-SOLUCAO.md) e depois a [arquitetura atual](docs/ARQUITETURA-ONPREM.md).

| Documento | Conteúdo |
|---|---|
| [docs/HISTORIA-DA-SOLUCAO.md](docs/HISTORIA-DA-SOLUCAO.md) | **A história da solução**: do problema à arquitetura de hoje |
| [docs/ARQUITETURA-ONPREM.md](docs/ARQUITETURA-ONPREM.md) | **Arquitetura atual (produção no servidor da empresa)**: componentes, login local, API externa (Worker + túnel), entrega por puxada, backup, observabilidade, limites e riscos |
| [docs/DIAGRAMAS.md](docs/DIAGRAMAS.md) | Catálogo de diagramas, em camadas, com SVG |
| [docs/GOVERNANCA-ENTREGA.md](docs/GOVERNANCA-ENTREGA.md) | Governança da entrega: PR, CI, revisão, aprovação do deploy, reversão |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Backlog por criticidade e entregas. **Toda alteração na solução atualiza o roadmap** (o CI cobra) |
| [docs/ONPREM.md](docs/ONPREM.md) · [docs/OPERACAO.md](docs/OPERACAO.md) · [docs/BACKUP.md](docs/BACKUP.md) | Operação do servidor: instalação, timers, configuração, backup e restauração, solução de problemas |
| [docs/API-EXTERNA.md](docs/API-EXTERNA.md) · [docs/API-LEITURA.md](docs/API-LEITURA.md) · [docs/MCP-REMOTO.md](docs/MCP-REMOTO.md) | API para outras aplicações (escrita e leitura) e MCP remoto somente leitura. OpenAPI: [docs/api-externa.openapi.json](docs/api-externa.openapi.json) |
| [docs/MANUAL-API-PASSO-A-PASSO.md](docs/MANUAL-API-PASSO-A-PASSO.md) · [docs/MANUAL-USUARIOS-E-SENHAS.md](docs/MANUAL-USUARIOS-E-SENHAS.md) | Manuais: chamar a API externa e criar usuários/redefinir senhas |
| [docs/ARQUITETURA.md](docs/ARQUITETURA.md) · [docs/CADASTRO-OPORTUNIDADES.md](docs/CADASTRO-OPORTUNIDADES.md) | Regras de negócio, modelo de dados e especificação do cadastro de oportunidades |
| [docs/TESTES.md](docs/TESTES.md) | Bateria de testes: regressão, segurança, carga e desempenho; como rodar e achados |
| [docs/REQUISITOS-INFRA.md](docs/REQUISITOS-INFRA.md) · [docs/CONTAS-E-SERVICOS.md](docs/CONTAS-E-SERVICOS.md) | Requisitos de infraestrutura (Parte E: IP de saída da ConLicitações) e contas/serviços em uso |
| [docs/EMAIL-NOVAS-OPORTUNIDADES.md](docs/EMAIL-NOVAS-OPORTUNIDADES.md) · [docs/MONITORAMENTO-LICITACOES.md](docs/MONITORAMENTO-LICITACOES.md) | E-mail a cada nova oportunidade (SMTP do Gmail) e monitor de licitações (desligado) |
| [docs/API-COMPRAS-GOV-ENDPOINTS.md](docs/API-COMPRAS-GOV-ENDPOINTS.md) | Mapa dos endpoints da API de dados abertos do Compras.gov.br |
| [docs/INTEGRACAO-PLANNER.md](docs/INTEGRACAO-PLANNER.md) · [planner-auto/](planner-auto/README.md) | Integração com o Planner (**não roda hoje**; mantida para retomada) |
| [db/migrations/](db/migrations/) | Esquema, funções e privilégios do banco (migrações aditivas, até a 036) |

> **Produção: servidor da empresa.** O Radar roda em `http://10.10.101.172` (intranet/VPN): nginx na porta 80 na frente de um serviço Node (`radar.service`), PostgreSQL 17 local, login local por e-mail e senha, rotinas em timers do systemd, backup local + Veeam, deploy por puxada de pacotes do GitHub, painel aberto `/status/`. A única entrada pela internet é o Cloudflare Worker `radar-api-externa` + túnel, que só repassa `GET`/`POST` em `/api/externo/*` (API externa e MCP remoto). Versão publicada: onprem-24 (`8979aee`). O Render é apenas homologação de teste.

**Em uma frase:** o PostgreSQL do servidor é a fonte da verdade; o time cadastra oportunidades na aba **Oportunidades**; o painel de métricas, os e-mails de aviso, a API externa e o MCP leem desse banco. A planilha deixou de alimentar o banco em 27/10/2026.

## Rodar

```bash
npm install
npm run mock:api   # terminal 1: API local de demonstração (somente loopback)
npm run dev        # terminal 2: painel em http://localhost:5173
npm run test       # regras de filtro + paridade numérica com o painel HTML
npm run build      # typecheck + bundle de produção (dist/)
```

No desenvolvimento, o Vite encaminha `/api` para `http://127.0.0.1:8000`. O painel tenta primeiro `GET /api/rows` e, se a API estiver indisponível, usa o arquivo de fallback configurado em `VITE_DATA_URL`. A resposta aceita `[...]` ou `{ "rows": [...], "updatedAt": "..." }`.

`public/data.json` contém exclusivamente linhas **sintéticas** para demonstração. A base real não deve ser colocada em `public/`, no bundle, nem no Git. Para mantê-la neste clone local, use `.local/data.json` (já ignorado pelo Git); não a sirva pelo Vite ou por um host público.

O mock oferece `GET /api/rows`, `GET /api/status` e `POST /api/sync`. O botão do painel apenas relê o mock e atualiza o cache; ele não acessa nem altera o SharePoint. O status mostra explicitamente “API de demonstração”.

## Regras que não mudam (herdadas do painel)

- **Somente leitura**: este front nunca grava na planilha original (`BaseLicitacao`). Só consome o dataset já calculado.
- **Datas**: Ano e Mês derivam de **Data Pregão**.
- **Ano obrigatório**: sem Ano selecionado o painel abre em branco (sem métricas).
- **Mês é filho de Ano** (cascata); filtros com "Selecionar todos / Desmarcar todos" estilo Excel (tri-state).
- **Drill-down** (Processo / Órgão / Descritivo) nos cards de status e nos motivos de No Go.
- Ícone "i" com explicação curta em cada KPI de Pipeline financeiro e Competitividade & conversão.
- **Coluna "Ação IA"**: não é tratada aqui. O schema apenas a repassa (`acaoIA`); nenhuma métrica ou gráfico é construído sobre ela.

## Stack e por quê

| Camada | Escolha | Motivo / trade-off |
|---|---|---|
| Build | Vite | HMR rápido, build simples; sem SSR (painel interno, dados já prontos). |
| UI | Tailwind v4 + Radix (Popover, Dialog, Tabs, Checkbox) em `components/ui/*` no padrão shadcn | Acessibilidade (foco, Esc, ARIA) pronta; código dentro do repo, sem dependência de CLI. |
| Estado | Zustand (filtros, drill) | Pequeno, sem Provider; seletores evitam re-render. |
| Dados | TanStack Query + Zod | Cache, retry, revalidação ao focar a aba; Zod valida o contrato na borda. |
| Gráficos | Barras CSS + donut SVG próprios | Zero dependência extra; Recharts só se surgirem séries temporais/tooltips ricos. |
| Fontes | `@fontsource` (self-hosted) | Sem chamada a Google Fonts; mesma tipografia do painel. |

## Performance

- Métricas calculadas **uma vez** por mudança de filtro (`useMemo`) com `useDeferredValue`: checkboxes respondem na hora, o recálculo vem em seguida.
- Abas Metodologia e Plano de Ação em `React.lazy` (fora do bundle inicial).
- Componentes de lista/gráfico em `memo`; linhas do drill-down com `content-visibility: auto`.
- Build atual: JS inicial ≈ 494 kB (≈ 154 kB gzip), CSS ≈ 8 kB gzip. Maior peso: React + Radix + Zod.

## Estrutura

```
src/
  domain/      regras puras (filters, metrics, maturity, plano, types) — testáveis
  store/       zustand (filters, drill)
  data/        leitura API-first com fallback e validação Zod
  components/  UI compartilhada (+ ui/ no padrão shadcn)
  features/    exec · inter · ops · meta · plano
scripts/
  mock-api.mjs API local de demonstração, sem dependências adicionais
```

## Segurança e publicação

- O repositório e o build não devem conter a planilha interna nem credenciais. `.local/`, `.env*` (exceto `.env.example`), `dist/` e arquivos temporários estão ignorados; há testes e o `check:dist` que barram dados reais.
- `public/_headers` define os headers de segurança do site; em produção ele é servido pelo nginx do servidor.
- A entrega segue branch, Pull Request, CI, merge por revisor, workflow **Pacote on-prem**, aprovação no environment `onprem` e puxada pelo servidor (ver [docs/GOVERNANCA-ENTREGA.md](docs/GOVERNANCA-ENTREGA.md)). A `main` é protegida por ruleset.
- Política de segurança e como reportar vulnerabilidade: [SECURITY.md](SECURITY.md).

## Dados: PostgreSQL local como fonte da verdade

**Entradas:** cadastro e edição na aba **Oportunidades** (API `functions/api/oportunidades/*`, regras no banco, histórico e bloqueio otimista) e a API externa (`/api/externo/*`). **Saídas:** painel de métricas (`GET /api/rows`), e-mails de aviso, backup, API de leitura e MCP. Detalhes em [docs/ARQUITETURA.md](docs/ARQUITETURA.md) e [docs/ARQUITETURA-ONPREM.md](docs/ARQUITETURA-ONPREM.md).

**Proteção:** a API **falha fechada**: sem sessão válida responde 401. Escritas exigem ainda o cabeçalho anti-CSRF. No servidor, a configuração fica em `/etc/radar/` (fora do repositório):

| Arquivo | Conteúdo |
|---|---|
| `radar.env` | `DATABASE_URL` (papel `radar_leitor`, painel somente leitura) e `DATABASE_URL_APP` (papel `radar_app`, só executa as funções de cadastro) |
| `tarefas.env` | configuração das rotinas (e-mails, expurgo, monitor) |
| `deploy.env` | repositório e `DATABASE_URL_MIGRACAO` (papel `radar_owner`, só para migrações) |
| `backup.env` / `backup.pass` | configuração e senha de criptografia do backup |

**Acesso:** login local (e-mail + senha com scrypt). Perfis: **administrador** (tudo), **editor** (cadastra e edita) e **visualizador** (só consulta); **só o administrador** arquiva/restaura e gerencia listas, perfis e chaves. Criação de usuários e troca de senha: [docs/MANUAL-USUARIOS-E-SENHAS.md](docs/MANUAL-USUARIOS-E-SENHAS.md).

`functions/_lib/rows.ts` mantém o mapeamento do painel. O código de login Microsoft (MSAL, `src/auth/`) segue no repositório, **desligado**: só ativa com `VITE_MS_CLIENT_ID`/`VITE_MS_TENANT_ID`, que não são definidos.

## Esteira CI/CD (`.github/workflows`)

| Workflow | Papel |
|---|---|
| `pipeline.yml` / `ci.yml` | PR e `main`: `tsc`, Vitest com cobertura, build + `check:dist` (orçamento de bundle e bloqueio de dados reais), e2e Playwright com axe, `npm audit`, revisão de dependências |
| `codeql.yml` | análise estática |
| `pacote-onprem.yml` | gera o pacote on-prem a partir da `main` (`npm run build:onprem` e `npm run empacotar:onprem`) e o publica após aprovação no environment `onprem` |
| `planner-integracao.yml`, `enviar-emails.yml`, `expurgo-arquivadas.yml`, `monitoramento-licitacoes.yml` | pertencem ao sistema antigo, congelado e **desativados no GitHub**; as rotinas de hoje rodam em timers do servidor (os de e-mail e Planner ainda são citados pelo código, por isso não foram apagados) |

O servidor puxa o pacote aprovado, aplica as migrações, verifica e, se falhar, reverte (`reverter.sh`). Passo a passo e controles: [docs/GOVERNANCA-ENTREGA.md](docs/GOVERNANCA-ENTREGA.md) e [docs/OPERACAO.md](docs/OPERACAO.md).

## Verificação

- `npm run check` (typecheck + testes + build) e `npm run check:dist`; `npm run test:e2e` (Playwright; `npx playwright install chromium` na primeira vez).
- Os testes de paridade com o HTML legado (`parity.test.ts`) só rodam se `../radar-pre-vendas.html` existir; a regressão contínua vem dos snapshots em `src/domain/__snapshots__` (mudou regra → `vitest -u` e revisar o diff).
- ESLint não foi adicionado: `typescript-eslint` ainda não suporta TypeScript 7 (o gate de tipos é o `tsc`).

## Fontes de licitações

- O monitor de licitações (PNCP) existe, mas está **desligado**; como ligá-lo: [docs/MONITORAMENTO-LICITACOES.md](docs/MONITORAMENTO-LICITACOES.md).
- Para a fonte privada ConLicitações, o token fica em `/etc/radar/tarefas.env` (nunca no código, em `VITE_*`, em arquivos versionados ou no navegador). O fornecedor restringe por IP: o IP de saída precisa ser autorizado por ele (ver Parte E de [docs/REQUISITOS-INFRA.md](docs/REQUISITOS-INFRA.md)); não contorne essa restrição.

## Lacunas / próximos passos

O estado atual e as melhorias planejadas estão em [docs/ROADMAP.md](docs/ROADMAP.md).
