# A história do Radar Pré-Vendas

Como uma planilha de acompanhamento virou um sistema próprio, no servidor da empresa, com regras de entrega e uma porta para a inteligência artificial. Este texto conta o **porquê** de cada passo. Para o **como**, siga os links ao longo da leitura. Última atualização: 27/12/2026.

> Para quem é: gestão e time técnico que chegam agora ao projeto e precisam entender por que a solução é do jeito que é, antes de mexer nela.

---

## 1. O problema: a decisão de ir ou não ir

Uma proposta de pré-vendas custa horas de gente boa. Cada oportunidade que a empresa abre e depois descarta (por falta de certificação, preço fora do mercado ou prazo curto) é tempo que não volta. Por isso o time de pré-vendas toma, todo dia, a mesma decisão: **disputar ou não disputar** (Go ou No Go), e precisa lembrar o motivo meses depois.

O controle começou numa **planilha**. Funcionava enquanto era uma pessoa olhando. Deixou de funcionar quando virou o time inteiro: versões diferentes do mesmo arquivo, sem histórico de quem mudou o quê, sem como cobrar os campos obrigatórios e sem como cruzar os dados para perguntar "por que perdemos?".

O **Radar Pré-Vendas** nasceu para resolver isso: um lugar único onde a oportunidade é cadastrada, validada, acompanhada e analisada.

## 2. O primeiro Radar: um painel que lia a planilha

O primeiro passo foi mostrar os números. Um painel web (React) com sete abas passou a ler as oportunidades de um banco PostgreSQL, hospedado na nuvem, e a exibir o funil, os valores e os status. Quem entrava passava por um controle de acesso na frente (Cloudflare Access).

Mas o banco ainda era **alimentado pela planilha**: alguém atualizava o Excel e uma rotina copiava para o banco. Era o pior dos dois mundos, porque a fonte da verdade continuava fora do sistema.

**Decisão de 27/10/2026:** o banco deixa de ser alimentado pela planilha. A partir daí, a aplicação é a fonte da verdade e a planilha vira apenas arquivo histórico.

## 3. O Radar passa a ser o lugar onde se trabalha

Com a planilha aposentada, a aplicação ganhou o que uma planilha não dá:

- **Cadastro com regras:** campos obrigatórios, listas fechadas, valores em reais com máscara, validação de CNPJ por consulta externa.
- **Histórico completo:** cada mudança fica registrada (quem, quando, valor antigo e novo).
- **Edição concorrente segura:** se duas pessoas editam a mesma oportunidade, a segunda é avisada em vez de sobrescrever a primeira (bloqueio otimista por versão).
- **Perfis:** administrador, editor e visualizador.
- **E-mail a cada nova oportunidade**, para ninguém descobrir pela planilha.
- **API externa:** outra aplicação da empresa passa a criar oportunidades sozinha, com chave por sistema, simulação antes de gravar e proteção contra duplicidade.

Um princípio atravessa tudo isso e nunca mudou: **cada parte do sistema conecta ao banco com o menor privilégio possível**. Quem lê não escreve; quem cadastra só chama funções que validam e registram; as rotinas de e-mail, expurgo e backup têm cada uma o seu papel. Se um deles vazar, o estrago é pequeno e conhecido. Detalhes: [ARQUITETURA.md](ARQUITETURA.md) e os diagramas em [DIAGRAMAS.md](DIAGRAMAS.md).

## 4. A tempestade: o dia em que o banco parou

Em **17/11/2026** o banco gratuito na nuvem bloqueou por estourar a cota de transferência. O Radar ficou fora do ar por cerca de **22 horas**, até ser restaurado em outro provedor (Azure) no dia 18.

Ninguém perdeu dados, porque havia backup, mas a lição ficou: um sistema que o time usa todo dia **não pode depender de um plano gratuito de terceiros**, nem de contas espalhadas em vários serviços que ninguém mapeou inteiras. Dali em diante o projeto passou a tratar disponibilidade, backup testado e dependências como assunto de primeira classe.

## 5. A virada: o Radar vai para dentro de casa

A empresa tinha um servidor próprio. A decisão, consolidada em dezembro, foi trazer o Radar para ele. Em **16/12/2026** a produção passou para o servidor `srv-radar-prevendas`, na intranet, com:

- **Banco PostgreSQL 17 local**, com os dados migrados (1.102 oportunidades e as chaves de API preservadas).
- **Login local** por e-mail e senha (senhas só guardadas como hash), em vez de depender de um serviço externo de identidade.
- **Tarefas agendadas no próprio servidor** (e-mails, expurgo, backup, painel de status), no lugar de rotinas na nuvem.
- **Backup local a cada 6 horas** e cópia pelo Veeam da TI às 04:00, com 14 dias de retenção.
- **Painel de status aberto** (`/status/`) e verificação de saúde (`/healthz`), para qualquer pessoa ver se está tudo no ar.

Duas escolhas de desenho merecem destaque, porque explicam muita coisa do que veio depois.

**O servidor puxa, o GitHub nunca empurra.** Um código novo é empacotado no GitHub e publicado como versão. A cada 5 minutos o servidor pergunta "há versão nova?", confere a assinatura (SHA-256), faz backup, aplica as migrações, troca a versão e testa. Se falhar, volta sozinho para a anterior. Não existe porta aberta para o GitHub entrar na rede da empresa, nem máquina de CI com acesso ao servidor.

**Só uma porta aberta para a internet, e só para a API externa.** Quem usa o painel está na rede interna. Mas a outra aplicação que cria oportunidades está fora. Em vez de abrir o servidor, a empresa colocou na frente um *Worker* da Cloudflare ligado por um túnel de **saída**: ele repassa apenas GET e POST em `/api/externo/*`, e nada mais. O servidor continua sem nenhuma porta de entrada exposta.

Tudo isso está desenhado em [ARQUITETURA-ONPREM.md](ARQUITETURA-ONPREM.md).

## 6. O Radar passa a responder perguntas

Com os dados no lugar e a casa arrumada, surgiu uma pergunta nova: **a diretoria quer entender, sem abrir planilha nem pedir relatório, por que deixamos de disputar**.

Em **26/12/2026** nasceu a visão executiva: a aba Executiva mostra quanto valor foi barrado por cada motivo de No Go, quais certificações mais nos tiraram de disputas, quais concorrentes venceram e com que desconto, e o quanto os números são confiáveis (campos que faltam preencher).

Em seguida veio a ideia de deixar a **inteligência artificial consultar esses dados**. Surgiu o **MCP remoto**: uma porta somente leitura, dentro do próprio Radar, que um assistente de IA (Claude, por exemplo) usa para perguntar "quais oportunidades vencemos este ano?" ou pedir o resumo executivo. A IA não precisa instalar nada: aponta para uma URL e usa uma chave.

Surgiu também uma preocupação, e a solução está na própria chave. Há dois **perfis**:

| Perfil | O que enxerga | Para quem |
|---|---|---|
| **Diretoria** (executivo) | **Apenas o resumo executivo**: totais, motivos de No Go, concorrentes. Não vê oportunidades individuais, pessoas, margens nem custos | IA da diretoria, painéis |
| **Leitura completa** | Todas as oportunidades e campos, só leitura | Análises do time |

A chave é criada em *Administração → IA (MCP)*, aparece uma única vez e fica guardada só como hash. O perfil da diretoria é o padrão, de propósito: o caminho mais fácil é também o mais seguro. Como usar: [MCP-REMOTO.md](MCP-REMOTO.md) e [API-LEITURA.md](API-LEITURA.md).

### Quem alcança o MCP, e o que ainda precisa ser decidido

O MCP responde por **dois caminhos**:

- **Direto, na rede da empresa** (intranet ou VPN): `http://10.10.101.172/api/externo/mcp`. É o caminho de ferramentas que rodam na máquina da pessoa (Claude Code, Cursor, VS Code, Gemini CLI).
- **Pelo Worker público da Cloudflare**, em HTTPS, o mesmo que já recebe a API externa. Em 27/12/2026 conferimos com uma chamada real que ele repassa o MCP ao servidor e responde **401 sem chave**, ou seja, a porta existe e está trancada pela chave.

Isso muda a conversa sobre as IAs que rodam na nuvem do fornecedor (ChatGPT, Claude no navegador, Gemini, Manus). Elas não conseguem usar o endereço interno, nem com a VPN ligada, porque a chamada sai do datacenter deles. Mas o endereço público do Worker é alcançável por elas. O que **ainda não foi feito** é validar com um cliente real de cada fornecedor (cada um tem um jeito de enviar a chave), e **decidir**, como política de segurança, se o MCP deve mesmo ficar acessível pela internet. O perfil Diretoria ajuda: uma chave desse perfil, se vazar, só consegue ler o resumo executivo. Mesmo assim a decisão é da empresa e está no [ROADMAP](ROADMAP.md) (N42 e N43).
## 7. A disciplina: nada chega à produção fora do caminho

Quanto mais o Radar passou a importar, menos aceitável ficou a ideia de alguém (ou uma IA) mexer direto no código que roda em produção. Em 27/12/2026 a entrega ganhou regras explícitas, e as duas principais foram aplicadas no GitHub no mesmo dia.

```mermaid
flowchart LR
  A["Branch"] --> B["Pull request"]
  B --> C["CI: testes, build,<br/>acessibilidade, segurança"]
  C --> D["Revisão e merge<br/>(pessoa responsável)"]
  D --> E["Pacote on-prem<br/>(release assinada)"]
  E --> F{"Aprovação do deploy<br/>(ambiente onprem)"}
  F --> G["Servidor puxa e instala"]
  G --> H["Verificação /healthz"]
  H -.->|"falhou"| R["Reversão"]
```

- **A `main` é protegida:** só recebe código por pull request com o check de integração verde. Push direto é recusado pelo próprio GitHub.
- **O deploy tem porteiro:** a versão só vai para o servidor depois que a pessoa responsável a aprova, e só a `main` pode ser implantada.
- **A pessoa responsável revisa tudo** e é a única que faz o merge. O assistente de IA prepara a mudança, roda os testes e acompanha o CI, mas **nunca aprova** nem faz merge sem ordem expressa.
- **Segredos nunca passam por conversa:** senhas, chaves e tokens são digitados por quem tem a autoridade, e nunca pelo assistente.
- **Mudança destrutiva no banco não segue o caminho comum:** exige pedido explícito e janela combinada.

A esteira completa, com os papéis e as lacunas ainda abertas, está em [GOVERNANCA-ENTREGA.md](GOVERNANCA-ENTREGA.md).

## 8. O que o Radar é hoje

| Pergunta | Resposta |
|---|---|
| Onde roda? | Servidor da empresa `srv-radar-prevendas`, `http://10.10.101.172`, só na intranet/VPN |
| Quem usa? | O time de pré-vendas (cadastro e análise), a gestão (visão executiva), outros sistemas (API) e assistentes de IA (MCP) |
| Onde estão os dados? | PostgreSQL 17 no mesmo servidor, com backup a cada 6 horas e cópia do Veeam |
| Como entra gente? | Login local por e-mail e senha; perfis administrador, editor e visualizador |
| Como entra código novo? | Branch, pull request, CI verde, revisão, pacote, aprovação do deploy, e o servidor puxa |
| Como volta atrás? | `reverter.sh` volta o código e trava novos deploys até a correção |
| Qual a versão no ar? | Veja `versao` em `/healthz` (em 27/12/2026: `onprem-24-8979aee`) |

## 9. O que ainda falta (e por que importa)

| Tema | Por que importa | Onde acompanhar |
|---|---|---|
| **HTTPS interno** | Hoje a senha trafega sem criptografia dentro da rede. É um risco aceito e documentado, a ser resolvido com DNS e certificado da TI | N41 |
| **IA na nuvem** | Decidir se o MCP fica acessível pela internet (o Worker já o repassa, com chave) e validar com ChatGPT, Gemini e Claude no navegador | N42, N43 |
| **Alertas de saúde** | Hoje o painel `/status/` mostra o estado, mas ninguém é avisado se algo cair de madrugada | N14 |
| **Esteira mais forte** | O empacotamento ainda não consulta o resultado do CI; o sistema antigo ainda gera um job "Production" que precisa ser desativado | N47 |
| **Vulnerabilidades de dependências** | Há alertas do Dependabot em triagem | N37 |
| **Monitoramento de licitações** | O monitor automático (PNCP) está pronto, mas desligado | seção de monitoramento do ROADMAP |

## 10. O fio que liga tudo

Se a história tivesse uma frase, seria esta: **cada passo trocou uma dependência frágil por algo que a empresa controla e consegue explicar.** A planilha deu lugar ao banco. O banco gratuito deu lugar ao servidor da empresa. A senha de terceiros deu lugar ao login local. O deploy empurrado deu lugar ao deploy puxado e aprovado. E a IA entra por uma porta estreita: somente leitura, com a chave certa para o público certo.

Para continuar a história, comece pelo [ROADMAP](ROADMAP.md), que mostra o que foi entregue e o que vem a seguir, ordenado por criticidade.
