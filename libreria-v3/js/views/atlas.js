// Atlas: cronografía en carriles (SVG) + grupos + tarjetas · página de concepto.
import { S, $, $$, esc, norm, fmtN, clip, getJSON, loadCore, loadEvents, prose, coverImg, pdfLink, bookHref, authorHref, isMobile, debounce } from '../core.js';
import { setEras, secH, plural, parseYear, parsePeriodo, yTxt, miniGlobe, bag, NOW } from './paginas.js';

const MODOS = [['comunal', 'Comunal'], ['colonial', 'Colonial'], ['soberanista', 'Soberanista'], ['socialista', 'Socialista'], ['imperial', 'Imperial']];
const GORD = ['México', 'América', 'Eurasia', 'África y Medio Oriente', 'Global', 'Sistemas', 'Recursos', 'Ideas'];
const gIdx = g => { const i = GORD.indexOf(g); return i < 0 ? 99 : i; };
let A = null, AM = {};
async function load() { if (!A) { A = await getJSON('atlas.json'); A.forEach(a => { AM[a.id] = a; a.P = parsePeriodo(a.periodo); a.timeline = a.timeline || []; a._bk = a._bk || []; a._q = a._q || []; }); } return A; }
const cnt = a => `${plural(a._bk.length, 'libro', 'libros')} · ${plural(a._nq || 0, 'cita', 'citas')}`;
const pClean = p => (p && p !== '0' && p !== 'p. 0') ? p : '';

// ── escala en tres tramos ──
const T0 = -3500, FR = [0, .27, .57, 1];
function scale(W, padL = 14, padR = 14) {
  const w = W - padL - padR, x0 = padL;
  return y => { y = Math.max(T0, Math.min(NOW, y));
    if (y < 0) return x0 + w * FR[1] * (y - T0) / -T0;
    if (y < 1492) return x0 + w * (FR[1] + (FR[2] - FR[1]) * y / 1492);
    return x0 + w * (FR[2] + (FR[3] - FR[2]) * (y - 1492) / (NOW - 1492)); };
}
function crono(list, W) {
  const X = scale(W), CW = 6.6, LH = 26, HDR = 46, SEC = 24;
  // unidades: cadenas juntas en un carril
  const items = list.filter(a => a.P);
  const chains = {}; const units = [];
  for (const a of items) { if (a.chain) (chains[a.chain] ||= []).push(a); else units.push({ g: a.group, m: [a] }); }
  for (const k in chains) { const m = chains[k].sort((a, b) => a.P.y0 - b.P.y0); units.push({ g: m[0].group, m, chain: k }); }
  for (const u of units) {
    u.x0 = Infinity; u.x1 = 0;
    for (const a of u.m) { const x0 = X(a.P.y0), x1 = Math.max(x0 + 3, X(a.P.y1)), tw = a.label.length * CW + 12;
      a.x0 = x0; a.x1 = x1; a.inside = x1 - x0 >= tw; a.ext = a.inside ? x1 : x1 + 4 + tw;
      if (a.ext > W - 6 && !a.inside) { a.left = true; a.ext = x1; }   // etiqueta a la izquierda si se sale
      u.x0 = Math.min(u.x0, a.left ? x0 - tw - 4 : x0); u.x1 = Math.max(u.x1, a.ext); }
  }
  const groups = [...new Set(units.map(u => u.g))].sort((a, b) => gIdx(a) - gIdx(b));
  let y = HDR, out = '', lanesBg = '';
  for (const g of groups) {
    const us = units.filter(u => u.g === g).sort((a, b) => a.x0 - b.x0);
    const lanes = [];
    for (const u of us) { let k = lanes.findIndex(end => end + 10 <= u.x0); if (k < 0) { lanes.push(0); k = lanes.length - 1; } lanes[k] = u.x1; u.lane = k; }
    out += `<g class="sec" data-g="${esc(g)}"><text class="gsec" x="14" y="${y + 15}">${esc(g.toUpperCase())} · ${us.reduce((s, u) => s + u.m.length, 0)}</text>`;
    y += SEC;
    for (let k = 0; k < lanes.length; k++) lanesBg += `<rect class="lane" x="0" y="${y + k * LH + 2}" width="${W}" height="${LH - 4}" opacity="${k % 2 ? .35 : .6}"/>`;
    for (const u of us) {
      const cy = y + u.lane * LH + LH / 2;
      if (u.chain && u.m.length > 1) out += `<line class="chainln" x1="${u.m[0].x0}" x2="${u.m[u.m.length - 1].x1}" y1="${cy}" y2="${cy}"/>`;
      for (const a of u.m) {
        const h = a.absorbs ? 20 : 14, by = cy - h / 2, w = (a.x1 - a.x0).toFixed(1);
        const lx = a.inside ? a.x0 + 6 : a.left ? a.x0 - 4 : a.x1 + 4;
        out += `<a href="#/atlas/${a.id}" class="cb modo-${a.modo || 'x'}" aria-label="${esc(a.label + ', ' + (a.periodo || ''))}"><title>${esc(a.label)} · ${esc(a.periodo || '')}${a.absorbs ? ' · absorbe ' + a.absorbs : ''}</title>`
          + `<rect class="bar" x="${a.x0.toFixed(1)}" y="${by}" width="${w}" height="${h}" rx="2" style="fill:var(--m)"/>`
          + (a.P.y0 < T0 ? `<path class="cut" d="M${a.x0 + 1} ${by} l-6 ${h / 2} l6 ${h / 2}z" style="fill:var(--m)"/>` : '')
          + `<text class="bl${a.inside ? ' in' : ''}" x="${lx.toFixed(1)}" y="${cy + 3.5}"${a.left ? ' text-anchor="end"' : ''}>${esc(a.label)}</text></a>`;
      }
    }
    y += lanes.length * LH + 6; out += '</g>';
  }
  const H = y + 8;
  // eje: tramos, marcas y rejilla
  let ax = '';
  const tick = (yr, lab, big) => { const x = X(yr).toFixed(1); ax += `<line class="tick${big ? ' big' : ''}" x1="${x}" x2="${x}" y1="${big ? 18 : 30}" y2="${H}"/>` + (lab ? `<text class="tick-lab${big ? ' big' : ''}" x="${x}" y="${big ? 14 : 40}" text-anchor="middle">${lab}</text>` : ''); };
  [-3000, -2000, -1000, 500, 1000, 1600, 1700, 1900, 2000].forEach(y => tick(y, yTxt(y).replace(' a.C.', isMobile() ? '' : ' a.C.')));
  tick(0, '0', 1); tick(1492, '1492', 1); tick(1810, '1810', 1);
  const seg = [[T0, 0, 'Antigüedad'], [0, 1492, 'Era común → 1492'], [1492, NOW, '1492 → hoy']];
  const segs = seg.map(([a, b, t], i) => `<rect class="tramo t${i}" x="${X(a)}" y="0" width="${X(b) - X(a)}" height="${H}"/>`).join('');
  return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="group" aria-label="Cronografía de los conceptos del atlas">${segs}${lanesBg}${ax}${out}</svg>`, H };
}
function cardHTML(a) {
  return `<a class="concepto-it modo-${a.modo || 'x'}" href="#/atlas/${a.id}" data-g="${esc(a.group)}"><span class="gl" aria-hidden="true">${a.icon || '◐'}</span><div><b>${esc(a.label)}</b><small>${esc(a.periodo || 'transversal')}</small><p>${esc(clip(a.desc, 110))}</p><small class="n">${cnt(a)}</small></div></a>`;
}

// ── índice ──
function index(main, q) {
  const groups = {}; A.forEach(a => groups[a.group] = (groups[a.group] || 0) + 1);
  const G = Object.keys(groups).sort((a, b) => gIdx(a) - gIdx(b));
  const sel = q.g && groups[q.g] ? q.g : '';
  const noP = A.filter(a => !a.P);
  document.title = 'Atlas — Librería';
  main.innerHTML = `<article class="atlas pg-atlas wrap screen">
    <header class="ent-hd pg-hd1"><div><span class="lab">Atlas · ${A.length} conceptos</span><h1>Atlas</h1><p class="bio">Civilizaciones, imperios, Estados, sistemas e ideas, en la escala larga: de Mesopotamia a la Cuarta Transformación. Cada barra lleva a su historia, sus libros y su lugar en el tiempo.</p></div></header>
    <div class="legend" aria-label="Modo de cada concepto">${MODOS.map(([k, t]) => `<span class="modo-${k}"><i></i>${t}</span>`).join('')}<span class="modo-x"><i></i>Sin modo</span><span class="pg-abs"><i></i>Absorbe a otros</span></div>
    <div class="crono pg-crono" tabindex="0" aria-label="Cronografía; desplázate horizontalmente"></div>
    <p class="pg-note pg-hint">Escala en tres tramos: antigüedad (−3500 → 0), era común hasta 1492 y de 1492 a hoy. Las cadenas de sucesión comparten carril.${isMobile() ? ' Desliza la cronografía →' : ''}</p>
    ${noP.length ? `<div class="pg-trans"><span class="lab mute">Transversales, sin periodo</span>${noP.map(a => `<a class="chip modo-${a.modo || 'x'} pg-mchip" href="#/atlas/${a.id}"><span aria-hidden="true">${a.icon || ''}</span>${esc(a.label)}</a>`).join('')}</div>` : ''}
    <div class="cornisa pg-groups" role="group" aria-label="Filtrar por grupo"><button class="chip${sel ? '' : ' on'}" data-g="" aria-pressed="${!sel}">Todos <i>${A.length}</i></button><span class="sep"></span>${G.map(g => `<button class="chip${sel === g ? ' on' : ''}" data-g="${esc(g)}" aria-pressed="${sel === g}">${esc(g)} <i>${groups[g]}</i></button>`).join('')}</div>
    <div class="conceptos"></div></article>`;
  const box = $('.pg-crono', main);
  const draw = () => { const W = Math.max(isMobile() ? 860 : 960, Math.floor(box.clientWidth)); box.innerHTML = crono(A, W).svg; filt();
    if (W > box.clientWidth + 4) { box.scrollLeft = scale(W)(1380); sx(); } };
  const sx = () => box.style.setProperty('--sx', box.scrollLeft + 'px');
  box.addEventListener('scroll', sx, { passive: true });
  const filt = () => {
    const g = view.sel || '';
    $$('.pg-crono .sec', main).forEach(s => s.classList.toggle('dim', !!g && s.dataset.g !== g));
    $('.conceptos', main).innerHTML = A.filter(a => !g || a.group === g).sort((a, b) => gIdx(a.group) - gIdx(b.group) || (a.P?.y0 ?? 9e9) - (b.P?.y0 ?? 9e9)).map(cardHTML).join('');
  };
  view.sel = sel; draw();
  $('.pg-groups', main).addEventListener('click', e => { const b = e.target.closest('button[data-g]'); if (!b) return; view.sel = b.dataset.g;
    $$('.pg-groups button', main).forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    history.replaceState(null, '', '#/atlas' + (view.sel ? '?g=' + encodeURIComponent(view.sel) : '')); filt(); });
  let lw = innerWidth; const rs = debounce(() => { if (innerWidth !== lw) { lw = innerWidth; draw(); } }, 150); addEventListener('resize', rs); view.B.fns.push(() => removeEventListener('resize', rs));
}

// ── concepto ──
function hitoY(s) { const y = parseYear(String(s).split(/[–-]/)[0]); return y; }
function concept(main, a) {
  const P = a.P; const chain = a.chain ? A.filter(x => x.chain === a.chain).sort((x, y) => x.P.y0 - y.P.y0) : [];
  // vecinos: mismo grupo y periodo que se cruza
  const near = A.filter(x => x !== a && !chain.includes(x) && x.group === a.group && (!P || !x.P || (x.P.y0 < P.y1 && x.P.y1 > P.y0))).slice(0, 6);
  const geo = a.geo || {}; const cap = geo.cap || (geo.z ? [(geo.z[0] + geo.z[1]) / 2, (geo.z[2] + geo.z[3]) / 2, ''] : null);
  const desde = P ? Math.max(P.y0, -13800000000) : null, hasta = P ? P.y1 : null;
  const tq = P ? `#/tiempo?desde=${desde}&hasta=${hasta}&lente=todo` : '';
  const paras = String(a.historia || '').split(/\\n|\n/).map(s => s.trim()).filter(Boolean);
  const B = id => S.B[id];
  const seenB = new Set(), bk0 = a._bk.filter(x => B(x.b)).sort((x, y) => !!y.x - !!x.x).filter(x => !seenB.has(x.b) && seenB.add(x.b));
  const bk = bk0.filter(x => x.x), bkN = bk0.filter(x => !x.x), qs = a._q.filter(x => B(x.b) && x.x);
  const bkHTML = x => { const b = B(x.b); return `<div class="pg-bk"><a class="pg-bkc" href="${bookHref(b.id)}" tabindex="-1" aria-hidden="true">${coverImg(b)}</a><div><a class="t" href="${bookHref(b.id)}">${esc(b.t)}</a><span class="a">${b.au.slice(0, 2).map(n => `<a href="${authorHref(n)}">${esc(n)}</a>`).join(', ') || esc(b.a)}${b.y ? ' · ' + esc(b.y) : ''}</span><blockquote>“${esc(x.x)}”</blockquote><div class="src">${pdfLink(b, pClean(x.p), undefined, 'PDF')}</div></div></div>`; };
  const qHTML = x => { const b = B(x.b); return `<div class="voz"><div class="x">“${esc(x.x)}”</div><div class="s"><a href="${bookHref(b.id)}"><b>${esc(b.t)}</b></a>${b.au[0] ? ' · ' + esc(b.au[0]) : ''} ${pdfLink(b, pClean(x.p), undefined, 'PDF')}</div></div>`; };
  document.title = a.label + ' · Atlas — Librería';
  main.innerHTML = `<article class="concept wrap screen modo-${a.modo || 'x'}">
    <header class="ent-hd"><div class="gl" aria-hidden="true">${a.icon || '◐'}</div><div><span class="lab"><a href="#/atlas">Atlas</a> · ${esc(a.group)}${a.subregion ? ' · ' + esc(a.subregion) : ''}${a.modo ? ' · modo ' + esc(a.modo) : ''}</span><h1>${esc(a.label)}</h1>${a.periodo ? `<div class="years">${esc(a.periodo)}</div>` : ''}<p class="bio">${esc(a.desc)}</p>
      <div class="meta">${P ? `<a class="chip" href="${tq}">Ver sus años en el tiempo · ${esc(yTxt(desde))}–${esc(hasta >= NOW ? 'hoy' : yTxt(hasta))}</a>` : ''}${a.capital ? `<span class="chip pg-cap">⌖ ${esc(clip(a.capital, 40))}</span>` : ''}<span class="chip">${cnt(a)}</span></div></div></header>
    <div class="ent-body"><div>
      <div class="datos">${[['Periodo', a.periodo], ['Territorio', a.territorio], ['Capital', a.capital], ['Fuentes', a.fuentes]].filter(x => x[1]).map(([k, v]) => `<div><b>${k}</b>${esc(v)}</div>`).join('')}</div>
      ${paras.length ? `<div class="essay pg-read">${paras.map((p, i) => `<p${i === 0 ? ' class="cap"' : ''}>${prose(p)}</p>`).join('')}</div>` : ''}
      ${a.timeline.length ? secH(`Cronología · ${a.timeline.length} hitos`) + `<div class="hitos">${a.timeline.map(h => { const y = hitoY(h.year); const C = (h.citas || []).filter(c => c.texto);
        return `<div class="hito"><div class="y">${esc(h.year)}${y != null ? `<a href="#/tiempo/${y}">ver en el tiempo →</a>` : ''}</div><div class="t">${esc(h.text)}</div>${C.length ? `<details class="pg-emerge"><summary>❝ ${plural(C.length, 'cita', 'citas')}</summary>${C.map(c => { const b = B(c.libro); return `<div class="x">“${esc(c.texto)}”<small>${b ? `<a href="${bookHref(b.id)}">${esc(b.t)}</a>` : esc(c.libro || '')}${c.autor && c.autor !== 'Varios' ? ' · ' + esc(c.autor) : ''} ${b ? pdfLink(b, pClean(c.pagina), undefined, 'PDF') : esc(c.pagina || '')}</small></div>`; }).join('')}</details>` : ''}</div>`; }).join('')}</div>` : ''}
      ${bk0.length ? secH(`Explora en tu biblioteca · ${bk0.length}`) + `<p class="pg-note">Libros que hablan del tema, con la frase donde lo mencionan.</p><div class="pg-bks">${bk.slice(0, 6).map(bkHTML).join('')}</div>${bk.length > 6 ? `<button class="btn pg-more" data-m="bk">Ver los ${bk.length}</button>` : ''}` : ''}
      ${bkN.length ? `<h4 class="lab mute pg-tamb">${bk.length ? 'También lo tratan' : 'Libros que lo tratan'}</h4><div class="obras pg-obras">${bkN.map(x => { const b = B(x.b); return `<a href="${bookHref(b.id)}" title="${esc(b.t)}">${coverImg(b)}</a>`; }).join('')}</div>` : ''}
      ${qs.length ? secH(`Más citas · ${qs.length}`) + `<div class="voces pg-qs">${qs.slice(0, 4).map(qHTML).join('')}</div>${qs.length > 4 ? `<button class="btn pg-more" data-m="q">Ver las ${qs.length}</button>` : ''}` : ''}
    </div><aside class="lado">
      ${chain.length > 1 ? `<div class="card"><span class="lab">En la misma línea</span><div class="cadena">${chain.map(x => `<a href="#/atlas/${x.id}"${x === a ? ' class="on" aria-current="page"' : ''}>${esc(x.label)}</a>`).join('<i>→</i>')}</div></div>` : ''}
      ${cap ? `<div class="minimap pg-globe" role="img" aria-label="Territorio de ${esc(a.label)}"><span class="lab mute">${esc(cap[2] ? 'Centro · ' + cap[2] : 'Territorio')}</span></div>` : ''}
      ${P ? `<div class="card pg-intime"><span class="lab">En el tiempo</span><p class="pg-evn">${esc(yTxt(desde))} → ${esc(hasta >= NOW ? 'hoy' : yTxt(hasta))}</p><a class="btn solid" href="${tq}">Ver sus años en el tiempo →</a></div>` : ''}
      ${near.length ? `<div class="card"><span class="lab">${chain.length > 1 ? 'Contemporáneos' : 'En la misma región y época'}</span><div class="pg-links">${near.map(x => `<a href="#/atlas/${x.id}" class="modo-${x.modo || 'x'}"><span aria-hidden="true">${x.icon || ''}</span> ${esc(x.label)}<small>${esc(x.periodo || '')}</small></a>`).join('')}</div></div>` : ''}
    </aside></div>
    <nav class="pg-prevnext" aria-label="Conceptos vecinos">${(() => { const L = A.filter(x => x.P).sort((x, y) => x.P.y0 - y.P.y0); const i = L.indexOf(a); const pv = L[i - 1], nx = L[i + 1]; return i < 0 ? '<a href="#/atlas"><small>← Atlas</small><b>Todos los conceptos</b></a>' : (pv ? `<a href="#/atlas/${pv.id}"><small>← Anterior en el tiempo</small><b>${esc(pv.label)}</b><i>${esc(pv.periodo)}</i></a>` : '<span></span>') + (nx ? `<a class="nx" href="#/atlas/${nx.id}"><small>Siguiente en el tiempo →</small><b>${esc(nx.label)}</b><i>${esc(nx.periodo)}</i></a>` : '<span></span>'); })()}</nav>
  </article>`;
  $('.concept', main).addEventListener('click', e => { const m = e.target.closest('.pg-more[data-m]'); if (!m) return;
    if (m.dataset.m === 'bk') $('.pg-bks', main).innerHTML = bk.map(bkHTML).join(''); else $('.pg-qs', main).innerHTML = qs.map(qHTML).join(''); m.remove(); });
  const gEl = $('.pg-globe', main);
  if (gEl && cap) view.B.globes.push(miniGlobe(gEl, { la: cap[0], ln: cap[1], label: isMobile() ? '' : cap[2], zoom: geo.v === 'mx' ? 1.25 : 1 }));
  // enlaces que dependen del índice de eventos
  loadEvents().then(() => {
    if (!main.isConnected || view.cur !== a.id) return;
    if (a.capital) { const c = norm(a.capital.split(/,| luego | y /)[0]).trim(); const pi = S.places.findIndex(p => norm(p[0]) === c || norm(p[0]).startsWith(c + ',')); const ch = $('.pg-cap', main);
      if (pi >= 0 && ch) ch.outerHTML = `<a class="chip" href="#/lugar/${S.places[pi].slug}">⌖ ${esc(clip(a.capital, 40))}</a>`; }
    if (P) { let n = 0; for (const r of S.EV) if (r[2] != null && r[2] >= desde && r[2] <= hasta) n++; const e = $('.pg-evn', main); if (e) e.textContent += ` · ${plural(n, 'evento', 'eventos')} en la línea`; }
  }).catch(() => {});
}

const view = {
  name: 'atlas', get door() { return isMobile() ? 'mas' : 'atlas'; }, B: bag(),
  async enter(p, q, main) { await Promise.all([loadCore(), load()]); setEras(); this.render(p, q, main); },
  update(p, q, main) { this.B.clean(); scrollTo(0, 0); this.render(p, q, main); },
  render(p, q, main) {
    const id = p[0] || ''; this.cur = id;
    main.className = '';
    if (!id) return index(main, q);
    const a = AM[id];
    if (!a) { main.innerHTML = `<section class="empty-state wrap"><h2>No encontramos ese concepto</h2><p>El atlas tiene ${A.length} entradas.</p><a class="btn" href="#/atlas">Ver el atlas</a></section>`; return; }
    concept(main, a);
  },
  leave() { this.B.clean(); this.cur = null; }
};
export default view;
