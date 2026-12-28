import { useState } from 'react'
import { cn } from '@/lib/utils'
import { ChavesApi } from './ApiAdmin'
import { Codigo, Titulo } from './ApiDocs'

/** Administração → IA (MCP): conectar assistentes de inteligência artificial ao Radar (somente leitura). Separado da API, que serve para integrar sistemas. */
export function McpAdmin() {
  const [aba, setAba] = useState<'chaves' | 'conectar'>('chaves')
  return (
    <div>
      <div role="tablist" aria-label="IA (MCP)" className="mb-4 flex gap-1 border-b border-line">
        {(
          [
            ['chaves', 'Chaves'],
            ['conectar', 'Como conectar'],
          ] as const
        ).map(([id, rotulo]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={aba === id}
            onClick={() => setAba(id)}
            className={cn(
              '-mb-px cursor-pointer border-b-2 px-3 py-2 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-gold',
              aba === id ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink',
            )}
          >
            {rotulo}
          </button>
        ))}
      </div>
      {aba === 'chaves' ? <ChavesApi modo="mcp" /> : <ConectarIA />}
    </div>
  )
}

const CHAVE = 'rdr_SUA_CHAVE_DE_LEITURA'

function Cartao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2 rounded-[10px] border border-line bg-surface p-4" aria-label={titulo}>
      <Titulo>{titulo}</Titulo>
      {children}
    </section>
  )
}

function ConectarIA() {
  const origem = window.location.origin
  const url = `${origem}/api/externo/mcp`
  const claudeCode = `claude mcp add --scope user --transport http radar-prevendas ${url} \\\n  --header "Authorization: Bearer ${CHAVE}"`
  const cursor = JSON.stringify({ mcpServers: { 'radar-prevendas': { url, headers: { Authorization: `Bearer ${CHAVE}` } } } }, null, 2)
  const vscode = JSON.stringify({ servers: { 'radar-prevendas': { type: 'http', url, headers: { Authorization: `Bearer ${CHAVE}` } } } }, null, 2)
  const gemini = JSON.stringify({ mcpServers: { 'radar-prevendas': { httpUrl: url, headers: { Authorization: `Bearer ${CHAVE}` } } } }, null, 2)
  const desktop = JSON.stringify({ mcpServers: { 'radar-prevendas': { command: 'npx', args: ['-y', 'mcp-remote', url, '--allow-http', '--header', 'Authorization:${RADAR_AUTH}'], env: { RADAR_AUTH: `Bearer ${CHAVE}` } } } }, null, 2)
  const teste = `$h = @{ Authorization = "Bearer ${CHAVE}"; Accept = "application/json, text/event-stream" }\nInvoke-WebRequest -UseBasicParsing -Method Post -Uri "${url}" -Headers $h -ContentType "application/json" -Body '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' | Select-Object -ExpandProperty Content`

  return (
    <div className="space-y-4">
      <p className="max-w-[80ch] text-[13px] text-ink-soft">
        <strong>MCP</strong> é o jeito padrão de uma inteligência artificial consultar o Radar em linguagem natural (diferente da <strong>API</strong>, que liga sistemas entre si). Aqui o acesso é <strong>somente leitura</strong>. Vale para qualquer IA que aceite MCP; o que
        muda é <em>onde a IA roda</em>.
      </p>

      <Cartao titulo="Passo 1 · Crie uma chave">
        <p className="text-[13px] text-ink-soft">
          Na aba <strong>Chaves</strong>, crie uma chave (ex.: <code>mcp-maria</code>) e escolha o perfil: <strong>Diretoria</strong> (só o resumo executivo, sem oportunidades individuais; é o recomendado) ou <strong>Leitura completa</strong>. Ela aparece uma única vez. Guarde-a só na
          configuração da ferramenta: <strong>nunca a cole numa conversa</strong>.
        </p>
      </Cartao>

      <Cartao titulo="Endereço do servidor MCP">
        <Codigo texto={url} rotulo="endereço do MCP" />
        <p className="text-xs text-muted">Conexão: HTTP (Streamable HTTP), cabeçalho <code>Authorization: Bearer &lt;chave&gt;</code>. Sem login por navegador.</p>
      </Cartao>

      <Cartao titulo="Passo 2 · IA que roda na sua máquina (conecta direto, na rede interna ou VPN)">
        <p className="text-xs text-muted">Troque <code>{CHAVE}</code> pela sua chave, direto no arquivo da ferramenta.</p>
        <div>
          <Titulo>Claude Code (um comando)</Titulo>
          <Codigo texto={claudeCode} rotulo="comando do Claude Code" />
        </div>
        <div>
          <Titulo>Cursor · arquivo .cursor/mcp.json</Titulo>
          <Codigo texto={cursor} rotulo="configuração do Cursor" />
        </div>
        <div>
          <Titulo>VS Code (Copilot) · arquivo .vscode/mcp.json</Titulo>
          <Codigo texto={vscode} rotulo="configuração do VS Code" />
        </div>
        <div>
          <Titulo>Gemini CLI · arquivo ~/.gemini/settings.json</Titulo>
          <Codigo texto={gemini} rotulo="configuração do Gemini CLI" />
        </div>
        <div>
          <Titulo>Claude Desktop · claude_desktop_config.json (usa a ponte mcp-remote; precisa de Node.js)</Titulo>
          <Codigo texto={desktop} rotulo="configuração do Claude Desktop" />
        </div>
        <p className="text-xs text-muted">Os nomes dos campos variam entre versões das ferramentas; se uma não aceitar, procure por “servidor MCP remoto / HTTP” na documentação dela e use o endereço e o cabeçalho acima.</p>
      </Cartao>

      <Cartao titulo="IA que roda na nuvem do fornecedor (ChatGPT, Gemini e Claude no navegador, Manus)">
        <p className="text-[13px] text-ink-soft">
          Essas IAs chamam o servidor MCP <strong>a partir dos servidores do fornecedor</strong>, não do seu computador. O endereço do Radar é interno, então elas <strong>não o alcançam, mesmo com você na VPN</strong>. Para liberá-las seria preciso um endereço público com HTTPS e
          autenticação própria; isso ainda não existe e depende de decisão de segurança da empresa.
        </p>
      </Cartao>

      <Cartao titulo="Passo 3 · Teste a conexão (PowerShell)">
        <Codigo texto={teste} rotulo="teste de conexão" />
        <p className="text-xs text-muted">Resposta esperada: código 200 e as 4 ferramentas (<code>listar_oportunidades</code>, <code>ver_oportunidade</code>, <code>listar_campos</code>, <code>resumo_executivo</code>). 401 = chave errada ou revogada; 403 = a chave não é de leitura; sem resposta = fora da rede/VPN.</p>
      </Cartao>

      <Cartao titulo="Depois de conectar, pergunte">
        <ul className="list-disc space-y-0.5 pl-5 text-[12.5px] text-ink-soft">
          <li>“Qual o resumo executivo de 2026? Quais certificações mais barraram oportunidades?”</li>
          <li>“Quais concorrentes mais venceram e com que desconto médio?”</li>
          <li>“Liste as oportunidades Go da torre ITS com pregão nos próximos 30 dias.”</li>
        </ul>
        <p className="text-xs text-muted">Mais exemplos para a diretoria e solução de problemas: <code>docs/MCP-REMOTO.md</code>. O acesso interno é por <code>http</code> (HTTPS interno está no roadmap, N41): use a chave só dentro da rede e revogue-a se suspeitar de vazamento.</p>
      </Cartao>
    </div>
  )
}