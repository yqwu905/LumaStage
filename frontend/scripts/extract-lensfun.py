"""Convert the verified Nikon Z subset of the Lensfun database to JS.

No code from liblensfun is linked. The separate calibration dataset, including
the extract generated here, is licensed under CC BY-SA 3.0 Unported.
Run from the project root with Python 3.9+ and either downloaded XML or --fetch.
"""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen
from xml.etree import ElementTree as ET

REV = 'cc099fe1ccb7a7280eaae70315dd7f11e3cee00b'
BASE = f'https://raw.githubusercontent.com/lensfun/lensfun/{REV}/data/'
SHA = 'c8361885b002681e3cee4cf91d47938033f11f5a4d5ff0ef60d062a71cd1a03b'
parser = argparse.ArgumentParser()
group = parser.add_mutually_exclusive_group(required=True)
group.add_argument('--fetch', action='store_true')
group.add_argument('--xml', type=Path)
args = parser.parse_args()
raw = urlopen(BASE + 'db/mil-nikon.xml', timeout=30).read() if args.fetch else args.xml.read_bytes()
if hashlib.sha256(raw).hexdigest() != SHA:
    raise SystemExit('Source XML differs from the verified snapshot, review changes manually.')
db = ET.fromstring(raw)
assert db.attrib['version'] == '2'
out = {}
for el in db.findall('lens'):
    if 'Nikon Z' not in {m.text for m in el.findall('mount')}:
        continue
    assert el.findtext('maker').lower() == 'nikon'
    assert el.find('center') is None and el.find('aspect-ratio') is None
    assert len(el.findall('calibration')) == 1 and not el.find('calibration').attrib
    name = el.findtext('model')
    assert name not in out
    cal = []
    for row in el.findall('calibration/distortion'):
        assert row.get('model') == 'ptlens' and 'real-focal' not in row.attrib
        cal.append([float(row.get(k)) for k in ['focal', 'a', 'b', 'c']])
    out[name] = {'crop': float(el.findtext('cropfactor')), 'cal': sorted(cal)}
assert len(out) == 37 and sum(len(o['cal']) for o in out.values()) == 131
attribution = (
    'Lensfun, data/db/mil-nikon.xml. © Lensfun database contributors. '
    'Subset and reformatting by LumaStage, 2026-12-23.\n'
    'Changes: Nikon Z mount only, retained focal length, PTLens radial coefficients '
    '(a,b,c) and crop factor, sorted by focal length. No endorsement implied.\n'
    f'Source: {BASE}db/mil-nikon.xml\nSHA-256: {SHA}\n'
    'Original and adapted calibration data licensed CC BY-SA 3.0 Unported.\n'
    'https://creativecommons.org/licenses/by-sa/3.0/\n'
    'Terms distributed alongside in Lensfun-COPYING.CC_BY-SA_3.0.txt.\n'
)
payload = json.dumps(out, ensure_ascii=False, indent=None, sort_keys=True).replace('}, "Nikkor', '},\n"Nikkor')
Path('src/lensfun-data.js').write_text('/*\n' + attribution + '*/\nexport default ' + payload + '\n')
licenses = Path('public/licenses')
licenses.mkdir(exist_ok=True, parents=True)
(licenses / 'Lensfun-credits.txt').write_text(attribution)
(licenses / 'Lensfun-Nikon-Z.json').write_text(payload + '\n')
print(f'{len(out)} exact Nikon Z profiles, {sum(len(o["cal"]) for o in out.values())} samples')
