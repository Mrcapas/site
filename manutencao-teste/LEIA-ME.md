# Manutenção Mr. Capas — ambiente de teste (Etapas 1 a 3)

Esta pasta é o **sistema novo de Manutenção**, separado do financeiro. O que já funciona:
login por usuário e senha, três perfis (Admin, Vendedor, Técnico), cadastro das **tags de serviço**,
criação de acessos pelo admin, a **abertura da OS** com numeração por loja e o **andamento**: o técnico assume,
põe em reparo e descreve o serviço; orçamentos sucessivos, observações e histórico. A entrega em dois passos,
a impressão, as peças, os pagamentos do cliente e os anexos vêm nas próximas etapas.

Nada daqui vai para `/manutencao/` (produção) sem o dono pedir. Enquanto isso, tudo roda só em
`/manutencao-teste/`, com um banco Firebase **de teste, novo e vazio**. Não use dados reais de clientes nele.

## Arquivos

- `index.html` — a página inteira (um arquivo só).
- `regras.json` — regras de segurança do Realtime Database. Negam tudo, menos o que já existe:
  `usuarios`, `tags`, `os` (com orçamentos, observações e histórico), `os_sensivel` e `contadores`. **Sempre que este arquivo mudar, cole o conteúdo
  novo em Realtime Database → Regras → Publicar**, senão o sistema passa a receber "permission denied".
- `../testes/regras-manutencao.test.js` — 282 verificações das regras (`node testes/regras-manutencao.test.js`).
- `../testes/manutencao-base.test.js` — 174 verificações da página no navegador, com Firebase simulado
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
6. **Os outros acessos saem do próprio sistema.** Entrando como admin, a aba *Acessos* cria vendedor e técnico
   (nome, usuário, senha inicial, perfil e lojas), e ativa ou desativa quem já existe. O console não é mais
   necessário para isso. Cada pessoa troca a própria senha no botão *Minha senha*, no alto da tela.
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
4. Em *Acessos* → *Novo acesso*, criar um vendedor (com loja marcada) e um técnico. O admin continua logado.
5. Entrar com o acesso novo: o técnico vê 2 abas (Minhas OS, Meus recebimentos) e o vendedor só Ordens de serviço.
6. Em *Minha senha*, trocar a senha com a atual conferida.
7. Em *Ordens de serviço* → *Abrir OS*, abrir uma OS de teste. O número sai como `BAC-2026-0001`
   (ou a sigla da loja escolhida) e a OS aparece na lista.
8. Entrar como técnico e abrir a mesma OS: o CPF e o e-mail do cliente **não** aparecem.
9. Ainda como técnico: *Assumir e pôr em análise*, depois *Pôr em reparo*, depois *Marcar serviço concluído*
   (exige a descrição do serviço). A OS fica como Pronto e cada passo entra no histórico.
10. Na aba *Orçamentos*, lançar um valor novo com motivo: vale o último, e o anterior continua na lista.
11. Na aba *Observações*, escrever algo: fica com nome e hora e não se edita.
12. Como vendedor, confirmar que não aparecem os botões de reparo nem o de cancelar.
13. Um usuário com `ativo` = `false`, ou que existe no Authentication mas não em `usuarios/`, vê "Sem acesso".

## Limites desta etapa (de propósito)

- Não dá para apagar um acesso pelo sistema, só desativar (o histórico da pessoa fica nas OS).
- Se alguém esquecer a senha, não há como redefinir por aqui: crie um acesso novo e desative o antigo.
- Tag desativada some para a loja, mas continua valendo nas OS que já a usam; não existe apagar tag.
- CPF, RG e e-mail do cliente ficam em `os_sensivel`, separados da OS. As regras do banco impedem o técnico
  de ler esse nó, e a tela do técnico nem chega a pedir.
- Cliente, aparelho e número não mudam depois da abertura: as regras recusam. O que muda é o andamento
  (status, técnico, serviço realizado, orçamentos, observações, histórico).
- Quem anda com o reparo é o técnico da OS (ou o admin). O vendedor acompanha, lança orçamento, escreve
  observação e pode marcar sem conserto. Cancelar é só do admin, sempre com motivo.
- A OS fica com o técnico que a assume primeiro. Só o admin troca o técnico depois.
- Sem conserto e cancelada encerram a OS: nada mais muda nela. A reabertura pelo admin chega com o fechamento.
- Observações e histórico só entram, nunca mudam nem somem.
- OS abertas antes desta atualização não têm o orçamento da abertura na lista; a tela mostra isso
  como "não registrado" em vez de sumir com o valor.
- O número da OS vem de um contador por loja e ano (`contadores/<loja>/<ano>`), que anda de um em um.
  Se a gravação da OS falhar depois de reservar o número, aquele número fica sem uso; buraco na sequência
  é normal e preferível a número repetido.
- Valores ficam em centavos (`orcamentoCent`, `sinal.valorCent`) para não haver erro de arredondamento.
