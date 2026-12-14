// Testes da base do sistema de Manutenção (manutencao-teste/index.html): login, perfis, tags do admin.
// Rodam a página real no Chromium contra o Firebase falso de testes/apoio.js. Não tocam em nada real.
//   node testes/manutencao-base.test.js          (todos)
//   node testes/manutencao-base.test.js B3 B5    (só os que começam por esses códigos)
'use strict';
const fs = require('fs');
const path = require('path');
const { chromium, Servidor, abrirCliente } = require('./apoio.js');
const { permitido } = require('./regras-avaliador.js');
const REGRAS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manutencao-teste', 'regras.json'), 'utf8'));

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

const ANO = new Date().getFullYear();
// tags de serviço para as telas de OS (o teste das tags, B8, precisa do banco sem tags)
function comTags(srv) {
  srv.raiz.tags = {
    t1: { nome: 'Troca de tela', exigePeca: true, ativo: true },
    t2: { nome: 'Formatação', exigePeca: false, ativo: true },
    t3: { nome: 'Troca de bateria', exigePeca: true, ativo: false }
  };
  return srv;
}
async function preencherOS(page, mudancas) {
  const v = Object.assign({ nome: 'Marcos Antônio de Souza', doc: '111.444.777-35', tel: '(22) 98888-7766', mail: '',
    modelo: 'Samsung Galaxy A15', defeito: 'Tela quebrada, touch não responde',
    estado: 'Liga. Trinca no canto superior direito.', analise: '', orc: '280,00', sinal: '', tag: 't1' }, mudancas || {});
  await page.fill('#c-nome', v.nome); await page.fill('#c-doc', v.doc); await page.fill('#c-tel', v.tel); await page.fill('#c-mail', v.mail);
  await page.fill('#a-mod', v.modelo); await page.fill('#a-def', v.defeito); await page.fill('#a-est', v.estado);
  await page.fill('#t-ana', v.analise); await page.fill('#t-orc', v.orc); await page.fill('#t-sinal', v.sinal);
  if (v.prazo) await page.fill('#t-prazo', v.prazo);
  if (v.forma) await page.selectOption('#t-forma', v.forma);
  if (v.acess) await page.check('#t-acess');
  for (const t of (v.tag ? [].concat(v.tag) : [])) await page.check('input[name=os-tag][value=' + t + ']');
  return v;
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

  await rodar(browser, 'B15', 'admin cria um vendedor pelo site, segue logado, e o novo entra', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#acessos' });
    await c.page.waitForSelector('#ac-form');
    await c.page.fill('#ac-nome', 'Brenda'); await c.page.fill('#ac-user', 'brenda'); await c.page.fill('#ac-pass', 'senha-inicial-1');
    await c.page.selectOption('#ac-perfil', 'vendedor');
    await c.page.check('#ac-lojas input[value=opn]');
    await c.page.click('#ac-criar');
    await c.page.waitForFunction(() => [...document.querySelectorAll('#ac-lista td')].some(td => td.textContent.includes('Brenda')));
    const conta = srv.contas['brenda@mrcapas.local'];
    confere(conta && conta.pw === 'senha-inicial-1', 'B15: o login deveria existir com a senha inicial');
    const cad = conta && srv.raiz.usuarios[conta.uid];
    confere(cad && cad.perfil === 'vendedor' && cad.ativo === true && cad.nome === 'Brenda', 'B15: cadastro: ' + JSON.stringify(cad));
    confere(cad && JSON.stringify(cad.lojas) === '{"opn":true}', 'B15: lojas: ' + JSON.stringify(cad && cad.lojas));
    confere(Object.keys(cad || {}).sort().join() === 'ativo,lojas,nome,perfil,usuario', 'B15: campos do cadastro: ' + Object.keys(cad || {}));
    confere((await c.page.textContent('#quem-nome')) === 'Admin · Admin', 'B15: o admin deveria continuar logado');
    confere(await visivel(c.page, '#app'), 'B15: o admin não pode ser desconectado ao criar acesso');
    confere((await c.page.evaluate(() => window.__fbSaiu || 0)) === 0, 'B15: a sessão do admin não pode ter sido encerrada');
    confere((await c.page.evaluate(() => window.__fbSaiuCriador || 0)) >= 1, 'B15: a segunda conexão deveria ter saído');
    confere((await c.page.inputValue('#ac-user')) === '', 'B15: o formulário deveria limpar depois de criar');
    await c.fechar();
    const nova = await abrir(browser, srv, { semLogin: true });
    await nova.page.waitForSelector('#tela-login:not([hidden])');
    await nova.page.fill('#l-user', 'brenda'); await nova.page.fill('#l-pass', 'senha-inicial-1'); await nova.page.click('#l-entrar');
    await nova.page.waitForSelector('#app:not([hidden])');
    const abas = await textos(nova.page, '#nav a');
    confere(JSON.stringify(abas) === '["Ordens de serviço"]', 'B15: a vendedora nova deveria ver só a aba dela: ' + JSON.stringify(abas));
    await nova.fechar();
  });

  await rodar(browser, 'B16', 'criação de acesso recusa dados inválidos sem criar nada', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#acessos' });
    await c.page.waitForSelector('#ac-form');
    const antes = Object.keys(srv.contas).length;
    const tenta = async (nome, user, senha, loja, trecho) => {
      await c.page.fill('#ac-nome', nome); await c.page.fill('#ac-user', user); await c.page.fill('#ac-pass', senha);
      const cx = c.page.locator('#ac-lojas input[value=bac]');
      if (loja) await cx.check(); else await cx.uncheck();
      await c.page.click('#ac-criar');
      const msg = await c.page.textContent('#ac-erro');
      confere(msg.includes(trecho), `B16: "${user}" deveria dizer "${trecho}": ${msg}`);
    };
    await tenta('', 'novo', 'senha-longa-1', true, 'nome');
    await tenta('Novo', 'Novo Silva', 'senha-longa-1', true, 'Usuário');
    await tenta('Novo', 'emerson', 'senha-longa-1', true, 'Já existe');
    await tenta('Novo', 'novo', 'curta', true, '8 caracteres');
    await tenta('Novo', 'novo', 'senha-longa-1', false, 'pelo menos uma loja');
    confere(Object.keys(srv.contas).length === antes, 'B16: nenhum login novo pode ter sido criado');
    await c.fechar();
  });

  await rodar(browser, 'B17', 'admin ativa e desativa os outros, mas não a si mesmo', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#acessos' });
    await c.page.waitForSelector('#ac-lista table');
    const minha = c.page.locator('#ac-lista tr', { hasText: 'você' });
    confere((await minha.locator('button').count()) === 0, 'B17: a própria linha não pode ter botão de desativar');
    await c.page.locator('#ac-lista tr', { hasText: 'Emerson' }).locator('button[data-acao=desativar]').click();
    await c.page.waitForFunction(() => [...document.querySelectorAll('#ac-lista tr')].some(tr => tr.textContent.includes('Emerson') && tr.textContent.includes('Desativado')));
    confere(srv.raiz.usuarios.tec.ativo === false, 'B17: Emerson deveria estar desativado no banco');
    await c.page.locator('#ac-lista tr', { hasText: 'Emerson' }).locator('button[data-acao=ativar]').click();
    await c.page.waitForFunction(() => [...document.querySelectorAll('#ac-lista tr')].some(tr => tr.textContent.includes('Emerson') && tr.textContent.includes('Ativo')));
    confere(srv.raiz.usuarios.tec.ativo === true, 'B17: Emerson deveria voltar a ativo');
    confere(errosReais(c).length === 0, 'B17: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'B18', 'cada um troca a própria senha, com a atual conferida', async srv => {
    const c = await abrir(browser, srv, { uid: 'tec' });
    await c.page.waitForSelector('#app:not([hidden])');
    await c.page.click('#btn-senha');
    await c.page.waitForSelector('#overlay:not([hidden])');
    await c.page.fill('#ms-atual', 'errada'); await c.page.fill('#ms-nova', 'senha-nova-1'); await c.page.fill('#ms-nova2', 'senha-nova-1');
    await c.page.click('#ms-salvar');
    await c.page.waitForFunction(() => document.getElementById('ms-erro').textContent.length > 0);
    confere((await c.page.textContent('#ms-erro')).includes('incorreta'), 'B18: deveria recusar a senha atual errada');
    confere(srv.contas['emerson@mrcapas.local'].pw === 'senha-tec', 'B18: a senha não pode ter mudado');
    await c.page.fill('#ms-atual', 'senha-tec'); await c.page.fill('#ms-nova', 'senha-nova-1'); await c.page.fill('#ms-nova2', 'outra-senha-1');
    await c.page.click('#ms-salvar');
    await c.page.waitForFunction(() => document.getElementById('ms-erro').textContent.includes('não são iguais'));
    await c.page.fill('#ms-nova2', 'senha-nova-1');
    await c.page.click('#ms-salvar');
    await c.page.waitForFunction(() => document.getElementById('overlay').hidden);
    confere(srv.contas['emerson@mrcapas.local'].pw === 'senha-nova-1', 'B18: a senha deveria ter mudado');
    confere(await visivel(c.page, '#app'), 'B18: deveria continuar dentro do sistema');
    await c.fechar();
  });

  await rodar(browser, 'B19', 'se o banco recusar o cadastro, o login novo é apagado e o admin segue dentro', async srv => {
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#acessos' });
    await c.page.waitForSelector('#ac-form');
    await c.page.evaluate(() => {
      const orig = db.ref.bind(db);
      db.ref = p => String(p).startsWith('usuarios/') && p !== 'usuarios'
        ? { set: () => Promise.reject(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' })) }
        : orig(p);
    });
    await c.page.fill('#ac-nome', 'Teste'); await c.page.fill('#ac-user', 'teste.novo'); await c.page.fill('#ac-pass', 'senha-longa-1');
    await c.page.check('#ac-lojas input[value=bac]');
    await c.page.click('#ac-criar');
    await c.page.waitForFunction(() => document.getElementById('ac-erro').textContent.length > 0);
    confere(!srv.contas['teste.novo@mrcapas.local'], 'B19: o login criado deveria ter sido apagado');
    confere(await visivel(c.page, '#app'), 'B19: o admin deveria continuar dentro');
    confere((await c.page.textContent('#quem-nome')) === 'Admin · Admin', 'B19: o admin deveria continuar sendo o admin');
    await c.fechar();
  });

  await rodar(browser, 'B20', 'vendedor abre uma OS: número, dados separados e passa pelas regras reais', async srv => {
    comTags(srv);
    const c = await abrir(browser, srv, { uid: 'ven', url: URL + '#os/abrir' });
    await c.page.waitForSelector('#os-form');
    await preencherOS(c.page, { mail: 'marcos@email.com', analise: 'Trocar display', sinal: '50,00', forma: 'pix', acess: true });
    const antes = JSON.parse(JSON.stringify(srv.raiz));
    await c.page.click('#os-salvar');
    await c.page.waitForFunction(() => location.hash.split('/').length === 3);
    const id = ANO + '-0001';
    const os = (srv.raiz.os || {}).bac && srv.raiz.os.bac[id];
    confere(!!os, 'B20: a OS deveria estar gravada em os/bac/' + id + ': ' + JSON.stringify(Object.keys(srv.raiz.os || {})));
    if (os) {
      confere(os.numero === 'BAC-' + id, 'B20: número: ' + os.numero);
      confere(os.seq === 1 && os.ano === ANO && os.loja === 'bac' && os.status === 'aberta', 'B20: cabeçalho: ' + JSON.stringify([os.seq, os.ano, os.loja, os.status]));
      confere(typeof os.criadaEm === 'number' && os.criadaEm > 1700000000000, 'B20: criadaEm deveria ser o relógio do servidor: ' + os.criadaEm);
      confere(os.criadaPor.uid === 'ven' && os.criadaPor.nome === 'Gabrielly', 'B20: criadaPor: ' + JSON.stringify(os.criadaPor));
      confere(os.cliente.nome === 'Marcos Antônio de Souza' && os.cliente.telefone === '(22) 98888-7766', 'B20: cliente: ' + JSON.stringify(os.cliente));
      confere(JSON.stringify(os.tags) === '{"t1":true}', 'B20: tags: ' + JSON.stringify(os.tags));
      confere(os.orcamentoCent === 28000, 'B20: orçamento em centavos: ' + os.orcamentoCent);
      confere(os.sinal && os.sinal.valorCent === 5000 && os.sinal.forma === 'pix', 'B20: sinal: ' + JSON.stringify(os.sinal));
      confere(os.acessoriosDevolvidos === true, 'B20: acessórios devolvidos deveria ser true');
      confere(JSON.stringify(os).indexOf('111.444.777') < 0, 'B20: o CPF não pode estar no nó da OS');
      confere(JSON.stringify(os).indexOf('@email.com') < 0, 'B20: o e-mail não pode estar no nó da OS');
    }
    const sens = (srv.raiz.os_sensivel || {}).bac && srv.raiz.os_sensivel.bac[id];
    confere(sens && sens.doc === '111.444.777-35' && sens.email === 'marcos@email.com', 'B20: dados sensíveis: ' + JSON.stringify(sens));
    confere((srv.raiz.contadores || {}).bac[ANO] === 1, 'B20: o contador da loja deveria estar em 1');
    // o que a tela gravou tem de passar pelas regras de verdade
    confere(permitido(REGRAS, antes, { op: 'write', path: 'os/bac/' + id, novo: os, auth: { uid: 'ven' }, agora: os.criadaEm }),
      'B20: as regras do banco recusariam a OS que a tela gravou');
    confere(permitido(REGRAS, antes, { op: 'write', path: 'os_sensivel/bac/' + id, novo: sens, auth: { uid: 'ven' }, agora: os.criadaEm }),
      'B20: as regras recusariam os dados sensíveis que a tela gravou');
    await c.page.waitForFunction(() => document.querySelector('#conteudo').textContent.includes('Orçamento'));
    const txt = await c.page.textContent('#conteudo');
    confere(txt.includes('BAC-' + id) && txt.includes('111.444.777-35') && txt.includes('R$ 280,00'), 'B20: o detalhe deveria mostrar número, CPF e valor');
    await c.fechar();
  });

  await rodar(browser, 'B21', 'a abertura recusa dados inválidos e não grava nada', async srv => {
    comTags(srv);
    const c = await abrir(browser, srv, { uid: 'ven', url: URL + '#os/abrir' });
    await c.page.waitForSelector('#os-form');
    const tenta = async (mudancas, trecho) => {
      await preencherOS(c.page, mudancas);
      await c.page.click('#os-salvar');
      const msg = await c.page.textContent('#os-erro');
      confere(msg.includes(trecho), `B21: ${JSON.stringify(mudancas)} deveria dizer "${trecho}": ${msg}`);
    };
    await tenta({ doc: '111.444.777-00' }, 'CPF ou RG inválido');
    await tenta({ doc: '123' }, 'CPF ou RG inválido');
    await tenta({ tel: '9988' }, 'Telefone inválido');
    await tenta({ nome: 'M' }, 'nome do cliente');
    await tenta({ modelo: '' }, 'marca e o modelo');
    await tenta({ estado: '' }, 'estado em que o aparelho');
    await tenta({ orc: 'uns trezentos' }, 'Orçamento inválido');
    await tenta({ sinal: '400,00' }, 'sinal não pode ser maior');
    await tenta({ prazo: '2020-01-01' }, 'data que já passou');
    await tenta({ mail: 'semarroba' }, 'E-mail inválido');
    confere(!srv.raiz.os, 'B21: nenhuma OS pode ter sido gravada');
    confere(!srv.raiz.contadores, 'B21: o contador não pode ter andado');
    // sem tag nenhuma: volta aos dados bons e desmarca a tag
    await preencherOS(c.page);
    await c.page.uncheck('input[name=os-tag][value=t1]');
    await c.page.click('#os-salvar');
    await c.page.waitForFunction(() => document.getElementById('os-erro').textContent.includes('tag'));
    await c.fechar();
  });

  await rodar(browser, 'B22', 'cada OS pega o próximo número da loja, sem repetir', async srv => {
    comTags(srv);
    srv.raiz.contadores = { bac: { [ANO]: 15 } };
    const c = await abrir(browser, srv, { uid: 'ven', url: URL + '#os/abrir' });
    await c.page.waitForSelector('#os-form');
    await preencherOS(c.page);
    await c.page.click('#os-salvar');
    await c.page.waitForFunction(() => location.hash.split('/').length === 3);
    confere(!!srv.raiz.os.bac[ANO + '-0016'], 'B22: a primeira deveria ser a 0016: ' + Object.keys(srv.raiz.os.bac));
    await c.page.evaluate(() => { location.hash = '#os/abrir'; });
    await c.page.waitForSelector('#os-form');
    await preencherOS(c.page, { nome: 'Outra Cliente' });
    await c.page.click('#os-salvar');
    await c.page.waitForFunction(() => location.hash.indexOf('0017') > 0);
    confere(!!srv.raiz.os.bac[ANO + '-0017'], 'B22: a segunda deveria ser a 0017: ' + Object.keys(srv.raiz.os.bac));
    confere(srv.raiz.contadores.bac[ANO] === 17, 'B22: contador: ' + srv.raiz.contadores.bac[ANO]);
    confere(srv.raiz.os.bac[ANO + '-0017'].cliente.nome === 'Outra Cliente', 'B22: a segunda OS deveria ser da outra cliente');
    await c.fechar();
  });

  await rodar(browser, 'B23', 'o técnico vê a OS, mas não o CPF, e não abre OS', async srv => {
    comTags(srv);
    const id = ANO + '-0003';
    srv.raiz.os = { bac: { [id]: {
      numero: 'BAC-' + id, seq: 3, ano: ANO, loja: 'bac', status: 'aberta', criadaEm: 1765000000000,
      criadaPor: { uid: 'ven', nome: 'Gabrielly' }, cliente: { nome: 'Dona Marta', telefone: '(22) 98888-7766' },
      aparelho: { modelo: 'Moto G54', defeito: 'Não carrega', estado: 'Liga normalmente.' },
      tags: { t1: true }, orcamentoCent: 15000, prazo: '2030-01-10' } } };
    srv.raiz.os_sensivel = { bac: { [id]: { doc: '111.444.777-35', email: 'marta@email.com' } } };
    const c = await abrir(browser, srv, { uid: 'tec', url: URL + '#os' });
    await c.page.waitForSelector('#os-lista table');
    confere(!(await c.page.$('[data-ir="os/abrir"]')), 'B23: o técnico não deveria ver o botão de abrir OS');
    await c.page.click('#os-lista tr.clicavel');
    await c.page.waitForFunction(() => document.querySelector('#conteudo h1') && document.querySelector('#conteudo h1').textContent.includes('BAC-'));
    const txt = await c.page.textContent('#conteudo');
    confere(txt.includes('Dona Marta') && txt.includes('Moto G54'), 'B23: deveria ver cliente e aparelho');
    confere(!txt.includes('111.444.777') && !txt.includes('marta@email.com'), 'B23: NÃO pode ver CPF nem e-mail');
    confere(txt.includes('não aparece para o seu perfil'), 'B23: deveria explicar por que o CPF não aparece');
    // pelo endereço direto também não
    await c.page.evaluate(() => { location.hash = '#os/abrir'; });
    await c.page.waitForFunction(() => location.hash === '#os');
    confere(!(await c.page.$('#os-form')), 'B23: o técnico não pode abrir o formulário pelo endereço');
    await c.fechar();
  });

  await rodar(browser, 'B24', 'a lista filtra por busca e troca de loja', async srv => {
    comTags(srv);
    const mk = (loja, n, nome) => ({ numero: PREF[loja] + '-' + ANO + '-000' + n, seq: n, ano: ANO, loja: loja, status: 'aberta',
      criadaEm: 1765000000000, criadaPor: { uid: 'adm', nome: 'Admin' }, cliente: { nome: nome, telefone: '(22) 98888-7766' },
      aparelho: { modelo: 'Moto G54', defeito: 'Não liga', estado: 'ok' }, tags: { t1: true }, orcamentoCent: 100, prazo: '2030-01-10' });
    const PREF = { bac: 'BAC', ara: 'ARA', opn: 'OPN' };
    srv.raiz.os = {
      bac: { [ANO + '-0001']: mk('bac', 1, 'Ana Paula'), [ANO + '-0002']: mk('bac', 2, 'Bruno Lima') },
      ara: { [ANO + '-0001']: mk('ara', 1, 'Carla Dias') }
    };
    const c = await abrir(browser, srv, { uid: 'adm', url: URL + '#os' });
    await c.page.waitForSelector('#os-lista table');
    let linhas = await textos(c.page, '#os-lista tbody tr td:nth-child(2)');
    confere(JSON.stringify(linhas) === '["Bruno Lima","Ana Paula"]', 'B24: deveria listar a mais nova primeiro: ' + JSON.stringify(linhas));
    await c.page.fill('#os-busca', 'ana');
    await c.page.waitForFunction(() => document.querySelectorAll('#os-lista tbody tr').length === 1);
    confere((await c.page.textContent('#os-lista tbody')).includes('Ana Paula'), 'B24: a busca deveria achar a Ana');
    await c.page.fill('#os-busca', '');
    await c.page.selectOption('#os-loja', 'ara');
    await c.page.waitForFunction(() => { const t = document.querySelector('#os-lista tbody'); return t && t.textContent.includes('Carla'); });
    linhas = await textos(c.page, '#os-lista tbody tr td:nth-child(2)');
    confere(JSON.stringify(linhas) === '["Carla Dias"]', 'B24: deveria mostrar só a OS de Araruama: ' + JSON.stringify(linhas));
    confere(errosReais(c).length === 0, 'B24: erros no console: ' + errosReais(c).join(' | '));
    await c.fechar();
  });

  await rodar(browser, 'B25', 'vendedor de uma loja só não escolhe loja, e sem tags a abertura avisa', async srv => {
    const c = await abrir(browser, srv, { uid: 'ven', url: URL + '#os' });
    await c.page.waitForFunction(() => { const e = document.getElementById('os-lista'); return e && e.textContent.indexOf('Carregando') < 0; });
    confere(!(await c.page.$('select#os-loja')), 'B25: com uma loja só não deveria haver seletor de loja');
    confere((await c.page.textContent('#os-lista')).includes('Nenhuma OS aberta'), 'B25: deveria avisar que não há OS');
    await c.page.click('[data-ir="os/abrir"]');
    await c.page.waitForFunction(() => document.querySelector('#conteudo').textContent.includes('Nenhuma tag'));
    confere(!(await c.page.$('#os-form')), 'B25: sem tags cadastradas não deveria montar o formulário');
    await c.fechar();
  });

  await browser.close();
  console.log(`\n${ok} verificações passaram, ${falhas.length} falharam`);
  falhas.forEach(f => console.log('  FALHA: ' + f));
  process.exit(falhas.length ? 1 : 0);
})();
