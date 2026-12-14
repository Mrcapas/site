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
  tags: { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true } }
};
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

// ---- tudo o que ainda não tem regra fica fechado, até para o admin
for (const caminho of ['os', 'os/BAC-2026-0001', 'os_sensivel/BAC-2026-0001', 'historico', 'acertos', 'contadores/bac', '_qualquer']) {
  lerNao(`admin não lê ${caminho} (sem regra)`, caminho, U('adm'));
  grNao(`admin não grava ${caminho} (sem regra)`, caminho, { x: 1 }, U('adm'));
  lerNao(`técnico não lê ${caminho} (sem regra)`, caminho, U('tec'));
}
grNao('ninguém grava na raiz', '/', { usuarios: {} }, U('adm'));

console.log(`${ok} verificações passaram, ${falhas.length} falharam`);
falhas.forEach(f => console.log('  FALHA: ' + f));
process.exit(falhas.length ? 1 : 0);
