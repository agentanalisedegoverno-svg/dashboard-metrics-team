# Homolog (ambiente de teste no Render) e Production

> **Dezembro/2026:** produção passou a ser o servidor da empresa ([ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md)), com entrega por puxada (Release onprem-N). O Homolog no Render segue como ambiente de teste e **não deve ser alterado**; o job *Production* do Pipeline (Cloudflare) deve ficar **desativado/sem aprovação** após a virada.

Duas etapas, com estes nomes em todo lugar (workflow, jobs, environments, variáveis, documentação):

| Etapa | Onde roda | Dados | Acesso |
|---|---|---|---|
| **homolog** | Render (plano grátis), serviço `radar-homolog` | **10 oportunidades fictícias** (+1 arquivada), em memória | **Link aberto**, sem login |
| **production** | Cloudflare Pages + banco Azure | Dados reais | Cloudflare Access (login `@ctctech.com.br`) |

A homolog serve para **simular cenários** (prazos no vermelho, arquivar, status, cadastro) sem risco. Ela **não tem banco, não usa Cloudflare, não envia e-mail e não mexe no Planner**.

> **ESTADO: LIGADA desde 29/11/2026** (`https://radar-homolog-sydx.onrender.com`). O pipeline roda CI → Homolog → aprovação → Production; validado de ponta a ponta no run manual de 29/11/2026. Para desligar, apague `HOMOLOG_ENABLED` (seção 3). Os passos da seção 3 ficam como referência para refazer a configuração.

## 1. Como o fluxo funciona

```text
PR  ──►  CI (tipos, lint, testes, build, e2e, auditoria)  ──►  preview do PR (Cloudflare, dados de demonstração)
merge na main
   ├─►  Render publica a homolog sozinho (build do mesmo commit)
   └─►  CI
        └─►  job HOMOLOG:  espera o Render ficar no ar com ESTE commit  →  smoke test
             └─►  (você abre o link da homolog e confere)
                  └─►  APROVAÇÃO no GitHub (environment "production")
                       └─►  job PRODUCTION:  migra o banco radar  →  build  →  deploy  →  smoke test
```

- **A homolog é informativa e NÃO bloqueia a production** (decisão de 16/12/2026: o Render é só para teste e pode estar parado ou dormindo). O job espera até 10 minutos pelo commit; se falhar, o Production mostra um aviso e segue, ainda com a **sua aprovação manual** no environment `production`. Cancelar o workflow à mão continua parando tudo. Para voltar ao comportamento antigo (falha da homolog bloqueia), remova `|| needs.homolog.result == 'failure'` da condição do job `production` em `.github/workflows/pipeline.yml`.
- **A migração do banco de produção roda só no job Production**, depois da aprovação, junto com o deploy. Se ela falhar, o site **não** é publicado.
- **A aprovação é um clique** em *Actions → a execução → Review deployments → production → Approve*.
- **Nenhum segredo é necessário na homolog:** o Render puxa o código do GitHub e o pipeline só consulta o endereço público `/healthz`.

## 2. O que existe dentro da homolog

- **Mesmo código da API**: o servidor (`homolog/servidor.ts`) roda as rotas de `functions/api` sem copiar nada. O pacote (`homolog/construir.mjs`) troca só dois módulos, **apenas nesse pacote**: `functions/_lib/banco.ts` (por um Postgres em memória, PGlite) e `functions/_lib/access.ts` (por um usuário de teste fixo). A production não passa por esse caminho.
- **Mesmo banco, em memória**: o PGlite recebe o `db/schema.sql` e **todas** as migrações de `db/migrations`, na mesma ordem da production. Então a validação do cadastro é a de verdade.
- **Usuário de teste**: todo mundo entra como `homolog@exemplo.com.br` (administrador e pré-vendas).
- **Faixa "HOMOLOG"** no topo da tela, com o botão **Restaurar os 10 exemplos**.
- **Reinício**: a cada deploy, a cada reinício do serviço e ao clicar no botão, o banco nasce de novo com os exemplos. O que for simulado **some** (é de propósito).
- **Plano grátis do Render**: o serviço dorme após ~15 min sem uso; o primeiro acesso demora cerca de 1 minuto para acordar e recriar o banco.

## 3. Como ligar (uma vez)

1. **Merge** do PR que traz a homolog.
2. **Criar o serviço no Render**, na conta do e-mail `agent…`: abra
   `https://dashboard.render.com/blueprint/new?repo=https://github.com/agentanalisedegoverno-svg/dashboard-metrics-team` e clique em **Apply** (lê o `render.yaml`: serviço `radar-homolog`, plano grátis, região Virginia, publica a cada commit na `main`). Se o Render pedir, autorize o acesso ao repositório.
3. **Conferir**: aguarde o primeiro deploy e abra `https://radar-homolog.onrender.com/healthz`. Deve responder `{"ok":true,...}`. (Se o nome estiver ocupado, o Render dá outro endereço: use o que aparecer no painel.)
4. **Variáveis do GitHub** (Settings → Secrets and variables → Actions → *Variables*; **não** são secretos):
   - `HOMOLOG_URL` = o endereço do passo 3, sem barra no final;
   - `HOMOLOG_ENABLED` = `true` (**por último**: com ela ligada e a homolog fora do ar, o job *Homolog* falha e a production não segue).
5. **Aprovação da production**: Settings → **Environments** → `production` → **Required reviewers** → adicione você. Sem isso a production segue sozinha depois da homolog.

Para desligar: apague `HOMOLOG_ENABLED`. A production volta ao fluxo antigo.

## 4. Dia a dia

1. Faça o merge. O Render publica a homolog (uns minutos) e o pipeline espera.
2. Abra o link da homolog e confira a mudança com os dados fictícios. Simule o que precisar; **Restaurar os 10 exemplos** devolve tudo.
3. Em *Actions*, na execução do *Pipeline*, clique em **Review deployments → production → Approve and deploy**.
4. Se algo estiver errado na homolog, **não aprove**: corrija com um novo PR.

**Rollback urgente (sem passar pela homolog):** Actions → *Pipeline* → *Run workflow* → `ref` = commit anterior e **pular_homolog** marcado. A aprovação da production continua valendo.

## 5. Os 10 exemplos

Montados a partir de **hoje**, para sempre haver o que simular:

| # | Status | Pregão | Para testar |
|---|---|---|---|
| 1 | Go | hoje, 09:30 | alerta de pregão hoje |
| 2 | Prospect | amanhã | vermelho |
| 3 | Go | em 3 dias úteis | vermelho (limite) |
| 4 | Go | em 5 dias úteis | amarelo |
| 5 | Prospect | em 15 dias | no prazo |
| 6 | Go | 3 dias atrás | atrasado / status desatualizado |
| 7 | On going | contrato de 24 meses | contrato em andamento |
| 8 | Win | encerrada | fora do Monitoramento |
| 9 | Lost | encerrada | idem, com motivo |
| 10 | Radar-TIC | em 10 dias | arquivar em lote |
| + | Go (arquivada há 3 dias) | — | restaurar arquivada |

Código: `homolog/semente.ts`. Tudo entra pelas funções do cadastro (`criar_oportunidade`, `arquivar_oportunidade`).

## 6. Limites

- **Não envia e-mail e não mexe no Planner.** Sem token do GitHub, a homolog nunca aciona os workflows.
- **Não testa o login do Access** nem o Hyperdrive/Azure: isso só existe na production (o smoke test dela cobre o básico).
- **Link aberto**: qualquer pessoa com o endereço entra e altera os dados fictícios. Não há dado real, mas **não cadastre informação verdadeira** na homolog.
- **Não substitui o preview do PR** (Cloudflare, dados de demonstração só de leitura).

## 7. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Job *Homolog* falha em "Exige o endereço" | Falta a variável `HOMOLOG_URL` | Passo 4 da seção 3 |
| Job *Homolog* espera 30 min e falha | O Render não publicou este commit (build falhou ou o serviço está em outra branch) | Ver o deploy no painel do Render |
| Primeiro acesso lento | Plano grátis dormiu | Aguarde ~1 min |
| `/healthz` responde 503 | O banco em memória ainda está sendo criado | Aguarde alguns segundos |
| A tela mostra dados que sumiram | A homolog reiniciou | Normal: os 10 exemplos voltam |
| A production não aparece para aprovar | Homolog com falha, ou *Required reviewers* não configurado | Ver o job *Homolog*; passo 5 da seção 3 |

## 8. Arquivos

`render.yaml` · `.github/workflows/pipeline.yml` (jobs `homolog` e `production`) · `.github/workflows/migrar-banco.yml` (manual, só production) · `homolog/` (`servidor.ts`, `banco.ts`, `acesso.ts`, `roteador.ts`, `semente.ts`, `construir.mjs`) · `.env.homolog` · `src/components/BannerHomolog.tsx`. Testes: `homolog/*.test.ts` (roteador, carga e a API real sobre o banco em memória).
