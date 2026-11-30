"""Official mana/card symbols from Scryfall's symbology API -> one offline stylesheet.

Outputs (../app/data/):
  symbols.css   .ms0 … .msN with the SVGs inlined as data URIs (works offline, one request)
  symbols.json  {"{W}": 0, "{W/U}": 12, …}  symbol text -> class index

Usage: python3 symbols.py
"""
import json, os, time, urllib.parse, urllib.request

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'data')
UA = {'User-Agent': 'Regelbuch/1.0 (mtg.slashdev.space)', 'Accept': 'application/json'}


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=30) as r:
        return r.read()


syms = json.loads(get('https://api.scryfall.com/symbology'))['data']
idx, css, total = {}, ['.ms{display:inline-block;width:1em;height:1em;vertical-align:-.12em;margin:0 .04em;'
                       'background:no-repeat center/contain;border-radius:50%;box-shadow:-.04em .05em 0 rgba(0,0,0,.45)}',
                       '.ms.nos{box-shadow:none;border-radius:0}'], 0
for i, s in enumerate(syms):
    if not s.get('svg_uri'): continue
    svg = get(s['svg_uri']).decode('utf-8')
    total += len(svg)
    idx[s['symbol']] = i
    for alt in s.get('loose_variant') and [s['loose_variant']] or []:
        idx.setdefault('{' + alt + '}', i)
    round_ = s.get('appears_in_mana_costs') or s['symbol'] in ('{T}', '{Q}')   # energy, PW, chaos … aren't circles
    css.append('.ms%d{background-image:url("data:image/svg+xml,%s")%s}' % (i, urllib.parse.quote(svg, safe=' =:/;,\''), '' if round_ else ';box-shadow:none;border-radius:0'))
    time.sleep(0.06)
open(os.path.join(OUT, 'symbols.css'), 'w').write('\n'.join(css) + '\n')
json.dump(idx, open(os.path.join(OUT, 'symbols.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(idx), 'symbols, svg', round(total / 1024), 'KB, css', round(os.path.getsize(os.path.join(OUT, 'symbols.css')) / 1024), 'KB')
