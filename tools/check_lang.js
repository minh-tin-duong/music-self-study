/* Lists the texts that still show in English for Chinese and Spanish readers: node tools/check_lang.js
   Run it after new lessons or new words in js/texts.js. To translate one: a key of js/texts.js goes in "ui" of js/lang-<zh|es>.js,
   a text written in the code in "text" of the same file, a lesson text in content/lang/<zh|es>/<folder of content>.json, with the English as key. */
var fs = require('fs'), path = require('path'), root = path.join(__dirname, '..'), n = 0;
global.window = {}; global.Ic = String; ['texts', 'lang-zh', 'lang-es', 'instruments'].forEach(function (f) { require(path.join(root, 'js', f + '.js')); });
var TX = window.TX, WORDS = window.WORDS;
function say(l, where, x) { n++; console.log(l + '  ' + where + '  ' + x); }
function slots(s) { return (s.match(/\{\w+\}/g) || []).filter(function (x, i, a) { return a.indexOf(x) === i; }).sort().join(' '); }
function json(dir) { return fs.readdirSync(dir, { withFileTypes: true }).reduce(function (a, f) { var p = path.join(dir, f.name); return a.concat(f.isDirectory() ? json(p) : /\.json$/.test(f.name) ? [p] : []); }, []); }
function walk(o, f) { if (!o || typeof o !== 'object') return; if (typeof o.en === 'string') f(o); Object.keys(o).forEach(function (k) { walk(o[k], f); }); }
['zh', 'es'].forEach(function (l) {
  var ui = WORDS[l].ui;
  Object.keys(TX).forEach(function (k) { if (!ui[k]) say(l, 'js/texts.js', k + ': ' + TX[k][0]); else if (slots(ui[k]) !== slots(TX[k][0])) say(l, 'other {…} than in English', k + ': ' + ui[k]); });
  Object.keys(ui).forEach(function (k) { if (!TX[k]) say(l, 'no longer in js/texts.js', k); });
  walk([window.INSTRUMENTS, window.LEVELS], function (o) { if (!WORDS[l].text[o.en]) say(l, 'js/instruments.js', o.en); });
  var one = {}; Object.keys(WORDS[l].text).forEach(function (k) { one[k] = WORDS[l].text[k]; });
  ['guitar', 'piano-intermediate', 'piano', 'sheets', 'events'].forEach(function (g) {
    var D = JSON.parse(fs.readFileSync(path.join(root, 'content/lang', l, g + '.json'), 'utf8')), seen = {};
    // all files end up in one list in the app: the same English must have the same translation
    Object.keys(D).forEach(function (k) { if (one[k] && one[k] !== D[k]) say(l, g + ', translated in two ways', k + ': ' + one[k] + ' / ' + D[k]); else one[k] = D[k]; });
    json(path.join(root, 'content', g)).forEach(function (p) {
      walk(JSON.parse(fs.readFileSync(p, 'utf8')), function (o) {
        var x = D[o.en + '|' + o.vi] || D[o.en]; if (seen[o.en]) return; seen[o.en] = 1;
        if (!x) { if (o.en !== o.vi) say(l, g, o.en); } else if ((x.match(/\*\*/g) || []).length !== (o.en.match(/\*\*/g) || []).length) say(l, g + ', other ** than in English', o.en);
      });
    });
  });
});
console.log(n ? n + ' texts to look at' : 'every text is there in Chinese and Spanish');
