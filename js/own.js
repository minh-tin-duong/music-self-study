/* The learner's own sheets. MusicXML can be shown, played and graded; a PDF or photos can be shown and played from while recording.
   Files stay in this browser and, when sync is on, in the family's own private storage (js/sync.js), so that every joined device has them. */
(function () {
  'use strict';
  var A = window.App, app = document.getElementById('app');
  function $(q) { return app.querySelector(q); }
  // an .mxl file is a zip: find the score named in container.xml, or the first .xml
  function unzip(buf) {
    var v = new DataView(buf), n = buf.byteLength, e = n - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('zip');
    var c = v.getUint16(e + 10, true), p = v.getUint32(e + 16, true), files = {}, dec = new TextDecoder();
    while (c--) {
      var nl = v.getUint16(p + 28, true), name = dec.decode(new Uint8Array(buf, p + 46, nl)), at = v.getUint32(p + 42, true), len = v.getUint32(p + 20, true), how = v.getUint16(p + 10, true);
      files[name] = [at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), len, how]; p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    function read(f) { var b = new Blob([new Uint8Array(buf, f[0], f[1])]); return f[2] ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : b.text(); }
    return Promise.resolve(files['META-INF/container.xml'] ? read(files['META-INF/container.xml']) : '').then(function (x) {
      var m = /full-path="([^"]+)"/.exec(x), k = m && files[m[1]] ? m[1] : Object.keys(files).filter(function (z) { return /\.(musicxml|xml)$/i.test(z) && !/^META-INF/.test(z); })[0]; if (!k) throw new Error('mxl'); return read(files[k]);
    });
  }
  // UTF-8, or UTF-16 as some programs write it
  function decode(buf) { var b = new Uint8Array(buf); return new TextDecoder(b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8').decode(buf); }
  function shrink(f) {
    return createImageBitmap(f, { imageOrientation: 'from-image' }).then(function (m) {
      var k = Math.min(1, 2200 / Math.max(m.width, m.height)), c = document.createElement('canvas'); c.width = Math.round(m.width * k); c.height = Math.round(m.height * k); c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
      return new Promise(function (ok, no) { c.toBlob(function (b) { if (b) ok(b); else no(new Error('image')); }, 'image/jpeg', .85); });
    });
  }
  function read(files, i) {
    var f = files[0], name = f.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim();
    if (/\.(musicxml|xml|mxl)$/i.test(f.name)) return f.arrayBuffer().then(function (b) { return /\.mxl$/i.test(f.name) || new DataView(b).getUint32(0) === 0x504b0304 ? unzip(b) : decode(b); }).then(function (x) {
      var d = new DOMParser().parseFromString(x, 'application/xml'), w = d.querySelector('work-title, movement-title'); if (w && w.textContent.trim()) name = w.textContent.trim();
      return XmlScore.open(x, { id: 'test', title: name }, i).then(function () { return { type: 'xml', name: name, data: x }; });
    });
    if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') return pdf(f).then(function () { return { type: 'pdf', name: name, data: f }; });
    if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name)) return Promise.all([].map.call(files, shrink)).then(function (l) { return { type: 'img', name: name, data: l }; });
    return Promise.reject(new Error('type'));
  }
  function pdf(blob) {
    var at = new URL('vendor/pdfjs/', document.baseURI).href;
    return Promise.all([import(at + 'pdf.min.js?v=' + A.version), blob.arrayBuffer()]).then(function (r) { r[0].GlobalWorkerOptions.workerSrc = at + 'pdf.worker.min.js?v=' + A.version; return r[0].getDocument({ data: r[1], isEvalSupported: false }).promise; });
  }
  function mine(i) { return Sheets.all().then(function (l) { return l.filter(function (x) { return x.course === i.id && (!x.who || x.who === S.who); }).sort(function (a, b) { return b.at - a.at; }); }); }

  A.own = {
    mine: mine, recorder: recorder,
    // the block on the Sheet music page
    block: function (box, i) {
      mine(i).then(function (l) {
        if (!box.isConnected) return;
        box.innerHTML = '<div class="row between nomt"><h2 class="nomb">' + t('ownT') + '</h2><label class="btn">+ ' + t('ownAdd') + '<input type="file" class="sr" multiple accept=".musicxml,.xml,.mxl,.pdf,image/*,application/pdf"></label></div><p class="small muted">' + t('ownS') + '</p><details class="more small"><summary>' + t('ownWhich') + '</summary><p class="small muted">' + t('ownN') + ' ' + t(Sync.on() ? 'ownSync' : 'ownLocal') + '</p></details><p role="status" class="ownm"></p>' + (l.length ? '<div class="plist">' + l.map(function (x) { var g = P.grades[i.id + '/' + x.id]; return '<a class="card" href="' + A.href(i.id, 'play', x.id) + '"><b>' + Ic('note') + ' ' + esc(x.title) + '</b><span class="muted small">' + (x.by ? esc(x.by) + '<br>' : '') + t('own_' + x.type) + '</span>' + (g ? '<span class="tag' + (g.best >= 75 ? ' ok' : '') + '">' + g.best + '/100</span>' : '') + '</a>'; }).join('') + '</div>' : '');
        box.querySelector('input').onchange = function () {
          var fs = this.files, m = box.querySelector('.ownm'); if (!fs.length) return; m.textContent = t('loading');
          read(fs, i).then(function (r) {
            var x = { id: 'mine-' + Store.rid(), who: S.who, course: i.id, title: r.name.slice(0, 80), type: r.type, data: r.data, at: Date.now() };
            return Sheets.add(x).then(function () { Sync.changed(true); dispatchEvent(new Event('sheetsnew')); location.hash = A.href(i.id, 'play', x.id); });
          }).catch(function (e) { console.warn(e); m.innerHTML = '<span class="bad-ink">' + t(e && e.message === 'type' ? 'ownType' : e && e.name === 'QuotaExceededError' ? 'offFull' : 'ownBad') + '</span>'; });
        };
      });
    },
    // one of the learner's own sheets
    play: function (i, id) {
      return A.load([Sheets.get(id).catch(function () {})]).then(function (r) { var x = r[0];
        var xml = x && x.type === 'xml';
        A.frame(i, 'pieces', (xml ? '' : '<a class="back" href="' + A.href(i.id, 'pieces') + '">' + Ic('left') + ' ' + t('pieces') + '</a>') + (x ? '<div id="stand"></div>' + (x.conv ? '<p class="note small">' + t('ownConv') + '</p>' : '') + '<div class="row ownb"><button class="btn sm ghost" id="rn">' + t('ownName') + '</button><button class="btn sm ghost" id="rm">' + t('ownDel') + '</button></div>' : '<div class="card"><p>' + t('ownGone') + '</p></div>'), xml ? 'stand' : '');
        if (!x) return;
        $('#rm').onclick = function () { if (!this.dataset.sure) { this.dataset.sure = 1; this.textContent = t(Sync.on() ? 'ownDelAll' : 'ownDelSure'); return; } Sheets.del(id).then(function () { if (Sync.on()) Sync.dropSheet(id); location.hash = A.href(i.id, 'pieces'); }); };
        $('#rn').onclick = function () {
          dialog('<h2>' + t('ownName') + '</h2><input type="text" maxlength="80" aria-label="' + t('ownName') + '"><div class="row center"><button class="btn primary">' + t('saveB') + '</button></div>'); var m = document.getElementById('modal'), f = m.querySelector('input'); f.value = x.title; f.focus();
          m.querySelector('.btn').onclick = function () { if (f.value.trim()) { x.title = f.value.trim(); x.t = Date.now(); Sheets.put(x).then(function () { Sync.changed(true); A.route(); }); } };
        };
        if (!xml) return pages(i, x);
        return A.mount($('#stand'), { id: id, title: x.title, xmlText: x.data, own: true }, i, { big: true, by: x.by }).then(function (p) {
          if (!p || !x.more) return p;
          // the pages the notes came from, in the place of the notes, with the same toolbar
          var mb = document.createElement('button'), pg = null, deck = $('.deck'); mb.className = 'btn ghost origb'; mb.innerHTML = Ic('pages') + '<span class="lg">' + t('ownOrig') + '</span>'; mb.title = t('ownOrig'); mb.setAttribute('aria-label', t('ownOrig')); mb.setAttribute('aria-pressed', 'false'); $('#dx').appendChild(mb);
          mb.onclick = function () { var on = deck.classList.toggle('orig'); mb.setAttribute('aria-pressed', on); mb.querySelector('span').textContent = t(on ? 'ownBack' : 'ownOrig'); if (!pg) { pg = document.createElement('div'); pg.className = 'orpg'; $('.deck .paper').before(pg); show(pg, x.more); } };
          return p;
        });
      });
    }
  };
  // short list for the favorites of a practice hour and the Daily practice page
  A.own.picks = function (box, i) {
    return mine(i).then(function (l) { if (!box.isConnected) return; box.innerHTML = l.length ? '<div class="chips">' + l.map(function (x) { return '<a class="chip" href="' + A.href(i.id, 'play', x.id) + '">' + esc(x.title) + '</a>'; }).join('') + '</div>' : '<p class="small muted">' + t('ownNone') + ' <a href="' + A.href(i.id, 'pieces') + '">' + t('ownAdd') + '</a></p>'; });
  };
  addEventListener('sheetsnew', function () { var i = Clock.course, o = document.getElementById('own'); if (!i) return; if (o && !isPractising()) A.own.block(o, i); [].forEach.call(document.querySelectorAll('[data-fav]'), function (b) { A.own.picks(b, i); }); });
  // PDF or photos: the pages, and a plain recording without a grade
  function pages(i, x) {
    var st = $('#stand');
    st.innerHTML = '<div class="hero"><h1>' + esc(x.title) + '</h1><p class="muted">' + t('ownNoGrade') + '</p></div><div class="recx"></div><div class="pgs"></div>'; recorder(st.querySelector('.recx'), i, x.id, x.title); show(st.querySelector('.pgs'), x);
  }
  function show(st, x) {
    st.innerHTML = '<div class="ownpages"><p class="muted">' + t('loading') + '</p></div>';
    var box = st.querySelector('.ownpages'), urls = []; A.cleanup.push(function () { urls.forEach(function (u) { URL.revokeObjectURL(u); }); });
    if (x.type === 'img') { box.innerHTML = ''; x.data.forEach(function (f, n) { var m = new Image(), u = URL.createObjectURL(f); urls.push(u); m.src = u; m.alt = t('ownPage', { n: n + 1 }); box.appendChild(m); }); }
    else pdf(x.data).then(function (d) {
      box.innerHTML = ''; var n = 0;
      return (function next() { if (++n > d.numPages || !box.isConnected) return; return d.getPage(n).then(function (p) { var w = box.clientWidth, v = p.getViewport({ scale: 1 }), c = document.createElement('canvas'), k = Math.min(3, w / v.width * (window.devicePixelRatio || 1)); v = p.getViewport({ scale: k }); c.width = v.width; c.height = v.height; c.setAttribute('role', 'img'); c.setAttribute('aria-label', t('ownPage', { n: n })); box.appendChild(c); return p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; }).then(next); })();
    }).catch(function (e) { console.warn(e); box.innerHTML = '<p>' + t('ownBad') + '</p>'; });
  }
  // a plain recording without a grade, with its last takes
  function recorder(el, i, id, name) {
    var key = i.id + '/' + id, rec = null; el.innerHTML = '<div class="ctl ownrec"><button class="btn primary recb">' + Ic('rec') + ' ' + t('ownRec') + '</button>' + MicPick.button() + '<span role="status"></span></div><div class="takes"></div>';
    var b = el.querySelector('.recb'), msg = el.querySelector('[role=status]');
    function takes() { Takes.mine().then(function (l) { if (el.isConnected) { var box = el.querySelector('.takes'); takeList(box, l.filter(function (z) { return z.key === key; }).reverse(), takes, null, 5); A.others(l.map(function (x) { return x.rid; }), key).then(function (h) { if (h) box.insertAdjacentHTML('beforeend', h); }); } }); } takes(); addEventListener('progressnews', takes);
    var iv = setInterval(function () { if (rec) { var s = Math.round((Date.now() - rec.t0) / 1000); b.lastChild.textContent = ' ' + t('recStop') + ' ' + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); } }, 500);
    // iPhone and iPad stop a page that is left: the recording ends there
    function left() { if (document.hidden && rec && !rec.end && (window.MusicNative || MicPick.device() === 'ios')) { rec.end = Date.now(); rec.mr.stop(); } }
    document.addEventListener('visibilitychange', left);
    A.cleanup.push(function () { clearInterval(iv); removeEventListener('progressnews', takes); document.removeEventListener('visibilitychange', left); if (rec) rec.mr.stop(); });
    b.onclick = function () {
      if (rec) return rec.mr.stop(); if (!window.MediaRecorder || !navigator.mediaDevices) return MicPick.open(new Error('unsupported'));
      stopSound(); b.disabled = true; Music.setMic(true);
      MicPick.stream().then(function (s) {
        var ch = [], mr = new MediaRecorder(s, { audioBitsPerSecond: 64000 }), t0 = Date.now(), lim = setTimeout(function () { if (mr.state !== 'inactive') mr.stop(); }, 12 * 60000); rec = { mr: mr, t0: t0 }; var ear = new Music.Mic(function () {}); ear.start(s).catch(function () {}); b.disabled = false; b.innerHTML = Ic('stop') + ' ' + t('recStop'); b.classList.add('danger'); msg.textContent = ''; keepAwake(true); if (!Clock.on) Clock.set(true);
        mr.ondataavailable = function (e) { if (e.data.size) ch.push(e.data); };
        mr.onstop = function () {
          clearTimeout(lim); ear.stop(); var end = rec && rec.end; rec = null; s.getTracks().forEach(function (z) { z.stop(); }); Music.setMic(false); keepAwake(false); Clock.set(false); b.innerHTML = Ic('rec') + ' ' + t('ownRec'); b.classList.remove('danger'); var secs = Math.round(((end || Date.now()) - t0) / 1000);
          if (secs < 2 || !ch.length) { var no = msg.textContent = t(secs < 2 ? 'ownShort' : 'recNoSnd'); setTimeout(function () { if (msg.textContent === no) msg.textContent = ''; }, 5000); return; }
          var take = { rid: Store.rid(), who: S.who, name: name, key: key, title: name, at: Date.now(), secs: secs, from: 0, blob: new Blob(ch, { type: mr.mimeType }) }; msg.textContent = end ? t('recLeft') : '✓ ' + t('ownKept'); Day.recorded(key); Takes.share(take); Takes.add(take).catch(function () {}).then(takes);
        };
        mr.start(1000);
      }).catch(function (e) { rec = null; b.disabled = false; Music.setMic(false); msg.textContent = t('micErr'); MicPick.open(e); });
    };
  }
})();
