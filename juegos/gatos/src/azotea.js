// ================= LA AZOTEA: máquinas propias del mundo 4 =================
// VIENTO (los ventiladores de AB2): turbinas de techo que soplan hacia arriba y aparatos de aire lavado que soplan de lado.
//   nivel: {"t": "shelf", "static": true, "x", "w", "h", "y", "wind": {"a": -1.5708, "len": 800, "v": 1500}}  (a = hacia dónde sopla)
// LA JEFA EN GLOBO (jefe de 4-8): globo de sábanas remendadas que patrulla en el aire con la Rata Jefa en su canasta.
//   nivel: {"t": "robot", "skin": "blimp", "fly": true, "x", "w", "h", "y", "patrol": [x0, x1], "life"} + ratón {"k": "boss", "ride": true}
import {Container, Graphics, Sprite, Texture} from '../vendor/pixi.min.mjs';
import ART from './art.js';
import {GROUND, GRAVITY, CAT_R, V_UNIT} from './config.js';
const {Bodies, Body, Composite, Sleeping} = Matter;
const {lin, rad, TAU} = ART;
const cv = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return Texture.from(c); };
const INK = 0x14151F;

let T = null;
function texs() {
  if (T) return T; T = {};
  // columna de aire: velo que nace en la boca y se desvanece a lo largo (x) y hacia las orillas (y)
  T.col = cv(256, 96, k => { k.fillStyle = lin(k, 0, 0, 256, 0, [[0, 'rgba(255,255,255,0.75)'], [0.35, 'rgba(255,255,255,0.38)'], [1, 'rgba(255,255,255,0)']]); k.fillRect(0, 0, 256, 96);
    k.globalCompositeOperation = 'destination-in'; k.fillStyle = lin(k, 0, 0, 0, 96, [[0, 'rgba(0,0,0,0)'], [0.14, 'rgba(0,0,0,0.95)'], [0.3, 'rgba(0,0,0,0.55)'], [0.5, 'rgba(0,0,0,0.7)'], [0.7, 'rgba(0,0,0,0.55)'], [0.86, 'rgba(0,0,0,0.95)'], [1, 'rgba(0,0,0,0)']]); k.fillRect(0, 0, 256, 96); });
  // jirón de viento: raya ahusada con remolino en la punta (se lee como viento de caricatura)
  T.gust = [0, 1].map(j => cv(220, 64, k => { k.lineCap = 'round'; const w = (p, lw, al) => { k.lineWidth = lw; k.strokeStyle = `rgba(255,255,255,${al})`; k.beginPath(); p(); k.stroke(); };
    const P = j ? () => { k.moveTo(8, 34); k.quadraticCurveTo(110, 20, 208, 32); } : () => { k.moveTo(8, 42); k.quadraticCurveTo(90, 48, 160, 38); k.bezierCurveTo(206, 30, 206, 4, 182, 8); k.bezierCurveTo(164, 12, 170, 30, 184, 24); };
    w(P, 17, 0.25); w(P, 9, 1); }));
  // lo que el viento se lleva: papel picado, hojita y pluma de gorrión
  T.scrap = [...['#FF4F8E', '#FFD23F', '#2BC4B0', '#8A5BE8', '#FF8A3A'].map(c => cv(44, 40, k => { k.fillStyle = c; k.beginPath(); k.moveTo(4, 4); k.lineTo(40, 4); k.lineTo(40, 28); for (let i = 0; i < 4; i++) { k.lineTo(35.5 - i * 9, 37); k.lineTo(31 - i * 9, 28); } k.closePath(); k.fill();
    k.globalCompositeOperation = 'destination-out'; k.beginPath(); k.arc(22, 16, 5, 0, TAU); k.fill(); for (const x of [10, 34]) { k.beginPath(); k.arc(x, 16, 2.5, 0, TAU); k.fill(); } })),
    cv(40, 26, k => { k.fillStyle = '#7DB04A'; k.strokeStyle = '#3A5A1E'; k.lineWidth = 2.5; k.beginPath(); k.moveTo(3, 13); k.quadraticCurveTo(18, -2, 37, 13); k.quadraticCurveTo(18, 28, 3, 13); k.fill(); k.stroke(); k.beginPath(); k.moveTo(5, 13); k.lineTo(32, 13); k.stroke(); })];
  return T;
}

// ---------- VIENTO ----------
export function createWind(D) {
  const {engine, actors, roomSp, shelves, fx, SFX, cam} = D, winds = []; let time = 0, gustN = 0;
  function make(b, cy) {
    const W0 = b.wind, a = W0.a ?? -Math.PI / 2, up = Math.abs(a + Math.PI / 2) < 0.6, ux = Math.cos(a), uy = Math.sin(a), w = b.w, h = b.h, t = texs();
    const body = Bodies.rectangle(b.x, cy, w, h, {isStatic: true, friction: 0.5, label: 'shelf', chamfer: {radius: up ? [h * 0.42, h * 0.42, 4, 4] : 10}}); Composite.add(engine.world, body); shelves.push(body);
    const bore = W0.w ?? (up ? w * 1.65 : h * 1.35);   // ancho de la columna
    const W = {body, x: b.x + ux * (up ? 0 : w / 2), y: cy + uy * (up ? h * 0.45 : 0), ux, uy, len: W0.len ?? 800, v: W0.v ?? 1500, bore, up, spin: 0, om: 1, aimK: 0, k: 1, frz: null, kick: 0, t: Math.random() * 9};
    body.wind = W; winds.push(W);
    // aire (detrás de las piezas)
    const air = new Container(); air.position.set(W.x, W.y); air.rotation = a; actors.addChildAt(air, 0); roomSp.push(air);
    const col = new Sprite(t.col); col.anchor.set(0, 0.5); col.width = W.len; col.height = bore * 1.15; col.alpha = 0.34; air.addChild(col);
    const n = Math.round(8 + W.len / 75); W.gusts = Array.from({length: n}, (_, i) => { const s = new Sprite(t.gust[i % 4 ? 1 : 0]); s.anchor.set(0.5); air.addChild(s); return {s, u: (i + 0.5) / n, y: ((i * 0.618) % 1 - 0.5) * 0.8, v: 0.75 + (i * 0.37 % 1) * 0.5}; });
    W.scraps = Array.from({length: Math.round(3 + W.len / 260)}, (_, i) => { const s = new Sprite(t.scrap[(i * 2 + winds.length) % t.scrap.length]); s.anchor.set(0.5); air.addChild(s); return {s, u: i * 0.31 % 1, ph: i * 2.1, v: 0.45 + (i * 0.43 % 1) * 0.25}; });
    W.air = air; W.col = col;
    // aparato (encima del aire)
    const sp = new Container(); sp.position.set(b.x, cy); actors.addChild(sp); roomSp.push(sp); W.sp = sp;
    const g = new Graphics(); sp.addChild(g); W.live = new Graphics();
    if (up) {   // EXTRACTOR EÓLICO: la "cebolla" plateada de lámina que gira en las azoteas
      const nk = w * 0.3, y1 = h / 2, y0 = h * 0.12;
      g.poly([-nk, y0, nk, y0, w * 0.5, y1, -w * 0.5, y1]).fill(0x8C93A4).stroke({color: INK, width: 5}).poly([-nk * 0.8, y0 + 4, -nk * 0.35, y0 + 4, -w * 0.24, y1 - 5, -w * 0.4, y1 - 5]).fill({color: 0xE6EBF5, alpha: 0.6});
      for (const x of [-0.38, 0, 0.38]) g.circle(x * w, y1 - 11, 4).fill(0x4A4F5E);
      W.R = Math.min(w * 0.46, h * 0.5); W.cyo = -h * 0.08; sp.addChild(W.live);
    } else {   // AIRE LAVADO (cooler): caja de lámina beige con persianas y boca con aspas del lado que sopla
      const s = Math.sign(ux) || 1;
      g.roundRect(-w / 2, -h / 2, w, h, 12).fill(0xD9C9A4).stroke({color: INK, width: 5}).roundRect(-w / 2 + 6, -h / 2 + 6, w - 12, 12, 5).fill({color: 0xFFFFFF, alpha: 0.5}).rect(-w / 2 + 4, h / 2 - 16, w - 8, 12).fill({color: 0x7A6238, alpha: 0.35});
      const px = -s * w * 0.2, pw = w * 0.4; g.roundRect(px - pw / 2, -h * 0.32, pw, h * 0.62, 6).fill(0xA8946A).stroke({color: INK, width: 3.5});
      for (let i = 0; i < 5; i++) g.rect(px - pw / 2 + 5, -h * 0.27 + i * h * 0.115, pw - 10, h * 0.055).fill(0x6B5A3A).rect(px - pw / 2 + 5, -h * 0.27 + i * h * 0.115, pw - 10, 3).fill({color: 0xFFF2CC, alpha: 0.6});
      g.ellipse(-s * w * 0.36, h * 0.42, 14, 5).fill({color: 0x8A4A2A, alpha: 0.5});   // óxido
      const mx = s * w * 0.5; g.poly([mx - s * 10, -h * 0.4, mx + s * 24, -h * 0.5, mx + s * 24, h * 0.5, mx - s * 10, h * 0.4]).fill(0x8C93A4).stroke({color: INK, width: 5});
      W.R = h * 0.33; W.cxo = s * w * 0.27; W.s = s; g.circle(W.cxo, 0, W.R + 6).fill(0x2A2C38).stroke({color: INK, width: 5}); sp.addChild(W.live);
      W.x += ux * 24;
    }
    const ice = new Graphics(); ice.visible = false; sp.addChild(ice); W.ice = ice;
    drawLive(W);
  }
  // parte que gira: gajos de la cebolla (se dibujan según su ángulo: los del frente anchos, los de la orilla delgados) / aspas del cooler
  function drawLive(W) {
    const g = W.live.clear(), R = W.R;
    if (W.up) { const cy = W.cyo, H = R * 0.92; g.ellipse(0, cy, R, H).fill(0x3A3F50).stroke({color: INK, width: 5});
      const N = 14; for (let i = 0; i < N; i++) { const p = (i / N + W.spin % (1 / N)) * Math.PI - Math.PI / 2, q = p + Math.PI / N * 0.62, x0 = Math.sin(p) * R, x1 = Math.sin(q) * R; if (q > Math.PI / 2) continue;
        const l = 0.5 + 0.5 * Math.cos(p + 0.6), c = Math.round(130 + 115 * l), pt = [];
        for (let k = -6; k <= 6; k++) { const v = k / 6 * 1.3; pt.push(x0 * Math.cos(v), cy + Math.sin(v) * H); } for (let k = 6; k >= -6; k--) { const v = k / 6 * 1.3; pt.push(x1 * Math.cos(v), cy + Math.sin(v) * H); }
        g.poly(pt).fill((c << 16) | (Math.min(255, c + 4) << 8) | Math.min(255, c + 14)); }
      g.ellipse(-R * 0.35, cy - H * 0.35, R * 0.16, H * 0.24).fill({color: 0xFFFFFF, alpha: 0.75}).ellipse(R * 0.62, cy + H * 0.1, R * 0.14, H * 0.5).fill({color: 0xFF9A6A, alpha: 0.28});   // brillo + reflejo del atardecer
      g.roundRect(-R * 0.34, cy - H - 7, R * 0.68, 13, 6).fill(0xC4CAD8).stroke({color: INK, width: 4}).roundRect(-R * 0.72, cy + H * 0.8, R * 1.44, 12, 5).fill(0x9AA1B2).stroke({color: INK, width: 4});
      g.ellipse(0, cy, R, H).stroke({color: INK, width: 4.5});
    } else { const cx = W.cxo; for (let i = 0; i < 4; i++) { const a = W.spin * 2 + i * TAU / 4; g.poly([cx, 0, cx + Math.cos(a - 0.38) * R, Math.sin(a - 0.38) * R, cx + Math.cos(a + 0.12) * R, Math.sin(a + 0.12) * R]).fill(0xB9C2D2).stroke({color: 0x4A5060, width: 2}); }
      g.circle(cx, 0, R * 0.22).fill(0xE8A23A).stroke({color: INK, width: 3}); for (const k of [0.45, 0.75, 1.05]) g.circle(cx, 0, R * k).stroke({color: 0xE6EBF5, width: 2.5, alpha: 0.8});
      g.moveTo(cx - R, 0).lineTo(cx + R, 0).moveTo(cx, -R).lineTo(cx, R).stroke({color: 0xE6EBF5, width: 2.5, alpha: 0.8}); }
  }
  // coordenadas de un punto en la columna: s = distancia a la boca (0..len), l = desvío lateral (−1..1); null = fuera
  function local(W, x, y, pad = 0) { const dx = x - W.x, dy = y - W.y, s = dx * W.ux + dy * W.uy, l = -dx * W.uy + dy * W.ux, half = W.bore / 2 + pad; return s < -20 || s > W.len || Math.abs(l) > half ? null : {s, l: l / half}; }
  // qué tanto sopla en (x, y) para lo que solo se mece (ropa, papel picado): llega un poco más lejos que el empuje. F 0..1
  function flow(x, y) { let B = {F: 0}; for (const W of winds) { const dx = x - W.x, dy = y - W.y, s = dx * W.ux + dy * W.uy, l = (-dx * W.uy + dy * W.ux) / (W.bore * 0.75), F = W.k * Math.min(1.2, W.v / 1500) * (1 + 0.4 * W.kick + 0.3 * W.aimK) * Math.max(0, Math.min(1, 1.55 - 1.1 * s / W.len)) * Math.max(0, Math.min(1, 1.6 - Math.abs(l))); if (s > -20 && F > B.F) B = {F: Math.min(1.3, F), ux: W.ux, uy: W.uy, l: W.up ? dx : l}; } return B; }
  // aceleración (u/s²) que da el viento a algo en (x, y) que va a (vx, vy) u/s: lo jala hacia la velocidad del aire y nunca lo frena de más
  function acc(x, y, vx, vy, pad = CAT_R * 0.5) { let ax = 0, ay = 0;
    for (const W of winds) { if (W.k < 0.05) continue; const q = local(W, x, y, pad); if (!q) continue;
      const pr = W.v * W.k * (1 - Math.pow(Math.max(0, q.s) / W.len, 1.6)), va = vx * W.ux + vy * W.uy, A = Math.max(0, Math.min(3600, 2.6 * (pr - va))) * (1 - 0.35 * q.l * q.l);
      ax += A * W.ux; ay += A * W.uy; if (W.up) ax += q.l * 130; }   // en la orilla la columna escupe hacia afuera: nadie se queda flotando para siempre
    return [ax, ay]; }
  // cada subpaso: empuja al gato y a lo suelto que esté despierto. Lo que lleva mucho rato en el aire se "cansa" (el turno debe terminar)
  function step() {
    if (!winds.length) return; const f = D.flying(), K = 1e-6;
    const push = (b, k) => { const v = b.velocity, [ax, ay] = acc(b.position.x, b.position.y, v.x / V_UNIT * 1000, v.y / V_UNIT * 1000, (b.bounds.max.x - b.bounds.min.x) * 0.25);
      if (!ax && !ay) return false; b.windT = (b.windT || 0) + 1 / 120; const q = k * Math.max(0, Math.min(1, 1 - (b.windT - 1.6) / 0.8)); b.force.x += b.mass * ax * K * q; b.force.y += b.mass * ay * K * q; return true; };
    if (f && !f.exploded && !f.fade && !f.gulp && !f.loop) { const inn = push(f.body, f.dive ? 0.2 : f.inflate ? 1.5 : 1);
      if (inn && !f.inWind) { gustN++; const W = winds.find(o => local(o, f.body.position.x, f.body.position.y, CAT_R)); if (W) { W.kick = 1; const p = f.body.position; SFX.gust(1);
        for (let i = 0; i < 9; i++) fx.debris(texs().gust[1], p.x + (Math.random() - 0.5) * 120, p.y + (Math.random() - 0.5) * 120, W.ux * (700 + Math.random() * 500), W.uy * (700 + Math.random() * 500), {size: 0.5 + Math.random() * 0.4, vr: 0, rot: Math.atan2(W.uy, W.ux), life: 0.4, g: 0, drag: 1.5});
        for (let i = 0; i < 4; i++) fx.debris(texs().scrap[i], p.x + (Math.random() - 0.5) * 90, p.y + (Math.random() - 0.5) * 90, W.ux * 500 + (Math.random() - 0.5) * 400, W.uy * 500 + (Math.random() - 0.5) * 300, {size: 0.8, vr: 10, life: 1.3, g: 500, drag: 0.8}); } }
      f.inWind = inn; }
    for (const d of D.dyn) if (!d.dead && !d.body.isSleeping && !d.ride && !d.patrol) push(d.body, d.mat === 'mouse' ? 0.55 : 0.45);
  }
  function anim(dt) {
    time += dt; let vol = 0;
    for (const W of winds) {
      const Z = W.frz; W.k += ((Z ? 0 : 1) - W.k) * Math.min(1, dt * (Z ? 5 : 1.6)); W.kick = Math.max(0, W.kick - dt * 1.6);
      W.aimK = Math.max(0, Math.min(1, W.aimK + (D.aimed() === W ? dt * 4 : -dt * 1.8)));
      const rush = 1 + W.aimK * 0.9 + W.kick * 1.1; W.t += dt * rush * W.k; W.spin += dt * 1.5 * rush * W.k; if (dt > 0 && W.k > 0.02) drawLive(W);
      W.sp.rotation = Math.sin(time * 47) * 0.006 * W.k * rush; W.sp.scale.set(1 + W.kick * 0.05, 1 - W.kick * 0.05);
      W.col.alpha = W.k * (0.6 + 0.05 * Math.sin(time * 5) + 0.14 * W.aimK + 0.22 * W.kick);
      const zf = Math.max(1, Math.min(2, 0.9 / cam.zoom));   // vista alejada: rayas un poco más gruesas
      for (const q of W.gusts) { const u = (q.u + W.t * W.v / W.len * 0.42 * q.v) % 1, x = u * W.len; q.s.position.set(x, (q.y + Math.sin(u * 7 + q.u * 20) * 0.05) * W.bore); q.s.alpha = Math.sin(Math.PI * Math.min(1, u * 1.04)) * 0.85 * W.k; q.s.scale.set((0.7 + 0.6 * q.v) * (1 + 0.3 * (rush - 1)), 0.55 * zf * (q.y > 0 ? 1 : -1)); }
      for (const q of W.scraps) { const u = (q.u + W.t * W.v / W.len * 0.42 * q.v) % 1, e = Math.pow(u, 0.8); q.s.position.set(e * W.len * 1.05, Math.sin(u * 11 + q.ph) * W.bore * (0.14 + 0.3 * u)); q.s.rotation = u * 14 + q.ph; q.s.scale.set(0.85 * zf * Math.cos(u * 19 + q.ph), 0.85 * zf); q.s.alpha = Math.min(1, u * 8, (1 - u) * 4) * W.k; }
      if (Z) { Z.t += dt; W.ice.alpha = Math.min(1, Z.t / 0.25); }
      vol = Math.max(vol, W.k * (0.5 + 0.5 * W.aimK + 0.6 * W.kick) * Math.max(0, 1 - Math.max(0, Math.abs(W.x - cam.x) * cam.zoom / 900 - 0.6)));
    }
    SFX.wind(D.quiet() ? 0 : vol);
  }
  function freeze(W) {
    if (W.frz) return; W.frz = {t: 0}; const g = W.ice.clear(), R = W.R + 14, cx = W.cxo || 0, cy = W.cyo || 0; W.ice.visible = true; W.ice.alpha = 0;
    const p = []; for (let i = 0; i < 18; i++) { const a = i / 18 * TAU, r = R * (0.95 + 0.1 * Math.sin(i * 2.7)); p.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    g.poly(p).fill({color: 0xCDEEFF, alpha: 0.6}).stroke({color: 0xF4FCFF, width: 5}); g.ellipse(cx - R * 0.35, cy - R * 0.4, R * 0.2, R * 0.12).fill({color: 0xFFFFFF, alpha: 0.9});
    for (let i = -2; i <= 2; i++) { const x = cx + i * R * 0.36, y = cy + Math.sqrt(Math.max(0, R * R - (x - cx) ** 2)) - 4; g.poly([x - 7, y, x + 7, y, x, y + 24 + (i & 1) * 10]).fill(0xE8F8FF).stroke({color: 0x5FA8D8, width: 2}); }
    fx.burst('snow', W.body.position.x, W.body.position.y - 30, 8, 200, {up: 90, g: 120, drag: 2, life: 0.9, size: 0.8}); SFX.freeze(0.85);
  }
  function thaw(W) { if (!W.frz) return; W.frz = null; W.ice.visible = false; W.kick = 1; const p = W.body.position; fx.burst('ice', p.x, p.y - 20, 10, 520, {up: 240, size: 0.7, life: 0.9}); fx.ring(p.x, p.y - 20, 150, 0xE6F8FF, 0.3); SFX.iceBreak(); }
  Matter.Events.on(engine, 'collisionStart', ev => { for (const pr of ev.pairs) { const W = pr.bodyA.wind || pr.bodyB.wind; if (!W) continue; const o = pr.bodyA.wind ? pr.bodyB : pr.bodyA, s = Math.hypot(o.velocity.x, o.velocity.y);
    if (s > 4) { W.kick = Math.max(W.kick, Math.min(1, s / 16)); SFX.clank(0.3 + Math.min(0.5, s / 30)); if (W.frz && s > 7) thaw(W); } } });
  return {winds, make, step, anim, acc, local, flow, clear: () => { winds.length = 0; }, freezeTo: fr => { for (const W of winds) if (!W.frz && W.body.position.x < fr) freeze(W); }, blast: (x, y, R) => { for (const W of winds) if (W.frz && Math.hypot(W.body.position.x - x, W.body.position.y - y) < R + 60) thaw(W); }, get n() { return gustN; }};
}

// ---------- LA JEFA EN GLOBO ----------
// tela del globo: gajos de sábanas distintas (rayas, cuadros, bolitas) cosidos, escudo de ratón coronado, parches y rasgaduras por daño 0..3
export function blimpArt(k, x, y, w, h, {damage = 0} = {}) {
  const r = w / 2, cx = x + r, cy = y + r, lobe = () => { k.beginPath(); k.arc(cx, cy, r - 3, Math.PI * 0.82, Math.PI * 2.18); k.quadraticCurveTo(cx + r * 0.56, cy + r * 0.9, cx + r * 0.2, cy + r * 1.12); k.lineTo(cx - r * 0.2, cy + r * 1.12); k.quadraticCurveTo(cx - r * 0.56, cy + r * 0.9, cx + Math.cos(Math.PI * 0.82) * (r - 3), cy + Math.sin(Math.PI * 0.82) * (r - 3)); k.closePath(); };
  k.save(); lobe(); k.fillStyle = '#F2E4D0'; k.fill(); k.save(); lobe(); k.clip();
  const N = 7, COL = [['#D8405E', 'stripe', '#F6C9C4'], ['#F4E7CF', 'dot', '#E08A3C'], ['#2E9C98', 'check', '#8ED8CE'], ['#F7B93E', 'plain', '#FFE08A'], ['#7A4FC0', 'dot', '#D9C2F6'], ['#F4E7CF', 'check', '#D8405E'], ['#3F6FC4', 'stripe', '#BBD3F7']];
  const edge = (u, v) => [cx + Math.sin(u) * r * Math.cos(v * 0.98), v < 1.1 ? cy + Math.sin(v) * r * 1.16 : cy + r * 1.12];
  for (let i = 0; i < N; i++) { const a = -Math.PI / 2 + i * Math.PI / N, b = a + Math.PI / N, [c, pat, c2] = COL[i], path = () => { k.beginPath(); for (let j = -12; j <= 12; j++) k.lineTo(...edge(a, j / 12 * 1.5)); for (let j = 12; j >= -12; j--) k.lineTo(...edge(b, j / 12 * 1.5)); k.closePath(); };
    k.save(); path(); k.fillStyle = c; k.fill(); k.clip(); k.fillStyle = c2; k.strokeStyle = c2;
    const xl = cx + Math.sin(a) * r, gw = (Math.sin(b) - Math.sin(a)) * r;
    if (pat === 'stripe') for (let q = 0; q < 14; q += 2) k.fillRect(x, y + q * w * 0.09, w, w * 0.045); else if (pat === 'dot') { for (let q = 0; q < 12; q++) for (const s of [0.27, 0.73]) { k.beginPath(); k.ellipse(xl + gw * s, y + (q + (s > 0.5 ? 0.5 : 0)) * w * 0.105, gw * 0.13, w * 0.025, 0, 0, TAU); k.fill(); } }
    else if (pat === 'check') { k.globalAlpha = 0.55; for (let q = 0; q < 13; q += 2) k.fillRect(x, y + q * w * 0.09, w, w * 0.06); for (const s of [0.15, 0.6]) k.fillRect(xl + gw * s, y, gw * 0.24, h * 1.2); k.globalAlpha = 1; }
    k.restore(); path(); k.lineWidth = 3; k.strokeStyle = 'rgba(50,20,40,0.65)'; k.stroke(); k.setLineDash([9, 7]); k.lineWidth = 2; k.strokeStyle = 'rgba(255,255,255,0.75)'; k.save(); k.translate(3, 0); path(); k.stroke(); k.restore(); k.setLineDash([]); }
  // escudo: carita de ratón con corona
  const e = w * 0.17, ey = cy - r * 0.08; k.fillStyle = '#241A38'; k.beginPath(); k.arc(cx, ey, e * 1.28, 0, TAU); k.fill(); k.lineWidth = 5; k.strokeStyle = '#FFD23F'; k.stroke();
  k.fillStyle = '#F4F0FA'; for (const s of [-1, 1]) { k.beginPath(); k.arc(cx + s * e * 0.62, ey - e * 0.12, e * 0.4, 0, TAU); k.fill(); } k.beginPath(); k.ellipse(cx, ey + e * 0.32, e * 0.62, e * 0.54, 0, 0, TAU); k.fill();
  k.fillStyle = '#241A38'; for (const s of [-1, 1]) { k.beginPath(); k.moveTo(cx + s * e * 0.1, ey + e * 0.28); k.lineTo(cx + s * e * 0.44, ey + e * 0.06); k.lineTo(cx + s * e * 0.4, ey + e * 0.4); k.closePath(); k.fill(); } k.beginPath(); k.arc(cx, ey + e * 0.62, e * 0.1, 0, TAU); k.fill();
  k.fillStyle = '#FFD23F'; k.beginPath(); k.moveTo(cx - e * 0.5, ey - e * 0.2); k.lineTo(cx - e * 0.62, ey - e * 0.9); k.lineTo(cx - e * 0.24, ey - e * 0.56); k.lineTo(cx, ey - e * 1.02); k.lineTo(cx + e * 0.24, ey - e * 0.56); k.lineTo(cx + e * 0.62, ey - e * 0.9); k.lineTo(cx + e * 0.5, ey - e * 0.2); k.closePath(); k.fill();
  // parches con curita/tela y rasgaduras
  const P = [[-0.5, 0.36, 0.3], [0.52, -0.42, -0.4], [0.42, 0.42, 0.2], [-0.42, -0.56, -0.2], [0.02, 0.72, 0.1], [-0.72, -0.04, 0.5]];
  for (let i = 0; i < damage * 2; i++) { const [u, v, a] = P[i]; k.save(); k.translate(cx + u * r, cy + v * r); k.rotate(a);
    if (i % 2) { k.fillStyle = '#E7C49A'; ART.rr(k, -28, -10, 56, 20, 10); k.fill(); k.lineWidth = 2.5; k.strokeStyle = '#7A4A2A'; k.stroke(); k.rotate(Math.PI / 2); ART.rr(k, -28, -10, 56, 20, 10); k.fill(); k.stroke(); k.fillStyle = '#C99A6C'; k.fillRect(-9, -9, 18, 18); }
    else { k.fillStyle = '#1C1024'; k.beginPath(); k.moveTo(-34, 0); k.lineTo(-14, -9); k.lineTo(-4, -3); k.lineTo(12, -13); k.lineTo(34, 2); k.lineTo(14, 9); k.lineTo(2, 4); k.lineTo(-14, 12); k.closePath(); k.fill(); k.lineWidth = 3; k.strokeStyle = 'rgba(255,240,220,0.9)'; k.stroke(); } k.restore(); }
  k.fillStyle = rad(k, cx - r * 0.35, cy - r * 0.45, r * 0.1, r * 1.55, [[0, 'rgba(255,250,235,0.42)'], [0.4, 'rgba(255,240,220,0.04)'], [0.75, 'rgba(60,20,80,0.24)'], [1, 'rgba(40,10,70,0.6)']]); k.fillRect(x - 10, y - 10, w + 20, h * 1.3);
  k.fillStyle = lin(k, 0, cy + r * 0.4, 0, cy + r * 1.12, [[0, 'rgba(255,150,60,0)'], [1, 'rgba(255,170,70,0.65)']]); k.fillRect(x, cy, w, r * 1.2);   // el quemador la alumbra por dentro
  k.restore(); lobe(); k.lineWidth = 6; k.strokeStyle = '#1C1024'; k.stroke(); ART.rr(k, cx - r * 0.24, cy + r * 1.06, r * 0.48, r * 0.12, 6); k.fillStyle = '#7A4A2A'; k.fill(); k.lineWidth = 4; k.stroke(); k.restore();
}
export const BLIMP_H = 1.2;   // alto del dibujo respecto al diámetro (la boquilla cuelga por abajo del círculo físico)

export function createBlimp(D) {
  const {engine, dyn, front, actors, fx, SFX, cam, say, roomSp} = D;
  const rider = () => dyn.find(o => o.ride && !o.dead);
  let time = 0;
  function setup(d, b, cy, fly) {
    const r = b.w / 2, C = {r, x0: (b.patrol[0] + b.patrol[1]) / 2, A: (b.patrol[1] - b.patrol[0]) / 2, y0: cy, ph: -Math.PI / 2 * 0, drop: r + (b.rope ?? 212), sw: 0, sv: 0, flame: 0.6, nextFlame: 0.5, jig: 0, jt: 0, hiss: 0, tx: b.x, ty: cy, lvx: 0};
    d.blimp = C; Body.setInertia(d.body, d.body.mass * r * r * 40); d.body.frictionAir = 0.004; d.sprite.anchor.set(0.5, 0.5);
    // canasta (tina de ropa de mimbre) atrás y adelante de la Jefa, mecates y quemador
    C.back = new Graphics(); actors.addChild(C.back); C.front = new Graphics(); C.fl = new Graphics(); C.fl.blendMode = 'add'; roomSp.push(C.back, C.front, C.fl);
    if (fly) { d.enter = {t: 0, fly: true}; d.bar.alpha = 0; Body.setPosition(d.body, {x: b.x + 500, y: cy - 1300}); }
  }
  const seat = (d) => { const C = d.blimp, p = d.body.position; return {x: p.x + Math.sin(C.sw) * C.drop, y: p.y + Math.cos(C.sw) * C.drop, a: -C.sw}; };
  // física: resorte suave hacia su ruta (seno de lado a lado + flotación); un golpe lo avienta y regresa meciéndose
  function step() {
    for (const d of dyn) { const C = d.blimp; if (!C || d.dead) continue; const b = d.body, h = 1 / 120, vx = b.velocity.x * 1000 / V_UNIT, vy = b.velocity.y * 1000 / V_UNIT, r = rider();
      let ax, ay;
      if (d.enter) { const u = Math.min(1, d.enter.t / 2.4), e = 1 - Math.pow(1 - u, 3); C.tx = C.x0 + 700 * (1 - e); C.ty = C.y0 - 1300 * (1 - e); Body.setPosition(b, {x: C.tx, y: C.ty}); Body.setVelocity(b, {x: 0, y: 0}); ax = 0; ay = 0; b.force.y -= b.mass * GRAVITY; }
      else if (C.loose) { C.lt += h; ax = Math.cos(C.lt * 9) * 5200 + 900; ay = -1500 + Math.sin(C.lt * 13) * 3800; b.force.x += b.mass * ax * 1e-6; b.force.y += b.mass * (ay * 1e-6 - GRAVITY); }
      else { const hp = d.life / d.max; if (!(d.stun > 0)) C.ph += h * (d.speed || 170) / Math.max(60, C.A);
        C.tx = C.x0 + Math.sin(C.ph) * C.A; C.ty = C.y0 + Math.sin(C.ph * 2.3 + 1) * 26 + (1 - hp) * 110; const p = b.position, k = d.stun > 0 ? 2.2 : 5.5;
        ax = k * (C.tx - p.x) - 2.6 * vx; ay = k * 1.4 * (C.ty - p.y) - 3 * vy; b.force.x += b.mass * ax * 1e-6; b.force.y += b.mass * (ay * 1e-6 - GRAVITY); }
      // canasta: péndulo que se atrasa con el movimiento del globo
      const acx = (vx - C.lvx) / h; C.lvx = vx; C.sv += (-9 * Math.sin(C.sw) - Math.max(-9000, Math.min(9000, acx)) / C.drop * 0.55 - 1.5 * C.sv) * h; C.sw = Math.max(-0.7, Math.min(0.7, C.sw + C.sv * h));
      if (r) { const q = seat(d), rb = r.body; Body.setVelocity(rb, {x: b.velocity.x, y: b.velocity.y}); Body.setPosition(rb, {x: q.x, y: q.y}); Body.setAngle(rb, q.a * 0.8); Body.setAngularVelocity(rb, 0); rb.force.y -= rb.mass * GRAVITY; } }
  }
  function basket(d) {
    const C = d.blimp, p = d.sprite.position, q = seat(d), r = C.r, B = 74, H = 74, c = Math.cos(q.a), s = Math.sin(q.a), P = (x, y) => [q.x + x * c - y * s, q.y + x * s + y * c];
    const poly = (g, pts) => g.poly(pts.flatMap(([a, b]) => P(a, b))), g = C.back.clear(), f = C.front.clear(), top = 26;
    for (const [a, bx] of [[-0.62, -B], [-0.2, -B * 0.4], [0.2, B * 0.4], [0.62, B]]) { const e = [p.x + a * r, p.y + (Math.abs(a) > 0.5 ? 0.72 : 1.1) * r], t = P(bx, top); g.moveTo(...e).lineTo(...t).stroke({color: 0x2A1810, width: 8}).moveTo(...e).lineTo(...t).stroke({color: 0xD9B074, width: 4}); }
    poly(g, [[-B, top - 6], [B, top - 6], [B * 0.86, top + 30], [-B * 0.86, top + 30]]).fill(0x5A3516).stroke({color: 0x1C1024, width: 5});
    // cuerpo de mimbre trenzado
    poly(f, [[-B, top], [B, top], [B * 0.84, top + H], [-B * 0.84, top + H]]).fill(0xC98A45);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) { const w = (B * 2 - j * 6) / 9, x = -B + j * 3 + i * w, y = top + 6 + j * 16; if ((i + j) % 2) poly(f, [[x, y], [x + w, y], [x + w, y + 14], [x, y + 14]]).fill({color: 0x8A5524, alpha: 0.75}); else poly(f, [[x + 2, y + 1], [x + w - 2, y + 1], [x + w - 2, y + 5], [x + 2, y + 5]]).fill({color: 0xF2C98A, alpha: 0.8}); }
    poly(f, [[-B, top], [B, top], [B * 0.84, top + H], [-B * 0.84, top + H]]).stroke({color: 0x1C1024, width: 5});
    poly(f, [[-B - 9, top - 8], [B + 9, top - 8], [B + 9, top + 10], [-B - 9, top + 10]]).fill(0xE0A860).stroke({color: 0x1C1024, width: 5}); poly(f, [[-B - 4, top - 5], [B + 4, top - 5], [B + 4, top], [-B - 4, top]]).fill({color: 0xFFE0AA, alpha: 0.8});
    for (const [x, l] of [[-B * 0.7, 0], [B * 0.72, 1]]) { const [tx, ty] = P(x, top + 34); f.roundRect(tx - 17, ty - 15, 34, 30, 5).fill(l ? 0x3F6FC4 : 0xD8405E).stroke({color: 0x1C1024, width: 4}).ellipse(tx, ty - 15, 17, 5).fill(0xE8ECF4).stroke({color: 0x1C1024, width: 3}); f.ellipse(tx, ty + 1, 8, 4).fill(0xFFFFFF).poly([tx + 6, ty + 1, tx + 13, ty - 4, tx + 13, ty + 6]).fill(0xFFFFFF); }   // latas de atún de contrapeso
    // quemador con flama que ruge
    const [bx, by] = [p.x + (q.x - p.x) * 0.6, p.y + r * 1.36], k = C.flame; g.roundRect(bx - 18, by - 8, 36, 15, 5).fill(0x8C93A4).stroke({color: 0x1C1024, width: 4});
    const F = C.fl.clear(), L = 26 + 62 * k + Math.sin(time * 40) * 7; for (const [w, l, col] of [[17, 1, 0xFF6A1E], [11, 0.72, 0xFFC23A], [5, 0.45, 0xFFFFFF]]) F.moveTo(bx - w, by - 8).quadraticCurveTo(bx - w * 1.2, by - L * l * 0.55, bx + Math.sin(time * 31) * 5, by - 8 - L * l).quadraticCurveTo(bx + w * 1.2, by - L * l * 0.55, bx + w, by - 8).fill({color: col, alpha: 0.85});
  }
  function drive(d, dt) {
    time += dt; const C = d.blimp, b = d.body, hp = Math.max(0, d.life / d.max), r = rider(); if (C.front.destroyed) return;
    if (C.front.parent !== actors) { actors.addChild(C.fl, C.front); }   // ya con la Jefa en escena: la canasta va delante de ella
    if (d.enter) { const e = d.enter; const skip = D.state() !== 'intro'; e.t += skip ? 9 : dt; if (r) r.enter = e; if (e.t > 0.4 && !e.said && !skip) { e.said = 1; SFX.villain(); }
      if (e.t > 1.5 && !e.said2 && r) { e.said2 = 1; r.laugh = 1.8; SFX.giggle(); if (!skip) say(r, '¡A QUE NO\nME ALCANZAN!', 2.4); }
      if (e.t >= 2.4) { d.enter = null; if (r) r.enter = null; Body.setPosition(b, {x: C.x0, y: C.y0}); } }
    // quemador: fogonazos cada tanto (más seguido si va perdiendo aire)
    C.nextFlame -= dt; if (C.nextFlame <= 0) { C.nextFlame = (1.4 + Math.random() * 1.8) * (0.45 + 0.55 * hp); C.burn = 0.55; if (!D.quiet()) SFX.burner(0.6); } C.burn = Math.max(0, (C.burn || 0) - dt); C.flame += ((C.burn > 0 ? 1 : 0.12) - C.flame) * Math.min(1, dt * 12);
    if (d.stun > 0) { d.stun -= dt; if (d.stun <= 0 && r && hp > 0.3 && Math.random() < 0.65) { r.laugh = 1.3; SFX.giggle(); say(r, ['¡JA! ¡ES\nPURA SÁBANA!', '¡NI ME\nDESPEINARON!', '¡TENGO MÁS\nCURITAS!'][Math.floor(Math.random() * 3)], 1.6); } }
    // tela que gelatinea con el golpe; se va desinflando (más flaca y ladeada) conforme pierde vida
    C.jt += dt; C.jig *= Math.exp(-dt * 3.4); const j = Math.sin(C.jt * 19) * C.jig, br = Math.sin(time * 1.7) * 0.012 + C.flame * 0.012, sag = (1 - hp) * 0.1, S = 1 / 1.5;
    d.sprite.scale.set(S * (1 + j + br - sag), S * (1 - j + br + sag * 0.25)); C.tilt = -C.sw * 0.35 + (1 - hp) * 0.09 * Math.sin(time * 1.3) + b.velocity.x * 0.012; Body.setAngle(b, C.tilt);
    // fugas de aire por las rasgaduras
    if (hp < 0.8) { C.hiss -= dt; if (C.hiss <= 0) { C.hiss = hp < 0.4 ? 0.09 : 0.2; const p = b.position, sd = hp < 0.4 && Math.random() < 0.5 ? 1 : -1, a = sd < 0 ? Math.PI * 0.82 : -0.4; fx.burst('smoke', p.x + Math.cos(a) * C.r * 0.8, p.y + Math.sin(a) * C.r * 0.8, 1, 420, {dir: a, spread: 0.25, up: 0, g: -60, drag: 2.6, life: 0.7, size: 0.5, grow: 2, tint: 0xFFE9DC}); } }
    if (C.loose) { d.sprite.scale.set(S * Math.max(0.35, 1 - C.lt * 0.42)); if (Math.random() < dt * 40) fx.burst('smoke', b.position.x, b.position.y + C.r * 0.7, 1, 500, {dir: Math.PI / 2, spread: 0.6, up: 0, g: 0, drag: 2.5, life: 0.6, size: 0.6, grow: 1.6}); if (C.lt > 1.35) { D.destroy(d); return; } }
    if (!r && !C.loose && !d.dead && !d.enter) { C.loose = true; C.lt = 0; d.stun = 0; SFX.deflate(); }   // ya sin piloto: sale volando como globo suelto y truena
    d.sprite.position.set(b.position.x, b.position.y); basket(d);
    const k = hp, W = 260, H = 26, x = b.position.x - W / 2, y = b.position.y - C.r - 62; d.bar.alpha = d.enter || C.loose ? 0 : 1;
    d.bar.clear().roundRect(x - 6, y - 6, W + 12, H + 12, 14).fill({color: 0x1F2240}).roundRect(x, y, W, H, 9).fill({color: 0x4A2030}).roundRect(x, y, Math.max(H, W * k), H, 9).fill({color: k > 0.5 ? 0x6BE04A : k > 0.25 ? 0xFFC83A : 0xFF4A3A}).roundRect(x + 6, y + 4, Math.max(8, W * k - 12), 6, 3).fill({color: 0xFFFFFF, alpha: 0.4});
  }
  function hit(d, amount) { const C = d.blimp; C.jig = Math.max(C.jig, Math.min(0.24, 0.05 + amount * 0.012)); C.jt = 0; const p = d.body.position; fx.burst('blimp', p.x, p.y, 5, 380, {w: C.r, h: C.r, up: 160, size: 0.8, life: 1.4, g: 500, drag: 1}); SFX.boing(0.5); }
  // el globo truena: trapos por todos lados y la Jefa cae con su grito
  function pop(d) {
    const C = d.blimp, p = d.body.position, r = rider(), q = seat(d);
    fx.burst('blimp', p.x, p.y, 34, 900, {w: C.r, h: C.r, up: 260, size: 1.5, life: 2.2, g: 420, drag: 1.6}); fx.smoke(p.x, p.y, C.r * 0.55, 6); fx.shock(p.x, p.y, 420, 0xFFE2D0, 0.5); fx.impact(p.x, p.y, 260, 0.3); SFX.breakSfx('box'); SFX.balPop?.(); SFX.firework(); cam.shake(34); cam.punch(0.07);
    fx.burst('box', q.x, q.y + 50, 14, 460, {w: 120, h: 60, up: 120}); for (const g of [C.back, C.front, C.fl]) if (!g.destroyed) g.clear();
    if (r) { r.ride = false; const b = r.body; Body.setInertia(b, b.mass * r.r * r.r * 0.5); Body.setVelocity(b, {x: d.body.velocity.x * 0.5, y: -7}); Body.setAngularVelocity(b, 0.09); r.hurt = 1; r.grace = 0; say(r, '¡MI GLOBOOO!', 1.6); SFX.squeak(); }
  }
  return {setup, step, drive, hit, pop};
}
