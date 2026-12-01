// Living style guide: reads the tokens from the live CSS, so this page can't drift from the app.
(() => {
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue(n).trim();
  const sheet = [...document.styleSheets].find(s => /style\.css$/.test(s.href || ''));
  const names = new Set();
  [...sheet.cssRules].forEach(r => { if (r.selectorText && /^:root/.test(r.selectorText)) for (const p of r.style) if (p.startsWith('--')) names.add(p); });
  const group = re => [...names].filter(n => re.test(n));
  const $ = id => document.getElementById(id);
  const draw = () => {
    const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
    $('sw').innerHTML = group(/^--(bg|surface|border|text|accent|on-accent|link|ok|bad|side-a|side-b)(-|$)/).map(n =>
      `<div class="ds-sw"><i style="background:${g(n)}"></i><span><b>${n}</b>${g(n)}</span></div>`).join('');
  };
  $('type').innerHTML = group(/^--fs-/).map(n => `<div><code>${n} · ${v(n).replace(/clamp\((.*)\)/, '$1')}</code><span style="font:${n === '--fs-5' || /--fs-[6-9]/.test(n) ? '600' : '400'} var(${n})/1.25 var(${/--fs-[5-9]/.test(n) ? '--font-read' : '--font-ui'})">${/--fs-[5-9]/.test(n) ? 'Deathtouch × Indestructible' : 'Keyword ability · 702.2'}</span></div>`).join('');
  $('space').innerHTML = group(/^--s-\d/).map(n => `<figure><div class="ds-space" style="width:${v(n)}"></div><figcaption>${n}<br>${v(n)}</figcaption></figure>`).join('');
  $('radius').innerHTML = group(/^--r-/).filter(n => n !== '--r-card').map(n => `<figure><div class="ds-rad" style="border-radius:var(${n})"></div><figcaption>${n}</figcaption></figure>`).join('');
  $('elev').innerHTML = ['--shadow-1', '--shadow-2', '--shadow-3'].map(n => `<figure><div class="ds-elev" style="box-shadow:var(${n})"></div><figcaption>${n}</figcaption></figure>`).join('');
  draw();
  $('themes').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.v) document.documentElement.dataset.theme = b.dataset.v; else delete document.documentElement.dataset.theme;
    $('themes').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw();
  });
  document.addEventListener('click', e => { if (e.target.closest('a[href="#"]')) e.preventDefault(); });
})();
