import { rotaExterna } from '../../_lib/apiExterna.ts'
import { send } from '../../_lib/http.ts'
import { resumoExecutivo } from '../../_lib/resumoExecutivo.ts'

/**
 * GET /api/externo/resumo-executivo: os mesmos agregados da aba Executiva e da ferramenta `resumo_executivo` do MCP
 * (barreiras de habilitação por motivo e por certificação, concorrentes, lacunas de dados). Só leitura (chave de escopo `leitura` ou do perfil diretoria, `executivo`).
 * Parâmetros opcionais: `ano` (2020 a 2100) e `torre`. Qualquer outro parâmetro é recusado (422), como na API de leitura.
 */
export const onRequest = rotaExterna(
  {
    GET: async ({ leitor, request }) => {
      const url = new URL(request.url)
      const erros: { campo: string; mensagem: string }[] = []
      for (const k of url.searchParams.keys()) if (k !== 'ano' && k !== 'torre') erros.push({ campo: k, mensagem: 'Parâmetro desconhecido' })
      const anoTexto = url.searchParams.get('ano')
      const torre = url.searchParams.get('torre') ?? undefined
      let ano: number | undefined
      if (anoTexto !== null && anoTexto !== '') {
        ano = /^\d{4}$/.test(anoTexto) ? Number(anoTexto) : NaN
        if (!(ano >= 2020 && ano <= 2100)) erros.push({ campo: 'ano', mensagem: 'Informe um ano entre 2020 e 2100' })
      }
      if (torre !== undefined && torre.length > 60) erros.push({ campo: 'torre', mensagem: 'Máximo de 60 caracteres' })
      if (erros.length) return send(422, { error: 'Parâmetros inválidos.', erros })
      return send(200, await resumoExecutivo(leitor!, { ano, torre }))
    },
  },
  { GET: 'consulta' },
)