/* A sheet on paper: title, composer, the whole piece in lines as wide as the page, no line cut in two, and the source under the last one.
   The width and height used here fit both Letter and A4 with a margin of 12 mm. */
(function () {
  'use strict';
  var WIDE = 1160, MM = 186 / WIDE, HIGH = 246, paper = null;
  function off() { if (paper) paper.remove(); paper = null; document.documentElement.classList.remove('printing'); }
  // the lines go onto as few pages as possible; when the last page would be nearly empty, all pages get about the same number of lines
  function split(cuts, first, rest) {
    var pages = [], at = 0, k; for (k = 1; k < cuts.length; k++) if (k - 1 > at && cuts[k] - cuts[at] > (pages.length ? rest : first)) { pages.push([at, k - 1]); at = k - 1; }
    pages.push([at, cuts.length - 1]); return pages;
  }
  // box: the drawn sheet, l: top and bottom of every line in it, in pixels
  function build(ex, by) {
    off(); var svg = ex.box.querySelector('svg'), q = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, u = (vb && vb.width || q.width) / q.width, y0 = q.top - ex.box.getBoundingClientRect().top, l = ex.lines, mm = 186 / q.width, cuts = [l[0][0] - 6], k;
    for (k = 1; k < l.length; k++) cuts.push((l[k - 1][1] + l[k][0]) / 2); cuts.push(l[l.length - 1][1] + 6);
    var rest = HIGH / mm, first = (HIGH - 26) / mm, pages = split(cuts, first, rest), n = pages.length, last = pages[n - 1];
    if (n > 1 && cuts[last[1]] - cuts[last[0]] < .4 * rest) for (k = .5; k < 1; k += .03) { var p = split(cuts, first * k, rest * k); if (p.length === n) { pages = p; break; } }
    paper = document.createElement('div'); paper.id = 'paper'; var title = Whole(L(ex.title));
    pages.forEach(function (p, i) {
      var a = document.createElement('section'), c = svg.cloneNode(true), y = cuts[p[0]], h = cuts[p[1]] - y; a.className = 'osmd';
      a.innerHTML = i ? '<p class="ptop"><span>' + esc(title) + '</span><span>' + (i + 1) + '/' + n + '</span></p>' : '<h1>' + esc(title) + '</h1>' + (by ? '<p class="pby">' + esc(by) + '</p>' : '');
      c.setAttribute('viewBox', [vb && vb.x || 0, (y - y0) * u, q.width * u, h * u].join(' ')); c.setAttribute('width', '186mm'); c.setAttribute('height', (h * mm).toFixed(2) + 'mm'); c.removeAttribute('style'); a.appendChild(c); paper.appendChild(a);
    });
    paper.lastChild.insertAdjacentHTML('beforeend', '<p class="pend">' + (ex.credit ? esc(L(ex.credit)) + ' ' : '') + 'Music Self-Study, minh-tin-duong.github.io/music-self-study</p>');
    document.body.appendChild(paper); document.documentElement.classList.add('printing');
  }
  window.Print = {
    can: function () { return !window.MusicNative || !!window.MusicNative.print; }, off: off, build: build,
    // raw: the piece as the library names it, drawn a second time for the width of a page
    sheet: function (raw, inst, by) {
      off(); return App.openEx(raw, inst).then(function (ex) {
        var host = document.createElement('div'); host.className = 'pdraw'; host.style.width = WIDE + 'px'; document.body.appendChild(host);
        try { XmlScore.draw(ex, host, 1); XmlScore.tidy(ex); build(ex, by); } finally { host.remove(); }
        return window.MusicNative ? window.MusicNative.print() : new Promise(function (ok) { setTimeout(function () { window.print(); ok(); }, 50); });
      });
    }
  };
  // printed with the browser's own command: the sheet as it stands on the page
  var now = null; window.Print.now = function (ex, by) { now = ex && ex.osmd ? [ex, by] : null; };
  addEventListener('beforeprint', function () { if (!paper && now && now[0].box.isConnected && now[0].lines) build(now[0], now[1]); });
  addEventListener('afterprint', function () { setTimeout(off, 500); }); addEventListener('hashchange', off);
})();
