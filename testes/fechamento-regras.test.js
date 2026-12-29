// Testa as regras do banco para o fechamento da OS (etapa 5): peças, pagamentos, DOC da venda
// e os dois passos da entrega. Usa o avaliador local, sem emulador e sem rede.
//   node testes/fechamento-regras.test.js
'use strict';
const fs = require('fs');
const path = require('path');
const { permitido, permitidoUpdate } = require('./regras-avaliador.js');

const regras = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'manutencao-teste', 'regras.json'), 'utf8'));
const ID = '2026-0015';
const OS = 'os/bac/' + ID + '/';
const AGORA = 1700000000000;
const U = uid => ({ uid });

// uma OS pronta para ser fechada: serviço descrito, anexos já no lugar, sinal de R$ 50 em dinheiro
function base(mudancas) {
  const os = Object.assign({
    numero: 'BAC-' + ID, seq: 15, ano: 2026, loja: 'bac', status: 'pronto',
    criadaEm: 1690000000000, criadaPor: { uid: 'ven', nome: 'Gabrielly' },
    cliente: { nome: 'Dona Marta', telefone: '(22) 98888-7766' },
    aparelho: { modelo: 'Moto G54', defeito: 'Não carrega', estado: 'Liga.' },
    tags: { t1: true }, orcamentoCent: 20000, prazo: '2030-01-10',
    sinal: { valorCent: 5000, forma: 'dinheiro' },
    tecnico: { uid: 'tec', nome: 'Emerson' },
    servicoFeito: { texto: 'Troquei a dock de carga.', em: 1690000100000, por: { uid: 'tec', nome: 'Emerson' } },
    anexos: {
      x1: { tipo: 'comprovante_peca', driveId: 'drive-1', nome: 'peca.jpg', em: 1, por: { uid: 'ven', nome: 'Gabrielly' } },
      x2: { tipo: 'comprovante_pagamento', driveId: 'drive-2', nome: 'pix.jpg', em: 1, por: { uid: 'ven', nome: 'Gabrielly' } },
      x3: { tipo: 'entrega_assinada', driveId: 'drive-3', nome: 'folha.jpg', em: 1, por: { uid: 'ven', nome: 'Gabrielly' } },
      x4: { tipo: 'foto_estado', driveId: 'drive-4', nome: 'estado.jpg', em: 1, por: { uid: 'ven', nome: 'Gabrielly' } }
    }
  }, mudancas || {});
  return {
    usuarios: {
      adm: { nome: 'Admin', usuario: 'admin', perfil: 'admin', ativo: true },
      ven: { nome: 'Gabrielly', usuario: 'gabrielly', perfil: 'vendedor', ativo: true, lojas: { bac: true } },
      ven2: { nome: 'Yuri', usuario: 'yuri', perfil: 'vendedor', ativo: true, lojas: { ara: true } },
      tec: { nome: 'Emerson', usuario: 'emerson', perfil: 'tecnico', ativo: true, lojas: { bac: true } }
    },
    tags: { t1: { nome: 'Troca de tela', exigePeca: true, ativo: true }, t2: { nome: 'Formatação', exigePeca: false, ativo: true } },
    os: { bac: { [ID]: os } },
    os_sensivel: { bac: { [ID]: { doc: '111.444.777-35' } } }
  };
}

let ok = 0; const falhas = [];
const confere = (cond, msg) => { if (cond) ok++; else falhas.push(msg); };
function um(nome, esperado, banco, args) {
  const r = permitido(regras, banco, Object.assign({ op: 'write', agora: AGORA }, args));
  confere(r === esperado, `${nome}: esperado ${esperado}, veio ${r}`);
}
function varios(nome, esperado, banco, caminhos, auth) {
  const r = permitidoUpdate(regras, banco, { caminhos: caminhos, auth: auth, agora: AGORA });
  confere(r === esperado, `${nome}: esperado ${esperado}, veio ${r}`);
}
const por = uid => ({ uid: uid, nome: uid === 'ven' ? 'Gabrielly' : uid === 'adm' ? 'Admin' : 'Emerson' });
const peca = (comprovante, quem) => ({ nome: 'Dock de carga', custoCent: 6000, comprovante: comprovante, em: AGORA, por: por(quem || 'ven') });
const pagto = (extra, quem) => Object.assign({ valorCent: 15000, forma: 'dinheiro', data: '2026-12-18', em: AGORA, por: por(quem || 'ven') }, extra || {});

// ── peças ────────────────────────────────────────────────────────────────────
um('vendedor registra peça com o comprovante certo', true, base(), { path: OS + 'pecas/p1', novo: peca('x1'), auth: U('ven') });
um('admin registra peça', true, base(), { path: OS + 'pecas/p1', novo: peca('x1', 'adm'), auth: U('adm') });
um('peça apontando para um anexo de outro tipo não entra', false, base(), { path: OS + 'pecas/p1', novo: peca('x4'), auth: U('ven') });
um('peça apontando para anexo que não existe não entra', false, base(), { path: OS + 'pecas/p1', novo: peca('x9'), auth: U('ven') });
um('peça sem comprovante não entra', false, base(), { path: OS + 'pecas/p1', novo: { nome: 'Dock', custoCent: 6000, em: AGORA, por: por('ven') }, auth: U('ven') });
um('peça com custo zero não entra', false, base(), { path: OS + 'pecas/p1', novo: Object.assign(peca('x1'), { custoCent: 0 }), auth: U('ven') });
// quem compra a peça costuma ser o técnico, então ele também registra, na sua OS
um('o técnico da OS registra peça', true, base(), { path: OS + 'pecas/p1', novo: peca('x1', 'tec'), auth: U('tec') });
um('um técnico de fora da OS não registra peça', false,
  base({ tecnico: { uid: 'outro', nome: 'Vitor' } }), { path: OS + 'pecas/p1', novo: peca('x1', 'tec'), auth: U('tec') });
um('vendedor de outra loja não registra peça', false, base(), { path: OS + 'pecas/p1', novo: peca('x1'), auth: U('ven2') });
um('peça registrada não se altera', false, base({ pecas: { p1: peca('x1') } }), { path: OS + 'pecas/p1/custoCent', novo: 1, auth: U('ven') });
um('vendedor não apaga peça', false, base({ pecas: { p1: peca('x1') } }), { path: OS + 'pecas/p1', novo: null, auth: U('ven') });
um('admin apaga peça lançada errada antes da entrega', true, base({ pecas: { p1: peca('x1') } }), { path: OS + 'pecas/p1', novo: null, auth: U('adm') });

// ── pagamentos do cliente ────────────────────────────────────────────────────
varios('pagamento em dinheiro com a soma certa', true, base(),
  { [OS + 'pagamentos/g1']: pagto(), [OS + 'pagoCent']: 15000 }, U('ven'));
varios('pagamento com a soma errada não entra', false, base(),
  { [OS + 'pagamentos/g1']: pagto(), [OS + 'pagoCent']: 20000 }, U('ven'));
varios('pagamento sem mexer na soma não entra', false, base(),
  { [OS + 'pagamentos/g1']: pagto() }, U('ven'));
varios('segundo pagamento soma em cima do primeiro', true, base({ pagoCent: 5000, pagamentos: { g0: pagto({ valorCent: 5000 }) } }),
  { [OS + 'pagamentos/g1']: pagto({ valorCent: 10000 }), [OS + 'pagoCent']: 15000 }, U('ven'));
varios('PIX sem comprovante nem transação não entra', false, base(),
  { [OS + 'pagamentos/g1']: pagto({ forma: 'pix' }), [OS + 'pagoCent']: 15000 }, U('ven'));
varios('PIX só com transação, sem comprovante, não entra', false, base(),
  { [OS + 'pagamentos/g1']: pagto({ forma: 'pix', transacao: 'E12345678' }), [OS + 'pagoCent']: 15000 }, U('ven'));
varios('PIX com comprovante e transação entra, com o índice do código', true, base(),
  { [OS + 'pagamentos/g1']: pagto({ forma: 'pix', transacao: 'E12345678', comprovante: 'x2' }),
    [OS + 'pagoCent']: 15000, 'transacoes/E12345678': 'bac/' + ID }, U('ven'));
varios('PIX com comprovante de tipo errado não entra', false, base(),
  { [OS + 'pagamentos/g1']: pagto({ forma: 'pix', transacao: 'E12345678', comprovante: 'x4' }),
    [OS + 'pagoCent']: 15000, 'transacoes/E12345678': 'bac/' + ID }, U('ven'));
const comTransacao = base(); comTransacao.transacoes = { E12345678: 'bac/2026-0001' };
varios('código de transação já usado não entra de novo', false, comTransacao,
  { [OS + 'pagamentos/g1']: pagto({ forma: 'pix', transacao: 'E12345678', comprovante: 'x2' }),
    [OS + 'pagoCent']: 15000, 'transacoes/E12345678': 'bac/' + ID }, U('ven'));
um('código de transação com minúsculas não entra', false, base(), { path: 'transacoes/e123', novo: 'bac/' + ID, auth: U('ven') });
um('transação precisa apontar para uma OS', false, base(), { path: 'transacoes/E12345678', novo: 'qualquer coisa', auth: U('ven') });
um('técnico não lança pagamento', false, base(), { path: OS + 'pagamentos/g1', novo: pagto({}, 'tec'), auth: U('tec') });
um('pagamento lançado não se altera', false, base({ pagoCent: 15000, pagamentos: { g1: pagto() } }),
  { path: OS + 'pagamentos/g1/valorCent', novo: 1, auth: U('ven') });
varios('admin tira um pagamento lançado errado', true, base({ pagoCent: 15000, pagamentos: { g1: pagto() } }),
  { [OS + 'pagamentos/g1']: null, [OS + 'pagoCent']: 0 }, U('adm'));
varios('vendedor não tira pagamento', false, base({ pagoCent: 15000, pagamentos: { g1: pagto() } }),
  { [OS + 'pagamentos/g1']: null, [OS + 'pagoCent']: 0 }, U('ven'));

// ── comprovante do sinal da abertura ─────────────────────────────────────────
const sinalPix = base({ sinal: { valorCent: 5000, forma: 'pix' } });
varios('o sinal em PIX recebe o comprovante que faltava', true, sinalPix,
  { [OS + 'sinal']: { valorCent: 5000, forma: 'pix', comprovante: 'x2', transacao: 'E99887766' },
    'transacoes/E99887766': 'bac/' + ID }, U('ven'));
um('o valor do sinal não muda junto', false, sinalPix,
  { path: OS + 'sinal', novo: { valorCent: 9900, forma: 'pix', comprovante: 'x2', transacao: 'E99887766' }, auth: U('ven') });
um('sinal que já tem comprovante não se reescreve', false,
  base({ sinal: { valorCent: 5000, forma: 'pix', comprovante: 'x2', transacao: 'E1' } }),
  { path: OS + 'sinal', novo: { valorCent: 5000, forma: 'pix', comprovante: 'x4', transacao: 'E2' }, auth: U('ven') });

// ── valor final e DOC da venda ───────────────────────────────────────────────
um('vendedor confirma o valor final', true, base(), { path: OS + 'valorFinalCent', novo: 20000, auth: U('ven') });
um('valor final pode ser corrigido antes da entrega', true, base({ valorFinalCent: 19000 }),
  { path: OS + 'valorFinalCent', novo: 20000, auth: U('ven') });
um('valor final não muda depois da entrega', false,
  base({ valorFinalCent: 20000, entrega: { em: 1, por: por('ven') }, status: 'aguardando_assinatura' }),
  { path: OS + 'valorFinalCent', novo: 1, auth: U('ven') });
um('técnico não mexe no valor final', false, base(), { path: OS + 'valorFinalCent', novo: 20000, auth: U('tec') });
varios('DOC da venda entra com o índice da loja', true, base(),
  { [OS + 'docVenda']: 'A1234', ['docs_venda/bac/A1234']: ID }, U('ven'));
const comDoc = base(); comDoc.docs_venda = { bac: { A1234: '2026-0001' } };
varios('DOC já usado na mesma loja não entra', false, comDoc,
  { [OS + 'docVenda']: 'A1234', ['docs_venda/bac/A1234']: ID }, U('ven'));
um('o mesmo número de DOC em outra loja é permitido', true, comDoc,
  { path: 'docs_venda/ara/A1234', novo: '2026-0007', auth: U('adm') });
um('índice de DOC precisa apontar para uma OS', false, base(), { path: 'docs_venda/bac/A1234', novo: 'nada', auth: U('ven') });

// ── passo 1: entrega ─────────────────────────────────────────────────────────
const prontaParaEntregar = () => base({ valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234', pecas: { p1: peca('x1') } });
varios('passo 1 com tudo em dia', true, prontaParaEntregar(),
  { [OS + 'entrega']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('passo 1 sem o valor final não passa', false, base({ pagoCent: 20000, docVenda: 'A1234' }),
  { [OS + 'entrega']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('passo 1 com a conta do cliente sem fechar não passa', false,
  base({ valorFinalCent: 20000, pagoCent: 10000, docVenda: 'A1234' }),
  { [OS + 'entrega']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('passo 1 sem o DOC da venda não passa', false, base({ valorFinalCent: 20000, pagoCent: 15000 }),
  { [OS + 'entrega']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('passo 1 sem o serviço descrito não passa', false,
  base({ valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234', servicoFeito: null, status: 'em_reparo' }),
  { [OS + 'entrega']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('passo 1 com o sinal em PIX sem comprovante não passa', false,
  base({ valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234', sinal: { valorCent: 5000, forma: 'pix' } }),
  { [OS + 'entrega']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('status de entrega sem gravar a entrega não passa', false, prontaParaEntregar(),
  { [OS + 'status']: 'aguardando_assinatura' }, U('ven'));
varios('o técnico não registra a entrega', false, prontaParaEntregar(),
  { [OS + 'entrega']: { em: AGORA, por: por('tec') }, [OS + 'status']: 'aguardando_assinatura' }, U('tec'));
varios('vendedor de outra loja não registra a entrega', false, prontaParaEntregar(),
  { [OS + 'entrega']: { em: AGORA, por: por('ven2') }, [OS + 'status']: 'aguardando_assinatura' }, U('ven2'));

// ── passo 2: folha assinada e fechamento ────────────────────────────────────
const entregue = extra => base(Object.assign({ valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234',
  pecas: { p1: peca('x1') }, entrega: { em: AGORA, por: por('ven') }, status: 'aguardando_assinatura' }, extra || {}));
varios('passo 2 fecha a OS com a folha assinada', true, entregue(),
  { [OS + 'fechamento']: { folha: 'x3', em: AGORA, por: por('ven') }, [OS + 'status']: 'fechada' }, U('ven'));
varios('passo 2 sem a folha não fecha', false, entregue(),
  { [OS + 'fechamento']: { em: AGORA, por: por('ven') }, [OS + 'status']: 'fechada' }, U('ven'));
varios('passo 2 com anexo de outro tipo não fecha', false, entregue(),
  { [OS + 'fechamento']: { folha: 'x1', em: AGORA, por: por('ven') }, [OS + 'status']: 'fechada' }, U('ven'));
varios('status fechada sem o fechamento não passa', false, entregue(), { [OS + 'status']: 'fechada' }, U('ven'));
varios('não dá para pular o passo 1 e fechar direto', false, prontaParaEntregar(),
  { [OS + 'fechamento']: { folha: 'x3', em: AGORA, por: por('ven') }, [OS + 'status']: 'fechada' }, U('ven'));
um('o admin desfaz a entrega enquanto o cliente não assinou', true, entregue(), { path: OS + 'status', novo: 'pronto', auth: U('adm') });
um('OS aguardando assinatura não é cancelada', false, entregue(), { path: OS + 'status', novo: 'cancelada', auth: U('adm') });

// ── depois de fechada, nada mais muda ───────────────────────────────────────
const fechada = entregue({ status: 'fechada', fechamento: { folha: 'x3', em: AGORA, por: por('ven') } });
um('OS fechada não recebe observação', false, fechada,
  { path: OS + 'observacoes/b9', novo: { texto: 'nota', em: AGORA, por: por('ven') }, auth: U('ven') });
um('OS fechada não recebe anexo', false, fechada,
  { path: OS + 'anexos/x9', novo: { tipo: 'foto_estado', driveId: 'drive-9', nome: 'f.jpg', em: AGORA, por: por('ven') }, auth: U('ven') });
um('OS fechada não recebe orçamento', false, fechada,
  { path: OS + 'orcamentos/o9', novo: { valorCent: 1, motivo: 'tentativa', em: AGORA, por: por('ven') }, auth: U('ven') });
varios('OS fechada não recebe pagamento', false, fechada,
  { [OS + 'pagamentos/g9']: pagto(), [OS + 'pagoCent']: 30000 }, U('ven'));
um('OS fechada não recebe peça', false, fechada, { path: OS + 'pecas/p9', novo: peca('x1'), auth: U('ven') });
um('OS fechada não muda de status, nem pelo admin', false, fechada, { path: OS + 'status', novo: 'em_reparo', auth: U('adm') });
um('OS fechada não é cancelada', false, fechada, { path: OS + 'status', novo: 'cancelada', auth: U('adm') });
um('OS fechada não muda o serviço realizado', false, fechada,
  { path: OS + 'servicoFeito', novo: { texto: 'outra coisa', em: AGORA, por: por('tec') }, auth: U('tec') });
um('o histórico da OS fechada também trava', false, fechada,
  { path: OS + 'historico/h9', novo: { texto: 'tentativa', em: AGORA, por: por('adm') }, auth: U('adm') });

// ── OS cancelada e sem conserto continuam travadas ──────────────────────────
varios('OS cancelada não recebe pagamento', false, base({ status: 'cancelada', saida: { tipo: 'cancelada', motivo: 'desistiu', em: 1, por: por('adm') } }),
  { [OS + 'pagamentos/g1']: pagto(), [OS + 'pagoCent']: 15000 }, U('ven'));
um('OS sem conserto não recebe peça', false, base({ status: 'sem_conserto', saida: { tipo: 'sem_conserto', motivo: 'placa morta', em: 1, por: por('ven') } }),
  { path: OS + 'pecas/p1', novo: peca('x1'), auth: U('ven') });

// ── reabertura pelo admin, enquanto o técnico não foi pago ──────────────────
const REABRIR = () => ({ [OS + 'status']: 'pronto', [OS + 'entrega']: null, [OS + 'fechamento']: null });
varios('o admin reabre uma OS fechada ainda não acertada com o técnico', true, fechada, REABRIR(), U('adm'));
varios('o vendedor não reabre', false, fechada, REABRIR(), U('ven'));
varios('o técnico não reabre', false, fechada, REABRIR(), U('tec'));
const acertada = entregue({ status: 'fechada', fechamento: { folha: 'x3', em: AGORA, por: por('ven') },
  acertoTecnico: { semana: '2026-W51', em: AGORA, por: por('adm') } });
varios('OS já acertada com o técnico não reabre nem pelo admin', false, acertada, REABRIR(), U('adm'));
varios('reabrir sem desfazer a entrega não passa', false, fechada,
  { [OS + 'status']: 'pronto', [OS + 'fechamento']: null }, U('adm'));
varios('reabrir sem desfazer o fechamento não passa', false, fechada,
  { [OS + 'status']: 'pronto', [OS + 'entrega']: null }, U('adm'));
varios('o admin não reabre direto para Em reparo', false, fechada,
  { [OS + 'status']: 'em_reparo', [OS + 'entrega']: null, [OS + 'fechamento']: null }, U('adm'));
um('o admin grava o acerto do técnico numa OS fechada', true, fechada,
  { path: OS + 'acertoTecnico', novo: { acerto: 'ac-2026-01', valorCent: 7000, em: AGORA, por: por('adm') }, auth: U('adm') });
um('o acerto do técnico não aceita campo fora do formato', false, fechada,
  { path: OS + 'acertoTecnico', novo: { semana: '2026-W51', em: AGORA, por: por('adm') }, auth: U('adm') });
um('o vendedor não grava o acerto do técnico', false, fechada,
  { path: OS + 'acertoTecnico', novo: { acerto: 'ac-2026-01', valorCent: 7000, em: AGORA, por: por('ven') }, auth: U('ven') });
um('OS que não está fechada não recebe acerto', false, prontaParaEntregar(),
  { path: OS + 'acertoTecnico', novo: { acerto: 'ac-2026-01', valorCent: 7000, em: AGORA, por: por('adm') }, auth: U('adm') });
// depois de reaberta, a OS volta a aceitar correção
const reaberta = base({ status: 'pronto', valorFinalCent: 20000, pagoCent: 15000, docVenda: 'A1234',
  pecas: { p1: peca('x1') }, pagamentos: { g1: pagto() } });
um('OS reaberta aceita corrigir o valor final', true, reaberta, { path: OS + 'valorFinalCent', novo: 21000, auth: U('ven') });
varios('OS reaberta aceita o admin tirar um pagamento', true, reaberta,
  { [OS + 'pagamentos/g1']: null, [OS + 'pagoCent']: 0 }, U('adm'));

// ── ninguém de fora da loja mexe nos dois passos ────────────────────────────
um('o técnico não põe a OS em aguardando assinatura', false, prontaParaEntregar(),
  { path: OS + 'status', novo: 'aguardando_assinatura', auth: U('tec') });
um('o técnico não fecha a OS', false, entregue(), { path: OS + 'status', novo: 'fechada', auth: U('tec') });
um('vendedor de outra loja não fecha a OS', false, entregue(), { path: OS + 'status', novo: 'fechada', auth: U('ven2') });

if (falhas.length) { console.log('\n' + falhas.map(f => '  FALHOU  ' + f).join('\n')); }
console.log(`\n${ok} de ${ok + falhas.length} verificações passaram`);
process.exit(falhas.length ? 1 : 0);
