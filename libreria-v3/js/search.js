// Búsqueda única e instantánea: libros, autores, estantes, recorridos, conceptos, lugares, eventos y citas.
import { S, getJSON, loadCore, loadEvents, norm, esc, clip, fmtN, ev, fechaLarga, cover, bookHref, evHref, yearText, shortName, $ } from './core.js';

let IX = null, EVN = null, CIT = null, ATL = null;
const words = s => norm(s).split(/[^a-z0-9ñ]+/).filter(Boolean);
async function baseIndex() {
  if (IX) return IX;
  await loadCore();
  IX = [];
  for (const b of S.books) IX.push({ k: 'libro', t: b.t, s: [b.a, b.y].filter(Boolean).join(' · '), h: bookHref(b.id), n: norm(b.t + ' ' + b.a + ' ' + (b.tg || []).join(' ').replace(/_/g, ' ')), tn: norm(b.t), w: 3, b });
  for (const k in S.A) { const a = S.A[k]; IX.push({ k: 'autor', t: a.name, s: a.books.length + (a.books.length === 1 ? ' libro' : ' libros'), h: '#/autor/' + k, n: norm(a.name), tn: norm(a.name), w: 4, img: a.img }); }
  for (const e of S.estantes) IX.push({ k: 'estante', t: e.name, s: 'Estante ' + e.num, h: '#/estante/' + e.id, n: norm(e.name + ' ' + e.desc), tn: norm(e.name), w: 3 });
  for (const r of S.rutas) IX.push({ k: 'recorrido', t: r.title, s: r.steps.length + ' pasos', h: '#/recorrido/' + r.id, n: norm(r.title + ' ' + r.desc), tn: norm(r.title), w: 2 });
  S.eras.forEach((e, i) => IX.push({ k: 'era', t: e.title, s: e.years + ' · ' + fmtN(e.n) + ' eventos', h: '#/era/' + i, n: norm(e.title + ' ' + e.short + ' ' + e.kicker), tn: norm(e.short + ' ' + e.title), w: 3 }));
  getJSON('atlas.json').then(A => { ATL = A; for (const c of A) IX.push({ k: 'concepto', t: c.label, s: [c.periodo, c.group].filter(Boolean).join(' · '), h: '#/atlas/' + c.id, n: norm(c.label + ' ' + (c.keywords || []).join(' ') + ' ' + (c.subregion || '')), tn: norm(c.label), w: 3 }); }).catch(() => {});
  return IX;
}
async function evIndex() {
  if (EVN) return EVN;
  await loadEvents();
  EVN = S.EV.map(r => norm(r[5] + ' ' + (r[6] >= 0 ? S.places[r[6]][0] : '') + ' ' + r[1]));
  // lugares (con ≥2 eventos)
  S.places.forEach((p, i) => { if (p[4] >= 2) IX.push({ k: 'lugar', t: p[0], s: fmtN(p[4]) + ' eventos', h: '#/lugar/' + p.slug, n: norm(p[0]), tn: norm(p[0]), w: 2 + Math.min(2, Math.log10(p[4])) }); });
  return EVN;
}
async function citIndex() { if (CIT) return CIT; const c = await getJSON('citas.json'); CIT = c.map(r => [r, norm(r[1])]); return CIT; }

function score(it, q, toks) {
  if (!toks.every(t => it.n.includes(t))) return 0;
  let s = it.w;
  if (it.tn === q) s += 30; else if (it.tn.startsWith(q)) s += 18;
  for (const t of toks) { if (new RegExp('(^|[^a-z0-9])' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(it.tn)) s += 6; else if (it.tn.includes(t)) s += 2; }
  return s;
}
export async function search(qRaw, opt = {}) {
  const q = norm(qRaw).trim(); if (!q) return { groups: [] };
  await baseIndex();
  const quoted = /^["“«].+/.test(qRaw.trim());
  const toks = words(q.replace(/["“”«»]/g, ''));
  const out = [];
  // año o rango → saltar al tiempo
  const ym = qRaw.trim().match(/^(-?\d{1,4})(?:\s*(a\.?\s*c\.?))?$/i);
  if (ym) { const y = ym[2] ? -Math.abs(+ym[1]) : +ym[1]; out.push({ k: 'ir', t: 'Ir a ' + yearText(String(y), y) + ' en la línea del tiempo', h: '#/tiempo/' + y, s: '' }); }
  const lim = opt.all ? 400 : 5;
  const EN = await evIndex();   // también indexa los lugares
  const groups = {};
  if (!quoted) {
    const sc = IX.map(it => [score(it, q, toks), it]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]);
    for (const [, it] of sc) { const g = groups[it.k] ||= []; if (g.length < lim) g.push(it); }
  }
  // eventos
  if (!quoted) {
    const hits = [];
    for (let i = 0; i < EN.length && hits.length < (opt.all ? 600 : 60); i++) if (toks.every(t => EN[i].includes(t))) hits.push(i);
    const tq = toks.join(' ');
    hits.sort((a, b) => (norm(S.EV[b][5]).includes(tq) - norm(S.EV[a][5]).includes(tq)) || (S.EV[b][7].length - S.EV[a][7].length));
    groups.evento = hits.slice(0, opt.all ? 600 : 6).map(i => { const e = ev(i); return { k: 'evento', t: e.t, s: fechaLarga(e) + (e.place ? ' · ' + e.place[0] : ''), h: evHref(e.id), era: e.era }; });
    // re-ordenar lugares que entraron después
    if (groups.lugar) groups.lugar.sort((a, b) => b.w - a.w);
  }
  if (quoted || opt.all || toks.join('').length >= 4) {
    const C = await citIndex(); const tq = toks.join(' '); const hits = [];
    for (const [r, n] of C) { if (quoted ? n.includes(tq) : toks.every(t => n.includes(t))) { hits.push(r); if (hits.length >= (opt.all ? 300 : 4)) break; } }
    groups.cita = hits.map(r => { const b = S.B[r[0]]; return { k: 'cita', t: '“' + clip(r[1], 150) + '”', s: b ? shortName(b.au[0] || b.a) + ', ' + b.t + (r[2] ? ' · ' + r[2] : '') : r[0], h: bookHref(r[0]) + '?cita=' + encodeURIComponent(r[1].slice(0, 40)) }; });
  }
  if (quoted && !(groups.cita && groups.cita.length)) return search(qRaw.replace(/["“”«»]/g, ''), opt);
  const ORDER = ['ir', 'libro', 'autor', 'evento', 'lugar', 'concepto', 'era', 'estante', 'recorrido', 'cita'];
  const NAMES = { ir: '', libro: 'Libros', autor: 'Autores', evento: 'Eventos', lugar: 'Lugares', concepto: 'Atlas', era: 'Épocas', estante: 'Estantes', recorrido: 'Recorridos', cita: 'Citas' };
  if (out.length) groups.ir = out;
  return { groups: ORDER.filter(k => groups[k] && groups[k].length).map(k => ({ k, name: NAMES[k], items: groups[k] })) };
}
export const warmSearch = () => baseIndex().then(evIndex);
export function itemHTML(it, i) {
  const ic = it.k === 'libro' && it.b ? `<img class="th" src="${esc(cover(it.b))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : it.img ? `<img class="th round" src="${esc(it.img)}" alt="" loading="lazy">` : `<span class="ic k-${it.k}"${it.era != null ? ` style="--era:var(--era-${it.era})"` : ''}></span>`;
  return `<a class="pr-item" role="option" id="pr-${i}" href="${esc(it.h)}" data-i="${i}">${ic}<span class="tx"><b>${esc(it.t)}</b>${it.s ? `<small>${esc(it.s)}</small>` : ''}</span></a>`;
}
// ── paleta ⌘K ──────────────────────────────────────────────────────────────
let pal = null;
export function openPalette(initial = '') {
  if (!pal) {
    pal = document.createElement('div'); pal.className = 'palette'; pal.setAttribute('role', 'dialog'); pal.setAttribute('aria-modal', 'true'); pal.setAttribute('aria-label', 'Buscar');
    pal.innerHTML = `<div class="pal-back"></div><div class="pal-box"><div class="pal-in"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input type="search" placeholder="Libro, autor, evento, lugar, año, &quot;cita&quot;…" aria-label="Buscar" autocomplete="off" spellcheck="false" role="combobox" aria-controls="pal-res" aria-expanded="true"><kbd>Esc</kbd></div><div class="pal-res" id="pal-res" role="listbox"></div><div class="pal-foot"><span>↑↓ moverse · Enter abrir · <b>1913</b> salta al año · <b>"frase"</b> busca en citas</span></div></div>`;
    document.body.append(pal);
    const inp = pal.querySelector('input'), res = pal.querySelector('.pal-res');
    let sel = 0, items = [], tok = 0;
    const draw = async () => {
      const my = ++tok, v = inp.value;
      if (!v.trim()) { res.innerHTML = `<p class="pal-hint">Prueba: <a href="#" data-q="Zapata">Zapata</a> · <a href="#" data-q="1913">1913</a> · <a href="#" data-q="Querétaro">Querétaro</a> · <a href="#" data-q="plusvalía">plusvalía</a> · <a href="#" data-q="Dussel">Dussel</a></p>`; items = []; return; }
      const r = await search(v); if (my !== tok) return;
      items = []; let h = '';
      for (const g of r.groups) { h += g.name ? `<div class="pal-g">${esc(g.name)}</div>` : ''; for (const it of g.items) h += itemHTML(it, items.push(it) - 1); }
      if (v.trim().length > 1) h += `<a class="pal-all" href="#/buscar/${encodeURIComponent(v.trim())}">Ver todos los resultados de «${esc(v.trim())}» →</a>`;
      res.innerHTML = h || `<p class="pal-hint">Nada con «${esc(v)}». Prueba con menos letras o sin acentos.</p>`;
      sel = 0; mark();
    };
    const mark = () => { pal.querySelectorAll('.pr-item').forEach(a => a.classList.toggle('sel', +a.dataset.i === sel)); const a = pal.querySelector(`#pr-${sel}`); if (a) { a.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', a.id); } };
    inp.addEventListener('input', () => draw());
    inp.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); mark(); e.preventDefault(); }
      else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); mark(); e.preventDefault(); }
      else if (e.key === 'Enter') { e.preventDefault(); const it = items[sel]; if (it) { closePalette(); location.hash = it.h; } else if (inp.value.trim()) { closePalette(); location.hash = '#/buscar/' + encodeURIComponent(inp.value.trim()); } }
      else if (e.key === 'Escape') closePalette();
    });
    res.addEventListener('click', e => { const q = e.target.closest('[data-q]'); if (q) { e.preventDefault(); inp.value = q.dataset.q; draw(); inp.focus(); return; } if (e.target.closest('a')) closePalette(); });
    pal.querySelector('.pal-back').addEventListener('click', closePalette);
    pal._draw = draw; pal._inp = inp;
    baseIndex(); setTimeout(evIndex, 50);
  }
  pal._prev = document.activeElement;
  pal.classList.add('on'); document.body.classList.add('modal');
  pal._inp.value = initial; pal._draw(); setTimeout(() => pal._inp.focus(), 10);
}
export function closePalette() { if (!pal) return; pal.classList.remove('on'); document.body.classList.remove('modal'); pal._prev?.focus?.(); }
export const paletteOpen = () => pal?.classList.contains('on');
