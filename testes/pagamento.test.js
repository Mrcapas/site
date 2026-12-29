// Testes das telas do acerto semanal (etapa 7): a tela do admin que paga e a do técnico que
// acompanha. Roda a página real no Chromium contra o Firebase falso; as regras do banco são
// testadas em pagamento-regras.test.js.
//   node testes/pagamento.test.js          (todos)
//   node testes/pagamento.test.js P4       (só os que começam por esse código)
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

// a mesma conta de semana da página, para montar cenários em datas conhecidas
function sextaDaSemana(ms) {
  const d = new Date(ms); d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
const AGORA = Date.now();
const SEXTA = sextaDaSemana(AGORA);
const DIA = 86400000;
// um instante dentro da semana que termina em SEXTA: a quarta ao meio-dia
const dentroDaSemana = (passos) => {
  const d = new Date(SEXTA + 'T12:00:00');
  d.setDate(d.getDate() - 2 + 7 * (passos || 0));
  return d.getTime();
};

const por = { uid: 'ven', nome: 'Gabrielly' };
const TEC = { uid: 'tec', nome: 'Emerson' };
const TEC2 = { uid: 'tec2', nome: 'Vitor' };

function banco(srv) {
  srv.raiz.usuarios = {
    adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
    ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
    tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true, ara: true, opn: true } },
    tec2: { nome: 'Vitor', usuario: 'vitor', perfil: 'tecnico', ativo: true, lojas: { bac: true } }
  };
  srv.contas = {
    'admin@mrcapas.local': { uid: 'adm', pw: 'x' },
    'gabrielly@mrcapas.local': { uid: 'ven', pw: 'x' },
    'emerson@mrcapas.local': { uid: 'tec', pw: 'x' },
    'vitor@mrcapas.local': { uid: 'tec2', pw: 'x' }
  };
  srv.raiz.tags = { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true } };
  srv.raiz.os = { bac: {}, ara: {}, opn: {} };
}

// uma OS fechada, pronta para entrar no acerto
function osFechada(srv, loja, seq, valorCent, pecaCent, tecnico, quando, extra) {
  const id = ANO + '-' + String(seq).padStart(4, '0');
  const sigla = { bac: 'BAC', ara: 'ARA', opn: 'OPN' }[loja];
  srv.raiz.os[loja][id] = Object.assign({
    numero: sigla + '-' + id, seq: seq, ano: ANO, loja: loja, status: 'fechada',
    criadaEm: quando - 3 * DIA, criadaPor: por,
    cliente: { nome: 'Cliente ' + seq, telefone: '(22) 90000-0000' },
    aparelho: { modelo: 'Aparelho ' + seq, defeito: 'Defeito', estado: 'Liga.' },
    tags: { t1: true }, orcamentoCent: valorCent, prazo: '2030-01-10',
    tecnico: tecnico, servicoFeito: { texto: 'Serviço feito.', em: quando - DIA, por: tecnico },
    valorFinalCent: valorCent, pagoCent: valorCent, docVenda: 'D' + seq,
    entrega: { em: quando - 60000, por: por },
    fechamento: { folha: 'x1', em: quando, por: por },
    anexos: { x1: { tipo: 'entrega_assinada', driveId: 'drive-1', nome: 'f.jpg', em: quando, por: por } }
  }, pecaCent ? { pecas: { p1: { nome: 'Peça', custoCent: pecaCent, comprovante: 'x1', em: quando - DIA, por: por } } } : {}, extra || {});
  return id;
}
function osEmReparo(srv, loja, seq, valorCent, tecnico) {
  const id = ANO + '-' + String(seq).padStart(4, '0');
  const sigla = { bac: 'BAC', ara: 'ARA', opn: 'OPN' }[loja];
  srv.raiz.os[loja][id] = {
    numero: sigla + '-' + id, seq: seq, ano: ANO, loja: loja, status: 'em_reparo',
    criadaEm: AGORA - DIA, criadaPor: por,
    cliente: { nome: 'Cliente ' + seq, telefone: '(22) 90000-0000' },
    aparelho: { modelo: 'Aparelho ' + seq, defeito: 'Defeito', estado: 'Liga.' },
    tags: { t1: true }, orcamentoCent: valorCent, prazo: '2030-01-10', tecnico: tecnico
  };
  return id;
}
const debito = (srv, uid, id, valorCent, descricao, extra) => {
  srv.raiz.debitos = srv.raiz.debitos || {};
  srv.raiz.debitos[uid] = srv.raiz.debitos[uid] || {};
  srv.raiz.debitos[uid][id] = Object.assign({
    tecnico: uid === 'tec' ? TEC : TEC2, descricao: descricao, valorCent: valorCent, abatidoCent: 0,
    em: AGORA - 2 * DIA, por: { uid: 'adm', nome: 'Admin' }
  }, extra || {});
};

const abrir = (browser, srv, opts) => abrirCliente(browser, srv, 'c', htmlBase, Object.assign({ semUsuario: true, url: URL }, opts));
const errosReais = c => c.erros.filter(e => !/Failed to load resource|ERR_FAILED|fonts\./.test(e));
const texto = page => page.$eval('#conteudo', e => e.textContent).catch(() => '');

async function rodar(browser, codigo, titulo, fn) {
  if (filtros.length && !filtros.some(f => codigo.startsWith(f))) return;
  const srv = new Servidor(); banco(srv);
  const antes = falhas.length;
  try { await fn(srv); } catch (e) { falhas.push(`${codigo}: exceção ${e && e.stack || e}`); }
  console.log(`${falhas.length === antes ? 'ok  ' : 'FALHA'} ${codigo} ${titulo}`);
}

(async () => {
  const browser = await chromium.launch();

  await rodar(browser, 'P1', 'as contas da semana, do valor do técnico e dos débitos', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#os' });
    await c.page.waitForFunction(() => typeof sextaDaSemana === 'function');
    const r = await c.page.evaluate(() => {
      // 2026-12-05 é um sábado; a semana dele fecha na sexta 2026-12-11
      const dia = iso => new Date(iso + 'T12:00:00').getTime();
      return {
        sabado: sextaDaSemana(dia('2026-12-05')),
        domingo: sextaDaSemana(dia('2026-12-06')),
        quarta: sextaDaSemana(dia('2026-12-09')),
        sexta: sextaDaSemana(dia('2026-12-11')),
        sabadoSeguinte: sextaDaSemana(dia('2026-12-12')),
        abre: sabadoDaSemana('2026-12-11'),
        anterior: semanaVizinha('2026-12-11', -1),
        proxima: semanaVizinha('2026-12-11', 1),
        nome: nomeDaSemana('2026-12-11'),
        metade: valorTecnicoCent({ valorFinalCent: 33000, pecas: { a: { custoCent: 13000 } } }),
        semPeca: valorTecnicoCent({ valorFinalCent: 12000 }),
        quebrado: valorTecnicoCent({ valorFinalCent: 101, pecas: {} }),
        pecaMaior: valorTecnicoCent({ valorFinalCent: 5000, pecas: { a: { custoCent: 9000 } } }),
        abate: (() => {
          const ds = [{ k: 'a', valorCent: 9000, abatidoCent: 0, em: 1 }, { k: 'b', valorCent: 4500, abatidoCent: 0, em: 2 }];
          const r1 = abaterDebitos(ds, 25500), r2 = abaterDebitos(ds, 10000), r3 = abaterDebitos([], 5000);
          return { cobreTudo: [r1.descontadoCent, r1.liquidoCent, r1.sobraCent],
                   parcial: [r2.descontadoCent, r2.liquidoCent, r2.sobraCent, r2.abatidos.length, r2.abatidos[0].k],
                   semDebito: [r3.descontadoCent, r3.liquidoCent] };
        })()
      };
    });
    confere(r.sabado === '2026-12-11' && r.domingo === '2026-12-11' && r.quarta === '2026-12-11' && r.sexta === '2026-12-11',
      'P1: sábado a sexta deveriam cair na mesma semana: ' + JSON.stringify(r));
    confere(r.sabadoSeguinte === '2026-12-18', 'P1: o sábado seguinte abre outra semana: ' + r.sabadoSeguinte);
    confere(r.abre === '2026-12-05', 'P1: a semana abre no sábado: ' + r.abre);
    confere(r.anterior === '2026-12-04' && r.proxima === '2026-12-18', 'P1: vizinhas: ' + r.anterior + ' / ' + r.proxima);
    confere(r.nome === 'sáb 05/12/2026 a sex 11/12/2026', 'P1: nome da semana: ' + r.nome);
    confere(r.metade === 10000, 'P1: metade de (330 − 130) deveria ser 100: ' + r.metade);
    confere(r.semPeca === 6000, 'P1: sem peça, metade de 120: ' + r.semPeca);
    confere(r.quebrado === 51, 'P1: centavo quebrado arredonda a favor do técnico: ' + r.quebrado);
    confere(r.pecaMaior === 0, 'P1: peça maior que o serviço não vira valor negativo: ' + r.pecaMaior);
    confere(String(r.abate.cobreTudo) === '13500,12000,0', 'P1: débitos cobertos: ' + r.abate.cobreTudo);
    // 10000 cobre os 9000 do primeiro débito e 1000 do segundo: dois abatimentos, 3500 de sobra
    confere(String(r.abate.parcial) === '10000,0,3500,2,a', 'P1: débito maior que o pagamento: ' + r.abate.parcial);
    confere(String(r.abate.semDebito) === '0,5000', 'P1: sem débito, nada desconta: ' + r.abate.semDebito);
    await c.fechar();
  });

  await rodar(browser, 'P2', 'o admin vê as OS da semana com as contas certas', async srv => {
    osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    osFechada(srv, 'ara', 28, 33000, 13000, TEC, dentroDaSemana());
    osFechada(srv, 'opn', 5, 10000, 2000, TEC, dentroDaSemana());
    osFechada(srv, 'bac', 40, 50000, 0, TEC, dentroDaSemana(-1));   // semana passada
    osFechada(srv, 'bac', 41, 20000, 0, TEC2, dentroDaSemana());    // de outro técnico
    osEmReparo(srv, 'bac', 14, 17000, TEC);
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#pagamento' });
    await c.page.waitForSelector('#pg-todas');
    const t = await texto(c.page);
    ['BAC-' + ANO + '-0012', 'ARA-' + ANO + '-0028', 'OPN-' + ANO + '-0005'].forEach(n =>
      confere(t.includes(n), 'P2: deveria listar ' + n));
    confere(!t.includes(ANO + '-0040'), 'P2: a OS da semana passada não entra nesta');
    confere(!t.includes(ANO + '-0041'), 'P2: a OS de outro técnico não entra');
    confere(t.includes('R$ 60,00') && t.includes('R$ 100,00') && t.includes('R$ 40,00'),
      'P2: as metades deveriam ser 60, 100 e 40: ' + t.slice(0, 200));
    confere(t.includes('R$ 200,00'), 'P2: total do técnico deveria ser 200 (60+100+40)');
    confere(t.includes('Ainda não liberadas') && t.includes('BAC-' + ANO + '-0014'), 'P2: a OS em reparo entra na previsão');
    confere(errosReais(c).length === 0, 'P2: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'P3', 'desmarcar uma OS muda o total e pagar parte pede confirmação', async srv => {
    const i1 = osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    osFechada(srv, 'ara', 28, 33000, 13000, TEC, dentroDaSemana());
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#pagamento' });
    await c.page.waitForSelector('#pg-todas');
    confere((await texto(c.page)).includes('R$ 160,00'), 'P3: total inicial deveria ser 160');
    await c.page.click('[data-pag-os="bac|' + i1 + '"]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Marcadas: 1 de 2'));
    confere((await texto(c.page)).includes('Pagar 1 OS'), 'P3: o botão deveria falar em 1 OS');
    await c.page.click('#pg-pagar');
    await c.page.waitForSelector('#pg-confirmar');
    const aviso = await texto(c.page);
    confere(aviso.includes('não marcou todas'), 'P3: deveria avisar do pagamento parcial');
    confere(Object.keys(srv.raiz.acertos || {}).length === 0, 'P3: nada podia ser gravado antes de confirmar');
    await c.page.click('#pg-voltar');
    await c.page.waitForSelector('#pg-pagar');
    confere(Object.keys(srv.raiz.acertos || {}).length === 0, 'P3: voltar não grava nada');
    confere(errosReais(c).length === 0, 'P3: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'P4', 'pagar grava o acerto, marca as OS e abate os débitos', async srv => {
    const i1 = osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    const i2 = osFechada(srv, 'ara', 28, 33000, 13000, TEC, dentroDaSemana());
    debito(srv, 'tec', 'd1', 9000, 'Peça não estornada ao fornecedor');
    debito(srv, 'tec', 'd2', 4500, 'Peça nova do retorno em garantia');
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#pagamento' });
    await c.page.waitForSelector('#pg-todas');
    const t0 = await texto(c.page);
    confere(t0.includes('R$ 160,00'), 'P4: bruto deveria ser 160');
    confere(t0.includes('R$ 25,00'), 'P4: líquido deveria ser 160 − 135 = 25: ' + t0.slice(0, 160));
    await c.page.selectOption('#pg-forma', 'pix');
    await c.page.click('#pg-pagar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Nenhuma OS fechada nesta semana'));
    const acertos = srv.raiz.acertos.tec, chave = Object.keys(acertos)[0], a = acertos[chave];
    confere(Object.keys(acertos).length === 1, 'P4: deveria gravar um acerto');
    confere(a.brutoCent === 16000 && a.debitoCent === 13500 && a.liquidoCent === 2500,
      'P4: contas do acerto: ' + JSON.stringify([a.brutoCent, a.debitoCent, a.liquidoCent]));
    confere(a.semanaFim === SEXTA && a.forma === 'pix', 'P4: semana e forma: ' + a.semanaFim + ' ' + a.forma);
    confere(Object.keys(a.os).length === 2, 'P4: deveria guardar as 2 OS');
    confere(a.os['bac|' + i1].valorCent === 6000 && a.os['ara|' + i2].valorCent === 10000, 'P4: valores por OS');
    confere(srv.raiz.os.bac[i1].acertoTecnico.acerto === chave, 'P4: a OS deveria apontar para o acerto');
    confere(srv.raiz.os.ara[i2].acertoTecnico.valorCent === 10000, 'P4: valor gravado na OS');
    confere(srv.raiz.debitos.tec.d1.abatidoCent === 9000, 'P4: o débito mais antigo deveria ser quitado');
    confere(srv.raiz.debitos.tec.d2.abatidoCent === 4500, 'P4: o segundo débito também');
    confere(errosReais(c).length === 0, 'P4: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'P5', 'débito maior que o pagamento deixa sobra para a semana seguinte', async srv => {
    osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    debito(srv, 'tec', 'd1', 20000, 'Vale adiantado');
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#pagamento' });
    await c.page.waitForSelector('#pg-todas');
    const t = await texto(c.page);
    confere(t.includes('Sobram R$ 140,00'), 'P5: deveria avisar da sobra: ' + t.slice(0, 200));
    await c.page.click('#pg-pagar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Nenhuma OS fechada nesta semana'));
    const a = srv.raiz.acertos.tec[Object.keys(srv.raiz.acertos.tec)[0]];
    confere(a.liquidoCent === 0 && a.debitoCent === 6000, 'P5: o acerto deveria zerar: ' + JSON.stringify(a));
    confere(srv.raiz.debitos.tec.d1.abatidoCent === 6000, 'P5: o débito fica parcialmente abatido');
    await c.fechar();
  });

  await rodar(browser, 'P6', 'OS já paga não volta para a lista', async srv => {
    const i1 = osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana(), {
      acertoTecnico: { acerto: 'ac-antigo', valorCent: 6000, em: AGORA - DIA, por: { uid: 'adm', nome: 'Admin' } }
    });
    osFechada(srv, 'ara', 28, 33000, 13000, TEC, dentroDaSemana());
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#pagamento' });
    await c.page.waitForSelector('#pg-todas');
    const t = await texto(c.page);
    confere(!t.includes('BAC-' + ANO + '-0012'), 'P6: a OS já paga não devia aparecer');
    confere(t.includes('ARA-' + ANO + '-0028'), 'P6: a não paga continua');
    confere(t.includes('Marcadas: 1 de 1'), 'P6: só uma OS na lista');
    await c.fechar();
  });

  await rodar(browser, 'P7', 'o admin lança um débito pela própria tela', async srv => {
    osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#pagamento' });
    await c.page.waitForSelector('#pg-deb-form');
    await c.page.click('#pg-deb-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('pg-deb-erro').textContent.includes('motivo'));
    await c.page.fill('#pg-deb-txt', 'Peça do retorno em garantia');
    await c.page.fill('#pg-deb-val', '45,00');
    await c.page.fill('#pg-deb-os', 'ara-2026-0032');
    await c.page.click('#pg-deb-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Peça do retorno em garantia'));
    const ds = srv.raiz.debitos.tec, d = ds[Object.keys(ds)[0]];
    confere(d.valorCent === 4500 && d.abatidoCent === 0, 'P7: débito gravado: ' + JSON.stringify(d));
    confere(d.numero === 'ARA-2026-0032', 'P7: o número da OS deveria virar maiúsculas: ' + d.numero);
    confere(d.tecnico.uid === 'tec', 'P7: o débito é do técnico escolhido');
    confere((await texto(c.page)).includes('R$ 15,00'), 'P7: o líquido deveria cair para 60 − 45 = 15');
    confere(errosReais(c).length === 0, 'P7: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'P8', 'o técnico vê o que vai receber, sem as OS dos outros', async srv => {
    osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    osFechada(srv, 'ara', 28, 33000, 13000, TEC, dentroDaSemana());
    osFechada(srv, 'bac', 41, 20000, 0, TEC2, dentroDaSemana());
    osEmReparo(srv, 'bac', 14, 17000, TEC);
    debito(srv, 'tec', 'd1', 9000, 'Peça não estornada');
    const c = await abrir(browser, srv, { uid: 'tec', url: URL + '#recebimentos' });
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Liberadas para pagamento'));
    const t = await texto(c.page);
    confere(t.includes('R$ 70,00'), 'P8: deveria receber 160 − 90 = 70: ' + t.slice(0, 200));
    confere(t.includes('BAC-' + ANO + '-0012') && t.includes('ARA-' + ANO + '-0028'), 'P8: deveria listar as suas OS');
    confere(!t.includes(ANO + '-0041'), 'P8: não pode ver a OS de outro técnico');
    confere(t.includes('Peça não estornada') && t.includes('−R$ 90,00'), 'P8: deveria mostrar o débito');
    confere(t.includes('Ainda não liberadas') && t.includes('BAC-' + ANO + '-0014'), 'P8: deveria mostrar a previsão');
    confere(errosReais(c).length === 0, 'P8: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'P9', 'a aba Pagas lista os acertos já feitos', async srv => {
    srv.raiz.acertos = { tec: {
      a1: { tecnico: TEC, semanaFim: '2026-12-11', data: '2026-12-11', forma: 'pix',
        brutoCent: 31000, debitoCent: 0, liquidoCent: 31000,
        os: { 'bac|x': { numero: 'BAC-1', valorCent: 31000 } }, em: AGORA - DIA, por: { uid: 'adm', nome: 'Admin' } },
      a2: { tecnico: TEC, semanaFim: '2026-12-04', data: '2026-12-04', forma: 'pix',
        brutoCent: 20000, debitoCent: 1500, liquidoCent: 18500,
        os: { 'bac|y': { numero: 'BAC-2', valorCent: 20000 } }, em: AGORA - 8 * DIA, por: { uid: 'adm', nome: 'Admin' } }
    } };
    const c = await abrir(browser, srv, { uid: 'tec', url: URL + '#recebimentos' });
    await c.page.waitForSelector('[data-aba-rec=pagas]');
    await c.page.click('[data-aba-rec=pagas]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Semanas pagas'));
    const t = await texto(c.page);
    confere(t.includes('R$ 495,00'), 'P9: total dos acertos deveria ser 310 + 185: ' + t.slice(0, 160));
    confere(t.includes('sáb 05/12/2026 a sex 11/12/2026'), 'P9: deveria nomear a semana');
    confere(t.includes('R$ 185,00') && t.includes('R$ 15,00'), 'P9: deveria mostrar o líquido e o débito da semana');
    confere(errosReais(c).length === 0, 'P9: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'P10', 'vendedor e técnico não entram na tela de pagamento', async srv => {
    osFechada(srv, 'bac', 12, 12000, 0, TEC, dentroDaSemana());
    for (const uid of ['ven', 'tec']) {
      const c = await abrir(browser, srv, { uid: uid, url: URL + '#pagamento' });
      await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.length > 20);
      const t = await texto(c.page);
      confere(!(await c.page.$('#pg-pagar')), 'P10: ' + uid + ' não devia ver o botão de pagar');
      confere(!t.includes('Lançar débito'), 'P10: ' + uid + ' não devia ver o lançamento de débito');
      await c.fechar();
    }
  });

  await browser.close();
  console.log(`\n${ok} verificações passaram, ${falhas.length} falharam`);
  falhas.forEach(f => console.log('  FALHA: ' + f));
  process.exit(falhas.length ? 1 : 0);
})();
