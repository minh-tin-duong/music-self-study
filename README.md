# Music Self-Study

Free guitar and piano self-study for complete beginners, in English and Vietnamese: https://minh-tin-duong.github.io/music-self-study/

Tự học guitar và piano miễn phí cho người mới bắt đầu, bằng tiếng Anh và tiếng Việt.

Plain HTML, CSS and JavaScript, with no build step. Open it with any static server, for example `python3 -m http.server`.

- `js/instruments.js`: the list of instruments. Adding one (for example violin) starts here.
- `js/music.js`: draws sheet music, tablature, fretboard and keyboard from the exercise events, and plays them.
- `js/practice.js`: the practice panel. `js/app.js`: pages. `js/store.js`: progress. `js/texts.js`: interface words in both languages.
- `content/<instrument>/`: lessons. Refresh them with `python3 tools/import_course.py <course folder> <instrument>`.

## Credits and license

- Guitar and piano note samples: FluidR3 GM soundfont, via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts), CC BY 3.0.
- Piano recordings in `content/piano/audio`: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0, trimmed and retuned to nearby notes.
- Music symbols: [Bravura](https://github.com/steinbergmedia/bravura) by Steinberg, SIL Open Font License 1.1.
- Lesson videos are embedded from their creators' YouTube channels and are not part of this repository.
- Tunes are traditional or in the public domain. App code and lesson text © 2026 Minh Tin Duong.
