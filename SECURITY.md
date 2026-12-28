# Política de segurança

O Radar Pré-Vendas é uma ferramenta **interna** da CTC. O repositório é público, então **nenhum segredo, dado real de oportunidade, planilha, dump ou backup pode ser versionado** (há testes automáticos que barram isso).

## Versão suportada
Só a `main` (a versão em produção no servidor da empresa, hoje o pacote onprem-24, `8979aee`). Correções entram por Pull Request; o deploy exige aprovação no environment `onprem` do GitHub e é puxado pelo servidor (ver [`docs/GOVERNANCA-ENTREGA.md`](docs/GOVERNANCA-ENTREGA.md)).

## Como reportar uma vulnerabilidade
- **Não abra uma issue pública.** Use *Security → Report a vulnerability* neste repositório (aviso privado do GitHub) ou fale diretamente com o responsável pelo projeto, pelo canal interno da CTC.
- Informe o que foi encontrado, como reproduzir e o impacto. Não inclua dados reais nem credenciais no relato.
- O responsável confirma o recebimento e informa o andamento. Correções críticas (vazamento de dados, acesso indevido) têm prioridade sobre qualquer outra entrega.

## Como o sistema se protege
- **Rede:** o servidor (`10.10.101.172`, HTTP) só é acessível pela intranet/VPN. A única entrada pela internet é o Cloudflare Worker `radar-api-externa` + túnel, que só repassa `GET` e `POST` em `/api/externo/*` (API externa e MCP remoto), sempre com chave.
- **Acesso:** login local (e-mail + senha com hash scrypt). A API **falha fechada**: sem sessão válida nada passa (testado rota a rota em `functions/api/seguranca.test.ts`).
- **Perfis:** administrador, editor e visualizador; a regra mora no banco (funções `SECURITY DEFINER`), não só na tela.
- **Chaves da API externa:** `rdr_...`, uma por aplicação, com escopo `escrita`, `leitura` ou `executivo` (este último enxerga apenas o resumo executivo), guardadas só como hash; criação e revogação na tela de Administração.
- **Escritas:** exigem o cabeçalho anti-CSRF e origem do próprio site.
- **Banco (PostgreSQL 17 local):** papéis de **mínimo privilégio** (`radar_app`, `radar_leitor`, `radar_owner` só para migrações, entre outros), escuta apenas local, senhas longas e aleatórias, RLS nas tabelas. Funções de escrita **não** são executáveis por `PUBLIC`. Conferir sempre depois de aplicar migrações.
- **Segredos:** em `/etc/radar/` no servidor (`root:radar`, modo 0640) e nos segredos do GitHub e do Cloudflare; nunca no código, em logs, em issues ou em chats. Os logs do GitHub são públicos: os workflows imprimem apenas contagens.
- **Entrega:** `main` protegida por ruleset (PR e checks obrigatórios), merge por revisor, aprovação do deploy por revisor obrigatório, reversão por `reverter.sh`.
- **Cadeia de suprimentos:** actions de terceiros presas a commit (SHA), Dependabot, revisão de dependências no PR, `npm audit` e verificação de assinaturas no CI, CodeQL.
- **Backups:** `pg_dump` local 4 vezes ao dia (criptografia AES-256 opcional) mais cópia pelo Veeam, retenção de 14 dias. Ver [`docs/BACKUP.md`](docs/BACKUP.md).

## Riscos conhecidos e decisões
- A comunicação interna é **HTTP** (sem TLS) na intranet/VPN; HTTPS depende de DNS e certificado da TI ([`docs/ONPREM-PEDIDO-TI.md`](docs/ONPREM-PEDIDO-TI.md)).
- A senha do backup (`backup.pass`) precisa de custódia no cofre da empresa, com 2 pessoas. Sem ela o backup criptografado não abre.
- O MCP remoto também é alcançável pelo Worker público, com a chave Bearer; o perfil Diretoria limita o que a chave enxerga. Expor ou não a uma IA em nuvem é decisão de segurança ainda aberta (ver [`docs/MCP-REMOTO.md`](docs/MCP-REMOTO.md)).
- Pendências de endurecimento abertas estão no [`docs/ROADMAP.md`](docs/ROADMAP.md) e em [`docs/ONPREM-VIRADA.md`](docs/ONPREM-VIRADA.md).

## Se um segredo vazar
1. Troque o segredo imediatamente (senha do papel no PostgreSQL, token, chave) e atualize o arquivo em `/etc/radar/` ou o segredo no GitHub/Cloudflare (passo a passo em [`docs/OPERACAO.md`](docs/OPERACAO.md)).
2. Revogue o que foi exposto (chaves da API externa em Administração, tokens de serviço).
3. Registre o ocorrido em `docs/` (data, o que vazou, o que foi trocado, causa e prevenção), sem repetir o segredo.