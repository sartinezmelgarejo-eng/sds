// Tiempo + Mundo: lista virtualizada · globo · tarjeta · citas · espectro · narración.
import { S, $, $$, esc, norm, slug, fmtN, clip, loadEvents, ev, evDetail, evById, fechaLarga, fechaCorta, yearText, eraOfYear, bookHref, authorHref, pdfLink, cover, shortName, debounce, isMobile, REDUCED, getJSON, toast } from '../core.js';
import { Globe } from '../globe.js';
import { stars } from '../engine.js';
import { speak, stop, keepAwake, getRate, setRate, hasVoice, listVoices } from '../narr.js';

const ROW = 82, YR = 62;
const NEAR_MX = new Set(['MX', 'US', 'GT', 'BZ', 'CU', 'ES', 'FR', 'VA', 'HN', 'SV', 'NI']);
let T = null;   // estado de la vista
const VAGO = /^(m[eé]xico|europa|china|ee\.?\s?uu\.?|estados unidos|africa|asia|am[eé]rica|global|mundo|centroam[eé]rica)$/i;

function filterList(F) {
  let idx;
  const by = arr => arr ? arr.slice() : [];
  if (F.libro && S.B[F.libro]) idx = by(S.byBook[S.B[F.libro].i]);
  else if (F.autor && S.A[F.autor]) { const set = new Set(); for (const id of S.A[F.autor].books) for (const i of S.byBook[S.B[id].i] || []) set.add(i); idx = [...set].sort((a, b) => a - b); }
  else if (F.ruta) { const r = S.rutas.find(x => x.id === F.ruta); const set = new Set(); for (const s of r ? r.steps : []) { const b = S.B[s.b]; if (b) for (const i of S.byBook[b.i] || []) set.add(i); } idx = [...set].sort((a, b) => a - b); }
  else if (F.lugar != null && S.placeSlug[F.lugar] != null) idx = by(S.byPlace[S.placeSlug[F.lugar]]);
  else idx = S.EV.map((_, i) => i);
  if (F.lente !== 'todo' && !F.libro && !F.autor && !F.ruta && F.lugar == null) idx = idx.filter(i => { const r = S.EV[i]; if (r[6] < 0) return r[9] !== 'mu'; const pa = S.places[r[6]][1]; return pa === 'MX' || (r[9] === 'me' && NEAR_MX.has(pa)); });
  if (F.desde != null) idx = idx.filter(i => S.EV[i][2] != null && S.EV[i][2] >= F.desde && S.EV[i][2] <= F.hasta);
  if (F.q) { const toks = norm(F.q).split(/\s+/).filter(Boolean); idx = idx.filter(i => { const r = S.EV[i]; const n = norm(r[5] + ' ' + (r[6] >= 0 ? S.places[r[6]][0] : '') + ' ' + r[1]); return toks.every(t => n.includes(t)); }); }
  return idx;
}
function buildRows(list) {
  const rows = []; let y = 0, lastY = null, lastEra = null;
  for (let k = 0; k < list.length; k++) {
    const r = S.EV[list[k]]; const yy = r[2] == null ? r[1] : Math.trunc(r[2]);
    if (yy !== lastY) {
      let n = 0; for (let j = k; j < list.length; j++) { const r2 = S.EV[list[j]]; if ((r2[2] == null ? r2[1] : Math.trunc(r2[2])) !== yy) break; n++; }
      rows.push({ h: 1, y, yy, era: r[8], n, newEra: r[8] !== lastEra, lab: r[2] == null ? r[1] : yearText(String(yy), yy) }); y += YR; lastY = yy; lastEra = r[8];
    }
    rows.push({ k, y }); y += ROW;
  }
  return { rows, H: y };
}
function html(F) {
  return `<canvas id="stars" class="stars" aria-hidden="true"></canvas><section class="tl" aria-label="Línea del tiempo">
  <aside class="tl-list" aria-label="Eventos">
    <div class="tl-tools"><input class="tl-q" type="search" placeholder="Filtrar eventos…" aria-label="Filtrar eventos" value="${esc(F.q || '')}">
      <button class="chip lente${F.lente !== 'todo' ? ' on' : ''}" data-lente="mx" title="Solo lo que pasa en México o le toca directo">MX</button><button class="chip lente${F.lente === 'todo' ? ' on' : ''}" data-lente="todo" title="Todo: México y el mundo">Todo</button>
      <div class="tl-filters"></div></div>
    <div class="tl-densa" hidden></div>
    <div class="tl-scroll" tabindex="0" aria-label="Lista de eventos"><div class="tl-sizer"></div></div>
    <button class="tl-listclose" aria-label="Cerrar lista">×</button>
  </aside>
  <div class="tl-stage">
    <div class="globe" role="img" aria-label="Globo con los lugares de los eventos"><canvas class="g-gl"></canvas><canvas class="g-ov"></canvas></div>
    <article class="tl-card" aria-live="polite"></article>
    <div class="ruta-banner" hidden></div>
    <button class="tl-listbtn" aria-label="Ver la lista de eventos"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg><span>Lista</span></button>
  </div>
  <aside class="tl-cites" aria-label="Citas que sostienen el evento"></aside>
  <div class="tl-mcard"></div>
  <div class="tl-console" role="toolbar" aria-label="Narración">
    <button class="ctl prev" aria-label="Evento anterior (←)"><svg class="i" viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="ctl play" aria-label="Narrar (espacio)"><svg class="i pl" viewBox="0 0 24 24"><path d="M7 4.5v15l13-7.5z"/></svg><svg class="i pa" viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
    <button class="ctl next" aria-label="Evento siguiente (→)"><svg class="i" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>
    <span class="pos"></span>
    <button class="ctl rate" aria-label="Velocidad de la voz">1×</button>
    <div class="sub" aria-live="off"></div>
    <button class="ctl voice" aria-label="Elegir voces"><svg class="i" viewBox="0 0 24 24"><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>
    <button class="ctl present" aria-label="Modo presentación"><svg class="i" viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
  </div>
  <div class="tl-spectrum"><svg aria-label="Espectro del tiempo: arrastra para cambiar de año" role="slider" tabindex="0" aria-valuemin="-13800000000" aria-valuemax="2026"></svg><div class="sp-cursor"><b></b></div></div>
</section>`;
}
function readF(q) {
  return { lente: q.lente === 'todo' ? 'todo' : 'mx', q: q.q || '', libro: q.libro || null, autor: q.autor || null, ruta: q.ruta || null, lugar: q.lugar || null,
    desde: q.desde != null ? +q.desde : null, hasta: q.hasta != null ? +q.hasta : null };
}
function qs(F) {
  const p = new URLSearchParams(); if (F.lente === 'todo') p.set('lente', 'todo'); for (const k of ['q', 'libro', 'autor', 'ruta', 'lugar']) if (F[k]) p.set(k, F[k]);
  if (F.desde != null) { p.set('desde', F.desde); p.set('hasta', F.hasta); }
  const s = p.toString(); return s ? '?' + s : '';
}

// ── espectro: tramos por era (ancho ∝ √eventos), "Antes de 1325" agrupado, histograma por año/década ──
function spectrum() {
  const svg = $('.tl-spectrum svg', T.el), W = svg.clientWidth || 1000, H = svg.clientHeight || 64;
  const eras = S.eras; const G = 6;   // eras 0..5 = antes de 1325
  const groups = [{ i0: 0, i1: G - 1, n: eras.slice(0, G).reduce((a, e) => a + e.n, 0) }, ...eras.slice(G).map((e, k) => ({ i0: G + k, i1: G + k, n: e.n }))];
  const tot = groups.reduce((a, g) => a + Math.sqrt(g.n), 0);
  let x = 0; const segs = [];
  for (const g of groups) { const w = W * Math.sqrt(g.n) / tot; segs.push({ ...g, x0: x, x1: x + w, y0: eras[g.i0].y0, y1: eras[g.i1].y1 }); x += w; }
  const X = y => { const s = segs.find(s => y >= s.y0 && y < s.y1) || (y < segs[0].y0 ? segs[0] : segs[segs.length - 1]);
    let t; if (s.i0 === 0) { const L = v => Math.sign(v) * Math.log10(1 + Math.abs(v)); t = (L(Math.min(y, s.y1)) - L(s.y0)) / (L(s.y1) - L(s.y0)); } else t = (y - s.y0) / (s.y1 - s.y0);
    return s.x0 + Math.max(0, Math.min(1, t)) * (s.x1 - s.x0); };
  const Y = px => { const s = segs.find(s => px >= s.x0 && px < s.x1) || segs[segs.length - 1]; const t = (px - s.x0) / (s.x1 - s.x0);
    if (s.i0 === 0) { const L = v => Math.sign(v) * Math.log10(1 + Math.abs(v)), IL = l => Math.sign(l) * (Math.pow(10, Math.abs(l)) - 1); return IL(L(s.y0) + t * (L(s.y1) - L(s.y0))); } return s.y0 + t * (s.y1 - s.y0); };
  // histograma del filtro actual
  const bins = new Map(); for (const i of T.list) { const y = S.EV[i][2]; if (y == null || y < -3000) continue; const b = y < 1500 ? Math.floor(y / 50) * 50 : Math.floor(y); bins.set(b, (bins.get(b) || 0) + 1); }
  let max = 1; for (const v of bins.values()) max = Math.max(max, v);
  const top = 15, bot = 9; let bars = '';
  for (const [b, n] of bins) { const x0 = X(b), x1 = Math.max(x0 + 1.2, X(b + (b < 1500 ? 50 : 1)) - .4); const h = Math.max(1.5, Math.sqrt(n / max) * (H - top - bot)); bars += `<rect x="${x0.toFixed(1)}" y="${(H - bot - h).toFixed(1)}" width="${(x1 - x0).toFixed(1)}" height="${h.toFixed(1)}" fill="var(--era-${eraOfYear(b)})" opacity=".85"/>`; }
  let labs = '', ticks = '';
  for (const s of segs) {
    const w = s.x1 - s.x0, name = s.i0 === 0 ? 'Antes de 1325' : eras[s.i0].short;
    ticks += `<rect x="${s.x0.toFixed(1)}" y="${H - bot + 3}" width="${Math.max(1, w - 1.5).toFixed(1)}" height="4" fill="var(--era-${s.i1})" opacity=".55" class="sp-era" data-e="${s.i0}"><title>${esc(s.i0 === 0 ? eras.slice(0, G).map(e => e.short + ' (' + e.years + ')').join(' · ') : eras[s.i0].title + ' · ' + eras[s.i0].years)}</title></rect>`;
    if (w > name.length * 6.2 + 8) labs += `<text x="${(s.x0 + 3).toFixed(1)}" y="10" class="sp-lab">${esc(name)}</text>`;
  }
  svg.innerHTML = `<rect x="0" y="0" width="${W}" height="${H}" fill="transparent"/>${bars}${ticks}${labs}`;
  T.X = X; T.Y = Y; T.spW = W;
  cursor();
}
function cursor() {
  if (!T.X || T.cur < 0) return; const e = ev(T.list[T.cur]); if (!e || e.yn == null) return;
  const c = $('.sp-cursor', T.el); c.style.setProperty('--x', T.X(e.yn).toFixed(1) + 'px'); c.querySelector('b').textContent = e.yn < 0 ? yearText(String(Math.trunc(e.yn)), Math.trunc(e.yn)).replace(' de años', '') : Math.trunc(e.yn);
  $('.tl-spectrum svg', T.el).setAttribute('aria-valuenow', Math.trunc(e.yn));
}
function scrubTo(year) {
  // primer evento del filtro con año ≥ year
  let lo = 0, hi = T.list.length - 1, ans = hi;
  while (lo <= hi) { const m = (lo + hi) >> 1; const y = S.EV[T.list[m]][2] ?? 1e12; if (y >= year) { ans = m; hi = m - 1; } else lo = m + 1; }
  select(ans, { scroll: true, fly: true });
}

// ── lista virtual ──
function renderList() {
  const sc = T.sc, top = sc.scrollTop, h = Math.min(sc.clientHeight, 2400), a = top - 400, b = top + h + 400;
  const R = T.rows.rows; let lo = 0, hi = R.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (R[m].y < a) lo = m + 1; else hi = m; }
  let out = '';
  for (let j = Math.max(0, lo - 1); j < R.length && R[j].y < b; j++) {
    const r = R[j];
    if (r.h) { const er = S.eras[r.era]; out += `<div class="tl-yr${r.newEra ? ' newera' : ''}" style="top:${r.y}px;--c:var(--era-${r.era})"><b>${esc(r.lab)}</b>${r.newEra ? `<span class="era-name">${esc(er.short)}</span>` : ''}<small>${fmtN(r.n)} ${r.n === 1 ? 'evento' : 'eventos'}</small></div>`; continue; }
    const e = ev(T.list[r.k]);
    const meta = [e.place ? e.place[0] : '', e.books.length ? e.books.length + (e.books.length === 1 ? ' libro' : ' libros') : ''].filter(Boolean).join(' · ');
    out += `<a class="tl-ev${r.k === T.cur ? ' on' : ''}${e.place ? '' : ' sinlugar'}" style="top:${r.y}px" href="#/tiempo/ev/${e.id}${qs(T.F)}" data-k="${r.k}"><span class="d">${esc(fechaCorta(e))}</span><span class="t">${esc(e.t)}</span><span class="m">${esc(meta)}</span></a>`;
  }
  T.sizer.innerHTML = out;
}
function scrollToCur(smooth) {
  const r = T.rows.rows.find(r => !r.h && r.k === T.cur); if (!r) return;
  const sc = T.sc, h = sc.clientHeight; if (r.y < sc.scrollTop + 40 || r.y + ROW > sc.scrollTop + h - 40) sc.scrollTo({ top: Math.max(0, r.y - h * .35), behavior: smooth && !REDUCED ? 'smooth' : 'auto' });
}

// ── tarjeta + citas ──
async function select(k, o = {}) {
  if (!T.list.length) { emptyCard(); return; }
  k = Math.max(0, Math.min(T.list.length - 1, k)); T.cur = k;
  const e = ev(T.list[k]); const my = ++T.selN;
  history.replaceState(null, '', '#/tiempo/ev/' + e.id + qs(T.F));
  $$('.tl-ev.on', T.el).forEach(a => a.classList.remove('on')); $(`.tl-ev[data-k="${k}"]`, T.el)?.classList.add('on');
  if (o.scroll) scrollToCur(o.smooth);
  $('.pos', T.el).textContent = fmtN(k + 1) + ' / ' + fmtN(T.list.length);
  cursor(); densa(e); banner(e);
  const er = S.eras[e.era];
  const card = $('.tl-card', T.el);
  const chips = [];
  if (e.place) chips.push(`<a class="chip" href="#/lugar/${e.place.slug}"><svg class="i" viewBox="0 0 24 24"><path d="M12 21s-6-5.5-6-11a6 6 0 0 1 12 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/></svg>${esc(e.place[0])}</a>`);
  chips.push(`<a class="chip" href="#/era/${e.era}" style="--c:var(--era-${e.era})">${esc(er.short)}</a>`);
  card.innerHTML = `<div class="tl-era" style="--c:var(--era-${e.era})">${esc(er.title)}${er.kicker ? ' · ' + esc(er.kicker) : ''} · ${esc(er.years)}</div>
    <h1 class="tl-date">${esc(fechaLarga(e))}</h1><h2 class="tl-title">${esc(e.t)}</h2><div class="tl-meta">${chips.join('')}</div><p class="tl-det"></p>`;
  document.title = clip(e.t, 70) + ' · ' + fechaLarga(e) + ' — Librería';
  // globo
  if (T.globe) { if (e.place) { const vg = VAGO.test(e.place[0]); T.globe.setFocus(vg ? null : { la: e.place[2], ln: e.place[3], label: isMobile() ? '' : e.place[0] }); if (o.fly !== false) T.globe.flyTo(e.place[2], e.place[3], o.fast ? 500 : 1100); } else T.globe.setFocus(null); }
  const det = await evDetail(T.list[k]).catch(() => ({})); if (my !== T.selN) return;
  T.det = det;
  $('.tl-det', card).textContent = det.d || '';
  $('.tl-det', card).hidden = !det.d;
  const cites = $('.tl-cites', T.el); const C = det.c || [];
  const lim = T.allCites ? C.length : 4;
  const qt = (x, pg) => { let t = String(x || '').trim(); const m = String(pg || '').match(/\d+/); if (m) t = t.replace(new RegExp('\\s*\\(\\s*p\\.?\\s*' + m[0] + '\\s*\\)\\s*$'), ''); if (/^["“«]/.test(t) && /["”»]$/.test(t) && t.length > 2) t = t.slice(1, -1).trim(); return t; };
  const bq = (x, pg) => { const t = qt(x, pg); return t.length > 600 ? `<blockquote class="plegada">${esc(t)}</blockquote><button class="leer" type="button">Leer completa</button>` : `<blockquote>${esc(t)}</blockquote>`; };
  cites.innerHTML = C.length ? `<h3>Lo sostienen <small>${C.length} ${C.length === 1 ? 'cita' : 'citas'}</small></h3>` + C.slice(0, lim).map((c, j) => {
    const b = S.books[c[0]];
    if (!b) return `<figure class="cite" data-j="${j}">${bq(c[1], c[2])}<figcaption><span class="au">${esc(c[3] || '')}</span> <span class="pg">${esc(c[2])}</span></figcaption></figure>`;
    return `<figure class="cite" data-j="${j}"><a class="cv-mini" href="${bookHref(b.id)}" tabindex="-1" aria-hidden="true"><img src="${esc(cover(b))}" alt="" loading="lazy" onerror="this.remove()"></a>${bq(c[1], c[2])}<figcaption><a class="bk" href="${bookHref(b.id)}">${esc(b.t)}</a> <span class="au">${b.au.slice(0, 2).map(n => `<a href="${authorHref(n)}">${esc(n)}</a>`).join(', ') || esc(b.a)}</span> ${pdfLink(b, c[2])}</figcaption></figure>`;
  }).join('') + (C.length > lim ? `<button class="more">Ver las ${C.length}</button>` : '') : `<h3>Lo sostienen</h3><p class="empty">Este evento no trae citas: viene de una cronología${det.u ? ` (<a href="${esc(det.u)}" target="_blank" rel="noopener">fuente</a>)` : ''}.</p>`;
  mirror();
  if (T.playing && !o.fromNarr) narrate();
}
function mirror() {
  const m = $('.tl-mcard', T.el); if (!m || !isMobile()) return;
  const card = $('.tl-card', T.el), ci = $('.tl-cites', T.el);
  m.innerHTML = card.innerHTML.replace('<h1 class="tl-date"', '<h1 class="tl-date" hidden') + ci.innerHTML; m.scrollTop = 0;
}
function densa(e) {
  const el = $('.tl-densa', T.el); const yy = e.yn == null ? null : Math.trunc(e.yn);
  if (yy == null || T.F.libro || T.F.ruta || T.F.autor) { el.hidden = true; el.innerHTML = ''; T.densaY = null; return; }
  if (T.densaY === yy) return; T.densaY = yy;
  const inYear = T.list.filter(i => S.EV[i][2] != null && Math.trunc(S.EV[i][2]) === yy);
  if (inYear.length <= 60) { el.hidden = true; el.innerHTML = ''; return; }
  const cnt = new Map(); for (const i of inYear) for (const b of S.EV[i][7]) cnt.set(b, (cnt.get(b) || 0) + 1);
  const top = [...cnt].filter(([bi]) => !/^(otros|varios|aa\.?\s?vv)/i.test(S.books[bi].a || '')).sort((a, b) => b[1] - a[1]).slice(0, 4);
  el.hidden = false;
  el.innerHTML = `${yy} · ${fmtN(inYear.length)} eventos · ` + top.map(([bi, n]) => `<button class="chip" data-addlibro="${esc(S.books[bi].id)}" title="Ver solo los eventos de ${esc(S.books[bi].t)}">${esc(shortName(S.books[bi].au[0] || S.books[bi].a))} ${n}</button>`).join(' ');
}
function banner(e) {
  const el = $('.ruta-banner', T.el); const r = T.F.ruta && S.rutas.find(x => x.id === T.F.ruta);
  if (!r) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;
  el.innerHTML = `<span class="lab">Recorrido · <a href="#/recorrido/${esc(r.id)}">${esc(r.title)}</a></span><div class="pasos">${r.steps.map((s, j) => { const b = S.B[s.b]; return b ? `<button class="${e.books.includes(b.i) ? 'on' : ''}" data-paso="${esc(b.id)}" title="${esc(b.t)}">${j + 1}</button>` : ''; }).join('')}</div>`;
}
function emptyCard() {
  $('.tl-card', T.el).innerHTML = `<h2 class="tl-title">Nada con este filtro</h2><p class="tl-det">Prueba con otra palabra, quita filtros o cambia a <b>Todo</b>.</p>`;
  $('.tl-cites', T.el).innerHTML = ''; $('.pos', T.el).textContent = '0 / 0';
}
function filtersUI() {
  const F = T.F, out = [];
  if (F.libro && S.B[F.libro]) out.push(['libro', 'Libro: ' + clip(S.B[F.libro].t, 40)]);
  if (F.autor && S.A[F.autor]) out.push(['autor', 'Autor: ' + S.A[F.autor].name]);
  if (F.ruta) { const r = S.rutas.find(x => x.id === F.ruta); out.push(['ruta', 'Recorrido: ' + clip(r ? r.title : F.ruta, 40)]); }
  if (F.lugar && S.placeSlug[F.lugar] != null) out.push(['lugar', 'Lugar: ' + S.places[S.placeSlug[F.lugar]][0]]);
  if (F.desde != null) out.push(['desde', yearText(String(F.desde), F.desde) + '–' + yearText(String(F.hasta), F.hasta)]);
  $('.tl-filters', T.el).innerHTML = out.map(([k, t]) => `<span class="chip f"><b>${esc(t)}</b><button class="x" data-k="${k}" aria-label="Quitar filtro">×</button></span>`).join('') + (out.length || F.q ? ` <span class="tl-count">${fmtN(T.list.length)} eventos</span>` : '');
}
function pins() {
  const agg = new Map(); for (const i of T.list) { const p = S.EV[i][6]; if (p >= 0) agg.set(p, (agg.get(p) || 0) + 1); }
  T.globe && T.globe.setPins([...agg].map(([p, n]) => { const P = S.places[p]; return { la: P[2], ln: P[3], n, vago: VAGO.test(P[0]), id: p }; }));
}
function apply(F, targetId, targetYear) {
  T.F = F; T.densaY = null; T.list = filterList(F); T.rows = buildRows(T.list); T.sizer.style.height = T.rows.H + 'px';
  filtersUI(); pins(); spectrum();
  let k = 0;
  if (targetId != null) { const p = evById(targetId); const kk = T.list.indexOf(p); if (kk >= 0) k = kk; else if (p != null) { T.F.lente = 'todo'; return apply({ ...F, lente: 'todo' }, targetId); } }
  else if (targetYear != null) { let lo = 0, hi = T.list.length - 1; k = hi; while (lo <= hi) { const m = (lo + hi) >> 1; if ((S.EV[T.list[m]][2] ?? 1e12) >= targetYear) { k = m; hi = m - 1; } else lo = m + 1; } }
  else if (!F.libro && !F.autor && !F.ruta && !F.lugar && !F.q && F.desde == null) { const p = sessionStorage.getItem('v3-tl-last'); const kk = p ? T.list.indexOf(evById(p)) : -1; k = kk >= 0 ? kk : Math.max(0, T.list.findIndex(i => (S.EV[i][2] ?? 0) >= 1910)); }
  $$('.lente', T.el).forEach(b => b.classList.toggle('on', b.dataset.lente === (F.lente === 'todo' ? 'todo' : 'mx')));
  select(k, { scroll: true, fly: true });
  renderList();
}

// ── narración ──
function narrate() {
  stop(); const e = ev(T.list[T.cur]); const det = T.det || {};
  const segs = [{ role: 'fecha', text: fechaLarga(e) + '.' }, { role: 'titulo', text: e.t + '.' }];
  if (det.d) segs.push({ role: 'detalle', text: det.d });
  (det.c || []).slice(0, 3).forEach(c => { const b = S.books[c[0]]; segs.push({ role: 'cita', text: (b ? 'Según ' + shortName(b.au[0] || b.a) + ': ' : '') + c[1], cite: true }); });
  const sub = $('.sub', T.el);
  speak(segs, {
    onSeg: i => { const s = segs[i]; T.seg = i; sub.innerHTML = `<span class="who">${{ fecha: 'Fecha', titulo: 'Evento', detalle: 'Detalle', cita: 'Cita' }[s.role]}</span>${esc(clip(s.text, 220))}`; $$('.cite.reading', T.el).forEach(x => x.classList.remove('reading')); if (s.cite) { const j = i - (det.d ? 3 : 2); for (const f of $$(`.cite[data-j="${j}"]`, T.el)) { f.classList.add('reading'); if (f.offsetParent) f.scrollIntoView({ block: 'nearest', behavior: REDUCED ? 'auto' : 'smooth' }); } } },
    onWord: (i, at, len) => { const s = segs[i]; if (!s) return; const t = clip(s.text, 220); if (at >= t.length) return; sub.innerHTML = `<span class="who">${{ fecha: 'Fecha', titulo: 'Evento', detalle: 'Detalle', cita: 'Cita' }[s.role]}</span>${esc(t.slice(0, at))}<span class="k">${esc(t.slice(at, at + len))}</span>${esc(t.slice(at + len))}`; },
    onEnd: done => { if (!done || !T || !T.playing) return; if (T.cur >= T.list.length - 1) { setPlay(false); return; } T.timer = setTimeout(() => { if (T && T.playing) { select(T.cur + 1, { scroll: true, smooth: true, fromNarr: true }).then(() => T && T.playing && narrate()); } }, 500); }
  });
}
function setPlay(on) {
  T.playing = on; $('.ctl.play', T.el).classList.toggle('on', on); $('.ctl.play', T.el).setAttribute('aria-label', on ? 'Pausar' : 'Narrar (espacio)');
  keepAwake(on); clearTimeout(T.timer);
  if (on) narrate(); else { stop(); $('.sub', T.el).textContent = ''; $$('.cite.reading', T.el).forEach(x => x.classList.remove('reading')); }
}
function voicePanel() {
  const vs = listVoices(); const cur = JSON.parse(localStorage.getItem('v3-voces') || '{}');
  const roles = [['fecha', 'Fecha'], ['titulo', 'Título'], ['detalle', 'Detalle'], ['cita', 'Citas']];
  const d = document.createElement('div'); d.className = 'sheet voices on'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Voces');
  d.innerHTML = `<div class="sheet-back"></div><div class="sheet-box"><h3>Voces de la narración</h3>${vs.length ? roles.map(([k, n]) => `<label>${n}<select data-r="${k}"><option value="">Automática</option>${vs.map(v => `<option${cur[k] === v.name ? ' selected' : ''}>${esc(v.name)}</option>`).join('')}</select></label>`).join('') : '<p>Este navegador no tiene voces instaladas; la narración avanza sola por tiempo de lectura.</p>'}<button class="btn">Listo</button></div>`;
  document.body.append(d);
  const close = () => d.remove();
  d.addEventListener('change', e => { const s = e.target.closest('select'); if (!s) return; cur[s.dataset.r] = s.value; localStorage.setItem('v3-voces', JSON.stringify(cur)); });
  d.querySelector('.sheet-back').onclick = close; d.querySelector('.btn').onclick = close;
}

const view = {
  name: 'tiempo', door: 'tiempo', keepScroll: false,
  async enter(p, q, main) {
    main.classList.add('cosmos', 'tiempo');
    main.innerHTML = `<div class="boot"><span class="spin"></span> Abriendo ${fmtN(10717)} eventos…</div>`;
    await loadEvents();
    main.innerHTML = html(readF(q));
    T = { el: main, F: readF(q), list: [], cur: -1, selN: 0, playing: false };
    T.sc = $('.tl-scroll', main); T.sizer = $('.tl-sizer', main);
    try { stars($('#stars', main), { bg: ['#05070e', '#0a0e1c'] }); } catch (e) {}
    for (let i = 0; i < S.eras.length; i++) document.documentElement.style.setProperty('--era-' + i, S.eras[i].col);
    T.sc.addEventListener('scroll', () => requestAnimationFrame(renderList), { passive: true });
    T.sc.addEventListener('click', e => { const a = e.target.closest('.tl-ev'); if (!a) return; e.preventDefault(); select(+a.dataset.k, { fly: true }); if (isMobile()) { main.querySelector('.tl').classList.remove('listopen'); $('.tl-list', main).classList.remove('open'); } });
    try { T.globe = new Globe($('.globe', main), { lon: -100, lat: 22, wheel: true }); T.globe.onPick(p => { const P = S.places[p.id]; this_go({ ...T.F, lugar: P.slug }); toast(P[0] + ': ' + fmtN(p.n) + ' eventos'); }); } catch (e) { console.warn('globo', e); }
    const this_go = F => { history.replaceState(null, '', '#/tiempo' + qs(F)); apply(F); };
    T.go = this_go;
    main.addEventListener('click', e => {
      const t = e.target;
      const l = t.closest('.lente'); if (l) { this_go({ ...T.F, lente: l.dataset.lente }); return; }
      const x = t.closest('.tl-filters .x'); if (x) { const F = { ...T.F }; if (x.dataset.k === 'desde') { F.desde = F.hasta = null; } else F[x.dataset.k] = null; this_go(F); return; }
      if (t.closest('.ctl.prev')) select(T.cur - 1, { scroll: true });
      else if (t.closest('.ctl.next')) select(T.cur + 1, { scroll: true });
      else if (t.closest('.ctl.play')) setPlay(!T.playing);
      else if (t.closest('.ctl.rate')) { const R = [1, 1.2, 1.5, .8]; const r = R[(R.indexOf(getRate()) + 1) % R.length]; setRate(r); t.closest('.ctl.rate').textContent = r + '×'; if (T.playing) narrate(); }
      else if (t.closest('.ctl.voice')) voicePanel();
      else if (t.closest('.ctl.present')) { main.querySelector('.tl').classList.toggle('presenta'); if (document.fullscreenElement) document.exitFullscreen?.(); else if (!isMobile() && main.querySelector('.tl').classList.contains('presenta')) document.documentElement.requestFullscreen?.().catch(() => {}); setTimeout(() => { spectrum(); T.globe && T.globe.resize(); }, 60); }
      else if (t.closest('.leer')) { const bt = t.closest('.leer'); const q = bt.previousElementSibling; q.classList.toggle('plegada'); bt.textContent = q.classList.contains('plegada') ? 'Leer completa' : 'Plegar'; }
      else if (t.closest('.more')) { T.allCites = true; select(T.cur, { fly: false }); }
      else if (t.closest('.tl-listbtn')) { main.querySelector('.tl').classList.add('listopen'); $('.tl-list', main).classList.add('open'); requestAnimationFrame(renderList); }
      else if (t.closest('.tl-listclose')) { main.querySelector('.tl').classList.remove('listopen'); $('.tl-list', main).classList.remove('open'); }
      else if (t.closest('[data-addlibro]')) this_go({ ...T.F, libro: t.closest('[data-addlibro]').dataset.addlibro });
      else if (t.closest('[data-paso]')) { const b = S.B[t.closest('[data-paso]').dataset.paso]; const k = b ? T.list.findIndex(i => S.EV[i][7].includes(b.i)) : -1; if (k >= 0) select(k, { scroll: true }); }
    });
    $('.ctl.rate', main).textContent = getRate() + '×';
    $('.tl-q', main).addEventListener('input', debounce(e => this_go({ ...T.F, q: e.target.value.trim() }), 220));
    // espectro: arrastrar
    const svg = $('.tl-spectrum svg', main); let drag = false;
    const at = e => { const r = svg.getBoundingClientRect(); return T.Y(Math.max(0, Math.min(r.width - 1, e.clientX - r.left))); };
    svg.addEventListener('pointerdown', e => { drag = true; svg.setPointerCapture(e.pointerId); scrubTo(at(e)); });
    svg.addEventListener('pointermove', e => { if (drag) { cancelAnimationFrame(T.sr); const y = at(e); T.sr = requestAnimationFrame(() => scrubTo(y)); } });
    svg.addEventListener('pointerup', () => drag = false);
    svg.addEventListener('keydown', e => { const y = ev(T.list[T.cur])?.yn ?? 1910; if (e.key === 'ArrowRight') { scrubTo(Math.trunc(y) + 1); e.preventDefault(); } if (e.key === 'ArrowLeft') { scrubTo(Math.trunc(y) - 1); e.preventDefault(); } });
    T.key = e => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.body.classList.contains('modal')) return;
      if (e.key === 'ArrowRight' && !e.metaKey) { select(T.cur + 1, { scroll: true }); e.preventDefault(); }
      else if (e.key === 'ArrowLeft' && !e.metaKey) { select(T.cur - 1, { scroll: true }); e.preventDefault(); }
      else if (e.key === ' ' && document.activeElement?.tagName !== 'BUTTON' && document.activeElement?.tagName !== 'A') { setPlay(!T.playing); e.preventDefault(); }
      else if (e.key === 'Escape') main.querySelector('.tl').classList.remove('presenta', 'listopen');
    };
    addEventListener('keydown', T.key);
    T.rs = debounce(() => { spectrum(); renderList(); }, 120); addEventListener('resize', T.rs);
    this.update(p, q, main, true);
    if (q.play === '1') setTimeout(() => T && !T.playing && setPlay(true), 600);
  },
  update(p, q, main, first) {
    const F = readF(q);
    if (p[0] === 'ev') {
      if (!first && T.list.length && T.list[T.cur] === evById(p[1]) && JSON.stringify(F) === JSON.stringify(T.F)) return;
      if (!first && JSON.stringify(F) === JSON.stringify(T.F)) { const kk = T.list.indexOf(evById(p[1])); if (kk >= 0) return select(kk, { scroll: true }); }
      return apply(F, p[1]);
    }
    if (p[2] != null) return apply(F, null, +p[2]);
    apply(F);
  },
  leave() {
    if (!T) return; setPlay(false); if (T.list[T.cur] != null) sessionStorage.setItem('v3-tl-last', S.EV[T.list[T.cur]][0]);
    removeEventListener('keydown', T.key); removeEventListener('resize', T.rs); T.globe && T.globe.destroy(); document.title = 'Librería — historia de México y del mundo'; T = null;
  }
};
export default view;
