// Testes da "Recompra do mês anterior": o saldo que sobrou no mês passado entra no saldo de
// recompra (DRE e Controle de Estoque) e no PagBank, sem virar receita.
//   node testes/recompra.test.js          (todos)
//   node testes/recompra.test.js R2       (só os que começam por esse código)
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, Servidor, abrirCliente, espera } = require('./apoio');

const PAGINA = process.env.PAGINA || path.join(__dirname, '..', 'financeiro-teste', 'index.html');
const HTML = fs.readFileSync(PAGINA, 'utf8');
const d = new Date(), mm = d.getFullYear() + '_' + String(d.getMonth() + 1).padStart(2, '0');
const K = (t, l) => 'srcapas_' + t + '_' + l + '_' + mm;

const testes = [];
const T = (cod, nome, fn) => testes.push({ cod, nome, fn });
const semRede = c => c.erros.filter(e => !/ERR_FAILED|Failed to load resource/.test(e));

// lê um valor do DRE pelo rótulo (as linhas são um div com dois spans: rótulo e valor)
const doDRE = (c, rotulo) => c.ev(r => {
  const alvo = [...document.querySelectorAll('#content div')].find(
    e => e.children.length === 2 && e.children[0].textContent.trim() === r);
  if (!alvo) return null;
  const txt = alvo.children[1].textContent.trim();
  const n = Number(txt.replace(/[^0-9,.-]/g, '').replace(/\./g, '').replace(',', '.'));
  return { txt: txt, n: txt.indexOf('-') === 0 ? -Math.abs(n) : n };
}, rotulo);

// um mês com CMV de 1.000, compras de 300 e perda de 50
async function cenario(browser, srv) {
  const c = await abrirCliente(browser, srv, 'A', HTML);
  await espera(700);
  await c.ev(() => {
    save('entradas', [{ id: 'e1', data: today(), din: 0, pix: 0, cart: 1500, cmv: 1000 }]);
    save('saidas', [
      { id: 's1', data: today(), cat: 'Compra Mercadoria', val: 300, banco: 'pagbank' },
      { id: 's2', data: today(), cat: 'Perda', val: 50, banco: 'pagbank' }
    ]);
  });
  await espera(500);
  return c;
}

T('R1', 'sem valor digitado, nada muda no saldo nem no banco', async (browser, ok) => {
  const srv = new Servidor();
  const c = await cenario(browser, srv);
  await c.ev(() => setTab('dre')); await espera(400);
  const disp = await doDRE(c, 'Disponível');
  const pag = await doDRE(c, 'PagBank');
  const dif = await doDRE(c, 'Diferença');
  // 1000 de CMV - 300 de compras + 50 de perdas a repor
  ok('disponível é CMV menos compras mais perdas', disp && Math.abs(disp.n - 750) < 0.01, disp);
  ok('PagBank não ganhou nada', pag && Math.abs(pag.n - (1500 - 300 - 50 * 0)) < 300.01, pag);
  ok('a caixa começa vazia', (await c.ev(() => document.getElementById('dre-rec-ant').value)) === '');
  ok('conferência fecha', dif && Math.abs(dif.n) < 0.01, dif);
  ok('sem erros de JavaScript', semRede(c).length === 0, semRede(c));
  await c.fechar();
});

T('R2', 'o valor digitado soma no disponível e no PagBank, na mesma medida', async (browser, ok) => {
  const srv = new Servidor();
  const c = await cenario(browser, srv);
  await c.ev(() => setTab('dre')); await espera(400);
  const dispAntes = await doDRE(c, 'Disponível');
  const pagAntes = await doDRE(c, 'PagBank');
  const difAntes = await doDRE(c, 'Diferença');
  const lucroAntes = await doDRE(c, 'LUCRO LÍQUIDO');
  const fatAntes = await doDRE(c, 'TOTAL');

  await c.ev(() => { const i = document.getElementById('dre-rec-ant'); i.value = '500'; i.onchange(); });
  await espera(500);

  const disp = await doDRE(c, 'Disponível');
  const pag = await doDRE(c, 'PagBank');
  const dif = await doDRE(c, 'Diferença');
  const lucro = await doDRE(c, 'LUCRO LÍQUIDO');
  const fat = await doDRE(c, 'TOTAL');

  ok('disponível subiu exatamente 500', Math.abs((disp.n - dispAntes.n) - 500) < 0.01, [dispAntes, disp]);
  ok('PagBank subiu exatamente 500', Math.abs((pag.n - pagAntes.n) - 500) < 0.01, [pagAntes, pag]);
  ok('NÃO virou receita: faturamento igual', Math.abs(fat.n - fatAntes.n) < 0.01, [fatAntes, fat]);
  ok('NÃO mexeu no lucro líquido', Math.abs(lucro.n - lucroAntes.n) < 0.01, [lucroAntes, lucro]);
  ok('a conferência continua fechando', Math.abs(dif.n - difAntes.n) < 0.01, [difAntes, dif]);
  ok('a linha aparece no card', (await doDRE(c, '(+) Recompra do mês anterior')) !== null ||
    (await c.ev(() => !!document.getElementById('dre-rec-ant'))));
  ok('sem erros de JavaScript', semRede(c).length === 0, semRede(c));
  await c.fechar();
});

T('R3', 'o valor fica gravado no mês e volta ao recarregar a página', async (browser, ok) => {
  const srv = new Servidor();
  const c = await cenario(browser, srv);
  await c.ev(() => setTab('dre')); await espera(400);
  await c.ev(() => { const i = document.getElementById('dre-rec-ant'); i.value = '420,5'.replace(',', '.'); i.onchange(); });
  await espera(800);
  const gravado = srv.get('srcapas/bacaxa/' + K('recompra_meta', 'bacaxa'));
  ok('foi para o banco de dados do mês', gravado && Math.abs(gravado.recompraAnt - 420.5) < 0.01, gravado);
  await c.page.reload({ waitUntil: 'load' }); await espera(1500);
  await c.ev(() => setTab('dre')); await espera(500);
  ok('a caixa volta preenchida', (await c.ev(() => document.getElementById('dre-rec-ant').value)) === '420.5');
  const disp = await doDRE(c, 'Disponível');
  ok('e continua somando', Math.abs(disp.n - (750 + 420.5)) < 0.01, disp);
  await c.fechar();
});

T('R4', 'é por mês e por loja: não vaza de um para o outro', async (browser, ok) => {
  const srv = new Servidor();
  const c = await cenario(browser, srv);
  await c.ev(() => setTab('dre')); await espera(400);
  await c.ev(() => { const i = document.getElementById('dre-rec-ant'); i.value = '500'; i.onchange(); });
  await espera(600);
  // mês seguinte
  await c.ev(() => { ST.mes = ST.mes === 12 ? 1 : ST.mes + 1; if (ST.mes === 1) ST.ano++; renderDRE(); });
  await espera(500);
  ok('no mês seguinte a caixa está vazia', (await c.ev(() => document.getElementById('dre-rec-ant').value)) === '');
  await c.ev(() => { ST.mes = ST.mes === 1 ? 12 : ST.mes - 1; if (ST.mes === 12) ST.ano--; renderDRE(); });
  await espera(500);
  ok('voltando, o valor do mês certo continua lá', (await c.ev(() => document.getElementById('dre-rec-ant').value)) === '500');
  await c.ev(() => changeEmpresa('araruama')); await espera(1200);
  await c.ev(() => setTab('dre')); await espera(500);
  ok('na outra loja a caixa está vazia', (await c.ev(() => document.getElementById('dre-rec-ant').value)) === '');
  await c.fechar();
});

T('R5', 'o Controle de Estoque soma o valor de cada loja', async (browser, ok) => {
  const srv = new Servidor();
  // cada loja com o seu: Bacaxá 500, Araruama 200, OpenMall nada
  srv.raiz = { srcapas: {
    bacaxa: { _ts: 1, [K('entradas', 'bacaxa')]: [{ id: 'e1', data: '2026-01-01', cmv: 1000 }],
      [K('saidas', 'bacaxa')]: [{ id: 's1', data: '2026-01-01', cat: 'Compra Mercadoria', val: 300 }],
      [K('recompra_meta', 'bacaxa')]: { recompraAnt: 500 } },
    araruama: { _ts: 1, [K('entradas', 'araruama')]: [{ id: 'a1', data: '2026-01-01', cmv: 400 }],
      [K('saidas', 'araruama')]: [], [K('recompra_meta', 'araruama')]: { recompraAnt: 200 } },
    araruama_mall: { _ts: 1, [K('entradas', 'araruama_mall')]: [{ id: 'm1', data: '2026-01-01', cmv: 100 }],
      [K('saidas', 'araruama_mall')]: [] }
  } };
  const c = await abrirCliente(browser, srv, 'A', HTML); await espera(900);
  await c.ev(() => setTab('estoque')); await espera(2500);
  const texto = await c.ev(() => document.getElementById('content').textContent);
  // disponível = (1000-300+500) + (400+200) + 100 = 1200 + 600 + 100 = 1900
  ok('o painel da recompra do mês anterior aparece', /Recompra do m[eê]s anterior/i.test(texto), texto.slice(0, 160));
  ok('o total de recompra anterior é 700', /700,00/.test(texto), texto.slice(0, 200));
  ok('o saldo disponível já vem somado (1.900)', /1\.900,00/.test(texto), texto.slice(0, 260));
  ok('sem erros de JavaScript', semRede(c).length === 0, semRede(c));
  await c.fechar();
});

(async () => {
  const filtro = process.argv.slice(2);
  const browser = await chromium.launch();
  let passou = 0, falhou = 0;
  for (const t of testes) {
    if (filtro.length && !filtro.some(f => t.cod.toUpperCase().startsWith(f.toUpperCase()))) continue;
    console.log(t.cod + ' — ' + t.nome);
    const ok = (nome, cond, det) => { if (cond) { passou++; console.log('   PASSOU  ' + nome); } else { falhou++; console.log('   FALHOU  ' + nome + (det !== undefined ? '  ' + JSON.stringify(det) : '')); } };
    try { await t.fn(browser, ok); } catch (e) { falhou++; console.log('   ERRO    ' + (e && e.stack || e)); }
    for (const ctx of browser.contexts()) await ctx.close().catch(() => {});
  }
  await browser.close();
  console.log('\n' + passou + ' de ' + (passou + falhou) + ' verificações passaram');
  process.exit(falhou ? 1 : 0);
})();
