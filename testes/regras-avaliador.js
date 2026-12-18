// Avaliador mínimo das regras do Realtime Database, só para teste local (sem emulador, sem rede).
// Cobre o que as regras do sistema de Manutenção usam: .read, .write, .validate, variáveis $x,
// auth, root, data, newData, now e os métodos val/exists/child/hasChild/hasChildren/is*.
// Não é o motor do Firebase: serve para pegar erro de lógica antes de colar as regras no console.
'use strict';

String.prototype.matches = function (re) { return re.test(String(this)); };
String.prototype.beginsWith = function (s) { return String(this).startsWith(s); };
String.prototype.contains = function (s) { return String(this).includes(s); };
String.prototype.endsWith = String.prototype.endsWith || function (s) { return String(this).slice(-s.length) === s; };

const clone = v => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const partes = p => String(p || '').split('/').filter(Boolean);

class Snap {
  constructor(v, pai) { this.v = v === undefined ? null : v; this.pai = pai || null; }
  val() { return this.v; }
  exists() { return this.v !== null; }
  parent() { return this.pai || new Snap(null); }
  child(p) {
    let n = this.v, atual = this;
    for (const k of partes(p)) {
      if (n === null || typeof n !== 'object' || n[k] === undefined) return new Snap(null, atual);
      atual = new Snap(n[k], atual); n = n[k];
    }
    return atual === this ? this : atual;
  }
  hasChild(p) { return this.child(p).exists(); }
  hasChildren(lista) {
    if (this.v === null || typeof this.v !== 'object') return false;
    if (!lista) return Object.keys(this.v).length > 0;
    return lista.every(k => this.v[k] !== undefined && this.v[k] !== null);
  }
  isString() { return typeof this.v === 'string'; }
  isNumber() { return typeof this.v === 'number'; }
  isBoolean() { return typeof this.v === 'boolean'; }
}

function snapEm(raiz, ps) {
  let s = new Snap(raiz === undefined ? null : raiz, null);
  let n = raiz;
  for (const k of ps) {
    n = (n === null || typeof n !== 'object' || n[k] === undefined) ? null : n[k];
    s = new Snap(n, s);
  }
  return s;
}

function valorEm(raiz, ps) {
  let n = raiz;
  for (const k of ps) { if (n === null || typeof n !== 'object' || n[k] === undefined) return null; n = n[k]; }
  return n === undefined ? null : n;
}

function aplicar(raiz, ps, v) {
  const nova = clone(raiz) || {};
  if (!ps.length) return v === null ? {} : clone(v);
  let n = nova;
  for (let i = 0; i < ps.length - 1; i++) {
    if (n[ps[i]] === undefined || n[ps[i]] === null || typeof n[ps[i]] !== 'object') n[ps[i]] = {};
    n = n[ps[i]];
  }
  if (v === null) delete n[ps[ps.length - 1]]; else n[ps[ps.length - 1]] = clone(v);
  return nova;
}

function filhoDaRegra(no, k) {
  if (no && Object.prototype.hasOwnProperty.call(no, k) && !k.startsWith('.')) return { no: no[k], vars: {} };
  const curinga = Object.keys(no || {}).find(c => c.startsWith('$'));
  if (curinga) return { no: no[curinga], vars: { [curinga]: k } };
  return null;
}

function avaliar(expr, ctx, vars) {
  if (typeof expr === 'boolean') return expr;
  if (typeof expr !== 'string') return false;
  const nomes = Object.keys(vars);
  const f = new Function('auth', 'root', 'data', 'newData', 'now', ...nomes, '"use strict"; return (' + expr + ');');
  try { return !!f(ctx.auth, ctx.root, ctx.data, ctx.newData, ctx.now, ...nomes.map(n => vars[n])); }
  catch (e) { return false; }
}

// banco: objeto com todos os dados atuais. auth: null ou { uid }.
// Retorna true/false. op: 'read' | 'write'. Em 'write', novo = valor gravado no caminho (null apaga).
function permitido(regras, banco, { op, path, auth = null, novo = null, agora = 1700000000000 }) {
  const ps = partes(path);
  const raizAntes = new Snap(banco || {});
  const raizDepois = op === 'write' ? aplicar(banco || {}, ps, novo) : banco || {};
  const ctxDe = (prof) => ({
    auth, root: raizAntes, now: agora,
    data: snapEm(banco || {}, ps.slice(0, prof)),
    newData: snapEm(raizDepois, ps.slice(0, prof))
  });
  // 1) .read / .write: vale se algum nível, da raiz até o caminho, libera (as regras se somam).
  let no = regras.rules, vars = {}, liberou = false;
  for (let i = 0; i <= ps.length; i++) {
    if (no && avaliar(no['.' + op], ctxDe(i), vars)) { liberou = true; break; }
    if (i === ps.length) break;
    const f = filhoDaRegra(no, ps[i]);
    if (!f) { no = null; break; }
    no = f.no; vars = Object.assign({}, vars, f.vars);
  }
  if (!liberou) return false;
  if (op === 'read') return true;
  // 2) .validate: só para dados que ficam (apagar não valida). Roda nos níveis do caminho e em tudo que foi gravado.
  if (novo === null) return true;
  return validar(regras, raizAntes, raizDepois, ps, auth, agora);
}

function validar(regras, raizAntes, raizDepois, ps, auth, agora) {
  function visita(no, vars, caminho) {
    const valor = valorEm(raizDepois, caminho);
    if (valor === null) return true;
    const ctx = { auth, root: raizAntes, now: agora, data: snapEm(raizAntes.val(), caminho), newData: snapEm(raizDepois, caminho) };
    if (no && '.validate' in no && !avaliar(no['.validate'], ctx, vars)) return false;
    if (valor !== null && typeof valor === 'object') {
      for (const k of Object.keys(valor)) {
        const f = filhoDaRegra(no, k);
        if (f && !visita(f.no, Object.assign({}, vars, f.vars), caminho.concat(k))) return false;
      }
    }
    return true;
  }
  // ancestrais (só o .validate de cada um) e depois a subárvore gravada
  let no = regras.rules, vars = {};
  for (let i = 0; i < ps.length; i++) {
    const caminho = ps.slice(0, i);
    const valor = valorEm(raizDepois, caminho);
    const ctx = { auth, root: raizAntes, now: agora, data: snapEm(raizAntes.val(), caminho), newData: snapEm(raizDepois, caminho) };
    if (no && '.validate' in no && !avaliar(no['.validate'], ctx, vars)) return false;
    const f = filhoDaRegra(no, ps[i]);
    if (!f) return true;
    no = f.no; vars = Object.assign({}, vars, f.vars);
  }
  return visita(no, vars, ps);
}

// Gravação em vários caminhos de uma vez (db.ref().update({...})): o Firebase exige que
// cada caminho passe o .write e que as validações rodem sobre o resultado já com tudo junto.
function permitidoUpdate(regras, banco, { caminhos, auth = null, agora = 1700000000000 }) {
  const base = clone(banco || {});
  let raizDepois = base;
  for (const p of Object.keys(caminhos)) raizDepois = aplicar(raizDepois, partes(p), caminhos[p]);
  const raizAntes = new Snap(clone(banco || {}));
  for (const p of Object.keys(caminhos)) {
    const ps = partes(p);
    const ctxDe = prof => ({
      auth, root: raizAntes, now: agora,
      data: snapEm(banco || {}, ps.slice(0, prof)),
      newData: snapEm(raizDepois, ps.slice(0, prof))
    });
    let no = regras.rules, vars = {}, liberou = false;
    for (let i = 0; i <= ps.length; i++) {
      if (no && avaliar(no['.' + 'write'], ctxDe(i), vars)) { liberou = true; break; }
      if (i === ps.length) break;
      const f = filhoDaRegra(no, ps[i]);
      if (!f) { no = null; break; }
      no = f.no; vars = Object.assign({}, vars, f.vars);
    }
    if (!liberou) return false;
    if (caminhos[p] === null) continue;
    if (!validar(regras, raizAntes, raizDepois, ps, auth, agora)) return false;
  }
  return true;
}

module.exports = { permitido, permitidoUpdate, Snap };
