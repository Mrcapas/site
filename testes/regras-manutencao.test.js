// Testa as regras do banco do sistema de Manutenção (manutencao-teste/regras.json) com o avaliador local.
//   node testes/regras-manutencao.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { permitido } = require('./regras-avaliador.js');

const regras = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manutencao-teste', 'regras.json'), 'utf8'));

const banco = {
  usuarios: {
    adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true, lojas: { bac: true, ara: true, opn: true } },
    admOff: { nome: 'Admin antigo', usuario: 'admin.antigo', perfil: 'admin', ativo: false },
    ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
    venOff: { nome: 'Kauã', usuario: 'kaua', perfil: 'vendedor', ativo: false, lojas: { bac: true } },
    tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true, ara: true, opn: true } }
  },
  tags: { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true }, t2: { nome: 'Formatação', exigePeca: false, ativo: true } },
  contadores: { bac: { 2026: 15 } },
  os: { bac: { '2026-0015': { numero: 'BAC-2026-0015', seq: 15, ano: 2026, loja: 'bac', status: 'aberta' } } },
  os_sensivel: { bac: { '2026-0015': { doc: '111.444.777-35' } } }
};
const AGORA = 1700000000000;
const U = uid => ({ uid });
let ok = 0, falhas = [];
function t(nome, esperado, args) {
  const r = permitido(regras, banco, args);
  if (r === esperado) ok++; else falhas.push(`${nome}: esperado ${esperado}, veio ${r}`);
}
const lerOk = (n, p, a) => t(n, true, { op: 'read', path: p, auth: a });
const lerNao = (n, p, a) => t(n, false, { op: 'read', path: p, auth: a });
const grOk = (n, p, v, a) => t(n, true, { op: 'write', path: p, novo: v, auth: a });
const grNao = (n, p, v, a) => t(n, false, { op: 'write', path: p, novo: v, auth: a });

// ---- sem login: nada
lerNao('anônimo não lê a raiz', '/', null);
lerNao('anônimo não lê usuários', 'usuarios', null);
lerNao('anônimo não lê um usuário', 'usuarios/adm', null);
lerNao('anônimo não lê tags', 'tags', null);
grNao('anônimo não grava tag', 'tags/x', { nome: 'Teste', exigePeca: false, ativo: true }, null);
grNao('anônimo não grava usuário', 'usuarios/x', { nome: 'X', usuario: 'xxx', perfil: 'admin', ativo: true }, null);

// ---- cada um lê só o próprio cadastro
lerOk('vendedor lê o próprio cadastro', 'usuarios/ven', U('ven'));
lerNao('vendedor não lê o cadastro de outro', 'usuarios/tec', U('ven'));
lerNao('vendedor não lê a lista de usuários', 'usuarios', U('ven'));
lerOk('técnico lê o próprio cadastro', 'usuarios/tec', U('tec'));
lerNao('técnico não lê a lista de usuários', 'usuarios', U('tec'));
lerOk('admin lê a lista de usuários', 'usuarios', U('adm'));
lerOk('admin lê o cadastro de qualquer um', 'usuarios/ven', U('adm'));
lerNao('admin desativado não lê a lista', 'usuarios', U('admOff'));
lerNao('uid sem cadastro não lê a lista', 'usuarios', U('fantasma'));
lerOk('desativado ainda lê o próprio cadastro (para a página avisar)', 'usuarios/venOff', U('venOff'));

// ---- só o admin cria e altera usuários
const novoUsuario = { nome: 'Brenda', usuario: 'brenda', perfil: 'vendedor', ativo: true, lojas: { opn: true } };
grOk('admin cria vendedor', 'usuarios/novo', novoUsuario, U('adm'));
grNao('vendedor não cria usuário', 'usuarios/novo', novoUsuario, U('ven'));
grNao('técnico não cria usuário', 'usuarios/novo', novoUsuario, U('tec'));
grNao('vendedor não vira admin', 'usuarios/ven', { ...banco.usuarios.ven, perfil: 'admin' }, U('ven'));
grNao('vendedor não muda a própria loja', 'usuarios/ven/lojas/ara', true, U('ven'));
grNao('admin desativado não grava', 'usuarios/novo', novoUsuario, U('admOff'));
grNao('perfil inventado', 'usuarios/novo', { ...novoUsuario, perfil: 'dono' }, U('adm'));
grNao('loja inventada', 'usuarios/novo', { ...novoUsuario, lojas: { xyz: true } }, U('adm'));
grNao('loja com valor falso', 'usuarios/novo', { ...novoUsuario, lojas: { bac: false } }, U('adm'));
grNao('campo a mais no cadastro', 'usuarios/novo', { ...novoUsuario, cpf: '123' }, U('adm'));
grNao('cadastro sem nome', 'usuarios/novo', { usuario: 'brenda', perfil: 'vendedor', ativo: true }, U('adm'));
grNao('usuário com maiúscula e espaço', 'usuarios/novo', { ...novoUsuario, usuario: 'Brenda Silva' }, U('adm'));
grNao('ativo que não é booleano', 'usuarios/novo', { ...novoUsuario, ativo: 'sim' }, U('adm'));
grOk('admin desativa um vendedor', 'usuarios/ven/ativo', false, U('adm'));

// ---- tags: todos os ativos leem, só o admin grava
lerOk('vendedor ativo lê as tags', 'tags', U('ven'));
lerOk('técnico lê as tags', 'tags', U('tec'));
lerOk('admin lê as tags', 'tags', U('adm'));
lerNao('vendedor desativado não lê as tags', 'tags', U('venOff'));
lerNao('uid sem cadastro não lê as tags', 'tags', U('fantasma'));
const tag = { nome: 'Banho químico', exigePeca: false, ativo: true };
grOk('admin cria tag', 'tags/t2', tag, U('adm'));
grNao('vendedor não cria tag', 'tags/t2', tag, U('ven'));
grNao('técnico não cria tag', 'tags/t2', tag, U('tec'));
grNao('tag sem nome', 'tags/t2', { exigePeca: false, ativo: true }, U('adm'));
grNao('nome curto demais', 'tags/t2', { ...tag, nome: 'A' }, U('adm'));
grNao('exigePeca que não é booleano', 'tags/t2', { ...tag, exigePeca: 'sim' }, U('adm'));
grNao('campo a mais na tag', 'tags/t2', { ...tag, preco: 10 }, U('adm'));
grOk('admin desativa a tag', 'tags/t1/ativo', false, U('adm'));
grOk('admin apaga a tag', 'tags/t1', null, U('adm'));
grNao('vendedor não apaga a tag', 'tags/t1', null, U('ven'));

// ---- primeiro acesso: o primeiro admin se cria sozinho, mas só com o banco de usuários vazio
const vazio = { tags: {} };
const tv = (nome, esperado, uid, caminho, valor) => { const r = permitido(regras, vazio, { op: 'write', path: caminho, novo: valor, auth: U(uid) }); if (r === esperado) ok++; else falhas.push(`${nome}: esperado ${esperado}, veio ${r}`); };
const primeiro = { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true };
tv('primeiro acesso: cria o próprio cadastro de admin', true, 'novoUid', 'usuarios/novoUid', primeiro);
tv('primeiro acesso: com lojas', true, 'novoUid', 'usuarios/novoUid', { ...primeiro, lojas: { bac: true } });
tv('primeiro acesso: não cria cadastro para outro uid', false, 'novoUid', 'usuarios/outro', primeiro);
tv('primeiro acesso: não cria vendedor', false, 'novoUid', 'usuarios/novoUid', { ...primeiro, perfil: 'vendedor' });
tv('primeiro acesso: não cria técnico', false, 'novoUid', 'usuarios/novoUid', { ...primeiro, perfil: 'tecnico' });
tv('primeiro acesso: não cria admin desativado', false, 'novoUid', 'usuarios/novoUid', { ...primeiro, ativo: false });
tv('primeiro acesso: continua exigindo cadastro válido', false, 'novoUid', 'usuarios/novoUid', { ...primeiro, usuario: 'Admin Geral' });
tv('primeiro acesso: não grava tag', false, 'novoUid', 'tags/x', { nome: 'Teste', exigePeca: false, ativo: true });
grNao('com usuários já criados, ninguém se promove a admin', 'usuarios/novoUid', primeiro, U('novoUid'));
grNao('com usuários já criados, vendedor não cria admin para si', 'usuarios/ven', { ...banco.usuarios.ven, perfil: 'admin' }, U('ven'));

// ---- OS: quem enxerga o quê
lerOk('admin lê as OS de qualquer loja', 'os/ara', U('adm'));
lerOk('vendedor lê as OS da loja dele', 'os/bac', U('ven'));
lerNao('vendedor não lê as OS de outra loja', 'os/ara', U('ven'));
lerOk('técnico lê as OS das lojas dele', 'os/bac', U('tec'));
lerNao('anônimo não lê OS', 'os/bac', null);
lerNao('desativado não lê OS', 'os/bac', U('venOff'));

// ---- o ponto central: CPF e RG ficam fora do alcance do técnico
lerNao('TÉCNICO NÃO LÊ CPF/RG do cliente', 'os_sensivel/bac', U('tec'));
lerNao('técnico não lê o CPF nem de uma OS específica', 'os_sensivel/bac/2026-0015', U('tec'));
lerNao('técnico não lê o campo doc direto', 'os_sensivel/bac/2026-0015/doc', U('tec'));
lerOk('vendedor da loja lê o CPF', 'os_sensivel/bac', U('ven'));
lerNao('vendedor de outra loja não lê o CPF', 'os_sensivel/ara', U('ven'));
lerOk('admin lê o CPF', 'os_sensivel/bac', U('adm'));
lerNao('anônimo não lê o CPF', 'os_sensivel/bac', null);

// ---- abertura da OS
const osNova = {
  numero: 'BAC-2026-0016', seq: 16, ano: 2026, loja: 'bac', status: 'aberta',
  criadaEm: AGORA, criadaPor: { uid: 'ven', nome: 'Gabrielly' },
  cliente: { nome: 'Marcos Antônio de Souza', telefone: '(22) 90000-0000' },
  aparelho: { modelo: 'Samsung Galaxy A15', defeito: 'Tela quebrada', estado: 'Liga. Trinca no canto da tela.' },
  tags: { t1: true }, orcamentoCent: 28000, prazo: '2026-12-22'
};
const CAM = 'os/bac/2026-0016';
const gr = (n, esperado, valor, auth, caminho) => t(n, esperado, { op: 'write', path: caminho || CAM, novo: valor, auth: auth, agora: AGORA });

gr('vendedor abre OS na loja dele', true, osNova, U('ven'));
gr('admin abre OS', true, Object.assign({}, osNova, { criadaPor: { uid: 'adm', nome: 'Admin' } }), U('adm'));
gr('vendedor não abre OS em outra loja', false, Object.assign({}, osNova, { numero: 'ARA-2026-0016', loja: 'ara' }), U('ven'), 'os/ara/2026-0016');
gr('TÉCNICO NÃO ABRE OS', false, Object.assign({}, osNova, { criadaPor: { uid: 'tec', nome: 'Emerson' } }), U('tec'));
gr('anônimo não abre OS', false, osNova, null);
gr('vendedor desativado não abre OS', false, osNova, U('venOff'));
gr('OS já existente não pode ser alterada nesta etapa', false, Object.assign({}, osNova, { numero: 'BAC-2026-0015', seq: 15 }), U('ven'), 'os/bac/2026-0015');
gr('status não pode sair de aberta na abertura', false, Object.assign({}, osNova, { status: 'pronto' }), U('ven'));
gr('a loja gravada tem de ser a da chave', false, Object.assign({}, osNova, { loja: 'ara' }), U('ven'));
gr('o número tem de combinar com a chave', false, Object.assign({}, osNova, { numero: 'BAC-2026-0099' }), U('ven'));
gr('a data da abertura é a do servidor', false, Object.assign({}, osNova, { criadaEm: AGORA - 90000 }), U('ven'));
gr('não dá para abrir OS em nome de outro', false, Object.assign({}, osNova, { criadaPor: { uid: 'tec', nome: 'Emerson' } }), U('ven'));
gr('OS sem cliente', false, (() => { const o = Object.assign({}, osNova); delete o.cliente; return o; })(), U('ven'));
gr('OS sem tag nenhuma', false, Object.assign({}, osNova, { tags: {} }), U('ven'));
gr('tag que não existe no cadastro', false, Object.assign({}, osNova, { tags: { inventada: true } }), U('ven'));
gr('tag marcada com valor falso', false, Object.assign({}, osNova, { tags: { t1: false } }), U('ven'));
gr('duas tags válidas', true, Object.assign({}, osNova, { tags: { t1: true, t2: true } }), U('ven'));
gr('campo a mais na OS', false, Object.assign({}, osNova, { cpf: '111.444.777-35' }), U('ven'));
gr('CPF escondido dentro do cliente', false, Object.assign({}, osNova, { cliente: { nome: 'Marcos', telefone: '(22) 90000-0000', doc: '111.444.777-35' } }), U('ven'));
gr('orçamento negativo', false, Object.assign({}, osNova, { orcamentoCent: -100 }), U('ven'));
gr('orçamento zerado (a definir depois da análise)', true, Object.assign({}, osNova, { orcamentoCent: 0 }), U('ven'));
gr('prazo fora do formato', false, Object.assign({}, osNova, { prazo: '22/12/2026' }), U('ven'));
gr('nome de cliente curto demais', false, Object.assign({}, osNova, { cliente: { nome: 'M', telefone: '(22) 90000-0000' } }), U('ven'));
gr('com análise e sinal em dinheiro', true, Object.assign({}, osNova, { analise: 'Trocar display', sinal: { valorCent: 5000, forma: 'dinheiro' }, acessoriosDevolvidos: true }), U('ven'));
gr('forma de sinal inventada', false, Object.assign({}, osNova, { sinal: { valorCent: 5000, forma: 'boleto' } }), U('ven'));
gr('sinal sem valor', false, Object.assign({}, osNova, { sinal: { forma: 'pix' } }), U('ven'));

// ---- dados sensíveis do cliente
const SEN = 'os_sensivel/bac/2026-0016';
gr('vendedor grava CPF do cliente', true, { doc: '111.444.777-35' }, U('ven'), SEN);
gr('com e-mail também', true, { doc: '111.444.777-35', email: 'cliente@email.com' }, U('ven'), SEN);
gr('técnico não grava CPF', false, { doc: '111.444.777-35' }, U('tec'), SEN);
gr('sem o documento', false, { email: 'cliente@email.com' }, U('ven'), SEN);
gr('campo a mais nos dados sensíveis', false, { doc: '111.444.777-35', senha: '1234' }, U('ven'), SEN);
gr('e-mail sem arroba', false, { doc: '111.444.777-35', email: 'clienteemail.com' }, U('ven'), SEN);
gr('não dá para trocar o CPF de uma OS já aberta', false, { doc: '999.999.999-99' }, U('ven'), 'os_sensivel/bac/2026-0015');

// ---- contador de números, um por loja e ano
gr('o contador anda de um em um', true, 16, U('ven'), 'contadores/bac/2026');
gr('não dá para pular número', false, 18, U('ven'), 'contadores/bac/2026');
gr('não dá para voltar o contador', false, 14, U('ven'), 'contadores/bac/2026');
gr('loja nova começa no 1', true, 1, U('adm'), 'contadores/opn/2026');
gr('loja nova não começa no 5', false, 5, U('adm'), 'contadores/opn/2026');
gr('técnico não mexe no contador', false, 16, U('tec'), 'contadores/bac/2026');
gr('vendedor não mexe no contador de outra loja', false, 1, U('ven'), 'contadores/ara/2026');
lerOk('vendedor lê o contador da loja dele', 'contadores/bac', U('ven'));

// ---- tudo o que ainda não tem regra fica fechado, até para o admin
for (const caminho of ['historico', 'acertos', 'pagamentos', '_qualquer']) {
  lerNao(`admin não lê ${caminho} (sem regra)`, caminho, U('adm'));
  grNao(`admin não grava ${caminho} (sem regra)`, caminho, { x: 1 }, U('adm'));
  lerNao(`técnico não lê ${caminho} (sem regra)`, caminho, U('tec'));
}
grNao('ninguém grava na raiz', '/', { usuarios: {} }, U('adm'));

// ---- o Firebase aceita um só curinga ($algo) por nível: o console recusa dois
(function conferirCuringas(no, caminho) {
  if (!no || typeof no !== 'object') return;
  const curingas = Object.keys(no).filter(k => k.startsWith('$'));
  ok++;
  if (curingas.length > 1) { ok--; falhas.push('dois curingas em ' + caminho + ': ' + curingas.join(', ')); }
  Object.keys(no).forEach(k => { if (!k.startsWith('.')) conferirCuringas(no[k], caminho + '/' + k); });
})(regras.rules, '');

console.log(`${ok} verificações passaram, ${falhas.length} falharam`);
falhas.forEach(f => console.log('  FALHA: ' + f));
process.exit(falhas.length ? 1 : 0);
