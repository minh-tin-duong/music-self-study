/* Settings, language, progress (localStorage) and recordings (IndexedDB). Everything stays on this device. */
(function () {
  'use strict';
  function load(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } }
  var S = window.S = load('study.settings', {});
  if (!S.lang) S.lang = document.documentElement.lang === 'vi' ? 'vi' : 'en';
  if (!S.theme) S.theme = 'light';
  // done["guitar/w01-s1"] = date; checks["guitar/1/0"] = true; days["2026-01-31"] = seconds; review["guitar/<piece>"] = {due, days}
  function blank() { return { done: {}, checks: {}, days: {}, review: {}, last: null }; }
  var P = window.P = Object.assign(blank(), load('study.progress', {}));
  window.Store = {
    settings: function () { save('study.settings', S); document.documentElement.setAttribute('data-theme', S.theme); document.documentElement.lang = S.lang; },
    progress: function () { save('study.progress', P); },
    replace: function (o) { var b = blank(); Object.keys(b).forEach(function (k) { P[k] = o[k] && typeof o[k] === 'object' ? o[k] : b[k]; }); save('study.progress', P); },
    day: function (d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); },
    addDays: function (n) { var d = new Date(); d.setDate(d.getDate() + n); return Store.day(d); }
  };
  Store.settings();
  window.t = function (k, v) { var s = (TX[k] || [k, k])[S.lang === 'vi' ? 1 : 0]; if (v) for (var x in v) s = s.split('{' + x + '}').join(v[x]); return s; };
  window.L = function (o) { return o == null ? '' : typeof o === 'object' ? (o[S.lang] || o.en || '') : String(o); };
  window.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  window.md = function (o) { return esc(L(o)).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'); };
  // "G" in English, "G (Sol)" in Vietnamese
  window.noteLabel = function (name) { return S.lang === 'vi' && Music.SOLFA[name[0]] ? name + ' (' + Music.SOLFA[name[0]] + name.slice(1) + ')' : name; };

  var dbp;
  function db() {
    return dbp || (dbp = new Promise(function (ok, no) {
      var r = indexedDB.open('music-study', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('takes', { keyPath: 'id', autoIncrement: true }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
    }));
  }
  function tx(mode, fn) { return db().then(function (d) { return new Promise(function (ok, no) { var q = fn(d.transaction('takes', mode).objectStore('takes')); q.onsuccess = function () { ok(q.result); }; q.onerror = function () { no(q.error); }; }); }); }
  window.Takes = {
    add: function (x) { return tx('readwrite', function (o) { return o.add(x); }); },
    put: function (x) { return tx('readwrite', function (o) { return o.put(x); }); },
    all: function () { return tx('readonly', function (o) { return o.getAll(); }).catch(function () { return []; }); },
    del: function (id) { return tx('readwrite', function (o) { return o.delete(id); }); }
  };
})();
