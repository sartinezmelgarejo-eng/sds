// Libros — librero de pared (portadas | lomos × tema | autor | época | publicación) y página de estante.
import { S, $, $$, esc, norm, slug, fmtN, clip, getJSON, coverImg, shortName, authorHref, bookHref, seeded, daySeed, isMobile, REDUCED, pdfLink, prose, commonFull, toast } from '../core.js';

const ORDENES = [['tema', 'Temas'], ['autor', 'Autor'], ['epoca', 'Época'], ['publicacion', 'Publicación']];
const MODOS = [['portadas', 'Portadas'], ['lomos', 'Lomos']];
const BORN_KEY = 'v3-librero-born';
const MICO = {
  portadas: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="10" rx="1"/><rect x="13.5" y="3.5" width="7" height="10" rx="1"/><path d="M3.5 17.5h17M3.5 20.5h17"/></svg>',
  lomos: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V6h3v14M9 20V4h3v16M14 20V7h2.5v13M18 20l1.5-12 2 .3L20 20M3 20.5h18"/></svg>'
};
const estOf = b => (S.E[b.e] ? b.e : 'fundamentos');
const yn = b => (typeof b.yn === 'number' ? b.yn : parseInt(b.y, 10) || 0);
const hash = s => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const shuffle = (a, rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const byYear = (a, b) => yn(a) - yn(b) || norm(a.t).localeCompare(norm(b.t));
const surname = n => shortName(commonFull(n));
const initials = n => String(n).split(/\s+/).filter(w => /^[A-ZÁÉÍÓÚÑ]/.test(w)).slice(0, 2).map(w => w[0]).join('');
// texto claro u oscuro según la luminancia del lomo
function ink(hex) {
  const m = String(hex || '').match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i); if (!m) return '#fff';
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(c => c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4));
  return .2126 * r + .7152 * g + .0722 * b > .42 ? '#1b1611' : '#fbf5e6';
}
const authorsOf = b => (b.au.length ? b.au : []);
const authorLine = b => b.au.length ? b.au.slice(0, 2).join(' y ') + (b.au.length > 2 ? ' y otros' : '') : (b.a || '');

// ── agrupaciones ────────────────────────────────────────────────────────────
function groups(orden) {
  const B = S.books;
  if (orden === 'autor') {
    const own = Object.values(S.A).filter(a => a.books.length >= 2 && !/^(varios|inehrm)/i.test(a.name))
      .sort((a, b) => b.books.length - a.books.length || norm(surname(a.name)).localeCompare(norm(surname(b.name))));
    const ownSet = new Set(own.map(a => a.k));
    const G = own.map(a => ({ key: 'a-' + a.k, kind: 'autor', a, title: a.name, short: surname(a.name), books: a.books.map(id => S.B[id]).filter(Boolean).sort(byYear) }));
    const rest = {}, varios = [];
    for (const b of B) {
      const au = authorsOf(b);
      if (!au.length) { varios.push(b); continue; }
      if (au.some(n => ownSet.has(slug(commonFull(n))))) continue;
      const L = (norm(surname(au[0]))[0] || '#').toUpperCase();
      (rest[/[A-Z]/.test(L) ? L : '#'] ||= []).push(b);
    }
    for (const L of Object.keys(rest).sort()) G.push({ key: 'l-' + L, kind: 'letra', title: L, short: L, books: rest[L].sort((a, b) => norm(surname(a.au[0])).localeCompare(norm(surname(b.au[0]))) || byYear(a, b)) });
    if (varios.length) G.push({ key: 'varios', kind: 'varios', title: 'Obras colectivas', short: 'Varios', books: varios.sort(byYear) });
    return G;
  }
  if (orden === 'epoca') {
    const G = S.eras.map((e, i) => ({ key: 'era-' + i, kind: 'era', i, e, title: e.title, short: e.short, books: [] }));
    const sin = { key: 'sin', kind: 'sin', title: 'Sin lugar en la línea', short: 'Sin lugar', books: [] };
    for (const b of B) (b.er != null && G[b.er] ? G[b.er] : sin).books.push(b);
    G.forEach(g => g.books.sort(byYear)); sin.books.sort(byYear);
    return G.filter(g => g.books.length).concat(sin.books.length ? [sin] : []);
  }
  if (orden === 'publicacion') {
    const m = {};
    for (const b of B) { const y = yn(b); const k = y < 1800 ? 0 : Math.floor(y / 10) * 10; (m[k] ||= []).push(b); }
    return Object.keys(m).map(Number).sort((a, b) => a - b).map(k => ({ key: 'd-' + k, kind: 'decada', k, title: k ? `${k}–${k + 9}` : 'Antes de 1800', short: k ? k + 's' : '<1800', books: m[k].sort(byYear) }));
  }
  // tema
  return S.estantes.map(e => ({ key: 'e-' + e.id, kind: 'estante', est: e, title: e.name, short: e.num + ' · ' + e.name, books: B.filter(b => estOf(b) === e.id).sort((a, b) => (a.er ?? 99) - (b.er ?? 99) || byYear(a, b)) }));
}

function headHTML(g) {
  const n = g.books.length, nl = `${n} ${n === 1 ? 'libro' : 'libros'}`;
  if (g.kind === 'estante') { const e = g.est; return `<div class="shelf-hd"><span class="num">${esc(e.num)}</span><h2>${esc(e.name)}</h2><p class="desc">${esc(e.desc)}</p><div class="meta"><span class="chip">${nl}</span><a class="chip" href="#/estante/${e.id}">Ensayo y voces →</a></div></div>`; }
  if (g.kind === 'autor') {
    const a = g.a, img = a.img ? `<img class="lb-ret" src="${esc(a.img)}" alt="" width="64" height="64" loading="lazy" decoding="async">` : `<span class="lb-ret mono-ini" aria-hidden="true">${esc(initials(a.name))}</span>`;
    return `<div class="shelf-hd lb-autor">${img}<h2>${esc(a.name)}</h2>${a.years ? `<p class="desc">${esc(a.years)}</p>` : ''}<div class="meta"><span class="chip">${nl}</span><a class="chip" href="${authorHref(a.name)}">Ver autor →</a></div></div>`;
  }
  if (g.kind === 'letra') return `<div class="shelf-hd lb-letra"><span class="num">${esc(g.title)}</span><h2>Otras voces · ${esc(g.title)}</h2><div class="meta"><span class="chip">${nl}</span></div></div>`;
  if (g.kind === 'varios') return `<div class="shelf-hd lb-letra"><span class="num">∗</span><h2>Obras colectivas</h2><p class="desc">Compilaciones, antologías y obras institucionales sin un autor único.</p><div class="meta"><span class="chip">${nl}</span></div></div>`;
  if (g.kind === 'era') { const e = g.e; return `<div class="shelf-hd lb-era" style="--era:var(--era-${g.i})"><span class="num">${g.i + 1}</span><h2>${esc(e.title)}</h2><p class="desc">${esc(e.years)}${e.kicker ? ' · ' + esc(e.kicker) : ''}. Libros que hablan sobre todo de esta era.</p><div class="meta"><span class="chip">${nl}</span><a class="chip" data-era style="--era:var(--era-${g.i})" href="#/era/${g.i}">Ver la era →</a></div></div>`; }
  if (g.kind === 'sin') return `<div class="shelf-hd lb-era"><span class="num">◌</span><h2>Sin lugar en la línea</h2><p class="desc">Libros de teoría, filosofía o método: no aportan eventos fechados a la línea del tiempo.</p><div class="meta"><span class="chip">${nl}</span></div></div>`;
  return `<div class="shelf-hd lb-dec"><span class="num">${g.k ? esc(String(g.k)) : '…'}</span><h2>${g.k ? `Publicados entre ${g.k} y ${g.k + 9}` : 'Publicados antes de 1800'}</h2><div class="meta"><span class="chip">${nl}</span></div></div>`;
}

function cardHTML(b, i, born) {
  let cv = coverImg(b);
  cv = cv.replace(/<\/span>$/, `<span class="cv-cap"><b>${esc(clip(b.t, 70))}</b><i>${esc(clip(authorLine(b), 40))} · ${esc(b.y)}</i></span></span>`);
  if (born) cv = cv.replace('<span class="cv" style="', `<span class="cv born" style="--i:${Math.min(i, 48)};`);
  return `<a href="${bookHref(b.id)}" aria-label="${esc(b.t)} — ${esc(authorLine(b))}, ${esc(b.y)}">${cv}</a>`;
}
function lomoHTML(b, i, born) {
  const h = hash(b.id), H = b.sh || 150 + h % 46, W = b.sw || 30 + (h >> 7) % 12;
  const sur = b.au.length ? surname(b.au[0]) : (b.a || '').split(/[\s(;]/)[0];
  return `<a class="lomo${born ? ' born' : ''}" href="${bookHref(b.id)}" style="--c:${esc(b.col || '#555')};--w:${W}px;--h:${H}px;--ink:${ink(b.col)};--i:${Math.min(i, 60)};--band:${h % 3}" title="${esc(b.t)} — ${esc(authorLine(b))}, ${esc(b.y)}"><span class="lt">${esc(clip(b.t, 56))}</span><span class="ls">${esc(sur)}</span></a>`;
}

// ── LIBRERO ─────────────────────────────────────────────────────────────────
let L = null;
function readP(params, q) {
  const modo = params[0] || (q.modo === 'lomos' ? 'lomos' : 'portadas');
  const orden = params[1] || (ORDENES.some(o => o[0] === q.orden) ? q.orden : 'tema');
  return { modo, orden };
}
const href = (modo, orden) => (modo === 'portadas' && orden === 'tema') ? '#/libros' : `#/libros/${modo}/${orden}`;

function render(main, P) {
  if (L) L.io?.disconnect(), L.spy?.disconnect();
  const G = groups(P.orden);
  const born = !REDUCED && !sessionStorage.getItem(BORN_KEY + P.modo);
  try { sessionStorage.setItem(BORN_KEY + P.modo, '1'); } catch (e) { }
  L = { main, P, G, born, filled: new Set() };
  const cnt = P.orden === 'tema' ? `${S.books.length} libros · ${S.estantes.length} estantes`
    : P.orden === 'autor' ? `${S.books.length} libros · ${G.filter(g => g.kind === 'autor').length} autores con estante propio`
      : P.orden === 'epoca' ? `${S.books.length} libros · ${G.length} épocas` : `${S.books.length} libros · ${G.length} décadas`;
  const W = Math.min(1240, innerWidth) - (isMobile() ? 32 : 64);
  const est = g => {
    const n = g.books.length;
    if (P.modo === 'lomos') return Math.ceil(n * 38 / W) * 190 + 30;
    const cols = isMobile() ? 3 : Math.max(2, Math.floor((W + 14) / 146)); const cw = (W - (cols - 1) * 14) / cols;
    return Math.ceil(n / cols) * (cw * 1.5 + 18);
  };
  main.innerHTML = `<div class="wrap screen librero lb-${P.modo}">
  <h1 class="sr-only">Librero: ${S.books.length} libros por ${esc(ORDENES.find(o => o[0] === P.orden)[1].toLowerCase())}</h1>
  <div class="libbar">
    <div class="seg" role="group" aria-label="Ordenar por">${ORDENES.map(([k, t]) => `<a href="${href(P.modo, k)}" aria-pressed="${k === P.orden}">${t}</a>`).join('')}</div>
    <div class="seg modo" role="group" aria-label="Ver como">${MODOS.map(([k, t]) => `<a href="${href(k, P.orden)}" aria-pressed="${k === P.modo}" aria-label="${t}">${MICO[k]}<span>${t}</span></a>`).join('')}</div>
    <span class="cnt">${cnt}</span>
    <nav class="jump" aria-label="Saltar a una sección">${G.map((g, i) => `<button type="button" data-i="${i}"${g.kind === 'era' ? ` style="--era:var(--era-${g.i})"` : ''}>${esc(g.short)}<small>${g.books.length}</small></button>`).join('')}</nav>
  </div>
  ${G.map((g, i) => `<section class="lb-sec" id="ls-${i}" data-i="${i}" aria-label="${esc(g.title)}" style="contain-intrinsic-size:auto ${Math.round(est(g) + 160)}px">${headHTML(g)}<div class="${P.modo === 'lomos' ? 'lomos' : 'covers'}" data-fill></div></section>`).join('')}
</div>${G.length <= 24 ? `<nav class="librail" aria-label="Secciones">${G.map((g, i) => `<a href="#/libros" data-i="${i}" title="${esc(g.title)}" aria-label="${esc(g.title)}"></a>`).join('')}</nav>` : ''}`;

  const fill = sec => {
    const i = +sec.dataset.i; if (L.filled.has(i)) return; L.filled.add(i);
    const box = $('[data-fill]', sec), g = G[i];
    box.innerHTML = g.books.map((b, k) => P.modo === 'lomos' ? lomoHTML(b, k, L.born) : cardHTML(b, k, L.born)).join('');
    sec.classList.add('filled');
  };
  L.io = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { fill(e.target); L.io.unobserve(e.target); } }, { rootMargin: '900px 0px' });
  const secs = $$('.lb-sec', main);
  secs.forEach(s => L.io.observe(s));
  // primeras secciones de inmediato (pintar algo ya)
  secs.slice(0, 1).forEach(fill);
  // barra de saltos: resaltar la sección visible
  const jump = $('.jump', main), rail = $('.librail', main);
  const mark = i => {
    if (L.cur === i) return; L.cur = i;
    $$('button', jump).forEach(b => b.classList.toggle('on', +b.dataset.i === i));
    if (rail) $$('a', rail).forEach(a => a.classList.toggle('on', +a.dataset.i === i));
    const b = $(`button[data-i="${i}"]`, jump); if (b) { const l = b.offsetLeft - jump.clientWidth / 2 + b.clientWidth / 2; jump.scrollTo({ left: Math.max(0, l), behavior: REDUCED ? 'auto' : 'smooth' }); }
  };
  const vis = new Map();
  L.spy = new IntersectionObserver(es => {
    for (const e of es) vis.set(+e.target.dataset.i, e.isIntersecting);
    const on = [...vis].filter(([, v]) => v).map(([k]) => k).sort((a, b) => a - b);
    if (on.length) mark(on[0]);
  }, { rootMargin: '-30% 0px -60% 0px' });
  secs.forEach(s => L.spy.observe(s));
  mark(0);
  const go = i => {
    const sec = secs[i]; if (!sec) return;
    for (let k = 0; k <= i; k++) fill(secs[k]);   // rellenar antes de saltar para que la posición no se mueva
    const top = sec.getBoundingClientRect().top + scrollY - ($('.libbar', main).offsetHeight + parseInt(getComputedStyle(document.documentElement).getPropertyValue('--top') || 56) + 6);
    scrollTo({ top, behavior: REDUCED ? 'auto' : 'smooth' });
  };
  jump.addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(+b.dataset.i); });
  rail?.addEventListener('click', e => { const a = e.target.closest('a'); if (a) { e.preventDefault(); go(+a.dataset.i); } });
}

export const librero = {
  name: 'libros', door: 'libros',
  enter(params, q, main) { render(main, readP(params, q)); },
  update(params, q, main) { const P = readP(params, q); if (L && P.modo === L.P.modo && P.orden === L.P.orden) return; render(main, P); scrollTo(0, 0); },
  leave() { if (L) { L.io?.disconnect(); L.spy?.disconnect(); } L = null; }
};

// ── ESTANTE ─────────────────────────────────────────────────────────────────
let T = null;
async function quotesPool(est, books) {
  const ids = new Set(books.map(b => b.id));
  const all = await getJSON('citas.json').catch(() => []);
  let pool = all.filter(r => ids.has(r[0])).map(r => ({ b: r[0], x: r[1], p: r[2], pp: r[3] }));
  if (pool.length < 12) {
    // completar con las citas de unos libros al azar del estante
    const rnd = seeded(daySeed() + hash(est.id));
    const extra = shuffle(books.filter(b => b.nq), rnd).slice(0, 4);
    const got = await Promise.all(extra.map(b => getJSON('libro/' + b.id + '.json').catch(() => null)));
    got.forEach((j, k) => { if (j && j.quotes) for (const qq of j.quotes) if (!pool.some(x => x.b === extra[k].id && x.x === qq.text)) pool.push({ b: extra[k].id, x: qq.text, p: qq.page, pp: qq.pdfPage }); });
  }
  return pool.filter(c => c.x && S.B[c.b]);
}
const pageLabel = p => { p = String(p || '').trim(); return /^\d/.test(p) ? 'p. ' + p : p; };
function vozHTML(c) {
  const b = S.B[c.b];
  return `<div class="voz"><div class="x">“${esc(c.x)}”</div><div class="s"><a class="cv-mini" href="${bookHref(b.id)}" aria-hidden="true" tabindex="-1"><img src="${esc('covers/th/' + b.id + '.jpg')}" alt="" width="44" height="64" loading="lazy" onerror="this.remove()"></a><div class="st"><a href="${bookHref(b.id)}"><b>${esc(b.t)}</b></a>${b.au[0] ? ' · ' + esc(b.au[0]) : ''}<div class="pl">${pdfLink(b, pageLabel(c.p), c.pp, 'PDF')}</div></div></div></div>`;
}
function drawQuotes(first) {
  const box = $('.est-voces', T.main); if (!box || !T.pool) return;
  if (!T.pool.length) { box.innerHTML = `<p class="mute">Todavía no hay citas registradas para este estante.</p>`; $('.est-otras', T.main).hidden = true; return; }
  const rnd = first ? seeded(daySeed() + hash(T.est.id)) : Math.random;
  // cuatro voces de libros distintos, sin repetir las que se ven
  const seen = new Set(T.shown || []); const order = shuffle(T.pool, rnd);
  const out = [], books = new Set();
  for (const c of order) { if (out.length >= 4) break; if (seen.has(c) && order.length > 8) continue; if (books.has(c.b) && T.pool.length > 12) continue; out.push(c); books.add(c.b); }
  for (const c of order) { if (out.length >= 4) break; if (!out.includes(c)) out.push(c); }
  T.shown = out;
  box.innerHTML = out.map(vozHTML).join('');
  if (!first && !REDUCED) { box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); }
}
function gridHTML(books, ord) {
  const s = books.slice();
  if (ord === 'titulo') s.sort((a, b) => norm(a.t).localeCompare(norm(b.t)));
  else if (ord === 'autor') s.sort((a, b) => norm(surname(a.au[0] || a.a)).localeCompare(norm(surname(b.au[0] || b.a))) || byYear(a, b));
  else if (ord === 'epoca') s.sort((a, b) => (a.er ?? 99) - (b.er ?? 99) || byYear(a, b));
  else s.sort(byYear);
  return s.map(b => `<a class="est-it" href="${bookHref(b.id)}">${coverImg(b)}<b>${esc(b.t)}</b><span>${esc(clip(authorLine(b), 60))}</span><small>${esc(b.y)}</small></a>`).join('');
}

export const estante = {
  name: 'estante', door: 'libros',
  async enter(params, q, main) {
    const id = decodeURIComponent(params[0] || '');
    const est = S.E[id];
    if (!est) {
      main.innerHTML = `<section class="empty-state"><h2>No encontré ese estante</h2><p>Los estantes son seis: ${S.estantes.map(e => `<a class="ref" href="#/estante/${e.id}">${esc(e.name)}</a>`).join(', ')}.</p><a class="btn" href="#/libros">Ir al librero</a></section>`;
      return;
    }
    const books = S.books.filter(b => estOf(b) === id);
    const idx = S.estantes.indexOf(est), prev = S.estantes[(idx + S.estantes.length - 1) % S.estantes.length], next = S.estantes[(idx + 1) % S.estantes.length];
    // voces: autores del estante
    const A = {};
    for (const b of books) for (const n of (b.au.length ? b.au : [])) { const k = slug(commonFull(n)); (A[k] ||= { k, name: commonFull(n), n: 0 }).n++; }
    const voces = Object.values(A).map(a => Object.assign(a, { info: S.A[a.k] || {} })).sort((a, b) => b.n - a.n || (!!b.info.img - !!a.info.img) || norm(surname(a.name)).localeCompare(norm(surname(b.name))));
    const TOP = isMobile() ? 6 : 12;
    const autorIt = (a, hid) => `<a class="autor-it${hid ? ' extra' : ''}" href="${authorHref(a.name)}"${hid ? ' hidden' : ''}>${a.info.img ? `<img src="${esc(a.info.img)}" alt="" width="52" height="52" loading="lazy" decoding="async">` : `<span class="mono-ini" aria-hidden="true">${esc(initials(a.name))}</span>`}<div><b>${esc(a.name)}</b><small>${a.n} ${a.n === 1 ? 'libro' : 'libros'} aquí${a.info.years ? ' · ' + esc(a.info.years) : ''}</small></div></a>`;
    // eras de las que habla el estante
    const ec = {}; let sin = 0; for (const b of books) b.er != null ? ec[b.er] = (ec[b.er] || 0) + 1 : sin++;
    const emax = Math.max(1, ...Object.values(ec));
    const eraBar = Object.keys(ec).map(Number).sort((a, b) => a - b).map(i => `<a role="listitem" href="#/era/${i}" style="--era:var(--era-${i});--p:${(ec[i] / emax * 100).toFixed(1)}%" title="${esc(S.eras[i].title)} · ${esc(S.eras[i].years)}"><span>${esc(S.eras[i].title)}</span><small>${ec[i]}</small><i></i></a>`).join('');
    const yrs = books.map(yn).filter(Boolean);
    T = { main, est, books, pool: null, shown: null };
    main.innerHTML = `<article class="wrap screen estante">
  <nav class="crumbs mono" aria-label="Ruta"><a href="#/libros">Librero</a><span aria-hidden="true">/</span><span>Estante ${esc(est.num)}</span></nav>
  <header class="shelf-hd est-hd"><span class="num">${esc(est.num)}</span><h1>${esc(est.name)}</h1><p class="desc">${esc(est.desc)}</p>
    <div class="meta"><span class="chip">${books.length} libros</span><span class="chip">${voces.length} autores</span>${yrs.length ? `<span class="chip">publicados ${Math.min(...yrs) < 0 ? fmtN(-Math.min(...yrs)) + ' a.C.' : Math.min(...yrs)}–${Math.max(...yrs)}</span>` : ''}<a class="chip" href="#/libros">Ver el librero →</a></div></header>
  <div class="est-cuerpo">
    <div class="essay"><p class="cap">${prose(est.essay)}</p></div>
    <aside class="est-lado">
      <span class="lab">De qué tiempos habla</span>
      <div class="est-eras" role="list">${eraBar}</div>
      ${sin ? `<p class="mute small">${sin} ${sin === 1 ? 'libro' : 'libros'} de teoría o método, sin lugar en la línea.</p>` : ''}
      <a class="btn" href="#/tiempo">Entrar al tiempo →</a>
    </aside>
  </div>
  <h3 class="sec-h">Las voces de este estante · ${voces.length}</h3>
  <div class="autores est-autores">${voces.map((a, i) => autorIt(a, i >= TOP)).join('')}</div>
  ${voces.length > TOP ? `<button class="btn ghost est-todos" type="button" aria-expanded="false">Ver los ${voces.length} autores</button>` : ''}
  <h3 class="sec-h">Lo que dicen sus libros</h3>
  <div class="voces est-voces" aria-live="polite"><div class="sk block"></div><div class="sk block"></div><div class="sk block"></div><div class="sk block"></div></div>
  <button class="btn est-otras" type="button">Otras voces <span aria-hidden="true">↻</span></button>
  <h3 class="sec-h">Los ${books.length} libros</h3>
  <div class="est-ord" role="group" aria-label="Ordenar">${[['anio', 'Año'], ['epoca', 'Época'], ['titulo', 'Título'], ['autor', 'Autor']].map(([k, t], i) => `<button class="chip${i ? '' : ' on'}" data-o="${k}" aria-pressed="${!i}">${t}</button>`).join('')}</div>
  <div class="covers est-grid">${gridHTML(books, 'anio')}</div>
  <nav class="est-nav" aria-label="Otros estantes"><a href="#/estante/${prev.id}"><span class="lab mute">← Estante ${esc(prev.num)}</span><b>${esc(prev.name)}</b></a><a href="#/estante/${next.id}"><span class="lab mute">Estante ${esc(next.num)} →</span><b>${esc(next.name)}</b></a></nav>
</article>`;
    $('.est-todos', main)?.addEventListener('click', e => { const open = e.currentTarget.getAttribute('aria-expanded') !== 'true'; $$('.est-autores .extra', main).forEach(a => a.hidden = !open); e.currentTarget.setAttribute('aria-expanded', open); e.currentTarget.textContent = open ? 'Ver menos' : `Ver los ${voces.length} autores`; });
    $('.est-ord', main).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('.est-ord button', main).forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); $('.est-grid', main).innerHTML = gridHTML(books, b.dataset.o); });
    $('.est-otras', main).addEventListener('click', () => drawQuotes(false));
    const my = T;
    try { const pool = await quotesPool(est, books); if (T !== my) return; T.pool = pool; drawQuotes(true); }
    catch (e) { if (T === my) { $('.est-voces', main).innerHTML = `<p class="mute">No se pudieron cargar las citas.</p>`; toast('No se pudieron cargar las citas'); } }
  },
  leave() { T = null; }
};
