// Menús: pantalla de título (zoom desde el ojo de Omi → iris que se abre → logo que cae letra por letra),
// selector de niveles (latas/estrellas leyendo localStorage) y pausa. Coordenadas de diseño 2048×1536.
import {Container, Sprite, Graphics, Texture} from '../vendor/pixi.min.mjs';
import ART from './art.js';
import * as SFX from './sfx.js';
import {tex, txt, backOut, clamp01, btnTex, makeButton, bounceButtons, iconNext, iconRetry, iconMenu, iconBack, iconSound} from './ui.js';

const W = 2048, H = 1536;
const SLOTS = 8;                             // casillas del mundo 1 (las que aún no existen salen con candado)
const PUPIL = {x: 0.505, y: 0.415, h: 0.165}; // centro y alto de la pupila en omi-eye.jpg (normalizado)
// SOMBREROS (AB2): orden en la pantalla, nombre y estrellas totales para desbloquear (decisión tomada: umbrales bajos para que se vean pronto)
// [id, nombre, cuánto pide, moneda ('gold' = latas doradas escondidas; si no, estrellas)]
export const GOLD_HAT = 7;
const HAT_LIST = [['party', 'FIESTA', 0], ['cowboy', 'VAQUERO', 0], ['sombrero', 'CHARRO', 3], ['chef', 'CHEF', 6], ['crown', 'CORONA', 12], ['wizard', 'MAGO', 20], ['tuna', 'LATA DE ORO', GOLD_HAT, 'gold'], ['none', 'SIN', 0]];
// tamaño del ala para que cada sombrero quepa en su casilla: [ancho relativo, alto relativo]
const HAT_BOX = {party: [0.84, 1.17], cowboy: [1.24, 0.5], sombrero: [1.44, 0.64], chef: [0.88, 0.78], crown: [0.72, 0.45], wizard: [1.1, 1.05], tuna: [0.66, 0.6]};
const CAT_INFO = [['mako', 'MAKO', '¡EXPLOTA!', '#FF9A7A'], ['omi', 'OMI', '¡SE INFLA!', '#FFD860'], ['miu', 'MIU', '¡CLAVADO!', '#7CC8FF']];
const easeIn3 = u => u * u * u, easeOut3 = u => 1 - Math.pow(1 - u, 3);
const bounceOut = u => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375; return n * (u -= 2.625 / d) * u + 0.984375; };

// una letra del logo: relieve 3D (capas oscuras hacia abajo), contorno grueso, degradado y brillo
function letterTex(ch, size, top, bottom, side) {
  const c = document.createElement('canvas'), k = c.getContext('2d'); k.font = `${size}px "Luckiest Guy"`;
  const w = Math.ceil(k.measureText(ch).width + size * 0.5), h = Math.ceil(size * 1.55);
  c.width = w * 1.5; c.height = h * 1.5; k.scale(1.5, 1.5);
  k.font = `${size}px "Luckiest Guy"`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.lineJoin = 'round';
  const x = w / 2, y = h * 0.42, ext = Math.round(size * 0.15);
  // 1) contorno oscuro de todo el bloque (frente + relieve)  2) cara lateral  3) contorno y cara frontal con brillo en la mitad de arriba
  k.lineWidth = size * 0.15; k.strokeStyle = '#1A0E08';
  for (let i = ext; i >= 0; i -= 1) k.strokeText(ch, x, y + i);
  k.fillStyle = side; for (let i = ext; i > 0; i -= 1) k.fillText(ch, x, y + i);
  k.lineWidth = size * 0.05; k.strokeText(ch, x, y);
  k.fillStyle = ART.lin(k, 0, y - size * 0.42, 0, y + size * 0.38, [[0, ART.shade(top, 40)], [0.46, top], [0.5, ART.shade(top, -14)], [1, bottom]]); k.fillText(ch, x, y);
  return {tex: Texture.from(c), w, h, ax: 0.5, ay: 0.42};
}

export class Menus {
  // opts: {eyeImg, cats: [{tex, ax, ay}] (mako, omi, miu), levels: ids, levelNames, onPlay(id), onResume, onRetry, onQuit}
  constructor(app, opts) {
    this.app = app; this.o = opts; this.screen = null; this.t = 0;
    this.root = new Container(); app.stage.addChild(this.root);
    this.dim = new Graphics(); this.root.addChild(this.dim);
    // rayos de sol giratorios detrás del logo (clásico de título de juego móvil)
    this.rays = new Sprite(tex(1400, 1400, k => {
      const g = ART.rad(k, 700, 700, 0, 700, [[0, 'rgba(255,224,140,0.85)'], [0.5, 'rgba(255,180,90,0.35)'], [1, 'rgba(255,150,60,0)']]);
      k.fillStyle = g; k.translate(700, 700);
      for (let i = 0; i < 16; i++) { k.rotate(Math.PI / 8); k.beginPath(); k.moveTo(0, 0); k.lineTo(700, -95); k.lineTo(700, 95); k.closePath(); if (i % 2 === 0) k.fill(); }
    }));
    this.rays.anchor.set(0.5); this.rays.visible = false; this.root.addChild(this.rays);
    this.box = new Container(); this.root.addChild(this.box);  // contenido en coordenadas de diseño
    this.T = {
      back: btnTex(150, 'blue', iconBack), prevW: btnTex(150, 'green', iconBack), nextW: btnTex(150, 'green', (k, x, y, h) => { k.save(); k.translate(2 * x, 0); k.scale(-1, 1); iconBack(k, x, y, h); k.restore(); }), menu: btnTex(170, 'blue', iconMenu), retry: btnTex(170, 'yellow', iconRetry),
      resume: btnTex(230, 'green', iconNext), soundOn: btnTex(150, 'blue', iconSound(true)), soundOff: btnTex(150, 'grey', iconSound(false)),
      play: tex(560, 250, k => ART.button(k, 10, 10, 540, 210, '#A6EA62', '#3C9A1C', (k2, x, y, h) => {
        iconNext(k2, x - 175, y, h * 1.05); ART.strokedText(k2, 'JUGAR', x + 45, y + 6, h * 0.42);
      }), 1.5),
      starOn: tex(80, 80, k => ART.star(k, 40, 42, 32, true), 1.5), starOff: tex(80, 80, k => ART.star(k, 40, 42, 32, false), 1.5),
      starSm: tex(56, 56, k => ART.star(k, 28, 29, 22, true), 1.5),
      starBig: tex(110, 110, k => ART.star(k, 55, 57, 44, true), 1.5),
      tuna: tex(130, 120, k => ART.can(k, 15, 25, 100, 80, {tuna: true, seed: 3}), 1.5),
      lock: tex(120, 140, k => {
        k.lineJoin = 'round'; k.lineWidth = 12; k.strokeStyle = '#1F2240'; k.beginPath(); k.arc(60, 56, 30, Math.PI, 0); k.stroke();
        k.lineWidth = 6; k.strokeStyle = '#D9DDE8'; k.stroke();
        ART.rr(k, 18, 54, 84, 70, 16); k.fillStyle = ART.lin(k, 0, 54, 0, 124, [[0, '#FFD860'], [1, '#D48A14']]); k.fill(); k.lineWidth = 7; k.strokeStyle = '#1F2240'; k.stroke();
        k.fillStyle = '#1F2240'; k.beginPath(); k.arc(60, 82, 10, 0, 7); k.fill(); k.fillRect(56, 84, 8, 22);
      }, 1.5),
      hatBtn: btnTex(150, 'yellow', (k, x, y, h) => ART.catHat(k, x, y + h * 0.16, h * 0.6, 'cowboy')),
      hatTile: tex(250, 280, k => ART.button(k, 10, 10, 230, 230, '#FFF0C8', '#E7B868'), 1.5),
      hatTileOn: tex(250, 280, k => ART.button(k, 10, 10, 230, 230, '#FFE68A', '#F2A21C'), 1.5),
      hatTileOff: tex(250, 280, k => ART.button(k, 10, 10, 230, 230, '#AEB4C8', '#6A7088'), 1.5),
      check: tex(90, 90, k => { k.beginPath(); k.arc(45, 45, 36, 0, 7); k.fillStyle = '#3C9A1C'; k.fill(); k.lineWidth = 7; k.strokeStyle = '#1F2240'; k.stroke();
        k.lineCap = k.lineJoin = 'round'; k.beginPath(); k.moveTo(27, 46); k.lineTo(40, 59); k.lineTo(64, 32); k.lineWidth = 10; k.strokeStyle = '#FFFFFF'; k.stroke(); }, 1.5),
      stage: tex(760, 300, k => { // cojín/pedestal donde posa el gato (con sombra suave)
        k.fillStyle = ART.rad(k, 380, 200, 0, 380, [[0, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]); k.save(); k.translate(380, 210); k.scale(1, 0.25); k.beginPath(); k.arc(0, 0, 380, 0, 7); k.fill(); k.restore();
        k.beginPath(); k.ellipse(380, 150, 300, 70, 0, 0, 7); k.fillStyle = '#7A1E2E'; k.fill(); k.lineWidth = 10; k.strokeStyle = '#1F2240'; k.stroke();
        k.beginPath(); k.ellipse(380, 120, 300, 70, 0, 0, 7); k.fillStyle = ART.lin(k, 0, 50, 0, 190, [[0, '#FF6F8A'], [1, '#C7304E']]); k.fill(); k.stroke();
        k.beginPath(); k.ellipse(380, 112, 240, 44, 0, 0, 7); k.setLineDash([16, 12]); k.lineWidth = 6; k.strokeStyle = '#FFD860'; k.stroke(); k.setLineDash([]);
        k.beginPath(); k.ellipse(320, 95, 120, 18, -0.05, 0, 7); k.fillStyle = 'rgba(255,255,255,0.28)'; k.fill(); }),
      spot: tex(700, 900, k => { // foco de luz desde arriba
        const g = k.createLinearGradient(0, 0, 0, 900); g.addColorStop(0, 'rgba(255,240,190,0.0)'); g.addColorStop(0.25, 'rgba(255,240,190,0.18)'); g.addColorStop(1, 'rgba(255,230,160,0.32)');
        k.fillStyle = g; k.beginPath(); k.moveTo(250, 0); k.lineTo(450, 0); k.lineTo(700, 900); k.lineTo(0, 900); k.closePath(); k.fill(); }),
      tileOn: tex(300, 330, k => ART.button(k, 10, 10, 280, 280, '#FFF0C8', '#E7B868'), 1.5),
      tileNow: tex(300, 330, k => ART.button(k, 10, 10, 280, 280, '#FFE68A', '#F2A21C'), 1.5),
      tileOff: tex(300, 330, k => ART.button(k, 10, 10, 280, 280, '#AEB4C8', '#6A7088'), 1.5),
      pausePanel: tex(900, 820, k => {
        ART.rr(k, 14, 34, 872, 772, 80); k.fillStyle = '#14163A'; k.fill();
        ART.rr(k, 14, 14, 872, 762, 80); k.fillStyle = ART.lin(k, 0, 14, 0, 776, [[0, '#4B53B8'], [0.55, '#2E3488'], [1, '#232766']]); k.fill();
        k.lineWidth = 16; k.strokeStyle = '#1F2240'; k.stroke();
        ART.rr(k, 40, 40, 820, 710, 62); k.lineWidth = 6; k.strokeStyle = 'rgba(255,255,255,0.14)'; k.stroke();
      }),
    };
    // ojo de Omi: foto + pupila que se dilata + brillo
    this.eyeBg = new Graphics(); this.root.addChild(this.eyeBg);  // negro detrás del ojo (aparece desde negro)
    this.eye = new Container(); this.root.addChild(this.eye);
    this.eyeImg = new Sprite(Texture.from(opts.eyeImg)); this.eye.addChild(this.eyeImg);
    const iw = opts.eyeImg.width, ih = opts.eyeImg.height; this.iw = iw; this.ih = ih;
    this.pupil = new Sprite(tex(160, 320, k => {
      k.save(); k.translate(80, 160); k.scale(1, 2);
      k.fillStyle = ART.rad(k, 0, 0, 0, 80, [[0, 'rgba(4,4,6,1)'], [0.82, 'rgba(6,6,8,1)'], [1, 'rgba(10,10,10,0)']]); k.beginPath(); k.arc(0, 0, 80, 0, 7); k.fill(); k.restore();
    }));
    this.pupil.anchor.set(0.5); this.pupil.position.set(PUPIL.x * iw, PUPIL.y * ih);
    this.glint = new Sprite(tex(120, 80, k => { k.fillStyle = ART.rad(k, 60, 40, 0, 50, [[0, 'rgba(255,255,255,0.9)'], [1, 'rgba(255,255,255,0)']]); k.save(); k.translate(60, 40); k.scale(1, 0.55); k.beginPath(); k.arc(0, 0, 50, 0, 7); k.fill(); k.restore(); }));
    this.glint.anchor.set(0.5);
    this.eye.addChild(this.pupil, this.glint);
    this.eye.pivot.set(PUPIL.x * iw, PUPIL.y * ih);
    this.iris = new Graphics(); this.root.addChild(this.iris);
    this.buttons = []; this.root.visible = false;
  }
  get blocking() { return this.screen != null; }
  clear() { this.box.removeChildren().forEach(c => c.destroy()); this.buttons = []; this.items = []; this.unlocks = []; this.tw = []; this.eye.visible = false; this.eyeBg.clear(); this.iris.clear(); this.t = 0; this.rays.visible = false; }
  btn(t, cb, s, x, y, delay = 0, pulse = false) {
    const b = makeButton(t, cb, s); b.position.set(x, y); this.box.addChild(b); this.buttons.push(b);
    this.items.push({o: b, t0: delay, dur: 0.35, k: 'pop', s, pulse}); return b;
  }
  item(o, x, y, t0, k = 'pop', s = 1, extra = {}) { if (o.anchor && o.text != null) o.anchor.set(0.5); o.position.set(x, y); this.box.addChild(o); this.items.push({o, t0, dur: 0.38, k, s, x, y, ...extra}); return o; }
  soundBtn(x, y, d, sc = 0.55) {
    const b = this.btn(SFX.isMuted() ? this.T.soundOff : this.T.soundOn, () => { SFX.setMuted(!SFX.isMuted()); b.texture = SFX.isMuted() ? this.T.soundOff : this.T.soundOn; }, sc, x, y, d);
    return b;
  }

  // ---------- título ----------
  showTitle(skipEye = false) {
    this.clear(); this.screen = 'title'; this.root.visible = true; this.eye.visible = !skipEye; this.phase0 = skipEye ? 2.3 : 0; this.t = this.phase0; this.whooshed = skipEye;
    // logo: GATOS (amarillo) / FURIOSOS (naranja-rojo), letras que caen con rebote una a una
    const lines = [['GATOS', 250, '#FFF27A', '#FFA21F', '#B4500E', 330], ['FURIOSOS', 205, '#FFB060', '#E5341E', '#7E1A10', 560]];
    let n = 0;
    for (const [word, size, top, bot, side, y] of lines) {
      const L = [...word].map(ch => letterTex(ch, size, top, bot, side));
      const gap = -size * 0.42, total = L.reduce((s, l) => s + l.w + gap, -gap);
      let x = W / 2 - total / 2;
      L.forEach((l, i) => {
        const sp = new Sprite(l.tex); sp.anchor.set(l.ax, l.ay); sp.scale.set(1 / 1.5);
        const lx = x + l.w / 2; x += l.w + gap;
        sp.rotation = ((n * 7919) % 11 - 5) * 0.012;
        this.item(sp, lx, y, 2.75 + n * 0.065, 'letter', 1 / 1.5, {i: n, rot: sp.rotation}); n++;
      });
    }
    // los tres gatos asomándose (Omi al centro, más grande)
    const cats = this.o.cats, cpos = [[-470, 1080, 0.82, -0.12], [0, 1060, 1.0, 0], [470, 1080, 0.82, 0.12]];
    cats.forEach((c, i) => {
      const sp = new Sprite(c.tex); sp.anchor.set(c.ax, c.ay); sp.rotation = cpos[i][3];
      const s = cpos[i][2] * 430 / c.tex.height;
      this.item(sp, W / 2 + cpos[i][0], cpos[i][1] - 120, 3.55 + [1, 0, 2][i] * 0.14, 'cat', s, {ph: i * 1.3, tex: c.tex, blink: c.blink});
    });
    this.btn(this.T.play, () => this.showSelect(), 0.66, W / 2, 1340, 3.95, true);
    this.soundBtn(W - 110, H - 110, 4.1);
    this.btn(this.T.hatBtn, () => { SFX.whoosh(); this.showHats('title'); }, 0.55, 110, H - 110, 4.1, this.newHats().length > 0);
    this.dailyBtn(300, H - 128, 4.2);
    this.towerBtn(485, H - 110, 4.25);
    this.panicBtn(655, H - 110, 4.3);
    this.questBtn(W - 300, H - 110, 4.35);
  }

  // ---------- selector de niveles ----------
  showSelect(page = this.page || 0) {
    this.clear(); this.screen = 'select'; this.root.visible = true; this.t = 2.3; this.phase0 = 2.3; this.whooshed = true; this.page = page;
    const WS = this.o.worlds, wd = WS[page], lv = wd.levels, best = id => { try { return JSON.parse(localStorage.getItem('gatos.best.' + id) || 'null'); } catch (e) { return null; } };
    const recs = lv.map(best);
    this.o.onPage?.(page); // detrás del selector se ve el mundo de la página (cocina / jardín)
    // un mundo se abre al ganar el último nivel del anterior
    const worldOpen = p => p === 0 || !!best(WS[p - 1].levels[WS[p - 1].levels.length - 1]);
    const wOpen = worldOpen(page);
    const tStars = recs.reduce((s, r) => s + (r?.stars || 0), 0);
    this.item(txt('MUNDO ' + (page + 1), 54, '#C9D2FF'), W / 2, 150, 2.3);
    this.item(txt(wd.name, 120, page === 1 ? '#A8F06A' : page === 2 ? '#FF8A7A' : page === 3 ? '#FFB06A' : '#FFE27A'), W / 2, 250, 2.36, 'drop');
    this.btn(this.T.back, () => this.showTitle(true), 0.62, 110, 110, 2.3);
    const hb = this.btn(this.T.hatBtn, () => { SFX.whoosh(); this.showHats('select'); }, 0.62, 300, 110, 2.35, this.newHats().length > 0);
    // recién cobrados MECHONES (misiones/torre/¡apachurra!): bolita de pelo con "+n" que cae junto al armario de sombreros (ahí se ve el nivel) y el botón late
    if (this.gain?.fur && this.o.furTex) { const f = this.gain.fur;
      const tf = this.item(new Sprite(this.o.furTex), 262, 212, 2.85, 'drop', 0.5); tf.anchor.set(0.5); tf.rotation = 0.18;
      const ft = this.item(txt('+' + f, 54, '#A8F06A'), 348, 216, 2.95, 'drop'); ft.anchor.set(0.5);
      const it = this.items.find(q => q.o === hb); if (it) it.pulse = true; delete this.gain.fur; }
    this.dailyBtn(520, 128, 2.38);
    this.towerBtn(735, 118, 2.42);
    const st = this.item(new Sprite(this.T.starBig), W - 330, 110, 2.4); st.anchor.set(0.5);
    const stt = this.item(txt(`${tStars}/${lv.length * 3}`, 64, '#FFFFFF'), W - 175, 116, 2.45); stt.anchor.set(0.5);
    // LATAS DORADAS del mundo (secreto: el contador sale hasta que encuentras la primera, como los huevos dorados de AB)
    const gt = this.o.goldOf?.(page) || 0, gn = this.o.goldIn?.(page) || 0;
    if (gt && this.goldTotal() > 0) { const full = gn >= gt;
      if (full) { const gl = new Graphics().circle(0, 0, 66).fill({color: 0xFFE27A, alpha: 0.3}); this.item(gl, W - 600, 112, 2.42, 'pop'); }
      // MUNDO DORADO (decisión tomada, revisar con Samuel): con todas las latas del mundo, el contador se vuelve un botón dorado que late
      // con "!"; al tocarlo da +1 de cada hechizo y +10 mechones a los 3 gatos (una vez por mundo, localStorage 'gatos.goldW').
      if (full && !this.goldWGot(page) && this.o.addSpell) {
        this.T.goldBtn = this.T.goldBtn || btnTex(150, 'yellow', (k, x, y, h) => { k.save(); k.translate(x, y + h * 0.02); k.rotate(0.12); ART.can(k, -h * 0.3, -h * 0.24, h * 0.6, h * 0.48, {tuna: true, gold: true, seed: 3}); k.restore(); });
        const gb = this.btn(this.T.goldBtn, () => this.claimGoldW(page), 0.62, W - 600, 112, 2.43, true); this.newDot(gb); }
      else { const gc = this.item(new Sprite(this.o.goldCan), W - 600, 112, 2.43, 'pop', 1 / 1.5 * 0.95); gc.anchor.set(0.5); gc.rotation = 0.14; }
      const gtx = this.item(txt(`${gn}/${gt}`, 56, full ? '#FFE27A' : '#FFFFFF'), W - 482, 116, 2.47); gtx.anchor.set(0.5); }
    // inventario de hechizos (AB2 lo muestra en el mapa): pastilla oscura bajo las estrellas, una fila en el orden de las cartas
    const SP = [['yarnTex', 'getYarn', 0.42, 0.15, '#E2CCFF'], ['balloonTex', 'getBalloon', 0.4, -0.12, '#FFC8DC'], ['chiliTex', 'getChili', 0.4, 0.1, '#FFC9A8'], ['blizTex', 'getIce', 0.42, -0.08, '#CDEFFF'], ['pawTex', 'getPaw', 0.4, 0.12, '#FFE2B8']]
      .filter(a => this.o[a[0]] && this.o[a[1]]);
    if (SP.length) { const ST = SP.length > 4 ? 122 : SP.length > 3 ? 146 : 172, PW = SP.length * ST + 24, pcx = W - (SP.length > 4 ? 36 : 60) - PW / 2, py = 262;
      const pill = new Graphics().roundRect(-PW / 2, -54, PW, 108, 54).fill({color: 0x14163A, alpha: 0.55}).stroke({color: 0xFFFFFF, width: 4, alpha: 0.18});
      this.item(pill, pcx, py, 2.48);
      SP.forEach(([tk, gk, sc, rot, col], i) => { const cx = pcx - PW / 2 + 12 + ST / 2 + i * ST;
        const ic = this.item(new Sprite(this.o[tk]), cx - ST * 0.21, py - 2, 2.5 + i * 0.05, 'pop', sc * (ST / 172)); ic.anchor.set(0.5); ic.rotation = rot;
        const n = this.item(txt('×' + this.o[gk](), ST > 150 ? 56 : 50, col), cx + ST * 0.26, py + 4, 2.55 + i * 0.05); n.anchor.set(0.5);
        // recién ganado en la TORRE: "+n" verde que cae sobre el número y el ícono late (como AB2 al cobrar premios)
        const g = this.gain?.[{yarnTex: 'yarn', balloonTex: 'bal', chiliTex: 'chi', blizTex: 'ice', pawTex: 'paw'}[tk]];
        if (g) { this.item(txt('+' + g, 50, '#A8F06A'), cx + ST * 0.1, py - 78, (this.gainFrom ? 4.15 : 2.9) + i * 0.12, 'drop'); const it = this.items.find(q => q.o === ic); if (it) it.pulse = true;
          // premio cobrado AQUÍ (MUNDO DORADO): el hechizo vuela desde el botón dorado hasta su casilla y el número sube al llegar
          const gf = this.gainFrom; if (gf) { const v1 = this.o[gk](), ns = n.scale.x; n.text = '×' + (v1 - g); let kick = 0;
            this.arcFly(this.o[tk], sc * 1.35, sc * (ST / 172), gf.x + (i - (SP.length - 1) / 2) * 130, gf.y, cx - ST * 0.21, py - 2, Math.max(0, 3.35 - this.t) + i * 0.14, i,
              () => { n.text = '×' + v1; n.style.fill = '#A8F06A'; kick = 1; SFX.pop?.(); this.burst2(cx - ST * 0.21, py);
                this.tw.push(dt => { if (n.destroyed) return false; kick = Math.max(0, kick - dt * 3); n.scale.set(ns * (1 + 0.35 * Math.sin(kick * Math.PI))); if (!kick) { n.style.fill = col; return false; } }); },
              () => this.screen === 'select' && !n.destroyed); } } });
      this.gain = null; }
    this.gainFrom = null;
    // flechas para cambiar de mundo (como las páginas de episodios de AB2)
    if (page > 0) this.btn(this.T.prevW, () => { SFX.whoosh(); this.showSelect(page - 1); }, 0.6, 110, 770, 2.6);
    if (page < WS.length - 1) this.btn(this.T.nextW, () => { SFX.whoosh(); this.showSelect(page + 1); }, 0.6, W - 110, 770, 2.6, worldOpen(page + 1));
    // 8 casillas en 2 filas: número, 3 estrellas, lata de atún si ya se recuperó; candado si no se ha ganado el anterior
    let current = wOpen ? lv.findIndex((id, i) => !recs[i]) : -1;
    // casillas recién abiertas (AB2): la primera vez que se ven abiertas, el candado tiembla, salta y la casilla se destapa
    let seen = null; try { seen = JSON.parse(localStorage.getItem('gatos.seenOpen') || 'null'); } catch (e) {}
    const first = !seen; seen = new Set(seen || []);
    if (first) WS.forEach((w, p) => w.levels.forEach((id, i) => { if (worldOpen(p) && (i === 0 || best(w.levels[i - 1]))) seen.add(id); })); // jugadores de antes: sin animación
    // mundo corto: ≤4 niveles = una fila de casillas grandes al centro; 5–6 = cuadrícula de 3×2 (la guarida); si no, 4×2
    const nS = lv.length <= 6 ? lv.length : SLOTS, solo = nS <= 4, cols = nS <= 6 ? 3 : 4;
    for (let i = 0; i < nS; i++) {
      const col = i % cols, row = Math.floor(i / cols), x = solo ? W / 2 + (i - (nS - 1) / 2) * (nS > 3 ? 440 : 460) : W / 2 + (col - (cols - 1) / 2) * (cols === 3 ? 420 : 380), y = solo ? 760 : 560 + row * 420;
      const exists = i < lv.length, open = exists && wOpen && (i === 0 || recs[i - 1]), now = i === current;
      const tile = new Container(); const d = 2.5 + i * 0.06;
      const base = new Sprite(open ? (now ? this.T.tileNow : this.T.tileOn) : this.T.tileOff); base.anchor.set(0.5, 0.47); base.scale.set(1 / 1.5 * 0.95);
      tile.addChild(base);
      if (open) {
        const num = txt(String(i + 1), 150, now ? '#FFFFFF' : '#FFE27A'); num.anchor.set(0.5); num.y = -28; tile.addChild(num);
        for (let s = 0; s < 3; s++) { const sp = new Sprite((recs[i]?.stars || 0) > s ? this.T.starOn : this.T.starOff); sp.anchor.set(0.5); sp.scale.set(1 / 1.5 * (s === 1 ? 1.15 : 0.95)); sp.position.set((s - 1) * 72, 88 - (s === 1 ? 12 : 0)); tile.addChild(sp); }
        if (recs[i]) { const gd = this.o.hasGold?.(lv[i]), tn = new Sprite(gd ? this.o.goldCan : this.T.tuna); if (gd) { const gl = new Graphics().circle(108, -112, 62).fill({color: 0xFFE27A, alpha: 0.35}); tile.addChild(gl); } tn.anchor.set(0.5); tn.scale.set(1 / 1.5 * 0.9 * (gd ? 1.25 : 1)); tn.position.set(108, -112); tn.rotation = 0.18; tile.addChild(tn);
          // pista: ya conoces las latas doradas y aquí falta la suya → silueta oscura con "?" en la otra esquina
          if (!gd && this.goldTotal() > 0 && this.o.goldable?.(lv[i])) { const gh = new Sprite(this.o.goldCan); gh.anchor.set(0.5); gh.scale.set(1 / 1.5 * 0.62); gh.tint = 0x3A3F6A; gh.alpha = 0.55; gh.position.set(-104, -116); gh.rotation = -0.18;
            const q = txt('?', 40, '#FFE27A'); q.anchor.set(0.5); q.position.set(-104, -118); q.alpha = 0.85; tile.addChild(gh, q); } }
        tile.eventMode = 'static'; tile.cursor = 'pointer'; tile.base = 1;
        tile.on('pointerdown', e => { e.stopPropagation(); tile.pressed = true; tile.scale.set(0.9); SFX.unlockAudio(); SFX.click(); });
        tile.on('pointerupoutside', () => { tile.pressed = false; tile.scale.set(1); });
        tile.on('pointerup', e => { e.stopPropagation(); if (!tile.pressed) return; tile.pressed = false; this.hide(); this.o.onPlay(lv[i]); });
        tile.levelId = lv[i];
        if (!seen.has(lv[i])) { seen.add(lv[i]);
          if (!first && lv[i] !== WS[0].levels[0]) { // tapa: casilla gris con candado encima de la abierta
            const cv = new Sprite(this.T.tileOff); cv.anchor.set(0.5, 0.47); cv.scale.set(1 / 1.5 * 0.95); const lk = new Sprite(this.T.lock); lk.anchor.set(0.5); lk.scale.set(1 / 1.5); lk.y = -10;
            tile.addChild(cv, lk); tile.eventMode = 'none'; this.unlocks.push({tile, cv, lk, t0: d + 0.55, done: false}); } }
      } else {
        const lk = new Sprite(this.T.lock); lk.anchor.set(0.5); lk.scale.set(1 / 1.5); lk.y = -10; tile.addChild(lk);
        if (!exists) { const p = txt('PRONTO', 34, '#E4E7F2', 0.2); p.anchor.set(0.5); p.y = 95; tile.addChild(p); }
      }
      // nivel de jefa (el último del mundo): la Rata Jefa se asoma por la esquina de la casilla
      if (exists && i === lv.length - 1 && this.o.bossTex) { const bs = new Sprite(this.o.bossTex); bs.anchor.set(0.5); bs.scale.set(nS === 1 ? 0.5 : 0.36); bs.position.set(-118, -128); bs.rotation = -0.25; tile.addChild(bs); }
      // niveles con varias SALAS (AB2): pastilla bajo la casilla con un puntito por sala (dorados si ya se ganó)
      const nR = exists ? this.o.roomsOf?.(lv[i]) || 1 : 1;
      if (nR > 1) { const g = new Graphics(), pw = nR * 36 + 22; g.roundRect(-pw / 2, 150, pw, 40, 20).fill(0x1F2240);
        for (let k = 0; k < nR; k++) g.circle((k - (nR - 1) / 2) * 36, 170, 11).fill(recs[i] ? 0xFFC93C : open ? 0xFFFFFF : 0x8A90AA);
        tile.addChild(g); }
      this.item(tile, x, y, d, 'pop', solo ? (nS > 3 ? 1.1 : 1.35) : 1, {pulse: now, tile: true});
    }
    try { localStorage.setItem('gatos.seenOpen', JSON.stringify([...seen])); } catch (e) {}
    const prevLast = page > 0 ? WS[page - 1].levels[WS[page - 1].levels.length - 1] : '';
    const nxt = WS[page + 1], foot = !wOpen ? `GANA LA ${prevLast} PARA ABRIR ${wd.name}`
      : nxt ? (worldOpen(page + 1) ? `MUNDO ${page + 2} · ${nxt.name}  ▶` : `GANA LA ${lv[lv.length - 1]} PARA ABRIR ${nxt.name}`)
      : '¡LA JEFA SE ESCAPÓ POR LOS TEJADOS!';
    const w2 = this.item(txt(foot, 46, '#A8F06A'), W / 2, 1400, 3.0); w2.alpha = 0.9;
    this.soundBtn(W - 110, H - 110, 3.0);
    this.panicBtn(W - 300, H - 110, 3.05);
    this.questBtn(W - 490, H - 110, 3.1);
    // los gatos se asoman por la orilla de abajo a la izquierda, miran las casillas y se esconden (como los pájaros en el mapa de AB2);
    // si tocas uno, maúlla y da un brinquito
    this.o.cats.forEach((c, i) => {
      const sp = new Sprite(c.tex); sp.anchor.set(c.ax, c.ay); sp.eventMode = 'static'; sp.cursor = 'pointer';
      const a = this.item(sp, 120 + i * 175, H - 90 + [0, -14, 6][i], 3.1 + i * 0.25, 'peek', 230 / c.tex.height, {ph: i * 2.3, tex: c.tex, blink: c.blink, i, poke: 0});
      sp.on('pointerdown', e => { e.stopPropagation(); SFX.unlockAudio(); SFX.meow(i); a.poke = 0.45; });
    });
    // recién cobrado el premio del MUNDO DORADO: letrero (encima de todo) que cae al centro con chispas y se va solo
    if (this.goldWMsg === page) { this.goldWMsg = null; const c = new Container();
      const pill = new Graphics().roundRect(-640, -110, 1280, 220, 70).fill({color: 0x14163A, alpha: 0.82}).stroke({color: 0xFFE27A, width: 6});
      const m1 = txt('¡MUNDO DORADO!', 104, '#FFE27A'), m2 = txt('+1 DE CADA HECHIZO  ·  +10 MECHONES', 50, '#FFFFFF'); m1.anchor.set(0.5); m2.anchor.set(0.5); m1.y = -28; m2.y = 58;
      const gc1 = new Sprite(this.o.goldCan), gc2 = new Sprite(this.o.goldCan); for (const [g, x, r] of [[gc1, -545, -0.25], [gc2, 545, 0.25]]) { g.anchor.set(0.5); g.scale.set(0.9); g.position.set(x, -8); g.rotation = r; }
      c.addChild(pill, gc1, gc2, m1, m2); const it = this.item(c, W / 2, 560, 2.75, 'drop');
      setTimeout(() => { if (this.screen === 'select' && !c.destroyed) { this.burst2(W / 2 - 380, 520); this.burst2(W / 2 + 380, 520); SFX.star?.(2); } }, 900);
      this.tw.push(() => { if (c.destroyed) return false; const a = (this.t - 7.5) / 0.6; if (a > 0) c.alpha = Math.max(0, 1 - a); if (a >= 1) { c.visible = false; return false; } return true; }); }
  }

  // RETO DEL DÍA (AB2 Daily Challenge): calendario con el número del día y la cara del gato del reto asomándose;
  // late mientras no lo hayas cumplido hoy, palomita verde cuando ya.
  dailyBtn(x, y, d) {
    const D = this.o.getDaily?.(); if (!D) return;
    this.T.cal = this.T.cal || tex(250, 270, k => {
      ART.rr(k, 14, 30, 222, 232, 34); k.fillStyle = '#14163A'; k.fill();                       // sombra/base 3D
      ART.rr(k, 14, 18, 222, 226, 34); k.fillStyle = '#FFFFFF'; k.fill(); k.lineWidth = 9; k.strokeStyle = '#1F2240'; k.stroke();
      k.save(); ART.rr(k, 14, 18, 222, 226, 34); k.clip();
      k.fillStyle = ART.lin(k, 0, 18, 0, 92, [[0, '#FF8A6A'], [1, '#E5341E']]); k.fillRect(14, 18, 222, 74);  // franja roja
      k.fillStyle = ART.lin(k, 0, 92, 0, 244, [[0, '#FFFDF4'], [1, '#F2E6C8']]); k.fillRect(14, 92, 222, 152);
      k.fillStyle = 'rgba(0,0,0,0.08)'; k.fillRect(14, 92, 222, 8); k.restore();
      k.beginPath(); k.moveTo(18, 92); k.lineTo(232, 92); k.lineWidth = 6; k.strokeStyle = '#1F2240'; k.stroke();
      ART.rr(k, 14, 18, 222, 226, 34); k.lineWidth = 9; k.stroke();
      for (const rx of [70, 180]) { k.lineCap = 'round'; k.beginPath(); k.moveTo(rx, 6); k.lineTo(rx, 40); k.lineWidth = 18; k.strokeStyle = '#1F2240'; k.stroke(); k.lineWidth = 8; k.strokeStyle = '#D9DDE8'; k.stroke(); } // argollas
    }, 1.5);
    const c = new Container(), base = new Sprite(this.T.cal); base.anchor.set(0.5); base.scale.set(1 / 1.5); c.addChild(base);
    const hd = txt('RETO DEL DÍA', 30, '#FFFFFF', 0.2); hd.anchor.set(0.5); hd.y = -78; c.addChild(hd);
    const num = txt(String(D.day), 104, '#E5341E', 0.12); num.anchor.set(0.5); num.position.set(-28, 10); c.addChild(num);
    const ci = ['mako', 'omi', 'miu'].indexOf(D.cat), ct = this.o.cats[ci], face = new Sprite(ct.tex); face.anchor.set(ct.ax, ct.ay); face.scale.set(120 / ct.tex.width); face.position.set(76, 66); face.rotation = 0.12; c.addChild(face);
    const lv = txt(D.id, 30, '#1F2240', 0); lv.anchor.set(0.5); lv.position.set(-26, 78); lv.style.dropShadow = false; c.addChild(lv);
    // modificador del día: medallón en la esquina (copo/ventisca = congelada, ratón con dedal = todos con casco, caja de cuetes = ratones con cuetes) que se mece
    const mt = D.mod && this.o.modTex?.[D.mod];
    if (mt) { const md = new Container(), ring = new Graphics().circle(0, 4, 40).fill(0x1F2240).circle(0, 0, 40).fill(D.mod === 'ice' ? 0xCFEFFF : D.mod === 'tnt' ? 0xFFC9A0 : D.mod === 'dark' ? 0xB8C0F0 : 0xFFE9B0).stroke({color: 0x1F2240, width: 7});
      const ic = new Sprite(mt); ic.anchor.set(0.5); ic.scale.set(74 / Math.max(mt.width, mt.height)); md.addChild(ring, ic); md.position.set(96, -2); md.rotation = 0.1; c.addChild(md); c.modB = md; }
    if (D.done) { const ck = new Sprite(this.T.check); ck.anchor.set(0.5); ck.scale.set(1 / 1.5 * 0.9); ck.position.set(-106, 74); c.addChild(ck); }
    // racha (días seguidos): pastillita abajo; si hoy toca premio doble, "×2" dorado que late con el calendario
    if (D.streak > 1 || D.big) { const lb = D.big ? '¡PREMIO ×2!' : `RACHA ${D.streak}`, t = txt(lb, 30, D.big ? '#FFE27A' : '#FFB04A', 0.22), pw = t.width + 36;
      const pill = new Graphics().roundRect(-pw / 2, -24, pw, 48, 24).fill(0x1F2240); pill.y = 140; t.anchor.set(0.5); t.y = 140; c.addChild(pill, t); }
    this.press(c, () => { SFX.whoosh(); this.hide(); this.o.onDaily?.(); });
    this.item(c, x, y, d, 'pop', 0.82, {pulse: !D.done});
    this.dailyC = c;
  }

  // ---------- INVENTARIO con premios que vuelan (AB2: al cobrar, los íconos salen en arco y caen en su casilla) ----------
  // columna de casillas (ícono + número) en x; devuelve {k: casilla}. RW = {k: [textura, escala]}
  invCol(RW, x = 1918, y0 = 360, d = 2.55, dy = 118) {
    const S = this.o, T = this.T, slots = {};
    const INV = {yarn: S.getYarn, bal: S.getBalloon, chi: S.getChili, ice: S.getIce, paw: S.getPaw, fur: S.furInfo ? () => Math.min(...['omi', 'mako', 'miu'].map(n => S.furInfo(n).xp)) : null};
    T.invSlot = T.invSlot || tex(330, 150, k => { ART.rr(k, 8, 8, 314, 134, 60); k.fillStyle = 'rgba(31,34,64,0.62)'; k.fill(); k.lineWidth = 6; k.strokeStyle = 'rgba(255,255,255,0.28)'; k.stroke(); }, 1.5);
    Object.keys(RW).filter(k => S[RW[k][0]] && INV[k]).forEach((k, i) => { const c = new Container(), bg = new Sprite(T.invSlot); bg.anchor.set(0.5); bg.scale.set(1 / 1.5 * 0.72); c.addChild(bg);
      const ic = new Sprite(S[RW[k][0]]); ic.anchor.set(0.5); ic.scale.set(RW[k][1] * 0.62); ic.x = -50; c.addChild(ic);
      const v = INV[k](), n = txt(k === 'fur' ? '' + v : '×' + v, 44, '#FFFFFF'); n.anchor.set(0, 0.5); n.position.set(-8, 6); c.addChild(n);
      slots[k] = {k, c, ic, n, v, pend: 0, kick: 0, x, y: y0 + i * dy, sc: RW[k][1] * 0.62};
      this.item(c, x, y0 + i * dy, d + i * 0.05, 'pop', 1); });
    if (Object.keys(slots).length) this.tw.push(dt => { for (const k in slots) { const s = slots[k]; if (s.c.destroyed) return false; s.kick = Math.max(0, s.kick - dt * 4);
      const p = Math.sin(s.kick * Math.PI); s.ic.scale.set(s.sc * (1 + 0.45 * p)); s.n.scale.set(1 + 0.3 * p); const f = s.kick > 0.05 ? '#A8F06A' : '#FFFFFF'; if (s.f !== f) { s.f = f; s.n.style.fill = f; } } });
    return slots;
  }
  // un ícono que brota en (ax, ay), vuela en curva (bezier cuadrática) y cae en (tx, ty); land() al llegar
  arcFly(tx0, sc0, sc1, ax, ay, tx, ty, delay, q, land, alive = () => true) {
    const sp = new Sprite(tx0); sp.anchor.set(0.5); sp.position.set(ax, ay); sp.scale.set(0); this.box.addChild(sp); let v = -delay;
    const cx = (ax + tx) / 2 + 40, cy = Math.min(ay, ty) - 260 - q * 18;
    this.tw.push(dt => { if (sp.destroyed || !alive()) { sp.destroyed || sp.destroy(); return false; } v += dt;
      if (v < 0) return true;
      if (v < 0.16) { const u = v / 0.16; sp.scale.set(sc0 * backOut(u, 2.6)); sp.y = ay - 30 * u; return true; }   // brota
      const u = clamp01((v - 0.16) / 0.5), e = u * u * (3 - 2 * u), a = 1 - e;
      sp.x = a * a * ax + 2 * a * e * cx + e * e * tx; sp.y = a * a * (ay - 30) + 2 * a * e * cy + e * e * ty; sp.rotation = Math.sin(u * Math.PI) * 0.5 * (q % 2 ? -1 : 1); sp.scale.set(sc0 + (sc1 - sc0) * e);
      if (u >= 1) { sp.destroy(); land(); return false; }
      return true; });
  }
  // cada premio: hasta 5 copias que salen de (x0, y0) y caen en su casilla (la casilla brinca y suma de a poco)
  flyInv(slots, RW, rw, x0, y0, d0 = 0.1, step = 150) { let j = 0;
    for (const k in rw) { const s = slots[k]; if (!s) continue; const N = Math.min(5, rw[k]), per = rw[k] / N; s.pend += rw[k]; let left = rw[k];
      for (let q = 0; q < N; q++) { const amt = q === N - 1 ? left : Math.round(per); left -= amt;
        this.arcFly(this.o[RW[k][0]], RW[k][1] * 1.05, s.sc, x0 + j * step + (q - (N - 1) / 2) * 26, y0 + (q % 2) * 12, s.x - 50, s.y, d0 + j * 0.12 + q * 0.07, q,
          () => { s.v += amt; s.pend -= amt; s.n.text = (k === 'fur' ? '' : '×') + s.v; s.kick = 1; SFX.pop?.(); if (!s.pend) this.burst2(s.x - 50, s.y); }, () => !s.c.destroyed); }
      j++; } }
  // ---------- TORRE DE LA SUERTE (AB2 Tower of Fortune) ----------
  // Una subida gratis al día: 5 pisos, en cada uno 3 cajas de cartón. Escoges una: trae hechizos (más entre más alto)
  // o un RATÓN LADRÓN que se lleva todo el botín (el piso 1 nunca tiene ratón). Tras cada premio: ¡COBRAR! o ¡SUBIR!.
  // decisión tomada (revisar con Samuel): gratis 1 vez al día, sin gemas/pago para salvar el botín.
  towerKey() { return 'gatos.tower'; }
  towerUsed() { if (this.o.towerFree) return false; try { return localStorage.getItem(this.towerKey()) === this.o.dayStr?.(); } catch (e) { return false; } }
  towerBtn(x, y, d) {
    if (!this.o.addSpell) return;
    this.T.towerBtn = this.T.towerBtn || btnTex(150, 'red', (k, x, y, h) => { const b = h * 0.3;
      ART.cardboard(k, x - b * 1.05, y + b * 0.05, b, b * 0.9, {seed: 2, label: false}); ART.cardboard(k, x + b * 0.05, y + b * 0.05, b, b * 0.9, {seed: 5, label: false});
      ART.cardboard(k, x - b * 0.5, y - b * 0.88, b, b * 0.9, {seed: 7, label: false}); ART.strokedText(k, '?', x, y - b * 0.4, h * 0.3, '#FFE27A'); });
    const b = this.btn(this.T.towerBtn, () => { SFX.whoosh(); this.showTower(this.screen); }, 0.62, x, y, d, !this.towerUsed());
    if (!this.towerUsed()) this.newDot(b);
    return b;
  }
  showTower(from = this.towerFrom || 'select') {
    this.towerFrom = from; const back = () => { SFX.whoosh(); from === 'title' ? this.showTitle(true) : from === 'results' ? (this.hide(), this.o.onQuestsBack?.()) : from === 'pause' ? this.showPause(this.pauseName) : this.showSelect(); };
    this.clear(); this.screen = 'tower'; this.root.visible = true; this.t = 2.3; this.phase0 = 2.3; this.whooshed = true;
    const S = this.o, SPK = {yarn: ['yarnTex', 0.5, '#E2CCFF', 'ESTAMBRE'], bal: ['balloonTex', 0.48, '#FFC8DC', 'RATONES GLOBO'], chi: ['chiliTex', 0.48, '#FFC9A8', 'CHILE'], ice: ['blizTex', 0.5, '#CDEFFF', 'VENTISCA'], paw: ['pawTex', 0.48, '#FFE2B8', 'ZARPAZO'], fur: ['furTex', 0.5, '#FFD9A8', 'MECHONES']};
    const kinds = Object.keys(SPK).filter(k => S[SPK[k][0]]);
    const T = this.T;
    T.box = T.box || tex(300, 270, k => ART.cardboard(k, 20, 40, 260, 210, {seed: 11}), 1.5);
    T.lid = T.lid || tex(300, 120, k => { ART.rr(k, 10, 30, 280, 60, 14); k.fillStyle = ART.lin(k, 0, 30, 0, 90, [[0, '#F2C98C'], [1, '#B98048']]); k.fill(); k.lineWidth = 8; k.strokeStyle = '#5A3818'; k.stroke();
      k.fillStyle = 'rgba(232,214,160,0.9)'; k.fillRect(125, 30, 50, 60); k.strokeStyle = 'rgba(90,56,24,0.5)'; k.lineWidth = 3; k.strokeRect(125, 30, 50, 60); }, 1.5);
    T.floor = T.floor || tex(340, 120, k => ART.button(k, 10, 10, 320, 84, '#FFF0C8', '#E7B868'), 1.5);
    T.floorOn = T.floorOn || tex(340, 120, k => ART.button(k, 10, 10, 320, 84, '#FFE68A', '#F2A21C'), 1.5);
    T.floorOff = T.floorOff || tex(340, 120, k => ART.button(k, 10, 10, 320, 84, '#AEB4C8', '#6A7088'), 1.5);
    T.cobrar = T.cobrar || tex(520, 220, k => ART.button(k, 10, 10, 500, 180, '#A6EA62', '#3C9A1C', (k2, x, y, h) => ART.strokedText(k2, '¡COBRAR!', x, y + 6, h * 0.36)), 1.5);
    T.subir = T.subir || tex(520, 220, k => ART.button(k, 10, 10, 500, 180, '#FFD860', '#E8861A', (k2, x, y, h) => ART.strokedText(k2, '¡SUBIR!  ▲', x, y + 6, h * 0.36)), 1.5);
    const FLOORS = 5, GIVE = [1, 1, 2, 2, 3];
    const R = this.tower = {floor: 0, loot: {}, state: 'pick', boxes: []};
    this.item(txt('TORRE DE LA SUERTE', 112, '#FFE27A'), W / 2 + 120, 150, 2.3, 'drop');
    this.btn(T.back, back, 0.62, 110, 110, 2.3);
    const used = this.towerUsed();
    // la torre: 5 pisos apilados (abajo = piso 1), el de arriba con la lata de atún dorada
    const fl = [], fx0 = 330;
    const rail = new Graphics(); for (const dx of [-120, 120]) rail.roundRect(dx - 16, -FLOORS * 205 + 60, 32, FLOORS * 205 + 10, 12).fill(0x8A5A2C).stroke({color: 0x1F2240, width: 7});
    for (let i = 0; i < FLOORS; i++) rail.roundRect(-120, -i * 205 - 120, 240, 18, 8).fill(0x6E4520).stroke({color: 0x1F2240, width: 5});
    this.item(rail, fx0, 1340, 2.32, 'fade');
    for (let i = 0; i < FLOORS; i++) { const c = new Container(), b = new Sprite(i === 0 && !used ? T.floorOn : T.floorOff); b.anchor.set(0.5); b.scale.set(1 / 1.5); c.addChild(b);
      const n = txt(`PISO ${i + 1}`, 46, '#FFFFFF'); n.anchor.set(0.5); n.position.set(-38, -4); c.addChild(n);
      const g = txt(`×${GIVE[i]}`, 40, i ? '#FFE27A' : '#C9D2FF', 0.22); g.anchor.set(0.5); g.position.set(100, -2); c.addChild(g);   // premio por caja en ese piso
      c.lab = n; c.base = b; fl.push(c); this.item(c, fx0, 1330 - i * 205, 2.35 + i * 0.07); }
    const tn = this.item(new Sprite(T.tuna), fx0, 1330 - FLOORS * 205 + 60, 2.75, 'pop', 1 / 1.5 * 1.1); tn.anchor.set(0.5);
    // marcador del gato en el piso actual (Omi asomado)
    const c0 = S.cats[1], cat = new Sprite(c0.tex); cat.anchor.set(c0.ax, c0.ay);
    const catIt = this.item(cat, fx0 + 225, 1330, 2.7, 'pop', 120 / c0.tex.height); catIt.rotation = 0.15;
    // botín: pastilla abajo con los hechizos ganados en esta subida
    const LX = W / 2 + 200, LY = 1390, lootC = new Container(); this.item(lootC, LX, LY, 2.5); R.shown = {}; R.kick = {}; lootC.ic = {};
    const drawLoot = () => { lootC.removeChildren().forEach(o => o.destroy()); const ks = Object.keys(R.loot); const PW = Math.max(520, 220 + ks.length * 190);
      lootC.addChild(new Graphics().roundRect(-PW / 2, -70, PW, 140, 70).fill({color: 0x14163A, alpha: 0.6}).stroke({color: 0xFFFFFF, width: 4, alpha: 0.2}));
      const h = txt('BOTÍN', 48, '#FFE27A'); h.anchor.set(0.5); h.x = -PW / 2 + 110; lootC.addChild(h);
      if (!ks.length) { const e = txt('—', 50, '#8A90AA'); e.anchor.set(0.5); e.x = 60; lootC.addChild(e); }
      lootC.ic = {}; ks.forEach((k, i) => { const sp = new Sprite(S[SPK[k][0]]); sp.anchor.set(0.5); sp.scale.set(SPK[k][1] * 0.62); sp.position.set(-PW / 2 + 290 + i * 190, 0); lootC.addChild(sp);
        const have = R.shown[k] || 0; sp.alpha = have ? 1 : 0.3;   // el número sube cuando el premio llega volando
        const n = txt(have ? '×' + have : '', 46, R.kick[k] > 0.05 ? '#A8F06A' : SPK[k][2]); n.anchor.set(0, 0.5); n.position.set(sp.x + 34, 8); lootC.addChild(n);
        lootC.ic[k] = {sp, n, x: LX + sp.x, sc: SPK[k][1] * 0.62}; }); };
    // las casillas del botín brincan cuando les cae un premio
    this.tw.push(dt => { if (lootC.destroyed) return false; for (const k in R.kick) { const L = lootC.ic[k]; R.kick[k] = Math.max(0, R.kick[k] - dt * 4); if (!L || L.sp.destroyed) continue;
      const p = Math.sin(R.kick[k] * Math.PI); L.sp.scale.set(L.sc * (1 + 0.5 * p)); L.n.scale.set(1 + 0.35 * p); if (R.kick[k] <= 0.05 && L.n.style.fill !== SPK[k][2]) L.n.style.fill = SPK[k][2]; } });
    const alive = () => this.tower === R && this.screen === 'tower';
    drawLoot();
    // INVENTARIO a la derecha: al cobrar, el botín vuela a sus casillas (como en las misiones)
    const IRW = {}; kinds.forEach(k => { IRW[k] = [SPK[k][0], SPK[k][1] * 0.85]; }); const inv = this.invCol(IRW, 1918, 360, 2.6);
    const msg = this.item(txt(used ? '¡YA SUBISTE HOY!\nVUELVE MAÑANA' : '¡ELIGE UNA CAJA!', 70, used ? '#FFB04A' : '#FFFFFF'), W / 2 + 200, 420, 2.6);
    const BX = [W / 2 - 240, W / 2 + 170, W / 2 + 580], BY = 840;
    const setFloorLook = () => fl.forEach((c, i) => { c.base.texture = i < R.floor ? T.floor : i === R.floor ? T.floorOn : T.floorOff; });
    const pickPrize = f => { const fk = this.o.towerPrize; if (fk && kinds.includes(fk)) return {k: fk, n: fk === 'fur' ? GIVE[f] * 3 : GIVE[f]};   // (prueba: GAME.menus.o.towerPrize)
      const w = kinds.map(k => k === 'paw' ? 0.5 + f * 0.25 : 1), tot = w.reduce((a, b) => a + b, 0); let r = Math.random() * tot, i = 0; while ((r -= w[i]) > 0 && i < w.length - 1) i++; return {k: kinds[i], n: kinds[i] === 'fur' ? GIVE[f] * 3 : GIVE[f]}; };   // mechones: ×3 por caja (para los 3 gatos)
    const deal = () => {   // cajas nuevas del piso: caen desde arriba con rebote
      for (const b of R.boxes) b.c.destroy({children: true}); R.boxes = []; R.state = 'pick';
      const mouseAt = R.floor === 0 ? -1 : Math.floor(Math.random() * 3);
      BX.forEach((x, i) => { const c = new Container(), body = new Sprite(T.box), lid = new Sprite(T.lid); body.anchor.set(0.5, 0.62); lid.anchor.set(0.5, 0.5); lid.y = -150; body.scale.set(1 / 1.5 * 1.25); lid.scale.set(1 / 1.5 * 1.25);
        const q = txt('?', 120, '#FFE27A'); q.anchor.set(0.5); q.y = -8; c.addChild(body, lid, q); c.position.set(x, BY - 900); this.box.addChild(c);
        const B = {c, body, lid, q, i, mouse: i === mouseAt, prize: i === mouseAt ? null : pickPrize(R.floor), t: -0.12 * i, open: -1, x};
        R.boxes.push(B);
        this.press(c, () => choose(B));
        this.tw.push(dt => { if (B.c.destroyed) return false; B.t += dt; const u = clamp01(B.t / 0.5);
          B.c.y = BY - 900 * (1 - bounceOut(u)); if (B.open < 0 && R.state === 'pick') { const wob = Math.sin(this.t * 3 + i) * 0.03; B.c.rotation = wob; const br = 1 + Math.sin(this.t * 4 + i * 2) * 0.02; B.c.scale.set(1 / Math.sqrt(br), br); }
          if (u >= 1 && !B.landed) { B.landed = true; SFX.pop(); } }); });
    };
    // abrir una caja: tiembla, la tapa sale volando, sale el premio (o el ratón) con rebote
    const openBox = (B, mine) => { B.open = 0; B.q.visible = false; let content = null;
      if (B.mouse) { const m = new Sprite(S.smallMouseTex); m.anchor.set(0.5); m.scale.set(1.3); content = new Container(); content.addChild(m); }
      else { const sp = new Sprite(S[SPK[B.prize.k][0]]); sp.anchor.set(0.5); content = new Container(); content.addChild(sp); sp.scale.set(SPK[B.prize.k][1] * 2.1);
        const n = txt('×' + B.prize.n, 80, SPK[B.prize.k][2]); n.anchor.set(0.5); n.position.set(105, 80); content.addChild(n); }
      content.y = -40; content.scale.set(0); B.c.addChild(content);   // encima de la tapa
      if (!mine) { B.c.alpha = 0.75; }
      this.tw.push(dt => { if (B.c.destroyed) return false; const T0 = B.open += dt, sh = mine ? 0.4 : 0;
        if (T0 < sh) { B.c.rotation = Math.sin(T0 * 55) * 0.07 * (T0 / sh); return; }
        const v = T0 - sh; B.c.rotation = 0;
        B.lid.y = -150 - 620 * v + 1500 * v * v; B.lid.x = (B.i - 1 || 0.7) * 300 * v; B.lid.rotation = (B.i - 1 || 1) * v * 6; B.lid.alpha = clamp01(1 - (v - 0.35) / 0.25);
        const u = clamp01(v / 0.35); content.scale.set((mine ? 1 : 0.7) * backOut(u, 2.4)); content.y = -40 - 210 * backOut(u, 1.6);
        if (B.mouse && v > 0.35) { content.rotation = Math.sin(v * 14) * 0.12; content.y += Math.abs(Math.sin(v * 9)) * -24;
          // el ladrón se ríe y sale corriendo con el botín (a brincos, hacia la derecha)
          if (mine && v > 1.5) { const w = v - 1.5; content.x = 1500 * w * w + 300 * w; content.y -= Math.abs(Math.sin(w * 12)) * 60; content.rotation = 0.25; if (!B.ran) { B.ran = 1; SFX.giggle(); SFX.whoosh(); } } }
        if (v > 0.7 && !mine) return false;
        if (v > 3) return false; });
      if (mine) setTimeout(() => SFX.canOpen?.(), 400);
    };
    const choose = B => { if (R.state !== 'pick' || used || this.screen !== 'tower') return; R.state = 'open'; R.picked = B;
      if (!this.o.towerFree) try { localStorage.setItem(this.towerKey(), this.o.dayStr()); } catch (e) {}
      if (this.o.towerMouse != null) { B.mouse = !!this.o.towerMouse && R.floor > 0; if (B.mouse) B.prize = null; else if (!B.prize) B.prize = pickPrize(R.floor); }
      openBox(B, true); SFX.whoosh();
      setTimeout(() => { if (this.screen !== 'tower' || this.tower !== R) return;
        if (B.mouse) { SFX.giggle?.(); msg.text = '¡UN RATÓN LADRÓN!\n¡SE LLEVÓ TU BOTÍN!'; msg.style.fill = '#FF8A7A';
          // el botín sale volando del BOTÍN y se lo traga la caja del ladrón
          Object.keys(lootC.ic).forEach((k, i) => { const L = lootC.ic[k]; this.arcFly(S[SPK[k][0]], L.sc, L.sc * 0.5, L.x, LY, B.x, BY - 250, 0.05 + i * 0.1, i, () => SFX.pop?.(), alive); });
          R.loot = {}; R.shown = {}; drawLoot(); R.state = 'lost'; lootC.alpha = 0.5;
          this.btn(T.back, back, 0.8, W / 2 + 200, 1180, this.t + 0.5); }
        else { const k = B.prize.k, N = Math.min(5, B.prize.n); let left = B.prize.n; R.loot[k] = (R.loot[k] || 0) + B.prize.n; drawLoot(); SFX.star(Math.min(2, R.floor >> 1)); this.burst2(B.x, BY - 260);
          // el premio sale de la caja y cae en el BOTÍN (de a poquito; la casilla brinca y el número sube)
          for (let q = 0; q < N; q++) { const amt = q === N - 1 ? left : Math.round(B.prize.n / N); left -= amt;
            this.arcFly(S[SPK[k][0]], SPK[k][1] * 1.2, SPK[k][1] * 0.62, B.x + (q - (N - 1) / 2) * 34, BY - 250, lootC.ic[k].x, LY, 0.25 + q * 0.08, q,
              () => { if (R.state === 'cashed') return; R.shown[k] = Math.min(R.loot[k] || 0, (R.shown[k] || 0) + amt); R.kick[k] = 1; drawLoot(); SFX.pop?.(); if (R.shown[k] === R.loot[k]) this.burst2(lootC.ic[k].x, LY); }, alive); }
          if (R.floor === FLOORS - 1) { msg.text = '¡LLEGASTE A LA CIMA!'; msg.style.fill = '#A8F06A'; setTimeout(() => alive() && R.state === 'open' && cash(), 1300); }
          else { R.state = 'decide'; msg.text = R.floor === 0 ? '¿COBRAS O SUBES?\n(ARRIBA PUEDE HABER UN RATÓN)' : '¿COBRAS O SUBES?'; msg.style.fill = '#FFFFFF';
            R.bC = this.btn(T.cobrar, () => cash(), 0.62, W / 2 - 20, 1185, this.t + 0.2); R.bS = this.btn(T.subir, () => up(), 0.62, W / 2 + 420, 1185, this.t + 0.3, true); } }
        // las otras cajas enseñan lo que traían (como AB2)
        setTimeout(() => { if (this.tower === R && this.screen === 'tower') R.boxes.filter(o => o !== B).forEach(o => openBox(o, false)); }, 500);
      }, 820); };
    const killBtns = () => { for (const b of [R.bC, R.bS]) if (b && !b.destroyed) { this.buttons.splice(this.buttons.indexOf(b), 1); this.items = this.items.filter(a => a.o !== b); b.destroy(); } R.bC = R.bS = null; };
    const cash = () => { killBtns(); R.state = 'cashed'; for (const k in R.loot) this.o.addSpell(k, R.loot[k]); this.gain = {...R.loot}; SFX.win?.(); this.burst2(LX, LY); R.shown = {...R.loot}; drawLoot();
      // el botín vuela del BOTÍN a la columna de inventario (cada casilla brinca y suma); el botín se apaga
      const ks = Object.keys(R.loot); if (ks.length) this.flyInv(inv, IRW, R.loot, lootC.ic[ks[0]].x, LY - 10, 0.15, ks.length > 1 ? lootC.ic[ks[1]].x - lootC.ic[ks[0]].x : 190);
      let fa = 0; this.tw.push(dt => { if (lootC.destroyed) return false; fa += dt; for (const k in lootC.ic) lootC.ic[k].sp.alpha = Math.max(0.35, 1 - fa * 1.2); return fa < 0.6; });
      msg.text = '¡BOTÍN COBRADO!'; msg.style.fill = '#A8F06A'; lootC.scale.set(1.12); this.tw.push(dt => { const s = lootC.scale.x - (lootC.scale.x - 1) * Math.min(1, dt * 6); lootC.scale.set(s); return Math.abs(s - 1) > 0.002; });
      this.btn(T.back, back, 0.8, W / 2 + 200, 1180, this.t + 1.2, true); };
    const up = () => { killBtns(); R.floor++; setFloorLook(); SFX.whoosh(); msg.text = '¡ELIGE UNA CAJA!'; msg.style.fill = '#FFFFFF';
      const y0 = catIt.y, y1 = 1330 - R.floor * 205; let v = 0; this.tw.push(dt => { v += dt; const u = clamp01(v / 0.45); catIt.y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * 90; catIt.x = fx0 + 225; return u < 1; });
      deal(); };
    if (!used) setTimeout(() => { if (this.tower === R && this.screen === 'tower') deal(); }, 450);
    else { fl[0].base.texture = T.floorOff; lootC.alpha = 0; msg.y = 360;
      // cajas cerradas (grises) con el reloj de la siguiente subida (a medianoche), como el contador de AB2
      BX.forEach((x, i) => { const c = new Container(), body = new Sprite(T.box), lid = new Sprite(T.lid); body.anchor.set(0.5, 0.62); lid.anchor.set(0.5); lid.y = -150; body.scale.set(1 / 1.5 * 1.25); lid.scale.set(1 / 1.5 * 1.25);
        c.addChild(body, lid); const lk = new Sprite(T.lock); lk.anchor.set(0.5); lk.scale.set(1 / 1.5); lk.y = -10; c.addChild(lk); body.tint = lid.tint = 0x9AA0B8; this.item(c, x, BY, 2.6 + i * 0.08); });
      this.countdown('NUEVA SUBIDA EN', W / 2 + 200, 1185, 2.8); }
  }
  // ---------- ¡APACHURRA A LA JEFA! (AB2 King Pig Panic) ----------
  // Una vez al día: 10 s para tocar a la Rata Jefa lo más rápido posible. Cada toque la aplasta (squash, cara apretada,
  // estrellitas); a los 25/50 toques se va llenando de curitas; al final queda mareada. Premio: 1 hechizo + 1 por cada 20 toques (máx. 4).
  // decisión tomada (revisar con Samuel): solo en el título; premio en hechizos (no hay monedas en el juego).
  // puntito rojo con "!" en la esquina del botón (AB2: hay algo gratis esperándote)
  newDot(b) { const g = new Graphics().circle(0, 5, 34).fill(0x7A1010).circle(0, 0, 34).fill(0xE5341E).stroke({color: 0xFFFFFF, width: 7}); const t = txt('!', 50, '#FFFFFF', 0.12); t.anchor.set(0.5); t.y = 2; g.addChild(t);
    g.position.set(78, -84); b.addChild(g); this.tw.push(() => { if (g.destroyed) return false; const u = (this.t * 1.6) % 1; g.scale.set(1 + (u < 0.2 ? Math.sin(u / 0.2 * Math.PI) * 0.22 : 0)); }); return g; }
  // reloj hasta medianoche (siguiente partida gratis de un minijuego)
  countdown(lbl, x, y, d) { const tm = this.item(txt('', 64, '#FFFFFF'), x, y, d); let last = '';
    this.tw.push(() => { if (tm.destroyed) return false; const D = new Date(), left = 86400 - (D.getHours() * 3600 + D.getMinutes() * 60 + D.getSeconds());
      const v = `${lbl} ${Math.floor(left / 3600)}:${String(Math.floor(left / 60) % 60).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`; if (v !== last) { last = v; tm.text = v; } }); return tm; }
  panicUsed() { if (this.o.towerFree) return false; try { return localStorage.getItem('gatos.panic') === this.o.dayStr?.(); } catch (e) { return false; } }
  panicBtn(x, y, d) {
    if (!this.o.bossFace || !this.o.addSpell) return;
    this.T.panicBtn = this.T.panicBtn || btnTex(150, 'yellow', () => {});
    const b = this.btn(this.T.panicBtn, () => { SFX.whoosh(); this.showPanic(this.screen); }, 0.55, x, y, d, !this.panicUsed());
    const f = new Sprite(this.o.bossFace('laugh')); f.anchor.set(0.5); f.scale.set(0.62); f.y = -6; b.addChild(f);
    if (!this.panicUsed()) this.newDot(b);
    return b;
  }
  showPanic(from = this.panicFrom || 'title') {
    this.panicFrom = from; const back = () => { SFX.whoosh(); from === 'select' ? this.showSelect() : this.showTitle(true); };
    this.clear(); this.screen = 'panic'; this.root.visible = true; this.t = 2.3; this.phase0 = 2.3; this.whooshed = true;
    const S = this.o, T = this.T, used = this.panicUsed(), DUR = 10;
    const kinds = ['yarnTex', 'balloonTex', 'chiliTex', 'blizTex', 'pawTex'].map((t, i) => [t, ['yarn', 'bal', 'chi', 'ice', 'paw'][i]]).filter(a => S[a[0]]);
    T.empezar = T.empezar || tex(560, 220, k => ART.button(k, 10, 10, 540, 180, '#A6EA62', '#3C9A1C', (k2, x, y, h) => ART.strokedText(k2, '¡EMPEZAR!', x, y + 6, h * 0.38)), 1.5);
    this.item(txt('¡APACHURRA A LA JEFA!', 104, '#FFE27A'), W / 2, 150, 2.3, 'drop');
    this.btn(T.back, back, 0.62, 110, 110, 2.3);
    const P = this.panic = {state: used ? 'used' : 'idle', n: 0, t: 0, sq: 0, fl: 0, wob: 0};
    // la jefa en su cojín (reusa el cojín del armario de sombreros)
    const stg = this.item(new Sprite(T.stage), W / 2, 1150, 2.35, 'pop', 1.1); stg.anchor.set(0.5);
    const boss = new Sprite(S.bossFace(used ? 'blink' : 'laugh')); boss.anchor.set(0.5, 0.78);
    const BS = 1.75; this.item(boss, W / 2, 1180, 2.45, 'pop', BS);
    const info = this.item(txt(used ? '¡YA LA APACHURRASTE HOY!\nVUELVE MAÑANA' : '¡TÓCALA LO MÁS RÁPIDO QUE PUEDAS!\n10 SEGUNDOS', 58, used ? '#FFB04A' : '#FFFFFF'), W / 2, 330, 2.5);
    const cnt = this.item(txt('0', 150, '#FFFFFF'), W / 2 + 560, 640, 2.6); cnt.alpha = used ? 0 : 1;
    const lab = this.item(txt('TOQUES', 50, '#C9D2FF'), W / 2 + 560, 740, 2.6); lab.alpha = used ? 0 : 1;
    { let best = 0; try { best = +(localStorage.getItem('gatos.panicBest') || 0); } catch (e) {} if (best && !used) P.bestT = this.item(txt(`MEJOR: ${best}`, 46, '#C9D2FF'), W / 2 + 560, 830, 2.7); }
    // INVENTARIO a la derecha: el premio vuela a sus casillas al terminar
    const IRW = {}; kinds.forEach(([tk, k]) => { IRW[k] = [tk, 0.36]; }); if (S.furTex) IRW.fur = ['furTex', 0.4]; const inv = this.invCol(IRW, 1918, 360, 2.6);
    // barra de tiempo
    const bar = new Graphics(); this.item(bar, W / 2, 460, 2.6); bar.alpha = 0;
    const drawBar = u => bar.clear().roundRect(-500, -26, 1000, 52, 26).fill(0x14163A).roundRect(-494, -20, 988 * Math.max(0, u), 40, 20).fill(u > 0.3 ? 0xFFC93C : 0xFF6A4A).roundRect(-500, -26, 1000, 52, 26).stroke({color: 0x1F2240, width: 8});
    const it = () => this.items.find(q => q.o === boss);
    const start = () => { if (P.state !== 'idle') return; P.state = 'go'; P.t = 0; bar.alpha = 1; drawBar(1); info.text = '¡AHORA!'; info.style.fill = '#A8F06A'; SFX.villain?.();
      if (!this.o.towerFree) try { localStorage.setItem('gatos.panic', this.o.dayStr()); } catch (e) {}
      const b = this.buttons.find(q => q.texture === T.empezar); if (b) { this.buttons.splice(this.buttons.indexOf(b), 1); this.items = this.items.filter(q => q.o !== b); b.destroy(); } };
    if (!used) this.btn(T.empezar, start, 0.62, W / 2 - 640, 700, 2.7, true);
    else this.countdown('OTRA VEZ EN', W / 2, 1400, 2.7);
    boss.eventMode = 'static'; boss.cursor = 'pointer';
    boss.on('pointerdown', e => { e.stopPropagation(); SFX.unlockAudio(); if (P.state === 'idle') start(); if (P.state !== 'go') return;
      P.n++; P.sq = 1; P.fl = 0.13; cnt.text = String(P.n); cnt.scale.set(1.25); P.wob = (Math.random() - 0.5) * 0.3;
      const br = P.n >= 50 ? 2 : P.n >= 25 ? 1 : 0; if (br !== P.br) { P.br = br; if (br) { SFX.star(br); this.burst2(W / 2, 800); } }
      SFX.pop(); if (P.n % 6 === 0) SFX.squeak();
      const lp = e.getLocalPosition ? e.getLocalPosition(this.box) : {x: W / 2, y: 900}; this.sparkAt(lp.x, lp.y); });
    this.tw.push(dt => { if (boss.destroyed) return false; const a = it(); if (!a || this.t < a.t0 + a.dur) return;
      if (P.state === 'go') { P.t += dt; drawBar(1 - P.t / DUR); if (P.t >= DUR) finish(); }
      P.sq = Math.max(0, P.sq - dt * 7); P.fl -= dt; const k = P.sq;
      boss.scale.set(BS * (1 + 0.22 * k), BS * (1 - 0.26 * k)); boss.rotation = P.wob * k + (P.state === 'done' ? Math.sin(this.t * 3) * 0.06 : Math.sin(this.t * 2) * 0.02);
      const ex = P.state === 'done' ? ((this.t * 6 | 0) % 2 ? 'dizzy' : 'dizzy2') : P.fl > 0 ? 'flinch' : P.state === 'used' ? 'blink' : P.state === 'go' ? 'scared' : 'laugh';
      const tx = S.bossFace(ex, P.br || 0); if (boss.texture !== tx) boss.texture = tx;
      cnt.scale.set(Math.max(1, cnt.scale.x - dt * 2)); });
    const finish = () => { P.state = 'done'; bar.alpha = 0; const nP = Math.min(4, 1 + Math.floor(P.n / 20)), loot = {};
      for (let i = 0; i < nP; i++) { const [, k] = kinds[Math.floor(Math.random() * kinds.length)]; loot[k] = (loot[k] || 0) + 1; }
      if (S.furTex) loot.fur = Math.max(1, Math.floor(P.n / 10));   // + mechones para los 3 gatos (1 por cada 10 toques)
      for (const k in loot) S.addSpell(k, loot[k]); this.gain = loot; SFX.win?.(); this.burst2(W / 2, 700);
      info.text = `¡${P.n} TOQUES!  ¡LA DEJASTE MAREADA!`; info.style.fill = '#A8F06A';
      // récord de toques (como el mejor puntaje de AB2)
      let best = 0; try { best = +(localStorage.getItem('gatos.panicBest') || 0); } catch (e) {}
      if (P.bestT) { this.items = this.items.filter(q => q.o !== P.bestT); P.bestT.destroy(); P.bestT = null; }
      const rec = P.n > best; if (rec) try { localStorage.setItem('gatos.panicBest', String(P.n)); } catch (e) {}
      const rt = this.item(txt(rec ? '¡NUEVO RÉCORD!' : `MEJOR: ${best}`, rec ? 56 : 46, rec ? '#FFE27A' : '#C9D2FF'), W / 2 + 560, 830, this.t + 0.4, 'pop'); P.rec = rec;
      // premio: los hechizos ganados en fila
      const ks = Object.keys(loot), row = new Container(); ks.forEach((k, i) => { const tk = k === 'fur' ? 'furTex' : kinds.find(a => a[1] === k)[0], sp = new Sprite(S[tk]); sp.anchor.set(0.5); sp.scale.set(k === 'fur' ? 0.8 : 0.7); sp.x = (i - (ks.length - 1) / 2) * 210; row.addChild(sp);
        const n = txt('×' + loot[k], 70, '#FFFFFF'); n.anchor.set(0.5); n.position.set(sp.x + 65, 55); row.addChild(n); });
      this.item(row, W / 2 - 640, 640, this.t + 0.2);
      // los premios brotan de la fila y vuelan en arco a la columna de inventario (la fila se apaga)
      this.flyInv(inv, IRW, loot, W / 2 - 640 - (ks.length - 1) / 2 * 210, 630, 0.75, 210);
      let fa = -0.75; this.tw.push(dt => { if (row.destroyed) return false; fa += dt; if (fa > 0) row.alpha = Math.max(0.4, 1 - fa * 1.2); return fa < 0.6; });
      this.btn(T.back, back, 0.8, W / 2 - 640, 1000, this.t + 0.6, true); P.res = {n: P.n, loot}; };
  }
  // ---------- MISIONES DEL DÍA (AB2 Daily Quests) ----------
  // botón: portapapeles con palomitas; puntito rojo y latido si hay algo que cobrar
  questBtn(x, y, d) {
    const Q = this.o.getQuests?.(); if (!Q) return; const Wk = this.o.getWeek?.(), wReady = Wk ? Wk.ready : 0;
    this.T.questBtn = this.T.questBtn || btnTex(150, 'green', (k, x, y, h) => { const w = h * 0.42, hh = h * 0.52;
      k.save(); k.translate(x, y + h * 0.03); k.rotate(-0.08);
      ART.rr(k, -w / 2, -hh / 2, w, hh, 10); k.fillStyle = '#B07A3C'; k.fill(); k.lineWidth = 6; k.strokeStyle = '#1F2240'; k.stroke();   // tabla
      ART.rr(k, -w / 2 + 8, -hh / 2 + 12, w - 16, hh - 20, 6); k.fillStyle = '#FFFDF4'; k.fill(); k.lineWidth = 4; k.stroke();          // hoja
      ART.rr(k, -w * 0.22, -hh / 2 - 10, w * 0.44, 22, 8); k.fillStyle = '#C9D2E8'; k.fill(); k.lineWidth = 5; k.stroke();            // clip
      k.lineCap = k.lineJoin = 'round';
      for (let i = 0; i < 3; i++) { const ly = -hh / 2 + 34 + i * 22; k.beginPath(); k.moveTo(-w / 2 + 20, ly); k.lineTo(-w / 2 + 28, ly + 7); k.lineTo(-w / 2 + 40, ly - 7); k.lineWidth = 5; k.strokeStyle = i < 2 ? '#3C9A1C' : '#C3C8DA'; k.stroke();
        k.beginPath(); k.moveTo(-w / 2 + 50, ly); k.lineTo(w / 2 - 18, ly); k.lineWidth = 5; k.strokeStyle = '#8A90AA'; k.stroke(); }
      k.restore(); });
    const b = this.btn(this.T.questBtn, () => { SFX.whoosh(); this.showQuests(this.screen, Q.ready > 0 || !wReady ? 'day' : 'week'); }, 0.6, x, y, d, Q.ready + wReady > 0);
    if (Q.ready + wReady > 0) this.newDot(b);
    else { const left = Q.list.filter(o => !o.done).length; if (left) { const g = new Graphics().roundRect(-44, -26, 88, 52, 26).fill(0x1F2240), t = txt(`${3 - left}/3`, 36, '#FFFFFF', 0.12); t.anchor.set(0.5); g.addChild(t); g.position.set(0, 92); b.addChild(g); } }
    return b;
  }
  qPowTex() { const T = this.T;
    T.qPow = T.qPow || tex(120, 120, k => { k.translate(60, 60); k.beginPath(); for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, r = i % 2 ? 24 : 52; k.lineTo(Math.cos(a) * r, Math.sin(a) * r); } k.closePath();
      k.fillStyle = ART.lin(k, 0, -52, 0, 52, [[0, '#FFF27A'], [1, '#FF8A1F']]); k.fill(); k.lineJoin = 'round'; k.lineWidth = 7; k.strokeStyle = '#1F2240'; k.stroke(); ART.strokedText(k, '!', 0, 4, 46); }, 1.5);
  }
  questIcon(o) { const S = this.o, T = this.T, I = S.questIcons || {};
    this.qPowTex();
    const c = new Container(), disc = new Graphics().circle(0, 6, 78).fill(0x1F2240).circle(0, 0, 78).fill(0x3B4296).stroke({color: 0x1F2240, width: 8}); c.addChild(disc);
      const put = (t, h, x = 0, y = 0, r = 0) => { const sp = new Sprite(t); sp.anchor.set(0.5); sp.scale.set(h / Math.max(t.width, t.height)); sp.position.set(x, y); sp.rotation = r; c.addChild(sp); return sp; };
      if (o.k === 'cat') { const ct = S.cats[['mako', 'omi', 'miu'].indexOf(o.cat)]; const sp = new Sprite(ct.tex); sp.anchor.set(ct.ax, ct.ay); sp.scale.set(128 / ct.tex.height); sp.y = 10; c.addChild(sp); }
      else if (o.k === 'win') put(T.tuna, 118, 0, 4, 0.1);
      else if (o.k === 'star3') { put(T.starOn, 62, -44, 14, -0.2); put(T.starOn, 62, 44, 14, 0.2); put(T.starOn, 78, 0, -14); }
      else if (o.k === 'power') put(T.qPow, 120);
      else if (o.k === 'multi' && I.mice) { put(I.mice, 84, -30, 14, -0.25); put(I.mice, 84, 30, -8, 0.2); }
      else if (o.k === 'tnt' && I.tnt) { put(I.tnt, 104, 0, 8, -0.08); const f = new Graphics(); for (let j = 0; j < 7; j++) { const a = -Math.PI / 2 + (j - 3) * 0.42; f.moveTo(Math.cos(a) * 26, -30 + Math.sin(a) * 26).lineTo(Math.cos(a) * 50, -30 + Math.sin(a) * 50); } f.stroke({color: 0xFFE27A, width: 7, cap: 'round'}); c.addChild(f); }
      else if (o.k === 'strike') { const g = new Graphics().star(0, 0, 14, 70, 48).fill(0xFFB02E).stroke({color: 0x1F2240, width: 6, join: 'round'}); g.rotation = 0.1; c.addChild(g);
        const t = txt('¡CHUZA!', 30, '#FFFFFF'); t.anchor.set(0.5); t.rotation = -0.12; c.addChild(t); }
      else if (o.k === 'wake' && I.wake) { put(I.wake, 118, -6, 10); for (const [x, y, sz] of [[34, -34, 30], [52, -58, 24]]) { const z = txt('Z', sz, '#CFE6FF'); z.anchor.set(0.5); z.position.set(x, y); z.rotation = 0.2; c.addChild(z); }
        const bang = txt('!', 46, '#FFE27A'); bang.anchor.set(0.5); bang.position.set(-50, -36); bang.rotation = -0.25; c.addChild(bang); }
      else if (o.k === 'daily') { const g = new Graphics().roundRect(-48, -46, 96, 96, 14).fill(0xFFFFFF).stroke({color: 0x1F2240, width: 6}).roundRect(-48, -46, 96, 32, 14).fill(0xE8433A).rect(-48, -26, 96, 12).fill(0xE8433A)
          .roundRect(-48, -46, 96, 96, 14).stroke({color: 0x1F2240, width: 6}).roundRect(-28, -56, 10, 22, 5).fill(0x1F2240).roundRect(18, -56, 10, 22, 5).fill(0x1F2240); g.rotation = -0.08; c.addChild(g);
        const t = txt(String(new Date().getDate()), 48, '#E8433A'); t.anchor.set(0.5); t.position.set(2, 18); t.rotation = -0.08; c.addChild(t); }
      else if (I[o.k]) put(I[o.k], o.k === 'mice' ? 118 : 112, 0, o.k === 'mice' ? 4 : 0, o.k === 'mice' ? 0 : 0.08);
    return c; }
  showQuests(from = this.questFrom || 'select', tab = this.qTab || 'day') {
    this.questFrom = from; this.qTab = tab; const wk = tab === 'week' && !!this.o.getWeek, getQ = wk ? () => this.o.getWeek() : () => this.o.getQuests(), claimQ = wk ? i => this.o.claimWeek(i) : i => this.o.claimQuest(i); const back = () => { SFX.whoosh(); from === 'title' ? this.showTitle(true) : from === 'results' ? (this.hide(), this.o.onQuestsBack?.()) : from === 'pause' ? this.showPause(this.pauseName) : this.showSelect(); };
    this.clear(); this.screen = 'quests'; this.root.visible = true; this.t = 2.3; this.phase0 = 2.3; this.whooshed = true;
    const S = this.o, T = this.T, I = S.questIcons || {};
    const RW = {yarn: ['yarnTex', 0.42], bal: ['balloonTex', 0.4], chi: ['chiliTex', 0.4], ice: ['blizTex', 0.42], paw: ['pawTex', 0.4], fur: ['furTex', 0.44]};
    T.qRow = T.qRow || tex(1500, 250, k => ART.button(k, 10, 10, 1480, 210, '#FFF0C8', '#E7B868'), 1.5);
    T.qRowOk = T.qRowOk || tex(1500, 250, k => ART.button(k, 10, 10, 1480, 210, '#D8F5B8', '#7CC24A'), 1.5);
    T.qRowDone = T.qRowDone || tex(1500, 250, k => ART.button(k, 10, 10, 1480, 210, '#C9CEDF', '#8A90AA'), 1.5);
    T.qCobrar = T.qCobrar || tex(400, 190, k => ART.button(k, 10, 10, 380, 150, '#A6EA62', '#3C9A1C', (k2, x, y, h) => ART.strokedText(k2, '¡COBRAR!', x, y + 5, h * 0.36)), 1.5);
    T.qAbrir = T.qAbrir || tex(400, 190, k => ART.button(k, 10, 10, 380, 150, '#FFD860', '#E8861A', (k2, x, y, h) => ART.strokedText(k2, '¡ABRIR!', x, y + 5, h * 0.38)), 1.5);
    T.qGift = T.qGift || tex(300, 280, k => { ART.cardboard(k, 30, 70, 240, 190, {seed: 9, label: false}); k.fillStyle = '#E5341E'; k.fillRect(132, 70, 36, 190); k.lineWidth = 5; k.strokeStyle = '#7A1010'; k.strokeRect(132, 70, 36, 190); }, 1.5);
    T.qGiftLid = T.qGiftLid || tex(320, 160, k => { ART.rr(k, 20, 60, 280, 60, 14); k.fillStyle = ART.lin(k, 0, 60, 0, 120, [[0, '#F2C98C'], [1, '#B98048']]); k.fill(); k.lineWidth = 8; k.strokeStyle = '#5A3818'; k.stroke();
      k.fillStyle = '#E5341E'; k.fillRect(142, 60, 36, 60); k.lineJoin = 'round';
      for (const s of [-1, 1]) { k.beginPath(); k.ellipse(160 + s * 44, 38, 44, 26, s * 0.35, 0, 7); k.fillStyle = '#FF5A3C'; k.fill(); k.lineWidth = 7; k.strokeStyle = '#7A1010'; k.stroke(); }
      k.beginPath(); k.arc(160, 48, 18, 0, 7); k.fillStyle = '#E5341E'; k.fill(); k.stroke(); }, 1.5);
    this.btn(T.back, back, 0.62, 110, 110, 2.3);
    let Q = getQ();
    // pestañas DEL DÍA / DE LA SEMANA (AB2: pestañas gorditas arriba; la activa brilla, la otra con puntito si tiene algo que cobrar)
    if (this.o.getWeek) { const tabT = (on, w) => tex(620, 170, k => ART.button(k, 10, 10, 600, 130, on ? (w ? '#E3A8FF' : '#A6EA62') : '#8E95B8', on ? (w ? '#7A34B8' : '#3C9A1C') : '#4A5078'), 1.5);
      T.qTab = T.qTab || [tabT(0, 0), tabT(1, 0), tabT(0, 1), tabT(1, 1)];
      [['day', 'DEL DÍA', -330], ['week', 'DE LA SEMANA', 330]].forEach(([k, lb, dx]) => { const on = k === tab, c = new Container(), bg = new Sprite(T.qTab[(k === 'week' ? 2 : 0) + (on ? 1 : 0)]); bg.anchor.set(0.5, 0.5); bg.scale.set(1 / 1.5); c.addChild(bg);
        const t = txt(lb, on ? 66 : 56, on ? '#FFFFFF' : '#D6DAF0'); t.anchor.set(0.5); t.y = -6; c.addChild(t);
        if (k === 'week') { const cf = new Sprite(this.chestTex()[0]); cf.anchor.set(0.5); cf.scale.set(1 / 1.5 * 0.3); cf.position.set(-232, -8); c.addChild(cf); t.x = 34; }
        if (!on) { c.alpha = 0.92; const oq = k === 'week' ? this.o.getWeek() : this.o.getQuests(); if (oq.ready > 0) { const dot = this.newDot(c); dot.position.set(270, -50); } this.press(c, () => { SFX.whoosh(); this.showQuests(from, k); }); }
        this.item(c, W / 2 + dx, 150, 2.3 + (on ? 0 : 0.05), on ? 'drop' : 'pop', on ? 1.04 : 0.9); }); }
    else this.item(txt('MISIONES DEL DÍA', 112, '#A8F06A'), W / 2, 150, 2.3, 'drop');
    const icon = o => this.questIcon(o);
    const rewardRow = (rw, sc = 1) => { const c = new Container(), ks = Object.keys(rw);
      ks.forEach((k, i) => { const t = S[RW[k][0]]; if (!t) return; const sp = new Sprite(t); sp.anchor.set(0.5); sp.scale.set(RW[k][1] * sc); sp.x = (i - (ks.length - 1) / 2) * 175 * sc - 30 * sc; c.addChild(sp);
        const n = txt('×' + rw[k], 50 * sc, '#FFFFFF'); n.anchor.set(0, 0.5); n.position.set(sp.x + 40 * sc, 14 * sc); c.addChild(n); }); return c; };
    const rows = [];
    Q.list.forEach((o, i) => { const y = 430 + i * 262, c = new Container(), d = 2.45 + i * 0.1;
      const bg = new Sprite(o.claimed ? T.qRowDone : o.done ? T.qRowOk : T.qRow); bg.anchor.set(0.5, 0.46); bg.scale.set(1 / 1.5); c.addChild(bg);
      const ic = icon(o); ic.x = -615; c.addChild(ic);
      const t = txt(o.txt, 58, '#FFFFFF'); t.anchor.set(0, 0.5); t.position.set(-500, -36); if (t.width > 640) t.scale.set(640 / t.width); c.addChild(t);
      // barra de avance con "p/n"
      const BW = 640, bar = new Graphics(), u = Math.min(1, o.p / o.n);
      bar.roundRect(-500, 22, BW, 50, 25).fill(0x1F2240).roundRect(-494, 28, Math.max(38, (BW - 12) * u), 38, 19).fill(o.done ? 0x4CC22A : 0xFFC93C).roundRect(-488, 31, Math.max(26, (BW - 24) * u), 12, 6).fill({color: 0xFFFFFF, alpha: 0.35});
      if (!u) bar.alpha = 0.85; c.addChild(bar);
      const pt = txt(`${o.p}/${o.n}`, 38, '#FFFFFF', 0.2); pt.anchor.set(0.5); pt.position.set(-500 + BW / 2, 48); c.addChild(pt);
      // premio de la misión (a la derecha)
      const two = Object.keys(o.rw).length > 1, rwBg = new Graphics().roundRect(two ? -150 : -125, -72, two ? 300 : 250, 144, 40).fill({color: 0x1F2240, alpha: 0.14}); rwBg.x = 255; c.addChild(rwBg);
      const rw = rewardRow(o.rw, two ? 0.88 : 1.25); rw.position.set(two ? 268 : 255, 0); c.addChild(rw); if (o.claimed) rw.alpha = 0.45;
      const R = {o, c, bg, rw, i, y};
      if (o.claimed) { const ck = new Sprite(T.check); ck.anchor.set(0.5); ck.scale.set(1 / 1.5 * 1.4); ck.position.set(560, 0); c.addChild(ck); }
      else if (!o.done) { const lk = txt('EN CURSO', 40, '#C9D2FF', 0.2); lk.anchor.set(0.5); lk.position.set(560, 0); c.addChild(lk); }
      this.item(c, W / 2, y, d, 'pop', 1, {});
      if (o.done && !o.claimed) R.b = this.btn(T.qCobrar, () => claim(R), 0.52, W / 2 + 570, y, d + 0.25, true);
      rows.push(R); });
    // caja de bono: se abre cuando cobraste las 3
    const by = 1235, CH = wk ? this.chestTex() : null, gift = new Container(), gb = new Sprite(wk ? CH[0] : T.qGift), gl = new Sprite(wk ? CH[1] : T.qGiftLid); gb.anchor.set(0.5, 0.6); gl.anchor.set(wk ? 0.075 : 0.5, wk ? 0.86 : 0.55);
    gb.scale.set(1 / 1.5 * (wk ? 0.9 : 0.82)); gl.scale.set(1 / 1.5 * (wk ? 0.9 : 0.82)); gl.y = wk ? -80 : -100; const glY = gl.y; if (wk) gl.x = -(0.5 - 0.075) * gl.width;
    if (wk) { const glow = new Sprite(CH[2]); glow.anchor.set(0.5); glow.blendMode = 'add'; glow.y = -60; glow.alpha = 0; gift.addChild(glow); gift.glow = glow; }
    gift.addChild(gb, gl); if (wk && Q.bonus.claimed) { gl.rotation = -1.75; gl.alpha = 1; }
    this.item(gift, W / 2 - 560, by, 2.8, 'pop', 1, {});
    const gT = this.item(txt('', 54, '#FFE27A'), W / 2 - 90, by - 40, 2.85); const brw = rewardRow(Q.bonus.rw, wk ? 0.72 : 1.05); this.item(brw, wk ? W / 2 + 10 : W / 2 - 90, by + 60, 2.9);
    const setGift = () => { Q = getQ(); const B = Q.bonus;
      gT.text = B.claimed ? (wk ? '¡COFRE ABIERTO!' : '¡BONO COBRADO!') : B.ready ? (wk ? '¡COFRE DE LA SEMANA LISTO!' : '¡CAJA DE BONO LISTA!') : `COBRA LAS 3 MISIONES (${Q.list.filter(o => o.claimed).length}/3)`; gT.style.fill = B.claimed ? '#A8F06A' : B.ready ? '#FFE27A' : '#C9D2FF';
      brw.alpha = B.claimed ? 0.45 : 1; gift.alpha = B.ready || B.claimed ? 1 : 0.7; gb.tint = gl.tint = B.ready || B.claimed ? 0xFFFFFF : 0x9AA0B8;
      if (B.ready && !B.claimed && !this.qOpenB) this.qOpenB = this.btn(T.qAbrir, () => openGift(), 0.6, W / 2 + 560, by, this.t + 0.3, true); };
    this.qOpenB = null; if (Q.bonus.claimed && !wk) { gl.alpha = 0; }
    setGift();
    // la caja se mece (y tiembla más cuando está lista)
    this.tw.push(dt => { if (gift.destroyed) return false; const B = Q.bonus; if (B.claimed) { gift.rotation = 0; return; } const amp = B.ready ? 0.06 : 0.015, f = B.ready ? 9 : 2.5;
      gift.rotation = Math.sin(this.t * f) * amp * (B.ready ? (Math.sin(this.t * 1.7) > 0.3 ? 1 : 0.2) : 1);
      if (gift.glow) gift.glow.alpha = B.ready ? 0.45 + 0.25 * Math.sin(this.t * 4) : 0; if (wk && B.ready && !gl.op) gl.y = glY - Math.max(0, Math.sin(this.t * 9)) * 6 * (Math.sin(this.t * 1.7) > 0.3 ? 1 : 0); });
    if (wk) { const end = Date.now() + Q.left * 1000, tm = this.item(txt('', 64, '#FFFFFF'), W / 2, 1430, 3.0); tm.alpha = 0.85; let last = '';
      this.tw.push(() => { if (tm.destroyed) return false; const l = Math.max(0, Math.round((end - Date.now()) / 1000)), dd = Math.floor(l / 86400), hh = Math.floor(l / 3600) % 24;
        const v = `NUEVAS EN ${dd ? dd + (dd > 1 ? ' DÍAS ' : ' DÍA ') : ''}${hh}:${String(Math.floor(l / 60) % 60).padStart(2, '0')}:${String(l % 60).padStart(2, '0')}`; if (v !== last) { last = v; tm.text = v; } }); }
    else this.countdown('NUEVAS MISIONES EN', W / 2, 1430, 3.0).alpha = 0.85;
    // INVENTARIO a la derecha (AB2: al cobrar, los premios vuelan en arco a su casilla y el contador sube de a uno)
    const slots = this.invCol(RW), fly = (rw, x0, y0, d0) => this.flyInv(slots, RW, rw, x0, y0, d0);
    const killB = b => { if (!b || b.destroyed) return; this.buttons.splice(this.buttons.indexOf(b), 1); this.items = this.items.filter(a => a.o !== b); b.destroy(); };
    const addGain = rw => { this.gain = this.gain || {}; for (const k in rw) this.gain[k] = (this.gain[k] || 0) + rw[k]; };
    const claim = R => { const rw = claimQ(R.i); if (!rw) return; killB(R.b); R.b = null; addGain(rw);
      SFX.win?.(); this.burst2(W / 2 + 255, R.y); R.bg.texture = T.qRowDone; R.rw.alpha = 0.45;
      // los premios saltan con "+n" verde y la palomita cae como sello
      Object.keys(rw).forEach((k, j) => this.item(txt('+' + rw[k], 64, '#A8F06A'), W / 2 + 255 + j * 150, R.y - 80, this.t + 0.05 + j * 0.1, 'drop'));
      { const n = Object.keys(rw).length; fly(rw, W / 2 + 255 - (n - 1) * 75, R.y); }
      const ck = new Sprite(T.check); ck.anchor.set(0.5); ck.position.set(560, 0); R.c.addChild(ck); let v = 0; ck.scale.set(0);
      this.tw.push(dt => { if (ck.destroyed) return false; v += dt; const u = clamp01(v / 0.3); ck.scale.set(1 / 1.5 * 1.4 * (1 + (1 - u) * 1.3)); ck.rotation = (1 - u) * 0.6; if (u >= 1 && !ck.thud) { ck.thud = 1; SFX.pop(); } return u < 1; });
      setGift(); };
    const openGift = () => { const rw = claimQ(-1); gl.op = 1; if (!rw) return; killB(this.qOpenB); this.qOpenB = null; addGain(rw); SFX.whoosh(); setTimeout(() => SFX.canOpen?.(), 200);
      let v = 0; const got = rewardRow(rw, 1.1); got.position.set(0, -90); got.scale.set(0); gift.addChild(got);
      this.tw.push(dt => { if (gift.destroyed) return false; v += dt; const sh = 0.35;
        if (v < sh) { gift.rotation = Math.sin(v * 60) * 0.08 * (v / sh); return true; }
        const w = v - sh; gift.rotation = 0; if (wk) { gl.rotation = -1.75 * backOut(clamp01(w / 0.3), 2.4); gift.scale.set(1 + 0.12 * Math.sin(clamp01(w / 0.25) * Math.PI)); } else { gl.y = glY - 700 * w + 1600 * w * w; gl.x = 260 * w; gl.rotation = w * 5; gl.alpha = clamp01(1 - (w - 0.35) / 0.25); }
        const u = clamp01((w - (wk ? 0.12 : 0)) / 0.4); got.scale.set(Math.max(0.001, backOut(u, 2.2)) * (wk ? 0.62 : 1)); got.y = (wk ? -60 : -90) - 70 * backOut(u, 1.5); if (wk) got.x = 170 * backOut(u, 1.2);
        if (w > 0.15 && !got.fx) { got.fx = 1; fly(rw, W / 2 - 560 - (Object.keys(rw).length - 1) * 75, by - 200, 0.35); SFX.fanfare?.(); this.burst2(W / 2 - 560, by - 200); if (wk) { setTimeout(() => this.burst2(W / 2 - 560, by - 160), 160); setTimeout(() => SFX.star?.(3), 260); } }
        if (gift.glow) gift.glow.alpha = Math.max(gift.glow.alpha, clamp01(1 - w / 1.2) * 1.2);
        return w < 1.2; });
      setGift(); };
  }
  // cofre de la semana: madera con herrajes dorados, tapa curva aparte (salta al abrir) y resplandor aditivo
  chestTex() { const T = this.T; if (T.chest) return T.chest;
    const band = (k, x, y, w, h) => { k.fillStyle = ART.lin(k, x, y, x, y + h, [[0, '#FFE58A'], [0.5, '#E8A92A'], [1, '#9A5E10']]); k.fillRect(x, y, w, h); k.lineWidth = 4; k.strokeStyle = '#4A2A08'; k.strokeRect(x, y, w, h); };
    const body = tex(320, 250, k => { k.lineJoin = 'round';
      ART.rr(k, 24, 40, 272, 190, 18); k.fillStyle = ART.lin(k, 0, 40, 0, 230, [[0, '#B4682E'], [1, '#6A3410']]); k.fill(); k.lineWidth = 9; k.strokeStyle = '#3A1C06'; k.stroke();
      k.strokeStyle = 'rgba(58,28,6,0.45)'; k.lineWidth = 4; for (const y of [92, 146, 196]) { k.beginPath(); k.moveTo(34, y); k.lineTo(286, y); k.stroke(); }
      band(k, 60, 40, 34, 190); band(k, 226, 40, 34, 190); band(k, 24, 40, 272, 22);
      ART.rr(k, 132, 52, 56, 70, 12); k.fillStyle = ART.lin(k, 0, 52, 0, 122, [[0, '#FFF0A8'], [1, '#C9861A']]); k.fill(); k.lineWidth = 6; k.strokeStyle = '#4A2A08'; k.stroke();
      k.fillStyle = '#3A1C06'; k.beginPath(); k.arc(160, 80, 9, 0, 7); k.fill(); k.fillRect(156, 82, 8, 22);
      k.fillStyle = 'rgba(255,255,255,0.18)'; ART.rr(k, 36, 66, 248, 18, 9); k.fill(); }, 1.5);
    const lid = tex(320, 170, k => { k.lineJoin = 'round';
      k.beginPath(); k.moveTo(24, 150); k.lineTo(24, 90); k.bezierCurveTo(24, 20, 296, 20, 296, 90); k.lineTo(296, 150); k.closePath();
      k.fillStyle = ART.lin(k, 0, 30, 0, 150, [[0, '#D08240'], [1, '#7A3E14']]); k.fill(); k.lineWidth = 9; k.strokeStyle = '#3A1C06'; k.stroke();
      k.save(); k.clip(); band(k, 60, 0, 34, 160); band(k, 226, 0, 34, 160); band(k, 20, 128, 280, 22); k.restore();
      k.beginPath(); k.moveTo(24, 150); k.lineTo(24, 90); k.bezierCurveTo(24, 20, 296, 20, 296, 90); k.lineTo(296, 150); k.closePath(); k.lineWidth = 9; k.strokeStyle = '#3A1C06'; k.stroke();
      k.fillStyle = 'rgba(255,255,255,0.22)'; k.beginPath(); k.ellipse(130, 58, 80, 14, -0.08, 0, 7); k.fill(); }, 1.5);
    const glow = tex(360, 360, k => { const g = k.createRadialGradient(180, 180, 10, 180, 180, 178); g.addColorStop(0, 'rgba(255,236,150,0.95)'); g.addColorStop(0.4, 'rgba(255,190,60,0.45)'); g.addColorStop(1, 'rgba(255,150,0,0)'); k.fillStyle = g; k.fillRect(0, 0, 360, 360);
      k.globalCompositeOperation = 'lighter'; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.save(); k.translate(180, 180); k.rotate(a); const gg = k.createLinearGradient(0, 0, 175, 0); gg.addColorStop(0, 'rgba(255,240,170,0.5)'); gg.addColorStop(1, 'rgba(255,240,170,0)'); k.fillStyle = gg; k.beginPath(); k.moveTo(0, -7); k.lineTo(175, -18); k.lineTo(175, 18); k.lineTo(0, 7); k.fill(); k.restore(); } }, 1);
    return (T.chest = [body, lid, glow]); }
  sparkAt(x, y) { const ps = [];
    for (let i = 0; i < 5; i++) { const o = new Sprite(this.T.starSm), a = Math.random() * Math.PI * 2, v = 300 + Math.random() * 400; o.anchor.set(0.5); o.position.set(x, y); o.scale.set(0.4 + Math.random() * 0.4); this.box.addChild(o); ps.push({o, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 200, life: 0.45}); }
    this.tw.push(dt => { for (const p of ps) { if (p.o.destroyed) continue; p.vy += 1400 * dt; p.o.x += p.vx * dt; p.o.y += p.vy * dt; p.o.rotation += 8 * dt; p.life -= dt; p.o.alpha = clamp01(p.life / 0.2); if (p.life <= 0) p.o.destroy(); } return ps.some(p => !p.o.destroyed); }); }
  burst2(x, y) { const ps = [];
    for (let i = 0; i < 14; i++) { const o = new Sprite(this.T.starSm), a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 500 + Math.random() * 600;
      o.anchor.set(0.5); o.position.set(x, y); o.scale.set(0.5 + Math.random() * 0.7); this.box.addChild(o); ps.push({o, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: (Math.random() - 0.5) * 12, life: 0.7 + Math.random() * 0.4}); }
    this.tw.push(dt => { for (const p of ps) { if (p.o.destroyed) continue; p.vy += 1500 * dt; p.o.x += p.vx * dt; p.o.y += p.vy * dt; p.o.rotation += p.vr * dt; p.life -= dt; p.o.alpha = clamp01(p.life / 0.3); if (p.life <= 0) p.o.destroy(); } return ps.some(p => !p.o.destroyed); }); }

  // ---------- pausa ----------
  showPause(levelName) {
    this.pauseName = levelName; this.clear(); this.screen = 'pause'; this.root.visible = true; this.t = 2.3; this.phase0 = 2.3; this.whooshed = true;
    const Q = this.o.getQuests?.(), cx = Q ? W / 2 - 255 : W / 2;   // con misiones: panel + tarjeta centrados juntos
    const p = this.item(new Sprite(this.T.pausePanel), cx, 790, 2.3); p.anchor.set(0.5);
    this.item(txt('PAUSA', 120, '#FFE27A'), cx, 450, 2.35, 'drop');
    this.item(txt(levelName, 50, '#C9D2FF'), cx, 560, 2.4);
    this.btn(this.T.resume, () => { this.hide(); this.o.onResume(); }, 0.85, cx, 780, 2.45, true);
    this.btn(this.T.menu, () => { this.hide(); this.o.onQuit(); }, 0.62, cx - 230, 1010, 2.5);
    this.btn(this.T.retry, () => { this.hide(); this.o.onRetry(); }, 0.62, cx, 1010, 2.55);
    this.soundBtn(cx + 230, 1010, 2.6, 0.69);
    // MISIONES DEL DÍA (AB2 las enseña en la pausa): tarjeta a la derecha con el avance de las 3
    if (Q) { const Wk = this.o.getWeek?.(), c = new Container(), PW = 470, PH = Wk ? 760 : 640;
      c.addChild(new Graphics().roundRect(-PW / 2, -PH / 2 + 14, PW, PH, 50).fill(0x14163A).roundRect(-PW / 2, -PH / 2, PW, PH, 50).fill(0x2E3488).stroke({color: 0x1F2240, width: 12}));
      const hd = txt('MISIONES', 62, '#A8F06A'); hd.anchor.set(0.5); hd.y = -PH / 2 + 62; c.addChild(hd);
      Q.list.forEach((o, i) => { const y = -PH / 2 + 190 + i * 162, ic = this.questIcon(o); ic.scale.set(0.62); ic.position.set(-PW / 2 + 72, y); c.addChild(ic);
        const t = txt(o.txt, 32, o.claimed ? '#8A90AA' : '#FFFFFF', 0.2); t.anchor.set(0, 0.5); t.position.set(-PW / 2 + 130, y - 28); if (t.width > PW - 160) t.scale.set((PW - 160) / t.width); c.addChild(t);
        const bw = PW - 160, u = Math.min(1, o.p / o.n), g = new Graphics().roundRect(-PW / 2 + 130, y + 6, bw, 38, 19).fill(0x1F2240).roundRect(-PW / 2 + 134, y + 10, Math.max(30, (bw - 8) * u), 30, 15).fill(o.done ? 0x4CC22A : 0xFFC93C);
        c.addChild(g); const pt = txt(o.done ? (o.claimed ? 'COBRADA' : '¡LISTA!') : `${o.p}/${o.n}`, 28, '#FFFFFF', 0.22); pt.anchor.set(0.5); pt.position.set(-PW / 2 + 130 + bw / 2, y + 26); c.addChild(pt); });
      // franja de la SEMANA: cofre + 3 barritas (una por misión semanal)
      if (Wk) { const y = PH / 2 - 82, sb = new Graphics().roundRect(-PW / 2 + 22, y - 52, PW - 44, 104, 30).fill(0x4A2370).stroke({color: 0x1F2240, width: 6}); c.addChild(sb);
        const cf = new Sprite(this.chestTex()[0]); cf.anchor.set(0.5); cf.scale.set(1 / 1.5 * 0.3); cf.position.set(-PW / 2 + 78, y + 2); if (Wk.bonus.ready && !Wk.bonus.claimed) cf.tint = 0xFFFFFF; else if (!Wk.bonus.claimed) cf.tint = 0xB8B0C8; c.addChild(cf);
        const hd2 = txt('SEMANA', 30, '#E3A8FF', 0.2); hd2.anchor.set(0, 0.5); hd2.position.set(-PW / 2 + 132, y - 22); c.addChild(hd2);
        const bw = (PW - 170 - 2 * 10) / 3; Wk.list.forEach((o, i) => { const x = -PW / 2 + 132 + i * (bw + 10), u = Math.min(1, o.p / o.n), g = new Graphics().roundRect(x, y + 6, bw, 26, 13).fill(0x1F2240);
          if (u > 0) g.roundRect(x + 3, y + 9, Math.max(20, (bw - 6) * u), 20, 10).fill(o.done ? 0x4CC22A : 0xFF9A3C); c.addChild(g); });
        const st = txt(Wk.bonus.claimed ? 'ABIERTO' : `${Wk.list.filter(o => o.done).length}/3`, 30, Wk.bonus.claimed ? '#A8F06A' : '#FFFFFF', 0.2); st.anchor.set(1, 0.5); st.position.set(PW / 2 - 40, y - 22); c.addChild(st); }
      // se toca para abrir MISIONES (y regresar a la pausa); puntito "!" si hay algo que cobrar
      const rd = Q.ready + (Wk ? Wk.ready : 0); if (rd > 0) { const dot = this.newDot(c); dot.position.set(PW / 2 - 24, -PH / 2 + 18); }
      const ver = txt(rd > 0 ? '¡TOCA PARA COBRAR!' : 'TOCA PARA VER', 28, rd > 0 ? '#A8F06A' : '#C9D2FF', 0.2); ver.anchor.set(0.5); ver.y = PH / 2 + 40; c.addChild(ver); c.ver = ver;
      c.hitArea = {contains: (x, y) => x >= -PW / 2 && x <= PW / 2 && y >= -PH / 2 && y <= PH / 2 + 60};
      this.press(c, () => { SFX.whoosh(); this.showQuests('pause', Q.ready > 0 || !(Wk && Wk.ready) ? 'day' : 'week'); });
      this.item(c, cx + 470 + PW / 2 + 40, 790, 2.65, 'pop', 1, {}); }
  }
  // ---------- sombreros (como el armario de hats de AB2) ----------
  // gato posando en un cojín bajo un foco a la izquierda (pestañas para cambiar de gato) y casillas de sombreros a la derecha.
  // Los sombreros se desbloquean con estrellas totales; el que se acaba de abrir sale con "¡NUEVO!".
  totalStars() { let n = 0; for (const w of this.o.worlds) for (const id of w.levels) { try { n += JSON.parse(localStorage.getItem('gatos.best.' + id) || 'null')?.stars || 0; } catch (e) {} } return n; }
  goldTotal() { return this.o.goldCount?.() || 0; }
  goldWGot(p) { try { return !!(JSON.parse(localStorage.getItem('gatos.goldW') || '{}') || {})[p]; } catch (e) { return false; } }
  claimGoldW(p) { if (this.goldWGot(p)) return; let g = {}; try { g = JSON.parse(localStorage.getItem('gatos.goldW') || '{}') || {}; } catch (e) {}
    g[p] = 1; try { localStorage.setItem('gatos.goldW', JSON.stringify(g)); } catch (e) {}
    const loot = {yarn: 1, bal: 1, chi: 1, ice: 1, paw: 1, fur: 10}; for (const k in loot) this.o.addSpell(k, loot[k]);
    this.goldWN = (this.goldWN || 0) + 1; SFX.canOpen?.(); SFX.win?.(); this.burst2(W - 600, 112);
    this.gain = {...loot}; this.gainFrom = {x: W / 2, y: 600}; this.goldWMsg = p; setTimeout(() => { if (this.screen === 'select' && this.page === p) this.showSelect(p); }, 450); }
  hatOpen(i, stars = this.totalStars()) { return this.o.allHats || (HAT_LIST[i][3] === 'gold' ? this.goldTotal() : stars) >= HAT_LIST[i][2]; }
  newHats() { let seen = []; try { seen = JSON.parse(localStorage.getItem('gatos.hatsSeen') || '[]'); } catch (e) {} const st = this.totalStars(); return HAT_LIST.filter((h, i) => HAT_LIST[i][2] > 0 && this.hatOpen(i, st) && !seen.includes(h[0])).map(h => h[0]); }
  hatIcon(h) {
    this.hatIcons = this.hatIcons || {}; if (this.hatIcons[h]) return this.hatIcons[h];
    return (this.hatIcons[h] = tex(200, 200, k => {
      if (h === 'none') { k.lineWidth = 14; k.strokeStyle = '#8A90A8'; k.beginPath(); k.arc(100, 100, 56, 0, 7); k.moveTo(60, 140); k.lineTo(140, 60); k.stroke(); return; }
      const [bw, bh] = HAT_BOX[h], w = Math.min(165 / bw, 150 / bh); ART.catHat(k, 100, 100 + bh * w / 2 - (h === 'sombrero' || h === 'cowboy' ? 14 : 4), w, h);
    }, 1.5));
  }
  // quick: 0 = entrada completa · 1 = cambio de gato (solo el gato aparece) · 2 = refresco tras ponerse un sombrero (sin animación)
  showHats(from = 'select', cat = this.hatCat || 'omi', quick = 0) {
    this.clear(); this.screen = 'hats'; this.root.visible = true; this.t = quick ? 3.2 : 2.3; this.phase0 = 2.3; this.whooshed = true; this.hatCat = cat;
    const ci = CAT_INFO.findIndex(c => c[0] === cat), cats = this.o.cats, stars = this.totalStars(), fresh = new Set(this.newHats());
    try { const seen = new Set(JSON.parse(localStorage.getItem('gatos.hatsSeen') || '[]')); fresh.forEach(h => seen.add(h)); localStorage.setItem('gatos.hatsSeen', JSON.stringify([...seen])); } catch (e) {}
    this.item(txt('SOMBREROS', 120, '#FFE27A'), W / 2, 170, 2.3, 'drop');
    this.btn(this.T.back, () => { SFX.whoosh(); this.o.onHatsClose?.(); from === 'title' ? this.showTitle(true) : this.showSelect(); }, 0.62, 110, 110, 2.3);
    const st = this.item(new Sprite(this.T.starBig), W - 330, 110, 2.4); st.anchor.set(0.5);
    this.item(txt(String(stars), 64, '#FFFFFF'), W - 210, 116, 2.45);
    const gT = this.goldTotal(); if (gT > 0) { const gc = this.item(new Sprite(this.o.goldCan), W - 560, 112, 2.43, 'pop', 1 / 1.5 * 0.95); gc.anchor.set(0.5); gc.rotation = 0.14; this.item(txt(String(gT), 64, '#FFE27A'), W - 450, 116, 2.47); }
    // escenario: foco, cojín y el gato posando
    const sp0 = this.item(new Sprite(this.T.spot), 640, 290, 2.35, 'fade'); sp0.anchor.set(0.5, 0); sp0.alpha = 0;
    const cu = this.item(new Sprite(this.T.stage), 640, 1110, 2.4); cu.anchor.set(0.5);
    const c = cats[ci], pose = new Sprite(c.tex); pose.anchor.set(c.ax, c.ay);
    this.item(pose, 640, 860, quick === 1 ? 3.2 : 2.5, 'pose', 560 / c.tex.width, {ci});
    this.item(txt(CAT_INFO[ci][1], 110, CAT_INFO[ci][3]), 640, 1290, 2.55, 'drop');
    this.item(txt(CAT_INFO[ci][2], 46, '#C9D2FF'), 640, 1390, 2.6);
    // nivel del gato (mechones que junta al ganar; cada nivel da +2 % de puntos en su turno)
    if (this.o.furInfo) { const F = this.o.furInfo(cat), row = new Container(), BW = 300, k = F.max ? 1 : (F.xp - F.a) / (F.b - F.a);
      const lv = txt(F.max ? 'NIVEL MÁX' : 'NIVEL ' + F.lv, 46, F.max ? '#FFB020' : '#FFFFFF'); lv.anchor.set(1, 0.5); lv.x = -BW / 2 - 24; row.addChild(lv);
      const g = new Graphics().roundRect(-BW / 2, -18, BW, 36, 18).fill(0x14163A).stroke({color: 0x0A0B22, width: 5});
      if (k > 0.01) g.roundRect(-BW / 2 + 3, -15, (BW - 6) * k, 30, 15).fill(F.max ? 0xFFB020 : 0xFFC46A).roundRect(-BW / 2 + 9, -12, Math.max(0, (BW - 18) * k), 9, 4).fill({color: 0xFFFFFF, alpha: 0.45});
      row.addChild(g); const bt = txt(`+${(F.lv - 1) * 2}% PUNTOS`, 40, '#A8F06A'); bt.anchor.set(0, 0.5); bt.x = BW / 2 + 24; row.addChild(bt);
      if (!F.max) { const n = txt(`${F.xp - F.a}/${F.b - F.a}`, 26, '#FFE2B8', 0.22); n.anchor.set(0.5); n.y = 1; row.addChild(n); }
      this.item(row, 640, 1468, 2.65); }
    this.hs = {pose, ci, hop: -1, swap: null, sparks: []};
    // pestañas de los 3 gatos (columna izquierda): la del gato elegido brilla
    CAT_INFO.forEach(([n], i) => {
      const tab = new Container(), on = i === ci, base = new Sprite(on ? this.T.hatTileOn : this.T.hatTile); base.anchor.set(0.5, 0.47); base.scale.set(1 / 1.5 * 0.78); tab.addChild(base);
      const f = new Sprite(cats[i].tex); f.anchor.set(cats[i].ax, cats[i].ay); f.scale.set(150 / cats[i].tex.width); f.y = 4; tab.addChild(f);
      this.press(tab, () => { if (i !== ci && this.hs.hop === -1) { SFX.meow(i); this.showHats(from, n, 1); } });
      this.item(tab, 150, 520 + i * 290, 2.45 + i * 0.05, 'pop', on ? 1.08 : 0.92, {pulse: on});
    });
    // casillas: 3 + 3 + 1 (SIN sombrero abajo al centro)
    const cur = this.o.getHat?.(cat) || 'none';
    HAT_LIST.forEach(([h, name, need], i) => {
      const col = i % 3, row = Math.floor(i / 3), x = i >= 6 ? 1400 + (i - 6) * 260 : 1270 + col * 260, y = 470 + row * 300;
      const open = this.hatOpen(i, stars), on = h === cur, tile = new Container();
      const base = new Sprite(!open ? this.T.hatTileOff : on ? this.T.hatTileOn : this.T.hatTile); base.anchor.set(0.5, 0.47); base.scale.set(1 / 1.5); tile.addChild(base);
      const ic = new Sprite(this.hatIcon(h)); ic.anchor.set(0.5); ic.scale.set(1 / 1.5 * 0.92); ic.y = -26; if (!open) { ic.tint = 0x2A2E48; ic.alpha = 0.55; } tile.addChild(ic);
      if (open) { const l = txt(name, 36, on ? '#FFFFFF' : '#FFE27A'); l.anchor.set(0.5); l.y = 72; tile.addChild(l); }
      else { const lk = new Sprite(this.T.lock); lk.anchor.set(0.5); lk.scale.set(1 / 1.5 * 0.62); lk.position.set(0, -30); tile.addChild(lk);
        const gd = HAT_LIST[i][3] === 'gold', ss = new Sprite(gd ? this.o.goldCan : this.T.starSm); ss.anchor.set(0.5); ss.position.set(gd ? -44 : -30, 72); if (gd) ss.scale.set(1 / 1.5 * 0.5); tile.addChild(ss);
        const l = txt(gd ? `${this.goldTotal()}/${need}` : String(need), 40, '#FFFFFF'); l.anchor.set(0, 0.5); l.position.set(gd ? -14 : -2, 74); tile.addChild(l); }
      if (on) { const ck = new Sprite(this.T.check); ck.anchor.set(0.5); ck.scale.set(1 / 1.5); ck.position.set(84, -92); tile.addChild(ck); }
      if (fresh.has(h)) { const nw = txt('¡NUEVO!', 34, '#FF5A4A'); nw.anchor.set(0.5); nw.position.set(-40, -104); nw.rotation = -0.2; tile.addChild(nw); }
      this.item(tile, x, y, 2.55 + i * 0.05, 'pop', 1, {pulse: fresh.has(h)}); const it = this.items[this.items.length - 1];
      this.press(tile, () => {
        if (!open) { it.shake = 0.4; SFX.thump(0.3); return; }
        if (on || this.hs.hop !== -1) return;
        this.hs.hop = 0; this.hs.swap = () => { this.o.onHat?.(cat, h); pose.texture = cats[ci].tex; pose.anchor.set(cats[ci].ax, cats[ci].ay); };
        this.hs.after = () => this.showHats(from, cat, 2);
        SFX.pop();
      });
    });
  }
  // presionable genérico (se hunde y responde al soltar)
  press(o, cb) {
    o.eventMode = 'static'; o.cursor = 'pointer';
    o.on('pointerdown', e => { e.stopPropagation(); o.pressed = true; SFX.unlockAudio(); SFX.click(); });
    o.on('pointerupoutside', () => { o.pressed = false; });
    o.on('pointerup', e => { e.stopPropagation(); if (!o.pressed) return; o.pressed = false; cb(); });
  }
  hide() { this.clear(); this.screen = null; this.root.visible = false; }

  update(dt) {
    if (!this.screen) return;
    if (this.hold != null) { this.t = this.hold; dt = 0; } // pruebas: congelar la intro en un instante
    const sw = this.app.screen.width, sh = this.app.screen.height, t = (this.t += dt);
    const s = Math.min(sw / W, sh / H); this.box.scale.set(s); this.box.position.set((sw - W * s) / 2, (sh - H * s) / 2);
    // fondo: el nivel congelado detrás, oscurecido con un degradado azul noche
    const da = this.screen === 'title' ? 0.5 : 0.66;
    this.dim.clear().rect(0, 0, sw, sh).fill({color: 0x0C0A2A, alpha: da * clamp01((t - this.phase0) * 4 + (this.screen === 'title' ? 1 : 0))});
    if (this.screen === 'title') {
      this.updateIntro(sw, sh, t, dt);
      const ru = clamp01((t - 2.6) / 0.6); this.rays.visible = ru > 0; this.rays.alpha = ru * 0.9;
      this.rays.position.set(sw / 2, (sh - H * s) / 2 + 440 * s); this.rays.scale.set(s * 1.5 * (0.6 + 0.4 * easeOut3(ru))); this.rays.rotation = t * 0.12;
    }
    for (const a of this.items) {
      const u = (t - a.t0) / a.dur;
      if (u < 0) { a.o.visible = false; continue; } a.o.visible = true;
      if (a.k === 'pop') a.o.scale.set(a.s * Math.max(0, backOut(clamp01(u))));
      else if (a.k === 'drop') { a.o.scale.set(a.s); a.o.y = a.y - 260 * (1 - backOut(clamp01(u), 1.4)); }
      else if (a.k === 'letter') {
        // cae desde arriba, rebota y se aplasta al aterrizar; luego ondula suave
        const v = clamp01((t - a.t0) / 0.55), land = (t - a.t0 - 0.55);
        a.o.y = a.y - 900 * (1 - bounceOut(v)) + (land > 0 ? Math.sin(t * 2.6 - a.i * 0.45) * 7 : 0);
        const sq = land > 0 && land < 0.25 ? Math.sin(land / 0.25 * Math.PI) * 0.16 : 0;
        a.o.scale.set(a.s * (1 + sq), a.s * (1 - sq)); a.o.rotation = a.rot + (land > 0 ? Math.sin(t * 1.9 + a.i) * 0.025 : 0);
        if (land > 0 && !a.popped) { a.popped = true; SFX.pop(); }
      } else if (a.k === 'cat') {
        // se asoman desde abajo y respiran/saltan
        const v = clamp01(u * 0.8), hop = Math.max(0, Math.sin(t * 2.2 + a.ph)) ** 10 * 40;
        a.o.y = a.y + 120 * (1 - backOut(v, 2.2)) - hop; const br = 1 + Math.sin(t * 3 + a.ph) * 0.025;
        a.o.scale.set(a.s / Math.sqrt(br) * Math.min(1, v * 3), a.s * br * Math.min(1, v * 3));
        // parpadeo (cada gato a su ritmo)
        const bc = (t + a.ph * 2.3) % (3.1 + a.ph * 0.4), T = a.blink && bc > 0 && bc < 0.13 ? a.blink : a.tex; if (a.o.texture !== T) a.o.texture = T;
      }
      else if (a.k === 'peek') {
        // ciclo de 7 s por gato: escondido → sube con rebote → mira (se inclina, parpadea) → se agacha rápido → escondido
        const c = ((t - a.t0) + a.ph * 1.7) % 7, up = c < 0.45 ? backOut(c / 0.45, 2) : c < 4.2 ? 1 : c < 4.45 ? 1 - easeIn3((c - 4.2) / 0.25) : 0;
        if (a.poke > 0) a.poke -= dt;
        const pk = a.poke > 0 ? Math.sin(a.poke / 0.45 * Math.PI) * 70 : 0, sh = Math.max(up, a.poke > 0 ? 1 : 0);
        a.o.y = a.y + 230 * (1 - sh) - pk; const br = 1 + Math.sin(t * 3 + a.ph) * 0.02;
        a.o.scale.set(a.s / Math.sqrt(br), a.s * br); a.o.rotation = 0.14 + Math.sin(t * 0.9 + a.ph) * 0.08 * up;
        const bc = (t + a.ph * 2.3) % (2.7 + a.i * 0.5), T = a.blink && bc < 0.13 ? a.blink : a.tex; if (a.o.texture !== T) a.o.texture = T;
      }
      else if (a.k === 'fade') a.o.alpha = clamp01(u);
      else if (a.k === 'pose') this.updatePose(a, t, dt, u);
      if (a.shake > 0) { a.shake -= dt; a.o.x = a.x + Math.sin(a.shake * 70) * 18 * (a.shake / 0.4); if (a.shake <= 0) a.o.x = a.x; }
      if (u > 1 && a.pulse) a.o.scale.set(a.s * (1 + Math.sin((t - a.t0) * 5) * 0.045));
      if (a.o.pressed && a.k === 'pop') a.o.scale.set(a.o.scale.x * 0.9);
    }
    for (const q of this.unlocks || []) { // candado: tiembla 0.5 s, ¡clac!, sale volando girando; la tapa se encoge y la casilla rebota
      const v = t - q.t0; if (v < 0) continue;
      if (v < 0.5) { q.lk.rotation = Math.sin(v * 60) * 0.18 * (v / 0.5); q.lk.scale.set(1 / 1.5 * (1 + v * 0.3)); continue; }
      if (!q.done) { q.done = true; q.vx = 260; q.vy = -900; SFX.canOpen(); SFX.star(2); q.tile.eventMode = 'static'; }
      const w = v - 0.5; q.vy += 2600 * dt; q.lk.x += q.vx * dt; q.lk.y += q.vy * dt; q.lk.rotation += 9 * dt; q.lk.alpha = Math.max(0, 1 - w / 0.7);
      const c = clamp01(w / 0.22); q.cv.scale.set(1 / 1.5 * 0.95 * (1 - c)); q.cv.alpha = 1 - c;
      if (w < 0.45) { const b = Math.sin(w / 0.45 * Math.PI) * 0.14 * (1 - w / 0.45); q.tile.scale.set(q.tile.scale.x * (1 + b)); }
    }
    for (const f of [...(this.tw || [])]) if (f(dt, t) === false) this.tw.splice(this.tw.indexOf(f), 1);   // animaciones propias (torre)
    bounceButtons(this.buttons, dt);
    if (this.redo) { const f = this.redo; this.redo = null; f(); }
  }
  // gato en el cojín: aparece con rebote, respira y parpadea; al ponerse un sombrero salta, en lo alto cambia de textura
  // (sombrero puesto) con chispas de estrellas y aterriza aplastándose
  updatePose(a, t, dt, u) {
    const hs = this.hs, c = this.o.cats[hs.ci]; let y = a.y, sx = 1, sy = 1;
    const v = clamp01(u * 0.8); sx = sy = backOut(v, 2.2);
    const br = 1 + Math.sin(t * 3) * 0.02; sx /= Math.sqrt(br); sy *= br;
    if (hs.hop >= 0) {
      const h = (hs.hop += dt), up = 0.42;
      if (h < 0.1) { const q = Math.sin(h / 0.1 * Math.PI / 2) * 0.14; sx *= 1 + q; sy *= 1 - q; } // se agacha
      else if (h < 0.1 + up) { const w = (h - 0.1) / up; y -= Math.sin(w * Math.PI) * 190; sx *= 0.92; sy *= 1.1;
        if (w > 0.5 && hs.swap) { hs.swap(); hs.swap = null; SFX.star(1); this.burst(a.x, a.y - 300); } }
      else { const l = (h - 0.1 - up) / 0.3; const q = Math.sin(clamp01(l) * Math.PI) * 0.18 * (1 - clamp01(l)); sx *= 1 + q; sy *= 1 - q; if (l >= 1) hs.hop = -2; }
    }
    a.o.y = y; const k = a.s; a.o.scale.set(k * sx, k * sy);
    const bc = t % 3.4, T = bc > 0 && bc < 0.13 && hs.hop < 0 && c.blink ? c.blink : c.tex; if (a.o.texture !== T) a.o.texture = T;
    for (const p of hs.sparks) { p.vy += 1500 * dt; p.o.x += p.vx * dt; p.o.y += p.vy * dt; p.o.rotation += p.vr * dt; p.life -= dt; p.o.alpha = clamp01(p.life / 0.3); }
    hs.sparks = hs.sparks.filter(p => { if (p.life > 0) return true; p.o.destroy(); return false; });
    if (hs.hop === -2 && !hs.sparks.length) { hs.hop = -3; this.redo = hs.after; } // se reconstruye al terminar el cuadro (no a media iteración)
  }
  burst(x, y) {
    for (let i = 0; i < 14; i++) { const o = new Sprite(this.T.starSm), a = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, v = 500 + Math.random() * 600;
      o.anchor.set(0.5); o.position.set(x, y); o.scale.set(0.5 + Math.random() * 0.7); this.box.addChild(o);
      this.hs.sparks.push({o, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vr: (Math.random() - 0.5) * 12, life: 0.7 + Math.random() * 0.4}); }
  }
  // 0–0.4 aparece el ojo · 0.5–1.4 la pupila se dilata (¡va a atacar!) · 1.5–2.3 zoom adentro de la pupila · 2.3–2.9 se abre el iris
  updateIntro(sw, sh, t) {
    const cover = Math.max(sw / this.iw, sh / this.ih);
    if (t < 2.3) {
      this.eye.visible = true; this.eyeBg.clear().rect(0, 0, sw, sh).fill(0x000000);
      const push = 1 + 0.1 * clamp01(t / 1.5), zin = t > 1.5 ? Math.exp(Math.log(14) * easeIn3(clamp01((t - 1.5) / 0.8))) : 1;
      this.eye.scale.set(cover * push * zin); this.eye.position.set(sw / 2, sh / 2 + (1 - zin) * 0); this.eye.alpha = clamp01(t / 0.4);
      const ph = PUPIL.h * this.ih, dil = 0.33 + 0.72 * easeOut3(clamp01((t - 0.5) / 0.9)) + Math.sin(t * 9) * 0.01;
      this.pupil.height = ph * 1.08; this.pupil.width = ph * dil;
      this.glint.position.set(this.pupil.x - ph * dil * 0.18, this.pupil.y - ph * 0.22); this.glint.alpha = 0.5 * clamp01((t - 0.6) * 2); this.glint.scale.set(ph * 0.0035);
      if (t > 1.5 && !this.whooshed) { this.whooshed = true; SFX.whoosh(); }
      const black = clamp01((t - 2.0) / 0.3);
      this.iris.clear(); if (black > 0) this.iris.rect(0, 0, sw, sh).fill({color: 0x000000, alpha: black});
    } else {
      this.eye.visible = false; this.eyeBg.clear();
      // iris que se abre: anillo negro con trazo muy grueso (más robusto que recortar un hoyo)
      const u = clamp01((t - 2.35) / 0.55), D = Math.hypot(sw, sh), r = D * 0.62 * easeOut3(u);
      this.iris.clear();
      if (u < 1) this.iris.circle(sw / 2, sh * 0.42, r + D * 0.6).stroke({color: 0x000000, width: D * 1.2});
    }
  }
  // tocar durante la intro la salta
  skipIntro() { if (this.screen === 'title' && this.t < 2.3) { this.t = 2.3; this.whooshed = true; return true; } return false; }
}
