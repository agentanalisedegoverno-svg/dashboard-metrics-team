# E-mail a cada nova oportunidade

> Atualizado em 28/12/2026. O envio roda no servidor da empresa: o timer `radar-emails.timer` (a cada 5 minutos, só no modo `producao`) executa `enviar-emails.mjs` com o **SMTP do Gmail** configurado em `/etc/radar/tarefas.env`. Operação e configuração: seções *Ativação* e *Alertas e falhas* abaixo.

Aviso por e-mail quando uma oportunidade é **cadastrada pelo Radar**. Quem recebe e a partir de quais status são configurados pelo administrador, na própria tela: **Administração → E-mails**.

## Como funciona

1. Ao cadastrar uma oportunidade pela web (ou mudar o status de qualquer uma), um gatilho do banco confere as regras. Se o módulo está **ligado** e o status da oportunidade está entre os **marcados**, grava um pedido na fila (`email_fila`). O cadastro nunca espera nem falha por causa do e-mail.
2. O envio ([`scripts/enviar-emails.mjs`](../scripts/enviar-emails.mjs)) lê a fila e manda pelo **SMTP do Gmail**. No servidor da empresa quem o executa é o `radar-emails.timer` (a cada 5 minutos); o aviso sai no próximo ciclo, **até 5 minutos** depois de cadastrar (não é imediato). O banco garante que cada e-mail sai **uma vez só**, mesmo que duas execuções se sobreponham.
3. As regras valem **na hora do envio**: se o módulo for desligado, ou ficar sem destinatário, depois de o pedido entrar na fila, o pedido é marcado como "Não enviado".

Só entram na fila oportunidades **criadas pelo Radar** (formulário ou API externa). Editar outros campos não gera e-mail; **mudar o status** gera o aviso de mudança de status (seção abaixo).

## Configuração na tela (só administradores)

| Campo | O que faz |
|---|---|
| **Enviar e-mail a cada nova oportunidade** | Liga e desliga o módulo. Vem **desligado**. |
| **Avisar também o pré-vendas da oportunidade** | Além da lista, o aviso vai ao e-mail do pré-vendas escolhido naquela oportunidade. Só se ele estiver ativo e tiver e-mail em *Usuários e perfis*; quem já está na lista (Para ou Cc) não recebe duas vezes. Com esta opção ligada, a lista de destinatários pode ficar vazia. O e-mail de teste nunca vai ao pré-vendas. |
| **Status** | Marque os status que disparam o aviso (ex.: só *Go*, ou *Go* e *On going*). Precisa de ao menos um para ligar. |
| **Destinatários** | Lista de e-mails, cada um **Para** ou **Cópia (Cc)**, com ativo/inativo e remover. Até 30. Precisa de ao menos um ativo para ligar. |
| **Enviar e-mail de teste para mim** | Envia uma mensagem de teste **só para quem clicou** (nunca para a lista). |
| **Envios recentes** | Últimos 15 pedidos: aguardando, enviado, falhou ou não enviado, com o motivo. |

As regras ficam no banco; a validação vale mesmo para quem chamar a API direto (não só na tela).

## O que vai no e-mail


**Assunto** (formato fixo): `[Radar] Status | código | órgão | torre | linha de serviço | descrição | PE: processo UASG: uasg | data/hora do pregão`. Campo em branco vira `—`; a descrição é cortada em 90 caracteres para o assunto não ficar enorme.

Código, órgão, objeto, status, torre, linha de serviço, UF, data e hora do pregão, pré-vendas, orçamento (ou "Sigiloso"), quem cadastrou e um link para o Radar. O descritivo **não** vai. Todo texto vindo do cadastro é escapado (sem HTML nem injeção de cabeçalho).

## Ativação (uma vez, no servidor)

1. **Banco:** a migração [`009_email_novas_oportunidades.sql`](../db/migrations/009_email_novas_oportunidades.sql) cria as tabelas, o gatilho, as funções e o papel `radar_email`; o instalador do servidor já grava `DATABASE_URL_EMAIL` em `/etc/radar/tarefas.env`.
2. **SMTP e endereço do Radar** em `/etc/radar/tarefas.env` (`sudoedit`; arquivo `root:radar` com permissão `0640`, não alargue):

   | Variável | Conteúdo |
   |---|---|
   | `APP_URL` | **obrigatória**: endereço que as pessoas digitam, hoje `http://10.10.101.172` (é o link do e-mail) |
   | `SMTP_USER` | conta do Gmail que envia |
   | `SMTP_PASS` | **senha de app** do Gmail (exige verificação em duas etapas), 16 caracteres, sem espaços; nunca por chat |
   | `SMTP_FROM` | opcional: remetente exibido (o Gmail pode reescrever se não for um alias verificado) |
   | `SMTP_HOST` / `SMTP_PORT` | só se trocar de provedor (padrão `smtp.gmail.com` / `465`) |

3. **Testar sem enviar:** `sudo -u radar bash -c 'set -a; . /etc/radar/tarefas.env; set +a; node /opt/radar/current/app/tarefas/enviar-emails.mjs --simular'` imprime só contagens.
4. **Teste real:** na tela, **Administração → E-mails**: cadastre os destinatários, marque os status, ligue o módulo e use **Enviar e-mail de teste para mim**. Depois, cadastre uma oportunidade de teste, confira remetente, link e conteúdo e arquive-a.

Sem `APP_URL` os links usam o endereço padrão `http://10.10.101.172` (se o endereço mudar, os links ficam errados até `APP_URL` ser ajustada); sem `SMTP_*` o timer falha e **ninguém recebe aviso** (o painel `/status/` mostra o trabalhador de e-mails em atenção ou falha).

## Alertas e falhas

- Falha ao enviar: o pedido volta para a fila e tenta de novo no próximo ciclo (5 minutos), **até 5 vezes**. Esgotadas as tentativas, ele fica como **Falhou** (com o motivo, sem endereços) e a execução do timer termina com erro, visível no painel `/status/` e em `journalctl -u radar-emails -n 30 --no-pager`.
- Causas comuns: senha de app revogada ou errada (`Invalid login` ou `535`), conta bloqueada pelo Google, limite diário do Gmail (500/dia em contas gratuitas, 2.000 no Workspace; o uso esperado é de 15 a 20 por dia) e saída bloqueada (`ETIMEDOUT`: a TI precisa liberar `smtp.gmail.com` nas portas 465/587).
- O script imprime só contagens, nunca endereços nem dados de oportunidades.
## Segurança

- O papel `radar_email` lê só o necessário e atualiza só a fila; não altera oportunidades.
- Só administradores veem e editam as regras (API e funções do banco recusam os demais).
- O e-mail de teste vai apenas para o administrador que o pediu.
- A senha de app do Gmail fica só em `/etc/radar/tarefas.env`. Para trocar: gere outra senha de app, atualize `SMTP_PASS`, confirme um envio e revogue a antiga.

## Aviso de mudança de status (migração 016)

- Quando o **status** de uma oportunidade muda pela web, entra um pedido `tipo = 'status'` na fila (guarda status anterior, novo e quem alterou). Vale para qualquer oportunidade e para qualquer status novo.
- **Só status.** Qualquer outra edição não envia e-mail.
- Mesmas regras de sempre: módulo ligado, destinatários e pré-vendas da oportunidade. O assunto vira `[Radar] Status anterior → Status novo | código | …`.

