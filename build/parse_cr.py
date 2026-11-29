# -*- coding: utf-8 -*-
"""Parse the Comprehensive Rules TXT into rules.json for the PWA.

Output:
  rules:    {number: text}            all numbered rules (e.g. "702.12b": "...")
  order:    [numbers]                 in document order
  titles:   {"702.12": "Indestructible", "704": "State-Based Actions", ...}
  keywords: {name: {"sec": "702.12", "kind": "ability"|"action"}}
  glossary: {term: text}
  refs:     {number: [referenced rule numbers]}   ("See rule 704", "rule 510.4")
  terms:    {keyword: [specific glossary terms that appear in its section]}
  effective: "November 6, 2026"
"""
import json, re, sys, collections

src = sys.argv[1] if len(sys.argv) > 1 else 'cr.txt'
out = sys.argv[2] if len(sys.argv) > 2 else '../app/data/rules.json'
txt = open(src, encoding='utf-8-sig').read().replace('\r\n', '\n').replace('\r', '\n')
eff = re.search(r'effective as of ([A-Z][a-z]+ \d+, \d{4})', txt).group(1)

# body starts at the second "1. Game Concepts" (first is the table of contents), glossary after "Glossary"
body_start = [m.start() for m in re.finditer(r'^1\. Game Concepts$', txt, re.M)][1]
gl_start = [m.start() for m in re.finditer(r'^Glossary$', txt, re.M)][1]
cr_end = [m.start() for m in re.finditer(r'^Credits$', txt, re.M)][-1]
body, gloss = txt[body_start:gl_start], txt[gl_start + len('Glossary'):cr_end]

rules, order, titles, sections = {}, [], {}, {}
cur = None
RX = re.compile(r'^(\d{3}(?:\.\d+[a-z]?)?)\.?\s+(.*)$')
for line in body.split('\n'):
    line = line.strip()
    if not line:
        continue
    m = RX.match(line)
    if m and (len(m.group(1)) == 3 or '.' in m.group(1)):
        num, text = m.group(1), m.group(2)
        rules[num] = text; order.append(num); cur = num
        if re.fullmatch(r'\d{3}', num) or re.fullmatch(r'\d{3}\.\d+', num):
            titles[num] = text
    elif re.match(r'^\d\. ', line):
        cur = None  # section heading like "7. Additional Rules"
        sections[line[0]] = line[3:].strip()
    elif cur:
        rules[cur] += '\n' + line  # Example lines and continuations

# keywords: 701.x (actions) and 702.x (abilities); headings are short titles
keywords = {}
for num in order:
    m = re.fullmatch(r'(70[12])\.(\d+)', num)
    if m and int(m.group(2)) >= 2:
        name = rules[num].split('\n')[0].strip()
        if len(name) < 40 and not name.endswith('.'):
            keywords[name] = {'sec': num, 'kind': 'action' if m.group(1) == '701' else 'ability'}

# glossary
glossary = {}
for block in re.split(r'\n\s*\n', gloss.strip()):
    lines = [l.strip() for l in block.split('\n') if l.strip()]
    if len(lines) >= 2:
        glossary[lines[0]] = '\n'.join(lines[1:])

# references
REF = re.compile(r'\brules? ((?:\d{3}(?:\.\d+[a-z]?)?)(?:(?:,| and| or|, and|–|-) ?\d{3}(?:\.\d+[a-z]?)?)*)')
refs = {}
for num, text in rules.items():
    found = []
    for m in REF.finditer(text):
        for r in re.findall(r'\d{3}(?:\.\d+[a-z]?)?', m.group(1)):
            if r != num and r not in found:
                found.append(r)
    if found:
        refs[num] = found

def section(sec):
    return [n for n in order if re.fullmatch(re.escape(sec) + r'[a-z]?', n)]

# specific glossary terms per keyword (term occurs in <=5% of keyword sections)
gl_terms = [t for t in glossary if len(t) > 3 and not re.search(r'[()\[\]]', t)]
kw_text = {k: ' '.join(rules[n] for n in section(v['sec'])).lower() for k, v in keywords.items()}
occ = collections.Counter()
kw_has = {}
for k, t in kw_text.items():
    has = [g for g in gl_terms if re.search(r'\b' + re.escape(g.lower()) + r'\b', t) and g.lower() != k.lower()]
    kw_has[k] = has; occ.update(has)
limit = max(1, int(len(keywords) * 0.05))
COMMON = {'deal', 'case', 'name', 'phase', 'type', 'double', 'triple', 'battle', 'block', 'color', 'active player', 'as though',
          'unless', 'locked', 'attach', 'planeswalker', 'loyalty', 'card type', 'subtype', 'supertype'}
terms = {k: [g for g in has if occ[g] <= limit and g.lower() not in COMMON] for k, has in kw_has.items()}

# glossary terms worth linking inline: specific (rare across the rules), not common words
all_lc = [rules[n].lower() for n in order]
linkterms = []
for g in glossary:
    gl = g.lower()
    if len(g) < 4 or gl in COMMON or re.search(r'[()\[\]“”"]', g) or g in keywords:
        continue
    rx = re.compile(r'\b' + re.escape(gl) + r's?\b')
    cnt = sum(1 for t in all_lc if rx.search(t))
    if ',' in g: continue
    if 0 < cnt <= (0.03 * len(order) if ' ' in g else 40):
        linkterms.append(g)

data = {'effective': eff, 'linkterms': linkterms, 'sections': sections, 'rules': rules, 'order': order, 'titles': titles, 'keywords': keywords,
        'glossary': glossary, 'refs': refs, 'terms': terms}
json.dump(data, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print('effective', eff, '| rules', len(rules), '| keywords', len(keywords),
      '(701:', sum(v['kind'] == 'action' for v in keywords.values()), '702:', sum(v['kind'] == 'ability' for v in keywords.values()), ')',
      '| glossary', len(glossary), '| refs', len(refs))
empty = [k for k, v in keywords.items() if len(section(v['sec'])) < 2]
print('keywords with no subrules:', empty[:20], len(empty))
