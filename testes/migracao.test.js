// Migração dos serviços antigos (etapa 8): a tela do admin que cria as OS de histórico,
// e as regras do banco que aceitam uma OS nascendo fechada só quando ela vem marcada.
//   node testes/migracao.test.js          (todos)
//   node testes/migracao.test.js M3       (só os que começam por esse código)
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, Servidor, abrirCliente } = require('./apoio.js');
const { permitido } = require('./regras-avaliador.js');

const PAGINA = process.env.PAGINA || path.join(__dirname, '..', 'manutencao-teste', 'index.html');
const REGRAS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manutencao-teste', 'regras.json'), 'utf8'));
const URL = 'https://www.mrcapas.com.br/manutencao-teste/';
const htmlBase = fs.readFileSync(PAGINA, 'utf8')
  .replace(/(apiKey|authDomain|databaseURL|projectId): '[^']*'/g, "$1: 'teste'")
  .replace(/const ANEXOS_URL = '[^']*'/, "const ANEXOS_URL = 'https://script.google.com/macros/s/teste/exec'");

const filtros = process.argv.slice(2);
let ok = 0; const falhas = [];
const confere = (cond, msg) => { if (cond) ok++; else falhas.push(msg); };

function banco(srv) {
  srv.raiz.usuarios = {
    adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
    ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
    tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true, ara: true, opn: true } }
  };
  srv.contas = {
    'admin@mrcapas.local': { uid: 'adm', pw: 'x' },
    'gabrielly@mrcapas.local': { uid: 'ven', pw: 'x' },
    'emerson@mrcapas.local': { uid: 'tec', pw: 'x' }
  };
  srv.raiz.tags = { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true } };
}

const item = (extra) => Object.assign({
  loja: 'ara', cliente: 'Mariana Pereira', aparelho: 'Moto G06', servico: 'troca de tela',
  entrada: '2026-10-31', conclusao: '2026-11-03', valorCent: 28000, pecaCent: 8250,
  pago: true, origem: 'financeiro'
}, extra || {});

const abrir = (browser, srv, opts) => abrirCliente(browser, srv, 'c', htmlBase, Object.assign({ semUsuario: true, url: URL }, opts));
const errosReais = c => c.erros.filter(e => !/Failed to load resource|ERR_FAILED|fonts\./.test(e));
const texto = page => page.$eval('#conteudo', e => e.textContent).catch(() => '');
async function colar(page, lista) {
  await page.fill('#mig-json', JSON.stringify(lista));
  await page.click('#mig-conferir');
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

  await rodar(browser, 'M1', 'a tela recusa o que está fora do formato', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#migracao' });
    await c.page.waitForSelector('#mig-conferir');
    await c.page.fill('#mig-json', 'isso não é json');
    await c.page.click('#mig-conferir');
    await c.page.waitForFunction(() => document.getElementById('mig-erro').textContent.includes('JSON'));
    await colar(c.page, [item({ loja: 'xxx' })]);
    await c.page.waitForFunction(() => document.getElementById('mig-erro').textContent.includes('loja desconhecida'));
    await colar(c.page, [item({ conclusao: '03/11/2026' })]);
    await c.page.waitForFunction(() => document.getElementById('mig-erro').textContent.includes('AAAA-MM-DD'));
    await colar(c.page, [item({ valorCent: '280' })]);
    await c.page.waitForFunction(() => document.getElementById('mig-erro').textContent.includes('valorCent'));
    await colar(c.page, [item({ cliente: '' })]);
    await c.page.waitForFunction(() => document.getElementById('mig-erro').textContent.includes('falta cliente'));
    await colar(c.page, [item({ origem: 'outro lugar' })]);
    await c.page.waitForFunction(() => document.getElementById('mig-erro').textContent.includes('origem'));
    confere(!(await c.page.$('#mig-gravar')), 'M1: não devia liberar a gravação com erro');
    confere(Object.keys(srv.raiz.os || {}).length === 0, 'M1: nada podia ser gravado');
    confere(errosReais(c).length === 0, 'M1: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'M2', 'a prévia mostra as contas antes de gravar', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#migracao' });
    await c.page.waitForSelector('#mig-conferir');
    await colar(c.page, [
      item(), item({ loja: 'bac', valorCent: 23000, pecaCent: 7000 }),
      item({ loja: 'ara', valorCent: 50000, pecaCent: 28000, pago: false, origem: 'planilha' })
    ]);
    await c.page.waitForSelector('#mig-gravar');
    const t = await texto(c.page);
    confere(t.includes('Araruama Centro: 2') && t.includes('Bacaxá: 1'), 'M2: contagem por loja: ' + t.slice(0, 200));
    confere(t.includes('R$ 1.010,00'), 'M2: valor total deveria ser 280+230+500');
    confere(t.includes('R$ 432,50'), 'M2: peças deveriam somar 82,50+70+280');
    confere(t.includes('2 de 3'), 'M2: deveria dizer quantas já estão pagas');
    confere(t.includes('R$ 110,00'), 'M2: o que entra no próximo acerto é metade de (500−280)');
    confere(t.includes('Emerson'), 'M2: deveria dizer de qual técnico são');
    confere(errosReais(c).length === 0, 'M2: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'M3', 'gravar cria as OS fechadas, numeradas por loja', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#migracao' });
    await c.page.waitForSelector('#mig-conferir');
    await colar(c.page, [
      item(), item({ cliente: 'Fernanda Rangel', conclusao: '2026-11-07' }),
      item({ loja: 'bac', cliente: 'Patricia', aparelho: 'J5', servico: 'bateria', valorCent: 23000, pecaCent: 7000 })
    ]);
    await c.page.waitForSelector('#mig-gravar');
    await c.page.click('#mig-gravar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Migração feita'));
    const ara = srv.raiz.os.ara, bac = srv.raiz.os.bac;
    confere(Object.keys(ara).length === 2 && Object.keys(bac).length === 1, 'M3: deveria criar 2 em Araruama e 1 em Bacaxá');
    const ids = Object.keys(ara).sort();
    confere(ids[0] === '2026-0001' && ids[1] === '2026-0002', 'M3: numeração de Araruama: ' + ids);
    confere(Object.keys(bac)[0] === '2026-0001', 'M3: Bacaxá numera do 1 também: ' + Object.keys(bac)[0]);
    const o = ara['2026-0001'];
    confere(o.status === 'fechada', 'M3: a OS deveria nascer fechada: ' + o.status);
    confere(o.numero === 'ARA-2026-0001', 'M3: número: ' + o.numero);
    confere(o.migrada && o.migrada.origem === 'financeiro', 'M3: deveria vir marcada como migrada');
    confere(o.migrada.pecasCent === 8250, 'M3: o custo da peça fica no nó migrada: ' + o.migrada.pecasCent);
    confere(o.valorFinalCent === 28000 && o.pagoCent === 28000, 'M3: valor e pago');
    confere(o.tecnico && o.tecnico.uid === 'tec', 'M3: o técnico escolhido deveria entrar');
    confere(o.cliente.nome === 'Mariana Pereira' && o.cliente.telefone === '', 'M3: cliente sem telefone');
    confere(!o.anexos && !o.docVenda && !o.pecas, 'M3: não inventa anexo, DOC nem peça com comprovante');
    confere(o.servicoFeito.texto === 'troca de tela', 'M3: o serviço antigo vira o serviço realizado');
    confere(String(o.aparelho.estado).includes('migrado'), 'M3: o estado deveria dizer que é migrado');
    confere(new Date(o.criadaEm).getFullYear() === 2026, 'M3: a data de entrada antiga deveria ser mantida');
    confere(srv.raiz.tags.migrado && srv.raiz.tags.migrado.ativo === true, 'M3: a tag de migrado deveria ser criada');
    confere(errosReais(c).length === 0, 'M3: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'M4', 'as já pagas não entram no acerto, as pendentes entram', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#migracao' });
    await c.page.waitForSelector('#mig-conferir');
    // uma paga e uma pendente, as duas fechadas na mesma semana
    await colar(c.page, [
      item({ conclusao: '2026-12-23', pago: true, sextaAcerto: '2026-12-25' }),
      item({ cliente: 'Outro', conclusao: '2026-12-23', valorCent: 50000, pecaCent: 28000, pago: false, origem: 'planilha' })
    ]);
    await c.page.waitForSelector('#mig-gravar');
    await c.page.click('#mig-gravar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Migração feita'));
    const os = srv.raiz.os.ara;
    const paga = os['2026-0001'], pendente = os['2026-0002'];
    confere(paga.acertoTecnico && paga.acertoTecnico.valorCent === 9875, 'M4: a paga leva o carimbo do acerto antigo: ' + JSON.stringify(paga.acertoTecnico));
    confere(String(paga.acertoTecnico.acerto).indexOf('migrado-') === 0, 'M4: o carimbo deveria dizer que é migrado');
    confere(!pendente.acertoTecnico, 'M4: a pendente não leva carimbo');
    // e a tela do pagamento, na semana daquela sexta, mostra só a pendente
    await c.page.goto(URL + '#pagamento');
    await c.page.waitForSelector('#pg-ant');
    await c.page.evaluate(() => { _pag.semana = '2026-12-25'; desenharPagamento(); });
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('sáb 19/12'));
    const t = await texto(c.page);
    confere(t.includes('ARA-2026-0002'), 'M4: a pendente deveria aparecer no acerto');
    confere(!t.includes('ARA-2026-0001'), 'M4: a já paga não pode aparecer');
    confere(t.includes('R$ 110,00'), 'M4: metade de (500 − 280): ' + t.slice(0, 200));
    confere(errosReais(c).length === 0, 'M4: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'M5', 'a OS migrada abre no detalhe sem quebrar', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#migracao' });
    await c.page.waitForSelector('#mig-conferir');
    await colar(c.page, [item()]);
    await c.page.waitForSelector('#mig-gravar');
    await c.page.click('#mig-gravar');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('Migração feita'));
    await c.page.goto(URL + '#os/ara/2026-0001');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('ARA-2026-0001'));
    const t = await texto(c.page);
    confere(t.includes('Mariana Pereira'), 'M5: deveria mostrar o cliente');
    confere(t.includes('Fechada'), 'M5: deveria aparecer como fechada');
    await c.page.click('[data-aba-os=fechamento]');
    await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.includes('O que falta para fechar'));
    confere(errosReais(c).length === 0, 'M5: erros no console ao abrir a OS migrada: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'M6', 'só o admin vê a migração', async srv => {
    for (const uid of ['ven', 'tec']) {
      const c = await abrir(browser, srv, { uid: uid, url: URL + '#migracao' });
      await c.page.waitForFunction(() => document.getElementById('conteudo').textContent.length > 20);
      confere(!(await c.page.$('#mig-json')), 'M6: ' + uid + ' não devia ver a tela de migração');
      await c.fechar();
    }
    // e a migração não fica no menu de ninguém: chega-se a ela pelo botão em Acessos
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#acessos' });
    await c.page.waitForSelector('[data-ir=migracao]');
    const abas = await c.page.$$eval('#nav .nav-item', es => es.map(e => e.textContent));
    confere(abas.indexOf('Migração') < 0, 'M6: a migração não devia estar no menu: ' + abas.join(', '));
    await c.page.click('[data-ir=migracao]');
    await c.page.waitForSelector('#mig-json');
    confere(true, 'M6: o botão de Acessos leva à migração');
    await c.fechar();
  });

  await browser.close();

  // ── regras do banco ────────────────────────────────────────────────────────
  if (!filtros.length || filtros.some(f => 'M7'.startsWith(f))) {
    // o "agora" do cenário precisa ser posterior aos serviços migrados, senão a regra
    // que impede data no futuro recusa tudo
    const AGORA = new Date('2026-12-30T10:00:00').getTime();
    const ENTRADA = new Date('2026-10-31T12:00:00').getTime();
    const CONCLUSAO = new Date('2026-11-03T12:00:00').getTime();
    const eu = { uid: 'adm', nome: 'Admin' };
    const bancoRegras = {
      usuarios: {
        adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
        ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { ara: true } }
      },
      tags: { migrado: { nome: 'Serviço migrado', exigePeca: false, ativo: true } }
    };
    const osMigrada = (extra) => Object.assign({
      numero: 'ARA-2026-0001', seq: 1, ano: 2026, loja: 'ara', status: 'fechada',
      criadaEm: ENTRADA, criadaPor: eu,
      cliente: { nome: 'Mariana Pereira', telefone: '' },
      aparelho: { modelo: 'Moto G06', defeito: 'troca de tela', estado: 'Serviço migrado do controle antigo.' },
      tags: { migrado: true }, orcamentoCent: 28000, prazo: '2026-11-03',
      valorFinalCent: 28000, pagoCent: 28000,
      servicoFeito: { texto: 'troca de tela', em: CONCLUSAO, por: eu },
      entrega: { em: CONCLUSAO, por: eu }, fechamento: { em: CONCLUSAO, por: eu },
      migrada: { origem: 'financeiro', pecasCent: 8250, em: AGORA, por: eu }
    }, extra || {});
    const prova = (nome, esperado, novo, auth) => {
      const r = permitido(REGRAS, bancoRegras, { op: 'write', path: 'os/ara/2026-0001', novo: novo, auth: { uid: auth }, agora: AGORA });
      confere(r === esperado, `M7 ${nome}: esperado ${esperado}, veio ${r}`);
    };
    prova('o admin cria a OS de histórico', true, osMigrada(), 'adm');
    // o vendedor manda uma OS de histórico impecável: o que o barra é só não ser admin
    const peloVendedor = { uid: 'ven', nome: 'Gabrielly' };
    prova('o vendedor não cria OS de histórico', false, osMigrada({
      criadaPor: peloVendedor, servicoFeito: { texto: 'troca de tela', em: CONCLUSAO, por: peloVendedor },
      entrega: { em: CONCLUSAO, por: peloVendedor }, fechamento: { em: CONCLUSAO, por: peloVendedor },
      migrada: { origem: 'financeiro', pecasCent: 8250, em: AGORA, por: peloVendedor } }), 'ven');
    // sem a marca, uma OS não nasce fechada — com os carimbos de hora de agora, para que
    // o que recuse seja a regra do status, e não a data antiga
    const semMarca = osMigrada({ criadaEm: AGORA, servicoFeito: { texto: 'troca de tela', em: AGORA, por: eu },
      entrega: { em: AGORA, por: eu }, fechamento: { em: AGORA, por: eu },
      cliente: { nome: 'Mariana Pereira', telefone: '(22) 90000-0000' } });
    delete semMarca.migrada;
    // com a folha assinada no lugar, para que o que recuse seja só a regra de nascer fechada
    const semFechamento = JSON.parse(JSON.stringify(semMarca));
    delete semFechamento.fechamento;
    prova('sem a marca, não nasce fechada', false, semFechamento, 'adm');
    // e nem levando a folha junto: o anexo ainda não existe no banco na hora de criar
    semMarca.anexos = { x3: { tipo: 'entrega_assinada', driveId: 'drive-3', nome: 'f.jpg', em: AGORA, por: eu } };
    semMarca.fechamento = { em: AGORA, por: eu, folha: 'x3' };
    prova('sem a marca, não nasce fechada nem com a folha junto', false, semMarca, 'adm');
    prova('origem precisa ser financeiro ou planilha', false, osMigrada({ migrada: { origem: 'whatsapp', em: AGORA, por: eu } }), 'adm');
    prova('a data de entrada não pode ser no futuro', false, osMigrada({ criadaEm: AGORA + 86400000 }), 'adm');
    prova('telefone vazio passa só porque é migrada', true, osMigrada({ cliente: { nome: 'Mariana Pereira', telefone: '' } }), 'adm');
    prova('o fechamento de histórico não precisa de folha', true, osMigrada({ fechamento: { em: CONCLUSAO, por: eu } }), 'adm');
    // uma OS normal nasce aberta, com a hora de agora e sem os nós do fechamento
    const normal = osMigrada(); delete normal.migrada; delete normal.servicoFeito; delete normal.entrega;
    delete normal.fechamento; delete normal.valorFinalCent; delete normal.pagoCent;
    normal.status = 'aberta'; normal.criadaEm = AGORA; normal.cliente = { nome: 'Mariana Pereira', telefone: '(22) 90000-0000' };
    prova('OS normal continua nascendo aberta', true, normal, 'adm');
    prova('OS normal com telefone vazio continua recusada', false,
      Object.assign({}, normal, { cliente: { nome: 'Mariana Pereira', telefone: '' } }), 'adm');
    const comFolhaInventada = osMigrada({ fechamento: { em: CONCLUSAO, por: eu, folha: 'x9' } });
    prova('mesmo migrada, folha que não existe não cola', false, comFolhaInventada, 'adm');
    console.log('ok   M7 as regras aceitam a OS de histórico só do admin e só marcada');
  }

  console.log(`\n${ok} verificações passaram, ${falhas.length} falharam`);
  falhas.forEach(f => console.log('  FALHA: ' + f));
  process.exit(falhas.length ? 1 : 0);
})();
