# Manutenção Mr. Capas — ambiente de teste (Etapa 1: base)

Esta pasta é o **sistema novo de Manutenção**, separado do financeiro. Ainda é só o esqueleto:
login por usuário e senha, três perfis (Admin, Vendedor, Técnico), cadastro das **tags de serviço** pelo admin
e a lista de acessos. A abertura da OS e o resto do fluxo vêm nas próximas etapas.

Nada daqui vai para `/manutencao/` (produção) sem o dono pedir. Enquanto isso, tudo roda só em
`/manutencao-teste/`, com um banco Firebase **de teste, novo e vazio**. Não use dados reais de clientes nele.

## Arquivos

- `index.html` — a página inteira (um arquivo só).
- `regras.json` — regras de segurança do Realtime Database desta etapa. Tudo fica negado, exceto `usuarios` e `tags`.
- `../testes/regras-manutencao.test.js` — 77 verificações das regras (`node testes/regras-manutencao.test.js`).
- `../testes/manutencao-base.test.js` — 61 verificações da página no navegador, com Firebase simulado
  (`node testes/manutencao-base.test.js`).

## O que só você pode fazer (console do Firebase)

Eu não digito senhas nem mexo na sua conta. Estes passos são seus, uma vez só.

1. **Criar o projeto de teste.** Em https://console.firebase.google.com → *Adicionar projeto*.
   Nome sugerido: `manutencao-mrcapas-teste`. Pode desligar o Google Analytics.
   Use a conta Google que você quiser que seja dona do sistema de Manutenção
   (o financeiro está em outra conta; as duas podem ser a mesma ou não, é escolha sua).
2. **Ligar o login.** *Authentication* → *Vamos começar* → *E-mail/senha* → ativar o primeiro botão
   ("E-mail/senha"). Não precisa ativar "Link por e-mail".
3. **Criar o banco.** *Realtime Database* → *Criar banco de dados*. Escolha **modo bloqueado**
   (não escolha "modo de teste"). Copie o endereço que aparece no topo, no formato
   `https://…firebasedatabase.app`.
4. **Colar as regras.** Ainda em *Realtime Database* → aba *Regras* → apague tudo, cole o conteúdo de
   `regras.json` → *Publicar*.
5. **Criar o primeiro admin, pelo próprio sistema.** Com a página publicada, abra
   `https://www.mrcapas.com.br/manutencao-teste/#primeiro-acesso`, digite nome, usuário (`admin`) e uma senha
   (mínimo 8 caracteres, duas vezes) e clique em *Criar administrador*. A senha é digitada só por você.
   Isso só funciona enquanto o sistema não tem nenhum usuário: depois do primeiro, as regras do banco recusam
   (e a página apaga o login que chegou a ser criado). Se preferir o caminho manual, dá para criar o usuário
   em *Authentication* e o cadastro em `usuarios/<UID>` direto no console.
6. **Usuários de teste (opcional, mas ajuda a conferir os perfis).** Repita o passo 5 para um técnico
   (`emerson@mrcapas.local`, `perfil` = `tecnico`) e um vendedor (`gabrielly@mrcapas.local`, `perfil` = `vendedor`).
   Para esses dois, acrescente `lojas` com as lojas permitidas, por exemplo `lojas/bac` = `true`
   (chaves das lojas: `bac` = Bacaxá, `ara` = Araruama Centro, `opn` = Open Mall).
7. **Pegar a configuração da página.** *Configurações do projeto* (engrenagem) → *Seus apps* → ícone `</>` (Web)
   → registre o app (nome qualquer, sem Hosting) → copie os 4 valores de `firebaseConfig`:
   `apiKey`, `authDomain`, `databaseURL` e `projectId`. **Esses valores não são segredo**
   (quem protege os dados é o login + as regras), então podem ser colados no chat.

## Depois disso

- A configuração do projeto de teste (`manutencao-mrcapas-teste`) já está preenchida em `FIREBASE_CONFIG`.
  (hoje está `'PREENCHER'`, e a página mostra "Banco ainda não configurado").
- Quando você pedir, eu publico a página em `/manutencao-teste/` do site (commit e push só por pedido seu).
- Se o login der erro de "domínio não autorizado": *Authentication* → *Configurações* → *Domínios autorizados*
  → adicionar `www.mrcapas.com.br`.

## Como conferir que funcionou

1. Abrir `https://www.mrcapas.com.br/manutencao-teste/` (a faixa laranja "Ambiente de teste" tem que aparecer).
2. Entrar com `admin` e a senha do passo 5 → devem aparecer 4 abas: Ordens de serviço, Pagamento do técnico, Tags de serviço, Acessos.
3. Em *Tags de serviço* → *Carregar as tags padrão* → 6 com peça e 5 sem peça.
4. Entrar como técnico → só 2 abas (Minhas OS, Meus recebimentos). Como vendedor → só Ordens de serviço.
5. Um usuário com `ativo` = `false`, ou que existe no Authentication mas não em `usuarios/`, vê "Sem acesso".

## Limites desta etapa (de propósito)

- Os usuários ainda são criados no console. A criação por dentro do sistema (com troca de senha) chega depois.
- Tag desativada some para a loja, mas continua valendo nas OS que já a usam; não existe apagar tag.
- Nenhum dado de cliente é gravado ainda. Quando a Etapa 2 chegar, CPF/RG/e-mail ficarão em um nó separado,
  que o técnico não consegue ler (as regras dessa parte serão escritas e testadas antes).
