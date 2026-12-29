// Testes dos documentos impressos da OS (etapa 6): a Ordem de Serviço que o cliente assina
// ao deixar o aparelho e a Ordem de Entrega que ele assina ao receber de volta.
// A janela de impressão é substituída por um espião, então nada é realmente impresso.
//   node testes/impressos.test.js          (todos)
//   node testes/impressos.test.js D3       (só os que começam por esse código)
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, Servidor, abrirCliente } = require('./apoio.js');

const PAGINA = process.env.PAGINA || path.join(__dirname, '..', 'manutencao-teste', 'index.html');
const URL = 'https://www.mrcapas.com.br/manutencao-teste/';
const htmlBase = fs.readFileSync(PAGINA, 'utf8')
  .replace(/(apiKey|authDomain|databaseURL|projectId): '[^']*'/g, "$1: 'teste'")
  .replace(/const ANEXOS_URL = '[^']*'/, "const ANEXOS_URL = 'https://script.google.com/macros/s/teste/exec'");

const filtros = process.argv.slice(2);
let ok = 0; const falhas = [];
const confere = (cond, msg) => { if (cond) ok++; else falhas.push(msg); };
const ANO = new Date().getFullYear();
const ID = ANO + '-0014';
const UOS = (loja, id) => URL + '#os/' + loja + '/' + id;

function banco(srv) {
  srv.raiz.usuarios = {
    adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
    ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true, ara: true, opn: true } },
    tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true } }
  };
  srv.contas = {
    'admin@mrcapas.local': { uid: 'adm', pw: 'x' },
    'gabrielly@mrcapas.local': { uid: 'ven', pw: 'x' },
    'emerson@mrcapas.local': { uid: 'tec', pw: 'x' }
  };
  srv.raiz.tags = { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true }, t2: { nome: 'Formatação', exigePeca: false, ativo: true } };
}

const por = { uid: 'ven', nome: 'Gabrielly' };
function comOS(srv, loja, extra) {
  const sigla = { bac: 'BAC', ara: 'ARA', opn: 'OPN' }[loja];
  srv.raiz.os = srv.raiz.os || {};
  srv.raiz.os[loja] = { [ID]: Object.assign({
    numero: sigla + '-' + ID, seq: 14, ano: ANO, loja: loja, status: 'pronto',
    criadaEm: new Date(2026, 11, 8, 10, 2).getTime(), criadaPor: por,
    cliente: { nome: 'Marcos Antônio de Souza', telefone: '(22) 90000-0000' },
    aparelho: { modelo: 'Samsung Galaxy A15', defeito: 'Tela quebrada, touch não responde',
      estado: 'Liga. Trinca no canto superior direito da tela.' },
    tags: { t1: true }, orcamentoCent: 28000, prazo: '2026-12-12',
    sinal: { valorCent: 10000, forma: 'dinheiro' },
    tecnico: { uid: 'tec', nome: 'Emerson' },
    servicoFeito: { texto: 'Troquei o display e testei o touch.', em: 2, por: { uid: 'tec', nome: 'Emerson' } },
    orcamentos: { o0: { valorCent: 28000, motivo: 'Display com dano visível; testar placa após a troca.', prazo: '2026-12-12', em: 1, por: por } }
  }, extra || {}) };
  srv.raiz.os_sensivel = srv.raiz.os_sensivel || {};
  srv.raiz.os_sensivel[loja] = { [ID]: { doc: '000.000.000-00' } };
  return ID;
}
const entregue = {
  valorFinalCent: 28000, pagoCent: 18000, docVenda: 'B-9876', status: 'aguardando_assinatura',
  pagamentos: { g1: { valorCent: 18000, forma: 'pix', data: '2026-12-11', transacao: 'E12345678', comprovante: 'x2', em: 3, por: por } },
  anexos: { x2: { tipo: 'comprovante_pagamento', driveId: 'drive-2', nome: 'pix.jpg', em: 2, por: por } },
  entrega: { em: new Date(2026, 11, 11, 15, 40).getTime(), por: por }
};

const abrir = (browser, srv, opts) => abrirCliente(browser, srv, 'c', htmlBase, Object.assign({ semUsuario: true, url: URL }, opts));
const errosReais = c => c.erros.filter(e => !/Failed to load resource|ERR_FAILED|fonts\./.test(e));
// troca a janela de impressão por um espião e devolve o que a folha tinha na hora de imprimir
const espiaoDeImpressao = page => page.evaluate(() => {
  window.__impressoes = [];
  window.print = () => { window.__impressoes.push(document.getElementById('folha').innerHTML); };
});
const impressoes = page => page.evaluate(() => window.__impressoes || []);

async function rodar(browser, codigo, titulo, fn) {
  if (filtros.length && !filtros.some(f => codigo.startsWith(f))) return;
  const srv = new Servidor(); banco(srv);
  const antes = falhas.length;
  try { await fn(srv); } catch (e) { falhas.push(`${codigo}: exceção ${e && e.stack || e}`); }
  console.log(`${falhas.length === antes ? 'ok  ' : 'FALHA'} ${codigo} ${titulo}`);
}

(async () => {
  const browser = await chromium.launch();

  await rodar(browser, 'D1', 'a Ordem de Serviço traz o que o cliente precisa conferir', async srv => {
    const id = comOS(srv, 'bac');
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS('bac', id) });
    await c.page.waitForSelector('#os-imp-entrada');
    await espiaoDeImpressao(c.page);
    await c.page.click('#os-imp-entrada');
    await c.page.waitForFunction(() => (window.__impressoes || []).length === 1);
    const folha = (await impressoes(c.page))[0];
    const tem = t => confere(folha.includes(t), 'D1: a folha deveria trazer ' + JSON.stringify(t));
    tem('Ordem de Serviço'); tem('BAC-' + id);
    tem('Marcos Antônio de Souza'); tem('000.000.000-00'); tem('(22) 90000-0000');
    tem('Samsung Galaxy A15'); tem('Tela quebrada, touch não responde'); tem('Trinca no canto superior direito');
    tem('Troca de tela'); tem('R$ 280,00'); tem('12/12/2026');
    tem('R$ 100,00'); tem('Dinheiro');
    tem('Display com dano visível');
    tem('Senha de desbloqueio'); tem('Assinatura do cliente'); tem('Gabrielly');
    tem('46.227.189/0001-50'); tem('Saquarema-RJ');
    confere((folha.match(/<li>/g) || []).length === 8, 'D1: deveria ter as 8 declarações');
    confere(!folha.includes('Ordem de Entrega'), 'D1: não deveria misturar a folha de entrega');
    confere(folha.indexOf('Mr. Capas') >= 0 && !folha.includes('Bacaxá<'), 'D1: o nome fantasia é só Mr. Capas');
    confere(errosReais(c).length === 0, 'D1: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'D2', 'a Ordem de Entrega traz serviço, pagamentos e garantia', async srv => {
    const id = comOS(srv, 'bac', entregue);
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS('bac', id) });
    await c.page.waitForSelector('#os-imp-entrega');
    await espiaoDeImpressao(c.page);
    await c.page.click('#os-imp-entrega');
    await c.page.waitForFunction(() => (window.__impressoes || []).length === 1);
    const folha = (await impressoes(c.page))[0];
    const tem = t => confere(folha.includes(t), 'D2: a folha deveria trazer ' + JSON.stringify(t));
    tem('Ordem de Entrega'); tem('BAC-' + id);
    tem('Troquei o display e testei o touch.');
    tem('Total do serviço'); tem('R$ 280,00');
    tem('sinal da abertura'); tem('R$ 100,00'); tem('PIX'); tem('R$ 180,00');
    tem('Total pago'); tem('11/12/2026');
    tem('90 dias a partir da entrega');
    tem('Técnico que concluiu o serviço'); tem('Emerson');
    confere((folha.match(/<li>/g) || []).length === 4, 'D2: deveria ter as 4 declarações da entrega');
    confere(!folha.includes('B-9876'), 'D2: o DOC da venda é interno, não vai para o cliente');
    confere(!folha.includes('E12345678'), 'D2: o código da transação não vai para o cliente');
    confere(errosReais(c).length === 0, 'D2: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'D3', 'o rodapé traz a razão social e o CNPJ da loja que atendeu', async srv => {
    const esperado = {
      bac: ['46.227.189/0001-50', 'BLESSEDTEC BX'],
      ara: ['43.854.572/0001-40', 'Av. Getúlio Vargas, 463'],
      opn: ['60.059.717/0001-30', 'parte Open Mall']
    };
    for (const loja of ['bac', 'ara', 'opn']) {
      const s2 = new Servidor(); banco(s2);
      const id = comOS(s2, loja);
      const c = await abrir(browser, s2, { uid: 'ven', url: UOS(loja, id) });
      await c.page.waitForSelector('#os-imp-entrada');
      await espiaoDeImpressao(c.page);
      await c.page.click('#os-imp-entrada');
      await c.page.waitForFunction(() => (window.__impressoes || []).length === 1);
      const folha = (await impressoes(c.page))[0];
      esperado[loja].forEach(t => confere(folha.includes(t), `D3: ${loja} deveria trazer ${JSON.stringify(t)}`));
      Object.keys(esperado).filter(l => l !== loja).forEach(outra =>
        confere(!folha.includes(esperado[outra][0]), `D3: ${loja} não devia trazer o CNPJ de ${outra}`));
      await c.fechar();
    }
  });

  await rodar(browser, 'D4', 'o técnico não imprime documento do cliente', async srv => {
    const id = comOS(srv, 'bac', entregue);
    const c = await abrir(browser, srv, { uid: 'tec', url: UOS('bac', id) });
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Samsung Galaxy A15'));
    confere(!(await c.page.$('#os-imp-entrada')), 'D4: o técnico não devia ver o botão da OS');
    confere(!(await c.page.$('#os-imp-entrega')), 'D4: o técnico não devia ver o botão da entrega');
    await espiaoDeImpressao(c.page);
    await c.page.evaluate(() => imprimirDocumento('entrada'));
    await c.page.waitForTimeout(300);
    confere((await impressoes(c.page)).length === 0, 'D4: chamar a impressão direto também não devia funcionar');
    // quem barra tem que ser o perfil, não o fato de os dados do cliente não terem carregado:
    // sem isso, tirar a checagem de perfil passaria despercebido
    await c.page.evaluate(() => { _podeVerSens = true; _sensAberta = { doc: '000.000.000-00' }; });
    await c.page.evaluate(() => imprimirDocumento('entrada'));
    await c.page.waitForTimeout(300);
    confere((await impressoes(c.page)).length === 0, 'D4: nem com os dados do cliente em mãos o técnico imprime');
    confere(errosReais(c).length === 0, 'D4: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'D5', 'a Ordem de Entrega só sai depois da entrega registrada', async srv => {
    const id = comOS(srv, 'bac');
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS('bac', id) });
    await c.page.waitForSelector('#os-imp-entrada');
    confere(!(await c.page.$('#os-imp-entrega')), 'D5: sem entrega registrada, não devia ter o botão');
    await c.fechar();
  });

  await rodar(browser, 'D6', 'o passo 1 já manda a folha para a impressora', async srv => {
    const id = comOS(srv, 'bac', {
      valorFinalCent: 28000, pagoCent: 18000, docVenda: 'B-9876',
      pagamentos: { g1: { valorCent: 18000, forma: 'dinheiro', data: '2026-12-11', em: 3, por: por } },
      anexos: { x1: { tipo: 'comprovante_peca', driveId: 'drive-1', nome: 'peca.jpg', em: 2, por: por } },
      pecas: { p1: { nome: 'Tela', custoCent: 9000, comprovante: 'x1', em: 2, por: por } }
    });
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS('bac', id) });
    await c.page.waitForSelector('[data-aba-os=fechamento]');
    await espiaoDeImpressao(c.page);
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForSelector('#os-entrega');
    confere((await c.page.$eval('#os-entrega', b => b.disabled)) === false, 'D6: o botão da entrega devia estar liberado');
    await c.page.click('#os-entrega');
    await c.page.waitForFunction(() => (window.__impressoes || []).length === 1, null, { timeout: 8000 });
    const folha = (await impressoes(c.page))[0];
    confere(folha.includes('Ordem de Entrega'), 'D6: devia imprimir a Ordem de Entrega');
    confere(srv.raiz.os.bac[id].status === 'aguardando_assinatura', 'D6: e registrar a entrega');
    await c.page.waitForSelector('#os-imp-entrega2');
    await c.page.click('#os-imp-entrega2');
    await c.page.waitForFunction(() => (window.__impressoes || []).length === 2);
    confere(errosReais(c).length === 0, 'D6: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'D7', 'a folha não aparece na tela e some depois de imprimir', async srv => {
    const id = comOS(srv, 'bac');
    const c = await abrir(browser, srv, { uid: 'ven', url: UOS('bac', id) });
    await c.page.waitForSelector('#os-imp-entrada');
    const escondida = await c.page.evaluate(() => {
      const f = document.getElementById('folha');
      const r = f.getBoundingClientRect();
      return { fora: r.right < 0 || r.left > window.innerWidth, oculta: f.getAttribute('aria-hidden') === 'true' };
    });
    confere(escondida.fora, 'D7: a folha devia ficar fora da área visível');
    confere(escondida.oculta, 'D7: a folha devia estar marcada como aria-hidden');
    await espiaoDeImpressao(c.page);
    await c.page.click('#os-imp-entrada');
    await c.page.waitForFunction(() => (window.__impressoes || []).length === 1);
    await c.page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await c.page.waitForFunction(() => document.getElementById('folha').innerHTML === '');
    confere(true, 'D7: a folha é limpa depois da impressão');
    await c.fechar();
  });

  await rodar(browser, 'D8', 'texto do cliente não vira marcação na folha', async srv => {
    const srv2 = new Servidor(); banco(srv2);
    const id = comOS(srv2, 'bac');
    srv2.raiz.os.bac[id].cliente.nome = 'Fulano <img src=x onerror="window.__furo=1"> Silva';
    srv2.raiz.os.bac[id].aparelho.estado = 'Riscos <b>fortes</b> na traseira';
    const c = await abrir(browser, srv2, { uid: 'ven', url: UOS('bac', id) });
    await c.page.waitForSelector('#os-imp-entrada');
    await espiaoDeImpressao(c.page);
    await c.page.click('#os-imp-entrada');
    await c.page.waitForFunction(() => (window.__impressoes || []).length === 1);
    const r = await c.page.evaluate(() => ({
      furo: !!window.__furo,
      imgs: document.querySelectorAll('#folha img').length,
      negrito: document.querySelectorAll('#folha b').length,
      texto: document.getElementById('folha').textContent
    }));
    confere(!r.furo, 'D8: o nome do cliente não pode executar nada');
    confere(r.imgs === 0 && r.negrito === 0, 'D8: o texto do cliente não pode virar marcação');
    confere(r.texto.includes('<img src=x') && r.texto.includes('<b>fortes</b>'), 'D8: mas deve aparecer como texto na folha');
    await c.fechar();
  });

  await browser.close();
  console.log(`\n${ok} verificações passaram, ${falhas.length} falharam`);
  falhas.forEach(f => console.log('  FALHA: ' + f));
  process.exit(falhas.length ? 1 : 0);
})();
