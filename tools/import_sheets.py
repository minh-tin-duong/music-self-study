#!/usr/bin/env python3
"""Bring the free sheet library into the site: python3 tools/import_sheets.py <library folder>
Copies the MusicXML files and their index, with credits and licences, to content/sheets/."""
import json, pathlib, shutil, sys

root = pathlib.Path(__file__).resolve().parent.parent
src, out = pathlib.Path(sys.argv[1]), root / 'content' / 'sheets'
if out.exists(): shutil.rmtree(out)
out.mkdir(parents=True)
index = json.loads((src / 'index.json').read_text(encoding='utf-8'))
for x in index:
    name = f"{x['id']}.musicxml"
    shutil.copyfile(src / x['file'], out / name)
    x['file'] = name
    if x['license'].startswith('CC-BY') and not (x['credit'].get('en') and x['licenseUrl']): sys.exit(f"{x['id']}: licence needs a credit and a link")
(out / 'index.json').write_text(json.dumps(index, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
print(len(index), 'sheets')
