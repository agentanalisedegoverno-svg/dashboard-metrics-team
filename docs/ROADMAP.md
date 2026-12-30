# Roadmap

> **Atualizado em 30/12/2026.** Produção: servidor da empresa `srv-radar-prevendas` (`http://10.10.101.172`), versão publicada `onprem-26` (ver [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md)). O backlog vigente é a **seção 0**, ordenado por **criticidade** e, dentro de cada nível, por **prioridade**. As seções 1 em diante são histórico e backlog de produto antigo (parte superada pela virada para o servidor da empresa e pela migração Neon → Azure → servidor próprio; os itens afetados estão marcados).

## Regra de governança: o roadmap acompanha a solução

**Toda alteração na solução exige atualizar este roadmap no mesmo commit ou PR.** Isso vale para código da aplicação, banco (migrações), servidor e scripts de implantação, workflows, integrações e infraestrutura. Concretamente:

1. **Entregou algo?** Mova o item para a tabela **Entregas** (data, versão `onprem-N`, o que mudou) e remova-o do backlog ou marque ✅.
2. **Criou trabalho novo, dívida ou risco?** Registre como item `N<número>` na criticidade certa, com quem faz, tamanho e estado.
3. **Mudou o estado de um item?** Atualize a coluna *Estado* com a data (`dd/mm/aaaa`) e o que falta.
4. **Reordene** se a criticidade mudou. A ordem da seção 0 é: 🔴 Crítico → 🟠 Alto → 🟡 Médio → 🟢 Baixo e decisões.
5. Atualize a linha **"Atualizado em"** no topo.

**Como é cobrado:** (a) o CI falha (job *Roadmap atualizado*, `scripts/verificar-roadmap.mjs`) quando um push ou PR altera arquivos da solução sem tocar em `docs/ROADMAP.md` (**a ativação do job no CI aguarda o N38**; enquanto isso a regra vale por revisão); (b) o teste `src/roadmap.test.ts` falha se os itens saírem de ordem de criticidade, se houver número repetido ou item sem estado; (c) o modelo de PR traz o item no checklist. **Exceção rara** (erro de digitação, teste instável, ajuste sem efeito para o usuário): incluir `[sem-roadmap]` na mensagem do commit; o uso fica visível no histórico e deve ser justificado ali.

**Níveis de criticidade**

| Nível | Quando usar | Prazo de referência |
|---|---|---|
| 🔴 Crítico | Risco de segurança ativo, risco de perder dados ou de parar a produção, ou o uso depende disso | dias |
| 🟠 Alto | Reduz risco relevante, destrava uso ou dá visibilidade da operação | até 2 semanas |
| 🟡 Médio | Melhoria de operação, qualidade ou produto | próximo ciclo |
| 🟢 Baixo e decisões | Futuro, opcional ou à espera de decisão da gestão/TI | sem data |

**Quem:** J = João (responsável) · D = desenvolvimento (Claude/João) · TI = infraestrutura · G = gestão · I = quem mantém a outra solução. **Tamanho:** P = horas · M = dias · G = semanas.

## 0. Backlog vigente (por criticidade)

### 🔴 Crítico

| # | Item | Quem | Tam. | Estado |
|---|---|---|---|---|
| N7 | **Azure:** desabilitar e remover a role `radar_replica` (senha literalmente `COLE-A-SENHA`), remover as 2 regras de firewall restantes, guardar o dump final fora do servidor e **decidir o desligamento** da assinatura (o portal mostra crédito R$ 0,00) | J + G | P | 🟡 **22/12/2026:** regra aberta `liberar-cloudflare-github` (0.0.0.0–255.255.255.255) **removida**; restam `FirewallIPAddress_2026-11-17_23-22-16` e `admin-177-92-64-90`; a porta 5432 deixou de responder da internet. **Falta:** `ALTER ROLE radar_replica NOLOGIN;` (depois `DROP OWNED BY`/`DROP ROLE`), as 2 regras, o dump final e a decisão |
| N8 | **Rotacionar segredos que apareceram em capturas de tela/conversa:** `SESSAO_SEGREDO`, senhas dos papéis (`radar_leitor`, `radar_app`, `radar_email`, `radar_expurgo`, `radar_monitor`), senha de app do Gmail e a senha do usuário `prevendas` (procedimento em [OPERACAO.md](OPERACAO.md) / [ONPREM.md](ONPREM.md)) | J + TI | P | ⬜ |
| N37 | **Triar os alertas do Dependabot:** o GitHub avisa 3 vulnerabilidades na branch padrão (1 crítica, 2 altas). A CI (`npm audit --omit=dev`) passa, então podem estar em dependência de desenvolvimento; confirmar, corrigir ou registrar a exceção | D | P | ⬜ **novo (22/12/2026)** |
| N5 | **Backup pós-virada:** confirmar que `radar-backup` gera arquivos (`ls -lt /var/backups/radar`, o timer roda a cada 6 h), que o Veeam das 04:00 leva a pasta e que `credenciais_locais` está no backup | J + TI | P | ⚠️ confirmar (o timer rodou às 09:30 de 22/12; o conteúdo não foi conferido) |
| N17 | **Cópia fora do servidor:** o Veeam leva o disco e a pasta de backups; confirmar o destino e fazer um teste de recuperação ponta a ponta (servidor único, sem alta disponibilidade; registrar RTO/RPO) | TI | M | ⬜ |
| N2 | **Outra solução troca a URL da API** (Worker), mantém a chave, usa `POST` e faz antes uma chamada com `?simular=true`; acompanhar a rodada das 12h (`journalctl -u radar`, oportunidades `api:<aplicação>`, painel `/status/`) ([MANUAL-API-PASSO-A-PASSO.md](MANUAL-API-PASSO-A-PASSO.md)) | I + J | P | ⚠️ confirmar (a rodada de 17/12 já passou; estado não registrado) |
| N1 | **Senhas temporárias** das 5 pessoas ativas (Flávio, Jefferson, Júlio, Maiza, Nicolly) em *Administração → Usuários e perfis → Redefinir* e **aviso** com o endereço e a regra de VPN/rede interna ([MANUAL-USUARIOS-E-SENHAS.md](MANUAL-USUARIOS-E-SENHAS.md)) | J | P | ⚠️ confirmar |

### 🟠 Alto

| # | Item | Quem | Tam. | Estado |
|---|---|---|---|---|
| N10 | **nginx `allow`:** trocar as faixas genéricas pelas **sub-redes reais da VPN/rede** (vale também para `/status/`); mudança de firewall só com aprovação explícita | TI | P | ⬜ precisa das faixas da VPN |
| N11 | **Revogar o que não serve mais:** secrets `DATABASE_URL*`/`SMTP_*` e tokens do GitHub; senha de app antiga; projeto Pages, Hyperdrive e Access antigos na Cloudflare; espelho no Supabase; backup antigo no Drive (guardar o último) | J | P | ⬜ |
| N12 | **Chaves de API:** revogar a chave sandbox do `radar-tic` e a de teste (`teste-api`), **sem tocar na chave da integração externa**, e passar a rotação trimestral (item S3) | J | P | ⬜ |
| N16 | **Teste de restauração do backup local** em banco descartável (mensal) e custódia da `backup.pass` com 2 pessoas | J + TI | P | ⬜ |
| N14 | **Monitor externo** (Zabbix/Uptime Kuma) em `/status/status.json` e `/healthz` com alerta por e-mail/Teams (substitui o item 1 do levantamento de 24/11) | TI + J | P | ⬜ |
| N3 | **Teste real de e-mail** (remetente, link `http://10.10.101.172/...`, conteúdo) com uma oportunidade de teste; depois arquivar | J | P | ⚠️ confirmar |
| N4 | **Validar com um visualizador** (não edita) e conferir edição/histórico com um editor | J | P | ⚠️ confirmar |
| N6 | **Conferir o expurgo:** `EXPURGO_REAL`/`EXPURGO_DIAS` do servidor (apaga arquivadas de verdade) | D + J | P | 🟡 **Decidido em 29/12/2026 pelo João: o expurgo deve apagar de verdade** (retenção padrão de 10 dias). **Falta ligar no servidor** (`EXPURGO_REAL=true` em `/etc/radar/tarefas.env`, exige `sudo`, por ele). Hoje segue em simulação (último registro: 27/12); primeira execução real esperada por volta de 06/01/2027, 03:17. Depois eu confiro o log e fecho o item |
| N18 | **DNS interno e HTTPS** (por exemplo `radar.ctctech.com.br`): endereço amigável, cookie `Secure` e senha criptografada na rede ([ONPREM.md](ONPREM.md) §6.4; [ONPREM-PEDIDO-TI.md](ONPREM-PEDIDO-TI.md)) | TI | M | ⬜ |
| N15 | **Alerta de falha pelo próprio painel:** e-mail quando `estado_geral` ≠ ok por mais de N minutos | D | M | ⬜ |
| N38 | **Ativar a cobrança do roadmap no CI:** o job *Roadmap atualizado* já está escrito (alteração em `.github/workflows/ci.yml`, mais o script `scripts/verificar-roadmap.mjs`), e agora está no `ci.yml` (job `roadmap`, parte do *CI ok*, com `fetch-depth: 0` e `BASE_SHA`/`HEAD_SHA` do PR ou do push) | J + D | P | ✅ **28/12/2026**; script e teste publicados em 26/12 |
| N44 | **Proteger a `main` (governança da entrega, G1):** o conjunto de regras exige pull request, o check **CI / CI ok** (branch atualizada), só *squash merge*, e bloqueia apagar e forçar, sem exceção para administradores. Detalhe em [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md) | D | P | ✅ **aplicado em 27/12/2026** (conjunto de regras *Protect main* ativo na branch padrão, conferido pela API; o `proteger-main.json` guarda a mesma configuração) |
| N45 | **Aprovação humana do deploy on-prem (G3):** o ambiente `onprem` exige revisor e só aceita implantação da `main`, então a release do servidor da empresa só sai com aprovação registrada no GitHub | D | P | ✅ **aplicado em 27/12/2026** (revisor `@Joao19921`, implantação só da `main`, conferido pela API); falta observar o primeiro run parado em *Waiting* e decidir se desmarca o *bypass* de administradores |
| N46 | **Quem revisa e quem aprova (G2/G7):** decidido em 27/12/2026: a pessoa responsável revisa e faz todos os merges (PR + CI + aprovação do deploy, opção C); revisitar com uma segunda pessoa no `CODEOWNERS` ou uma conta separada para o assistente | D + G | P | ✅ decidido (revisitar) |
| N47 | **Empacotamento que confere o CI de verdade (G4) e fim do job *Production* da Cloudflare (G5):** o passo "Conferir o commit" só checa a história da `main`; muda `.github/workflows/*` e exige o escopo `workflow` do token (junto do N38) | J + D | P | 🟡 **G5 feito em 29/12/2026** (jobs *Production* e *Preview* removidos do Pipeline); **G4 pendente** |
| N9 | **Remover a chave SSH `claude-radar-onprem`** de `~prevendas/.ssh/authorized_keys` — **por último**, depois de N7, N8, N10 e N37 | J | P | ⬜ (ao fim do trabalho de segurança) |

### 🟡 Médio

| # | Item | Quem | Tam. | Estado |
|---|---|---|---|---|
| N13 | **Pipeline antigo:** retirar o job *Production* (Cloudflare/Azure) para não criar execução aguardando aprovação a cada push; deixar só CI + Pacote on-prem | D | P | ✅ **29/12/2026** (jobs *Production* e *Preview* removidos; resta a Homolog do Render, informativa) |
| N36 | **Evolução das metas do quarter:** meta por torre ou segmento, comparação com o trimestre anterior, alerta (e-mail ou painel) quando o ritmo ficar abaixo do esperado; confirmar com a diretoria a regra do realizado (Win por Data Pregão) | G + D | M | ⬜ |
| N19 | **Limite de uso global da API externa** (hoje 60/min por IP e por chave, em memória): regra de rate limiting na Cloudflare para o Worker | D + J | M | ⬜ |
| N20 | **Alerta de picos de 401/429** na API externa (juntar ao painel) | D | M | ⬜ |
| N21 | **Redefinição de senha mais fácil:** hoje só o administrador gera senha temporária (em *Administração → Usuários e perfis*); avaliar autoatendimento por e-mail e política de expiração | D | M | ⬜ |
| N25 | **Monitor de licitações (PNCP):** validar com um certame vinculado e ligar `radar-monitor.timer` | D + J | M | ⬜ |
| N23 | **Limpeza do repositório** após o período de segurança: código e configuração só de Cloudflare Pages/Functions, `wrangler.toml`, Hyperdrive, workflows do Azure e do Supabase, referências a Neon; manter o Homolog no Render | D | M | ⬜ |
| N22 | **Regerar os diagramas SVG** D02, D03, D12, D15, D17 e D21 para a hospedagem nova (os Mermaid de [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md) já valem) | D | M | ⬜ |
| N39 | **Certificação exigida editável:** o campo certificacoes_exigidas (migração 034) é derivado do texto do No Go e somente leitura; falta poder corrigi-lo no formulário e na API (muda criar/atualizar/validar_oportunidade, campos.ts e o catálogo da API) | D | M | ⬜ |
| N40 | **Visão executiva, próximos passos:** filtro por período dentro da aba, exportação para PDF da diretoria e ficha de concorrente com histórico por órgão; avaliar GO/No Go por barreira de certificação (investir em CMMI/ISO?) | D + G | M | ⬜ |
| N41 | **HTTPS interno para a chave do MCP/API de leitura:** hoje a chave 
dr_... trafega em http na rede interna e o cliente local (mcp/) recusa http; depende do N18 (DNS e HTTPS) | TI + D | M | ⬜ |
| N42 | **MCP para IAs na nuvem (ChatGPT, Gemini e Claude no navegador, Manus):** essas IAs chamam a partir da nuvem do fornecedor e não alcançam o endereço interno, nem com VPN. O **Worker público já repassa `POST /api/externo/mcp`** (conferido em 27/12/2026: 401 sem chave), então o caminho técnico existe. Falta (1) **decidir**, como política de segurança, se o MCP fica acessível pela internet (junto do N28), usando só chave do perfil Diretoria, com limite de uso; e (2) **validar com um cliente real** de cada fornecedor (Claude: cabeçalho fixo `Authorization: Bearer <chave>`; ChatGPT só aceita OAuth ou nenhuma autenticação, então exige o N43) | G + TI + D | G | ⬜ decisão e validação (proposta em [DECISAO-N42-MCP-NA-NUVEM.md](DECISAO-N42-MCP-NA-NUVEM.md))
| N43 | **Fechar o alcance público do MCP e do OAuth (depende do N42):** restringir no Worker o que a internet alcança (hoje repassa qualquer `GET/POST /api/externo/*`; avaliar permitir o MCP só a chaves do perfil Diretoria, com limite de uso e de IP: Anthropic `160.79.104.0/21` e `153.61.216.0/21`) e, para o ChatGPT, um servidor OAuth. O Worker e o token do túnel ficam com o responsável, com aprovação explícita | G + TI + D | M | ⬜ decisão

### 🟢 Baixo e decisões

| # | Item | Quem | Tam. | Estado |
|---|---|---|---|---|
| N24 | **Planner:** decidir entre rodar no servidor (Python + login Microsoft do Planner, conta de serviço) ou manter fora; destrava os itens 3, 4, 10, 11, 13, 19, 20 e 21 do histórico | G + D | G | ⬜ decisão |
| N28 | **Acesso de fora da VPN** (se desejado): só com HTTPS, autenticação forte e decisão de segurança; hoje a única entrada pela internet é o Worker da API | G + TI | G | ⬜ decisão |
| N26 | **Login Microsoft (Entra ID)** como alternativa ao login local, se a TI liberar DNS, https e o registro do aplicativo | TI + D | M | ⬜ opcional |
| N27 | **ConLicitações / IP fixo:** o IP de saída agora é o da empresa; pedir ao fornecedor a autorização se a fonte for usada ([REQUISITOS-INFRA.md](REQUISITOS-INFRA.md) Parte E) | TI + J | P | ⬜ |
| N29 | **Migrar os `<button>` crus restantes para o `Button`** (40 no código, fora a Administração); botões desabilitados com dica (`title`) precisam de um invólucro, porque o `Button` desabilitado não recebe o mouse | D | M | ⬜ |
| N32 | **Componentes de formulário** `Input`, `Select` e `Field` (rótulo, ajuda e erro) em `components/ui/`; hoje cada tela repete as classes | D | M | ⬜ |
| N30 | **Escala tipográfica:** hoje são 14 tamanhos `text-[Npx]` (10 a 34 px; 13 px aparece 79 vezes). Definir tokens (`xs` 11, `sm` 12,5, `base` 13, `lg` 15, `xl` 20) e trocar os arbitrários mais usados | D | M | ⬜ |
| N31 | **Tokens de raio:** 9 variantes sem escala (`lg` 46×, `md` 24×, `[10px]` 22×, `xl`, `[14px]`...). Definir `--radius-sm/md/lg` | D | P | ⬜ |
| N33 | **Extrair o padrão `color-mix`** repetido em `Tag` e `NoteBox` para um componente com o tom (bom, alerta, crítico, info) como parâmetro | D | P | ⬜ |
| N34 | **Tema escuro sem duplicação:** o bloco `@media (prefers-color-scheme: dark)` e o `[data-theme=dark]` repetem os mesmos ~20 tokens em `index.css`; gerar um a partir do outro ou criar teste que compare os dois | D | P | ⬜ |
| N35 | **Documentar os componentes** (Button, Card, Tag, Dialog, KpiCard...) em uma página de catálogo e registrar a decisão do `zoom` em telas 4K/8K; conferir a codificação UTF-8 sem BOM de `index.css` e `Primitives.tsx` | D | M | ⬜ |

### Entregas (mais recentes primeiro)

| Data | Versão | Entrega |
|---|---|---|
| 28/12/2026 | — | **MCP testado no servidor e passo a passo da nuvem:** com chaves temporárias (já revogadas) o perfil Diretoria listou só `resumo_executivo`, devolveu o resumo de 2026 e foi barrado nas oportunidades; o perfil Leitura completa listou e executou as quatro ferramentas; sem chave, 401 também pelo Worker. O [MANUAL-MCP.md](MANUAL-MCP.md) ganhou o passo a passo do claude.ai e do ChatGPT, o roteiro de teste pela internet e a tabela de falhas. **Não testado:** chamada pelo Worker com chave, claude.ai real e ChatGPT real. Causa do 401 no Claude Code: chave `mcp-gestao` revogada |
| 28/12/2026 | — | **MCP pela internet provado e claude.ai detalhado:** o Claude Code conectou ao Worker, sem VPN, com chave real (as quatro ferramentas e o resumo executivo responderam 200). O [MANUAL-MCP.md](MANUAL-MCP.md) passou a indicar a seção **Request headers** do claude.ai (`authorization` = `Bearer <chave>`), segundo a documentação do fornecedor. **Não testado:** o formulário do claude.ai e o ChatGPT (a edição de GPTs estava indisponível). |
| 28/12/2026 | onprem-26 (a publicar) | **Validade das chaves de IA (migração 036):** chaves criadas em Administração → IA (MCP) expiram em 48 horas (depois, 401 como chave revogada). O administrador logado no Radar (rede da empresa ou VPN) renova com **Renovar +48 h**, até 90 dias desde a criação; a rota de renovação fica fora de `/api/externo`, então não passa pelo Worker da internet. Chaves de sistemas e as já existentes não expiram. O perfil diretoria sempre nasce com validade. Testes no banco (`db/testes/api-externa.test.ts`) e na segurança das rotas. **Pendente:** o dono da chave renovar a própria (hoje só o administrador) e aviso de chave perto de vencer. |
| 28/12/2026 | onprem-25 | **Primeiro deploy real com a aprovação do revisor, e segurança de dependências zerada:** o *Pacote on-prem* do commit `12bce59` ficou em *waiting* até a aprovação em *Review deployments* e foi instalado pelo servidor em cerca de 5 segundos (backup pré-deploy, 0 migrações, `/healthz` ok, `onprem-25-12bce59`); o bypass de administradores do ambiente `onprem` foi desligado; o job *Roadmap atualizado* (N38) está ativo no CI; os 4 alertas do Dependabot (1 crítico) foram fechados e o `npm audit` agora cobre também o `mcp/`; entraram o lote de 11 dependências (#213) e o `nodemailer` 11 (#214). Registro completo em [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md). **A testar por pessoas:** login e tela principal, envio de e-mail de nova oportunidade e o MCP com chave Diretoria |
| 28/12/2026 | — | **Auditoria de dependências também no cliente MCP local:** o job *Auditoria de dependências* passa a rodar `npm audit --prefix mcp --omit=dev --audit-level=high`; antes só a raiz era auditada e os alertas do `cross-spawn` (crítico e dois altos) e do `hono` em `mcp/package-lock.json` não reprovavam o CI |
| 28/12/2026 | — | **Nota de decisão do N42:** novo [DECISAO-N42-MCP-NA-NUVEM.md](DECISAO-N42-MCP-NA-NUVEM.md) (fatos verificados, o que sai do servidor com a chave Diretoria, opções A a D, recomendação de piloto de 30 dias só com Diretoria e Worker restrito, roteiro de validação de 8 itens). **A decisão continua pendente** |
| 28/12/2026 | — | **Manual do MCP no repositório:** novo [MANUAL-MCP.md](MANUAL-MCP.md), passo a passo para o administrador (perfis Diretoria × Leitura completa, criar a chave, testar com `scripts/teste-mcp.mjs`, conectar Claude Code, claude.ai e ChatGPT com a Action só do resumo, problemas comuns, segurança e revogação) |
| 28/12/2026 | — | **Cobrança do roadmap ativa no CI (N38):** o job `roadmap` (*Roadmap atualizado*) roda `scripts/verificar-roadmap.mjs` em todo PR e push e entra no *CI ok*; mudança da solução sem tocar em `docs/ROADMAP.md` reprova (exceção: `[sem-roadmap]` no commit) |
| 28/12/2026 | — | **Action do ChatGPT só com o resumo executivo:** novo `docs/api-resumo-executivo.openapi.json` (um único `GET /resumo-executivo` pelo Worker público, em HTTPS), para um GPT personalizado com chave do perfil Diretoria; `src/api-resumo-doc.test.ts` garante que expõe só esse caminho e que servidor, operação e parâmetros batem com a API de leitura. Procedimento em [MCP-REMOTO.md](MCP-REMOTO.md). Não validado com o ChatGPT real nem com chave real; o OAuth (N43) continua sendo o caminho para o conector MCP do ChatGPT |
| 28/12/2026 | — | **Cliente MCP local (`mcp/`) aponta para o Worker:** o endereço padrão era o site antigo da Cloudflare Pages (desligado em 16/12/2026), o que dava "Não foi possível falar com o Radar"; agora é `https://radar-api-externa.agentanalisedegoverno.workers.dev/api/externo` (o Worker repassa a API de leitura: 401 sem chave). O cliente local continua exigindo `https`, então a rede interna usa o MCP remoto |
| 28/12/2026 | — | **Fim do endereço antigo nos scripts de e-mail e de sondagem:** `scripts/enviar-emails.mjs` passa a usar `http://10.10.101.172` quando `APP_URL` não está definida (em produção `APP_URL` já vem do `tarefas.env`); `scripts/teste-seguranca-externa.mjs` deixa de ter endereço padrão (o site da Cloudflare Pages está desligado) e exige a URL ou `RADAR_URL`, saindo com código 2 sem ela. A lógica da sondagem ainda supõe o login do Cloudflare Access e precisa ser revista para o servidor atual |
| 28/12/2026 | — | **Roteiro de teste do MCP:** novo `scripts/teste-mcp.mjs` (initialize, lista de ferramentas, detecção do perfil Diretoria × Leitura completa, `resumo_executivo` e checagem de que Diretoria não lista oportunidades); a chave vem de `CHAVE_RADAR` e nunca é impressa; `RADAR_URL` aponta para a rede interna (padrão) ou para o Worker. Ainda não rodado com chave real: depende de uma chave Diretoria criada em Administração → IA (MCP) |
| 29/12/2026 | — | **Limpeza do sistema antigo (Cloudflare/Azure/Supabase), a pedido do João:** apagados os workflows `backup-banco`, `backup-supabase`, `migrar-banco`, `restore-test`, `verificar-backup` e `testes-nao-funcionais` (todos já desativados no GitHub; N23); removidos do `pipeline.yml` os jobs *Preview* e *Production* da Cloudflare (N13 e G5 do N47: acabou o run que ficava aguardando aprovação a cada merge; o job `ci`, que gera o check obrigatório `CI / CI ok`, e a Homolog do Render ficam); apagados `scripts/teste-seguranca-externa.mjs` (supunha o Cloudflare Access) e `scripts/medir-cpu-painel.mjs` (media o CPU do Workers) e seus atalhos no `package.json`; o endereço padrão de `scripts/teste-api-externa.mjs` e dos links da prévia (`apiExterna.ts`) passou a ser o servidor da empresa e o `user-agent` do `cnpj.ts` deixou de citar o site antigo. Mantidos `enviar-emails.yml`, `planner-integracao.yml`, `expurgo-arquivadas.yml` e `monitoramento-licitacoes.yml` (desativados, mas ainda citados pelo código/testes). Não alterado: o servidor em produção |
| 29/12/2026 | — | **Decisão sobre o expurgo (N6):** o João decidiu que o expurgo das arquivadas deve funcionar de verdade. Conferido no servidor: o timer roda todo dia às 03:17 e o último registro é uma simulação de 27/12. O apagamento depende de `EXPURGO_REAL=true` no `tarefas.env` do servidor, a ser ligado por ele (sem `sudo` para mim). Nada mudou no servidor nesta entrega |
| 30/12/2026 | — | **Diagramas e história regenerados para `onprem-26`:** `docs/DIAGRAMAS.md` passa à v2.1 (migrações 001 a 036, versão `onprem-26-098d770`); D6 e D12 mostram a validade de 48 h das chaves de IA e a renovação pelo administrador, D19 ganha `api_clientes.expira_em`, D3 e D4 trazem a versão e a contagem de migrações novas. Regerados só os 5 SVG com conteúdo novo (D3, D4, D6, D12, D19); os demais não mudaram de texto e foram mantidos. `HISTORIA-DA-SOLUCAO.md` atualizada (versão no ar; job *Production* já removido). Gerador rodado com `mermaid-cli` instalado fora do projeto, porque o cache do `npx` desta máquina estava corrompido |
| 27/12/2026 | onprem-24 | **Governança aplicada, documentação e desenhos atualizados, história da solução:** conjunto de regras da `main` ativo e ambiente `onprem` com revisor obrigatório (N44 e N45, conferidos pela API); perfil diretoria publicado no servidor (`/healthz` = `onprem-24-8979aee`, migração 035 aplicada); documentação limpa do que saiu da arquitetura (Azure, Neon, carga da planilha, registro do deploy), diagramas regerados para a arquitetura atual (incluindo o MCP e a esteira de entrega) e novo [HISTORIA-DA-SOLUCAO.md](HISTORIA-DA-SOLUCAO.md) |
| 27/12/2026 | onprem-24 | **Perfil "diretoria" das chaves (migração 035, escopo `executivo`):** uma chave desse perfil só enxerga o resumo executivo (ferramenta `resumo_executivo` do MCP e `GET /api/externo/resumo-executivo`); as demais ferramentas e a API de leitura respondem "desconhecida"/403. Criada em Administração → IA (MCP) (perfil Diretoria, padrão, ou Leitura completa); é o perfil para IA na nuvem (N42). Testes no banco, na API e no MCP |
| 27/12/2026 | onprem-22 | **Botão Copiar em http e guia de MCP no app:** `copiarTexto` (`src/lib/copiar.ts`) usa o campo temporário + `execCommand('copy')` quando a página não é contexto seguro (o servidor da empresa responde em http), aplicado à chave da API, à documentação e à senha temporária; nova seção **Administração → IA (MCP)**, separada de *API (sistemas)*: chaves só de leitura e guia de conexão por ferramenta (Claude Code, Cursor, VS Code, Gemini CLI, Claude Desktop), com o aviso de que IAs na nuvem do fornecedor (ChatGPT, Gemini e Claude no navegador, Manus) não alcançam o endereço interno; a documentação da API ficou só com REST e Swagger |
| 27/12/2026 | — | **Governança da entrega documentada:** novo [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md) (esteira de PR até a reversão, papéis, estado real dos controles verificado no GitHub e configuração recomendada), `CLAUDE.md` e modelo de PR com *como validar* e *risco e reversão*; lacunas abertas viram N44 a N47 |
| 27/12/2026 | onprem-21 | **Swagger e API do resumo executivo:** página interativa embutida em `/api-docs/index.html` (`swagger-ui-dist`, sem internet), especificações em `/api-docs/leitura.json` e `completa.json` com o servidor da empresa como padrão, e `GET /api/externo/resumo-executivo` |
| 26/12/2026 | onprem-20 | **Visão executiva e MCP:** aba Executiva com *Por que deixamos de disputar* (valor barrado por motivo e por certificação), *Concorrentes* e *Confiança dos números*; migração 034 (certificacoes_exigidas, preenchida por gatilho e no legado); ferramenta 
esumo_executivo no MCP remoto (somente leitura); docs do MCP apontam para o servidor da empresa, com lista de perguntas de exemplo em [MCP-REMOTO.md](MCP-REMOTO.md) |
| 26/12/2026 | — | **Governança do roadmap:** esta seção reordenada por criticidade, regra de atualização obrigatória, script de verificação `scripts/verificar-roadmap.mjs`, teste de estrutura `src/roadmap.test.ts`, item no modelo de PR e `CLAUDE.md`; novos itens N37 (Dependabot) e N38 (ativar o job no CI, pendente de escopo do token) |
| 22/12/2026 | onprem-19 | Migração `033`: **Simulação da MC × arrematante** preenchida no legado onde havia valor vencedor, impostos e custo total (só campos vazios; histórico `migracao-033`) |
| 22/12/2026 | onprem-18 | **Simulação da MC × arrematante calculada no cadastro** (`((vencedor × (1 − impostos)) − custo) ÷ (vencedor × (1 − impostos))`); teste de login Microsoft que falhava por acaso corrigido |
| 22/12/2026 | onprem-17 | **Bloco financeiro do cadastro em sequência** (referência do órgão → nossa proposta → resultado → colocação → motivo), com subtítulos e dicas; seção "Valores e margens" virou "Proposta e margem da CTC" |
| 22/12/2026 | — | **N7 parcial:** regra de firewall aberta do Azure removida (ver N7) |
| 21/12/2026 | onprem-15 e 16 | **Meta do quarter:** clicar na barra abre a lista das oportunidades que compõem o realizado, com total |
| 21/12/2026 | onprem-14 | **Meta do quarter** (migração `032`, `/api/metas-quarter`, bloco no topo do Monitoramento; só administrador cadastra); **Button** com variantes `primary`/`danger`, tamanho `sm` e estado `loading` |
| até 21/12/2026 | onprem-13 | Redefinição de senha dentro de *Administração → Usuários e perfis* |
| 16/12/2026 | — | **Virada para o servidor da empresa:** produção em `srv-radar-prevendas`, modo `producao`, PostgreSQL 17 local com os dados do Azure (1102 oportunidades, chaves de API preservadas), login local por e-mail e senha, API externa pelo Worker + túnel (só GET/POST), e-mails por SMTP do Gmail, backup local a cada 6 h + Veeam, deploy por puxada de Releases, painel aberto `/status/` e `/healthz`; sistema antigo (Cloudflare Pages + Azure) fechado e workflows do Azure desativados. Registro em [ONPREM-VIRADA.md](ONPREM-VIRADA.md) |

**Itens antigos afetados pela virada** (marcados nas seções seguintes): monitor de disponibilidade (virou N14), capacidade do Cloudflare/Hyperdrive, fim do teste do Azure, firewall do banco (virou N7), endpoint de saúde (já existe `/healthz`), permissões por lista nominal no Access (agora o login é por pessoa), domínio próprio (virou N18), Neon pago, rate limiting no WAF (N19) e todos os itens do Planner (N24).

## 1. Onde estamos

| Entrega | Estado |
|---|---|
| Painel de métricas (7 abas) lendo do banco, atrás do Cloudflare Access | ✅ em produção |
| Banco com cadastro: histórico, bloqueio otimista, listas fechadas, usuários | ✅ |
| API de cadastro (CRUD, histórico, arquivar/restaurar, listas, usuários) | ✅ |
| Aba **Oportunidades** (grade virtualizada, formulário, histórico, administração) | ✅ |
| Carga da planilha por **merge** (`sync-db.mjs`) com relatório de qualidade | ✅ → **descontinuada em 27/10/2026** (o banco não é mais alimentado pela planilha) |
| Backup diário criptografado no Google Drive + teste de restauração | ✅ |
| Integração Radar → Planner (exportador, `planner-auto`) **na nuvem**, disparada ao salvar (GitHub Actions, estado cifrado no banco) | ✅ (28/10) |
| E-mails de nova oportunidade e de mudança de status, com todas as informações | ✅ (27/10) |
| Espelho diário do banco no Supabase (segunda redundância) | ✅ (28/10) |
| API externa para outras aplicações criarem oportunidades (chave por aplicação, idempotência, solicitante) | ✅ (28/10); Bypass do Access criado e função validada em produção (sem rastro); modo de simulação (`?simular=true`, sem gravar nada) e documentação interativa em Administração → API; **falta**: teste com chave (`scripts/teste-api-externa.mjs --simular`), chave da aplicação real e regra de *rate limiting* no Cloudflare (a conta não tem domínio próprio, então o WAF não está disponível: o limite foi implementado na função, 60 req/min por IP e por chave e 10 chamadas com chave inválida/min por IP, com `429` e `Retry-After`; a regra do Cloudflare ficou no roadmap de segurança, item S1) |
| Campos novos: sigla (20), descritivo (60), duração do contrato em meses, valores em R$ com máscara | ✅ (27–28/10) |
| Carga automática da planilha (tarefa do Windows, sem IA) + alerta de carga atrasada | ✅ (22/10) → **desativada e removida em 27/10/2026** |
| Trava final: revogar a carga total antiga do `radar_escritor` (migração 002) | ✅ (22/10) |

## Profissionalização da operação (levantamento de 24/11/2026)

O código, os testes, o CI/CD e a segurança do aplicativo estão num bom nível; as lacunas estão na **operação**. Prioridade sugerida:

| # | Item | Tamanho | Quem decide/faz | Estado |
|---|---|---|---|---|
| 1 | **[Superado pela virada, ver §0]** Monitor de disponibilidade com alerta (hoje só se descobre a queda quando alguém reclama) | P | Responsável do projeto ([OPERACAO.md](OPERACAO.md) 4.6-A) | ⬜ |
| 2 | Proteção de branch na `main` (PR + checks obrigatórios) | P | Responsável do projeto ([OPERACAO.md](OPERACAO.md) 4.6-B) | ⬜ |
| 3 | **[Superado pela virada, ver §0]** Capacidade do Cloudflare gratuito: cache (#165, hoje 60 s) feito; **Hyperdrive** ligado em 28/11/2026 (#169, papel `radar_hd`, cache de consultas desligado, com volta para a conexão direta) ([OPERACAO.md](OPERACAO.md) 4.7); se ainda faltar folga, plano pago | P a M | Time + gestão (custo) | 🟡 acompanhar Metrics |
| 4 | **[Superado pela virada, ver §0]** Fim do teste gratuito do Azure (~17/12/2026): decidir plano do banco | M | Gestão + Infra | ⬜ **tem data** |
| 5 | **[Superado pela virada, ver §0]** Firewall do banco aberto à internet (regra `0.0.0.0 – 255.255.255.255`, porque Cloudflare e GitHub Actions não têm IP fixo); mitigar já com senhas aleatórias longas em todos os papéis e apagar as regras de IP avulsas ([OPERACAO.md](OPERACAO.md) 4.8); fechar de verdade com Hyperdrive + Cloudflare Tunnel e IP fixo para o Actions | M | Infra | ⬜ (senha do `radar_hd` já trocada em 28/11/2026) |
| 6 | Custódia da `BACKUP_PASSPHRASE` com 2 pessoas no cofre | P | Responsável + gestão | confirmar |
| 7 | **[Superado pela virada, ver §0]** Endpoint público de saúde (`/api/externo/saude`) para o monitor cobrir também o banco | P | Desenvolvimento | ⬜ |
| 8 | Homolog no Render: **ligada em 29/11/2026** (merge → homolog com 10 oportunidades fictícias em memória, link aberto, sem banco e sem Cloudflare → aprovação do revisor do environment `production` → production; migração de produção só depois da aprovação). Validada de ponta a ponta. Detalhes em [HOMOLOG.md](HOMOLOG.md) | M | Responsável do projeto | ✅ **ligada** |
| 9 | Limpeza: `vercel.json` e `api/pncp/` só servem à pré-visualização na Vercel (confirmar se ainda é usada antes de remover); referências a "Neon" em docs antigos | P | Desenvolvimento | ⬜ confirmar uso da Vercel |
| 10 | **Ligar o expurgo das arquivadas (a cada 10 dias).** Migração `030` aplicada (28/11/2026); papel `radar_expurgo` com login, secret `DATABASE_URL_EXPURGO` e variáveis `EXPURGO_ENABLED` e `EXPURGO_REAL` criados. Simulação conferida e primeira execução real em 29/11/2026 (59 oportunidades apagadas). Detalhes em [OPERACAO.md](OPERACAO.md) 4.9 | P | Responsável do projeto | ✅ **ligado, apagando de verdade** |

## Monitoramento de licitações — evolução incremental

| Etapa | Estado | Escopo / critério de conclusão |
|---|---|---|
| Consulta PNCP na aba Licitações | 🟢 Em produção (02/11) | Proxy de mesma origem com timeout; painel exibe dados encontrados, nível de atenção e próxima ação. Corrigido com respostas reais: modalidade obrigatória (6 = Pregão eletrônico), `dataFinal` = limite de propostas (hoje + 90 dias; com a data de hoje o PNCP devolve 204) e corpo vazio tratado como "sem resultados". Falta validar com um certame vinculado a uma oportunidade real. |
| Ampliar a cobertura de descoberta | 🟡 Próxima prioridade | Revisar paginação e filtros do PNCP para reduzir falsos negativos. Inventário atual: 22 oportunidades ativas em Comprasnet (Gov.br), 11 em Compras.gov.br / PNCP, 4 em Petronect, 2 em Compras SC e 2 em bbmnet; existem registros sem portal identificado. A contagem é por cadastro atual, não prova que cada fonte tenha API pública utilizável. |
| Compras.gov.br — dados abertos | 🟢 Em produção (02/11) | Proxy de mesma origem restrito a endpoints oficiais; formatos legado e Lei 14.133 normalizados sem perder objeto, processo, órgão, UASG e data de encerramento. O bloco "Fontes públicas" cruza os registros com as oportunidades do Radar (processo exato ou UASG + órgão) e mostra "No Radar: <código>" como sugestão. Limite: amostra dos últimos 45 dias, 100 registros por consulta. ConLicitações aparece como "não ativada" até haver credencial no ambiente seguro. |
| Monitor automático (fase 2) | 🟡 Pronto, desligado | Banco (migrações 021 e 026), papel `radar_monitor`, segredo `DATABASE_URL_MONITOR` e workflow `monitoramento-licitacoes.yml` aplicados; execução manual conecta e roda. Nenhuma oportunidade tem link do PNCP no campo Site, então ainda não houve coleta com dado real (`encontrados: 0`). Para ligar: validar com um certame vinculado e só então definir `MONITOR_LICITACOES_ENABLED=true`. |
| Portais estaduais abertos | ⬜ Próxima etapa | Priorizar Compras SC, Compras MS e Seplag/MT. Confirmar endpoints oficiais, parâmetros, limites e termos de uso; manter conectores isolados e somente leitura. |
| Acompanhamento de certames em que participamos | ⬜ Futuro | Evoluir de descoberta para acompanhamento de oportunidades confirmadas: vínculo por identificador oficial, prazos/sessões, mudanças publicadas, resultado/andamento e links oficiais. Definir o fluxo operacional com o time antes de persistir qualquer dado novo. |
| Diligências e esclarecimentos dos certames | ⬜ Futuro (mantido no roadmap em 12/11) | Mostrar na aba Monitoramento das oportunidades as diligências, esclarecimentos, erratas e adendos das oportunidades ativas. **Verificado em 12/11/2026:** nem o PNCP nem o Compras.gov.br têm endpoint, campo ou tipo de documento de esclarecimento/impugnação (ver [API-COMPRAS-GOV-ENDPOINTS.md](API-COMPRAS-GOV-ENDPOINTS.md)); a única fonte automática possível é a ConLicitações, bloqueada hoje por restrição de IP do token (pedido de liberação em andamento). Proposta em 3 camadas: **(1)** registro manual por oportunidade (data, solicitação, prazo, responsável, status aberta/respondida, resposta) com alerta de prazo, porque a diligência em si acontece no chat do portal do pregão e não é publicada de forma estruturada pelo PNCP; **(2)** eventos automáticos do PNCP (novos documentos, mudança de data ou situação) via monitor fase 2, marcados como "possível diligência/esclarecimento"; **(3)** `acompanhamentos` da ConLicitações, depois de ativar `CONLICITACAO_TOKEN` e validar o conteúdo real. A camada 1 exige migração no Neon. Dependências: vínculo PNCP de uma oportunidade real (ex.: 2026-3739) para testar a 2. |
| Alertas de prazo e mudança | ⬜ Futuro | Após validar a etapa de acompanhamento, definir alertas para prazos e alterações relevantes com fonte e data da última verificação visíveis. |

**Limite da fase atual:** a aba Licitações é só consulta. Não registra participação nem confirma vínculos automaticamente. O monitor da fase 2 (tabelas de vínculo, snapshots e eventos) já existe no banco, mas fica desligado até a validação com dado real; a aba ainda não lê os resultados dele. As etapas futuras precisam de decisão explícita antes de ligar automações.

## 2. Próximos passos (curto prazo)

1. **Licitações — validar em produção** a resposta do PNCP e a cobertura de campos no painel.
2. **Compras.gov.br — validar os três endpoints oficiais** e ajustar os filtros conforme o contrato real da API.
3. **Portais estaduais — implementar conectores** após validar cada endpoint oficial e as condições de uso.
4. **NOC — planejar snapshots persistentes** para detectar alterações históricas entre consultas; o painel atual sinaliza a situação da consulta corrente, não compara versões históricas.

| # | Item | Por quê | Tam. |
|---|---|---|---|
| 1 | ~~Aplicar a migração 002~~ **Feito (22/10)** | A carga antiga que apagava tudo não é mais executável pelo escritor | — |
| 2 | **Corrigir as pendências da migração** pela aba (63 registros: Lost sem motivo, "Validar", pregão antes da distribuição, sem Pré-vendas) | Qualidade das métricas; hoje elas entram como "pendência" | M |
| 3 | **Acompanhar os primeiros cartões reais do Planner** (cadastrar, conferir bucket/responsável/prazo, mudar status) e apagar o cartão `RAD-999001` | É a primeira escrita real; o 50%/100% pode sobrescrever progresso manual | P |
| 4 | **Alerta de falha** da integração (e-mail/Teams quando o log trouxer `[ERRO]`; a carga da planilha não existe mais) | Hoje só se descobre olhando o log ou o "Última atualização" | M |
| 5 | **Rotacionar credenciais** pendentes e passar a trimestral (papéis do banco, token Cloudflare, tokens antigos do GitHub) | Higiene; vários valores já passaram por conversas | P |
| 6 | ~~Teste de restauração em branch real do Neon~~ **Feito (22/10):** restaura em Postgres temporário e no branch `teste-restauracao`, com cadastro de teste; vigia diário ativo | — | — |
| 7 | **Dependabot:** revisar os PRs semanais e planejar a migração do `@tanstack/react-table` v9 (hoje fixado na v8) | Evita a main quebrada que já ocorreu uma vez | M |

## 3. Médio prazo

| # | Item | Por quê | Tam. |
|---|---|---|---|
| 8 | ~~Gravar o código na planilha~~ **Descartado:** o Excel não será alterado; a planilha será desativada (item 9). Até lá, a chave instável (processo + órgão + data + torre) segue como limitação conhecida da carga | O código `AAAA-NNNN` já identifica a oportunidade no Radar e no Planner, sem depender do Excel | — |
| 9 | **Encerrar a convivência com a planilha** (data de corte; planilha somente leitura; depois desligar o agente) | Elimina duplo lançamento e a dependência da máquina local | M |
| 10 | **[Suspenso: Planner fora desta versão, ver §0 item N23]** **Planner: propagar arquivamento e mudança de torre** (arquivar → mover para CANCELLED/concluir; trocar de plano) | Hoje o cartão fica órfão nesses casos | M |
| 11 | **[Suspenso: Planner fora desta versão, ver §0 item N23]** **Planner: conta de serviço** do time (login do `planner-auto` fora de pessoa) ou permissão de aplicativo | O computador já não é necessário (item 12), mas o login Microsoft ainda é o do João e expira em ~90 dias sem uso | M |
| 12 | ~~**Rodar a integração fora da máquina local** (runner agendado)~~ **Feito em 27/10/2026:** GitHub Actions disparado pelo Radar ao salvar, estado cifrado no banco (migração 018). Falta só desativar a tarefa do Windows | Mesma razão; exigia o item 11 | G |
| 13 | **[Suspenso: Planner fora desta versão, ver §0 item N23]** **Planner: alertas e relatório semanal** (atrasadas, vencendo, sem responsável) — Fase 1 do plano do `planner-auto` | Valor imediato para o time, sem tela nova | M |
| 14 | **Visões salvas e exportação CSV/Excel** na aba Oportunidades | Substitui o uso do Excel para consulta e envio | M |
| 15 | **Duplicatas:** tela de revisão (hoje só aviso no cadastro) e mesclagem | 6 grupos duplicados vindos da planilha | M |
| 16 | **Notificação de edição simultânea** em tempo real (ou aviso ao abrir) | Hoje só detecta ao salvar (409) | M |
| 17 | **Auditoria navegável:** tela de histórico global (quem mexeu em quê) com filtros | A trilha existe por registro; falta visão geral | M |
| 18 | **E2E contra a API real** (ambiente de teste com branch do Neon) | Hoje o e2e usa API simulada | M |
| 28 | **Editar linha → torre pela tela** (a aba Administração já mostra a regra em modo consulta; a edição ainda é por SQL) | Evitar SQL quando surgir uma linha nova | P |
| 29 | **Mais de uma empresa vencedora** (lista de CNPJs) e preço por empresa | Hoje há um único CNPJ; o texto antigo fica só como registro anterior | M |
| 30 | **Valores formatados no modo leitura** (R$ e %) e destaque dos campos alterados | Hoje a tela travada mostra o número bruto | P |
| 31 | **Fonte alternativa para o CNPJ** (e cache) se a BrasilAPI ficar instável | Reduz dependência de um serviço público | P |

## 4. Longo prazo

| # | Item | Por quê | Tam. |
|---|---|---|---|
| 19 | **[Suspenso: Planner fora desta versão, ver §0 item N23]** **Eventos dos Fluxos 1 a 3** (parecer GO/NO GO, aderência) e **agenda** (sessão do pregão, limite de impugnação) no Planner | Une o processo de análise ao acompanhamento; precisa compatibilizar a chave (UASG + ano + pregão) com `RAD-<id>` | G |
| 20 | **[Suspenso: Planner fora desta versão, ver §0 item N23]** **Sincronização com a lista "Pipeline Oportunidades"** (SharePoint) | Uma só visão no M365; direção única Radar → lista | M |
| 21 | **[Suspenso: Planner fora desta versão, ver §0 item N23]** **Painel web do Planner** (funil, prazos, carga por responsável) integrado ao Radar | Visões que o Planner não tem | G |
| 22 | **[Superado pela virada, ver §0]** **Permissões ainda mais finas:** lista nominal no Access (hoje todo o domínio entra e quem não está em `usuarios` é editor), perfis por torre/plano | Os perfis administrador/editor/visualizador já existem (22/10/2026) | M |
| 23 | **[Superado pela virada, ver §0]** **Domínio próprio** e política de retenção/LGPD (histórico, e-mails dos usuários) | Profissionalização | M |
| 24 | **[Superado pela virada, ver §0]** **Neon pago** (histórico maior, sem limites de computação) ou segundo backup em outra região | Folga operacional se o volume crescer | P |
| 25 | **SLA real de triagem** (campo de data da decisão Go/No Go) | Hoje o indicador é um proxy distribuição → pregão | M |
| 26 | **ESLint** quando o `typescript-eslint` suportar TypeScript 7 | Hoje o gate é só o `tsc` | P |
| 27 | **Observabilidade:** métricas de uso, erros da API e tempo de resposta (Cloudflare Analytics / logs) | Hoje não há visão de uso | M |

## 4.1 Roadmap de segurança

| # | Item | Por quê | Tam. |
|---|---|---|---|
| S1 | **[Superado pela virada, ver §0]** **Rate limiting no Cloudflare para `/api/externo`** (WAF: `URI Path starts with "/api/externo"`, por IP; 60 req/min, ou 10 req/10 s no plano gratuito). Depende do item 23 (domínio próprio na conta Cloudflare) | O limite atual vive na função: é por instância (não global), só atua depois que a requisição chega ao código e não segura um flood grande | M |
| S2 | **Limite global compartilhado** (contador no banco ou Durable Object) enquanto não houver WAF | A contagem em memória se perde a cada instância nova e não soma entre instâncias | M |
| S3 | **Revogar a chave sandbox do `radar-tic`** e rotacionar chaves de API em ciclo trimestral (item 5) | Chave de teste não deve continuar válida | P |
| S4 | **Apagar do histórico do Neon SQL Editor** o script que criou o papel `radar_monitor` (contém senha) e rotacionar a senha se houver dúvida | Credencial gravada no histórico da ferramenta | P |
| S5 | **Alertar sobre picos de 401/429** em `/api/externo` (item 27, observabilidade) | Hoje ninguém é avisado de tentativa de adivinhar chave | M |

## 5. Riscos que o roadmap endereça

| Risco | Itens |
|---|---|
| Dependência do computador do João (carga, Planner) | 4, 9, 11, 12 (a carga e o Planner na nuvem foram superados pela virada; ver N24) |
| Servidor único, sem alta disponibilidade | N5, N16, N17 |
| Senha em texto claro na rede interna (http) e credenciais expostas | N8, N18 |
| Sistema antigo ainda existente (Azure aberto, chaves, workflows) | N7, N11, N13 |
| Perda de vínculo ao corrigir a planilha | 8, 9 |
| Cartões órfãos no Planner | 10 |
| Credenciais antigas circulando | 5 |
| Quebra por atualização de dependência | 7, 18 |
| Qualidade dos dados migrados | 2, 15 |

## 6. Como usar este roadmap
- **Regra de governança (topo deste documento):** qualquer alteração na solução atualiza o roadmap no mesmo commit; o CI cobra. A seção 0 é a fonte de verdade do que está aberto, em ordem de criticidade.
- Revisar a cada mês junto com o teste de restauração e o calendário de segurança ([OPERACAO.md](OPERACAO.md) §4.4).
- Antes de começar um item médio/longo, abrir uma issue com o critério de aceite e o plano de teste.
