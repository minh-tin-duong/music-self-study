#!/usr/bin/env python3
"""List every file the offline copy needs, with size and fingerprint: python3 tools/make_files.py
Run it last, after the imports and before a commit. js/offline.js reads content/files.json."""
import hashlib, json, pathlib, re

root = pathlib.Path(__file__).resolve().parent.parent
def group(*pats):
    fs = sorted({f for p in pats for f in root.glob(p) if f.is_file() and f.name not in ('files.json', 'LICENSE')})
    return [[f.relative_to(root).as_posix(), f.stat().st_size, hashlib.sha1(f.read_bytes()).hexdigest()[:8]] for f in fs]
# the release number in sw.js follows the ?v= of index.html, so that every publish retires old tabs
v = re.search(r'app\.js\?v=(\d+)', (root / 'index.html').read_text(encoding='utf-8')).group(1); sw = root / 'sw.js'
sw.write_text(re.sub(r"RELEASE = '\w*'", f"RELEASE = '{v}'", sw.read_text(encoding='utf-8')), encoding='utf-8')
miss = [x for x in re.findall(r'src="(js/[\w-]+\.js)\?v=', (root / 'index.html').read_text(encoding='utf-8')) if f"'{x}'" not in sw.read_text(encoding='utf-8')]
if miss: raise SystemExit(f'not in CORE of sw.js, so the app would not start offline: {miss}')
courses = re.findall(r"id: '([\w-]+)', family: '(\w+)'(, hidden: true)?", (root / 'js/instruments.js').read_text(encoding='utf-8'))
# the week in which a lesson video is first shown, for videos that later weeks show again: there the app folds them into one line
first = {}
for cid, fam, hidden in courses:
    seen, later = {}, {}
    for f in sorted((root / f'content/{cid}').glob('week-*.json')):
        d = json.loads(f.read_text(encoding='utf-8'))
        for s in d['sessions']:
            for x in s['steps']:
                for y in x.get('videos') or []:
                    k = f"{y.get('youtube') or y.get('url')}@{y.get('start') or 0}"
                    if seen.setdefault(k, d['week']) < d['week']: later[k] = seen[k]
    first[cid] = later
(root / 'content/videos.json').write_text(json.dumps(first, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
out = {'core': group('index.html', 'style.css', 'manifest.webmanifest', 'icon-*.png', 'js/*.js', 'vendor/**/*', 'samples/piano/76.mp3', 'samples/piano/80.mp3', 'samples/piano/83.mp3', 'content/sheets/index.json', 'content/videos.json', 'content/lang/*/sheets.json')}
for cid, fam, hidden in courses:
    if not hidden: out[cid] = group(f'samples/{fam}/*', f'content/{cid}/**/*', f'content/sheets/{fam}-*', f'content/events/{fam}.json', f'content/lang/*/{cid}.json', *(['content/lang/*/events.json'] if (root / f'content/events/{fam}.json').exists() else []))
(root / 'content/files.json').write_text(json.dumps(out, separators=(',', ':')) + '\n', encoding='utf-8')
print({k: f'{len(v)} files, {sum(x[1] for x in v) / 1e6:.0f} MB' for k, v in out.items()})
