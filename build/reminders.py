# -*- coding: utf-8 -*-
"""Collect official reminder text per keyword from Scryfall's all_cards bulk file (jsonl.gz, streamed).

EN: reminder text found in the Oracle text ("Ward {2} (Whenever this ... pays {2}.)").
DE: reminder text printed on German cards, aligned line-by-line with the English Oracle text of the same card.
Output: ../app/reminders.json  {CR keyword: {"en": {...}, "de": {...}}}
"""
import gzip, json, re, sys, collections

SRC = sys.argv[1] if len(sys.argv) > 1 else 'all-cards.jsonl.gz'
R = json.load(open('../app/data/rules.json'))
KW = {k.lower(): k for k in R['keywords']}

def cr_name(k):
    lc = k.lower()
    if lc in KW: return KW[lc]
    if lc.endswith('walk') and 'landwalk' in KW: return 'Landwalk'
    if lc.endswith('cycling') and 'cycling' in KW: return 'Cycling'
    if lc.split(' ')[0] in KW: return KW[lc.split(' ')[0]]
    best = max((x for x in KW if lc.endswith(x) and len(lc) > len(x)), key=len, default=None)
    return KW[best] if best else None

LINE = re.compile(r'^(?P<pre>[^()\n]{2,45}?)\s*\((?P<rem>[^()]{8,400})\)\s*$')

def text_of(c, field):
    faces = c.get('card_faces')
    if faces:
        return '\n'.join(f.get(field) or '' for f in faces)
    return c.get(field) or ''

SEG = re.compile(r'\(([^()]{8,400})\)')

def segments(text):
    """All reminder parentheses with context: (prefix-or-sentence, reminder, is_line_start)."""
    out = []
    for line in text.split('\n'):
        line = line.strip()
        for m in SEG.finditer(line):
            before = line[:m.start()].rstrip()
            sent = re.split(r'(?<=[.!?:])\s+', before)[-1] if before else ''
            whole = LINE.match(line) is not None and m.end() >= len(line.rstrip()) and before.count('(') == 0
            out.append((before if whole else sent, m.group(1).strip(), whole and ',' not in before and '.' not in before and ':' not in before))
    return out

def de_name(pre):
    s = re.sub(r'\{[^}]*\}', '', pre)
    s = re.split(r'\s[\u2014\u2013-]\s|\u2014', s)[0]
    s = re.sub(r'\s+(\d+|X)\b.*$', '', s)
    return s.strip(' ,')

def seg_kw(pre, whole, kws):
    lp = pre.lower()
    if whole:
        hits = [k for k in kws if lp == k.lower() or lp.startswith(k.lower() + ' ') or lp.startswith(k.lower() + '—') or lp.startswith(k.lower() + ' —')]
        if hits: return max(hits, key=len)
    acts = [k for k in kws if cr_name(k) and R['keywords'][cr_name(k)]['kind'] == 'action'
            and re.search(r'\b' + re.escape(k.lower()) + r'(s|d|ed|es|ing)?\b', lp)]
    return acts[0] if len(acts) == 1 else None

en = {}   # cr -> {text, card, set, date, n}
de = {}   # cr -> {text, card, set, date, n, names:Counter}
seen_oracle = set()
n = 0
with gzip.open(SRC, 'rt', encoding='utf-8') as f:
    for line in f:
        if '"keywords":[]' in line or ('"lang":"en"' not in line and '"lang":"de"' not in line):
            continue
        line = line.strip().rstrip(',')
        if not line.startswith('{'): continue
        c = json.loads(line); n += 1
        kws = c.get('keywords') or []
        if not kws: continue
        date, card, st = c.get('released_at', ''), c.get('name'), c.get('set')
        osegs = segments(text_of(c, 'oracle_text'))
        if c['lang'] == 'en' and c.get('oracle_id') not in seen_oracle and c.get('set_type') not in ('funny', 'memorabilia'):
            seen_oracle.add(c.get('oracle_id'))
            for pre, rem, whole in osegs:
                k = seg_kw(pre, whole, kws); cr = cr_name(k) if k else None
                if not cr: continue
                e = en.setdefault(cr, {'n': 0, 'date': '', 'rank': (False, False, '')}); e['n'] += 1
                rank = (k.lower() == cr.lower(), whole, date)
                if rank >= e['rank']:
                    e.update(text=f'{pre} ({rem})' if whole else f'({rem})', card=card, set=st, date=date, rank=rank)
        elif c['lang'] == 'de' and c.get('set_type') not in ('funny', 'memorabilia'):
            dsegs = segments(text_of(c, 'printed_text'))
            if not dsegs or len(dsegs) != len(osegs):
                continue
            for (epre, _, ewhole), (dpre, drem, dwhole) in zip(osegs, dsegs):
                k = seg_kw(epre, ewhole, kws); cr = cr_name(k) if k else None
                if not cr: continue
                d = de.setdefault(cr, {'n': 0, 'date': '', 'names': collections.Counter()})
                d['n'] += 1
                if ewhole and dwhole: d['names'][de_name(dpre)] += 1
                rank = (k.lower() == cr.lower(), ewhole and dwhole, date)
                if rank >= d.get('rank', (False, False, '')):
                    d.update(text=f'{dpre} ({drem})' if (ewhole and dwhole) else f'({drem})', card=c.get('printed_name') or card, set=st, date=date, rank=rank)

out = {}
for cr in sorted(set(en) | set(de)):
    o = {}
    if cr in en: o['en'] = {k: en[cr][k] for k in ('text', 'card', 'set', 'date', 'n')}
    if cr in de:
        names = de[cr]['names'].most_common()
        top, cnt = names[0] if names else ('', 0)
        o['de'] = {k: de[cr][k] for k in ('text', 'card', 'set', 'date', 'n')}
        # German keyword name only if unambiguous: clear majority and seen at least twice
        if cnt >= 2 and cnt >= 0.8 * sum(de[cr]['names'].values()):
            o['de']['name'] = top
        o['de']['names'] = names[:3]
    out[cr] = o
json.dump(out, open('../app/reminders.json', 'w'), ensure_ascii=False, separators=(',', ':'))
total = len(R['keywords'])
print('cards parsed', n)
print(f"keywords with EN reminder: {sum('en' in v for k, v in out.items() if k in R['keywords'])}/{total}")
print(f"keywords with DE reminder: {sum('de' in v for k, v in out.items() if k in R['keywords'])}/{total}")
print(f"keywords with unambiguous DE name: {sum('name' in v.get('de', {}) for v in out.values())}/{total}")
miss = [k for k in R['keywords'] if k not in out]
print('missing', len(miss), miss[:60])
