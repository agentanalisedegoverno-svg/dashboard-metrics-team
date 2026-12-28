# Governança da entrega: do código à produção

Como uma mudança chega ao servidor da empresa, quem aprova cada etapa e o que fica registrado. Este documento é a referência de **segurança e governança da entrega**: o que está em vigor, o que ainda falta e como corrigir. Não é opcional: nada deve chegar à produção fora deste caminho.

> Situação verificada em **27/12/2026** consultando o GitHub (regras do repositório, ambientes e workflows). A tabela de lacunas (seção 3) é o que ainda precisa ser configurado; cada lacuna está no [ROADMAP](ROADMAP.md).

## 1. O caminho de uma mudança (esteira alvo)

| # | Etapa | Quem | O que a garante | Evidência que fica |
|---|---|---|---|---|
| 1 | **Branch** a partir da `main` (nunca commit direto na `main`) | Autor | Regra da `main` (seção 3, G1) | Nome do branch, commits |
| 2 | **Pull request** com o modelo preenchido (o que muda, como validar, risco e reversão) | Autor | `.github/pull_request_template.md` | Texto do PR |
| 3 | **CI** no PR: typecheck, lint, testes e cobertura, build com orçamento de bundle e guarda de dados, E2E com acessibilidade, auditoria de dependências, revisão de dependências, CodeQL | Automático | `.github/workflows/ci.yml` e `codeql.yml`; check obrigatório **CI / CI ok** | Logs de cada job no PR |
| 4 | **Roadmap atualizado** (entrega e backlog) | Autor | Regra do projeto (`CLAUDE.md`); verificação no CI (N38) | Diff do PR |
| 5 | **Revisão e aprovação do PR** por alguém que **não é o autor** | Revisor | Revisão obrigatória + `CODEOWNERS` (seção 3, G2) | Aprovação registrada no PR |
| 6 | **Merge** na `main` (squash) | Revisor/dono | Só com checks verdes e aprovação | Commit na `main` ligado ao PR |
| 7 | **Pacote on-prem** (workflow manual, só a partir da `main`): refaz typecheck, lint, testes e build, empacota e publica a release `onprem-<n>-<commit>` com **atestado de origem** (build provenance) | Quem dispara | `.github/workflows/pacote-onprem.yml` | Run do workflow, release, atestado |
| 8 | **Aprovação do deploy** no ambiente `onprem` (revisor obrigatório) | Aprovador | Ambiente `onprem` com *Required reviewers* (seção 3, G3) | Aprovação registrada no run |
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

## 3. Estado real e lacunas (verificado em 27/12/2026)

| # | Controle | Previsto | Real hoje | Situação |
|---|---|---|---|---|
| G1 | **Proteção da `main`** | PR obrigatório, CI verde, sem push direto | O conjunto de regras *Protect main* só bloqueia **apagar** e **forçar** a branch (`deletion`, `non_fast_forward`) e, além disso, está com a lista de branches **vazia** (`include: []`), então provavelmente **não protege nenhuma**. **Não exige PR nem check**; não há *branch protection* clássica | **Lacuna.** Hoje qualquer pessoa com permissão de escrita publica direto na `main` |
| G2 | **Revisão por outra pessoa** | Aprovação de alguém que não seja o autor | `CODEOWNERS` tem uma única pessoa para tudo (`*`, `/.github/`, `/functions/`); o GitHub não deixa o autor aprovar o próprio PR | **Decidido (D1):** a pessoa responsável é a revisora e a única que faz o merge; sem aprovação obrigatória no GitHub, porque o autor não pode aprovar o próprio PR |
| G3 | **Aprovação do deploy on-prem** | Ambiente `onprem` com revisor obrigatório (o próprio `pacote-onprem.yml` pede isso) | O ambiente `onprem` existe **sem nenhuma regra de proteção**. Só o ambiente `production` (Cloudflare, sistema antigo congelado) tem revisor | **Lacuna crítica.** A release do servidor da empresa sai sem aprovação humana registrada no GitHub |
| G4 | **CI como condição do empacotamento** | O comentário do workflow diz que o commit "precisa ter passado no CI" | O passo "Conferir o commit" só confere se o commit está na história da `main`; **não consulta o resultado do CI**. O job compensa refazendo typecheck, lint, testes e build, mas não roda E2E nem auditoria de dependências | **Lacuna média**: ou checar o CI de fato, ou corrigir o texto |
| G5 | **Job *Production* da Cloudflare** | Sistema antigo congelado | O Pipeline ainda cria uma execução *Production* a cada push na `main`, aguardando aprovação, que hoje é cancelada à mão | **Ruído e risco** de aprovação acidental: desativar o job |
| G6 | **Roadmap cobrado no CI** | Job *Roadmap atualizado* | Escrito, mas **não publicado** (o token do `gh` não tem o escopo `workflow`) | **Pendente** (N38) |
| G7 | **Identidade do assistente** | Autor diferente de quem aprova | O assistente usa o token da própria pessoa: o PR sai "autoria" dela, que então não pode aprovar | **Lacuna**: ver a decisão D1 |
| — | Bloqueio de apagar/forçar a `main` | Sim | Em vigor (`Protect main`) | ✅ |
| — | Revisores no ambiente `production` | Sim | Em vigor | ✅ |
| — | CodeQL, revisão de dependências, auditoria de dependências, Dependabot | Sim | Em vigor | ✅ (alertas em triagem: N37) |
| — | Atestado de origem do pacote (build provenance) | Sim | Em vigor | ✅ |
| — | Pacotes só de saída (o servidor puxa; o GitHub não entra na rede) | Sim | Em vigor | ✅ |

## 4. Configuração (a aplicar por quem administra o repositório)

Cada item abaixo altera configuração de segurança do repositório e **exige permissão de administrador**. A aplicação foi **autorizada em 27/12/2026**, mas o token usado pelo assistente tem só permissão de escrita (`admin: false`), então **quem administra o repositório precisa aplicar**. Caminho no GitHub: *Settings*. O assistente nunca altera estas regras.

1. **G1, regra da `main`** (*Rules → Rulesets → Protect main*, ou nova): exigir *pull request before merging*; exigir o check **CI / CI ok**; manter *block force pushes* e *restrict deletions*; exigir branch atualizada; permitir só *squash merge*. Aplicar também a administradores (sem *bypass*).
2. **G2/G7, revisão**: decisão D1 abaixo.
3. **G3, ambiente `onprem`** (*Environments → onprem*): *Required reviewers* com pelo menos uma pessoa, marcar *Prevent self-review* quando houver mais de um aprovador, e restringir o ambiente à branch `main` (*Deployment branches*).
4. **G4**: trocar o passo "Conferir o commit" para consultar o resultado do check **CI / CI ok** daquele commit (`gh api repos/.../commits/<sha>/check-runs`), falhando se não estiver verde; ou ajustar o texto. Muda `.github/workflows/*` e exige o escopo `workflow` do token (autorização da pessoa responsável).
5. **G5**: remover ou desativar o job *Production* e a *Homolog* do Render no `pipeline.yml` quando o sistema antigo for desligado (mesma exigência de escopo do item 4).
6. **G6**: renovar o escopo (`gh auth refresh -h github.com -s workflow`) e publicar o job *Roadmap atualizado* (N38).

### Como aplicar (passo a passo para o administrador)

1. **Regra da `main` (G1)**: *Settings → Rules → Rulesets*. Abra (ou apague) a regra *Protect main* atual e crie uma nova com **New ruleset → Import a ruleset**, escolhendo o arquivo `.github/rulesets/proteger-main.json` deste repositório. Ela aplica à branch padrão: exige pull request (merge só por *squash*, conversas resolvidas), exige o check **CI / CI ok** com a branch atualizada, bloqueia apagar e forçar, e **não tem exceção** nem para administradores. Confira que *Enforcement* está **Active**.
2. **Ambiente `onprem` (G3)**: *Settings → Environments → onprem*: marque **Required reviewers** e inclua a pessoa responsável (`@Joao19921`); em *Deployment branches and tags* escolha **Selected branches and tags** e adicione `main`. Deixe **Prevent self-review desmarcado** enquanto quem dispara o empacotamento e quem aprova for a mesma pessoa (marque quando houver um segundo aprovador).
3. **Conferência**: abra um PR de teste e veja se o botão de merge exige os checks; dispare *Pacote on-prem* e veja se ele fica **aguardando aprovação** antes de publicar.
4. Anote a data e quem aplicou no PR deste documento e atualize a coluna "Real hoje" da tabela da seção 3.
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
