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
- Publicação em produção: o CI precisa passar; o **merge do PR e a aprovação do deploy no ambiente `onprem`** são sempre da pessoa responsável; o servidor instala o pacote `Pacote on-prem` sozinho em até 5 minutos depois da aprovação.

## Padrões de engenharia para código gerado por IA

O código que o assistente escreve segue o mesmo padrão exigido de qualquer pessoa. A revisão humana confere estes pontos; o CI e os testes comprovam.

- **Arquitetura:** respeitar as camadas existentes (regra de negócio em `src/domain/` e funções do banco; rotas finas em `functions/api/`; telas em `src/features/`). Uma regra de negócio mora em **um** lugar e é reaproveitada (ex.: `src/domain/executivo.ts` serve a tela e o MCP). Não duplicar lógica nem criar camada nova sem necessidade.
- **Simplicidade e sustentação:** a menor mudança que resolve; nomes claros em português do domínio; comentário só para o **porquê** não óbvio; sem código morto, sem dependência nova sem justificar (e sem baixar pacote sem autorização).
- **Segurança por padrão:** validar toda entrada na borda (zod/regex), parâmetros vinculados em SQL (nunca concatenar), menor privilégio (papéis `radar_leitor`/`radar_app`), resposta de erro genérica (sem vazar detalhe interno), nenhum segredo em código, log ou resposta. Mudança que **amplia** o que é exposto (rota, escopo de chave, dado) precisa de revisão explícita e de teste do caso negado.
- **Banco:** migração aditiva, idempotente, com teste em `db/testes/`; funções `SECURITY DEFINER` com `search_path` fixo e `REVOKE` de `PUBLIC`.
- **Testes:** todo comportamento novo tem teste, **inclusive o caminho recusado** (403, entrada inválida, falha do banco). Corrigiu um defeito? Teste que o reproduz antes da correção.
- **Escalabilidade e desempenho:** paginação e limites em toda listagem, índices para filtros novos, agregação no banco quando o volume crescer, orçamento de bundle respeitado.
- **Acessibilidade e interface:** rótulos, foco visível, contraste e navegação por teclado (o E2E roda verificação de acessibilidade).
- **Compatibilidade e reversão:** o código novo funciona com o banco antigo durante o deploy (migração e código andam em passos independentes); toda mudança tem caminho de reversão descrito no PR.
- **Rastreabilidade:** PR pequeno e com um só assunto, mensagem de commit explicando o porquê, documentação e roadmap no mesmo PR.