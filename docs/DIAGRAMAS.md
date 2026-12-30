# Diagramas do Radar Pré-Vendas

> **Arquitetura em produção (dezembro/2026):** todos os desenhos abaixo mostram o Radar **no servidor da empresa** (`srv-radar-prevendas`, só intranet/VPN), com a única entrada pela internet sendo o Worker da Cloudflare para a API externa. A página de referência em texto é [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md). O que ficou para trás (Cloudflare Pages/Access, Azure, Neon, Supabase, backup no Drive, rotinas no GitHub Actions, carga da planilha, Planner) **não aparece** nos desenhos.

| | |
|---|---|
| **Propósito** | Catálogo visual de todos os fluxos da aplicação, do contexto ao detalhe, para quem desenvolve, opera, audita ou aprova mudanças |
| **Versão / atualização** | 2.1 · 30/12/2026 · cobre as migrações 001 a 036 · versão publicada `onprem-26-098d770` |
| **Fonte** | Mermaid, neste arquivo (o GitHub desenha sozinho). Versões em SVG em [diagramas/](diagramas/), geradas por `npm run diagramas` |
| **Padrão adotado** | Guia *Architecture design diagrams* da Microsoft (Well-Architected): camadas **contexto → contêiner → componente**, mais implantação, fluxo de dados com fronteiras de confiança (STRIDE), sequência por caso de uso, jornada do usuário, estado, ER e fluxo de identidade; vocabulário do **C4** (contexto/contêiner/componente) e do **UML** (sequência/estado) |
| **Relacionados** | [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md) (referência da arquitetura), [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md), [ONPREM.md](ONPREM.md), [OPERACAO.md](OPERACAO.md), [TESTES.md](TESTES.md), [MCP-REMOTO.md](MCP-REMOTO.md) |

## Como ler

Convenções iguais em **todos** os diagramas (consistência é parte do padrão):

```mermaid
flowchart LR
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a

  P(["Pessoa"]):::pessoa
  I["Componente nosso (interno)"]:::interno
  E["Sistema externo (borda tracejada)"]:::externo
  D[("Banco de dados ou arquivo")]:::dados
  A{{"Rotina agendada (timer do systemd)"}}:::agenda
  P -->|"chamada síncrona (linha cheia)"| I
  A -.->|"disparo agendado ou assíncrono (linha tracejada)"| I
  I -->|"a seta sai de quem inicia e chega a quem é chamado"| E
  I --> D
```

- **Forma + texto, não só cor:** pessoa = estádio, banco/arquivo = cilindro, rotina agendada = hexágono, externo = borda tracejada. A cor reforça, nunca é a única pista.
- **Setas** vão do iniciador para a dependência; a resposta, quando importa, aparece como seta separada.
- **Rótulo de papel de banco** (`radar_app`, `radar_leitor`…) indica com qual credencial o componente fala com o banco.

## Índice

| Camada | Diagramas |
|---|---|
| **Visão geral** | [D1 Contexto](#d1--contexto-c4-nível-1) · [D2 Contêineres](#d2--contêineres-c4-nível-2) · [D3 Implantação](#d3--implantação-onde-cada-coisa-roda) · [D4 Componentes](#d4--componentes-c4-nível-3) |
| **Usuário e acesso** | [D5 Jornada do usuário](#d5--jornada-do-usuário) · [D6 Perfis e permissões](#d6--perfis-e-permissões-identidade-e-acesso) |
| **Cadastro** | [D7 Cadastro](#d7--cadastro-de-oportunidade) · [D8 Edição concorrente](#d8--edição-concorrente-versão-otimista) · [D9 Regras de validação](#d9--regras-de-validação) · [D10 Estados](#d10--ciclo-de-vida-estados) · [D11 Consulta de CNPJ](#d11--consulta-de-cnpj) |
| **Integrações** | [D12 API externa e MCP para IA](#d12--api-externa-e-mcp-para-ia-somente-leitura) · [D13 E-mail](#d13--e-mail-de-nova-oportunidade) |
| **Confiabilidade e entrega** | [D14 Backup e resiliência](#d14--backup-restauração-e-resiliência) · [D15 Entrega e testes (CI)](#d15--entrega-e-testes-ci) · [D16 Governança da entrega](#d16--governança-da-entrega-esteira) |
| **Segurança e dados** | [D17 Fluxo de dados e STRIDE](#d17--fluxo-de-dados-e-fronteiras-de-confiança-stride) · [D18 Papéis do banco](#d18--papéis-do-banco-e-privilégios) · [D19 Modelo de dados](#d19--modelo-de-dados-er) |
| **Infraestrutura** | [D20 Arquitetura em camadas](#d20--arquitetura-em-camadas-servidor-da-empresa) · [D21 Rede e portas](#d21--rede-e-portas-quem-inicia-a-conexão-em-que-porta) · [D22 Anatomia de uma requisição](#d22--anatomia-de-uma-requisição-api-onde-cada-marca-é-criada) |

---

## Visão geral

### D1 · Contexto (C4 nível 1)

*Tipo: contexto · Escopo: o sistema como caixa-preta, com quem fala · Pergunta que responde: **quem usa e do que depende?***

```mermaid
flowchart TB
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a

  adm(["Administrador<br/>gerencia perfis, listas, chaves de API<br/>e e-mails; arquiva"]):::pessoa
  edt(["Editor (pré-vendas)<br/>cadastra e edita"]):::pessoa
  vis(["Visualizador<br/>somente consulta"]):::pessoa
  dest(["Destinatários dos avisos<br/>nova oportunidade e mudança de status"]):::pessoa
  dir(["Diretoria e agentes de IA<br/>consultam por chave, só leitura"]):::pessoa

  subgraph fronteira["Fronteira do sistema: servidor da empresa (intranet e VPN)"]
    radar["<b>Radar Pré-Vendas</b><br/>painel de métricas e cadastro de oportunidades<br/>de licitações do governo<br/>login local (e-mail e senha), perfis por pessoa"]:::interno
  end

  cf["Cloudflare: Worker + Tunnel<br/>única entrada pela internet<br/>só GET e POST em /api/externo/*"]:::externo
  ext["Aplicações externas (SaaS)<br/>criam oportunidades pela API<br/>chave rdr_... com escopo escrita"]:::externo
  gmail["Gmail (SMTP)"]:::externo
  receita["APIs públicas de CNPJ<br/>dados da Receita Federal"]:::externo
  gh["GitHub Releases<br/>pacote onprem-N-sha, o servidor puxa"]:::externo
  veeam["Veeam<br/>cópia dos backups às 04:00"]:::externo

  adm -->|"http, rede interna ou VPN"| radar
  edt -->|"http, rede interna ou VPN"| radar
  vis -->|"http, rede interna ou VPN"| radar
  ext -->|"HTTPS + chave"| cf
  dir -->|"MCP e consulta por chave de leitura ou diretoria<br/>direto na rede interna ou pelo Worker (HTTPS)"| cf
  cf -->|"túnel de saída do servidor"| radar
  radar -->|"consulta razão social e matriz ou filial"| receita
  radar -->|"envia os avisos"| gmail
  gmail -.->|"entrega o e-mail"| dest
  radar -.->|"baixa a versão nova (saída HTTPS)"| gh
  veeam -.->|"copia /var/backups/radar"| radar
```

### D2 · Contêineres (C4 nível 2)

*Tipo: contêiner · Escopo: as peças executáveis, tecnologia e protocolo · Pergunta: **do que o sistema é feito e como as peças conversam?***

```mermaid
flowchart LR
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a

  U(["Usuário<br/>rede interna ou VPN"]):::pessoa
  EXA["Aplicação externa<br/>ou agente de IA com chave"]:::externo

  subgraph cfb["Cloudflare (só a API externa)"]
    W["Worker radar-api-externa<br/>só GET e POST em /api/externo/*"]:::externo
    T["Workers VPC + Tunnel radar-onprem"]:::externo
  end

  subgraph srv["srv-radar-prevendas (10.10.101.172)"]
    NG["nginx :80<br/>só redes privadas<br/>/status/ e /healthz"]:::interno
    subgraph rad["radar.service (Node, 127.0.0.1:3000)"]
      SPA["SPA<br/>React 19, TypeScript, Vite, Tailwind<br/>TanStack Query e Table"]:::interno
      API["API /api/*, login /auth/*<br/>API externa, leitura e MCP<br/>sessão, CSRF, Zod, chave"]:::interno
    end
    CFD["cloudflared<br/>só conexões de saída"]:::interno
    DB[("PostgreSQL 17 local, banco radar<br/>funções SECURITY DEFINER e gatilhos<br/>papéis de menor privilégio")]:::dados
    EM{{"radar-emails<br/>a cada 5 min"}}:::agenda
    EX{{"radar-expurgo<br/>03:17"}}:::agenda
    MO{{"radar-monitor<br/>desligado"}}:::agenda
    BK{{"radar-backup<br/>03:30, 09:30, 15:30, 21:30"}}:::agenda
    PU{{"radar-puxar<br/>deploy por puxada, 5 min"}}:::agenda
    ST{{"radar-status<br/>a cada 1 min"}}:::agenda
  end

  GM["Gmail SMTP 465"]:::externo
  RC["APIs de CNPJ<br/>BrasilAPI e outras"]:::externo
  GHR["GitHub Releases<br/>onprem-N-sha + SHA-256"]:::externo
  VB[("Veeam 04:00<br/>/var/backups/radar")]:::externo

  U -->|"http"| NG --> SPA
  NG -->|"proxy"| API
  EXA -->|"HTTPS + Bearer rdr_..."| W --> T --> CFD
  CFD -->|"127.0.0.1:3000"| API
  API -->|"radar_leitor (painel, leitura, MCP)<br/>radar_app (cadastro, usuários, chaves)"| DB
  API -->|"HTTPS (servidor consulta)"| RC
  EM -->|"radar_email"| DB
  EM -->|"SMTP TLS"| GM
  EX -->|"radar_expurgo"| DB
  MO -.->|"radar_monitor"| DB
  BK -->|"radar_backup (pg_dump)"| DB
  BK --> VB
  PU -->|"baixa, confere SHA-256"| GHR
  PU -->|"troca a versão"| rad
  ST -->|"estatísticas"| DB
  ST -->|"status.json"| NG
```

### D3 · Implantação (onde cada coisa roda)

*Tipo: implantação · Escopo: infraestrutura, agendas e ambientes · Pergunta: **onde roda, quando e em que ambiente?***

```mermaid
flowchart TB
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a

  subgraph rede["Rede da empresa (intranet e VPN)"]
    subgraph srv["Servidor srv-radar-prevendas · Linux · 10.10.101.172 (http, porta 80)"]
      NG["nginx<br/>porta 80, allow só 10/8, 172.16/12, 192.168/16"]:::interno
      APP["radar.service<br/>Node em 127.0.0.1:3000<br/>versão atual: onprem-26-098d770"]:::interno
      PG[("PostgreSQL 17<br/>banco radar")]:::dados
      CFD["cloudflared<br/>túnel de saída (7844)"]:::interno
      subgraph tm["Timers do systemd"]
        T1{{"radar-emails<br/>a cada 5 min"}}:::agenda
        T2{{"radar-expurgo<br/>03:17 (age a cada 10 dias)"}}:::agenda
        T3{{"radar-backup<br/>03:30, 09:30, 15:30, 21:30"}}:::agenda
        T4{{"radar-puxar<br/>a cada 5 min"}}:::agenda
        T5{{"radar-status<br/>a cada 1 min"}}:::agenda
        T6{{"radar-monitor<br/>desligado"}}:::agenda
      end
      BKD[("/var/backups/radar<br/>retenção de 14 dias")]:::dados
    end
    VEEAM["Veeam<br/>04:00"]:::externo
  end

  subgraph edge["Cloudflare (borda global)"]
    WK["Worker radar-api-externa"]:::externo
    TUN["Tunnel radar-onprem"]:::externo
  end

  GHR["GitHub Releases<br/>onprem-N-sha"]:::externo
  GMAIL["Gmail SMTP 465"]:::externo

  NG --> APP
  APP -->|"radar_leitor / radar_app"| PG
  WK --> TUN --> CFD --> APP
  T1 -->|"radar_email"| PG
  T1 --> GMAIL
  T2 -->|"radar_expurgo"| PG
  T3 -->|"radar_backup"| PG
  T3 --> BKD
  VEEAM -.->|"copia"| BKD
  T4 -->|"baixa (saída HTTPS)"| GHR
  T4 -->|"troca a versão e confere /healthz"| APP
  T5 -->|"lê estatísticas"| PG
```

### D4 · Componentes (C4 nível 3)

*Tipo: componente · Escopo: módulos do código e como se ligam · Pergunta: **em que arquivo mora cada responsabilidade?***

```mermaid
flowchart LR
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef comum fill:#efe7ff,stroke:#5b3fa6,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a

  subgraph spa["SPA (src/)"]
    APP["App.tsx<br/>abas e rota por #hash"]:::interno
    PNL["features/exec, inter, ops, meta, plano<br/>painéis de métricas"]:::interno
    OPT["features/oportunidades<br/>Tab, Grid virtualizada, Drawer, campos, api.ts"]:::interno
    ADM["features/admin<br/>Usuários, Listas, E-mails, API (sistemas) e IA (MCP)"]:::interno
    DOM["domain/<br/>oportunidade.ts (Zod + regras), cnpj.ts, email.ts"]:::comum
  end

  subgraph nodes["Servidor Node (servidor/)"]
    SRV["servidor.ts<br/>nginx → Node: arquivos da SPA, roteador de /api, /auth,<br/>/healthz, cabeçalhos de segurança"]:::interno
    AUT["sessao.ts, senha.ts, paginas.ts<br/>cookie HttpOnly assinado, scrypt, limite de tentativas<br/>(entra.ts: login Microsoft, desligado)"]:::interno
  end

  subgraph fn["API (functions/, executada pelo servidor)"]
    HTTP["_lib/http, access, rota<br/>sessão, CSRF, mapa de erros"]:::interno
    CAD["_lib/cadastro<br/>oportunidades, opções, usuários, me"]:::interno
    CNP["_lib/cnpj<br/>4 fontes em sequência"]:::interno
    ROWS["api/[[path]] + _lib/rows<br/>leitura do painel"]:::interno
    EXT["_lib/apiExterna + api/externo/*<br/>chave com escopo, limite, idempotência"]:::interno
    MCP["_lib/mcpRemoto + resumoExecutivo<br/>MCP só leitura"]:::interno
    EMC["_lib/emailConfig, emailFila, emailMsg<br/>regras e montagem do e-mail"]:::interno
  end

  subgraph tar["Tarefas e operação"]
    TAR["app/tarefas: enviar-emails.mjs,<br/>expurgar-arquivadas.mjs"]:::agenda
    OPS["deploy/onprem: puxar.sh, reverter.sh,<br/>backup-local.sh, status/coletar.sh"]:::agenda
  end

  subgraph bd["Banco (db/migrations, 001 a 036)"]
    FUN["funções: criar, atualizar, arquivar,<br/>salvar_usuario, salvar_opcao, salvar_email_config,<br/>credenciais locais, chaves de API, metas, expurgo"]:::dados
    TRG["gatilhos: derivar, torre, código,<br/>auditar, e-mail (nova e mudança de status)"]:::dados
    TAB[("tabelas")]:::dados
  end

  APP --> PNL
  APP --> OPT
  APP --> ADM
  OPT --> DOM
  ADM --> DOM
  OPT -->|"api.ts: fetch"| SRV
  ADM -->|"api.ts: fetch"| SRV
  PNL -->|"/api/rows"| SRV
  SRV --> AUT
  SRV --> HTTP
  HTTP --> CAD
  HTTP --> CNP
  HTTP --> ROWS
  HTTP --> EXT
  EXT --> MCP
  CAD --> DOM
  EMC --> DOM
  CAD -->|"radar_app"| FUN
  EXT -->|"radar_app: criar_oportunidade_api"| FUN
  AUT -->|"radar_app: credenciais"| FUN
  ROWS -->|"radar_leitor"| TAB
  EXT -->|"radar_leitor (leitura)"| TAB
  MCP -->|"radar_leitor"| TAB
  FUN --> TAB
  TRG --> TAB
  TAR --> EMC
  TAR -->|"radar_email, radar_expurgo"| TAB
```

---

## Usuário e acesso

### D5 · Jornada do usuário

*Tipo: fluxo de usuário · Escopo: do login às telas, por perfil · Pergunta: **o que cada pessoa consegue fazer e por onde?***

```mermaid
flowchart TB
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef decisao fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef erro fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef ok fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a

  A(["Abre o endereço do Radar<br/>na rede interna ou VPN"]):::passo --> B["Tela de login do Radar:<br/>e-mail e senha"]:::passo
  B --> B2{"Senha temporária?"}:::decisao
  B2 -->|"sim"| B3["Troca a senha no primeiro acesso"]:::passo --> C
  B2 -->|"não"| C["Entra com cookie de sessão<br/>(validade de 8 h)"]:::passo
  C --> D["Painel: Visão Executiva, Intersetorial, Operacional,<br/>Metodologia, Plano de Ação"]:::passo
  D --> E["Aba Oportunidades<br/>busca, filtros, ordenação, pendências"]:::passo
  E --> F{"O que fazer?"}:::decisao
  F -->|"Nova oportunidade<br/>(editor ou administrador)"| G["Formulário em tela cheia"]:::passo
  F -->|"Clicar numa linha"| H["Tela cheia, somente leitura<br/>aba Dados e aba Histórico"]:::passo
  H --> I{"Editar?<br/>(editor ou administrador)"}:::decisao
  I -->|"sim"| G
  G --> J["Preenche e clica em Salvar"]:::passo
  J --> K{"Validação no navegador<br/>(Zod + regras)"}:::decisao
  K -->|"falhou"| L["Erros por campo na própria tela"]:::erro --> G
  K -->|"passou"| M["API e banco validam de novo"]:::passo
  M --> N{"Resultado"}:::decisao
  N -->|"201/200"| O["Aviso de sucesso e grade atualizada"]:::ok
  N -->|"422 regra de negócio"| L
  N -->|"409 outra pessoa salvou antes"| P["Aviso de conflito: mostra a versão atual<br/>e a pessoa revisa e salva de novo"]:::erro --> G
  H --> Q{"Administrador?"}:::decisao
  Q -->|"arquivar ou restaurar"| R["Exclusão lógica reversível"]:::ok
  D --> S{"Administrador?"}:::decisao
  S -->|"sim"| T["Aba Administração (página inteira)"]:::passo
  T --> T1["Usuários e perfis<br/>(inclui redefinir senha)"]:::passo
  T --> T2["Listas de opções"]:::passo
  T --> T3["E-mails: destinatários, status, pré-vendas, teste"]:::passo
  T --> T4["API (sistemas): chaves com escopo"]:::passo
  T --> T5["IA (MCP): como conectar e chaves de leitura"]:::passo
```

### D6 · Perfis e permissões (identidade e acesso)

*Tipo: fluxo de identidade e acesso · Escopo: como o perfil é decidido (pessoas e chaves de API) e onde é imposto · Pergunta: **quem pode o quê, e quem garante?***

```mermaid
flowchart TB
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef decisao fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef perfil fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef camada fill:#efe7ff,stroke:#5b3fa6,color:#1a1a1a

  subgraph pes["Pessoas: login local"]
    direction TB
    SES["E-mail vindo do cookie de sessão assinado<br/>(nunca do corpo da requisição)"]:::passo --> U{"Está em usuarios<br/>como administrador ativo?"}:::decisao
    U -->|"sim"| ADM["ADMINISTRADOR<br/>consulta, cadastra, edita, arquiva e restaura<br/>gerencia usuários, listas, e-mails e chaves"]:::perfil
    U -->|"não"| V{"Marcado como somente leitura?"}:::decisao
    V -->|"sim"| VIS["VISUALIZADOR<br/>só consulta: grade, detalhe e histórico"]:::perfil
    V -->|"não"| EDT["EDITOR (padrão)<br/>consulta, cadastra e edita<br/>não arquiva nem administra"]:::perfil
  end

  subgraph chv["Sistemas e IA: chave rdr_... (hash em api_clientes)"]
    direction TB
    CH["Chave no cabeçalho Authorization: Bearer"]:::passo --> ES{"Escopo da chave"}:::decisao
    ES -->|"escrita"| KE["ESCRITA<br/>só cria oportunidades<br/>(POST, simulação, idempotência)"]:::perfil
    ES -->|"leitura"| KL["LEITURA<br/>consulta oportunidades e campos<br/>e usa o MCP completo<br/>chave de IA vale 48 h"]:::perfil
    ES -->|"executivo (diretoria)"| KX["EXECUTIVO (diretoria)<br/>só o resumo executivo agregado,<br/>nunca as oportunidades<br/>chave vale 48 h"]:::perfil
  end

  subgraph camadas["Onde a regra é imposta (defesa em camadas)"]
    C1["1. Tela: botões e abas escondidos"]:::camada
    C2["2. API: sessão ou chave, CSRF, escopo, 403 para quem não pode"]:::camada
    C3["3. Banco: funções recusam por perfil (P0403),<br/>papéis sem escrita direta"]:::camada
  end
  ADM --> camadas
  VIS --> camadas
  EDT --> camadas
  KE --> camadas
  KL --> camadas
  KX --> camadas
```

Regras que o desenho resume: o administrador **não** pode ser somente leitura; o sistema **nunca** fica sem administrador ativo; a pessoa **não** rebaixa nem desativa a si mesma; só administrador cria ou remove alguém dos grupos e gerencia chaves. Cada escopo de chave faz só o que lhe cabe: nenhum faz o que é do outro.

---

## Cadastro

### D7 · Cadastro de oportunidade

*Tipo: sequência · Caso de uso: usuário cadastra uma oportunidade · Pergunta: **o que acontece, em ordem, do clique ao registro?***

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuário
  participant S as SPA
  participant A as API (servidor Node)
  participant R as APIs de CNPJ
  participant B as Banco (criar_oportunidade)
  participant G as Gatilhos

  U->>S: preenche e clica em Cadastrar
  S->>S: Zod e regras do cliente (feedback imediato)
  S->>A: POST /api/oportunidades (cookie de sessão, x-radar-csrf)
  A->>A: valida sessão, Origin e CSRF
  A->>A: Zod: descarta campos desconhecidos
  opt CNPJ da empresa vencedora informado
    A->>R: consulta CNPJ (servidor)
    R-->>A: razão social e Matriz ou Filial
    A->>A: preenche os campos derivados, ignora o que veio do navegador
  end
  A->>B: criar_oportunidade(corpo, e-mail da sessão) como radar_app
  B->>B: perfil permite? visualizador é recusado (P0403)
  B->>B: calcula a torre pela linha de serviço
  B->>B: validar_oportunidade (D9)
  alt regra violada
    B-->>A: erro P0422 com campo e mensagem
    A-->>S: 422 com a lista de erros
    S-->>U: erros ao lado de cada campo
  else válida
    B->>G: INSERT em oportunidades
    G->>G: deriva ano, mês e SLA
    G->>G: atribui o código AAAA-NNNN (contador atômico por ano)
    G->>G: grava o histórico (criou, por quem)
    G->>G: se módulo ligado e status marcado, enfileira o e-mail
    B-->>A: registro completo
    A-->>S: 201 com o registro e avisos de duplicata
    S-->>U: aviso de sucesso e linha na grade
  end
```

### D8 · Edição concorrente (versão otimista)

*Tipo: sequência · Caso de uso: duas pessoas editam a mesma oportunidade · Pergunta: **como evitar que uma sobrescreva a outra sem perceber?***

```mermaid
sequenceDiagram
  autonumber
  actor A as Pessoa A
  actor B as Pessoa B
  participant S as SPA
  participant API as API
  participant DB as Banco

  A->>S: abre a oportunidade (versão 3)
  B->>S: abre a mesma oportunidade (versão 3)
  A->>S: altera e salva
  S->>API: PUT /api/oportunidades/:id com versao 3
  API->>DB: atualizar_oportunidade (trava a linha)
  DB->>DB: versão 3 confere, grava como versão 4, registra o histórico
  DB-->>API: registro v4
  API-->>S: 200
  B->>S: altera e salva (ainda com a versão 3)
  S->>API: PUT /api/oportunidades/:id com versao 3
  API->>DB: atualizar_oportunidade
  DB-->>API: conflito P0409 com a versão atual e o registro atual
  API-->>S: 409 com versao_atual e o registro de A
  S-->>B: aviso: outra pessoa alterou, mostra a versão atual
  B->>S: revisa e salva de novo (agora com a versão 4)
  S->>API: PUT com versao 4
  API->>DB: atualizar_oportunidade
  DB-->>API: registro v5
  API-->>S: 200
```

### D9 · Regras de validação

*Tipo: fluxograma de decisão · Escopo: tudo que `validar_oportunidade` confere, na ordem · Pergunta: **por que o sistema recusou?***

```mermaid
flowchart TB
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef decisao fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef erro fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef ok fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a

  IN(["Dados recebidos"]):::passo --> O1{"Obrigatórios preenchidos?<br/>status, data do pregão, órgão,<br/>descritivo, torre"}:::decisao
  O1 -->|"não"| E["Erros acumulados por campo<br/>(P0422, HTTP 422)"]:::erro
  O1 -->|"sim"| L{"Valores de lista dentro das opções ativas?<br/>status, torre, UF, critério, modalidade, site,<br/>vistoria, conta vinculada, motivos, unidade"}:::decisao
  L -->|"não"| E
  L -->|"sim"| P{"Pré-vendas é um usuário pré-vendas ativo?"}:::decisao
  P -->|"não"| E
  P -->|"sim"| N{"Números na faixa?<br/>valores ≥ 0, MC e simulação entre -100% e 100%,<br/>impostos entre 0% e 100%, posição ≥ 1"}:::decisao
  N -->|"não"| E
  N -->|"sim"| D{"Data do pregão ≥ data de distribuição?"}:::decisao
  D -->|"não"| E
  D -->|"sim"| C{"CNPJ vencedor, se houver, tem 14 dígitos?"}:::decisao
  C -->|"não"| E
  C -->|"sim"| S{"Orçamento sigiloso tem valor?"}:::decisao
  S -->|"sim"| E
  S -->|"não"| ST{"Status"}:::decisao
  ST -->|"No Go sem motivo"| E
  ST -->|"Lost sem motivo"| E
  ST -->|"Win sem Valor CTC"| E
  ST -->|"demais casos"| OK["Grava, com histórico"]:::ok
  E --> R(["Tela mostra cada erro ao lado do campo"]):::passo
```

*Os erros são **acumulados**: o usuário vê todos de uma vez. A tela repete as regras principais só para feedback imediato; a fonte da verdade é o banco.*

### D10 · Ciclo de vida (estados)

*Tipo: estado (registro) e fluxograma (status) · Escopo: o ciclo de vida do registro e as exigências de cada status · Pergunta: **em que estados uma oportunidade pode estar, o que muda isso e o que cada status exige?***

```mermaid
stateDiagram-v2
  direction LR
  [*] --> Vigente: criada pela web ou pela API
  Vigente --> Arquivada: administrador arquiva
  Arquivada --> Vigente: administrador restaura
  Arquivada --> [*]
  note right of Arquivada
    não é apagada ao arquivar:
    sai da grade e do painel,
    o histórico permanece
    (o expurgo periódico remove
    as arquivadas antigas)
  end note
```

```mermaid
flowchart LR
  classDef base fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef livre fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef exige fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef legado fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a
  classDef efeito fill:#efe7ff,stroke:#5b3fa6,color:#1a1a1a

  L["Status: lista fechada<br/>administrada em Administração, Listas de opções<br/>qualquer status pode ser escolhido a qualquer momento<br/>(o sistema não impõe uma ordem)"]:::base
  L --> S1["Prospect, Go, On going,<br/>Canceled, Suspended<br/>sem exigência extra"]:::livre
  L --> S2["No Go<br/>exige o motivo do No Go<br/>(o detalhe é opcional)"]:::exige
  L --> S3["Lost<br/>exige o motivo do Lost"]:::exige
  L --> S4["Win<br/>exige o Valor CTC"]:::exige
  L --> S5["Validar<br/>valor antigo, inativo<br/>aparece até ser corrigido"]:::legado
  S1 --> EF
  S2 --> EF
  S3 --> EF
  S4 --> EF
  EF["O status também define:<br/>se o e-mail de nova oportunidade ou de mudança de status sai<br/>(status marcados em Administração, E-mails)<br/>as cores e as contagens da grade e do painel"]:::efeito
```

### D11 · Consulta de CNPJ

*Tipo: fluxograma · Escopo: preenchimento de razão social e matriz/filial · Pergunta: **como o servidor decide o resultado entre fontes instáveis?***

```mermaid
flowchart TB
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef decisao fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef erro fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef ok fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a

  IN(["CNPJ digitado"]):::passo --> V{"14 dígitos e dígitos<br/>verificadores corretos?"}:::decisao
  V -->|"não"| INV["422: CNPJ inválido<br/>(nenhuma chamada externa)"]:::erro
  V -->|"sim"| F1["1ª fonte: BrasilAPI"]:::externo
  F1 --> R1{"Resposta"}:::decisao
  R1 -->|"200 com razão social"| OK["Retorna razão social, Matriz ou Filial e situação"]:::ok
  R1 -->|"404"| N1["conta 1 não encontrado"]:::passo
  R1 -->|"erro, timeout ou sem razão social"| F2
  N1 --> F2["2ª fonte: minhareceita.org"]:::externo
  F2 --> R2{"Resposta"}:::decisao
  R2 -->|"200"| OK
  R2 -->|"404 de novo (2 fontes concordam)"| NF["404: CNPJ não encontrado na Receita"]:::erro
  R2 -->|"falha"| F3["3ª fonte: publica.cnpj.ws"]:::externo
  F3 --> R3{"Resposta"}:::decisao
  R3 -->|"200"| OK
  R3 -->|"falha"| F4["4ª fonte: receitaws"]:::externo
  F4 --> R4{"Resposta"}:::decisao
  R4 -->|"200"| OK
  R4 -->|"todas falharam"| IND["503: consulta indisponível<br/>(com o motivo de cada fonte)"]:::erro
```

*Duas respostas 404 (de quaisquer duas fontes) encerram como "não encontrado". Cada fonte tem tempo limite de 5 s. A tela nunca chama a Receita: a CSP só permite o próprio site, e o servidor faz a consulta (a saída do servidor usa o IP da empresa). Se o CNPJ for apagado, razão social e tipo são zerados no banco.*

---

## Integrações

### D12 · API externa e MCP para IA (somente leitura)

*Tipo: fluxo de acesso por chave · Escopo: quem chama a API externa e o MCP, como se autentica, o que cada perfil de chave enxerga e até onde cada chamada alcança · Pergunta: **o que uma IA ou um sistema consegue ver ou fazer, e de onde pode chamar?***

```mermaid
flowchart LR
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef perfil fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef erro fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef decisao fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a

  subgraph quem["Quem chama"]
    SAAS(["Sistema externo (SaaS)<br/>chave de escrita"]):::pessoa
    IAI(["Agente de IA na rede interna ou VPN<br/>ex.: Claude Code ou Desktop com MCP<br/>chave de leitura completa"]):::pessoa
    DIR(["Diretoria<br/>chave do perfil diretoria"]):::pessoa
    IAN(["IA em nuvem do fornecedor<br/>ChatGPT, Gemini, Claude no navegador<br/>(viável em princípio, ainda não validada)"]):::externo
  end

  subgraph rota["Caminhos de entrada"]
    WK["Cloudflare Worker + Tunnel<br/>só GET e POST em /api/externo/*<br/>única entrada pela internet"]:::externo
    INT["Endereço interno do Radar<br/>http, rede interna ou VPN"]:::interno
  end

  subgraph srv["Servidor da empresa: radar.service"]
    AUTH{"Chave rdr_... válida?<br/>hash em api_clientes, não revogada,<br/>não vencida (chave de IA: 48 h)<br/>limite de 60 por minuto por IP"}:::decisao
    ESC{"Escopo da chave"}:::decisao
    ERR["401 chave inválida · 403 escopo errado<br/>429 limite de uso"]:::erro
    C1["ESCRITA<br/>POST /api/externo/oportunidades<br/>?simular=true e Idempotency-Key<br/>papel radar_app"]:::perfil
    C2["LEITURA<br/>GET /api/externo/oportunidades, campos<br/>MCP POST /api/externo/mcp<br/>listar_oportunidades, ver_oportunidade,<br/>listar_campos, resumo_executivo<br/>papel radar_leitor, somente SELECT"]:::perfil
    C3["EXECUTIVO (perfil diretoria)<br/>GET /api/externo/resumo-executivo<br/>e a ferramenta resumo_executivo do MCP<br/>só números agregados, sem oportunidades"]:::perfil
  end

  DB[("PostgreSQL 17<br/>banco radar")]:::dados

  SAAS -->|"HTTPS + Bearer"| WK
  IAI -->|"MCP Streamable HTTP + Bearer"| INT
  DIR -->|"HTTPS + Bearer"| INT
  IAN -.->|"HTTPS + Bearer pelo Worker público<br/>exposição a decidir e validar (N42 e N43)"| WK
  WK -->|"túnel de saída do servidor"| AUTH
  INT --> AUTH
  AUTH -->|"não"| ERR
  AUTH -->|"sim"| ESC
  ESC -->|"escrita"| C1
  ESC -->|"leitura"| C2
  ESC -->|"executivo"| C3
  C1 -->|"funções do banco"| DB
  C2 -->|"SELECT"| DB
  C3 -->|"SELECT agregado"| DB
```

*O MCP é **somente leitura** e nunca escreve. A chave de um escopo não serve em rota de outro escopo. A administração das chaves fica em Administração → API (sistemas) e a conexão das IAs em Administração → IA (MCP); detalhes em [MCP-REMOTO.md](MCP-REMOTO.md) e [API-EXTERNA.md](API-EXTERNA.md). O MCP é alcançável de dois jeitos: direto na rede interna/VPN (`http://10.10.101.172/api/externo/mcp`) e pelo Worker público em HTTPS (`/api/externo/mcp`), que já o repassa e exige a chave (sem chave, 401). Pelo Worker só passam GET e POST (sem DELETE). Uso por IA em nuvem (ChatGPT, Claude no navegador) é viável em princípio, mas não foi validado com um cliente real. Expor o MCP no Worker é uma decisão de segurança a registrar (N42 e N43: falta decidir e validar, não criar endereço); o perfil diretoria limita o que uma chave exposta enxerga (só `resumo_executivo`). As chaves de IA (tela IA (MCP) e perfil diretoria) vencem em **48 horas**: depois disso a chamada recebe 401 e só o administrador logado no Radar, na rede interna ou VPN, as renova (+48 h, no máximo 90 dias desde a criação). Chaves de sistemas não vencem.*

### D13 · E-mail de nova oportunidade

*Tipo: sequência + decisão · Caso de uso: aviso por e-mail ao cadastrar ou mudar o status · Pergunta: **quando o e-mail sai, para quem, e o que acontece se falhar?***

```mermaid
sequenceDiagram
  autonumber
  actor ADM as Administrador
  actor U as Usuário
  participant S as SPA e API
  participant DB as Banco
  participant TM as Timer radar-emails (a cada 5 min)
  participant SMTP as Gmail SMTP

  Note over ADM,DB: Configuração (Administração, aba E-mails)
  ADM->>S: liga o envio, marca os status, cadastra destinatários e a opção de pré-vendas
  S->>DB: salvar_email_config (só administrador valida e grava)
  ADM->>S: Enviar e-mail de teste para mim
  S->>DB: enfileirar_email_teste (vai só ao próprio administrador)

  Note over U,DB: Cadastro ou mudança de status (não espera o e-mail)
  U->>S: cadastra uma oportunidade ou muda o status
  S->>DB: criar_oportunidade ou atualizar_oportunidade
  DB->>DB: gatilho: nova ou mudança de status, módulo ligado e status marcado?
  DB-->>DB: sim, grava pedido pendente em email_fila (tipo nova ou status, com de, para e quem alterou)
  DB-->>S: 201 ou 200 (a gravação nunca falha por causa do e-mail)

  Note over TM,SMTP: Envio assíncrono pelo timer (até 5 min depois)
  TM->>DB: lê até 50 pedidos pendentes (radar_email)
  TM->>TM: regras valem agora: módulo ligado? tem destinatário Para?
  TM->>TM: destinatários = lista Para e Cc, mais o pré-vendas da oportunidade se a opção estiver ligada e ele tiver e-mail
  TM->>DB: pega o pedido e conta a tentativa (se outro processo já pegou, pula)
  TM->>SMTP: envia o e-mail completo, com todas as informações da oportunidade (TLS, porta 465)
  alt enviado
    TM->>DB: situação enviado
  else erro
    TM->>DB: volta a pendente com o motivo, até 5 tentativas
    TM->>DB: na 5ª falha: situação erro (aparece na aba E-mails)
  end
```

```mermaid
flowchart TB
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef decisao fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef erro fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef ok fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a

  N(["Oportunidade nova<br/>ou mudança de status"]):::passo --> L{"Módulo ligado?"}:::decisao
  L -->|"não"| X1["Nunca envia"]:::erro
  L -->|"sim"| ST{"Status está entre os marcados?"}:::decisao
  ST -->|"não"| X1
  ST -->|"sim"| Q["Entra na fila (pendente)"]:::ok
  Q --> M{"Servidor em modo producao?"}:::decisao
  M -->|"não (modo paralelo)"| PA["Fila acumula, o timer não envia"]:::erro
  M -->|"sim"| E{"No envio: ainda ligado<br/>e há destinatário Para<br/>(ou pré-vendas com e-mail)?"}:::decisao
  E -->|"não"| IG["Marcado como não enviado, com o motivo"]:::erro
  E -->|"sim"| ENV["Envia o e-mail<br/>(todas as informações da oportunidade)"]:::passo
  ENV --> R{"Resultado"}:::decisao
  R -->|"ok"| OK["Enviado"]:::ok
  R -->|"falha"| T{"Já foram 5 tentativas?"}:::decisao
  T -->|"não"| Q
  T -->|"sim"| F["Falhou: motivo na aba E-mails"]:::erro
```

---

## Confiabilidade e entrega

### D14 · Backup, restauração e resiliência

*Tipo: mapa de disponibilidade e resiliência · Escopo: proteção dos dados e metas · Pergunta: **quanto dado posso perder e como sei que o backup funciona?***

```mermaid
flowchart LR
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef alerta fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef meta fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a

  DB[("PostgreSQL 17 local<br/>banco radar")]:::dados
  BK{{"radar-backup<br/>03:30, 09:30, 15:30, 21:30"}}:::agenda --> DUMP["pg_dump formato custom, nível 9<br/>papel radar_backup, somente leitura"]:::passo
  DB --> DUMP
  DUMP --> CHK["verifica com pg_restore --list<br/>e confere as tabelas essenciais<br/>(inclui credenciais_locais)"]:::passo --> SHA["hash SHA-256<br/>e criptografia AES-256 opcional"]:::passo
  SHA --> LOC[("/var/backups/radar<br/>retenção de 14 dias<br/>mais 10 pré-deploy")]:::dados
  VEE{{"Veeam<br/>04:00"}}:::agenda -->|"copia os arquivos"| LOC
  VEE --> CP[("Cópia do Veeam<br/>fora do banco")]:::externo

  PRE["puxar.sh: backup pré-deploy<br/>antes de cada migração"]:::passo --> LOC

  REC["Restauração:<br/>criar-banco.sh + pg_restore do dump (BACKUP.md)<br/>(testar antes em um banco descartável)"]:::passo
  LOC --> REC
  CP -.-> REC

  ST{{"radar-status (1 min)"}}:::agenda --> PG2["/status/ mostra serviços, timers e sondas<br/>/status/status.json para monitores externos"]:::passo
  PG2 -.-> N(["Quem opera acompanha<br/>no painel de status"]):::alerta

  M1["RPO: até ~6 h (backup a cada 6 h)<br/>além da cópia diária do Veeam"]:::meta
  M2["RTO: ainda não definido formalmente<br/>(servidor único, sem alta disponibilidade)"]:::meta
```

### D15 · Entrega e testes (CI)

*Tipo: fluxograma · Escopo: o que o CI confere em cada pull request e na main · Pergunta: **o que impede um erro de chegar à produção?***

```mermaid
flowchart LR
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef gate fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a
  classDef ok fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a

  DEV(["Branch + Pull Request"]):::passo --> CI["Workflow CI"]:::passo

  subgraph ci["CI (todo PR e push na main)"]
    Q["Qualidade<br/>typecheck, lint, testes unitários, banco do zero<br/>(regressão e segurança), segurança estática, cobertura"]:::gate
    B["Build + orçamento de bundle<br/>+ guarda contra dados reais"]:::gate
    E["E2E no navegador (Playwright)<br/>funcional, acessibilidade (WCAG AA),<br/>desempenho com 5.000 linhas, segurança (XSS)"]:::gate
    A["npm audit + assinaturas<br/>+ revisão de dependências do PR"]:::gate
    C["CodeQL + Dependabot"]:::gate
  end
  CI --> Q & B & E & A
  CI -.-> C
  Q & B & E & A --> OK{"CI / CI ok<br/>(check obrigatório)"}:::gate
  OK -->|"PR verde"| REV["Revisão e merge squash<br/>pela pessoa responsável (D16)"]:::ok
  REV --> MAIN["main atualizada"]:::ok
  MAIN --> PAC["Workflow Pacote on-prem (D16)"]:::passo

  SEM{{"Teste de carga (opcional, manual)<br/>npm run test:carga"}}:::agenda --> NF["Carga da listagem e da API<br/>medida em relação ao orçamento"]:::passo
```

*O workflow **Pipeline** só roda o CI: o job *Production* da Cloudflare foi removido em 29/12/2026 (ver [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md) §6).*

### D16 · Governança da entrega (esteira)

*Tipo: fluxograma de esteira com portões de aprovação · Escopo: do branch à versão no servidor e à reversão · Pergunta: **quem aprova cada etapa e o que fica registrado?** (detalhe em [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md))*

```mermaid
flowchart LR
  classDef passo fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef gate fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef ok fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef erro fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a

  subgraph gh["GitHub"]
    direction LR
    BR["1. Branch + PR<br/>modelo preenchido: risco e reversão<br/>(a main exige PR, squash, sem force-push)"]:::passo
    CI{"2. CI / CI ok<br/>typecheck, testes, build,<br/>E2E + acessibilidade, auditoria, CodeQL"}:::gate
    RV{"3. Revisão e merge squash<br/>pela pessoa responsável"}:::gate
    PK["4. Workflow Pacote on-prem<br/>(só da main) gera a Release<br/>onprem-N-sha com SHA-256<br/>e atestado de origem"]:::passo
    AP{"5. Ambiente onprem<br/>revisor obrigatório<br/>e deploy só da main"}:::gate
    BR --> CI -->|"verde"| RV -->|"aprovado"| PK --> AP
  end

  subgraph srv["Servidor da empresa (só conexões de saída)"]
    direction LR
    PU["6. radar-puxar (5 min)<br/>baixa a Release mais nova"]:::passo
    VF["7. Verificação<br/>confere SHA-256, backup pré-deploy,<br/>migrações, troca de versão"]:::passo
    HZ{"8. /healthz com a versão esperada<br/>e banco ok?"}:::gate
    OK2["Versão em produção"]:::ok
    RB["9. Reversão: reverter.sh<br/>volta o código e trava novos deploys<br/>(migrações são aditivas)"]:::erro
    PU --> VF --> HZ
    HZ -->|"sim"| OK2
    HZ -->|"não"| RB
  end

  CI -->|"falhou: corrige no próprio PR"| BR
  AP -->|"aprovado"| REL[("Release publicada")]:::externo
  PU -->|"puxa (HTTPS de saída)"| REL
  OK2 -.->|"incidente depois: reverter"| RB
```

*A esteira só tem um caminho: nada chega ao servidor fora dele. O assistente de IA prepara PR e acompanha o CI, mas **não** faz merge nem aprova o deploy. Hotfix segue o mesmo caminho, com PR curto.*

---

## Segurança e dados

### D17 · Fluxo de dados e fronteiras de confiança (STRIDE)

*Tipo: fluxo de dados com fronteiras de confiança (DFD de modelagem de ameaças) · Pergunta: **por onde os dados passam, onde a confiança muda e o que protege cada travessia?***

```mermaid
flowchart LR
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef proc fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a

  subgraph z0["Zona 0: Internet (não confiável)"]
    ATK(["Qualquer desconhecido"]):::pessoa
    APX(["Sistema externo<br/>com chave de API"]):::pessoa
  end

  subgraph z1["Zona 1: Borda Cloudflare (filtra)"]
    WK["Worker radar-api-externa<br/>só GET e POST em /api/externo/*<br/>corpo até 64 KB, cabeçalhos em lista branca"]:::externo
  end

  subgraph z2["Zona 2: Rede interna e VPN (só redes privadas)"]
    U(["Pessoa do time<br/>e agente de IA com chave"]):::pessoa
    NG["nginx :80<br/>allow só redes privadas"]:::proc
  end

  subgraph z3["Zona 3: Servidor, aplicação (valida tudo)"]
    API["radar.service em 127.0.0.1:3000<br/>sessão HttpOnly assinada, CSRF, Zod,<br/>chave com escopo, limite por IP,<br/>autor vem da sessão, nunca do corpo"]:::proc
  end

  subgraph z4["Zona 4: Dados (impõe regras e privilégios)"]
    DB[("PostgreSQL 17 local<br/>funções por perfil, histórico imutável,<br/>papéis de mínimo privilégio")]:::dados
  end

  subgraph z5["Zona 5: Rotinas do servidor com credencial própria"]
    TM["Timers systemd<br/>e-mails, expurgo, backup, puxar, status"]:::proc
  end

  EXT["Serviços externos<br/>Receita, Gmail, GitHub Releases"]:::externo

  ATK -.->|"sem chave: 401 (corpo, método e caminho filtrados)"| WK
  APX -->|"HTTPS + chave Bearer [dados da oportunidade]"| WK
  WK -->|"túnel de saída [dados da oportunidade]"| API
  U -->|"http, rede interna ou VPN [credenciais e dados internos]"| NG
  NG -->|"proxy local"| API
  API -->|"conexão local, radar_app ou radar_leitor [dados internos]"| DB
  API -->|"HTTPS, só 14 dígitos vão na URL [CNPJ público]"| EXT
  TM -->|"radar_email, radar_expurgo, radar_backup"| DB
  TM -->|"SMTP TLS [aviso] e HTTPS de saída [versão nova]"| EXT
```

| STRIDE | Ameaça no Radar | Controle | Onde é verificado |
|---|---|---|---|
| **S**poofing (falsificação) | Fingir ser outra pessoa ou administrador; usar chave alheia | Cookie de sessão HttpOnly assinado (HMAC, 8 h); senha só como hash scrypt, resposta igual para e-mail inexistente e senha errada, bloqueio por e-mail e por IP; autor sempre da sessão, nunca do corpo; chaves de API só como hash, com escopo e revogação | `servidor/sessao.test.ts`, `servidor/senha.test.ts`, `functions/api/seguranca.test.ts`, `functions/_lib/apiExterna.test.ts` |
| **T**ampering (adulteração) | Alterar dados sem permissão ou outro registro; XSS; injeção de SQL | CSRF (cabeçalho + Origin); Zod descarta campos desconhecidos; funções com `search_path` fixo; sem escrita direta; React escapa texto; CSP sem script inline; MCP e API de leitura só com `radar_leitor` (SELECT) | `db/testes/seguranca.test.ts`, `e2e/seguranca.spec.ts`, `src/seguranca-estatica.test.ts`, `functions/_lib/mcpRemoto.test.ts` |
| **R**epudiation (negação) | "Não fui eu que mudei" | Histórico por gatilho: quem, quando, campo, de → para; a aplicação não apaga nem reescreve o histórico; criação por API fica como `api:<cliente>` | `db/testes/regressao.test.ts` e segurança |
| **I**nformation disclosure (vazamento) | Ver dados sem login; chave de leitura ou diretoria vendo mais do que deve; vazar senha em erro ou log | Painel só em rede privada (nginx); Worker só repassa `/api/externo/*`; perfil diretoria só enxerga o resumo agregado; erros genéricos; segredos só em `/etc/radar` (0640); orçamento sigiloso sem valor | `functions/_lib/mcpRemoto.test.ts`, `functions/_lib/leitura.test.ts`, testes de vazamento da API |
| **D**enial of service (negação de serviço) | Sobrecarga ou corpo gigante | Corpo máximo de 64 KB; limite de 60 requisições por minuto por IP e de falhas por chave; limites de tamanho no Zod; fila de e-mail em lotes de 50; servidor único é risco aceito | `functions/_lib/apiExterna.test.ts`, `npm run test:carga` |
| **E**levation of privilege (elevação) | Uma credencial de banco ou de API virar administrador | Papéis de mínimo privilégio; funções que recebem identidade só executáveis por `radar_app`; credenciais locais que nenhum papel de aplicação lê direto; escopos de chave exclusivos | `db/testes/seguranca.test.ts` (escalonamento) |

*Limitação aceita: em `http` puro a senha trafega sem criptografia **dentro** da rede interna ou VPN; a mitigação é HTTPS com DNS e certificado da TI (pedido pendente).*

### D18 · Papéis do banco e privilégios

*Tipo: componente/segurança · Escopo: o que cada credencial alcança · Pergunta: **se uma credencial vazar, até onde chega?** (resumo do que a matriz de testes em `db/testes/seguranca.test.ts` verifica)*

```mermaid
flowchart LR
  classDef papel fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef tab fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef fun fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef nega fill:#fde1e1,stroke:#a61f1f,color:#1a1a1a

  LEI["radar_leitor<br/>painel, API de leitura e MCP"]:::papel
  APP["radar_app<br/>cadastro, administração, chaves e senhas"]:::papel
  EML["radar_email<br/>envio de e-mail (timer)"]:::papel
  EXP["radar_expurgo<br/>expurgo de arquivadas (timer)"]:::papel
  MON["radar_monitor<br/>monitor de licitações (desligado)"]:::papel
  BKP["radar_backup<br/>backup (timer)"]:::papel

  T1[("oportunidades, opcoes, usuarios,<br/>linhas_torre, metas_quarter")]:::tab
  T2[("oportunidades_historico")]:::tab
  T3[("email_config<br/>email_destinatarios")]:::tab
  T4[("email_fila")]:::tab
  T5[("monitor_licitacoes*")]:::tab
  T6[("api_clientes (hash da chave e escopo)<br/>api_idempotencia")]:::tab
  T7[("credenciais_locais (hash scrypt)")]:::tab
  F1["criar, atualizar, arquivar<br/>salvar_usuario, salvar_opcao<br/>salvar_email_config, enfileirar_email_teste<br/>metas do trimestre, eh_admin"]:::fun
  F3["criar_oportunidade_api, autenticar_api_chave<br/>criar, listar e revogar_api_cliente<br/>(escopos escrita, leitura, executivo)"]:::fun
  F4["obter, trocar e redefinir_credencial_local"]:::fun
  F5["expurgar_arquivadas"]:::fun
  N["Ninguém tem DELETE ou TRUNCATE nas tabelas de negócio.<br/>Nenhum papel de aplicação lê credenciais_locais ou<br/>api_clientes direto: só por função."]:::nega

  LEI -->|"SELECT"| T1
  LEI -->|"SELECT"| T2
  APP -->|"SELECT"| T1
  APP -->|"SELECT"| T2
  APP -->|"SELECT"| T3
  APP -->|"SELECT"| T4
  APP -->|"EXECUTE"| F1
  APP -->|"EXECUTE"| F3
  APP -->|"EXECUTE"| F4
  F3 --> T6
  F4 --> T7
  EML -->|"SELECT (usuarios: só nome, e-mail, ativo)"| T1
  EML -->|"SELECT"| T3
  EML -->|"SELECT, UPDATE"| T4
  EXP -->|"EXECUTE"| F5
  MON -->|"SELECT, INSERT, UPDATE"| T5
  BKP -->|"leitura de tudo (pg_read_all_data)"| T1
```

*O papel `radar_planner` ainda existe no banco, sem uso (a integração com o Planner não roda).*

### D19 · Modelo de dados (ER)

*Tipo: entidade-relacionamento (físico, resumido) · Escopo: as tabelas em uso · Pergunta: **o que é guardado e como se relaciona?***

```mermaid
erDiagram
  oportunidades ||--o{ oportunidades_historico : "audita"
  oportunidades ||--o{ email_fila : "pede aviso"
  oportunidades ||--o| api_idempotencia : "criada pela API"
  api_clientes ||--o{ api_idempotencia : "chave por cliente"
  usuarios ||--o{ oportunidades : "pré-vendas (por nome)"
  usuarios ||--o| credenciais_locais : "senha local (por e-mail)"
  linhas_torre ||--o{ oportunidades : "define a torre"
  codigo_sequencia ||--o{ oportunidades : "numera o código por ano"

  oportunidades {
    bigint id PK
    text codigo "AAAA-NNNN, único e imutável"
    text status
    text torre "calculada pela linha"
    text linha_servico
    text orgao
    text descritivo "sem limite"
    text sigla "até 20 caracteres"
    text solicitante "quem pediu na aplicação externa (API)"
    text objeto "o que se contrata"
    int duracao_contrato_meses "1 a 600, opcional"
    date data_pregao_dt
    time hora_pregao "opcional, horário de Brasília"
    text analista "pré-vendas"
    numeric orcamento
    bool orcamento_sigiloso
    numeric valor_ctc
    numeric mc_ctc "fração"
    numeric impostos "fração, duas casas no percentual"
    text empresa_vencedora_cnpj "14 dígitos"
    text empresa_vencedora_razao "da Receita"
    text empresa_vencedora_tipo "Matriz ou Filial"
    text[] certificacoes_exigidas "lista, opcional"
    text fonte "web ou api (planilha: legado)"
    int versao "bloqueio otimista"
    text[] pendencias
    timestamptz arquivado_em
  }
  oportunidades_historico {
    bigint id PK
    bigint oportunidade_id FK
    int versao
    text acao "criou editou arquivou restaurou"
    text por
    jsonb alteracoes "campo: antes, depois"
  }
  usuarios {
    int id PK
    text nome
    text email
    bool admin
    bool somente_leitura "visualizador"
    bool pre_vendas
    bool ativo
  }
  credenciais_locais {
    text email PK "minúsculas"
    text senha_hash "scrypt, nunca a senha"
    bool trocar "senha temporária: troca no 1º acesso"
    timestamptz atualizado_em
    text atualizado_por
  }
  opcoes {
    text lista PK
    text valor PK
    bool ativo
    int ordem
  }
  linhas_torre {
    text linha PK
    text torre "DIGITAL ou HEALTH"
  }
  codigo_sequencia {
    int ano PK
    int ultimo
  }
  metas_quarter {
    smallint ano PK
    smallint trimestre PK
    text titulo
    numeric valor_meta
    int qtd_meta "opcional"
    text observacao
    text atualizado_por
  }
  api_clientes {
    bigint id PK
    text nome "único, vira api:nome na autoria"
    text chave_hash "SHA-256, nunca a chave"
    text escopo "escrita, leitura ou executivo"
    bool ativo
    timestamptz ultimo_uso_em
    timestamptz revogado_em
    timestamptz expira_em "só chave de IA: 48 h; vazio = não vence"
  }
  api_idempotencia {
    text cliente PK
    text chave PK "Idempotency-Key"
    bigint oportunidade_id
  }
  email_config {
    int id PK "sempre 1"
    bool ativo
    bool avisar_pre_vendas
    text[] status_gatilho
    text atualizado_por
  }
  email_destinatarios {
    text email PK
    text tipo "para ou cc"
    bool ativo
  }
  email_fila {
    bigint id PK
    text tipo "nova, status ou teste"
    text status_anterior
    text status_novo
    text alterado_por
    bigint oportunidade_id FK
    text situacao "pendente enviado erro ignorado"
    int tentativas
    text ultimo_erro
  }
  expurgo_arquivadas_log {
    timestamptz executado_em
    bool simulacao
    int dias
    int oportunidades "contagens removidas"
  }
```

*A tabela `oportunidades` tem dezenas de colunas (as da antiga planilha, as derivadas `ano`, `mes`, `sla`, os campos novos e os metadados); o desenho mostra as principais. As relações com `usuarios`, `linhas_torre` e `codigo_sequencia` são lógicas (aplicadas por função e gatilho), não chaves estrangeiras. Ficam no banco, sem uso na arquitetura atual: `planner_marco`, `planner_exportacao`, `planner_auto_estado`, `carga_status` e as tabelas `monitor_licitacoes*` (monitor desligado).*

## Infraestrutura

### D20 · Arquitetura em camadas (servidor da empresa)

*Tipo: contêiner por camada · Escopo: as camadas da infraestrutura atual e o que cada uma usa · Pergunta: **o que roda em cada camada e quem fala com o banco?***

```mermaid
flowchart TB
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a

  U(["Usuários do time<br/>navegador, rede interna ou VPN"]):::pessoa
  AG(["Agentes de IA e sistemas externos<br/>chave rdr_..."]):::pessoa

  subgraph E["0. BORDA: Cloudflare (só a API externa)"]
    direction LR
    WK["Worker radar-api-externa<br/>só GET e POST em /api/externo/*"]:::externo
    TN["Tunnel radar-onprem"]:::externo
    WK --> TN
  end

  subgraph S["Servidor srv-radar-prevendas"]
    direction TB
    subgraph F["1. FRONT E ENTRADA"]
      direction LR
      NG["nginx :80<br/>só redes privadas, /status/, /healthz"]:::interno
      SPA["SPA: React 19, TypeScript, Vite, Tailwind<br/>CSP restritiva, noindex<br/>servida pelo radar.service"]:::interno
    end
    subgraph W["2. APLICAÇÃO E ROTINAS"]
      direction LR
      subgraph W1["2a. radar.service (Node, 127.0.0.1:3000)"]
        direction TB
        MW["middleware<br/>origem, código da requisição, tempo, log"]:::interno
        ROT["rotas: painel, cadastro, administração,<br/>CNPJ, API externa, leitura e MCP, diagnóstico"]:::interno
        AUT["login local /auth/*<br/>sessão HttpOnly, scrypt"]:::interno
        MW --> ROT
        MW --> AUT
      end
      subgraph W2["2b. Timers do systemd"]
        direction TB
        J1{{"emails, expurgo, monitor (desligado)"}}:::agenda
        J2{{"backup, puxar, status"}}:::agenda
      end
    end
    subgraph D["3. BANCO: PostgreSQL 17 local"]
      DB[("banco radar: tabelas, funções SECURITY DEFINER e gatilhos<br/>papéis de mínimo privilégio, backup local a cada 6 h")]:::dados
    end
    CFD["cloudflared (só saída)"]:::interno
  end

  subgraph X["Serviços de apoio externos"]
    direction LR
    FE["APIs de CNPJ"]:::externo
    GM["Gmail SMTP"]:::externo
    GR["GitHub Releases"]:::externo
    VB[("Veeam")]:::externo
  end

  U -->|"http"| NG --> W1
  NG --> SPA
  AG -->|"HTTPS + chave"| WK
  TN --> CFD --> W1
  W1 -->|"radar_leitor (painel, leitura, MCP)<br/>radar_app (cadastro e administração)"| D
  J1 -->|"radar_email, radar_expurgo, radar_monitor"| D
  J2 -->|"radar_backup, estatísticas"| D
  ROT -->|"HTTPS"| FE
  J1 -->|"SMTP 465"| GM
  J2 -->|"HTTPS de saída"| GR
  VB -.->|"04:00"| D
```

### D21 · Rede e portas (quem inicia a conexão, em que porta)

*Tipo: rede · Escopo: conexões de saída e de entrada por protocolo e porta · Pergunta: **que liberações de rede e que portas o ambiente precisa?***

```mermaid
flowchart LR
  classDef pessoa fill:#fff4d6,stroke:#8a6d00,color:#1a1a1a
  classDef interno fill:#e3f0ff,stroke:#1f5fa8,color:#1a1a1a
  classDef externo fill:#f2f2f2,stroke:#555555,stroke-dasharray:4 3,color:#1a1a1a
  classDef dados fill:#e6f6e6,stroke:#2d7a2d,color:#1a1a1a
  classDef agenda fill:#fde9dc,stroke:#b4561d,color:#1a1a1a

  U(["Navegador ou agente de IA<br/>na rede interna ou VPN"]):::pessoa
  AG(["Sistema externo<br/>na internet"]):::pessoa

  subgraph CF["Cloudflare"]
    WK["Worker radar-api-externa<br/>HTTPS 443"]:::externo
  end

  subgraph SRV["Servidor 10.10.101.172 (nenhuma porta de entrada aberta para a internet)"]
    NG["nginx<br/>TCP 80, só redes privadas"]:::interno
    APP["radar.service<br/>127.0.0.1 TCP 3000"]:::interno
    PG[("PostgreSQL 17<br/>conexão local")]:::dados
    CFD["cloudflared<br/>só saída"]:::interno
    TM{{"Timers: emails, expurgo, backup,<br/>puxar, status"}}:::agenda
  end

  GMAIL["smtp.gmail.com<br/>TCP 465 + TLS"]:::externo
  CNPJ["APIs de CNPJ<br/>HTTPS 443"]:::externo
  GHR["GitHub Releases<br/>HTTPS 443"]:::externo
  CFE["Borda da Cloudflare<br/>TCP e UDP 7844"]:::externo
  VEEAM["Veeam<br/>cópia dos backups 04:00"]:::externo

  U -->|"HTTP 80"| NG
  NG -->|"proxy local"| APP
  AG -->|"HTTPS 443 + chave"| WK
  WK -.->|"Workers VPC e túnel"| CFE
  CFD -->|"saída 7844"| CFE
  CFD -->|"127.0.0.1:3000"| APP
  APP -->|"local"| PG
  APP -->|"HTTPS 443"| CNPJ
  TM -->|"local"| PG
  TM -->|"SMTP 465 + TLS"| GMAIL
  TM -->|"HTTPS 443 (saída)"| GHR
  VEEAM -.->|"agente Veeam na rede interna"| SRV
```

*O IP de saída do servidor passa a ser o da empresa: fontes que exigem IP autorizado pelo fornecedor (por exemplo a ConLicitações) precisam ser revalidadas.*

### D22 · Anatomia de uma requisição /api (onde cada marca é criada)

*Tipo: sequência · Escopo: um GET /api/rows do navegador ao banco e de volta, com as marcas de diagnóstico · Pergunta: **por onde passa uma chamada e como saber de onde veio um erro?** (guia em [DIAGNOSTICO.md](DIAGNOSTICO.md))*

```mermaid
sequenceDiagram
  autonumber
  actor U as Navegador
  participant NG as nginx :80
  participant MW as Middleware /api (radar.service)
  participant RT as Rota /api/rows
  participant DB as PostgreSQL local

  U->>NG: GET /api/rows com cookie de sessão
  NG->>MW: proxy para 127.0.0.1:3000
  MW->>MW: valida o cookie de sessão (HMAC, 8 h)
  alt sessão ausente ou inválida
    MW-->>U: redireciona ao login ou 401 (sem x-radar-origem)
  else sessão válida
    MW->>RT: next() e inicia o cronômetro
    RT->>DB: uma consulta pelo papel radar_leitor
    DB-->>RT: linhas já em JSON (o servidor só repassa o texto)
    RT-->>MW: JSON com server-timing das etapas
    MW-->>U: resposta com x-radar-origem, x-radar-req e server-timing
  end
  Note over U,MW: erro sem x-radar-origem não foi gerado pelo Radar (nginx, rede ou proxy)
  Note over MW: 5xx, 429 e lentidão acima de 1,5 s vão para o log com o código da requisição
```

## Desenhos prontos (SVG)

Os mesmos diagramas como imagens, para abrir no navegador, colar em apresentação ou anexar a um documento. São **artefatos gerados** a partir do Mermaid deste arquivo (a fonte da verdade): não edite o SVG à mão.

| Diagrama | Arquivo |
|---|---|
| Legenda e convenções | [diagramas/00-legenda.svg](diagramas/00-legenda.svg) |
| D1 Contexto | [diagramas/D01-contexto.svg](diagramas/D01-contexto.svg) |
| D2 Contêineres | [diagramas/D02-conteineres.svg](diagramas/D02-conteineres.svg) |
| D3 Implantação | [diagramas/D03-implantacao.svg](diagramas/D03-implantacao.svg) |
| D4 Componentes | [diagramas/D04-componentes.svg](diagramas/D04-componentes.svg) |
| D5 Jornada do usuário | [diagramas/D05-jornada-do-usuario.svg](diagramas/D05-jornada-do-usuario.svg) |
| D6 Perfis e permissões | [diagramas/D06-perfis-e-permissoes.svg](diagramas/D06-perfis-e-permissoes.svg) |
| D7 Cadastro de oportunidade | [diagramas/D07-cadastro.svg](diagramas/D07-cadastro.svg) |
| D8 Edição concorrente | [diagramas/D08-edicao-concorrente.svg](diagramas/D08-edicao-concorrente.svg) |
| D9 Regras de validação | [diagramas/D09-regras-de-validacao.svg](diagramas/D09-regras-de-validacao.svg) |
| D10a Estados do registro | [diagramas/D10a-estados-do-registro.svg](diagramas/D10a-estados-do-registro.svg) |
| D10b Status de negócio | [diagramas/D10b-status-de-negocio.svg](diagramas/D10b-status-de-negocio.svg) |
| D11 Consulta de CNPJ | [diagramas/D11-consulta-de-cnpj.svg](diagramas/D11-consulta-de-cnpj.svg) |
| D12 API externa e MCP para IA | [diagramas/D12-api-externa-e-mcp.svg](diagramas/D12-api-externa-e-mcp.svg) |
| D13a E-mail: sequência | [diagramas/D13a-email-sequencia.svg](diagramas/D13a-email-sequencia.svg) |
| D13b E-mail: decisão | [diagramas/D13b-email-decisao.svg](diagramas/D13b-email-decisao.svg) |
| D14 Backup e resiliência | [diagramas/D14-backup-e-resiliencia.svg](diagramas/D14-backup-e-resiliencia.svg) |
| D15 Entrega e testes (CI) | [diagramas/D15-ci-e-testes.svg](diagramas/D15-ci-e-testes.svg) |
| D16 Governança da entrega | [diagramas/D16-governanca-da-entrega.svg](diagramas/D16-governanca-da-entrega.svg) |
| D17 Fluxo de dados e STRIDE | [diagramas/D17-fluxo-de-dados-stride.svg](diagramas/D17-fluxo-de-dados-stride.svg) |
| D18 Papéis do banco | [diagramas/D18-papeis-do-banco.svg](diagramas/D18-papeis-do-banco.svg) |
| D19 Modelo de dados (ER) | [diagramas/D19-modelo-de-dados.svg](diagramas/D19-modelo-de-dados.svg) |
| D20 Arquitetura em camadas | [diagramas/D20-arquitetura-em-camadas.svg](diagramas/D20-arquitetura-em-camadas.svg) |
| D21 Rede e portas | [diagramas/D21-rede-e-portas.svg](diagramas/D21-rede-e-portas.svg) |
| D22 Anatomia de uma requisição /api | [diagramas/D22-anatomia-de-uma-requisicao.svg](diagramas/D22-anatomia-de-uma-requisicao.svg) |

Para regenerar depois de mudar um diagrama: `npm run diagramas` (usa o Chromium do Playwright e baixa o `mermaid-cli` sob demanda; com cópias locais, defina `MMDC` e `CHROMIUM_PATH`). Um teste (`src/diagramas.test.ts`) falha se o número de SVG não bater com o de diagramas, se um SVG estiver malformado ou se o índice apontar para um título que não existe.

---

## Como manter estes diagramas

- **Mudou um fluxo, atualize o diagrama no mesmo PR.** Diagrama desatualizado é pior que nenhum (o guia da Microsoft manda aposentar o que não responde mais a uma pergunta real).
- **Mantenha as convenções** da seção *Como ler* (formas, linhas, classes de cor) e **a seta saindo de quem inicia**.
- **Valide a sintaxe** antes de commitar: rodar `npm run diagramas` (o mermaid-cli falha se houver erro) ou colar o bloco no editor do Mermaid. Evite `;` em mensagens de diagrama de sequência (encerra a instrução).
- **Camadas:** não empilhe detalhe de caso de uso em D1 a D4; crie um diagrama de sequência ou de decisão novo e ligue-o no índice.
- Cada diagrama traz **tipo, escopo e a pergunta que responde**: se não souber a pergunta, o diagrama provavelmente não é necessário.
- **Só o que roda hoje:** o que não faz mais parte da arquitetura (nuvem anterior, carga da planilha, Planner) sai dos desenhos em vez de ficar marcado.

### Histórico de mudanças

| Versão | Data | Mudança |
|---|---|---|
| 2.1 | 30/12/2026 | Migração 036 e versão `onprem-26`: chaves de IA com validade de 48 h e renovação pelo administrador (D6, D12, banco/`api_clientes.expira_em`); versão e contagem de migrações atualizadas; fim do job *Production* da Cloudflare |
| 2.0 | 28/12/2026 | Catálogo refeito para a arquitetura em produção no servidor da empresa (migrações até 035): D1 a D4, D6, D14, D15, D17, D18, D20 a D22 atualizados; **D12 novo** (API externa e MCP para IA, com os perfis escrita, leitura e diretoria e o limite de alcance) e **D16 novo** (esteira de governança da entrega); D5, D7, D13 e D19 ajustados (login local, e-mail por timer, `credenciais_locais`, `metas_quarter`, escopos de chave). Removidos a carga da planilha (antigo D12), a integração com o Planner (antigo D13) e tudo que mostrava Cloudflare Pages/Access, Azure, Supabase, Google Drive e GitHub Actions como executor de rotinas |
| 1.4 | 23/11/2026 | Nova seção Infraestrutura: D20 (arquitetura em camadas: front, workers e banco), D21 (rede e portas) e D22 (anatomia de uma requisição /api, com as marcas de diagnóstico) |
| 1.3 | 28/10/2026 | API externa para criar oportunidades (D1, D2, D4, D17, D18, D19): chave por aplicação, autoria `api:<cliente>`, solicitante e idempotência |
| 1.2 | 28/10/2026 | Rotinas na nuvem; fim da carga da planilha; espelho diário no Supabase; e-mail também na mudança de status e com todas as informações; estado do Planner cifrado no banco; novos campos (sigla, duração do contrato) |
| 1.1 | 25/10/2026 | D10b deixa de sugerir um ciclo de status e passa a mostrar só o que o sistema faz: lista fechada sem ordem imposta, exigências por status e efeitos do status |
| 1.0 | 25/10/2026 | Catálogo inicial com 19 diagramas (D1 a D19), cobrindo contexto, contêineres, implantação, componentes, jornada, perfis, cadastro, concorrência, validação, estados, CNPJ, carga, Planner, e-mail, backup, CI/CD, STRIDE, papéis do banco e ER |
