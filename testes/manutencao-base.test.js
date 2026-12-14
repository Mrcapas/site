// Testes da base do sistema de Manutenção (manutencao-teste/index.html): login, perfis, tags do admin.
// Rodam a página real no Chromium contra o Firebase falso de testes/apoio.js. Não tocam em nada real.
//   node testes/manutencao-base.test.js          (todos)
//   node testes/manutencao-base.test.js B3 B5    (só os que começam por esses códigos)
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, Servidor, abrirCliente } = require('./apoio.js');

const PAGINA = process.env.PAGINA || path.join(__dirname, '..', 'manutencao-teste', 'index.html');
const URL = 'https://www.mrcapas.com.br/manutencao-teste/';
const htmlOriginal = fs.readFileSync(PAGINA, 'utf8');
// a página já traz a config real do projeto de teste; para os testes, B1 esvazia os valores e os demais usam valores falsos
const CFG = /(apiKey|authDomain|databaseURL|projectId): '[^']*'/g;
const htmlOriginal2 = htmlOriginal.replace(CFG, "$1: 'PREENCHER'");
const htmlConfigurado = htmlOriginal.replace(CFG, "$1: 'teste'");

const filtros = process.argv.slice(2);
let ok = 0; const falhas = [];
const confere = (cond, msg) => { if (cond) ok++; else falhas.push(msg); };

function banco(srv) {
  srv.raiz.usuarios = {
    adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
    ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
    tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true, ara: true, opn: true } },
    off: { nome: 'Kauã', usuario: 'kaua', perfil: 'vendedor', ativo: false, lojas: { bac: true } }
  };
  srv.contas = {
    'admin@mrcapas.local': { uid: 'adm', pw: 'senha-admin' },
    'gabrielly@mrcapas.local': { uid: 'ven', pw: 'senha-ven' },
    'emerson@mrcapas.local': { uid: 'tec', pw: 'senha-tec' },
    'kaua@mrcapas.local': { uid: 'off', pw: 'senha-off' },
    'novato@mrcapas.local': { uid: 'novato', pw: 'senha-novato' }
  };
}

const textos = (page, sel) => page.$$eval(sel, els => els.map(e => e.textContent.trim()));
const visivel = (page, sel) => page.$eval(sel, e => !e.hidden && e.offsetParent !== null).catch(() => false);
const errosReais = c => c.erros.filter(e => !/Failed to load resource|ERR_FAILED|fonts\./.test(e));

async function rodar(browser, codigo, titulo, fn) {
  if (filtros.length && !filtros.some(f => codigo.startsWith(f))) return;
  const srv = new Servidor(); banco(srv);
  const antes = falhas.length;
  try { await fn(srv); } catch (e) { falhas.push(`${codigo}: exceção ${e && e.stack || e}`); }
  console.log(`${falhas.length === antes ? 'ok  ' : 'FALHA'} ${codigo} ${titulo}`);
}

const abrir = (browser, srv, opts = {}) => abrirCliente(browser, srv, 'c', opts.html || htmlConfigurado, Object.assign({ semUsuario: true, url: URL }, opts));

(async () => {
  const browser = await chromium.launch();

  await rodar(browser, 'B1', 'sem configuração do Firebase, a página avisa e não tenta entrar', async srv => {
    const c = await abrir(browser, srv, { html: htmlOriginal2, semLogin: true });
    await c.page.waitForTimeout(300);
    confere(await visivel(c.page, '#tela-config'), 'B1: deveria mostrar o aviso de configuração pendente');
    confere(!(await visivel(c.page, '#tela-login')), 'B1: não deveria mostrar o login sem configuração');
    confere(errosReais(c).length === 0, 'B1: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'B2', 'login: erro de senha, entrada correta e nome na barra', async srv => {
    const c = await abrir(browser, srv, { semLogin: true });
    await c.page.waitForSelector('#tela-login:not([hidden])');
    confere(await visivel(c.page, '#faixa-teste'), 'B2: a faixa de ambiente de teste deveria aparecer');
    await c.page.fill('#l-user', 'admin'); await c.page.fill('#l-pass', 'errada'); await c.page.click('#l-entrar');
    await c.page.waitForFunction(() => document.getElementById('l-erro').textContent.length > 0);
    confere((await c.page.textContent('#l-erro')).includes('incorretos'), 'B2: deveria dizer usuário ou senha incorretos');
    confere((await c.page.inputValue('#l-pass')) === '', 'B2: a senha errada deveria ser apagada do campo');
    await c.page.fill('#l-user', ' Admin '); await c.page.fill('#l-pass', 'senha-admin'); await c.page.click('#l-entrar');
    await c.page.waitForSelector('#app:not([hidden])');
    confere((await c.page.textContent('#quem-nome')) === 'Admin · Admin', 'B2: nome e perfil na barra: ' + await c.page.textContent('#quem-nome'));
    confere(errosReais(c).length === 0, 'B2: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'B3', 'manter conectado escolhe a persistência certa', async srv => {
    const c = await abrir(browser, srv, { semLogin: true });
    await c.page.waitForSelector('#tela-login:not([hidden])');
    await c.page.evaluate(() => { const a = firebase.auth(); const orig = a.setPersistence; window.__pers = []; a.setPersistence = m => { window.__pers.push(m); return orig.call(a, m); }; });
    await c.page.fill('#l-user', 'emerson'); await c.page.fill('#l-pass', 'senha-tec'); await c.page.click('#l-entrar');
    await c.page.waitForSelector('#app:not([hidden])');
    await c.page.click('#btn-sair'); await c.page.waitForSelector('#tela-login:not([hidden])');
    await c.page.check('#l-manter');
    await c.page.fill('#l-user', 'emerson'); await c.page.fill('#l-pass', 'senha-tec'); await c.page.click('#l-entrar');
    await c.page.waitForSelector('#app:not([hidden])');
    const pers = await c.page.evaluate(() => window.__pers);
    confere(JSON.stringify(pers) === JSON.stringify(['session', 'local']), 'B3: persistências usadas: ' + JSON.stringify(pers));
    await c.fechar();
  });

  await rodar(browser, 'B4', 'cada perfil vê só as suas abas', async srv => {
    const esperado = {
      adm: ['Ordens de serviço', 'Pagamento do técnico', 'Tags de serviço', 'Acessos'],
      ven: ['Ordens de serviço'],
      tec: ['Minhas OS', 'Meus recebimentos']
    };
    for (const uid of Object.keys(esperado)) {
      const c = await abrir(browser, srv, { uid });
      await c.page.waitForSelector('#app:not([hidden])');
      const abas = await textos(c.page, '#nav a');
      confere(JSON.stringify(abas) === JSON.stringify(esperado[uid]), `B4: abas de ${uid}: ${JSON.stringify(abas)}`);
      confere(errosReais(c).length === 0, `B4: erros no console (${uid}): ` + errosReais(c).join(' | '));
      await c.fechar();
    }
  });

  await rodar(browser, 'B5', 'vendedor e técnico não abrem abas de admin pelo endereço', async srv => {
    for (const [uid, hash] of [['ven', '#tags'], ['ven', '#acessos'], ['tec', '#tags'], ['tec', '#pagamento']]) {
      const c = await abrir(browser, srv, { uid, url: URL + hash });
      await c.page.waitForSelector('#app:not([hidden])');
      const atual = await c.page.getAttribute('#nav a[aria-current=page]', 'data-aba');
      confere(atual === 'os', `B5: ${uid} em ${hash} deveria cair em "os", caiu em ${atual}`);
      confere(!(await c.page.$('#tg-form')), `B5: ${uid} não deveria ver o formulário de tags`);
      await c.fechar();
    }
  });

  await rodar(browser, 'B6', 'usuário desativado, sem cadastro ou com perfil desconhecido não entra', async srv => {
    srv.raiz.usuarios.estranho = { nome: 'X', usuario: 'xx', perfil: 'dono', ativo: true };
    srv.contas['estranho@mrcapas.local'] = { uid: 'estranho', pw: 'p' };
    for (const [email, pw, trecho] of [['kaua@mrcapas.local', 'senha-off', 'desativado'], ['novato@mrcapas.local', 'senha-novato', 'ainda não foi liberado'], ['estranho@mrcapas.local', 'p', 'desconhecido']]) {
      const c = await abrir(browser, srv, { semLogin: true });
      await c.page.waitForSelector('#tela-login:not([hidden])');
      await c.page.fill('#l-user', email.split('@')[0]); await c.page.fill('#l-pass', pw); await c.page.click('#l-entrar');
      await c.page.waitForSelector('#tela-semacesso:not([hidden])');
      const msg = await c.page.textContent('#sa-msg');
      confere(msg.includes(trecho), `B6: mensagem para ${email}: ${msg}`);
      confere(!(await visivel(c.page, '#app')), `B6: ${email} não deveria ver o sistema`);
      await c.page.click('#sa-sair'); await c.page.waitForSelector('#tela-login:not([hidden])');
      await c.fechar();
    }
  });

  await rodar(browser, 'B7', 'sair volta para o login e encerra a sessão', async srv => {
    const c = await abrir(browser, srv, { uid: 'ven' });
    await c.page.waitForSelector('#app:not([hidden])');
    await c.page.click('#btn-sair');
    await c.page.waitForSelector('#tela-login:not([hidden])');
    confere((await c.page.evaluate(() => window.__fbSaiu)) === 1, 'B7: deveria ter chamado signOut uma vez');
    confere(!(await visivel(c.page, '#app')), 'B7: o sistema deveria sumir depois de sair');
    await c.fechar();
  });

  await rodar(browser, 'B8', 'admin: tags padrão, adicionar, duplicada, desativar e renomear', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#tags' });
    await c.page.waitForSelector('#tg-padrao');
    await c.page.click('#tg-padrao');
    await c.page.waitForFunction(() => document.querySelectorAll('#tg-lista tr[data-id]').length === 11);
    const salvas = Object.values(srv.raiz.tags || {});
    confere(salvas.length === 11, 'B8: deveriam existir 11 tags no banco, há ' + salvas.length);
    confere(salvas.every(t => Object.keys(t).sort().join() === 'ativo,exigePeca,nome'), 'B8: as tags só podem ter nome, exigePeca e ativo');
    confere(salvas.filter(t => t.exigePeca).length === 6 && salvas.filter(t => !t.exigePeca).length === 5, 'B8: 6 com peça e 5 sem peça');
    // adicionar
    await c.page.fill('#tg-nome', 'Troca de alto-falante'); await c.page.click('#tg-form button[type=submit]');
    await c.page.waitForFunction(() => document.querySelectorAll('#tg-lista tr[data-id]').length === 12);
    // duplicada (sem diferenciar maiúsculas)
    await c.page.fill('#tg-nome', 'formatação'); await c.page.click('#tg-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('tg-erro').textContent.includes('Já existe'));
    confere(Object.keys(srv.raiz.tags).length === 12, 'B8: tag duplicada não deveria ser gravada');
    // nome inválido
    await c.page.fill('#tg-nome', 'A'); await c.page.click('#tg-form button[type=submit]');
    await c.page.waitForFunction(() => document.getElementById('tg-erro').textContent.includes('2 a 40'));
    // desativar
    const linhaForm = c.page.locator('#tg-lista tr', { hasText: 'Formatação' });
    await linhaForm.locator('button[data-acao=alternar]').click();
    await c.page.waitForFunction(() => [...document.querySelectorAll('#tg-lista tr')].some(tr => tr.textContent.includes('Formatação') && tr.textContent.includes('Desativada')));
    const formatacao = Object.values(srv.raiz.tags).find(t => t.nome === 'Formatação');
    confere(formatacao && formatacao.ativo === false, 'B8: Formatação deveria estar desativada no banco');
    // renomear
    await c.page.locator('#tg-lista tr', { hasText: 'Banho químico' }).locator('button[data-acao=renomear]').click();
    await c.page.fill('#tg-lista input', 'Banho químico completo'); await c.page.click('#tg-lista [data-salvar]');
    await c.page.waitForFunction(() => [...document.querySelectorAll('#tg-lista tr')].some(tr => tr.textContent.includes('Banho químico completo')));
    confere(Object.values(srv.raiz.tags).some(t => t.nome === 'Banho químico completo'), 'B8: o novo nome deveria estar no banco');
    confere(errosReais(c).length === 0, 'B8: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'B9', 'nomes com HTML aparecem como texto, nunca como código', async srv => {
    srv.raiz.tags = { t1: { nome: '<img src=x onerror="window.__xss=1">', exigePeca: true, ativo: true } };
    srv.raiz.usuarios.adm.nome = '<b>Admin</b>';
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#tags' });
    await c.page.waitForSelector('#tg-lista tr[data-id]');
    confere(!(await c.page.$('#tg-lista img')), 'B9: o nome da tag não pode virar elemento');
    confere((await c.page.textContent('#quem-nome')).includes('<b>Admin</b>'), 'B9: o nome do usuário deve aparecer literal');
    confere(!(await c.page.evaluate(() => window.__xss)), 'B9: nenhum script do dado pode rodar');
    await c.fechar();
  });

  await rodar(browser, 'B10', 'admin vê a lista de acessos', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#acessos' });
    await c.page.waitForSelector('#ac-lista table');
    const nomes = await textos(c.page, '#ac-lista tbody tr td:first-child');
    confere(nomes.length === 4 && nomes.includes('Kauã') && nomes.includes('Emerson'), 'B10: usuários listados: ' + JSON.stringify(nomes));
    const situacoes = await textos(c.page, '#ac-lista tbody tr .chip');
    confere(situacoes.filter(s => s === 'Desativado').length === 1, 'B10: deveria haver 1 desativado: ' + JSON.stringify(situacoes));
    await c.fechar();
  });

  await rodar(browser, 'B11', 'primeiro acesso cria o admin (login + cadastro) e entra no sistema', async srv => {
    srv.raiz.usuarios = undefined; srv.contas = {};
    const normal = await abrir(browser, srv, { semLogin: true });
    await normal.page.waitForSelector('#tela-login:not([hidden])');
    confere(!(await visivel(normal.page, '#tela-primeiro')), 'B11: sem o endereço especial, o primeiro acesso não aparece');
    await normal.fechar();
    const c = await abrir(browser, srv, { semLogin: true, url: URL + '#primeiro-acesso' });
    await c.page.waitForSelector('#tela-primeiro:not([hidden])');
    await c.page.fill('#p-nome', 'Dono'); await c.page.fill('#p-user', 'admin');
    await c.page.fill('#p-pass', 'senha-forte-1'); await c.page.fill('#p-pass2', 'senha-forte-1');
    await c.page.click('#p-criar');
    await c.page.waitForSelector('#app:not([hidden])');
    confere((await c.page.textContent('#quem-nome')) === 'Dono · Admin', 'B11: barra: ' + await c.page.textContent('#quem-nome'));
    const conta = srv.contas['admin@mrcapas.local'];
    confere(conta && conta.pw === 'senha-forte-1', 'B11: o login deveria existir no Authentication');
    const cad = conta && srv.raiz.usuarios && srv.raiz.usuarios[conta.uid];
    confere(cad && cad.perfil === 'admin' && cad.ativo === true && cad.usuario === 'admin' && cad.nome === 'Dono', 'B11: cadastro: ' + JSON.stringify(cad));
    confere(Object.keys(cad || {}).sort().join() === 'ativo,nome,perfil,usuario', 'B11: o cadastro só pode ter os 4 campos');
    confere((await textos(c.page, '#nav a')).length === 4, 'B11: o admin novo deveria ver as 4 abas');
    confere(!(await c.page.evaluate(() => location.hash.includes('primeiro'))), 'B11: o endereço deveria sair do modo primeiro acesso');
    confere(errosReais(c).length === 0, 'B11: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'B12', 'primeiro acesso valida os campos antes de criar qualquer coisa', async srv => {
    srv.raiz.usuarios = undefined; srv.contas = {};
    const c = await abrir(browser, srv, { semLogin: true, url: URL + '#primeiro-acesso' });
    await c.page.waitForSelector('#tela-primeiro:not([hidden])');
    const tenta = async (user, p1, p2, trecho) => {
      await c.page.fill('#p-user', user); await c.page.fill('#p-pass', p1); await c.page.fill('#p-pass2', p2); await c.page.click('#p-criar');
      const msg = await c.page.textContent('#p-erro');
      confere(msg.includes(trecho), `B12: com (${user}, ${p1.length}, ${p2.length}) a mensagem deveria conter "${trecho}": ${msg}`);
    };
    await tenta('admin', 'curta', 'curta', '8 caracteres');
    await tenta('admin', 'senha-forte-1', 'outra-senha-1', 'não são iguais');
    await tenta('Admin Geral', 'senha-forte-1', 'senha-forte-1', 'Usuário');
    confere(Object.keys(srv.contas).length === 0, 'B12: nenhum login pode ter sido criado');
    confere(!srv.raiz.usuarios, 'B12: nenhum cadastro pode ter sido gravado');
    await c.fechar();
  });

  await rodar(browser, 'B13', 'se as regras recusarem o cadastro, o login criado é apagado', async srv => {
    srv.raiz.usuarios = undefined; srv.contas = {};
    const c = await abrir(browser, srv, { semLogin: true, url: URL + '#primeiro-acesso' });
    await c.page.waitForSelector('#tela-primeiro:not([hidden])');
    await c.page.evaluate(() => { firebase.database().ref = () => ({ set: () => Promise.reject(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' })) }); });
    await c.page.fill('#p-pass', 'senha-forte-1'); await c.page.fill('#p-pass2', 'senha-forte-1'); await c.page.click('#p-criar');
    await c.page.waitForFunction(() => document.getElementById('p-erro').textContent.length > 0);
    confere((await c.page.textContent('#p-erro')).includes('já tem usuários'), 'B13: mensagem: ' + await c.page.textContent('#p-erro'));
    confere(Object.keys(srv.contas).length === 0, 'B13: o login criado deveria ter sido apagado');
    confere((await c.page.evaluate(() => window.__fbApagou)) === 1, 'B13: deveria ter chamado delete uma vez');
    confere(await visivel(c.page, '#tela-primeiro'), 'B13: deveria continuar na tela de primeiro acesso, sem piscar "Sem acesso"');
    confere(!(await visivel(c.page, '#tela-semacesso')), 'B13: não deveria mostrar Sem acesso');
    await c.fechar();
  });

  await rodar(browser, 'B14', 'o endereço troca entre login e primeiro acesso sem recarregar', async srv => {
    srv.raiz.usuarios = undefined; srv.contas = {};
    const c = await abrir(browser, srv, { semLogin: true });
    await c.page.waitForSelector('#tela-login:not([hidden])');
    await c.page.evaluate(() => { location.hash = '#primeiro-acesso'; });
    await c.page.waitForSelector('#tela-primeiro:not([hidden])');
    confere(!(await visivel(c.page, '#tela-login')), 'B14: o login deveria sumir ao ir para o primeiro acesso');
    await c.page.click('#p-voltar');
    await c.page.waitForSelector('#tela-login:not([hidden])');
    confere(!(await visivel(c.page, '#tela-primeiro')), 'B14: "Voltar ao login" deveria sair do primeiro acesso');
    confere(!(await c.page.evaluate(() => location.hash)), 'B14: o endereço deveria voltar ao normal');
    confere(errosReais(c).length === 0, 'B14: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await browser.close();
  console.log(`\n${ok} verificações passaram, ${falhas.length} falharam`);
  falhas.forEach(f => console.log('  FALHA: ' + f));
  process.exit(falhas.length ? 1 : 0);
})();
