# Homologação (esteira CI/CD de validação antes da produção)

Ambiente de teste **separado da produção**: banco próprio (`radar_hml`), dados fictícios e endereço próprio. Todo merge na `main` passa por ele antes de a produção receber o mesmo commit.

> **ESTADO: pronta no código, mas DESLIGADA.** Enquanto a variável `HOMOLOGACAO_ENABLED` não existir, o pipeline funciona como sempre (merge → produção). Para ligar, siga a seção 3. Quem faz: o responsável do projeto; as senhas são digitadas por você, nunca em chat nem em commit.

## 1. Como o fluxo funciona

```text
PR  ──►  CI (tipos, lint, testes, build, e2e, auditoria)  ──►  preview do PR (dados de demonstração, sem banco)
merge na main
   └─►  CI
        └─►  HOMOLOGAÇÃO:  migra radar_hml  →  renova dados fictícios  →  build  →  deploy em homologacao.radar-prevendas.pages.dev  →  smoke test
             └─►  (você abre a homologação e confere)
                  └─►  APROVAÇÃO no GitHub (environment "production")
                       └─►  PRODUÇÃO:  migra o banco radar  →  build  →  deploy  →  smoke test
```

- **A produção só segue se a homologação passar.** Falha na homologação bloqueia a produção.
- **A migração do banco de produção agora só roda depois da aprovação**, junto com o deploy (antes rodava sozinha a cada merge). Se ela falhar, o site **não** é publicado.
- **A aprovação é um clique** em *Actions → a execução → Review deployments → production → Approve*. Ela só existe depois de você configurar o passo 7 da seção 3; sem isso, a produção segue sozinha assim que a homologação passa.

## 2. Por que a homologação não consegue tocar a produção

São várias travas independentes (uma falha não basta):

| Camada | O que garante |
|---|---|
| Banco separado | A homologação usa o banco `radar_hml`, no mesmo servidor Azure (sem custo extra). A produção é o banco `radar`. |
| `wrangler.toml` | No Pages, o topo do arquivo vale também para o preview. O bloco `[env.preview]` **zera o Hyperdrive** (`hyperdrive = []`, que é o da produção) e marca `AMBIENTE = "homologacao"`. Conferido com `wrangler types --env preview`. |
| Trava na API | `functions/_lib/ambiente.ts` + `functions/api/_middleware.ts`: se `AMBIENTE = "homologacao"` e qualquer URL de banco não apontar para `radar_hml`, ou houver binding `HYPERDRIVE` ou `GITHUB_DISPATCH_TOKEN`, **toda** rota `/api/*` responde **503**. A mensagem nunca traz URL, usuário nem senha. |
| Script de migração | `scripts/migrar-banco.sh` exige `BANCO_ESPERADO` e confere `current_database()` antes de qualquer alteração. Banco errado → para (código 3). |
| Script de carga | `scripts/semear-homologacao.mjs` só roda se `current_database()` for `radar_hml`. |
| Segredos separados | A homologação usa `DATABASE_URL_MIGRACAO_HML`. Se faltar, o job **falha**; nunca cai no segredo de produção. |
| Sem acionadores | Os workflows de e-mail, Planner, backup, monitor e expurgo usam o banco de **produção**. A fila de e-mail e o Planner da homologação nunca são processados. |

**Limite aceito:** papéis do Postgres (`radar_app`, `radar_leitor`...) são do **servidor**, não do banco. A homologação usa os mesmos papéis e senhas da produção, só que com `/radar_hml` na URL. A separação é pelo banco, pelas travas acima e pelos testes. Se um dia isso incomodar, o caminho é um servidor separado (custo).

## 3. Como ligar (uma vez, nesta ordem)

1. **Criar o banco** (Cloud Shell em Bash, como em [OPERACAO.md](OPERACAO.md) 4.1, conectado ao banco `postgres` com o admin):
   `CREATE DATABASE radar_hml;` e confira que os papéis conseguem conectar: `SELECT has_database_privilege('radar_app', 'radar_hml', 'CONNECT');` (deve ser `t`; se for `f`, `GRANT CONNECT ON DATABASE radar_hml TO radar_app, radar_leitor;`).
2. **Secret no GitHub** (Settings → Secrets and variables → Actions → *Secrets*): `DATABASE_URL_MIGRACAO_HML` = `postgresql://radaradmin:<senha do admin>@radar-prevendas-pg.postgres.database.azure.com:5432/radar_hml?sslmode=require`. Atenção ao final `/radar_hml`: é o que impede de cair na produção.
3. **Segredos do ambiente Preview no Cloudflare** (Pages → `radar-prevendas` → Settings → Variables and Secrets → aba/seleção **Preview**, nunca Production):
   - `DATABASE_URL` = URL do papel `radar_leitor` com `/radar_hml`;
   - `DATABASE_URL_APP` = URL do papel `radar_app` com `/radar_hml`.
   - **Não** crie `GITHUB_DISPATCH_TOKEN`, `HYPERDRIVE` nem copie URLs da produção (a trava na API recusaria).
4. **Access:** em Zero Trust → Access → Applications → *Radar Pré-Vendas* → adicione o hostname `homologacao.radar-prevendas.pages.dev` (mesma política; o `AUD` é o mesmo do `wrangler.toml`).
5. **Conferir as migrações** (sem alterar nada): Actions → *Migrar banco* → *Run workflow* com **ambiente = homologacao** e **só listar** marcado. Deve listar todas as migrações como pendentes (banco novo). Para aplicar já, rode de novo com *só listar* desmarcado (o pipeline também faz isso sozinho).
6. **Ligar:** *Variables* → `HOMOLOGACAO_ENABLED` = `true`. No próximo merge na `main` a homologação roda. Para testar antes: Actions → *Pipeline* → *Run workflow*.
7. **Aprovação da produção:** GitHub → Settings → **Environments** → `production` → **Required reviewers** → adicione você (e, se quiser, mais alguém). Sem isso a produção segue sozinha depois da homologação.

Para desligar: apague a variável `HOMOLOGACAO_ENABLED` (ou troque o valor). A produção volta ao fluxo antigo.

## 4. Dia a dia

1. Faça o merge. O pipeline roda a homologação (uns minutos).
2. Abra `https://homologacao.radar-prevendas.pages.dev` (login igual ao da produção) e confira a mudança com os dados fictícios.
3. Em *Actions*, na execução do *Pipeline*, clique em **Review deployments → production → Approve and deploy**. A produção migra o banco e publica.
4. Se algo estiver errado na homologação, **não aprove**: corrija com um novo PR (o merge novo substitui a espera).

**Rollback urgente (sem passar pela homologação):** Actions → *Pipeline* → *Run workflow* → `ref` = commit anterior e **pular_homologacao** marcado. A aprovação da produção continua valendo.

## 5. Dados fictícios

A cada deploy da homologação a carga é **renovada**: apaga só o que ela mesma criou (usuário `seed-homologacao@ctctech.com.br`) e recria a partir de **hoje**, para sempre haver pregão hoje, amanhã, no vermelho (até 3 dias úteis), no amarelo (até 5), no prazo e atrasado, além de contratos, encerradas, Radar-TIC (arquivar em lote) e arquivadas (duas passadas de 10 dias, para testar o [expurgo](OPERACAO.md) em simulação). Tudo é marcado `(HML)` e descrito como fictício. **O que você cadastrar à mão na homologação fica** (a renovação não toca).

Código: `functions/_lib/sementeHml.ts` (dados e lógica) e `scripts/semear-homologacao.mjs`. Testado num Postgres de verdade, pela mesma validação do cadastro: `db/testes/semente-hml.test.ts`.

## 6. O que a homologação não faz

- **Não envia e-mail e não mexe no Planner:** os workflows que fazem isso leem o banco de produção.
- **Não tem teste de ponta a ponta autenticado:** o Access exige um e-mail na sessão, e uma chave de serviço da CI não tem e-mail. O pipeline faz **smoke test** (a página responde, a API recusa sem login, a trava de ambiente não disparou); a conferência de verdade é a sua, na tela.
- **Não substitui o preview do PR**, que continua com dados de demonstração e sem banco.

## 7. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Job *Homologação* falha em "Exige as credenciais" | Falta `DATABASE_URL_MIGRACAO_HML` ou os secrets da Cloudflare | Passo 2 da seção 3 |
| "A URL aponta para o banco ... esperado radar_hml" | A URL do secret termina em outro banco | Corrija o final da URL (`/radar_hml`) |
| Falha ao aplicar `db/schema.sql` (banco novo) | Papel do servidor ausente ou banco criado sem o dono certo | Conferir o passo 1; ver o erro no log (só o tipo aparece) |
| Smoke test: "503 ... trava de ambiente" | O ambiente Preview aponta para outro banco, ou tem binding de produção | Corrigir os segredos do Preview (passo 3); `GET /api/diagnostico` mostra `config.ambiente` |
| Smoke test: aviso "hostname ainda não está no Access" | Passo 4 não feito | Adicionar o hostname ao Access |
| A produção não aparece para aprovar | `HOMOLOGACAO_ENABLED` ligada e a homologação falhou, ou o *Review deployments* ainda não foi aberto | Ver o job *Homologação*; a produção só segue com ele verde |
| Produção não pede aprovação | Passo 7 não feito | Configurar *Required reviewers* |

## 8. Arquivos

`.github/workflows/pipeline.yml` (jobs `homologacao` e `production`) · `.github/workflows/migrar-banco.yml` (manual, produção ou homologação) · `scripts/migrar-banco.sh` · `scripts/semear-homologacao.mjs` · `functions/_lib/ambiente.ts` · `functions/api/_middleware.ts` · `functions/_lib/sementeHml.ts` · `wrangler.toml` (`[env.preview]`). Testes: `functions/_lib/ambiente.test.ts`, `functions/api/middleware.test.ts`, `db/testes/semente-hml.test.ts`.
