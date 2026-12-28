# Governança da entrega: do código à produção

Como uma mudança chega ao servidor da empresa, quem aprova cada etapa e o que fica registrado. Este documento é a referência de **segurança e governança da entrega**: o que está em vigor, o que ainda falta e como corrigir. Não é opcional: nada deve chegar à produção fora deste caminho.

> Situação verificada em **27 e 28/12/2026** consultando o GitHub (regras do repositório, ambientes e workflows). **A proteção da `main` (G1) e a aprovação do deploy no ambiente `onprem` (G3) foram aplicadas e conferidas em 27/12/2026.** A tabela da seção 3 mostra o que está em vigor e o que ainda falta; cada lacuna está no [ROADMAP](ROADMAP.md).

## 1. O caminho de uma mudança (esteira em vigor)

| # | Etapa | Quem | O que a garante | Evidência que fica |
|---|---|---|---|---|
| 1 | **Branch** a partir da `main` (nunca commit direto na `main`) | Autor | Conjunto de regras *Protect main* (seção 3, G1): o GitHub recusa push direto | Nome do branch, commits |
| 2 | **Pull request** com o modelo preenchido (o que muda, como validar, risco e reversão) | Autor | `.github/pull_request_template.md` | Texto do PR |
| 3 | **CI** no PR: typecheck, lint, testes e cobertura, build com orçamento de bundle e guarda de dados, E2E com acessibilidade, auditoria de dependências, revisão de dependências, CodeQL | Automático | `.github/workflows/ci.yml` e `codeql.yml`; check obrigatório **CI / CI ok** | Logs de cada job no PR |
| 4 | **Roadmap atualizado** (entrega e backlog) | Autor | Regra do projeto (`CLAUDE.md`); verificação no CI (N38) | Diff do PR |
| 5 | **Revisão do PR** pela pessoa responsável (decisão D1: ela revisa tudo e é a única que faz o merge; o GitHub não deixa o autor aprovar o próprio PR, então não há contagem mínima de aprovações) | Revisor | `CODEOWNERS` + decisão D1 (seção 3, G2) | Comentários e histórico do PR |
| 6 | **Merge** na `main` (só *squash*) | Revisor | O ruleset só libera com o check **CI / CI ok** verde, branch atualizada e conversas resolvidas | Commit na `main` ligado ao PR |
| 7 | **Pacote on-prem** (workflow manual, só a partir da `main`): refaz typecheck, lint, testes e build, empacota e publica a release `onprem-<n>-<commit>` com **atestado de origem** (build provenance) | Quem dispara | `.github/workflows/pacote-onprem.yml` | Run do workflow, release, atestado |
| 8 | **Aprovação do deploy** no ambiente `onprem` (revisor obrigatório; só a `main` pode implantar): o run fica em *Waiting* até a pessoa aprovar em *Actions → run → Review deployments* | Aprovador | Ambiente `onprem` com *Required reviewers* e *Deployment branches = main* (seção 3, G3) | Aprovação registrada no run |
| 9 | **O servidor puxa e instala** a release mais nova (de saída, por HTTPS; até 5 minutos). O GitHub não entra na rede da empresa, de propósito | Automático (`puxar.sh`) | `deploy/onprem/puxar.sh`, timer `radar-puxar` | Log do servidor, `versao` em `/healthz` |
| 10 | **Verificação** pós-deploy: `/healthz` com a versão esperada e banco ok | Quem publicou | Comandos em [ONPREM.md](ONPREM.md) (tabela de operação) | Resultado anotado no PR |
| 11 | **Reversão** se algo falhar: `sudo -u radar-deploy /opt/radar/bin/reverter.sh` (volta o código e **trava** novos deploys até a correção); migrações são aditivas, então o banco não precisa voltar | Operação | [ONPREM.md](ONPREM.md) | Registro do incidente |

Migrações de banco (`db/migrations/NNN_*.sql`) entram pelo mesmo caminho: são aditivas e aplicadas automaticamente na instalação. Mudança destrutiva no banco **não** segue este caminho: exige pedido explícito e janela combinada.

## 2. Papéis e o que cada um não pode fazer

| Papel | Pode | Não pode |
|---|---|---|
| **Autor** (pessoa ou assistente de IA) | Criar branch e PR, pedir revisão, corrigir | Aprovar o próprio PR; fazer merge sem revisão; aprovar o deploy |
| **Revisor** | Aprovar ou pedir mudanças; fazer merge | Ser o autor do mesmo PR |
| **Aprovador do deploy** (ambiente `onprem`) | Liberar a release para o servidor | Aprovar uma release que ele mesmo empacotou sem olhar o PR |
| **Assistente de IA** | Preparar branch, PR, testes e documentação; acompanhar o CI; disparar o empacotamento **quando autorizado** | **Aprovar** PRs ou deploys; fazer merge sem ordem expressa; alterar regras de proteção, segredos, firewall ou túneis sem aprovação explícita |

## 3. Estado real e lacunas (atualizado em 27/12/2026)

| # | Controle | Previsto | Real hoje | Situação |
|---|---|---|---|---|
| G1 | **Proteção da `main`** | PR obrigatório, CI verde, sem push direto | Conjunto de regras *Protect main* **ativo** na branch padrão (conferido pela API em 27/12/2026): exige *pull request* (0 aprovações, descarta aprovações antigas, exige conversas resolvidas, só *squash*), exige o check **CI / CI ok** com a branch atualizada, bloqueia apagar e forçar. Lista de exceções vazia: vale também para administradores. O arquivo `.github/rulesets/proteger-main.json` guarda a mesma configuração, para recriar se preciso | ✅ **Aplicado em 27/12/2026.** Push direto na `main` é recusado |
| G2 | **Revisão por outra pessoa** | Aprovação de alguém que não seja o autor | `CODEOWNERS` tem uma única pessoa; o GitHub não deixa o autor aprovar o próprio PR | **Decidido (D1):** a pessoa responsável revisa e é a única que faz o merge; sem contagem mínima de aprovações (0) |
| G3 | **Aprovação do deploy on-prem** | Ambiente `onprem` com revisor obrigatório | Ambiente `onprem` com **revisor obrigatório** (`@Joao19921`) e **implantação só da `main`** (conferido pela API em 27/12/2026). *Prevent self-review* desmarcado, porque hoje há uma só pessoa. *Allow administrators to bypass* foi **desmarcado em 28/12/2026** (conferido pela API: `can_admins_bypass = false`): nem quem administra o repositório pula o revisor | ✅ **Aplicado em 27/12/2026; bypass de administradores desligado e primeira execução real observada em 28/12/2026** (veja a conferência abaixo) |
| G4 | **CI como condição do empacotamento** | O comentário do workflow diz que o commit "precisa ter passado no CI" | O passo "Conferir o commit" só confere se o commit está na história da `main`; **não consulta o resultado do CI**. O job compensa refazendo typecheck, lint, testes e build, mas não roda E2E nem auditoria de dependências. Com G1 ativo, só entra na `main` o que passou no CI, o que reduz o risco | **Lacuna média** (N47): checar o CI de fato ou corrigir o texto |
| G5 | **Job *Production* da Cloudflare** | Sistema antigo congelado | O Pipeline ainda cria uma execução *Production* a cada push na `main`, que fica pendente e é cancelada à mão (nunca aprovada) | **Ruído e risco** de aprovação acidental (N47): desativar o job |
| G6 | **Roadmap cobrado no CI** | Job *Roadmap atualizado* | Job `roadmap` (*Roadmap atualizado*) no `ci.yml`, parte do **CI ok**: reprova PR ou push que altera a solução sem tocar em `docs/ROADMAP.md` (exceção: `[sem-roadmap]` no commit). Passou na primeira execução real (PR #217, 28/12/2026) | ✅ **Aplicado em 28/12/2026** (N38) |
| G7 | **Identidade do assistente** | Autor diferente de quem aprova | O assistente usa o token da própria pessoa: o PR sai com a autoria dela | **Aceito pela decisão D1**; revisitar com a opção B |
| — | Bloqueio de apagar/forçar a `main` | Sim | Em vigor (parte do G1) | ✅ |
| — | Revisores no ambiente `production` (sistema antigo) | Sim | Em vigor; **nunca aprovar** | ✅ |
| — | CodeQL, revisão de dependências, auditoria de dependências, Dependabot | Sim | Em vigor | ✅ (alertas em triagem: N37) |
| — | Atestado de origem do pacote (build provenance) | Sim | Em vigor | ✅ |
| — | Pacotes só de saída (o servidor puxa; o GitHub não entra na rede) | Sim | Em vigor | ✅ |

## 4. Configuração aplicada e o que falta

As regras de segurança do repositório exigem **permissão de administrador**. O token do assistente tem só escrita (`admin: false`), então a configuração foi feita pela pessoa responsável, no navegador, **com a conta dona do repositório**, em 27/12/2026. O GitHub pediu confirmação de identidade por e-mail ao salvar o conjunto de regras. O assistente não altera estas regras sem autorização explícita.

**Aplicado (27/12/2026):**

1. **G1, regra da `main`** (*Settings → Rules → Rulesets → Protect main*): alvo na branch padrão; exige *pull request* (0 aprovações, descartar aprovações antigas, conversas resolvidas, só *squash*); exige **CI / CI ok** com branch atualizada; bloqueia apagar e forçar; sem exceções.
2. **G3, ambiente `onprem`** (*Settings → Environments → onprem*): *Required reviewers* = `@Joao19921`; *Deployment branches and tags* = só `main`.

**Ainda falta** (cada item está no [ROADMAP](ROADMAP.md)):

3. **G4**: trocar o passo "Conferir o commit" para consultar o resultado do check **CI / CI ok** daquele commit (`gh api repos/.../commits/<sha>/check-runs`), falhando se não estiver verde. Muda `.github/workflows/*` e exige o escopo `workflow` do token (autorização da pessoa responsável).
4. **G5**: remover ou desativar o job *Production* e a *Homolog* do Render no `pipeline.yml` quando o sistema antigo for desligado (mesma exigência de escopo).
5. ~~**G6**: renovar o escopo e publicar o job *Roadmap atualizado* (N38).~~ **Feito em 28/12/2026** (escopo renovado, PR #217).
6. **Decisão aberta:** marcar *Prevent self-review* quando houver um segundo aprovador. O *bypass* de administradores já foi desmarcado em 28/12/2026.

**Conferência da esteira** (registre o resultado no PR que a executar): abra um PR e veja que o botão de merge exige o check; depois do merge, dispare *Pacote on-prem* e confirme que o run **fica em *Waiting*** até a aprovação em *Review deployments* antes de publicar a release. Em 27/12/2026 a configuração foi conferida pela API do GitHub.

**Resultado observado em 28/12/2026** (run `52377769618`, *Pacote on-prem* no commit `12bce59`): o run ficou em ***waiting*** depois de disparado e só seguiu depois da aprovação em *Review deployments*. Em seguida o passo "Conferir o commit (está na main e passou no CI)" passou, o pacote foi validado, empacotado, atestado (*build provenance*) e publicado como release. O servidor (`radar-puxar`, ciclo de 5 minutos) detectou a versão `onprem-25-12bce59`, fez o backup pré-deploy, confirmou 0 migrações pendentes, reiniciou o `radar.service` e registrou "no ar" em cerca de 5 segundos; `/healthz` respondeu `ok` com `banco: true`. A versão anterior era `onprem-24-8979aee`. Essa foi a primeira execução real com a aprovação do revisor e com o bypass de administradores desligado. **Pontos de atenção:** o passo "Conferir o commit" ainda só confere a história da `main` (G4); e o serviço reinicia uma vez a cada deploy, com uma interrupção curta.
### Decisão D1: quem revisa quando há um só mantenedor?

O GitHub impede o autor de aprovar o próprio PR. Opções:

| Opção | Como funciona | Prós | Contras |
|---|---|---|---|
| **A. Segunda pessoa** (recomendada) | Um colega (por exemplo da TI) entra no `CODEOWNERS` e revisa os PRs | Controle real, melhora o conhecimento compartilhado | Depende de uma segunda pessoa disponível |
| **B. Identidade separada para o assistente** | O assistente cria PRs com uma conta de máquina ou GitHub App próprios; a pessoa responsável revisa e aprova | Mantém um só humano no ciclo, com autor ≠ aprovador | Criar e proteger a conta de máquina (nova credencial) |
| **C. Sem revisão obrigatória** (mínimo aceitável) | PR obrigatório e CI verde; a **aprovação humana fica no deploy** (G3) | Não trava | O código entra na `main` sem segunda leitura; o controle fica só no deploy |

**Decisão de 27/12/2026:** vale a **opção C como piso**, com a pessoa responsável como revisora: PR obrigatório, CI verde, **merge feito só por ela** e aprovação do deploy no ambiente `onprem`. O assistente prepara o PR e acompanha o CI, mas nunca faz o merge nem aprova o deploy. Revisitar quando entrar uma segunda pessoa (opção A) ou uma conta separada para o assistente (opção B).

## 5. Como entregar uma mudança (passo a passo)

1. `git checkout -b tipo/assunto` a partir da `main` atualizada.
2. Alterar e rodar `npm run check` (typecheck, testes e build) e `npm run lint`; se mexeu na interface, também `npm run test:e2e`.
3. Atualizar `docs/ROADMAP.md` (entrega e backlog) e a documentação afetada.
4. Abrir o PR com o modelo preenchido, incluindo **risco** e **como reverter**.
5. Esperar o CI ficar verde; corrigir o que falhar no próprio PR.
6. Revisão/aprovação e *squash merge*.
7. Disparar **Pacote on-prem** (aba *Actions*), aprovar no ambiente `onprem`.
8. Conferir `/healthz` (campo `versao`) e anotar no PR.
9. Se algo falhar: `reverter.sh` (ver [ONPREM.md](ONPREM.md)) e abrir incidente.

**Hotfix urgente:** segue o mesmo caminho, com PR curto e revisão imediata. Não existe atalho que pule o PR; a exceção é o *rollback* de uma release (reverter pacote), que não altera código.

## 6. Auditoria: onde olhar depois

- **Quem mudou o quê e por quê:** histórico de PRs e commits da `main`.
- **Se passou nos testes:** *Checks* do PR e logs do run.
- **Quem liberou para o servidor:** aprovações do ambiente `onprem` no run do *Pacote on-prem*.
- **O que está no servidor:** `versao` em `/healthz`; releases `onprem-<n>-<commit>` no GitHub, cada uma com atestado de origem.
- **Mudanças de configuração do repositório:** log de auditoria do GitHub (organização/conta).
