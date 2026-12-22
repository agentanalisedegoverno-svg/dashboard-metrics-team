-- Simulação da MC × arrematante: preenche o legado com a mesma fórmula que o formulário passou a usar.
--   líquido = valor_vencedor × (1 − impostos)
--   margem  = (líquido − custo_total_ctc) ÷ líquido      (fração; arredondada a 4 casas, como a coluna)
-- Só toca linhas em que o campo está VAZIO e existem valor vencedor, impostos e custo total; nunca sobrescreve valor já preenchido.
-- Fora da faixa aceita (−100% a 100%) ou com líquido zero, a linha fica como está. Aditiva e idempotente (rodar de novo não muda nada).
-- O gatilho de auditoria registra cada alteração no histórico, atribuída a "migracao-033". Não altera `versao`.
DO $$
BEGIN
  PERFORM set_config('app.usuario', 'migracao-033', true);
  UPDATE oportunidades SET simulacao_mc_arrematante = round(
      ((valor_vencedor * (1 - impostos)) - custo_total_ctc) / nullif(valor_vencedor * (1 - impostos), 0), 4)
  WHERE simulacao_mc_arrematante IS NULL
    AND valor_vencedor > 0
    AND impostos IS NOT NULL AND impostos >= 0 AND impostos < 1
    AND custo_total_ctc IS NOT NULL AND custo_total_ctc >= 0
    AND round(((valor_vencedor * (1 - impostos)) - custo_total_ctc) / nullif(valor_vencedor * (1 - impostos), 0), 4) BETWEEN -1 AND 1;
END $$;;
