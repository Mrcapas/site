/**
 * Anexos da Manutenção Mr. Capas — Google Apps Script.
 *
 * Guarda os arquivos da OS (fotos e vídeo do estado, comprovantes, OS assinada) numa pasta
 * PRIVADA do Drive da empresa. A página nunca fala com o Drive: ela manda o arquivo para cá,
 * e este script roda com a conta dona da pasta.
 *
 * Quem pode enviar e ler: só quem está logado no sistema. O script não tem senha própria —
 * ele confere o token do Firebase contra o próprio banco, usando as mesmas regras do sistema.
 * Se o token não valer, ou a pessoa não puder ler aquela OS, o pedido é recusado.
 *
 * Publicação: veja o passo a passo em LEIA-ME.md ("Anexos no Google Drive").
 */

// ── CONFIGURAÇÃO ────────────────────────────────────────────────────────────
// Id da pasta privada no Drive (o trecho depois de /folders/ no endereço da pasta).
const PASTA_RAIZ = '1H9Hj28hKm-zLfokvT1VsvK3Ng2m9J_Le';
// Endereço do Realtime Database do projeto de teste.
const BANCO = 'https://manutencao-mrcapas-teste-default-rtdb.firebaseio.com';
// Limites de tamanho, já contando o aumento do base64 (um terço a mais).
const MAX_BYTES = 12 * 1024 * 1024;

const TIPOS = {
  foto_estado: 'Foto do estado',
  video_estado: 'Vídeo do estado',
  comprovante_peca: 'Comprovante da peça',
  comprovante_pagamento: 'Comprovante de pagamento',
  os_assinada: 'OS de entrada assinada',
  entrega_assinada: 'Ordem de entrega assinada'
};

// ── ENTRADA ─────────────────────────────────────────────────────────────────
function doPost(e) {
  try {
    const p = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (p.acao === 'ler') return ler(p);
    return enviar(p);
  } catch (err) {
    return resposta({ ok: false, erro: 'falha: ' + (err && err.message ? err.message : err) });
  }
}

// A leitura também passa por POST, para o token não ficar no endereço (e não entrar em log de URL).
function doGet() {
  return resposta({ ok: false, erro: 'use POST' });
}

// ── AÇÕES ───────────────────────────────────────────────────────────────────
function enviar(p) {
  const quem = conferir(p);
  if (!quem.ok) return resposta(quem);
  if (!TIPOS[p.tipo]) return resposta({ ok: false, erro: 'tipo de anexo desconhecido' });
  if (!p.base64 || !p.mime) return resposta({ ok: false, erro: 'arquivo vazio' });

  const bytes = Utilities.base64Decode(p.base64);
  if (bytes.length > MAX_BYTES) return resposta({ ok: false, erro: 'arquivo grande demais' });

  const ext = (p.nome && p.nome.indexOf('.') > 0) ? p.nome.slice(p.nome.lastIndexOf('.')) : extensaoDe(p.mime);
  const nome = p.tipo + '-' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMdd-HHmmss') + ext;
  const arquivo = pastaDaOS(p.loja, quem.numero).createFile(Utilities.newBlob(bytes, p.mime, nome));

  return resposta({ ok: true, id: arquivo.getId(), nome: nome, mime: p.mime, bytes: arquivo.getSize() });
}

function ler(p) {
  const quem = conferir(p);
  if (!quem.ok) return resposta(quem);
  if (!p.id) return resposta({ ok: false, erro: 'sem id' });

  let arquivo;
  try { arquivo = DriveApp.getFileById(p.id); }
  catch (err) { return resposta({ ok: false, erro: 'arquivo não encontrado' }); }

  // o arquivo tem de estar dentro da pasta da OS pedida: ninguém lê anexo de outra OS pelo id
  if (!dentroDaPasta(arquivo, p.loja, quem.numero)) return resposta({ ok: false, erro: 'arquivo não é desta OS' });

  const blob = arquivo.getBlob();
  if (blob.getBytes().length > MAX_BYTES) return resposta({ ok: false, erro: 'arquivo grande demais para abrir aqui' });
  return resposta({ ok: true, nome: arquivo.getName(), mime: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) });
}

// ── CONFERÊNCIA DE ACESSO ───────────────────────────────────────────────────
// Usa o token do Firebase contra o próprio banco: se as regras deixam a pessoa ler o cadastro
// dela e a OS, ela também pode mexer nos anexos daquela OS.
function conferir(p) {
  if (!p.idToken || !p.uid || !p.loja || !p.os) return { ok: false, erro: 'faltam dados do pedido' };

  const usuario = buscar('/usuarios/' + encodeURIComponent(p.uid) + '.json', p.idToken);
  if (!usuario || usuario.ativo !== true) return { ok: false, erro: 'sem acesso' };

  const numero = buscar('/os/' + encodeURIComponent(p.loja) + '/' + encodeURIComponent(p.os) + '/numero.json', p.idToken);
  if (!numero) return { ok: false, erro: 'OS não encontrada para este acesso' };

  return { ok: true, perfil: usuario.perfil, numero: String(numero) };
}

function buscar(caminho, idToken) {
  const r = UrlFetchApp.fetch(BANCO + caminho + '?auth=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return null;
  const v = JSON.parse(r.getContentText());
  return v === null ? null : v;
}

// ── PASTAS ──────────────────────────────────────────────────────────────────
function pastaDaOS(loja, numero) {
  return subpasta(subpasta(DriveApp.getFolderById(PASTA_RAIZ), String(loja)), String(numero));
}

function subpasta(pai, nome) {
  const achadas = pai.getFoldersByName(nome);
  return achadas.hasNext() ? achadas.next() : pai.createFolder(nome);
}

function dentroDaPasta(arquivo, loja, numero) {
  const alvo = pastaDaOS(loja, numero).getId();
  const pais = arquivo.getParents();
  while (pais.hasNext()) { if (pais.next().getId() === alvo) return true; }
  return false;
}

// ── APOIO ───────────────────────────────────────────────────────────────────
function extensaoDe(mime) {
  const m = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'application/pdf': '.pdf' };
  return m[mime] || '';
}

function resposta(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ── AUTORIZAÇÃO ─────────────────────────────────────────────────────────────
// Rode esta função uma vez pelo editor (botão Executar) para conceder as duas permissões
// que o script precisa: falar com o Firebase (UrlFetchApp) e gravar na pasta do Drive.
// Ela não altera nada: só lê a pasta e faz uma chamada de leitura ao banco.
function autorizar() {
  const pasta = DriveApp.getFolderById(PASTA_RAIZ);
  const r = UrlFetchApp.fetch(BANCO + '/.json?shallow=true', { muteHttpExceptions: true });
  Logger.log('Pasta: ' + pasta.getName() + ' · banco respondeu ' + r.getResponseCode());
  return 'ok';
}
