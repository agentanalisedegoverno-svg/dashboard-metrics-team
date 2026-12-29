import { renovarCliente, revogarCliente } from '../../_lib/apiExterna.ts'
import { rota } from '../../_lib/rota.ts'

/**
 * DELETE /api/api-clientes/:id revoga a chave (não apaga o registro: o histórico de quem criou o quê permanece).
 * POST /api/api-clientes/:id renova por mais 48 horas uma chave de IA com validade (limite de 90 dias desde a criação).
 */
export const onRequest = rota({
  DELETE: ({ sql, email, params }) => revogarCliente(sql, email, String(params.id)),
  POST: ({ sql, email, params }) => renovarCliente(sql, email, String(params.id)),
})
