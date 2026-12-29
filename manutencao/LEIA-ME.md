# Manutenção Mr. Capas — sistema em uso (`/manutencao/`)

Esta pasta é o **sistema novo de Manutenção**, separado do financeiro. O que já funciona:
login por usuário e senha, três perfis (Admin, Vendedor, Técnico), cadastro das **tags de serviço**,
criação de acessos pelo admin, a **abertura da OS** com numeração por loja e o **andamento**: o técnico assume,
põe em reparo e descreve o serviço; orçamentos sucessivos, observações e histórico; os **anexos** no Google
Drive; e o **fechamento**: peças com comprovante, pagamentos do cliente, DOC da venda e a entrega em dois
passos; os **documentos impressos** que o cliente assina; e o **acerto semanal do técnico**; e a **migração** dos
serviços do controle antigo.

Esta é a pasta **em uso pelas lojas**: `https://www.mrcapas.com.br/manutencao/`.

> **Só existe um banco de dados.** A pasta `/manutencao-teste/` é a cópia de trabalho, onde eu mexo antes de
> trazer as mudanças para cá — mas ela aponta para **este mesmo** banco Firebase. Ou seja: o que for feito lá
> é real, mexe nas mesmas OS. Não existe mais um lugar seguro para experimentar. Se um dia você quiser um,
> é só pedir que eu monto um segundo projeto Firebase só para isso.

## Arquivos

- `index.html` — a página inteira (um arquivo só).
- `regras.json` — regras de segurança do Realtime Database. Negam tudo, menos o que já existe:
  `usuarios`, `tags`, `os` (com orçamentos, observações e histórico), `os_sensivel` e `contadores`. **Sempre que este arquivo mudar, cole o conteúdo
  novo em Realtime Database → Regras → Publicar**, senão o sistema passa a receber "permission denied".
- `anexos.gs` — o Apps Script que guarda os arquivos na pasta privada do Drive (veja abaixo).
- `../testes/` — oito baterias, 989 verificações no total, que rodam contra esta página e contra a de trabalho:
  `regras-manutencao` (420), `manutencao-base` (191), `fechamento` (83), `fechamento-regras` (81),
  `impressos` (69), `pagamento` (64), `migracao` (51) e `pagamento-regras` (30).
  Para rodar cada uma: `node testes/<nome>.test.js`. Para apontá-las a esta pasta em vez da de trabalho:
  `PAGINA=/caminho/manutencao/index.html node testes/<nome>.test.js`.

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
   `https://www.mrcapas.com.br/manutencao/#primeiro-acesso`, digite nome, usuário (`admin`) e uma senha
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

- A configuração do Firebase (`manutencao-mrcapas-teste`) já está preenchida em `FIREBASE_CONFIG`. O nome do
  projeto ficou com "-teste" por ter nascido assim; é o banco de verdade do sistema.
- Eu mexo primeiro em `/manutencao-teste/` e só trago para cá quando você pedir (commit e push só por pedido seu).
- Se o login der erro de "domínio não autorizado": *Authentication* → *Configurações* → *Domínios autorizados*
  → adicionar `www.mrcapas.com.br`.

## Como conferir que funcionou

1. Abrir `https://www.mrcapas.com.br/manutencao/` (aqui **não** aparece faixa laranja; ela só sai na cópia de trabalho).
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

## Anexos no Google Drive

Os arquivos da OS (fotos e vídeo do estado, comprovantes, folhas assinadas) **não** ficam no banco: ficam
numa pasta privada do Drive da empresa. A página nunca fala com o Drive direto — ela manda o arquivo para um
Apps Script, que roda com a conta dona da pasta.

Quem pode enviar e ler: só quem está logado no sistema. O script não tem senha própria. Ele pega o token do
Firebase que a página manda e pergunta ao próprio banco se aquele token é de um usuário ativo e se ele pode
ler aquela OS. Se as regras disserem não, o script recusa. É a mesma porta do resto do sistema.

### Passo a passo (uma vez só)

1. **Criar a pasta.** No Drive da conta da empresa, crie uma pasta, por exemplo `Manutenção — anexos`.
   Não compartilhe com ninguém. Abra a pasta e copie o id: é o trecho depois de `/folders/` no endereço.
2. **Criar o script.** Vá em https://script.google.com → *Novo projeto*. Apague o conteúdo e cole o arquivo
   `anexos.gs` desta pasta.
3. **Preencher o começo do script.** Em `PASTA_RAIZ`, cole o id da pasta do passo 1. Confira se `BANCO` é o
   endereço do Realtime Database do projeto de teste. Salve.
4. **Publicar.** *Implantar* → *Nova implantação* → tipo *App da Web*.
   - *Executar como*: **eu** (a conta dona da pasta).
   - *Quem pode acessar*: **qualquer pessoa**. Isso é necessário porque quem chama é o navegador do vendedor,
     que não está logado no Google — a segurança vem do token do Firebase, conferido dentro do script.
   - Autorize quando o Google pedir (ele vai avisar que o app não é verificado; é seu).
   - Copie o endereço que termina em `/exec`.
5. **Colar o endereço na página.** Me mande esse endereço que eu preencho `ANEXOS_URL` no `index.html`,
   ou troque você mesmo a linha `const ANEXOS_URL = 'PREENCHER';` no começo do script da página.

### Como conferir

Abra uma OS → aba *Anexos* → escolha *Foto do estado*, mande uma foto do celular e veja se ela aparece na
lista. Clique em *Abrir*: a foto tem que aparecer na própria página. Depois confira no Drive que o arquivo
caiu em `Manutenção — anexos / bac / BAC-2026-0001` (ou a loja e o número que você usou).

### Limites deste caminho

- Até 12 MB por arquivo. Fotos são reduzidas para no máximo 1600 px antes de subir, então uma foto de celular
  fica em torno de algumas centenas de KB. Vídeo entra inteiro: grave curto.
- Anexo não se apaga pelo sistema.
- O endereço do script é público: qualquer um pode chamá-lo, mas sem um token válido do sistema ele recusa.
  Se um dia esse endereço vazar e começar a receber chamadas à toa, dá para republicar o script num endereço
  novo e trocar a `ANEXOS_URL`.
- O Apps Script tem cota diária por conta. Para o volume das lojas sobra, mas se um dia estourar, o aviso
  aparece como erro ao anexar.

## Regras do banco: republicar depois desta etapa

O arquivo `regras.json` mudou com o fechamento (peças, pagamentos, DOC da venda, os dois passos e a trava
depois de fechada). **Enquanto você não publicar a versão nova no console, a tela de fechamento vai dar
"permissão negada".** O caminho é o mesmo do passo 4 acima: *Realtime Database* → *Regras* → apagar tudo →
colar `regras.json` → *Publicar*. Se quiser, eu faço isso com você pelo navegador, conferindo tamanho e
soma de verificação antes de publicar, como das outras vezes.

## Como o fechamento funciona

Quem fecha é o vendedor da loja (ou o admin); o técnico vê a aba mas não mexe nela. A aba *Fechamento*
mostra o que ainda falta e só libera o passo 1 quando tudo está em dia:

1. **Serviço concluído e descrito** pelo técnico.
2. **Peças**: nome, custo e o comprovante de pagamento anexado. Obrigatório quando o serviço tem tag
   "com peça". Metade do custo entra no acerto do técnico, na etapa do pagamento. **O técnico registra a
   peça pela aba Anexos**: ao escolher o tipo "Comprovante da peça", o formulário pede qual é a peça e
   quanto custou, e grava as duas coisas de uma vez — o comprovante nunca fica solto, sem valor. A loja
   também registra, pelo bloco de peças da aba Fechamento.
3. **Valor final**: por padrão é o do último orçamento; se for diferente, a tela exige a observação.
4. **Pagamentos do cliente**: data, valor e forma. O sinal da abertura já conta no total. PIX e cartão
   pedem o código da transação e o comprovante; em dinheiro não há. A soma precisa fechar com o valor final.
5. **DOC da venda no PDV**: número único por loja, digitado à mão (o sistema não conversa com o PDVNET).
6. **Passo 1 — entrega**: registra a entrega e põe a OS em *Aguardando assinatura*. Daí em diante
   valor, pagamentos, peças e DOC não mudam mais.
7. **Passo 2 — folha assinada**: anexa a foto da Ordem de Entrega assinada e fecha a OS.

Depois de fechada, nada mais entra na OS: nem observação, nem anexo, nem mudança de status. A única exceção é
a **reabertura pelo admin**, no card *Andamento*: enquanto o técnico não tiver sido pago por essa OS, o admin
pode reabri-la com um motivo. Ela volta para *Pronto*, a entrega e a folha assinada são desfeitas, e valor,
pagamentos, peças e DOC voltam a aceitar correção. Os anexos e o histórico continuam — a reabertura e o motivo
entram no histórico. Depois do acerto semanal com o técnico, não reabre mais, nem pelo admin.

## Documentos impressos

Duas folhas A4, montadas a partir da própria OS e impressas pelo navegador (não há PDF nem servidor no meio):

- **Ordem de Serviço** — o que o cliente assina ao deixar o aparelho: dados dele, aparelho, defeito, estado de
  entrada, espaço para desenhar o padrão ou escrever o PIN, serviço, orçamento, prazo, sinal e as oito
  declarações. Sai pelo botão na aba *Resumo* da OS.
- **Ordem de Entrega** — o que ele assina ao receber de volta: serviço realizado, total, lista de pagamentos
  (com o sinal), garantia e as quatro declarações, com as assinaturas do cliente, do técnico e do vendedor.
  Sai sozinha quando o passo 1 do fechamento é registrado, e o botão do card reimprime quando precisar.

Só admin e vendedor imprimem; o técnico não vê os botões nem consegue gerar a folha, porque os documentos
levam o CPF ou RG do cliente. O rodapé traz a razão social, o CNPJ e o endereço da **loja que atendeu** —
são três CNPJs diferentes, e o `DADOS_LOJA`, no alto do arquivo, é onde isso fica. O nome que aparece para o
cliente é só "Mr. Capas"; Centro, Open e Bacaxá são divisões internas e não entram no documento.

O prazo de garantia é a constante `GARANTIA_DIAS`, hoje em 90 dias — o mínimo que o Código de Defesa do
Consumidor manda para serviço durável. **O texto das declarações e da garantia ainda precisa passar pela
ESCAP ou por um advogado**: eu não sou advogado e o que está aí é um ponto de partida.

## Acerto semanal do técnico

A semana vai de **sábado a sexta** e é identificada pela sexta que a fecha. Uma OS entra na semana em que foi
**fechada**, e só depois de fechada com todos os comprovantes. O técnico recebe **metade de (valor final −
peças)**; quando o centavo não divide certo, o arredondamento fica a favor dele.

- **Admin → Pagamento do técnico**: escolhe o técnico e a semana, vê as OS liberadas com a conta aberta
  (valor, peça, lucro dividido, metade), marca as que vai pagar, confere os débitos e registra o pagamento
  com data e forma. Pagar só parte da semana pede confirmação; as não marcadas continuam liberadas e
  aparecem no acerto seguinte. No fim, um resumo pronto para você lançar a saída no financeiro — o sistema
  de Manutenção **não cria a saída sozinho**.
- **Técnico → Meus recebimentos**: o que vai receber na semana, as OS liberadas com a conta de cada uma, os
  débitos a descontar, a previsão das que ainda não fecharam e, na aba *Pagas*, os acertos já feitos.

**Débitos** são lançados pelo admin na própria tela, com motivo, valor e, se houver, o número da OS — é como
entram a peça não estornada de uma OS sem conserto e a peça nova de um retorno em garantia. Eles são sempre
descontados, mesmo quando só parte da semana é paga, do mais antigo para o mais novo; o que não couber fica
para o acerto seguinte.

Ao pagar, tudo vai numa gravação só: o acerto em `acertos/<técnico>`, o carimbo `acertoTecnico` em cada OS e
o abatimento de cada débito. O acerto não pode ser alterado nem apagado depois, e uma OS carimbada não entra
noutro acerto. É esse carimbo que fecha a reabertura da OS pelo admin.

## Migração dos serviços antigos

Em *Acessos* → **Migrar serviços antigos** (ou direto em `#migracao`; fica fora do menu porque roda uma vez
só). O admin cola a lista em JSON, escolhe o técnico, confere a prévia e grava. Cada serviço vira uma **OS de
histórico**: nasce fechada, marcada no nó `migrada`, sem anexo, sem DOC da venda e sem CPF do cliente. O custo
da peça fica em `migrada.pecasCent`, porque não há comprovante para apontar, e entra normalmente na conta do
técnico. As marcadas como já pagas recebem um carimbo `acertoTecnico` começando por `migrado-` e por isso não
aparecem no acerto; as pendentes entram no próximo acerto como qualquer outra.

Cada item do JSON precisa de: `loja` (bac, ara ou opn), `cliente`, `aparelho`, `servico`, `entrada` e
`conclusao` (AAAA-MM-DD), `valorCent`, `pecaCent`, `pago` (true/false) e `origem` (financeiro ou planilha).
Opcionais: `telefone`, `sextaAcerto` e `observacao`. A tela recusa a lista inteira se qualquer item estiver
fora do formato, e diz qual.

A numeração sai do mesmo contador das OS normais, uma por vez, então os números ficam em sequência por loja
e as OS novas continuam de onde a migração parou.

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
- O código da transação (PIX e cartão) é único no sistema todo, e o DOC da venda é único por loja: o banco
  recusa o segundo lançamento com o mesmo número. Se você corrigir um DOC antes da entrega, o número antigo
  fica reservado e não pode ser reaproveitado.
- Pagamento lançado errado: só o admin tira, e só antes da entrega. Peça registrada errada, idem.
- O banco confere a soma dos pagamentos contra o valor final, mas não consegue contar quantas peças a OS
  precisa ter: essa parte (tag "com peça" sem nenhuma peça registrada) é travada pela tela.
- A impressão depende do navegador do computador ou do celular. No celular costuma abrir a tela de
  compartilhar, de onde dá para salvar em PDF ou mandar para a impressora.
- A senha de desbloqueio continua fora do sistema: o cliente escreve ou desenha no papel, e nada disso é
  guardado no banco.
- O pagamento não gera a saída no financeiro: isso continua sendo lançado à mão, com o resumo que a tela mostra.
- Corrigir um acerto pago não dá: o acerto é definitivo. Um erro se acerta com um débito (ou com uma OS a mais)
  no acerto seguinte.
- O histórico da OS não registra o pagamento, porque a OS fechada está travada para escrita. Quem guarda isso é
  o `acertoTecnico` da OS e o próprio acerto.
- "Retorno em garantia" ainda não é um estado da OS: por ora ele entra como um débito com o número da OS no
  motivo.
- A migração não tem desfazer. Se precisar refazer, apague as OS migradas pelo console do Firebase antes de
  rodar de novo — senão elas entram duas vezes, com números diferentes.
- A OS de histórico não tem estado de entrada, defeito separado do serviço, nem comprovante nenhum: o que o
  controle antigo guardava era só cliente, aparelho, serviço, valor e peça.
- Reabrir não apaga nada do que já foi registrado: anexos, orçamentos, observações e histórico ficam. O DOC
  da venda volta a ser editável, e o número antigo continua reservado naquela loja.
