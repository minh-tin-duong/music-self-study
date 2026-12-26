# Music Self-Study

Free guitar (beginner) and piano (intermediate) self-study, in English, Simplified Chinese, Spanish and Vietnamese: https://minh-tin-duong.github.io/music-self-study/

Tự học guitar và piano miễn phí (guitar cơ bản, piano trung cấp), bằng tiếng Anh, tiếng Trung, tiếng Tây Ban Nha và tiếng Việt.

免费自学吉他（初级）和钢琴（中级），提供英语、简体中文、西班牙语和越南语。

Guitarra (principiante) y piano (intermedio) gratis y por tu cuenta, en inglés, chino, español y vietnamita.

Plain HTML, CSS and JavaScript, with no build step. Open it with any static server, for example `python3 -m http.server`.

- `js/instruments.js`: the list of instruments. Adding one (for example violin) starts here.
- `js/music.js`: draws sheet music, tablature, fretboard and keyboard from the exercise events, and plays them.
- `js/practice.js`: the practice panel. `js/grade.js`: grades a recording. `js/xmlscore.js`: full pieces from MusicXML. `js/app.js`: pages. `js/daily.js`: today's plan, the weekly goal, practice clock, calendar. `js/family.js`: learners, settings, family progress. `js/store.js`: progress. `js/sync.js`: optional sync through the user's own private GitHub repository (no key is stored in this repository). `js/texts.js`: interface words in English and Vietnamese. `js/lang-zh.js`, `js/lang-es.js` and `content/lang/`: Chinese and Spanish, with the English text as the key; `node tools/check_lang.js` lists what is not translated yet.
- `js/coach.js`: what to fix and the next step. `js/plan.js`: long-term plan. `js/events.js`: exams and competitions (`content/events/`). `js/game.js`: stars, levels, weekly boss piece.
- `js/mic.js`: microphone panel. `js/midi.js`: digital piano by cable, connection guide. `js/ble.js`: piano over Bluetooth MIDI. `js/real.js`: saves what is played on a connected piano and finds which piece it was; `content/sheets/piano-notes.json` for it comes from `tools/make_notes.js` (run after importing sheets). `js/own.js`: own sheets, kept on the device. `js/offline.js`: offline copy.
- To publish: refresh `?v=` in `index.html`, run `python3 tools/make_files.py` last, commit, push.
- `content/<instrument>/`: lessons. Refresh them with `python3 tools/import_course.py <course folder> <instrument>`.

## Credits and license

- Guitar and piano note samples: FluidR3 GM soundfont, via [midi-js-soundfonts](https://github.com/gleitz/midi-js-soundfonts), CC BY 3.0.
- Piano recordings in `content/piano/audio`: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0, trimmed and retuned to nearby notes.
- Music symbols: [Bravura](https://github.com/steinbergmedia/bravura) by Steinberg, SIL Open Font License 1.1.
- Listening model for grades: [Basic Pitch](https://github.com/spotify/basic-pitch-ts) by Spotify, Apache 2.0, running on [TensorFlow.js](https://github.com/tensorflow/tfjs), Apache 2.0. It runs in the browser; recordings are never uploaded.
- Full pieces are engraved by [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay), BSD 3-Clause. PDF files are shown with [PDF.js](https://github.com/mozilla/pdf.js), Apache 2.0. QR codes: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator), MIT.
- Lesson videos are embedded from their creators' YouTube channels and are not part of this repository.
- Full pieces in `content/sheets/`: each has its own credit and licence in `content/sheets/index.json`, also shown under the piece in the app. Refresh them with `python3 tools/import_sheets.py <library folder>`. Passages in `content/piano-intermediate/` keep the licence of their edition.
- Tunes are traditional or in the public domain. App code and lesson text © 2026 Minh Tin Duong.
