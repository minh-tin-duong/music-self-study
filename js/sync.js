/* Sync between devices, the same way as the FE PE Practice Exam site: progress is kept in one secret gist in the family's
   own GitHub account, using a token that can only read and write gists. The token stays in this browser. */
(function () {
  'use strict';
  var FILE = 'music-self-study.json', API = 'https://api.github.com', busy = null, timer, dirty = false, etag = '', lastPush = 0;
  function load() { try { return JSON.parse(localStorage.getItem('study.sync')) || {}; } catch (e) { return {}; } }
  var cfg = load();
  function saveCfg() { try { localStorage.setItem('study.sync', JSON.stringify(cfg)); } catch (e) { console.warn(e); } if (Sync.onstate) Sync.onstate(); }
  function call(path, o) {
    o = o || {}; var ac = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ac) ac.abort(); }, 25000);
    var h = { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + (o.token || cfg.token) }; if (o.etag) h['If-None-Match'] = o.etag;
    return fetch(API + path, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined, signal: ac ? ac.signal : undefined, cache: 'no-store' }).then(function (r) {
      clearTimeout(to); if (r.status === 304) return null;
      if (r.status === 401) throw { auth: 1 }; if (r.status === 404) throw { gone: 1 };
      if (r.status === 403 || r.status === 429) throw { limit: r.headers.get('x-ratelimit-remaining') === '0' || r.status === 429 || !!r.headers.get('retry-after'), auth: r.headers.get('x-ratelimit-remaining') !== '0' && !r.headers.get('retry-after') };
      if (!r.ok) throw { status: r.status }; if (o.keep) etag = r.headers.get('etag') || ''; return r.json();
    }, function (e) { clearTimeout(to); throw { net: 1 }; });
  }
  function body() { var f = {}; f[FILE] = { content: JSON.stringify({ app: 'music-self-study', v: 1, profiles: Family.profiles }) }; return f; }
  function find(page) { return call('/gists?per_page=100&page=' + (page || 1)).then(function (l) { var g = l.filter(function (x) { return x.files[FILE]; }).pop(); return g ? g.id : l.length === 100 && (page || 1) < 5 ? find((page || 1) + 1) : null; }); }
  function read() {
    return call('/gists/' + cfg.gist, { etag: etag, keep: true }).then(function (g) {
      if (!g) return null; var f = g.files[FILE]; if (!f) return { profiles: {} };
      return (f.truncated ? fetch(f.raw_url).then(function (r) { return r.text(); }) : Promise.resolve(f.content)).then(function (x) { var o = JSON.parse(x); return o && o.profiles ? { profiles: o.profiles } : { profiles: {} }; });
    });
  }
  function once() {
    var wasDirty = dirty; dirty = false;
    return (cfg.gist ? Promise.resolve(cfg.gist) : find()).then(function (id) {
      if (!id) return call('/gists', { method: 'POST', body: { description: 'Music Self-Study progress', public: false, files: body() } }).then(function (g) { cfg.gist = g.id; etag = ''; });
      cfg.gist = id;
      return read().then(function (r) {
        if (!r && !wasDirty) return;
        if (r) {
          // a first, untouched profile on a new device should not appear beside the family's real ones
          if (!cfg.last && Object.keys(r.profiles).some(function (k) { return !r.profiles[k].del; })) Store.live().forEach(function (k) { var p = Family.profiles[k]; if (!p.name && !r.profiles[k] && Store.canon(Store.fill(p.data)) === Store.canon(Store.fill({}))) delete Family.profiles[k]; });
          if (Store.absorb(r) && Sync.onnews) Sync.onnews();
        }
        if (r && Store.canon({ profiles: Family.profiles }) === Store.canon(r)) return;
        lastPush = Date.now(); return call('/gists/' + cfg.gist, { method: 'PATCH', body: { files: body() } }).then(function () { etag = ''; });
      });
    }).then(function () { cfg.last = Date.now(); cfg.err = ''; }).catch(function (e) {
      if (wasDirty) dirty = true;
      if (e && e.gone && cfg.gist) { cfg.gist = ''; etag = ''; dirty = true; cfg.err = 'net'; } else cfg.err = e && e.limit ? 'wait' : e && e.auth ? 'auth' : navigator.onLine ? 'net' : 'off';
      if (!(e && (e.net || e.limit || e.auth || e.gone))) console.warn('sync', e);
    }).then(saveCfg);
  }
  window.Sync = {
    on: function () { return !!cfg.token; }, info: function () { return cfg; }, token: function () { return cfg.token; },
    run: function () { if (!cfg.token) return Promise.resolve(); return busy || (busy = once().then(function () { busy = null; if (dirty && !cfg.err) Sync.changed(); })); },
    // GitHub allows about 80 writes a minute and 500 an hour: gather changes for a few seconds, longer when saving often
    changed: function () { dirty = true; if (!cfg.token) return; clearTimeout(timer); timer = setTimeout(Sync.run, Date.now() - lastPush < 60000 ? 30000 : 4000); },
    connect: function (tok) {
      if (!/^(ghp_|github_pat_|gho_)[A-Za-z0-9_]{20,}$/.test(tok)) return Promise.reject({ bad: 1 });
      return call('/user', { token: tok }).then(function (u) { cfg = { token: tok, login: u.login }; etag = ''; dirty = true; return Sync.run(); }).then(function () { if (cfg.err === 'auth') { cfg = {}; saveCfg(); throw { auth: 1 }; } });
    },
    off: function () { cfg = {}; etag = ''; saveCfg(); },
    tokenUrl: 'https://github.com/settings/tokens/new?scopes=gist&description=Music%20Self-Study%20sync'
  };
  function look() { if (cfg.token && !document.hidden && navigator.onLine) Sync.run(); }
  addEventListener('online', look); document.addEventListener('visibilitychange', function () { if (document.hidden) { if (dirty && cfg.token) Sync.run(); } else look(); });
  setInterval(look, 60000); setTimeout(look, 800);
})();
