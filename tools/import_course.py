#!/usr/bin/env python3
"""Bring finished lessons into the site: python3 tools/import_course.py <course folder> <instrument id>
Copies week files, compresses the audio (needs ffmpeg), rebuilds content/<id>/index.json and refreshes the version in sw.js/index.html."""
import json, pathlib, re, shutil, subprocess, sys, time

root = pathlib.Path(__file__).resolve().parent.parent
src, inst = pathlib.Path(sys.argv[1]), sys.argv[2]
out = root / 'content' / inst
out.mkdir(parents=True, exist_ok=True)

def dump(p, x): p.write_text(json.dumps(x, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')

exs = json.loads((src / 'exercises.json').read_text(encoding='utf-8')) if (src / 'exercises.json').exists() else []
if isinstance(exs, dict): exs = [dict(e, id=k) for k, e in exs.get('exercises', exs).items()]
exs = [e for e in exs if not e.get('levelCheck')]                      # those belong to the level check
ids, problems = {e['id'] for e in exs}, []
for e in exs:
    for ev in e['events']:
        if int(ev['startBeat'] // e['beatsPerBar']) >= e['bars']: problems.append(f"{e['id']}: note after the last bar")

audio = {e['audio'] for e in exs if e.get('audio')}
weeks = {}
for f in sorted((src / 'content').glob('week-*.json')):
    w = json.loads(f.read_text(encoding='utf-8'))
    def walk(x, where):
        if isinstance(x, dict):
            if 'en' in x and not (x.get('en') and x.get('vi')): problems.append(f'{f.name}: missing a language at {where}')
            for k, v in x.items(): walk(v, f'{where}/{k}')
        elif isinstance(x, list):
            for i, v in enumerate(x): walk(v, f'{where}/{i}')
    walk(w, '')
    for s in w['sessions']:
        for i in s.get('exercises', []) + [t['exercise'] for t in s['steps'] if t.get('exercise')]:
            if i not in ids: problems.append(f'{f.name}: unknown exercise {i}')
        audio |= {t['audio'] for t in s['steps'] if t.get('audio')}
    dump(out / f.name, w)
    weeks[w['week']] = {'week': w['week'], 'phase': w['phase'], 'title': w['title'], 'goal': w['goal'], 'ready': True,
                        'sessions': [{'title': s['title'], 'minutes': s['minutes'], 'exercises': s.get('exercises', []), 'blocks': len(s['steps'])} for s in w['sessions']]}
outline = src / 'outline.json'
if outline.exists():
    o = json.loads(outline.read_text(encoding='utf-8'))
    phases = {p.get('n'): p for p in o.get('phases', []) if isinstance(p, dict)} if isinstance(o, dict) else {}
    for w in (o['weeks'] if isinstance(o, dict) else o):
        ph = w.get('phase')
        if not isinstance(ph, dict): ph = phases.get(ph, {'n': ph})
        weeks.setdefault(w['week'], {'week': w['week'], 'phase': ph, 'title': w['title'], 'goal': w.get('goal'), 'ready': False, 'sessions': []})

# the plan page: the outline's blocks, or the longer path in stages if the course has one
if (src / 'long-term-plan.json').exists(): dump(out / 'plan.json', json.loads((src / 'long-term-plan.json').read_text(encoding='utf-8')))
elif outline.exists() and isinstance(o, dict) and o.get('blocks'): dump(out / 'plan.json', {'title': o['title'], 'expect': o['expect'], 'blocks': o['blocks'], 'weeks': [w['week'] for w in o['weeks']]})

for a in sorted(audio):
    s, d = src / a, out / a
    if not s.exists(): problems.append(f'missing audio {a}'); continue
    if d.exists() and d.stat().st_mtime >= s.stat().st_mtime: continue
    d.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(s), '-ac', '1', '-b:a', '56k', '-map_metadata', '-1', str(d)], check=True)

for e in exs:                                                           # full engravings: the notes are read from the MusicXML
    if not e.get('musicxml'): continue
    d = out / e['musicxml']; d.parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(src / e['musicxml'], d); del e['events']
dump(out / 'exercises.json', exs)
credits = o.get('credits') if outline.exists() and isinstance(o, dict) else None
def printed(e):                                                         # the bars as numbered on the sheet: a first ending is counted too
    b = e.get('libraryBars'); b = [b['from'], b['to']] if isinstance(b, dict) else b; return int(b[1]) - int(b[0]) + 1 if b and b[0] != '0' and 'elise' not in e['id'] else e['bars']
dump(out / 'index.json', {'credits': credits or [], 'weeks': [weeks[k] for k in sorted(weeks)], 'pieces': [{'id': e['id'], 'week': e['week'], 'title': e['title'], 'bars': printed(e), 'bpm': e['bpm'], 'kind': e.get('kind', 'piece')} for e in exs]})

v = time.strftime('%Y%m%d%H%M%S')
for name in ('index.html', 'sw.js'):
    p = root / name
    if p.exists(): p.write_text(re.sub(r'v=\d+|study-\d+', lambda m: ('v=' if m[0][0] == 'v' else 'study-') + v, p.read_text(encoding='utf-8')), encoding='utf-8')
print(f'{inst}: {sum(w["ready"] for w in weeks.values())} weeks ready, {len(exs)} exercises, {len(audio)} audio files')
if problems: print('PROBLEMS\n' + '\n'.join(problems)); sys.exit(1)
