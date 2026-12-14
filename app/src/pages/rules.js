/* The Comprehensive Rules: a rule in context (/rule/702.19b), the book by chapter (/rules/702), the glossary. */
import { $, esc } from '../util.js';
import { t, num } from '../i18n.js';
import { R, kwLabel } from '../data.js';
import { glHref, kwHref } from '../links.js';
import { pushRecent } from '../recent.js';
import { L, ruleHTML } from '../ui/html.js';
import { subtree, parentOf } from '../lib/rules.js';
import { copyMenu } from '../ui/copymenu.js';

/** scroll so that an element sits just below the sticky header */
export function jumpTo(id) { const el = document.getElementById(id); if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - $('#bar').offsetHeight - 8); }

export const rule = {
  render(route) {
    const n = route.n;
    if (!R.rules[n]) return `<p class="empty">${t('r.notFound')}</p>`;
    const par = /^\d{3}\.\d+[a-z]$/.test(n) ? parentOf(n) : n, nums = subtree(par);
    pushRecent('/rule/' + n);
    const big = /^\d{3}$/.test(par) && nums.length > 40;
    const text = nums.map(x => R.rules[x]).join(' ').toLowerCase();
    const kws = Object.keys(R.keywords).filter(k => !R.keywords[k].sec.startsWith(n.slice(0, 3) + '.') && new RegExp('\\b' + k.toLowerCase() + '\\b').test(text)).slice(0, 16);
    return `<div class="kicker">${t('rule')} · ${esc(R.titles[n.slice(0, 3)] || '')}</div><h1>${n}${ruleName(n) ? ` <span class="h1sub">· ${esc(ruleName(n))}</span>` : ''}</h1>
      <div class="actions"><a class="btn" href="/rules/${n.slice(0, 3)}/${n}">${t('r.inBook')}</a><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>` +
      (big ? `<div class="list" lang="en">${nums.filter(x => /^\d{3}(\.\d+)?$/.test(x)).map(x => `<a class="item" href="/rule/${x}"><span class="main"><span class="t">${x} ${esc(R.rules[x].split('\n')[0].slice(0, 80))}</span></span></a>`).join('')}</div>`
        : nums.map(x => ruleHTML(x, { focus: x === n && n !== par })).join('')) +
      (kws.length ? `<h2>${t('r.mentionedKw')}</h2><div class="chips">${kws.map(k => `<a class="chip" href="${kwHref(k)}">${esc(kwLabel(k))}</a>`).join('')}</div>` : '');
  },
};

export const glossary = {
  render(route) {
    const g = route.g; if (!R.glossary[g]) return `<p class="empty">${t('g.notFound')}</p>`;
    pushRecent(glHref(g));
    return `<div class="kicker">${t('glossary')}</div><h1>${esc(g)}</h1><div class="rule" lang="en">${L(R.glossary[g], { self: 'gl:' + g }).replace(/\n/g, '<br>')}</div>
      <div class="actions"><a class="btn" href="/rules/glossary">${t('g.all')}</a><button class="btn" data-act="share">${t('share')}</button>${copyMenu()}</div>`;
  },
};

const chapters = () => R.order.filter(n => /^\d{3}$/.test(n));
/** the short name of the rule a subrule belongs to: 702.21a -> Ward */
const ruleName = n => { const mid = (n.match(/^\d{3}\.\d+/) || [])[0]; return mid && mid !== n && R.rules[mid] && R.rules[mid].length < 45 && !/\.$/.test(R.rules[mid]) ? R.rules[mid] : ''; };
function bookIndex() {
  return `<div class="kicker">Comprehensive Rules · ${esc(R.effective)}</div><h1>${t('b.title')}</h1><p class="sub">${t('b.sub')}</p>` +
    Object.entries(R.sections).map(([s, name]) => `<details class="box" lang="en"><summary>${s}. ${esc(name)}</summary><div class="list">${chapters().filter(c => c[0] === s).map(c => `<a class="item" href="/rules/${c}"><span class="main"><span class="t">${c}. ${esc(R.rules[c])}</span></span><span class="r">›</span></a>`).join('')}</div></details>`).join('') +
    `<div class="list gap-top"><a class="item" href="/rules/glossary"><span class="main"><span class="t">${t('glossary')}</span><span class="s">${t('b.terms', { n: num(Object.keys(R.glossary).length) })}</span></span><span class="r">›</span></a></div>`;
}
function glossaryAll() {
  const terms = Object.keys(R.glossary), first = x => x[0].toUpperCase(), letters = [...new Set(terms.map(first))].sort();
  return `<h1>${t('glossary')}</h1><div class="toc sticky">${letters.map(l => `<a class="chip sm" data-jump="g-${l}">${l}</a>`).join('')}</div>` +
    terms.map((x, i) => `${i === 0 || first(x) !== first(terms[i - 1]) ? `<h2 id="g-${first(x)}">${first(x)}</h2>` : ''}<div class="rule" lang="en"><a class="num" href="${glHref(x)}">${esc(x)}</a><br>${L(R.glossary[x], { self: 'gl:' + x }).replace(/\n/g, '<br>')}</div>`).join('');
}
function chapter(route) {
  const ch = route.ch; if (!R.rules[ch]) return `<p class="empty">${t('b.notFound')}</p>`;
  const nums = subtree(ch), subs = nums.filter(n => /^\d{3}\.\d+$/.test(n)), all = chapters(), i = all.indexOf(ch);
  return `<div class="kicker">${ch[0]}. ${esc(R.sections[ch[0]] || '')}</div><h1 lang="en">${ch}. ${esc(R.rules[ch])}</h1>` +
    (subs.length > 12 ? `<details class="box toc-box" id="toc"><summary>${t('b.toc', { n: subs.length })}</summary><div class="list" lang="en">${subs.map(n => { const tx = R.rules[n].split('\n')[0]; return `<button class="item" data-jump="r-${n}"><span class="main"><span class="t">${n} ${esc(tx.length < 64 ? tx : tx.slice(0, 64) + '…')}</span></span></button>`; }).join('')}</div></details>` : '') +
    nums.filter(n => n !== ch).map(n => ruleHTML(n, { focus: n === route.focus })).join('') +
    (subs.length > 12 ? `<button class="fab" data-act="toc" aria-label="${esc(t('b.tocBtn'))}">☰ ${t('b.tocBtn')}</button>` : '') +
    `<div class="pager">${i > 0 ? `<a class="chip" href="/rules/${all[i - 1]}">‹ ${all[i - 1]}</a>` : '<span></span>'}${i < all.length - 1 ? `<a class="chip" href="/rules/${all[i + 1]}">${all[i + 1]} ›</a>` : ''}</div>`;
}
export const book = {
  render: route => !route.ch ? bookIndex() : route.ch === 'glossary' ? glossaryAll() : chapter(route),
  after(route) { if (route.focus) requestAnimationFrame(() => jumpTo('r-' + route.focus)); },
  actions: { toc: () => { const tb = $('#toc'); if (tb) { tb.open = true; jumpTo('toc'); } } },
};
