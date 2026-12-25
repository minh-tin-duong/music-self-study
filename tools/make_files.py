#!/usr/bin/env python3
"""List every file the offline copy needs, with size and fingerprint: python3 tools/make_files.py
Run it last, after the imports and before a commit. js/offline.js reads content/files.json."""
import hashlib, json, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
def group(*pats):
    fs = sorted({f for p in pats for f in root.glob(p) if f.is_file() and f.name not in ('files.json', 'LICENSE')})
    return [[f.relative_to(root).as_posix(), f.stat().st_size, hashlib.sha1(f.read_bytes()).hexdigest()[:8]] for f in fs]
courses = re.findall(r"id: '([\w-]+)', family: '(\w+)'(, hidden: true)?", (root / 'js/instruments.js').read_text(encoding='utf-8'))
out = {'core': group('index.html', 'style.css', 'manifest.webmanifest', 'icon-*.png', 'js/*.js', 'vendor/**/*', 'samples/piano/76.mp3', 'samples/piano/80.mp3', 'samples/piano/83.mp3', 'content/sheets/index.json')}
for cid, fam, hidden in courses:
    if not hidden: out[cid] = group(f'samples/{fam}/*', f'content/{cid}/**/*', f'content/sheets/{fam}-*', f'content/events/{fam}.json')
(root / 'content/files.json').write_text(json.dumps(out, separators=(',', ':')) + '\n', encoding='utf-8')
print({k: f'{len(v)} files, {sum(x[1] for x in v) / 1e6:.0f} MB' for k, v in out.items()})
