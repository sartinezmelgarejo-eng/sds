// Ficha del libro: cabecera · cornisa · lámina (deck) con narración · lectura · vitrina de citas en el tiempo ·
// conexiones (+ citado por) · autor · otros libros · relacionados. Caja de luz en #/libro/<id>/presentacion.
import { S, $, $$, esc, norm, slug, fmtN, clip, loadCore, getJSON, DATA, ERA_MAT, Router, authorHref, autorInfo, commonFull, shortName,
  cover, coverImg, slideURL, deckPoster, pdfBase, pdfLink, prose, bookHref, evHref, seeded, daySeed, isMobile, REDUCED, toast } from '../core.js';
import { speak, stop, keepAwake } from '../narr.js';

const TITLE0 = 'Librería — historia de México y del mundo';
const IC = {
  prev: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  play: '<svg class="i pl" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg><svg class="i pa" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
  full: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  close: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  link: '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>'
};
const matOf = er => norm(ERA_MAT[er] || 'papel');
const plural = (n, a, b) => fmtN(n) + ' ' + (n === 1 ? a : b);
const yearNum = lab => { const m = String(lab).match(/(-?\d[\d,.]*)/); if (!m) return null; let y = parseInt(m[1].replace(/[,.]/g, ''), 10); if (/a\.\s*C/i.test(lab)) y = -Math.abs(y); return y; };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
// '1965-03-12' → ['1965', '12 de marzo']; 'c. 1500 a.C.' → tal cual
function splitYear(lab) {
  const m = String(lab).match(/^(-?\d{1,4})-(\d\d)(?:-(\d\d))?$/);
  if (!m) return [String(lab), ''];
  const y = +m[1]; return [y < 0 ? (-y) + ' a.C.' : String(y), (m[3] ? +m[3] + ' de ' : '') + (MESES[+m[2] - 1] || '')];
}
// retratos de personajes (tiempo-v1) como respaldo cuando core.autores no trae imagen
const PER = 'bolivar bonfil calles cardenas carranza che cortes cuauhtemoc dussel engels escobedo felipe-angeles fidel francisco-villa guadalupe-victoria hidalgo humboldt iturbide juarez lenin leona-vicario madero mao marti marx maximiliano miramon moctezuma morelos napoleon nezahualcoyotl obregon porfirio-diaz ricardo-flores-magon sandino stalin vicente-guerrero weber xavier-mina zapata'.split(' ');
function perImg(n) {
  const w = new Set(norm(n).split(/[^a-z0-9]+/));
  const k = PER.find(p => p.split('-').every(x => w.has(x)));
  return k ? `libreria-data/tiempo-v1/img/per-${k}.jpg` : '';
}
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;

let L = null;   // estado de la vista

// ── narración del deck: decks/<id>/narration.js define window.__DECKNARR[id] ──
const NARR = {};
function loadNarr(b) {
  if (!b.nar) return Promise.resolve([]);
  if (window.__DECKNARR?.[b.id]) return Promise.resolve(window.__DECKNARR[b.id]);
  return NARR[b.id] ||= new Promise(res => {
    const s = document.createElement('script'); s.src = `decks/${b.id}/narration.js`; s.async = true;
    s.onload = () => res(window.__DECKNARR?.[b.id] || []); s.onerror = () => { delete NARR[b.id]; res([]); };
    document.head.append(s);
  });
}

// ── cabecera ──
function authorsHTML(b) {
  if (!b.au.length) return esc(b.a || '');
  const l = b.au.map(n => `<a href="${authorHref(n)}">${esc(n)}</a>`);
  return l.length > 1 ? l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1] : l[0];
}
function headHTML(b, d) {
  const est = S.E[b.e];
  const lab = [est ? `<a href="#/estante/${est.id}">${esc(est.num)} · ${esc(est.name)}</a>` : '', b.y ? esc(b.y) : '', d?.tipo ? esc(d.tipo === 'articulo' ? 'artículo' : d.tipo === 'compilacion' ? 'compilación' : d.tipo) : ''].filter(Boolean).join(' · ');
  const cnt = [b.nq ? plural(b.nq, 'cita', 'citas') : '', b.ne ? plural(b.ne, 'evento en el tiempo', 'eventos en el tiempo') : '', b.dk ? plural(b.dk, 'lámina', 'láminas') : ''].filter(Boolean);
  const base = pdfBase(b);
  const pdfBtn = b.pdfx ? `<span class="btn pdf off" aria-disabled="true" title="El sitio que alojaba este PDF ya no responde y no hay copia archivada">PDF no disponible</span>`
    : base ? `<a class="btn${b.pdfw ? ' pdf w' : ''}" href="${esc(base)}" target="_blank" rel="noopener"${b.pdfw ? ' title="El sitio original no responde: se abre la copia del Internet Archive"' : ''}>${b.pdfw ? 'PDF' : 'Abrir el PDF'}</a>` : '';
  const narrBtn = b.ne ? `<a class="btn" href="#/tiempo?libro=${encodeURIComponent(b.id)}&play=1">▶ Narrar sus ${plural(b.ne, 'evento', 'eventos')}</a>` : '';
  return `<div class="cab"><a class="lb-cv" href="${esc(cover(b, true) || '#/libro/' + b.id)}" target="_blank" rel="noopener" aria-label="Ver la portada en grande">${coverImg(b, { eager: true })}</a><div>
    <span class="lab">${lab}</span><h1>${esc(b.t)}</h1><div class="a">${authorsHTML(b)}</div>
    ${cnt.length ? `<div class="lb-cnt">${cnt.map(x => `<span>${x}</span>`).join('')}</div>` : ''}
    <div class="acts">${b.dk ? `<a class="btn solid lb-present" href="#/libro/${esc(b.id)}/presentacion">${IC.full} Presentación · ${b.dk}</a>` : ''}${pdfBtn}${narrBtn}</div></div></div>`;
}
function cornisaHTML(b) {
  const est = S.E[b.e], er = b.er != null ? S.eras[b.er] : null;
  const out = [];
  if (est) out.push(`<a class="chip" href="#/estante/${est.id}">${esc(est.num)} · ${esc(est.name)}</a>`);
  for (const n of b.au.slice(0, 3)) out.push(`<a class="chip" href="${authorHref(n)}">${esc(n)}</a>`);
  if (er) out.push(`<a class="chip" data-era style="--era:var(--era-${b.er})" href="#/era/${b.er}" title="${esc(er.title)}">${esc(er.short)} · ${esc(er.years)}</a>`);
  if (b.ne) {
    out.push('<span class="sep" aria-hidden="true"></span>');
    out.push(`<a class="chip" href="#/tiempo?libro=${encodeURIComponent(b.id)}">${plural(b.ne, 'evento en el tiempo', 'eventos en el tiempo')}</a>`);
  }
  if (b.nq) out.push(`<button type="button" class="chip lb-goto" data-to="lb-citas">${plural(b.nq, 'cita', 'citas')}</button>`);
  const rutas = (S.rutas || []).filter(r => r.steps.some(s => s.b === b.id));
  if (rutas.length === 1) out.push(`<a class="chip" href="#/recorrido/${esc(rutas[0].id)}">Recorrido · ${esc(clip(rutas[0].title, 46))}</a>`);
  else if (rutas.length > 1) out.push(`<details class="lb-pop"><summary class="chip">Está en ${rutas.length} recorridos ▾</summary><div class="lb-pop-box">${rutas.map(r => `<a href="#/recorrido/${esc(r.id)}">${esc(r.title)}<small>${r.steps.length} pasos</small></a>`).join('')}</div></details>`);
  out.push('<span class="lb-atlas"></span>');
  if (location.protocol === 'file:' && b.fp) {
    let bp = 'Users/samuelmartinez/Library/Mobile Documents/com~apple~CloudDocs/Documents/Books';
    try { bp = (localStorage.getItem('booksBasePath') || bp).replace(/\\/g, '/').replace(/^\/|\/$/g, ''); } catch (e) {}
    out.push(`<a class="chip" href="file:///${encodeURI(bp + '/' + b.fp)}" target="_blank">Abrir archivo local</a>`);
  }
  return `<nav class="cornisa" aria-label="Cruces de este libro">${out.join('')}</nav>`;
}

// ── lámina (deck) ──
function laminaHTML(b, d) {
  if (!b.dk) {
    return `<section class="lamina lb-sindeck" aria-label="Portada"><div class="frame"><div class="lb-bigcv" style="--c:${esc(b.col || '#444')}">${coverImg(b, { big: true, eager: true })}</div></div>
      <div class="narr"><span class="lab">Sin presentación</span><p>Este libro todavía no tiene láminas narradas.${b.ne ? ' Puedes escuchar los eventos que sostiene en la línea del tiempo.' : ''}</p>${b.ne ? `<div class="tr"><a class="btn solid" href="#/tiempo?libro=${encodeURIComponent(b.id)}&play=1">▶ Narrar sus ${plural(b.ne, 'evento', 'eventos')}</a></div>` : ''}</div></section>`;
  }
  const label = d?.deck?.label || '';
  return `<section class="lamina" aria-label="Presentación en láminas" aria-roledescription="carrusel">
  <div class="lam-main">
    <div class="frame" tabindex="0" aria-label="Lámina actual: clic para verla en grande; flechas para cambiar">
      <img class="slide" src="${deckPoster(b.id)}" width="1600" height="892" alt="Lámina 1 de ${b.dk}: ${esc(b.t)}" decoding="async" fetchpriority="high">
      <span class="n">Lámina <b class="lb-n">1</b> / ${b.dk}</span><div class="bar"><i></i></div>
    </div>
    <div class="lam-ctl" role="toolbar" aria-label="Controles de la presentación">
      <button class="btn icon lb-prev" type="button" aria-label="Lámina anterior (←)">${IC.prev}</button>
      <button class="btn icon solid lb-play" type="button" aria-label="Narrar las láminas (espacio)">${IC.play}</button>
      <button class="btn icon lb-next" type="button" aria-label="Lámina siguiente (→)">${IC.next}</button>
      <span class="lb-pos" aria-live="polite">1 / ${b.dk}</span>
      <a class="btn icon lb-present" href="#/libro/${esc(b.id)}/presentacion" aria-label="Pantalla completa">${IC.full}</a>
      <div class="pie"><b>Presentación</b>${esc(label)}${label ? ' · ' : ''}al final sigue con otro libro.</div>
    </div>
    <div class="filmstrip" aria-label="Láminas"></div>
  </div>
  <div class="narr"><span class="lab">Narración · lámina <span class="lb-n">1</span></span><p class="lb-sub" aria-live="off"></p>
    <div class="tr"><button class="btn icon solid lb-play" type="button" aria-label="Narrar las láminas">${IC.play}</button><div class="bar"><i></i></div><span class="lab mute"><span class="lb-n">1</span>/${b.dk}</span></div></div>
</section>`;
}
function filmstrip() {
  const fs = $('.filmstrip', L.el); if (!fs) return;
  const dk = L.b.dk, W = isMobile() ? 8 : 12;
  let a = Math.max(1, L.n - Math.floor(W / 2)); const z = Math.min(dk, a + W - 1); a = Math.max(1, z - W + 1);
  let h = '';
  if (a > 1) h += `<button type="button" class="fs-more" data-n="1" aria-label="Ir a la primera lámina">1…</button>`;
  for (let n = a; n <= z; n++) h += `<button type="button" class="fs${n === L.n ? ' on' : ''}" data-n="${n}" aria-label="Lámina ${n}"${n === L.n ? ' aria-current="true"' : ''}><img src="libreria-v3/img/th/${encodeURIComponent(L.b.id)}/${String(n).padStart(2, '0')}.webp" onerror="if(!this.dataset.f){this.dataset.f=1;this.src='${slideURL(L.b.id, n)}'}" alt="" loading="lazy" decoding="async" width="160" height="89"></button>`;
  if (z < dk) h += `<button type="button" class="fs-more" data-n="${dk}" aria-label="Ir a la última lámina">…${dk}</button>`;
  fs.innerHTML = h;
  const on = $('.fs.on', fs); if (on) fs.scrollLeft = Math.max(0, on.offsetLeft - fs.clientWidth / 2 + on.clientWidth / 2);
}
function loadSlide(img, n, cb) {
  const url = slideURL(L.b.id, n), my = (img._my = (img._my || 0) + 1);
  const im = new Image(); im.decoding = 'async'; im.src = url;
  const done = () => { if (img._my !== my) return; img.src = url; img.classList.remove('ld'); cb && cb(); };
  img.classList.add('ld');
  (im.decode ? im.decode().then(done, done) : (im.onload = im.onerror = done));
}
function preload(n) { if (L.b.dk && n >= 1 && n <= L.b.dk) { const i = new Image(); i.src = slideURL(L.b.id, n); } }
function goSlide(n, o = {}) {
  const b = L.b; if (!b.dk) return;
  n = Math.max(1, Math.min(b.dk, n)); const changed = n !== L.n; L.n = n;
  $$('.lb-n', L.el).forEach(x => x.textContent = n);
  const pos = $('.lb-pos', L.el); if (pos) pos.textContent = n + ' / ' + b.dk;
  const bar = $('.lamina .frame .bar i', L.el); if (bar) bar.style.setProperty('--p', (n / b.dk * 100).toFixed(1) + '%');
  const img = $('.lamina .slide', L.el);
  if (img && (changed || o.force || L.posterShown)) { L.posterShown = false; img.alt = `Lámina ${n} de ${b.dk}: ${b.t}`; loadSlide(img, n); }
  filmstrip(); subText();
  if (L.lb) lbShow();
  if (changed || o.force) { preload(n + 1); const u = `#/libro/${encodeURIComponent(b.id)}${L.lb || L.pres ? '/presentacion' : ''}${qsOf({ s: n > 1 ? n : null })}`; history.replaceState(null, '', u); }
  if (L.playing && !o.fromNarr && changed) narrate();
}
function qsOf(extra = {}) {
  const p = new URLSearchParams(); const q = { ruta: L.q.ruta, ...extra };
  for (const k in q) if (q[k] != null && q[k] !== '') p.set(k, q[k]);
  const s = p.toString(); return s ? '?' + s : '';
}
// subtítulo / transcripción de la lámina
async function subText(at, len) {
  const arr = await loadNarr(L.b); if (!L) return;
  const t = arr[L.n - 1] || '';
  L.cur = t;
  const html = at == null ? esc(t) : esc(t.slice(0, at)) + `<span class="k">${esc(t.slice(at, at + len))}</span>` + esc(t.slice(at + len));
  const p = $('.narr .lb-sub', L.el); if (p) { p.innerHTML = html || '<i class="mute">Sin narración para esta lámina.</i>'; }
  const nb = $('.narr .tr .bar i', L.el); if (nb) nb.style.setProperty('--p', at == null ? '0%' : ((at + len) / Math.max(1, t.length) * 100).toFixed(1) + '%');
  if (L.lb) { const s = $('.lb3-sub', L.lb); if (s) { s.innerHTML = html; s.classList.toggle('idle', !L.playing); } }
}
function narrate() {
  stop(); clearTimeout(L.ntm);
  loadNarr(L.b).then(arr => {
    if (!L || !L.playing) return;
    const t = arr[L.n - 1]; const id = L.b.id;
    if (!t) { L.ntm = setTimeout(() => advance(), 4000); return; }
    speak([{ role: 'detalle', text: t }], {
      onWord: (i, at, len) => { if (L && L.b.id === id) subText(at, len); },
      onEnd: done => { if (!done || !L || !L.playing || L.b.id !== id) return; L.ntm = setTimeout(() => advance(), 800); }
    });
  });
}
function advance() {
  if (!L || !L.playing) return;
  if (L.n < L.b.dk) { goSlide(L.n + 1, { fromNarr: true }); narrate(); }
  else if (L.lb) sigue(true);
  else setPlay(false);
}
function setPlay(on) {
  if (!L) return;
  if (on && !L.b.dk) return;
  L.playing = on; clearTimeout(L.ntm);
  $$('.lb-play', L.el).concat(L.lb ? $$('.lb-play', L.lb) : []).forEach(x => { x.classList.toggle('on', on); x.setAttribute('aria-label', on ? 'Pausar la narración' : 'Narrar las láminas'); });
  keepAwake(on);
  if (on) { cancelSigue(); narrate(); } else { stop(); subText(); }
}

// ── caja de luz (presentación) ──
function nextDeck(b) {
  const r = L.q.ruta && S.rutas.find(x => x.id === L.q.ruta);
  let seq;
  if (r && r.steps.some(s => s.b === b.id)) seq = r.steps.map(s => S.B[s.b]).filter(Boolean);
  else seq = S.books.filter(x => x.e === b.e);
  const i = seq.indexOf(b);
  for (let k = 1; k < seq.length; k++) { const x = seq[(i + k) % seq.length]; if (x && x.dk && !x.stub && x !== b) return x; }
  // estante sin otro deck: siguiente en el catálogo
  const j = S.books.indexOf(b);
  for (let k = 1; k < S.books.length; k++) { const x = S.books[(j + k) % S.books.length]; if (x.dk && !x.stub) return x; }
  return null;
}
function openLB() {
  const b = L.b; if (!b.dk) { Router.go(bookHref(b.id), true); return; }
  if (!L.lb) {
    const nx = nextDeck(b);
    const d = document.createElement('div'); d.className = 'lightbox open lb3'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Presentación: ' + b.t);
    d.innerHTML = `<div class="lb3-top"><a class="lb3-bk" href="${bookHref(b.id)}">${esc(b.t)}<small>${esc(b.au[0] || b.a || '')}</small></a><button class="lb3-x" type="button" aria-label="Cerrar la presentación (Esc)">${IC.close}</button></div>
      <div class="stage"><img class="lb3-img" src="${deckPoster(b.id)}" alt="" decoding="async"><button class="lb3-nav p" type="button" aria-label="Lámina anterior">${IC.prev}</button><button class="lb3-nav n" type="button" aria-label="Lámina siguiente">${IC.next}</button><div class="lb3-sigue" hidden></div></div>
      <div class="lb3-sub kar" aria-live="off"></div>
      <div class="bar"><button class="btn icon lb-prev" type="button" aria-label="Lámina anterior (←)">${IC.prev}</button><button class="btn icon solid lb-play" type="button" aria-label="Narrar las láminas (espacio)">${IC.play}</button><button class="btn icon lb-next" type="button" aria-label="Lámina siguiente (→)">${IC.next}</button>
        <span class="cnt"></span><div class="lb3-prog"><i></i></div>
        ${nx ? `<a class="next" href="#/libro/${esc(nx.id)}/presentacion${qsOf()}" title="Al terminar sigue con este libro"><img src="${esc(cover(nx))}" alt="" loading="lazy" onerror="this.remove()"><span>Sigue: <b>${esc(clip(nx.t, 40))}</b></span></a>` : ''}
        <button class="btn icon lb3-fs" type="button" aria-label="Pantalla completa (F)">${IC.full}</button></div>`;
    document.body.append(d); L.lb = d; L.nx = nx;
    document.body.classList.add('modal', 'lb3-on');
    d.addEventListener('click', lbClick);
    let x0 = null, y0 = 0; const st = $('.stage', d);
    st.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    st.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { e.preventDefault(); dx < 0 ? lbNext() : goSlide(L.n - 1); L.swiped = true; setTimeout(() => L && (L.swiped = false), 50); } });
    setTimeout(() => $('.lb3-x', d)?.focus({ preventScroll: true }), 30);
  }
  lbShow(); subText();
  document.title = 'Presentación · ' + L.b.t + ' — Librería';
  if (L.q.play && !L.playing) setPlay(true);
}
function lbShow() {
  const d = L.lb; if (!d) return; const b = L.b;
  const img = $('.lb3-img', d); img.alt = `Lámina ${L.n} de ${b.dk}: ${b.t}`; loadSlide(img, L.n);
  $('.cnt', d).textContent = L.n + ' / ' + b.dk;
  $('.lb3-prog i', d).style.setProperty('--p', (L.n / b.dk * 100).toFixed(1) + '%');
  $('.lb3-nav.p', d).disabled = L.n <= 1;
  if (L.n < b.dk) cancelSigue();
}
function lbNext() { if (L.n < L.b.dk) goSlide(L.n + 1); else sigue(false); }
function sigue(auto) {
  const d = L.lb, nx = L.nx; if (!d) return;
  const box = $('.lb3-sigue', d);
  if (!nx) { box.hidden = false; box.innerHTML = `<p>Fin de la presentación.</p><button class="btn lb3-close2" type="button">Volver a la ficha</button>`; setPlay(false); return; }
  if (!box.hidden) return;
  const S6 = 6; let left = S6;
  box.hidden = false;
  box.innerHTML = `<div class="lb3-sg">${coverImg(nx)}<div><span class="lab">Sigue</span><b>${esc(nx.t)}</b><i>${esc(nx.au.map(shortName).join(', ') || nx.a || '')} · ${nx.dk} láminas</i>
    <div class="lb3-sga"><a class="btn solid" href="#/libro/${esc(nx.id)}/presentacion${qsOf(L.playing ? { play: 1 } : {})}">Seguir ahora <span class="lb3-cd">${S6}</span></a><button class="btn lb3-cancel" type="button">Quedarme aquí</button></div></div></div><div class="lb3-ring"><i></i></div>`;
  const ring = $('.lb3-ring i', box); requestAnimationFrame(() => { ring.style.transition = `width ${S6}s linear`; ring.style.width = '100%'; });
  const wasPlaying = L.playing;
  L.sg = setInterval(() => {
    left--; const cd = $('.lb3-cd', box); if (cd) cd.textContent = left;
    if (left <= 0) { cancelSigue(true); location.replace(`#/libro/${encodeURIComponent(nx.id)}/presentacion${qsOf(wasPlaying ? { play: 1 } : {})}`); }
  }, 1000);
  $('.lb3-sga .btn.solid', box).focus({ preventScroll: true });
}
function cancelSigue(keep) {
  if (!L) return; clearInterval(L.sg); L.sg = null;
  if (!keep && L.lb) { const box = $('.lb3-sigue', L.lb); if (box && !box.hidden) { box.hidden = true; box.innerHTML = ''; } }
}
function lbClick(e) {
  const t = e.target;
  if (t.closest('.lb3-x') || t.closest('.lb3-close2')) { exitPresentation(); return; }
  if (t.closest('.lb3-cancel')) { cancelSigue(); if (L.playing) setPlay(false); return; }
  if (t.closest('.lb3-fs')) { toggleFS(); return; }
  if (t.closest('.lb3-nav.p')) { goSlide(L.n - 1); return; }
  if (t.closest('.lb3-nav.n')) { lbNext(); return; }
  if (t.closest('.lb3-img') && !L.swiped) { lbNext(); return; }
  if (t.closest('.lb-next')) { lbNext(); return; }
}
function toggleFS() {
  if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  else document.documentElement.requestFullscreen?.().then(() => { if (L) L.fs = true; }).catch(() => {});
}
function closeLB() {
  if (!L || !L.lb) return;
  cancelSigue(); setPlay(false);
  L.lb.remove(); L.lb = null; document.body.classList.remove('modal', 'lb3-on');
  if (document.fullscreenElement && L.fs) { L.fs = false; document.exitFullscreen?.().catch(() => {}); }
  document.title = L.title;
  $('.lamina .frame', L.el)?.focus({ preventScroll: true });
}
function exitPresentation() { Router.go(`#/libro/${encodeURIComponent(L.b.id)}${qsOf({ s: L.n > 1 ? L.n : null })}`, true); }

// ── lectura ──
function readHTML(b, d) {
  const sec = (h, body, id) => body ? `<h3${id ? ` id="${id}"` : ''}>${h}</h3>${body}` : '';
  const Q = d.quotes || [];
  return `${d.desc ? `<p class="lead">${prose(d.desc)}</p>` : ''}
    ${d.alerta ? `<p class="alerta">${prose(d.alerta)}</p>` : ''}
    ${sec('Tesis', d.tesis ? `<p class="cap">${prose(d.tesis)}</p>` : '')}
    ${sec('Ideas clave', (d.ideas || []).length ? `<ol class="ideas">${d.ideas.map(i => `<li>${prose(i)}</li>`).join('')}</ol>` : '')}
    ${sec('Citas · ' + Q.length, Q.length ? Q.map((q, i) => `<div class="quote simple" id="lb-q${i}"><div class="x">${esc(q.text)}</div><div class="src">${pdfLink(b, q.page, q.pdfPage)}<a class="lb-qlink" href="#/libro/${esc(b.id)}?cita=${encodeURIComponent(q.text.slice(0, 40))}" aria-label="Enlace a esta cita" title="Enlace para compartir esta cita">${IC.link}</a></div></div>`).join('') : '', 'lb-citas')}
    ${sec('Por qué leerlo', d.porqueLeer ? d.porqueLeer.split(/\n{2,}/).map(p => `<p>${prose(p)}</p>`).join('') : '')}
    ${sec('Contexto', d.contexto ? d.contexto.split(/\n{2,}/).map(p => `<p>${prose(p)}</p>`).join('') : '')}`;
}
function noteHTML(id, razon) {
  const x = S.B[id]; if (!x) return '';
  return `<a class="note" href="${bookHref(id)}"><img src="${esc(cover(x))}" alt="" loading="lazy" width="34" height="51" onerror="this.style.visibility='hidden'"><b>${esc(x.t)}</b><span class="lb-au">${esc(clip(x.au.join(', ') || x.a || '', 48))}${x.y ? ' · ' + esc(x.y) : ''}</span>${razon ? esc(razon) : ''}</a>`;
}
function margenHTML(b, d) {
  const C = (d.conexiones || []).filter(c => S.B[c.bookId]);
  return `${C.length ? `<span class="lab">Conexiones · con razón</span>${C.map(c => noteHTML(c.bookId, c.razon)).join('')}` : ''}
    <div class="lb-citado"><span class="lab">Citado por</span><p class="lb-cap">Buscando qué libros de la biblioteca remiten a este…</p></div>`;
}
function autorHTML(b) {
  const names = b.au.length ? b.au.slice(0, 3) : [];
  return names.map(n => {
    const inf = { ...(autorInfo(n) || {}) }; const A = S.A[slug(commonFull(n))]; const nb = A ? A.books.length : 0;
    if (!inf.img) inf.img = perImg(n);
    if (!inf.bio && !inf.img && nb < 2) return '';
    return `<div class="card autor-card lb-autor">${inf.img ? `<img src="${esc(inf.img)}" alt="Retrato de ${esc(n)}" loading="lazy" width="58" height="70">` : `<span class="lb-ini" aria-hidden="true">${esc(shortName(n).slice(0, 1))}</span>`}<div><span class="lab mute">Sobre el autor</span><b><a href="${authorHref(n)}">${esc(n)}</a></b>${inf.years ? `<span class="lb-yrs">${esc(inf.years)}</span>` : ''}
      ${inf.bio ? `<p>${esc(clip(inf.bio, 300))}</p>` : ''}<a class="ref" href="${authorHref(n)}">${nb > 1 ? `Sus ${nb} libros en la biblioteca →` : 'Ver su página →'}</a></div></div>`;
  }).join('');
}
function tiempoCard(b, d) {
  const E = d.eras || {}; const tot = Object.values(E).reduce((a, n) => a + n, 0); if (!tot) return '';
  const ys = (d.tl || []).map(t => yearNum(t[3])).filter(y => y != null);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const yt = y => y < 0 ? (-y) + ' a.C.' : String(y);
  const segs = Object.entries(E).sort((a, b2) => +a[0] - +b2[0]);
  const top = segs.slice().sort((a, b2) => b2[1] - a[1])[0];
  return `<div class="card lb-entiempo"><span class="lab">En el tiempo</span>
    <p>Sus ${plural(tot, 'cita sostiene', 'citas sostienen')} ${tot === 1 ? 'un evento' : 'eventos'}${ys.length ? ` ${y0 === y1 ? 'de ' + yt(y0) : 'entre ' + yt(y0) + ' y ' + yt(y1)}` : ''}${top && S.eras[top[0]] ? `, sobre todo en <a href="#/era/${top[0]}">${esc(S.eras[top[0]].short)}</a>` : ''}.</p>
    <div class="lb-eras" role="img" aria-label="Distribución de sus citas por era">${segs.map(([e, n]) => `<a href="#/era/${e}" style="flex:${n};--c:var(--era-${e})" title="${esc(S.eras[e]?.short || '')}: ${n}"></a>`).join('')}</div>
    <a class="ref" href="#/tiempo?libro=${encodeURIComponent(b.id)}">Ver en el tiempo →</a></div>`;
}
function shelfRow(title, ids, more) {
  if (!ids.length) return '';
  return `<section class="lb-row"><h3 class="sec-h">${title}</h3><div class="lb-covers">${ids.map(id => { const x = S.B[id]; return `<a class="cvl" href="${bookHref(id)}">${coverImg(x)}<b>${esc(clip(x.t, 60))}</b><i>${esc(x.y || '')}</i></a>`; }).join('')}</div>${more || ''}</section>`;
}
function masHTML(b, d) {
  let out = '';
  const seen = new Set([b.id, ...(d.conexiones || []).map(c => c.bookId)]);
  for (const n of b.au.slice(0, 2)) {
    const k = slug(commonFull(n)), A = S.A[k]; if (!A) continue;
    const ids = A.books.filter(id => !seen.has(id) && S.B[id] && !S.B[id].stub); if (!ids.length) continue;
    ids.forEach(id => seen.add(id));
    out += shelfRow(`Otros libros de ${esc(A.name)}`, ids.slice(0, 12), ids.length > 12 ? `<a class="ref lb-more" href="#/autor/${k}">Ver los ${ids.length} →</a>` : '');
  }
  if ((d.conexiones || []).length < 4) {
    const tg = new Set(b.tg || []);
    const rel = S.books.filter(x => !seen.has(x.id) && !x.stub).map(x => [x, (x.tg || []).filter(t => tg.has(t)).length]).filter(r => r[1] >= 2)
      .sort((a, c) => c[1] - a[1] || (a[0].e === b.e ? -1 : 0) - (c[0].e === b.e ? -1 : 0) || (c[0].nq || 0) - (a[0].nq || 0)).slice(0, 8).map(r => r[0].id);
    out += shelfRow('Libros relacionados <small>por temas en común</small>', rel);
  }
  return out;
}

// ── vitrina de citas en el tiempo ──
function vitrinaHTML(b, d) {
  const n = (d.tl || []).length; if (!n) return '';
  return `<div class="vitrina lb-vit" aria-roledescription="carrusel" aria-label="Citas de este libro en la línea del tiempo">
    <div class="placa" data-mat="papel"><b></b><span></span></div>
    <div class="lb-vbody" aria-live="polite"><a class="ev" href="#/tiempo"></a><div class="x"></div></div>
    <div class="f"><button type="button" class="lb-vp" aria-label="Cita anterior">‹</button><div class="bar"><i></i></div><button type="button" class="lb-vn" aria-label="Cita siguiente">›</button><span class="lb-vsrc"></span><span class="lb-vk"></span></div>
    <button class="all" type="button" aria-expanded="false"><span>Ver ${n === 1 ? 'la cita' : `las ${fmtN(n)} citas`} en el tiempo</span><span aria-hidden="true">▾</span></button>
    <div class="riel"></div>
    <a class="lb-vtl" href="#/tiempo?libro=${encodeURIComponent(b.id)}">Ver en el tiempo →</a></div>`;
}
function vShow(k, o = {}) {
  const V = L.V; if (!V) return; const n = V.rows.length;
  V.k = (k + n) % n; const t = V.rows[V.k];
  const el = V.el, er = S.eras[t[1]];
  const pl = $('.placa', el); pl.dataset.mat = matOf(t[1]);
  const [yl, fl] = splitYear(t[3]);
  $('b', pl).textContent = yl; $('b', pl).classList.toggle('long', yl.length > 7);
  $('span', pl).innerHTML = (fl ? `<em>${esc(fl)}</em>` : '') + esc((ERA_MAT[t[1]] || '') + (er ? ' · ' + er.short : ''));
  const a = $('.ev', el); a.href = evHref(t[0]); a.textContent = t[4];
  const x = $('.x', el); x.textContent = '“' + t[5] + '”'; x.classList.toggle('long', t[5].length > 320);
  $('.lb-vsrc', el).innerHTML = pdfLink(L.b, t[6]);
  $('.lb-vk', el).textContent = fmtN(V.k + 1) + '/' + fmtN(n);
  V.el.classList.toggle('hl', !!o.hl);
  V.dur = Math.max(5000, Math.min(13000, t[5].length * 52)); V.el_ms = 0; vBar();
}
function vBar() { const V = L.V; $('.f .bar i', V.el).style.setProperty('--p', (V.el_ms / V.dur * 100).toFixed(1) + '%'); }
function vTick() {
  const V = L?.V; if (!V) return;
  if (!V.paused && V.vis && !document.hidden && !L.lb && !REDUCED && !V.stopped) { V.el_ms += 200; if (V.el_ms >= V.dur) vShow(V.k + 1); else vBar(); }
}
function vRiel() {
  const V = L.V, r = $('.riel', V.el), n = V.rows.length, lim = Math.min(n, V.shown);
  r.innerHTML = V.rows.slice(0, lim).map((t, i) => `<a href="${evHref(t[0])}" data-k="${i}" style="--c:var(--era-${t[1]})"><b>${esc(splitYear(t[3])[0])}</b><span>${esc(t[4])}</span></a>`).join('')
    + (lim < n ? `<button type="button" class="lb-vmore">Mostrar ${Math.min(30, n - lim)} más <small>(${fmtN(n - lim)} restantes)</small></button>` : '');
}
function vInit(d) {
  const el = $('.lb-vit', L.el); if (!el) return;
  const rows = d.tl.slice().sort((a, b) => (yearNum(a[3]) ?? 0) - (yearNum(b[3]) ?? 0));
  const V = L.V = { el, rows, k: 0, shown: 30, paused: false, vis: false };
  vShow(Math.floor(seeded(daySeed() + L.b.i)() * rows.length));
  el.addEventListener('mouseenter', () => V.paused = true); el.addEventListener('mouseleave', () => V.paused = false);
  el.addEventListener('focusin', () => V.paused = true); el.addEventListener('focusout', () => V.paused = false);
  el.addEventListener('click', e => {
    const t = e.target;
    if (t.closest('.lb-vp')) { V.stopped = false; vShow(V.k - 1); }
    else if (t.closest('.lb-vn')) { V.stopped = false; vShow(V.k + 1); }
    else if (t.closest('.all')) { const on = !el.classList.contains('expanded'); el.classList.toggle('expanded', on); t.closest('.all').setAttribute('aria-expanded', on); if (on) vRiel(); }
    else if (t.closest('.lb-vmore')) { V.shown += 30; vRiel(); }
  });
  let x0 = null, y0 = 0; const body = $('.lb-vbody', el);
  body.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { x0 = e.clientX; y0 = e.clientY; } });
  body.addEventListener('pointerup', e => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) { vShow(V.k + (dx < 0 ? 1 : -1)); } });
  el.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { vShow(V.k + 1); e.preventDefault(); e.stopPropagation(); } else if (e.key === 'ArrowLeft') { vShow(V.k - 1); e.preventDefault(); e.stopPropagation(); } });
  L.io.observe(el);
  L.vt = setInterval(vTick, 200);
}

// ── citado por: índice inverso perezoso (libros del mismo estante + mismos autores + a los que remite), cacheado en localStorage ──
async function citedBy(b, d) {
  const box = $('.lb-citado', L.el); if (!box) return;
  const id = b.id; let C = {};
  if (Array.isArray(d.cb)) {   // precalculado en el build (build-v3-post.py)
    box.innerHTML = `<span class="lab">Citado por</span>` + (d.cb.length ? d.cb.slice(0, 12).map(h => noteHTML(h[0], h[1])).join('') + (d.cb.length > 12 ? `<p class="lb-cap">y ${d.cb.length - 12} más.</p>` : '') : `<p class="lb-cap">Ningún libro de la biblioteca lo trae entre sus conexiones.</p>`);
    return;
  }
  try { C = JSON.parse(localStorage.getItem('v3-conx') || '{}'); } catch (e) {}
  const auth = new Set(b.au.map(n => slug(commonFull(n))));
  const targets = new Set((d.conexiones || []).map(c => c.bookId));
  const cand = S.books.filter(x => x.id !== id && !x.stub && (x.e === b.e || targets.has(x.id) || x.au.some(n => auth.has(slug(commonFull(n))))));
  const miss = cand.filter(x => !(x.id in C)).map(x => x.id);
  const render = (final) => {
    if (!L || L.b.id !== id) return;
    const hits = []; for (const x of cand) for (const c of (C[x.id] || [])) if (c[0] === id) hits.push([x.id, c[1]]);
    const scope = S.E[b.e] ? `entre ${plural(cand.length, 'libro', 'libros')} de su estante y autor` : `entre ${plural(cand.length, 'libro', 'libros')} cercanos`;
    box.innerHTML = `<span class="lab">Citado por</span>` + (hits.length ? hits.slice(0, 12).map(h => noteHTML(h[0], h[1])).join('') : `<p class="lb-cap">${final ? 'Ningún libro cercano lo trae entre sus conexiones.' : 'Buscando…'}</p>`)
      + (final ? `<p class="lb-cap">Conexiones inversas buscadas ${scope}.</p>` : '');
    box.hidden = final && !hits.length && !(d.conexiones || []).length ? false : false;
  };
  render(!miss.length);
  if (!miss.length) return;
  let k = 0;
  const work = async () => { while (k < miss.length) { const x = miss[k++]; try { const r = await fetch(DATA + 'libro/' + x + '.json'); if (!r.ok) { C[x] = []; continue; } const j = await r.json(); C[x] = (j.conexiones || []).map(c => [c.bookId, c.razon || '']); } catch (e) { /* sin red: no se cachea */ } if (!L || L.b.id !== id) return; } };
  await Promise.all(Array.from({ length: 6 }, work));
  try { localStorage.setItem('v3-conx', JSON.stringify(C)); } catch (e) {}
  render(true);
}

// ── atlas: conceptos cuyo _bk incluye este libro ──
async function atlasChips(b) {
  let A; try { A = await getJSON('atlas.json'); } catch (e) { return; }
  if (!L || L.b.id !== b.id) return;
  const hits = A.filter(a => (a._bk || []).some(x => x.b === b.id));
  const sp = $('.cornisa .lb-atlas', L.el); if (!sp || !hits.length) return;
  sp.outerHTML = hits.slice(0, 6).map(a => { const x = a._bk.find(x => x.b === b.id); return `<a class="chip lb-at" href="#/atlas/${esc(a.id)}" title="${esc(clip(x?.x || a.desc || '', 200))}">Atlas · ${esc(a.label)}</a>`; }).join('');
}

// ── render ──
function notFound(main, id) {
  const q = norm(id).replace(/[^a-z0-9]+/g, ' ').trim();
  let sug = q ? S.books.map(b => { const n = norm(b.id + ' ' + b.t + ' ' + b.a); let s = 0; for (const w of q.split(' ')) if (w.length > 2 && n.includes(w)) s += w.length; for (let l = Math.min(6, q.length); l >= 3; l--) if (norm(b.id).startsWith(q.slice(0, l))) { s += l; break; } return [b, s]; }).filter(r => r[1] > 2).sort((a, b) => b[1] - a[1]).slice(0, 6) : [];
  let sh = '¿Buscabas alguno de estos?';
  if (!sug.length) { const r = seeded(daySeed()); sug = S.books.filter(b => b.dk && !b.stub).map(b => [b, r()]).sort((a, b) => a[1] - b[1]).slice(0, 6); sh = 'Mientras tanto, quizá te interese'; }
  main.innerHTML = `<article class="wrap screen lb-404"><section class="empty-state"><div class="glyph" aria-hidden="true">¿?</div><h2>No encontramos ese libro</h2>
    <p>No hay ningún libro con la clave <b>«${esc(id)}»</b> en la biblioteca. Quizá cambió de nombre o se fusionó con otro.</p>
    <p><a class="btn solid" href="#/buscar/${encodeURIComponent(q || id)}">Buscar «${esc(q || id)}»</a> <a class="btn" href="#/libros">Ver todos los libros</a></p></section>
    ${sug.length ? `<section class="lb-row"><h3 class="sec-h">${sh}</h3><div class="lb-covers">${sug.map(([x]) => `<a class="cvl" href="${bookHref(x.id)}">${coverImg(x)}<b>${esc(clip(x.t, 60))}</b><i>${esc(x.y || '')}</i></a>`).join('')}</div></section>` : ''}</article>`;
  document.title = 'Libro no encontrado — Librería';
}
function fuenteHTML(b, d) {
  const n = (d.tl || []).length;
  return `<article class="libro wrap screen lb3 lb-fuente">
    <header class="fuente-hd"><span class="lab">Fuente · citada en la línea del tiempo, sin ficha propia</span><h1>${esc(b.t)}</h1><div class="a">${authorsHTML(b)}${b.y ? ' · ' + esc(b.y) : ''}</div>
      <p class="lb-cap">Este documento no tiene ficha de lectura: está en la biblioteca porque sus páginas sostienen ${plural(n, 'evento', 'eventos')} de la línea del tiempo.</p></header>
    ${cornisaHTML(b)}
    ${b.dk ? laminaHTML(b, d) : ''}
    <div class="lb-fcols"><div class="read"><h3 id="lb-citas">Sus citas en el tiempo · ${fmtN(n)}</h3><div class="lb-flist"></div></div>
      <aside class="lado">${tiempoCard(b, d)}${autorHTML(b)}</aside></div>
  </article>`;
}
function fuenteList() {
  const box = $('.lb-flist', L.el); if (!box) return;
  const rows = L.d.tl.slice().sort((a, b) => (yearNum(a[3]) ?? 0) - (yearNum(b[3]) ?? 0)); const lim = Math.min(rows.length, L.fshown);
  box.innerHTML = rows.slice(0, lim).map(t => `<div class="quote lb-fq" style="--c:var(--era-${t[1]})"><div><span class="placa lb-mini" data-mat="${matOf(t[1])}"><b>${esc(splitYear(t[3]).filter(Boolean).reverse().join(" "))}</b></span> <a class="lb-fev" href="${evHref(t[0])}">${esc(t[4])}</a><div class="x">${esc(t[5])}</div></div><div class="src">${pdfLink(L.b, t[6])}</div></div>`).join('')
    + (lim < rows.length ? `<button type="button" class="btn lb-fmore">Mostrar ${Math.min(30, rows.length - lim)} más · quedan ${fmtN(rows.length - lim)}</button>` : '');
}

async function render(id, q, main, pres) {
  if (L) teardown();
  await loadCore();
  const b = S.B[id];
  if (!b) { L = null; notFound(main, id); return; }
  main.classList.add('lb3-main');
  L = { el: main, b, q, pres, n: 1, playing: false, title: `${b.t} — ${b.au.length ? b.au.map(shortName).join(', ') : (b.a || '')} · Librería`, fshown: 30 };
  document.title = L.title;
  const my = L;
  // primero lo que sabemos por core.json (cabecera, cornisa, lámina); luego la ficha
  if (!b.stub) {
    main.innerHTML = `<article class="libro wrap screen lb3">${headHTML(b)}${cornisaHTML(b)}${laminaHTML(b)}<div class="cuerpo"><div class="read"><p class="lead sk">&nbsp;<br>&nbsp;</p><p class="sk">&nbsp;<br>&nbsp;<br>&nbsp;</p></div></div></article>`;
  } else main.innerHTML = `<article class="wrap screen lb3"><div class="boot"><span class="spin"></span> Abriendo la fuente…</div></article>`;
  L.io = new IntersectionObserver(es => { for (const e of es) { if (e.target.classList.contains('lb-vit') && L?.V) L.V.vis = e.isIntersecting; if (e.target.classList.contains('lb-citado') && e.isIntersecting) { L.io.unobserve(e.target); citedBy(L.b, L.d); } if (e.target.classList.contains('frame') && e.isIntersecting && L.posterShown) { L.io.unobserve(e.target); goSlide(L.n, { force: true }); } } }, { rootMargin: '200px' });
  wire(main);
  let d;
  try { d = await getJSON('libro/' + id + '.json'); } catch (e) { d = { tl: [], quotes: [], conexiones: [] }; if (L === my) toast('No se pudo cargar la ficha completa'); }
  if (L !== my) return;
  L.d = d;
  if (b.stub || (!d.desc && !d.tesis)) {
    main.innerHTML = fuenteHTML(b, d); fuenteList();
  } else {
    const art = $('article', main);
    art.innerHTML = headHTML(b, d) + cornisaHTML(b) + laminaHTML(b, d) +
      `<div class="cuerpo"><aside class="margen" aria-label="Conexiones">${margenHTML(b, d)}</aside>
        <div class="read">${readHTML(b, d)}</div>
        <aside class="lado">${vitrinaHTML(b, d)}${autorHTML(b)}${tiempoCard(b, d)}</aside></div>
      ${masHTML(b, d)}`;
    vInit(d);
    const cb = $('.lb-citado', main); if (cb) L.io.observe(cb);
  }
  // lámina inicial: póster primero; la diapositiva real cuando el marco está a la vista (o directo si ?s=)
  const s = Math.max(1, Math.min(b.dk || 1, parseInt(q.s, 10) || 1));
  L.n = s; L.posterShown = true;
  if (b.dk) { if (s > 1 || pres) goSlide(s, { force: true }); else { goSlide(1); L.posterShown = true; const fr = $('.lamina .frame', main); fr && L.io.observe(fr); } }
  (window.requestIdleCallback || setTimeout)(() => L === my && atlasChips(b), { timeout: 2500 });
  if (q.cita) highlightCita(q.cita);
  if (pres) openLB();
}
function highlightCita(pref) {
  const p = norm(pref).replace(/\s+/g, ' ').trim(); if (!p || !L.d) return;
  const Q = L.d.quotes || [];
  const i = Q.findIndex(x => norm(x.text).replace(/\s+/g, ' ').startsWith(p));
  $$('.quote.on', L.el).forEach(x => x.classList.remove('on'));
  if (i >= 0) { const el = $('#lb-q' + i, L.el); if (el) { el.classList.add('on'); setTimeout(() => el.scrollIntoView({ block: 'center', behavior: REDUCED ? 'auto' : 'smooth' }), 120); } return; }
  // ¿es una cita de la vitrina (línea del tiempo)?
  if (L.V) { const k = L.V.rows.findIndex(t => norm(t[5]).replace(/\s+/g, ' ').startsWith(p)); if (k >= 0) { vShow(k, { hl: true }); L.V.stopped = true; setTimeout(() => L.V.el.scrollIntoView({ block: 'center', behavior: REDUCED ? 'auto' : 'smooth' }), 120); return; } }
  toast('No encontré esa cita en este libro');
}
function wire(main) {
  main.addEventListener('click', L.onClick = e => {
    if (!L) return;
    const t = e.target;
    const pr = t.closest('.lb-present');
    if (pr) { e.preventDefault(); if (!isMobile()) document.documentElement.requestFullscreen?.().then(() => { if (L) L.fs = true; }).catch(() => {}); location.hash = `#/libro/${encodeURIComponent(L.b.id)}/presentacion${qsOf({ s: L.n > 1 ? L.n : null })}`; return; }
    if (t.closest('.lb-prev')) { goSlide(L.n - 1); return; }
    if (t.closest('.lb-next')) { goSlide(L.n + 1); return; }
    if (t.closest('.lb-play')) { setPlay(!L.playing); return; }
    const fs = t.closest('.filmstrip [data-n]'); if (fs) { goSlide(+fs.dataset.n); return; }
    if (t.closest('.lamina .frame') && L.b.dk && !L.swiped) { $('.lamina .lb-present', main)?.click(); return; }
    const g = t.closest('.lb-goto'); if (g) { const el = document.getElementById(g.dataset.to); el && el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' }); return; }
    if (t.closest('.lb-fmore')) { L.fshown += 30; fuenteList(); return; }
    if (t.closest('.lb-qlink')) { e.preventDefault(); const a = t.closest('.lb-qlink'); const url = location.href.split('#')[0] + a.getAttribute('href'); history.replaceState(null, '', a.getAttribute('href')); highlightCita(new URLSearchParams(a.getAttribute('href').split('?')[1]).get('cita')); navigator.clipboard?.writeText(url).then(() => toast('Enlace a la cita copiado'), () => {}); return; }
  });
  // deslizar la lámina (táctil)
  let x0 = null, y0 = 0;
  main.addEventListener('pointerdown', L.pd = e => { if (e.pointerType === 'mouse' || !e.target.closest('.lamina .frame')) return; x0 = e.clientX; y0 = e.clientY; });
  main.addEventListener('pointerup', L.pu = e => { if (x0 == null) return; const dx = e.clientX - x0, dy = e.clientY - y0; x0 = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) { L.swiped = true; goSlide(L.n + (dx < 0 ? 1 : -1)); setTimeout(() => L && (L.swiped = false), 60); } });
  // cerrar el menú de recorridos al hacer clic fuera
  L.docClick = e => { $$('.lb-pop[open]', main).forEach(d => { if (!d.contains(e.target)) d.open = false; }); };
  document.addEventListener('click', L.docClick);
  L.key = e => {
    if (!L || typing() || document.querySelector('.palette.on, .pal.on, .sheet.on')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const inLB = !!L.lb;
    if (e.key === 'Escape' && inLB) { e.preventDefault(); exitPresentation(); return; }
    if (!L.b.dk) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); inLB ? lbNext() : goSlide(L.n + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); goSlide(L.n - 1); }
    else if (e.key === ' ' && (inLB ? !/^(BUTTON|A)$/.test(document.activeElement?.tagName) : document.activeElement?.classList.contains('frame'))) { e.preventDefault(); setPlay(!L.playing); }
    else if ((e.key === 'f' || e.key === 'F') && inLB) toggleFS();
    else if (e.key === 'Home' && inLB) goSlide(1);
    else if (e.key === 'End' && inLB) goSlide(L.b.dk);
  };
  addEventListener('keydown', L.key);
  L.fsc = () => { if (!L) return; if (!document.fullscreenElement && L.fs) { L.fs = false; if (L.lb) exitPresentation(); } };
  document.addEventListener('fullscreenchange', L.fsc);
  L.rs = () => { if (L && L.b.dk) filmstrip(); }; addEventListener('resize', L.rs);
}
function teardown() {
  if (!L) return;
  const fs = L.fs; L.fs = false;
  if (L.lb) { cancelSigue(); L.lb.remove(); L.lb = null; document.body.classList.remove('modal', 'lb3-on'); }
  L.fs = fs;
  setPlay(false); clearInterval(L.vt); clearTimeout(L.ntm); clearInterval(L.sg); L.io && L.io.disconnect();
  removeEventListener('keydown', L.key); removeEventListener('resize', L.rs);
  document.removeEventListener('fullscreenchange', L.fsc); document.removeEventListener('click', L.docClick);
  L.el.removeEventListener('click', L.onClick); L.el.removeEventListener('pointerdown', L.pd); L.el.removeEventListener('pointerup', L.pu);
  L = null;
}

const view = {
  name: 'libro', door: 'libros',
  async enter(p, q, main) { await render(decodeURIComponent(p[0]), q, main, p[1] === 'presentacion'); },
  async update(p, q, main) {
    const id = decodeURIComponent(p[0]), pres = p[1] === 'presentacion';
    if (!L || L.b.id !== id) {
      const keepFS = L?.fs && pres;
      await render(id, q, main, pres); if (L && keepFS) L.fs = true;
      if (!pres) scrollTo(0, 0);
      return;
    }
    L.q = q; L.pres = pres;
    if (pres) { const s = parseInt(q.s, 10); if (s && s !== L.n) goSlide(s); openLB(); }
    else {
      if (L.lb) closeLB();
      const s = parseInt(q.s, 10); if (s && s !== L.n) goSlide(s);
      if (q.cita) highlightCita(q.cita);
    }
  },
  leave() {
    if (L && L.fs && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    if (L) L.el.classList.remove('lb3-main');
    teardown(); document.title = TITLE0;
  }
};
export default view;
