// ================= ROPA TENDIDA (mundo 4) =================
// Mecate entre dos postes con prendas en primer plano. El viento de las turbinas las levanta; el gato que las cruza (o una
// explosión) truena las pinzas y la prenda sale volando. Una sábana que le cae encima a un ratón lo deja de FANTASMA: camina a ciegas.
//   nivel: "ropa": [{"x0", "x1", "y0", "y1", "s": panza, "items": [0..4]}]  (y = altura del mecate sobre el piso; items = índice en clothesTex)
//   "spy": i → detrás de la prenda i se esconde un ratón ESPÍA colgado del mecate (no cuenta para ganar): se asoma, se agacha cuando pasa el gato
//   y si le quitan la prenda se queda colgando en evidencia hasta que se le resbalan las manitas (+3,000).
import {Container, Graphics, Sprite, Texture} from '../vendor/pixi.min.mjs';
import ART from './art.js';
import {clothesTex} from './roof.js';
import {GROUND, CAT_R} from './config.js';
const {Body, Sleeping} = Matter;
const {lin, TAU} = ART;
const cv = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return Texture.from(c); };
const INK = 0x40264E, SC = 0.82, GHOST_T = 4.6, SPY_S = 0.76;

let T = null;
function texs() {
  if (T) return T; T = {cl: clothesTex()};
  T.pin = cv(16, 34, k => { k.fillStyle = '#F2C27A'; k.strokeStyle = '#5A3418'; k.lineWidth = 3; ART.rr(k, 2, 2, 12, 30, 4); k.fill(); k.stroke(); k.fillStyle = '#8C93A4'; k.fillRect(2, 12, 12, 5); });
  T.paw = cv(34, 38, k => { k.lineWidth = 5; k.strokeStyle = '#2B2F45'; k.fillStyle = '#B4BBC8'; ART.rr(k, 4, 4, 26, 29, 12); k.fill(); k.stroke(); k.lineWidth = 3; k.lineCap = 'round'; for (const x of [13, 21]) { k.beginPath(); k.moveTo(x, 20); k.lineTo(x, 29); k.stroke(); } });
  // sábana sobre un ratón: domo con dos orejotas que se marcan, pliegues, orilla ondulada y sombra de ojitos
  T.ghost = cv(260, 250, k => { const P = () => { k.beginPath(); k.moveTo(24, 216); k.bezierCurveTo(26, 168, 30, 130, 42, 104); k.bezierCurveTo(8, 84, 14, 26, 58, 22); k.bezierCurveTo(88, 20, 98, 38, 102, 54); k.quadraticCurveTo(130, 44, 158, 54); k.bezierCurveTo(162, 38, 172, 20, 202, 22); k.bezierCurveTo(246, 26, 252, 84, 218, 104); k.bezierCurveTo(230, 130, 234, 168, 236, 216);
      for (let i = 0; i < 5; i++) { const x = 236 - i * 42.4; k.quadraticCurveTo(x - 10.6, 246, x - 21.2, 226); k.quadraticCurveTo(x - 32, 206, x - 42.4, 216); } k.closePath(); };
    P(); k.fillStyle = lin(k, 0, 10, 0, 240, [[0, '#FFFBF2'], [0.6, '#F3DED8'], [1, '#C9A6B8']]); k.fill(); k.save(); P(); k.clip();
    for (const [x, a] of [[52, -0.12], [92, -0.03], [168, 0.03], [208, 0.12]]) { k.save(); k.translate(x, 100); k.rotate(-a); k.fillStyle = lin(k, -14, 0, 14, 0, [[0, 'rgba(90,40,100,0)'], [0.5, 'rgba(90,40,100,0.24)'], [1, 'rgba(255,255,255,0.3)']]); k.beginPath(); k.moveTo(0, 0); k.lineTo(16, 150); k.lineTo(-16, 150); k.closePath(); k.fill(); k.restore(); }
    k.strokeStyle = 'rgba(90,40,100,0.3)'; k.lineWidth = 5; k.lineCap = 'round'; for (const s of [-1, 1]) { k.beginPath(); k.arc(130 + s * 72, 66, 26, s < 0 ? 0.2 : Math.PI - 0.2, s < 0 ? 1.7 : Math.PI - 1.7, s > 0); k.stroke(); }
    k.restore(); P(); k.lineWidth = 7; k.strokeStyle = '#40264E'; k.stroke();
    k.fillStyle = '#2A1838'; for (const s of [-1, 1]) { k.beginPath(); k.ellipse(130 + s * 31, 122, 15, 21, s * 0.12, 0, TAU); k.fill(); } k.beginPath(); k.ellipse(130, 170, 13, 17, 0, 0, TAU); k.fill();
    k.fillStyle = 'rgba(255,255,255,0.9)'; for (const s of [-1, 1]) { k.beginPath(); k.arc(130 + s * 31 - 5, 114, 5, 0, TAU); k.fill(); } });
  return T;
}

export const shirtTex = () => texs().cl[1];

export function createLaundry(D) {
  const {actors, front, fx, SFX, dyn, shelves, say} = D, lines = [], loose = [], ghosts = [], worn = [], spies = []; let time = 0, spyN = 0, popN = 0, ghostN = 0, sockN = 0, flapT = 0;
  const conts = [], own = c => (conts.push(c), c);
  const at = (L, u) => ({x: L.x0 + (L.x1 - L.x0) * u, y: GROUND - (L.y0 + (L.y1 - L.y0) * u) + (L.s + L.b) * 4 * u * (1 - u)});
  function make(defs) {
    for (const d of defs || []) {
      const c = own(new Container()), L = {x0: d.x0, x1: d.x1, y0: d.y0, y1: d.y1 ?? d.y0, s: d.s ?? 50, b: 0, v: 0, c, g: new Graphics(), items: []}; actors.addChildAt(c, 0); lines.push(L);
      // postes: tubo en un bote de cemento, con su travesaño
      for (const [x, h] of [[L.x0, L.y0], [L.x1, L.y1]]) { const p = new Graphics(), y = GROUND - h; p.roundRect(x - 8, y - 24, 16, h + 14, 6).fill(0x9AA1B2).stroke({color: INK, width: 4}).rect(x - 4, y - 16, 4, h - 40).fill({color: 0xF4F0FA, alpha: 0.7}).roundRect(x - 34, y - 14, 68, 11, 5).fill(0x8C93A4).stroke({color: INK, width: 4}).circle(x, y - 26, 10).fill(0xE8A23A).stroke({color: INK, width: 4})
        .poly([x - 40, GROUND - 58, x + 40, GROUND - 58, x + 32, GROUND, x - 32, GROUND]).fill(0xD8405E).stroke({color: INK, width: 5}).rect(x - 33, GROUND - 38, 66, 9).fill({color: 0xFFFFFF, alpha: 0.75}).ellipse(x, GROUND - 58, 40, 9).fill(0xA8A2B0).stroke({color: INK, width: 4}); c.addChild(p); }
      c.addChild(L.g); const t = texs(), W = d.items.map(i => t.cl[i].width * SC), gap = (Math.abs(L.x1 - L.x0) - W.reduce((a, b) => a + b, 0)) / (d.items.length + 1); let x = L.x0;
      d.items.forEach((k, i) => { x += gap; const tx = t.cl[k], o = {L, k, w: W[i], h: tx.height * SC, u: (x + W[i] / 2 - L.x0) / (L.x1 - L.x0), a: 0, v: 0, fl: 0, ph: i * 1.3, c: new Container()}; x += W[i];
        const s = new Sprite(tx); s.anchor.set(0.5, 0.02); s.scale.set(SC); o.s = s; o.c.addChild(s); for (const q of [-1, 1]) { const p = new Sprite(t.pin); p.anchor.set(0.5, 0.3); p.position.set(q * o.w * (k === 0 ? 0.42 : 0.24), 0); p.rotation = q * 0.08; o.c.addChild(p); } c.addChild(o.c); L.items.push(o); if (i === d.spy) makeSpy(o); });
    }
  }
  // ---- RATÓN ESPÍA: cuelga del mecate detrás de una prenda (solo se le ven las manitas) ----
  function makeSpy(o) {
    const c = o.L.c, arms = new Graphics(), s = new Sprite(D.mouseTex('small', 66, 'normal')), paws = [-1, 1].map(() => { const p = new Sprite(texs().paw); p.anchor.set(0.5, 0.45); p.scale.set(0.9); return p; });
    s.anchor.set(0.5); s.scale.set(SPY_S); c.addChildAt(arms, c.getChildIndex(o.c)); c.addChildAt(s, c.getChildIndex(o.c)); c.addChild(...paws);
    spies.push({o, L: o.L, u: o.u, s, arms, paws, up: 0, want: 0, next: 1.6 + Math.random() * 1.6, m: 'hide', t: 0, sw: 0, sv: 0, ex: '', n: 0, x: 0, y: 0, slip: [0, 0], d: {body: {position: {x: 0, y: 0}}, w: 90, h: 90, mat: 'spy'}});
  }
  const face = (S, e) => { if (S.ex !== e) { S.ex = e; S.s.texture = D.mouseTex('small', 66, e); } };
  function caught(S, vx) {   // le quitaron la prenda: queda colgando a la vista de todos
    S.m = 'hang'; S.t = 0; S.o = null; S.dy = S.dv = 0; S.sv = Math.sign(vx || 1) * 5; spyN++; face(S, 'scared'); SFX.squeak(); D.say(S.d, ['¡AY, NANITA!', '¡ESTABA\nOCUPADO!', '¡YO SOLO\nLAVABA!'][spyN % 3], 1.5, 0.85);
  }
  function animSpy(S, h, f, live) {
    const {L} = S, P = at(L, S.u), F = S.o ? S.o.fl : D.wind().flow(P.x, P.y + 80).F; S.t += h; let x = P.x, y;
    if (S.m === 'hide') {
      const fx0 = live ? f.body.position : null, near = fx0 && fx0.x < P.x + 200 && Math.hypot(fx0.x - P.x, fx0.y - P.y) < 900, st = D.state();
      if (live && !S.seen) S.seen = 1; if (S.seen === 1 && (!live || f.hit || fx0.x > P.x + 700)) { S.seen = 2; S.want = 0; S.next = 0.35; S.smug = 1; } if (!f) S.seen = 0;   // el tiro pasó sin tocarlo: se asoma y se burla
      if (st === 'lose' && !S.want) { S.want = 1; S.next = 9; face(S, 'laugh'); }
      if (near || F > 0.35) { if (S.want && !S.duck) { S.duck = 1; S.next = 1.5; } S.want = 0; }
      else if ((S.next -= h) < 0) { S.duck = 0; S.want = S.want ? 0 : 1; S.next = S.want ? 2 + Math.random() * 0.9 : 3 + Math.random() * 3; if (S.want) { face(S, S.smug ? 'laugh' : 'normal'); if (!D.quiet() && (S.smug || (st === 'ready' && S.n % 2 === 0))) D.say(S.d, S.smug ? '¡NI ME VIERON!' : ['¿YA SE\nFUERON?', '¡SHHH! NO\nESTOY AQUÍ', '¡YO SOY UNA\nSÁBANA!'][(S.n >> 1) % 3], 1.7, 0.8); S.smug = 0; S.n++; } }
      if (S.want && S.ex !== 'laugh') face(S, D.aimed() ? 'scared' : S.next % 1.1 < 0.12 ? 'blink' : 'normal'); if (!S.want && F > 0.35) face(S, 'flinch');
      S.up += ((S.want ? (D.aimed() ? 0.62 : 1) : 0) - S.up) * Math.min(1, h * (S.want ? 9 : 22));
      S.sv += ((-S.sw + Math.sin(time * 15) * 0.35 * F) * 40 - S.sv * 4) * h; S.sw += S.sv * h; y = P.y + 74 - 84 * S.up + (S.ex === 'laugh' ? Math.abs(Math.sin(time * 14)) * -5 : 0); if (S.want && S.next < 1.3 && S.next > 0.5 && S.ex === 'normal') x += Math.sin(S.next * 8) * 9;   // voltea para los dos lados
    } else if (S.m === 'hang') {   // patalea; a los 0.9 s se le suelta una manita y a los 1.5 s la otra
      S.sv += ((-S.sw * 34) + Math.sin(time * 19) * 26 - S.sv * 1.6) * h; S.sw += S.sv * h; const one = S.t > 0.9; S.slip[0] = Math.min(1, S.slip[0] + (one ? h * 7 : 0)); if (one && !S.sq) { S.sq = 1; SFX.squeak(); L.v += 160; }
      S.up += (0 - S.up) * Math.min(1, h * 6); S.dv += ((52 + S.slip[0] * 16 - S.dy) * 170 - S.dv * 9) * h; S.dy += S.dv * h; x += (one ? 20 : 0) + Math.sin(S.sw) * -52; y = P.y + 74 + S.dy - 84 * S.up;   // los bracitos se estiran con rebote
      if (S.t > 1.55) { S.m = 'fall'; S.t = 0; S.x = x; S.y = y; S.vx = S.sv * -14; S.vy = -190; S.vr = (Math.random() < 0.5 ? -1 : 1) * 3.4; L.v -= 380; S.L.c.removeChild(S.s); front.addChildAt(own(S.s), 0); S.arms.clear(); for (const p of S.paws) p.visible = false; SFX.scream?.(); }
    } else {
      S.vy += 1150 * h; S.x += S.vx * h; S.y += S.vy * h; x = S.x; y = S.y; S.sw += S.vr * h; const H = shelves.find(b => x > b.bounds.min.x && x < b.bounds.max.x && y + 40 > b.bounds.min.y && y < b.bounds.min.y + 60);
      if (y + 40 > (H ? H.bounds.min.y : GROUND)) { fx.smoke(x, y, 70, 12); fx.stars?.(x, y); SFX.poof(); D.score(3000, x, y - 170); D.quest('mice'); S.d.dead = true; S.s.destroy(); spies.splice(spies.indexOf(S), 1); return; }
    }
    S.s.position.set(x, y); S.s.rotation = S.sw * (S.m === 'fall' ? 1 : 0.35); S.d.body.position.x = x; S.d.body.position.y = Math.min(y, P.y - 6);
    if (S.m === 'fall') return;
    const a = S.arms.clear();
    if (S.m === 'hang') for (const q of [-1, 1]) { const k = Math.sin(time * 21 + q * 1.6), fx = x + q * 24 + k * 13, fy = y + 67 - Math.max(0, k * q) * 9; a.ellipse(fx, fy, 19, 12).fill(0xF2B8C2).stroke({color: 0x2B2F45, width: 5}); }   // patitas pataleando
    S.paws.forEach((p, i) => { const q = i ? 1 : -1, g = i ? 0 : S.slip[0], px = P.x + q * 38 * (1 - g) + g * (x - 66 - P.x), py = P.y + 1 + g * (y - P.y + 14 + Math.sin(time * 30) * 14); p.position.set(px, py); p.rotation = g * -1.6;
      const sx = x + q * 32, sy = y + 6; a.moveTo(sx, sy).lineTo(px, py).stroke({color: 0x2B2F45, width: 17, cap: 'round'}).moveTo(sx, sy).lineTo(px, py).stroke({color: 0x9CA4B2, width: 9, cap: 'round'}); });
  }
  // se truenan las pinzas y la prenda queda suelta en el aire con parte del empujón
  function pop(o, vx, vy, f) {
    const L = o.L; L.items.splice(L.items.indexOf(o), 1); D.quest('ropa'); const sp = spies.find(S => S.o === o); if (sp) caught(sp, vx); const p = o.c.position, sn = Math.sin(o.c.rotation), cs = Math.cos(o.c.rotation), x = p.x - sn * o.h / 2, y = p.y + cs * o.h / 2; popN++;
    for (const q of [-1, 1]) fx.debris(texs().pin, p.x + q * o.w * 0.3, p.y, q * 160 + vx * 0.2, -320 - Math.random() * 160, {size: 1, vr: q * 14, life: 1.2, g: 1100}); o.c.destroy({children: true});
    const s = own(new Sprite(texs().cl[o.k])); s.anchor.set(0.5); s.scale.set(SC); s.rotation = o.a; s.position.set(x, y); actors.addChildAt(s, 0); const q = {s, k: o.k, w: o.w, h: o.h, x, y, vx, vy, a: o.a, sq: 1, t: 0, ph: Math.random() * 6};
    if (f && o.k === 4 && !f.hit && !worn.length) { front.addChildAt(s, 0); worn.push({q, f, t: 0, sw: 0, sv: 6}); sockN++; } else loose.push(q);   // los calcetines se le quedan al gato en la cabeza, como orejas caídas
    L.v += 420; SFX.cloth(1); D.score(500, x + (sp ? 150 : 0), y - 40);
  }
  // sábana encima: el ratón no ve nada, los vecinos se asustan del "fantasma" y él da tumbos hacia la orilla
  function haunt(q, m) {
    const s = own(new Sprite(texs().ghost)); s.anchor.set(0.5, 0.58); front.addChildAt(s, 0); q.s.destroy(); m.ghost = {s, t: 0, n: 0, dir: Math.sign(q.vx) || 1, d: m, sq: 0.6}; ghosts.push(m.ghost); ghostN++; SFX.cloth(1); SFX.squeak();
    say(m, ['¡¿QUIÉN APAGÓ\nLA LUZ?!', '¡AUXILIO, NO\nVEO NADA!', '¡HUELE A\nSUAVIZANTE!'][ghostN % 3], 1.7, 0.85); const p = m.body.position;
    const nb = dyn.filter(o => o.mat === 'mouse' && !o.dead && o !== m && !o.zz && !o.ghost && Math.hypot(o.body.position.x - p.x, o.body.position.y - p.y) < 900).sort((a, b) => Math.abs(a.body.position.x - p.x) - Math.abs(b.body.position.x - p.x));
    for (const o of nb) o.shock = {x: p.x, y: p.y, t: -0.2 - Math.random() * 0.2, fl: 0, look: 1.4, side: 1};
    if (nb[0]) setTimeout(() => { if (!nb[0].dead && dyn.includes(nb[0]) && !m.dead) say(nb[0], '¡UN FANTASMA!', 1.5, 0.85); }, 900);
  }
  function unghost(G) { ghosts.splice(ghosts.indexOf(G), 1); G.d.ghost = null; const p = G.s.position; if (!G.s.destroyed) { loose.push({s: G.s, k: -1, w: G.s.width, h: G.s.height, x: p.x, y: p.y - 10, vx: -G.dir * 160, vy: -330, a: 0, sq: 1, t: 0, ph: 0, sc: G.s.scale.x}); } SFX.cloth(0.7); }
  function anim(dt) {
    if (!lines.length && !loose.length && !ghosts.length && !worn.length) return; time += dt; const h = Math.min(dt, 0.05), f = D.flying(), live = f && !f.exploded && !f.fade && !f.gulp, W = D.wind();
    for (const L of lines) { L.v += (-L.b * 60 - L.v * 3) * h; L.b += L.v * h; const g = L.g.clear(); g.moveTo(L.x0, GROUND - L.y0); for (let i = 1; i <= 20; i++) { const p = at(L, i / 20); g.lineTo(p.x, p.y); } g.stroke({color: INK, width: 8}); g.moveTo(L.x0, GROUND - L.y0); for (let i = 1; i <= 20; i++) { const p = at(L, i / 20); g.lineTo(p.x, p.y - 1); } g.stroke({color: 0xF4E4C8, width: 4});
      for (const o of [...L.items]) { const p = at(L, o.u), w = W.flow(p.x, p.y + o.h * 0.4), F = w.F; o.fl += (F - o.fl) * Math.min(1, h * 5);
        // brisa + aire de la turbina: hacia arriba la voltea para un lado; de lado la deja casi horizontal
        const aim = Math.sin(time * 1.9 - o.ph) * 0.07 + (F > 0.02 ? (w.uy < -0.5 ? (w.l > 0 ? -1 : 1) * 2.1 * Math.min(1, F * 1.3) : -Math.sign(w.ux) * 1.35 * Math.min(1, F * 1.6)) + Math.sin(time * 17 + o.ph * 3) * 0.3 * F : 0);
        o.v += ((aim - o.a) * (12 + 40 * F) - o.v * (1.8 + 5 * F)) * h; o.a += o.v * h; o.c.position.set(p.x, p.y); o.c.rotation = o.a; o.s.skew.x = Math.max(-0.35, Math.min(0.35, o.v * 0.05 + Math.sin(time * 21 + o.ph) * 0.16 * o.fl)); o.s.scale.y = SC * (1 - 0.13 * o.fl * (1 + Math.sin(time * 23 + o.ph * 2)));
        if (live) { const b = f.body, q = b.position, dx = q.x - p.x, dy = q.y - p.y, c = Math.cos(o.a), s = Math.sin(o.a), lx = dx * c + dy * s, ly = -dx * s + dy * c;   // el gato en el marco de la prenda
          if (Math.abs(lx) < o.w / 2 + CAT_R * 0.6 && ly > -CAT_R * 0.5 && ly < o.h + CAT_R * 0.5) pop(o, b.velocity.x * 60 * 0.62, b.velocity.y * 60 * 0.45 - 90, f); } } }
    if (dt > 0) for (const S of [...spies]) animSpy(S, h, f, live);
    if (lines.length && (flapT -= dt) < 0) { flapT = 0.5 + Math.random() * 0.6; const m = Math.max(0, ...lines.flatMap(L => L.items.map(o => o.fl))); if (m > 0.3 && !D.quiet()) SFX.cloth(0.22 * m); }
    for (let i = loose.length - 1; i >= 0; i--) { const q = loose[i]; if (q.s.destroyed) { loose.splice(i, 1); continue; } q.t += dt; const Z = q.sc ?? SC; if (q.t > 0.5 && q.s.parent === actors) front.addChildAt(q.s, 0);   // recién soltada va detrás del gato (que no lo tape); ya lejos pasa al frente
      if (q.on) {   // ya se posó: sigue a lo que la sostiene, se queda aplastada y se desvanece
        q.sq += (0.3 - q.sq) * Math.min(1, h * 9); q.a += (Math.round(q.a / Math.PI) * Math.PI - q.a) * Math.min(1, h * 9); if (q.on !== 1) { if (q.on.d?.dead) { q.on = null; q.vx = q.vy = 0; } else { const b = q.on.b.position; q.x = b.x + q.on.dx; q.y = b.y + q.on.dy; } } q.rest = (q.rest || 0) + dt; q.s.alpha = Math.max(0, Math.min(1, (9 - q.rest) / 1.2)); if (q.rest > 9) { q.s.destroy(); loose.splice(i, 1); continue; }
      } else {
        const [ax, ay] = q.t < 5 ? W.acc(q.x, q.y, q.vx, q.vy, q.w * 0.2) : [0, 0], m = q.k === 0 && q.t > 0.15 && dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.ride && !o.ghost && !o.enter && (o.body.position.x - q.x) * Math.sign(q.vx || 1) > -80 && o.body.position.y > q.y - 60).sort((a, b) => Math.abs(a.body.position.x - q.x) - Math.abs(b.body.position.x - q.x))[0];
        // hoja que cae: frena, se mece; la sábana planea con ganas hacia el primer ratón que tiene enfrente
        q.vx += (ax * 0.55 - q.vx * 0.85 + Math.sin(q.t * 3.4 + q.ph) * 260 + (m ? Math.max(-700, Math.min(700, (m.body.position.x - q.x) * 2.2)) : 0)) * h; q.vy += (ay * 0.5 + 520 - q.vy * 2.1) * h; q.x += q.vx * h; q.y += q.vy * h;
        q.a += (Math.sin(q.t * 3.4 + q.ph + 1) * 0.55 - q.vx * 0.0003 - q.a) * Math.min(1, h * 4); q.sq = 1 - 0.18 * (1 + Math.sin(q.t * 15 + q.ph)) * Math.min(1, Math.hypot(q.vx, q.vy) / 700);
        if (m && Math.abs(m.body.position.x - q.x) < q.w * 0.45 && Math.abs(m.body.position.y - q.y) < m.h * 0.5 + 60) { haunt(q, m); loose.splice(i, 1); continue; }
        const yb = q.y + q.h * 0.18; if (yb >= GROUND) { q.on = 1; q.y = GROUND - q.h * 0.13; fx.smoke(q.x, GROUND - 8, 26, 2); SFX.cloth(0.4); }
        else if (q.vy > 0 && q.t > 0.4) { const X = shelves.map(b => ({b})).concat(dyn.filter(d => !d.dead && d.mat !== 'mouse' && !d.blimp).map(d => ({b: d.body, d}))), H = X.find(({b}) => q.x > b.bounds.min.x && q.x < b.bounds.max.x && yb > b.bounds.min.y && yb < b.bounds.min.y + 34); if (H) { q.y = H.b.bounds.min.y - q.h * 0.13; q.on = {...H, dx: q.x - H.b.position.x, dy: q.y - H.b.position.y}; SFX.cloth(0.4); } }
        if (q.x < -400 || q.x > 4400) { q.s.destroy(); loose.splice(i, 1); continue; } }
      q.s.position.set(q.x, q.y); q.s.rotation = q.a; q.s.scale.set(Z * (1 + (1 - q.sq) * 0.18), Z * q.sq); }
    for (const w of [...worn]) { const {q, f} = w, b = f.body; w.t += dt; if (q.s.destroyed) { worn.splice(worn.indexOf(w), 1); continue; }
      if (f.hit || f.exploded || f.fade || f.inflate || f.sprite.destroyed) { worn.splice(worn.indexOf(w), 1); Object.assign(q, {x: q.s.x, y: q.s.y - 20, vx: b.velocity.x * 20, vy: -420, a: q.s.rotation, t: 0}); q.s.anchor.set(0.5); loose.push(q); SFX.cloth(0.6); continue; }
      // cada calcetín cuelga hacia atrás con el aire y se mece
      const r = f.sprite.rotation, c = Math.cos(r), s = Math.sin(r), ox = -CAT_R * 0.1, oy = -CAT_R * 1.02; w.sv += ((Math.sin(w.t * 16) * 0.22 - w.sw) * 160 - w.sv * 9) * h; w.sw += w.sv * h;
      q.s.anchor.set(0.5, 0.06); q.s.position.set(b.position.x + ox * c - oy * s, b.position.y + ox * s + oy * c); q.s.rotation = r + Math.min(1.1, Math.hypot(b.velocity.x, b.velocity.y) * 0.035) + w.sw; q.s.scale.set(SC * 0.95, SC * (0.95 + 0.08 * Math.sin(w.t * 21))); }
    for (const G of [...ghosts]) { const m = G.d; G.t += dt; if (G.s.destroyed) { ghosts.splice(ghosts.indexOf(G), 1); m.ghost = null; continue; } if (m.dead || G.t > GHOST_T) { unghost(G); continue; }
      const p = m.sprite.position, b = m.body, K = m.w / 122, sp = Math.hypot(b.velocity.x, b.velocity.y); G.sq += (1 - G.sq) * Math.min(1, h * 10); const wb = Math.sin(time * 13) * 0.05 * (1 + Math.min(2, sp));
      G.s.position.set(p.x, p.y); G.s.rotation = b.angle + wb; G.s.skew.x = Math.max(-0.3, Math.min(0.3, -b.velocity.x * 0.05)) + wb * 0.6; G.s.scale.set(K * (1 + (1 - G.sq) * 0.4), K * G.sq * (1 + 0.03 * Math.sin(time * 9)));
      if (dt > 0 && G.t > 0.7 + G.n * 0.62 && G.t < GHOST_T - 0.6) { G.n++; if (Math.abs(b.angularVelocity) < 0.05 && sp < 2) { for (const o of dyn) if (Math.abs(o.body.position.x - p.x) < 260) Sleeping.set(o.body, false); Body.setVelocity(b, {x: G.dir * 3.1, y: -1.7}); G.sq = 0.82; SFX.cloth(0.35); } } }
  }
  const blast = (x, y, R) => { for (const L of lines) for (const o of [...L.items]) { const p = o.c.position, dx = p.x - x, dy = p.y + o.h * 0.5 - y, d = Math.hypot(dx, dy) || 1; if (d < R * 1.25) pop(o, dx / d * 700, dy / d * 500 - 260); else o.v += -Math.sign(dx) * 5 * Math.max(0, 1 - d / 1600); } };
  function clear() { for (const S of spies) S.d.dead = true; lines.length = loose.length = ghosts.length = worn.length = spies.length = 0; for (const c of conts.splice(0)) if (!c.destroyed) c.destroy({children: true}); }
  return {make, anim, blast, clear, get busy() { return ghosts.length > 0 || spies.some(S => S.m !== 'hide') || loose.some(q => q.k === 0 && !q.on && q.t < 4); }, popAt: (i, vx, vy) => { const o = lines.flatMap(L => L.items)[i]; if (o) pop(o, vx, vy); }, get info() { return {n: lines.reduce((a, L) => a + L.items.length, 0), pop: popN, ghost: ghostN, spy: spyN, spies: spies.map(S => ({m: S.m, up: +S.up.toFixed(2), x: Math.round(S.d.body.position.x), y: Math.round(S.d.body.position.y), ex: S.ex})), sock: sockN, worn: worn.length, on: ghosts.map(G => [dyn.indexOf(G.d), +G.t.toFixed(2), G.n]), loose: loose.map(q => [q.k, Math.round(q.x), Math.round(GROUND - q.y), !!q.on]), fl: lines.flatMap(L => L.items.map(o => +o.fl.toFixed(2)))}; }};
}
