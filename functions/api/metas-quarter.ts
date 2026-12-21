import { excluirMetaQuarter, listarMetasQuarter, salvarMetaQuarter } from '../_lib/metasQuarter.ts'
import { comCorpo, rota } from '../_lib/rota.ts'

export const onRequest = rota({
  GET: ({ sql }) => listarMetasQuarter(sql),
  PUT: ({ sql, email, corpo }) => comCorpo(corpo, (j) => salvarMetaQuarter(sql, email, j)),
  DELETE: ({ sql, email, request }) => excluirMetaQuarter(sql, email, request.url),
})
