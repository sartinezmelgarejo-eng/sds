// ================= MUNDO 4: LA AZOTEA =================
// Atardecer sobre la ciudad: volcanes, casas de colores con luces que parpadean, tinacos y antenas, tendederos y papel picado
// que se mecen (y se sacuden con las explosiones), cohetes de feria a lo lejos, pretil de tabique y piso de impermeabilizante rojo.
import {Sprite, Texture, Container, Graphics} from '../vendor/pixi.min.mjs';
import ART from './art.js';
import {bake} from './background.js';
import {BOUNDS, GROUND} from './config.js';
const {rr, lin, rad, rng, shade, TAU} = ART;
const cv = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return Texture.from(c); };

// Cielo + sol bajo + estrellas + Izta y Popo con su fumarola. Parallax 0.12
function duskLayer() {
  const {x0, y0, x1} = BOUNDS, w = x1 - x0, h = GROUND - y0 + 100, H = GROUND - 930;
  return bake(x0, y0, w, h, 0.4, k => {
    const r = rng(404);
    k.fillStyle = lin(k, 0, y0 + 300, 0, H + 60, [[0, '#2B2468'], [0.3, '#5B3A92'], [0.5, '#B24E8E'], [0.72, '#F27A6B'], [0.9, '#FFB266'], [1, '#FFE0A0']]); k.fillRect(x0, y0, w, h);
    for (let i = 0; i < 130; i++) { const y = y0 + Math.pow(r(), 1.7) * 1500; k.fillStyle = `rgba(255,248,225,${(0.25 + r() * 0.6) * (1 - (y - y0) / 1700)})`; k.beginPath(); k.arc(x0 + r() * w, y, 2 + r() * 3.2, 0, TAU); k.fill(); }
    const sx = 2060, sy = H - 130; k.fillStyle = rad(k, sx, sy, 0, 1150, [[0, 'rgba(255,244,190,0.95)'], [0.16, 'rgba(255,214,130,0.62)'], [0.5, 'rgba(255,150,100,0.24)'], [1, 'rgba(255,130,100,0)']]); k.fillRect(x0, y0, w, h);
    k.fillStyle = rad(k, sx - 40, sy - 50, 10, 200, [[0, '#FFFDE8'], [0.7, '#FFE9A0'], [1, '#FFC860']]); k.beginPath(); k.arc(sx, sy, 176, 0, TAU); k.fill();
    // nubes largas encendidas por abajo
    for (let i = 0; i < 15; i++) { const cx = x0 + r() * w, cy = H - 300 - r() * 900, L = 260 + r() * 420, T = 16 + r() * 26;
      for (let j = 0; j < 6; j++) { const px = cx + (j - 2.5) * L * 0.16, R = L * (0.2 - Math.abs(j - 2.5) * 0.03); k.fillStyle = lin(k, 0, cy - T, 0, cy + T, [[0, 'rgba(110,60,130,0.42)'], [0.55, 'rgba(230,110,120,0.5)'], [1, 'rgba(255,205,140,0.62)']]); k.beginPath(); k.ellipse(px, cy + Math.sin(j * 2 + i) * 6, R, T * (0.6 + 0.4 * Math.sin(j + i)), 0, 0, TAU); k.fill(); } }
    const mount = (pts, top, bot) => { k.beginPath(); k.moveTo(pts[0][0], H + 700); pts.forEach(([a, b]) => k.lineTo(a, H + b)); k.lineTo(pts[pts.length - 1][0], H + 700); k.closePath(); k.fillStyle = lin(k, 0, H - 600, 0, H + 120, [[0, top], [1, bot]]); k.fill(); };
    // Izta (la mujer dormida) a la izquierda y Popo a la derecha, con nieve
    mount([[300, 60], [620, -120], [760, -250], [830, -300], [900, -262], [980, -240], [1120, -340], [1230, -350], [1330, -290], [1480, -300], [1600, -225], [1720, -190], [1860, -80], [2080, 60]], '#6E4A92', '#D9808A');
    k.fillStyle = 'rgba(255,236,226,0.85)'; for (const P of [[[760, -250], [830, -300], [900, -262], [868, -246], [838, -262], [806, -232]], [[1040, -283], [1120, -340], [1230, -350], [1330, -290], [1290, -276], [1240, -306], [1190, -284], [1140, -304], [1090, -270]], [[1410, -296], [1480, -300], [1560, -248], [1500, -262], [1460, -272]]]) { k.beginPath(); P.forEach(([a, b], i) => k[i ? 'lineTo' : 'moveTo'](a, H + b)); k.closePath(); k.fill(); }
    mount([[2320, 60], [2560, -130], [2760, -330], [2900, -492], [2944, -512], [3010, -500], [3060, -508], [3200, -340], [3420, -130], [3700, 60]], '#5E4088', '#D0708A');
    k.fillStyle = 'rgba(255,238,228,0.92)'; k.beginPath(); [[2790, -364], [2900, -492], [2944, -512], [3010, -500], [3060, -508], [3176, -368], [3120, -392], [3084, -340], [3030, -398], [2985, -330], [2930, -400], [2880, -352], [2840, -386]].forEach(([a, b], i) => k[i ? 'lineTo' : 'moveTo'](a, H + b)); k.closePath(); k.fill();
    k.fillStyle = 'rgba(90,50,120,0.35)'; k.beginPath(); [[3010, -500], [3060, -508], [3200, -340], [3420, -130], [3700, 60], [3120, 60], [3060, -200]].forEach(([a, b], i) => k[i ? 'lineTo' : 'moveTo'](a, H + b)); k.closePath(); k.fill();
    { const pts = []; for (let x = x0; x <= x1 + 40; x += 60) pts.push([x, 34 - 26 * Math.sin(x / 310 + 0.6) - 14 * Math.sin(x / 127)]); mount(pts, '#A8608E', '#D67A88'); }   // lomas al pie: tapan la base de los volcanes
    k.fillStyle = lin(k, 0, H - 200, 0, H + 80, [[0, 'rgba(255,190,140,0)'], [1, 'rgba(255,205,150,0.75)']]); k.fillRect(x0, H - 200, w, 1100);
  });
}
// Fumarola del Popo (bolitas que suben y se desvanecen) y cohetes de feria: suben con estela y truenan en flor. Parallax 0.12
function fireLayer() {
  const c = new Container(), H = GROUND - 930, puffT = cv(96, 96, k => { k.fillStyle = rad(k, 48, 48, 2, 46, [[0, 'rgba(255,235,225,0.9)'], [0.6, 'rgba(225,175,190,0.5)'], [1, 'rgba(200,150,180,0)']]); k.fillRect(0, 0, 96, 96); });
  const dotT = cv(32, 32, k => { k.fillStyle = rad(k, 16, 16, 0, 16, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']]); k.fillRect(0, 0, 32, 32); });
  const puffs = Array.from({length: 9}, (_, i) => { const s = new Sprite(puffT); s.anchor.set(0.5); c.addChild(s); return {s, t: i / 9}; });
  const shots = []; let next = 3.5, n = 0; const COL = [0xFFD84A, 0xFF5A8A, 0x7FE8FF, 0xA8F06A, 0xFFFFFF, 0xC79BFF];
  const launch = () => { const g = new Container(); c.addChild(g); const sp = new Sprite(dotT); sp.anchor.set(0.5); sp.blendMode = 'add'; sp.tint = 0xFFE0A0; g.addChild(sp); n++;
    shots.push({g, sp, t: 0, x: 500 + Math.random() * 2900, y: H - 560 - Math.random() * 620, col: COL[Math.floor(Math.random() * COL.length)], col2: COL[Math.floor(Math.random() * COL.length)], dots: null}); };
  c.update = dt => {
    for (const p of puffs) { p.t = (p.t + dt * 0.055) % 1; const u = p.t; p.s.position.set(2985 + u * 210 + Math.sin(u * 7) * 18, H - 515 - u * 330); p.s.scale.set(0.5 + u * 2.2); p.s.alpha = Math.min(1, u * 6) * (1 - u) * 0.8; }
    if ((next -= dt) <= 0) { launch(); next = Math.random() < 0.35 ? 0.5 : 5 + Math.random() * 5; }
    for (let i = shots.length - 1; i >= 0; i--) { const S = shots[i]; S.t += dt;
      if (S.t < 0.9) { const u = S.t / 0.9, e = 1 - (1 - u) * (1 - u); S.sp.position.set(S.x + Math.sin(S.t * 14) * 5, H + 60 + (S.y - H - 60) * e); S.sp.scale.set(0.9, 2.4 - u); continue; }
      if (!S.dots) { S.sp.tint = S.col; S.sp.scale.set(1); S.sp.position.set(S.x, S.y); S.dots = []; for (let j = 0; j < 38; j++) { const s = new Sprite(dotT); s.anchor.set(0.5); s.blendMode = 'add'; const inn = j >= 24; s.tint = inn ? S.col2 : S.col; const a = inn ? (j - 24) / 14 * TAU : j / 24 * TAU; S.g.addChild(s); S.dots.push({s, a, v: (inn ? 170 : 330) * (0.94 + Math.random() * 0.12)}); } }
      const v = S.t - 0.9, e = 1 - Math.exp(-v * 2.6), al = Math.max(0, 1 - v / 1.7); for (const d of S.dots) { d.s.position.set(S.x + Math.cos(d.a) * d.v * e, S.y + Math.sin(d.a) * d.v * e + v * v * 55); const k = Math.min(1, v / 0.22), w = 1.35 * (0.5 + al * 0.8), st = 1 + 2.6 * Math.max(0, 1 - v / 0.7); d.s.rotation = d.a; d.s.scale.set(w * st * k, w * (0.55 + 0.45 * Math.min(1, v / 0.7)) * (0.3 + 0.7 * k)); d.s.alpha = al * (0.25 + 0.75 * k) * (v > 0.9 ? 0.5 + Math.random() * 0.5 : 1); }
      const fl = Math.max(0, 1 - v / 0.45); S.sp.alpha = 0.6 * fl; S.sp.scale.set(5 + 9 * (1 - fl));   // destello suave de color (antes los 38 puntos sumados pintaban un disco blanco)
      if (al <= 0) { S.g.destroy({children: true}); shots.splice(i, 1); } }
  };
  c.jolt = k => { if (k > 0.5) next = Math.min(next, 0.4); };   // ¡otra explosión!: la feria contesta
  Object.defineProperty(c, 'shots', {get: () => n});
  return c;
}
// Ciudad lejana en silueta: casitas en el cerro, torre, catedral con cúpula. Luces que parpadean. Parallax 0.28
function cityLayer() {
  const {x0, x1} = BOUNDS, ty = GROUND - 1420, w = x1 - x0, h = GROUND - ty, c = new Container(), wins = [];
  c.addChild(bake(x0, ty, w, h, 0.45, k => { const r = rng(515);
    for (let row = 0; row < 4; row++) { const far = 1 - row / 3, base = GROUND - 690 + row * 95, top = ['#A8629A', '#8C5092', '#70428A', '#573A80'][row], bot = ['#E08E90', '#B86A94', '#8E5490', '#6A4688'][row];
      for (let x = x0 - 40; x < x1; ) { const bw = 80 + r() * 130, bh = 80 + r() * 140 + (r() > 0.95 ? 170 : 0) + 70 * Math.sin(x / 460 + row), y = base - bh;
        k.fillStyle = lin(k, 0, y, 0, base + 60, [[0, top], [1, bot]]); k.fillRect(x, y, bw, GROUND - y); k.fillStyle = 'rgba(255,200,160,0.28)'; k.fillRect(x, y, bw, 5); k.fillRect(x, y, 5, bh);
        if (r() > 0.55) { rr(k, x + bw * 0.55, y - 34, 32, 36, 8); k.fillStyle = shade(top, -24); k.fill(); }
        if (r() > 0.6) { k.strokeStyle = shade(top, -30); k.lineWidth = 3; k.beginPath(); k.moveTo(x + 18, y); k.lineTo(x + 18, y - 62); k.moveTo(x + 2, y - 50); k.lineTo(x + 34, y - 50); k.moveTo(x + 7, y - 38); k.lineTo(x + 29, y - 38); k.stroke(); }
        for (let wy = y + 26; wy < base + 20; wy += 44) for (let wx = x + 14; wx < x + bw - 24; wx += 36) if (r() > 0.45) { const on = r() > 0.38; k.fillStyle = on ? `rgba(255,${200 + r() * 40 | 0},120,${0.75 + 0.25 * (1 - far)})` : 'rgba(50,25,75,0.4)'; k.fillRect(wx, wy, 15, 20); if (on && wins.length < 34 && r() > 0.9) wins.push([wx, wy]); }
        x += bw + (r() > 0.8 ? 14 : 2); } }
    // catedral: dos torres + cúpula, encendida desde abajo
    const cx = 1180, by = GROUND - 520; k.fillStyle = lin(k, 0, by - 520, 0, by, [[0, '#7A4688'], [1, '#C9748A']]);
    for (const s of [-1, 1]) { const tx = cx + s * 168; k.fillRect(tx - 46, by - 330, 92, 400); k.fillRect(tx - 36, by - 410, 72, 80); k.beginPath(); k.arc(tx, by - 410, 36, Math.PI, 0); k.fill(); k.fillRect(tx - 4, by - 494, 8, 50); k.fillRect(tx - 14, by - 482, 28, 7); k.save(); k.fillStyle = '#FFCF7A'; rr(k, tx - 14, by - 396, 28, 54, 14); k.fill(); rr(k, tx - 16, by - 300, 32, 70, 16); k.fill(); k.restore(); }
    k.fillRect(cx - 130, by - 230, 260, 300); k.fillRect(cx - 78, by - 290, 156, 70); k.beginPath(); k.ellipse(cx, by - 288, 84, 104, 0, Math.PI, 0); k.fill(); k.fillRect(cx - 12, by - 432, 24, 46); k.fillRect(cx - 3, by - 478, 6, 50); k.fillRect(cx - 14, by - 466, 28, 6);
    k.strokeStyle = 'rgba(255,205,150,0.45)'; k.lineWidth = 4; for (const q of [-0.5, 0, 0.5]) { k.beginPath(); k.moveTo(cx + q * 150, by - 292); k.quadraticCurveTo(cx + q * 110, by - 370, cx, by - 390); k.stroke(); }
    k.fillStyle = '#FFCF7A'; k.beginPath(); k.arc(cx, by - 150, 34, 0, TAU); k.fill(); k.fillStyle = 'rgba(90,40,90,0.7)'; k.fillRect(cx - 3, by - 184, 6, 68); k.fillRect(cx - 34, by - 153, 68, 6);
    k.fillStyle = lin(k, 0, GROUND - 900, 0, GROUND - 300, [[0, 'rgba(255,170,130,0)'], [1, 'rgba(255,165,140,0.42)']]); k.globalCompositeOperation = 'source-atop'; k.fillRect(x0, ty, w, h);
  }));
  const T = cv(64, 64, k => { k.fillStyle = rad(k, 32, 32, 2, 32, [[0, 'rgba(255,240,180,0.95)'], [0.35, 'rgba(255,200,110,0.4)'], [1, 'rgba(255,190,100,0)']]); k.fillRect(0, 0, 64, 64); });
  const gl = wins.map(([x, y], i) => { const s = new Sprite(T); s.anchor.set(0.5); s.position.set(x + 7, y + 10); s.blendMode = 'add'; s.scale.set(1.2); c.addChild(s); return {s, ph: i * 1.7, off: 0}; }); let t = 0;
  c.update = dt => { t += dt; for (const g of gl) { if (g.off > 0) { g.off -= dt; g.s.alpha = 0; continue; } g.s.alpha = 0.55 + 0.25 * Math.sin(t * 1.3 + g.ph); if (Math.random() < dt * 0.02) g.off = 0.12 + (Math.random() < 0.3 ? 3 : 0); } };
  return c;
}
// Azoteas vecinas: casas de colores (apagadas por la bruma), tinacos, antenas, parabólicas, varillas. Parallax 0.45
function houseLayer() {
  const {x0, x1} = BOUNDS, ty = GROUND - 1150, w = x1 - x0, h = GROUND - ty;
  return bake(x0, ty, w, h, 0.6, k => { const r = rng(626), COL = ['#C96A80', '#4F96A0', '#D69A58', '#7E78B8', '#B8647A', '#5FA08A', '#CE8068'], INK = '#4A2A58';
    let i = 0; for (let x = x0 - 60; x < x1; i++) { const bw = 330 + r() * 230, bh = 520 + r() * 210, y = GROUND - bh, col = COL[(i * 3) % COL.length]; k.lineWidth = 4; k.strokeStyle = INK;
      // cosas del techo (detrás del pretil)
      const tx = x + bw * (0.2 + r() * 0.2), what = i % 3;
      if (what !== 1) { k.fillStyle = '#6A4668'; k.fillRect(tx - 46, y - 34, 10, 40); k.fillRect(tx + 36, y - 34, 10, 40); k.fillRect(tx - 56, y - 40, 112, 12); ART.tinaco(k, tx - 50, y - 172, 100, 134, {seed: i}); k.save(); k.globalAlpha = 0.28; k.fillStyle = '#C0648A'; rr(k, tx - 50, y - 150, 100, 112, 10); k.fill(); k.restore(); }
      if (what !== 0) { const ax = x + bw * 0.72; k.strokeStyle = '#4E3260'; k.lineWidth = 6; k.beginPath(); k.moveTo(ax, y); k.lineTo(ax, y - 210); k.stroke(); k.lineWidth = 4; for (let j = 0; j < 5; j++) { const L = 66 - j * 9; k.beginPath(); k.moveTo(ax - L, y - 196 + j * 24); k.lineTo(ax + L, y - 206 + j * 24); k.stroke(); } }
      if (what === 1) { const dx = x + bw * 0.3; k.fillStyle = '#5A3C6A'; k.fillRect(dx - 5, y - 60, 10, 62); k.save(); k.translate(dx, y - 84); k.rotate(-0.6); k.beginPath(); k.ellipse(0, 0, 60, 40, 0, 0, TAU); k.fillStyle = lin(k, -60, -40, 60, 40, [[0, '#F2D8DC'], [1, '#A880A8']]); k.fill(); k.lineWidth = 4; k.strokeStyle = INK; k.stroke(); k.beginPath(); k.moveTo(0, 0); k.lineTo(0, -58); k.stroke(); k.restore(); }
      for (let j = 0; j < 4; j++) { const vx = x + bw - 60 + j * 13; k.strokeStyle = '#7A4A58'; k.lineWidth = 4; k.beginPath(); k.moveTo(vx, y); k.quadraticCurveTo(vx + 4, y - 40, vx + (j - 1.5) * 9, y - 74 - r() * 20); k.stroke(); }
      // casa
      k.fillStyle = lin(k, x, y, x + bw * 0.5, GROUND, [[0, shade(col, 16)], [0.5, col], [1, shade(col, -46)]]); k.fillRect(x, y, bw, bh); k.lineWidth = 4; k.strokeStyle = INK; k.strokeRect(x, y, bw, bh + 10);
      k.fillStyle = lin(k, 0, y, 0, y + 24, [[0, '#FFE2C4'], [1, '#C99AA0']]); k.fillRect(x - 8, y - 6, bw + 16, 24); k.strokeRect(x - 8, y - 6, bw + 16, 24);
      for (let q = 0; q < 2; q++) { const wx = x + bw * (0.14 + q * 0.44), wy = y + 76, ww = bw * 0.26, wh = 116, on = r() > 0.35;
        if (on) { k.fillStyle = rad(k, wx + ww / 2, wy + wh / 2, 20, 190, [[0, 'rgba(255,214,130,0.45)'], [1, 'rgba(255,214,130,0)']]); k.fillRect(wx - 90, wy - 70, ww + 180, wh + 150); }
        rr(k, wx - 9, wy - 9, ww + 18, wh + 18, 6); k.fillStyle = '#EFD6C8'; k.fill(); k.lineWidth = 3; k.stroke(); k.fillStyle = on ? lin(k, 0, wy, 0, wy + wh, [[0, '#FFF0B4'], [1, '#FFB860']]) : lin(k, 0, wy, 0, wy + wh, [[0, '#54407E'], [1, '#8A5A88']]); k.fillRect(wx, wy, ww, wh); k.strokeRect(wx, wy, ww, wh);
        if (on && r() > 0.4) { k.fillStyle = 'rgba(150,70,80,0.55)'; k.fillRect(wx, wy, ww * 0.24, wh); k.fillRect(wx + ww * 0.76, wy, ww * 0.24, wh); }
        k.strokeStyle = '#5A3860'; for (let b = 1; b < 5; b++) { k.beginPath(); k.moveTo(wx + ww * b / 5, wy); k.lineTo(wx + ww * b / 5, wy + wh); k.stroke(); } k.strokeStyle = INK;
        if (r() > 0.45) { k.fillStyle = '#B8583E'; k.fillRect(wx + 6, wy + wh + 8, ww - 12, 20); for (let f = 0; f < 9; f++) { k.fillStyle = ['#FF7A9A', '#FFD060', '#6FA860', '#5A9050'][f % 4]; k.beginPath(); k.arc(wx + 14 + r() * (ww - 28), wy + wh + 4 - r() * 12, 8, 0, TAU); k.fill(); } } }
      x += bw + 10; }
    k.globalCompositeOperation = 'source-atop'; k.fillStyle = lin(k, 0, ty, 0, GROUND, [[0, 'rgba(255,170,150,0.22)'], [0.5, 'rgba(190,110,160,0.3)'], [1, 'rgba(90,50,110,0.5)']]); k.fillRect(x0, ty, w, h);
  });
}
// prendas del tendedero (fondo y primer plano): 0 sábana, 1-2 playeras, 3 pantalón, 4 calcetines
export function clothesTex() {
  const INK = '#40264E', cloth = (w, h, draw) => cv(w, h, k => { k.lineJoin = 'round'; k.lineWidth = 5; k.strokeStyle = INK; draw(k, w, h); });
  const fold = (k, w, h) => { k.globalCompositeOperation = 'source-atop'; for (const u of [0.25, 0.52, 0.78]) { k.fillStyle = lin(k, w * (u - 0.07), 0, w * (u + 0.07), 0, [[0, 'rgba(60,20,70,0)'], [0.5, 'rgba(60,20,70,0.2)'], [1, 'rgba(255,255,255,0.12)']]); k.fillRect(w * (u - 0.07), 0, w * 0.14, h); } k.globalCompositeOperation = 'source-over'; };
  return [
    cloth(300, 240, (k, w, h) => { k.fillStyle = lin(k, 0, 0, 0, h, [[0, '#FFF6E8'], [1, '#E8C8CC']]); k.beginPath(); k.moveTo(6, 6); k.lineTo(w - 6, 6); k.lineTo(w - 10, h - 14); k.quadraticCurveTo(w * 0.75, h + 2, w * 0.5, h - 12); k.quadraticCurveTo(w * 0.25, h - 26, 10, h - 8); k.closePath(); k.fill(); fold(k, w, h); k.stroke(); }),   // sábana
    ...[['#E8588E', '#FFE27A'], ['#3FA7B8', '#FFFFFF']].map(([a, b]) => cloth(180, 180, (k, w, h) => { k.fillStyle = lin(k, 0, 0, 0, h, [[0, shade(a, 20)], [1, shade(a, -20)]]); k.beginPath(); k.moveTo(52, 6); k.quadraticCurveTo(90, 34, 128, 6); k.lineTo(174, 40); k.lineTo(150, 76); k.lineTo(136, 64); k.lineTo(138, h - 8); k.lineTo(42, h - 8); k.lineTo(44, 64); k.lineTo(30, 76); k.lineTo(6, 40); k.closePath(); k.fill(); k.save(); k.clip(); k.fillStyle = b; k.fillRect(0, 96, w, 13); k.fillRect(0, 118, w, 6); k.restore(); fold(k, w, h); k.stroke(); })),   // playeras
    cloth(120, 210, (k, w, h) => { k.fillStyle = lin(k, 0, 0, 0, h, [[0, '#6E86C8'], [1, '#46589A']]); k.beginPath(); k.moveTo(14, 6); k.lineTo(106, 6); k.lineTo(114, h - 8); k.lineTo(70, h - 8); k.lineTo(60, 80); k.lineTo(50, h - 8); k.lineTo(6, h - 8); k.closePath(); k.fill(); fold(k, w, h); k.stroke(); k.fillStyle = 'rgba(255,220,150,0.7)'; k.fillRect(16, 18, 88, 4); }),   // pantalón
    cloth(84, 110, (k, w, h) => { for (const [ox, a] of [[4, '#FFB04A'], [42, '#FFB04A']]) { k.fillStyle = a; k.beginPath(); k.moveTo(ox + 4, 5); k.lineTo(ox + 26, 5); k.lineTo(ox + 26, 66); k.quadraticCurveTo(ox + 40, 98, ox + 20, 102); k.quadraticCurveTo(ox + 2, 98, ox + 4, 70); k.closePath(); k.fill(); k.stroke(); k.fillStyle = '#E5483E'; k.fillRect(ox + 6, 22, 18, 9); k.fillRect(ox + 6, 42, 18, 9); } }),   // calcetines
  ];
}
// curva de un cable colgado entre (x0,y) y (x1,y): panza s
const sag = (A, u) => ({x: A.x0 + (A.x1 - A.x0) * u, y: A.y + A.dy * u + A.s * 4 * u * (1 - u)});
// Papel picado (banderitas caladas de colores) y tendederos con ropa: péndulos con brisa; las explosiones los sacuden. Parallax 0.45/0.6
function hangLayer(kind) {
  const c = new Container(), g = new Graphics(), items = [], r = rng(kind === 'paper' ? 71 : 82); c.addChild(g); let t = 0;
  const PC = ['#FF4F8B', '#FFC83A', '#2FC4B2', '#8A5CE0', '#FF7A3A', '#5BC24A'];
  const flags = PC.map((col, i) => cv(120, 130, k => { k.fillStyle = col; k.beginPath(); k.moveTo(6, 4); k.lineTo(114, 4); k.lineTo(114, 96); for (let j = 0; j < 6; j++) { k.lineTo(114 - j * 18 - 9, j % 2 ? 110 : 124); k.lineTo(114 - (j + 1) * 18, 96); } k.closePath(); k.fill();
    k.fillStyle = 'rgba(255,255,255,0.22)'; k.fillRect(6, 4, 108, 12); k.globalCompositeOperation = 'destination-out'; k.fillStyle = '#000';   // calado
    if (i % 2) { k.beginPath(); k.arc(60, 52, 15, 0, TAU); k.fill(); for (let a = 0; a < 8; a++) { k.beginPath(); k.ellipse(60 + Math.cos(a * TAU / 8) * 28, 52 + Math.sin(a * TAU / 8) * 28, 9, 5, a * TAU / 8, 0, TAU); k.fill(); } }
    else { k.beginPath(); k.ellipse(60, 58, 21, 17, 0, 0, TAU); k.moveTo(42, 50); k.lineTo(44, 24); k.lineTo(58, 42); k.moveTo(78, 50); k.lineTo(76, 24); k.lineTo(62, 42); k.fill(); k.globalCompositeOperation = 'source-over'; k.fillStyle = col; for (const sx of [-8, 8]) { k.beginPath(); k.arc(60 + sx, 55, 4, 0, TAU); k.fill(); } k.fillRect(56, 63, 8, 4); k.globalCompositeOperation = 'destination-out'; k.fillStyle = '#000'; }   // carita de gato
    for (let j = 0; j < 7; j++) { k.beginPath(); k.arc(15 + j * 15, 88, 4, 0, TAU); k.fill(); k.beginPath(); k.arc(15 + j * 15, 22, 3, 0, TAU); if (i % 2) k.fill(); } }));
  const clothes = kind === 'paper' ? [] : clothesTex();
  const lines = kind === 'paper' ? [{x0: -300, x1: 1000, y: GROUND - 1560, dy: 70, s: 150}, {x0: 1000, x1: 2500, y: GROUND - 1490, dy: -90, s: 180}, {x0: 2500, x1: 4100, y: GROUND - 1580, dy: 90, s: 160}]
    : [{x0: 330, x1: 1640, y: GROUND - 640, dy: 24, s: 60}];
  for (const L of lines) { L.b = L.v = 0;
    if (kind === 'paper') { const n = Math.round((L.x1 - L.x0) / 122); for (let i = 0; i < n; i++) { const s = new Sprite(flags[(i + lines.indexOf(L)) % 6]); s.anchor.set(0.5, 0.02); s.alpha = 0.92; c.addChild(s); items.push({s, L, u: (i + 0.5) / n, a: 0, v: 0, k: 14, ph: i * 0.55, br: 0.13}); } }
    else { let x = L.x0 + 110, j = Math.floor(r() * 5); while (x < L.x1 - 130) { const T = clothes[j++ % clothes.length], s = new Sprite(T), sc = 0.92; s.anchor.set(0.5, 0.02); s.scale.set(sc); s.tint = 0xE2C4D4; c.addChild(s); items.push({s, L, u: (x + T.width * sc / 2 - L.x0) / (L.x1 - L.x0), a: 0, v: 0, k: 9, ph: x * 0.004, br: 0.07, sc}); x += T.width * sc + 26 + r() * 40; }
      for (const px of [L.x0, L.x1]) { const p = new Graphics().roundRect(px - 9, L.y + (px === L.x1 ? L.dy : 0) - 26, 18, 700, 6).fill(0x7A4A62).stroke({color: 0x40264E, width: 4}); c.addChildAt(p, 0); } } }
  c.update = (dt, flow) => { t += dt; g.clear(); dt = Math.min(dt, 0.05);
    for (const L of lines) { L.v += (-L.b * 38 - L.v * 2.2) * dt; L.b += L.v * dt; g.moveTo(L.x0, L.y); for (let i = 1; i <= 16; i++) { const p = sag(L, i / 16), w = 4 * (i / 16) * (1 - i / 16); g.lineTo(p.x, p.y + L.b * w); } g.stroke({color: kind === 'paper' ? 0x6A3A6A : 0xEAD0C8, width: 4, alpha: 0.85}); }
    const gust = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.83 + 1);   // ráfagas de brisa
    for (const o of items) { const p = sag(o.L, o.u), w = flow?.(p.x, p.y + 60, kind === 'paper' ? 0.45 : 0.6), F = w ? w.F : 0, drive = Math.sin(t * 2.1 - o.ph) * o.br * (0.6 + gust) + (F > 0.02 ? (w.uy < -0.5 ? (w.l > 0 ? -1 : 1) * 1.7 : -Math.sign(w.ux) * 1.2) * F + Math.sin(t * 16 + o.ph * 5) * 0.35 * F : 0); o.v += ((drive - o.a) * (o.k + 30 * F) - o.v * (1.6 + 4 * F)) * dt; o.a += o.v * dt; o.s.position.set(p.x, p.y + o.L.b * 4 * o.u * (1 - o.u)); o.s.rotation = o.a; o.s.scale.y = (o.sc || 1) * (1 - Math.min(0.25, Math.abs(o.a) * 0.3)); o.s.skew.x = o.v * 0.03; } };
  c.jolt = (k, x) => { for (const o of items) { const dx = o.s.x - (x ?? o.s.x), q = k * Math.max(0.25, 1 - Math.abs(dx) / 1800); o.v += (Math.sign(dx) || 1) * -q * 5 * (0.7 + Math.random() * 0.6); } for (const L of lines) L.v += k * 260; };
  c.items = items; return c;
}
// Pretil del fondo: tabique con celosía y macetas (los gorriones se paran encima: riel a GROUND-302). Parallax 0.6
function parapetLayer() {
  const {x0, x1} = BOUNDS, ty = GROUND - 470, w = x1 - x0, h = GROUND - ty + 20, top = GROUND - 302;
  return bake(x0, ty, w, h, 0.65, k => { const r = rng(737); ART.brickw(k, x0 - 10, top, w + 20, 330, {seed: 5});
    k.save(); k.globalAlpha = 1; for (let x = x0 + 260; x < x1; x += 760) { // celosía de barro
      rr(k, x, top + 62, 300, 150, 4); k.fillStyle = '#4A2A58'; k.fill(); k.fillStyle = lin(k, 0, top + 62, 0, top + 212, [[0, '#F0A068'], [1, '#B0604A']]);
      for (let a = 0; a < 6; a++) for (let b = 0; b < 3; b++) { const cx = x + 25 + a * 50, cy = top + 87 + b * 50; k.beginPath(); k.rect(cx - 25, cy - 25, 50, 50); k.moveTo(cx + 15, cy); k.arc(cx, cy, 15, 0, TAU, true); k.fill('evenodd'); k.strokeStyle = 'rgba(80,30,60,0.45)'; k.lineWidth = 2; k.strokeRect(cx - 25, cy - 25, 50, 50); } }
    // macetas en el pretil: nopalitos, geranios, bote de pintura
    for (let x = x0 + 120; x < x1; x += 330 + r() * 260) { const t = r(), by = top + 2; k.lineWidth = 4; k.strokeStyle = '#3A2028';
      if (t < 0.4) { for (const [dx, dy, a, R] of [[0, -92, 0, 30], [-24, -126, -0.5, 22], [26, -132, 0.45, 24]]) { k.save(); k.translate(x + dx, by + dy); k.rotate(a); k.beginPath(); k.ellipse(0, 0, R * 0.72, R * 1.15, 0, 0, TAU); k.fillStyle = lin(k, -R, -R, R, R, [[0, '#7FBF6A'], [1, '#3E7A50']]); k.fill(); k.stroke(); k.fillStyle = 'rgba(255,250,210,0.85)'; for (let q = 0; q < 7; q++) { k.beginPath(); k.arc((r() - 0.5) * R, (r() - 0.5) * R * 1.6, 2, 0, TAU); k.fill(); } k.restore(); } k.fillStyle = '#FF5A7A'; k.beginPath(); k.arc(x + 36, by - 160, 9, 0, TAU); k.fill(); k.stroke(); }
      else for (let q = 0; q < 12; q++) { k.fillStyle = q < 6 ? '#4E8A50' : ['#FF5A7A', '#FF8A5A', '#FFFFFF'][q % 3]; k.beginPath(); k.arc(x + (r() - 0.5) * 78, by - 74 - r() * 46, q < 6 ? 19 : 9, 0, TAU); k.fill(); }
      k.beginPath(); k.moveTo(x - 36, by - 62); k.lineTo(x + 36, by - 62); k.lineTo(x + 27, by); k.lineTo(x - 27, by); k.closePath(); k.fillStyle = lin(k, x - 36, 0, x + 36, 0, [[0, '#E88A5A'], [1, '#9A4A38']]); k.fill(); k.stroke(); rr(k, x - 41, by - 72, 82, 17, 4); k.fillStyle = '#D9744A'; k.fill(); k.stroke(); }
    k.restore(); k.globalCompositeOperation = 'source-atop'; k.fillStyle = 'rgba(105,58,128,0.48)'; k.fillRect(x0, ty, w, h); k.fillStyle = lin(k, 0, GROUND - 130, 0, GROUND, [[0, 'rgba(40,15,60,0)'], [1, 'rgba(40,15,60,0.45)']]); k.fillRect(x0, GROUND - 130, w, 140);
  });
}
// Piso: impermeabilizante rojo con franjas, parches y charquitos de luz; abajo la cornisa y la fachada con ventanas encendidas. Parallax 1
function slabLayer() {
  const {x0, x1, y1} = BOUNDS, top = GROUND, w = x1 - x0, h = y1 - top + 20;
  return bake(x0, top - 12, w, h + 12, 0.8, k => { const r = rng(848);
    k.fillStyle = lin(k, 0, top - 12, 0, top + 96, [[0, '#E8745A'], [0.25, '#CF5444'], [1, '#93323A']]); k.fillRect(x0, top - 12, w, 110);
    for (let x = x0; x < x1; x += 210 + r() * 40) { k.fillStyle = 'rgba(90,20,40,0.28)'; k.fillRect(x, top - 10, 5, 104); k.fillStyle = 'rgba(255,190,150,0.25)'; k.fillRect(x + 5, top - 10, 3, 104); }
    for (let i = 0; i < 26; i++) { k.fillStyle = r() > 0.5 ? 'rgba(255,170,130,0.16)' : 'rgba(90,20,45,0.18)'; k.beginPath(); k.ellipse(x0 + r() * w, top + 20 + r() * 60, 60 + r() * 130, 9 + r() * 14, 0, 0, TAU); k.fill(); }
    k.fillStyle = 'rgba(255,232,190,0.85)'; k.fillRect(x0, top - 12, w, 6);
    // cornisa
    k.fillStyle = lin(k, 0, top + 92, 0, top + 150, [[0, '#FFE0C0'], [0.4, '#E0A8A0'], [1, '#8E5C80']]); k.fillRect(x0, top + 92, w, 58); k.fillStyle = 'rgba(50,20,60,0.55)'; k.fillRect(x0, top + 90, w, 4); k.fillRect(x0, top + 118, w, 3);
    k.fillStyle = lin(k, 0, top + 150, 0, y1 + 20, [[0, '#5E3A78'], [0.12, '#7E4A88'], [1, '#432C64']]); k.fillRect(x0, top + 150, w, h);
    for (let x = x0 + 30; x < x1; x += 90) { rr(k, x, top + 150, 34, 26, 4); k.fillStyle = '#C08898'; k.fill(); }   // dentículos
    for (let x = x0 + 170, i = 0; x < x1; x += 520, i++) { const wy = top + 232, on = i % 3 !== 1; if (on) { k.fillStyle = rad(k, x + 110, wy + 120, 40, 330, [[0, 'rgba(255,200,110,0.4)'], [1, 'rgba(255,200,110,0)']]); k.fillRect(x - 230, wy - 80, 680, 520); }
      rr(k, x - 16, wy - 16, 252, 330, 16); k.fillStyle = '#C48A98'; k.fill(); k.lineWidth = 5; k.strokeStyle = '#32204A'; k.stroke(); k.fillStyle = on ? lin(k, 0, wy, 0, wy + 300, [[0, '#FFEFB0'], [1, '#FFA850']]) : lin(k, 0, wy, 0, wy + 300, [[0, '#33285A'], [1, '#5A3E78']]); rr(k, x, wy, 220, 300, 8); k.fill(); k.stroke();
      if (on) { k.fillStyle = 'rgba(200,70,90,0.55)'; for (const s of [0, 1]) { k.beginPath(); k.moveTo(x + s * 220, wy); k.lineTo(x + (s ? 130 : 90), wy); k.quadraticCurveTo(x + (s ? 170 : 50), wy + 160, x + (s ? 196 : 24), wy + 300); k.lineTo(x + s * 220, wy + 300); k.fill(); } }
      k.lineWidth = 6; for (let b = 1; b < 6; b++) { k.beginPath(); k.moveTo(x + b * 36.6, wy); k.lineTo(x + b * 36.6, wy + 300); k.stroke(); } k.beginPath(); k.moveTo(x, wy + 90); k.lineTo(x + 220, wy + 90); k.stroke(); }
  });
}
// Primer plano desenfocado: nopal en maceta (izq) y antena con alambre (der)
function roofFg(side) {
  const S = 700, s = new Sprite(cv(S, S, k => { k.filter = 'blur(11px)';
    if (side < 0) { const pad = (x, y, R, a, col) => { k.save(); k.translate(x, y); k.rotate(a); k.beginPath(); k.ellipse(0, 0, R * 0.62, R, 0, 0, TAU); k.fillStyle = col; k.fill(); k.restore(); };
      pad(110, S - 210, 140, 0.05, '#1E3A3A'); pad(20, S - 380, 104, -0.45, '#24484A'); pad(200, S - 390, 110, 0.5, '#1A3436'); pad(110, S - 480, 84, 0.1, '#2A5452'); k.fillStyle = '#C8406A'; for (const [x, y] of [[250, S - 484], [105, S - 566]]) { k.beginPath(); k.arc(x, y, 20, 0, TAU); k.fill(); } k.fillStyle = '#4A2036'; k.fillRect(0, S - 110, 250, 130); }
    else { k.strokeStyle = '#2A1840'; k.lineWidth = 20; k.beginPath(); k.moveTo(130, S + 20); k.lineTo(130, S - 480); k.stroke(); k.lineWidth = 12; for (let i = 0; i < 5; i++) { k.beginPath(); k.moveTo(130 - 130 + i * 16, S - 450 + i * 52); k.lineTo(130 + 130 - i * 16, S - 474 + i * 52); k.stroke(); } } }));
  s.anchor.set(side < 0 ? 0 : 1, 1); if (side > 0) s.scale.x = -1; return s;
}

export function buildRoof(birdLayer) {
  const fire = fireLayer(), city = cityLayer(), paper = hangLayer('paper'), cloth = hangLayer('cloth'), birds = birdLayer(), anim = [fire, city, paper, cloth, birds];
  const layers = [{node: duskLayer(), f: 0.12}, {node: fire, f: 0.12}, {node: city, f: 0.28}, {node: houseLayer(), f: 0.45}, {node: paper, f: 0.45}, {node: cloth, f: 0.6}, {node: parapetLayer(), f: 0.6}, {node: birds, f: 0.6}, {node: slabLayer(), f: 1}];
  const fg = new Container(), fl = roofFg(-1), fr = roofFg(1); fg.addChild(fl, fr);
  return {layers, fg, fl, fr, update: (dt, flow) => anim.forEach(a => a.update(dt, flow)), jolt: (k, x) => anim.forEach(a => a.jolt?.(k, x)), birds, fire, cloth, paper};
}
