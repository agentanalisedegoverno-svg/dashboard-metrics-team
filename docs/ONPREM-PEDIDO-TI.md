# Radar Pré-Vendas na intranet: pedido consolidado à TI

> **Atualização (dezembro/2026):** a produção usa **login local** (e-mail e senha) em `http://10.10.101.172`, sem Entra ID e sem certificado. Os itens de **DNS, certificado/https, sub-redes reais da VPN para o nginx, backup (Veeam) e saída para `smtp.gmail.com:465`** continuam pendentes ou desejáveis; o registro no Entra ID só é necessário se voltarmos ao login Microsoft. Arquitetura vigente: [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md).

> **Revisado em 16/12/2026 (v2).** Conceito: o Radar roda **só na intranet, com o link aberto, sem login**. Quem está na rede interna ou na VPN acessa; quem está fora não alcança o servidor. **O controle de acesso é a rede.**
>
> Por isso **saíram do pedido**: certificado TLS, registro do aplicativo no Entra ID e (opcional) o nome DNS. O sistema roda em HTTP puro, em `http://10.10.101.172`. O que sobra abaixo é o mínimo e é assertivo: se tudo for entregue, não haverá novos pedidos.

## O que já está pronto (sem ação da TI)

Servidor `srv-radar-prevendas` (`10.10.101.172`, Ubuntu 24.04, PostgreSQL 17, Node 22, nginx), banco local `radar` migrado, timers de deploy/backup/replicação ativos, saída de rede verificada (GitHub, Azure PostgreSQL 5432, SMTP Office 365 587, PNCP, Compras.gov), hora sincronizada.

## O que precisamos

### 1. Sub-rede(s) do cliente VPN e das estações **[bloqueia a abertura]**

- **Pedido:** informar os blocos CIDR de onde os usuários chegam (ex.: LAN `10.10.0.0/16`, pool da VPN `10.x.x.0/24`).
- **Por quê:** sem login, **este é o único controle de acesso**. O nginx e o `ufw` do servidor vão aceitar **somente** esses blocos e negar o resto. Hoje o nginx aceita todas as faixas privadas genéricas, o que é largo demais.
- **Devolver:** a lista de CIDRs.

### 2. Confirmar que o servidor não está publicado na internet **[segurança]**

- **Pedido:** confirmar que as portas 80/443 do IP público `177.136.204.146` **não** são encaminhadas (NAT/port-forward) para `10.10.101.172`, e que não existe regra de entrada da internet para o servidor.
- **Por quê:** sem login, qualquer pessoa que alcançasse a porta 80 teria acesso total a oportunidades, propostas e dados de clientes. Mesmo havendo travas no nginx, a regra correta é não expor.
- **Devolver:** "confirmado: sem encaminhamento".

### 3. Firewall do servidor (`ufw`)

- **Pedido:** quem tem `sudo` libera a porta 80 só para as sub-redes do item 1: `sudo ufw allow from <CIDR> to any port 80 proto tcp` (uma linha por bloco). O SSH (22) segue só para a VPN/administração.
- **Por quê:** o `ufw` está ativo e bloqueia por padrão. Sem essa regra ninguém abre a página.

### 4. IP público de SAÍDA do servidor

- **Pedido:** confirmar que o IP de saída é **fixo**: medido `177.136.204.92` (é diferente do `177.136.204.146` informado como IP público).
- **Por quê:** o firewall do Azure (replicação até a virada) e o cadastro na ConLicitações dependem do IP de saída.

### 5. Acesso administrativo ao servidor

- **Pedido:** (a) **trocar a senha do usuário `prevendas`** (foi exposta em chat); (b) deixar só chave SSH e desativar login por senha; (c) manter SSH só pela VPN.
- **Por quê:** credencial exposta é credencial comprometida.

### 6. SMTP (necessário só na virada)

- **Pedido:** conta de serviço/relay (host, porta, usuário, remetente, p. ex. `radar@ctctech.com.br`). A senha é digitada direto no servidor, nunca por chat. O servidor já alcança `smtp.office365.com:587`.
- **Por quê:** os resumos por e-mail só são ligados após a virada.

### 7. Backup (Veeam)

- **Pedido:** incluir `/var/backups/radar` no job diário do Veeam (04:00) e fazer **um teste de restauração**.
- **Por quê:** o `pg_dump` consistente é gerado no servidor; sem o Veeam, o backup lógico não sai da máquina.

### 8. (Opcional) Nome DNS interno

- **Pedido:** registro `A` `radar.intra.ctctech.com.br` → `10.10.101.172`.
- **Por quê:** endereço amigável. **Não é obrigatório**: começamos por `http://10.10.101.172`. Se criado, o endereço dos usuários muda (a configuração é trocada em 1 linha).

## O que NÃO precisamos mais (versão anterior do pedido)

| Item antigo | Por que saiu |
|---|---|
| Certificado TLS da CA interna | Sem login Microsoft não há exigência de HTTPS. Trafegar em HTTP dentro da rede interna/VPN é a decisão assumida (dados não criptografados no trecho interno). Pode ser retomado depois sem refazer nada. |
| Registro do app no Entra ID | Sem login, não há OIDC. |
| Segredo de cliente do Entra | Idem. |

## Decisões da gestão

1. **Quem é "o usuário" no sistema.** Sem login, todos usam a **mesma identidade**: as alterações no histórico aparecem como uma única conta (definida em `ACESSO_ABERTO_EMAIL`) e **não é possível distinguir quem fez o quê**. Também não há perfis (admin/editor/visualizador) por pessoa: todos têm o perfil dessa conta. Aceite formal necessário.
2. **Assinatura do Azure:** decisão tomada de **não** converter para pago; a produção passa a ser o servidor interno. Até a virada, o site atual (Cloudflare + Azure) cai quando o crédito acabar (≈17/12/2026).
3. **Planner e monitor de editais:** ficam para fase 2.

## O que a equipe do projeto faz sem novos pedidos

Publicar a versão com acesso aberto, configurar o nginx restrito aos CIDRs do item 1, preencher `radar.env`, subir o serviço, validar `/healthz`, replicar do Azure e comparar (`radar-comparar`), virar o modo para produção e avisar os usuários do novo endereço. Evidências no `docs/KT-DEPLOY-SERVIDOR-CTC.md`.

## Checagem final

| # | Como confirmar |
|---|---|
| 1 e 3 | De uma estação na VPN, `http://10.10.101.172/healthz` responde; de uma rede não listada, retorna 403 ou não conecta |
| 2 | De fora da rede, `http://177.136.204.146` não abre o Radar |
| 5 | `ssh -o PubkeyAuthentication=no prevendas@10.10.101.172` é recusado |
| 7 | Arquivo `radar-diario-*.dump*` presente no ponto de restauração do Veeam |
