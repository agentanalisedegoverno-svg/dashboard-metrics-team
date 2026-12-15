# KT Deploy servidor CTC

**Status:** em andamento  
**Início:** 15/12/2026  
**Escopo:** implantação do Radar Pré-Vendas no servidor Linux da CTC, sem alterar a produção Cloudflare/Azure até a conclusão dos testes e aprovação da virada.

> Este documento é o registro operacional da implantação. Cada alteração de código deve ter um commit/PR próprio. Senhas, segredos, tokens, chaves privadas e valores de `ENTRA_CLIENT_SECRET` nunca devem ser registrados neste arquivo ou no Git.

## 1. Objetivo

Disponibilizar o Radar Pré-Vendas no servidor próprio da CTC com:

- aplicação Node.js 22;
- PostgreSQL 17 local, acessível somente no próprio servidor;
- login Microsoft Entra ID feito no servidor;
- cookie de sessão assinado, HTTP-only, Secure e com validade de 8 horas;
- nginx terminando HTTPS;
- deploy por puxada a partir de release aprovada no GitHub;
- backup local do PostgreSQL e cópia no Veeam;
- modo paralelo com replicação somente de leitura do Azure;
- validação completa antes da virada.

## 2. Ambiente confirmado

Servidor:

- Hostname: `srv-radar-prevendas`
- Sistema: Ubuntu 24.04.5 LTS, x86-64, VMware
- IP interno: `10.10.101.172`
- IP público: `177.136.204.146`
- Usuário operacional: `prevendas`
- Node.js instalado: `v22.24.0`
- npm instalado: `10.9.9`
- nginx instalado: `1.24.0`
- jq instalado: `1.7`
- PostgreSQL: `17.12`, serviço ativo
- PostgreSQL: escutando em `127.0.0.1:5432`
- SSH: porta 22 acessível pela rede interna/VPN
- Disco raiz: 39 GB, 30 GB livres no primeiro diagnóstico

O disco disponível é menor que os 80 GB previstos no dimensionamento original e deve ser confirmado pela infraestrutura antes de habilitar retenção de backups locais ou carga completa.

## 3. Histórico commit a commit

### 3.1 Fase 1 da solução on-prem

- **PR #186 — merge commit `c1ddb81b8266ab091918f150345b37b6a9f312b9`**
  - Entregou o servidor Node, autenticação Entra ID, sessão por cookie, scripts on-prem, PostgreSQL local, backup, replicação em modo paralelo, workflow de pacote e documentação operacional.
  - Motivo: preparar a hospedagem própria sem instalar ou alterar a produção existente.
  - Verificações declaradas: typecheck, lint, 875 testes, testes de sessão/login, subida em Linux/WSL e validações de scripts/systemd.
  - Limitação conhecida: os scripts reais precisavam ser validados em Linux com PostgreSQL 17.

### 3.2 Correção do bootstrap do banco

- **PR #188 — merge commit `6734f026fcaca9196814e33d0dc9ad15f40b9034`**
  - Arquivo: `deploy/onprem/criar-banco.sh`
  - Problema: as senhas geradas no shell eram removidas pelo `sudo` antes de chegar ao `psql`.
  - Sintoma: erro de sintaxe na primeira etapa ao usar `:'pw_owner'`.
  - Correção: preservar somente as variáveis temporárias necessárias no processo PostgreSQL.
  - Resultado: papéis, banco e schema foram criados no servidor.

### 3.3 Correção do registro de migrações

- **PR #189 — merge commit `7108db0911886fd6dca3f653f9c26ad7cfdfe12b`**
  - Arquivo: `deploy/onprem/migrar-local.sh`
  - Problema: a migração 001 foi aplicada, mas o registro em `schema_migracoes` falhou na chamada do `psql`.
  - Sintoma: erro de sintaxe em `values (:'nome', 'onprem')`.
  - Correção: registrar o nome do arquivo controlado pelo diretório versionado sem depender daquela substituição de variável do `psql`.
  - Observação: a migração 001 é idempotente; o script pode ser retomado sem recriar o banco.

## 4. Ações já executadas no servidor

1. Acesso SSH validado pela VPN:
   `ssh prevendas@10.10.101.172`.
2. Confirmado Ubuntu 24.04.5 LTS e PostgreSQL 17 ativo.
3. Confirmado PostgreSQL local em `127.0.0.1:5432`.
4. Instalados nginx, jq, certificados CA, curl e git.
5. Instalado Node.js 22.24.0 e npm 10.9.9.
6. Repositório clonado em `/opt/radar-src`.
7. Código atualizado até o merge commit da PR #189.
8. Executado o bootstrap do banco:
   - banco `radar` criado;
   - papéis e credenciais gerados;
   - schema aplicado;
   - migração 001 aplicada;
   - execução interrompida no registro da migração, corrigido pela PR #189;
   - retomada pendente após atualizar o clone.

## 5. Fases planejadas

### Fase 0 — Segurança e pré-requisitos

- trocar a senha inicialmente compartilhada;
- manter somente chave SSH;
- confirmar disco e política de expansão;
- confirmar hostname definitivo, DNS e certificado;
- confirmar saída HTTPS para GitHub, Microsoft e SMTP;
- confirmar SMTP, remetente e política de firewall;
- confirmar Veeam e teste de restauração.

### Fase 1 — Banco local

- atualizar `/opt/radar-src`;
- retomar `criar-banco.sh`;
- confirmar todas as migrações aplicadas;
- validar papéis, permissões, RLS e conexão local;
- guardar credenciais somente em `/etc/radar`, nunca no Git ou no terminal compartilhado.

### Fase 2 — Aplicação

- instalar dependências de produção;
- preencher `/etc/radar/radar.env`;
- configurar Entra ID e redirect URI;
- configurar nginx e HTTPS;
- instalar unidades systemd;
- iniciar em modo paralelo;
- validar `/healthz`, redirecionamento ao login e API sem sessão retornando 401.

### Fase 3 — Backup e recuperação

- configurar `pg_dump` local às 03:30 e demais agendas previstas;
- manter Veeam das 04:00;
- incluir `/var/backups/radar` no Veeam;
- executar restauração de teste;
- documentar tempo e resultado da restauração.

### Fase 4 — Modo paralelo

- liberar IP do servidor no firewall Azure;
- criar login Azure somente leitura;
- configurar cópia noturna;
- manter e-mails e expurgo desligados;
- comparar contagens, amostras e cargas;
- não permitir escrita ou exclusão no Azure.

### Fase 5 — Homologação operacional

- testar login Entra ID real;
- testar domínio permitido e rejeição de convidados;
- testar HTTPS, SMTP, healthcheck e logs;
- testar backup, restauração e rollback;
- medir uso de CPU, memória, disco e banco;
- registrar evidências neste documento.

### Fase 6 — Aprovação da virada

- aprovar janela e responsáveis;
- congelar alterações;
- executar backup final;
- bloquear replicação que possa apagar dados reais;
- habilitar e-mails/expurgo somente após aprovação;
- validar usuários e integrações.

### Fase 7 — Pós-virada

- monitorar healthcheck, logs, e-mails, banco e backups;
- manter plano de rollback;
- registrar incidentes e decisões;
- revisar vulnerabilidades Dependabot;
- decidir a integração Planner em fase separada.

## 6. Pendências e responsáveis

- **Infra/TI:** VPN/bastion/MFA, DNS, certificado, saída HTTPS/SMTP, disco, backup e restauração.
- **TI/Entra:** Tenant ID, Client ID, segredo por canal seguro e redirect URI.
- **Azure:** firewall e usuário somente leitura.
- **GitHub:** environment `onprem` com revisor obrigatório; pacote on-prem somente pela `main`.
- **Gestão:** aprovação da virada, conversão da assinatura Azure e decisão sobre Planner.
- **Aplicação:** concluir banco, configurar aplicação, homologar e documentar evidências.

## 7. Regras de operação

- Não executar a virada diretamente: sempre validar primeiro em modo paralelo.
- Não usar ou registrar senhas em commits, issues, terminal compartilhado ou documentos.
- Não expor PostgreSQL publicamente.
- Não habilitar e-mails ou expurgo durante a replicação paralela.
- Toda correção de código deve ter commit, motivo, teste e PR registrados.
- Toda alteração no servidor deve ser registrada neste documento com data, comando resumido, resultado e responsável.


## 8. Registro da conclusão do banco — 15/12/2026

O bootstrap parcial foi recuperado sem recriar ou apagar o banco.

Resultado observado no servidor:

- `recuperar-banco.sh`: concluído em 3/3 etapas;
- credenciais dos papéis locais redefinidas;
- arquivos protegidos criados em `/etc/radar`;
- `migrar-local.sh`: concluído sem erro;
- banco confirmado: `radar`;
- migrações aplicadas: 29 arquivos existentes, de `001` até `030`;
- `012` não aparece como arquivo de migração no diretório versionado;
- nenhuma migração pendente ao final da execução.

### 8.1 Incidentes e correções adicionais

- **PR #191 / merge `d380a0691204a43305833a9bf9b28f0e53a167fa`**
  - adicionou recuperação para banco já criado sem `/etc/radar/deploy.env`.

- **PR #192 / merge `1022a3fadbac2b2bcf6129cd5ffe0248d3027a7c`**
  - passou a criar papéis de tarefas ausentes durante a recuperação.

- **PR #193 / merge `e24028464f2a91195e77a3083597e269a61683b4`**
  - corrigiu o delimitador PostgreSQL do bloco `DO` usado na recuperação.

- **PR #194 / merge `8b56149385fecbd2cd533400f7a091dce4b026ab`**
  - corrigiu a criação do usuário `radar-deploy` quando o grupo já existia.

O próximo marco é configurar a aplicação Node, os arquivos de ambiente, o nginx, o Entra ID e as unidades systemd.