// Páginas de entidad: era, lugar, autores, autor, buscar, hoy, más. (+ ayudas compartidas con atlas.js y recorridos.js)
import { S, $, $$, esc, norm, slug, fmtN, clip, getJSON, loadCore, loadEvents, ev, evDetail, evById, fechaLarga, fechaCorta, yearText, eraOfYear,
  shortName, commonFull, authorHref, cover, coverImg, pdfLink, bookHref, evHref, isMobile, REDUCED, Theme, ERA_COL, ERA_MAT, MESES, toast, debounce } from '../core.js';
import { Globe } from '../globe.js';
import { search } from '../search.js';
import { listVoices } from '../narr.js';

// ── ayudas compartidas ─────────────────────────────────────────────────────
export const NOW = new Date().getFullYear();
export function setEras() { for (let i = 0; i < ERA_COL.length; i++) document.documentElement.style.setProperty('--era-' + i, ERA_COL[i]); }
export const secH = (t, id) => `<h3 class="sec-h"${id ? ` id="${id}"` : ''}>${t}</h3>`;
export const plural = (n, a, b) => fmtN(n) + ' ' + (n === 1 ? a : b);
const ROM = { I: 1, V: 5, X: 10, L: 50, C: 100 };
const roman = s => { let n = 0; for (let i = 0; i < s.length; i++) { const a = ROM[s[i]], b = ROM[s[i + 1]] || 0; n += a < b ? -a : a; } return n; };
// "c. 1200 a.C." → -1200 · "presente" → año actual · "siglo XIX" → 1801/1900 · "Antigüedad" → -3500
export function parseYear(s, end) {
  s = String(s || '').replace(/\([^)]*\)/g, '').trim(); if (!s) return null;
  if (/presente|hoy|actualidad/i.test(s)) return NOW;
  if (/antig[üu]edad/i.test(s)) return -3500;
  const sg = s.match(/siglo\s+([IVXLC]+)/i); if (sg) { const c = roman(sg[1].toUpperCase()); return end ? c * 100 : (c - 1) * 100 + 1; }
  const m = s.match(/(\d[\d,.]*)/); if (!m) return null;
  const n = parseInt(m[1].replace(/[,.]/g, ''), 10);
  return /a\.?\s?C/i.test(s) ? -n : n;
}
export function parsePeriodo(p) {
  if (!p) return null;
  const s = String(p).split(';')[0];
  const parts = s.split(/\s+[–—-]\s+|\s*[–—]\s*/).filter(Boolean);
  const L = parts[0], R = parts[1];
  let y0 = parseYear(L), y1 = R ? parseYear(R, true) : y0;
  if (y0 == null && y1 == null) return null;
  if (y0 == null) y0 = y1; if (y1 == null) y1 = y0;
  if (R && /a\.?\s?C/i.test(R) && !/[ad]\.?\s?C/i.test(L) && y0 > 0) y0 = -y0;   // "1500 – 500 a.C."
  if (y1 < y0) [y0, y1] = [y1, y0];
  return { y0, y1, open: /presente/i.test(R || '') };
}
export const yTxt = y => y == null ? '' : y < 0 ? (y > -10000 ? String(-y) : fmtN(-y)) + ' a.C.' : String(y);
// globo pequeño, a salvo de navegadores sin WebGL
export function miniGlobe(el, o = {}) {
  try {
    el.innerHTML = '<canvas class="g-gl"></canvas><canvas class="g-ov"></canvas>';
    const g = new Globe(el, { lon: o.ln ?? -100, lat: o.la ?? 20, zoom: o.zoom ?? 1, night: document.documentElement.dataset.theme === 'dia' ? 0 : 1 });
    if (o.pins) g.setPins(o.pins);
    if (o.la != null) g.setFocus({ la: o.la, ln: o.ln, label: o.label || '' });
    if (o.pick) g.onPick(o.pick);
    return g;
  } catch (e) { console.warn('globo', e); el.remove(); return null; }
}
// estado por vista (globos, observadores) para limpiar al salir
export function bag() {
  const B = { globes: [], obs: [], fns: [] };
  B.clean = () => { B.globes.forEach(g => g && g.destroy()); B.obs.forEach(o => o.disconnect()); B.fns.forEach(f => f()); B.globes = []; B.obs = []; B.fns = []; };
  return B;
}
// carga perezosa: llama f(el) cuando el elemento entra en pantalla
export function lazy(B, els, f) {
  if (!('IntersectionObserver' in window)) { els.forEach(f); return; }
  const io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); f(e.target); } }, { rootMargin: '300px' });
  els.forEach(e => io.observe(e)); B.obs.push(io);
}
export const authorsLinks = b => (b.au.length ? b.au.slice(0, 3).map(n => `<a href="${authorHref(n)}">${esc(n)}</a>`).join(', ') : esc(b.a || ''));
export const VAGO = /^(m[eé]xico|europa|china|ee\.?\s?uu\.?|estados unidos|africa|asia|am[eé]rica|global|mundo|centroam[eé]rica)$/i;
const notFound = (main, what, back) => { main.innerHTML = `<section class="empty-state wrap"><h2>No encontramos ${what}</h2><p>Puede que el enlace sea de una versión anterior.</p><a class="btn" href="${back[0]}">${back[1]}</a></section>`; };
const top0 = () => scrollTo(0, 0);
function hist(bins, o = {}) {   // bins: [{x, n, h, t}] → svg de barras
  const W = o.W || 1000, H = o.H || 64, max = Math.max(1, ...bins.map(b => b.n)), bw = W / Math.max(1, bins.length);
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(o.label || 'Histograma')}">${bins.map((b, i) => {
    const h = b.n ? Math.max(2, Math.sqrt(b.n / max) * (H - 4)) : 0;
    return `<a href="${b.h}"><rect x="${(i * bw + .5).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 1).toFixed(1)}" height="${h.toFixed(1)}" fill="${b.c || 'var(--acc)'}"><title>${esc(b.t)}</title></rect></a>`; }).join('')}</svg>`;
}
const evRow = (e, q = '') => `<a class="ev${e.place ? '' : ' sinlugar'}" href="${evHref(e.id)}${q}" style="--era:var(--era-${e.era})"><span class="d">${esc(fechaCorta(e) || (e.yn == null ? '' : ''))}</span><span class="t">${esc(e.t)}${e.place ? `<small>${esc(e.place[0])}</small>` : ''}</span></a>`;

// ── ERA ────────────────────────────────────────────────────────────────────
export const era = {
  name: 'era', door: 'tiempo', B: bag(),
  async enter(p, q, main) { await loadEvents(); setEras(); this.render(+p[0], main); },
  update(p, q, main) { this.B.clean(); top0(); this.render(+p[0], main); },
  leave() { this.B.clean(); },
  render(n, main) {
    const E = S.eras[n]; if (!E) return notFound(main, 'esa época', ['#/tiempo', 'Ir al tiempo']);
    const rows = []; S.EV.forEach((r, i) => { if (r[8] === n) rows.push(i); });
    // histograma por año (o por tramo en eras largas)
    const ys = rows.map(i => S.EV[i][2]).filter(y => y != null);
    const lo = Math.min(...ys), hi = Math.max(...ys);
    let bins = [], peak = null;
    if (ys.length) {
      const span = hi - lo;
      if (span > 5000) {   // eras profundas: escala logarítmica
        const L = v => Math.sign(v) * Math.log10(1 + Math.abs(v)), a = L(lo), b = L(hi), K = 40;
        bins = Array.from({ length: K }, () => ({ n: 0, ys: [] }));
        for (const y of ys) { const k = Math.min(K - 1, Math.floor((L(y) - a) / ((b - a) || 1) * K)); bins[k].n++; bins[k].ys.push(y); }
        bins = bins.map(x => { const y = x.ys.length ? Math.min(...x.ys) : null; return { n: x.n, h: y != null ? '#/tiempo/' + y : '#/era/' + n, t: x.n ? plural(x.n, 'evento', 'eventos') + ' · desde ' + yearText(String(y), y) : '' }; });
      } else {
        const step = span > 400 ? 10 : span > 160 ? 5 : 1; const K = Math.floor(span / step) + 1; const cnt = new Array(K).fill(0);
        for (const y of ys) cnt[Math.floor((y - lo) / step)]++;
        bins = cnt.map((c, k) => { const y = lo + k * step; return { n: c, h: '#/tiempo/' + y, t: (step > 1 ? yTxt(y) + '–' + yTxt(y + step - 1) : yTxt(y)) + ': ' + plural(c, 'evento', 'eventos') }; });
        if (step === 1) { let m = 0; cnt.forEach((c, k) => { if (c > (cnt[m] || 0)) m = k; }); peak = { y: lo + m, n: cnt[m] }; }
      }
    }
    // libros
    const core = S.books.filter(b => b.er === n);
    const cntB = new Map(), cntP = new Map();
    for (const i of rows) { const r = S.EV[i]; for (const bi of r[7]) cntB.set(bi, (cntB.get(bi) || 0) + 1); if (r[6] >= 0 && !VAGO.test(S.places[r[6]][0])) cntP.set(r[6], (cntP.get(r[6]) || 0) + 1); }
    const topB = [...cntB].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const topP = [...cntP].sort((a, b) => b[1] - a[1]).slice(0, 12);
    const rutas = S.rutas.filter(r => r.steps.some(s => S.B[s.b] && S.B[s.b].er === n));
    const y0 = ys.length ? Math.min(...ys) : E.y0;
    const prev = S.eras[n - 1], next = S.eras[n + 1];
    document.title = E.title + ' · ' + E.years + ' — Librería';
    main.innerHTML = `<article class="era pg-era wrap screen" style="--era:var(--era-${n});--c:var(--era-${n})">
      <header class="ent-hd pg-hd1"><div><span class="lab">Época ${n + 1} de ${S.eras.length} · ${esc(E.years)}</span><h1>${esc(E.title)}</h1>${E.kicker ? `<div class="years">${esc(E.kicker)}</div>` : ''}
        <p class="bio">${plural(rows.length, 'evento', 'eventos')} en la línea del tiempo${peak && peak.n > 1 ? `, con su pico en <a class="ref" href="#/tiempo/${peak.y}">${peak.y}</a> (${fmtN(peak.n)})` : ''}${core.length ? `; ${plural(core.length, 'libro de la biblioteca trata', 'libros de la biblioteca tratan')} esta época` : ''}${cntB.size ? `${core.length ? ' y' : ';'} ${plural(cntB.size, 'libro la cita', 'libros la citan')}` : ''}.</p>
        <div class="meta"><a class="btn solid" href="#/tiempo/${y0}">Entrar al tiempo en ${esc(Math.abs(y0) >= 1e5 ? yearText(String(y0), y0) : yTxt(y0))} →</a><a class="btn" href="#/tiempo/${y0}?lente=todo">Con el mundo</a></div></div></header>
      ${bins.length ? `<div class="hist pg-hist">${hist(bins.map(b => ({ ...b, c: `var(--era-${n})` })), { H: 96, label: 'Eventos por año en ' + E.short })}<div class="pg-hax"><span>${esc(yearText(String(lo), lo))}</span><span>${esc(yearText(String(hi), hi))}</span></div></div>` : ''}
      <div class="ent-body"><div>
        ${core.length ? secH('Libros de esta época · ' + core.length) + `<div class="obras pg-obras">${core.slice(0, 24).map(b => `<a href="${bookHref(b.id)}" title="${esc(b.t)}">${coverImg(b)}</a>`).join('')}</div>${core.length > 24 ? `<button class="btn pg-more" data-more="obras">Ver los ${core.length}</button>` : ''}` : ''}
        ${topB.length ? secH('Los libros que más la cuentan') + `<ol class="pg-rank">${topB.map(([bi, c]) => { const b = S.books[bi]; return `<li><a href="${bookHref(b.id)}">${coverImg(b)}<span><b>${esc(b.t)}</b><small>${esc(b.au[0] || b.a)}</small></span></a><a class="chip" href="#/tiempo?libro=${encodeURIComponent(b.id)}">${plural(c, 'evento', 'eventos')}</a></li>`; }).join('')}</ol>` : ''}
      </div><aside class="lado">
        ${topP.length ? `<div class="card"><span class="lab">Dónde pasó</span><div class="minimap pg-globe"></div><div class="pg-chips">${topP.map(([pi, c]) => `<a class="chip" href="#/lugar/${S.places[pi].slug}">${esc(S.places[pi][0])} <i>${fmtN(c)}</i></a>`).join('')}</div></div>` : ''}
        ${rutas.length ? `<div class="card"><span class="lab">Recorridos que la cruzan</span><div class="pg-links">${rutas.slice(0, 6).map(r => `<a href="#/recorrido/${r.id}">${esc(r.title)}</a>`).join('')}</div></div>` : ''}
        <div class="card pg-conc"><span class="lab">Conceptos vivos en la época</span><div class="pg-chips"></div></div>
      </aside></div>
      <nav class="pg-prevnext" aria-label="Épocas vecinas">${prev ? `<a href="#/era/${n - 1}" style="--c:var(--era-${n - 1})"><small>← Época anterior</small><b>${esc(prev.title)}</b><i>${esc(prev.years)}</i></a>` : '<span></span>'}${next ? `<a class="nx" href="#/era/${n + 1}" style="--c:var(--era-${n + 1})"><small>Época siguiente →</small><b>${esc(next.title)}</b><i>${esc(next.years)}</i></a>` : '<span></span>'}</nav>
    </article>`;
    const more = $('[data-more="obras"]', main); if (more) more.onclick = () => { $('.pg-obras', main).innerHTML = core.map(b => `<a href="${bookHref(b.id)}" title="${esc(b.t)}">${coverImg(b)}</a>`).join(''); more.remove(); };
    const gEl = $('.pg-globe', main);
    if (gEl) { const pins = topP.map(([pi, c]) => { const P = S.places[pi]; return { la: P[2], ln: P[3], n: c, id: pi }; }); const f = S.places[topP[0][0]];
      this.B.globes.push(miniGlobe(gEl, { la: f[2], ln: f[3], pins, label: '', pick: p => location.hash = '#/lugar/' + S.places[p.id].slug })); }
    // conceptos del atlas activos en la época
    getJSON('atlas.json').then(A => {
      const e0 = E.y0, e1 = E.y1 ?? NOW; const box = $('.pg-conc', main); if (!box) return;
      const act = A.map(a => [a, parsePeriodo(a.periodo)]).filter(([a, P]) => P && P.y0 < e1 && P.y1 >= e0 && !(P.y1 - P.y0 > 3000 && e0 > 0));
      if (!act.length) { box.remove(); return; }
      box.querySelector('.pg-chips').innerHTML = act.slice(0, 14).map(([a]) => `<a class="chip modo-${a.modo || 'x'} pg-mchip" href="#/atlas/${a.id}"><span aria-hidden="true">${a.icon || ''}</span>${esc(a.label)}</a>`).join('');
    }).catch(() => $('.pg-conc', main)?.remove());
  }
};

// ── LUGAR ──────────────────────────────────────────────────────────────────
export const lugar = {
  name: 'lugar', door: 'tiempo', B: bag(),
  async enter(p, q, main) { await loadEvents(); setEras(); this.render(decodeURIComponent(p[0]), main); },
  update(p, q, main) { this.B.clean(); top0(); this.render(decodeURIComponent(p[0]), main); },
  leave() { this.B.clean(); },
  render(sl, main) {
    const pi = S.placeSlug[sl]; if (pi == null) return notFound(main, 'ese lugar', ['#/tiempo', 'Ir al tiempo']);
    const P = S.places[pi]; const list = (S.byPlace[pi] || []).slice().sort((a, b) => (S.EV[a][2] ?? -1e12) - (S.EV[b][2] ?? -1e12) || a - b);
    const cntB = new Map(), eras = new Map(); for (const i of list) { for (const bi of S.EV[i][7]) cntB.set(bi, (cntB.get(bi) || 0) + 1); eras.set(S.EV[i][8], (eras.get(S.EV[i][8]) || 0) + 1); }
    const topB = [...cntB].sort((a, b) => b[1] - a[1]).slice(0, 8);
    // cercanos (≤ 120 km)
    const R = 6371, rad = Math.PI / 180, dist = (a, b) => { const dl = (b[2] - a[2]) * rad, dn = (b[3] - a[3]) * rad; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[2] * rad) * Math.cos(b[2] * rad) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    const near = VAGO.test(P[0]) ? [] : S.places.map((x, j) => [j, x]).filter(([j, x]) => j !== pi && x[4] >= 2 && !VAGO.test(x[0]) && Math.abs(x[2] - P[2]) < 2 && dist(P, x) < 120).sort((a, b) => b[1][4] - a[1][4]).slice(0, 10);
    const tq = '?lugar=' + encodeURIComponent(sl);
    document.title = P[0] + ' — Librería';
    main.innerHTML = `<article class="lugar pg-lugar wrap screen">
      <header class="ent-hd pg-hd2"><div class="minimap pg-globe" role="img" aria-label="Globo centrado en ${esc(P[0])}"></div><div><span class="lab">Lugar${P[1] ? ' · ' + esc(P[1]) : ''} · ${esc(P[2].toFixed(2))}°, ${esc(P[3].toFixed(2))}°</span><h1>${esc(P[0])}</h1>
        <div class="years">${plural(list.length, 'evento', 'eventos')} · ${plural(eras.size, 'época', 'épocas')}</div>
        ${VAGO.test(P[0]) ? `<p class="bio">Este «lugar» es un centroide aproximado: agrupa eventos sin ciudad precisa.</p>` : ''}
        <div class="meta"><a class="btn solid" href="#/tiempo${tq}&lente=todo">Ver en el tiempo →</a>${[...eras].sort((a, b) => a[0] - b[0]).map(([e, c]) => `<a class="chip" data-era style="--era:var(--era-${e})" href="#pg-e${e}">${esc(S.eras[e].short)} <i>${fmtN(c)}</i></a>`).join('')}</div></div></header>
      <div class="ent-body"><div>${secH('Eventos')}<div class="evlist pg-evl"></div><button class="btn pg-more" hidden>Mostrar más</button></div>
      <aside class="lado">
        ${topB.length ? `<div class="card"><span class="lab">Libros que más lo citan</span><ol class="pg-rank sm">${topB.map(([bi, c]) => { const b = S.books[bi]; return `<li><a href="${bookHref(b.id)}">${coverImg(b)}<span><b>${esc(b.t)}</b><small>${esc(b.au[0] || b.a)} · ${plural(c, 'evento', 'eventos')}</small></span></a></li>`; }).join('')}</ol></div>` : ''}
        ${near.length ? `<div class="card"><span class="lab">Cerca de aquí</span><div class="pg-chips">${near.map(([j, x]) => `<a class="chip" href="#/lugar/${x.slug}">${esc(x[0])} <i>${fmtN(x[4])}</i></a>`).join('')}</div></div>` : ''}
      </aside></div></article>`;
    this.B.globes.push(miniGlobe($('.pg-globe', main), { la: P[2], ln: P[3], zoom: 1.15, label: '', pins: near.map(([j, x]) => ({ la: x[2], ln: x[3], n: x[4], id: j })), pick: p => location.hash = '#/lugar/' + S.places[p.id].slug }));
    // lista por era, paginada (50 por tanda); saltar a una era reinicia la lista desde ahí
    let shown = 0, lastEra = -1, from = 0; const box = $('.pg-evl', main), more = $('.pg-more', main);
    const page = () => {
      let h = ''; const end = Math.min(list.length, shown + 50); let lastY = null;
      if (shown === from && from > 0) h += `<button class="btn ghost pg-desde">↑ Ver desde el principio</button>`;
      for (let k = shown; k < end; k++) {
        const e = ev(list[k]);
        if (e.era !== lastEra) { lastEra = e.era; h += `<h4 class="pg-erah" id="pg-e${e.era}" style="--c:var(--era-${e.era})"><a href="#/era/${e.era}">${esc(S.eras[e.era].title)}</a> <small>${esc(S.eras[e.era].years)}</small></h4>`; lastY = null; }
        const yl = e.yn == null ? e.y : yearText(String(e.yn), e.yn);
        if (yl !== lastY) { h += `<div class="yh" style="--era:var(--era-${e.era})"><b>${esc(yl)}</b></div>`; lastY = yl; }
        h += evRow(e, tq);
      }
      box.insertAdjacentHTML('beforeend', h); shown = end;
      more.hidden = shown >= list.length; more.textContent = `Mostrar más (${fmtN(list.length - shown)} restantes)`;
    };
    const restart = k => { box.innerHTML = ''; shown = from = k; lastEra = -1; page(); };
    more.onclick = page; page();
    $('.pg-lugar', main).addEventListener('click', e => {
      if (e.target.closest('.pg-desde')) { restart(0); box.scrollIntoView({ block: 'start' }); return; }
      const a = e.target.closest('a[href^="#pg-e"]'); if (!a) return; e.preventDefault();
      let t = $(a.getAttribute('href'), main);
      if (!t) { const er = +a.getAttribute('href').slice(5); const k = list.findIndex(i => S.EV[i][8] === er); if (k < 0) return; restart(k); t = $(a.getAttribute('href'), main); }
      t && t.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
    });
  }
};

// ── AUTORES ────────────────────────────────────────────────────────────────
const SURN = { 'ernesto-che-guevara': 'Guevara', 'paco-ignacio-taibo-ii': 'Taibo', 'mao-zedong': 'Mao', 'deng-xiaoping': 'Deng', 'xi-jinping': 'Xi', 'v-i-lenin': 'Lenin', 'w-e-b-du-bois': 'Du Bois', 'martin-luther-king': 'King', 'kim-il-sung': 'Kim', 'ho-chi-minh': 'Ho' };
const PART = /^(de|del|la|las|los|von|van|der|da|do|dos|y|e)$/i;
export function surname(a) {
  if (SURN[a.k]) return SURN[a.k];
  const t = a.name.replace(/\([^)]*\)/g, '').split(/\s+/).filter(w => w && !/^[A-Z]\.$|^[A-Z]\.[A-Z]\.?$/.test(w) && !PART.test(w) && !/^(II|III|Jr\.?|Sr\.?)$/.test(w));
  if (t.length === 3 && /[áéíóúñ]/i.test(a.name)) return t[1];
  if (t.length >= 4) return t[2];
  return t[t.length - 1] || a.name;
}
const initials = n => n.split(/\s+/).filter(w => /^[A-ZÁÉÍÓÚÑ]/.test(w)).slice(0, 2).map(w => w[0]).join('');
const autorIt = a => `<a class="autor-it" href="#/autor/${a.k}">${a.img ? `<img src="${esc(a.img)}" alt="" loading="lazy" width="52" height="52">` : `<span class="pg-ini" aria-hidden="true">${esc(initials(a.name))}</span>`}<div><b>${esc(a.name)}</b><small>${[a.years, plural(a.books.length, 'libro', 'libros')].filter(Boolean).join(' · ')}</small></div></a>`;
export const autores = {
  name: 'autores', door: 'libros',
  async enter(p, q, main) {
    await loadCore();
    const all = Object.values(S.A).map(a => ({ ...a, sk: norm(surname(a)) })).sort((a, b) => a.sk.localeCompare(b.sk, 'es'));
    const letters = [...new Set(all.map(a => a.sk[0].toUpperCase()))];
    const st = { L: q.l || '', f: '', n: 120, ret: false };
    document.title = 'Autores — Librería';
    main.innerHTML = `<article class="pg-autores wrap screen"><header class="ent-hd pg-hd1"><div><span class="lab">Índice · ${fmtN(all.length)} autores · ${all.filter(a => a.img).length} con retrato</span><h1>Autores</h1><p class="bio">Las voces de la biblioteca, por apellido. Cada una lleva a sus obras y a los eventos que sostienen sus citas en la línea del tiempo.</p></div></header>
      <div class="pg-tools"><input type="search" class="pg-q" placeholder="Filtrar por nombre…" aria-label="Filtrar autores" autocomplete="off"><button class="chip pg-ret" aria-pressed="false">Con retrato</button></div>
      <nav class="az" aria-label="Índice alfabético"><a href="#/autores" data-l="" class="on">Todos</a>${letters.map(l => `<a href="#/autores?l=${l}" data-l="${l}">${l}</a>`).join('')}</nav>
      <div class="autores pg-list"></div><button class="btn pg-more" hidden>Mostrar más</button><p class="empty pg-none" hidden>Nadie con ese nombre.</p></article>`;
    const draw = () => {
      const f = norm(st.f).trim();
      const L = all.filter(a => (!st.L || a.sk[0].toUpperCase() === st.L) && (!f || norm(a.name).includes(f)) && (!st.ret || a.img));
      $('.pg-list', main).innerHTML = L.slice(0, st.n).map(autorIt).join('');
      const m = $('.pg-more', main); m.hidden = L.length <= st.n; m.textContent = `Mostrar más (${fmtN(L.length - st.n)})`;
      $('.pg-none', main).hidden = !!L.length;
      $$('.az a', main).forEach(a => a.classList.toggle('on', a.dataset.l === st.L));
    };
    $('.pg-q', main).addEventListener('input', debounce(e => { st.f = e.target.value; st.n = 120; draw(); }, 120));
    $('.pg-ret', main).onclick = e => { st.ret = !st.ret; e.currentTarget.setAttribute('aria-pressed', st.ret); draw(); };
    $('.pg-more', main).onclick = () => { st.n += 120; draw(); };
    $('.az', main).addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); st.L = a.dataset.l; st.n = 120; history.replaceState(null, '', a.getAttribute('href')); draw(); });
    draw();
  }
};

// ── AUTOR ──────────────────────────────────────────────────────────────────
export const autor = {
  name: 'autor', door: 'libros', B: bag(),
  async enter(p, q, main) { await loadCore(); setEras(); await this.render(decodeURIComponent(p[0]), main); },
  async update(p, q, main) { this.B.clean(); top0(); await this.render(decodeURIComponent(p[0]), main); },
  leave() { this.B.clean(); },
  async render(k, main) {
    let a = S.A[k]; if (!a) { const kk = slug(commonFull(k.replace(/-/g, ' '))); a = S.A[kk] || Object.values(S.A).find(x => norm(x.name).replace(/\s+/g, '-') === k); }
    if (!a) return notFound(main, 'a ese autor', ['#/autores', 'Ver el índice de autores']);
    const obras = a.books.map(id => S.B[id]).filter(Boolean).sort((x, y) => (x.y || 0) - (y.y || 0));
    const bset = new Set(obras.map(b => b.i));
    const rutas = S.rutas.filter(r => r.steps.some(s => a.books.includes(s.b)));
    const eraN = new Map(); obras.forEach(b => eraN.set(b.er, (eraN.get(b.er) || 0) + 1)); const domE = [...eraN].sort((x, y) => y[1] - x[1])[0]?.[0];
    document.title = a.name + ' — Librería';
    const ne0 = obras.reduce((s, b) => s + (b.ne || 0), 0);
    main.innerHTML = `<article class="autor wrap screen">
      <header class="ent-hd">${a.img ? `<img class="retrato" src="${esc(a.img)}" alt="Retrato de ${esc(a.name)}" width="150" height="180">` : `<span class="retrato pg-ini big" aria-hidden="true">${esc(initials(a.name))}</span>`}<div><span class="lab">Autor · ${plural(obras.length, 'libro', 'libros')} · <span class="pg-ne">${fmtN(ne0)}</span> entradas en el tiempo</span><h1>${esc(a.name)}</h1>${a.years ? `<div class="years">${esc(a.years)}</div>` : ''}${a.bio ? `<p class="bio">${esc(a.bio)}</p>` : ''}
        <div class="meta"><a class="chip" href="#/tiempo?autor=${a.k}&lente=todo">▶ Ver en el tiempo</a>${domE != null ? `<a class="chip" data-era style="--era:var(--era-${domE})" href="#/era/${domE}">${esc(S.eras[domE].short)}</a>` : ''}${rutas.slice(0, 4).map(r => `<a class="chip" href="#/recorrido/${r.id}">Recorrido · ${esc(clip(r.title, 34))}</a>`).join('')}</div></div></header>
      <div class="ent-body"><div>
        ${secH('Obras · ' + obras.length)}<div class="obras">${obras.map(b => `<a href="${bookHref(b.id)}">${coverImg(b).replace(/<\/span>$/, `<span class="cv-cap">${esc(b.t)}${b.y ? `<br><small>${esc(b.y)}</small>` : ''}</span></span>`)}</a>`).join('')}</div>
        <div class="pg-tl"><div class="boot-in"><span class="spin"></span> Buscando sus citas en el tiempo…</div></div>
      </div><aside class="lado">
        ${rutas.length ? `<div class="card"><span class="lab">Está en ${plural(rutas.length, 'recorrido', 'recorridos')}</span><div class="pg-links">${rutas.map(r => `<a href="#/recorrido/${r.id}">${esc(r.title)}<small>${r.steps.length} pasos</small></a>`).join('')}</div></div>` : ''}
        <div class="card pg-otros" hidden><span class="lab">Otras voces de la época</span><div class="autores" style="grid-template-columns:1fr"></div></div>
      </aside></div></article>`;
    // otras voces de la misma era dominante
    if (domE != null) { const ot = Object.values(S.A).filter(x => x.k !== a.k && x.img && x.books.some(id => S.B[id]?.er === domE)).slice(0, 4);
      if (ot.length) { const c = $('.pg-otros', main); c.hidden = false; c.querySelector('.autores').innerHTML = ot.map(autorIt).join(''); } }
    await loadEvents(); if (!main.isConnected) return;
    const set = new Set(); for (const b of obras) for (const i of S.byBook[b.i] || []) set.add(i);
    const list = [...set].sort((x, y) => (S.EV[x][2] ?? -1e12) - (S.EV[y][2] ?? -1e12) || x - y);
    $('.pg-ne', main).textContent = fmtN(list.length);
    const box = $('.pg-tl', main); if (!box) return;
    if (!list.length) { box.innerHTML = ''; return; }
    box.innerHTML = secH(`Este autor en la línea del tiempo · ${fmtN(list.length)}`) + `<p class="pg-note">Eventos que sostienen sus citas. <a class="ref" href="#/tiempo?autor=${a.k}&lente=todo">Recorrerlos en el tiempo →</a></p><div class="pg-acites"></div><button class="btn pg-more" hidden></button>`;
    let shown = 0; const more = $('.pg-more', box), wrap = $('.pg-acites', box);
    const page = () => {
      const end = Math.min(list.length, shown + 40); let h = '';
      for (let k = shown; k < end; k++) { const e = ev(list[k]);
        h += `<article class="pg-acite" data-i="${list[k]}" style="--era:var(--era-${e.era})"><div class="pg-ay"><b>${esc(e.yn == null ? e.y : yearText(String(e.yn), e.yn))}</b><small>${esc(fechaCorta(e))}</small></div><div><a class="t" href="${evHref(e.id)}?autor=${a.k}&lente=todo">${esc(e.t)}</a>${e.place ? `<small class="pl">${esc(e.place[0])}</small>` : ''}<div class="q"><span class="sk line" style="width:90%"></span><span class="sk line" style="width:60%"></span></div></div></article>`; }
      wrap.insertAdjacentHTML('beforeend', h); const fresh = $$('.pg-acite:not([data-l])', wrap); fresh.forEach(x => x.dataset.l = 1);
      lazy(this.B, fresh, async el => { const i = +el.dataset.i; const d = await evDetail(i).catch(() => ({})); const C = (d.c || []).filter(c => bset.has(c[0])); const qd = el.querySelector('.q'); if (!C.length) { qd.remove(); return; }
        const c = C[0], b = S.books[c[0]]; qd.innerHTML = `<blockquote>“${esc(c[1])}”</blockquote><div class="src"><a href="${bookHref(b.id)}"><i>${esc(b.t)}</i></a> ${pdfLink(b, c[2], c[3], 'PDF')}${C.length > 1 ? ` <span class="pg">+${C.length - 1}</span>` : ''}</div>`; });
      shown = end; more.hidden = shown >= list.length; more.textContent = `Mostrar más (${fmtN(list.length - shown)} restantes)`;
    };
    more.onclick = page; page();
  }
};

// ── BUSCAR ─────────────────────────────────────────────────────────────────
let warmed = false;
const ICO = { evento: '', lugar: '⌖', concepto: '◐', era: '◷', estante: '▤', recorrido: '→', cita: '❝', ir: '↦' };
function resIt(it) {
  const ic = it.k === 'libro' && it.b ? `<span class="pg-th">${coverImg(it.b)}</span>` : it.img ? `<img class="pg-av" src="${esc(it.img)}" alt="" loading="lazy" width="44" height="44">` : `<span class="pg-ic k-${it.k}"${it.era != null ? ` style="--era:var(--era-${it.era})"` : ''} aria-hidden="true">${ICO[it.k] ?? (it.k === 'autor' ? esc(initials(it.t)) : '')}</span>`;
  return `<a class="it" href="${esc(it.h)}">${ic}<span><b>${esc(it.t)}</b>${it.s ? `<small>${esc(it.s)}</small>` : ''}</span></a>`;
}
export const buscar = {
  name: 'buscar', door: '',
  async enter(p, q, main) { setEras(); await this.render(p, q, main); },
  async update(p, q, main) { await this.render(p, q, main, true); },
  async render(p, q, main, upd) {
    const qq = decodeURIComponent(p[0]).trim(); const tab = q.g || '';
    if (!upd || !$('.pg-buscar', main)) {
      main.innerHTML = `<article class="pg-buscar wrap screen"><header class="pg-shd"><span class="lab">Buscar</span><form class="pg-sform" role="search"><input type="search" class="pg-sq" value="${esc(qq)}" aria-label="Buscar en toda la biblioteca" autocomplete="off" spellcheck="false"><button class="btn solid" type="submit">Buscar</button></form></header><nav class="pg-tabs" role="tablist" aria-label="Tipos de resultado"></nav><div class="results" aria-live="polite"><div class="boot-in"><span class="spin"></span> Buscando…</div></div></article>`;
      $('.pg-sform', main).addEventListener('submit', e => { e.preventDefault(); const v = $('.pg-sq', main).value.trim(); if (v) location.hash = '#/buscar/' + encodeURIComponent(v); });
    } else if ($('.pg-sq', main).value !== qq && document.activeElement !== $('.pg-sq', main)) $('.pg-sq', main).value = qq;
    document.title = '«' + qq + '» — Buscar · Librería';
    if (this.qq !== qq) {
      await loadCore(); await getJSON('atlas.json').catch(() => {});
      if (!warmed) { await search('a').catch(() => {}); warmed = true; }   // calienta índices (lugares y atlas entran después del primer uso)
      this.res = await search(qq, { all: true }); this.qq = qq; this.lim = {};
    }
    const G = this.res.groups.filter(g => g.k !== 'ir'), ir = this.res.groups.find(g => g.k === 'ir');
    const total = G.reduce((s, g) => s + g.items.length, 0);
    const cap = n => n >= 400 ? fmtN(n) + '+' : fmtN(n);
    $('.pg-tabs', main).innerHTML = G.length ? `<a role="tab" href="#/buscar/${encodeURIComponent(qq)}" aria-selected="${!tab}" class="chip${!tab ? ' on' : ''}">Todo <i>${cap(total)}</i></a>` + G.map(g => `<a role="tab" href="#/buscar/${encodeURIComponent(qq)}?g=${g.k}" aria-selected="${tab === g.k}" class="chip${tab === g.k ? ' on' : ''}">${esc(g.name)} <i>${cap(g.items.length)}</i></a>`).join('') : '';
    const R = $('.results', main);
    if (!G.length && !ir) { R.innerHTML = `<div class="empty"><div class="glyph">∅</div><h3>Nada con «${esc(qq)}»</h3><p>Prueba con menos letras, sin acentos, o entre comillas para buscar una frase en las citas.</p></div>`; return; }
    const show = tab ? G.filter(g => g.k === tab) : G;
    R.innerHTML = (ir && !tab ? `<div class="grp">${ir.items.map(resIt).join('')}</div>` : '') + show.map(g => {
      const n = tab ? (this.lim[g.k] || 50) : 6;
      return `<section class="grp" data-k="${g.k}"><h3>${esc(g.name)} · ${cap(g.items.length)}</h3><div class="${g.k === 'libro' || g.k === 'autor' ? 'pg-rgrid' : ''}">${g.items.slice(0, n).map(resIt).join('')}</div>${g.items.length > n ? (tab ? `<button class="btn pg-more" data-k="${g.k}">Mostrar más (${fmtN(g.items.length - n)})</button>` : `<a class="btn ghost pg-all" href="#/buscar/${encodeURIComponent(qq)}?g=${g.k}">Ver ${cap(g.items.length)} ${esc(g.name.toLowerCase())} →</a>`) : ''}</section>`;
    }).join('');
    R.onclick = e => { const b = e.target.closest('.pg-more'); if (!b) return; this.lim[b.dataset.k] = (this.lim[b.dataset.k] || 50) + 50; this.render(p, q, main, true); };
    if (upd) top0();
  },
  leave() { this.qq = null; }
};

// ── HOY ────────────────────────────────────────────────────────────────────
const pad = n => String(n).padStart(2, '0');
export const hoy = {
  name: 'hoy', get door() { return isMobile() ? 'mas' : ''; },
  async enter(p, q, main) { setEras(); await this.render(p, main); },
  async update(p, q, main) { await this.render(p, main); },
  async render(p, main) {
    const t = new Date(); let m = t.getMonth() + 1, d = t.getDate();
    if (p[0]) { const [mm, dd] = p[0].split('-').map(Number); if (mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) { m = mm; d = dd; } }
    const D = new Date(2024, m - 1, d); m = D.getMonth() + 1; d = D.getDate();   // 2024: bisiesto, admite 29 de febrero
    const prev = new Date(2024, m - 1, d - 1), next = new Date(2024, m - 1, d + 1);
    const isToday = m === t.getMonth() + 1 && d === t.getDate();
    const key = (x) => pad(x.getMonth() + 1) + '-' + pad(x.getDate());
    document.title = `${d} de ${MESES[m - 1]} en la historia — Librería`;
    main.innerHTML = `<article class="pg-hoy wrap narrow screen"><header class="pg-hoyhd"><span class="lab">${isToday ? 'Hoy en la historia' : 'Un día en la historia'}</span>
      <div class="pg-day"><a class="btn icon round" href="#/hoy/${key(prev)}" aria-label="Día anterior">‹</a><h1>${d} de ${MESES[m - 1]}</h1><a class="btn icon round" href="#/hoy/${key(next)}" aria-label="Día siguiente">›</a></div>
      <div class="pg-pick"><label class="sr-only" for="pg-d">Día</label><select id="pg-d">${Array.from({ length: new Date(2024, m, 0).getDate() }, (_, i) => `<option value="${i + 1}"${i + 1 === d ? ' selected' : ''}>${i + 1}</option>`).join('')}</select><label class="sr-only" for="pg-m">Mes</label><select id="pg-m">${MESES.map((x, i) => `<option value="${i + 1}"${i + 1 === m ? ' selected' : ''}>${x}</option>`).join('')}</select>${isToday ? '' : '<a class="chip" href="#/hoy">Volver a hoy</a>'}</div></header>
      <div class="pg-hoyl"><div class="boot-in"><span class="spin"></span></div></div></article>`;
    const go = () => { const mm = +$('#pg-m', main).value, dd = Math.min(+$('#pg-d', main).value, new Date(2024, mm, 0).getDate()); location.hash = '#/hoy/' + pad(mm) + '-' + pad(dd); };
    $('#pg-d', main).addEventListener('change', go); $('#pg-m', main).addEventListener('change', go);
    const [H] = await Promise.all([getJSON(`hoy/${pad(m)}.json`).catch(() => ({})), loadEvents()]);
    const ids = (H[pad(d)] || H[String(d)] || []).map(r => evById(Array.isArray(r) ? r[0] : r)).filter(i => i != null).sort((a, b) => (S.EV[a][2] ?? 0) - (S.EV[b][2] ?? 0));
    const L = $('.pg-hoyl', main); if (!L) return;
    L.innerHTML = ids.length ? `<p class="pg-note">${plural(ids.length, 'evento ocurrió', 'eventos ocurrieron')} un ${d} de ${MESES[m - 1]}.</p><ol class="pg-hoyev">${ids.map(i => { const e = ev(i); return `<li style="--era:var(--era-${e.era})"><a href="${evHref(e.id)}"><span class="y">${esc(e.yn == null ? e.y : yearText(String(e.yn), e.yn))}</span><span class="t"><b>${esc(e.t)}</b><small>${[e.place && e.place[0], S.eras[e.era].short, e.books.length ? plural(e.books.length, 'libro', 'libros') : ''].filter(Boolean).map(esc).join(' · ')}</small></span></a></li>`; }).join('')}</ol>`
      : `<div class="empty"><div class="glyph">◌</div><h3>Ningún evento fechado este día</h3><p>Prueba con el día anterior o el siguiente.</p></div>`;
  }
};

// ── MÁS (menú móvil) ───────────────────────────────────────────────────────
const IC = {
  atlas: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/>',
  rec: '<path d="M4 18c4 0 4-12 8-12s4 12 8 12"/><circle cx="4" cy="18" r="1.5"/><circle cx="20" cy="18" r="1.5"/>',
  aut: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  hoy: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  era: '<path d="M3 18h18M6 18V9M10 18V5M14 18v-7M18 18V8"/>',
  tema: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  voz: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/>',
  cla: '<path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 2.5 15.5-3.5 1z"/>'
};
const ico = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg>`;
function voicePanel() {
  const vs = listVoices(); const cur = JSON.parse(localStorage.getItem('v3-voces') || '{}');
  const roles = [['fecha', 'Fecha'], ['titulo', 'Título'], ['detalle', 'Detalle'], ['cita', 'Citas']];
  const d = document.createElement('div'); d.className = 'sheet voices on'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Voces');
  d.innerHTML = `<div class="sheet-back"></div><div class="sheet-box"><h3>Voces de la narración</h3>${vs.length ? roles.map(([k, n]) => `<label>${n}<select data-r="${k}"><option value="">Automática</option>${vs.map(v => `<option${cur[k] === v.name ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`).join('') : '<p>Este navegador no tiene voces instaladas; la narración avanza sola por tiempo de lectura.</p>'}<button class="btn">Listo</button></div>`;
  document.body.append(d);
  const close = () => { d.remove(); removeEventListener('keydown', esc_); };
  const esc_ = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', esc_);
  d.addEventListener('change', e => { const s = e.target.closest('select'); if (!s) return; cur[s.dataset.r] = s.value; localStorage.setItem('v3-voces', JSON.stringify(cur)); });
  d.querySelector('.sheet-back').onclick = close; d.querySelector('.btn').onclick = close; d.querySelector('select,.btn').focus();
}
export const mas = {
  name: 'mas', door: 'mas',
  async enter(p, q, main) {
    await loadCore(); setEras();
    const t = new Date(), nR = S.rutas.length, nA = Object.keys(S.A).length;
    const tema = () => Theme.get() === 'dia' ? 'Día (papel)' : 'Noche (amate)';
    document.title = 'Más — Librería';
    main.innerHTML = `<article class="pg-mas wrap narrow screen"><h1 class="sr-only">Más</h1>
      <nav class="pg-menu" aria-label="Más secciones">
        <a href="#/atlas">${ico('atlas')}<span><b>Atlas</b><small>62 civilizaciones, imperios, sistemas e ideas</small></span><i>›</i></a>
        <a href="#/recorridos">${ico('rec')}<span><b>Recorridos</b><small>${nR} rutas de lectura con razón por paso</small></span><i>›</i></a>
        <a href="#/autores">${ico('aut')}<span><b>Autores</b><small>${nA} voces, de la A a la Z</small></span><i>›</i></a>
        <a href="#/hoy">${ico('hoy')}<span><b>Hoy en la historia</b><small>Lo que pasó un ${t.getDate()} de ${MESES[t.getMonth()]}</small></span><i>›</i></a>
      </nav>
      <h2 class="lab pg-mlab">Épocas</h2><div class="pg-eras">${S.eras.map((e, i) => `<a href="#/era/${i}" style="--c:var(--era-${i})"><b>${esc(e.short)}</b><small>${esc(e.years)}</small></a>`).join('')}</div>
      <h2 class="lab pg-mlab">Ajustes</h2>
      <div class="pg-menu">
        <button type="button" class="pg-tema">${ico('tema')}<span><b>Tema</b><small class="v">${tema()}</small></span><i class="sw" aria-hidden="true"></i></button>
        <button type="button" class="pg-voz">${ico('voz')}<span><b>Voces de la narración</b><small>Una voz para fechas, títulos, detalle y citas</small></span><i>›</i></button>
        <a href="libreria.html?clasica=1">${ico('cla')}<span><b>Versión clásica</b><small>La Librería de siempre (v1)</small></span><i>↗</i></a>
      </div></article>`;
    const tb = $('.pg-tema', main);
    const sync = () => { tb.setAttribute('aria-pressed', Theme.get() === 'dia'); $('.v', tb).textContent = tema(); };
    tb.onclick = () => { Theme.toggle(); sync(); }; sync();
    $('.pg-voz', main).onclick = voicePanel;
  }
};
