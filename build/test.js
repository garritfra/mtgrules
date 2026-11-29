// node test.js  – validates the PRD interaction cases, mentions and the decklist parser
const RB = require('../app/logic.js');
const R = require('../app/rules.json');
RB.init(R);
const cases = [
  ['Deathtouch', 'Indestructible', ['702.12b', '704.5h']],
  ['Deathtouch', 'Trample', ['702.2c', '702.19b']],
  ['Double Strike', 'First Strike', ['702.4b', '702.7b']],
  ['Flying', 'Reach', ['702.9b', '702.17b']],
  ['Menace', 'Flying', ['702.111b', '702.9b']],
  ['Lifelink', 'Infect', ['702.15b', '702.90b']],
  ['Lifelink', 'Double Strike', ['702.15b', '510.4']],
  ['Trample', 'Protection', ['702.19b', '702.16e']],
  ['Indestructible', 'Sacrifice', ['702.12b', '701.21a']],
  ['Shroud', 'Equip', ['702.18a', '702.6a']],
];
let shown = 0, hl = 0;
for (const [a, b, dec] of cases) {
  const c = RB.connect(a, b);
  const inCols = new Set([...RB.section(R.keywords[a].sec), ...RB.section(R.keywords[b].sec)]);
  const linked = new Set(c.items.flatMap(i => i.rules));
  const vis = dec.every(d => inCols.has(d) || linked.has(d));
  const lit = dec.some(d => c.hl[d] || linked.has(d));
  shown += vis; hl += lit;
  console.log((vis ? 'shown ' : 'MISSING ') + (lit ? 'HL ' : '-- ') + a + ' x ' + b + ' | ' +
    c.items.map(i => i.kind + ':' + i.text + '[' + i.rules.slice(0, 4).join(',') + ']').join('  '));
}
console.log('decisive rules visible:', shown + '/10', ' highlighted:', hl + '/10');
const hlShare = cases.map(([a, b]) => { const c = RB.connect(a, b); const n = RB.section(R.keywords[a].sec).length + RB.section(R.keywords[b].sec).length; return Object.keys(c.hl).length / n; });
console.log('share of highlighted rules per case:', hlShare.map(x => Math.round(x * 100) + '%').join(' '));
console.log(RB.mentions("Creatures you control have flying, first strike, vigilance, trample, haste, and protection from black and from red.", []));
console.log(RB.mentions("Whenever an Equipment you control enters, you may attach it to target creature you control. Sacrifice a creature: draw a card.", ['Equip']));
console.log(['Plainscycling', 'Mountainwalk', 'Partner with', 'Landfall', 'Flying', 'Ward'].map(k => k + '->' + RB.crName(k) + (RB.isAbilityWord(k) ? '(AW)' : '')).join(', '));
const p = RB.parseDeck(`Commander\n1 Atraxa, Praetors' Voice (2X2) 190 *F*\n\nDeck\n1x Sol Ring (C21) 263\n1 Delver of Secrets // Insectile Aberration\nCommand Tower\n10 Forest\nSIDEBOARD:\n1 Lightning Bolt (2X2) 117`);
console.log(JSON.stringify(p));
