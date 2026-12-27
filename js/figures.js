/* Simple drawings for lesson steps, in the words of the chosen language. */
(function () {
  'use strict';
  function T(x, y, s, c) { return '<text x="' + x + '" y="' + y + '" class="' + (c || '') + '">' + s + '</text>'; }
  function dot(x, y, s, c) { return '<g class="fdot ' + (c || '') + '"><circle cx="' + x + '" cy="' + y + '" r="13"/>' + T(x, y + 5, s) + '</g>'; }
  var W = {
    pegs: ['Each peg turns one string. Follow the string with your finger up to its peg before you turn.', 'Mỗi khóa đàn chỉnh một dây. Lần ngón tay theo dây lên đến khóa trước khi vặn.'],
    strings: ['The six open strings. String 6 is the thickest, string 1 the thinnest. The picture is drawn like TAB, with string 1 on top. On your own guitar, string 6 is the one nearest your face.', 'Sáu dây buông. Dây 6 dày nhất, dây 1 mảnh nhất. Hình vẽ giống cách viết tab: dây 1 ở trên cùng. Trên cây đàn của bạn thì dây 6 ở gần mặt bạn nhất.'],
    'right-hand': ['Right hand: p is the thumb, i the index, m the middle and a the ring finger. The thumb plays strings 6, 5 and 4; i, m and a play strings 3, 2 and 1.', 'Tay phải: p là ngón cái, i ngón trỏ, m ngón giữa, a ngón áp út. Ngón cái gảy dây 6, 5, 4; các ngón i, m, a gảy dây 3, 2, 1.'],
    'left-hand': ['Left hand: 1 is the index, 2 the middle, 3 the ring and 4 the little finger. Press just behind the metal fret, not on it.', 'Tay trái: 1 là ngón trỏ, 2 ngón giữa, 3 ngón áp út, 4 ngón út. Bấm trong ô, sát thanh phím (thanh kim loại), không bấm lên thanh.'],
    tab: ['Tablature: six lines are the six strings, with string 1 on top. A number says which fret to press, and 0 means an open string.', 'Tab: sáu dòng là sáu dây, dây 1 ở trên cùng. Con số cho biết bấm phím (ô) số mấy, số 0 là dây buông.'],
    staff: ['Where the three thin open strings are written on the staff.', 'Vị trí ba dây buông mảnh trên khuông nhạc.']
  };
  // a hand seen from the back; "names" run from thumb to little finger, as seen left to right for a right palm facing away
  function hand(x, names, flip) {
    var f = [[18, 92, 60, 118], [52, 24, 58, 100], [80, 10, 80, 98], [108, 20, 103, 100], [134, 48, 122, 108]], g = '<path class="skin" d="M52 100 Q50 150 62 190 L118 190 Q132 150 128 100 Z"/>';
    f.forEach(function (q, k) { g += '<line class="fing' + (k ? '' : ' th') + '" x1="' + q[2] + '" y1="' + (q[3] + (k ? 6 : 22)) + '" x2="' + q[0] + '" y2="' + q[1] + '"/>'; });
    var o = '<g transform="translate(' + x + ' 14)' + (flip ? ' translate(152 0) scale(-1 1)' : '') + '">' + g + '</g>';
    f.forEach(function (q, k) { if (names[k]) o += dot(x + (flip ? 152 - q[0] : q[0]), 14 + q[1], names[k], 'hl'); }); return o;
  }
  var N = ['E', 'A', 'D', 'G', 'B', 'E'];                 // string 6 to 1
  function nm(k) { return noteLabel(N[k]); }
  var D = {
    pegs: function () {
      // the front of the headstock with the neck below: strings 6 5 4 go to the left side, 3 2 1 to the right
      var s = '<path class="wood" d="M110 14 H210 L222 30 V176 L204 206 V250 H116 V206 L98 176 V30 Z"/><rect class="hole" x="122" y="40" width="22" height="130" rx="11"/><rect class="hole" x="176" y="40" width="22" height="130" rx="11"/><rect class="nut" x="116" y="204" width="88" height="7"/>';
      [[0, 158], [1, 108], [2, 58], [3, 58], [4, 108], [5, 158]].forEach(function (q) { var k = q[0], L6 = k < 3, x = 124 + k * 14.4, px = L6 ? 133 : 187, ex = L6 ? 66 : 254; s += '<line class="str" x1="' + x + '" y1="250" x2="' + x + '" y2="207"/><line class="str" x1="' + x + '" y1="207" x2="' + px + '" y2="' + q[1] + '"/><rect class="peg" x="' + (L6 ? ex - 12 : ex - 12) + '" y="' + (q[1] - 11) + '" width="24" height="22" rx="7"/><line class="axle" x1="' + (L6 ? ex + 12 : ex - 12) + '" y1="' + q[1] + '" x2="' + px + '" y2="' + q[1] + '"/>' + dot(L6 ? 30 : 290, q[1], 6 - k, 'hl') + T(L6 ? 30 : 290, q[1] + 28, nm(k), 'fs'); });
      return [320, 262, s];
    },
    strings: function () { var s = '<rect class="wood" x="40" y="8" width="250" height="172" rx="4"/>'; for (var k = 0; k < 6; k++) { var y = 146 - k * 25; y = 24 + (5 - k) * 28; s += '<line class="str" style="stroke-width:' + (3.6 - k * .45) + '" x1="40" x2="290" y1="' + y + '" y2="' + y + '"/>' + dot(20, y, 6 - k, 'hl') + T(312, y + 5, nm(k), 'fs st'); } return [370, 188, s]; },
    'right-hand': function () { return [170, 215, hand(8, ['p', 'i', 'm', 'a', ''], false)]; },
    'left-hand': function () {
      var s = hand(4, ['', '1', '2', '3', '4'], true); s += '<rect class="wood" x="190" y="60" width="170" height="70"/>'; [240, 330].forEach(function (x) { s += '<line class="fret" x1="' + x + '" x2="' + x + '" y1="58" y2="132"/>'; }); s += '<line class="str" x1="190" x2="360" y1="95" y2="95"/>' + dot(314, 95, '✓', 'good') + dot(330, 158, '✗', 'bad') + '<line class="axle" x1="330" y1="134" x2="330" y2="144"/>'; return [370, 215, s];
    },
    tab: function () { var s = ''; for (var k = 0; k < 6; k++) { var y = 18 + k * 22; s += '<line class="st" x1="70" x2="330" y1="' + y + '" y2="' + y + '"/>' + T(60, y + 5, k + 1, 'fs en'); } s += T(27, 78, Lang.two(['String', 'Dây']), 'fs mid'); [[120, 1, 0], [190, 2, 1], [260, 3, 2]].forEach(function (q) { s += dot(q[0], 18 + (q[1] - 1) * 22, q[2], 'hl'); }); [['string 1, open', 'dây 1, buông'], ['string 2, fret 1', 'dây 2, phím 1'], ['string 3, fret 2', 'dây 3, phím 2']].map(Lang.two).forEach(function (x, k) { x.split(/[,，] */).forEach(function (y, z) { s += T(120 + k * 70, 152 + z * 18, y, 'fs mid'); }); }); return [340, 180, s]; },
    staff: function () { return null; }
  };
  // "keys:C4@1,E4@3,G4@5" draws the keyboard with these keys marked by finger number; the hand follows from the order of the fingers
  function keys(list) {
    var l = list.split(',').map(function (x) { var m = /^([A-G])([#b]?)(\d)(?:@(\d))?$/.exec(x); return { midi: { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + 12 * (+m[3] + 1), name: m[1] + m[2], label: m[4] || '•' }; });
    var left = l.length > 1 ? +l[0].label > +l[l.length - 1].label : l[0].midi < 60, ms = l.map(function (x) { return x.midi; }), hand = t(left ? 'handL' : 'hands'), cap = (l[0].label > 0 ? hand + Lang.mark(': ') : '') + l.map(function (x) { return '<span class="nw">' + noteLabel(x.name) + (x.label > 0 ? ' <b>' + x.label + '</b>' : '') + '</span>'; }).join(Lang.mark(', '));
    l.forEach(function (x) { x.cls = left ? 'L' : 'R'; });
    return '<figure class="fig keysfig">' + Music.keyboard(l, [Math.min.apply(0, ms), Math.max.apply(0, ms)]) + '<figcaption class="small muted">' + cap + '</figcaption></figure>';
  }
  // new notes and left-hand shapes are written in the lesson itself, as string/fret or string/fret/finger: "notes:4/0 4/2 4/3" shows each
  // note on the staff and on the neck, "hand:5/3/3 2/1/1 1/0" the fingers of the left hand, and "|" puts two pictures under each other
  function drawn(spec) {
    return spec.split('|').map(function (part, i, all) {
      if (part.indexOf(':') < 0) return figure(part);
      var k = part.split(':'), hand = k[0] === 'hand', w = Lang.two(hand ? ['The number in each circle is the left-hand finger, and 0 is an open string. The frets are numbered below. String 1 is on top, as in TAB.', 'Số trong vòng tròn là ngón tay trái, số 0 là dây buông. Số phím ghi ở dưới. Dây 1 ở trên cùng, giống như tab.'] : ['Each note on the staff, and the same notes on the guitar. String 1 is on top, as in TAB.', 'Mỗi nốt trên khuông nhạc và vị trí của nó trên cần đàn. Dây 1 ở trên cùng, giống như tab.']);
      var l = k[1].trim().split(/ +/).map(function (x) { var q = x.split('/').map(Number), m = Music.OPEN[q[0]] + q[1]; return { string: q[0], fret: q[1], midi: m, name: Music.nameOf(m), finger: q[2] || 0 }; });
      // the notes on one staff, or on two when they would get too small: the clef from the first picture, then the piece with the note from each
      var cut = function (n, x, from, wide) { return Music.staffNote(n).replace(/^<svg[^>]*>/, '<svg x="' + x + '" y="0" width="' + wide + '" height="132" viewBox="' + from + ' 10 ' + wide + ' 132">'); };
      var deep = l.some(function (n) { return n.midi < 50; }) ? 150 : 116, row = function (l, wide) { return '<svg viewBox="0 0 ' + wide + ' ' + (deep + 6) + '" style="display:block;width:100%;max-width:' + wide * 1.1 + 'px" role="img" aria-label="' + l.map(function (n) { return noteLabel(n.name); }).join(', ') + '">' + cut(l[0], 0, 10, 60) + l.map(function (n, i) { return cut(n, 60 + 72 * i, 97, 72) + '<text x="' + (97 + 72 * i) + '" y="' + deep + '" style="font:600 13px var(--font);text-anchor:middle;fill:var(--ink)">' + noteLabel(n.name) + '</text>'; }).join('') + '</svg>'; };
      var half = l.length > 5 ? Math.ceil(l.length / 2) : l.length, staff = hand ? '' : row(l.slice(0, half), 60 + 72 * half) + (l.length > half ? row(l.slice(half), 60 + 72 * half) : '');
      return '<figure style="margin:12px 0">' + staff +
        Music.fretboard(l.map(function (n) { return { string: n.string, fret: n.fret, label: hand ? String(n.finger) : noteShort(n.name) }; }), Math.max.apply(null, l.map(function (n) { return n.fret; }))) + (all[i + 1] && all[i + 1].indexOf(k[0] + ':') === 0 ? '' : '<figcaption class="small muted">' + w + '</figcaption>') + '</figure>';
    }).join('');
  }
  window.figure = function (name) {
    if (/^keys:/.test(name)) return keys(name.slice(5));
    if (/[:|]/.test(name)) return drawn(name); if (!W[name]) return ''; var w = Lang.two(W[name]), cap = '<figcaption class="small muted">' + w + '</figcaption>';
    if (name === 'staff') return '<figure class="fig"><div class="figrow">' + [[3, 'G', 55], [2, 'B', 59], [1, 'E', 64]].map(function (q) { return '<div>' + Music.staffNote({ string: q[0], fret: 0, midi: q[2] }) + '<b>' + noteLabel(q[1]) + '</b> · ' + t('string', { n: q[0] }) + '</div>'; }).join('') + '</div>' + cap + '</figure>';
    var d = D[name](); return '<figure class="fig"><svg viewBox="0 0 ' + d[0] + ' ' + d[1] + '" style="max-width:' + Math.round(d[0] * 1.15) + 'px" role="img" aria-label="' + w + '">' + d[2] + '</svg>' + cap + '</figure>';
  };
})();
