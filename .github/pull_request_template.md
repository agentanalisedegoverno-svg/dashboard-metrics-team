## O que muda
<!-- Resumo objetivo -->

## Como validar
<!-- Testes que cobrem, o que foi conferido à mão e o que o revisor deve olhar com atenção -->

## Risco e reversão
<!-- Risco (baixo/médio/alto), quem é afetado e como desfazer (reverter o PR, reverter.sh, migração aditiva?) -->

## Checklist
- [ ] `npm run check` e `npm run test:e2e` passam localmente
- [ ] Nenhum dado real (planilha, segredo, `.env`) foi adicionado
- [ ] Mudou regra de negócio? Atualizei o snapshot (`vitest -u`) e expliquei o diff acima
- [ ] Mudou a API/Graph? Documentei variáveis novas no README
- [ ] **Atualizei o `docs/ROADMAP.md`** (entrega na tabela *Entregas*, estado dos itens afetados, itens novos na criticidade certa e a linha "Atualizado em"). O CI falha se a solução mudar sem o roadmap
- [ ] **Mudou um campo da oportunidade?** Atualizei a API externa (`docs/API-EXTERNA.md`, tabela de campos) e avisei quem a usa
