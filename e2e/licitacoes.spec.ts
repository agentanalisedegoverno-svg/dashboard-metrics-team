import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const em = (dias: number) => iso(new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + dias))

const base = { versao: 1, orgao: 'Órgão', descritivo: 'Link dedicado', torre: 'ITS', uf: 'DF', uasg: '1', processo: '1/2026', site: null, analista: 'Marcia', pendencias: [] }
const rows = [
  { ...base, id: 1, codigo: '2026-0001', status: 'Go', orgao: 'Prefeitura de Hoje', data_pregao_dt: em(0), hora_pregao: '09:30:00' },
  { ...base, id: 2, codigo: '2026-0002', status: 'Prospect', orgao: 'Câmara de Amanhã', data_pregao_dt: em(1), processo: '' },
  { ...base, id: 3, codigo: '2026-0003', status: 'Go', orgao: 'Tribunal da Semana', data_pregao_dt: em(4), site: 'https://pncp.gov.br/app/editais/1/2026/1' },
  { ...base, id: 10, codigo: '2026-0010', status: 'Go', orgao: 'Prefeitura do Portal', data_pregao_dt: em(30), site: 'Comprasnet (Gov.br)' },
  { ...base, id: 4, codigo: '2026-0004', status: 'Prospect', orgao: 'Autarquia Distante', data_pregao_dt: em(30) },
  { ...base, id: 5, codigo: '2026-0005', status: 'Go', orgao: 'Fundação Esquecida', data_pregao_dt: em(-3) },
  { ...base, id: 6, codigo: '2026-0006', status: 'Prospect', orgao: 'Instituto Sem Data', data_pregao_dt: null },
  { ...base, id: 7, codigo: '2026-0007', status: 'On going', orgao: 'Contrato Rodando', data_pregao_dt: em(-200) },
  { ...base, id: 8, codigo: '2026-0008', status: 'Suspended', orgao: 'Contrato Suspenso', data_pregao_dt: em(-100) },
  { ...base, id: 9, codigo: '2026-0009', status: 'Win', orgao: 'Já Ganho (fora do painel)', data_pregao_dt: em(-10) },
]

async function abrir(page: Page, pncpItens: unknown[] = []) {
  const chamadas: string[] = []
  await page.route('**/api/me', (r) => r.fulfill({ json: { email: 'a@b.com', nome: 'Ana', admin: false, preVendas: false, somenteLeitura: false, perfil: 'editor' } }))
  await page.route('**/api/opcoes', (r) => r.fulfill({ json: { listas: { status: [], torre: [], uf: [], motivo_no_go: [], linha_servico: [], unidade_fornecimento: [] }, preVendas: [], linhasTorre: {} } }))
  await page.route('**/api/oportunidades**', (r) => r.fulfill({ json: { rows } }))
  const hoje = new Date()
  await page.route('**/api/metas-quarter', (r) => r.fulfill({ json: { metas: [{ ano: hoje.getFullYear(), trimestre: Math.floor(hoje.getMonth() / 3) + 1, titulo: 'Meta comercial', valor_meta: 1000000, qtd_meta: 5, observacao: '', atualizado_por: 'admin@b.com', atualizado_em: hoje.toISOString() }] } }))
  await page.route('**/pncp/consulta/**', (r) => {
    chamadas.push(new URL(r.request().url()).search)
    return r.fulfill({ json: { data: pncpItens, totalPaginas: 1 } })
  })
  await page.route('**/comprasgov/**', (r) => { chamadas.push('comprasgov'); return r.fulfill({ json: { resultado: [] } }) })
  await page.route('**/conlicitacao', (r) => { chamadas.push('conlicitacao'); return r.fulfill({ json: { resultado: [] } }) })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Monitoramento das oportunidades' }).click()
  await expect(page.getByRole('heading', { name: 'Monitoramento das oportunidades' })).toBeVisible()
  return { chamadas }
}

test('painel por urgência: hoje, amanhã, semana, atrasado e sem data, com a próxima ação', async ({ page }) => {
  const { chamadas } = await abrir(page)
  await expect(page.getByRole('button', { name: /^Hoje/ })).toBeVisible()
  const cartao = (orgao: string) => page.locator('article').filter({ hasText: orgao })

  await expect(cartao('Prefeitura de Hoje')).toContainText('Pregão hoje às 09:30')
  await expect(cartao('Prefeitura de Hoje')).toContainText('Próxima ação')
  const d = new Date()
  await expect(cartao('Prefeitura de Hoje')).toContainText(`${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`) // data pura não pode voltar um dia
  await expect(cartao('Câmara de Amanhã')).toContainText('Pregão amanhã')
  await expect(cartao('Câmara de Amanhã')).toContainText('Sem nº do processo') // o que falta no cadastro
  await expect(cartao('Tribunal da Semana')).toContainText('Pregão em 4 dias')
  await expect(cartao('Autarquia Distante')).toContainText('Pregão em 30 dias')
  // site (portal) em cada cartão; sem site cadastrado diz isso
  await expect(cartao('Prefeitura do Portal')).toContainText('Site: Comprasnet (Gov.br)')
  await expect(cartao('Tribunal da Semana')).toContainText('Site: pncp.gov.br')
  await expect(cartao('Autarquia Distante')).toContainText('Site: não informado')
  // alerta de prazo: pregão hoje/amanhã e até 5 dias úteis ficam em vermelho ou amarelo; 30 dias, sem cor
  await expect(cartao('Prefeitura de Hoje')).toHaveClass(/border-l-st-critical/)
  await expect(cartao('Câmara de Amanhã')).toHaveClass(/border-l-st-critical/)
  await expect(cartao('Tribunal da Semana')).toHaveClass(/border-l-st-(critical|warn)/) // 4 dias corridos = no máximo 4 dias úteis
  await expect(cartao('Autarquia Distante')).not.toHaveClass(/border-l-st-/)
  await expect(cartao('Fundação Esquecida')).toContainText('Pregão foi há 3 dias e o status segue Go')
  await expect(cartao('Instituto Sem Data')).toContainText('Sem data de pregão')
  // contratos e outros status não entram na visão de certames
  await expect(page.locator('article').filter({ hasText: 'Contrato Rodando' })).toHaveCount(0)
  await expect(page.locator('article').filter({ hasText: 'Já Ganho' })).toHaveCount(0)
  // ordem das faixas: atrasado, hoje, amanhã, 7 dias, adiante, sem data
  const titulos = await page.getByRole('heading', { level: 2 }).allInnerTexts()
  expect(titulos.map((t) => t.replace(/\s*\(\d+\)$/, ''))).toEqual(['Pregão já passou', 'Hoje', 'Amanhã', 'Próximos 7 dias', 'Mais adiante', 'Sem data de pregão'])
  // abrir a tela não dispara nenhuma consulta às fontes externas
  expect(chamadas).toEqual([])
})

test('meta do quarter: todos veem o realizado x meta; so administrador ve o botao de cadastrar', async ({ page }) => {
  await abrir(page)
  const meta = page.getByRole('region', { name: 'Meta do quarter' })
  await expect(meta).toContainText('Meta comercial')
  await expect(meta.getByRole('progressbar', { name: /Valor/ })).toBeVisible()
  await expect(meta.getByRole('progressbar', { name: /Quantidade/ })).toBeVisible()
  await expect(meta.getByRole('button', { name: /Editar meta|Cadastrar meta/ })).toHaveCount(0) // a pessoa do teste nao e administradora
})

test('placar por faixa: mostra a contagem, filtra ao clicar e volta ao clicar de novo', async ({ page }) => {
  await abrir(page)
  const placar = page.getByRole('group', { name: /Placar por urgência/ })
  const faixa = (nome: RegExp) => placar.getByRole('button', { name: nome })
  await expect(faixa(/^Hoje/)).toContainText('1')
  await expect(faixa(/^Amanhã/)).toContainText('1')
  await expect(faixa(/^Pregão já passou/)).toContainText('1')
  await expect(faixa(/^Precisam de ação/)).toContainText('6') // 5 certames (atrasado, hoje, amanhã sem processo, semana em até 5 dias úteis, sem data) + o contrato suspenso
  await expect(page.locator('article')).toHaveCount(7)
  await faixa(/^Amanhã/).click()
  await expect(faixa(/^Amanhã/)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('article')).toHaveCount(1)
  await expect(page.locator('article')).toContainText('Câmara de Amanhã')
  await faixa(/^Amanhã/).click()
  await expect(page.locator('article')).toHaveCount(7)
  await faixa(/^Precisam de ação/).click()
  await expect(page.locator('article')).toHaveCount(5)
  await expect(page.getByText(/Atualizado às \d{2}:\d{2}/)).toBeVisible()
})

test('contratos em andamento ficam em outra visão, sem alerta de pregão; filtro "só o que precisa de ação" e busca', async ({ page }) => {
  await abrir(page)
  await page.getByRole('button', { name: /^Contratos/ }).click()
  await expect(page.locator('article')).toHaveCount(2)
  await expect(page.locator('article').filter({ hasText: 'Contrato Rodando' })).toContainText('Em andamento')
  await expect(page.locator('article').filter({ hasText: 'Contrato Suspenso' })).toContainText('Confirme com o órgão se há data de retomada')
  await page.getByLabel('Só o que precisa de ação').check()
  await expect(page.locator('article')).toHaveCount(1)
  await page.getByLabel('Só o que precisa de ação').uncheck()
  await page.getByLabel('Buscar nas licitações').fill('rodando')
  await expect(page.locator('article')).toHaveCount(1)
})

test('"Procurar edital no PNCP" é sob demanda: pregão eletrônico (6), 50 por página, e mostra o candidato', async ({ page }) => {
  const item = { numeroControlePNCP: '12345678000199-1-000123/2026', processo: '1/2026', objetoCompra: 'Link dedicado de internet', orgaoEntidade: { razaoSocial: 'Prefeitura de Hoje' }, unidadeOrgao: { nomeUnidade: 'Sede', codigoUnidade: '1' }, dataEncerramentoProposta: em(2) + 'T10:00:00' }
  const { chamadas } = await abrir(page, [item])
  expect(chamadas).toEqual([])
  const cartao = page.locator('article').filter({ hasText: 'Prefeitura de Hoje' })
  await cartao.getByRole('button', { name: 'Procurar edital no PNCP' }).click()
  await expect(cartao.getByText('Processo exato')).toBeVisible()
  await expect(cartao.getByRole('link', { name: /Ver no PNCP/ })).toHaveAttribute('href', 'https://pncp.gov.br/app/editais/12345678000199/2026/000123')
  expect(chamadas).toHaveLength(1) // as outras oportunidades do DF reaproveitam a mesma consulta
  expect(chamadas[0]).toContain('codigoModalidadeContratacao=6')
  expect(chamadas[0]).toContain('tamanhoPagina=50')
  expect(chamadas[0]).toContain('uf=DF')
})

test('as fontes públicas só são consultadas quando o bloco é aberto', async ({ page }) => {
  const { chamadas } = await abrir(page)
  expect(chamadas).toEqual([])
  await page.getByText('Fontes públicas (diagnóstico)').click()
  await expect(page.getByText('Compras.gov.br · últimos 45 dias')).toBeVisible()
  await expect.poll(() => chamadas.includes('conlicitacao')).toBe(true)
})

test('"Abrir cadastro" de um certame com pregão marcado mostra antes o checklist; Cancelar não abre, Abrir cadastro abre o formulário', async ({ page }) => {
  await abrir(page)
  const semana = page.locator('article').filter({ hasText: 'Tribunal da Semana' })
  await expect(semana.getByRole('link', { name: /Abrir site/ })).toHaveAttribute('href', 'https://pncp.gov.br/app/editais/1/2026/1') // o link só aparece se o site for https
  await expect(page.locator('article').filter({ hasText: 'Prefeitura de Hoje' }).getByRole('link', { name: /Abrir site/ })).toHaveCount(0)

  await semana.getByRole('button', { name: 'Abrir cadastro' }).click()
  const popup = page.getByRole('dialog', { name: /Antes de abrir 2026-0003/ })
  await expect(popup).toBeVisible()
  await expect(popup).toContainText('Site: pncp.gov.br')
  await expect(popup.getByRole('checkbox')).toHaveCount(5)
  await expect(popup).toContainText('Já conferiu o cadastro/credenciamento no portal')
  await expect(popup).toContainText('Já encaminhou as informações da oportunidade para a operação?')
  await expect(popup).toContainText('Já deu visibilidade da oportunidade para a operação')
  await expect(popup).toContainText('atestado técnico')
  await expect(popup).toContainText('5 itens sem marcar')
  await popup.getByRole('checkbox').first().click()
  await expect(popup).toContainText('4 itens sem marcar')
  const r = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])

  await popup.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0) // cancelar não abre o cadastro

  await semana.getByRole('button', { name: 'Abrir cadastro' }).click()
  await page.getByRole('dialog', { name: /Antes de abrir/ }).getByRole('button', { name: 'Abrir cadastro' }).click()
  await expect(page.getByRole('dialog', { name: /Antes de abrir/ })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible() // agora é o formulário da oportunidade
})

test('certame com pregão já passado e sem data abrem o cadastro direto, sem o checklist', async ({ page }) => {
  await abrir(page)
  await page.locator('article').filter({ hasText: 'Fundação Esquecida' }).getByRole('button', { name: 'Abrir cadastro' }).click()
  await expect(page.getByRole('dialog', { name: /Antes de abrir/ })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('aba Oportunidades: abrir uma linha de certame com pregão marcado também passa pelo checklist; pregão passado e "Nova oportunidade" abrem direto', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { email: 'a@b.com', nome: 'Ana', admin: false, preVendas: false, somenteLeitura: false, perfil: 'editor' } }))
  await page.route('**/api/opcoes', (r) => r.fulfill({ json: { listas: { status: [], torre: [], uf: [], motivo_no_go: [], linha_servico: [], unidade_fornecimento: [] }, preVendas: [], linhasTorre: {} } }))
  await page.route('**/api/oportunidades**', (r) => r.fulfill({ json: { rows } }))
  await page.goto('/')
  await page.getByRole('tab', { name: 'Oportunidades', exact: true }).click()
  await expect(page.getByLabel('Buscar oportunidades')).toBeVisible()

  await page.getByText('Tribunal da Semana').first().click()
  const popup = page.getByRole('dialog', { name: /Antes de abrir 2026-0003/ })
  await expect(popup).toBeVisible()
  await expect(popup.getByRole('checkbox')).toHaveCount(5)
  await popup.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0) // cancelar não abre o cadastro

  await page.getByText('Tribunal da Semana').first().click()
  await page.getByRole('dialog', { name: /Antes de abrir/ }).getByRole('button', { name: 'Abrir cadastro' }).click()
  await expect(page.getByRole('dialog', { name: /Antes de abrir/ })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible() // o formulário da oportunidade
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByText('Fundação Esquecida').first().click() // pregão já passado: direto
  await expect(page.getByRole('dialog', { name: /Antes de abrir/ })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: 'Nova oportunidade' }).click() // cadastro novo nunca passa pelo checklist
  await expect(page.getByRole('dialog', { name: /Antes de abrir/ })).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('acessibilidade do painel', async ({ page }) => {
  await abrir(page)
  const r = await new AxeBuilder({ page }).include('section[aria-label="Monitoramento das oportunidades"]').analyze()
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([])
})
