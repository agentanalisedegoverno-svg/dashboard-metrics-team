# Radar Pré-Vendas: instruções para quem altera este repositório

Responda e documente em **português do Brasil**.

## Regra: o roadmap acompanha a solução

Qualquer alteração na solução (aplicação, banco, servidor, scripts de implantação, workflows, integrações, infraestrutura) **atualiza `docs/ROADMAP.md` no mesmo commit ou PR**:

1. registre a entrega na tabela **Entregas** (data, versão `onprem-N`, o que mudou);
2. atualize o **Estado** dos itens afetados, com a data, ou crie um item novo `N<número>` na criticidade certa;
3. mantenha a ordem da seção 0: 🔴 Crítico → 🟠 Alto → 🟡 Médio → 🟢 Baixo e decisões;
4. atualize a linha **"Atualizado em"**.

O CI cobra isso: o job *Roadmap atualizado* (`scripts/verificar-roadmap.mjs`) e o teste `src/roadmap.test.ts`. Exceção rara, com justificativa: `[sem-roadmap]` na mensagem do commit.

## Outras regras do projeto

- Nunca commitar segredos, `.env`, `.claude/` nem `golden.test.ts.snap`. Senhas e chaves são digitadas pelas pessoas, nunca por automação.
- Mudou um campo da oportunidade? Atualize `docs/API-EXTERNA.md` e regenere as especificações OpenAPI (`UPDATE_OPENAPI=1 npx vitest run functions/_lib/apiExterna.test.ts`).
- Migrações em `db/migrations/NNN_*.sql` são aditivas, terminam cada instrução com `;;` e têm teste em `db/testes/`.
- **Toda mudança entra por branch e pull request** (nunca commit direto na `main`), com o modelo do PR preenchido; quem prepara o PR (inclusive o assistente de IA) **não o aprova nem aprova o deploy**. Caminho completo, papéis e lacunas em `docs/GOVERNANCA-ENTREGA.md`.
- Publicação em produção: o CI precisa passar; a aprovação do job *Production* do Pipeline é sempre da pessoa responsável; o servidor instala o pacote `Pacote on-prem` sozinho em até 5 minutos.
