/* One entry per course. The id is also its folder in content/ and the start of its progress keys; "family" picks its sheet library.
   "hidden" courses are not on the home page. To add a level, add an entry with its own id. One set of samples per instrument. To add another (for example violin): add an entry here, its note samples in
   samples/<samples>/ (and its range in js/music.js), and its lessons in content/<id>/.
   goal: the minutes of a practice day that a new learner starts with. The week follows from it by one rule for every instrument and level (Day in js/store.js); was: the minutes before the goal could be chosen, kept on devices from that time.
   view "fretboard" draws tablature under the staff; "keyboard" draws a grand staff and keys. */
window.INSTRUMENTS = [
  { id: 'guitar', family: 'guitar', icon: Ic('guitar'), name: { en: 'Guitar', vi: 'Guitar' }, level: { en: 'Beginner', vi: 'Cơ bản' }, sheets: [1, 3], lesson: 10, goal: { min: 30 }, was: 60, sub: { en: 'Classical guitar from the very first note, in 10-minute lessons', vi: 'Guitar cổ điển từ nốt đầu tiên, mỗi bài học 10 phút' }, view: 'fretboard', samples: 'guitar', strings: [40, 45, 50, 55, 59, 64] },
  { id: 'piano-intermediate', family: 'piano', events: true, icon: Ic('piano'), name: { en: 'Piano', vi: 'Piano' }, level: { en: 'Intermediate', vi: 'Trung cấp' }, sheets: [3, 5], goal: { min: 45 }, sub: { en: 'For players who read sheet music, in 45-minute sessions', vi: 'Cho người đã đọc được bản nhạc, mỗi buổi 45 phút' }, view: 'keyboard', samples: 'piano' },
  { id: 'piano', family: 'piano', hidden: true, icon: Ic('piano'), name: { en: 'Piano', vi: 'Piano' }, level: { en: 'Beginner', vi: 'Cơ bản' }, sheets: [1, 2], goal: { min: 10 }, sub: { en: 'Piano from the very first note', vi: 'Piano từ nốt đầu tiên' }, view: 'keyboard', samples: 'piano' }
];
/* The levels of every instrument, in order. A level is open when a course above that is not hidden has it; the others say "Coming soon".
   Set LEVELS.soon to false to show only the open courses, for example in an app store version, where placeholders are not allowed.
   Our own app can also set window.MUSIC_NO_SOON = true before the page loads. */
window.LEVELS = { soon: !window.MUSIC_NO_SOON, list: [{ en: 'Beginner', vi: 'Cơ bản' }, { en: 'Intermediate', vi: 'Trung cấp' }, { en: 'Advanced', vi: 'Nâng cao' }, { en: 'Pre-professional', vi: 'Tiền chuyên nghiệp' }, { en: 'Professional', vi: 'Chuyên nghiệp' }] };
