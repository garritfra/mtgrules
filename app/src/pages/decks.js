/* Decks: the list, importing a pasted decklist, and a deck – the rules it involves and its cards. */
import { $, esc, toast } from '../util.js';
import { t } from '../i18n.js';
import { decks as allDecks, findDeck, removeDeck, renameDeck, settings } from '../store.js';
import { IDX, cardIdx, locName, rowKws, kwLabel } from '../data.js';
import { go } from '../router.js';
import { render as renderPage } from '../render.js';
import { cardHref, kwHref, topicHref } from '../links.js';
import { CG, cName, cardConcepts } from '../model.js';
import { importDeck, syncText } from '../services/decks.js';
import { mana } from '../ui/html.js';
import { deckCount, deckText } from '../lib/deck.js';
import * as C from '../lib/concepts.js';

export const decks = {
  needsCards: true,
  render: () => `<h1>${t('d.title')}</h1>` + (allDecks.length
    ? `<div class="list">${allDecks.map(d => `<a class="item" href="/deck/${d.id}"><span class="main"><span class="t">${esc(d.name)}</span><span class="s">${t('d.cards', { n: deckCount(d) })}${d.cmd ? ' · ' + esc(d.cmd) : ''}</span></span><span class="r">›</span></a>`).join('')}</div>`
    : `<p class="hint">${t('d.none')}</p><p class="sub">${t('d.why')}</p>`) +
    `<a class="btn primary block" href="/import">${t('d.import')}</a>`,
};

export const importPage = {
  needsCards: true,
  render: () => `<h1>${t('i.title')}</h1><p class="hint">${t('i.hint', { ex: '<span class="kbd">[Commander]</span>' })}</p>
    <input id="dname" class="field" placeholder="${esc(t('i.name'))}"><textarea id="dtext" placeholder="1x Muldrotha, the Gravetide (ecc) 128 [Commander]&#10;1x Sol Ring (c19) 221 [Ramp]&#10;…"></textarea>
    <button class="btn primary block" data-act="doimport">${t('i.btn')}</button><p id="istat" class="hint"></p>
    <details class="box"><summary>${t('i.howTitle')}</summary><div class="in"><p class="hint">${t('i.how')}</p></div></details>`,
  actions: {
    async doimport(el) {
      const st = $('#istat'); el.disabled = true;
      try {
        const r = await importDeck($('#dname').value.trim(), $('#dtext').value, m => st.innerHTML = '<span class="spin"></span>' + esc(m));
        if (r.lost.length) toast(t('i.notFound', { list: r.lost.slice(0, 3).join(', ') + (r.lost.length > 3 ? ' …' : '') }), 5000);
        go('/deck/' + r.deck.id, true);
      } catch (err) { st.textContent = t('i.error', { msg: err.message }); el.disabled = false; }
    },
  },
};

const TYPES = ['Creature', 'Planeswalker', 'Battle', 'Instant', 'Sorcery', 'Artifact', 'Enchantment', 'Land'];
/** keywords (own / only mentioned) and rules topics over the main deck, weighted by count */
function rulesTab(ents) {
  const own = {}, ment = {}, tc = {}, main = ents.filter(e => e.section !== 'Sideboard');
  main.forEach(e => { const k = rowKws(e.i); k.own.forEach(x => own[x] = (own[x] || 0) + e.count); k.ment.forEach(x => ment[x] = (ment[x] || 0) + e.count); });
  Object.keys(own).forEach(k => delete ment[k]);
  main.forEach(e => cardConcepts(e.i).forEach(id => { if (C.get(id).g !== 'type') tc[id] = (tc[id] || 0) + e.count; }));
  const chips = (o, m) => Object.entries(o).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `<a class="chip${m ? ' m' : ''}" href="${kwHref(k)}">${esc(kwLabel(k))} <b>${n}</b></a>`).join('');
  const topicChips = CG.filter(g => g !== 'type').map(g => Object.entries(tc).filter(([id]) => C.get(id).g === g).sort((a, b) => b[1] - a[1]).map(([id, n]) => `<a class="chip" href="${topicHref(id)}">${esc(cName(id))} <b>${n}</b></a>`).join('')).join('');
  return (Object.keys(own).length ? `<h2>${t('d.kwOwn')}</h2><div class="chips">${chips(own)}</div>` : '') +
    (topicChips ? `<h2>${t('d.topics')}</h2><div class="chips">${topicChips}</div>` : '') +
    (Object.keys(ment).length ? `<h2>${t('d.kwMent')}</h2><div class="chips">${chips(ment, 1)}</div>` : '');
}
/** cards grouped: commander, card types, sideboard */
function cardsTab(ents) {
  const g = {}, coll = new Intl.Collator(settings.ui);
  ents.forEach(e => { const ty = IDX.cards[e.i][1]; const grp = e.section === 'Commander' ? 'Commander' : e.section === 'Sideboard' ? 'Sideboard' : (TYPES.find(x => ty.includes(x)) || 'Other'); (g[grp] = g[grp] || []).push(e); });
  return ['Commander'].concat(TYPES, ['Other', 'Sideboard']).filter(x => g[x]).map(x =>
    `<h2>${t('grp.' + x)} <span class="n">${g[x].reduce((a, e) => a + e.count, 0)}</span></h2><div class="list">${g[x].sort((a, b) => coll.compare(locName(a.i, settings.lang), locName(b.i, settings.lang))).map(e => {
      const c = IDX.cards[e.i], ln = locName(e.i, settings.lang);
      return `<a class="item" href="${cardHref(e.i)}"><span class="main"><span class="t">${e.count > 1 ? e.count + '× ' : ''}${esc(ln)}</span>${ln !== c[0] ? `<span class="s">${esc(c[0])}</span>` : ''}</span><span class="r">${mana(c[2])}</span></a>`;
    }).join('')}</div>`).join('');
}
export const deck = {
  needsCards: true, keep: ['ren'],
  render(route) {
    const d = findDeck(route.id); if (!d) return `<p class="empty">${t('d.notFound')}</p>`;
    const tab = route.tab, ents = d.entries.map(e => Object.assign({ i: cardIdx(e.name) }, e)).filter(e => e.i != null);
    const cmd = d.cmd && cardIdx(d.cmd) != null ? locName(cardIdx(d.cmd), settings.lang) : d.cmd;
    return `<div class="kicker">${t('d.kicker')}</div><h1>${esc(d.name)}</h1><p class="sub">${t('d.cards', { n: ents.reduce((a, e) => a + e.count, 0) })}${cmd ? ' · ' + t('d.commander', { name: esc(cmd) }) : ''}${d.sync ? ' · <span class="spin"></span>' + esc(syncText(d.sync)) : ''}</p>
      <div class="seg"><a href="/deck/${d.id}/rules" data-replace="1" class="${tab === 'rules' ? 'on' : ''}">${t('d.tabRules')}</a><a href="/deck/${d.id}/cards" data-replace="1" class="${tab === 'cards' ? 'on' : ''}">${t('d.tabCards')}</a></div>
      ${route.ren ? `<input class="field" id="dren" value="${esc(d.name)}" aria-label="${esc(t('i.name'))}">` : ''}
      <div class="actions"><button class="btn" data-act="rendeck">✎ ${t(route.ren ? 'd.renDone' : 'd.rename')}</button><button class="btn" data-act="copydeck">⧉ ${t('d.copy')}</button></div>` +
      (tab === 'rules' ? rulesTab(ents) : cardsTab(ents)) +
      `<button class="btn danger block" data-act="deldeck">${t('d.delete')}</button>`;
  },
  actions: {
    rendeck(el, e, route) {
      if (route.ren) { const f = $('#dren'); if (f) renameDeck(route.id, f.value); }
      route.ren = route.ren ? 0 : 1; renderPage();
      if (route.ren) { const f = $('#dren'); f.focus(); f.select(); }
    },
    async copydeck(el, e, route) {
      const d = findDeck(route.id); if (!d) return;
      try { await navigator.clipboard.writeText(deckText(d)); toast(t('d.copied')); } catch (err) { toast(t('d.copyFail')); }
    },
    deldeck(el, e, route) {
      if (el.dataset.sure !== '1') { el.dataset.sure = '1'; el.textContent = t('d.deleteSure'); return; }
      removeDeck(route.id); go('/decks', true);
    },
  },
  onChange(e, route) {
    if (e.target.id === 'dren') { renameDeck(route.id, e.target.value); route.ren = 0; renderPage(); }
  },
};
