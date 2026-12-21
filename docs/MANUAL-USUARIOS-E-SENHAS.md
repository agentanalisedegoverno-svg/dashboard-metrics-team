# Manual: criar usuário e redefinir senha no Radar Pré-Vendas

Vale para o servidor da CTC (`http://10.10.101.172`), que usa **login local**: cada pessoa entra com **e-mail e senha**, e o **perfil** (administrador, editor ou visualizador) fica no banco de dados. Não há Microsoft/Entra nem certificado.

## 1. Como funciona

- **Perfil** (o que a pessoa pode fazer) fica na tabela de usuários, na tela *Administração → Usuários e perfis*.
- **Senha** (a prova de que a pessoa é ela) fica em outra tabela, guardada **só como hash** (scrypt). Ninguém consegue ler a senha, nem o administrador, nem quem mantém o banco.
- Para entrar, a pessoa precisa de **as duas coisas**: estar cadastrada e ativa em *Usuários e perfis* **e** ter uma senha definida.

| Perfil | Pode |
|---|---|
| Administrador | Tudo: cadastra, edita, arquiva, gerencia listas, perfis, chaves de API e senhas |
| Editor | Cadastra e edita (não arquiva nem administra) |
| Visualizador | Somente consulta (exige e-mail) |

Páginas de acesso (todas em `http://10.10.101.172`): `/auth/login` (entrar), `/auth/senha` (trocar a própria senha; também em **Trocar minha senha**, no canto superior direito do Radar) e `/auth/logout` (**Sair**). A senha temporária de outra pessoa é gerada **dentro do Radar**, em *Administração → Usuários e perfis*, pelo botão **Redefinir** da linha da pessoa (só administradores veem e usam).

## 2. Criar um novo usuário (administrador)

**Passo 1: cadastrar a pessoa**
1. Entre no Radar como administrador.
2. Abra **Administração → Usuários e perfis**.
3. Clique em **Adicionar usuário** e preencha:
   - **Nome** (como aparece nas telas);
   - **E-mail** (`nome@ctctech.com.br`): é o que a pessoa digita para entrar. Obrigatório para Visualizador e para receber cartões do Planner;
   - **Perfil**: Administrador, Editor ou Visualizador. O padrão é **Visualizador** (menor privilégio); dê mais acesso só se for necessário;
   - **Pré-vendas**: marque se a pessoa aparece como responsável (analista) nas oportunidades.
4. Clique em **Salvar**.

**Passo 2: gerar a senha temporária**
1. No Radar, ainda em **Administração → Usuários e perfis**, localize a pessoa e clique em **Redefinir** (coluna *Senha*).
2. Confirme em **Gerar senha temporária**. Ela aparece **uma única vez** na janela: clique em **Copiar**.
3. Entregue à pessoa por um canal seguro (pessoalmente, ou mensagem direta; nunca em grupo).

**Passo 3: primeiro acesso da pessoa**
1. A pessoa abre `http://10.10.101.172` (rede interna ou VPN), entra com o e-mail e a senha temporária.
2. O sistema obriga a **definir a própria senha** (`/auth/senha`): mínimo de 10 caracteres, não pode ser o e-mail nem repetição de caracteres.
3. A senha temporária deixa de valer.

**Alternativa pelo servidor** (se nenhum administrador conseguir entrar, ou para o primeiro administrador): em um terminal do servidor,
```
sudo radar-senha pessoa@ctctech.com.br
```
A senha é pedida no terminal e não aparece na tela. A pessoa precisa já estar cadastrada, ativa e com e-mail em *Usuários e perfis*.

## 3. Redefinir a senha (esqueci a senha)

**Caso 1: a pessoa esqueceu**
1. Ela avisa um administrador. Não existe "esqueci minha senha" por e-mail.
2. O administrador abre *Administração → Usuários e perfis*, clica em **Redefinir** na linha da pessoa e gera uma **nova senha temporária**.
3. A pessoa entra com ela e define a própria senha em `/auth/senha`.

**Caso 2: a pessoa quer trocar a própria senha**
1. Logada, abre `http://10.10.101.172/auth/senha`.
2. Informa a senha atual e a nova (mínimo de 10 caracteres).

**Caso 3: nenhum administrador consegue entrar**
No servidor: `sudo radar-senha admin@ctctech.com.br` (define a senha direto).

## 4. Mudar o perfil, desativar ou reativar

*Administração → Usuários e perfis*:
- **Perfil:** troque na coluna **Perfil**. Vale **na hora**, na próxima ação da pessoa.
- **Desativar:** desmarque **Ativo**. A pessoa não consegue mais entrar. Se já tinha a tela aberta, a sessão vale até expirar (**8 horas**).
- **Reativar:** marque **Ativo** de novo. A senha anterior continua valendo.
- Ninguém altera o **próprio** perfil nem se desativa: peça a outro administrador.
- Para tirar alguém de um grupo, mude o perfil dela. Quem não está na lista entra como Editor, por isso o ideal é cadastrar todas as pessoas.

## 5. Proteções e limites

- **5 tentativas erradas por e-mail** e **30 por endereço**, em 10 minutos, bloqueiam a entrada temporariamente. Espere e tente de novo.
- A mensagem é a mesma para e-mail inexistente e senha errada (não revela quem tem conta).
- A sessão dura 8 horas. Depois disso, é preciso entrar de novo.
- A senha trafega em HTTP dentro da rede interna/VPN. Por isso o acesso é restrito a essas redes.

## 6. Problemas comuns

| Sintoma | O que fazer |
|---|---|
| "E-mail ou senha incorretos" com dados certos | a pessoa está inativa ou sem e-mail em *Usuários e perfis*, ou ainda não tem senha: gere a temporária em *Administração → Usuários e perfis → Redefinir* |
| Bloqueio por tentativas | aguarde 10 minutos |
| Pede para trocar a senha toda vez | a senha ainda é a temporária: defina a própria em `/auth/senha` |
| Página não abre | confirme que está na rede interna ou na VPN e use exatamente `http://10.10.101.172` (não `https`) |
| Botão **Redefinir** desabilitado | a pessoa está inativa, sem e-mail ou é você mesmo (para a sua use **Trocar minha senha**) |

## 7. Referência técnica

Configuração (`/etc/radar/radar.env`): `AUTENTICACAO=local` e `URL_PUBLICA=http://10.10.101.172`. Detalhes de implementação e segurança em [ONPREM.md](ONPREM.md) (seção 6.1.1). Na virada, a cópia do banco **não pode apagar as senhas** (tabela `credenciais_locais`): veja [ONPREM-VIRADA.md](ONPREM-VIRADA.md).
