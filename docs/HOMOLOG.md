# Homolog (ambiente de teste no Render)

> Atualizado em 28/12/2026. A **produção é o servidor da empresa** ([ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md)), com entrega por puxada de Releases `onprem-N` ([GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md)). A **homolog no Render segue como ambiente de testes** com dados fictícios e **não faz parte do caminho de produção**: não deve ser alterada sem necessidade. O job *Production* do workflow **Pipeline** (Cloudflare) é do sistema antigo congelado: **nunca o aprove**.

| Ambiente | Onde roda | Dados | Acesso |
|---|---|---|---|
| **homolog** | Render (plano grátis), serviço `radar-homolog` | **10 oportunidades fictícias** (+1 arquivada), em memória | **Link aberto**, sem login |
| **produção** | servidor da empresa (`http://10.10.101.172`) | dados reais, PostgreSQL local | rede interna/VPN, login local |

A homolog serve para **simular cenários** (prazos no vermelho, arquivar, status, cadastro) sem risco. Ela **não tem banco real, não envia e-mail e não mexe em nada da produção**.

> **Estado:** ligada desde 29/11/2026 (`https://radar-homolog-sydx.onrender.com`). O Render é só para teste e pode estar parado ou dormindo.

## 1. Como o fluxo funciona

```text
PR  ──►  CI (tipos, lint, testes, build, e2e, auditoria)
merge na main
   ├─►  Render publica a homolog sozinho (build do mesmo commit)
   └─►  CI ──► job HOMOLOG: espera o Render ficar no ar com ESTE commit ──► smoke test (informativo)
produção: workflow "Pacote on-prem" ──► aprovação do ambiente onprem ──► o servidor puxa a release
```

- **A homolog é informativa:** o job espera até 10 minutos pelo commit; se falhar, vira aviso e **não bloqueia** nada. A produção não depende dela.
- **Nenhum segredo é necessário na homolog:** o Render puxa o código do GitHub e o pipeline só consulta o endereço público `/healthz`.
## 2. O que existe dentro da homolog

- **Mesmo código da API**: o servidor (`homolog/servidor.ts`) roda as rotas de `functions/api` sem copiar nada. O pacote (`homolog/construir.mjs`) troca só dois módulos, **apenas nesse pacote**: `functions/_lib/banco.ts` (por um Postgres em memória, PGlite) e `functions/_lib/access.ts` (por um usuário de teste fixo). O pacote de produção usa outros módulos (`servidor/`) e não passa por esse caminho.
- **Mesmo banco, em memória**: o PGlite recebe o `db/schema.sql` e **todas** as migrações de `db/migrations`, na mesma ordem da produção. Então a validação do cadastro é a de verdade.
- **Usuário de teste**: todo mundo entra como `homolog@exemplo.com.br` (administrador e pré-vendas).
- **Faixa "HOMOLOG"** no topo da tela, com o botão **Restaurar os 10 exemplos**.
- **Reinício**: a cada deploy, a cada reinício do serviço e ao clicar no botão, o banco nasce de novo com os exemplos. O que for simulado **some** (é de propósito).
- **Plano grátis do Render**: o serviço dorme após ~15 min sem uso; o primeiro acesso demora cerca de 1 minuto para acordar e recriar o banco.

## 3. Como ligar ou refazer (referência)

1. **Criar o serviço no Render**, na conta do e-mail do projeto: abra `https://dashboard.render.com/blueprint/new?repo=https://github.com/agentanalisedegoverno-svg/dashboard-metrics-team` e clique em **Apply** (lê o `render.yaml`: serviço `radar-homolog`, plano grátis, região Virginia, publica a cada commit na `main`).
2. **Conferir**: aguarde o primeiro deploy e abra `<endereço>/healthz`. Deve responder `{"ok":true,...}` (se o nome estiver ocupado, o Render dá outro endereço: use o que aparecer no painel).
3. **Variáveis do GitHub** (Settings → Secrets and variables → Actions → *Variables*; não são secretas): `HOMOLOG_URL` = o endereço do passo 2, sem barra no final; `HOMOLOG_ENABLED` = `true`.

Para desligar: apague `HOMOLOG_ENABLED`.

## 4. Dia a dia

1. Faça o merge. O Render publica a homolog (uns minutos).
2. Abra o link da homolog e confira a mudança com os dados fictícios. Simule o que precisar; **Restaurar os 10 exemplos** devolve tudo.
3. A produção segue o caminho próprio (workflow *Pacote on-prem* e aprovação do ambiente `onprem`), independentemente da homolog.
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

- **Não envia e-mail e não mexe no Planner nem na produção.**
- **Não testa o login local, o banco real, o nginx, os timers nem o deploy por puxada**: isso só existe no servidor da empresa.
- **Link aberto**: qualquer pessoa com o endereço entra e altera os dados fictícios. Não há dado real, mas **não cadastre informação verdadeira** na homolog.


## 7. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Job *Homolog* falha em "Exige o endereço" | Falta a variável `HOMOLOG_URL` | Passo 3 da seção 3 |
| Job *Homolog* espera e falha | O Render não publicou este commit (build falhou ou o serviço está em outra branch) | Ver o deploy no painel do Render |
| Primeiro acesso lento | Plano grátis dormiu | Aguarde ~1 min |
| `/healthz` responde 503 | O banco em memória ainda está sendo criado | Aguarde alguns segundos |
| A tela mostra dados que sumiram | A homolog reiniciou | Normal: os 10 exemplos voltam |


## 8. Arquivos

`render.yaml` · `.github/workflows/pipeline.yml` (job `homolog`; os jobs `preview` e `production` da Cloudflare foram removidos em 29/12/2026) · `homolog/` (`servidor.ts`, `banco.ts`, `acesso.ts`, `roteador.ts`, `semente.ts`, `construir.mjs`) · `.env.homolog` · `src/components/BannerHomolog.tsx`. Testes: `homolog/*.test.ts` (roteador, carga e a API real sobre o banco em memória).
