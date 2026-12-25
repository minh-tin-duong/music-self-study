/* One entry per instrument. To add another (for example violin): add an entry here, its note samples in
   samples/<samples>/ (and its range in js/music.js), and its lessons in content/<id>/.
   view "fretboard" draws tablature under the staff; "keyboard" draws a grand staff and keys. */
window.INSTRUMENTS = [
  { id: 'guitar', icon: '🎸', name: { en: 'Guitar', vi: 'Guitar' }, sub: { en: 'Classical guitar, nylon strings', vi: 'Guitar cổ điển, dây nylon' }, view: 'fretboard', samples: 'guitar', strings: [40, 45, 50, 55, 59, 64] },
  { id: 'piano', icon: '🎹', name: { en: 'Piano', vi: 'Piano' }, sub: { en: 'Piano or digital keyboard', vi: 'Piano hoặc đàn phím điện tử' }, view: 'keyboard', samples: 'piano' }
];
