// Writes content/sheets/piano-notes.json: every key of each piano piece in the library, in order, one character per key (its MIDI number).
// js/real.js uses it to tell which piece is being played. Run after importing sheets, before make_files.py:
//   python3 -m http.server 8802 &   then   node tools/make_notes.js      (needs playwright with Chromium)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage(); await p.goto((process.argv[2] || 'http://localhost:8802') + '/#/settings'); await p.waitForFunction(() => window.App && App.openEx);
  const o = await p.evaluate(async () => {
    const i = App.course('piano-intermediate'), out = {};
    for (const x of await App.sheets(i)) out[x.id] = Grade.wanted(await App.openEx(x, i), 0, 1e6).map(n => String.fromCharCode(n.midi)).join('');
    return out;
  });
  fs.writeFileSync(path.join(__dirname, '../content/sheets/piano-notes.json'), JSON.stringify(o) + '\n'); console.log(Object.keys(o).length + ' pieces'); await b.close();
})();
