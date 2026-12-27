/* Sync between the family's own devices. (In the App Store version the same files go to the family's own iCloud, through cloud() below, and no key exists.)
    Progress and recordings go to one PRIVATE GitHub repository that the family owns,
   with a token that can open that repository only. Nothing is stored anywhere else, and this public app holds no key:
   the token stays in this browser. Files there: progress.json, reviews.json, takes/<learner>/<recording>,
   plays/<learner>/<id>.json (keys pressed on a connected piano), and the family's own sheets: sheets/index.json and sheets/<id>/<file>. */
(function () {
  'use strict';
  var API = 'https://api.github.com', FILE = 'progress.json', busy = null, timer = null, due = 0, dirty = false, again = false, etag = '', seen = '', lastPush = 0, KEEP = 180, HOURS = 24;
  function load() { try { return JSON.parse(localStorage.getItem('study.sync')) || {}; } catch (e) { return {}; } }
  var cfg = load();
  function saveCfg() { try { localStorage.setItem('study.sync', JSON.stringify(cfg)); } catch (e) { console.warn(e); } if (Sync.onstate) Sync.onstate(); }
  function un(s) { var b = atob(s.replace(/\s/g, '')), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  // the App Store version: the native part of the app keeps the files in iCloud and gives answers of the same meaning
  function native(q, ms) {
    return new Promise(function (ok, no) {
      var to = ms && setTimeout(function () { no({ net: 1 }); }, ms); window.MusicNative.cloud(q).then(function (r) { clearTimeout(to); ok(r || {}); }, function (e) { clearTimeout(to); console.warn('cloud', q.do, e); no({ net: 1 }); });
    }).then(function (r) { if (!r.err) return r; throw r.err === 'gone' ? { gone: 1 } : r.err === 'clash' ? { clash: 1 } : r.err === 'auth' ? { auth: 1 } : r.err === 'wait' ? { limit: 1 } : r.err === 'full' ? { full: 1 } : r.err === 'off' ? { off: 1 } : { net: 1 }; });
  }
  function cloud(path, o) {
    var m = o.method || 'GET', q = { do: m === 'PUT' ? 'put' : m === 'DELETE' ? 'delete' : 'get', path: path.replace(/^\/contents\//, '') };
    if (m === 'PUT') { q.data = o.body.content; if (o.body.sha) q.etag = o.body.sha; } else if (m === 'GET' && o.etag) q.etag = o.etag;
    return native(q, o.slow ? 240000 : 25000).then(function (r) {
      if (m === 'PUT') return { content: { sha: r.etag } }; if (m === 'DELETE') return {}; if (r.same) return null;
      if (o.keep) etag = r.etag || ''; if (o.tag) o.tag(r.etag || ''); return o.raw ? new Blob([un(r.data)]) : { sha: r.etag, content: r.data };
    });
  }
  function call(path, o) {
    o = o || {}; if (SHOP) return cloud(path, o); var ac = window.AbortController ? new AbortController() : null, to = setTimeout(function () { if (ac) ac.abort(); }, o.slow ? 240000 : 25000);
    var h = { Accept: o.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json', Authorization: 'Bearer ' + (o.token || cfg.token) }; if (o.etag) h['If-None-Match'] = o.etag;
    return fetch(API + path, { method: o.method || 'GET', headers: h, body: o.body ? JSON.stringify(o.body) : undefined, signal: ac ? ac.signal : undefined, cache: 'no-store' }).then(function (r) {
      clearTimeout(to); if (r.status === 304) return null;
      if (r.status === 401) throw { auth: 1 }; if (r.status === 404) throw { gone: 1 }; if (r.status === 409 || r.status === 422) throw { clash: 1 };
      if (r.status === 403 || r.status === 429) { var lim = r.headers.get('x-ratelimit-remaining') === '0' || r.status === 429 || !!r.headers.get('retry-after'); throw { limit: lim, auth: !lim }; }
      if (!r.ok) throw { status: r.status }; if (o.keep) etag = r.headers.get('etag') || ''; if (o.tag) o.tag(r.headers.get('etag') || ''); return o.raw ? r.blob() : r.json();
    }, function () { clearTimeout(to); throw { net: 1 }; });
  }
  function at(p) { return SHOP ? p : '/repos/' + cfg.repo + p; }
  function b64(buf) { var u = new Uint8Array(buf), s = '', i; for (i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }
  function un64(s) { return new TextDecoder().decode(un(s)); }

  // ---- progress: read, join with this device's copy, write back when there is something new
  function read() {
    return call(at('/contents/' + FILE), { etag: etag, keep: true }).then(function (f) {
      if (!f) return null; cfg.sha = f.sha;
      return (f.content ? Promise.resolve(f.content) : call(at('/git/blobs/' + f.sha)).then(function (b) { return b.content; })).then(function (c) { var o = JSON.parse(un64(c)); return { profiles: o && o.profiles || {} }; });
    }, function (e) { if (!e.gone) throw e; cfg.sha = ''; return { profiles: {} }; });
  }
  // (seen: what the storage held when it was last read or written, so that nothing is sent twice)
  function held() { return Store.canon({ profiles: Family.profiles }); }
  function write() {
    var c = held(), body = { message: 'progress', content: b64(new TextEncoder().encode(JSON.stringify({ app: 'music-self-study', v: 1, profiles: Family.profiles }))) }; if (cfg.sha) body.sha = cfg.sha;
    lastPush = Date.now(); return call(at('/contents/' + FILE), { method: 'PUT', body: body }).then(function (r) { cfg.sha = r.content.sha; cfg.n = (cfg.n || 0) + 1; etag = ''; seen = c; });
  }
  function progress(tries) {
    return read().then(function (r) {
      if (!r) { if (dirty && held() !== seen) return push(); dirty = false; return null; }
      // a first, untouched learner on a new device should not appear beside the family's real ones
      if (!cfg.last && Object.keys(r.profiles).some(function (k) { return !r.profiles[k].del; })) Store.live().forEach(function (k) { var p = Family.profiles[k]; if (!p.name && !r.profiles[k] && Store.idle(p.data)) delete Family.profiles[k]; });
      if (Store.absorb(r)) { fresh = Date.now(); if (Sync.onnews) Sync.onnews(); }
      seen = Store.canon(r); if (held() !== seen) return push(); dirty = false; return null;
    });
    function push() { dirty = false; return write().catch(function (e) { dirty = true; if (e.clash && tries < 4) { etag = ''; return progress(tries + 1); } throw e; }); }
  }

  // ---- the daily review: written once a day outside the app, only read here
  var RV = 'reviews.json', rvTag = '', rvAt = 0;
  function reviews() {
    if (SHOP || Date.now() - rvAt < 5 * 60000) return; var h = { raw: 1, etag: rvTag, tag: function (x) { rvTag = x; } };
    return call(at('/contents/' + RV), h).then(function (b) { rvAt = Date.now(); if (!b) return; return b.text().then(function (s) { if (Review.take(JSON.parse(s)) && Sync.onnews) Sync.onnews(); }); }).catch(function (e) { if (e && e.gone) { rvAt = Date.now(); return; } if (e instanceof SyntaxError) { console.warn(e); return; } throw e; });
  }

  // ---- recordings: all of them, until somebody deletes one. The storage is not endless: beyond HOURS of sound (about 700 MB) the oldest sounds go. The keys
  // of a connected piano are small and always stay, so such a recording can still be heard, played again from its keys
  function path(who, id, m) { return '/contents/takes/' + who + '/' + id + '.' + m.ext; }
  // beside a recording from a connected piano: the keys and the pedal, so that listening back can light them on every device
  function tpath(who, id) { return '/contents/takes/' + who + '/' + id + '.json'; }
  function rub(p) { return (SHOP ? Promise.resolve({}) : call(at(p))).then(function (f) { return call(at(p), { method: 'DELETE', body: { message: 'remove', sha: f.sha } }); }).catch(function (e) { if (!e.gone) throw e; }); }
  // the sounds that have to go, the oldest first, and those whose keys stay before the others
  function loud(f) {
    var l = [], sum = 0; Object.keys(Family.profiles).forEach(function (who) { var ts = (Family.profiles[who].data || {}).takes || {}; Object.keys(ts).forEach(function (id) { var m = ts[id]; if (m.up && !m.del && !m.ns) { l.push([who, id, m]); sum += m.secs || 0; } }); });
    if (sum > HOURS * 3600) l.sort(function (a, b) { return (b[2].k || 0) - (a[2].k || 0) || a[2].at - b[2].at; }).some(function (x) { sum -= x[2].secs || 0; f(x[0], x[1], x[2]); return sum <= HOURS * 3600; });
  }
  function takes() {
    return Takes.all().then(function (all) {
      if (Takes.back(all)) dirty = true; var jobs = [], old = Date.now() - KEEP * 864e5, freed = false;
      // files from before a learner began again from zero, named by a device that did not know of it yet
      Object.keys(Store.stale).forEach(function (k) { var x = Store.stale[k]; jobs.push(function () { return (x.m ? rub(path(x.who, x.id, x.m)).then(function () { if (x.m.k) return rub(tpath(x.who, x.id)); }) : rub(kpath(x.who, x.id))).then(function () { delete Store.stale[k]; freed = true; }); }); });
      Object.keys(Family.profiles).forEach(function (who) {
        var ts = (Family.profiles[who].data || {}).takes || {};
        Object.keys(ts).forEach(function (id) {
          // (joining with news from another device puts a new object in the place of m while a job runs)
          var m = ts[id], mine = all.filter(function (x) { return x.rid === id; })[0], now = function () { return ((Family.profiles[who] || {}).data || {}).takes[id] || m; };
          if (m.auto && m.up && !m.del && m.at < old) { m.del = true; m.t = Date.now(); }
          if (m.del && m.up) jobs.push(function () { return rub(path(who, id, m)).then(function () { if (m.k) return rub(tpath(who, id)); }).then(function () { var x = now(); x.up = 0; x.t = Date.now(); freed = dirty = true; Store.progress(true); }); });
          else if (!m.del && !m.up && mine && m.at > Date.now() - 30 * 864e5 && (mine.blob.size || mine.keys) && mine.blob.size < 40e6) jobs.push(function () { if (now().del) return; return (mine.keys ? call(at(tpath(who, id)), { method: 'PUT', slow: 1, body: { message: 'recording', content: b64(new TextEncoder().encode(JSON.stringify({ v: 1, k: mine.keys, p: mine.p }))) } }).catch(function (e) { if (!e.clash) throw e; }) : Promise.resolve()).then(function () { return mine.blob.size ? mine.blob.arrayBuffer() : null; }).then(function (b) { return b && call(at(path(who, id, m)), { method: 'PUT', slow: 1, body: { message: 'recording', content: b64(b) } }); }).catch(function (e) { if (!e.clash) throw e; }).then(function () { var x = now(); x.up = 1; x.t = Date.now(); dirty = true; Store.progress(true); if (Sync.onstate) Sync.onstate(); }); });
        });
      });
      loud(function (who, id, m) { jobs.push(function () { return rub(path(who, id, m)).then(function () { var x = Family.profiles[who].data.takes[id]; x.ns = 1; x.t = Date.now(); freed = dirty = true; Store.progress(true); }); }); });
      return Plays.all().then(function (l) { keyJobs(l, jobs, old); }).then(function () { return jobs.reduce(function (p, j) { return p.then(j); }, Promise.resolve()); }).then(function () { if (freed || cfg.n > 300) return compact(); });
    });
  }
  // keys played on a connected piano: sent once each part is finished
  function kpath(who, id) { return '/contents/plays/' + who + '/' + id + '.json'; }
  function keyJobs(l, jobs, old) {
    Object.keys(Family.profiles).forEach(function (who) {
      var ps = (Family.profiles[who].data || {}).plays || {};
      Object.keys(ps).forEach(function (id) {
        var m = ps[id], mine = l.filter(function (x) { return x.rid === id && x.done; })[0]; function ok(up) { m.up = up; m.t = Date.now(); dirty = true; Store.progress(true); }
        if (!m.del && m.at < old) { m.del = true; delete m.runs; m.t = Date.now(); dirty = true; }
        if (m.del && m.up) jobs.push(function () { return rub(kpath(who, id)).then(function () { ok(0); }); });
        else if (!m.del && !m.up && mine) jobs.push(function () { return call(at(kpath(who, id)), { method: 'PUT', slow: 1, body: { message: 'keys', content: b64(new TextEncoder().encode(JSON.stringify({ v: 1, at: mine.at, n: mine.n, p: mine.p, l: mine.l }))) } }).catch(function (e) { if (!e.clash) throw e; }).then(function () { ok(1); }); });
      });
    });
  }
  // ---- the family's own sheets: every joined device keeps a copy of each, so that they open without internet too
  // index: {v, sheets: {id: {title, by, course, who, type, files: [{f, k, type}], conv, at, t, del}}}; k is xml, pdf or img
  // conv: the notes were converted from a picture or PDF and nobody has checked them yet
  var SH = 'sheets/index.json', shTag = '', shSha = '', shIx = null, EXT = { xml: 'musicxml', pdf: 'pdf', img: 'jpg' };
  function gone(v) { try { if (v) localStorage.setItem('study.sheetsgone', JSON.stringify(v)); return v || JSON.parse(localStorage.getItem('study.sheetsgone')) || []; } catch (e) { return v || []; } }
  function sheets(tries) {
    var ix, changed = false, fresh = false;
    return call(at('/contents/' + SH), { etag: shTag, tag: function (x) { shTag = x; } }).then(function (f) { if (f) { shIx = JSON.parse(un64(f.content)); shSha = f.sha; } }, function (e) { if (!e.gone) throw e; shIx = { v: 1, sheets: {} }; shSha = shTag = ''; }).then(function () { ix = shIx.sheets; return Sheets.all(); }).then(function (l) {
      var jobs = [], have = {}; l.forEach(function (x) { have[x.id] = x; });
      gone().forEach(function (id) { jobs.push(function () {
        var e = ix[id]; return (!e || e.del ? Promise.resolve() : e.files.reduce(function (p, z) { return p.then(function () { return rub('/contents/sheets/' + id + '/' + z.f); }); }, Promise.resolve()).then(function () { ix[id] = { del: true, t: Date.now() }; changed = true; }));
      }); });
      l.forEach(function (x) {
        var e = ix[x.id], t = x.t || x.at; if (gone().indexOf(x.id) >= 0) return;
        if (!e) return jobs.push(function () { return send(x).then(function (files) { ix[x.id] = { title: x.title, by: x.by, course: x.course, who: x.who, type: x.type, files: files, at: x.at, t: t }; changed = true; }); });
        if (e.del) return jobs.push(function () { fresh = true; return Sheets.del(x.id); });
// `v` in the index: the files themselves are newer than the copy on this device
        if ((e.v || 0) > (x.v || 0)) return jobs.push(function () { return fetchSheet(x.id, e).then(function (n) { if (t > e.t) { n.title = e.title = x.title; n.t = e.t = t; changed = true; } fresh = true; return Sheets.put(n); }, missing); });
        if (t > e.t) { e.title = x.title; e.t = t; changed = true; } else if (e.t > t) jobs.push(function () { x.title = e.title; x.by = e.by; x.who = e.who; x.conv = e.conv; x.t = e.t; fresh = true; return Sheets.put(x); });
      });
      Object.keys(ix).forEach(function (id) { var e = ix[id]; if (e.del || have[id] || gone().indexOf(id) >= 0) return; jobs.push(function () { return fetchSheet(id, e).then(function (x) { fresh = true; return Sheets.put(x); }, missing); }); });
      return jobs.reduce(function (p, j) { return p.then(j); }, Promise.resolve());
    }).then(function () {
      if (!changed) return; var body = { message: 'sheets', content: b64(new TextEncoder().encode(JSON.stringify(shIx))) }; if (shSha) body.sha = shSha;
      return call(at('/contents/' + SH), { method: 'PUT', body: body }).then(function (r) { shSha = r.content.sha; shTag = ''; });
    }).then(function () { gone([]); if (fresh) dispatchEvent(new Event('sheetsnew')); }, function (e) { shTag = ''; if (fresh) dispatchEvent(new Event('sheetsnew')); if (e && e.clash && (tries || 0) < 3) return sheets((tries || 0) + 1); throw e; });
  }
  // has another device added, renamed or removed a sheet?
  function newSheets() { return call(at('/contents/' + SH), { etag: shTag }).then(function (f) { return !!f; }, function (e) { if (!e.gone) throw e; return false; }); }
  function send(x) {
    var parts = []; [[x.type, x.data]].concat(x.more ? [[x.more.type, x.more.data]] : []).forEach(function (p) { [].concat(p[1]).forEach(function (d) { parts.push({ f: parts.length + '.' + EXT[p[0]], k: p[0], type: d.type || (p[0] === 'pdf' ? 'application/pdf' : undefined), d: typeof d === 'string' ? new Blob([d]) : d }); }); });
    return parts.reduce(function (p, z) { return p.then(function () { return z.d.arrayBuffer(); }).then(function (b) { return call(at('/contents/sheets/' + x.id + '/' + z.f), { method: 'PUT', slow: 1, body: { message: 'sheet', content: b64(b) } }); }).catch(function (e) { if (!e.clash) throw e; }); }, Promise.resolve()).then(function () { return parts.map(function (z) { return { f: z.f, k: z.k, type: z.type }; }); });
  }
  // the parts of the app that draw sheets, asked for once so that sw.js keeps them for a day without internet
  function readers(k) { (k === 'xml' ? ['osmd/osmd.js'] : k === 'pdf' ? ['pdfjs/pdf.min.js', 'pdfjs/pdf.worker.min.js'] : []).forEach(function (f) { if (navigator.serviceWorker && navigator.serviceWorker.controller) fetch('vendor/' + f + '?v=' + App.version).catch(function () {}); }); }
  // (a file that isn't there, perhaps taken away a moment ago, must not stop everything else)
  function missing(e) { if (!e.gone) throw e; }
  function fetchSheet(id, e) {
    var by = {}; return e.files.reduce(function (p, z) { return p.then(function () { return call(at('/contents/sheets/' + id + '/' + z.f), { raw: 1, slow: 1 }); }).then(function (b) { return z.k === 'xml' ? b.text() : new Blob([b], { type: z.type || (z.k === 'pdf' ? 'application/pdf' : 'image/jpeg') }); }).then(function (d) { (by[z.k] = by[z.k] || []).push(d); }); }, Promise.resolve()).then(function () {
      Object.keys(by).forEach(readers); var x = { id: id, who: e.who, course: e.course, title: e.title, by: e.by, conv: e.conv, type: e.type, data: e.type === 'img' ? by.img : by[e.type][0], at: e.at, t: e.t, v: e.v }, o = Object.keys(by).filter(function (k) { return k !== e.type; })[0]; if (o) x.more = { type: o, data: o === 'img' ? by.img : by[o][0] }; return x;
    });
  }
  // git keeps old versions; start the history again so that deleted recordings and old copies do not pile up
  function compact() {
    if (SHOP) { cfg.n = 0; return; }
    var ref = '/git/refs/heads/' + cfg.branch;
    return call(at('/git/ref/heads/' + cfg.branch)).then(function (r) { return call(at('/git/commits/' + r.object.sha)); }).then(function (c) { return call(at('/git/commits'), { method: 'POST', body: { message: 'Music Self-Study data', tree: c.tree.sha, parents: [] } }); }).then(function (c) { return call(at(ref), { method: 'PATCH', body: { sha: c.sha, force: true } }); }).then(function () { cfg.n = 0; });
  }

  // light: only look whether another device has changed something, and do the rest when it has
  function once(light) {
    var was = dirty, tag = etag;
    return progress(0).then(function () {
      if (light && !was && tag && etag === tag) return newSheets().then(function (x) { if (x) return sheets(); });
      return Promise.resolve(reviews()).then(takes).then(function () { return sheets(); }).then(function () { return dirty ? progress(0) : null; });
    }).then(function () { cfg.last = Date.now(); cfg.err = ''; }).catch(function (e) {
      dirty = dirty || was; etag = ''; if (e && e.off) { ended(); throw e; } cfg.err = e && e.full ? 'full' : e && e.limit ? 'wait' : e && (e.auth || e.gone) ? 'auth' : navigator.onLine ? 'net' : 'off'; if (!(e && (e.net || e.limit || e.auth || e.gone || e.full))) console.warn('sync', e);
    }).then(saveCfg, function (e) { if (!(e && e.off)) throw e; });
  }
  function forget() { cfg = {}; etag = rvTag = shTag = shSha = ''; shIx = null; gone([]); rvAt = 0; Review.clear(); saveCfg(); }
  // ---- only in the App Store version: switching iCloud on and off, inviting, and an invitation that was accepted
  // The files are no longer there, or it is another family's storage: what was sent before has to be sent again if this device still has it
  function anew() { Object.keys(Family.profiles).forEach(function (who) { var d = Family.profiles[who].data || {}; [d.takes, d.plays].forEach(function (l) { Object.keys(l || {}).forEach(function (id) { var m = l[id]; if (m.up && !m.del) { m.up = 0; m.t = Date.now(); } }); }); }); Store.progress(true); }
  // sync has ended from outside: deleted from iCloud on another device, or taken out of the family. What is on this device stays
  function ended() { anew(); forget(); cfg.ended = 1; saveCfg(); if (Sync.onended) Sync.onended(); }
  function state(r) { if (!cfg.token) return; cfg.role = r.role; cfg.people = r.people || 0; saveCfg(); }
  var shop = {
    on: function () { return native({ do: 'on' }, 60000).then(function () { forget(); cfg = { token: 'icloud', branch: '' }; dirty = true; saveCfg(); return Sync.run(); }).then(shop.look); },
    look: function () { return native({ do: 'state' }, 25000).then(function (r) { if (r.on === false && r.account === 'ok' && cfg.token) ended(); else if (r.on && !cfg.token) { forget(); cfg = { token: 'icloud', branch: '' }; dirty = true; Sync.run(); } state(r); return r; }, function () { return {}; }); },
    off: function () { return native({ do: 'off' }, 60000).then(forget); },
    erase: function () { return native({ do: 'erase' }, 60000).then(function () { anew(); forget(); }); },
    invite: function () { return Sync.run().then(function () { return native({ do: 'invite' }); }).then(shop.look); },
    // (a sending to the storage used so far may still be on its way)
    joined: function () { return Promise.resolve(busy).then(function () { anew(); forget(); cfg = { token: 'icloud', branch: '' }; dirty = true; saveCfg(); return Sync.run(); }).then(shop.look); }
  };
  if (SHOP) addEventListener('load', function () { shop.look(); });
  window.Sync = {
    on: function () { return !!cfg.token; }, info: function () { return cfg; }, keep: KEEP, hours: HOURS,
    run: function (light) {
      if (!cfg.token) return Promise.resolve(); if (busy) { if (!light) again = true; return busy; }
      return busy = once(light).then(function () { busy = null; if (!cfg.token) return; var more = again && !cfg.err; again = false; if (more) return Sync.run(); if (dirty && !cfg.err) Sync.changed(); });
    },
    // everything a person does goes at once; the minutes of the practice clock are gathered for a minute
    changed: function (now) { dirty = true; if (!cfg.token) return; var at = Date.now() + (now ? 1500 : Math.max(4000, 60000 - (Date.now() - lastPush))); if (timer && due <= at) return; clearTimeout(timer); due = at; timer = setTimeout(function () { timer = null; Sync.run(); }, at - Date.now()); },
    connect: function (tok, name) {
      if (/^gh[pousr]_/.test(tok)) return Promise.reject({ classic: 1 }); if (!/^github_pat_\w{30,}$/.test(tok)) return Promise.reject({ bad: 1 });
      name = (name || 'music-practice-data').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$|\/$/g, '');
      return call('/user', { token: tok }).then(function (u) { return call('/repos/' + (name.indexOf('/') > 0 ? name : u.login + '/' + name), { token: tok }); }).then(function (r) {
        if (!r.private) throw { open: 1 }; if (r.permissions && !r.permissions.push) throw { perm: 1 };
        cfg = { token: tok, repo: r.full_name, branch: r.default_branch || 'main' }; etag = ''; dirty = true; return Sync.run();
      }).then(function () { if (cfg.err) { var e = cfg.err; cfg = {}; saveCfg(); throw e === 'auth' ? { perm: 1 } : { net: 1 }; } });
    },
    dropSheet: function (id) { gone(gone().concat(id)); Sync.changed(true); },
    off: forget,
    shop: shop,
    // the sound of a recording: from this device if it was made here, else from the private repository
    sound: function (who, id) { return Takes.all().then(function (l) { var x = l.filter(function (z) { return z.rid === id; })[0], m = Family.profiles[who].data.takes[id]; if (x && x.blob.size) return x.blob; if (m.ns) throw { gone: 1, ns: 1 }; if (!cfg.token || !m.up) throw { gone: 1 }; return call(at(path(who, id, m)), { raw: 1, slow: 1 }).then(function (b) { return new Blob([b], { type: m.type }); }); }); },
    // the keys and the pedal of a recording: {keys, p}, or nothing for a recording by microphone
    takeKeys: function (who, id) { return Takes.all().then(function (l) { var x = l.filter(function (z) { return z.rid === id; })[0], m = Family.profiles[who].data.takes[id]; if (x) return x.keys ? { keys: x.keys, p: x.p } : null; if (!m.k || !cfg.token || !m.up) return null; return call(at(tpath(who, id)), { raw: 1, slow: 1 }).then(function (b) { return b.text(); }).then(function (s) { s = JSON.parse(s); return { keys: s.k, p: s.p }; }); }).catch(function () { return null; }); },
    // the keys of one part: {n: flat list}, from this device or the private repository
    keys: function (who, id) { return Plays.all().then(function (l) { var x = l.filter(function (z) { return z.rid === id; })[0], m = Family.profiles[who].data.plays[id]; if (x) return x; if (!cfg.token || !m.up) throw { gone: 1 }; return call(at(kpath(who, id)), { raw: 1, slow: 1 }).then(function (b) { return b.text(); }).then(JSON.parse); }); },
    invite: function () { return location.origin + location.pathname + '#/join/' + btoa(JSON.stringify([cfg.token, cfg.repo])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    readInvite: function (s) { try { var x = JSON.parse(atob(s.replace(/^.*#\/join\//, '').trim().replace(/-/g, '+').replace(/_/g, '/'))); return x.length === 2 ? x : null; } catch (e) { return null; } }
  };
  // an open page asks every ten seconds, so that it shows soon what was done on another device
  // (once a minute when nobody has touched it for half an hour and nothing came)
  var turn = 0, asked = 0, fresh = Date.now();
  function look(light) { if (!cfg.token || document.hidden || !navigator.onLine || light && cfg.err === 'wait' && Date.now() - asked < 120000) return; asked = Date.now(); Sync.run(light === true); }
  addEventListener('online', look); addEventListener('focus', function () { if (Date.now() - asked > 5000) look(true); }); document.addEventListener('visibilitychange', function () { if (document.hidden) { if (dirty && cfg.token) Sync.run(); } else look(); });
  setInterval(function () { turn = (turn + 1) % 6; if (!turn || Date.now() - Math.max(fresh, Clock.last()) < 30 * 60000) look(turn > 0); }, 10000); setTimeout(look, 800);
})();
