// Teste de fumaça do MCP do Radar. A chave é lida da variável de ambiente CHAVE_RADAR e NUNCA é impressa.
// Uso (PowerShell):  $env:CHAVE_RADAR = '<chave rdr_...>'; node scripts/teste-mcp.mjs [ano]
// Variável opcional: RADAR_URL (padrão http://10.10.101.172; para o caminho público use a URL do Worker).
const base = (process.env.RADAR_URL ?? 'http://10.10.101.172').replace(/\/$/, '')
const chave = process.env.CHAVE_RADAR
const ano = process.argv[2] ? Number(process.argv[2]) : undefined
if (!chave || !/^rdr_[A-Za-z0-9_-]{20,80}$/.test(chave)) {
  console.error('Defina CHAVE_RADAR com a chave rdr_... (veja as instruções). A chave não foi impressa.')
  process.exit(2)
}

let id = 0
async function rpc(method, params = {}) {
  const res = await fetch(`${base}/api/externo/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${chave}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
    signal: AbortSignal.timeout(30_000),
  })
  const texto = await res.text()
  let json = null
  try { json = JSON.parse(texto) } catch { /* resposta não é JSON */ }
  return { status: res.status, json, texto: texto.slice(0, 200) }
}

const resultados = []
const passo = (nome, ok, detalhe = '') => {
  resultados.push(ok)
  console.log(`${ok ? '✔' : '✘'} ${nome}${detalhe ? ' — ' + detalhe : ''}`)
}

try {
  const ini = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'teste-mcp', version: '1' } })
  passo('initialize', ini.status === 200 && ini.json?.result?.serverInfo?.name === 'radar-prevendas', `HTTP ${ini.status}`)
  if (ini.status === 401) { console.error('Chave recusada (401): ausente, errada ou revogada.'); process.exit(1) }
  if (ini.status === 403) { console.error('Chave sem permissão (403): é de escrita? Use o perfil Diretoria ou Leitura completa.'); process.exit(1) }

  const lista = await rpc('tools/list')
  const nomes = (lista.json?.result?.tools ?? []).map((t) => t.name)
  passo('tools/list', lista.status === 200 && nomes.length > 0, nomes.join(', '))

  if (nomes.includes('resumo_executivo')) {
    const r = await rpc('tools/call', { name: 'resumo_executivo', arguments: ano ? { ano } : {} })
    const corpo = r.json?.result?.content?.[0]?.text
    let resumo = null
    try { resumo = JSON.parse(corpo) } catch { /* ignora */ }
    passo('resumo_executivo', r.status === 200 && !!resumo && !r.json.result.isError, resumo ? `${resumo.recorte.oportunidades} oportunidades (ano ${resumo.recorte.ano}, torre ${resumo.recorte.torre})` : r.texto)
    if (resumo) {
      console.log('\n  Por status:', JSON.stringify(resumo.por_status))
      console.log('  Win rate (disputas encerradas):', resumo.win_rate_sobre_disputas_encerradas ?? 'sem disputas encerradas', '%')
      const motivos = resumo.no_go_por_motivo ?? []
      console.log(`  No Go: ${motivos.reduce((s, m) => s + m.count, 0)} oportunidades em ${motivos.length} motivos`)
      for (const m of motivos.slice(0, 5)) console.log(`    - ${m.label}: ${m.count} (R$ ${Math.round(m.valor).toLocaleString('pt-BR')})`)
      const cert = resumo.no_go_por_certificacao
      console.log(`  Certificação: ${cert?.total_unico?.count ?? 0} No Go, R$ ${Math.round(cert?.total_unico?.valor ?? 0).toLocaleString('pt-BR')} barrados`)
      console.log(`  Concorrentes que venceram: ${(resumo.concorrentes_que_venceram ?? []).length}; lacunas de dados: ${(resumo.lacunas_de_dados ?? []).length}\n`)
    }
  } else {
    passo('resumo_executivo disponível', false, 'a ferramenta não apareceu na lista')
  }

  // Perfil diretoria: as demais ferramentas NÃO podem existir. Leitura completa: precisam existir.
  const completa = nomes.includes('listar_oportunidades')
  const perfil = completa ? 'Leitura completa' : 'Diretoria'
  passo(`perfil da chave detectado: ${perfil}`, completa ? nomes.length === 4 : nomes.length === 1 && nomes[0] === 'resumo_executivo')
  if (!completa) {
    const barrada = await rpc('tools/call', { name: 'listar_oportunidades', arguments: {} })
    passo('perfil Diretoria não lista oportunidades', !!barrada.json?.error, barrada.json?.error?.message ?? barrada.texto)
  } else {
    const campos = await rpc('tools/call', { name: 'listar_campos', arguments: {} })
    passo('listar_campos', campos.status === 200 && !campos.json?.result?.isError)
  }
} catch (e) {
  console.error('\nFalha de conexão:', e?.cause?.code ?? e?.message ?? e, '\nVocê está na rede da empresa ou na VPN?')
  process.exit(1)
}

const falhas = resultados.filter((x) => !x).length
console.log(falhas ? `\nRESULTADO: ${falhas} verificação(ões) falharam.` : '\nRESULTADO: o MCP está funcionando.')
process.exit(falhas ? 1 : 0)
