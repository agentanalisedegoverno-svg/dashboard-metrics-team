# Radar Pré-Vendas na intranet: pedido consolidado à TI

> Atualizado em 28/12/2026. O Radar está em produção em `http://10.10.101.172`, **só na rede interna/VPN**, com **login local** (e-mail e senha por pessoa). O controle de acesso de rede continua sendo do nginx e do firewall; por isso os itens abaixo são o que a TI ainda precisa entregar ou confirmar. Não são necessários, hoje: registro no Entra ID, segredo de cliente Microsoft e certificado (só voltariam se a empresa quiser o login Microsoft ou https; ver o item 8). Estado de cada pendência: [ROADMAP.md](ROADMAP.md) (N5, N10, N17, N18). Arquitetura: [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md).

## O que já está pronto (sem ação da TI)

Servidor `srv-radar-prevendas` (`10.10.101.172`, Ubuntu 24.04, PostgreSQL 17, Node 22, nginx), banco local `radar` em produção, timers de deploy, backup, e-mails, expurgo e status ativos, hora sincronizada, saída para GitHub, PNCP, Compras.gov e Gmail (porta 465) verificada.

## O que precisamos

### 1. Sub-redes do cliente VPN e das estações **[prioridade]**

- **Pedido:** informar os blocos CIDR de onde as pessoas chegam (por exemplo a LAN e o pool da VPN).
- **Por quê:** o nginx e o `ufw` aceitam hoje todas as faixas privadas genéricas (`10/8`, `172.16/12`, `192.168/16`), o que é largo demais. Com as faixas reais, só quem está na VPN/rede entra (vale também para o painel `/status/`, que é aberto sem login).
- **Devolver:** a lista de CIDRs. A equipe do projeto ajusta o nginx; mudança de firewall só com aprovação explícita.

### 2. Confirmar que o servidor não está publicado na internet **[segurança]**

- **Pedido:** confirmar que as portas 80/443 do IP público **não** são encaminhadas (NAT/port-forward) para `10.10.101.172`, e que não existe regra de entrada da internet para o servidor.
- **Por quê:** a única entrada pela internet deve ser a API externa, pela Cloudflare (túnel de saída). Qualquer encaminhamento da porta 80 expõe o painel.
- **Devolver:** "confirmado: sem encaminhamento".

### 3. Firewall do servidor (`ufw`)

- **Pedido:** liberar a porta 80 só para as sub-redes do item 1 (`sudo ufw allow from <CIDR> to any port 80 proto tcp`, uma linha por bloco); SSH (22) só para a VPN/administração.

### 4. IP público de saída do servidor

- **Pedido:** confirmar se o IP de saída é **fixo** e qual é (já foi medido um valor diferente do IP público informado inicialmente).
- **Por quê:** a ConLicitações (se a fonte for usada) autoriza o token por IP de saída ([REQUISITOS-INFRA.md](REQUISITOS-INFRA.md), Parte E).

### 5. Acesso administrativo ao servidor

- **Pedido:** senha do usuário operacional trocada, login por senha desativado (só chave SSH), SSH só pela VPN.
- **Por quê:** credenciais expostas durante a implantação devem ser tratadas como comprometidas (N8). A chave SSH do assistente de implantação será removida por último (N9).

### 6. Saída para o Gmail (e-mails)

- **Pedido:** manter liberada a saída para `smtp.gmail.com` nas portas 465 (usada) e 587. Se a empresa preferir outro remetente (relay do Workspace ou conta de serviço do domínio), informar host, porta, usuário e remetente; a senha é digitada direto no servidor, nunca por chat.
- **Por quê:** os avisos de nova oportunidade e de mudança de status saem do servidor pelo SMTP do Gmail, com senha de app ([EMAIL-NOVAS-OPORTUNIDADES.md](EMAIL-NOVAS-OPORTUNIDADES.md)).

### 7. Backup (Veeam)

- **Pedido:** confirmar que o job diário do Veeam (04:00) inclui `/var/backups/radar` e fazer **um teste de restauração** ponta a ponta; informar o destino da cópia (fora do servidor) e a retenção (hoje, 14 dias).
- **Por quê:** o `pg_dump` consistente é gerado no servidor 4 vezes ao dia; sem o Veeam, o backup lógico não sai da máquina. Servidor único, sem alta disponibilidade (N5, N17).

### 8. DNS interno e certificado (desejável, ainda pendente)

- **Pedido:** registro `A` interno (por exemplo `radar.ctctech.com.br`) apontando para `10.10.101.172` e, se possível, certificado de autoridade interna ou pública.
- **Por quê:** endereço amigável e **https**: com ele o cookie passa a `Secure` e a senha deixa de trafegar em texto claro na rede interna (hoje é um risco aceito). Também é pré-requisito para qualquer exposição segura do MCP e para o login Microsoft opcional (N18, N26, N41).
- **Como fica para o time:** a configuração é trocada em duas linhas (`URL_PUBLICA` e `APP_URL`; [ONPREM.md](ONPREM.md) §8).

## Decisões da gestão

1. **Acesso:** o servidor atende só rede interna/VPN; acesso de fora da rede (N28) exigiria https, autenticação forte e decisão de segurança.
2. **Azure (sistema antigo congelado):** guardar o dump final fora do servidor e decidir o desligamento da assinatura (N7).
3. **Planner:** decidir se volta a rodar (no servidor, com conta de serviço) ou fica fora (N24).
4. **IA fora da empresa:** decidir se e como expor o MCP (perfil Diretoria) a IAs na nuvem (N42, N43).

## Checagem final

| # | Como confirmar |
|---|---|
| 1 e 3 | De uma estação na VPN, `http://10.10.101.172/healthz` responde; de uma rede não listada, retorna 403 ou não conecta |
| 2 | De fora da rede, o IP público não abre o Radar |
| 5 | `ssh -o PubkeyAuthentication=no <usuário>@10.10.101.172` é recusado |
| 7 | Arquivo `radar-diario-*.dump*` presente no ponto de restauração do Veeam |
