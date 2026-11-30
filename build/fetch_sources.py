"""Download the two data sources the build needs into build/:
  all-cards.jsonl.gz   Scryfall bulk "all_cards" (every printing, every language)
  cr.txt               Comprehensive Rules, current TXT linked from magic.wizards.com/en/rules

Usage: python3 build/fetch_sources.py [--cards] [--cr]   (no flag = both)
Prints what it fetched; exits non-zero if a requested source can't be fetched.
"""
import json, os, re, sys, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
UA = {'User-Agent': 'Regelbuch-build/1.0 (+https://mtg.slashdev.space)', 'Accept': '*/*'}


def get(url, binary=False):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
    return data if binary else data.decode('utf-8', 'replace')


def download(url, dest):
    req = urllib.request.Request(url, headers=UA)
    tmp = dest + '.part'
    with urllib.request.urlopen(req, timeout=120) as r, open(tmp, 'wb') as f:
        while True:
            chunk = r.read(1 << 20)
            if not chunk: break
            f.write(chunk)
    os.replace(tmp, dest)
    return os.path.getsize(dest)


def fetch_cards():
    bulk = json.loads(get('https://api.scryfall.com/bulk-data'))['data']
    b = next(x for x in bulk if x['type'] == 'all_cards')
    url = b.get('jsonl_download_uri') or b['download_uri']
    size = download(url, os.path.join(HERE, 'all-cards.jsonl.gz'))
    print(f"scryfall all_cards {b['updated_at'][:10]}  {size / 1e6:.0f} MB")
    return b['updated_at'][:10]


def fetch_cr():
    page = get('https://magic.wizards.com/en/rules')
    m = re.search(r'https://media\.wizards\.com/[^"\']+?\.txt', page)
    if not m: raise RuntimeError('no CR .txt link on magic.wizards.com/en/rules')
    url = m.group(0).replace(' ', '%20')
    txt = get(url, binary=True)
    open(os.path.join(HERE, 'cr.txt'), 'wb').write(txt)
    eff = re.search(rb'effective as of ([A-Z][a-z]+ \d+, \d{4})', txt)
    print(f"comprehensive rules {eff.group(1).decode() if eff else '?'}  {urllib.parse.unquote(url.rsplit('/', 1)[1])}")
    return eff.group(1).decode() if eff else ''


if __name__ == '__main__':
    want = set(a.lstrip('-') for a in sys.argv[1:]) or {'cards', 'cr'}
    if 'cr' in want: fetch_cr()
    if 'cards' in want: fetch_cards()
