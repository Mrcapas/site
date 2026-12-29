// Testes da tela de fechamento da OS (etapa 5) na página real, rodando no Chromium contra o
// Firebase falso. O dublê não aplica regras: a permissão é testada em fechamento-regras.test.js,
// e aqui cada gravação que a página monta é conferida contra as regras no fim do caso.
//   node testes/fechamento.test.js          (todos)
//   node testes/fechamento.test.js F3 F6    (só os que começam por esses códigos)
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, Servidor, abrirCliente } = require('./apoio.js');
const { permitido, permitidoUpdate } = require('./regras-avaliador.js');
const REGRAS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manutencao-teste', 'regras.json'), 'utf8'));

const PAGINA = process.env.PAGINA || path.join(__dirname, '..', 'manutencao-teste', 'index.html');
const URL = 'https://www.mrcapas.com.br/manutencao-teste/';
const htmlBase = fs.readFileSync(PAGINA, 'utf8')
  .replace(/(apiKey|authDomain|databaseURL|projectId): '[^']*'/g, "$1: 'teste'")
  // o endereço real do Apps Script nunca é chamado nos testes: vira o do dublê
  .replace(/const ANEXOS_URL = '[^']*'/, "const ANEXOS_URL = 'https://script.google.com/macros/s/teste/exec'");
const PNG2x2 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFUlEQVR4nGP8z8DwnwEJMKEJUMwBAG9IAjkGnDKhAAAAAElFTkSuQmCC', 'base64');

const filtros = process.argv.slice(2);
let ok = 0; const falhas = [];
const confere = (cond, msg) => { if (cond) ok++; else falhas.push(msg); };
const ANO = new Date().getFullYear();

function banco(srv) {
  srv.raiz.usuarios = {
    adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
    ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
    tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true } }
  };
  srv.contas = {
    'admin@mrcapas.local': { uid: 'adm', pw: 'senha-admin' },
    'gabrielly@mrcapas.local': { uid: 'ven', pw: 'senha-ven' },
    'emerson@mrcapas.local': { uid: 'tec', pw: 'senha-tec' }
  };
  srv.raiz.tags = {
    t1: { nome: 'Troca de tela', exigePeca: true, ativo: true },
    t2: { nome: 'Formatação', exigePeca: false, ativo: true }
  };
}

// uma OS pronta (serviço já descrito pelo técnico), com sinal de R$ 50 em dinheiro
function comOS(srv, extra) {
  const id = ANO + '-0030';
  srv.raiz.os = { bac: { [id]: Object.assign({
    numero: 'BAC-' + id, seq: 30, ano: ANO, loja: 'bac', status: 'pronto', criadaEm: 1765000000000,
    criadaPor: { uid: 'ven', nome: 'Gabrielly' }, cliente: { nome: 'Dona Marta', telefone: '(22) 98888-7766' },
    aparelho: { modelo: 'Moto G54', defeito: 'Não carrega', estado: 'Liga normalmente.' },
    tags: { t1: true }, orcamentoCent: 20000, prazo: '2030-01-10',
    sinal: { valorCent: 5000, forma: 'dinheiro' },
    tecnico: { uid: 'tec', nome: 'Emerson' },
    servicoFeito: { texto: 'Troquei a dock de carga.', em: 1765000100000, por: { uid: 'tec', nome: 'Emerson' } },
    orcamentos: { o0: { valorCent: 20000, motivo: 'Orçamento da abertura', prazo: '2030-01-10', em: 1765000000000, por: { uid: 'ven', nome: 'Gabrielly' } } }
  }, extra || {}) } };
  srv.raiz.os_sensivel = { bac: { [id]: { doc: '111.444.777-35' } } };
  return id;
}

const ID = ANO + '-0030';
const UOS = id => URL + '#os/bac/' + id;
const abrir = (browser, srv, opts = {}) => abrirCliente(browser, srv, 'c', opts.html || htmlBase, Object.assign({ semUsuario: true, url: URL }, opts));
const errosReais = c => c.erros.filter(e => !/Failed to load resource|ERR_FAILED|fonts\./.test(e));
const textoDo = (page, sel) => page.$eval(sel, e => e.textContent).catch(() => '');

// o Apps Script dos anexos, dublado: devolve um id novo a cada envio
async function dubleDrive(page) {
  await page.evaluate(() => {
    window.__pedidos = []; window.__n = 0;
    window.fetch = (url, opcoes) => {
      const corpo = JSON.parse(opcoes.body);
      window.__pedidos.push(corpo);
      if (corpo.acao === 'ler') return Promise.resolve({ json: () => Promise.resolve({ ok: true, nome: 'arquivo.jpg', mime: 'image/jpeg', base64: 'iVBORw0KGgo=' }) });
      window.__n++;
      return Promise.resolve({ json: () => Promise.resolve({ ok: true, id: 'drive-' + window.__n, nome: corpo.tipo + '-' + window.__n + '.jpg', mime: 'image/jpeg', bytes: 900 }) });
    };
  });
}

// confere que o que a página gravou num nó seria aceito pelas regras do banco
function regrasAceitam(codigo, srv, id, no, chave, auth) {
  const os = srv.raiz.os.bac[id];
  const valor = (os[no] || {})[chave];
  if (!valor) { falhas.push(`${codigo}: nada gravado em ${no}/${chave}`); return; }
  const antes = JSON.parse(JSON.stringify(srv.raiz));
  delete antes.os.bac[id][no][chave];
  const r = permitido(REGRAS, antes, { op: 'write', path: 'os/bac/' + id + '/' + no + '/' + chave,
    novo: valor, auth: { uid: auth }, agora: valor.em });
  confere(r === true, `${codigo}: as regras recusariam o ${no} que a página gravou: ${JSON.stringify(valor)}`);
}

// o pagamento anda junto com a soma (e com o índice da transação): a conferência refaz
// a gravação inteira, como a página manda ao banco de uma vez só
function regrasAceitamPagamento(codigo, srv, id, chave, auth) {
  const os = srv.raiz.os.bac[id];
  const p = (os.pagamentos || {})[chave];
  if (!p) { falhas.push(`${codigo}: nenhum pagamento gravado`); return; }
  const antes = JSON.parse(JSON.stringify(srv.raiz));
  delete antes.os.bac[id].pagamentos[chave];
  antes.os.bac[id].pagoCent = (os.pagoCent || 0) - p.valorCent;
  if (p.transacao && antes.transacoes) delete antes.transacoes[p.transacao];
  const caminhos = {};
  caminhos['os/bac/' + id + '/pagamentos/' + chave] = p;
  caminhos['os/bac/' + id + '/pagoCent'] = os.pagoCent;
  if (p.transacao) caminhos['transacoes/' + p.transacao] = 'bac/' + id;
  const r = permitidoUpdate(REGRAS, antes, { caminhos: caminhos, auth: { uid: auth }, agora: p.em });
  confere(r === true, `${codigo}: as regras recusariam o pagamento que a página gravou: ${JSON.stringify(p)}`);
}

async function rodar(browser, codigo, titulo, fn) {
  if (filtros.length && !filtros.some(f => codigo.startsWith(f))) return;
  const srv = new Servidor(); banco(srv);
  const antes = falhas.length;
  try { await fn(srv); } catch (e) { falhas.push(`${codigo}: exceção ${e && e.stack || e}`); }
  console.log(`${falhas.length === antes ? 'ok  ' : 'FALHA'} ${codigo} ${titulo}`);
}

(async () => {
  const browser = await chromium.launch();

  await rodar(browser, 'F1', 'a aba Fechamento lista o que ainda falta', async srv => {
    const id = comOS(srv);
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-vf-form');
    const t = await textoDo(c.page, '#conteudo');
    confere(t.includes('O que falta para fechar'), 'F1: deveria ter a lista do que falta');
    confere(t.includes('Serviço concluído e descrito'), 'F1: deveria listar o serviço');
    confere(t.includes('confirme o valor que o cliente vai pagar'), 'F1: o valor final deveria estar pendente');
    confere(t.includes('lance a venda no PDVNET'), 'F1: o DOC deveria estar pendente');
    confere(t.includes('registre a peça com o comprovante'), 'F1: a peça deveria estar pendente (a tag exige peça)');
    const travado = await c.page.$eval('#os-entrega', b => b.disabled);
    confere(travado === true, 'F1: o botão da entrega deveria estar travado com itens pendentes');
    confere(errosReais(c).length === 0, 'F1: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F2', 'valor final: diferente do orçamento só passa com observação', async srv => {
    const id = comOS(srv);
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-vf-form');
    await c.page.fill('#os-vf-valor', '250,00');
    await c.page.click('#os-vf-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('os-vf-erro').textContent.includes('observação'));
    confere(srv.raiz.os.bac[id].valorFinalCent === undefined, 'F2: não podia gravar sem a observação');
    await c.page.fill('#os-vf-obs', 'Cliente pediu também a troca do vidro.');
    await c.page.click('#os-vf-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('R$ 250,00'));
    const os = srv.raiz.os.bac[id];
    confere(os.valorFinalCent === 25000, 'F2: valor final gravado: ' + os.valorFinalCent);
    confere(String(os.observacaoValor).includes('vidro'), 'F2: observação gravada: ' + os.observacaoValor);
    confere(Object.values(os.historico || {}).some(h => h.texto.includes('Valor final')), 'F2: deveria entrar no histórico');
    confere(errosReais(c).length === 0, 'F2: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F3', 'peça: exige comprovante, sobe o arquivo e amarra na peça', async srv => {
    const id = comOS(srv);
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await dubleDrive(c.page);
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-pc-form');
    await c.page.fill('#os-pc-nome', 'Dock de carga');
    await c.page.fill('#os-pc-custo', '60,00');
    await c.page.click('#os-pc-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-pc-erro').textContent.includes('comprovante'));
    confere(!srv.raiz.os.bac[id].pecas, 'F3: não podia registrar peça sem o comprovante');
    await c.page.setInputFiles('#os-pc-arquivo', { name: 'nota.png', mimeType: 'image/png', buffer: PNG2x2 });
    await c.page.click('#os-pc-enviar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Dock de carga'));
    const os = srv.raiz.os.bac[id];
    const pecas = Object.values(os.pecas || {}), anexos = Object.entries(os.anexos || {});
    confere(pecas.length === 1 && pecas[0].custoCent === 6000, 'F3: peça gravada: ' + JSON.stringify(pecas));
    confere(anexos.length === 1 && anexos[0][1].tipo === 'comprovante_peca', 'F3: anexo do comprovante: ' + JSON.stringify(anexos));
    confere(pecas[0].comprovante === anexos[0][0], 'F3: a peça deveria apontar para o anexo: ' + pecas[0].comprovante);
    const pedido = (await c.page.evaluate(() => window.__pedidos))[0];
    confere(pedido && pedido.tipo === 'comprovante_peca' && pedido.os === id, 'F3: pedido ao Drive: ' + JSON.stringify(pedido));
    regrasAceitam('F3', srv, id, 'pecas', Object.keys(os.pecas)[0], 'ven');
    const t = await textoDo(c.page, '#conteudo');
    confere(!t.includes('registre a peça com o comprovante'), 'F3: a pendência da peça deveria sumir');
    confere(errosReais(c).length === 0, 'F3: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F4', 'pagamento em dinheiro: soma com o sinal e fecha a conta', async srv => {
    const id = comOS(srv, { valorFinalCent: 20000 });
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-pg-form');
    let t = await textoDo(c.page, '#conteudo');
    confere(t.includes('faltam R$ 150,00'), 'F4: deveria apontar o que falta do valor final: ' + t.slice(0, 120));
    await c.page.fill('#os-pg-valor', '150,00');
    await c.page.selectOption('#os-pg-forma', 'dinheiro');
    await c.page.click('#os-pg-enviar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Total pago'));
    await c.page.waitForFunction(() => !document.getElementById('conteudo').textContent.includes('faltam R$'));
    const os = srv.raiz.os.bac[id];
    const pagos = Object.values(os.pagamentos || {});
    confere(pagos.length === 1 && pagos[0].valorCent === 15000 && pagos[0].forma === 'dinheiro', 'F4: pagamento gravado: ' + JSON.stringify(pagos));
    confere(os.pagoCent === 15000, 'F4: pagoCent deveria somar: ' + os.pagoCent);
    confere(!pagos[0].comprovante && !pagos[0].transacao, 'F4: dinheiro não leva comprovante');
    confere(!srv.raiz.transacoes, 'F4: dinheiro não entra no índice de transações');
    regrasAceitamPagamento('F4', srv, id, Object.keys(os.pagamentos)[0], 'ven');
    confere(errosReais(c).length === 0, 'F4: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F5', 'pagamento em PIX: pede código e comprovante, e registra a transação', async srv => {
    const id = comOS(srv, { valorFinalCent: 20000 });
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await dubleDrive(c.page);
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-pg-form');
    await c.page.fill('#os-pg-valor', '150,00');
    await c.page.selectOption('#os-pg-forma', 'pix');
    await c.page.click('#os-pg-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-pg-erro').textContent.includes('código da transação'));
    await c.page.fill('#os-pg-transacao', 'e12 345-678');
    await c.page.click('#os-pg-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-pg-erro').textContent.includes('Anexe o comprovante'));
    confere(!srv.raiz.os.bac[id].pagamentos, 'F5: nada podia ser gravado sem comprovante');
    await c.page.setInputFiles('#os-pg-arquivo', { name: 'pix.png', mimeType: 'image/png', buffer: PNG2x2 });
    await c.page.click('#os-pg-enviar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('E12345678'));
    const os = srv.raiz.os.bac[id];
    const pagos = Object.values(os.pagamentos || {});
    confere(pagos[0].transacao === 'E12345678', 'F5: o código deveria virar maiúsculas sem espaços: ' + pagos[0].transacao);
    confere(!!pagos[0].comprovante && (os.anexos || {})[pagos[0].comprovante], 'F5: o pagamento deveria apontar para o anexo');
    confere((srv.raiz.transacoes || {}).E12345678 === 'bac/' + id, 'F5: índice da transação: ' + JSON.stringify(srv.raiz.transacoes));
    regrasAceitamPagamento('F5', srv, id, Object.keys(os.pagamentos)[0], 'ven');
    confere(errosReais(c).length === 0, 'F5: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F6', 'DOC da venda: grava com o índice da loja e avisa se já existe', async srv => {
    const id = comOS(srv);
    srv.raiz.docs_venda = { bac: { A1234: ANO + '-0001' } };
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-doc-form');
    await c.page.fill('#os-doc', 'b-9876');
    await c.page.click('#os-doc-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('B-9876'));
    confere(srv.raiz.os.bac[id].docVenda === 'B-9876', 'F6: DOC gravado: ' + srv.raiz.os.bac[id].docVenda);
    confere(srv.raiz.docs_venda.bac['B-9876'] === id, 'F6: índice do DOC: ' + JSON.stringify(srv.raiz.docs_venda));
    confere(errosReais(c).length === 0, 'F6: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F7', 'os dois passos: entrega trava a OS e a folha assinada fecha', async srv => {
    const id = comOS(srv, { valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234',
      pagamentos: { g1: { valorCent: 15000, forma: 'dinheiro', data: '2026-12-18', em: 1765000200000, por: { uid: 'ven', nome: 'Gabrielly' } } },
      anexos: { x1: { tipo: 'comprovante_peca', driveId: 'drive-1', nome: 'peca.jpg', em: 1765000150000, por: { uid: 'ven', nome: 'Gabrielly' } } },
      pecas: { p1: { nome: 'Dock de carga', custoCent: 6000, comprovante: 'x1', em: 1765000150000, por: { uid: 'ven', nome: 'Gabrielly' } } } });
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await dubleDrive(c.page);
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-entrega');
    confere((await c.page.$eval('#os-entrega', b => b.disabled)) === false, 'F7: com tudo em dia o botão deveria liberar');
    await c.page.click('#os-entrega');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Aguardando assinatura'));
    let os = srv.raiz.os.bac[id];
    confere(os.status === 'aguardando_assinatura', 'F7: status depois do passo 1: ' + os.status);
    confere(os.entrega && os.entrega.por.uid === 'ven', 'F7: entrega registrada: ' + JSON.stringify(os.entrega));
    confere(!(await c.page.$('#os-pg-form')), 'F7: depois da entrega não se lança mais pagamento');
    confere(!(await c.page.$('#os-vf-form')), 'F7: depois da entrega o valor final não muda mais');
    await c.page.waitForSelector('#os-fc-form');
    await c.page.click('#os-fc-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-fc-erro').textContent.includes('folha assinada'));
    await c.page.setInputFiles('#os-fc-arquivo', { name: 'folha.png', mimeType: 'image/png', buffer: PNG2x2 });
    await c.page.click('#os-fc-enviar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Fechada'));
    os = srv.raiz.os.bac[id];
    confere(os.status === 'fechada', 'F7: status depois do passo 2: ' + os.status);
    confere(os.fechamento && (os.anexos || {})[os.fechamento.folha], 'F7: a folha deveria estar anexada: ' + JSON.stringify(os.fechamento));
    confere((os.anexos[os.fechamento.folha] || {}).tipo === 'entrega_assinada', 'F7: tipo do anexo da folha');
    const t = await textoDo(c.page, '#conteudo');
    confere(t.includes('não recebe mais mudanças') || t.includes('Nada mais pode ser alterado'), 'F7: a tela deveria dizer que travou');
    confere(!(await c.page.$('#os-obs-form')), 'F7: OS fechada não aceita mais observação pela tela');
    confere(errosReais(c).length === 0, 'F7: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F8', 'o técnico vê o fechamento mas não mexe nele', async srv => {
    const id = comOS(srv);
    const c = await abrir(browser, srv, { uid: 'tec', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('O que falta para fechar'));
    confere(!(await c.page.$('#os-vf-form')), 'F8: o técnico não confirma valor final');
    confere(!(await c.page.$('#os-pg-form')), 'F8: o técnico não lança pagamento');
    confere(!(await c.page.$('#os-pc-form')), 'F8: o técnico não registra peça');
    confere(!(await c.page.$('#os-doc-form')), 'F8: o técnico não grava o DOC');
    confere(!(await c.page.$('#os-entrega')), 'F8: o técnico não registra a entrega');
    confere(errosReais(c).length === 0, 'F8: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F9', 'sinal em PIX sem comprovante segura a entrega até ser anexado', async srv => {
    const id = comOS(srv, { sinal: { valorCent: 5000, forma: 'pix' }, valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234',
      pagamentos: { g1: { valorCent: 15000, forma: 'dinheiro', data: '2026-12-18', em: 1765000200000, por: { uid: 'ven', nome: 'Gabrielly' } } },
      anexos: { x1: { tipo: 'comprovante_peca', driveId: 'drive-1', nome: 'peca.jpg', em: 1765000150000, por: { uid: 'ven', nome: 'Gabrielly' } } },
      pecas: { p1: { nome: 'Dock', custoCent: 6000, comprovante: 'x1', em: 1765000150000, por: { uid: 'ven', nome: 'Gabrielly' } } } });
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await dubleDrive(c.page);
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-sn-form');
    confere((await c.page.$eval('#os-entrega', b => b.disabled)) === true, 'F9: a entrega deveria estar travada pelo sinal sem comprovante');
    await c.page.fill('#os-sn-transacao', 'E55443322');
    await c.page.setInputFiles('#os-sn-arquivo', { name: 'sinal.png', mimeType: 'image/png', buffer: PNG2x2 });
    await c.page.click('#os-sn-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-entrega') && !document.getElementById('os-entrega').disabled);
    const os = srv.raiz.os.bac[id];
    confere(os.sinal.valorCent === 5000 && os.sinal.forma === 'pix', 'F9: o sinal não podia mudar de valor nem de forma');
    confere(!!os.sinal.comprovante && (os.anexos || {})[os.sinal.comprovante], 'F9: comprovante ligado ao sinal');
    confere((srv.raiz.transacoes || {}).E55443322 === 'bac/' + id, 'F9: a transação do sinal entra no índice');
    confere(errosReais(c).length === 0, 'F9: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F10', 'o admin reabre a OS fechada e ela volta a aceitar correção', async srv => {
    const id = comOS(srv, { status: 'fechada', valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234',
      entrega: { em: 1765000300000, por: { uid: 'ven', nome: 'Gabrielly' } },
      fechamento: { folha: 'x3', em: 1765000400000, por: { uid: 'ven', nome: 'Gabrielly' } },
      anexos: { x3: { tipo: 'entrega_assinada', driveId: 'drive-3', nome: 'folha.jpg', em: 1765000390000, por: { uid: 'ven', nome: 'Gabrielly' } } },
      pagamentos: { g1: { valorCent: 15000, forma: 'dinheiro', data: '2026-12-18', em: 1765000200000, por: { uid: 'ven', nome: 'Gabrielly' } } } });
    // o vendedor não vê o botão
    const v = await abrir(browser, srv, { uid: 'ven', url: UOS(id) });
    await v.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('não recebe mais mudanças'));
    confere(!(await v.page.$('[data-acao-os=reabrir]')), 'F10: o vendedor não deveria ver o botão de reabrir');
    await v.fechar();

    const c = await abrir(browser, srv, { uid: 'adm', url: UOS(id) });
    await c.page.waitForSelector('[data-acao-os=reabrir]');
    await c.page.click('[data-acao-os=reabrir]');
    await c.page.waitForSelector('#os-acao-form');
    await c.page.click('#os-acao-ok');
    await c.page.waitForFunction(() => document.getElementById('os-acao-erro').textContent.includes('motivo'));
    confere(srv.raiz.os.bac[id].status === 'fechada', 'F10: não podia reabrir sem motivo');
    await c.page.fill('#os-motivo', 'DOC da venda lançado na loja errada.');
    await c.page.click('#os-acao-ok');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Pronto'));
    const os = srv.raiz.os.bac[id];
    confere(os.status === 'pronto', 'F10: status depois de reabrir: ' + os.status);
    confere(!os.entrega && !os.fechamento, 'F10: entrega e fechamento deveriam ser desfeitos');
    confere(!!(os.anexos || {}).x3, 'F10: os anexos continuam');
    confere(Object.values(os.historico || {}).some(h => h.texto.includes('reaberta') && h.texto.includes('loja errada')), 'F10: motivo no histórico');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-doc-form');
    confere(!!(await c.page.$('#os-pg-form')), 'F10: reaberta, volta a aceitar pagamento');
    confere(!!(await c.page.$('#os-vf-form')), 'F10: reaberta, volta a aceitar o valor final');
    confere(errosReais(c).length === 0, 'F10: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F11', 'OS já acertada com o técnico não oferece reabertura', async srv => {
    const id = comOS(srv, { status: 'fechada', valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234',
      entrega: { em: 1765000300000, por: { uid: 'ven', nome: 'Gabrielly' } },
      fechamento: { folha: 'x3', em: 1765000400000, por: { uid: 'ven', nome: 'Gabrielly' } },
      acertoTecnico: { semana: '2026-W51', em: 1765000500000, por: { uid: 'adm', nome: 'Admin' } } });
    const c = await abrir(browser, srv, { uid: 'adm', url: UOS(id) });
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('não recebe mais mudanças'));
    confere(!(await c.page.$('[data-acao-os=reabrir]')), 'F11: não deveria oferecer reabrir');
    confere((await textoDo(c.page, '#conteudo')).includes('já foi pago'), 'F11: deveria explicar por quê');
    confere(errosReais(c).length === 0, 'F11: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F12', 'o técnico registra a peça ao anexar o comprovante', async srv => {
    const id = comOS(srv, { status: 'em_reparo' });
    const c = await abrir(browser, srv, { uid: 'tec', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=anexos]');
    await dubleDrive(c.page);
    await c.page.click('[data-aba-os=anexos]');
    await c.page.waitForSelector('#os-anx-form');
    confere(await c.page.$eval('#os-anx-peca', e => e.hidden) === true, 'F12: os campos da peça ficam escondidos nos outros tipos');
    await c.page.selectOption('#os-anx-tipo', 'comprovante_peca');
    await c.page.waitForFunction(() => document.getElementById('os-anx-peca').hidden === false);
    await c.page.setInputFiles('#os-anx-arquivo', { name: 'nota.png', mimeType: 'image/png', buffer: PNG2x2 });
    await c.page.click('#os-anx-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-anx-erro').textContent.includes('qual é a peça'));
    await c.page.fill('#os-anx-peca-nome', 'Dock de carga');
    await c.page.click('#os-anx-enviar');
    await c.page.waitForFunction(() => document.getElementById('os-anx-erro').textContent.includes('quanto a peça custou'));
    confere(!srv.raiz.os.bac[id].pecas, 'F12: nada é gravado sem o valor');
    await c.page.fill('#os-anx-peca-valor', '60,00');
    await c.page.click('#os-anx-enviar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Dock de carga'));
    const os = srv.raiz.os.bac[id];
    const pecas = Object.values(os.pecas || {}), anexos = Object.entries(os.anexos || {});
    confere(pecas.length === 1 && pecas[0].custoCent === 6000, 'F12: peça gravada: ' + JSON.stringify(pecas));
    confere(pecas[0].por.uid === 'tec', 'F12: quem registrou foi o técnico: ' + JSON.stringify(pecas[0].por));
    confere(anexos.length === 1 && anexos[0][1].tipo === 'comprovante_peca', 'F12: o anexo é o comprovante da peça');
    confere(pecas[0].comprovante === anexos[0][0], 'F12: a peça aponta para o anexo que acabou de subir');
    confere(Object.values(os.historico || {}).some(h => h.texto.includes('Dock de carga')), 'F12: entra no histórico');
    const t = await textoDo(c.page, '#conteudo');
    confere(t.includes('R$ 60,00'), 'F12: a lista de anexos deveria mostrar a peça e o valor');
    confere(errosReais(c).length === 0, 'F12: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'F13', 'anexo de outro tipo continua entrando sem peça', async srv => {
    const id = comOS(srv, { status: 'em_reparo' });
    const c = await abrir(browser, srv, { uid: 'tec', url: UOS(id) });
    await c.page.waitForSelector('[data-aba-os=anexos]');
    await dubleDrive(c.page);
    await c.page.click('[data-aba-os=anexos]');
    await c.page.waitForSelector('#os-anx-form');
    await c.page.selectOption('#os-anx-tipo', 'foto_estado');
    await c.page.setInputFiles('#os-anx-arquivo', { name: 'foto.png', mimeType: 'image/png', buffer: PNG2x2 });
    await c.page.click('#os-anx-enviar');
    await c.page.waitForSelector('[data-ver-anexo]', { timeout: 10000 }).catch(() => {});
    const erroTela = await c.page.$eval('#os-anx-erro', e => e.textContent).catch(() => '');
    confere(!erroTela, 'F13: não devia dar erro na tela: ' + erroTela);
    const os = srv.raiz.os.bac[id];
    confere(Object.keys(os.anexos || {}).length === 1, 'F13: o anexo deveria entrar');
    confere(!os.pecas, 'F13: e não inventar peça nenhuma');
    confere(errosReais(c).length === 0, 'F13: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await browser.close();
  console.log(`\n${ok} verificações passaram, ${falhas.length} falharam`);
  falhas.forEach(f => console.log('  FALHA: ' + f));
  process.exit(falhas.length ? 1 : 0);
})();
