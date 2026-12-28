# Documentação

Atualizado em 28/12/2026. Produção: servidor da empresa (nginx + Node + PostgreSQL local, versão publicada onprem-25, `12bce59`). O que não faz mais parte dessa arquitetura (Cloudflare Pages/Access, Azure, Neon, carga da planilha) foi removido destes documentos; as raras menções que sobraram são avisos de legado.

## Comece por aqui

- [HISTORIA-DA-SOLUCAO.md](HISTORIA-DA-SOLUCAO.md): **a história da solução**, do problema à arquitetura de hoje (leitura recomendada para quem chega agora)
- [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md): **arquitetura atual** (componentes, login local, API externa, entrega, backup, observabilidade, riscos)
- [DIAGRAMAS.md](DIAGRAMAS.md): catálogo de diagramas da solução (SVG em [`diagramas/`](diagramas/))
- [DECISAO-N42-MCP-NA-NUVEM.md](DECISAO-N42-MCP-NA-NUVEM.md): decisão pendente sobre expor o MCP pela internet (opções, recomendação e roteiro de validação)
- [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md): **governança da entrega** (branch, PR, CI, revisão, aprovação do deploy, reversão), estado real dos controles e lacunas
- [ROADMAP.md](ROADMAP.md): backlog por criticidade e entregas. **Regra: toda alteração na solução atualiza o roadmap** (cobrada no CI)

## Operação do servidor

- [ONPREM.md](ONPREM.md): instalação e operação do servidor, modos, painel `/status/`, comandos
- [OPERACAO.md](OPERACAO.md): rotinas (timers), configuração, chaves de API, backup, deploy, solução de problemas, troca de senhas
- [BACKUP.md](BACKUP.md): backup do PostgreSQL local (4 vezes ao dia + Veeam), teste de restauração e recuperação de desastre
- [DIAGNOSTICO.md](DIAGNOSTICO.md): erros 502/503, origem da resposta, código da requisição, log
- [HOMOLOG.md](HOMOLOG.md): ambiente de homologação (Render), só para teste
- [ONPREM-VIRADA.md](ONPREM-VIRADA.md): o que foi feito na virada de 16/12/2026, validação, emergência/reversão e pendências de segurança
- [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md): pendências com a TI (VPN, firewall, IP de saída, Veeam, DNS/certificado)
- [REQUISITOS-INFRA.md](REQUISITOS-INFRA.md): requisitos de infraestrutura (rede, segredos, capacidade, riscos); a Parte E trata do IP de saída para a ConLicitações
- [CONTAS-E-SERVICOS.md](CONTAS-E-SERVICOS.md): contas e serviços em uso, mapa de segredos e centralização

## Integrações e IA (API, MCP)

- [API-EXTERNA.md](API-EXTERNA.md): API para outras aplicações criarem oportunidades (chave `rdr_...`, escopo escrita)
- [MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md): manual da API (URL, chave, exemplos, erros)
- [API-LEITURA.md](API-LEITURA.md): API de leitura (escopos leitura e executivo), para agentes e relatórios
- [MANUAL-MCP.md](MANUAL-MCP.md): manual passo a passo do MCP (chave, teste, Claude Code, claude.ai e ChatGPT)
- [MCP-REMOTO.md](MCP-REMOTO.md): MCP remoto somente leitura (`POST /api/externo/mcp`), caminhos de acesso e perfil Diretoria
- [../mcp/README.md](../mcp/README.md): servidor MCP local somente leitura (agentes de IA consultam as oportunidades)
- [API-COMPRAS-GOV-ENDPOINTS.md](API-COMPRAS-GOV-ENDPOINTS.md): mapa dos endpoints da API Compras.gov.br (Dados Abertos)
- [EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md): e-mail a cada nova oportunidade (SMTP do Gmail)
- [MONITORAMENTO-LICITACOES.md](MONITORAMENTO-LICITACOES.md): monitor de licitações (PNCP); existe, mas está desligado
- [INTEGRACAO-PLANNER.md](INTEGRACAO-PLANNER.md): integração Radar → Planner (**não roda hoje**; regras mantidas para o caso de retomada)

## Produto e regras de negócio

- [ARQUITETURA.md](ARQUITETURA.md): regras de negócio, modelo de dados, privilégios e decisões
- [CADASTRO-OPORTUNIDADES.md](CADASTRO-OPORTUNIDADES.md): especificação do cadastro de oportunidades na aplicação web
- [MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md): criar usuário, perfis e redefinir senha (login local)

## Testes e qualidade

- [TESTES.md](TESTES.md): regressão, carga, desempenho e segurança; como rodar e achados

## Referência

- `api-externa.openapi.json` e `api-leitura.openapi.json`: especificações OpenAPI (geradas; ver API-EXTERNA.md e API-LEITURA.md).
- `api-resumo-executivo.openapi.json`: Action do ChatGPT só com o resumo executivo (escrita à mão, protegida por teste; ver MCP-REMOTO.md).
- `diagramas/`: diagramas SVG gerados por `scripts/gerar-diagramas.mjs` (descritos em DIAGRAMAS.md).
