// Regras do banco para o acerto semanal do técnico (etapa 7): quem cria o acerto, quem lê,
// e como os débitos só podem crescer no abatido.  node testes/pagamento-regras.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { permitido, permitidoUpdate } = require('./regras-avaliador.js');
const regras = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manutencao-teste', 'regras.json'), 'utf8'));

const AGORA = 1700000000000;
const U = uid => ({ uid });
const por = uid => ({ uid: uid, nome: uid === 'adm' ? 'Admin' : 'Gabrielly' });
const ID = '2026-0015';
const OS = 'os/bac/' + ID + '/';

function base(extra) {
  const b = {
    usuarios: {
      adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
      ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
      tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true } },
      tec2: { nome: 'Vitor', usuario: 'vitor', perfil: 'tecnico', ativo: true, lojas: { bac: true } }
    },
    tags: { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true } }
  };
  return Object.assign(b, extra || {});
}
const acerto = (extra) => Object.assign({
  tecnico: { uid: 'tec', nome: 'Emerson' }, semanaFim: '2026-12-11', data: '2026-12-11', forma: 'pix',
  brutoCent: 25500, debitoCent: 13500, liquidoCent: 12000,
  os: { 'bac|2026-0012': { numero: 'BAC-2026-0012', valorCent: 6000 } },
  em: AGORA, por: por('adm')
}, extra || {});
const debito = (extra) => Object.assign({
  tecnico: { uid: 'tec', nome: 'Emerson' }, descricao: 'Peça não estornada ao fornecedor',
  valorCent: 9000, abatidoCent: 0, em: AGORA, por: por('adm')
}, extra || {});

let ok = 0; const falhas = [];
const confere = (c, m) => { if (c) ok++; else falhas.push(m); };
function um(nome, esperado, banco, args) {
  const r = permitido(regras, banco, Object.assign({ agora: AGORA }, args));
  confere(r === esperado, `${nome}: esperado ${esperado}, veio ${r}`);
}
const escreve = (nome, esperado, banco, path, novo, auth) =>
  um(nome, esperado, banco, { op: 'write', path: path, novo: novo, auth: auth });
const le = (nome, esperado, banco, path, auth) =>
  um(nome, esperado, banco, { op: 'read', path: path, auth: auth });

// ── criar o acerto ──────────────────────────────────────────────────────────
escreve('o admin cria o acerto da semana', true, base(), 'acertos/tec/ac1', acerto(), U('adm'));
escreve('o vendedor não cria acerto', false, base(), 'acertos/tec/ac1', acerto(), U('ven'));
escreve('o técnico não cria acerto para si', false, base(), 'acertos/tec/ac1', acerto({ por: por('tec') }), U('tec'));
escreve('o acerto precisa bater líquido = bruto − débito', false, base(),
  'acertos/tec/ac1', acerto({ liquidoCent: 25500 }), U('adm'));
escreve('o acerto precisa ficar na pasta do próprio técnico', false, base(),
  'acertos/tec2/ac1', acerto(), U('adm'));
escreve('o acerto precisa de pelo menos uma OS', false, base(), 'acertos/tec/ac1', acerto({ os: null }), U('adm'));
escreve('forma de pagamento inválida não entra', false, base(), 'acertos/tec/ac1', acerto({ forma: 'boleto' }), U('adm'));
escreve('semana fora do formato de data não entra', false, base(), 'acertos/tec/ac1', acerto({ semanaFim: '11/12/2026' }), U('adm'));
const comAcerto = base({ acertos: { tec: { ac1: acerto() } } });
escreve('acerto gravado não se altera', false, comAcerto, 'acertos/tec/ac1/liquidoCent', 1, U('adm'));
escreve('acerto gravado não se apaga', false, comAcerto, 'acertos/tec/ac1', null, U('adm'));

// ── quem lê o acerto ────────────────────────────────────────────────────────
le('o técnico lê os próprios acertos', true, comAcerto, 'acertos/tec', U('tec'));
le('o admin lê os acertos de qualquer técnico', true, comAcerto, 'acertos/tec', U('adm'));
le('um técnico não lê o acerto de outro', false, comAcerto, 'acertos/tec', U('tec2'));
le('o vendedor não lê acerto de técnico', false, comAcerto, 'acertos/tec', U('ven'));
le('quem não está logado não lê nada', false, comAcerto, 'acertos/tec', null);

// ── débitos ─────────────────────────────────────────────────────────────────
escreve('o admin lança um débito', true, base(), 'debitos/tec/d1', debito(), U('adm'));
escreve('o técnico não lança débito para si', false, base(), 'debitos/tec/d1', debito({ por: por('tec') }), U('tec'));
escreve('o vendedor não lança débito', false, base(), 'debitos/tec/d1', debito({ por: por('ven') }), U('ven'));
escreve('débito sem valor não entra', false, base(), 'debitos/tec/d1', debito({ valorCent: 0 }), U('adm'));
escreve('débito já nasce com abatido maior que o valor? não', false, base(),
  'debitos/tec/d1', debito({ abatidoCent: 9001 }), U('adm'));
escreve('débito com número de OS entra', true, base(), 'debitos/tec/d1', debito({ numero: 'ARA-2026-0025', loja: 'ara' }), U('adm'));
const comDebito = base({ debitos: { tec: { d1: debito({ abatidoCent: 2000 }) } } });
escreve('o abatido pode crescer', true, comDebito, 'debitos/tec/d1/abatidoCent', 5000, U('adm'));
escreve('o abatido não pode diminuir', false, comDebito, 'debitos/tec/d1/abatidoCent', 1000, U('adm'));
escreve('o abatido não passa do valor do débito', false, comDebito, 'debitos/tec/d1/abatidoCent', 9500, U('adm'));
escreve('o valor do débito não muda depois de lançado', false, comDebito, 'debitos/tec/d1/valorCent', 1, U('adm'));
le('o técnico lê os próprios débitos', true, comDebito, 'debitos/tec', U('tec'));
le('um técnico não lê o débito de outro', false, comDebito, 'debitos/tec', U('tec2'));

// ── o pagamento inteiro, numa gravação só ──────────────────────────────────
function osFechada(extra) {
  return Object.assign({
    numero: 'BAC-' + ID, seq: 15, ano: 2026, loja: 'bac', status: 'fechada',
    criadaEm: 1690000000000, criadaPor: por('ven'),
    cliente: { nome: 'Marta', telefone: '(22) 98888-7766' },
    aparelho: { modelo: 'Moto G54', defeito: 'Não carrega', estado: 'Liga.' },
    tags: { t1: true }, orcamentoCent: 20000, prazo: '2030-01-10',
    tecnico: { uid: 'tec', nome: 'Emerson' },
    servicoFeito: { texto: 'Troquei a dock.', em: 1, por: { uid: 'tec', nome: 'Emerson' } },
    valorFinalCent: 20000, pagoCent: 20000, docVenda: 'A1234',
    entrega: { em: 2, por: por('ven') }, fechamento: { folha: 'x3', em: 3, por: por('ven') },
    anexos: { x3: { tipo: 'entrega_assinada', driveId: 'drive-3', nome: 'f.jpg', em: 1, por: por('ven') } }
  }, extra || {});
}
const pagavel = base({ os: { bac: { [ID]: osFechada() } }, debitos: { tec: { d1: debito() } } });
const marcaOS = { acerto: 'ac1', valorCent: 10000, em: AGORA, por: por('adm') };
confere(permitidoUpdate(regras, pagavel, {
  caminhos: {
    'acertos/tec/ac1': acerto({ brutoCent: 10000, debitoCent: 9000, liquidoCent: 1000,
      os: { ['bac|' + ID]: { numero: 'BAC-' + ID, valorCent: 10000 } }, debitos: { d1: 9000 } }),
    [OS + 'acertoTecnico']: marcaOS,
    'debitos/tec/d1/abatidoCent': 9000
  }, auth: U('adm'), agora: AGORA
}) === true, 'o pagamento inteiro numa gravação só deveria passar');
confere(permitidoUpdate(regras, pagavel, {
  caminhos: {
    'acertos/tec/ac1': acerto({ brutoCent: 10000, debitoCent: 9000, liquidoCent: 1000,
      os: { ['bac|' + ID]: { numero: 'BAC-' + ID, valorCent: 10000 } }, debitos: { d1: 9000 } }),
    [OS + 'acertoTecnico']: marcaOS,
    'debitos/tec/d1/abatidoCent': 9000
  }, auth: U('ven'), agora: AGORA
}) === false, 'o vendedor não deveria conseguir fazer o pagamento');
const jaPaga = base({ os: { bac: { [ID]: osFechada({ acertoTecnico: marcaOS }) } } });
escreve('OS já paga não entra noutro acerto', false, jaPaga, OS + 'acertoTecnico',
  { acerto: 'ac2', valorCent: 10000, em: AGORA, por: por('adm') }, U('adm'));

if (falhas.length) console.log('\n' + falhas.map(f => '  FALHOU  ' + f).join('\n'));
console.log(`\n${ok} de ${ok + falhas.length} verificações passaram`);
process.exit(falhas.length ? 1 : 0);
