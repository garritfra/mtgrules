"""SEO index for the Cloudflare Worker (worker/index.js): titles and descriptions per page, nothing else.
The Worker reads these to put a real <title>, description, canonical link and a short static summary
into the HTML of /kw/ward, /rule/702.21a, /card/sol-ring … – the app itself is unchanged.

Only official text is used (Comprehensive Rules, printed reminder text, Scryfall card data), shortened
to search-snippet length. Derived entirely from app/data/*.json, so it is rebuilt with every data refresh.

Output:  app/data/seo/pages.json   keywords, ability words, glossary, chapters, topics, rule headings
         app/data/seo/rules.json   first ~200 characters of every rule (for /rule/<n>)
         app/data/seo/cards-<x>.json  slug -> [name, type line, mana cost, own keywords], sharded by first character
Usage:   python3 build/build_seo.py
"""
import json, os, re, unicodedata, collections

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app')
DATA = os.path.join(ROOT, 'data')
OUT = os.path.join(DATA, 'seo')


def slug(n):      # same as build_data.py / app/src/lib/search.js slug()
    n = unicodedata.normalize('NFKD', n.lower().replace('æ', 'ae'))
    n = ''.join(ch for ch in n if not unicodedata.combining(ch))
    n = re.sub(r"['’`´]", '', n)
    return re.sub(r'[^a-z0-9]+', '-', n).strip('-')


def clip(s, n=200):
    s = re.sub(r'\s+', ' ', s or '').strip()
    if len(s) <= n: return s
    cut = s[:n].rsplit(' ', 1)[0]
    return cut.rstrip(',;:') + ' …'


def shard(sl):
    c = sl[:1]
    return c if 'a' <= c <= 'z' else '0'


R = json.load(open(os.path.join(DATA, 'rules.json')))
REM = json.load(open(os.path.join(DATA, 'reminders.json')))
CARDS = json.load(open(os.path.join(DATA, 'cards.json')))
CONC = json.load(open(os.path.join(DATA, 'concepts.json')))
os.makedirs(OUT, exist_ok=True)

# ability words, exactly as app/src/data.js awFromRules() derives them
m = re.search(r'The ability words are (.+?)\.', R['rules'].get('207.2c', ''))
aw = set(w.strip().lower().replace('’', "'") for w in re.split(r', and |, | and ', m.group(1))) if m else set()
ability_words = [k for k in CARDS['kw'] if k not in R['keywords'] and k.lower().replace('’', "'") in aw]


def reminder(k, lang):
    x = (REM.get(k) or {}).get(lang) or {}
    return x.get('name'), clip(x.get('text'), 220) if x.get('text') else None


kw = {}
for k, v in R['keywords'].items():
    de_name, _ = reminder(k, 'de')
    _, en_text = reminder(k, 'en')
    sec = v['sec']
    first = next((n for n in R['order'] if n.startswith(sec + 'a')), sec)
    kw[slug(k)] = [k, sec, v['kind'], en_text or clip(R['rules'].get(first, ''), 220), de_name]
for k in ability_words:
    de_name, _ = reminder(k, 'de')
    _, en_text = reminder(k, 'en')
    kw.setdefault(slug(k), [k, '207.2c', 'aw', en_text, de_name])

pages = {
    'effective': R['effective'],
    'kw': kw,
    'gl': {slug(g): [g, clip(t.split('\n')[0], 220)] for g, t in R['glossary'].items()},
    'sections': R['sections'],
    'titles': {n: t for n, t in R['titles'].items()},
    'chapters': {n: R['rules'][n] for n in R['order'] if re.fullmatch(r'\d{3}', n)},
    'topics': {c['id']: [c['name']['en'], c['name'].get('de'), c['rules'][:4]] for c in CONC['concepts']},
}
# card-of-the-day pool, exactly as app/src/lib/cotd.js inCotdPool() builds it, so the Worker can put today's card into the home page
suffixed_ = {int(i): s for i, s in CARDS['slugs'].items()}
COTD = [suffixed_.get(i) or slug(c[0]) for i, c in enumerate(CARDS['cards'])
                 if not (len(c) > 5 and c[5]) and not re.search(r'\bLand\b|Token|Basic', c[1]) and len(c[3]) >= 1 and len((CARDS['cx'][i] if i < len(CARDS['cx']) else None) or []) >= 4]
json.dump(COTD, open(os.path.join(OUT, 'cotd.json'), 'w'), separators=(',', ':'))
# full rule text of every keyword section: the Worker puts it into /kw/<slug> pages (search engines, and the page
# shows its main content before the app has loaded the rulebook)
def section(sec):
    return [[n, R['rules'][n]] for n in R['order'] if n == sec or re.fullmatch(re.escape(sec) + r'[a-z]', n)]
json.dump({slug(k): section(v['sec']) for k, v in R['keywords'].items()}, open(os.path.join(OUT, 'kwrules.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
# most common keyword abilities (home page chips) – same as the app's home page, so home needs no card index
cnt = collections.Counter(CARDS['kw'][x] for c in CARDS['cards'] for x in c[3])
json.dump([k for k, _ in cnt.most_common() if k in R['keywords'] and R['keywords'][k]['kind'] == 'ability'][:24],
          open(os.path.join(DATA, 'popular.json'), 'w'), separators=(',', ':'))
json.dump(pages, open(os.path.join(OUT, 'pages.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump({n: clip(R['rules'][n], 200) for n in R['order']}, open(os.path.join(OUT, 'rules.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

# cards: slug -> [name, type, mana]; the plain slug of a collision group points at the regular card, like the app
shards = collections.defaultdict(dict)
suffixed = {int(i): s for i, s in CARDS['slugs'].items()}
for i, c in enumerate(CARDS['cards']):
    sl = suffixed.get(i) or slug(c[0])
    shards[shard(sl)].setdefault(sl, [c[0], c[1], c[2], [CARDS['kw'][x] for x in c[3]]])
for i, c in enumerate(CARDS['cards']):
    b = slug(c[0])
    shards[shard(b)].setdefault(b, [c[0], c[1], c[2], [CARDS['kw'][x] for x in c[3]]])
for old in os.listdir(OUT):
    if old.startswith('cards-'): os.remove(os.path.join(OUT, old))
for k, v in shards.items():
    json.dump(v, open(os.path.join(OUT, f'cards-{k}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

sz = lambda f: os.path.getsize(os.path.join(OUT, f)) // 1024
print('seo: %d keywords/ability words, %d glossary terms, %d topics, %d card slugs in %d shards (pages %d KB, rules %d KB, largest shard %d KB)' % (
    len(kw), len(pages['gl']), len(pages['topics']), sum(len(v) for v in shards.values()), len(shards),
    sz('pages.json'), sz('rules.json'), max(sz(f'cards-{k}.json') for k in shards)))
