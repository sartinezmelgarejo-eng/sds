// Librería v3 — núcleo: datos perezosos, utilidades, router por hash, tema.
export const DATA = 'libreria-v3/data/';
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
export const fmtN = n => Number(n || 0).toLocaleString('es-MX');
export const clip = (s, n) => { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
export const debounce = (f, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
export function seeded(seed) { let s = Math.floor(Math.abs(seed)) % 2147483647 || 7; return () => (s = s * 16807 % 2147483647) / 2147483647; }
export const daySeed = () => { const d = new Date(); return d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate(); };
export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const MA = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isMobile = () => innerWidth <= 640;

// ── datos ──────────────────────────────────────────────────────────────────
const cache = new Map();
export function getJSON(p) {
  if (!cache.has(p)) cache.set(p, fetch(DATA + p).then(r => { if (!r.ok) throw new Error(r.status + ' ' + p); return r.json(); }).catch(e => { cache.delete(p); throw e; }));
  return cache.get(p);
}
export const S = { core: null, B: {}, books: [], eras: [], EV: null, pos: null, places: null };
export const ERA_COL = ['#5b6b8a', '#8a7a5b', '#9a6b3b', '#4e8f7a', '#2e8f6a', '#7a8f3a', '#a0623c', '#b9414a', '#8e6a2f', '#6e7b2f', '#2f7f8f', '#3a6fa8', '#6b4a9a', '#c6453b', '#2f6fb8', '#8a3a7a', '#2a5aa0', '#2f8f5a'];
export const ERA_MAT = ['polvo', 'barro', 'jade', 'piedra', 'estuco', 'obsidiana', 'oro', 'hierro', 'plata', 'madera', 'bronce', 'papel', 'latón', 'acero', 'concreto', 'plástico', 'vidrio', 'pantalla'];
export async function loadCore() {
  if (S.core) return S.core;
  const c = await getJSON('core.json');
  S.core = c; S.books = c.books; S.eras = c.eras; S.estantes = c.estantes; S.rutas = c.rutas;
  c.books.forEach((b, i) => { b.i = i; S.B[b.id] = b; b.au = parseAuthors(b.a); });
  S.E = {}; c.estantes.forEach(e => S.E[e.id] = e);
  S.eras.forEach((e, i) => { e.i = i; e.col = ERA_COL[i]; e.mat = ERA_MAT[i]; e.y1 = i < S.eras.length - 1 ? S.eras[i + 1].y0 : 2100; });
  // autores: índice nombre → {name, slug, books[]}
  const A = {}; S.A = A;
  for (const b of c.books) for (const n of (b.au.length ? b.au : [b.a]).filter(Boolean)) {
    const k = slug(commonFull(n)); (A[k] ||= { k, name: commonFull(n), books: [] }).books.push(b.id);
  }
  for (const k in A) { const inf = autorInfo(A[k].name); if (inf) Object.assign(A[k], { bio: inf.bio, years: inf.years, img: inf.img }); }
  return c;
}
export async function loadEvents() {
  if (S.EV) return S.EV;
  if (!S._evp) S._evp = Promise.all([getJSON('ev-index.json'), getJSON('places.json'), loadCore()]).then(([ev, pl]) => {
    S.places = pl; S.pos = new Map(); ev.forEach((r, i) => S.pos.set(r[0], i));
    S.EV = ev;
    // por libro y por lugar
    S.byBook = {}; S.byPlace = {};
    ev.forEach((r, i) => { for (const bi of r[7]) (S.byBook[bi] ||= []).push(i); if (r[6] >= 0) (S.byPlace[r[6]] ||= []).push(i); });
    S.placeSlug = {}; pl.forEach((p, i) => { const s = slug(p[0]) || 'lugar'; let k = s, n = 2; while (S.placeSlug[k] != null) k = s + '-' + n++; S.placeSlug[k] = i; p.slug = k; });
    return ev;
  });
  return S._evp;
}
// fila de evento → objeto
export function ev(i) {
  const r = S.EV[i]; if (!r) return null;
  return { i, id: r[0], y: r[1], yn: r[2], m: r[3], d: r[4], t: r[5], pi: r[6], books: r[7], era: r[8], scope: r[9], fl: r[10], place: r[6] >= 0 ? S.places[r[6]] : null };
}
export async function evDetail(i) { const ch = await getJSON(`ev/${String(Math.floor(i / 200)).padStart(3, '0')}.json`); return ch[S.EV[i][0]] || {}; }
export const evById = id => S.pos?.get(id);
export function fechaLarga(e) {
  if (e.yn == null) return e.y;
  if (!e.m) return yearText(e.y, e.yn);
  return (e.d ? e.d + ' de ' : '') + MESES[e.m - 1] + ' de ' + (e.yn < 0 ? (-e.yn) + ' a.C.' : e.yn);
}
export function yearText(lab, yn) {
  if (yn == null) return lab;
  if (/[a-zA-Z]/.test(lab) && !/^-?\d+(-\d\d){0,2}$/.test(lab)) return lab;
  if (yn <= -1e6) return (Math.abs(yn) >= 1e9 ? fmtN(Math.round(-yn / 1e8) / 10) + ' mil millones' : fmtN(Math.round(-yn / 1e5) / 10) + ' millones') + ' de años a.C.';
  return yn < 0 ? fmtN(-yn) + ' a.C.' : String(yn);
}
export const fechaCorta = e => e.m ? MA[e.m - 1] + (e.d ? ' ' + e.d : '') : '';
export function eraOfYear(y) { let e = 0; S.eras.forEach((x, i) => { if (y >= x.y0) e = i; }); return e; }

// ── libros, autores, imágenes, PDF ──────────────────────────────────────────
const AUTHOR_COMMON = { 'V. I. Lenin': 'V. I. Lenin', 'V.I. Lenin': 'V. I. Lenin', 'Vladimir Ilich Lenin': 'V. I. Lenin', 'Lenin': 'V. I. Lenin', 'José Stalin': 'Iósif Stalin', 'J. Stalin': 'Iósif Stalin', 'Joseph Stalin': 'Iósif Stalin', 'J. V. Stalin': 'Iósif Stalin', 'Stalin': 'Iósif Stalin', 'Federico Engels': 'Friedrich Engels', 'Frederick Engels': 'Friedrich Engels', 'Engels': 'Friedrich Engels', 'Carlos Marx': 'Karl Marx', 'Marx': 'Karl Marx', 'Che Guevara': 'Ernesto Che Guevara', 'Ernesto Guevara': 'Ernesto Che Guevara', 'AMLO': 'Andrés Manuel López Obrador', 'Mao Tse-tung': 'Mao Zedong', 'Mao Tsetung': 'Mao Zedong' };
const SHORT = { 'V. I. Lenin': 'Lenin', 'Mao Zedong': 'Mao', 'Andrés Manuel López Obrador': 'López Obrador', 'Karl Marx': 'Marx', 'Friedrich Engels': 'Engels', 'Ernesto Che Guevara': 'Che Guevara', 'Paco Ignacio Taibo II': 'Taibo II', 'Iósif Stalin': 'Stalin' };
const NO_SPLIT = ['Marx y Engels', 'Karl Marx y Friedrich Engels'];
export function parseAuthors(a) {
  a = String(a || '').trim(); if (!a) return [];
  if (NO_SPLIT.includes(a)) return ['Karl Marx', 'Friedrich Engels'];
  const s = a.replace(/\([^)]*\)/g, '').split(';')[0].trim();
  if (/^varios|^autores varios/i.test(a) && !/,| y /.test(s)) return [];
  return s.split(/\s+y\s+(?=[A-ZÁÉÍÓÚÑ])|\s+and\s+(?=[A-Z])|\s+e\s+(?=[A-ZÁÉÍÓÚÑ])|\s*&\s*|\s*\/\s*|\s*,\s*/).map(x => x.trim())
    .filter(x => x && /^[A-ZÁÉÍÓÚÑÜ]/.test(x) && x.length > 2 && !/^(Varios|Autores varios|INEHRM|AA\.?\s?VV\.?.*)$/i.test(x)).map(commonFull);
}
export const commonFull = n => AUTHOR_COMMON[String(n).trim()] || String(n).trim();
const APE = new Set('lópez garcía pérez gonzález rodríguez hernández martínez fernández sánchez ramírez flores gómez díaz cruz morales reyes gutiérrez ruiz ortiz torres mendoza castillo vázquez jiménez bonfil gilly semo león portilla ramos moreno romero álvarez muñoz rojas silva medina aguilar castro herrera ríos chávez vargas guerrero domínguez juárez de del la'.split(' '));
export const shortName = n => { if (SHORT[n]) return SHORT[n]; const w = String(n || '').replace(/\s*\(.*?\)\s*/g, ' ').trim().split(/\s+/); if (w.length >= 3 && APE.has(w[w.length - 2].toLowerCase())) return w.slice(-2).join(' '); return w[w.length - 1] || ''; };
export function autorInfo(n) {
  const A = S.core?.autores || {}; if (A[n]) return A[n];
  const nn = norm(n); for (const k in A) if (norm(k) === nn || norm(commonFull(k)) === nn) return A[k];
  return null;
}
export const authorHref = n => '#/autor/' + slug(commonFull(n));
export const cover = (b, big) => b && b.c ? (big || !String(b.c).startsWith('covers/') ? b.c : 'covers/th/' + b.id + '.jpg') : '';
export const slideURL = (id, n) => `decks/${id}/slide-${String(n).padStart(2, '0')}.jpg`;
export const deckPoster = id => `libreria-v3/img/deck/${id}.webp`;
export function pdfBase(b) { if (!b || !b.pdf) return ''; return b.pdfw ? 'https://web.archive.org/web/2026id_/' + b.pdf : b.pdf; }
export function pageHref(b, pagina, pdfPage) {
  if (!b || b.pdfx) return ''; const base = pdfBase(b); if (!base) return '';
  if (pdfPage) return base + '#page=' + pdfPage;
  const m = String(pagina || '').match(/(\d+)/); if (!m) return base;
  return base + '#page=' + Math.floor(parseInt(m[1], 10) * (b.pm || 1) + (b.po || 0));
}
export function pdfLink(b, pagina, pdfPage, label) {
  if (!b) return '';
  const p = String(pagina || '').replace(/^p\.\s*\?$/, '');
  const pl = p ? `<span class="pg">${esc(p)}</span>` : '';
  if (b.pdfx) return pl + `<span class="pdf off" title="El sitio que alojaba este PDF ya no responde y no hay copia archivada">PDF no disponible</span>`;
  const h = pageHref(b, p, pdfPage);
  if (!h) return pl;
  return pl + `<a class="pdf${b.pdfw ? ' w' : ''}" href="${esc(h)}" target="_blank" rel="noopener" title="${b.pdfw ? 'El sitio original no responde: se abre la copia del Internet Archive' : 'Abrir el PDF en esa página'}">${label || 'PDF'}</a>`;
}
// prosa: tokens [[atlas:id|texto]] → enlace discreto (máx 2 por párrafo)
export function prose(s) {
  let n = 0;
  return esc(s).replace(/\[\[atlas:([a-z0-9_]+)\|([^\]]+)\]\]/g, (m, id, t) => (++n <= 2 ? `<a class="ref" href="#/atlas/${id}">${t}</a>` : t));
}
export const bookHref = id => '#/libro/' + encodeURIComponent(id);
export const evHref = id => '#/tiempo/ev/' + id;

// ── router ─────────────────────────────────────────────────────────────────
const routes = [];
export const route = (re, load) => routes.push({ re, load });
let current = null, navN = 0;
export const Router = {
  parse() {
    let h = decodeURI(location.hash.replace(/^#/, '')) || '/';
    if (!h.startsWith('/')) h = '/' + h;
    const [path, qs] = h.split('?');
    return { path: path.replace(/\/+$/, '') || '/', q: Object.fromEntries(new URLSearchParams(qs || '')) };
  },
  go(h, replace) { if (replace) { history.replaceState(null, '', h); this.run(); } else location.hash = h; },
  async run() {
    const { path, q } = this.parse(); const my = ++navN;
    for (const r of routes) {
      const m = path.match(r.re); if (!m) continue;
      const main = $('#main');
      try {
        const view = await r.load();
        if (my !== navN) return;
        const same = current && current.view === view && view.update;
        if (same) { await view.update(m.slice(1), q, main); }
        else {
          if (current?.view?.leave) current.view.leave();
          document.body.dataset.view = view.name || '';
          main.innerHTML = ''; main.className = '';
          current = { view };
          await view.enter(m.slice(1), q, main);
          if (!view.keepScroll) scrollTo(0, 0);
        }
        markNav(view.door || view.name);
      } catch (e) { console.warn(e); if (my === navN) showError($('#main'), e); }
      return;
    }
    const before = location.hash; await legacyRedirect();
    if (location.hash !== before) return this.run();
    location.replace('#/');
  }
};
function markNav(door) { $$('[data-door]').forEach(a => a.classList.toggle('on', a.dataset.door === door)); }
export function showError(el, e) {
  el.innerHTML = `<section class="empty-state"><h2>No se pudo cargar</h2><p>${esc(e && e.message || 'Error de red')}. Revisa la conexión.</p><button class="btn" onclick="location.reload()">Reintentar</button></section>`;
}
// compatibilidad con enlaces de v1/v2/tiempo.html
export async function legacyRedirect() {
  const u = new URL(location.href), v = u.searchParams.get('view');
  if (v) { const m = { tiempo: '/tiempo', atlas: '/atlas', librero: '/libros', recorridos: '/recorridos', autores: '/autores' }[v] || '/'; history.replaceState(null, '', u.pathname + '#' + m); return; }
  const h = location.hash;
  let m = h.match(/^#\/?tiempo\/(?:evento|ev)\/(\d+)-(\d+)/);
  if (m) { const L = await getJSON('legacy.json'); const id = L[m[1] + '-' + m[2]]; history.replaceState(null, '', id ? '#/tiempo/ev/' + id : '#/tiempo'); return; }
  m = h.match(/^#\/?tiempo\/libro\/([^/?]+)/); if (m) { history.replaceState(null, '', '#/tiempo?libro=' + m[1]); return; }
  m = h.match(/^#\/?tiempo\/era\/(\d+)/); if (m) { history.replaceState(null, '', '#/era/' + m[1]); return; }
  m = h.match(/^#\/?tiempo\/ruta\/([^/?]+)/); if (m) { history.replaceState(null, '', '#/recorrido/' + m[1]); return; }
  if (/^#\/?(estantes)?$/.test(h)) return;
  m = h.match(/^#\/?librero/); if (m) { history.replaceState(null, '', '#/libros'); return; }
}
// ── tema ───────────────────────────────────────────────────────────────────
export const Theme = {
  get() { return localStorage.getItem('v3-theme') || 'noche'; },
  set(t) { localStorage.setItem('v3-theme', t); document.documentElement.dataset.theme = t; },
  toggle() { this.set(this.get() === 'noche' ? 'dia' : 'noche'); }
};
// imagen con caída: portada → tipográfica
export function coverImg(b, opt = {}) {
  const src = cover(b, opt.big);
  const ph = `<span class="cv-ph" style="--c:${esc(b.col || '#444')}"><b>${esc(clip(b.t, 60))}</b><i>${esc(shortName(b.au[0] || b.a || ''))}</i></span>`;
  if (!src) return `<span class="cv" style="--c:${esc(b.col || '#444')}">${ph}</span>`;
  const full = cover(b, true);
  return `<span class="cv" style="--c:${esc(b.col || '#444')}"><img src="${esc(src)}" alt="Portada de ${esc(b.t)}" loading="${opt.eager ? 'eager' : 'lazy'}" decoding="async" ${src !== full ? `onerror="if(!this.dataset.f){this.dataset.f=1;this.src='${esc(full)}'}else{this.remove()}"` : `onerror="this.remove()"`}>${ph}</span>`;
}
export function toast(msg) { let t = $('#toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), 2600); }
