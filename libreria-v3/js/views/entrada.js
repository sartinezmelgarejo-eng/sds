// Entrada — la portada viva (cosmos): cielo sembrado por la fecha, globo con pines, reparto del día en órbita,
// "Hoy en la historia", destacado al azar con "Otro ↻", portadas que rotan, banda Star Wars de recorridos,
// riel de eras, puertas rápidas y, debajo, los seis estantes.
import { S, $, $$, esc, fmtN, clip, slug, getJSON, loadEvents, ev, evById, coverImg, cover, shortName, authorHref, bookHref, evHref,
  seeded, daySeed, isMobile, REDUCED, MESES, yearText, fechaLarga, pdfLink, commonFull } from '../core.js';
import { Globe } from '../globe.js';
import { stars, crawl } from '../engine.js';
import { openPalette } from '../search.js';

// libreria-data/tiempo-v1/img/per-<slug>.jpg (41 retratos)
const PERS = [
  ['bolivar', 'Bolívar', 'Simón Bolívar'], ['bonfil', 'Bonfil', 'Guillermo Bonfil Batalla'], ['calles', 'Calles', 'Plutarco Elías Calles'],
  ['cardenas', 'Cárdenas', 'Lázaro Cárdenas'], ['carlos-v', 'Carlos V', 'Carlos V'], ['carranza', 'Carranza', 'Venustiano Carranza'],
  ['che', 'Che', 'Ernesto Che Guevara'], ['cortes', 'Cortés', 'Hernán Cortés'], ['cuauhtemoc', 'Cuauhtémoc', 'Cuauhtémoc'],
  ['dussel', 'Dussel', 'Enrique Dussel'], ['engels', 'Engels', 'Friedrich Engels'], ['escobedo', 'Escobedo', 'Mariano Escobedo'],
  ['felipe-angeles', 'Felipe Ángeles', 'Felipe Ángeles'], ['fidel', 'Fidel', 'Fidel Castro'], ['francisco-villa', 'Villa', 'Francisco Villa'],
  ['guadalupe-victoria', 'Guadalupe Victoria', 'Guadalupe Victoria'], ['hidalgo', 'Hidalgo', 'Miguel Hidalgo'], ['humboldt', 'Humboldt', 'Alexander von Humboldt'],
  ['iturbide', 'Iturbide', 'Agustín de Iturbide'], ['juarez', 'Juárez', 'Benito Juárez'], ['lenin', 'Lenin', 'V. I. Lenin'],
  ['leona-vicario', 'Leona Vicario', 'Leona Vicario'], ['madero', 'Madero', 'Francisco I. Madero'], ['mao', 'Mao', 'Mao Zedong'],
  ['marti', 'Martí', 'José Martí'], ['marx', 'Marx', 'Karl Marx'], ['maximiliano', 'Maximiliano', 'Maximiliano de Habsburgo'],
  ['miramon', 'Miramón', 'Miguel Miramón'], ['moctezuma', 'Moctezuma', 'Moctezuma'], ['morelos', 'Morelos', 'José María Morelos'],
  ['napoleon', 'Napoleón', 'Napoleón'], ['nezahualcoyotl', 'Nezahualcóyotl', 'Nezahualcóyotl'], ['obregon', 'Obregón', 'Álvaro Obregón'],
  ['porfirio-diaz', 'Porfirio Díaz', 'Porfirio Díaz'], ['ricardo-flores-magon', 'Flores Magón', 'Ricardo Flores Magón'], ['sandino', 'Sandino', 'Augusto C. Sandino'],
  ['stalin', 'Stalin', 'Iósif Stalin'], ['vicente-guerrero', 'Guerrero', 'Vicente Guerrero'], ['weber', 'Weber', 'Max Weber'],
  ['xavier-mina', 'Mina', 'Xavier Mina'], ['zapata', 'Zapata', 'Emiliano Zapata']
];
const perImg = s => `libreria-data/tiempo-v1/img/per-${s}.jpg`;
const VAGO = /^(m[eé]xico|europa|china|ee\.?\s?uu\.?|estados unidos|africa|áfrica|asia|am[eé]rica|global|mundo|centroam[eé]rica)$/i;
const ATLAS_N = 62;
const ICO = {
  libros: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 2.5 15.5-3.5 1z"/></svg>',
  tiempo: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18M6 18V9M10 18V5M14 18v-7M18 18V8"/></svg>',
  atlas: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c3 3 3 13 0 16M12 4c-3 3-3 13 0 16"/></svg>',
  recorridos: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h6a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8h6"/></svg>',
  autores: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.5 4.5-7 8-7s7 2.5 8 7"/></svg>',
  lupa: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>'
};

let E = null;   // estado vivo de la vista

const shuffle = (a, rnd) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, rnd) => a[Math.floor(rnd() * a.length)];
const estOf = b => (S.E[b.e] ? b.e : 'fundamentos');
const romanYear = y0 => y0 < -10000 ? '13,800 M a.C.' : y0 < 0 ? fmtN(-y0) + ' a.C.' : String(y0);

function stats() {
  const citas = S.books.reduce((a, b) => a + (b.ne || 0), 0);
  return { libros: S.books.length, eventos: S.core.stats?.events || 10717, citas, rutas: S.rutas.length, autores: Object.keys(S.A).length, eras: S.eras.length };
}

// ── cabezas: reparto del día en un anillo que gira despacio (CSS) con hilos de constelación ──
function castHTML(rnd) {
  // anillo cuadrado centrado en el globo (CSS: ancho = --size + 2·--gap); las cabezas van a r ≥ 47 % del ancho,
  // es decir, con el borde interior a ≥ 20 px del globo. El anillo gira despacio (CSS) y las cabezas contra-giran.
  const n = isMobile() ? 12 : 14;
  const cast = shuffle(PERS, rnd).slice(0, n);
  const pts = cast.map((p, i) => { const a = -Math.PI / 2 + i / n * Math.PI * 2 + (rnd() - .5) * .2; const r = 47.5 + (i % 3) * 1.1 + rnd() * .6; return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]; });
  let lines = '';
  pts.forEach((p, i) => { if (i % 4 === 3) return; const q = pts[(i + 1) % n]; lines += `<line x1="${p[0].toFixed(2)}" y1="${p[1].toFixed(2)}" x2="${q[0].toFixed(2)}" y2="${q[1].toFixed(2)}"/>`; });
  const heads = cast.map(([s, short, full], i) => {
    const ak = slug(commonFull(full)), au = S.A[ak];
    const href = au ? authorHref(full) : '#/buscar/' + encodeURIComponent(full);
    const sz = i % 5 === 0 ? ' l' : i % 3 === 0 ? ' s' : '';
    const named = sz === ' l' || i % 2 === 0;
    return `<a class="head in${sz}" data-slug="${s}" href="${href}" style="--x:${pts[i][0].toFixed(2)}%;--y:${pts[i][1].toFixed(2)}%;animation-delay:${i * 90}ms" aria-label="${esc(full)}${au ? ' (autor)' : ''}" title="${esc(full)}"><span class="up"><img src="${perImg(s)}" alt="" width="64" height="64" decoding="async">${named ? `<span class="n">${esc(short)}</span>` : ''}</span></a>`;
  }).join('');
  return `<div class="ring"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${heads}</div>`;
}

// ── destacado: cuatro clases, sembrado por el día, "Otro ↻" cambia de clase ──
const KINDS = ['cita', 'hoy', 'libro', 'autor'];
async function destacado(kind, rnd) {
  const box = $('.e-dest', E.el); if (!box) return;
  const my = ++E.destN;
  let h = '';
  if (kind === 'cita') {
    const pool = S.core.featured.filter(f => S.B[f.id] && f.q && f.q.length <= 260);
    const f = pick(pool.length ? pool : S.core.featured, rnd), b = S.B[f.id];
    h = `<span class="lab">Destacado · una voz</span>
      <div class="d-cita"><a class="d-cv" href="${bookHref(b.id)}" aria-label="${esc(b.t)}">${coverImg(b)}</a>
      <div><blockquote class="q">“${esc(f.q)}”</blockquote>
      <div class="src">— <a href="${bookHref(b.id)}"><b>${esc(b.t)}</b></a>${b.au[0] ? `, <a href="${authorHref(b.au[0])}">${esc(b.au[0])}</a>` : b.a ? ', ' + esc(b.a) : ''} ${pdfLink(b, /^\d/.test(String(f.p || '').trim()) ? 'p. ' + String(f.p).trim() : f.p, null, 'PDF')}</div></div></div>`;
  } else if (kind === 'hoy') {
    const list = await hoyList();
    if (my !== E.destN) return;
    if (!list.length) return destacado('libro', rnd);
    const e = pick(list, rnd), now = new Date().getFullYear();
    const bs = e.books.map(i => S.books[i]).filter(Boolean).slice(0, 3);
    h = `<span class="lab">Destacado · un día como hoy${e.yn > 0 && e.yn < now ? `, hace ${fmtN(now - Math.trunc(e.yn))} años` : ''}</span>
      <div class="d-ev"><div class="fecha">${esc(fechaLarga(e))}</div><a class="t" href="${evHref(e.id)}">${esc(e.t)}</a>
      <div class="m">${e.place ? `<a href="#/lugar/${esc(e.place.slug || slug(e.place[0]))}">${esc(e.place[0])}</a>` : 'Sin lugar fijo'}${bs.length ? ' · lo cuentan ' + bs.map(b => `<a href="${bookHref(b.id)}"><i>${esc(clip(b.t, 48))}</i></a>`).join(', ') : ''}</div></div>`;
  } else if (kind === 'libro') {
    const pool = S.books.filter(b => b.dk && b.ne > 10);
    const b = pick(pool.length ? pool : S.books, rnd), est = S.E[estOf(b)];
    h = `<span class="lab">Destacado · un libro</span>
      <div class="d-libro"><a class="d-cv big" href="${bookHref(b.id)}" aria-label="${esc(b.t)}">${coverImg(b)}</a>
      <div><a class="t" href="${bookHref(b.id)}">${esc(b.t)}</a>
      <div class="a">${b.au.length ? b.au.slice(0, 2).map(n => `<a href="${authorHref(n)}">${esc(n)}</a>`).join(' y ') : esc(b.a)} · ${esc(b.y)}</div>
      <div class="m">${est ? `<a href="#/estante/${est.id}">Estante ${esc(est.num)} · ${esc(est.name)}</a><br>` : ''}${b.ne ? fmtN(b.ne) + ' citas en el tiempo' : ''}${b.dk ? ` · presentación de ${b.dk} láminas` : ''}</div></div></div>`;
  } else {
    const pool = Object.values(S.A).filter(a => a.img && a.bio);
    const a = pick(pool, rnd);
    h = `<span class="lab">Destacado · una voz de la biblioteca</span>
      <div class="d-autor"><a class="d-ret" href="${authorHref(a.name)}" aria-label="${esc(a.name)}"><img src="${esc(a.img)}" alt="" width="72" height="72" loading="lazy" decoding="async"></a>
      <div><a class="t" href="${authorHref(a.name)}">${esc(a.name)}</a>${a.years ? `<span class="yrs">${esc(a.years)}</span>` : ''}
      <p class="bio">${esc(clip(a.bio, 190))}</p>
      <div class="m">${a.books.length} ${a.books.length === 1 ? 'libro' : 'libros'} en la biblioteca · <a href="${authorHref(a.name)}">ver sus obras →</a></div></div></div>`;
  }
  box.dataset.kind = kind;
  box.querySelector('.d-body').innerHTML = h;
  if (E.destAnim && !REDUCED) { box.classList.remove('swap'); void box.offsetWidth; box.classList.add('swap'); }
  E.destAnim = true;
}

// ── hoy en la historia ──
async function hoyList() {
  if (E.hoy) return E.hoy;
  const d = new Date(), mm = String(d.getMonth() + 1).padStart(2, '0'), dd = String(d.getDate()).padStart(2, '0');
  const H = await getJSON(`hoy/${mm}.json`);   // filas autosuficientes: no hace falta el índice de eventos
  E.hoy = (H[dd] || []).map(r => Array.isArray(r) ? { id: r[0], y: r[1], yn: r[2], m: r[3], d: r[4], t: r[5], place: r[6] ? Object.assign([r[6]], { slug: r[7] }) : null, books: r[8] || [] } : null).filter(Boolean);
  return E.hoy;
}
async function marquee() {
  const tr = $('.marquee .track', E.el); if (!tr) return;
  try {
    const list = await hoyList(); if (!E || !tr.isConnected) return;
    if (!list.length) { tr.innerHTML = `<a href="#/hoy">Ninguna efeméride registrada para hoy · ver el calendario →</a>`; tr.style.animation = 'none'; return; }
    const one = list.map(e => `<a href="${evHref(e.id)}"><b>${esc(e.yn != null && e.yn < 0 ? yearText(e.y, e.yn).replace(' de años', '') : (e.yn != null ? Math.trunc(e.yn) : e.y))}</b>${esc(clip(e.t, 120))}</a>`).join('<i class="sep" aria-hidden="true">✦</i>');
    tr.innerHTML = `<span class="mq-set">${one}<i class="sep" aria-hidden="true">✦</i></span><span class="mq-set" aria-hidden="true">${one}<i class="sep">✦</i></span>`;
    tr.querySelectorAll('.mq-set[aria-hidden] a').forEach(a => a.tabIndex = -1);
    tr.style.setProperty('--mdur', Math.max(40, list.length * 9) + 's');
    tr.classList.add('on');
  } catch (e) { tr.innerHTML = `<a href="#/hoy">Ver qué pasó un día como hoy →</a>`; }
}

// ── globo ──
async function globe() {
  const el = $('.stage .globe', E.el); if (!el) return;
  const mob = isMobile();
  const g = E.g = new Globe(el, { lon: -96, lat: 17, night: 1, tex: mob ? 'libreria-v3/img/earth-1024.webp' : undefined });
  if (!g.ok) el.classList.add('nogl');
  g.onPick(p => { if (p.slug) location.hash = '#/lugar/' + p.slug; });
  const pl = await getJSON('places.json').catch(() => null); if (!pl || !E || E.g !== g) return;
  // mismos slugs que loadEvents() (núcleo), sin tener que bajar el índice de eventos
  const seen = {}; const slugs = pl.map(p => { if (p.slug) return p.slug; const s = slug(p[0]) || 'lugar'; let k = s, n = 2; while (seen[k]) k = s + '-' + n++; seen[k] = 1; return k; });
  g.setPins(pl.map((p, i) => p[4] >= 3 ? { la: p[2], ln: p[3], n: p[4], vago: VAGO.test(p[0]) || (Math.abs(p[2] - 23.63) < .02 && Math.abs(p[3] + 102.55) < .02), id: i, slug: slugs[i], name: p[0] } : null).filter(Boolean));
  // rotación lenta cuando nadie lo toca
  if (REDUCED) return;
  let last = 0, idleUntil = 0;
  const poke = () => { idleUntil = performance.now() + 9000; };
  el.addEventListener('pointerdown', poke); el.addEventListener('wheel', poke, { passive: true });
  const spin = t => {
    if (!E || E.g !== g) return;
    E.raf = requestAnimationFrame(spin);
    if (document.hidden || g.vis === false || t < idleUntil || t - last < 33) return;
    const dt = last ? Math.min(100, t - last) : 33; last = t;
    g.lon -= dt * 0.0042; if (g.lon < -180) g.lon += 360;
    g.draw();
  };
  E.raf = requestAnimationFrame(spin);
}

// ── portadas que rotan ──
function rotator(rnd) {
  const box = $('.rot', E.el); if (!box) return;
  const pool = shuffle(S.books.filter(b => b.dk && b.c), rnd).slice(0, 15);
  let next = 3, slot = 0;
  box.innerHTML = pool.slice(0, 3).map((b, i) => `<a href="${bookHref(b.id)}" class="r${i}" title="${esc(b.t)}"><img src="${esc(cover(b))}" alt="Portada de ${esc(b.t)}" width="120" height="180" decoding="async"></a>`).join('');
  if (REDUCED || pool.length < 4) return;
  E.rotT = setInterval(() => {
    if (document.hidden || box.matches(':hover')) return;
    const a = box.children[slot]; const b = pool[next % pool.length]; next++;
    const im = new Image(); im.decoding = 'async';
    im.onload = () => { if (!a.isConnected) return; a.classList.add('out'); setTimeout(() => { const img = a.querySelector('img'); img.src = im.src; img.alt = 'Portada de ' + b.t; a.href = bookHref(b.id); a.title = b.t; a.classList.remove('out'); }, 650); };
    im.src = cover(b);
    slot = (slot + 1) % 3;
  }, 6500);
}

// ── estantes (debajo del cosmos) ──
function estantesHTML(rnd, st) {
  const per = isMobile() ? 10 : 14;
  const secs = S.estantes.map(e => {
    const bs = S.books.filter(b => estOf(b) === e.id);
    const row = shuffle(bs, rnd).slice(0, per);
    // las portadas se pintan solo cuando el estante se acerca a la pantalla (ver lazyShelves)
    E.rows[e.id] = row.map(b => `<a href="${bookHref(b.id)}" title="${esc(b.t)} — ${esc(b.a)}">${coverImg(b)}</a>`).join('') + `<a class="mas" href="#/estante/${e.id}" aria-label="Ver los ${bs.length} libros de ${esc(e.name)}"><span>Los ${bs.length}<br>libros<br>→</span></a>`;
    return `<section class="est">
      <h2><a href="#/estante/${e.id}"><span class="num">${esc(e.num)}</span> · ${esc(e.name)}</a> <span class="lab">${bs.length} libros</span></h2>
      <p class="desc">${esc(e.desc)} <a class="go" href="#/estante/${e.id}">Ensayo y voces →</a></p>
      <div class="shelf-row" data-row="${e.id}">${row.map(() => '<span class="sk cover" aria-hidden="true"></span>').join('')}</div>
    </section>`;
  }).join('');
  return `<div class="estantes wrap e-below">
      <header class="est-intro"><span class="lab">La biblioteca</span><h2>Seis estantes, <em>${fmtN(st.libros)} libros</em></h2><a class="btn" href="#/libros">Ver el librero completo →</a></header>
      ${secs}
      <div class="cifras" aria-label="La biblioteca en cifras">
        <a href="#/libros"><b>${fmtN(st.libros)}</b>libros</a><a href="#/tiempo"><b>${fmtN(st.eventos)}</b>eventos</a><a href="#/tiempo"><b>${fmtN(st.citas)}</b>citas en el tiempo</a>
        <a href="#/recorridos"><b>${fmtN(st.rutas)}</b>recorridos</a><a href="#/autores"><b>${fmtN(st.autores)}</b>autores</a><a href="#/atlas"><b>${ATLAS_N}</b>conceptos</a><a href="#/tiempo"><b>${st.eras}</b>eras</a><a href="#/tiempo"><b>2,608</b>lugares</a>
      </div>
  </div>`;
}

const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// banda: solo se piden las portadas de las rutas que están (o están por entrar) en pantalla
function lazyCrawl(cw) {
  const tick = () => {
    if (document.hidden || !cw.isConnected) return;
    const W = innerWidth, pend = $$('.crawl img[data-src]', cw); if (!pend.length) { clearInterval(E.crawlT); return; }
    const vr = cw.getBoundingClientRect(); if (vr.bottom < -200 || vr.top > innerHeight + 200) return;
    for (const im of pend) { const r = im.parentElement.getBoundingClientRect(); if (r.right > -300 && r.left < W + 500) { im.src = im.dataset.src; delete im.dataset.src; } }
  };
  tick(); E.crawlT = setInterval(tick, 1500);
}
// estantes: las filas de portadas se pintan al acercarse
function lazyShelves() {
  const fill = row => { if (row.dataset.done) return; row.dataset.done = 1; row.innerHTML = E.rows[row.dataset.row] || ''; };
  if (!('IntersectionObserver' in window)) { $$('.shelf-row[data-row]', E.el).forEach(fill); return; }
  E.shIO = new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { fill(e.target); E.shIO.unobserve(e.target); } }, { rootMargin: '800px 0px' });
  $$('.shelf-row[data-row]', E.el).forEach(r => E.shIO.observe(r));
  // red de seguridad: tras un rato, pinta el resto (las portadas siguen siendo loading=lazy)
  setTimeout(() => { if (E && E.el && E.el.isConnected) $$('.shelf-row[data-row]', E.el).forEach(fill); }, 3500);
}

function railHTML() {
  const tot = S.eras.reduce((a, e) => a + Math.sqrt(e.n), 0);
  const W = Math.max(300, innerWidth - 300);
  return S.eras.map((e, i) => {
    const w = W * Math.sqrt(e.n) / tot, narrow = w < e.short.length * 6.6 + 8;
    return `<a class="e${narrow ? ' narrow' : ''}" href="#/era/${i}" style="--era:var(--era-${i});--w:${Math.sqrt(e.n).toFixed(2)}" title="${esc(e.title)} · ${esc(e.years)} · ${fmtN(e.n)} eventos"><i></i><b>${esc(e.short)}</b><small>${esc(romanYear(e.y0))}</small></a>`;
  }).join('') + `<a class="go" href="#/tiempo">Explorar todo el tiempo →</a>`;
}

function html(st, rnd) {
  const d = new Date();
  return `<section class="entrada" aria-label="Entrada">
  <canvas id="stars" class="stars" aria-hidden="true"></canvas>
  <div class="marquee" role="region" aria-label="Hoy en la historia"><a class="lab" href="#/hoy">Hoy en la historia · ${d.getDate()} de ${MESES[d.getMonth()]}</a><div class="mq-vp"><div class="track"><span class="mq-wait">Buscando lo que pasó un ${d.getDate()} de ${MESES[d.getMonth()]}…</span></div></div></div>
  <div class="izq">
    <h1>La biblioteca de la <em>historia</em> de México y del mundo</h1>
    <p class="lead">${fmtN(st.libros)} libros con sus citas verbatim sostienen ${fmtN(st.eventos)} eventos en el tiempo y en el mundo. Entra por un libro, por un año, por un lugar o por una voz.</p>
    <div class="stats"><div><b>${fmtN(st.libros)}</b>libros</div><div><b>${fmtN(st.eventos)}</b>eventos</div><div><b>${fmtN(st.citas)}</b>citas</div><div><b>${fmtN(st.rutas)}</b>recorridos</div></div>
    <button class="bigsearch" type="button" aria-label="Buscar en toda la biblioteca">${ICO.lupa}<span>Busca «1913», «Querétaro», «Villa», una cita…</span><kbd>⌘K</kbd></button>
    <nav class="puertas" aria-label="Puertas">
      <a href="#/libros">${ICO.libros}<b>Libros</b><small>${fmtN(st.libros)}</small></a>
      <a href="#/tiempo">${ICO.tiempo}<b>Tiempo</b><small>${fmtN(st.eventos)}</small></a>
      <a href="#/atlas">${ICO.atlas}<b>Atlas</b><small>${ATLAS_N}</small></a>
      <a href="#/recorridos">${ICO.recorridos}<b>Recorridos</b><small>${fmtN(st.rutas)}</small></a>
      <a href="#/autores">${ICO.autores}<b>Autores</b><small>${fmtN(st.autores)}</small></a>
    </nav>
  </div>
  <div class="stage">
    <div class="globe grab" role="img" aria-label="Globo con los lugares donde ocurren los eventos; toca un punto para abrir el lugar"><canvas class="g-gl"></canvas><canvas class="g-ov"></canvas></div>
    <div class="orbit" aria-label="Reparto del día">${castHTML(rnd)}</div>
    <div class="hint">Arrastra el globo · toca un lugar · toca una cabeza</div>
  </div>
  <div class="der">
    <div class="rot" aria-label="Portadas"></div>
    <div class="destacado e-dest" aria-live="polite"><div class="d-body"></div><button class="otro" type="button" aria-label="Otro destacado">Otro <span aria-hidden="true">↻</span></button></div>
  </div>
  <div class="crawl-wrap" aria-label="Recorridos: pasa el puntero para detener la banda"></div>
  <nav class="rail" aria-label="Las ${st.eras} eras">${railHTML()}</nav>
</section>
${estantesHTML(seeded(daySeed() + 77), st)}`;
}

export default {
  name: 'entrada', door: 'entrada',
  enter(params, q, main) {
    main.classList.add('cosmos', 'entrada-view');
    const seed = daySeed(), rnd = seeded(seed);
    const st = stats();
    E = { el: main, rows: {}, destN: 0, kind: 0, hoy: null, g: null, raf: 0, rotT: 0, stars: null, crawl: null, destAnim: false };
    main.innerHTML = html(st, rnd);
    // cielo
    E.stars = stars($('#stars', main), { seed, n: isMobile() ? 160 : undefined, maxR: 2.2, nebulae: [[.18, .2, .38, 'rgba(59,47,107,.30)'], [.82, .7, .42, 'rgba(47,163,154,.12)'], [.52, .45, .3, 'rgba(201,168,106,.06)']] });
    // búsqueda
    $('.bigsearch', main).addEventListener('click', () => openPalette());
    // destacado sembrado por el día; "Otro ↻" pasa a la siguiente clase
    E.kind = Math.floor(seeded(seed + 3)() * KINDS.length);
    destacado(KINDS[E.kind], seeded(seed + 11));
    $('.e-dest .otro', main).addEventListener('click', () => { E.kind = (E.kind + 1) % KINDS.length; destacado(KINDS[E.kind], Math.random); });
    // banda de recorridos (Star Wars)
    const cw = $('.crawl-wrap', main);
    const rutas = shuffle(S.rutas, seeded(seed + 5));
    E.crawl = crawl(cw, rutas, { cover: () => BLANK, href: r => '#/recorrido/' + r.id, secondsPerRuta: isMobile() ? 14 : 19 });
    $$('.crawl .track > a', cw).forEach((a, k) => { const r = rutas[k % rutas.length]; $$('img', a).forEach((im, j) => { const b = S.B[r.steps[j]?.b]; im.width = 42; im.height = 62; im.decoding = 'async'; im.alt = ''; if (b) im.dataset.src = cover(b); else im.remove(); }); });
    lazyCrawl(cw);
    $$('.crawl .track > a', cw).forEach((a, i, all) => { if (i >= all.length / 2) { a.tabIndex = -1; a.setAttribute('aria-hidden', 'true'); } });
    cw.addEventListener('focusin', () => cw.classList.add('paused')); cw.addEventListener('focusout', () => cw.classList.remove('paused'));
    // portadas que rotan, globo, marquesina (asíncronos: la página ya está pintada)
    lazyShelves();
    rotator(seeded(seed + 9));
    requestAnimationFrame(() => { if (E) globe(); });
    marquee();
  },
  leave() {
    if (!E) return;
    cancelAnimationFrame(E.raf); clearInterval(E.rotT); clearInterval(E.crawlT); E.shIO?.disconnect();
    try { E.g && E.g.destroy(); } catch (e) { }
    try { E.stars && E.stars.destroy(); } catch (e) { }
    E = null;
  }
};
