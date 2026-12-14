"""Builds tests/eval/compare-data.json.gz – the evaluation data for the compare page (tests/eval/compare.mjs).
Everything comes from Scryfall bulk data except GOLD (28 classic interactions, rule numbers checked by hand):
  pairs  Scryfall rulings of card A that name another card B: an official statement about A × B. 'direct' = names B
         as a party to the ruling; 'example' = "for example, B" (not used for scoring). 600 + 300 sampled, seed 42.
  neg    300 random pairs of Commander-legal cards with rulings, none of which names the other (the noise check)
  gold   the classic interactions, alternating tune / holdout
Usage: python3 tests/eval/build_compare_data.py   (downloads the oracle_cards and rulings bulk files into build/)
Re-running on newer Scryfall data changes the sample – the numbers in docs/spikes/compare.md are for the committed file.
"""
import json, gzip, re, random, collections, os, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
UA = {'User-Agent': 'Rulebook-eval/1.0 (+https://mtg.slashdev.space)', 'Accept': '*/*'}
def bulk(kind):
    dest = os.path.join(ROOT, 'build', kind + '.jsonl.gz')
    if not os.path.exists(dest):
        b = json.load(urllib.request.urlopen(urllib.request.Request('https://api.scryfall.com/bulk-data', headers=UA)))['data']
        url = next(x for x in b if x['type'] == kind)['jsonl_download_uri']
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA)) as r, open(dest, 'wb') as f: f.write(r.read())
    return dest
GOLD = [["Questing Beast", "Fog", ["615.12"]], ["Lightning Greaves", "Swords to Plowshares", ["702.18a"]], ["Kwia Vigorbloom", "Swords to Plowshares", ["702.21a"]], ["Kwia Vigorbloom", "Lightning Bolt", ["702.21a"]], ["Darksteel Colossus", "Diabolic Edict", ["701.21a", "702.12b"]], ["Darksteel Colossus", "Wrath of God", ["702.12b"]], ["Platinum Angel", "Laboratory Maniac", ["101.2", "104.3"]], ["Counterspell", "Carnage Tyrant", ["101.2"]], ["Humility", "Opalescence", ["613.1", "613.8", "613.8a", "613.8b", "613.4", "613.4b"]], ["Blood Moon", "Urborg, Tomb of Yawgmoth", ["305.7", "613.8", "613.8a"]], ["Doubling Season", "Jace, the Mind Sculptor", ["306.5b", "122.6"]], ["Clone", "Ravenous Chupacabra", ["707.5"]], ["Muldrotha, the Gravetide", "Brawn", ["113.6b", "113.6"]], ["Torpor Orb", "Ravenous Chupacabra", ["603.6a", "603.2"]], ["Swiftfoot Boots", "Wrath of God", ["115.10", "702.11a", "702.11b"]], ["Rest in Peace", "Kaya's Ghostform", ["614.1a", "614.6", "700.4"]], ["Progenitus", "Wrath of God", ["702.16e", "702.16", "702.16b", "702.16j"]], ["Cyclonic Rift", "Lightning Greaves", ["702.96b", "702.96", "115.10"]], ["Twincast", "Lightning Bolt", ["707.10"]], ["Blood Artist", "Wrath of God", ["603.10a", "700.4"]], ["Stifle", "Ravenous Chupacabra", ["701.6b"]], ["Panharmonicon", "Ravenous Chupacabra", ["603.2d", "603.2"]], ["Helm of the Host", "Muldrotha, the Gravetide", ["704.5j", "707.9b"]], ["Grafdigger's Cage", "Muldrotha, the Gravetide", ["101.2"]], ["Kaya's Ghostform", "Swords to Plowshares", ["603.10a", "603.6c"]], ["Vampire Nighthawk", "Fog", ["702.15b", "615.1"]], ["Ashnod's Altar", "Darksteel Colossus", ["701.21a", "702.12b"]], ["Leyline of Sanctity", "Lightning Bolt", ["702.11b", "702.11c"]]]

R = [json.loads(l) for l in gzip.open(bulk('rulings'), 'rt')]
O = {}
for l in gzip.open(bulk('oracle_cards'), 'rt'):
    c = json.loads(l)
    if c.get('layout') in ('art_series', 'token', 'double_faced_token', 'emblem', 'vanguard', 'scheme', 'planar'): continue
    if c.get('set_type') in ('funny', 'memorabilia'): continue
    O.setdefault(c['oracle_id'], c)
byname = {}
for oid, c in O.items():
    byname.setdefault(c['name'], oid)
    if ' // ' in c['name']:
        for f in c['name'].split(' // '): byname.setdefault(f, oid)
RUL = collections.defaultdict(list)
for r in R: RUL[r['oracle_id']].append({'t': r['comment'], 's': r['source'], 'd': r['published_at']})

TOK = re.compile(r"[A-Z][\w’'\-]*|of|the|and|from|to|in|a|an|for|with|,")
def names_in(text):
    found = set()
    words = list(re.finditer(r"[\w’'\-]+|,", text))
    for i in range(len(words)):
        if not words[i].group(0)[:1].isupper(): continue
        for j in range(i + 1, min(i + 9, len(words) + 1)):
            span = text[words[i].start():words[j - 1].end()]
            if span in byname and len(span) >= 5: found.add(span)
    # keep longest only (Jace, the Mind Sculptor beats Jace)
    return {n for n in found if not any(n != m and n in m for m in found)}

RJ = json.load(open(os.path.join(ROOT, 'app', 'data', 'rules.json')))
KWN = {k.lower() for k in RJ['keywords']} | {k.lower() for k in RJ['glossary']}
SETN = {c.get('set_name', '').lower() for c in O.values()}
CRTXT = '\n'.join(RJ['rules'].values()).lower()
COMMON = set(open('/usr/share/dict/words').read().lower().split()) if __import__('os').path.exists('/usr/share/dict/words') else set()
pairs = collections.defaultdict(list)
for oid, rs in RUL.items():
    a = O.get(oid)
    if not a: continue
    for k, r in enumerate(rs):
        for n in names_in(r['t']):
            if len(n) < 8 or (' ' not in n and n.lower() in COMMON): continue   # "They're", "Valor": words, not card references
            pos = r['t'].find(n); before = r['t'][max(0, pos - 70):pos].lower(); after = r['t'][pos + len(n):pos + len(n) + 40].lower()
            kind = 'example' if (re.search(r'for example|such as|\blike\b|e\.g\.|for instance|\(as $|\bas $', before)
                                 or re.search(r'^[^.]{0,25}(for example|for instance|does\)|do\))', after)) else 'direct'
            b = byname[n]
            if b == oid or n in a['name'] or a['name'].split(',')[0] in n: continue
            if O[b]['name'] in ('Island', 'Forest', 'Swamp', 'Mountain', 'Plains', 'Wastes'): continue
            if n.lower() in KWN or n.lower() in SETN or re.search(r'\b' + re.escape(n.lower()) + r'\b', CRTXT): continue          # "Suspend", "The Brothers' War": a keyword / set, not the card
            pairs[(oid, b)].append((k, kind))
print('pairs', len(pairs))
keys = sorted(pairs); random.seed(42); random.shuffle(keys)
direct = [k for k in keys if any(x[1] == 'direct' for x in pairs[k])]
example = [k for k in keys if k not in set(direct)]
print('direct', len(direct), 'example-only', len(example))
sel = direct[:600] + example[:300]
need = {x for p in sel for x in p} | {byname[n] for g in GOLD for n in g[:2]}
# random unrelated pairs for the negative control: two random commander-legal cards, no ruling naming each other
pool = [oid for oid, c in O.items() if c.get('legalities', {}).get('commander') == 'legal' and RUL.get(oid)]
neg = []
while len(neg) < 300:
    a, b = random.sample(pool, 2)
    if (a, b) in pairs or (b, a) in pairs: continue
    neg.append((a, b)); need |= {a, b}
cards = {}
for oid in need:
    c = O[oid]; fs = c.get('card_faces') or [c]
    cards[oid] = {'name': c['name'], 'type': c.get('type_line', ''), 'mana': c.get('mana_cost') or fs[0].get('mana_cost', ''),
                  'oracle': c.get('oracle_text') or '\n'.join(f.get('oracle_text', '') for f in fs), 'kw': c.get('keywords', []),
                  'rulings': RUL.get(oid, [])}
out = {'pairs': [[a, b, sorted({k for k, _ in pairs[(a, b)]}), 'direct' if (a, b) in set(direct) else 'example'] for a, b in sel], 'neg': neg,
           'gold': [[byname[a], byname[b], want, i % 2 and 'holdout' or 'tune'] for i, (a, b, want) in enumerate(GOLD)], 'cards': cards}
with gzip.open(os.path.join(HERE, 'compare-data.json.gz'), 'wt') as f: json.dump(out, f)
print('selected', len(sel), 'neg', len(neg), 'cards', len(cards))
