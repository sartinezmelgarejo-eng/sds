// UI en pantalla (fuera del mundo): botón de reintentar del HUD y pantalla de resultados estilo AB2
// (estrellas que caen una a una con campanita, puntaje que cuenta, lata de atún recuperada, botones gorditos con rebote).
// Coordenadas de diseño 2048×1536; se escala al tamaño de la pantalla.
import {Container, Sprite, Texture, Text, Graphics} from '../vendor/pixi.min.mjs';
import ART from './art.js';
import * as SFX from './sfx.js';

const W = 2048, H = 1536;
export function tex(w, h, draw, res = 1) { const c = document.createElement('canvas'); c.width = w * res; c.height = h * res; const k = c.getContext('2d'); k.scale(res, res); draw(k); return Texture.from(c); }
export const backOut = (u, s = 1.9) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
export const clamp01 = u => Math.max(0, Math.min(1, u));
export const txt = (text, size, fill = '#FFFFFF', stroke = 0.17) => new Text({text, style: {fontFamily: 'Luckiest Guy', fontSize: size, fill, stroke: {color: '#1F2240', width: Math.round(size * stroke), join: 'round'}, dropShadow: {color: '#1F2240', distance: Math.round(size * 0.08), angle: Math.PI / 2, blur: 0, alpha: 0.95}, align: 'center'}});

// íconos blancos con contorno para los botones
export function iconRetry(k, x, y, h) {
  const r = h * 0.24; k.save(); k.lineCap = 'round'; k.lineJoin = 'round';
  for (const [col, lw] of [['#1F2240', h * 0.17], ['#FFFFFF', h * 0.09]]) {
    k.strokeStyle = col; k.fillStyle = col; k.lineWidth = lw;
    k.beginPath(); k.arc(x, y, r, -Math.PI * 0.35, Math.PI * 1.35); k.stroke();
    const ax = x + Math.cos(-Math.PI * 0.35) * r, ay = y + Math.sin(-Math.PI * 0.35) * r, s = h * 0.13 + (col === '#1F2240' ? h * 0.04 : 0);
    k.beginPath(); k.moveTo(ax + s * 0.9, ay - s * 0.9); k.lineTo(ax + s * 0.9, ay + s * 0.6); k.lineTo(ax - s * 0.6, ay + s * 0.6); k.closePath(); k.fill();
  }
  k.restore();
}
export function iconNext(k, x, y, h) {
  const s = h * 0.24; k.save(); k.lineJoin = 'round';
  k.beginPath(); k.moveTo(x - s * 0.7, y - s); k.lineTo(x + s * 1.0, y); k.lineTo(x - s * 0.7, y + s); k.closePath();
  k.lineWidth = h * 0.08; k.strokeStyle = '#1F2240'; k.fillStyle = '#FFFFFF'; k.stroke(); k.fill(); k.restore();
}
// pausa (dos barras), menú de niveles (cuadrícula 2×2), atrás (flecha), sonido (bocina con ondas / tachada)
const outlined = (k, h, draw) => { k.save(); k.lineJoin = 'round'; k.lineCap = 'round'; k.lineWidth = h * 0.07; k.strokeStyle = '#1F2240'; k.fillStyle = '#FFFFFF'; draw(); k.stroke(); k.fill(); k.restore(); };
export function iconPause(k, x, y, h) { const w = h * 0.11, t = h * 0.36; for (const dx of [-w * 1.6, w * 0.6]) outlined(k, h, () => ART.rr(k, x + dx, y - t / 2, w, t, w * 0.35)); }
export function iconMenu(k, x, y, h) { const s = h * 0.15, g = h * 0.06; for (const i of [-1, 0]) for (const j of [-1, 0]) outlined(k, h, () => ART.rr(k, x + (i ? -s - g / 2 : g / 2), y + (j ? -s - g / 2 : g / 2), s, s, s * 0.25)); }
export function iconBack(k, x, y, h) { const s = h * 0.24; outlined(k, h, () => { k.beginPath(); k.moveTo(x - s * 1.05, y); k.lineTo(x + s * 0.1, y - s); k.lineTo(x + s * 0.1, y - s * 0.42); k.lineTo(x + s * 0.95, y - s * 0.42); k.lineTo(x + s * 0.95, y + s * 0.42); k.lineTo(x + s * 0.1, y + s * 0.42); k.lineTo(x + s * 0.1, y + s); k.closePath(); }); }
export function iconSound(on) {
  return (k, x, y, h) => {
    const s = h * 0.2; x -= s * 0.35;
    outlined(k, h, () => { k.beginPath(); k.moveTo(x - s, y - s * 0.45); k.lineTo(x - s * 0.35, y - s * 0.45); k.lineTo(x + s * 0.35, y - s * 1.05); k.lineTo(x + s * 0.35, y + s * 1.05); k.lineTo(x - s * 0.35, y + s * 0.45); k.lineTo(x - s, y + s * 0.45); k.closePath(); });
    k.save(); k.lineCap = 'round';
    for (const [col, lw] of [['#1F2240', h * 0.12], ['#FFFFFF', h * 0.055]]) {
      k.strokeStyle = col; k.lineWidth = lw; k.beginPath();
      if (on) { k.arc(x + s * 0.5, y, s * 0.75, -0.8, 0.8); k.moveTo(x + s * 0.5 + Math.cos(-0.8) * s * 1.35, y + Math.sin(-0.8) * s * 1.35); k.arc(x + s * 0.5, y, s * 1.35, -0.8, 0.8); }
      else { k.moveTo(x + s * 0.85, y - s * 0.5); k.lineTo(x + s * 1.75, y + s * 0.5); k.moveTo(x + s * 1.75, y - s * 0.5); k.lineTo(x + s * 0.85, y + s * 0.5); }
      k.stroke();
    }
    k.restore();
  };
}
export const BTN = {yellow: ['#FFD860', '#E8861A'], green: ['#A6EA62', '#3C9A1C'], blue: ['#7CC8FF', '#2F6BD0'], grey: ['#C3C8DA', '#6F7590'], red: ['#FF9A7A', '#D4382A']};
export const btnTex = (size, col, icon) => tex(size + 20, size + 40, k => ART.button(k, 10, 10, size, size, BTN[col][0], BTN[col][1], icon), 1.5);
// botón gordito: se hunde al presionar y rebota al soltar (se anima con bounceButtons)
export function makeButton(t, cb, base = 1) {
  const b = new Sprite(t); b.anchor.set(0.5); b.scale.set(base); b.base = base; b.eventMode = 'static'; b.cursor = 'pointer';
  b.on('pointerdown', e => { e.stopPropagation(); b.pressed = true; b.scale.set(base * 0.86); SFX.unlockAudio(); SFX.click(); });
  b.on('pointerupoutside', () => { b.pressed = false; b.scale.set(base); });
  b.on('pointerup', e => { e.stopPropagation(); if (!b.pressed) return; b.pressed = false; b.bounce = 0; cb(); });
  return b;
}
export function bounceButtons(list, dt) {
  for (const b of list) if (b.bounce != null) { b.bounce += dt; const u = clamp01(b.bounce / 0.3); b.scale.set(b.base * (1 + Math.sin(u * Math.PI) * 0.15)); if (u >= 1) b.bounce = null; }
}

export class UI {
  constructor(app, {onRetry, onNext, onMenu, onPause, onQuests, mouseTex, cats, furTex}) {
    this.app = app; this.onQuests = onQuests; this.cats = cats || []; this.furTex = furTex; this.onRetry = onRetry; this.onNext = onNext; this.onMenu = onMenu; this.mouseTex = mouseTex;
    this.hud = new Container(); this.overlay = new Container(); this.overlay.visible = false;
    app.stage.addChild(this.hud, this.overlay);
    this.T = {
      retry: tex(170, 190, k => ART.button(k, 10, 10, 150, 150, '#FFD860', '#E8861A', iconRetry), 1.5),
      next: tex(230, 250, k => ART.button(k, 10, 10, 210, 210, '#A6EA62', '#3C9A1C', iconNext), 1.5),
      retryBig: tex(230, 250, k => ART.button(k, 10, 10, 210, 210, '#FFD860', '#E8861A', iconRetry), 1.5),
      pause: btnTex(150, 'blue', iconPause),
      menu: btnTex(170, 'blue', iconMenu),
      starOn: tex(260, 260, k => ART.star(k, 130, 134, 112, true)),
      starOff: tex(260, 260, k => ART.star(k, 130, 134, 112, false)),
      spark: tex(48, 48, k => { k.fillStyle = '#FFF6C0'; k.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 6 : 22; k.lineTo(24 + Math.cos(a) * r, 24 + Math.sin(a) * r); } k.fill(); }),
      confetti: tex(24, 14, k => { k.fillStyle = '#FFFFFF'; k.fillRect(0, 0, 24, 14); k.fillStyle = 'rgba(0,0,0,0.18)'; k.fillRect(0, 9, 24, 5); }),
      tuna: tex(220, 200, k => ART.can(k, 30, 40, 160, 130, {tuna: true, seed: 3})),
      // lata abierta: copete de atún en hojuelas asomando por la boca, con el borde delantero encima
      tunaOpen: tex(220, 200, k => {
        ART.can(k, 30, 40, 160, 130, {tuna: true, seed: 3});
        const cx = 110, cy = 49.6;
        k.beginPath(); k.ellipse(cx, cy, 76, 8, 0, 0, Math.PI * 2); k.fillStyle = '#3A3F48'; k.fill();
        k.save(); k.beginPath(); k.ellipse(cx, cy, 72, 7, 0, 0, Math.PI); k.lineTo(cx - 72, cy); k.ellipse(cx, cy, 72, 34, 0, Math.PI, Math.PI * 2); k.closePath();
        k.fillStyle = ART.lin(k, 0, cy - 34, 0, cy + 6, [[0, '#F7C9A8'], [0.55, '#E39A78'], [1, '#B8644A']]); k.fill(); k.clip();
        let sd = 7; const R = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
        for (let i = 0; i < 26; i++) { const a = Math.PI + R() * Math.PI, rr = R() * 0.95, x = cx + Math.cos(a) * 70 * rr, y = cy + Math.sin(a) * 32 * rr + 3;
          k.beginPath(); k.ellipse(x, y, 7 + R() * 7, 3 + R() * 2.5, (R() - 0.5) * 0.9, 0, Math.PI * 2); k.fillStyle = R() < 0.5 ? 'rgba(255,226,200,0.85)' : 'rgba(170,82,60,0.45)'; k.fill(); }
        k.beginPath(); k.ellipse(cx - 18, cy - 20, 22, 6, -0.15, 0, Math.PI * 2); k.fillStyle = 'rgba(255,255,255,0.45)'; k.fill();
        k.restore();
        k.beginPath(); k.ellipse(cx, cy, 72, 34, 0, Math.PI, Math.PI * 2); k.lineWidth = 3; k.strokeStyle = '#7A3A2A'; k.stroke();
        k.beginPath(); k.ellipse(cx, cy, 79, 9.6, 0, 0, Math.PI); k.lineWidth = 6; k.strokeStyle = '#DDE4EC'; k.stroke(); k.lineWidth = 2; k.strokeStyle = '#2E343C'; k.stroke();
      }),
      lid: tex(200, 70, k => {
        k.beginPath(); k.ellipse(100, 40, 80, 16, 0, 0, Math.PI * 2); k.fillStyle = ART.lin(k, 20, 24, 180, 56, [[0, '#F4F8FB'], [0.5, '#C2CCD6'], [1, '#7E8996']]); k.fill();
        k.lineWidth = 3; k.strokeStyle = '#2E343C'; k.stroke();
        k.beginPath(); k.ellipse(100, 40, 60, 11, 0, 0, Math.PI * 2); k.lineWidth = 2; k.strokeStyle = 'rgba(60,65,75,0.5)'; k.stroke();
        k.beginPath(); k.ellipse(100, 36, 22, 9, 0, 0, Math.PI * 2); k.lineWidth = 6; k.strokeStyle = '#2E343C'; k.stroke(); k.lineWidth = 3.5; k.strokeStyle = '#E8EEF4'; k.stroke(); // anillo
      }),
      heart: tex(60, 56, k => { k.beginPath(); k.moveTo(30, 50); k.bezierCurveTo(4, 32, 2, 10, 17, 7); k.bezierCurveTo(25, 5, 30, 12, 30, 17); k.bezierCurveTo(30, 12, 35, 5, 43, 7); k.bezierCurveTo(58, 10, 56, 32, 30, 50); k.closePath();
        k.fillStyle = ART.lin(k, 0, 6, 0, 50, [[0, '#FFA6C4'], [1, '#E8457A']]); k.fill(); k.lineWidth = 4; k.strokeStyle = '#1F2240'; k.stroke();
        k.beginPath(); k.ellipse(19, 17, 5, 3, -0.6, 0, Math.PI * 2); k.fillStyle = 'rgba(255,255,255,0.75)'; k.fill(); }),
      panel: tex(1180, 980, k => {
        ART.rr(k, 14, 34, 1152, 930, 90); k.fillStyle = '#14163A'; k.fill();                       // base 3D
        ART.rr(k, 14, 14, 1152, 920, 90); k.fillStyle = ART.lin(k, 0, 14, 0, 934, [[0, '#4B53B8'], [0.55, '#2E3488'], [1, '#232766']]); k.fill();
        k.lineWidth = 16; k.strokeStyle = '#1F2240'; k.stroke();
        ART.rr(k, 40, 40, 1100, 868, 70); k.lineWidth = 6; k.strokeStyle = 'rgba(255,255,255,0.14)'; k.stroke();
        ART.rr(k, 120, 640, 940, 150, 50); k.fillStyle = 'rgba(10,12,40,0.45)'; k.fill();          // marco del puntaje
      }),
    };
    // HUD: pausa (arriba a la izquierda, como AB2) + reintentar rápido + nombre del nivel
    this.hudPause = this.button(this.T.pause, () => onPause(), 0.54); this.hudPause.position.set(84, 92);
    this.hudRetry = this.button(this.T.retry, () => this.onRetry(), 0.54); this.hudRetry.position.set(234, 92);
    this.lvlName = txt('', 44, '#FFE27A'); this.lvlName.anchor.set(0, 0.5); this.lvlName.position.set(318, 88);
    this.hud.addChild(this.hudPause, this.hudRetry, this.lvlName);
    // salas del nivel (AB2): puntitos junto al nombre; hecha = dorada con palomita, actual = blanca que late, siguientes = oscuras
    this.roomDots = new Container(); this.roomDots.visible = false; this.hud.addChild(this.roomDots); this.roomPulse = 0;
    // overlay de resultados
    this.dim = new Graphics(); this.overlay.addChild(this.dim);
    this.box = new Container(); this.overlay.addChild(this.box);
    this.anims = []; this.t = 0; this.open = false; this.sparks = [];
    // cartel del nivel al empezar (durante el sobrevuelo): listón con el nombre que cae, rebota y se va hacia arriba
    this.ban = new Container(); this.ban.visible = false; app.stage.addChild(this.ban);
    this.banRib = new Sprite(tex(1100, 230, k => {
      const rib = (x, y, w, h, c1, c2) => { k.beginPath(); k.moveTo(x, y); k.lineTo(x + w, y); k.lineTo(x + w - 40, y + h / 2); k.lineTo(x + w, y + h); k.lineTo(x, y + h); k.lineTo(x + 40, y + h / 2); k.closePath(); k.fillStyle = ART.lin(k, 0, y, 0, y + h, [[0, c1], [1, c2]]); k.fill(); k.lineWidth = 10; k.strokeStyle = '#1F2240'; k.stroke(); };
      rib(10, 70, 230, 130, '#C0392B', '#8E2418'); rib(860, 70, 230, 130, '#C0392B', '#8E2418'); // puntas del listón (atrás)
      ART.rr(k, 140, 22, 820, 170, 30); k.fillStyle = '#1F2240'; k.fill();
      ART.rr(k, 140, 14, 820, 166, 30); k.fillStyle = ART.lin(k, 0, 14, 0, 180, [[0, '#FF7A5A'], [0.5, '#E8452C'], [1, '#B8301C']]); k.fill(); k.lineWidth = 10; k.strokeStyle = '#1F2240'; k.stroke();
      ART.rr(k, 165, 30, 770, 40, 18); k.fillStyle = 'rgba(255,255,255,0.22)'; k.fill();
    }, 1.5)); this.banRib.anchor.set(0.5); this.banRib.scale.set(1 / 1.5);
    this.banT = txt('', 92, '#FFFFFF'); this.banT.anchor.set(0.5); this.banT.y = -14;
    this.banS = txt('', 44, '#FFE27A'); this.banS.anchor.set(0.5); this.banS.y = 112;
    this.ban.addChild(this.banRib, this.banT, this.banS); this.banTime = -1;
  }
  // carta de GATO NUEVO (como cuando AB2 presenta un pájaro): la primera vez que un gato sube a la resortera, su cara con rayos,
  // nombre, poder y una mini-animación del poder en bucle; tocar en cualquier lado (o el botón) la cierra.
  card(name, onClose) {
    const INFO = {mako: ['BOLA DE PELOS', '#FF9A5A', 'TOCA LA PANTALLA EN EL AIRE\nY ¡EXPLOTA!'], omi: ['ESPONJADO', '#7AD8FF', 'TOCA EN EL AIRE: SE INFLA\nCOMO GLOBO Y EMPUJA TODO'], miu: ['CLAVADO', '#D9A0FF', 'TOCA EN EL AIRE: DA UNA VUELTA\nY SE CLAVA EN PICADA']};
    const ci = ['mako', 'omi', 'miu'].indexOf(name), c = this.cats[ci], info = INFO[name]; if (!c || !info) { onClose?.(); return; }
    this.closeCard(true);
    const R = this.cardRoot = new Container(), dim = new Graphics(), box = new Container(); R.addChild(dim, box); this.app.stage.addChild(R);
    dim.eventMode = 'static'; dim.on('pointertap', () => this.closeCard()); this.cardDim = dim; this.cardBox = box; this.cardT = 0; this.cardOn = onClose; this.cardOpen = true;
    if (!this.T.cardP) this.T.cardP = tex(1040, 1180, k => {
      ART.rr(k, 14, 34, 1012, 1130, 90); k.fillStyle = '#14163A'; k.fill();
      ART.rr(k, 14, 14, 1012, 1120, 90); k.fillStyle = ART.lin(k, 0, 14, 0, 1134, [[0, '#4B53B8'], [0.55, '#2E3488'], [1, '#232766']]); k.fill(); k.lineWidth = 16; k.strokeStyle = '#1F2240'; k.stroke();
      ART.rr(k, 40, 40, 960, 1068, 70); k.lineWidth = 6; k.strokeStyle = 'rgba(255,255,255,0.14)'; k.stroke();
      ART.rr(k, 90, 885, 860, 205, 46); k.fillStyle = 'rgba(10,12,40,0.45)'; k.fill(); });
    if (!this.T.rays) this.T.rays = tex(900, 900, k => { k.translate(450, 450); k.fillStyle = ART.rad(k, 0, 0, 0, 450, [[0, 'rgba(255,224,140,0.9)'], [0.6, 'rgba(255,180,90,0.3)'], [1, 'rgba(255,150,60,0)']]);
      for (let i = 0; i < 16; i++) { k.rotate(Math.PI / 8); if (i % 2) continue; k.beginPath(); k.moveTo(0, 0); k.lineTo(450, -62); k.lineTo(450, 62); k.closePath(); k.fill(); } });
    const panel = new Sprite(this.T.cardP); panel.anchor.set(0.5); panel.y = 40;
    const rays = new Sprite(this.T.rays); rays.anchor.set(0.5); rays.y = -160;
    const face = new Sprite(c.tex); face.anchor.set(c.ax, c.ay); face.y = -150;
    // listón rojo propio (como la cinta de AB2) montado sobre la orilla de arriba del panel, con el título encima
    const rib = new Sprite(this.banRib.texture); rib.anchor.set(0.5); rib.y = -528; rib.rotation = -0.03;
    const tag = txt('¡GATO NUEVO!', 84, '#FFFFFF'); tag.anchor.set(0.5); tag.y = -555; tag.rotation = -0.03;
    const nm = txt(name.toUpperCase(), 150, '#FFE27A'); nm.anchor.set(0.5); nm.y = 175;
    const pw = txt(info[0], 84, info[1]); pw.anchor.set(0.5); pw.y = 295;
    const ds = txt(info[2], 58, '#FFFFFF', 0.2); ds.anchor.set(0.5); ds.y = 455; ds.style.lineHeight = 74;
    const ok = this.button(this.T.next, () => this.closeCard(), 0.62); ok.position.set(0, 660);
    box.addChild(panel, rays, face, rib, tag, nm, pw, ds, ok);
    this.card_ = {panel, rays, face, rib, tag, nm, pw, ds, ok, c, name}; SFX.fanfare();
  }
  closeCard(silent) {
    if (!this.cardOpen) return; this.cardOpen = false; this.cardRoot.destroy({children: true}); this.cardRoot = null; this.card_ = null; this.sparks = this.sparks.filter(p => !p.s.destroyed);
    const cb = this.cardOn; this.cardOn = null; if (!silent) cb?.();
  }
  updateCard(dt) {
    const sw = this.app.screen.width, sh = this.app.screen.height, t = (this.cardT += dt), K = this.card_;
    this.cardDim.clear().rect(0, 0, sw, sh).fill({color: 0x0A0820, alpha: Math.min(0.6, t * 2.5)});
    const s = Math.min(sw / W, sh / H) * 0.94; this.cardBox.scale.set(s); this.cardBox.position.set(sw / 2, sh / 2 - 70 * s);
    const pop = (o, t0, sc = 1) => o.scale.set(sc * Math.max(0, backOut(clamp01((t - t0) / 0.38))));
    pop(K.panel, 0, 1);
    pop(K.rib, 0.1, 0.84 / 1.5); K.rib.y = -528 - 60 * (1 - clamp01((t - 0.1) / 0.3)) ** 2; pop(K.tag, 0.18); pop(K.nm, 0.3); pop(K.pw, 0.4); pop(K.ds, 0.5); pop(K.ok, 0.7, 0.62); if (t > 1.1) K.ok.scale.set(0.62 * (1 + Math.sin(t * 5) * 0.05));
    K.rays.rotation = t * 0.35; K.rays.alpha = clamp01((t - 0.2) * 3) * 0.85; K.rays.scale.set(0.75 + Math.sin(t * 2) * 0.03);
    // mini-animación del poder (ciclo de 2.4 s, la cara al centro)
    const v = Math.max(0, t - 0.25), u = v % 2.4, base = 0.8 * Math.min(1, backOut(clamp01(v / 0.45))); let sx = 1, sy = 1, x = 0, y = -150, rot = 0;
    if (K.name === 'mako') { // tiembla cada vez más y ¡PUF! (destello), reaparece
      if (u < 1.2) { rot = Math.sin(u * 50) * 0.08 * u; sx = sy = 1 + u * 0.08; }
      else if (u < 1.5) { const w = (u - 1.2) / 0.3; sx = sy = 1.1 + w * 0.6; K.face.alpha = 1 - w; if (!K.boomed) { K.boomed = true; this.burstAt(K, 0, -150); SFX.pop(); } }
      else { K.boomed = false; K.face.alpha = clamp01((u - 1.6) / 0.3); sx = sy = 1; }
    } else if (K.name === 'omi') { // se infla, aguanta y se desinfla
      const g = u < 0.25 ? backOut(u / 0.25, 2.5) : u < 1.3 ? 1 : u < 1.7 ? 1 - (u - 1.3) / 0.4 : 0;
      sx = sy = 1 + 0.55 * g; if (u > 0.25 && u < 1.3) { sx *= 1 + Math.sin(u * 20) * 0.02; sy *= 1 - Math.sin(u * 20) * 0.02; }
    } else { // loop hacia arriba y picada
      if (u < 0.9) { const a = u / 0.9 * Math.PI * 1.5; x = Math.sin(a) * 150; y = -150 - (1 - Math.cos(a)) * 80; rot = -a; } // (80: que no se meta en el listón)
      else if (u < 1.25) { const w = (u - 0.9) / 0.35; x = -150 + 150 * w; y = -230 + 200 * w * w; rot = Math.PI * 0.5 * (1 - w); sy = 1.15; sx = 0.88; }
      else if (u < 1.5) { const w = (u - 1.25) / 0.25; y = -150 + 120 * (1 - w); sx = 1 + 0.25 * (1 - w); sy = 1 - 0.25 * (1 - w); if (!K.slam) { K.slam = true; this.burstAt(K, 0, -20); } }
      else { K.slam = false; }
    }
    K.face.position.set(x, y); K.face.rotation = rot; K.face.scale.set(base * sx, base * sy);
    if (!this.open) this.updSparks(dt);
  }
  burstAt(K, x, y) { const keep = this.box; this.box = this.cardBox; this.burst(x, y); this.box = keep; }
  banner(title, sub) { this.banT.text = title; this.banS.text = sub || ''; this.banTime = 0; this.ban.visible = true;
    const k = Math.min(1, 720 / this.banT.width); this.banT.scale.set(k); this.banTop = this.ban.getLocalBounds().y; }
  hideBanner() { this.banTime = -1; this.ban.visible = false; }
  // botón gordito: se hunde al presionar y rebota al soltar
  button(t, cb, base = 1) { return makeButton(t, cb, base); }
  // b = {mod: textura|null, ring: color} en el reto del día → pastilla roja "RETO" (+ medallón del modificador) después del nombre/puntitos
  setLevelName(s, b = null) { this.lvlName.text = s;
    if (this.dayB) { this.dayB.destroy({children: true}); this.dayB = null; } if (!b) return;
    const c = new Container(), t = txt('RETO DEL DÍA', 30, '#FFFFFF', 0.2), pw = t.width + 40, pill = new Graphics().roundRect(0, -26, pw, 56, 28).fill(0x1F2240).roundRect(0, -30, pw, 56, 28).fill(0xE5341E).stroke({color: 0x1F2240, width: 6});
    t.anchor.set(0.5); t.position.set(pw / 2, -2); c.addChild(pill, t);
    if (b.mod) { const md = new Graphics().circle(0, 4, 36).fill(0x1F2240).circle(0, 0, 36).fill(b.ring).stroke({color: 0x1F2240, width: 6}), ic = new Sprite(b.mod);
      ic.anchor.set(0.5); ic.scale.set(60 / Math.max(b.mod.width, b.mod.height)); md.addChild(ic); md.position.set(pw + 30, -2); c.addChild(md); c.md = md; }
    this.hud.addChild(c); this.dayB = c; this.dayT = 0; }
  setRooms(n, i) {
    const C = this.roomDots; C.removeChildren().forEach(c => c.destroy()); C.visible = n > 1; if (n < 2) return;
    for (let k = 0; k < n; k++) {
      const g = new Graphics(), r = k === i ? 24 : 19;
      if (k > 0) g.roundRect(-60, -7, 38, 14, 7).fill({color: 0xBEC8FF, alpha: 0.5}).roundRect(-58, -5, 34, 10, 5).fill(k <= i ? 0xFFC93C : 0x1F2240);
      g.circle(0, 2, r + 6).fill({color: 0xBEC8FF, alpha: 0.5}).circle(0, 4, r).fill(0x1F2240); g.circle(0, 0, r).fill(k < i ? 0xFFC93C : k === i ? 0xFFFFFF : 0x4A5296).stroke({color: 0x1F2240, width: 6});
      if (k < i) g.moveTo(-9, 0).lineTo(-2, 8).lineTo(10, -8).stroke({color: 0x1F2240, width: 6, cap: 'round', join: 'round'});
      g.x = k * 72; C.addChild(g); g.cur = k === i;
    }
    this.roomPulse = 0.6;
  }
  hide() { this.overlay.visible = false; this.open = false; this.box.removeChildren().forEach(c => c.destroy()); this.anims = []; this.qCard = null; this.hud.visible = true; }

  // r = {win, stars, score, best, record, name, hasNext}
  show(r) {
    this.hide(); this.cans = []; this.confetti = []; this.open = true; this.overlay.visible = true; this.hud.visible = false; this.t = 0; this.r = r;
    const B = this.box, add = (o, x, y) => { o.position.set(x, y); B.addChild(o); return o; };
    const panel = add(new Sprite(this.T.panel), 0, 40); panel.anchor.set(0.5);
    const title = add(txt(r.final ? '¡JEFA VENCIDA!' : r.win ? '¡NIVEL SUPERADO!' : 'NIVEL FALLIDO', 104, r.win ? '#FFE27A' : '#FF8A6A'), 0, -440); title.anchor.set(0.5);
    const sub = add(txt(r.name, 50, '#C9D2FF'), 0, -350); sub.anchor.set(0.5);
    // animaciones: {o, t0, kind}
    const A = this.anims;
    A.push({o: panel, t0: 0, dur: 0.38, k: 'pop'}, {o: title, t0: 0.12, dur: 0.4, k: 'drop'}, {o: sub, t0: 0.25, dur: 0.3, k: 'pop'});
    // reto con modificador: su medallón a la izquierda del subtítulo (como en el calendario y el HUD)
    if (r.modTex) { const md = add(new Graphics().circle(0, 4, 38).fill(0x1F2240).circle(0, 0, 38).fill(r.modRing).stroke({color: 0x1F2240, width: 6}), -sub.width / 2 - 56, -352), ic = new Sprite(r.modTex);
      ic.anchor.set(0.5); ic.scale.set(62 / Math.max(r.modTex.width, r.modTex.height)); md.addChild(ic); md.rotation = -0.12; A.push({o: md, t0: 0.32, dur: 0.35, k: 'pop'}); }
    if (r.win) {
      // tres estrellas en arco (la de en medio más grande y más alta), caen una a una
      const pos = [[-300, -150, 0.85, -0.18], [0, -195, 1.05, 0], [300, -150, 0.85, 0.18]];
      pos.forEach(([x, y, s, rot], i) => {
        const off = add(new Sprite(this.T.starOff), x, y); off.anchor.set(0.5); off.scale.set(s); off.rotation = rot;
        A.push({o: off, t0: 0.3, dur: 0.3, k: 'pop', s});
        if (i < r.stars) { const on = add(new Sprite(this.T.starOn), x, y); on.anchor.set(0.5); on.rotation = rot; on.visible = false; A.push({o: on, t0: 0.9 + i * 0.55, dur: 0.42, k: 'star', s, i}); }
      });
      if (r.final && this.cats.length) {
        // final del juego: los 3 gatos festejan brincando detrás de una pila de latas de atún
        this.cats.forEach((c, i) => { const sp = add(new Sprite(c.tex), (i - 1) * 260, 70); sp.anchor.set(c.ax, c.ay);
          A.push({o: sp, t0: 0.55 + i * 0.12, dur: 0.45, k: 'pop', s: i === 1 ? 0.42 : 0.36, cheer: i, y0: i === 1 ? 60 : 78}); });
        [[-140, 120, 0.55, -0.2], [140, 120, 0.55, 0.2], [0, 132, 0.62, 0]].forEach(([x, y, s, rot], i) => { const t = add(new Sprite(this.T.tuna), x, y); t.anchor.set(0.5); t.rotation = rot; A.push({o: t, t0: 0.85 + i * 0.1, dur: 0.4, k: 'pop', s});
          this.cans.push({o: t, tOpen: 2.9 + i * 0.3, opened: false, peek: [], hearts: [], lid: null, hT: 0, s, r0: rot}); });
      } else {
        // la lata llega cerrada; después de las estrellas tiembla, ¡clic!, la tapa sale volando y dos gatos se asoman a olerla
        const pals = this.cats.length ? [...this.cats].sort(() => Math.random() - 0.5).slice(0, 2) : [];
        const peek = pals.map((c, i) => { const sp = add(new Sprite(c.tex), i ? 128 : -128, 30); sp.anchor.set(c.ax, c.ay); sp.c = c; sp.side = i ? 1 : -1; sp.scale.set(0); return sp; });
        const tuna = add(new Sprite(this.T.tuna), 0, 15); tuna.anchor.set(0.5); A.push({o: tuna, t0: 0.6, dur: 0.45, k: 'pop', s: 1});
        this.cans.push({o: tuna, tOpen: 0.9 + r.stars * 0.55 + 0.2, opened: false, peek, hearts: [], lid: null, hT: 0, s: 1});
        const tl = add(txt(r.daily ? (r.daily.first ? '¡RETO DEL DÍA CUMPLIDO!' : 'YA CUMPLISTE EL RETO DE HOY') : '¡ATÚN RECUPERADO!', 46, r.daily?.first ? '#A8F06A' : '#BDEBFF'), 0, 125); tl.anchor.set(0.5); A.push({o: tl, t0: 0.75, dur: 0.3, k: 'pop'});
      }
    } else {
      const M = r.mice && r.mice.total > 0 ? r.mice : null, close = M && M.left === 1 && M.total > 1, my = M ? -158 : -90;
      const m = add(new Sprite(this.mouseTex), 0, my); m.anchor.set(0.5); A.push({o: m, t0: 0.3, dur: 0.4, k: 'pop', s: M ? 1.0 : 1.45, laugh: true, y0: my});
      if (close) { // AB2: casi lo lograste → letrero amarillo que late
        const c1 = add(txt('¡TE FALTÓ POQUITO!', 64, '#FFE27A'), 0, -22); c1.anchor.set(0.5); A.push({o: c1, t0: 0.5, dur: 0.35, k: 'pop', pulse: true, s: 1});
        const c2 = add(txt('¡SOLO SE SALVÓ UN RATÓN!', 36, '#FFFFFF'), 0, 34); c2.anchor.set(0.5); A.push({o: c2, t0: 0.62, dur: 0.3, k: 'pop'});
      } else { const tl = add(txt(M ? (M.left === M.total ? (M.total > 1 ? '¡NO CAYÓ NI UN RATÓN!' : '¡EL RATÓN SE SALVÓ!') : `¡SE SALVARON ${M.left} RATONES!`) : '¡Los ratones se quedan con el atún!', 46, '#FFFFFF'), 0, M ? 10 : 115); tl.anchor.set(0.5); A.push({o: tl, t0: 0.5, dur: 0.3, k: 'pop'}); }
      if (M) { // fila: caídos (mareados, en gris, con palomita) y luego los que se salvaron (se ríen y brincan); el último de "poquito" con aro rojo que late
        const n = M.icons.length, gap = Math.min(112, 820 / Math.max(1, n - 1)), x0 = -gap * (n - 1) / 2, sc = Math.min(1, gap / 112) * 1.3;
        M.icons.forEach((ic, i) => { const g = add(new Container(), x0 + i * gap, 140), sp = new Sprite(ic.tex); sp.anchor.set(0.5, 0.58);
          if (ic.dead) { sp.tint = 0x8A8AA6; sp.alpha = 0.72; const ok = new Graphics().circle(0, 3, 15).fill(0x1F2240).circle(0, 0, 15).fill(0x4CC22A).stroke({color: 0x1F2240, width: 4})
            .moveTo(-7, 0).lineTo(-2, 6).lineTo(8, -6).stroke({color: 0xFFFFFF, width: 4.5, cap: 'round', join: 'round'}); ok.position.set(24, 22); g.addChild(sp, ok); }
          else { if (close) { const ring = new Graphics().circle(0, 0, 40).fill({color: 0xE5341E, alpha: 0.45}).circle(0, 0, 40).stroke({color: 0xFF5A3C, width: 7}); g.addChild(ring); g.ring = ring; } g.addChild(sp); }
          A.push({o: g, t0: 0.7 + i * (ic.dead ? 0.07 : 0.14) + (ic.dead ? 0 : 0.15), dur: 0.3, k: 'pop', s: sc * (ic.dead ? 0.9 : close ? 1.2 : 1.05), mrow: !ic.dead, y0: 140, ph: i * 0.7}); });
      }
    }
    // AB2: premio ganado (hechizo de estambre por 3 estrellas sin usar hechizo) — sale al lado de la lata con chispas y se mece
    if (r.win && r.reward) { const g = add(new Container(), 400, 40), y = new Sprite(r.reward); y.anchor.set(0.5); y.scale.set(r.rewardName === 'GLOBOS' ? 0.72 : r.rewardName === 'CHILE' ? 0.8 : 0.95); y.rotation = 0.15;
      const p1 = txt('+' + (r.rewardN || 1), 64, '#FFE27A'); p1.anchor.set(0.5); p1.position.set(r.rewardName === 'GLOBOS' ? 78 : 62, r.rewardName === 'GLOBOS' ? -62 : -52); const nm = txt(r.rewardName || 'ESTAMBRE', 34, {GLOBOS: '#FFC8DC', CHILE: '#FFC9A8', VENTISCA: '#CDEFFF', ZARPAZO: '#FFE2B8'}[r.rewardName] || '#E2CCFF'); nm.anchor.set(0.5); nm.position.set(0, 92);
      g.addChild(y, p1, nm); A.push({o: g, t0: 0.9 + r.stars * 0.55 + 0.45, dur: 0.45, k: 'pop', s: 1, reward: true}); }
    // LATA DORADA atrapada en este intento: insignia con halo que gira, a la derecha (debajo del premio si lo hay); 'new' = recién encontrada
    if (r.win && r.gold && r.goldTex && !r.final) { const g = add(new Container(), 405, r.reward ? 215 : 40), h = new Sprite(r.goldGlow), c = new Sprite(r.goldTex);
      h.anchor.set(0.5); h.scale.set(1.5); h.blendMode = 'add'; h.hk = r.reward ? 0.75 : 1; c.anchor.set(0.5); c.scale.set(r.reward ? 0.72 : 0.95); c.rotation = -0.12; c.y = r.reward ? -8 : 0;
      const t = txt(r.gold === 'new' ? '¡LATA DORADA!' : 'LATA DORADA', r.reward ? 30 : 34, r.gold === 'new' ? '#FFE27A' : '#E8D9A8'); t.anchor.set(0.5); t.y = r.reward ? 52 : 74;
      g.addChild(h, c, t); A.push({o: g, t0: 0.9 + r.stars * 0.55 + (r.reward ? 0.75 : 0.45), dur: 0.45, k: 'pop', s: 1, reward: true, y0: r.reward ? 215 : 40, halo: h}); }
    // MECHONES (nivel de cada gato, AB2): columna a la izquierda del panel; las barras se llenan después de las estrellas y al llenarse ¡NIVEL n!
    this.furRows = []; this.furFin = null;
    if (r.win && r.fur && r.fur.length && this.cats.length) {
      const t0 = 0.9 + r.stars * 0.55 + 0.35, X = -470, BW = 190, Y0 = r.final ? -40 : 26 + (3 - r.fur.length) * 33;
      // jefa vencida: los 3 gatos llenan el panel → los mechones van en su tarjetita afuera, a la izquierda (espejo de MISIONES; updFur la acomoda)
      const n0 = B.children.length; if (r.final) { const H = 110 + r.fur.length * 66, bg = add(new Graphics().roundRect(-100, Y0 - 82, 340, H, 30).fill({color: 0x0A0B22, alpha: 0.55}).roundRect(-100, Y0 - 92, 340, H, 30).fill(0x2C3184).stroke({color: 0x1F2240, width: 8}), X, 0); A.push({o: bg, t0: t0 - 0.15, dur: 0.35, k: 'pop'}); }
      const hd = add(txt('MECHONES', 28, '#FFD9A8'), X - 75, Y0 - 58); hd.anchor.set(0, 0.5);
      if (this.furTex) { const ic = add(new Sprite(this.furTex), X - 75 + hd.width + 28, Y0 - 62); ic.anchor.set(0.5); ic.rotation = 0.2; A.push({o: ic, t0: t0, dur: 0.35, k: 'pop', s: 0.36}); } A.push({o: hd, t0: t0 - 0.1, dur: 0.3, k: 'pop'});
      r.fur.forEach((f, j) => { const row = add(new Container(), X, Y0 + j * 66), c = this.cats[f.i];
        const face = new Sprite(c.tex); face.anchor.set(c.ax, c.ay); face.scale.set(0.15); face.position.set(-34, 14); row.addChild(face);
        const bg = new Graphics().roundRect(10, 2, BW, 24, 12).fill(0x14163A).stroke({color: 0x0A0B22, width: 4}); row.addChild(bg);
        const fill = new Graphics(); row.addChild(fill);
        const lvT = txt('', 30, '#FFFFFF'); lvT.anchor.set(0, 0.5); lvT.position.set(12, -20); row.addChild(lvT);
        const plus = txt('+' + f.n, 30, '#FFE27A'); plus.anchor.set(1, 0.5); plus.position.set(BW + 10, -20); row.addChild(plus);
        const F = {row, fill, lvT, face, f, t0: t0 + 0.2 + j * 0.22, BW, lv: 0, cur: f.from, pop: 0};
        this.furRows.push(F); this.furDraw(F); A.push({o: row, t0: t0 + j * 0.12, dur: 0.35, k: 'pop'}); });
      if (r.final) this.furFin = B.children.slice(n0).map(o => ({o, dx: o.x - X}));
    }
    // MISIONES (AB2): tarjeta que entra por la derecha, fuera del panel, con las misiones que avanzaron en este intento; las barritas se llenan
    // después de las estrellas y si una se cumple: barra verde, palomita que salta, chispas y campanita. Las de la semana van en morado con cofrecito.
    this.qCard = null;
    if (r.quests && r.quests.length) {
      const CW = 340, RH = 116, FH = r.onQuests !== false && this.onQuests ? 58 : 0, CH = 74 + r.quests.length * RH + 6 + FH, qc = add(new Container(), 610, 40 - CH / 2), t0 = r.win ? 0.9 + r.stars * 0.55 + 0.55 : 1.3;
      qc.addChild(new Graphics().roundRect(0, 10, CW, CH, 30).fill({color: 0x0A0B22, alpha: 0.55}).roundRect(0, 0, CW, CH, 30).fill(0x2C3184).stroke({color: 0x1F2240, width: 8})
        .roundRect(8, 8, CW - 16, CH - 16, 23).stroke({color: 0x5660C8, width: 3, alpha: 0.8}));
      const hd = txt('MISIONES', 38, '#FFE27A'); hd.anchor.set(0.5); hd.position.set(CW / 2, 40); qc.addChild(hd);
      const rows = r.quests.map((q, j) => { const y = 72 + j * RH, row = new Container(); row.position.set(0, y); qc.addChild(row);
        const bg = new Graphics().roundRect(14, 0, CW - 28, RH - 10, 20).fill(q.wk ? 0x5A3596 : 0x222866).stroke({color: q.wk ? 0x2A1650 : 0x161A48, width: 4}); row.addChild(bg);
        const flash = new Graphics().roundRect(14, 0, CW - 28, RH - 10, 20).fill(0xA8F06A); flash.alpha = 0; flash.blendMode = 'add'; row.addChild(flash);
        let ic = null; if (r.qIcon) { ic = r.qIcon(q.o); ic.scale.set(0.37); ic.position.set(60, (RH - 10) / 2); row.addChild(ic); }
        if (q.wk && r.chest) { const ch = new Sprite(r.chest); ch.anchor.set(0.5); ch.scale.set(0.15 / 1.5 * 0.9); ch.position.set(30, 18); ch.rotation = -0.15; row.addChild(ch); }
        const tt = new Text({text: q.txt, style: {fontFamily: 'Luckiest Guy', fontSize: 21, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 4, join: 'round'}, wordWrap: true, wordWrapWidth: 205, lineHeight: 23, align: 'left'}});
        tt.position.set(106, 8); row.addChild(tt); if (tt.height > 52) tt.scale.set(52 / tt.height);
        const BX = 106, BY = RH - 44, BW = CW - 28 - BX - 4, bar = new Graphics().roundRect(BX, BY, BW, 26, 13).fill(0x14163A).stroke({color: 0x0A0B22, width: 4}); row.addChild(bar);
        const fill = new Graphics(); row.addChild(fill);
        const cnt = txt('', 22, '#FFFFFF', 0.2); cnt.anchor.set(0.5); cnt.position.set(BX + BW / 2, BY + 13); row.addChild(cnt);
        const ok = new Graphics().circle(0, 4, 24).fill(0x1F2240).circle(0, 0, 24).fill(0x4CC22A).stroke({color: 0x1F2240, width: 5}).moveTo(-11, 0).lineTo(-3, 9).lineTo(12, -9).stroke({color: 0xFFFFFF, width: 7, cap: 'round', join: 'round'});
        ok.position.set(88, RH - 32); ok.scale.set(0); row.addChild(ok);
        const R = {q, row, fill, cnt, ok, ic, flash, BX, BY, BW, cur: q.p0, t0: t0 + 0.45 + j * 0.4, done: false, pop: 0, cTick: -1};
        this.qDraw(R); return R; });
      // pie: la tarjeta se toca para abrir MISIONES (AB2); si hay algo por cobrar, pastilla verde ¡COBRAR! que late con puntito rojo
      let pill = null;
      if (FH) { const ready = r.qReady > 0, fy = CH - FH / 2 - 10; pill = new Container(); pill.position.set(CW / 2, fy); qc.addChild(pill);
        const PW = ready ? 230 : 250; pill.addChild(new Graphics().roundRect(-PW / 2, -20, PW, 46, 23).fill(ready ? 0x2A7A12 : 0x161A48).roundRect(-PW / 2, -24, PW, 46, 23).fill(ready ? 0x6CD23A : 0x3A4196).stroke({color: 0x1F2240, width: 4})
          .roundRect(-PW / 2 + 12, -19, PW - 24, 10, 5).fill({color: 0xFFFFFF, alpha: 0.3}));
        const pt = txt(ready ? '¡COBRAR!' : 'VER MISIONES ›', ready ? 28 : 22, '#FFFFFF', 0.2); pt.anchor.set(0.5); pt.y = -1; pill.addChild(pt);
        if (ready) { const dot = new Graphics().circle(0, 2, 15).fill(0x7A1010).circle(0, 0, 15).fill(0xE5341E).stroke({color: 0x1F2240, width: 4}); dot.position.set(PW / 2 - 6, -22); pill.addChild(dot);
          const bang = txt('!', 22, '#FFFFFF', 0.1); bang.anchor.set(0.5); bang.position.set(PW / 2 - 6, -22); pill.addChild(bang); }
        pill.ready = ready;
        qc.eventMode = 'static'; qc.cursor = 'pointer'; qc.hitArea = {contains: (x, y) => x >= 0 && x <= CW && y >= 0 && y <= CH};
        qc.on('pointerdown', e => { e.stopPropagation(); if (qc.alpha < 0.9) return; qc.pressed = true; SFX.unlockAudio?.(); SFX.click?.(); this.qCard && (this.qCard.sink = 1); });
        qc.on('pointerupoutside', () => { qc.pressed = false; });
        qc.on('pointerup', e => { e.stopPropagation(); if (!qc.pressed) return; qc.pressed = false; this.onQuests?.(r.qTab || 'day'); }); }
      this.qCard = {o: qc, rows, t0, CW, CH, pill, sink: 0, y0: qc.y}; qc.alpha = 0;
    }
    // puntaje que cuenta
    this.scoreTxt = add(txt('0', 110, '#FFFFFF'), 0, 262); this.scoreTxt.anchor.set(0.5); A.push({o: this.scoreTxt, t0: 0.35, dur: 0.3, k: 'pop'});
    this.bestTxt = add(txt(r.daily ? (r.win ? (r.daily.first ? (r.daily.streak > 1 ? `¡RACHA DE ${r.daily.streak} DÍAS SEGUIDOS!` : '¡VUELVE MAÑANA POR OTRO RETO!') : 'EL PREMIO DEL RETO ES UNO AL DÍA') : '¡INTÉNTALO OTRA VEZ!') : r.record ? '¡NUEVO RÉCORD!' : `MEJOR: ${r.best.toLocaleString('en-US')}`, 42, r.daily ? '#FFE2B8' : r.record ? '#A8F06A' : '#C9D2FF'), 0, 392); this.bestTxt.anchor.set(0.5);
    A.push({o: this.bestTxt, t0: r.win ? 0.9 + r.stars * 0.55 + 0.2 : 1.0, dur: 0.35, k: 'pop'});
    // botones
    const tb = r.win ? 0.9 + r.stars * 0.55 + 0.35 : 1.2;
    // menú (niveles) · reintentar · siguiente; el principal late
    const btns = r.win && r.hasNext
      ? [[this.T.menu, this.onMenu, 0.62, -330], [this.T.retryBig, this.onRetry, 0.72, -95], [this.T.next, this.onNext, 0.9, 185, true]]
      : [[this.T.menu, this.onMenu, 0.62, -150], [this.T.retryBig, this.onRetry, 0.9, 110, true]];
    btns.forEach(([t, cb, s, x, pulse], i) => { const b = add(this.button(t, () => cb(), s), x, 625); A.push({o: b, t0: tb + i * 0.1, dur: 0.35, k: 'pop', s, pulse}); });
    A.forEach(a => { a.s = a.s ?? 1; if (a.k !== 'star') a.o.scale.set(0); });
    this.sparks = [];
  }
  // al volver de MISIONES: si ya no queda nada por cobrar, la pastilla pasa a "VER MISIONES"
  qRefresh(ready, isClaimed) { const C = this.qCard; if (!C) return;
    if (isClaimed) for (const R of C.rows) if (!R.claimed && isClaimed(R.q.wk, R.q.i)) { R.claimed = true; R.cnt.text = '¡COBRADA!'; R.cnt.style.fill = '#FFE27A'; R.row.alpha = 0.8; }
    const P = C.pill; if (!P || P.ready === ready > 0) return; const pt = P.children.find(c => c.text != null); if (!ready) { P.children.slice(1).forEach(c => { if (c !== pt) c.visible = false; }); pt.text = '¡COBRADO!'; pt.style.fill = '#A8F06A'; P.ready = false; } }
  qDraw(R) { const {q, fill, cnt, BX, BY, BW} = R, k = Math.min(1, R.cur / q.n), dn = R.cur >= q.n - 1e-6; fill.clear();
    if (k > 0.005) fill.roundRect(BX + 2, BY + 2, Math.max(22, (BW - 4) * k), 22, 11).fill(dn ? 0x4CC22A : q.wk ? 0xFF9A3C : 0x7AD84A).roundRect(BX + 7, BY + 4, Math.max(10, (BW - 14) * k), 6, 3).fill({color: 0xFFFFFF, alpha: 0.4});
    const v = dn ? q.n : Math.floor(R.cur + 1e-6); if (v !== R.cTick && !R.claimed) { R.cTick = v; cnt.text = dn ? '¡LISTA!' : `${v}/${q.n}`; cnt.style.fill = dn ? '#E9FFD0' : '#FFFFFF'; } }
  updQuests(t, dt) { const C = this.qCard; if (!C) return; const sw = this.app.screen.width, s = this.box.scale.x, hw = sw / 2 / s;
    const u = clamp01((t - C.t0) / 0.5), x0 = Math.min(610, hw - 14 - C.CW); C.o.alpha = Math.min(1, u * 4); C.o.x = x0 + (1 - backOut(u, 1.6)) * (hw - x0 + 40);
    if (u > 0 && !C.wh) { C.wh = true; SFX.whoosh?.(); }
    C.sink = Math.max(0, C.sink - dt * 6); const sk = C.o.pressed ? 0.95 : 1 - 0.05 * C.sink; C.o.scale.set(sk); C.o.x += C.CW * (1 - sk) / 2; C.o.y = C.y0 + C.CH * (1 - sk) / 2;
    if (C.pill) { const P = C.pill; P.scale.set(P.ready ? 1 + 0.07 * Math.max(0, Math.sin(t * 6)) : 1); if (!P.ready) P.alpha = 0.75 + 0.25 * Math.sin(t * 3); }
    for (const R of C.rows) { const v = clamp01((t - R.t0) / 0.85), e = 1 - Math.pow(1 - v, 2), cur = R.q.p0 + (R.q.p1 - R.q.p0) * e;
      if (v > 0 && Math.abs(cur - R.cur) > 1e-4) { const prev = Math.floor(R.cur); R.cur = cur; this.qDraw(R); if (Math.floor(cur) !== prev && (!R.tick || t - R.tick > 0.08)) { R.tick = t; SFX.pop?.(); } }
      if (!R.done && R.cur >= R.q.n - 1e-6) { R.done = true; R.pop = 0.6; SFX.star(2); this.burst(C.o.x + 88, C.o.y + R.row.y + 84); }
      if (R.done) { R.pop = Math.max(0, R.pop - dt); const p = R.pop / 0.6; R.ok.scale.set(Math.max(0, backOut(clamp01(1 - p), 2.6)) * (1 + 0.06 * Math.sin(t * 5)));
        R.flash.alpha = 0.45 * p; R.cnt.scale.set(1 + Math.sin(p * Math.PI) * 0.35); if (R.ic) { R.ic.y = (116 - 10) / 2 - Math.sin(p * Math.PI) * 18; R.ic.rotation = Math.sin(p * Math.PI * 2) * 0.15; } } } }
  furLvOf(xp, X) { let l = 1; while (l < X.length && xp >= X[l]) l++; return l; }
  furDraw(F) { const X = F.f.xp, l = this.furLvOf(F.cur, X), max = l >= X.length, a = X[l - 1], b = X[l] ?? a, k = max ? 1 : (F.cur - a) / (b - a);
    if (l !== F.lv) { if (F.lv) { F.pop = 0.45; SFX.star(2); this.burst(F.row.x + 100, F.row.y); } F.lv = l; F.lvT.text = max ? 'NIVEL MÁX' : (F.lv0 ? '¡NIVEL ' + l + '!' : 'NIVEL ' + l); F.lvT.style.fill = max ? '#FFB020' : F.lv0 ? '#A8F06A' : '#FFFFFF'; } F.lv0 = F.lv0 || l;
    F.fill.clear(); if (k > 0.01) F.fill.roundRect(12, 4, (F.BW - 4) * k, 20, 10).fill(max ? 0xFFB020 : 0xFFC46A).roundRect(16, 6, Math.max(0, (F.BW - 12) * k), 6, 3).fill({color: 0xFFFFFF, alpha: 0.45}); }
  updFur(t, dt) { if (this.furFin) { const x = -Math.min(868, this.app.screen.width / 2 / this.box.scale.x - 114); for (const q of this.furFin) q.o.x = x + q.dx; }
    for (const F of this.furRows || []) { const u = clamp01((t - F.t0) / 0.9), e = 1 - Math.pow(1 - u, 2), cur = F.f.from + (F.f.to - F.f.from) * e;
      if (u > 0 && Math.abs(cur - F.cur) > 0.01) { F.cur = cur; this.furDraw(F); if (!F.tick || t - F.tick > 0.09) { F.tick = t; SFX.pop?.(); } }
      if (F.pop > 0) { F.pop = Math.max(0, F.pop - dt); const p = F.pop / 0.45; F.lvT.scale.set(1 + Math.sin(p * Math.PI) * 0.5); F.face.y = 14 - Math.sin(p * Math.PI) * 26; F.face.rotation = Math.sin(p * Math.PI * 2) * 0.2; } } }
  updateCan(c, t, dt) {
    const u = t - c.tOpen, o = c.o, S = c.s, r0 = c.r0 || 0;
    if (u < 0 && u > -0.4) { const w = 1 + u / 0.4; o.rotation = r0 + Math.sin(t * 46) * 0.07 * w; o.scale.set(S * (1 + w * 0.04), S * (1 - w * 0.04)); } // tiembla antes de abrirse
    if (u >= 0 && !c.opened) {
      c.opened = true; o.texture = this.T.tunaOpen; o.rotation = r0; SFX.canOpen(); this.burst(o.x, o.y - 40 * S);
      const l = new Sprite(this.T.lid); l.anchor.set(0.5); l.position.set(o.x, o.y - 50 * S); l.scale.set(S); this.box.addChild(l); c.lid = {s: l, vx: (o.x < 0 ? -1 : 1) * 330, vy: -1250, w: 11, sc: S};
    }
    if (!c.opened) return;
    const k = Math.exp(-u * 7); o.scale.set(S * (1 - Math.sin(u * 22) * 0.16 * k), S * (1 + Math.sin(u * 22) * 0.2 * k)); // rebote elástico al abrirse
    if (c.lid) { const L = c.lid; L.vy += 2600 * dt; L.s.x += L.vx * dt; L.s.y += L.vy * dt; L.s.rotation += L.w * dt; L.s.scale.y = L.sc * Math.cos(u * 9);
      L.s.alpha = Math.min(1, Math.max(0, 1.3 - u)); if (u > 1.3) { L.s.destroy(); c.lid = null; } }
    // corazoncitos que suben como aroma
    if ((c.hT -= dt) <= 0 && c.hearts.length < 9) { c.hT = u < 0.5 ? 0.09 : 0.5; const h = new Sprite(this.T.heart); h.anchor.set(0.5);
      h.position.set(o.x + (Math.random() - 0.5) * 110 * S, o.y - 55 * S); this.box.addChild(h); c.hearts.push({s: h, a: 0, ph: Math.random() * 6, sz: 0.45 + Math.random() * 0.35}); }
    for (let i = c.hearts.length - 1; i >= 0; i--) { const h = c.hearts[i]; h.a += dt; h.s.y -= (120 + 60 * h.sz) * dt; h.s.x += Math.sin(h.a * 4 + h.ph) * 40 * dt;
      const sc = h.sz * Math.min(1, h.a * 5); h.s.scale.set(sc); h.s.rotation = Math.sin(h.a * 4 + h.ph) * 0.25; h.s.alpha = 1 - Math.max(0, (h.a - 0.6) / 0.5);
      if (h.a > 1.1) { h.s.destroy(); c.hearts.splice(i, 1); } }
    // gatos que se asoman por los lados, se inclinan hacia la lata y husmean (parpadeo lento = cara de gusto)
    c.peek.forEach((p, i) => { const v = u - 0.12 - i * 0.12; if (v < 0) return; const pv = backOut(clamp01(v / 0.4), 2.2);
      const sn = Math.sin(v * 9) * 0.03 * (v > 0.4); p.scale.set(0.3 * pv * (1 - sn), 0.3 * pv * (1 + sn)); p.rotation = -p.side * (0.32 + Math.sin(v * 2.2) * 0.05);
      p.x = p.side * (136 - 18 * Math.min(1, v * 2)); p.y = 30 - 26 * pv - Math.abs(Math.sin(v * 3)) * 6;
      p.texture = (v % 2.4) > 1.7 && p.c.blink ? p.c.blink : p.c.tex; });
  }
  addConfetti(x, y, vx, vy) {
    const C = [0xFFE27A, 0xFF7A8A, 0x7AD8FF, 0xA8F06A, 0xFFB04A, 0xD9A0FF], c = new Sprite(this.T.confetti); c.anchor.set(0.5); c.tint = C[Math.floor(Math.random() * C.length)];
    c.position.set(x, y); this.box.addChild(c); this.confetti.push({s: c, vx, vy, vt: 160 + Math.random() * 170, w: Math.random() * 6, ph: Math.random() * 6, sz: 0.8 + Math.random() * 0.8});
  }
  // AB2: al caer la 3.ª estrella, dos cañonazos de confeti desde las esquinas de abajo hacia el centro
  confettiPop() {
    this.confetti = this.confetti || []; const sw = this.app.screen.width, sh = this.app.screen.height, s = this.box.scale.x, hw = sw / 2 / s, hh = sh / 2 / s;
    for (const side of [-1, 1]) for (let i = 0; i < 55; i++) { const a = -Math.PI / 2 - side * (0.28 + Math.random() * 0.42), v = 1500 + Math.random() * 1300;
      this.addConfetti(side * (hw - 40), hh + 10, Math.cos(a) * v, Math.sin(a) * v); }
    SFX.pop(); setTimeout(() => SFX.pop(), 70); SFX.whoosh?.();
  }
  burst(x, y) {
    for (let i = 0; i < 14; i++) {
      const s = new Sprite(this.T.spark); s.anchor.set(0.5); s.position.set(x, y); const a = Math.random() * 6.28, v = 300 + Math.random() * 500;
      s.scale.set(0.6 + Math.random() * 0.9); this.box.addChild(s); this.sparks.push({s, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0});
    }
  }
  update(dt) {
    const sw = this.app.screen.width, sh = this.app.screen.height;
    const hs = Math.min(sw / W, sh / H) * 1.25; this.hud.scale.set(hs);
    bounceButtons(this.hud.children, dt);
    if (this.dayB) { const x0 = this.roomDots.visible ? this.roomDots.x + (this.roomDots.children.length - 1) * 72 + 52 : this.lvlName.x + this.lvlName.width + 30;
      this.dayB.position.set(x0, 90); this.dayT += dt; if (this.dayB.md) this.dayB.md.rotation = 0.12 * Math.sin(this.dayT * 2.2); }
    if (this.roomDots.visible) { this.roomDots.position.set(this.lvlName.x + this.lvlName.width + 56, 92); this.roomPulse = Math.max(0, this.roomPulse - dt); this.rt = (this.rt || 0) + dt;
      for (const g of this.roomDots.children) g.scale.set(g.cur ? 1 + 0.08 * Math.sin(this.rt * 6) + this.roomPulse * 0.8 * Math.sin(this.roomPulse * 18) : 1); }
    if (this.banTime >= 0) {
      const bt = (this.banTime += dt), s = Math.min(sw / W, sh / H) * 1.25;
      // entra cayendo con rebote (0.2–0.65 s), se queda, y sale hacia arriba acelerando (2.4–2.8 s)
      const uin = clamp01((bt - 0.2) / 0.45), uout = clamp01((bt - 2.4) / 0.4);
      this.ban.scale.set(s * (0.6 + 0.4 * backOut(uin)));
      // no tapa el Destructómetro (HUD arriba a la der., base a 268+45 u del HUD): baja lo justo para librarlo
      const y0 = Math.max(sh * 0.3, 313 * hs + 14 - (this.banTop || -90) * s);
      this.ban.position.set(sw / 2, y0 - (1 - backOut(uin, 1.2)) * sh * 0.25 - uout * uout * sh * 0.6);
      this.ban.alpha = Math.min(1, uin * 3) * (1 - uout); this.ban.rotation = (1 - uin) * -0.08;
      if (bt > 2.85) this.hideBanner();
    }
    if (this.cardOpen) this.updateCard(dt);
    if (!this.open) return;
    this.t += dt; const t = this.t;
    this.dim.clear().rect(0, 0, sw, sh).fill({color: 0x0A0820, alpha: Math.min(0.62, t * 2)});
    // el contenido del panel va de y≈-505 (título) a y≈+770 (base de los botones): se centra esa caja y cabe completa
    const s = Math.min(Math.min(sw / W, sh / H) * 1.05, sh * 0.97 / 1275); this.box.scale.set(s); this.box.position.set(sw / 2, sh / 2 - 132 * s);
    for (const a of this.anims) {
      const u = (t - a.t0) / a.dur;
      if (u < 0) continue;
      if (a.k === 'pop') { a.o.scale.set(a.s * Math.max(0, backOut(clamp01(u)))); }
      else if (a.k === 'drop') { a.o.scale.set(1); a.o.y = -440 - 300 * (1 - backOut(clamp01(u), 1.4)); }
      else if (a.k === 'star') {
        // la estrella cae grande desde arriba, se asienta con rebote, campanita y chispas
        a.o.visible = true; const v = clamp01(u);
        a.o.scale.set(a.s * (2.6 - 1.6 * backOut(v, 2.4))); a.o.alpha = Math.min(1, v * 3);
        if (u >= 1 && !a.done) { a.done = true; SFX.star(a.i); this.burst(a.o.x, a.o.y); if (a.i === 2) this.confettiPop(); }
      }
      if (u >= 1 && a.reward) { if (!a.done) { a.done = true; SFX.pop(); SFX.star(2); this.burst(a.o.x, a.o.y); } a.o.rotation = Math.sin((t - a.t0) * 2.6) * 0.07; a.o.y = (a.y0 ?? 40) - Math.abs(Math.sin((t - a.t0) * 2.6)) * 10; if (a.halo) { a.halo.alpha = 0.65 + 0.35 * Math.sin((t - a.t0) * 4); a.halo.scale.set((1.45 + 0.12 * Math.sin((t - a.t0) * 4)) * (a.halo.hk || 1)); } }
      if (u > 1 && a.pulse) a.o.scale.set(a.s * (1 + Math.sin((t - a.t0) * 5) * 0.045));
      if (u > 1 && a.cheer != null) { const c = (t * 1.6 + a.cheer * 0.33) % 1, h = c < 0.45 ? Math.sin(c / 0.45 * Math.PI) : 0;
        a.o.y = a.y0 - h * 70; const sq = c < 0.45 ? 1 + h * 0.06 : 1 - Math.sin((c - 0.45) / 0.55 * Math.PI) * 0.07; a.o.scale.set(a.s / Math.sqrt(sq), a.s * sq); a.o.rotation = h * (a.cheer - 1) * 0.12; }
      if (u > 1 && a.laugh) { a.o.rotation = Math.sin(t * 14) * 0.06; a.o.y = (a.y0 ?? -90) - Math.abs(Math.sin(t * 7)) * 18; }
      if (u > 1 && a.mrow) { const h = Math.abs(Math.sin(t * 6 + a.ph)); a.o.y = a.y0 - h * 12; a.o.rotation = Math.sin(t * 12 + a.ph) * 0.08; if (a.o.ring) { const k = 1 + 0.12 * Math.sin(t * 7); a.o.ring.scale.set(k); a.o.ring.alpha = 0.7 + 0.3 * Math.sin(t * 7); } }
    }
    for (const c of this.cans) this.updateCan(c, t, dt);
    this.updFur(t, dt); this.updQuests(t, dt);
    // puntaje cuenta de 0 al total
    const cu = clamp01((t - 0.4) / 1.1); this.scoreTxt.text = Math.round(this.r.score * (1 - Math.pow(1 - cu, 3))).toLocaleString('en-US');
    if (this.confetti) { // confeti: cae sin parar sobre el panel final; en 3 estrellas sale disparado de las esquinas (cañones)
      const hw = sw / 2 / s, hh = sh / 2 / s;
      if (this.r.final && t > 0.5 && this.confetti.length < 90) for (let i = 0; i < 2; i++) this.addConfetti((Math.random() - 0.5) * hw * 2, -hh - 20, 0, 180 + Math.random() * 160);
      for (let i = this.confetti.length - 1; i >= 0; i--) { const c = this.confetti[i]; c.ph += dt * (3 + c.w);
        // arrastre fuerte: sube disparado, frena y baja meciéndose a velocidad terminal (como papelito)
        c.vx *= Math.exp(-2.6 * dt); c.vy = c.vy < c.vt ? Math.min(c.vt, c.vy + 2200 * dt) : c.vy + (c.vt - c.vy) * Math.min(1, dt * 3);
        c.s.y += c.vy * dt; c.s.x += (c.vx + Math.sin(c.ph) * 60) * dt; c.s.rotation = c.ph * 0.7; c.s.scale.set(c.sz * Math.cos(c.ph), c.sz);
        if (c.s.y > hh + 30) { c.s.destroy(); this.confetti.splice(i, 1); } }
    }
    this.updSparks(dt);
  }
  updSparks(dt) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i]; p.t += dt; p.vx *= 0.93; p.vy = p.vy * 0.93 + 900 * dt; p.s.x += p.vx * dt; p.s.y += p.vy * dt; p.s.rotation += dt * 6; p.s.alpha = 1 - p.t / 0.7;
      if (p.t > 0.7) { p.s.destroy(); this.sparks.splice(i, 1); }
    }
  }
}
