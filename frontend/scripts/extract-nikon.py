"""Regenerate the lens spec table from Nikon's public catalogue and specification pages.
Supply a directory with z.html and pages/<product-slug>.html or use --fetch.
HTML is read solely for product names, URLs and numeric range facts. No media is copied.
"""
import argparse
from pathlib import Path
import json
import re
import time
from urllib.request import urlopen

ORIGIN = 'https://imaging.nikon.com/imaging/lineup/lens/z-mount/'
parser = argparse.ArgumentParser()
group = parser.add_mutually_exclusive_group(required=True)
group.add_argument('--fetch', action='store_true')
group.add_argument('--cache', type=Path)
args = parser.parse_args()

def source(slug=''):
    if args.fetch:
        time.sleep(1)
        with urlopen(ORIGIN + (slug + '/' if slug else ''), timeout=30) as response:
            return response.read().decode('utf8')
    return (args.cache / (f'pages/{slug}.html' if slug else 'z.html')).read_text()

def clean(fragment):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]*>', ' ', fragment)).strip()

def pair(value):
    vals = [float(s) for s in value.split('-')]
    return [int(v) if v.is_integer() else v for v in (vals[0], vals[-1])]

def collect():
    found = re.findall(
        r'<a href="/imaging/lineup/lens/z-mount/(z_[^"]+)/"[^>]*>\s*<h4[^>]*><span>NIKKOR Z (.*?)</span>',
        source())
    assert len(found) == 50, 'Nikon catalogue changed, review before replacing the table.'
    for slug, model in found:
        fields = {clean(k).lower(): clean(v) for k,v in re.findall(
            r'<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>', source(slug), re.S)}
        focal = re.findall(r'([\d-]+) mm', fields['focal length'])
        wide = re.findall(r'f/([\d.-]+)', fields['maximum aperture'])
        narrow = re.findall(r'f/([\d.-]+)', fields['minimum aperture'])
        assert len(focal) == len(wide) == len(narrow) == (2 if ' TC ' in model else 1)
        assert f'{focal[0]}mm f/{wide[0]}' in model, model
        key = ('dx-' if model.startswith('DX ') else '') + focal[0] + '-' + wide[0].split('-')[0].replace('.', '')
        if ' (SE)' in model: key += '-se'
        if model.endswith(' II'): key += '-ii'
        for i, (mm, a, b) in enumerate(zip(focal, wide, narrow)):
            suffix = f' · 内置 1.4× 开启 · {mm}mm f/{a}' if i else ''
            yield [key + ('-tc' if i else ''), model + suffix, slug, *pair(mm), *pair(a), *pair(b), bool(i)]

rows = list(collect())
assert len({row[0] for row in rows}) == len(rows) == 53
header = f'''// Numeric specifications verified on 2026-12-23 · {ORIGIN}
// id, model, product page, focal endpoints, wide open f-numbers, stopped down f-numbers, built-in converter enabled
export default [
'''
Path('src/nikon-z.js').write_text(header + ',\n'.join('  ' + json.dumps(row, ensure_ascii=False) for row in rows) + '\n]\n')
print('Verified 50 Nikon Z models and 3 built-in TC modes')
