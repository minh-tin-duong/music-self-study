/* A sheet on paper: title, composer, the whole piece in lines as wide as the page, no line cut in two, and the source under the last one.
   The width and height used here fit both Letter and A4 with a margin of 12 mm. */
(function () {
  'use strict';
  var WIDE = [1160, 1220, 1280], HIGH = 246, paper = null;
  function off() { if (paper) paper.remove(); paper = null; document.documentElement.classList.remove('printing'); }
  // the lines go onto as few pages as possible; when the last page would be nearly empty, all pages get about the same number of lines
  function split(cuts, first, rest) {
    var pages = [], at = 0, k; for (k = 1; k < cuts.length; k++) if (k - 1 > at && cuts[k] - cuts[at] > (pages.length ? rest : first)) { pages.push([at, k - 1]); at = k - 1; }
    pages.push([at, cuts.length - 1]); return pages;
  }
  // where the pages of a drawn sheet begin and end. ex.lines: top and bottom of every line in it, in pixels
  function lay(ex) {
    var svg = ex.box.querySelector('svg'), q = svg.getBoundingClientRect(), l = ex.lines, mm = 186 / q.width, cuts = [l[0][0] - 6], k;
    for (k = 1; k < l.length; k++) cuts.push((l[k - 1][1] + l[k][0]) / 2); cuts.push(l[l.length - 1][1] + 6);
    var rest = HIGH / mm, first = (HIGH - 26) / mm, pages = split(cuts, first, rest), n = pages.length, last = pages[n - 1];
    return { svg: svg, q: q, mm: mm, cuts: cuts, rest: rest, first: first, pages: pages, n: n, full: (cuts[last[1]] - cuts[last[0]]) / rest };
  }
  function build(ex, by) {
    off(); var a = lay(ex), svg = a.svg, q = a.q, mm = a.mm, cuts = a.cuts, pages = a.pages, n = a.n, vb = svg.viewBox.baseVal, u = (vb && vb.width || q.width) / q.width, y0 = q.top - ex.box.getBoundingClientRect().top, k;
    if (n > 1 && a.full < .4) for (k = .5; k < 1; k += .03) { var p = split(cuts, a.first * k, a.rest * k); if (p.length === n) { pages = p; break; } }
    paper = document.createElement('div'); paper.id = 'paper'; var title = Whole(L(ex.title));
    pages.forEach(function (p, i) {
      var a = document.createElement('section'), c = svg.cloneNode(true), y = cuts[p[0]], h = cuts[p[1]] - y; a.className = 'osmd';
      a.innerHTML = i ? '<p class="ptop"><span>' + esc(title) + '</span><span>' + (i + 1) + '/' + n + '</span></p>' : '<h1>' + esc(title) + '</h1>' + (by ? '<p class="pby">' + esc(by) + '</p>' : '');
      c.setAttribute('viewBox', [vb && vb.x || 0, (y - y0) * u, q.width * u, h * u].join(' ')); c.setAttribute('width', '186mm'); c.setAttribute('height', (h * mm).toFixed(2) + 'mm'); c.removeAttribute('style'); a.appendChild(c); paper.appendChild(a);
    });
    paper.lastChild.insertAdjacentHTML('beforeend', '<p class="pend">' + (ex.credit ? esc(L(ex.credit)) + ' ' : '') + 'Music Self-Study, minh-tin-duong.github.io/music-self-study</p>');
    document.body.appendChild(paper); document.documentElement.classList.add('printing');
  }
  // the composer of a piece that a lesson took from the library
  function whose(ex, inst, by) { return by || !ex.libraryId ? Promise.resolve(by) : App.sheets(inst).then(function (l) { var x = l.filter(function (z) { return z.id === ex.libraryId; })[0]; return x && x.composer && Lang.name(x.composer); }); }
  window.Print = {
    can: function () { return !window.MusicNative || !!window.MusicNative.print; }, off: off, build: build,
    // raw: the piece as the library names it, drawn again for the width of a page. When its last page would stay nearly empty, notes up to a tenth smaller may save that page
    sheet: function (raw, inst, by) {
      off(); var tries = [];
      function draw(w) {
        return App.openEx(raw, inst).then(function (ex) {
          var host = document.createElement('div'), a; host.className = 'pdraw'; host.style.width = w + 'px'; document.body.appendChild(host); a = { ex: ex, host: host }; tries.push(a);
          XmlScore.draw(ex, host, 1); XmlScore.tidy(ex); a.lay = lay(ex); return a;
        });
      }
      function clean() { tries.forEach(function (a) { a.host.remove(); }); }
      return Promise.all([draw(WIDE[0]), whose(raw, inst, by)]).then(function (r) {
        var a = r[0], more = a.lay.n < 2 || a.lay.full >= .4 ? [] : a.lay.full < .25 ? WIDE.slice(1) : WIDE.slice(1, 2);
        return more.reduce(function (p, w) { return p.then(function (best) { return best !== a ? best : draw(w).then(function (b) { return b.lay.n < a.lay.n ? b : a; }); }); }, Promise.resolve(a)).then(function (best) {
          build(best.ex, r[1]); clean();
          return window.MusicNative ? window.MusicNative.print() : new Promise(function (ok) { setTimeout(function () { window.print(); ok(); }, 50); });
        });
      }).catch(function (e) { clean(); throw e; });
    }
  };
  // printed with the browser's own command: the sheet as it stands on the page
  var now = null; window.Print.now = function (ex, by, inst) { var n = now = ex && ex.osmd ? [ex, by] : null; if (n && inst && ex.raw) whose(ex.raw, inst, by).then(function (x) { n[1] = x; }).catch(function () {}); };
  addEventListener('beforeprint', function () { if (!paper && now && now[0].box.isConnected && now[0].lines) build(now[0], now[1]); });
  // iPhone and iPad say "printed" as soon as they show the preview, and draw the pages once more later: there the pages stay until the next touch
  addEventListener('afterprint', function () { if (MicPick.device() === 'ios') addEventListener('pointerdown', off, { once: true }); else { var mine = paper; setTimeout(function () { if (paper === mine) off(); }, 500); } }); addEventListener('hashchange', off);
})();
