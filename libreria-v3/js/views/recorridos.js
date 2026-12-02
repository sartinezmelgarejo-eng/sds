// Recorridos: lista (abanicos) y detalle (arco de épocas, pasos con razón, cita perezosa, "sigue por…").
import { S, $, $$, esc, fmtN, clip, getJSON, loadCore, cover, coverImg, pdfLink, bookHref, authorHref, shortName } from '../core.js';
import { setEras, secH, plural, bag, lazy } from './paginas.js';

const bk = s => S.B[s.b];
const erasOf = r => [...new Set(r.steps.map(bk).filter(Boolean).map(b => b.er))].sort((a, b) => a - b);
function miniArc(r) {   // puntos por era de cada paso
  const st = r.steps.map(bk).filter(Boolean), W = 120, n = st.length;
  return `<svg class="pg-miniarc" viewBox="0 0 ${W} 28" aria-hidden="true"><path d="M6 22 Q ${W / 2} -6 ${W - 6} 22" fill="none" stroke="var(--line2)" stroke-width="1.2"/>${st.map((b, i) => { const t = n > 1 ? i / (n - 1) : .5, x = 6 + t * (W - 12), y = 22 - Math.sin(t * Math.PI) * 14; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="var(--era-${b.er})"/>`; }).join('')}</svg>`;
}
export const lista = {
  name: 'recorridos', get door() { return innerWidth <= 640 ? 'mas' : 'recorridos'; },
  async enter(p, q, main) {
    await loadCore(); setEras();
    document.title = 'Recorridos — Librería';
    const R = S.rutas;
    main.innerHTML = `<article class="pg-rutas wrap screen"><header class="ent-hd pg-hd1"><div><span class="lab">Recorridos · ${R.length} rutas · ${fmtN(R.reduce((s, r) => s + r.steps.length, 0))} pasos</span><h1>Recorridos</h1><p class="bio">Rutas de lectura curadas: cada paso dice por qué ese libro va ahí. Se pueden leer en orden, narrar en la línea del tiempo o ver como presentaciones en cadena.</p></div></header>
      <div class="rutas">${R.map(r => { const st = r.steps.map(bk).filter(Boolean); const er = erasOf(r);
        return `<a class="ruta-it" href="#/recorrido/${r.id}"><div class="fan">${st.slice(0, 4).map((b, i) => `<img style="--i:${i};--c:${esc(b.col || '#444')}" src="${esc(cover(b))}" alt="" loading="lazy" width="64" height="96" onerror="this.style.visibility='hidden'">`).join('')}${miniArc(r)}</div><b>${esc(r.title)}</b><p>${esc(clip(r.desc, 170))}</p><small>${plural(r.steps.length, 'paso', 'pasos')} · ${er.length === 1 ? esc(S.eras[er[0]].short) : `${esc(S.eras[er[0]].short)} → ${esc(S.eras[er[er.length - 1]].short)}`}</small></a>`; }).join('')}</div></article>`;
  }
};

function arc(r, W = 800) {
  const st = r.steps.map(bk).filter(Boolean), n = st.length; const m = W < 500 ? 22 : 40;
  const pts = st.map((b, i) => { const t = n > 1 ? i / (n - 1) : .5; return [m + t * (W - 2 * m), 92 - Math.sin(t * Math.PI) * 62, b.er]; });
  // etiqueta de era bajo el primer punto de cada tramo, sin encimarse
  let labs = '', lastX = -1e9, prevE = null;
  pts.forEach((p, i) => { if (p[2] === prevE) return; prevE = p[2]; const name = S.eras[p[2]].short.toUpperCase(), w = name.length * 6.4; if (p[0] - lastX < w / 2 + 30 && i) return; const anc = p[0] < w / 2 + 4 ? 'start' : p[0] > W - w / 2 - 4 ? 'end' : 'middle', tx = anc === 'start' ? Math.max(2, p[0] - 8) : anc === 'end' ? Math.min(W - 2, p[0] + 8) : p[0];
    labs += `<text x="${tx.toFixed(1)}" y="116" style="fill:var(--era-${p[2]});text-anchor:${anc}">${esc(name)}</text>`; lastX = anc === 'start' ? tx + w : anc === 'end' ? tx : p[0] + w / 2; });
  return `<div class="arc" role="img" aria-label="Arco de épocas del recorrido"><svg viewBox="0 0 ${W} 120"><path class="seg" d="M${pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' L')}"/>${pts.map((p, i) => `<a href="#paso-${i + 1}"><circle class="dot" cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="8" fill="var(--era-${p[2]})"><title>${i + 1}. ${esc(st[i].t)} · ${esc(S.eras[p[2]].short)}</title></circle><text x="${p[0].toFixed(1)}" y="${(p[1] - 15).toFixed(1)}">${i + 1}</text></a>`).join('')}${labs}</svg></div>`;
}
export const detalle = {
  name: 'recorrido', get door() { return innerWidth <= 640 ? 'mas' : 'recorridos'; }, B: bag(),
  async enter(p, q, main) { await loadCore(); setEras(); this.render(decodeURIComponent(p[0]), main); },
  update(p, q, main) { this.B.clean(); scrollTo(0, 0); this.render(decodeURIComponent(p[0]), main); },
  leave() { this.B.clean(); },
  render(id, main) {
    const r = S.rutas.find(x => x.id === id);
    if (!r) { main.innerHTML = `<section class="empty-state wrap"><h2>No encontramos ese recorrido</h2><p>Hay ${S.rutas.length} recorridos en la biblioteca.</p><a class="btn" href="#/recorridos">Ver los recorridos</a></section>`; return; }
    const st = r.steps.filter(s => bk(s)); const er = erasOf(r);
    const deck = st.map(bk).find(b => b.dk);
    // sigue por: libros compartidos ×3 + épocas compartidas
    const mine = new Set(st.map(s => s.b)), myE = new Set(er);
    const sig = S.rutas.filter(x => x !== r).map(x => [x, x.steps.filter(s => mine.has(s.b)).length * 3 + erasOf(x).filter(e => myE.has(e)).length]).sort((a, b) => b[1] - a[1]).filter(x => x[1] > 0).slice(0, 3).map(x => x[0]);
    // voces del recorrido
    const voces = []; const seen = new Set();
    for (const s of st) for (const n of bk(s).au) { const k = Object.keys(S.A).find(k => S.A[k].name === n); if (k && !seen.has(k)) { seen.add(k); voces.push(S.A[k]); } }
    document.title = r.title + ' · Recorrido — Librería';
    main.innerHTML = `<article class="ruta wrap screen">
      <header class="ent-hd"><div><span class="lab"><a href="#/recorridos">Recorrido</a> · ${plural(st.length, 'libro', 'libros')} · ${plural(er.length, 'época', 'épocas')}</span><h1>${esc(r.title)}</h1><p class="bio">${esc(r.desc)}</p>
        <div class="meta"><a class="btn solid" href="#/tiempo?ruta=${r.id}&play=1&lente=todo">▶ Narrar en el tiempo</a>${deck ? `<a class="btn" href="#/libro/${encodeURIComponent(deck.id)}/presentacion?ruta=${r.id}">⛶ Presentaciones en cadena</a>` : ''}</div></div></header>
      ${arc(r, Math.max(300, Math.min(1176, (main.clientWidth || 800) - 2 * (innerWidth <= 640 ? 16 : innerWidth <= 1024 ? 24 : 32))))}
      <div class="ent-body"><div>
        <div class="steps">${st.map((s, i) => { const b = bk(s);
          return `<article class="step" id="paso-${i + 1}" data-b="${esc(b.id)}"><a class="pg-stc" href="${bookHref(b.id)}" tabindex="-1" aria-hidden="true">${coverImg(b)}</a><div><a href="${bookHref(b.id)}"><b>${esc(b.t)}</b></a><span class="a">${b.au.length ? b.au.slice(0, 3).map(n => `<a href="${authorHref(n)}">${esc(n)}</a>`).join(' / ') : esc(b.a)}${b.y ? ' · ' + esc(b.y) : ''}</span>${s.r ? `<p class="r">${esc(s.r)}</p>` : ''}
            <div class="pg-stq"></div>
            <div class="meta"><a class="chip" data-era style="--era:var(--era-${b.er})" href="#/era/${b.er}">${esc(S.eras[b.er].short)}</a>${b.ne ? `<a class="chip" href="#/tiempo?libro=${encodeURIComponent(b.id)}&lente=todo">${plural(b.ne, 'evento', 'eventos')}</a>` : ''}${b.dk ? `<a class="chip" href="#/libro/${encodeURIComponent(b.id)}/presentacion?ruta=${r.id}">${b.dk} láminas</a>` : ''}</div></div></article>`; }).join('')}</div>
      </div><aside class="lado">
        ${voces.length ? `<div class="card"><span class="lab">Las voces</span><div class="pg-voces">${voces.slice(0, 8).map(a => `<a href="#/autor/${a.k}">${a.img ? `<img src="${esc(a.img)}" alt="" loading="lazy" width="40" height="40">` : `<span class="pg-ini sm" aria-hidden="true">${esc(a.name.split(/\s+/).filter(w => /^[A-ZÁÉÍÓÚÑ]/.test(w)).slice(0, 2).map(w => w[0]).join(''))}</span>`}<span>${esc(a.name)}</span></a>`).join('')}</div></div>` : ''}
        <div class="card"><span class="lab">Épocas que cruza</span><div class="pg-chips">${er.map(e => `<a class="chip" data-era style="--era:var(--era-${e})" href="#/era/${e}">${esc(S.eras[e].short)} <i>${esc(S.eras[e].years)}</i></a>`).join('')}</div></div>
      </aside></div>
      ${sig.length ? `<div class="sigue"><span class="lab">Si esta ruta te atrapó, sigue por…</span><div class="pg-sig">${sig.map(x => `<a href="#/recorrido/${x.id}"><b>${esc(x.title)}</b><small>${plural(x.steps.length, 'paso', 'pasos')}</small></a>`).join('')}</div></div>` : ''}
    </article>`;
    $('.ruta', main).addEventListener('click', e => { const a = e.target.closest('a[href^="#paso-"]'); if (!a) return; e.preventDefault(); const t = $(a.getAttribute('href'), main); t && t.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); t && t.classList.add('pg-flash'); setTimeout(() => t && t.classList.remove('pg-flash'), 1600); });
    // primera cita de cada libro, al acercarse
    lazy(this.B, $$('.step', main), async el => {
      const b = S.B[el.dataset.b]; const d = await getJSON('libro/' + b.id + '.json').catch(() => null); const qd = el.querySelector('.pg-stq');
      const c = d && (d.quotes || []).find(x => x.text); if (!c || !qd) return;
      qd.innerHTML = `<blockquote>“${esc(c.text)}”</blockquote><div class="src">${pdfLink(b, c.page, c.pdfPage, 'PDF')}</div>`;
    });
  }
};
