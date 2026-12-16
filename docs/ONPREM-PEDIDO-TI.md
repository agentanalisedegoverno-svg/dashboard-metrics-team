# Radar Pré-Vendas na intranet: pedido consolidado à TI e à gestão

> **Atualizado em 15/12/2026.** Este é o **único** pedido necessário para colocar o Radar no ar na intranet. Cada item traz o motivo, o valor exato e o que deve ser devolvido. Se todos forem atendidos, não haverá novos pedidos antes da virada, exceto o SMTP (item 6), que só é necessário na virada.
>
> **Conceito:** acesso **somente pela rede interna/VPN**. Nada do Radar é publicado na internet. O certificado do item 2 serve para o login Microsoft e para proteger a sessão, não para expor o sistema.

## O que já está pronto (não precisa de ação da TI)

| Item | Estado |
|---|---|
| Servidor `srv-radar-prevendas` (Ubuntu 24.04, `10.10.101.172`), PostgreSQL 17, Node 22, nginx | Instalados |
| Banco local `radar` com as 29 migrações | Pronto |
| Release `onprem-4-5ef4af8` baixada e instalada em `/opt/radar/current` | Feito em 15/12 |
| Timers de deploy por puxada, backup (6h) e replicação (02:00, modo paralelo) | Ativos |
| Saída de rede do servidor: Microsoft (login), GitHub, Azure PostgreSQL (porta 5432), SMTP Office 365 (587), PNCP, Compras.gov | Verificada: funciona |
| Hora sincronizada (NTP) e fuso `America/Sao_Paulo` | OK |

## O que precisamos (ordem de prioridade)

### 1. DNS interno **[bloqueia tudo]**

- **Pedido:** registro `A` interno: `radar.intra.ctctech.com.br` → `10.10.101.172`.
- **Por quê:** o Entra ID exige um endereço fixo para devolver o usuário depois do login, e o certificado é emitido para esse nome. Hoje o nome **não resolve** (testado a partir do servidor).
- **Devolver:** confirmação de que o nome resolve na LAN e na VPN.

### 2. Certificado TLS da CA interna **[bloqueia tudo]**

- **Pedido:** certificado para `radar.intra.ctctech.com.br` (SAN com esse nome), emitido pela CA da empresa. Podemos gerar a **chave e o CSR no próprio servidor** (comando no Anexo A), de modo que a chave privada **nunca sai de lá**. A TI só assina o CSR e devolve o `.crt` com a cadeia completa.
- **Por quê:** o Entra ID **só aceita redirecionamento HTTPS** (a Microsoft só aceita `http://` para `localhost`), e o cookie de sessão do sistema é `Secure`. Sem HTTPS não há login Microsoft. Um certificado de CA interna não expõe nada à internet e é confiável nas máquinas do domínio, sem aviso no navegador.
- **Devolver:** o arquivo `.crt` com a cadeia (não é segredo; pode ir por e-mail) e a confirmação de que a CA é confiável nas estações.

### 3. Registro do aplicativo no Entra ID **[bloqueia o login]**

- **Pedido:** novo registro de aplicativo com:
  - Nome: `Radar Pré-Vendas`
  - Tipos de conta: **somente este diretório (single-tenant)**
  - Plataforma: **Web**
  - URI de redirecionamento: `https://radar.intra.ctctech.com.br/auth/callback`
  - Permissões (delegadas): `openid`, `profile`, `email` (nada além disso; sem consentimento de administrador adicional)
  - Segredo de cliente: validade de 12 ou 24 meses (anotar a data para renovar)
  - Recomendado: "Atribuição de usuário obrigatória" e atribuir o grupo de pré-vendas. Sem isso, qualquer conta do domínio consegue entrar (o sistema ainda filtra pelo domínio `ctctech.com.br`).
- **Por quê:** é o login com as contas corporativas, decisão já tomada. O sistema valida a assinatura do token, o locatário e o domínio do e-mail.
- **Devolver:** **Tenant ID** e **Client ID** (não são segredos; podem ir por e-mail ou chat) e o **segredo do cliente**, que **não pode** ir por chat nem por e-mail. A pessoa da TI o digita diretamente no servidor (`sudoedit /etc/radar/radar.env`, variável `ENTRA_CLIENT_SECRET`) ou o entrega presencialmente a quem tem acesso.

### 4. Rede e firewall

- **4a. Confirmar que o endereço público (`177.136.204.146`, portas 80/443) NÃO está encaminhado para `10.10.101.172`.** Por quê: conceito intranet. Mesmo que esteja, o nginx do projeto recusa origens fora das redes privadas (defesa em profundidade), mas a regra correta é não encaminhar.
- **4b. Liberar 443 (e 80, só para redirecionar) para a LAN e a VPN no `ufw` do servidor** (ele está ativo). Comando para quem tem `sudo`: `sudo ufw allow from 10.0.0.0/8 to any port 443 proto tcp` e `sudo ufw allow from 10.0.0.0/8 to any port 80 proto tcp`. Ajustar a faixa para as redes reais da empresa e da VPN.
- **4c. Informar o IP público de SAÍDA fixo do servidor.** Medido agora: **`177.136.204.92`**. É diferente do `177.136.204.146` que foi informado como "IP público". Por quê: o firewall do Azure (replicação) e o cadastro do IP na ConLicitações dependem do IP de **saída**. Confirmar que ele é fixo e que não muda.
- **Devolver:** "sim/não" para 4a; regra aplicada em 4b; IP de saída confirmado em 4c.

### 5. Acesso administrativo seguro ao servidor

- **Pedido:** (a) **trocar a senha do usuário `prevendas`**, que foi exposta em canal de chat; (b) manter o acesso só por chave SSH e desativar o login por senha no SSH depois da troca; (c) manter o acesso somente via VPN.
- **Por quê:** credencial exposta deve ser considerada comprometida. A chave de acesso do assistente de implantação (`claude-radar-onprem` em `~prevendas/.ssh/authorized_keys`) será **removida** ao final do trabalho.
- **Devolver:** confirmação da troca da senha.

### 6. SMTP para e-mails do sistema (necessário só na virada)

- **Pedido:** conta de serviço ou relay para envio (host, porta, usuário, remetente, p. ex. `radar@ctctech.com.br`). O servidor já alcança `smtp.office365.com:587`.
- **Por quê:** os resumos por e-mail só são ligados após a virada, mas a conta precisa existir antes. Hoje os e-mails ficam **desligados** em modo paralelo, para não duplicar mensagens aos usuários.
- **Devolver:** a conta; a senha é digitada direto no servidor, nunca por chat.

### 7. Backup (Veeam)

- **Pedido:** incluir `/var/backups/radar` no job do Veeam (diário, 04:00) e executar **um teste de restauração**.
- **Por quê:** o sistema gera o `pg_dump` consistente às 03:30; o Veeam copia o disco. Sem incluir a pasta, o backup lógico não sai do servidor.
- **Devolver:** confirmação da inclusão e da data do teste de restauração.

## Decisões da gestão (prazo: **17/12/2026**)

1. **Assinatura do Azure:** o crédito do Free Trial acaba por volta de **17/12/2026**. Converter para pagamento por uso (o PostgreSQL é gratuito até ≈17/11/2027) **ou** aceitar a suspensão. A suspensão derruba a produção atual (Cloudflare + Azure) e a fonte da replicação do modo paralelo. Enquanto o servidor novo não estiver em produção, a assinatura precisa continuar ativa.
2. **Aprovação formal da virada**, depois da homologação em modo paralelo (Fase 6 do KT).
3. **Planner:** a integração fica fora desta entrega, para decisão em fase separada.

## O que a equipe do projeto faz assim que 1 a 3 forem entregues

Sem novos pedidos: instalar o certificado, configurar o nginx (arquivo `deploy/onprem/nginx/radar.conf`, já restrito à rede interna), preencher `radar.env`, liberar o deploy, subir o serviço e validar `healthz`; criar a role temporária somente leitura no Azure e liberar **apenas o IP de saída do item 4c** (com aprovação explícita antes de qualquer alteração de firewall); rodar a replicação e o `radar-comparar` (PR #200); testar login e navegação com pilotos; registrar as evidências no KT.

## Anexo A: gerar a chave e o CSR no servidor

Executar no servidor por quem tem `sudo` (a chave privada fica em `/etc/ssl/radar` e nunca é enviada):

```bash
sudo install -d -m 0750 -o root -g root /etc/ssl/radar
sudo openssl req -new -newkey rsa:2048 -nodes \
  -keyout /etc/ssl/radar/radar.key -out /etc/ssl/radar/radar.csr \
  -subj "/CN=radar.intra.ctctech.com.br" \
  -addext "subjectAltName=DNS:radar.intra.ctctech.com.br"
sudo chmod 0600 /etc/ssl/radar/radar.key
sudo cat /etc/ssl/radar/radar.csr   # enviar este conteúdo à CA; o .key não sai do servidor
```

Ao receber o certificado, gravá-lo em `/etc/ssl/radar/radar.crt` (certificado + cadeia intermediária, nessa ordem).

## Anexo B: checagem final de cada item

| # | Como confirmar |
|---|---|
| 1 | `getent hosts radar.intra.ctctech.com.br` retorna `10.10.101.172` (no servidor e numa estação) |
| 2 | `openssl x509 -in /etc/ssl/radar/radar.crt -noout -subject -dates` mostra o nome correto e a validade |
| 3 | `radar.env` com `URL_PUBLICA`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `ENTRA_CLIENT_SECRET`; login redireciona para a Microsoft e volta |
| 4 | De fora da rede, `https://177.136.204.146` não responde; de dentro, `https://radar.intra.ctctech.com.br` responde |
| 5 | `ssh -o PubkeyAuthentication=no prevendas@10.10.101.172` é recusado |
| 7 | Arquivo `radar-diario-*.dump*` presente no ponto de restauração do Veeam |
