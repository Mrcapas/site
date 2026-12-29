// Substituto mínimo do SDK compat do Firebase Realtime Database, para teste.
(function () {
  function limpo(v) {
    if (v === null || v === undefined) return undefined;
    if (Array.isArray(v)) { var a = v.map(limpo).filter(function (x) { return x !== undefined; }); return a.length ? a : undefined; }
    if (typeof v === 'object') { var o = {}; Object.keys(v).sort().forEach(function (k) { var x = limpo(v[k]); if (x !== undefined) o[k] = x; }); return Object.keys(o).length ? o : undefined; }
    return v;
  }
  function canon(v) { var c = limpo(v); return c === undefined ? '' : JSON.stringify(c); }
  var cbs = {}; // caminho -> [callbacks]
  window.__fbNotify = function (p, v) { (cbs[p] || []).slice().forEach(function (cb) { try { cb(snap(v)); } catch (e) { console.error('listener: ' + (e && e.stack || e)); } }); };
  function snap(v) { return { val: function () { return v === undefined ? null : v; } }; }
  function coberto(p) { return Object.keys(cbs).some(function (lp) { return cbs[lp].length && (p === lp || p.indexOf(lp + '/') === 0); }); }
  function Ref(p) { this.p = p.replace(/^\/+|\/+$/g, ''); }
  Ref.prototype.child = function (k) { return new Ref(this.p + '/' + k); };
  Ref.prototype.on = function (ev, cb) { (cbs[this.p] = cbs[this.p] || []).push(cb); window.__fb_listen(this.p); return cb; };
  Ref.prototype.off = function () { cbs[this.p] = []; window.__fb_unlisten(this.p); };
  Ref.prototype.once = function () { var p = this.p; return new Promise(function (res) { setTimeout(function () { window.__fb_get(p).then(function (v) { res(snap(v)); }); }, window.__fbAtrasoOnce || 30); }); };
  // ServerValue.TIMESTAMP: o servidor troca pelo relógio dele na hora de gravar.
  // Como no Firebase real, TODOS os carimbos de uma mesma gravação recebem o MESMO instante:
  // 'agora' é tirado uma vez por operação e repassado. Resolver cada um por conta própria
  // faria dois carimbos da mesma gravação caírem em milissegundos diferentes, e as regras
  // que exigem 'em === now' recusariam a gravação de vez em quando.
  function resolverSv(v, agora) {
    if (agora === undefined) agora = Date.now();
    if (v === null || typeof v !== 'object') return v;
    if (v['.sv'] === 'timestamp') return agora;
    if (Array.isArray(v)) return v.map(function (x) { return resolverSv(x, agora); });
    var o = {}; Object.keys(v).forEach(function (k) { o[k] = resolverSv(v[k], agora); }); return o;
  }
  Ref.prototype.set = function (v, agora) { return window.__fb_set(this.p, v === undefined ? null : resolverSv(v, agora)).then(function () { }); };
  Ref.prototype.update = function (o) {
    var self = this, agora = Date.now();
    return Promise.all(Object.keys(o).map(function (k) { return self.child(k).set(o[k], agora); })).then(function () { });
  };
  Ref.prototype.transaction = function (fn) {
    var p = this.p;
    // Como no SDK real: sem listener cobrindo o caminho, a 1ª tentativa roda com null.
    var primeiro = coberto(p) ? window.__fb_get(p) : Promise.resolve(null);
    function tentar(atual, n) {
      var novo = fn(atual === undefined ? null : atual);
      if (novo === undefined) return Promise.resolve({ committed: false, snapshot: snap(atual) });
      return window.__fb_cas(p, canon(atual), novo).then(function (r) {
        if (r.ok) return { committed: true, snapshot: snap(r.val) };
        if (n > 20) throw new Error('transaction: muitas tentativas');
        return tentar(r.val, n + 1);
      });
    }
    return primeiro.then(function (v) { return tentar(v, 0); });
  };
  var db = { ref: function (p) { return new Ref(p || ''); }, setPersistenceEnabled: function () { throw new Error('n/a'); } };
  // Autenticação simulada. O app principal guarda o usuário no sessionStorage (como a persistência
  // SESSION do SDK real); um app nomeado (o "criador") tem sessão própria, que não mexe na do principal.
  var authCbs = [];
  function getU() { try { return JSON.parse(sessionStorage.getItem('__fbUser') || 'null'); } catch (e) { return null; } }
  function setU(u) { try { if (u) sessionStorage.setItem('__fbUser', JSON.stringify(u)); else sessionStorage.removeItem('__fbUser'); } catch (e) {} }

  function criarAuth(principal) {
    var proprio = null; // sessão do app nomeado
    var ler = function () { return principal ? getU() : proprio; };
    var gravar = function (u) { if (principal) { setU(u); authCbs.forEach(function (cb) { cb(u); }); } else proprio = u; };
    function comMetodos(u) {
      if (!u) return null;
      u.delete = function () {
        window.__fbApagou = (window.__fbApagou || 0) + 1;
        return window.__fb_apagarconta(u.email).then(function () { gravar(null); });
      };
      u.getIdToken = function () { return Promise.resolve('token-de-teste-' + u.uid); };
      u.updatePassword = function (nova) {
        if (String(nova).length < 6) { var e = new Error('fraca'); e.code = 'auth/weak-password'; return Promise.reject(e); }
        return window.__fb_trocarsenha(u.email, nova);
      };
      u.reauthenticateWithCredential = function (cred) {
        return window.__fb_login(cred.email, cred.password).then(function (uid) {
          if (!uid) { var e = new Error('credencial'); e.code = 'auth/invalid-credential'; throw e; }
          return { user: u };
        });
      };
      return u;
    }
    return {
      get currentUser() { return comMetodos(ler()); },
      createUserWithEmailAndPassword: function (email, pw) {
        return window.__fb_criarconta(email, pw).then(function (uid) {
          if (!uid) { var e = new Error('em uso'); e.code = 'auth/email-already-in-use'; throw e; }
          var u = { uid: uid, email: email }; gravar(u); return { user: comMetodos(u) };
        });
      },
      onAuthStateChanged: function (cb) { authCbs.push(cb); setTimeout(function () { cb(getU()); }, 5); return function () { }; },
      signInWithEmailAndPassword: function (email, pw) {
        return window.__fb_login(email, pw).then(function (uid) {
          if (!uid) { var e = new Error('credencial'); e.code = 'auth/invalid-credential'; throw e; }
          var u = { uid: uid, email: email }; gravar(u); return { user: u };
        });
      },
      signOut: function () {
        if (principal) window.__fbSaiu = (window.__fbSaiu || 0) + 1; else window.__fbSaiuCriador = (window.__fbSaiuCriador || 0) + 1;
        gravar(null); return Promise.resolve();
      },
      setPersistence: function () { return Promise.resolve(); }
    };
  }

  var auth = criarAuth(true);
  var apps = {};
  function appNomeado(nome) {
    if (!apps[nome]) apps[nome] = { name: nome, auth: (function () { var a = criarAuth(false); return function () { return a; }; })(), database: function () { return db; } };
    return apps[nome];
  }
  window.firebase = {
    initializeApp: function (cfg, nome) { if (nome) return appNomeado(nome); window.__fbCfg = cfg; return { name: '[DEFAULT]', auth: function () { return auth; }, database: function () { return db; } }; },
    app: function (nome) { if (nome && !apps[nome]) { var e = new Error('No Firebase App "' + nome + '"'); e.code = 'app/no-app'; throw e; } return nome ? apps[nome] : { auth: function () { return auth; } }; },
    database: function () { return db; },
    auth: function () { return auth; }
  };
  window.firebase.database.ServerValue = { TIMESTAMP: { '.sv': 'timestamp' } };
  window.firebase.auth.EmailAuthProvider = { credential: function (email, password) { return { email: email, password: password }; } };
  window.firebase.auth.Auth = { Persistence: { SESSION: 'session', LOCAL: 'local', NONE: 'none' } };
})();
