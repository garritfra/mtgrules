# -*- coding: utf-8 -*-
"""One streaming pass over Scryfall's all_cards bulk file -> static data for the app.

Outputs (../app/data/):
  cards.json      offline card index: every Oracle card with names in all languages, type, mana, keywords
  reminders.json  official reminder text + keyword names per language, harvested from printed cards

Usage: python3 build_data.py all-cards.jsonl.gz
"""
import unicodedata, gzip, json, re, sys, collections, os

SRC = sys.argv[1] if len(sys.argv) > 1 else 'all-cards.jsonl.gz'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app', 'data')
os.makedirs(OUT, exist_ok=True)
R = json.load(open(os.path.join(OUT, 'rules.json')))
KW = {k.lower(): k for k in R['keywords']}
LANGS = ['de', 'fr', 'it', 'es', 'pt', 'ja', 'ko', 'ru', 'zhs', 'zht']
SKIP_LAYOUT = {'token', 'double_faced_token', 'emblem', 'art_series', 'vanguard', 'scheme', 'planar'}
SKIP_SET = {'memorabilia', 'token', 'minigame'}


def cr_name(k):
    lc = k.lower()
    if lc in KW: return KW[lc]
    if lc.endswith('walk') and 'landwalk' in KW: return 'Landwalk'
    if lc.endswith('cycling') and 'cycling' in KW: return 'Cycling'
    if lc.split(' ')[0] in KW: return KW[lc.split(' ')[0]]
    best = max((x for x in KW if lc.endswith(x) and len(lc) > len(x)), key=len, default=None)
    return KW[best] if best else None


OPEN, CLOSE = '(（', ')）'
SEG = re.compile(r'[(（]([^()（）]{4,400})[)）]')


def text_of(c, field):
    faces = c.get('card_faces')
    if faces:
        return '\n'.join(f.get(field) or '' for f in faces)
    return c.get(field) or ''


def segments(text):
    """Reminder parentheses with context: (prefix-or-sentence, reminder, whole_line)."""
    out = []
    for line in text.split('\n'):
        line = line.strip()
        ms = list(SEG.finditer(line))
        for m in ms:
            before = line[:m.start()].rstrip()
            core = before.rstrip('.。 ')
            sent = re.split(r'(?<=[.!?:。：])\s*', core)[-1] if core else ''
            whole = (len(ms) == 1 and m.end() >= len(line) - 1 and 0 < len(core) <= 45
                     and not re.search(r'[,.:;、。，：]', core))
            before = core
            out.append((before if whole else sent, m.group(1).strip(), whole))
    return out


def seg_kw(pre, whole, kws):
    lp = pre.lower()
    if whole:
        hits = [k for k in kws if lp == k.lower() or lp.startswith(k.lower() + ' ') or lp.startswith(k.lower() + '—')]
        if hits: return max(hits, key=len)
    acts = [k for k in kws if cr_name(k) and R['keywords'][cr_name(k)]['kind'] == 'action'
            and re.search(r'\b' + re.escape(k.lower()) + r'(s|d|ed|es|ing)?\b', lp)]
    return acts[0] if len(acts) == 1 else None


def kw_name(pre):
    s = re.sub(r'[{｛][^}｝]*[}｝]', '', pre)
    s = re.split(r'\s[—–-]\s|—|―|－', s)[0]
    s = re.sub(r'[\s　]*(\d+|X|Ｘ|[０-９]+)\b.*$', '', s)
    s = re.sub(r'[\s　]*[0-9０-９X]+$', '', s)
    return s.strip(' ,　').rstrip('.。')


NO_MENTION = {'Activate', 'Cast', 'Play', 'Counter', 'Create', 'Reveal', 'Attach', 'Tap and Untap', 'Double', 'Triple', 'Exchange',
              'Vote', 'Search', 'Shuffle', 'Discard', 'Transform', 'Convert', 'Heal', 'Recruit', 'Support', 'Learn', 'Abandon',
              'Clash', 'Harness', 'Forage', 'Blight', 'Endure', 'Assemble', 'Behold'}
MENTION_RX = [(k, re.compile(r'\b' + re.escape(k.lower()) + (r'(s|d|ed|es)?' if v['kind'] == 'action' else '') + r'\b'))
              for k, v in R['keywords'].items() if k not in NO_MENTION]


def mentions(oracle, own):
    """CR keywords named in the Oracle text that the card doesn't have itself (granted / referenced)."""
    lc = re.sub(r'\([^)]*\)', ' ', oracle or '').lower()
    have = {k.lower() for k in own}
    out = [k for k, rx in MENTION_RX if k.lower() not in have and rx.search(lc)]
    return [k for k in out if not any(o != k and k.lower() in o.lower() for o in out)]


# ---- rules concepts (app/data/concepts.json): same regexes as app/concepts.js ----
CONC = json.load(open(os.path.join(OUT, 'concepts.json'), encoding='utf-8'))['concepts']
CRX = [{k: re.compile(c[k]) for k in ('o', 't', 'c') if c.get(k)} for c in CONC]


def concepts_of(oracle, type_line, mana):
    o = re.sub(r'\([^)]*\)', ' ', oracle or '').lower()
    f = {'o': o, 't': (type_line or '').lower(), 'c': (mana or '').lower()}
    return [i for i, rx in enumerate(CRX) if any(r.search(f[k]) for k, r in rx.items())]


# ---- pass ----
cards = {}            # oracle_id -> entry
first = {}
names = collections.defaultdict(lambda: collections.defaultdict(collections.Counter))  # oid -> lang -> Counter(name)
rem = {}              # cr -> lang -> {...}
seen_en = set()
paper = set()         # oracle ids with at least one paper printing (the rest are digital-only, e.g. Alchemy)
n = 0
with gzip.open(SRC, 'rt', encoding='utf-8') as f:
    for line in f:
        line = line.strip().rstrip(',')
        if not line.startswith('{'): continue
        c = json.loads(line); n += 1
        if c.get('layout') in SKIP_LAYOUT or c.get('set_type') in SKIP_SET: continue
        oid = c.get('oracle_id') or (c.get('card_faces') or [{}])[0].get('oracle_id')
        if not oid: continue
        lang = c.get('lang')
        if 'paper' in (c.get('games') or []): paper.add(oid)
        kws = c.get('keywords') or []
        date = c.get('released_at', '')
        if lang == 'en':
            fp = first.get(oid)   # first printing: stable suffix for ambiguous link slugs
            if fp is None or (date, c.get('set', ''), c.get('collector_number', '')) < fp: first[oid] = (date, c.get('set', ''), c.get('collector_number', ''))
            e = cards.get(oid)
            if e is None or (date > e['_d'] and c.get('set_type') not in ('funny',)):
                faces = c.get('card_faces') or [c]
                own = [cr_name(k) or k for k in kws]
                cards[oid] = {'_d': date, 'n': c['name'], 't': c.get('type_line') or faces[0].get('type_line', ''),
                              'm': c.get('mana_cost') if c.get('mana_cost') is not None else faces[0].get('mana_cost', ''),
                              'k': own, 'g': mentions(text_of(c, 'oracle_text'), own),
                              'x': concepts_of(text_of(c, 'oracle_text'), c.get('type_line') or ' // '.join(fc.get('type_line', '') for fc in faces),
                                               c.get('mana_cost') if c.get('mana_cost') is not None else ' // '.join(fc.get('mana_cost', '') for fc in faces)),
                              'f': 1 if c.get('set_type') == 'funny' else 0, 'r': c.get('edhrec_rank')}
        elif lang in LANGS:
            pn = ' // '.join(fc.get('printed_name') or fc.get('name') for fc in c['card_faces']) if c.get('card_faces') and all(fc.get('printed_name') for fc in c['card_faces']) else c.get('printed_name')
            if pn: names[oid][lang][pn] += 1
        if not kws or c.get('set_type') == 'funny': continue
        if lang in LANGS:
            ol, pl = text_of(c, 'oracle_text').split('\n'), text_of(c, 'printed_text').split('\n')
            if len(ol) == len(pl):
                kl = {k.lower(): k for k in kws}
                for a, b in zip(ol, pl):
                    parts = [x.strip() for x in re.split(r',\s*', a.strip())]
                    if not parts or not all(x.lower() in kl for x in parts): continue
                    pparts = [x.strip().rstrip('.。') for x in re.split(r'[,、，]\s*', b.strip())]
                    if len(pparts) != len(parts): continue
                    for x, y in zip(parts, pparts):
                        cr = cr_name(kl[x.lower()])
                        if cr and y and len(y) < 40:
                            d = rem.setdefault(cr, {}).setdefault(lang, {'n': 0, 'names': collections.Counter(), 'rank': (False, False, '')})
                            d['names'][y[0].upper() + y[1:] if lang not in ('ja', 'zhs', 'zht', 'ko') else y] += 1
        osegs = segments(text_of(c, 'oracle_text'))
        if not osegs: continue
        card = c.get('printed_name') or c.get('name')
        if lang == 'en':
            if oid in seen_en: continue
            seen_en.add(oid)
            pairs = [(s, s) for s in osegs]
        elif lang in LANGS:
            psegs = segments(text_of(c, 'printed_text'))
            if len(psegs) != len(osegs): continue
            pairs = list(zip(osegs, psegs))
        else:
            continue
        for (epre, _, ewhole), (ppre, prem, pwhole) in pairs:
            k = seg_kw(epre, ewhole, kws); cr = cr_name(k) if k else None
            if not cr: continue
            d = rem.setdefault(cr, {}).setdefault(lang, {'n': 0, 'names': collections.Counter(), 'rank': (False, False, '')})
            d['n'] += 1
            whole = ewhole and pwhole
            if whole and lang != 'en' and kw_name(epre).lower() == k.lower(): d['names'][kw_name(ppre)] += 1
            rank = (k.lower() == cr.lower(), whole, date)
            if rank >= d['rank']:
                o, cl = ('（', '）') if lang in ('ja', 'zhs', 'zht') and '（' in text_of(c, 'printed_text') else ('(', ')')
                d.update(text=(f'{ppre} {o}{prem}{cl}' if whole else f'{o}{prem}{cl}'), card=card, set=c.get('set'), date=date, rank=rank)

# ---- cards.json ----
kw_list = sorted({k for e in cards.values() for k in e['k'] + e['g']})
kw_idx = {k: i for i, k in enumerate(kw_list)}
rows, per_lang, digital = [], {l: [] for l in LANGS}, []
for oid, e in sorted(cards.items(), key=lambda kv: kv[1]['n']):
    if oid not in paper: digital.append(len(rows))
    for lang in LANGS:
        cnt = names.get(oid, {}).get(lang)
        nm = cnt.most_common(1)[0][0] if cnt else None
        per_lang[lang].append(nm if nm and nm != e['n'] else 0)
    rows.append([e['n'], e['t'], e['m'] or '', [kw_idx[k] for k in e['k']], [kw_idx[k] for k in e['g']]] + ([1] if e['f'] else []))
# ---- link slugs: 'Lava Axe' -> lava-axe; collisions (mostly Un-cards) get -<set>-<number> of the first printing ----
def slug(n):
    n = unicodedata.normalize('NFKD', n.lower().replace('æ', 'ae'))
    n = ''.join(ch for ch in n if not unicodedata.combining(ch))
    n = re.sub(r"['’`´]", '', n)
    return re.sub(r'[^a-z0-9]+', '-', n).strip('-')
order = [oid for oid, e in sorted(cards.items(), key=lambda kv: kv[1]['n'])]
groups = collections.defaultdict(list)
for i, oid in enumerate(order): groups[slug(cards[oid]['n'])].append(i)
slug_x = {}
for base, idxs in groups.items():
    if len(idxs) == 1 and base: continue
    serious = [i for i in idxs if not cards[order[i]]['f']]
    # the real card keeps the plain slug: oldest non-joke printing (playtest reprints like 'Glimpse, the Unthinkable' come later)
    keep = min(serious, key=lambda i: first[order[i]]) if serious and base else None
    for i in idxs:
        if i == keep: continue
        _, st, cn = first[order[i]]
        slug_x[i] = '-'.join(x for x in (base, st, slug(cn)) if x)
assert len(set(slug_x.values())) == len(slug_x), 'duplicate suffixed slugs'
cx = [cards[oid]['x'] for oid in order]
# search ranking: EDHREC popularity as one base-36 digit per card (8·log10(rank): '0' = most played … 'z' = unranked),
# a tie-breaker between equally good name matches
import math
def pop_tier(r): return '0123456789abcdefghijklmnopqrstuvwxyz'[min(35, int(8 * math.log10(r)))] if r else 'z'
pop = ''.join(pop_tier(cards[oid].get('r')) for oid in order)
json.dump({'langs': LANGS, 'kw': kw_list, 'cards': rows, 'slugs': slug_x, 'cx': cx, 'digital': digital, 'pop': pop}, open(os.path.join(OUT, 'cards.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
for lang in LANGS:   # names per language, aligned with cards.json (0 = same as English / not printed)
    json.dump(per_lang[lang], open(os.path.join(OUT, f'names-{lang}.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

# ---- reminders.json ----
out = {}
for cr, by in rem.items():
    o = {}
    for lang, d in by.items():
        x = {k: d[k] for k in ('text', 'card', 'set', 'date') if k in d}
        names_ = d['names'].most_common()
        if lang != 'en' and names_:
            top, cnt = names_[0]
            if cnt >= 2 and cnt >= 0.8 * sum(d['names'].values()) and top:
                x['name'] = top
        o[lang] = x
    out[cr] = o
json.dump(out, open(os.path.join(OUT, 'reminders.json'), 'w'), ensure_ascii=False, separators=(',', ':'))

# ---- report ----
total = len(R['keywords'])
print('lines', n, '| oracle cards', len(rows), '| funny', sum(1 for r in rows if len(r) > 5), '| with mentioned kw', sum(1 for r in rows if r[4]))
print('cards with localized names:', {l: sum(1 for x in per_lang[l] if x) for l in LANGS})
for lang in ['en'] + LANGS:
    t = sum(1 for k in R['keywords'] if 'text' in out.get(k, {}).get(lang, {}))
    nm = sum(1 for k in R['keywords'] if 'name' in out.get(k, {}).get(lang, {}))
    print(f'{lang}: reminder {t}/{total}, keyword name {nm}/{total}')
for f in ['cards.json', 'reminders.json'] + [f'names-{l}.json' for l in LANGS]:
    p = os.path.join(OUT, f); print(f, round(os.path.getsize(p) / 1e6, 2), 'MB')
