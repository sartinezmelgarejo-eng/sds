// Gatos Furiosos — esqueleto del juego: Pixi v8 (render) + Matter 0.20 (física, global `Matter`).
import {Application, Container, Sprite, Texture, Graphics, RenderTexture} from '../vendor/pixi.min.mjs';
import ART from './art.js';
import {LEVEL_W, GROUND, BOUNDS, X0, GRAVITY, STEP_MS, V_UNIT, CAT_R, SLING, CATS, LEVELS, WORLDS, BOSS_LVS} from './config.js';
import {buildBackground} from './background.js';
import {createWind, createBlimp, blimpArt} from './azotea.js';
import {createLaundry, shirtTex} from './ropa.js';
import {Camera} from './camera.js';
import {Slingshot, V_MAX, MAX_PULL} from './sling.js';
import {FX} from './fx.js';
import * as SFX from './sfx.js';
import {Text} from '../vendor/pixi.min.mjs';
import {UI} from './ui.js';
import {Menus, GOLD_HAT} from './menus.js';

const {Engine, Bodies, Body, Composite, Sleeping, Query} = Matter;
const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

// ---------- texturas procedurales ----------
function canvasTex(w, h, draw, res = 1) {
  const c = document.createElement('canvas'); c.width = Math.ceil(w * res); c.height = Math.ceil(h * res);
  const k = c.getContext('2d'); k.scale(res, res); draw(k); return Texture.from(c);
}
const PAD = 14; // margen para contorno/sombra en texturas de bloques
const TEXC = new Map();
const cached = (key, make) => { if (!TEXC.has(key)) TEXC.set(key, make()); return TEXC.get(key); };
// pieles por mundo: misma física, otro material visual (Jardín: madera / maceta de barro / piedra)
const SKIN = {kitchen: {box: 'box', jar: 'jar', can: 'can', rock: 'canball', shelf: 'wood'}, garden: {box: 'wood', jar: 'pot', can: 'stone', rock: 'boulder', shelf: 'stone'}, lair: {box: 'wood', jar: 'jar', can: 'stone', rock: 'boulder', shelf: 'stone'}, roof: {box: 'wood', jar: 'pot', can: 'cinder', rock: 'tire', shelf: 'brickw'}};
const THEME = ['kitchen', 'garden', 'lair', 'roof'];   // fondo de cada mundo
// keep = ícono de larga vida (menús, medallón del reto): llave 'k|' que NO se purga al cambiar de mundo (las 'b|' sí se destruyen)
function blockTex(t, w, h, seed, damage = 0, keep = false) {
  if (t === 'blimp') return cached(`b|${t}|${w}|${h}|${damage}`, () => canvasTex(w + PAD * 2, h * 1.3 + PAD * 2, k => blimpArt(k, PAD, PAD + h * 0.15, w, h, {damage}), 1.5));   // centrado en el círculo físico (la boquilla cuelga)
  return cached(`${keep ? 'k' : 'b'}|${t}|${w}|${h}|${seed}|${damage}`, () => canvasTex(w + PAD * 2, h + PAD * 2, k => {
    if (t === 'canball' || t === 'boulder') ART.ball(k, PAD, PAD, w, {seed, damage, kind: t});
    else if (t === 'robot') ART.robot(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'tnt') ART.cuetes(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'rocket') ART.rocket(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'wood') ART.plank(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'pot') ART.pot(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'lamp') ART.lamp(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'stone') ART.stone(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'cinder') ART.cinder(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'brickw') ART.brickw(k, PAD, PAD, w, h, {seed});
    else if (t === 'tinaco') ART.tinaco(k, PAD, PAD, w, h, {seed, damage});
    else if (t === 'tire') ART.tire(k, PAD, PAD, w, {seed, damage});
    else if (t === 'wall' || t === 'wallx') ART.wall(k, PAD, PAD, w, h, {seed, grass: t === 'wall'});   // wallx = sin pasto (Guarida)
    else if (t === 'box') ART.cardboard(k, PAD, PAD, w, h, {seed, damage, label: w > 150 && h > 150, tape: h > 100});
    else if (t === 'jar') ART.jar(k, PAD, PAD, w, h, {seed, damage, lid: seed % 2 ? '#3D8BD8' : '#C8452F'});
    else ART.can(k, PAD, PAD, w, h, {seed, damage});
  }, 1.5));
}
function mouseTex(kind, r, expr = 'normal', noPupils = false, hat = null, bruise = 0) {
  const S = r * 3.2;
  return cached(`m|${kind}|${r}|${expr}|${noPupils}|${hat}|${bruise}`, () => canvasTex(S, S, k => ART.mouse(k, S / 2, S / 2, r, kind, {look: -1, expr, noPupils, hat, bruise}), 1.5));
}
const hatTex = (which, r) => cached(`hat|${which}|${r}`, () => canvasTex(r * 2.2, r * 2, k => ART.hat(k, r * 1.1, r * 1.25, r, which), 1.5));
// ANTIFAZ de dormir (ratón dormido con "zz": 2): satín morado con ribete rosa y ojitos cerrados bordados con pestañas.
// En unidades locales del sprite del ratón (R = r·1.5): ancho 2.1R × alto 0.62R, centro = centro del antifaz; textura al doble (escala 0.5).
const MASK_Y = -0.13;   // altura del antifaz sobre los ojos (en R)
const maskTex = R => cached(`mask|${R}`, () => canvasTex(R * 2.1, R * 0.62, k => {
  const cx = R * 1.05, cy = R * 0.31, o = '#2B2F45';
  k.lineCap = k.lineJoin = 'round';
  k.strokeStyle = o; k.lineWidth = R * 0.11; k.beginPath(); k.moveTo(cx - R * 0.98, cy - R * 0.02); k.quadraticCurveTo(cx, cy - R * 0.12, cx + R * 0.98, cy - R * 0.02); k.stroke();   // elástico
  k.strokeStyle = '#E58BB3'; k.lineWidth = R * 0.055; k.stroke();
  const lobes = () => { k.beginPath(); k.ellipse(cx - R * 0.31, cy, R * 0.37, R * 0.25, 0.1, 0, Math.PI * 2); k.moveTo(cx + R * 0.68, cy); k.ellipse(cx + R * 0.31, cy, R * 0.37, R * 0.25, -0.1, 0, Math.PI * 2); };
  lobes(); k.lineWidth = R * 0.1; k.strokeStyle = o; k.stroke();
  const g = k.createLinearGradient(0, cy - R * 0.25, 0, cy + R * 0.25); g.addColorStop(0, '#9A78E0'); g.addColorStop(0.55, '#6A4CB8'); g.addColorStop(1, '#45307F');
  lobes(); k.fillStyle = g; k.fill();
  k.save(); lobes(); k.clip(); k.lineWidth = R * 0.05; k.strokeStyle = '#FFB3D1'; lobes(); k.stroke(); k.restore();   // ribete rosa por dentro
  k.fillStyle = 'rgba(255,255,255,0.28)'; [-1, 1].forEach(s => { k.beginPath(); k.ellipse(cx + s * R * 0.31 - R * 0.08, cy - R * 0.11, R * 0.17, R * 0.06, -0.15, 0, Math.PI * 2); k.fill(); });   // brillo de satín
  k.strokeStyle = '#FFD3E6'; k.lineWidth = R * 0.045;   // ojitos cerrados bordados + pestañas
  [-1, 1].forEach(s => { const ex = cx + s * R * 0.31, ey = cy + R * 0.01;
    k.beginPath(); k.arc(ex, ey - R * 0.1, R * 0.15, 0.35, Math.PI - 0.35); k.stroke();
    for (let i = -1; i <= 1; i++) { const a = Math.PI / 2 + i * 0.6, x0 = ex + Math.cos(a) * R * 0.15, y0 = ey - R * 0.1 + Math.sin(a) * R * 0.15;
      k.beginPath(); k.moveTo(x0, y0); k.lineTo(x0 + Math.cos(a) * R * 0.07, y0 + Math.sin(a) * R * 0.07); k.stroke(); } });
}, 2));
// MANITAS que tapan los ojos (ratón DESLUMBRADO por un destello en el apagón). Unidades locales del sprite (R = r·1.5): 1.7R × 1.15R,
// los ojos quedan en (±0.33R, 0.32R) de la textura; textura al doble (escala 0.5). Los dedos de la izquierda abiertos: se asoma un ojito.
const pawsTex = R => cached(`paws|${R}`, () => canvasTex(R * 1.7, R * 1.15, k => {
  const cx = R * 0.85, ey = R * 0.32, o = '#2B2F45'; k.lineCap = k.lineJoin = 'round';
  [-1, 1].forEach(s => { const px = cx + s * R * 0.34;
    // bracito que sube desde el cuerpo
    k.beginPath(); k.moveTo(px + s * R * 0.32, R * 1.12); k.quadraticCurveTo(px + s * R * 0.3, ey + R * 0.3, px + s * R * 0.06, ey + R * 0.1);
    k.lineWidth = R * 0.24; k.strokeStyle = o; k.stroke(); k.lineWidth = R * 0.15; k.strokeStyle = '#A3ABB8'; k.stroke();
    // la mano (manopla con 3 deditos arriba)
    const g = k.createLinearGradient(0, ey - R * 0.22, 0, ey + R * 0.2); g.addColorStop(0, '#D6DCE4'); g.addColorStop(1, '#8B94A2');
    const hand = () => { k.beginPath(); k.ellipse(px, ey + R * 0.03, R * 0.22, R * 0.17, s * 0.15, 0, Math.PI * 2);
      for (let i = -1; i <= 1; i++) { const fx0 = px + i * R * 0.12 + (s < 0 && i === 1 ? R * 0.05 : 0); k.moveTo(fx0 + R * 0.075, ey - R * 0.12); k.ellipse(fx0, ey - R * 0.12, R * 0.075, R * 0.1, i * 0.25, 0, Math.PI * 2); } };
    hand(); k.lineWidth = R * 0.09; k.strokeStyle = o; k.stroke(); hand(); k.fillStyle = g; k.fill();
    k.lineWidth = R * 0.025; k.strokeStyle = 'rgba(43,47,69,0.55)'; [-0.06, 0.06].forEach(dx => { k.beginPath(); k.moveTo(px + dx * R, ey - R * 0.13); k.lineTo(px + dx * R, ey - R * 0.03); k.stroke(); });   // rayitas entre dedos
    k.fillStyle = 'rgba(255,255,255,0.45)'; k.beginPath(); k.ellipse(px - R * 0.08, ey - R * 0.02, R * 0.08, R * 0.04, -0.3, 0, Math.PI * 2); k.fill(); });   // brillo
}, 2));
// las 4 caras de un ratón (normal/susto sin pupilas: las pupilas van aparte y siguen al gato) para un nivel de golpes
const mouseFaces = (k, r, hat, bruise = 0) => Object.fromEntries(['normal', 'blink', 'scared', 'laugh', 'flinch', 'dizzy', 'dizzy2', 'sleep'].map(e => [e, mouseTex(k, r, e, e === 'normal' || e === 'scared', hat, bruise)]));
function catTex(img, fur, eyes, expr, size = CAT_R * 2.3 * 2, hat) { // se hornea al doble para que aguante el zoom
  const sp = ART.buildCatSprite(img, fur, size, expr, eyes, hat);
  return {tex: Texture.from(sp.canvas), ax: sp.ox / sp.canvas.width, ay: sp.cy / sp.canvas.height, footY: (sp.oy - sp.cy) / 2};
}

async function main() {
  const app = new Application();
  await app.init({resizeTo: window, background: '#2b1d14', antialias: true, resolution: Math.min(devicePixelRatio || 1, 2), autoDensity: true, textureGCActive: false}); // sin GC de texturas: en iPad la re-subida desde canvas dejaba la pantalla en negro
  document.getElementById('stage').appendChild(app.canvas);
  await Promise.all([document.fonts.load('40px "Luckiest Guy"'), document.fonts.load('40px "Lilita One"')]).catch(() => {});

  const eyes = await (await fetch('assets/cats/eyes.json')).json();
  const levels = {};
  await Promise.all(LEVELS.map(async id => { levels[id] = await (await fetch(`levels/${id}.json`)).json(); }));
  let levelId = new URLSearchParams(location.search).get('level'); if (!levels[levelId]) levelId = LEVELS[0];
  let level = levels[levelId];
  const imgs = {};
  await Promise.all(Object.entries(CATS).map(async ([n, c]) => { imgs[n] = await loadImg(c.img); }));
  const catT = {};
  // SOMBREROS (AB2): cada gato puede llevar uno (localStorage 'gatos.hats' = {omi: 'party', ...}); se hornea en todas sus caras
  const hats = (() => { try { return JSON.parse(localStorage.getItem('gatos.hats') || '{}'); } catch (e) { return {}; } })();
  const flyImgs = {};
  for (const [n, c] of Object.entries(CATS)) if (c.flyImg) flyImgs[n] = await loadImg(c.flyImg);
  function bakeCat(n) {
    const c = CATS[n], e = eyes[n], ey = [e.eyeL, e.eyeR], h = ART.HATS.includes(hats[n]) ? hats[n] : 'none', D = CAT_R * 2.3 * 2;
    const old = catT[n]; catT[n] = {calm: catTex(imgs[n], c.fur, ey, 'calm', D, h), angry: catTex(imgs[n], c.fur, ey, 'angry', D, h), blink: catTex(imgs[n], c.fur, ey, 'blink', D, h), strain: catTex(imgs[n], c.fur, ey, 'strain', D, h)};
    const fi = flyImgs[n];
    if (fi) { const fe = eyes[n + '-up'], fy = [fe.eyeL, fe.eyeR]; catT[n].fly = catTex(fi, c.fur, fy, 'angry', D, h); catT[n].dizzy = catTex(fi, c.fur, fy, 'blink', D, h);
      // Omi inflado: textura 4× más grande para que no se pixele al crecer
      if (n === 'omi') catT[n].puff = catTex(fi, c.fur, fy, 'angry', D * 3.2, h); }
    return old;
  }
  for (const n of Object.keys(CATS)) bakeCat(n);
  // cambiar sombrero: re-hornea las caras y reconstruye el nivel (cartas, fila y resortera toman las texturas nuevas)
  // las texturas viejas se destruyen en el siguiente buildLevel (cuando ya nadie las usa; sin GC de texturas se acumularían)
  const staleTex = [];
  function setHat(n, h) { hats[n] = h; try { localStorage.setItem('gatos.hats', JSON.stringify(hats)); } catch (e) {} const old = bakeCat(n);
    if (old) staleTex.push(...Object.values(old).map(o => o.tex));
    const i = ['mako', 'omi', 'miu'].indexOf(n); if (i >= 0) { const b = bigCat(n); staleTex.push(bigCats[i].tex, bigCats[i].blink); for (const k of Object.keys(bigCats[i])) delete bigCats[i][k]; Object.assign(bigCats[i], b); } }

  const eyeImg = await loadImg('assets/omi-eye.jpg');
  const bigCat = n => { const e = eyes[n], h = hats[n] || 'none'; const t = catTex(imgs[n], CATS[n].fur, [e.eyeL, e.eyeR], 'calm', 440, h); t.blink = catTex(imgs[n], CATS[n].fur, [e.eyeL, e.eyeR], 'blink', 440, h).tex; return t; };
  const bigCats = ['mako', 'omi', 'miu'].map(bigCat);

  // ---------- escena ----------
  const cam = new Camera();
  const BGS = {}; let bgTheme = 'kitchen', bg = BGS.kitchen = buildBackground('kitchen');
  const bgRoot = new Container();
  const world = new Container();                 // capa de juego (parallax 1)
  const behind = new Container(), actors = new Container(), front = new Container();
  // capa de la resortera: madera trasera, liga trasera, bolsa, gato, liga delantera, madera delantera (encima de los gatos en espera)
  const slingRoot = new Container(), slingBack = new Container(), slingCat = new Container(), slingFront = new Container();
  slingRoot.addChild(slingBack, slingCat, slingFront);
  world.addChild(behind, actors, slingRoot, front);
  app.stage.addChild(bgRoot, world, bg.fg);
  let wraps = [], curLayers = null, curBg = null;
  // cambia el fondo según el mundo del nivel (las capas de cada mundo se hornean una vez y se guardan)
  function useBg(theme) {
    if (wraps.length && theme === bgTheme) return;
    bgTheme = theme; const nb = BGS[theme] || (BGS[theme] = buildBackground(theme));
    bgRoot.removeChildren().forEach(c => c.destroy()); curLayers = nb.layers; curBg = nb;
    if (nb.fg !== bg.fg) { const old = bg, i = app.stage.getChildIndex(bg.fg); app.stage.removeChild(bg.fg); app.stage.addChildAt(nb.fg, i); bg = nb; if (wraps.length) resize();
      // memoria (iPad): el fondo del mundo anterior se destruye; se vuelve a hornear si se regresa a ese mundo
      for (const k in BGS) if (BGS[k] === old) delete BGS[k];
      const kill = o => o.destroy({children: true, texture: true, textureSource: true});
      old.layers.forEach(l => kill(l.node)); kill(old.fg);
      for (const [k, t] of TEXC) if (k.startsWith('b|')) { t.destroy(true); TEXC.delete(k); } }
    wraps = nb.layers.map(l => { const c = new Container(); bgRoot.addChild(c); c.addChild(l.node); return c; });
  }
  useBg(bgTheme);
  const vignette = new Sprite(canvasTex(512, 512, k => {
    k.fillStyle = ART.rad(k, 256, 230, 150, 380, [[0, 'rgba(20,10,40,0)'], [1, 'rgba(20,10,40,0.5)']]); k.fillRect(0, 0, 512, 512);
  }));
  app.stage.addChild(vignette);
  // viñeta extra (más cerrada y oscura) que solo aparece en la cámara lenta del último ratón
  const slowVigSp = new Sprite(canvasTex(512, 512, k => {
    k.fillStyle = ART.rad(k, 256, 240, 110, 330, [[0, 'rgba(12,6,28,0)'], [0.55, 'rgba(12,6,28,0.35)'], [1, 'rgba(12,6,28,0.85)']]); k.fillRect(0, 0, 512, 512);
  })); slowVigSp.alpha = 0; slowVigSp.visible = false; app.stage.addChild(slowVigSp);
  // destello blanco de pantalla en explosiones (da sensación de "bloom")
  const flashSp = new Sprite(Texture.WHITE); flashSp.alpha = 0; app.stage.addChild(flashSp); let screenFlash = 0;
  // bloom de pantalla: resplandor cálido aditivo centrado en la explosión (en pantalla, no en el mundo → se ve igual de grande
  // con la cámara alejada) que acompaña al destello; el destello blanco plano queda más tenue para no "lavar" la imagen
  const bloomSp = new Sprite(canvasTex(256, 256, k => { const g = k.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,236,190,1)'); g.addColorStop(0.3, 'rgba(255,186,96,0.55)'); g.addColorStop(0.65, 'rgba(255,130,50,0.16)'); g.addColorStop(1, 'rgba(255,100,30,0)'); k.fillStyle = g; k.fillRect(0, 0, 256, 256); }));
  bloomSp.anchor.set(0.5); bloomSp.blendMode = 'add'; bloomSp.tint = 0xFFC890; bloomSp.alpha = 0; bloomSp.visible = false; app.stage.addChildAt(bloomSp, app.stage.getChildIndex(flashSp));
  let bloomP = null, bloomN = 0;

  // ---------- RETO "¡SE FUE LA LUZ!" (apagón) ----------
  // Mapa de luces: un RenderTexture a media resolución que se limpia con el color "ambiente" (azul noche) y recibe luces
  // aditivas (resortera, gato en vuelo, explosiones, lámparas del nivel); se dibuja encima del mundo con blend 'multiply'.
  // Encima van los ojitos brillantes de los ratones (se apagan cuando parpadean, duermen o están mareados).
  const DARK_AMB = [0.16, 0.19, 0.36], darkLightTex = canvasTex(128, 128, k => { const g = k.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,0.6)'); g.addColorStop(0.75, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); k.fillStyle = g; k.fillRect(0, 0, 128, 128); });
  const mEyeTex = canvasTex(80, 40, k => { [22, 58].forEach(x => { const g = k.createRadialGradient(x, 20, 0, x, 20, 18); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(0.28, 'rgba(232,255,120,0.95)'); g.addColorStop(0.55, 'rgba(170,240,60,0.35)'); g.addColorStop(1, 'rgba(120,220,40,0)'); k.fillStyle = g; k.fillRect(x - 18, 2, 36, 36); }); });
  const dark = {on: false, k: 0, t: 0, rt: null, sp: null, lc: new Container(), lw: new Container(), eyes: new Container(), pool: [], ePool: [], booms: [], n: 0, L: [], top: new Container()};   // top: números de puntos y globos de diálogo ENCIMA del apagón (legibles)
  dark.lc.addChild(dark.lw);
  function darkInit() {
    if (dark.sp) return; dark.rt = RenderTexture.create({width: Math.max(2, app.screen.width), height: Math.max(2, app.screen.height), resolution: 0.5});
    dark.sp = new Sprite(dark.rt); dark.sp.blendMode = 'multiply'; dark.sp.visible = false; dark.eyes.visible = false;
    const i = app.stage.getChildIndex(vignette); app.stage.addChildAt(dark.sp, i); app.stage.addChildAt(dark.eyes, i + 1); app.stage.addChildAt(dark.top, i + 2);
  }
  function darkTop(on) { const to = on ? dark.top : front; if (fx.top.parent !== to) to.addChild(fx.top); for (const b of bubbles) if (b.c.parent && b.c.parent !== to) to.addChild(b.c);
    // a oscuras el rastro de puntitos va encima del apagón (brilla y sigue sirviendo para apuntar); al volver la luz regresa a su lugar
    if (on && trail.parent !== dark.top) { dark.trI = behind.getChildIndex(trail); dark.top.addChildAt(trail, 0); } else if (!on && trail.parent !== behind) behind.addChildAt(trail, Math.min(dark.trI ?? behind.children.length, behind.children.length)); }
  function darkReset() { for (const c of [...dark.eyes.children]) if (!dark.ePool.includes(c)) c.destroy();   // lucecitas de deslumbrados del nivel anterior
    darkTop(false); dark.back = 0; dark.on = false; dark.k = 0; dark.t = 0; dark.booms.length = 0; if (dark.sp) { dark.sp.visible = dark.eyes.visible = false; } }
  // se va la luz: parpadeo (prende-apaga) y se queda a oscuras; los ratones se ríen
  function blackout() {
    darkInit(); dark.on = true; dark.t = 0; dark.n++;
    ui.banner('¡SE FUE LA LUZ!', 'RETO DEL DÍA'); SFX.click(); setTimeout(() => SFX.click(), 180); setTimeout(() => { SFX.clank(0.4); SFX.giggle(); }, 520);
    const ms = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.zz); ms.slice(0, 2).forEach((d, j) => setTimeout(() => { if (!d.dead) say(d, ['¡JIJIJI, NO NOS VEN!', '¡A OSCURAS!', '¡APAGUEN TODO!', '¡SHHH!'][(dark.n + j) % 4], 1.8); }, 700 + j * 500));
  }
  function darkLight(x, y, r, a, tint = 0xFFE2B8) {
    dark.L.push([x, y, r, a]);
    // fuera de la pantalla no se dibuja (rendimiento en tablet: la escarcha pone una luz por bloque congelado); dark.L sí la guarda (ojitos)
    const Z = world.scale.x, sx = world.position.x + x * Z, sy = world.position.y + y * Z, sr = r * Z;
    if (sx + sr < 0 || sy + sr < 0 || sx - sr > app.screen.width || sy - sr > app.screen.height || a <= 0.01) { dark.cull = (dark.cull || 0) + 1; return; }
    const s = dark.pool[dark.n2] || (dark.pool[dark.n2] = Object.assign(new Sprite(darkLightTex), {blendMode: 'add'}));
    s.anchor.set(0.5); s.position.set(x, y); s.width = s.height = r * 2; s.alpha = Math.min(1, a); s.tint = tint; s.visible = true; if (!s.parent) dark.lw.addChild(s); dark.n2++;
  }
  // DESLUMBRADOS: el destello de una explosión a oscuras ciega a los ratones despiertos cerca → se tapan los ojos con las manitas,
  // aprietan la cara, y al bajarlas parpadean atarantados; el más cercano grita ¡MIS OJOS! (máx. uno cada 1.2 s)
  function glareMice(x, y, R) { if (!Number.isFinite(x + y + R)) return; let near = null, nd = 1e9;
    for (const d of dyn) { if (d.mat !== 'mouse' || d.dead || d.zz || !d.mt || d.pawFl) continue; const q = Math.hypot(d.body.position.x - x, d.body.position.y - y); if (q > R * 1.6 || q < d.r * 1.2) continue;   // lo que alcanza a alumbrar el destello (la luz crece hasta 2R)
      if (!d.glare || d.glare.t > 0.6) { d.glare = {t: 0, k: 1 - q / (R * 1.6)}; dark.glN = (dark.glN || 0) + 1; }
      if (q < nd) { nd = q; near = d; } }
    if (near && time > (dark.glSay || 0)) { dark.glSay = time + 1.2; dark.glL = (dark.glL || 0) + 1; say(near, ['¡MIS OJOS!', '¡QUÉ\nFLASHAZO!', '¡NO VEO\nNADA!', '¡ME DESLUMBRÓ!'][(dark.glL - 1) % 4], 1.1, 0.8); SFX.squeak(); } }
  function animGlare(d, dt) { const G = d.glare, T = G.t += dt, R = d.r * 1.5;
    if (!d.paws) { d.paws = new Sprite(pawsTex(R)); d.paws.anchor.set(0.5, 0.32 / 1.15); d.sprite.addChild(d.paws); }
    const P = d.paws, ey = -0.12 * R; P.visible = true;
    if (T < 0.12) { const u = T / 0.12, e = 1 + 0.18 * Math.sin(u * Math.PI); P.y = ey + (1 - u) * R * 0.55; P.alpha = Math.min(1, u * 2); P.scale.set(0.5 * e, 0.5 * (2 - e)); P.x = 0; }   // ¡zas! se tapa
    else if (T < 0.9) { const w = Math.sin(T * 47) * 0.012 * R; P.y = ey + (T < 0.3 ? Math.exp(-(T - 0.12) * 18) * Math.sin((T - 0.12) * 40) * -0.05 * R : 0); P.x = w; P.alpha = 1; P.scale.set(0.5); }   // temblando
    else if (T < 1.15) { const u = (T - 0.9) / 0.25; P.y = ey + u * u * R * 0.6; P.alpha = 1 - u; P.x = 0; }   // baja las manos
    else P.visible = false;
    // "ve lucecitas": 3 manchitas de colores (la imagen que se queda grabada tras el flashazo) que flotan y se desvanecen frente a los ojos
    if (!d.glSp) { const g = d.glSp = new Graphics(); [[0xFF6FD8, -0.28, 0], [0x7CFF8A, 0.26, 0.06], [0xFFF36A, 0, -0.16]].forEach(([c, x, y]) => g.circle(x * R, y * R, R * 0.1).fill({color: c, alpha: 0.85}).circle(x * R, y * R, R * 0.17).stroke({color: c, width: R * 0.025, alpha: 0.5}));
      g.blendMode = 'add'; }
    const host = dark.on && dark.eyes ? dark.eyes : d.sprite; if (d.glSp.parent !== host) host.addChild(d.glSp);   // a oscuras va encima del apagón (brilla como los ojitos)
    const L = d.glSp, lu = (T - 0.85) / 1.05; L.visible = lu > 0 && lu < 1;
    if (L.visible) { L.alpha = Math.sin(Math.PI * Math.min(1, lu * 1.4)) * 0.9; const lx = Math.sin(T * 5.3) * R * 0.1, ly = -0.42 * R - lu * R * 0.18 + Math.sin(T * 7.7) * R * 0.03; L.rotation = T * 2.2; L.scale.set(0.85 + 0.3 * lu);
      if (host === d.sprite) L.position.set(lx, ly); else { const S = d.sprite, c = Math.cos(S.rotation), sn = Math.sin(S.rotation), X = lx * S.scale.x, Y = ly * S.scale.y; L.position.set(S.x + X * c - Y * sn, S.y + X * sn + Y * c); L.scale.x *= Math.abs(S.scale.x); L.scale.y *= Math.abs(S.scale.y); } }
    if (T >= 1.9) { d.glare = null; P.visible = L.visible = false; return null; }
    if (T < 0.9) return 'flinch';
    return T < 1.6 ? (((T - 0.9) * 10 | 0) % 2 ? 'blink' : 'normal') : null;   // parpadea atarantado
  }
  function updateDark(rdt) {
    if (!dark.sp) return;
    if (!dark.on) { dark.sp.visible = dark.eyes.visible = false; return; }
    dark.t += rdt;
    // apagón: parpadea dos veces y se queda a oscuras (0.75 s)
    const t = dark.t; dark.k = t < 0.12 ? 1 : t < 0.2 ? 0.2 : t < 0.32 ? 1 : t < 0.42 ? 0.35 : Math.min(1, 0.7 + (t - 0.42) / 0.33 * 0.3);
    if (dark.back) { const u = (t - dark.back) / 0.7; dark.k *= u < 0.15 ? 1 : u < 0.25 ? 0.3 : u < 0.4 ? 0.9 : Math.max(0, 1 - (u - 0.4) / 0.6); if (u >= 1) { dark.on = false; dark.sp.visible = dark.eyes.visible = false; darkTop(false); return; } }   // ganaste: ¡volvió la luz! (parpadea y se prende)
    const sw = app.screen.width, sh = app.screen.height;
    if (dark.rt.width !== sw || dark.rt.height !== sh) dark.rt.resize(sw, sh, 0.5);
    dark.sp.visible = dark.eyes.visible = true; darkTop(true); dark.top.scale.copyFrom(world.scale); dark.top.position.copyFrom(world.position); dark.lw.scale.copyFrom(world.scale); dark.lw.position.copyFrom(world.position);
    dark.eyes.scale.copyFrom(world.scale); dark.eyes.position.copyFrom(world.position);
    dark.n2 = 0; dark.L.length = 0; const K = dark.k;
    // la veladora junto a la resortera (siempre se ve al gato que vas a lanzar)
    const fl = 0.92 + 0.05 * Math.sin(time * 13) + 0.03 * Math.sin(time * 31);
    darkLight(SLING.x + 10, GROUND - SLING.h * 0.55, 470 * fl, 0.95);
    // el gato en vuelo lleva su propia luz (como linterna) → ves lo que va a golpear
    // cada gato con SU luz: Mako cálida (con chispitas de mecha), Omi crema que crece al inflarse, Miu azulada que se aviva en el loop y la picada
    if (flying && !flying.fade && flying.sprite.visible) { const p = flying.body.position, nm = flying.q.name, I = flying.inflate;
      if (nm === 'omi') darkLight(p.x, p.y, 380 * (I ? 0.55 + 0.45 * I.k : 1), 0.95, 0xFFF2DA);
      else if (nm === 'miu') { const z = flying.loop || flying.dive ? 1 : 0; darkLight(p.x, p.y, 380 + 140 * z, 0.95, z ? 0xA8CCFF : 0xC8DCFF); }
      else darkLight(p.x, p.y, 380 * (0.96 + 0.04 * Math.sin(time * 37)), 0.95, 0xFFDCB0); }
    // explosiones, cuetes y cohetes iluminan todo alrededor (se apagan rápido)
    for (let i = dark.booms.length - 1; i >= 0; i--) { const b = dark.booms[i]; b.t += rdt; const u = b.t / b.life; if (u >= 1) { dark.booms.splice(i, 1); continue; }
      darkLight(b.x, b.y, b.R * (1.2 + 0.8 * Math.min(1, u * 3)), (u < 0.08 ? u / 0.08 : Math.pow(1 - u, 1.5)) * 1.2, b.tint); }
    for (const d of dyn) if (d.lit && !d.dead) darkLight(d.body.position.x, d.body.position.y, 240, 0.75, 0xFFB060);
    // madera que arde (llamitas) y bloques que se calientan con el chile: luz naranja que tiembla
    for (const d of dyn) { if (d.dead) continue; const p = d.body.position;
      if (d.burn > 0) darkLight(p.x, p.y - d.h * 0.3, (150 + d.w * 0.6) * (0.9 + 0.1 * Math.sin(time * 29 + p.x)), Math.min(0.8, 0.3 + d.burn * 0.3), 0xFFA050);
      if (d.heat) { const u = Math.min(1, d.heat.t / HEAT); darkLight(p.x, p.y, (110 + d.w * 0.5) * (0.7 + 0.5 * u) * (0.94 + 0.06 * Math.sin(time * 41)), 0.35 + 0.5 * u, 0xFF7840); } }
    // lámparas del nivel que siguen prendidas
    for (const d of dyn) if (d.lamp && !d.lamp.off && d.lamp.glow) darkLight(d.lamp.glow.x, d.lamp.glow.y, 330, 0.8 * (d.lamp.lit ?? 1), 0xFFD8A0);
    // HECHIZOS a oscuras: las bolas de estambre traen un brillito de su color (se ven caer) y los carámbanos de la VENTISCA brillan azul hielo;
    // lo congelado guarda un resplandor frío tenue que respira (la escarcha "se ve" en la noche)
    if (spell.run?.balls) for (const o of spell.run.balls) { if (o.fade || !o.body) continue; const p = o.body.position;
      if (o.ice) darkLight(p.x, p.y, 200 * (0.95 + 0.05 * Math.sin(time * 9 + p.x)), 0.6, 0xBFE8FF);
      else { const c = o.col ?? 0xFFE0C0; darkLight(p.x, p.y, 175, 0.55, (((c >> 16 & 255) + 255) >> 1) << 16 | (((c >> 8 & 255) + 255) >> 1) << 8 | ((c & 255) + 255) >> 1); } }
    // ¡RATONES GLOBO! a oscuras: el ratón inflado transluce como farolito de papel rosa (más luz entre más inflado)
    for (const d of dyn) { const I = d.infl; if (!I || d.dead || !(I.k > 1.15)) continue; const p = d.body.position, u = Math.min(1, (I.k - 1) / ((I.max || 2.3) - 1));
      darkLight(p.x, p.y, d.r * I.k * 2.6, 0.5 * u * (0.92 + 0.08 * Math.sin(time * 5 + p.x)), 0xFFC4D6); }
    // ZARPAZO a oscuras: la pata mágica trae un resplandor dorado tenue y las garras destellan al barrer (se ve por dónde pasan)
    { const pr = spell.run?.type === 'paw' ? spell.run : null;
      if (pr?.g && !pr.arm.destroyed && pr.arm.visible) { darkLight(pr.arm.x, pr.arm.y, 620, 0.4, 0xFFD9A0);
        if (pr.trA > 0) for (const pts of pr.tips) { const q = pts[pts.length - 1], q0 = pts[Math.max(0, pts.length - 6)]; if (q) { darkLight(q.x, q.y, 230, 0.85 * pr.trA, 0xFFF0D0); if (q0 && q0 !== q) darkLight(q0.x, q0.y, 170, 0.45 * pr.trA, 0xFFC880); } } } }
    for (const d of dyn) if (d.frz && !d.dead) { const p = d.body.position; darkLight(p.x, p.y, 70 + Math.max(d.w, d.h) * 0.6, 0.2 + 0.06 * Math.sin(time * 2.1 + p.x * 0.01), 0xA8D8FF); }
    // el gato en vuelo alumbra a un ratón escondido → ¡NOS VIERON! (uno por tiro, sólo antes del primer golpe)
    if (flying && !flying.hit && dark.seenBy !== flying && K > 0.9) { const p = flying.body.position;
      let m = null, md = 470; for (const d of dyn) { if (d.mat !== 'mouse' || d.dead || d.zz || d.boss || d.body.position.x < p.x + 60) continue; const q = Math.hypot(d.body.position.x - p.x, d.body.position.y - p.y); if (q < md) { md = q; m = d; } }
      if (m) { dark.seenBy = flying; dark.seen = (dark.seen || 0) + 1; dark.seenM = dyn.indexOf(m); say(m, ['¡NOS VIERON!', '¡¿QUIÉN PRENDIÓ\nLA LUZ?!', '¡ME DESCUBRIERON!', '¡AY, LA LUZ!'][dark.seen % 4], 1.3, 0.85); SFX.squeak(); } }
    for (let i = dark.n2; i < dark.pool.length; i++) dark.pool[i].visible = false;
    const a = 1 - K; app.renderer.render({container: dark.lc, target: dark.rt, clear: true, clearColor: [DARK_AMB[0] * K + a, DARK_AMB[1] * K + a, DARK_AMB[2] * K + a, 1]});
    // ojitos brillantes de los ratones (cosas que se ven en la oscuridad)
    let ne = 0;
    for (const d of dyn) { if (d.mat !== 'mouse' || d.dead || !d.mt) continue; const tx = d.sprite.texture, open = tx === d.mt.normal || tx === d.mt.scared || tx === d.mt.laugh || tx === d.mt.flinch;
      if (!open || d.zz || (d.glare && d.glare.t < 1.15)) continue;
      const e = dark.ePool[ne] || (dark.ePool[ne] = dark.eyes.addChild(Object.assign(new Sprite(mEyeTex), {blendMode: 'add'}))); ne++;
      const s = d.sprite, c = Math.cos(s.rotation), sn = Math.sin(s.rotation), ox = 0, oy = -0.12 * d.r * s.scale.y;
      e.anchor.set(0.5); e.position.set(s.x + ox * c - oy * sn, s.y + ox * sn + oy * c); e.rotation = s.rotation;
      const bl = ((time + d.r * 0.37) % 3.3) < 0.12;   // parpadeo propio
      e.scale.set(d.r * 0.92 / 40 * Math.abs(s.scale.x), d.r * 0.5 / 20 * Math.abs(s.scale.y) * (bl ? 0.12 : tx === d.mt.scared ? 1.25 : 1)); let lit = 0; for (const [lx, ly, lr, la] of dark.L) { const q = 1 - Math.hypot(e.x - lx, e.y - ly) / (lr * 0.8); if (q > 0) lit = Math.max(lit, Math.min(1, q * 1.6) * Math.min(1, la)); }   // en la luz ya no brillan
      e.alpha = 0.9 * K * (1 - lit); e.visible = e.alpha > 0.02; }
    for (let i = ne; i < dark.ePool.length; i++) dark.ePool[i].visible = false;
    for (const d of dyn) if (d.glSp && (d.dead || !d.glare) && d.glSp.parent === dark.eyes) d.glSp.visible = false;
  }

  // sombras de contacto (se reutiliza una textura)
  const shadowTex = canvasTex(256, 64, k => { k.fillStyle = ART.rad(k, 128, 32, 0, 128, [[0, 'rgba(40,28,60,0.42)'], [1, 'rgba(40,28,60,0)']]); k.save(); k.translate(128, 32); k.scale(1, 0.25); k.beginPath(); k.arc(0, 0, 128, 0, Math.PI * 2); k.fill(); k.restore(); });
  const lvlBehind = new Container(); // sombras del nivel (se limpian al reiniciar)
  let shelfShade = new Container(); // sombras que caen SOBRE repisas fijas: entre las repisas y las piezas sueltas (se ven encima del muro/tabla)
  function layerShelves() {
    if (shelfShade.destroyed) shelfShade = new Container();
    if (shelfShade.parent) shelfShade.parent.removeChild(shelfShade);
    const ds = new Set(dyn.map(d => d.sprite)); let first = actors.children.findIndex(c => ds.has(c)); if (first < 0) first = actors.children.length;
    for (const c of actors.children.filter((c, i) => c.isShelf && i > first)) { actors.removeChild(c); actors.addChildAt(c, first++); } // repisa detrás de las piezas sueltas
    actors.addChildAt(shelfShade, first); // justo encima de las repisas, debajo de la primera pieza suelta
  }
  const flyShadow = new Sprite(shadowTex); flyShadow.anchor.set(0.5); flyShadow.alpha = 0; // sombra del gato que vuela (se cuelga de lvlBehind/shelfShade al usarse)
  const contactShadow = (x, w, parent = lvlBehind) => { const s = new Sprite(shadowTex); s.anchor.set(0.5); s.width = w; s.height = Math.min(w * 0.25, 40); s.position.set(x, GROUND); parent.addChild(s); return s; };

  // resortera (parte trasera detrás del gato, delantera encima)
  const slH = SLING.h, slTexW = slH * 0.9;
  const slBack = new Sprite(canvasTex(slTexW, slH + 20, k => ART.slingshotBack(k, slTexW / 2, slH + 10, slH), 2));
  const slFront = new Sprite(canvasTex(slTexW, slH + 20, k => ART.slingshotFront(k, slTexW / 2, slH + 10, slH), 2));
  [slBack, slFront].forEach(s => { s.scale.set(0.5); s.anchor.set(0.5, (slH + 10) / (slH + 20)); s.position.set(SLING.x, GROUND); }); // pivote en la base (se cimbra)
  contactShadow(SLING.x, 200, behind); behind.addChild(lvlBehind);
  slingBack.addChild(slBack); slingFront.addChild(slFront);

  // ---------- física ----------
  const engine = Engine.create({enableSleeping: true, positionIterations: 10, velocityIterations: 8});
  engine.gravity.y = 1; engine.gravity.scale = GRAVITY;
  const ground = Bodies.rectangle(LEVEL_W / 2, GROUND + 200, BOUNDS.x1 - BOUNDS.x0 + 4000, 400, {isStatic: true, friction: 1, label: 'ground'});
  Composite.add(engine.world, ground);
  const dyn = []; // {body, sprite, shadow, mat, life, max, ...}
  const shelves = []; // repisas/rampas fijas (cuerpos estáticos): ahí se quedan los charquitos
  // Daño (research): vida base × material; daño = velocidad de cierre × factor de masa × fragilidad
  const LIFE = {rocket: 3, tnt: 2.5, box: 13, jar: 7, can: 30, robot: 16, small: 4.5, thimble: 9, boss: 13};
  const AUTO_POWER = 1.5; // s tras el primer golpe
  const FRAGILE = {rocket: 1.5, tnt: 1.5, box: 1, jar: 1.6, can: 0.55, robot: 0.8, mouse: 1};
  const PTS = {rocket: 500, tnt: 500, box: 500, jar: 500, can: 1000, robot: 20000, mouse: 5000};
  const MAT = {rocket: {density: 0.0012, friction: 0.8}, tnt: {density: 0.0012, friction: 0.9}, box: {density: 0.0012, friction: 0.9}, jar: {density: 0.0016, friction: 0.35}, can: {density: 0.004, friction: 0.8}, robot: {density: 0.005, friction: 0.9}};
  let acc = 0, time = 0;
  // ---------- resortera + turnos ----------
  const sling = new Slingshot(slingBack, slingFront);
  slingFront.setChildIndex(sling.gFront, 0); // la liga delantera va bajo el brazo delantero de madera
  const trail = new Container(); behind.addChild(trail);
  const fx = new FX(front);
  // gotas de los frascos rotos: si caen en un ratón lo mojan; en una repisa fija plana dejan charquito; en un bloque suelto solo salpican
  fx.onDrop = p => { const x = p.s.x, y = p.s.y, spl = () => fx.burst('drop', x, y, 2, 130, {up: 150, life: 0.35, size: p.sz * 0.45, drag: 0.5});
    for (const d of dyn) { if (d.dead || d.mat !== 'mouse') continue; const q = d.body.position;
      if ((q.x - x) ** 2 + (q.y - y) ** 2 < (d.w * 0.5) ** 2) { wetMouse(d); spl(); return true; } }
    const pt = {x, y};
    for (const b of shelves) if (Matter.Bounds.contains(b.bounds, pt) && Matter.Vertices.contains(b.vertices, pt)) {
      if (Math.abs(b.angle) < 0.09 && !b.mover && !b.trapF && !b.portP) { const bw = b.bounds.max.x - b.bounds.min.x; fx.puddle(Math.max(b.bounds.min.x + 30, Math.min(b.bounds.max.x - 30, x)), b.bounds.min.y + 1, bw / 140); }
      spl(); return true; }
    for (const d of dyn) { if (d.dead || d.mat === 'mouse') continue; const b = d.body; if (Matter.Bounds.contains(b.bounds, pt) && Matter.Vertices.contains(b.vertices, pt)) { spl(); return true; } }
    return false; };
  // superficie fija bajo (x, y): la repisa/rampa estática más alta debajo del punto, o el piso (sombras de contacto AB2:
  // un bloque sobre una repisa proyecta su sombrita EN la repisa, no en el piso de abajo). Corta la vertical x con las aristas.
  let surfStatic = false; // ¿la última superficie hallada es una repisa fija? (su sombra va en shelfShade, encima de la repisa)
  function surfaceY(x, y, self) {
    let best = GROUND;
    const cut = b => { if (x < b.bounds.min.x || x > b.bounds.max.x || b.bounds.max.y < y || b.bounds.min.y > best) return;
      const v = b.vertices;
      for (let i = 0; i < v.length; i++) { const a = v[i], c = v[(i + 1) % v.length]; if ((a.x - x) * (c.x - x) > 0 || a.x === c.x) continue;
        const yy = a.y + (c.y - a.y) * (x - a.x) / (c.x - a.x); if (yy >= y && yy < best) best = yy; } };
    for (const b of shelves) cut(b); const sStat = best;
    if (self?.mat === 'mouse') for (const o of dyn) if (o !== self && !o.dead && o.mat !== 'mouse' && !o.patrol) cut(o.body); // el ratón también sobre tablas/latas sueltas
    surfStatic = best < GROUND && best === sStat;
    return best;
  }
  function wetMouse(d) { if (!(d.wet > 0)) d.hurt = Math.max(d.hurt || 0, 0.2); d.wet = Math.min(1, (d.wet || 0) + 0.3); if (!d.shakeAt && !(d.shake > 0)) d.shakeAt = time + 0.55 + Math.random() * 0.35; }
  const dizzyC = new Container(); front.addChild(dizzyC); // estrellitas de mareo
  const mDizzyC = new Container(); front.addChild(mDizzyC); // estrellitas de los ratones mareados
  // tutorial (como AB2): en el primer nivel, si nunca lo ha ganado, una manita enseña a jalar la resortera hacia atrás
  const handTex = canvasTex(120, 150, k => {
    k.lineJoin = 'round'; k.lineCap = 'round';
    // índice que señala: el dedo en la orilla izquierda (lado del índice), 3 nudillos de dedos doblados a la derecha y el pulgar doblado sobre la palma
    // (antes el pulgar salía a la izquierda a la altura de los nudillos y el dedo quedaba al centro: parecía dedo medio)
    const glove = () => { k.beginPath(); k.moveTo(30, 100); k.lineTo(30, 22); k.arc(43, 22, 13, Math.PI, 0); k.lineTo(56, 60);
      k.arc(64, 62, 8.5, Math.PI, 0); k.arc(80, 64, 8.5, Math.PI, 0); k.arc(95, 68, 8, Math.PI, 0.25); k.lineTo(103, 108);
      k.quadraticCurveTo(103, 140, 70, 140); k.lineTo(56, 140); k.quadraticCurveTo(30, 140, 30, 110); k.closePath(); };
    glove(); k.lineWidth = 12; k.strokeStyle = '#2A1F3D'; k.stroke(); k.fillStyle = '#FFFFFF'; k.fill();
    k.strokeStyle = 'rgba(42,31,61,0.35)'; k.lineWidth = 4; [[72, 66, 72, 84], [88, 68, 88, 86]].forEach(([a, b, c, d]) => { k.beginPath(); k.moveTo(a, b); k.lineTo(c, d); k.stroke(); });
    // pulgar doblado cruzando la palma
    k.beginPath(); k.moveTo(36, 112); k.quadraticCurveTo(52, 92, 82, 96); k.lineWidth = 6; k.strokeStyle = '#2A1F3D'; k.stroke();
    k.fillStyle = 'rgba(200,215,240,0.6)'; k.beginPath(); k.ellipse(86, 122, 11, 12, 0, 0, 7); k.fill();
  }, 2);
  const hand = new Sprite(handTex); hand.anchor.set(0.42, 0.1); hand.scale.set(0.9); hand.visible = false; front.addChild(hand);
  let tutT = 0, tutDone = false, readyIdle = 0, swapT = 0;
  // cartas de GATO NUEVO: gatos ya presentados (en pruebas con ?nofly no salen, salvo ?card)
  const metCats = new Set((() => { try { return JSON.parse(localStorage.getItem('gatos.met') || '[]'); } catch (e) { return []; } })());
  const CARDS = /[?&]card/.test(location.search) || !/[?&]nofly/.test(location.search);
  const swappedEver = () => { try { return !!localStorage.getItem('gatos.swapped'); } catch (e) { return true; } };
  function updateTutorial(dt) {
    const want = levelId === LEVELS[0] && !tutDone && state === 'ready' && !sling.aiming && !localStorage.getItem('gatos.best.' + LEVELS[0]);
    if (sling.aiming && levelId === LEVELS[0]) tutDone = true;
    hand.visible = want;
    const letGo = () => { if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; } }; // la bolsa regresa sola con el resorte
    // pista para elegir gato: si el jugador duda >3.5 s y nunca ha cambiado de gato, la manita toca a uno de la fila
    readyIdle = state === 'ready' && !sling.aiming && !ui.cardOpen && !gainQ.length ? readyIdle + dt : 0; // (la carta de GATO NUEVO congela la espera: sin manitas ni avisos detrás de la carta)
    const tq = !want && !ui.cardOpen && levelId !== LEVELS[0] && readyIdle > 3.5 && onSling && !swappedEver() && queue.find(q => q.name !== onSling.name && !q.hop);
    const tcd = tq && cards.get(tq.id); cardHand.visible = !!tcd;
    if (tcd) { swapT += dt; const c = swapT % 1.8, u = Math.min(1, c / 0.45), e = 1 - Math.pow(1 - u, 3);
      // la manita (encima del HUD) toca la CARTA de ese gato en el mazo de abajo
      cardHand.position.set(tcd.x + 10 + (1 - e) * 70, tcd.y - 10 + (1 - e) * 90);
      cardHand.alpha = c < 0.2 ? c / 0.2 : c > 1.45 ? Math.max(0, 1 - (c - 1.45) / 0.3) : 1;
      const press = c > 0.55 && c < 0.75; cardHand.scale.set(0.8 * (press ? 0.86 : 1));
      if (press && !tq.hintHop) { tq.hintHop = true; tcd.pop = 0.3; }
      if (!press) tq.hintHop = false;
    } else swapT = 0;
    if (!want) { tutT = 0; letGo(); return; }
    tutT += dt; const c = tutT % 2.2, r = sling.rest;
    const u = c < 0.35 ? 0 : c < 1.45 ? (c - 0.35) / 1.1 : 1, e = 1 - Math.pow(1 - u, 3);
    hand.position.set(r.x - e * 210, r.y + e * 90);
    // como en AB2: la manita de verdad estira la bolsa (y el gato se aplasta); al soltar, la bolsa rebota sin disparar
    if (c >= 0.35 && c < 1.8 && onSling && !onSling.hop) { sling.held = true; sling.aimTo({x: hand.x, y: hand.y}); }
    else letGo();
    hand.alpha = c < 0.25 ? c / 0.25 : c > 1.8 ? Math.max(0, 1 - (c - 1.8) / 0.3) : 1;
    hand.scale.set(0.9 * (c < 0.35 ? 1.15 - 0.15 * c / 0.35 : 1)); // "presiona" al inicio
  }
  // pista de poder (AB2): la primera vez que cada gato vuela, una manita "toca" junto a él con un anillo y ¡TOCA!, hasta que el jugador use el poder
  const tapped = new Set((() => { try { return JSON.parse(localStorage.getItem('gatos.tapped') || '[]'); } catch (e) { return []; } })());
  const tapHint = new Container(); tapHint.visible = false; front.addChild(tapHint);
  const tapRing = new Graphics().circle(0, 0, 40).stroke({width: 12, color: 0x1F2240, alpha: 0.5}).circle(0, 0, 40).stroke({width: 7, color: 0xFFE27A}); tapHint.addChild(tapRing);
  const tapHand = new Sprite(handTex); tapHand.anchor.set(0.42, 0.1); tapHint.addChild(tapHand);
  const tapTxt = new Text({text: '¡TOCA!', style: {fontFamily: 'Luckiest Guy', fontSize: 54, fill: '#FFE27A', stroke: {color: '#1F2240', width: 10, join: 'round'}}}); tapTxt.anchor.set(0.5, 1); tapHint.addChild(tapTxt);
  let tapT = 0;
  function updateTapHint(dt) {
    const f = flying, on = CARDS && f && !f.hit && !f.power && !tapped.has(f.q.name) && f.t > 0.45 && !ui.cardOpen;
    tapHint.visible = !!on; if (!on) { tapT = 0; return; }
    tapT += dt; const c = tapT % 0.8, p = f.body.position, k = 1 / cam.zoom, press = c > 0.3 && c < 0.45;
    tapHint.position.set(p.x + 46 * k, p.y + 22 * k); tapHint.scale.set(k);
    tapHint.alpha = Math.min(1, tapT / 0.2);
    tapHand.position.set(press ? 0 : 6, press ? 2 : 12); tapHand.scale.set(press ? 0.36 : 0.42);
    const rr = c < 0.3 ? 0 : (c - 0.3) / 0.5; tapRing.visible = c >= 0.3; tapRing.scale.set(0.3 + rr * 0.8); tapRing.alpha = 1 - rr;
    tapTxt.position.set(48, -18); tapTxt.scale.set(0.62 + (press ? 0.12 : 0) + Math.sin(tapT * 6) * 0.03);
  }
  // gota de sudor (casi le da: AB2 el cerdo suda cuando el pájaro le pasa rozando): lágrima celeste con brillo, punta hacia arriba
  const droolTex = canvasTex(28, 44, k => { k.beginPath(); k.moveTo(14, 2); k.bezierCurveTo(17, 14, 25, 22, 25, 31); k.arc(14, 31, 11, 0, Math.PI); k.bezierCurveTo(3, 22, 11, 14, 14, 2); k.closePath();
    k.fillStyle = 'rgba(230,246,255,0.92)'; k.fill(); k.lineWidth = 3; k.strokeStyle = '#6A8FB0'; k.stroke(); k.fillStyle = '#FFFFFF'; k.beginPath(); k.ellipse(10, 30, 3, 5, 0.3, 0, 7); k.fill(); });
  const sweatTex = canvasTex(40, 56, k => { k.beginPath(); k.moveTo(20, 3); k.bezierCurveTo(26, 16, 36, 26, 36, 38); k.arc(20, 38, 16, 0, Math.PI); k.bezierCurveTo(4, 26, 14, 16, 20, 3); k.closePath();
    k.fillStyle = '#8FD3FF'; k.fill(); k.lineWidth = 3.5; k.strokeStyle = '#2E6FA8'; k.stroke(); k.fillStyle = 'rgba(255,255,255,0.9)'; k.beginPath(); k.ellipse(14, 36, 4, 7, 0.3, 0, 7); k.fill(); });
  // rayita de aire (ventilador/molino/hélice que se acelera al apuntarle): punta redonda que se adelgaza hacia atrás
  const windTex = canvasTex(96, 14, k => { const g = k.createLinearGradient(0, 0, 96, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.75, 'rgba(255,255,255,0.8)'); g.addColorStop(1, 'rgba(255,255,255,1)');
    k.fillStyle = g; k.beginPath(); k.moveTo(0, 7); k.quadraticCurveTo(60, 1, 89, 1); k.arc(89, 7, 6, -Math.PI / 2, Math.PI / 2); k.quadraticCurveTo(60, 13, 0, 7); k.fill(); });
  const dizzyTex = canvasTex(64, 64, k => { k.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 12 : 27; k.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } k.closePath();
    k.lineJoin = 'round'; k.lineWidth = 7; k.strokeStyle = '#2A1F3D'; k.stroke(); k.fillStyle = '#FFE14A'; k.fill(); k.fillStyle = 'rgba(255,255,255,0.7)'; k.beginPath(); k.arc(27, 25, 5, 0, 7); k.fill(); }, 2);
  // la más fuerte manda; P.screen = tinte del resplandor de pantalla (Miu azul-blanco, Omi crema), P.sk = cuánto pesa en pantalla
  fx.onBoom = (x, y, R, P = {}) => { bloomN++; if (dark.on) dark.booms.push({x, y, R: Math.max(260, R * 2.4), t: 0, life: 0.9, tint: P.light ?? P.screen ?? 0xFFD090}); if (dark.on && dark.k > 0.5) glareMice(x, y, Math.max(260, R * 2.4)); if (fx.k < 0.8 || P.sk === 0) return; const k = Math.min(1.15, R / 200) * (P.sk ?? 1); if (!bloomP || k >= bloomP.k * (1 - bloomP.t / bloomP.life)) bloomP = {x, y, k, t: 0, life: 0.55 + 0.25 * k, tint: P.screen ?? 0xFFC890}; };
  fx.under = new Container(); world.addChildAt(fx.under, world.getChildIndex(actors)); // estelas detrás de los gatos
  let score = 0, shownScore = 0;
  const hud = new Container(); app.stage.addChild(hud);
  const scoreLbl = new Text({text: 'PUNTOS', style: {fontFamily: 'Luckiest Guy', fontSize: 34, fill: '#FFE27A', stroke: {color: '#1F2240', width: 7, join: 'round'}}});
  const scoreTxt = new Text({text: '0', style: {fontFamily: 'Luckiest Guy', fontSize: 66, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 11, join: 'round'}, dropShadow: {color: '#1F2240', distance: 5, angle: Math.PI / 2, blur: 0, alpha: 0.9}}});
  scoreLbl.anchor.set(1, 0); scoreTxt.anchor.set(1, 0); hud.addChild(scoreLbl, scoreTxt);
  // ---------- NIVEL DE GATO con MECHONES (AB2: plumas → nivel del pájaro → bono de puntos) ----------
  // decisión tomada (revisar con Samuel): al ganar, cada gato lanzado junta 2 + estrellas mechones y los que sobraron 1;
  // 10 niveles; cada nivel arriba del 1 da +2 % a los puntos que se hacen durante el vuelo/turno de ESE gato.
  const FUR_XP = [0, 8, 20, 36, 56, 80, 110, 146, 190, 240], FUR_KEY = 'gatos.fur';
  let fur = {}; try { fur = JSON.parse(localStorage.getItem(FUR_KEY) || '{}') || {}; } catch (e) {}
  const furLv = n => { const x = fur[n] || 0; let l = 1; while (l < FUR_XP.length && x >= FUR_XP[l]) l++; return l; };
  const furInfo = n => { const x = fur[n] || 0, l = furLv(n), a = FUR_XP[l - 1], b = FUR_XP[l]; return {xp: x, lv: l, a, b: b ?? a, max: l >= FUR_XP.length}; };
  const furBonus = n => 1 + 0.02 * (furLv(n) - 1);
  let turnCat = null, shotCats = [];
  // ícono de MECHÓN (premio de la torre, encabezado del panel): tres mechones de pelo atigrado crema/naranja con rayitas
  const tuftTex = canvasTex(140, 140, k => {
    // MECHÓN = bolita de pelo atigrado (como la que dejan los gatos): orilla de picos de pelo, degradado crema→naranja, rayas y brillo
    const cx = 70, cy = 76, R = 44, N = 46, spiky = (r0, sp) => { k.beginPath(); for (let i = 0; i <= N * 2; i++) { const a = i / (N * 2) * Math.PI * 2, r = i % 2 ? r0 + sp * (0.7 + 0.3 * Math.sin(i * 2.7)) : r0; k.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.94); } k.closePath(); };
    k.lineJoin = 'round'; k.lineCap = 'round';
    // dos pelitos sueltos que salen arriba
    for (const [x, d] of [[62, -1], [80, 1]]) { k.beginPath(); k.moveTo(x, cy - R + 4); k.bezierCurveTo(x + d * 6, cy - R - 16, x - d * 14, cy - R - 22, x + d * 4, cy - R - 34); k.lineWidth = 9; k.strokeStyle = '#2A1F3D'; k.stroke(); k.lineWidth = 4; k.strokeStyle = '#F2CC98'; k.stroke(); }
    spiky(R + 2, 11); k.fillStyle = '#2A1F3D'; k.fill();
    spiky(R - 3, 9); const g = k.createRadialGradient(cx - 14, cy - 16, 2, cx, cy, R + 8); g.addColorStop(0, '#FFF8EC'); g.addColorStop(0.5, '#F3CF9C'); g.addColorStop(1, '#D08F4E'); k.fillStyle = g; k.fill();
    // rayas atigradas (arcos cafés con orilla dentada)
    k.strokeStyle = 'rgba(120,66,26,0.7)'; k.lineWidth = 6;
    for (const [r, a0, a1] of [[30, 3.6, 4.6], [22, 0.3, 1.3], [34, 5.2, 6.0], [16, 2.4, 3.2]]) { k.beginPath(); for (let a = a0; a <= a1; a += 0.08) { const rr = r + Math.sin(a * 22) * 2.5; k.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } k.stroke(); }
    k.fillStyle = 'rgba(255,255,255,0.8)'; k.beginPath(); k.ellipse(cx - 17, cy - 19, 10, 6, -0.6, 0, 7); k.fill();
  }, 1.5);
  const addScore = (v, x, y, color, big, k) => { if (turnCat && state === 'flying' && !k) v = Math.round(v * furBonus(turnCat) / 10) * 10; score += v; fx.points(x, y, v, color, big, k); SFX.points(); };
  // ---------- Destructómetro (AB2): romper bloques llena la barra; al llenarse cae un GATO EXTRA a la fila ----------
  // umbrales = 38 % y 80 % de los puntos de bloques del nivel (máx. 2 gatos extra por intento)
  const MW = 380, MH = 38;
  const meter = new Container(); hud.addChild(meter);
  const meterG = new Graphics(), meterFill = new Graphics(), meterShine = new Graphics();
  meterG.roundRect(-MW - 12, -MH / 2 - 8, MW + 24, MH + 22, 26).fill(0x1F2240);                 // base 3D
  meterG.roundRect(-MW - 12, -MH / 2 - 12, MW + 24, MH + 24, 26).fill(0x2E3488).stroke({color: 0x1F2240, width: 7});
  meterG.roundRect(-MW, -MH / 2, MW, MH, 18).fill(0x14163A);
  meterShine.roundRect(-MW + 8, -MH / 2 + 5, MW - 16, 9, 5).fill({color: 0xFFFFFF, alpha: 0.35});
  const badge = new Graphics(); badge.circle(0, 0, 50).fill(0x1F2240); badge.circle(0, -4, 50).fill(0xFFD860).stroke({color: 0x1F2240, width: 7}); badge.circle(0, -4, 38).fill(0xFFF3C4);
  badge.x = -MW - 30; badge.y = 0;
  const badgeCat = new Sprite(); badgeCat.anchor.set(0.5); badgeCat.position.set(badge.x, -6);
  const meterLbl = new Text({text: 'DESTRUCCIÓN', style: {fontFamily: 'Luckiest Guy', fontSize: 26, fill: '#FFE27A', stroke: {color: '#1F2240', width: 6, join: 'round'}}}); meterLbl.anchor.set(1, 1); meterLbl.position.set(-14, -MH / 2 - 12);
  meter.addChild(meterG, meterFill, meterShine, badge, badgeCat, meterLbl);
  const extraTxt = new Text({text: '¡GATO EXTRA!', style: {fontFamily: 'Luckiest Guy', fontSize: 120, fill: '#FFE27A', stroke: {color: '#1F2240', width: 20, join: 'round'}, dropShadow: {color: '#1F2240', distance: 10, angle: Math.PI / 2, blur: 0, alpha: 0.95}}});
  extraTxt.anchor.set(0.5); extraTxt.visible = false; app.stage.addChild(extraTxt);
  // ---------- bono de sala (AB2 "Strike!" / "Birdie!"): despejar una sala con 1 gato = ¡CHUZA! +25,000; con 2 = ¡DOBLETE! +10,000 ----------
  let roomShots = 0;
  const stamp = new Container(); stamp.visible = false; app.stage.addChild(stamp);
  const stampBurst = new Graphics(); stampBurst.star(0, 0, 18, 330, 215).fill(0xFFB02E).stroke({color: 0x1F2240, width: 14, join: 'round'}); stampBurst.star(0, 0, 18, 270, 190).fill({color: 0xFFE27A, alpha: 0.9});
  const stampTxt = new Text({text: '', style: {fontFamily: 'Luckiest Guy', fontSize: 150, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 22, join: 'round'}, dropShadow: {color: '#1F2240', distance: 12, angle: Math.PI / 2, blur: 0, alpha: 0.95}}});
  const stampPts = new Text({text: '', style: {fontFamily: 'Luckiest Guy', fontSize: 84, fill: '#FFE27A', stroke: {color: '#1F2240', width: 16, join: 'round'}, dropShadow: {color: '#1F2240', distance: 8, angle: Math.PI / 2, blur: 0, alpha: 0.95}}});
  stampTxt.anchor.set(0.5); stampPts.anchor.set(0.5); stampTxt.y = -20; stampPts.y = 110; stamp.addChild(stampBurst, stampTxt, stampPts);
  let stampT = null; // null = sin sello; < 0 = esperando turno
  function roomBonus() {
    const n = roomShots; roomShots = 0; if (n < 1 || n > 2) return false;
    const v = n === 1 ? 25000 : 10000;
    stampTxt.text = n === 1 ? '¡CHUZA!' : '¡DOBLETE!'; stampTxt.style.fill = n === 1 ? '#FFFFFF' : '#C9F0FF'; stampPts.text = '+' + v.toLocaleString('en-US');
    // si está saliendo el ¡GATO EXTRA! del Destructómetro, el sello espera a que se vaya (no se enciman)
    score += v; if (n === 1) questProg('strike'); stampN = n; stampT = meterState.extraT >= 0 ? Math.min(-0.01, meterState.extraT - 1.85) : -0.01; return true;
  }
  let stampN = 0;
  function updateStamp(rdt) {
    if (stampT === null) return; const u0 = stampT, u = (stampT += rdt); stamp.visible = u >= 0; if (u < 0) return;
    if (u0 < 0) { SFX.star(2); setTimeout(() => SFX.star(1), 110); setTimeout(() => SFX.points(), 260);
      const w = cam.toWorld(app.screen.width / 2, app.screen.height * 0.42); fx.burst('star', w.x, w.y, stampN === 1 ? 22 : 12, 450 / cam.zoom, {up: 200, size: 1.2 / Math.max(0.4, cam.zoom), life: 1}); }
    const sc = Math.min(app.screen.width / 2048, app.screen.height / 1536) * 1.15, uin = Math.min(1, u / 0.3), uout = Math.max(0, (u - 1.45) / 0.3);
    stamp.position.set(app.screen.width / 2, app.screen.height * 0.42 - uout * 50 * sc);
    stamp.scale.set(sc * (2.2 - 1.2 * backOutE(uin)) * (1 + Math.sin(u * 8) * 0.025)); stamp.rotation = -0.07 + Math.sin(u * 4) * 0.025; stamp.alpha = Math.min(1, u / 0.12) * (1 - uout);
    stampBurst.rotation = u * 0.6; stampPts.scale.set(Math.max(0, backOutE(Math.min(1, Math.max(0, (u - 0.25) / 0.3)))));
    if (u > 1.75) { stampT = null; stamp.visible = false; }
  }
  const meterState = {pts: 0, shown: 0, total: 1, step: 0, next: 'omi', flash: 0, pulse: 0, extraT: -1};
  const METER_STEPS = [0.38, 0.8];
  function pickBonusCat() { const ns = Object.keys(CATS); meterState.next = ns[Math.floor(Math.random() * ns.length)]; const t = catT[meterState.next].calm; badgeCat.texture = t.tex; badgeCat.anchor.set(t.ax, 0.42); badgeCat.scale.set(70 / t.tex.width * 1.15); }
  function resetMeter() {
    // el Destructómetro cuenta TODAS las salas del nivel (AB2: se llena a lo largo del nivel, no por sala)
    meterState.total = Math.max(1, [level, ...(level.rooms || [])].reduce((s, R) => s + R.blocks.reduce((s, b) => s + (b.patrol || b.static ? 0 : PTS[b.t === 'rock' ? 'can' : b.t] || 0), 0), 0));
    Object.assign(meterState, {pts: 0, shown: 0, step: 0, flash: 0, pulse: 0, extraT: -1}); extraTxt.visible = false; meter.visible = true; pickBonusCat();
  }
  function wreck(v) {
    const m = meterState; if (m.step >= METER_STEPS.length) return;
    m.pts += v; m.pulse = 0.25;
    if (m.pts >= m.total * METER_STEPS[m.step]) {
      m.step++; m.flash = 0.6; m.extraT = 0; extraTxt.visible = true; giveExtraCat(m.next);
      if (m.step < METER_STEPS.length) setTimeout(pickBonusCat, 700);
    }
  }
  function meterFrac() { const m = meterState, lo = m.step ? METER_STEPS[m.step - 1] : 0, hi = METER_STEPS[Math.min(m.step, METER_STEPS.length - 1)];
    return m.step >= METER_STEPS.length ? 1 : Math.max(0, Math.min(1, (m.shown / m.total - lo) / (hi - lo))); }
  // el gato extra cae del cielo al final de la fila con un puf de estrellas
  function giveExtraCat(n) {
    const i = queue.length, x = slotX(i, i + 1), t = catT[n].calm, sp = new Sprite(t.tex); sp.anchor.set(t.ax, t.ay); sp.scale.set(0.5);
    const y1 = GROUND - t.footY; sp.position.set(x, y1 - 650); actors.addChild(sp);
    const q = {name: n, sprite: sp, shadow: contactShadow(x, 170), x, phase: Math.random() * 6, extra: true, id: ++qid,
      hop: {t: -0.6, dur: 0.5, x0: x, y0: y1 - 650, x1: x, y1, h: 0, fall: true, onEnd: () => { if (deckA > 0.5) return; fx.smoke(x, GROUND - 20, 70, 10); fx.burst('star', x, GROUND - 140, 12, 520, {up: 260, size: 1.0, life: 0.8}); SFX.pop(); SFX.meow(i); cam.shake(6); }}};
    queue.forEach((o, j) => { const nx = slotX(j, i + 1); if (Math.abs(nx - o.x) > 1) { o.hop = {t: -j * 0.08, dur: 0.4, x0: o.sprite.x, y0: o.sprite.y, x1: nx, y1: o.sprite.y, h: 50}; o.x = nx; } });
    // la carita sale de la insignia del Destructómetro y vuela en arco hacia su lugar en la fila (como la carta de AB2)
    const g0 = badge.getGlobalPosition(), card = new Sprite(badgeCat.texture); card.anchor.copyFrom(badgeCat.anchor); app.stage.addChild(card);
    flyCards.push({sp: card, t: 0, x0: g0.x, y0: g0.y, wx: x, s0: badgeCat.scale.x * hud.scale.x, qid: q.id}); sp.alpha = 1 - deckA;
    queue.push(q); SFX.star(2); setTimeout(() => SFX.star(1), 120);
    // si ya había perdido (sin gatos) pero el panel no ha salido, el turno sigue
    if ((state === 'lose' || state === 'last') && !resultsShown) { lastHide(true); state = 'between'; turnWait = 1.2; laughAll = 1.3; SFX.duck(0); }
  }
  const flyCards = [];
  function updateMeter(rdt) {
    for (const c of flyCards) { c.t += rdt; const u = Math.min(1, c.t / 0.55), e = u * u * (3 - 2 * u), cd = deckA > 0.5 && cards.get(c.qid), tgt = cd ? cd.getGlobalPosition() : toScreen(c.wx, GROUND - 650);
      c.sp.position.set(c.x0 + (tgt.x - c.x0) * e, c.y0 + (tgt.y - c.y0) * e - Math.sin(u * Math.PI) * 140 * hud.scale.x);
      c.sp.scale.set(c.s0 * (1 + Math.sin(u * Math.PI) * 0.6)); c.sp.rotation = -u * Math.PI * 2; c.sp.alpha = u > 0.85 ? (1 - u) / 0.15 : 1;
      if (c.t > 0.6 && !c.sp.destroyed) { const cd = deckA > 0.5 && cards.get(c.qid); if (cd) { cd.pop = 0.3; } else fx.burst('star', c.wx, GROUND - 650, 8, 400, {size: 0.8, life: 0.5}); c.sp.destroy(); } }
    for (let i = flyCards.length - 1; i >= 0; i--) if (flyCards[i].sp.destroyed) flyCards.splice(i, 1);
    const m = meterState; if (m.shown < m.pts) m.shown = Math.min(m.pts, m.shown + Math.max(40, (m.pts - m.shown) * rdt * 5));
    const f = meterFrac(), full = m.step >= METER_STEPS.length;
    meterFill.clear();
    if (f > 0.01) { const w = Math.max(MH, MW * f);
      meterFill.roundRect(-MW, -MH / 2, w, MH, 18).fill(full ? 0x8FE05A : 0xFFB02E);
      meterFill.roundRect(-MW, -MH / 2, w, MH * 0.5, 18).fill({color: full ? 0xC8F59A : 0xFFE27A, alpha: 0.85}); }
    if (m.flash > 0) { m.flash -= rdt; meterFill.roundRect(-MW, -MH / 2, MW, MH, 18).fill({color: 0xFFFFFF, alpha: Math.max(0, m.flash / 0.6) * 0.9}); }
    if (m.pulse > 0) m.pulse -= rdt;
    const ps = 1 + Math.max(0, m.pulse) * 0.25 + (m.flash > 0 ? Math.sin(m.flash * 30) * 0.06 : 0);
    badge.scale.set(ps); badgeCat.scale.set(ps * 70 / (badgeCat.texture.width || 1) * 1.15); badgeCat.alpha = full ? 0.35 : 1;
    // durante el ¡ZARPAZO! la cara del gato gigante ocupa la parte de arriba: el letrero espera a que se vaya (no se enciman)
    const pawHold = m.extraT >= 0 && m.extraT < 0.05 && spell.run?.type === 'paw' && spell.run.face && !spell.run.face.destroyed && spell.run.face.visible;
    if (pawHold) extraTxt.visible = false;
    else if (m.extraT >= 0) { extraTxt.visible = true; m.extraT += rdt; const u = m.extraT;
      const sc = Math.min(app.screen.width / 2048, app.screen.height / 1536) * 1.25, uin = Math.min(1, u / 0.35), uout = Math.max(0, (u - 1.5) / 0.35);
      // centrado, pero sin tapar el Destructómetro (arriba a la derecha): si choca, se corre a la izquierda
      const hs = Math.min(app.screen.width / 2048, app.screen.height / 1536) * 1.25, mLeft = app.screen.width - (40 + MW + 30 + 50) * hs;
      const halfW = extraTxt.getLocalBounds().width / 2 * sc * 1.08;
      extraTxt.position.set(Math.max(halfW + 20, Math.min(app.screen.width / 2, mLeft - 56 - halfW)), app.screen.height * 0.24 - uout * 60 * sc); extraTxt.scale.set(sc * (0.3 + 0.7 * backOutE(uin)) * (1 + Math.sin(u * 9) * 0.03));
      extraTxt.rotation = Math.sin(u * 5) * 0.04; extraTxt.alpha = 1 - uout;
      if (u > 1.85) { m.extraT = -1; extraTxt.visible = false; } }
  }
  // ---------- estrellas del HUD (AB2): bajo los puntos, se encienden en orden al cruzar los umbrales del nivel ----------
  // encendidas = (puntos ≥ 2★) + (puntos ≥ 3★) + (ganó) → la 1ª se prende con el primer umbral o al caer el último ratón
  const SR = 30, starOffT = canvasTex(80, 80, k => { ART.star(k, 40, 42, SR, false);   // vacía: hueco azul con filo claro → también se lee en La Guarida y en el apagón
    const P = r0 => { k.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? r0 * 0.48 : r0; k.lineTo(40 + Math.cos(a) * r, 42 + Math.sin(a) * r); } k.closePath(); }; k.lineJoin = 'round';
    P(SR); k.lineWidth = 9; k.strokeStyle = 'rgba(190,200,255,0.6)'; k.stroke(); k.lineWidth = 5; k.strokeStyle = '#1F2240'; k.stroke(); P(SR - 1); k.fillStyle = '#4A5296'; k.fill(); }, 2), starOnT = canvasTex(80, 80, k => ART.star(k, 40, 42, SR, true), 2);
  const sparkT = canvasTex(32, 32, k => { k.fillStyle = '#FFF6C0'; k.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 4 : 15; k.lineTo(16 + Math.cos(a) * r, 16 + Math.sin(a) * r); } k.fill(); });
  const hudStars = new Container(); hud.addChild(hudStars);
  const hStar = [0, 1, 2].map(i => { const off = new Sprite(starOffT), on = new Sprite(starOnT); for (const o of [off, on]) { o.anchor.set(0.5, 0.525); o.scale.set(0.5); o.x = (i - 2) * 66 - 30; hudStars.addChild(o); }
    // relleno parcial (AB2): la siguiente estrella se va llenando de oro desde abajo conforme suben los puntos
    const fill = new Sprite(starOnT), mk = new Graphics(); fill.anchor.set(0.5, 0.525); fill.scale.set(0.5); fill.x = on.x; fill.alpha = 0.6; fill.tint = 0xFFE9A0;
    hudStars.addChildAt(fill, hudStars.getChildIndex(on)); hudStars.addChild(mk); fill.mask = mk; fill.visible = false;
    on.visible = false; return {off, on, fill, mk, fr: 0, t: -1}; });
  const hudSparks = []; let starsLit = 0;
  function resetHudStars() { starsLit = 0; for (const s of hStar) { s.on.visible = false; s.t = -1; s.fr = 0; s.fill.visible = false; } for (const p of hudSparks) p.destroy(); hudSparks.length = 0; }
  function updateHudStars(rdt) {
    const st = level?.stars || [0, 1e9, 1e9];
    { const k = (shownScore >= st[1]) + (shownScore >= st[2]), prev = k ? st[1] : 0, fr = k < 2 && starsLit < 3 ? Math.max(0, Math.min(1, (shownScore - prev) / Math.max(1, st[k + 1] - prev))) : 0;
      hStar.forEach((s, i) => { const tgt = i === starsLit ? fr : 0; s.fr += (tgt - s.fr) * Math.min(1, rdt * 8); if (tgt === 0 && i !== starsLit) s.fr = 0;
        s.fill.visible = s.fr > 0.01 && !s.on.visible; if (!s.fill.visible) return;
        const h = s.fill.height, top = -h * 0.525 + h * 0.08, bot = h * 0.475 - h * 0.06, y = bot - (bot - top) * s.fr;
        s.mk.clear().rect(s.fill.x - h / 2, y, h, bot - y + 4).fill(0xFFFFFF); }); }
    const want = Math.min(3, (shownScore >= st[1]) + (shownScore >= st[2]) + (state === 'win'));
    if (want > starsLit && hStar[starsLit].t < 0) { const s = hStar[starsLit]; s.on.visible = true; s.t = 0; SFX.star(starsLit);
      for (let j = 0; j < 9; j++) { const p = new Sprite(sparkT), a = j / 9 * Math.PI * 2 + Math.random() * 0.4, v = 160 + Math.random() * 140; p.anchor.set(0.5); p.position.set(s.on.x, 0);
        p.vx = Math.cos(a) * v; p.vy = Math.sin(a) * v - 60; p.life = 0.5 + Math.random() * 0.2; p.t = 0; hudStars.addChild(p); hudSparks.push(p); }
      starsLit++; }
    for (const s of hStar) if (s.t >= 0) { s.t += rdt; const u = Math.min(1, s.t / 0.45);
      s.on.scale.set(0.5 * (u < 1 ? Math.max(0.05, backOutE(u, 2.6)) : 1) * (1 + Math.max(0, 0.6 - s.t) * 0.5)); s.on.rotation = (1 - u) * -0.9; if (u >= 1 && s.t > 0.6) s.t = -2; }
    for (let i = hudSparks.length - 1; i >= 0; i--) { const p = hudSparks[i]; p.t += rdt; p.x += p.vx * rdt; p.y += p.vy * rdt; p.vy += 300 * rdt; p.vx *= 0.96;
      p.rotation += rdt * 6; p.alpha = Math.max(0, 1 - p.t / p.life); p.scale.set(0.6 + p.alpha * 0.6); if (p.t >= p.life) { p.destroy(); hudSparks.splice(i, 1); } }
  }
  const backOutE = (u, s = 1.9) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2);
  const PTS_COL = {rocket: '#FFB07A', tnt: '#FFB07A', robot: '#FF9A8A', box: '#FFD08A', jar: '#BDEBFF', can: '#E6E9F0', mouse: '#A8F06A'};
  let started = 0, slow = 0, lastFocus = 0, dbgTs = 1; // segundos desde que arrancó el nivel (el primer segundo no hay daño)

  // aspiradora robot: patrulla entre patrol[0] y patrol[1] con aceleración suave; un golpe fuerte la aturde 0.8 s
  // entrada del jefe (durante el sobrevuelo): la aspiradora con la Rata Jefa cae del techo, azota, rebota y la Jefa se burla
  const ENTER_DROP = 1500, ENTER_T0 = 0.35, ENTER_FALL = 0.62;
  function enterRobot(d, dt) {
    const e = d.enter, r = dyn.find(o => o.ride && !o.dead); e.t += dt;
    const skip = state !== 'intro'; // si saltan el sobrevuelo, llega de inmediato
    let u = skip ? 1 : Math.max(0, (e.t - ENTER_T0) / ENTER_FALL), y;
    if (u < 1) y = e.y - ENTER_DROP * (1 - u * u);       // caída acelerada
    else { const k = Math.min(1, (e.t - ENTER_T0 - ENTER_FALL) / 0.45); y = e.y - (skip ? 0 : Math.sin(k * Math.PI) * 70 * (1 - k)); // rebotito
      if (!e.landed) { e.landed = true; if (!skip) { cam.shake(26, 0.5); SFX.slam(); SFX.boom(); startle(d.body.position.x, 1); fx.smoke(d.body.position.x, GROUND - 10, d.w * 0.28, 8);
        fx.burst('smoke', d.body.position.x, GROUND - 20, 14, 900, {dir: Math.PI, spread: 0.35, up: 40, g: -40, drag: 3, life: 1.0, size: 1.2, grow: 1.5});
        fx.burst('smoke', d.body.position.x, GROUND - 20, 14, 900, {dir: 0, spread: 0.35, up: 40, g: -40, drag: 3, life: 1.0, size: 1.2, grow: 1.5}); }
        if (r) { r.laugh = 1.8; setTimeout(() => { SFX.villain(); SFX.giggle(); }, skip ? 0 : 280); if (!skip) say(r, '¡EL ATÚN\nES MÍO!', 2.4); } }
      if (k >= 1 || skip) { d.enter = null; if (r) r.enter = null; Body.setPosition(d.body, {x: d.body.position.x, y: e.y}); Body.setVelocity(d.body, {x: 0, y: 0}); return; } }
    Body.setPosition(d.body, {x: d.body.position.x, y}); Body.setVelocity(d.body, {x: 0, y: 0}); Body.setAngle(d.body, u < 1 ? Math.sin(e.t * 9) * 0.05 * u : 0);
    if (r) { Body.setPosition(r.body, {x: r.body.position.x, y: y + e.ry}); Body.setVelocity(r.body, {x: 0, y: 0}); if (u < 1) r.hurt = 0.3; }
    d.bar.alpha = u >= 1 ? 1 : 0;
  }
  // globo de diálogo de cómic sobre un ratón (cae con rebote, sigue al ratón y se desvanece)
  const bubbles = [];
  const sayT = {};
  let nearN = 0;
  function phew(d, cx) {   // alivio tras el "casi": gota de sudor que brinca de la frente (del lado contrario al gato) + resoplido + "¡UF!"
    const p = d.body.position, sd = cx < p.x ? 1 : -1; nearN++;
    fx.debris(sweatTex, p.x + sd * d.w * 0.3, p.y - d.h * 0.32, sd * (90 + Math.random() * 60), -300 - Math.random() * 80, {size: 0.55 * d.w / 100 + 0.25, vr: sd * 3, life: 0.75, g: 1300, rot: sd * 0.4});
    const n0 = fx.parts.length; fx.burst('smoke', p.x - d.w * 0.12, p.y + d.h * 0.2, 3, 120, {dir: Math.PI, spread: 0.7, up: 20, g: -30, drag: 4, life: 0.5, size: 0.2 + d.w / 900, grow: 1.4});
    for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].maxA = 0.55; fx.parts[i].s.alpha = 0; }
    d.phewT = 0.55; SFX.phew(d.kind === 'boss' ? 0.7 : d.kind === 'small' ? 1.25 : 1);
    say(d, ['¡UF!', '¡FIUU!…', '¡POR UN\nPELO!'][Math.floor(Math.random() * 3)], 0.7, 0.75);
  }
  // TENSIÓN AL APUNTAR (AB2): si el jugador estira la resortera casi al tope y la sostiene, los ratones despiertos se ponen
  // nerviosos: ojos de susto clavados en el gato, tiemblan tantito, a cada uno le brota una gota de sudor (escalonado) y el
  // más cercano traga saliva "¡GLUP!". Al aflojar se relajan. Si el jugador se arrepiente (suelta sin tirar) tras asustarlos,
  // uno se burla "¡NO SE ATREVE!".
  let aimBurlaT = -99, aimHold = 0, aimNerv = 0, aimEp = 0, aimPeak = 0, aimPrev = false, aimLog = [];
  const awakeMice = () => dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.zz && !d.ride && !d.enter && !d.infl && !(d.dizzyT > 0));
  function aimTense(dt) {
    const on = state === 'ready' && sling.aiming && onSling && !onSling.hop && sling.power > 0.82;
    aimHold = on ? aimHold + dt : 0;
    aimNerv = Math.max(0, Math.min(1, aimNerv + (aimHold > 0.35 ? dt * 5 : -dt * 2.5)));
    if (aimNerv > 0.5 && !aimPeak && aimHold > 0.35) { aimPeak = 1; aimEp++; const ms = awakeMice(); aimLog.push(['nerv', ms.length]);
      const g = ms.sort((a, b) => a.body.position.x - b.body.position.x)[0];
      // el que está pegado a una caja de cuetes entra en pánico extra: se encoge abrazándose y suplica (AB2: el cerdo junto a la TNT)
      const tn = dyn.filter(o => o.mat === 'tnt' && !o.dead), tdist = o => Math.min(...tn.map(t => Math.hypot(t.body.position.x - o.body.position.x, t.body.position.y - o.body.position.y) - (t.w + o.w) / 2));
      const tf = tn.length ? ms.filter(o => tdist(o) < 140).sort((a, b) => tdist(a) - tdist(b))[0] : null;
      if (tf) { tf.tntFear = 1; aimLog.push(['cuetes', dyn.indexOf(tf)]);
        setTimeout(() => { if (aimNerv > 0.3 && !tf.dead && tf.tntFear) { tf.hurt = 0.4; say(tf, ['¡LOS CUETES NO,\nLOS CUETES NO!', '¡AQUÍ NO,\nHAY CUETES!', '¡NO APUNTES\nA LOS CUETES!'][aimEp % 3], 1.3, 0.8); SFX.squeak(); } }, tf === g ? 280 : 720); }
      if (g && g !== tf) setTimeout(() => { if (aimNerv > 0.3 && !g.dead && time - (sayT.me ?? -9) > 1.5) { say(g, ['¡GLUP!', '¡GULP!…', '¡MAMÁ!…'][aimEp % 3], 0.8, 0.75); SFX.nervGulp(g.kind === 'boss' ? 0.7 : g.kind === 'small' ? 1.25 : 1); g.gulpT = 0.3; } }, 280); }
    if (aimPrev && !sling.aiming) {   // soltó la resortera: si no salió volando (se arrepintió) y los tenía nerviosos, se burlan
      if (aimPeak && state === 'ready' && !flying && time - aimBurlaT > 6) { aimBurlaT = time; const ms = awakeMice(), r = ms[Math.floor(Math.random() * ms.length)];
        if (r) setTimeout(() => { if (state !== 'ready' || r.dead) return; ms.forEach(o => { if (!o.dead && !o.zz) o.laugh = Math.max(o.laugh || 0, 0.7 + Math.random() * 0.4); }); r.laugh = 1.4; aimLog.push(['burla', dyn.indexOf(r), +time.toFixed(2)]); SFX.giggle(); say(r, ['¡JA! ¡NO SE\nATREVE!', '¡ESO PENSÉ!', '¡GALLINA!…\nDIGO, ¡GATINA!'][Math.floor(Math.random() * 3)], 1.6, 0.8); }, 450); }
      aimPeak = 0; }
    if (!sling.aiming && aimNerv <= 0) aimPeak = 0;
    aimPrev = sling.aiming;
  }
  // CUETES QUE SE PONEN NERVIOSOS (AB2: la TNT es el blanco jugoso): mientras el jugador apunta, se traza la parábola del tiro
  // (sin choques) hasta que topa con algo; si la PRIMERA cosa que tocaría es una caja de cuetes, la caja tiembla, da brinquitos
  // y sus cohetes chisporrotean (chispitas + chirrido de mecha). Al dejar de apuntarle se calma.
  let tntAimT = 0, tntAimD = null, tntAimN = 0, tntAimLog = [], tntAimMiss = 0, tntAimSayT = -99;
  function tntAimPath() {
    if (!(state === 'ready' && sling.aiming && onSling && !onSling.hop && sling.power > 0.45)) return null;
    const tn = dyn.filter(o => !o.dead && (o.mat === 'tnt' || (o.mat === 'mouse' && o.tnt && !o.zz && !o.ride && !o.enter))); if (!tn.length) return null;   // también el ratón que CARGA cuetes
    const k = V_MAX / MAX_PULL, G = GRAVITY * 1e6, h = 1 / 60, R = CAT_R * 0.8;
    let x = sling.pouch.x, y = sling.pouch.y, vx = -sling.pull.x * k, vy = -sling.pull.y * k;
    const occ = Composite.allBodies(engine.world).filter(b => !b.isSensor && b.label !== 'cat' && b.label !== 'mouse' && b.label !== 'ground' && !tn.some(t => t.body === b));
    for (let i = 0; i < 300; i++) { vy += G * h; x += vx * h; y += vy * h;
      if (y > GROUND - CAT_R * 0.6 || x > BOUNDS.x1 || y > BOUNDS.y1) return null;
      for (const t of tn) { const tp = t.body.position; if (Math.abs(x - tp.x) < t.w / 2 + R && Math.abs(y - tp.y) < t.h / 2 + R) return t; }
      if (x > SLING.x + 200 && Query.point(occ, {x, y}).length) return null; }
    return null;
  }
  function tntAim(dt) {
    tntAimT -= dt; if (tntAimT <= 0) { tntAimT = 0.06; const t = tntAimPath();
      if (!t && tntAimD && sling.aiming && (tntAimMiss += 0.06) < 0.25) return tntAimKeep(dt);   // histéresis: un parpadeo de la trayectoria no la apaga
      tntAimMiss = 0;
      if (t !== tntAimD) { tntAimD = t; if (t) { tntAimN++; tntAimLog.push(dyn.indexOf(t)); if (!t.aimK) SFX.fuse(); } } }
    tntAimKeep(dt);
  }
  function tntAimKeep(dt) {
    // los ratones pegados a la caja apuntada se encogen y tiemblan (aunque no se estire al tope); el más cercano suplica una vez por apuntada
    const T = tntAimD && !tntAimD.dead ? tntAimD : null, tk = T ? T.aimK || 0 : 0;
    let near = null, nd = 1e9;
    for (const d of dyn) { if (d.mat !== 'mouse') continue;
      const ed = T && !d.dead && !d.zz && !d.ride && !d.enter && !d.infl ? Math.hypot(T.body.position.x - d.body.position.x, T.body.position.y - d.body.position.y) - (T.w + d.w) / 2 : 1e9;
      d.boxFear = Math.max(0, Math.min(1, (d.boxFear || 0) + (ed < 150 ? dt * 3 : -dt * 3))); if (ed < 150 && ed < nd) { nd = ed; near = d; } }
    if (near && tk > 0.6 && T.begT !== tntAimN && time - tntAimSayT > 4 && !bubbles.some(b => b.d === near && !b.gone)) { T.begT = tntAimN; tntAimSayT = time; near.hurt = 0.3;
      say(near, near === T ? ['¡A MÍ NO!\n¡TRAIGO CUETES!', '¡NO, NO, NO!\n¡VOY CARGADO!', '¡CUIDADO,\nQUE TRUENO!'][tntAimN % 3] : ['¡AHÍ NO!', '¡A LA CAJA\nNO, PORFA!', '¡APUNTA PA\'\nOTRO LADO!'][tntAimN % 3], 1.1, 0.75); SFX.squeak(); tntAimLog.push('ruega'); }
    const zf = Math.max(1, 34 / (cam.zoom * CAT_R));   // vista alejada: chispas más grandes para que se lean
    for (const d of dyn) { if (d.mat !== 'tnt' && !(d.mat === 'mouse' && d.tnt)) continue;
      d.aimK = Math.max(0, Math.min(1, (d.aimK || 0) + (d === tntAimD && !d.dead ? dt * 4 : -dt * 3)));
      if (d.aimK > 0.3 && !d.dead && d.mat === 'tnt' && Math.random() < dt * 22 * d.aimK) {   // chispitas en las puntas de los cohetes
        const c = Math.cos(d.body.angle), sn = Math.sin(d.body.angle), ox = (Math.random() - 0.5) * d.w * 0.7, oy = -d.h * 0.48, p = d.body.position;
        fx.burst('spark', p.x + ox * c - oy * sn, p.y + ox * sn + oy * c, 2, 260, {dir: -Math.PI / 2 + d.body.angle, spread: 1.6, up: 60 * zf, g: 900 * zf, drag: 1.5, life: 0.35 + Math.random() * 0.2, size: (0.55 + d.w / 400) * zf});
        if (Math.random() < 0.25) fx.burst('smoke', p.x + ox * c - oy * sn, p.y + ox * sn + oy * c, 1, 40, {up: 50 * zf, g: -60, drag: 3, life: 0.6, size: 0.28 * zf, grow: 1.6, tint: 0xD8D2CA}); } }
  }
  // TRAGONAS HAMBRIENTAS (AB2: todo lo del escenario "siente" el tiro): si la parábola del apuntado (o el gato que ya vuela)
  // va directo a la boca de una flor/tetera/caldera tragona, ésta se relame: saca la lengua, abre la boca/levanta la tapa,
  // se estira hacia el gato, se le cae la baba y hace "mmm". Al dejar de apuntarle se calma.
  let hungT = 0, hungF = null, hungN = 0, hungLog = [], hungMiss = 0;
  function trapAimPath() {
    if (!(state === 'ready' && sling.aiming && onSling && !onSling.hop && sling.power > 0.35)) return null;
    const k = V_MAX / MAX_PULL, G = GRAVITY * 1e6, h = 1 / 60;
    let x = sling.pouch.x, y = sling.pouch.y, vx = -sling.pull.x * k, vy = -sling.pull.y * k;
    const occ = Composite.allBodies(engine.world).filter(b => !b.isSensor && !b.trapF && b.label !== 'cat' && b.label !== 'mouse' && b.label !== 'ground');
    for (let i = 0; i < 300; i++) { vy += G * h; x += vx * h; y += vy * h;
      if (y > GROUND - CAT_R * 0.6 || x > BOUNDS.x1 || y > BOUNDS.y1) return null;
      for (const F of flowers) if (!F.hold || F.frz && Math.hypot(x - F.x, y - F.y) < F.r * 0.85 + CAT_R * 0.5) return F;
      if (x > SLING.x + 200 && Query.point(occ, {x, y}).length) return null; }
    return null;
  }
  function trapFlyTarget() {   // en vuelo: ¿el gato va derechito a la boca? (recta corta en la dirección de la velocidad)
    if (!flying || flying.exploded || flying.fade || flying.gulp || flying.loop) return null;
    const p = flying.body.position, v = flying.body.velocity, sp = Math.hypot(v.x, v.y); if (sp < 1) return null;
    const ux = v.x / sp, uy = v.y / sp;
    for (const F of flowers) { if (F.hold || F.frz) continue; const dx = F.x - p.x, dy = F.y - p.y, al = dx * ux + dy * uy;
      if (al < 0 || al > F.r * 5) continue; if (Math.abs(dx * uy - dy * ux) < F.r * 0.85 + CAT_R * 0.4) return F; }
    return null;
  }
  function trapHungry(dt) {
    if (!flowers.length) return;
    hungT -= dt; if (hungT <= 0) { hungT = 0.06; const t = state === 'ready' ? trapAimPath() : trapFlyTarget();
      if (!(!t && hungF && (hungMiss += 0.06) < 0.25)) { hungMiss = 0;
        if (t !== hungF) { const o = hungF; hungF = t; if (o && state !== 'ready' && (o.want || 0) > 0.35 && !o.hold && !(flying && flying.gulp)) trapSad(o); if (t) { hungN++; hungLog.push([F_IDX(t), state === 'ready' ? 'apunta' : 'vuela']); if ((t.want || 0) < 0.2) { t.lick = 0; SFX.slurp(t.kind === 'boiler' ? 0.7 : t.kind === 'kettle' ? 0.9 : 1.15); } } } } }
    const zf = Math.max(1, 34 / (cam.zoom * CAT_R));
    for (const F of flowers) { const on = F === hungF && !F.hold;
      if (F.sadT != null && (on || F.hold || (F.sadT += dt) > SAD_DUR)) { F.sadT = null; F.sadG.visible = false; }   // vuelve el hambre / se lo tragó / se le pasó
      const S = F.sadT == null ? 0 : sadEnv(F.sadT);
      if (S && !F.sighed && F.sadT > 0.5) { F.sighed = 1; const g = F.tongue.toGlobal({x: 0, y: 0}), q = fxWorld(g); fx.smoke(q.x, q.y, F.r * 0.14, 3, 0xEDE6DC); }
      F.want = Math.max(0, Math.min(1, (F.want || 0) + (on ? dt * 4 : -dt * 2.5))); if (F.hold) F.want = 0;   // al tragar, la lengua se mete de golpe
      if (!F.tongue) continue; const w = F.want;
      F.lick = (F.lick || 0) + dt; F.tongue.visible = w > 0.02 || S > 0;
      if (F.sadG) { F.sadG.visible = S > 0; F.sadG.alpha = Math.min(1, S * 1.6); }
      if (S > 0 && w < 0.5) {   // decepción: la lengua cuelga floja, se mece despacito y se mete poco a poco
        const L = 0.85 * (1 - Math.max(0, F.sadT - 0.9) / (SAD_DUR - 0.9));
        F.tongue.scale.set(0.25 + 0.75 * Math.max(0, L), 0.8);
        F.tongue.rotation = F.tBase + (F.kind === 'boiler' ? 0.05 : 0.95) * S + Math.sin(F.sadT * 3.2) * 0.08; }
      else if (F.tongue.visible) { const L = Math.min(1, w * 1.6), lk = Math.sin(F.lick * 9);
        F.tongue.scale.set(0.25 + 0.75 * L, (0.7 + 0.3 * L) * (1 + 0.08 * Math.sin(F.lick * 18)));
        F.tongue.rotation = F.tBase + lk * (F.kind === 'boiler' ? 0.3 : 0.45) * L; }
      if (w > 0.5 && Math.random() < dt * 2.5 * w) {   // babita que cuelga y cae
        const g = F.tongue.toGlobal({x: F.tL * 0.85, y: 0}), q = fxWorld(g);
        fx.debris(droolTex, q.x, q.y + F.r * 0.04, (Math.random() - 0.5) * 40, 60, {size: (0.35 + F.r / 400) * Math.min(zf, 1.6), vr: 0, life: 0.7, g: 1300, rot: 0}); }
      if (F.lv && w > 0.3 && F.lv.y >= 0 && Math.random() < dt * 9 * w) { F.lv.vy = -140 - 160 * w; F.lv.vr += (Math.random() - 0.5) * 3; }   // la tapa castañetea de ganas
    }
  }
  const F_IDX = F => flowers.indexOf(F);
  // EL ESCENARIO SIENTE EL APUNTADO (AB2): si la parábola del tiro entra a un ARO MÁGICO, el aro gira más rápido, brilla y
  // "aspira" sus chispitas (y su pareja brilla también: se lee por dónde va a salir); si topa primero con un REBOTADOR
  // (hongo/gelatina/colchón), éste se agacha como resorte listo, tiembla de ganas y suelta un "bwip". Se calma al dejar de apuntarle.
  let stgT = 0, stgOn = null, stgN = 0, stgMiss = 0; const stgLog = [];
  function stageAimPath() {   // (el viento también desvía esta parábola)
    if (!(state === 'ready' && sling.aiming && onSling && !onSling.hop && sling.power > 0.35) || !(portals.length || bumpers.length || ropes.some(r => !r.cut) || movers.some(m => m.spin && m.R) || movers.some(isLift) || wind.winds.length)) return null;
    const k = V_MAX / MAX_PULL, G = GRAVITY * 1e6, h = 1 / 60;
    let x = sling.pouch.x, y = sling.pouch.y, vx = -sling.pull.x * k, vy = -sling.pull.y * k;
    const occ = Composite.allBodies(engine.world).filter(b => !b.isSensor && !b.trapF && b.label !== 'cat' && b.label !== 'ground'), lz = liftZones(CAT_R * 0.4);
    for (let i = 0; i < 300; i++) { vy += G * h; x += vx * h; y += vy * h;
      if (y > GROUND - CAT_R * 0.6 || x > BOUNDS.x1 || y > BOUNDS.y1) return null;
      for (const W of wind.winds) if (!W.frz && x > SLING.x + 150 && wind.local(W, x, y, 0)) return W;   // una corriente de aire
      for (const z of lz) if (x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1) return z.m;   // plataforma que se mueve (o su carga)
      for (const P of portals) { if (P.frz) continue; const dx = x - P.x, dy = y - P.y, ca = Math.cos(P.a), sa = Math.sin(P.a), u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
        if ((u / (P.rx * 0.8 + CAT_R * 0.3)) ** 2 + (v / (P.r * 0.85)) ** 2 <= 1) return P; }
      for (const r of ropes) if (r.bal && !r.cut && balDist(r, x, y) < BAL_R * 0.9 + CAT_R * 0.5) return r;   // un globo de helio
      for (const m of movers) if (m.spin && m.R && !m.frz && (x - m.x0) ** 2 + (y - m.y0) ** 2 < (m.R + CAT_R * 0.3) ** 2) return m;   // el disco que barren las aspas
      for (const r of ropes) if (!r.bal && !r.cut) { const s = segDist(r, x, y); if (s.dist < CAT_R * 0.55 && s.u > 0.04 && s.u < 0.95) { r.aimU = s.u; return r; } }   // una cuerda de colgar
      if (x > SLING.x + 200) { const hit = Query.point(occ, {x, y}); if (hit.length) return hit[0].bumper && !hit[0].bumper.frz ? hit[0].bumper : null; } }
    return null;
  }
  // en vuelo: el rebotador al que el gato va derechito (recta corta en la dirección de la velocidad) se agacha listo
  function stageFlyTarget() {
    if (!(bumpers.length || ropes.length || movers.some(m => m.spin && m.R || isLift(m))) || !flying || flying.exploded || flying.fade || flying.gulp || flying.loop) return null;
    const p = flying.body.position, v = flying.body.velocity, sp = Math.hypot(v.x, v.y); if (sp < 1) return null;
    const ux = v.x / sp, uy = v.y / sp, R = CAT_R * 0.6, lz = liftZones(R);
    for (let d = 0; d < 700; d += 25) { const x = p.x + ux * d, y = p.y + uy * d;
      for (const z of lz) if (x > z.x0 && x < z.x1 && y > z.y0 && y < z.y1) return z.m;
      for (const b of bumpers) { const B = b.body.bounds; if (!b.frz && time - (b.hitT ?? -9) > 0.6 && x > B.min.x - R && x < B.max.x + R && y > B.min.y - R && y < B.max.y + R) return b; }
      for (const r of ropes) if (r.bal && !r.cut && balDist(r, x, y) < BAL_R + R) return r;
      for (const m of movers) if (m.spin && m.R && !m.frz && (x - m.x0) ** 2 + (y - m.y0) ** 2 < (m.R + R) ** 2) return m;
      for (const r of ropes) if (!r.bal && !r.cut) { const s = segDist(r, x, y); if (s.dist < R && s.u > 0.04 && s.u < 0.95) { r.aimU = s.u; return r; } } }
    return null;
  }
  function stageAim(dt) {
    stgT -= dt; if (stgT <= 0) { stgT = 0.06; const t = state === 'ready' ? stageAimPath() : stageFlyTarget();
      if (!(!t && stgOn && (sling.aiming || flying) && (stgMiss += 0.06) < 0.25)) { stgMiss = 0;
        if (t !== stgOn) { stgOn = t; if (t) { stgN++; const isP = portals.includes(t); stgLog.push(t.gusts ? ['viento', wind.winds.indexOf(t)] : t.bal ? ['globo', ropes.indexOf(t)] : ropes.includes(t) ? ['cuerda', ropes.indexOf(t)] : t.spin ? ['aspas', movers.indexOf(t)] : isLift(t) ? ['plataforma', movers.indexOf(t)] : [isP ? 'aro' : 'rebota', isP ? t.i : bumpers.indexOf(t)]);
          if (t.gusts) { if (t.aimK < 0.2) SFX.gust(0.45); }
          else if (t.bal) { if ((t.bal.aimK || 0) < 0.2) balFear(t); }
          else if (ropes.includes(t)) { if ((t.aimK || 0) < 0.2) ropeFear(t); }
          else if (t.spin) { if ((t.aimK || 0) < 0.2) { SFX.spinRev(t.kind); t.revT = 0; } }
          else if (isLift(t)) { if ((t.aimK || 0) < 0.2) liftFear(t); }
          else if ((t.aimK || 0) < 0.2) { if (isP) SFX.portLock(); else { SFX.bumpReady(!!t.bed); t.aimHop = 0; } } } } } }
    // GLOBOS DE HELIO que sienten el apuntado: el globo apuntado se encoge de miedo, tiembla, se hace a un lado (lejos de la
    // resortera) y suda; los demás globos del mismo racimo tiemblan tantito. El ratón que cuelga de ellos ruega y suda.
    for (const r of ropes) { const Q = r.bal; if (!Q) continue;
      const tg = r.cut ? 0 : r === stgOn ? 1 : stgOn && stgOn.bal && stgOn.d === r.d ? 0.55 : 0;
      Q.aimK = Math.max(0, Math.min(1, (Q.aimK || 0) + (tg > (Q.aimK || 0) ? dt * 5 : -dt * 2.5)));
      if (tg && Q.aimK > tg) Q.aimK = tg;
      if (Q.aimK > 0.45 && Math.random() < dt * 2 * Q.aimK) {   // gotitas de sudor de hule que brincan del globo
        const C = balPos(r), sd = Math.random() < 0.5 ? -1 : 1, zf = Math.max(1, 34 / (cam.zoom * CAT_R));
        fx.debris(sweatTex, C.x + sd * BAL_R * 0.7, C.y - BAL_R * 0.35, sd * (60 + Math.random() * 50), -200 - Math.random() * 60, {size: 0.34 * Math.min(zf, 1.8), vr: sd * 2.5, life: 0.6, g: 1200, rot: sd * 0.4}); }
      const o = r.d; if (r === stgOn && o.mat === 'mouse' && !o.dead && !o.zz && Q.aimK > 0.5) { o.hurt = Math.max(o.hurt || 0, 0.25); if (Math.random() < dt * 1.8) aimSweat(o); } }
    spinAim(dt); ropeAim(dt); liftAim(dt);
    for (const P of portals) { const on = P === stgOn || portals[P.i ^ 1] === stgOn;   // la pareja del aro apuntado también responde (más leve)
      P.aimK = Math.max(0, Math.min(1, (P.aimK || 0) + (P === stgOn ? dt * 4 : on ? (P.aimK > 0.55 ? -dt * 2 : dt * 3) : -dt * 2.5))); }
    for (const b of bumpers) { b.aimK = Math.max(0, Math.min(1, (b.aimK || 0) + (b === stgOn ? dt * 5 : -dt * 3))); if (b.aimHop != null) b.aimHop += dt;
      if (b.aimK > 0.4 && Math.random() < dt * 7 * b.aimK) {   // de ganas suelta esporas (hongo) / polvo (colchón) / brillitos (gelatina) por arriba
        const zf = Math.max(1, 34 / (cam.zoom * CAT_R)), B = b.body.bounds, w = B.max.x - B.min.x, x = B.min.x + w * (0.2 + Math.random() * 0.6), y = B.min.y + 6;
        if (b.bed) fx.burst('smoke', x, y, 1, 50, {up: 60 * zf, g: -40, drag: 2.5, life: 0.8, size: 0.3 * zf, grow: 1.5, tint: 0xD8CDB0});
        else fx.burst('star', x, y, 1, 70, {dir: -Math.PI / 2, spread: 1.2, up: 90 * zf, g: 120, drag: 1.8, life: 0.7, size: 0.32 * zf}); } }
    if (stgOn && portals.includes(stgOn) && stgOn.aimK > 0.5) SFX.portHum(0.5 * stgOn.aimK);
    const zf = Math.max(1, 34 / (cam.zoom * CAT_R));   // vista alejada: chispas más grandes
    for (const P of portals) { const K = P.aimK || 0; if (K < 0.3 || Math.random() > dt * (P === stgOn ? 26 : 8) * K) continue;
      // chispitas: el aro apuntado las ASPIRA desde la orilla hacia el centro; su pareja las escupe por su cara de salida
      const q = Math.random() * Math.PI * 2, ca = Math.cos(P.a), sa = Math.sin(P.a), lx = Math.cos(q) * P.rx * 1.6, ly = Math.sin(q) * P.r * 1.3;
      const wx = P.x + lx * ca - ly * sa, wy = P.y + lx * sa + ly * ca;
      if (P === stgOn) fx.burst('star', wx, wy, 1, Math.hypot(lx, ly) * 2.2, {dir: Math.atan2(P.y - wy, P.x - wx), spread: 0.05, up: 0, drag: 0.5, g: 0, life: 0.42, size: 0.45 * zf});
      else fx.burst('star', P.x + ca * P.rx * 0.4, P.y + sa * P.rx * 0.4, 1, 260 * Math.min(zf, 2), {dir: P.a, spread: 0.9, up: 0, drag: 2, g: 0, life: 0.5, size: 0.4 * zf}); }
  }
  // ASPAS QUE SIENTEN EL APUNTADO (ventilador de Cocina, molino del Jardín, hélice de La Guarida): al fijarles la mira "suben de
  // vueltas" — el motor chilla (SFX.spinRev), se encima un desenfoque de giro que corre más rápido que las aspas, la cabeza
  // traquetea sobre su poste, el foquito parpadea y escupen aire (rayitas) / humo y chispas (hélice). Solo visual: la física no cambia.
  function spinAim(dt) {
    const zf = Math.max(1, 34 / (cam.zoom * CAT_R));
    for (const m of movers) { if (!m.spin || !m.R || m.frz) continue;
      const K = m.aimK = Math.max(0, Math.min(1, (m.aimK || 0) + (m === stgOn ? dt * 4 : -dt * 1.6))); if (m.revT != null) m.revT += dt;
      const dir = Math.sign(m.spin) || 1, kick = m.revT != null && m.revT < 0.35 ? Math.sin(m.revT / 0.35 * Math.PI) : 0;   // arrancón al fijar
      m.blur.visible = K > 0.01; m.blur.alpha = K * (0.5 + 0.12 * Math.sin(time * 23)); m.blur.rotation += dir * dt * (6 + 10 * K);
      const jx = Math.sin(time * 63) * (1.6 * K + 4 * kick), jy = Math.cos(time * 51) * (1.2 * K + 3 * kick);
      m.sp.position.x += jx; m.sp.position.y += jy; if (m.gr) m.gr.position.set(m.x0 + jx * 0.7, m.y0 + jy * 0.7);
      if (m.lamp) m.lamp.alpha = K > 0.05 ? K * (Math.floor(time * (6 + 6 * K)) % 2 ? 1 : 0.25) : 0;
      if (K < 0.3 || Math.random() > dt * 14 * K * (fx.k ?? 1)) continue;
      const q = Math.random() * Math.PI * 2;
      if (m.kind === 'prop') {   // hélice de fierro: el motor echa humo negro y chispas
        const mx = m.x0 + 16, my = m.y0 + 48;
        if (Math.random() < 0.3) fx.burst('smoke', mx + 30, my, 1, 120 * Math.min(zf, 2), {dir: 0.2, spread: 0.6, up: 20, g: -30, drag: 2, life: 0.6, size: 0.22 * zf, grow: 1.4, tint: 0x7A7068});
        else fx.burst('star', mx, my, 1, 220, {dir: -Math.PI / 2 + (Math.random() - 0.5) * 2, spread: 0.4, up: 60, g: 900, drag: 1, life: 0.45, size: 0.22 * zf, tint: 0xFFB040}); }
      // rayitas de aire que salen de la orilla del disco hacia afuera (ventilador: hacia todos lados; molino: con el viento)
      const a = m.kind === 'mill' ? (Math.random() - 0.5) * 1.6 : q, r0 = m.R * (0.75 + Math.random() * 0.3);
      const x = m.x0 + Math.cos(a) * r0, y = m.y0 + Math.sin(a) * r0, v = (240 + Math.random() * 160) * Math.min(zf, 2);
      fx.debris(windTex, x, y, Math.cos(a) * v, Math.sin(a) * v, {size: (0.7 + Math.random() * 0.5) * Math.min(zf, 2), vr: 0, rot: a, life: 0.35, g: 0, drag: 1.5});
      const p = fx.parts[fx.parts.length - 1]; if (p) { p.s.alpha = 0.85; p.s.tint = m.kind === 'prop' ? 0xC8C0B4 : 0xFFFFFF; }
    }
  }
  // CUERDAS QUE CRUJEN AL APUNTARLES (AB2: lo que se puede romper "avisa"): si la parábola (o el gato en vuelo) va a cruzar la
  // cuerda de un bloque colgado, la cuerda se tensa y vibra como cuerda de guitarra, se deshilacha justo donde pasaría el tiro
  // (pelitos que se paran + fibras que caen), el gancho rechina y suelta polvito; el cable de la lámpara chisporrotea y el foco
  // parpadea. Los ratones montados ruegan; los de abajo voltean hacia arriba. Solo visual: la física no cambia.
  let ropeFearN = 0; const ropeFearLog = [];
  function ropeFear(r) {
    ropeFearN++; r.revT = 0; const lamp = r.d.skin === 'lamp'; SFX.ropeCreak(lamp); if (lamp && r.d.lamp) r.d.lamp.fl = 0.25;
    const B = ropeEnd(r), bp = r.d.body.position, u = r.aimU ?? 0.5, x = r.A.x + (B.x - r.A.x) * u, y = r.A.y + (B.y - r.A.y) * u;
    const on = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz && !o.ride && (o === r.d || (o.body.position.y < bp.y && Math.abs(o.body.position.x - bp.x) < r.d.w / 2 + 20 && bp.y - o.body.position.y < 200)));
    const nb = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz && !o.ride && o !== r.d && o.body.position.y > bp.y + 20 && Math.abs(o.body.position.x - bp.x) < Math.max(200, r.d.w * 0.7));
    for (const o of on) { o.shock = {x, y, t: -0.05, fl: 0, look: 1.3, side: 1}; o.hurt = Math.max(o.hurt || 0, 0.4); aimSweat(o); }
    for (const o of nb) o.shock = {x: bp.x, y: bp.y, t: -0.08 - Math.random() * 0.1, fl: 0, look: 1.1, side: 1};
    ropeFearLog.push(on.length ? 'ruega' : nb.length ? 'aguas' : lamp ? 'cable' : 'cuerda');
    const who = on[0] || nb[0]; if (who && time - (sayT.rope ?? -9) > 2.2) { sayT.rope = time;
      say(who, on[0] ? ['¡LA CUERDA\nNO!', '¡AGUANTA,\nMECATE!', '¡NO LA\nCORTES!', '¡SE VA A\nROMPER!'][ropeFearN % 4] : ['¡AGUAS\nARRIBA!', '¡NOS VA A\nCAER!', '¡QUÍTENSE!'][ropeFearN % 3], 1.1, 0.72); SFX.squeak(); }
  }
  function ropeAim(dt) {
    const zf = Math.max(1, 34 / (cam.zoom * CAT_R));
    for (const r of ropes) { if (r.bal) continue;
      const K = r.aimK = r.cut ? 0 : Math.max(0, Math.min(1, (r.aimK || 0) + (r === stgOn ? dt * 5 : -dt * 2.2))); if (r.revT != null) r.revT += dt;
      if (r === stgOn) r.fu = r.fu == null ? r.aimU ?? 0.5 : r.fu + ((r.aimU ?? 0.5) - r.fu) * Math.min(1, dt * 8);   // punto de deshilache (suavizado)
      if (K < 0.3 || Math.random() > dt * 9 * K * (fx.k ?? 1)) continue;
      const B = ropeEnd(r), u = r.fu ?? 0.5, x = r.A.x + (B.x - r.A.x) * u, y = r.A.y + (B.y - r.A.y) * u, lamp = r.d.skin === 'lamp';
      if (lamp) { fx.burst('star', r.A.x + (Math.random() - 0.5) * 30, r.A.y, 1, 200, {up: 40, g: 900, drag: 1, life: 0.4, size: 0.2 * zf, tint: 0xFFC860});
        if (r.d.lamp && !r.d.lamp.off && r.d.lamp.fl <= 0 && Math.random() < 0.25) { r.d.lamp.fl = 0.06 + Math.random() * 0.1; SFX.buzz(0.3); } continue; }
      if (Math.random() < 0.6) fx.burst('box', x + (Math.random() - 0.5) * 8, y, 1, 70, {up: 20, g: 600, drag: 1.5, life: 0.7, size: 0.13 * Math.min(zf, 2), tint: 0xC89A5E});   // fibras que caen
      else fx.burst('smoke', r.A.x + (Math.random() - 0.5) * 24, r.A.y - 8, 1, 30, {up: 10, g: 60, drag: 2, life: 0.7, size: 0.16 * zf, grow: 1.4, tint: 0xD8CDB0});   // polvito del gancho
      if (Math.random() < 0.12) SFX.ropeCreak(false, 0.35);
    }
  }
  // PLATAFORMAS QUE SE MUEVEN Y SIENTEN EL APUNTADO (AB2: lo que va a recibir el golpe "avisa"): si la parábola (o el gato en vuelo)
  // va hacia una canastilla de la NORIA, un ELEVADOR, un MONTACARGAS o un carrito de riel (o hacia lo que lleva encima), la
  // plataforma tiembla, la canastilla se columpia nerviosa desde su perno, el perno/las ruedas/la polea echan chispas y rechinan,
  // la noria prende sus foquitos en ALARMA (todos parpadean juntos) y los ratones que van arriba se agarran, sudan y ruegan
  // (¡BÁJENME!); los de abajo voltean hacia arriba. Solo visual: la física y el recorrido NO cambian.
  // BALANCÍN MOTORIZADO (m.rot) también: la tabla tiembla y se ladea de más a sacudidas, el engrane del motor se acelera a
  // jalones, la madera cruje y suelta aserrín (Cocina/Jardín) o el motor de La Guarida echa chispas y humo; los montados ruegan.
  const isLift = m => !m.spin && !m.fall && !!(m.rot || m.whl || m.dx || m.dy);
  function liftRiders(m) {   // ratones despiertos que van encima de la plataforma (o encima de su carga)
    const B = m.body.bounds;
    if (m.rot) { const P = m.body.position, c = Math.cos(m.body.angle), s = Math.sin(m.body.angle);   // en el marco de la tabla ladeada
      return dyn.filter(o => { if (o.mat !== 'mouse' || o.dead || o.zz || o.ride || o.enter) return false; const dx = o.body.position.x - P.x, dy = o.body.position.y - P.y, u = dx * c + dy * s, v = -dx * s + dy * c;
        return Math.abs(u) < m.w / 2 + 14 && v < 0 && v > -330; }); }
    return dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz && !o.ride && !o.enter && o.body.position.x > B.min.x - 14 && o.body.position.x < B.max.x + 14 && o.body.position.y < B.min.y && B.min.y - o.body.position.y < 330);
  }
  function liftZones(pad) {   // caja de cada plataforma + su carga (lo que está apilado encima, hasta 330 u)
    const out = [];
    for (const m of movers) { if (!isLift(m) || m.frz) continue; const B = m.body.bounds; let top = B.min.y;
      for (const d of dyn) { if (d.dead) continue; const q = d.body; if (q.position.x > B.min.x - 6 && q.position.x < B.max.x + 6 && q.position.y < B.min.y && B.min.y - q.bounds.min.y < 330) top = Math.min(top, q.bounds.min.y); }
      out.push({m, x0: B.min.x - pad, x1: B.max.x + pad, y0: top - pad, y1: B.max.y + pad}); }
    return out;
  }
  let liftFearN = 0; const liftFearLog = [];
  const liftKind = m => m.whl ? 'wheel' : m.hoist ? 'hoist' : m.rot ? (m.wood ? 'tilt' : 'tiltM') : 'lift';
  function liftFear(m) {
    liftFearN++; m.revT = 0; const kind = liftKind(m); SFX.liftSqueal(kind);
    const on = liftRiders(m), B = m.body.bounds, bp = m.body.position;
    const nb = m.whl ? [] : dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz && !o.ride && !o.enter && o.body.position.y > B.max.y + 10 && Math.abs(o.body.position.x - bp.x) < Math.max(160, (B.max.x - B.min.x) * 0.7));
    for (const o of on) { o.hurt = Math.max(o.hurt || 0, 0.4); aimSweat(o); }
    for (const o of nb) o.shock = {x: bp.x, y: bp.y, t: -0.08 - Math.random() * 0.1, fl: 0, look: 1.1, side: 1};
    liftFearLog.push([kind, on.length ? 'ruega' : nb.length ? 'aguas' : 'sola']);
    const who = on[0] || nb[0]; if (who && time - (sayT.lift ?? -9) > 2.2) { sayT.lift = time;
      say(who, on[0] ? (m.whl ? ['¡BÁJENME\nDE AQUÍ!', '¡PAREN LA\nRUEDA!', '¡ME\nMAREO!', '¡YA NO ME\nVUELVO A SUBIR!'] : m.rot ? ['¡NO ME\nLADEES!', '¡ME\nRESBALO!', '¡DERECHO,\nDERECHO!', '¡QUE SE\nVOLTEA!'] : ['¡SÁQUENME\nDE AQUÍ!', '¡PISO\nEQUIVOCADO!', '¡BAJA,\nBAJA!', '¡SE\nATORÓ!'])[liftFearN % 4]
        : ['¡AGUAS\nARRIBA!', '¡NOS VA A\nCAER!', '¡QUÍTENSE!'][liftFearN % 3], 1.1, 0.72); SFX.squeak(); }
  }
  function liftAim(dt) {
    const zf = Math.max(1, 34 / (cam.zoom * CAT_R));
    for (const m of movers) { if (!isLift(m) && !m.aimK) continue;
      const K = m.aimK = isLift(m) ? Math.max(0, Math.min(1, (m.aimK || 0) + (m === stgOn && !m.frz ? dt * 4.5 : -dt * 2))) : 0; if (m.revT != null) m.revT += dt;
      const kick = m.revT != null && m.revT < 0.4 ? Math.sin(m.revT / 0.4 * Math.PI) : 0;
      if (m.grp && m.wc) {   // foquitos de la noria en ALARMA: si cualquiera de sus canastillas está apuntada, parpadean todos juntos y rápido
        const W = Math.max(...m.grp.map(c => c.aimK || 0)); if (W > 0.15 && !m.frz) { const on = Math.floor(time * 9) % 2; m.lights.forEach((l, j) => l.alpha = on ? 1 : 0.15 + 0.4 * (1 - W)); }
        m.wc.position.x = m.whl.CX + Math.sin(time * 47) * 1.5 * W; }
      if (K < 0.01) continue;
      const P = {x: m.sp.position.x, y: m.sp.position.y};   // noria: aquí está el perno (pivote); los demás: el centro
      m.sp.position.x += Math.sin(time * 61) * (1.5 * K + 4 * kick); m.sp.position.y += Math.cos(time * 53) * (1 * K + 3 * kick);
      if (m.whl) m.sp.rotation += (0.07 * K + 0.12 * kick) * Math.sin(time * 8.5 + m.whl.ph);   // se columpia nerviosa
      for (const w of m.wheels) w.rotation += Math.sin(time * 70) * 0.25 * K;   // las ruedas "patinan" en el riel
      if (m.hoist) m.hoist.pul.rotation += Math.sin(time * 50) * 0.06 * K;
      if (m.rot) {   // balancín: la tabla se ladea de más a sacudidas (cabeceo nervioso) y el engrane del motor se acelera a jalones
        m.sp.rotation += (0.035 * K + 0.07 * kick) * Math.sin(time * 13 + Math.sin(time * 5.3) * 2);
        m.gearX = (m.gearX || 0) + dt * (2 + 9 * K + 14 * kick); m.gear.rotation += dt * (2 + 9 * K); m.gear.position.x = m.x0 + Math.sin(time * 57) * 1.4 * K; }
      if (K > 0.35) for (const o of liftRiders(m)) { o.hurt = Math.max(o.hurt || 0, 0.18); if (Math.random() < dt * 0.9) aimSweat(o); }
      if (K < 0.3 || Math.random() > dt * 10 * K * (fx.k ?? 1)) continue;
      // chispas: del perno (noria), de las ruedas (elevador/carrito) o de la polea (montacargas)
      let sx = P.x, sy = P.y;
      if (m.rot) {   // balancín: aserrín y crujidos del eje de madera / chispas y humo del motor de fierro (La Guarida)
        const e = (Math.random() < 0.5 ? -1 : 1) * m.w * (0.2 + Math.random() * 0.25), c = Math.cos(m.body.angle), s = Math.sin(m.body.angle);
        if (m.wood) { if (Math.random() < 0.55) fx.burst('box', P.x + (Math.random() - 0.5) * 20, P.y + 10, 1, 90, {up: 30, g: 700, drag: 1.4, life: 0.7, size: 0.14 * Math.min(zf, 2), tint: 0xD8B07A});
          else fx.burst('smoke', P.x + e * c, P.y + e * s + m.h * 0.5, 1, 30, {up: 8, g: 60, drag: 2, life: 0.6, size: 0.15 * zf, grow: 1.4, tint: 0xD8C8A8}); }
        else if (Math.random() < 0.7) fx.burst('star', P.x, P.y, 1, 230, {dir: -Math.PI / 2 + (Math.random() - 0.5) * 2.2, spread: 0.4, up: 60, g: 900, drag: 1, life: 0.5, size: 0.3 * zf, tint: 0xFFB040});
        else fx.burst('smoke', m.x0 + 30, m.y0 + 57, 1, 90 * Math.min(zf, 2), {dir: 0.3, spread: 0.6, up: 20, g: -30, drag: 2, life: 0.6, size: 0.2 * zf, grow: 1.4, tint: 0x7A7068});
        if (Math.random() < 0.1) SFX.liftSqueal(liftKind(m), 0.35); continue; }
      if (m.hoist) { sx = m.hoist.ix; sy = m.hoist.PY; }
      else if (!m.whl && m.wheels.length) { const q = fxWorld(m.wheels[Math.random() * m.wheels.length | 0].toGlobal({x: 0, y: 0})); sx = q.x; sy = q.y; }
      if (Math.random() < 0.75) fx.burst('star', sx + (Math.random() - 0.5) * 16, sy, 1, 230, {dir: -Math.PI / 2 + (Math.random() - 0.5) * 2.2, spread: 0.4, up: 60, g: 900, drag: 1, life: 0.5, size: 0.3 * zf, tint: 0xFFB040});
      else fx.burst('smoke', sx, sy - 6, 1, 30, {up: 12, g: 50, drag: 2, life: 0.6, size: 0.15 * zf, grow: 1.4, tint: 0xB8AEA2});   // polvito de óxido
      if (Math.random() < 0.1) SFX.liftSqueal(liftKind(m), 0.35);
    }
  }
  // MIRADA QUE SIGUE LA PARÁBOLA (AB2: los cerdos le siguen la jugada al tirador): mientras apuntas, cada ratón despierto
  // cercano al arco clava las pupilas en el punto del arco que le queda más cerca → al mover la mira, los ojos "corren" por la parábola.
  let gazeT = 0, gazeN = 0;
  function aimGaze(dt) {
    gazeT -= dt; if (gazeT > 0) return; gazeT = 0.06;
    for (const d of dyn) d.aimLook = null;
    if (!(state === 'ready' && sling.aiming && onSling && !onSling.hop && sling.power > 0.25)) return;
    const k = V_MAX / MAX_PULL, G = GRAVITY * 1e6, h = 1 / 60, pts = [];
    let x = sling.pouch.x, y = sling.pouch.y, vx = -sling.pull.x * k, vy = -sling.pull.y * k;
    const occ = Composite.allBodies(engine.world).filter(b => !b.isSensor && !b.trapF && b.label !== 'cat' && b.label !== 'mouse' && b.label !== 'ground');
    for (let i = 0; i < 300; i++) { vy += G * h; x += vx * h; y += vy * h;
      if (y > GROUND || x > BOUNDS.x1 || y > BOUNDS.y1) break;
      pts.push(x, y); if (i % 3 === 0 && x > SLING.x + 200 && Query.point(occ, {x, y}).length) break; }
    for (const d of dyn) { if (d.mat !== 'mouse' || d.dead || d.zz || d.enter) continue; const p = d.body.position; let best = 1e9, bx = 0, by = 0;
      for (let j = 0; j < pts.length; j += 2) { const q = (pts[j] - p.x) ** 2 + (pts[j + 1] - p.y) ** 2; if (q < best) { best = q; bx = pts[j]; by = pts[j + 1]; } }
      d.aimDist = Math.round(Math.sqrt(best));
      if (best < 520 * 520) { d.aimLook = {x: bx, y: by}; gazeN++; }
      // el arco le pasa justo encima: "¿¡YO!?" — susto sostenido y, si le mantienes la mira ~0.4 s, lo dice (con tope de frecuencia)
      const hit = best < (d.w * 0.5 + CAT_R * 0.7) ** 2 && sling.power > 0.45; d.tgtT = hit ? (d.tgtT || 0) + 0.06 : 0;
      if (hit) d.hurt = Math.max(d.hurt || 0, 0.15);
      if (d.tgtT > 0.4 && time - (d.meT ?? -9) > 5 && time - (sayT.me ?? -9) > 2.5 && Math.max(sayT.lift ?? -9, sayT.rope ?? -9, sayT.bal ?? -9) < time - 3) {   // si ya rogó por su plataforma/cuerda/globo, no se encima un ¿YO? d.meT = sayT.me = time; meN++;
        say(d, ['¡¿YO?!', '¡¿A MÍ?!', '¡¿POR QUÉ\nYO?!'][meN % 3], 0.9, 0.75); SFX.squeak(); aimSweat(d); } }
  }
  let meN = 0;
  let balFearN = 0; const balFearLog = [];
  function balFear(r) {   // al fijarle la mira: rechinido de hule asustado; el ratón colgado ruega por su globo
    balFearN++; SFX.rubberEek(); r.bal.wob = Math.max(r.bal.wob, 0.35);
    const o = r.d; if (o.mat !== 'mouse' || o.dead || o.zz) { balFearLog.push('globo'); return; }
    o.hurt = 0.5; aimSweat(o); balFearLog.push('ruega');
    if (time - (sayT.bal ?? -9) > 2.2) { sayT.bal = time;
      say(o, ['¡MI GLOBO\nNO!', '¡NO LO\nREVIENTES!', '¡NO SÉ\nVOLAR!', '¡PIEDAD,\nGATITO!'][balFearN % 4], 1.2, 0.74); SFX.squeak(); }
  }
  // DECEPCIÓN (AB2: lo que "quería" al pájaro se desinfla cuando pasa de largo): párpados caídos tristes, la lengua cuelga floja
  // y se mete despacito, se encoge tantito, suspira (bocanada) y "aaay…". Dura SAD_DUR s; la cancela el hambre nueva o tragar.
  const SAD_DUR = 1.9, sadEnv = t => Math.min(1, t / 0.15) * (t < 1.4 ? 1 : Math.max(0, 1 - (t - 1.4) / (SAD_DUR - 1.4)));
  let sadN = 0; const sadLog = [];
  function trapSad(F) {
    if (!F.sadG) return; F.sadT = 0; F.sighed = 0; sadN++; sadLog.push(F_IDX(F)); F.lick = 0;
    SFX.aww(F.kind === 'boiler' ? 0.75 : F.kind === 'kettle' ? 0.9 : 1.1);
  }
  // párpados de decepción: mitad de arriba del ojo tapada, con la orilla inclinada hacia afuera (cara de "ay, no")
  function addSadLids(F) {
    const e = F.eg, r = F.r, g = new Graphics(); if (!e) return;
    e.xs.forEach((ex, k) => { const cx = ex * r, cy = e.y, rx = e.rx * r, ry = e.ry * r, out = k === 0 ? -1 : 1;
      const cut = x => cy - ry * 0.12 + ((x - cx) * out) / rx * ry * 0.3;   // más bajo hacia la orilla de afuera
      const pts = []; for (let i = 0; i < 40; i++) { const q = i / 40 * Math.PI * 2, x = cx + Math.cos(q) * rx; pts.push(x, Math.min(cy + Math.sin(q) * ry, cut(x))); }
      g.poly(pts).fill(e.col);
      g.moveTo(cx - rx * 0.92, cut(cx - rx * 0.92)).lineTo(cx + rx * 0.92, cut(cx + rx * 0.92)).stroke({color: 0x1B1D2A, width: 4, cap: 'round'}); });
    g.visible = false; F.bell.addChildAt(g, F.bell.getChildIndex(F.lids)); F.sadG = g;
  }
  function fxWorld(g) { return {x: cam.x + (g.x - app.screen.width / 2) / cam.zoom, y: cam.y + (g.y - app.screen.height / 2) / cam.zoom}; }
  // lengua de la tragona: rosa con raya al centro; sale de la garganta (flor) o de debajo de la tapa (tetera/caldera)
  function addTongue(F) {
    const r = F.r, t = new Graphics(), L = r * (F.kind === 'boiler' ? 0.42 : F.lv ? 0.62 : 0.78), W = r * 0.24; F.tL = L;
    t.moveTo(0, -W * 0.55).bezierCurveTo(L * 0.5, -W * 0.7, L * 0.95, -W * 0.75, L, 0).bezierCurveTo(L * 0.95, W * 0.75, L * 0.5, W * 0.7, 0, W * 0.55).closePath().fill(0xE8324E).stroke({color: 0x3A0614, width: 5});
    t.moveTo(L * 0.15, 0).lineTo(L * 0.7, 0).stroke({color: 0x9A1830, width: 3.5, cap: 'round'});
    t.ellipse(L * 0.55, -W * 0.25, L * 0.12, W * 0.12).fill({color: 0xFFFFFF, alpha: 0.45});
    t.visible = false;
    if (F.kind === 'boiler') { t.position.set(-r * 0.14, -r * 0.56); F.tBase = 1.45; F.bell.addChild(t); }   // la caldera: por la rejilla-boca, colgando
    else if (F.lv) { t.position.set(F.lidX + r * 0.15, F.lidY + r * 0.02); F.tBase = -0.5; F.bell.addChildAt(t, F.bell.getChildIndex(F.lid)); }
    else { t.position.set(r * 0.6, r * 0.12); F.tBase = 0.35; F.bell.addChild(t); }
    F.tongue = t; addSadLids(F);
  }
  function aimSweat(d) {   // gotita de sudor que resbala por un lado de la frente
    const p = d.body.position, sd = Math.random() < 0.5 ? -1 : 1;
    fx.debris(sweatTex, p.x + sd * d.w * 0.34, p.y - d.h * 0.34, sd * (40 + Math.random() * 40), -150 - Math.random() * 60, {size: 0.42 * d.w / 100 + 0.2, vr: sd * 2, life: 0.6, g: 1100, rot: sd * 0.3});
  }
  function say(d, text, dur, sc = 1) {
    if (d.zz) return;   // dormido: no habla (despierta primero)
    const c = new Container(), t = new Text({text, style: {fontFamily: 'Luckiest Guy', fontSize: 64, fill: '#2B2F45', align: 'center', lineHeight: 64}}); t.anchor.set(0.5, 0.42);
    const w = t.width + 80, h = t.height + 56, g = new Graphics(), tl = new Graphics();
    drawTail(tl, w, h, 0);
    g.roundRect(-w / 2, -h / 2, w, h, 46).fill(0xFFFFFF).stroke({color: 0x1F2240, width: 9});
    const pt = new Graphics(); pt.rect(-4, h / 2 - 12, 42, 14).fill(0xFFFFFF);   // parche que abre el contorno donde entra la cola (se mueve con la base)
    // AB2: un ratón dice una cosa a la vez → el globo que traía se encoge rápido y el nuevo sale encima (antes quedaban encimados)
    for (const o of bubbles) if (o.d === d && !o.gone) { o.gone = 1; o.dur = Math.min(o.dur, o.t); o.fo = 0.12; }
    c.addChild(tl, g, pt, t); c.scale.set(0); (dark.on ? dark.top : front).addChild(c); bubbles.push({c, g, tl, pt, d, t: 0, dur, h, w, sc, side: 1, oy: 0, ext: 0, dx: 0, tx: 0});
  }
  // sombra + cola del globo (en su propio Graphics, detrás del cuerpo). ext = cuánto se alarga la cola hacia abajo
  // cuando el globo subió para no encimarse: así sigue apuntando al ratón y no al globo de abajo.
  // tx = cuánto se corre la PUNTA en x (local) cuando el globo se recorrió para no salirse de la pantalla: sigue apuntando al ratón
  function drawTail(tl, w, h, ext, tx = 0) {
    tl.clear(); tl.roundRect(-w / 2 + 6, -h / 2 + 10, w, h, 46).fill({color: 0x1F2240, alpha: 0.35});
    const tip = h / 2 + 62 + ext, k = Math.min(1, ext / 260);
    // la base acompaña a la punta (sin salirse del globo) para que la cola no quede acostada
    const bs = Math.max(-w / 2 + 50 - (-10 + 14 * k), Math.min(w / 2 - 50 - (44 - 10 * k), tx * 0.8));
    // cola larga: base un poco más angosta y punta más vertical (si no, se ve como cuchillo de lado)
    tl.poly([-10 + 14 * k + bs, h / 2 - 6, 44 - 10 * k + bs, h / 2 - 6, -60 + 34 * k + tx, tip]).fill(0xFFFFFF).stroke({color: 0x1F2240, width: 9, join: 'round'});
    return bs;
  }
  function flipBub(b) { b.side = -1; b.g.scale.x = -1; b.tl.scale.x = -1; b.pt.scale.x = -1; b.pt.x = -b.pt.x; }
  // ¿el globo (en el lado `side`, sin subir) taparía a otro ratón vivo? → {top: borde de arriba del ratón más alto que tapa, x, gap: cuánto recorrerse en x para librarlo} o null
  function bubMice(b, side, dx = 0) {
    const p = b.d.body.position, cx = p.x + 70 * b.sc * side + dx, cy = p.y - b.d.h * 0.5 - (b.h / 2 + 180) * b.sc, hw = b.w * b.sc / 2, hh = b.h * b.sc / 2; let top = null;
    for (const m of dyn) { if (m === b.d || m.dead || (m.mat !== 'mouse' && !m.ride) || m.enter) continue; const q = m.body.position;
      const gx = hw + m.w * 0.35 - Math.abs(q.x - cx);
      if (gx > 0 && Math.abs(q.y - cy) < hh + m.h * 0.35) { const t = q.y - m.h * 0.5; if (!top || t < top.top) top = {top: t, x: q.x, gap: gx + 12}; } }
    for (const r of ropes) { if (!r.bal || r.cut) continue; const q = balPos(r);   // los globos de helio tampoco se tapan
      const gx = hw + BAL_R * 0.8 - Math.abs(q.x - cx);
      if (gx > 0 && Math.abs(q.y - cy) < hh + BAL_R * 0.9) { if (r.d === b.d) { if (b.own) continue; return {own: 1}; } const t = q.y - BAL_R; if (!top || t < top.top) top = {top: t, x: q.x, gap: gx + 12}; } }
    return top;
  }
  // cuánto recorrer el diálogo (lado `side`) para que su orilla libre TODOS los globos de helio de su propio ratón
  function ownGap(b, side) { const p = b.d.body.position, cx = p.x + 70 * b.sc * side, hw = b.w * b.sc / 2; let g = 0;
    for (const r of ropes) if (r.bal && !r.cut && r.d === b.d) { const q = balPos(r); g = Math.max(g, side * (q.x - cx) + BAL_R * 0.9 + 16 + hw); } return g; }
  function updateBubbles(dt) {
    for (let i = bubbles.length - 1; i >= 0; i--) { const b = bubbles[i]; b.t += dt; const u = Math.min(1, b.t / 0.35), out = Math.max(0, (b.t - b.dur) / (b.fo || 0.25));
      if (b.d.dead || out >= 1) { b.c.destroy({children: true}); bubbles.splice(i, 1); continue; }
      const p = b.d.body.position;
      // si el globo se saldría por la orilla derecha de la pantalla, se voltea al lado izquierdo del ratón (cola espejeada)
      if (b.side > 0 && app.screen.width / 2 + (p.x + (70 + b.w / 2) * b.sc - cam.x) * cam.zoom > app.screen.width - 8) flipBub(b);
      // AB2: el globo no tapa la cara de OTRO ratón (p. ej. el Rey de al lado): al salir, si a la derecha cae encima de uno y a la izquierda no, se voltea
      else if (b.side > 0 && !b.chk) { b.chk = 1; const R = bubMice(b, 1);
        // ratón colgado de SUS globos (que están justo arriba): el diálogo se va de lado, a la altura de los globos, sin taparlos
        if (R && R.own) { b.own = 1; const gR = ownGap(b, 1), gL = ownGap(b, -1); if (gL < gR * 0.8 && !bubMice(b, -1, -gL)) flipBub(b); b.mx = b.side * (b.side > 0 ? gR : gL); b.mxMax = Math.max(b.w * b.sc * 0.48, Math.abs(b.mx)); }
        else if (R) { const L = bubMice(b, -1); if (!L) flipBub(b);
          else { const sd = R.x > p.x ? -1 : 1, M = sd < 0 ? L : R; if (sd < 0) flipBub(b); b.mx = sd * Math.min(b.w * b.sc * 0.45, M.gap); } } }   // tapa de los dos lados: al lado contrario del que estorba y se recorre
      // si aun volteado se sale (ratón pegado a la orilla de la PANTALLA), el globo se recorre hacia adentro y la cola se estira
      // hacia el ratón (AB2: los globos nunca quedan cortados). Tope: si el ratón ya está fuera de cuadro, no lo persigue.
      const hw = (app.screen.width / 2 - 10) / cam.zoom, cx0 = p.x + 70 * b.sc * b.side, bw2 = b.w * b.sc / 2;
      if (b.d.ride && !b.own && dyn.some(o => o.blimp)) { b.own = 1; b.mx = b.side * (b.w * b.sc / 2 + 90); b.mxMax = Math.abs(b.mx); }   // la Jefa en globo: habla a un lado de la canasta, sin tapar la tela
      const mx = b.mx || 0; let want = mx + Math.min(0, cam.x + hw - (cx0 + mx + bw2)) + Math.max(0, cam.x - hw - (cx0 + mx - bw2));
      const wm = b.mxMax || b.w * b.sc * 0.48; want = Math.max(-wm, Math.min(wm, want));
      b.dx = b.t < 0.05 ? want : b.dx + (want - b.dx) * Math.min(1, dt * 14);
      const ext = Math.round((b.oy + (b.own ? 110 * b.sc : 0)) / Math.max(0.3, b.sc)), tx = Math.round(-b.dx * b.side / Math.max(0.3, b.sc));
      if (Math.abs(ext - b.ext) > 3 || Math.abs(tx - b.tx) > 3) { b.ext = ext; b.tx = tx; b.pt.x = drawTail(b.tl, b.w, b.h, ext, tx) * b.side; }
      b.c.position.set(cx0 + b.dx, p.y - b.d.h * 0.5 - (b.h / 2 + 180) * b.sc + Math.sin(b.t * 3) * 6 - b.oy);
      b.c.scale.set(Math.max(0.05, backOutE(u, 2.4)) * (1 - out * (b.gone ? 0.7 : 0.3)) * b.sc); b.c.alpha = 1 - out; b.c.rotation = Math.sin(b.t * 4) * 0.03; }
    // globos de ratones distintos que se enciman: el más nuevo sube hasta quedar arriba del otro (se desliza suave)
    for (let i = 0; i < bubbles.length; i++) { const b = bubbles[i]; if (b.gone) continue; let need = b.own ? -70 * b.sc : 0;   // colgado: el diálogo baja a su lado y la cola apunta a su cabeza
      const bx = b.c.x, by = b.c.y + b.oy, bw = b.w * b.sc / 2, bh = b.h * b.sc / 2;
      for (let j = 0; j < i; j++) { const o = bubbles[j]; if (o.gone || o.d === b.d) continue; const ow = o.w * o.sc / 2, oh = o.h * o.sc / 2;
        if (Math.abs(bx - o.c.x) < bw + ow + 10) { const top = o.c.y - oh - 14; if (by + bh > top && by - bh < o.c.y + oh) { need = Math.max(need, by + bh - top);
          // el de arriba va DETRÁS del de abajo: su cola larga pasa por debajo del otro globo, no encima del texto
          const P = b.c.parent; if (P && P === o.c.parent) { const bi = P.getChildIndex(b.c), oi = P.getChildIndex(o.c); if (bi > oi) P.setChildIndex(b.c, oi); } } } }
      const mt = bubMice(b, b.side, b.dx); if (mt) need = Math.max(need, Math.min(by + bh - (mt.top - 14), b.h * b.sc * 1.5));   // y si aun así tapa a otro ratón, sube hasta quedar arriba de su cabeza
      b.oy += (need - b.oy) * Math.min(1, dt * 14); }
    // los puntos flotantes esquivan los globos (fx.stackTexts los trata como números ya acomodados)
    // (cuerpo del globo + su cola, que es angosta: rectángulo aparte de la base a la punta)
    fx.obst = bubbles.filter(b => !b.gone && b.c.alpha > 0.3).flatMap(b => { const k = Math.abs(b.c.scale.y), tl = (62 + b.ext) / 2, tx = (-30 + b.tx / 2) * b.side;
      return [{x: b.c.x, cy: b.c.y, hw: b.w * k / 2 + 6, hh: b.h * k / 2 + 6}, {x: b.c.x + tx * k, cy: b.c.y + (b.h / 2 + tl) * k, hw: 52 * k, hh: tl * k + 4}]; });
    fx.view = {x: cam.x, hw: (app.screen.width / 2 - 12) / cam.zoom}; // los puntos no se cortan en la orilla de la pantalla
  }
  function driveRobot(d, dt) {
    if (d.blimp) { blimp.drive(d, dt); return; }
    if (d.enter) { enterRobot(d, dt); return; }
    const b = d.body, p = b.position, hp = d.life / d.max;
    if (d.stun > 0) { d.stun -= dt;
      // la Rata Jefa se recupera del susto y se burla ("¡ni me hiciste nada!")
      if (d.stun <= 0) { const r = dyn.find(o => o.ride); if (r && !r.dead) { r.laugh = 1.3; SFX.giggle();
        if (d.life / d.max > 0.3 && !bubbles.some(b => b.d === r) && Math.random() < 0.6) say(r, ['¡NI ME\nHICISTE NADA!', '¡JA! ¿ESO\nES TODO?', '¡MÁS FUERTE,\nGATITOS!'][Math.floor(Math.random() * 3)], 1.6); } } }
    else {
      if (p.x > d.patrol[1]) d.dir = -1; else if (p.x < d.patrol[0]) d.dir = 1;
      d.vx += (d.dir * d.speed - d.vx) * Math.min(1, dt * 2.2);
      Body.setVelocity(b, {x: d.vx / 60, y: b.velocity.y});
      if (Math.abs(b.angle) < 0.6) { Body.setAngularVelocity(b, 0); Body.setAngle(b, b.angle * (1 - Math.min(1, dt * 4))); } // estabilizador
      d.dust -= dt; if (d.dust <= 0 && Math.abs(d.vx) > 60) { d.dust = 0.14; fx.smoke(p.x - Math.sign(d.vx) * d.w * 0.45, p.y + d.h * 0.4, 16, 1); }
    }
    // dañada: humo oscuro (<60 %) y chispas eléctricas (<30 %) que salen de la carcasa
    d.fume = (d.fume || 0) - dt;
    if (hp < 0.6 && d.fume <= 0) {
      d.fume = hp < 0.3 ? 0.16 : 0.32; const n0 = fx.parts.length;
      const bk = -(d.dir || 1); // sale por la parte de atrás (no tapa la cara de la Rata Jefa)
      fx.burst('smoke', p.x + bk * d.w * 0.44, p.y - d.h * 0.15, 1, 30, {dir: Math.atan2(-1, bk * 0.9), spread: 0.5, up: 60, g: -110, drag: 1.4, life: 1.5, size: 1.0, grow: 2.0});
      for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = hp < 0.3 ? 0x3E3844 : 0x6E6874; fx.parts[i].maxA = 0.85; }
    }
    d.zapT = (d.zapT ?? 0.5) - dt;
    if (hp < 0.3 && d.zapT <= 0) {
      d.zapT = 0.25 + Math.random() * 0.5; const sx = p.x + (Math.random() - 0.5) * d.w * 0.8, sy = p.y - d.h * 0.1 + (Math.random() - 0.5) * d.h * 0.5;
      fx.burst('zap', sx, sy, 7, 520, {up: 120, size: 0.9, life: 0.35, drag: 2.5, g: 600}); SFX.zap();
      d.sprite.tint = 0xBFE6FF; d.zapFlash = 0.06;
    }
    if (d.zapFlash > 0 && (d.zapFlash -= dt) <= 0) d.sprite.tint = 0xFFFFFF;
    // barra de vida sobre la Rata Jefa
    const k = Math.max(0, d.life / d.max), W = 260, H = 26, x = p.x - W / 2, y = p.y - d.h / 2 - 230;
    d.bar.clear().roundRect(x - 6, y - 6, W + 12, H + 12, 14).fill({color: 0x1F2240}).roundRect(x, y, W, H, 9).fill({color: 0x4A2030})
      .roundRect(x, y, Math.max(H, W * k), H, 9).fill({color: k > 0.5 ? 0x6BE04A : k > 0.25 ? 0xFFC83A : 0xFF4A3A}).roundRect(x + 6, y + 4, Math.max(8, W * k - 12), 6, 3).fill({color: 0xFFFFFF, alpha: 0.4});
  }
  function damage(d, amount, k) {
    if (d.enter) return; // el jefe es invulnerable mientras hace su entrada
    if (d.patrol && amount > 2 && !d.dead) {
      // golpe a la aspiradora: se frena en seco y la Rata Jefa se espanta y grita
      if (d.blimp?.loose) return; d.stun = 0.8; const r = dyn.find(o => o.ride); if (r && !r.dead) { r.hurt = 0.5; r.laugh = 0; SFX.squeak(); } if (d.blimp) blimp.hit(d, amount);
    }
    if (d.dead || d.infl || d.lit || time < (d.grace || 0)) return;   // inflado / recién desinflado / cohete encendido: inmune
    if (d.frz) amount *= FRZ_K[d.mat] ?? 1;   // ¡VENTISCA!: congelado = frágil
    if (d.ride && dyn.some(o => o.blimp)) amount *= 0.4;   // la canasta amortigua: a la Jefa en globo hay que tirarla (o pegarle varias veces)
    d.life -= amount;
    if (d.mat !== 'mouse' && d.life > 0) {
      const st = Math.min(3, Math.floor((1 - d.life / d.max) * 4)); // 4 estados de grieta
      if (st !== d.dmg) { d.dmg = st; d.sprite.texture = d.texs[st]; }
    }
    if (d.mat === 'mouse' && d.life > 0) { if (!(d.zz && amount < 1)) d.hurt = 0.35; // temblor al recibir golpe (tarea 5: cara de susto); un dormilón ni siente los golpecitos (rodar, roces)
      if (amount >= d.max * 0.25 && !d.ride) d.dizzyT = 2 + Math.random() * 0.5; } // golpazo que aguantó: queda mareado (AB2)
    if (d.life <= 0) { if (d.mat === 'rocket') igniteRocket(d); else destroyDyn(d); }
  }
  // TINACO que revienta (La Azotea): ola de agua que avienta lo de alrededor y moja a los ratones (empuja mucho, lastima poco)
  let tinacoN = 0;
  function tinacoBurst(d, p) {
    const R = Math.max(d.w, d.h) * 1.7; tinacoN++; SFX.splash(1); SFX.thump(0.7); cam.shake(9);
    for (const [dx, k] of [[-0.3, 1], [0.3, 1], [0, 1.4]]) fx.splash(p.x + dx * d.w, p.y, d.w * k, d.h);
    fx.ring(p.x, p.y, R, 0x9FDCFF, 0.45); fx.burst('drop', p.x, p.y, Math.round(26 * Math.min(1, fx.k ?? 1)), 900, {up: 380, size: 1.5, life: 1.3, drag: 0.6, w: d.w * 0.8, h: d.h * 0.6});
    for (const dir of [0, Math.PI]) fx.burst('drop', p.x, p.y + d.h * 0.35, Math.round(12 * Math.min(1, fx.k ?? 1)), 1000, {dir, spread: 0.5, up: 90, size: 1.3, life: 1, drag: 0.8});
    blast(p.x, p.y, R, 14, 3);
  }
  function destroyDyn(d) {
    d.dead = true; const p = d.body.position; if (d.frz && !d.frz.g.destroyed) { d.frz.g.destroy(); fx.burst('ice', p.x, p.y, 5, 380, {up: 200, size: 0.6, life: 0.8}); } if (d.dz) { d.dz.forEach(st => st.destroy()); d.dz = null; } if (d.zs) { d.zs.forEach(z => z.s.destroy()); d.zs = null; } if (d.scr && !d.scr.destroyed) { d.scr.destroy(); d.scr = null; }
    Composite.remove(engine.world, d.body); d.sprite.destroy(); d.shadow.destroy();
    dyn.splice(dyn.indexOf(d), 1);
    dyn.forEach(o => Sleeping.set(o.body, false)); // lo que estaba encima debe caer
    if (d.mat === 'mouse') {
      fx.smoke(p.x, p.y, d.w * 0.6, 12); SFX.poof(); turnKills++; questProg('mice');
      // los vecinos voltean asustados hacia el puf (sin mueca), como los cerdos de AB2 cuando cae uno de los suyos
      for (const o of dyn) if (o.mat === 'mouse' && !o.dead && o !== d && !o.shock && Math.hypot(o.body.position.x - p.x, o.body.position.y - p.y) < 700) o.shock = {x: p.x, y: p.y, t: -0.1 - Math.random() * 0.15, fl: 0, look: 1.1, side: 1};
      // un vecino que sobrevive se lamenta (de vez en cuando, con pausa entre globos para no saturar)
      if (time - (sayT.mourn || -9) > 3 && Math.random() < 0.45) { const nb = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.ride && !bubbles.some(b => b.d === o) && Math.hypot(o.body.position.x - p.x, o.body.position.y - p.y) < 800);
        if (nb.length) { sayT.mourn = time; const o = nb[Math.floor(Math.random() * nb.length)]; o.hurt = 0.35;
          setTimeout(() => { if (!o.dead && dyn.includes(o)) say(o, ['¡NOOO!', '¡PACO!\n¡NOOO!', '¡SE LLEVARON\nA BETO!', '¡RETIRADA!'][Math.floor(Math.random() * 4)], 1.3, 0.72); }, 250); } }
      if (!dyn.some(o => o.mat === 'mouse' || o.mat === 'robot')) lastMoment(p, d.r || 40); // ¡el último! cámara lenta + acercamiento (AB2)
      // los gatos en espera festejan con un brinco (escalonado), como los pájaros de AB2
      joyQueue();
      queue.forEach((q, i) => { q.alert = Math.max(q.alert || 0, 0.8); if (!q.hop) q.hop = {t: -0.15 - i * 0.1, dur: 0.5, x0: q.sprite.x, y0: q.sprite.y, x1: q.sprite.x, y1: q.sprite.y, h: 110}; });
      addScore(PTS.mouse, p.x, p.y - d.h * 0.6, PTS_COL.mouse, true);
      if (d.tnt) booms.push({x: p.x, y: p.y, t: 0.12});   // ¡y sus cuetes truenan! (en cadena con lo de alrededor)
    } else {
      const n = Math.round(Math.min(26, 6 + d.w * d.h / 1500));
      if (d.blimp) { d.bar.destroy(); blimp.pop(d); screenFlash = 0.12; startle(p.x, 1); addScore(PTS.robot, p.x, p.y, PTS_COL.robot); if (!dyn.some(o => o.mat === 'mouse')) lastMoment(p, 120); return; }
      if (d.lamp) lampBreak(d);
      if (d.mat === 'box' || d.mat === 'jar' || d.mat === 'can') questProg(d.mat); else if (d.mat === 'tnt' || d.mat === 'rocket') questProg('tnt');
      fx.burst(d.skin === 'lamp' ? 'can' : d.skin, p.x, p.y, n, 420, {w: d.w * 0.8, h: d.h * 0.8, size: d.mat === 'jar' ? 0.9 : 1.1});
      fx.smoke(p.x, p.y, Math.max(d.w, d.h) * 0.35, d.mat === 'jar' ? 3 : 6);
      SFX.breakSfx(d.skin);
      if (d.skin === 'jar') { fx.splash(p.x, p.y, d.w, d.h); SFX.splash(Math.min(1, d.w * d.h / 30000)); } // el frasco tenía agua: chorro de gotas que dejan charquitos
      else if (d.skin === 'tinaco') tinacoBurst(d, p);
      else if (d.skin === 'pot') fx.burst('dirt', p.x, p.y + d.h * 0.1, Math.round(n * 0.7), 300, {w: d.w * 0.6, h: d.h * 0.4, up: 200, size: 0.8}); // la maceta suelta su tierra
      if (d.mat === 'tnt') booms.push({x: p.x, y: p.y, t: 0.07});
      if (d.mat === 'rocket') { booms.push({x: p.x, y: p.y, t: 0.01, rk: true}); if (d.lit?.fl) d.lit.fl.destroy(); } // caja de cuetes: explota (en cadena, con un respiro entre cada una)
      if (d.mat === 'robot') { d.bar.destroy(); fx.explosion(p.x, p.y, 240); fx.shock(p.x, p.y, 420, 0xFFD0C0, 0.5, bgTheme === 'garden' ? 0xEEE0C6 : dustTint(ground)); fx.burst('can', p.x, p.y, 22, 900, {up: 300, size: 1.3}); cam.shake(40); cam.punch(0.07); SFX.boom(); screenFlash = 0.12; startle(p.x, 1);
        if (!dyn.some(o => o.mat === 'mouse' || o.mat === 'robot')) lastMoment(p, 120); }
      addScore(PTS[d.mat], p.x, p.y - d.h * 0.3, PTS_COL[d.mat]);
      if (d.mat !== 'robot') wreck(PTS[d.mat]);
    }
  }
  // EL ÚLTIMO RATÓN (AB2): el mundo entra en cámara lenta, la cámara se le acerca aunque estuviera en otro lado,
  // la orilla de la pantalla se oscurece (viñeta que se cierra), el sonido se apaga como bajo el agua con un "vuuum" grave,
  // y su puf es más grande: anillo dorado + chispas. Luego todo regresa a velocidad normal y arranca el festejo.
  const SLOW_T = 1.25; let slowVig = 0;
  function lastMoment(p, r) {
    slow = SLOW_T; slowVig = 0.001; GAME.lastMoment = (GAME.lastMoment || 0) + 1;
    SFX.slowmo(SLOW_T * 1.15);
    fx.ring(p.x, p.y, r * 6, 0xFFE27A, 0.6); { const n1 = fx.parts.length; fx.burst('star', p.x, p.y, 14, 650, {up: 260, size: 1.1, life: 1.1, drag: 1}); for (let i = n1; i < fx.parts.length; i++) fx.parts[i].s.tint = [0xFFE27A, 0xFFFFFF, 0xFFC94A][i % 3]; }
    fx.smoke(p.x, p.y, r * 1.3, 8);
    if (flying && cam.mode !== 'flyover' && !menus.blocking) { cam.follow({position: {x: p.x, y: p.y - 80}}, 2.3); lastFocus = SLOW_T + 0.2; }
  }
  const byBody = b => dyn.find(o => o.body === b);
  // LA AZOTEA (azotea.js): viento de turbinas/aire lavado y la Jefa en globo
  const azD = {engine, actors, get roomSp() { return roomSp; }, shelves, dyn, front, fx, SFX, cam, say: (...a) => say(...a), flying: () => flying, state: () => state, quiet: () => menus.blocking || ui.open, aimed: () => stgOn, destroy: d => { if (!d.dead) destroyDyn(d); }, wind: () => wind, score: (v, x, y) => addScore(v, x, y), mouseTex, quest: k => questProg(k)};
  let wind, blimp, ropa;
  // algo se sigue moviendo (o hay un cohete con la mecha prendida): el turno no termina
  // (el jefe que patrulla y su pasajera nunca se quedan quietos: no cuentan, si no cada turno esperaba los 10 s completos)
  const restless = () => ropa.busy || dyn.some(d => d.lit || (d.blimp && d.blimp.loose) || (!d.patrol && !d.ride && !d.body.isSleeping && d.body.speed > 0.4));
  // Aplastamiento: un ratón con algo pesado encima que se sigue moviendo (resbalando, rodando) recibe daño continuo
  function crush(dt) {
    for (const pr of engine.pairs.list) {
      if (!pr.isActive) continue;
      for (const [me, other] of [[pr.bodyA, pr.bodyB], [pr.bodyB, pr.bodyA]]) {
        if (me.label !== 'mouse' || other.isStatic || other.position.y > me.position.y - 10) continue;
        const d = byBody(me); if (!d || d.ride) continue;
        const heavy = other.mass / me.mass, mov = other.speed + Math.abs(other.angularVelocity) * 30;
        if (heavy < 1.5 || mov < 0.25) continue;
        damage(d, dt * Math.min(8, Math.sqrt(heavy) * (1 + mov) * 1.4));
      }
    }
  }

  // ---------- CAJA DE CUETES (= TNT de AB2) ----------
  // al romperse: explosión que daña y empuja alrededor (puede encadenar otras cajas) + cohetes que salen volando y truenan en el aire
  const booms = [], rockets = []; let warnedTnt = false, warnedPort = false, warnedFl = false, warnedWind = false, lateT = 0, turnKills = 0;
  // plática de los ratones al empezar el nivel
  const TALK = {tnt: ['¡NO TOQUEN\nLOS CUETES!', '¡CUIDADO CON\nLOS CUETES!', '¡ESO NO ES\nUNA VELA!', '¡NI UN\nCERILLO!'], all: ['¡EL ATÚN ES\nNUESTRO!', '¿QUIÉN TRAJO\nA LOS GATOS?', '¡AY, NO…\nOTRA VEZ!', '¡YO NI LE VOY\nAL ATÚN!'],
    1: ['¡AQUÍ SE COME\nRICO!', '¿Y EL QUESO?', '¡ME TOCAN\nLOS TRASTES!'], 2: ['¡QUÉ BONITO\nDÍA!', '¡NO PISEN\nEL PASTO!', '¡ACHÚ! ¡EL\nPOLEN!'], 3: ['¡DE AQUÍ NADIE\nSALE!', '¡QUÉ FRÍO HACE\nAQUÍ ABAJO!', '¿PAGARON\nLA LUZ?'], 4: ['¡QUÉ BONITO\nATARDECER!', '¡NO MIREN\nPARA ABAJO!', '¿QUIÉN DEJÓ LA\nROPA AFUERA?']};
  const FW = [0xFF4A6A, 0x4AB8FF, 0x6BE04A, 0xFFE14A, 0xD06BFF, 0xFFFFFF];
  function updateBooms(dt) {
    for (let i = booms.length - 1; i >= 0; i--) { const b = booms[i]; if ((b.t -= dt) > 0) continue; booms.splice(i, 1);
      if (b.rk) { // cohete: estallido más chico que la caja (AB2), con chispas de colores y sin cohetitos sueltos
        fx.explosion(b.x, b.y, 160); fx.shock(b.x, b.y, 280, 0xFFE0B8, 0.38, bgTheme === 'garden' ? 0xEEE0C6 : dustTint(ground)); fx.burst('tnt', b.x, b.y, 10, 600, {up: 200, size: 0.9});
        const n0 = fx.parts.length; fx.burst('star', b.x, b.y, 18, 560, {up: 60, g: 300, drag: 1.4, life: 0.9, size: 0.5}); for (let k = n0; k < fx.parts.length; k++) fx.parts[k].s.tint = FW[k % FW.length];
        blast(b.x, b.y, 230, 20, 20, {can: 1.2, tnt: 3, robot: 2});
        for (const r of ropes) if (r.bal && !r.cut && balDist(r, b.x, b.y) < 480 + BAL_R) cutRope(r, 'pop');   // las chispas de colores revientan los globos de alrededor
        cam.shake(18); cam.punch(0.04); SFX.boom(); SFX.firework(); screenFlash = 0.07; startle(b.x, 0.6); continue; }
      fx.explosion(b.x, b.y, 210); fx.shock(b.x, b.y, 380, 0xFFE0B8, 0.44, bgTheme === 'garden' ? 0xEEE0C6 : dustTint(ground)); fx.burst('tnt', b.x, b.y, 16, 760, {up: 280, size: 1.1});
      blast(b.x, b.y, 320, 25, 30, {can: 1.3, tnt: 3, robot: 3}); // a la aspiradora le pega fuerte (premio por el timing)
      cam.shake(26); cam.punch(0.05); SFX.boom(); SFX.crackle(); screenFlash = 0.1; startle(b.x, 0.8);
      const n = 3 + Math.floor(Math.random() * 2);
      for (let j = 0; j < n; j++) { const a = -Math.PI / 2 + (j - (n - 1) / 2) * 0.42 + (Math.random() - 0.5) * 0.25, v = 900 + Math.random() * 350;
        rockets.push({x: b.x, y: b.y - 30, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: 0.55 + Math.random() * 0.35, col: FW[(j + Math.floor(Math.random() * 6)) % FW.length], wig: Math.random() * 6}); } }
    for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i]; r.t += dt;
      r.vy += 500 * dt; r.x += (r.vx + Math.sin(r.t * 22 + r.wig) * 140) * dt; r.y += r.vy * dt;
      fx.streak(r.x, r.y, 15, r.col); if (Math.random() < 0.5) fx.burst('zap', r.x, r.y, 1, 120, {up: 0, size: 0.5, life: 0.3, g: 400});
      // si el cohete se mete en un bloque o ratón truena ahí: le pega y, si es otra caja de cuetes, la enciende
      const hitD = r.t > 0.08 && dyn.find(d => !d.dead && !d.enter && d.mat !== 'robot' && Matter.Bounds.contains(d.body.bounds, r) && Matter.Vertices.contains(d.body.vertices, r));
      if (hitD) { r.t = r.life; damage(hitD, hitD.mat === 'tnt' ? 99 : 3 * FRAGILE[hitD.mat], 10); Sleeping.set(hitD.body, false);
        Body.setVelocity(hitD.body, {x: hitD.body.velocity.x + r.vx / 240, y: hitD.body.velocity.y + r.vy / 240}); cam.shake(8); }
      if (r.t >= r.life) { rockets.splice(i, 1);
        // trueno de cuete: chispas de color en esfera + destello
        const n0 = fx.parts.length; fx.burst('star', r.x, r.y, 22, 620, {up: 0, g: 260, drag: 1.6, life: 1.0, size: 0.55});
        for (let k = n0; k < fx.parts.length; k++) fx.parts[k].s.tint = k % 3 ? r.col : 0xFFFFFF;
        fx.ring(r.x, r.y, 150, r.col, 0.3); SFX.firework(); } }
  }

  // ---------- COHETES (AB2): un golpe lo enciende → la mecha chisporrotea, despega hacia donde apunta su punta y truena al chocar ----------
  // nivel: {"t": "rocket", "x", "y", "w": largo, "h": grosor, "a": ángulo de la punta en radianes (0 = derecha, -1.57 = arriba)}
  const R_FUSE = 0.55, R_VMAX = 1500 / V_UNIT, R_FLY = 2.2;
  const rktLog = []; // depuración: cuándo/dónde se encendió y tronó cada cohete
  function igniteRocket(d) {
    if (d.lit || d.dead) return; d.life = 0.01; rktLog.push({lit: +time.toFixed(2), x: Math.round(d.body.position.x)});
    const fl = new Sprite(lampGlowTex); fl.anchor.set(0.5); fl.blendMode = 'add'; fl.tint = 0xFFB040; fl.alpha = 0; actors.addChild(fl);
    d.lit = {t: 0, fly: false, hit: false, fl}; d.body.sleepThreshold = Infinity; Sleeping.set(d.body, false); SFX.fuse();
    // los ratones de alrededor ven la mecha prendida y se espantan
    const p = d.body.position, nb = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.ride && Math.hypot(o.body.position.x - p.x, o.body.position.y - p.y) < 600);
    for (const o of nb) o.shock = {x: p.x, y: p.y, t: -0.05, fl: 0, look: 1.3, side: 1};
    if (nb.length && time - (sayT.rkt || -9) > 2) { sayT.rkt = time; say(nb[0], ['¡EL COHETE!', '¡AL SUELO!', '¡YA SE\nPRENDIÓ!'][Math.floor(Math.random() * 3)], 1.1, 0.72); SFX.squeak(); }
  }
  function updateLitRockets(dt) {
    for (const d of [...dyn]) { const L = d.lit; if (!L || d.dead) continue; L.t += dt;
      const b = d.body, p = b.position, a = b.angle, ux = Math.cos(a), uy = Math.sin(a), tx = p.x - ux * d.w * 0.5, ty = p.y - uy * d.w * 0.5;
      L.fl.position.set(tx, ty);
      if (L.t < R_FUSE) { // mecha: chispitas en la cola, el cohete tiembla y la flama crece
        const u = L.t / R_FUSE; L.fl.alpha = 0.5 + u * 0.5; L.fl.scale.set((0.5 + u * 0.6) * (0.85 + Math.random() * 0.3));
        if (Math.random() < dt * 40) fx.burst('zap', tx, ty, 1, 260, {up: 140, size: 0.5, life: 0.35, g: 600});
        continue; }
      if (!L.fly) { L.fly = true; SFX.rocket(); cam.shake(8); fx.smoke(tx, ty, 60, 8); fx.burst('flame', tx, ty, 10, 380, {up: 0, g: -100, drag: 2, life: 0.4, size: 1});
        Body.setAngularVelocity(b, 0); d.fireT = 0;
        if (cam.mode === 'follow' && (!flying || flying.hit)) { cam.follow(b, 1.3); lastFocus = 0; } } // la cámara acompaña al cohete (AB2)
      const T = L.t - R_FUSE;
      // empuje: acelera por su eje hasta R_VMAX en ~0.35 s, anula casi todo lo lateral y casi no gira (vuela derecho, con un meneíto)
      const v = b.velocity, along = v.x * ux + v.y * uy, side = -v.x * uy + v.y * ux, s = Math.min(R_VMAX, Math.max(along, 0) + R_VMAX * dt / 0.35);
      Body.setVelocity(b, {x: ux * s - uy * side * 0.6, y: uy * s + ux * side * 0.6});
      Body.setAngularVelocity(b, b.angularVelocity * 0.6 + Math.sin(L.t * 17) * 0.004);
      L.fl.alpha = 1; L.fl.scale.set(1.3 + Math.random() * 0.5);
      fx.burst('flame', tx, ty, 2, 260, {up: 0, g: -80, drag: 3, life: 0.3, size: 0.9}); for (let k = fx.parts.length - 2; k < fx.parts.length; k++) { const q = fx.parts[k]; if (q) { q.vx = (q.vx || 0) - ux * 300; q.vy = (q.vy || 0) - uy * 300; } }
      if ((d.fireT += dt) > 0.035) { d.fireT = 0; fx.burst('smoke', tx - ux * 20, ty - uy * 20, 1, 40, {up: 20, g: -40, drag: 2, life: 0.9, size: 0.5, grow: 1.6}); }
      if (L.hit || T > R_FLY) { const lg = rktLog.find(o => o.x != null && !o.boom); if (lg) Object.assign(lg, {boom: +time.toFixed(2), bx: Math.round(p.x), by: Math.round(GROUND - p.y), hit: L.hit}); destroyDyn(d); cam.punch(0.05); }   // destroyDyn quita la flama y pone la explosión
    }
  }

  // ---------- PODERES (tap en el aire una sola vez, antes del primer contacto) ----------
  // Onda radial: empuje ~ (1 - d/R), daño ~ (1 - d/R) × fragilidad × bonus por material
  function blast(x, y, R, push, dmg, bonus = {}) {
    if (push > 0) cutRopesNear(x, y, R * 0.6);
    if (push > 0 && flowers.length) blastTraps(x, y, R);
    if (push > 0 && wind.winds.length) wind.blast(x, y, R);
    if (push > 0) ropa.blast(x, y, R);
    if (push > 0) for (const bp of bumpers) if (bp.frz) { const q = bp.body.position, dd = Math.hypot(q.x - x, q.y - y) - (bp.frz.w || 0) * 0.4; if (dd < R) crackBump(bp, Math.min(1, 1.5 * (1 - Math.max(0, dd) / R)), q.x, bp.body.bounds.min.y); }   // la explosión cuartea/truena el hielo del rebotador
    if (push > 0) for (const P of portals) if (P.frz) { const dd = Math.hypot(P.x - x, P.y - y) - P.r * 0.6; if (dd < R) { const k = Math.min(1, 1.5 * (1 - Math.max(0, dd) / R)), u = Math.hypot(P.x - x, P.y - y) || 1; crackPort(P, k, P.x - (P.x - x) / u * P.rx, P.y - (P.y - y) / u * P.r * 0.5); } }   // la explosión cuartea/truena el aro congelado
    if (push > 0) for (const m of movers) if (m.frz && m.spin) { const dd = Math.hypot(m.x0 - x, m.y0 - y) - m.R * 0.7; if (dd < R) crackSpin(m, Math.min(1, 1.5 * (1 - Math.max(0, dd) / R)), m.x0 + (x - m.x0) * 0.3, m.y0 + (y - m.y0) * 0.3); }   // explosión: truena el hielo de las aspas
    if (push > 0) for (const m of movers) if (m.frz && !m.spin && !m.fall) { const q = m.body.position, dd = Math.hypot(q.x - x, q.y - y) - (m.body.bounds.max.x - m.body.bounds.min.x) * 0.4; if (dd < R) crackLift(m, Math.min(1, 1.5 * (1 - Math.max(0, dd) / R)), q.x + (x - q.x) * 0.3, q.y + (y - q.y) * 0.3); }   // explosión: truena el hielo de la plataforma
    if (R >= 200) shockMice(x, y, R);
    if (push > 0) for (const m of movers) if (m.whl && !m.fall) { const q = m.body.position; if (Math.hypot(q.x - x, q.y - y) < R * 0.7) dropCar(m, Math.sign(q.x - x) * 3); }
    if (dmg > 0) for (const m of movers) if (m.fall && !m.broke) { const q = m.body.position, dd = Math.hypot(q.x - x, q.y - y); if (dd < R) { Sleeping.set(m.body, false); hurtCar(m, dmg * (1 - dd / R) * (bgTheme === 'lair' ? 0.55 : 1)); } }
    for (const d of [...dyn]) {
      const p = d.body.position, dx = p.x - x, dy = p.y - y, dist = Math.hypot(dx, dy);
      if (dist > R + Math.max(d.w, d.h) / 2) continue;
      const k = Math.max(0.15, 1 - dist / R), m = Math.min(1.6, Math.sqrt(40 / d.body.mass));
      Sleeping.set(d.body, false);
      const ux = dist > 1 ? dx / dist : 0, uy = dist > 1 ? dy / dist : -1;
      Body.setVelocity(d.body, {x: d.body.velocity.x + ux * push * k * m, y: d.body.velocity.y + (uy - 0.35) * push * k * m});
      Body.setAngularVelocity(d.body, d.body.angularVelocity + (Math.random() - 0.5) * 0.3 * k);
      damage(d, dmg * k * FRAGILE[d.mat] * (bonus[d.mat] ?? 1), push);
      // AB2: lo que sobrevive pegadito a la explosión queda tiznado de hollín (el ratón además echa humito un rato)
      if (dmg > 0 && R >= 200 && !d.dead && dist < R * 0.75 && d.mat !== 'robot') { d.soot = Math.max(d.soot || 0, 1 - dist / (R * 0.75) * 0.4); d.sootT = 0;
        // la madera/cartón que aguantó pegadita al fogonazo se queda ardiendo con llamitas un par de segundos
        if (d.mat === 'box' && dist < R * 0.55) { d.burn = Math.max(d.burn || 0, 1.8 + Math.random() * 1.2); const nf = d.w > 220 ? 3 : 2; d.fires = d.fires || Array.from({length: nf}, (_, i) => (i + 0.5) / nf - 0.5 + (Math.random() - 0.5) * 0.2); } }
    }
  }
  // hollín: oscurece el sprite y se va limpiando despacio (los bloques se quedan un poco tiznados)
  function updateSoot(d, dt) {
    if (!d.soot) return; d.sootT += dt;
    const keep = d.mat === 'mouse' ? 0 : 0.35, v = keep + (d.soot - keep) * Math.max(0, 1 - Math.max(0, d.sootT - 2.5) / 5);
    const c = Math.round(255 - 150 * v), b = Math.round(255 - 165 * v); if (!d.zapFlash) d.sprite.tint = (c << 16) | (c << 8) | b;
    if (d.mat === 'mouse' && d.sootT < 4.5 && Math.random() < dt * 5) { const p = d.body.position; const n0 = fx.parts.length; // humito que sube de la cabeza
      fx.burst('smoke', p.x + (Math.random() - 0.5) * d.w * 0.4, p.y - d.h * 0.45, 1, 30, {up: 70, g: -60, drag: 1.5, life: 1.1, size: 0.22 + d.w / 900, grow: 1.5});
      for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0x5A5560; fx.parts[i].maxA = 0.6; fx.parts[i].s.alpha = 0; } }
    if (d.burn > 0) { d.burn -= dt; const p = d.body.position, a = d.body.angle, ca = Math.cos(a), sa = Math.sin(a);
      // llamitas que salen de la cara de arriba del bloque (la que mira hacia arriba según el giro) y humito oscuro
      for (const fu of d.fires) if (Math.random() < dt * (10 + 8 * Math.min(1, d.burn))) {
        const flat = Math.abs(ca) >= Math.abs(sa), sg = Math.sign(flat ? ca : sa) || 1, u = fu * 0.85 + (Math.random() - 0.5) * 0.06;
        const ex = flat ? p.x + sg * d.h / 2 * sa + u * d.w * ca : p.x - sg * d.w / 2 * ca - u * d.h * sa;
        const ey = flat ? p.y - sg * d.h / 2 * ca + u * d.w * sa : p.y - sg * d.w / 2 * sa + u * d.h * ca;
        const n0 = fx.parts.length, sz = 1.25 * Math.min(1, 0.4 + d.burn * 0.5);
        fx.burst('flame', ex, ey + 6, 1, 18, {up: 70, g: -170, drag: 2, life: 0.4 + Math.random() * 0.2, size: sz, grow: -0.6});
        for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].vr = 0; fx.parts[i].s.rotation = (Math.random() - 0.5) * 0.4; fx.parts[i].s.anchor.set(0.5, 0.8); }
        if (Math.random() < 0.35) { const n1 = fx.parts.length; fx.burst('smoke', ex, ey - 20, 1, 20, {up: 60, g: -50, drag: 1.4, life: 1.2, size: 0.25 + sz * 0.15, grow: 1.6});
          for (let i = n1; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0x4A4248; fx.parts[i].maxA = 0.45; fx.parts[i].s.alpha = 0; } } } }
    if (v <= keep + 0.001 && !(d.burn > 0)) d.soot = d.mat === 'mouse' ? 0 : d.soot;
  }
  // llamita en forma de gota (amarillo al centro → naranja → rojo; mezcla normal: la aditiva se pierde en la cocina clara)
  fx.T.flame = [canvasTex(48, 72, k => { const g = k.createRadialGradient(24, 50, 2, 24, 46, 26); g.addColorStop(0, 'rgba(255,250,200,1)'); g.addColorStop(0.35, 'rgba(255,200,60,0.95)'); g.addColorStop(0.75, 'rgba(245,100,20,0.9)'); g.addColorStop(1, 'rgba(200,40,10,0.15)');
    k.fillStyle = g; k.beginPath(); k.moveTo(24, 2); k.bezierCurveTo(34, 22, 46, 36, 44, 52); k.bezierCurveTo(42, 66, 6, 66, 4, 52); k.bezierCurveTo(2, 36, 14, 22, 24, 2); k.fill(); })];
  const furTex = canvasTex(64, 64, k => { k.strokeStyle = '#F4EEE4'; k.lineWidth = 7; k.lineCap = 'round'; k.beginPath(); k.moveTo(8, 50); k.quadraticCurveTo(30, 6, 56, 20); k.stroke(); k.strokeStyle = 'rgba(120,100,80,0.8)'; k.lineWidth = 3; k.stroke(); });
  fx.T.fur = [furTex];
  const flash = (x, y, r, color) => { fx.burst('smoke', x, y, 1, 0, {up: 0, g: 0, life: 0.25, size: r / 40, grow: 0.8}); const s = fx.parts[fx.parts.length - 1].s; s.tint = color; };

  function activatePower(f) {
    const b = f.body, p = b.position, name = f.q.name;
    if (!f.hit) questProg('power');
    if (!f.hit && !tapped.has(name)) { tapped.add(name); try { localStorage.setItem('gatos.tapped', JSON.stringify([...tapped])); } catch (e) {} }
    // en el rastro queda una nube de puntitos donde se usó el poder (como el "puff" del Angry Birds clásico)
    if (!f.hit) { const c = new Sprite(dotTex); c.anchor.set(0.5); c.scale.set(0.7); c.position.set(p.x, p.y); trail.addChild(c);
      for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2 + 0.3, d = new Sprite(dotTex); d.anchor.set(0.5); d.scale.set(0.24 + (k % 2) * 0.08); d.position.set(p.x + Math.cos(a) * 42, p.y + Math.sin(a) * 42); trail.addChild(d); } }
    if (name === 'mako') { // 💥 Bola de pelos: explota
      // mechones de Mako (blanco y negro) ANTES del fuego → quedan debajo y salen volando cuando la bola se abre
      const nf = fx.parts.length; fx.burst('fur', p.x, p.y, 12, 1250, {up: 160, size: 1.3, life: 1.2, drag: 1.6, g: 900});
      for (let k = nf; k < fx.parts.length; k++) fx.parts[k].s.tint = [0xFFFFFF, 0xF2ECE4, 0x55504F][k % 3];
      fx.explosion(p.x, p.y, 200); fx.shock(p.x, p.y, 360, 0xFFF1C8, 0.44, bgTheme === 'garden' ? 0xEEE0C6 : dustTint(ground));
      screenFlash = 0.12;
      blast(p.x, p.y, 280, 26, 34, {can: 1.6});
      cam.shake(34, 0.5); cam.punch(0.07); SFX.boom(); startle(p.x, 1);
      f.exploded = true; f.sprite.visible = false; Composite.remove(engine.world, b); f.still = 99;
    } else if (name === 'omi') { // 🐡 Esponjado: se infla ~4×, empuja, se desinfla a los 2 s
      f.inflate = {t: 0, k: 1}; SFX.inflate();
    } else if (name === 'miu') { // ⚡ Clavado: loop de 270° hacia arriba y picada vertical
      const a0 = Math.atan2(b.velocity.y, b.velocity.x);
      f.loop = {t: 0, a0, a1: -1.5 * Math.PI, dur: 0.55, v: 1150}; SFX.swoosh();
    }
  }
  function updatePower(f, dt) {
    const b = f.body;
    if (f.inflate) {
      const I = f.inflate; I.t += dt;
      // tiempos del Bubbles original (AB/AB2): se infla de golpe con rebote elástico, aguanta inflado ~2.5 s
      // y se desinfla como globo suelto (sale disparado haciendo zigzag mientras se encoge) hasta que truena
      const T_IN = 0.16, T_SET = 0.42, T_HOLD = 2.6, T_DEF = 0.8;
      let target;
      if (I.t < T_IN) { const u = I.t / T_IN; target = 1 + 3.45 * (1 - (1 - u) * (1 - u)); }          // 1 → 4.45 muy rápido
      else if (I.t < T_SET) { const u = (I.t - T_IN) / (T_SET - T_IN); target = 4 + 0.45 * Math.cos(u * Math.PI * 1.5) * (1 - u); } // rebote 4.45 → 3.8 → 4
      else if (I.t < T_HOLD) target = 4 + Math.sin((I.t - T_SET) * 5) * 0.04;                         // respira inflado
      else target = Math.max(1, 4 - 3 * Math.pow(Math.min(1, (I.t - T_HOLD) / T_DEF), 0.7));         // se desinfla
      if (Math.abs(target - I.k) > 0.005) { Body.scale(b, target / I.k, target / I.k); I.k = target; }
      if (!I.pushed && I.t >= T_IN * 0.6) { I.pushed = true; blast(b.position.x, b.position.y, CAT_R * 4.6, 17, 10, {box: 1.5, can: 0.5}); cam.shake(12); fx.ring(b.position.x, b.position.y, CAT_R * 4.8, 0xFFFFFF, 0.3); if (fx.under) fx.under.addChild(fx.parts[fx.parts.length - 1].s); fx.bloom(b.position.x, b.position.y, CAT_R * 2.6, {halo: 0xFFF0D8, core: 0xFFFFFF, rays: 0xFFF6E8, rays0: 0.6, peak: 0.8, back: 1, screen: 0xFFF2DC, sk: 0.55}); fx.burst('fur', b.position.x, b.position.y, 14, 500, {up: 60, life: 1}); }
      if (!I.deflated && I.t > T_HOLD) { I.deflated = true; SFX.deflate(); I.dir = -Math.PI / 2 + (Math.random() - 0.5) * 1.2; }
      if (I.deflated && I.t < T_HOLD + T_DEF) { // globo suelto: empuje que cambia de dirección a tirones
        I.dir += (Math.random() - 0.5) * 9 * dt + Math.sin(I.t * 23) * 4 * dt;
        const v = 520 / 1000 * V_UNIT; Body.setVelocity(b, {x: b.velocity.x * 0.8 + Math.cos(I.dir) * v * 0.2, y: b.velocity.y * 0.8 + Math.sin(I.dir) * v * 0.2});
        Body.setAngularVelocity(b, 0.25);
        if (Math.random() < 0.5) fx.burst('fur', b.position.x, b.position.y, 1, 160, {up: 0, life: 0.6, size: 0.8});
      }
      if (I.t > T_HOLD + T_DEF) { fx.smoke(b.position.x, b.position.y, CAT_R * 1.4, 7); SFX.pop(); cam.shake(4); f.inflate = null; } // ¡pop! y queda chiquito
      // con más de 1.6× usa la textura grande (misma proporción de ancla)
      const P = catT[f.q.name].puff, big = P && I.k > 1.6, T = big ? P : flyTex(f.q.name);
      if (f.sprite.texture !== T.tex) f.sprite.texture = T.tex;
      const r = big ? catT[f.q.name].fly.tex.width / P.tex.width : 1;
      f.sprite.scale.set(0.5 * r * I.k * (I.deflated ? 1 + Math.sin(I.t * 60) * 0.05 : 1), 0.5 * r * I.k * (I.deflated ? 1 - Math.sin(I.t * 60) * 0.05 : 1));
    }
    if (f.loop) {
      const L = f.loop; L.t += dt; const u = Math.min(1, L.t / L.dur);
      const a = L.a0 + (L.a1 - L.a0) * u; // gira "hacia arriba" (ángulo decreciente) hasta apuntar abajo
      Body.setVelocity(b, {x: Math.cos(a) * L.v / 1000 * V_UNIT, y: Math.sin(a) * L.v / 1000 * V_UNIT});
      f.sprite.rotation = a + Math.PI / 2;
      if (u >= 1) { f.loop = null; f.dive = true; Body.setVelocity(b, {x: 0, y: 2700 / 1000 * V_UNIT}); }
    }
    if (f.dive && !f.hit) f.sprite.rotation = 0;
    // estela tipo Silver: puntos cada ~22 u durante el loop y la picada
    if (f.loop || (f.dive && !f.hit)) {
      const p = b.position, L = f.lastStreak || (f.lastStreak = {x: p.x, y: p.y}), d = Math.hypot(p.x - L.x, p.y - L.y);
      for (let k = 1; k <= Math.floor(d / 22); k++) fx.streak(L.x + (p.x - L.x) * k * 22 / d, L.y + (p.y - L.y) * k * 22 / d, CAT_R * 0.85, f.dive ? 0xFFFFFF : 0xEDE4FF);
      if (d >= 22) { L.x = p.x; L.y = p.y; }
    }
  }
  // AB2: los ratones cerca de una explosión aprietan los ojos y se encogen (mueca) y luego se quedan viendo el humo con susto;
  // los más lejanos solo voltean asustados. El retraso crece con la distancia (la onda llega después).
  function shockMice(x, y, R) {
    for (const d of dyn) { if (d.mat !== 'mouse' || d.dead) continue;
      const p = d.body.position, dist = Math.hypot(p.x - x, p.y - y); if (dist > R * 4) continue;
      d.shock = {x, y, t: -dist / 2500, fl: dist < R * 2.2 ? 0.55 + 0.35 * (1 - dist / (R * 2.2)) : 0, look: 1.4, side: Math.sign(p.x - x) || 1}; }
  }
  // Ratones vivos: respiran, parpadean, se burlan (carcajada con saltitos) y se asustan si un gato pasa cerca
  let laughAll = 0;
  function slipMouse(d, dt) {
    const b = d.body, p = b.position, foot = p.y + d.r * 0.92;
    const on = !d.ride && !b.isSleeping && fx.puddles.some(q => q.t < 6 && Math.abs(q.s.y - foot) < 22 && Math.abs(q.x - p.x) < 60 * q.cur + d.r * 0.3);
    if (on) { if (d.fric0 == null) d.fric0 = b.friction; b.friction = 0.015; }
    else if (d.fric0 != null) { b.friction = d.fric0; d.fric0 = null; }
    // sobre el agua patina como en hielo: conserva casi toda su velocidad horizontal y no rueda (se desliza parado)
    if (on && d.slipVx && Math.abs(b.velocity.x) > 0.4 && Math.sign(b.velocity.x) === Math.sign(d.slipVx) && Math.abs(b.velocity.x) < Math.abs(d.slipVx)) {
      Body.setVelocity(b, {x: d.slipVx * Math.exp(-dt * 0.5), y: b.velocity.y}); Body.setAngularVelocity(b, b.angularVelocity * Math.exp(-dt * 12)); }
    d.slipVx = on ? b.velocity.x : 0;
    const vx = Math.abs(b.velocity.x);
    if (on && vx > 0.7) { if (!(d.slip > 0)) { SFX.squeak(); SFX.splash(0.25); d.slipDir = Math.sign(b.velocity.x) || 1; } d.slip = Math.min(1, (d.slip || 0) + dt * 8);
      if (Math.random() < dt * 30 * Math.min(1, vx / 3)) fx.burst('drop', p.x - d.slipDir * d.r * 0.3, foot - 4, 1, 200, {dir: d.slipDir > 0 ? Math.PI + 0.5 : -0.5, spread: 0.7, up: 160, life: 0.45, size: 0.5, drag: 0.6}); } // salpica con las patas
    else if (d.slip > 0) d.slip = Math.max(0, d.slip - dt * 2.2);
    return d.slip || 0;
  }
  // ratón dormido: burbuja de moco que crece al exhalar y se encoge al inhalar, Zzz que suben y ronquido (solo si se ve en pantalla)
  let zTex = null;
  function sleepMouse(d, dt, t) {
    const s = Math.sin(t * 1.9), e = Math.max(0, s), sc = d.r * (0.005 + 0.042 * e * (0.85 + 0.15 * Math.sin(t * 0.37))), R = d.r * 1.5, rad = 20 * sc;
    const rg = d.stirT > 0 ? Math.max(0, 1 - d.stirT / 0.6) : 1;   // tras revolverse: la burbuja tronó y vuelve a crecer
    d.bub.scale.set(sc * rg * (1 + 0.04 * Math.sin(t * 9) * e), sc * rg * (1 - 0.04 * Math.sin(t * 9) * e)); d.bub.position.set(R * 0.12 + rad * 0.7, R * 0.24 + rad * 0.45);
    if (s >= 0 && (d.zs0 ?? 0) < 0) { const p = d.body.position, sx = app.screen.width / 2 + (p.x - cam.x) * cam.zoom, sy = app.screen.height / 2 + (p.y - cam.y) * cam.zoom;
      if (sx > 0 && sx < app.screen.width && sy > 0 && sy < app.screen.height) SFX.snore(Math.min(1, cam.zoom * 1.6), d.kind === 'small' ? 1.25 : d.kind === 'boss' ? 0.8 : 1); }
    d.zs0 = s;
    if ((d.zAt -= dt) < 0) { d.zAt = 1.25 + Math.random() * 0.3;
      zTex = zTex || canvasTex(72, 72, k => { k.font = '60px "Luckiest Guy"'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.lineJoin = 'round'; k.lineWidth = 11; k.strokeStyle = '#1F2240'; k.strokeText('Z', 36, 40); k.fillStyle = '#EAF6FF'; k.fillText('Z', 36, 40); }, 2);
      const z = new Sprite(zTex), p = d.body.position; z.anchor.set(0.5); z.alpha = 0; mDizzyC.addChild(z); d.zs.push({s: z, t: 0, x: p.x + d.w * 0.32, y: p.y - d.h * 0.45, k: d.r / 44, ph: Math.random() * 6}); }
  }
  function animZ(d, dt) {
    for (let i = d.zs.length - 1; i >= 0; i--) { const z = d.zs[i]; z.t += dt * (d.zz ? 1 : 3);
      if (z.t > 2) { z.s.destroy(); d.zs.splice(i, 1); continue; }
      z.s.position.set(z.x + Math.sin(z.t * 2.4 + z.ph) * 12 * z.k + z.t * 26 * z.k, z.y - z.t * 55 * z.k); z.s.scale.set((0.28 + z.t * 0.22) * z.k); z.s.rotation = -0.25 + Math.sin(z.t * 2 + z.ph) * 0.18;
      z.s.alpha = Math.min(1, z.t * 4) * Math.min(1, (2 - z.t) * 1.2); }
  }
  // se revuelve sin despertar (chiste AB): le truena la burbuja, resopla, se voltea para el otro lado murmurando y vuelve a roncar
  function stirMouse(d, lines) {
    if (!lines) { d.stirred = 1; d.stirFl = flying; }
    d.stirT = 1.6; d.zs0 = 1; d.wk = lines ? 'rodo-dormido' : 'revuelve'; d.flip0 = d.flipS || 1;
    if (d.bub) { const g = d.bub.getGlobalPosition(), w = cam.toWorld ? cam.toWorld(g.x, g.y) : d.body.position; fx.burst('drop', w.x, w.y, 4, 160, {up: 90, life: 0.35, size: 0.25, drag: 0.8}); }
    SFX.snort(d.kind === 'boss' ? 0.75 : d.kind === 'small' ? 1.25 : 1);
    const L = lines || ['MMM…\n5 MINUTITOS\nMÁS…', 'ÑAM ÑAM…\nQUESITO…', '¡FUERA,\nMOSCA!…', 'ZZZ… NO\nHAY GATOS…'];
    d.zz = 0; say(d, L[Math.floor(Math.random() * L.length)], 1.5, 0.62); d.zz = 1;
  }
  function wakeMouse(d, quiet) {
    if (!d.zz) return; d.zz = 0;
    if (d.mask) { d.maskT = 0; SFX.snap(0.45); }   // ¡zas! el antifaz se le sube a la frente y sale volando
    if (d.bub) { const g = d.bub.getGlobalPosition(), w = cam.toWorld ? cam.toWorld(g.x, g.y) : d.body.position;
      if (!quiet) fx.burst('drop', w.x, w.y, 7, 280, {up: 140, life: 0.45, size: 0.32, drag: 0.8}); d.bub.destroy(); d.bub = null; }
    if (quiet) return;
    questProg('wake');
    d.wakeT = 0.8; d.teeterChk = 1; d.blinkAt = time + 1.2; SFX.wake(d.kind === 'boss' ? 0.7 : d.kind === 'small' ? 1.2 : 1);
    if (time - (sayT.wake || -9) > 1.2) { sayT.wake = time; setTimeout(() => { if (dyn.includes(d) && !d.dead) say(d, ['¡¿QUÉ?!\n¡¿QUÉ?!', '¡¿EH?!\n¡GATOS!', '¡NO ESTABA\nDORMIDO!', '¡¿QUIÉN\nHACE RUIDO?!'][Math.floor(Math.random() * 4)], 1.3, 0.75); }, 180); }
    // el grito despierta a los dormidos de al lado (en cadena, con un poquito de retraso)
    const p = d.body.position;
    for (const o of dyn) if (o.zz && o !== d && Math.hypot(o.body.position.x - p.x, o.body.position.y - p.y) < 650) setTimeout(() => { if (dyn.includes(o) && !o.dead) wakeMouse(o); }, 350 + Math.random() * 350);
  }
  // antifaz del dormilón: dormido se le levanta un poquito al revolverse (se asoma un ojo) y vuelve a bajar;
  // al despertar se le sube de golpe a la frente, rebota como liga y sale volando girando (lejos del gato)
  function animMask(d, dt) {
    const m = d.mask, R = d.r * 1.5;
    if (d.maskT == null) { const u = d.stirT > 0 ? Math.sin(Math.PI * Math.min(1, (1.6 - d.stirT) / 1.2)) : 0;
      m.y = (MASK_Y - 0.3 * u) * R; m.rotation = -0.35 * u; return; }
    const T = d.maskT += dt;
    if (T < 0.08) { const f = T / 0.08; m.y = (MASK_Y - 0.55 * f) * R; m.scale.set(0.5 * (1 + 0.12 * f), 0.5 * (1 - 0.25 * f)); m.rotation = 0; }
    else if (T < 0.55) { const u = T - 0.08, w = Math.exp(-u * 6) * Math.cos(u * 30); m.y = (MASK_Y - 0.55 - 0.08 * w) * R; m.scale.set(0.5 * (1 + 0.1 * w), 0.5 * (1 - 0.18 * w)); m.rotation = 0.14 * w; }
    else { const g = m.getGlobalPosition(), w = cam.toWorld ? cam.toWorld(g.x, g.y) : d.body.position, p = d.body.position;
      const side = flying && flying.body.position.x < p.x ? 1 : Math.random() < 0.5 ? -1 : 1;
      fx.debris(m.texture, w.x, w.y, side * (150 + Math.random() * 120), -(520 + Math.random() * 200), {size: 1 / 3, rot: d.sprite.rotation, vr: side * (6 + Math.random() * 4)});
      m.destroy(); d.mask = null; }
  }
  // ¿el ratón quedó en la ORILLA de su repisa? (sondea debajo de cada lado de las patas) → +1/−1 = lado sin piso; 0 = bien parado o en el aire
  function edgeSide(d) {
    const b = d.body, p = b.position; if (Math.hypot(b.velocity.x, b.velocity.y) > 0.6) return 0;
    const all = Composite.allBodies(engine.world).filter(o => o !== b && !o.isSensor && o.label !== 'mouse'), foot = p.y + d.r * 0.92 + 14;
    const has = dx => Query.point(all, {x: p.x + dx, y: foot}).length > 0;
    if (!has(0) && !has(-d.r * 0.4) && !has(d.r * 0.4)) return 0;   // no está parado en nada (o va cayendo)
    const L = has(-d.r - 20), Rr = has(d.r + 20);   // un pie fuera de la repisa (o repisa apenas más ancha que él)
    if (L && Rr) return 0;
    if (L !== Rr) return L ? 1 : -1;
    return flying && flying.body.position.x > p.x ? -1 : 1;   // pedestal angostito: se va de espaldas al gato
  }
  // tambaleo en la orilla tras el brinco del susto (chiste de AB): se ladea, manotea con temblor y… ¡se cae!
  function teeterMouse(d, dt) {
    const T = d.teeter, u = (T.t += dt) / 0.75;
    if (u < 1) { d.sprite.rotation += T.side * (0.06 + 0.3 * u * u) + Math.sin(T.t * 24) * 0.1 * (1 - u * 0.5); d.sprite.x += T.side * d.w * 0.06 * u; return; }
    d.teeter = null; const b = d.body; Sleeping.set(b, false);
    Body.setVelocity(b, {x: b.velocity.x + T.side * 2.6, y: b.velocity.y - 1.2}); Body.setAngularVelocity(b, T.side * 0.12);
    SFX.squeak(); d.wk = (d.wk || '') + '+orilla';
  }
  function animMouse(d, dt) {
    const t = time + d.ph, B = 1 / 1.5;
    let expr = 'normal', hop = 0;
    let fc = flying && !flying.fade ? flying.body : null;
    if (!fc && spell.run) { const mp = d.body.position; let bd = 900; // hechizo: miran (asustados) la bola de estambre que les cae más cerca
      for (const o of spell.run.balls) { const dd = Math.hypot(o.body.position.x - mp.x, o.body.position.y - mp.y); if (!o.fade && o.body.speed > 3 && dd < bd) { bd = dd; fc = o.body; } } }
    const near = fc && Math.hypot(fc.position.x - d.body.position.x, fc.position.y - d.body.position.y) < 650 && fc.speed > 3;
    // AB2: si va cayendo o rodando rápido, pone cara de susto y (una vez cada tanto) chilla
    const tumble = !d.ride && !d.body.isSleeping && d.body.speed > 4.5 && started > 1;
    if (tumble && time - (d.yelpT || -9) > 2.5 && d.body.velocity.y > 4) { d.yelpT = time; SFX.squeak(); }
    // charquito (agua de un frasco roto): si lo empujan y está parado sobre el agua, RESBALA (casi sin fricción) agitando los bracitos con cara de susto
    const slp = slipMouse(d, dt);
    // AB2: si algo le viene cayendo encima, mira hacia arriba con susto y se encoge (y chilla)
    const mp0 = d.body.position, dg = !d.ride && started > 1 && !tumble ? dyn.find(o => o !== d && o.mat !== 'mouse' && !o.dead && o.body.velocity.y > 3 && mp0.y - o.body.position.y > d.h * 0.4 && mp0.y - o.body.position.y < 600 && Math.abs(o.body.position.x - mp0.x) < 60 + o.w / 2) : null;
    d.cower = Math.max(0, Math.min(1, (d.cower || 0) + (dg ? dt * 9 : -dt * 4)));
    if (dg && time - (d.yelpT || -9) > 2.5) { d.yelpT = time; SFX.squeak(); }
    d.dg = dg;
    const sh = d.shock; let flinch = 0;
    if (sh) { sh.t += dt; if (sh.t > Math.max(sh.fl, sh.look)) d.shock = null; else if (sh.t > 0) flinch = sh.t < sh.fl ? 1 : 0; }
    d.cower = Math.max(d.cower, flinch ? Math.min(1, sh.t * 14) : 0);
    // tiznado (AB2): el ratón tose 2–3 veces echando humito por la boca (ojos apretados, se dobla hacia adelante)
    if (d.soot && d.sootT > 0.5 && d.sootT < 5 && !d.ride && !(d.cough > 0) && time > (d.coughAt || 0)) { d.cough = 0.42; d.coughAt = time + 1.1 + Math.random() * 0.9; SFX.cough(d.kind === 'boss' ? 0.6 : d.kind === 'small' ? 1.25 : 1); }
    let cgh = 0; if (d.cough > 0) { d.cough -= dt; cgh = Math.max(0, d.cough) / 0.42;
      if (cgh < 0.75 && !d.coughPuff) { d.coughPuff = 1; const p = d.body.position, a = d.body.angle, mx = -d.w * 0.12, my = d.h * 0.24; // boca (abajo al centro); la tos sale hacia los gatos (izquierda)
        const n0 = fx.parts.length; fx.burst('smoke', p.x + mx * Math.cos(a) - my * Math.sin(a), p.y + mx * Math.sin(a) + my * Math.cos(a), 4, 260, {dir: Math.PI + a - 0.15, spread: 0.6, up: 30, g: -50, drag: 4, life: 0.9, size: 0.26 + d.w / 1000, grow: 1.6});
        for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0x3E3840; fx.parts[i].maxA = 0.8; fx.parts[i].s.alpha = 0; } }
      if (d.cough <= 0) d.coughPuff = 0; }
    // mareado tras un golpazo (AB2): ojos cerrados, cabeza que se bambolea y 3 estrellitas girando sobre la cabeza
    let dz = 0; if (d.dizzyT > 0) { d.dizzyT -= dt; dz = Math.min(1, d.dizzyT / 0.4);
      if (!d.dz) d.dz = [0, 1, 2].map(() => { const st = new Sprite(dizzyTex); st.anchor.set(0.5); mDizzyC.addChild(st); return st; });
      const p = d.body.position, R = d.w * 0.42; d.dz.forEach((st, i) => { const a = time * 5 + i * Math.PI * 2 / 3, z = Math.sin(a);
        st.position.set(p.x + Math.cos(a) * R, p.y - d.h * 0.7 + z * R * 0.24); st.scale.set((0.3 + z * 0.07) * d.w / 110); st.alpha = (0.75 + z * 0.25) * dz; st.rotation = time * 4; });
      if (d.dizzyT <= 0) { d.dz.forEach(st => st.destroy()); d.dz = null; } }
    // mojado (agua de un frasco): se pone azulito, escurre gotitas y a los ~0.6 s se sacude como perrito salpicando
    let shk = 0; if (d.wet > 0) { d.wet = Math.max(0, d.wet - dt * 0.08);
      if (d.shakeAt && time > d.shakeAt && !d.ride && !tumble) { d.shakeAt = 0; d.shake = 0.7; SFX.shake(d.kind === 'boss' ? 0.7 : d.kind === 'small' ? 1.2 : 1); }
      const p = d.body.position;
      if (d.shake > 0) { d.shake -= dt; shk = Math.sin(Math.max(0, d.shake) / 0.7 * Math.PI);
        for (let j = 0; j < 2; j++) if (Math.random() < dt * 40 * shk) { const sd = Math.random() < 0.5 ? -1 : 1; fx.burst('drop', p.x + sd * d.w * 0.45, p.y - d.h * (0.1 + Math.random() * 0.3), 1, 420, {dir: (sd < 0 ? Math.PI : 0) - sd * 0.45, spread: 0.8, up: 140, life: 0.6, size: 0.6, drag: 0.6}); }
        if (d.shake <= 0) d.wet *= 0.25; }
      else if (Math.random() < dt * 3 * d.wet) fx.burst('drop', p.x + (Math.random() - 0.5) * d.w * 0.6, p.y + d.h * 0.35, 1, 20, {up: 0, life: 0.6, size: 0.32, drag: 0.5}); // escurre
      if (!d.soot && !d.zapFlash) { const v = Math.min(1, d.wet * 1.6) * 0.5, rC = Math.round(255 - 80 * v), gC = Math.round(255 - 35 * v); d.sprite.tint = (rC << 16) | (gC << 8) | 255; }
      if (d.wet <= 0 && !d.soot && !d.zapFlash) d.sprite.tint = 0xFFFFFF; }
    // empolvado (AB2: el cerdo que aguanta una buena caída se sacude): ya quieto tras ~0.7 s, se sacude como perrito y
    // suelta nubecitas de polvo del color del mundo a los lados (no si está mojado: esa sacudida ya va arriba)
    if (d.dusty && !(d.wet > 0)) { const p = d.body.position;
      if (!(d.dshake > 0) && time > d.dustAt && d.body.speed < 0.6 && !d.ride && !tumble && !d.zz && !(d.dizzyT > 0)) { d.dshake = 0.6; dustyN++; SFX.shake(d.kind === 'boss' ? 0.75 : d.kind === 'small' ? 1.3 : 1.1); }
      else if (time > d.dustAt + 4) d.dusty = 0;   // nunca se quedó quieto: se olvida
      if (d.dshake > 0) { d.dshake -= dt; shk = Math.max(shk, Math.sin(Math.max(0, d.dshake) / 0.6 * Math.PI));
        for (let j = 0; j < 2; j++) if (Math.random() < dt * 22 * shk) { const sd = Math.random() < 0.5 ? -1 : 1;
          fx.burst('smoke', p.x + sd * d.w * 0.4, p.y - d.h * (0.05 + Math.random() * 0.3), 1, 150, {dir: sd < 0 ? Math.PI : 0, spread: 0.7, up: 30, g: -40, drag: 3, life: 0.55, size: 0.34 * d.w / 100, grow: 1.7, tint: bgTheme === 'garden' ? 0xE6D8BC : dustTint(ground) ?? 0xE2D8CA}); }
        if (d.dshake <= 0) d.dusty = 0; } }
    // ratón con cuetes (AB2: el cerdo con TNT): si un gato pasa cerca o algo le cae, entra en PÁNICO: voltea a su mecha y al gato, suda y tiembla
    if (d.tnt) { const pn = near || dg || tumble || (sh && sh.t > 0) || d.aimK > 0.3;   // también cuando le apuntan
      d.panic = Math.max(0, Math.min(1, (d.panic || 0) + (pn ? dt * 6 : -dt * 1.5)));
      if (pn && !d.panicked) { d.panicked = 1; if (time - (d.yelpT || -9) > 1) { d.yelpT = time; SFX.squeak(); } }
      if (!pn && d.panic <= 0) d.panicked = 0; }
    // DORMIDO: cualquier susto lo despierta (gato que pasa cerca, algo que le cae, golpe, explosión, vecino que hace puf, agua…)
    const fcd = fc ? Math.hypot(fc.position.x - d.body.position.x, fc.position.y - d.body.position.y) : 1e9;
    // CASI LE DA (AB2): el gato pasa zumbando a un pelo sin tocarlo → aprieta los ojos y se agacha mientras pasa; ya que se fue,
    // le salta una gota de sudor, resopla "¡UF!" y luego se burla. Si el gato le pega o lo mueve, no hay alivio. Una vez por tiro.
    let nmDuck = 0;
    if (!d.zz && !d.ride && fc && flying && fc === flying.body && fc.speed > 6 && fcd < d.w / 2 + CAT_R + 120 && (!d.nm || d.nm.fl !== flying) && state === 'flying') d.nm = {fl: flying, life: d.life, t: 0, x: fc.position.x};
    if (d.nm && !d.nm.spent) { const nm = d.nm; nm.t += dt;
      if (d.life < nm.life - 0.01 || d.body.speed > 1.5 || tumble || d.zz || d.hurt > 0 || d.wakeT > 0 || d.stirT > 0 || d.teeter || d.dizzyT > 0) nm.spent = 1;   // le dio, lo movió o ya tiene su propio chiste (despertó, se tambalea)
      else if (!nm.at) { if (!flying || flying !== nm.fl || flying.fade || flying.hit && fcd > 260 || fcd > 360) nm.at = time + Math.max(0.3, 0.45 - nm.t); else { nmDuck = 1; d.cower = Math.max(d.cower, Math.min(1, nm.t * 12)); } }
      else if (time > nm.at) { nm.spent = 1; phew(d, nm.x); }
      else { nmDuck = 1; d.cower = Math.max(d.cower, 0.85); } }
    if (d.tntFear && (aimNerv <= 0.05 || state !== 'ready')) d.tntFear = 0;
    { const I = Math.max(d.tntFear ? aimNerv : 0, d.boxFear || 0); if (I > 0) { d.cower = Math.max(d.cower, 0.7 * I); d.tntShiv = Math.sin(time * 52) * d.w * 0.025 * I; } else d.tntShiv = 0; }   // junto a los cuetes: encogido y temblando   // sigue agachado, con los ojos apretados, un ratito después de que pasó (AB2: no se atreve a mirar)
    if (d.phewT > 0) { d.phewT -= dt; if (d.phewT <= 0) { d.laugh = 0.9; } }   // y se ríe (la burla con globo ya la dicen al terminar el turno)
    if (d.zz) { let why = fc && fc.speed > 3 && fcd < 420 && !(d.stirFl === flying && fcd > 200) ? 'gato' : dg ? 'cae' : tumble ? 'rueda' : sh && sh.t > 0 ? 'susto' : d.hurt > 0 ? 'golpe' : d.infl ? 'globo' : slp > 0.2 ? 'resbala' : d.wet > 0.3 ? 'agua' : d.soot ? 'hollin' : d.dizzyT > 0 ? 'mareo' : '';
      // sueño pesado (chiste AB): la 1.ª vez que lo empujan y RUEDA/se desliza sin lastimarse, sigue roncando mientras rueda;
      // al detenerse se revuelve, se voltea y murmura. Si rueda más de 2.5 s, o la 2.ª vez, o se lastima, despierta.
      if (why === 'rueda' && !(d.rollZ >= 2) && !(d.hurt > 0) && !(d.dizzyT > 0) && (d.rollT = (d.rollT || 0) + dt) < 2.5) { d.rollZ = 1; d.rollSet = 0; why = ''; }
      if (!why && d.rollZ === 1 && !tumble && (d.rollSet += dt) > 0.35) { d.rollZ = 2; stirMouse(d, ['¿TEMBLÓ?…\nZZZ…', 'QUÉ CAMA\nTAN MOVIDA…', 'MMM… NO ME\nMEZAN…', 'ZZZ… OTRO\nRATITO…']); }
      // susto LEJANO (un puf o un tronido a lo lejos, sin sacudida): la 1.ª vez solo se revuelve y refunfuña; el 2.º susto sí lo despierta
      if (why === 'susto' && (sh === d.stirSh || (!d.stirSh && !sh.fl && Math.hypot(sh.x - d.body.position.x, sh.y - d.body.position.y) > 350))) { why = '';
        if (!d.stirSh) { d.stirSh = sh; stirMouse(d, ['¿EH?… ¿QUÉ\nTRONÓ?… ZZZ…', 'MMM… ESOS\nVECINOS…', 'ZZZ… ¡SHHH!…\nZZZ…', 'QUE ALGUIEN\nCONTESTE…']); d.wk = 'tronido-lejos'; } }
      if (why === 'gato' && !d.stirred && fcd > 200) stirMouse(d);   // 1.ª vez que un gato le pasa de lejitos: se revuelve, refunfuña y sigue dormido
      else if (why) { d.wk = why; wakeMouse(d); } }
    if (d.stirT > 0) d.stirT -= dt;
    if (d.zz && laughAll > 100) wakeMouse(d, true);   // perdiste (no la risita de cada turno): hasta el dormilón despierta a burlarse
    if (d.zz) sleepMouse(d, dt, t);
    if (d.mask) animMask(d, dt);
    if (d.zs && d.zs.length) animZ(d, dt);
    if (d.wakeT > 0) d.wakeT -= dt;
    if (d.teeterChk && d.wakeT <= 0.25) { d.teeterChk = 0; const side = edgeSide(d); if (side) { d.teeter = {side, t: 0}; say(d, ['¡UY, UY,\nUY…!', '¡AY, NO,\nNO, NO!', '¡WOOO-\nOOAH!'][Math.floor(Math.random() * 3)], 1, 0.7); } }
    if (d.teeter) teeterMouse(d, dt);
    if (d.zz) expr = 'sleep';
    else if (d.infl) expr = 'scared';                                               // hechizo ¡RATONES GLOBO!: cara de pánico mientras se infla
    else if (flinch || nmDuck || cgh > 0.2 || shk > 0.15) expr = 'flinch';
    else if (d.phewT > 0) { expr = 'scared'; const u = (0.55 - d.phewT) / 0.3; if (u < 1) hop = Math.sin(u * Math.PI) * d.h * 0.12; }  // brinquito del susto que ya pasó
    else if (d.hurt > 0 || d.wakeT > 0 || d.teeter || near || tumble || dg || slp > 0.2 || (sh && sh.t > 0) || d.panic > 0.3 || d.boxFear > 0.3 || (aimNerv > 0.35 && !d.ride && !d.enter)) expr = 'scared';
    else if (dz > 0) expr = (time * 7 | 0) % 2 ? 'dizzy2' : 'dizzy'; // ojos en espiral que giran
    else if (d.laugh > 0 || laughAll > 0) {
      d.laugh -= dt; expr = 'laugh';
      if (d.body.isSleeping) hop = Math.abs(Math.sin(t * 13)) * 9; // brinquitos de risa
    } else {
      if (time > d.tauntAt && (state === 'ready' || state === 'loading')) { d.laugh = 1.1; d.tauntAt = time + 5 + Math.random() * 6; }
      if (time > d.blinkAt) { expr = 'blink'; if (time > d.blinkAt + 0.13) d.blinkAt = time + 1.5 + Math.random() * 3.5; }
    }
    if (d.glare) { if (d.zz) { d.glare = null; if (d.paws) d.paws.visible = false; if (d.glSp) d.glSp.visible = false; } else { const ge = animGlare(d, dt); if (ge) expr = ge; } }
    // golpeado (AB2): con 2/3 y 1/3 de vida le sale curita, ojo morado y el gorro se abolla y queda chueco
    const bz = d.life < d.max * 0.34 ? 2 : d.life < d.max * 0.67 ? 1 : 0;
    if (bz > d.bz) { const p = d.body.position;
      // muy golpeado: el gorro (dedal / bellota / casco de minero) sale volando, como los cascos de los cerdos de AB2
      if (bz >= 2 && (d.kind !== 'small' || d.hat) && d.hat !== 'none') hatOff(d);
      d.bz = bz; d.mt = mouseFaces(d.kind, d.r, d.hat, bz);
      fx.burst('star', p.x, p.y - d.w * 0.5, 5 + bz * 2, 300, {up: 160, size: 0.45, life: 0.5, drag: 2}); if (d.kind !== 'small' || d.hat) SFX.hit('can', 0.4 + bz * 0.2); }
    const tx = d.mt[expr]; if (d.sprite.texture !== tx) d.sprite.texture = tx;
    // pupilas: miran al gato en vuelo; si no, al gato de la resortera, con miradas de reojo de vez en cuando
    d.pup.normal.visible = expr === 'normal'; d.pup.scared.visible = expr === 'scared';
    if (expr === 'normal' || expr === 'scared') {
      const mp = d.body.position; let tgt = d.dg ? d.dg.body.position : d.shock && d.shock.t > 0 ? d.shock : goldEye && !d.tnt ? goldEye : fc ? fc.position : d.aimLook || (onSling ? onSling.sprite.position : null), lx = -1, ly = 0;
      if (time > d.glanceAt) { d.glance = {x: Math.random() * 2 - 1, y: Math.random() * 1.4 - 0.9, until: time + 0.6 + Math.random() * 0.8}; d.glanceAt = time + 3 + Math.random() * 5; }
      if (d.tnt && d.glance && !d.glance.fz && Math.random() < 0.5) Object.assign(d.glance, {x: -0.95, y: -0.15, fz: 1}); // de reojo a su mecha, nervioso
      if (d.glance && time > d.glance.until) d.glance = null;
      if (d.panic > 0.3 && (time * 2.6 + d.ph) % 1 < 0.45) { tgt = null; d.glance = {x: -0.97, y: -0.1, until: time + 0.05, fz: 1}; } // pánico: mecha → gato → mecha
      if (tgt && (fc || d.dg || d.shock || d.aimLook || !d.glance) && !(d.panic > 0.3 && d.glance)) { const dx = tgt.x - mp.x, dy = tgt.y - mp.y, L = Math.hypot(dx, dy) || 1, a = -d.body.angle;
        lx = (dx * Math.cos(a) - dy * Math.sin(a)) / L; ly = (dx * Math.sin(a) + dy * Math.cos(a)) / L; }
      else if (d.glance) { lx = d.glance.x; ly = d.glance.y; }
      const k = Math.min(1, dt * (fc ? 14 : d.aimLook ? 11 : 6)); d.look.x += (lx - d.look.x) * k; d.look.y += (ly - d.look.y) * k;
      const R = d.w / 2 * 1.5, sc = expr === 'scared';
      d.pup[expr].position.set(d.look.x * R * (sc ? 0.15 : 0.1), (sc ? -0.16 : -0.09) * R + d.look.y * R * (sc ? 0.2 : 0.13));
    }
    if (d.beam) { // la lamparita del casco alumbra hacia donde mira (sigue al gato como reflector); parpadea un poco
      const ang = Math.atan2(d.look.y * 0.8, d.look.x), cur = d.beam.cone.rotation, da = Math.atan2(Math.sin(ang - cur), Math.cos(ang - cur)); d.beam.cone.rotation = cur + da * Math.min(1, dt * 8);
      d.beam.cone.alpha = (expr === 'sleep' ? 0.18 : expr === 'blink' || expr === 'laugh' ? 0.55 : 0.8) * (0.9 + 0.1 * Math.sin(t * 23) * Math.sin(t * 7.3)); }
    if (d.fuse) { const f = d.fuse, fl = 0.75 + 0.25 * Math.sin(t * 41) * Math.sin(t * 17); f.scale.set((0.35 + 0.15 * fl) * d.r / 44); f.alpha = 0.7 + 0.3 * fl;   // la mecha chisporrotea
      if (d.panic > 0) { f.scale.x *= 1 + 0.5 * d.panic; f.scale.y *= 1 + 0.5 * d.panic; }
      if (d.panic > 0.3 && Math.random() < dt * 7) { const p = d.body.position, sd = Math.random() < 0.5 ? -1 : 1; // gotas de sudor que salen volando de la frente
        fx.burst('drop', p.x + sd * d.w * 0.3, p.y - d.h * 0.42, 1, 170, {dir: -Math.PI / 2 + sd * 0.9, spread: 0.4, up: 60, life: 0.45, size: 0.3, drag: 0.8}); }
      if (Math.random() < dt * (9 + 25 * (d.panic || 0))) { const g = f.getGlobalPosition(), w = cam.toWorld ? cam.toWorld(g.x, g.y) : null; if (w) fx.burst('flame', w.x, w.y, 1, 120, {up: 80, size: 0.25, life: 0.3, g: 200}); } }
    const br = d.zz ? Math.sin(t * 1.9) * 0.055 : Math.sin(t * 2.6) * 0.03, sq = expr === 'scared' ? 0.06 : 0;   // dormido: respira hondo y lento
    const cw = d.cower * 0.16; // encogido: más ancho y chaparro, pegado al piso
    d.sprite.scale.set(B * (1 - br * 0.6 - sq * 0.5 + cw * 0.7), B * (1 + br + sq - cw));
    if (d.tntShiv) d.sprite.x += d.tntShiv;
    if (d.stirT > 0 || d.flipS) { const u = 1.6 - Math.max(0, d.stirT || 0), f = Math.min(1, Math.max(0, (u - 0.18) / 0.42));   // se voltea para el otro lado (y así se queda hasta despertar)
      if (d.stirT > 0) { d.flipS = (d.flip0 || 1) * Math.cos(Math.PI * f); const j = Math.sin(Math.PI * f); d.sprite.y -= j * d.h * 0.12; d.sprite.scale.y *= 1 - 0.08 * j; d.sprite.x += Math.sin(u * 38) * 2.5 * Math.max(0, 1 - u / 0.25); }
      if (!d.zz) d.flipS = 0; else d.sprite.scale.x *= d.flipS; }
    d.sprite.y += cw * d.h * 0.4;
    if (flinch) { const k = 1 - sh.t / sh.fl; d.sprite.x += sh.side * (Math.min(1, sh.t * 20) * 6 + Math.sin(time * 70) * 3 * k); } // se hace para atrás y tiembla
    if (d.panic > 0.05) { d.sprite.x += Math.sin(time * 63) * 2.2 * d.panic; d.sprite.y += Math.sin(time * 47) * 1.2 * d.panic; } // tiembla de miedo
    if (aimNerv > 0.05 && !d.zz && !d.ride && !d.enter) { const k = aimNerv * (d.w / 100 + 0.4); d.sprite.x += Math.sin(time * 58 + d.ph * 9) * 1.3 * k; d.sprite.y += Math.sin(time * 41 + d.ph * 5) * 0.6 * k;   // nervioso: tiembla tantito
      if (d.aimEp !== aimEp && aimNerv > 0.5) { d.aimEp = aimEp; d.aimSwAt = time + 0.1 + Math.random() * 0.7; }
      if (d.aimSwAt && time > d.aimSwAt) { d.aimSwAt = 0; aimSweat(d); } }
    if (d.gulpT > 0) { d.gulpT -= dt; const k = Math.sin(Math.max(0, d.gulpT) / 0.3 * Math.PI); d.sprite.scale.y *= 1 - 0.08 * k; d.sprite.scale.x *= 1 + 0.05 * k; d.sprite.y += k * d.h * 0.04; }   // traga saliva
    if (dz > 0) d.sprite.rotation += Math.sin(time * 6.5) * 0.12 * dz; // bamboleo
    if (d.jig) { const j = d.jig; j.t += dt; const w = j.a * Math.exp(-j.t * 7) * Math.cos(j.t * 30), sx = j.vert ? 1 : -1; // gelatina
      d.sprite.scale.x *= 1 + w * sx; d.sprite.scale.y *= 1 - w * sx; if (j.vert) d.sprite.y += w * d.h * 0.3; if (j.t > 0.7) d.jig = null; }
    if (slp > 0) { d.sprite.rotation += (Math.sin(time * 17) * 0.2 - d.slipDir * 0.12) * slp; d.sprite.scale.x *= 1 + 0.05 * Math.sin(time * 34) * slp; } // resbalón: se echa para atrás y manotea
    if (shk > 0) { d.sprite.rotation += Math.sin(time * 50) * 0.22 * shk; d.sprite.scale.x *= 1 + 0.07 * Math.sin(time * 50 + 1.3) * shk; } // sacudida de perrito
    if (cgh > 0) { const k = Math.sin((1 - cgh) * Math.PI); d.sprite.scale.x *= 1 + 0.1 * k; d.sprite.scale.y *= 1 - 0.12 * k; d.sprite.x -= 7 * k; d.sprite.y += 0.06 * k * d.h; } // espasmo de tos
    if (d.wakeT > 0.25) { const u = (0.8 - d.wakeT) / 0.55; hop += Math.sin(u * Math.PI) * d.h * 0.6; d.sprite.scale.y *= 1 + 0.12 * Math.sin(u * Math.PI); d.sprite.scale.x *= 1 - 0.08 * Math.sin(u * Math.PI); }   // brinco del susto al despertar
    d.sprite.y -= hop + br * d.h * 0.25;
    if (d.infl) balloonLook(d);
  }
  // el gorro (dedal / bellota / casco / corona) sale volando girando; k = escala del ratón (inflado por ¡RATONES GLOBO!)
  function hatOff(d, k = 1, up = 1) {
    const p = d.body.position, which = d.kind === 'boss' ? 'crown' : d.hat || 'thimble', a = d.body.angle - Math.PI / 2, o = d.r * k * (which === 'crown' ? 0.82 : 0.62);
    const side = flying && flying.body.position.x < p.x ? 1 : Math.random() < 0.5 ? -1 : 1;
    fx.debris(hatTex(which, d.r), p.x + Math.cos(a) * o, p.y + Math.sin(a) * o, side * (180 + Math.random() * 160), -(620 + Math.random() * 260) * up, {size: 1 / 1.5, rot: d.body.angle, vr: side * (7 + Math.random() * 5)});
    d.hat = 'none'; if (d.beam) { d.beam.visible = false; d.beam = null; } SFX.hit('can', 0.9);
    d.mt = mouseFaces(d.kind, d.r, d.hat, d.bz);
  }
  // haz de la lámpara de minero (cono que apunta a +x, se desvanece) y resplandor del foquito
  const beamTex = canvasTex(320, 160, k => { const g = k.createLinearGradient(0, 0, 320, 0); g.addColorStop(0, 'rgba(255,240,170,0.55)'); g.addColorStop(0.35, 'rgba(255,230,150,0.22)'); g.addColorStop(1, 'rgba(255,220,140,0)');
    k.fillStyle = g; k.beginPath(); k.moveTo(0, 74); k.lineTo(320, 0); k.lineTo(320, 160); k.lineTo(0, 86); k.closePath(); k.fill();
    const g2 = k.createLinearGradient(0, 0, 200, 0); g2.addColorStop(0, 'rgba(255,255,230,0.5)'); g2.addColorStop(1, 'rgba(255,255,230,0)'); k.fillStyle = g2; k.beginPath(); k.moveTo(0, 77); k.lineTo(200, 45); k.lineTo(200, 115); k.lineTo(0, 83); k.closePath(); k.fill(); });
  const lampGlowTex = canvasTex(120, 120, k => { const g = k.createRadialGradient(60, 60, 0, 60, 60, 60); g.addColorStop(0, 'rgba(255,250,210,0.95)'); g.addColorStop(0.25, 'rgba(255,225,140,0.45)'); g.addColorStop(1, 'rgba(255,200,100,0)'); k.fillStyle = g; k.fillRect(0, 0, 120, 120); });
  // puntito del rastro (AB2): bolita de humo blanca con sombra y contorno fino oscuro → se lee también sobre el azulejo blanco y el cielo claro
  const dotTex = canvasTex(40, 40, k => { k.fillStyle = 'rgba(50,34,70,0.30)'; k.beginPath(); k.arc(22, 23, 15, 0, Math.PI * 2); k.fill();
    k.fillStyle = 'rgba(55,40,80,0.62)'; k.beginPath(); k.arc(19, 19, 15.5, 0, Math.PI * 2); k.fill();
    k.fillStyle = ART.rad(k, 15, 14, 0, 18, [[0, '#FFFFFF'], [0.6, '#FBF8FF'], [1, '#DCD3E6']]); k.beginPath(); k.arc(19, 19, 13.4, 0, Math.PI * 2); k.fill();
    k.fillStyle = 'rgba(255,255,255,0.95)'; k.beginPath(); k.ellipse(15, 14, 4.2, 3, -0.6, 0, Math.PI * 2); k.fill(); }, 2);
  const flyTex = n => CATS[n].flyImg ? catT[n].fly : catT[n].angry;

  // gatos en espera (sobre la barra, a la izquierda de la resortera)
  // con más de 3 gatos en la fila se juntan (para que quepan todos en la vista de la resortera)
  const slotX = (i, n = queue.length) => SLING.x - 330 - i * (n <= 3 ? 145 : Math.max(80, 290 / (n - 1)));
  const queue = []; let qid = 0;
  // los gatos de la fila se sobresaltan con los estruendos (explosión, clavado, el jefe que cae): brinquito nervioso,
  // cara de enojo y un temblorcito; los más cercanos al estruendo reaccionan primero (como los pájaros de AB2)
  // En La Guarida (sótano) los estruendos sacuden el techo: cae polvo y piedritas desde arriba de la vista y los focos se columpian
  const gritTex = canvasTex(24, 24, k => { k.fillStyle = '#4A3A2C'; k.beginPath(); k.moveTo(4, 8); k.lineTo(14, 3); k.lineTo(21, 10); k.lineTo(16, 20); k.lineTo(6, 18); k.closePath(); k.fill(); k.fillStyle = '#7A6450'; k.fillRect(8, 7, 6, 4); });
  fx.T.grit = [gritTex];
  function ceilingDust(x, power) {
    const top = cam.toWorld(0, 0).y - 30, w = Math.min(1600, app.screen.width / cam.zoom), n0 = fx.parts.length;
    fx.burst('smoke', x, top, Math.round(6 + 6 * power), 60, {up: -40, g: 90, drag: 1.2, life: 2.2, size: 0.55, grow: 1.6, w, h: 40});
    for (let i = n0; i < fx.parts.length; i++) { const p = fx.parts[i]; p.s.tint = [0xA89482, 0x8E7C6C, 0xC2B2A2][i % 3]; p.delay = 0.08 + Math.random() * 0.5; p.s.alpha = 0; p.maxA = 0.55; }
    const n1 = fx.parts.length;
    fx.burst('grit', x, top, Math.round(10 + 12 * power), 80, {up: -60, drag: 0.3, life: 1.8, size: 1.9, w, h: 30});
    for (let i = n1; i < fx.parts.length; i++) { const p = fx.parts[i]; p.delay = Math.random() * 0.7; p.s.alpha = 0; p.maxA = 1; }
  }
  // marca de enojo de manga (💢): 4 corchetes rojos con contorno blanco, sobre la cabeza del gato que se enoja
  const grrTex = canvasTex(64, 64, k => { k.translate(32, 32); k.lineCap = 'round';
    for (const [w, c] of [[13, '#FFFFFF'], [7, '#E8322A']]) { k.lineWidth = w; k.strokeStyle = c;
      for (let i = 0; i < 4; i++) { k.save(); k.rotate(i * Math.PI / 2 + Math.PI / 4); k.beginPath(); k.moveTo(-9, -22); k.quadraticCurveTo(-6, -8, -18, -6); k.moveTo(9, -22); k.quadraticCurveTo(6, -8, 18, -6); k.stroke(); k.restore(); } } });
  let grrN = 0;
  // AB2: cuando los ratones se burlan de un tiro fallido, los gatos de las cartas se desinflan (ojos cerrados) y niegan con la cabeza…
  // y luego se ENOJAN: cara de enojo, brinquito con temblor de coraje y 💢 en la esquina (escalonado, de izquierda a derecha) + gruñido
  // festejo en las CARTAS (AB2: los pájaros que esperan brincan de gusto cuando cae un cerdo). La fila del piso ya festejaba,
  // pero durante el juego está oculta tras el mazo → aquí: cada carta de gato (de izq. a der.) se agacha, brinca con ojitos
  // felices cerrados y aterriza con rebote. Un estruendo (jolt) o el enojo (grr) mandan más; se usa la carta → se cancela.
  let joyN = 0;
  // notita ♪ (blanca con contorno oscuro; se tiñe de color) y chispita para el festejo de las cartas
  const noteTex = canvasTex(56, 72, k => { k.lineJoin = 'round'; k.lineCap = 'round';
    const path = () => { k.beginPath(); k.ellipse(18, 56, 12, 9, -0.45, 0, Math.PI * 2); k.moveTo(28, 54); k.lineTo(28, 10); k.quadraticCurveTo(36, 22, 48, 26); k.quadraticCurveTo(44, 34, 30, 30); };
    path(); k.lineWidth = 12; k.strokeStyle = '#2A170B'; k.stroke(); k.fillStyle = '#2A170B'; k.fill();
    k.beginPath(); k.ellipse(18, 56, 9, 6.5, -0.45, 0, Math.PI * 2); k.fillStyle = '#FFFFFF'; k.fill();
    k.beginPath(); k.moveTo(28, 52); k.lineTo(28, 12); k.quadraticCurveTo(36, 24, 46, 27); k.lineWidth = 5; k.strokeStyle = '#FFFFFF'; k.stroke(); });
  const twinkTex = canvasTex(40, 40, k => { k.translate(20, 20); k.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 4.5 : 18; k.lineTo(Math.cos(a) * r, Math.sin(a) * r); } k.closePath();
    k.fillStyle = '#FFFFFF'; k.fill(); k.lineWidth = 3; k.strokeStyle = 'rgba(42,23,11,0.8)'; k.stroke(); });
  const NOTE_COL = [0xFFD54A, 0x7FD8FF, 0xFF8FC0, 0x9BE07A];
  function cardNotes(c) {   // en el punto alto del brinco: una ♪ que sube meciéndose + 3 chispitas que saltan de las orillas
    c.nts = c.nts || [];
    const n = new Sprite(noteTex); n.anchor.set(0.5); n.tint = NOTE_COL[(c.qid + joyN) % NOTE_COL.length]; const sd = (c.qid + joyN) % 2 ? 1 : -1;
    n.position.set(sd * CARD_W * 0.3, -CARD_H * 0.32); c.addChild(n); c.nts.push({s: n, t: 0, life: 0.9, vx: sd * 30, vy: -150, note: 1, sd});
    for (let i = 0; i < 3; i++) { const sp = new Sprite(twinkTex), a = -Math.PI / 2 + (i - 1) * 0.9 + (Math.random() - 0.5) * 0.3; sp.anchor.set(0.5); sp.tint = i === 1 ? 0xFFF3A0 : 0xFFE36A;
      sp.position.set(Math.cos(a) * CARD_W * 0.36, -CARD_H * 0.08 + Math.sin(a) * CARD_H * 0.3); c.addChild(sp);
      c.nts.push({s: sp, t: -i * 0.04, life: 0.45, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140, note: 0}); }
  }
  function updateCardNotes(c, dt) {
    for (let i = c.nts.length - 1; i >= 0; i--) { const o = c.nts[i]; o.t += dt; const s = o.s;
      if (o.t >= o.life || s.destroyed) { if (!s.destroyed) s.destroy(); c.nts.splice(i, 1); continue; }
      if (o.t < 0) { s.visible = false; continue; } s.visible = true; const u = o.t / o.life;
      s.x += o.vx * dt; s.y += o.vy * dt;
      if (o.note) { o.vy *= 1 - dt * 1.2; s.rotation = Math.sin(o.t * 9) * 0.28 * o.sd; s.scale.set((o.t < 0.12 ? 0.3 + 0.8 * o.t / 0.12 : o.t < 0.2 ? 1.1 - 0.1 * (o.t - 0.12) / 0.08 : 1) * 0.85); s.alpha = u > 0.6 ? 1 - (u - 0.6) / 0.4 : 1; }
      else { o.vx *= 1 - dt * 5; o.vy *= 1 - dt * 5; s.rotation += dt * 5; s.scale.set(Math.sin(u * Math.PI) * 0.95); s.alpha = 1; } }
  }
  function joyQueue() {
    if (deckA < 0.5 || state === 'lose') return; let j = 0;
    for (const c of [...cards.values()].sort((a, b) => a.qid - b.qid)) if (!c.spell && !c.gone && !c.grr && !(c.joy && c.joy.t < 0.45)) c.joy = {t: -0.08 * j++ - 0.12};
    if (j) joyN++;
  }
  function grrQueue() {
    if (deckA < 0.5 || state === 'win' || state === 'lose') return; let j = 0;
    for (const c of [...cards.values()].sort((a, b) => a.qid - b.qid)) if (!c.spell && !c.gone && !c.grr) c.grr = {t: -0.14 * j, i: j++};
    if (j) grrN++;
    if (!slingGrr) slingGrr = {t: -0.3, who: null};   // y el de la resortera también (si todavía va brincando a la bolsa, espera a que llegue)
  }
  // el gato de la RESORTERA ante la burla (AB2: el pájaro en la liga frunce, se infla de coraje y resopla): se agacha y niega con ojos
  // cerrados, luego se esponja con cara de enojo, tiembla, resopla vapor por las orejas y sale el 💢 sobre su cabeza
  let slingGrr = null, slingGrrN = 0;
  function slingGrrEnd(q) { if (slingGrr?.mk) slingGrr.mk.destroy(); if (q && q.sprite && !q.sprite.destroyed) { const t = catT[q.name].angry; q.sprite.texture = t.tex; q.sprite.anchor.set(t.ax, t.ay); } slingGrr = null; }
  function slingGrrUpdate(dt) {   // devuelve [dy, escalaX, escalaY, rot, dx] para el gato en la bolsa
    const g = slingGrr, q = onSling; if (!g) return null;
    if (!q || state === 'win' || state === 'lose' || flying) { slingGrrEnd(null); return null; }
    if (g.who && g.who !== q) { slingGrrEnd(g.who); return null; }        // lo cambiaron por otra carta
    if (q.hop) return null;
    if (sling.aiming || sling.held) { slingGrrEnd(q); return null; }     // el jugador ya está apuntando: se le olvida
    g.who = q; g.t += dt; const ct = catT[q.name], T = tt => { if (q.sprite.texture !== tt.tex) { q.sprite.texture = tt.tex; q.sprite.anchor.set(tt.ax, tt.ay); } };
    if (g.t < 0) return null;
    if (g.t < 0.45) { const k = Math.sin(g.t / 0.45 * Math.PI); T(ct.blink);                   // se desinfla y niega
      return [k * 7, 1 + 0.05 * k, 1 - 0.09 * k, Math.sin(g.t * 30) * 0.12 * k, 0]; }
    const u = g.t - 0.45, p = sling.pouch, f = Math.max(1, 34 / (cam.zoom * CAT_R)); T(ct.angry);   // f: con la vista alejada el 💢 y el vapor crecen para leerse
    if (!g.mk) { g.mk = new Sprite(grrTex); g.mk.anchor.set(0.5); slingCat.addChild(g.mk); slingGrrN++; SFX.growl(['omi', 'mako', 'miu'].indexOf(q.name));
      for (const sx of [-1, 1]) fx.burst('smoke', p.x + sx * CAT_R * 0.75, p.y - CAT_R * 1.0, 3, 160 * f, {dir: sx > 0 ? -0.55 : Math.PI + 0.55, spread: 0.5, up: 60 * f, g: -80, drag: 4, life: 0.5, size: 0.2 * f, grow: 1.6, w: 6, h: 6}); }
    if (!g.puff2 && u > 0.5) { g.puff2 = 1; for (const sx of [-1, 1]) fx.burst('smoke', p.x + sx * CAT_R * 0.75, p.y - CAT_R * 1.0, 2, 120 * f, {dir: sx > 0 ? -0.55 : Math.PI + 0.55, spread: 0.5, up: 50 * f, g: -80, drag: 4, life: 0.45, size: 0.16 * f, grow: 1.6, w: 6, h: 6}); }
    g.mk.position.set(p.x + CAT_R * (0.5 + 0.3 * f), p.y - CAT_R * (0.8 + 0.35 * f));
    const ms = (u < 0.12 ? 0.3 + 1.1 * u / 0.12 : u < 0.2 ? 1.4 - 0.4 * (u - 0.12) / 0.08 : 1 + Math.sin(u * 26) * 0.08 * Math.max(0, 1 - u)) * CAT_R * 0.95 * f / 64;
    g.mk.scale.set(ms); g.mk.alpha = u > 1.15 ? Math.max(0, 1 - (u - 1.15) / 0.25) : 1;
    if (u > 1.4) { slingGrrEnd(q); return null; }
    const b = u < 0.32 ? Math.sin(u / 0.32 * Math.PI) : 0, sh = Math.max(0, 1 - u / 0.8);   // brinco esponjado + temblor de coraje
    return [-b * 22, 1 + b * 0.1, 1 + b * 0.12, Math.sin(time * 48) * 0.05 * sh, Math.sin(time * 64) * 3 * sh];
  }
  // ESFUERZO AL ESTIRAR (AB2: el pájaro en la liga estirada al tope aprieta los ojos y tiembla): con la resortera casi al tope
  // >0.3 s, el gato pone cara de esfuerzo (ojos apretados + cejas bajas), tiembla cada vez más, le salen rayitas de esfuerzo a los
  // lados de la cabeza que laten, pujido "nnngh" con su voz, y si aguanta >1.1 s le brota una gota de sudor. Al soltar sin tirar vuelve.
  const effortTex = canvasTex(64, 64, k => { k.translate(6, 32); k.lineCap = 'round';
    for (const [w, c] of [[13, '#FFFFFF'], [6.5, '#2A170B']]) { k.lineWidth = w; k.strokeStyle = c;
      for (const a of [-0.62, 0, 0.62]) { const r0 = a ? 14 : 10, r1 = a ? 44 : 52; k.beginPath(); k.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); k.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); k.stroke(); } } });
  let strain = null, strainN = 0;
  function slingStrainEnd(q) { const g = strain; strain = null; if (!g) return; g.mk?.forEach(m => m.destroy());
    if (g.on && q && q.sprite && !q.sprite.destroyed && !slingGrr) { const t = catT[q.name].angry; q.sprite.texture = t.tex; q.sprite.anchor.set(t.ax, t.ay); } }
  function slingStrainUpdate(dt) {   // devuelve [dx, dy, rot] para el gato en la bolsa
    const q = onSling, on = q && !q.hop && state === 'ready' && sling.aiming && sling.power > 0.9;
    if (!on) { if (strain) slingStrainEnd(q); return null; }
    const g = strain || (strain = {t: 0, on: false, mk: null, sw: 0}); g.t += dt; if (g.t < 0.3) return null;
    const u = g.t - 0.3, a = Math.min(1, u / 1.2), f = Math.max(1, 34 / (cam.zoom * CAT_R)), p = sling.pouch;
    if (!g.on) { g.on = true; strainN++; const t = catT[q.name].strain || catT[q.name].blink; q.sprite.texture = t.tex; q.sprite.anchor.set(t.ax, t.ay);
      SFX.strain(['omi', 'mako', 'miu'].indexOf(q.name));
      g.mk = [-1, 1].map(() => { const m = new Sprite(effortTex); m.anchor.set(0.1, 0.5); slingCat.addChild(m); return m; }); }
    const pop = u < 0.1 ? 0.3 + 0.95 * u / 0.1 : u < 0.18 ? 1.25 - 0.25 * (u - 0.1) / 0.08 : 1 + Math.sin(u * 15) * 0.13;   // brotan con rebote y luego laten
    g.mk.forEach((m, i) => { const sd = i ? 1 : -1;
      m.position.set(p.x + sd * CAT_R * (0.78 + 0.12 * f), p.y - CAT_R * (0.62 + 0.1 * f)); m.rotation = sd > 0 ? -0.55 : Math.PI + 0.55;
      m.scale.set(pop * CAT_R * 0.62 * Math.min(f, 2) / 64); m.alpha = 0.95; });
    if (!g.sw && u > 1.1) { g.sw = 1; const sd = Math.random() < 0.5 ? -1 : 1, fs = Math.min(f, 1.8);
      fx.debris(sweatTex, p.x + sd * CAT_R * 0.5, p.y - CAT_R * 0.72, sd * 70, -210, {size: 0.55 * fs, vr: sd * 2.5, life: 0.75, g: 1100, rot: sd * 0.35}); }
    const amp = (1.5 + 4.5 * a) * Math.min(f, 2);
    return [Math.sin(time * 71) * amp, Math.cos(time * 57) * amp * 0.45, Math.sin(time * 43) * 0.025 * (0.4 + a)];
  }
  // TIRO CARGADO: si el gato iba pujando al soltar, sale con un estallido de aire hacia atrás (bocanadas + chispitas) y un sacudón leve
  let chargedN = 0;
  function chargedShot(p, v) { chargedN++; if (flying) flying.charged = {x: p.x, y: p.y}; const back = Math.atan2(-v.y, -v.x), f = Math.max(1, 34 / (cam.zoom * CAT_R));
    fx.smoke(p.x + Math.cos(back) * CAT_R * 0.9, p.y + Math.sin(back) * CAT_R * 0.9, CAT_R * 1.3 * Math.min(f, 1.6), 6);
    fx.burst('fur', p.x, p.y, 6, 360, {dir: back, spread: 1.1, up: 80, size: 0.9, life: 0.6, drag: 2});
    cam.shake(7); SFX.thump(0.6); }
  function startle(x, power = 1) {
    curBg?.jolt?.(power, x); if (bgTheme === 'lair') ceilingDust(x, power);
    queue.forEach((q, i) => { q.alert = Math.max(q.alert || 0, 0.9 + power * 0.4); q.shiver = 0.45;
      if (!q.hop) q.hop = {t: -0.05 - Math.abs(x - q.x) / 9000 - i * 0.05, dur: 0.32, x0: q.sprite.x, y0: q.sprite.y, x1: q.sprite.x, y1: q.sprite.y, h: 30 + power * 30}; });
    // con el mazo visible la fila del piso está escondida: los gatos de las CARTAS se sobresaltan (brinquito, cara de enojo, temblor)
    let j = 0; for (const c of cards.values()) if (!c.gone) c.jolt = {t: -0.06 - j++ * 0.05, p: 0.6 + power * 0.4};
  }
  let state = 'intro', onSling = null, flying = null, turnWait = 0, endT = 0;
  // el siguiente gato salta a la resortera; los demás avanzan un lugar con saltitos
  function loadNext() {
    const q = queue.shift(); q.shadow.destroy();
    const t = catT[q.name].angry; q.sprite.texture = t.tex; q.sprite.anchor.set(t.ax, t.ay);
    q.hop = {t: 0, dur: 0.6, x0: q.sprite.x, y0: q.sprite.y, x1: sling.rest.x, y1: sling.rest.y, h: 230};
    actors.removeChild(q.sprite); slingCat.addChild(q.sprite); // entre la liga trasera y la delantera
    q.sprite.alpha = 1;
    onSling = q; state = 'loading';
    queue.forEach((o, i) => { o.hop = {t: -0.25 - i * 0.12, dur: 0.45, x0: o.x, y0: o.sprite.y, x1: slotX(i), y1: o.sprite.y, h: 70}; o.x = slotX(i); });
  }
  // como las cartas de AB2: tocar a un gato de la fila lo manda a la resortera y el que estaba ahí regresa a su lugar
  function swapCat(i) {
    const q = queue[i], cur = onSling; if (!q || !cur || q.name === cur.name || (q.hop && q.hop.x0 !== q.hop.x1) || cur.hop || sling.aiming || sling.held) return false;
    q.shadow.destroy(); const ta = catT[q.name].angry; q.sprite.texture = ta.tex; q.sprite.anchor.set(ta.ax, ta.ay); q.alert = 0; q.shiver = 0; q.sprite.rotation = 0;
    actors.removeChild(q.sprite); slingCat.addChild(q.sprite); q.sprite.alpha = 1;
    q.hop = {t: 0, dur: 0.55, x0: q.sprite.x, y0: q.sprite.y, x1: sling.rest.x, y1: sling.rest.y, h: 200};
    const tc = catT[cur.name].calm; cur.sprite.texture = tc.tex; cur.sprite.anchor.set(tc.ax, tc.ay);
    slingCat.removeChild(cur.sprite); actors.addChild(cur.sprite);
    const back = {name: cur.name, sprite: cur.sprite, shadow: contactShadow(q.x, 170), x: q.x, phase: Math.random() * 6, hop: null, extra: cur.extra, id: cur.id};
    back.hop = {t: -0.08, dur: 0.55, x0: cur.sprite.x, y0: cur.sprite.y, x1: q.x, y1: GROUND - tc.footY, h: 160};
    queue[i] = back; onSling = q; state = 'loading'; try { localStorage.setItem('gatos.swapped', '1'); } catch (e) {}
    SFX.meow(i); SFX.pop(); return true;
  }
  // ---------- MAZO DE CARTAS (AB2): abajo a la izquierda una carta por gato; tocar una manda ese gato a la resortera ----------
  // la carta del gato que está en la resortera sube y brilla; al lanzarlo su carta sale volando y las demás se recorren.
  // Las cartas conservan su lugar (orden de llegada); el gato extra del Destructómetro entra como carta nueva.
  const CARD_W = 150, CARD_H = 190, CARD_GAP = 18;
  const CARD_COL = {omi: ['#FFC566', '#E0761C'], mako: ['#8D93B4', '#3A3D58'], miu: ['#8FD6FF', '#2F72D0']};
  const cardBg = n => cached('card.' + n, () => canvasTex(CARD_W + 16, CARD_H + 24, k => {
    const [c1, c2] = CARD_COL[n] || CARD_COL.omi;
    ART.rr(k, 8, 18, CARD_W, CARD_H, 26); k.fillStyle = '#1F2240'; k.fill();                       // base 3D
    ART.rr(k, 8, 8, CARD_W, CARD_H, 26); k.fillStyle = ART.lin(k, 0, 8, 0, 8 + CARD_H, [[0, c1], [1, c2]]); k.fill();
    k.save(); k.clip(); const g = k.createRadialGradient(8 + CARD_W / 2, 80, 6, 8 + CARD_W / 2, 80, 90); g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    k.fillStyle = g; k.fillRect(0, 0, CARD_W + 16, CARD_H); k.fillStyle = 'rgba(20,22,58,0.42)'; k.fillRect(0, CARD_H - 40, CARD_W + 16, 60); k.restore();
    ART.rr(k, 8, 8, CARD_W, CARD_H, 26); k.lineWidth = 7; k.strokeStyle = '#1F2240'; k.stroke();
    ART.rr(k, 17, 16, CARD_W - 18, 30, 14); k.fillStyle = 'rgba(255,255,255,0.22)'; k.fill();
  }, 2));
  // reverso de las cartas (se reparten boca abajo y se voltean, como una mano de cartas): azul marino con orla dorada y una lata de atún con huella
  const cardBack = canvasTex(CARD_W + 16, CARD_H + 24, k => {
    ART.rr(k, 8, 18, CARD_W, CARD_H, 26); k.fillStyle = '#10122E'; k.fill();
    ART.rr(k, 8, 8, CARD_W, CARD_H, 26); k.fillStyle = ART.lin(k, 0, 8, 0, 8 + CARD_H, [[0, '#4B4FA8'], [1, '#22245E']]); k.fill();
    k.save(); k.clip(); k.strokeStyle = 'rgba(255,255,255,0.07)'; k.lineWidth = 9;
    for (let i = -CARD_H; i < CARD_W + 40; i += 26) { k.beginPath(); k.moveTo(i, 0); k.lineTo(i + CARD_H, CARD_H + 30); k.stroke(); }
    const g = k.createRadialGradient(8 + CARD_W / 2, 8 + CARD_H / 2, 4, 8 + CARD_W / 2, 8 + CARD_H / 2, 90); g.addColorStop(0, 'rgba(255,230,140,0.35)'); g.addColorStop(1, 'rgba(255,230,140,0)');
    k.fillStyle = g; k.fillRect(0, 0, CARD_W + 16, CARD_H + 24); k.restore();
    ART.rr(k, 19, 19, CARD_W - 22, CARD_H - 22, 18); k.lineWidth = 4; k.strokeStyle = '#E8B83A'; k.stroke();
    const cx = 8 + CARD_W / 2, cy = 8 + CARD_H / 2;
    k.beginPath(); k.ellipse(cx, cy + 22, 40, 12, 0, 0, Math.PI * 2); k.fillStyle = '#A9AFC2'; k.fill(); k.lineWidth = 5; k.strokeStyle = '#10122E'; k.stroke();
    k.fillStyle = ART.lin(k, cx - 40, 0, cx + 40, 0, [[0, '#8E95AC'], [0.4, '#E9EDF5'], [1, '#7A8098']]); k.fillRect(cx - 40, cy - 16, 80, 38);
    k.fillStyle = '#E8473C'; k.fillRect(cx - 40, cy - 8, 80, 22); k.lineWidth = 5; k.strokeStyle = '#10122E'; k.strokeRect(cx - 40, cy - 16, 80, 38);
    k.beginPath(); k.ellipse(cx, cy - 16, 40, 12, 0, 0, Math.PI * 2); k.fillStyle = '#D7DCE8'; k.fill(); k.stroke();
    k.fillStyle = '#FFE27A'; k.beginPath(); k.ellipse(cx, cy + 5, 9, 7, 0, 0, Math.PI * 2); k.fill();
    [[-11, -4], [-4, -9], [4, -9], [11, -4]].forEach(([x, y]) => { k.beginPath(); k.arc(cx + x, cy + 5 + y, 3.4, 0, Math.PI * 2); k.fill(); });
    ART.rr(k, 8, 8, CARD_W, CARD_H, 26); k.lineWidth = 7; k.strokeStyle = '#10122E'; k.stroke();
    ART.rr(k, 17, 16, CARD_W - 18, 30, 14); k.fillStyle = 'rgba(255,255,255,0.14)'; k.fill();
  }, 2);
  const cardGlow = canvasTex(CARD_W + 60, CARD_H + 60, k => { k.shadowColor = '#FFE66A'; k.shadowBlur = 22; ART.rr(k, 30, 30, CARD_W, CARD_H, 28); k.lineWidth = 10; k.strokeStyle = '#FFF2A0'; k.stroke(); k.stroke(); });
  const deck = new Container(); deck.sortableChildren = true; hud.addChild(deck); const SPELL_SC = 0.8;
  const cards = new Map(); let deckHit = 0, deckA = 1;
  const cardHand = new Sprite(handTex); cardHand.anchor.set(0.42, 0.1); cardHand.visible = false; hud.addChild(cardHand);
  function makeCard(q) {
    const c = new Container(), glow = new Sprite(cardGlow), bg = new Sprite(cardBg(q.name)), t = catT[q.name].calm, face = new Sprite(t.tex);
    glow.anchor.set(0.5); glow.alpha = 0; bg.anchor.set(0.5); bg.scale.set(0.5); face.anchor.set(t.ax, t.ay); face.scale.set(CARD_W / t.tex.width * 1.3); face.position.set(0, -18);
    const name = new Text({text: q.name.toUpperCase(), style: {fontFamily: 'Luckiest Guy', fontSize: 32, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 7, join: 'round'}}}); name.anchor.set(0.5); name.position.set(0, CARD_H / 2 - 26);
    const back = new Sprite(cardBack); back.anchor.set(0.5); back.scale.set(0.5); back.visible = false;
    c.addChild(glow, bg, face, name, back); const front = [bg, face, name];
    if (q.extra) { const b = new Graphics(); b.circle(0, 2, 24).fill(0x1F2240); b.circle(0, 0, 24).fill(0xFFD860).stroke({color: 0x1F2240, width: 5});
      b.rect(-11, -3.5, 22, 7).fill(0x1F2240); b.rect(-3.5, -11, 7, 22).fill(0x1F2240); b.position.set(CARD_W / 2 - 14, -CARD_H / 2 + 12); c.addChild(b); front.push(b); }
    // nivel del gato (mechones): escudito arriba a la izquierda como el nivel del pájaro en las cartas de AB2
    { const lv = furLv(q.name), b = new Container(), bg = new Graphics(), x = -CARD_W / 2 + 18, y = -CARD_H / 2 + 16;
      b.addChild(bg); bg.roundRect(-22, -20, 44, 44, 12).fill(0x10122E); bg.roundRect(-22, -24, 44, 44, 12).fill(lv >= FUR_XP.length ? 0xFFB020 : 0x4C5BD4).stroke({color: 0x10122E, width: 5});
      const t = new Text({text: String(lv), style: {fontFamily: 'Luckiest Guy', fontSize: 30, fill: '#FFFFFF', stroke: {color: '#10122E', width: 5, join: 'round'}}}); t.anchor.set(0.5); t.position.set(0, -1); b.addChild(t);
      b.position.set(x, y); b.rotation = -0.08; c.addChild(b); front.push(b); c.lvB = b; }
    c.eventMode = 'static'; c.cursor = 'pointer'; c.hitArea = {contains: (x, y) => Math.abs(x) < CARD_W / 2 + 6 && Math.abs(y) < CARD_H / 2 + 10};
    c.on('pointerdown', () => { deckHit = performance.now(); SFX.unlockAudio(); pickCard(q.id); });
    Object.assign(c, {qid: q.id, face, glow, back, front, bg, nm: name, nmW: name.width, faceX: 0, cx: null, lift: 0, pop: 0, enter: 0, wig: 0, gone: 0}); deck.addChild(c); return c;
  }
  function pickCard(id) {
    const c = cards.get(id); if (!c || c.gone) return;
    if (onSling && onSling.id === id) { c.wig = 0.35; return; }                        // ya está en la resortera: solo se menea
    const i = queue.findIndex(q => q.id === id);
    if (state !== 'ready' || i < 0) { c.wig = 0.35; return; }
    if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; }
    if (swapCat(i)) { tutDone = true; c.pop = 0.3; SFX.click(); } else c.wig = 0.35;
  }
  function updateDeck(dt) {
    const live = [...(onSling ? [onSling] : []), ...queue], ids = new Set(live.map(q => q.id));
    // reparto al empezar el nivel (AB2): con el mazo vacío, las cartas suben desde abajo una tras otra (no todas de golpe) cuando termina el sobrevuelo
    const fresh = !cards.size; let nd = 0;
    for (const q of live) if (!cards.has(q.id)) { const c = makeCard(q); if (lvGain?.[q.name] && c.lvB) gainLevel(c, q.name); if (fresh) { c.deal = nd++; c.dealT = 0; } else c.enter = 0.001; cards.set(q.id, c); }
    // carta del hechizo: al final del mazo mientras no se use (sale cuando ya hay gato en la resortera)
    for (const S of SPELLS) if (S.avail() && (onSling || cards.has(S.id)) && state !== 'win' && state !== 'lose') { ids.add(S.id); if (!cards.has(S.id)) { const c = S.make(), dl = [...cards.values()].filter(d => d.deal != null);
      if (rwGain && rwGain.id === S.id && !rwGain.c) gainSpell(c);
      if (dl.length) { c.deal = Math.max(...dl.map(d => d.deal)) + 1; c.dealT = dl[0].dealT; } else c.enter = 0.001; cards.set(S.id, c); } }   // si aún se reparte, el hechizo llega al final
    // fuera las cartas de los gatos lanzados: suben girando y se desvanecen
    for (const [id, c] of cards) if (!ids.has(id) && !c.gone) { c.gone = 0.001; SFX.pop(); }
    const sh = app.screen.height / hud.scale.y, order = [...cards.values()].filter(c => !c.gone).sort((a, b) => a.qid - b.qid);
    // gatos: con más de 4 se enciman en abanico (como la mano de cartas de AB2); hechizos: más chicos y en abanico, el de la izquierda encima (se ven los contadores)
    const nc = order.filter(c => !c.spell).length, step = nc > 4 ? Math.max(CARD_W * 0.55, (4 * (CARD_W + CARD_GAP)) / nc) : CARD_W + CARD_GAP;
    let tx = 40 + CARD_W / 2, js = 0;
    order.forEach((c, j) => { if (c.spell) { if (!js) tx += CARD_W / 2 + 30 + CARD_W * SPELL_SC / 2; else tx += CARD_W * 0.62; c.zIndex = 100 - js++; } else { if (j) tx += step + (nc > 4 && onSling && order[j - 1].qid === onSling.id ? CARD_W * 0.3 : 0); c.zIndex = j; } // (abre hueco tras la carta elegida, que va más grande)
      c.cx = c.cx == null ? tx : c.cx + (tx - c.cx) * Math.min(1, dt * 10); c.tx = tx; });
    // mazo encimado: cada carta deja ver solo una franja (la de encima la tapa). El nombre (y un poco la cara) se recorre/encoge a la franja visible
    // para que se lea completo ("MAKO", no "MAKC") — como AB2, donde cada carta encimada deja ver su retrato
    { const live2 = order.filter(c => !c.spell), hw = c => CARD_W / 2 * (0.86 + c.lift * 0.14), zOf = c => (onSling && onSling.id === c.qid ? 60 : c.zIndex);
      for (const c of live2) { let L = c.tx - hw(c), R = c.tx + hw(c);
        for (const d of order) if (d !== c && zOf(d) > zOf(c)) { const dh = hw(d) * (d.spell ? SPELL_SC : 1); if (d.tx > c.tx) R = Math.min(R, d.tx - dh); else L = Math.max(L, d.tx + dh); }
        const k = 1 / (0.86 + c.lift * 0.14), vis = Math.max(0, R - L) * k, mid = ((L + R) / 2 - c.tx) * k, full = vis > CARD_W * 0.97;
        const nx = full ? 0 : mid, ns = full ? 1 : Math.max(0.55, Math.min(1, (vis - 14) / c.nmW)), fx0 = full ? 0 : mid * 0.45, e = Math.min(1, dt * 12);
        c.nm.x += (nx - c.nm.x) * e; c.nm.scale.set(c.nm.scale.x + (ns - c.nm.scale.x) * e); c.faceX += (fx0 - c.faceX) * e; c.face.x = c.faceX; c.nm.visible = vis > 34 && !(c.back && c.back.visible); } }
    const end = state === 'win' || state === 'lose' || ui.open;
    deckA += ((end ? 0 : 1) - deckA) * Math.min(1, dt * 6); deck.alpha = deckA; deck.visible = deckA > 0.02;
    for (const [id, c] of cards) {
      const sel = onSling && onSling.id === id && !c.gone, by = sh - CARD_H / 2 - 30;
      c.lift += ((sel ? 1 : 0) - c.lift) * Math.min(1, dt * 12);
      c.glow.alpha = c.lift * (0.75 + Math.sin(time * 5) * 0.25);
      let sc = (0.86 + c.lift * 0.14) * (c.spell ? SPELL_SC : 1), y = by - c.lift * 34 + (c.spell ? CARD_H * 0.86 * (1 - SPELL_SC) / 2 : 0), rot = 0;
      if (sel) c.zIndex = 60;
      let sx = 1;
      if (c.deal != null) { if (state !== 'intro') c.dealT += dt; const t0 = c.dealT - c.deal * 0.09, u = t0 / 0.45;
        if (u <= 0) sc = 0;
        else { if (!c.dealS) { c.dealS = 1; SFX.pop(); } const v = Math.min(1, u), m = 1 - Math.min(1, v * 1.5); y += m * m * 220; rot -= m * 0.35; sc *= 0.55 + 0.45 * backOutE(v);
          // las cartas de gato llegan boca abajo y se voltean en cascada (0.3 s después de salir, 0.24 s de giro): al pasar de canto cambia reverso → frente
          if (c.back) { const f = Math.max(0, Math.min(1, (t0 - 0.3) / 0.24)), showBack = f < 0.5;
            if (c.back.visible !== showBack) { c.back.visible = showBack; for (const o of c.front) o.visible = !showBack; if (!showBack) { SFX.flip(); c.pop = 0.3; } }
            sx = Math.max(0.04, Math.abs(Math.cos(f * Math.PI))); y -= Math.sin(f * Math.PI) * 16; }
          if (t0 >= (c.back ? 0.56 : 0.45)) { c.deal = null; if (c.back) { c.back.visible = false; for (const o of c.front) o.visible = true; } } }
        if (c.back && c.back.visible) c.glow.alpha = 0; }
      if (c.enter) { c.enter += dt; const u = Math.min(1, c.enter / 0.4); sc *= Math.max(0, backOutE(u)); if (u >= 1) c.enter = 0; }   // entra con rebote
      if (c.pop > 0) { c.pop = Math.max(0, c.pop - dt); sc *= 1 + Math.sin((1 - c.pop / 0.3) * Math.PI) * 0.12; }                       // botecito al tocarla
      if (c.wig > 0) { c.wig -= dt; rot = Math.sin(c.wig * 40) * 0.12 * (c.wig / 0.35); }
      if (c.spell && state === 'ready' && !c.gone) c.glow.alpha = 0.35 + Math.sin(time * 3) * 0.2;
      if (c.spell && state === 'last' && !c.gone) { c.glow.alpha = 0.75 + Math.sin(time * 8) * 0.25; sc *= 1.08 + Math.sin(time * 8) * 0.05; y -= 14; }   // última oportunidad: ¡úsame!           // el hechizo brilla suave: "úsame"
      if (c.gone && c.spell && spell.kind === c.kind) { c.gone += dt; const u = Math.min(1, c.gone / 0.5); y -= u * 320; sc *= 1 + u * 0.8; rot = u * 0.4; c.alpha = 1 - u * u; // se usa: sube grande
        if (u >= 1) { c.destroy({children: true}); cards.delete(id); continue; } }
      else if (c.gone) { c.gone += dt; const g = Math.min(1, c.gone / 0.16), u = Math.max(0, Math.min(1, (c.gone - 0.16) / 0.35));
        // gato lanzado: su carta se apaga (gris, se hunde un poco: "ya se usó") y luego sale girando hacia arriba
        if (!c.spell && c.bg) { const tn = Math.round(255 - g * 105), gr = (tn << 16) | (tn << 8) | Math.min(255, tn + 14); c.bg.tint = gr; c.face.tint = gr; c.glow.alpha *= 1 - g; }
        y += Math.sin(g * Math.PI) * 10 - u * 160; sc *= (1 - Math.sin(g * Math.PI) * 0.05) * (1 + u * 0.3); rot = -u * 0.6; c.alpha = 1 - u;
        if (u >= 1) { c.destroy({children: true}); cards.delete(id); continue; } }
      // los que no están en la resortera respiran un poquito (como los pájaros en sus cartas)
      if (!sel && !c.gone) c.face.scale.y = c.face.scale.x * (1 + Math.sin(time * 3 + id) * 0.025);
      // sobresalto por un estruendo: la carta da un brinquito con temblor y el gato pone cara de enojo ~1 s
      let jx = 0; const nm = [...queue, onSling].find(q => q && q.id === id)?.name;
      if (c.jolt && nm) { const J = c.jolt; J.t += dt; const u = J.t / 0.32, ct = catT[nm];
        if (J.t >= 0) { if (u < 1) { y -= Math.sin(u * Math.PI) * 40 * J.p; sc *= 1 + Math.sin(u * Math.PI) * 0.06; }
          const k = Math.max(0, 1 - J.t / 0.5); jx = Math.sin(time * 70) * 6 * k * J.p; rot += Math.sin(time * 55) * 0.06 * k;
          if (c.face.texture !== ct.angry.tex) c.face.texture = ct.angry.tex; }
        if (J.t > 1.1) { c.jolt = null; c.face.texture = ct.calm.tex; } }
      if (c.grr && nm && !c.gone && !c.jolt) { const g = c.grr, ct = catT[nm]; g.t += dt;
        if (g.t > 0 && g.t < 0.42) { const k = Math.sin(g.t / 0.42 * Math.PI); y += k * 10; sc *= 1 - 0.04 * k; rot += Math.sin(g.t * 32) * 0.07 * k; if (c.face.texture !== ct.blink.tex) c.face.texture = ct.blink.tex; }
        else if (g.t >= 0.42) { const u = g.t - 0.42;
          if (!g.mk) { g.mk = new Sprite(grrTex); g.mk.anchor.set(0.5); g.mk.position.set(CARD_W * 0.3, -CARD_H * 0.34); c.addChild(g.mk); if (!g.i) SFX.growl(1); }
          if (c.face.texture !== ct.angry.tex) c.face.texture = ct.angry.tex;
          if (u < 0.3) { const b = Math.sin(u / 0.3 * Math.PI); y -= b * 26; sc *= 1 + b * 0.05; }
          jx += Math.sin(time * 60) * 2.5 * Math.max(0, 1 - u / 0.7);                                   // tiembla de coraje
          g.mk.scale.set(u < 0.12 ? 0.3 + 1.1 * u / 0.12 : u < 0.2 ? 1.4 - 0.4 * (u - 0.12) / 0.08 : 1 + Math.sin(u * 26) * 0.08 * Math.max(0, 1 - u));   // brota con rebote y late
          g.mk.alpha = u > 1.1 ? Math.max(0, 1 - (u - 1.1) / 0.25) : 1;
          if (u > 1.35) { g.mk.destroy(); c.grr = null; c.face.texture = ct.calm.tex; } } }
      else if (c.grr && (c.gone || c.jolt)) { c.grr.mk?.destroy(); c.grr = null; }
      if (c.joy && nm && !c.gone && !c.jolt && !c.grr) { const J = c.joy, ct = catT[nm]; J.t += dt;
        if (J.t > 0) { const u = J.t;
          if (u < 0.09) { const k = Math.sin(u / 0.09 * Math.PI / 2); y += k * 8; sx *= 1 + 0.07 * k; sc *= 1 - 0.05 * k; }          // se agacha (anticipación)
          else if (u < 0.49) { const v = (u - 0.09) / 0.4, b = Math.sin(v * Math.PI); y -= b * 34; sc *= 1 + 0.05 * b; sx *= 1 - 0.04 * b; rot += Math.sin(v * Math.PI * 2) * 0.05;   // ¡brinco!
            if (c.face.texture !== ct.blink.tex) c.face.texture = ct.blink.tex; if (v > 0.4 && !J.nt) { J.nt = 1; cardNotes(c); } }
          else if (u < 0.65) { const k = Math.sin((u - 0.49) / 0.16 * Math.PI); y += k * 6; sx *= 1 + 0.06 * k; sc *= 1 - 0.04 * k; if (c.face.texture !== ct.calm.tex) c.face.texture = ct.calm.tex; }   // aterriza
          else { c.joy = null; if (c.face.texture !== ct.calm.tex) c.face.texture = ct.calm.tex; } } }
      else if (c.joy && (c.gone || c.jolt || c.grr)) c.joy = null;
      c.position.set(c.cx + jx, y); c.scale.set(sc * sx, sc); c.rotation = rot;
      if (c.nts && c.nts.length) updateCardNotes(c, dt);
    }
    updateGainFly(dt);
  }
  // ---------- PREMIO QUE LLEGA AL MAZO (AB2: lo que ganaste en el panel aparece en tu mano al volver a jugar) ----------
  // El hechizo del panel de victoria (3 estrellas sin hechizo / reto del día) se guarda en rwGain. En el siguiente nivel, cuando la carta
  // de ese hechizo ya se repartió y terminó el sobrevuelo, el ícono brota grande al centro con "+1", vuela en arco con estela de
  // destellos y cae en la carta: el contador (que mostraba el número viejo) brinca al nuevo, la carta rebota y suelta chispas.
  let rwGain = null, lvGain = null, gainN = 0, lvUpN = 0, gainHold = 0; const gainC = new Container(), gainQ = []; hud.addChild(gainC);
  function gainClear() { gainC.removeChildren().forEach(o => o.destroy({children: true})); gainQ.length = 0; }
  // cola de vuelos (uno tras otro): {c: carta, tex, fs: escala del ícono en la carta, at(): punto global destino, kick: lo que brinca, lab: texto, labAt: 'tr'|'b', land(), after: texto que sube}
  function gainPush(F) { gainQ.push(Object.assign({on: false, t: 0, w: 0, sp: [], st: 0, land: 0}, F)); }
  function updateGainFly(dt) {
    const G = gainQ[0]; if (!G) return;
    const c = G.c;
    if (c.destroyed) { gainQ.shift(); gainC.removeChildren().forEach(o => o.destroy({children: true})); return; }
    if (!G.on) {
      if (c.deal != null || c.enter || state !== 'ready' || cam.mode === 'flyover' || deckA < 0.95 || ui.cardOpen || ui.open || menus.blocking) { G.w = 0; return; }
      G.w += dt; if (G.w < (G.wait ?? 0.4)) return;
      const sw = app.screen.width / hud.scale.x, sh = app.screen.height / hud.scale.y;
      const halo = new Sprite(goldTex), ray = new Sprite(goldTex), ic = new Sprite(G.tex), pl = new Text({text: G.lab, style: {fontFamily: 'Luckiest Guy', fontSize: G.labAt === 'b' ? 62 : 86, fill: '#FFE27A', stroke: {color: '#1F2240', width: 10, join: 'round'}}});
      halo.anchor.set(0.5); halo.blendMode = 'add'; ray.anchor.set(0.5); ray.blendMode = 'add'; ray.tint = 0xFFF2C0; ic.anchor.set(0.5); pl.anchor.set(0.5);
      const g = new Container(); g.addChild(halo, ray, ic, pl);
      let x0 = sw * 0.5, y0 = sh * 0.4;
      if (G.face) {   // subida de nivel: la carita del gato brota grande, salta de gusto y parpadea; el mechón va en su esquina como insignia
        const fc = new Container(), fh = new Sprite(goldTex), fr = new Sprite(goldTex), fs = new Sprite(G.face.tex); fh.anchor.set(0.5); fh.blendMode = 'add'; fr.anchor.set(0.5); fr.blendMode = 'add'; fr.tint = 0xFFF2C0; fs.anchor.set(0.5, 0.5);
        const fsc = 300 / G.face.tex.width; fc.addChild(fh, fr, fs); fc.position.set(sw * 0.5, sh * 0.36); gainC.addChild(fc);
        Object.assign(G, {fc, fh, fr, fs, fsc, fx: sw * 0.5, fy: sh * 0.36}); x0 = sw * 0.5 + 115; y0 = sh * 0.36 + 95; }
      g.position.set(x0, y0); gainC.addChild(g);
      const dim = new Graphics().rect(-20, -20, sw + 40, sh + 40).fill(0x15122B); dim.alpha = 0; gainC.addChildAt(dim, 0);   // AB2: el fondo se oscurece detrás del premio para que el brillo dorado resalte (sobre la pared clara de la Cocina se deslavaba)
      Object.assign(G, {on: true, g, halo, ray, ic, pl, x0, y0, dim, dimA: G.face ? 0.62 : 0.38});
      SFX.pop(); SFX.glint(0.7); gainN++;
    }
    G.t += gainHold ? 0 : dt; const t = G.t, T0 = 0.5, T1 = G.hold || 0.85, T2 = T1 + 0.75, big = G.big;
    const gp = gainC.toLocal(G.at()), tx = gp.x, ty = gp.y, tsc = G.fs * c.scale.x;
    if (G.dim && !G.dim.destroyed) { const di = Math.min(1, t / 0.3), dout = t < T1 ? 1 : Math.max(0, 1 - (t - T1) / 0.5); G.dim.alpha = G.dimA * di * di * (3 - 2 * di) * dout * dout; }
    if (!G.land) {
      if (G.fc) updateGainFace(G, t, T1, dt);
      if (t < T1) { const tu = G.fc ? Math.max(0, t - 0.25) : t, u = Math.min(1, tu / T0), b = Math.max(0, backOutE(u, 2.6));   // brota con rebote y flota
        G.g.position.set(G.x0, G.y0 - Math.sin(t * 5) * 6 * (t > T0 ? 1 : 0)); G.ic.scale.set(big * b); G.ic.rotation = Math.sin(t * 7) * 0.08;
        G.halo.scale.set(2 * b); G.halo.alpha = 0.85; G.ray.scale.set(2.9 * b, 0.5 * b); G.ray.rotation = t * 1.4; G.ray.alpha = 0.6;
        if (G.fc) G.pl.position.set(G.fx - G.x0, G.fy + 190 - G.y0); else if (G.labAt === 'b') G.pl.position.set(0, G.ic.height * 0.5 + 34); else G.pl.position.set(G.ic.width * 0.42, -G.ic.height * 0.42);
        G.pl.scale.set(Math.max(0, backOutE(Math.min(1, Math.max(0, (t - 0.15) / 0.35)), 3))); G.pl.rotation = G.labAt === 'b' ? -0.05 : 0.12; }
      else { const u = Math.min(1, (t - T1) / (T2 - T1)), e = u * u * (3 - 2 * u), q = 1 - e;   // vuela en arco a la carta
        const cx = (G.x0 + tx) / 2 - 60, cy = Math.min(G.y0, ty) - 260;
        const x = q * q * G.x0 + 2 * q * e * cx + e * e * tx, y = q * q * G.y0 + 2 * q * e * cy + e * e * ty;
        G.g.position.set(x, y); G.ic.scale.set(big + (tsc - big) * e); G.ic.rotation = Math.sin(t * 7) * 0.08 * q;
        G.halo.scale.set(2 - 1.1 * e); G.halo.alpha = 0.85 * (1 - 0.6 * e); G.ray.alpha = 0.6 * q; G.ray.rotation = t * 1.4; G.pl.alpha = Math.max(0, 1 - u * 2.2); G.pl.y -= dt * 120;
        G.st -= dt; if (G.st <= 0 && u < 0.95) { G.st = 0.035; const p = new Sprite(glintTex); p.anchor.set(0.5); p.blendMode = 'add'; p.tint = [0xFFF2A0, 0xFFFFFF, 0xFFD36A][G.sp.length % 3]; p.position.set(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30); p.scale.set(0.5 + Math.random() * 0.5); gainC.addChildAt(p, 0); G.sp.push({o: p, vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 60, life: 0.45, l0: 0.45}); }
        if (u >= 1) { G.land = t; G.g.visible = false;   // ¡llega! el contador/escudito sube
          G.landF(); c.pop = 0.3; SFX.pop(); SFX.star(2);
          const bp = gainC.toLocal(G.kick.getGlobalPosition());
          for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, p = new Sprite(glintTex); p.anchor.set(0.5); p.blendMode = 'add'; p.tint = i % 2 ? 0xFFE27A : 0xFFFFFF; p.position.set(bp.x, bp.y); p.scale.set(0.7); gainC.addChild(p); G.sp.push({o: p, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 0.5, l0: 0.5, dr: 1}); }
          const f = new Text({text: G.after, style: {fontFamily: 'Luckiest Guy', fontSize: 46, fill: G.afterCol || '#B9F27A', stroke: {color: '#1F2240', width: 8, join: 'round'}}}); f.anchor.set(0.5); f.position.set(bp.x + (G.afterDx || 0), bp.y - 30); gainC.addChild(f); G.f = f; } } }
    else { const v = t - G.land;   // lo que recibió brinca y el texto sube y se desvanece
      const k = v < 0.45 ? Math.sin(v / 0.45 * Math.PI) * Math.max(0, 1 - v / 0.45 * 0.6) : 0; G.kick.scale.set(1 + 0.7 * k);
      if (G.f) { G.f.y -= dt * 70; G.f.scale.set(Math.min(1.2, 0.4 + v * 4)); G.f.alpha = v < 0.7 ? 1 : Math.max(0, 1 - (v - 0.7) / 0.5); }
      if (v > 0.9 && G.done && !G.dn) { G.dn = 1; G.done(); }
      if (v > 1.3) { G.kick.scale.set(1); gainQ.shift(); if (G.c === rwGain?.c) rwGain = null; gainC.removeChildren().forEach(o => o.destroy({children: true})); return; } }
    for (let i = G.sp.length - 1; i >= 0; i--) { const P = G.sp[i]; P.life -= dt; if (P.life <= 0 || P.o.destroyed) { if (!P.o.destroyed) P.o.destroy(); G.sp.splice(i, 1); continue; }
      P.o.x += P.vx * dt; P.o.y += P.vy * dt; if (P.dr) { P.vx *= 0.9; P.vy *= 0.9; } P.o.alpha = P.life / P.l0; P.o.rotation += dt * 6; }
  }
  // la carita del gato en la subida de nivel: brota (0–0.45 s), dos saltitos de gusto con squash & stretch, parpadea, y al volar el mechón
  // da un último brinquito y se encoge con chispas (no estorba el vuelo)
  function updateGainFace(G, t, T1, dt) {
    const k = G.fsc, F = G.face, hop0 = 0.5, hopT = 0.42;
    if (t < T1) { const b = Math.max(0, backOutE(Math.min(1, t / 0.45), 2.2)); let sx = 1, sy = 1, y = 0;
      const h = t - hop0, n = Math.floor(h / hopT);
      if (h > 0 && n < 2) { const v = (h % hopT) / hopT; if (v < 0.18) { const q = Math.sin(v / 0.18 * Math.PI); sx = 1 + 0.12 * q; sy = 1 - 0.14 * q; }   // agacha
        else { const w = (v - 0.18) / 0.82; y = -Math.sin(w * Math.PI) * (n ? 26 : 40); sx = 1 - 0.06 * Math.sin(w * Math.PI); sy = 1 + 0.08 * Math.sin(w * Math.PI); } }   // brinca estirado
      G.fs.scale.set(k * b * sx, k * b * sy); G.fs.y = y;
      G.fs.rotation = Math.sin(t * 6) * 0.05; G.fs.texture = (t > 1.05 && t < 1.17) ? F.blink : F.tex;
      G.fh.scale.set(3.1 * b); G.fh.alpha = 0.5; G.fr.scale.set(4.2 * b, 0.7 * b); G.fr.rotation = -t * 1.1; G.fr.alpha = 0.5;
      if (!G.fz && t > 0.45) { G.fz = 1; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + 0.3, p = new Sprite(glintTex); p.anchor.set(0.5); p.blendMode = 'add'; p.tint = i % 2 ? 0xFFE27A : 0xFFFFFF; p.position.set(G.fx + Math.cos(a) * 120, G.fy + Math.sin(a) * 120); p.scale.set(0.8); gainC.addChild(p); G.sp.push({o: p, vx: Math.cos(a) * 200, vy: Math.sin(a) * 200, life: 0.55, l0: 0.55, dr: 1}); } SFX.meow(['mako', 'omi', 'miu'].indexOf(G.name)); } }
    else if (G.fc.visible) { const v = (t - T1) / 0.42;
      if (v >= 1) { G.fc.visible = false; return; }
      const s = v < 0.35 ? 1 + 0.1 * Math.sin(v / 0.35 * Math.PI) : Math.max(0, 1 - (v - 0.35) / 0.65); const e = s * s;
      G.fs.scale.set(k * e * (v < 0.35 ? 1 : 1 + 0.15 * (1 - s)), k * e); G.fs.y = v < 0.35 ? -Math.sin(v / 0.35 * Math.PI) * 18 : 0; G.fh.alpha = 0.5 * e; G.fr.alpha = 0.5 * e; G.fr.rotation = -t * 1.1; }
  }
  function gainSpell(c) {   // la carta del hechizo premiado: muestra el número viejo y espera su vuelo
    rwGain.c = c; c.cnt.text = String(Math.max(0, +c.cnt.text - rwGain.n)); const n = rwGain.n;
    gainPush({c, tex: c.face.texture, fs: c.face.scale.x, big: c.face.scale.x * 1.6, lab: '+' + n, labAt: 'tr', at: () => c.face.getGlobalPosition(), kick: c.badge, after: '+' + n,
      landF: () => { c.cnt.text = String(+c.cnt.text + n); c.cnt.style.fill = '#1E8A2E'; }, done: () => { c.cnt.style.fill = '#1F2240'; }});
  }
  function gainLevel(c, name) {   // el gato subió de nivel de mechones: su escudito muestra el nivel viejo y un mechón vuela a él
    const [a, b] = lvGain[name]; delete lvGain[name]; const t = c.lvB.children[1]; t.text = String(a);
    const bc = bigCats[['mako', 'omi', 'miu'].indexOf(name)];
    gainPush({c, face: bc && {tex: bc.tex, blink: bc.blink}, name, tex: tuftTex, fs: 0.32, big: 0.62, hold: 1.7, lab: '¡' + name.toUpperCase() + ' SUBE DE NIVEL!', labAt: 'b', at: () => c.lvB.getGlobalPosition(), kick: c.lvB, after: '¡NIVEL ' + b + '!', afterCol: "#FFE27A", afterDx: 40, wait: 0.5,
      landF: () => { t.text = String(b); t.style.fill = '#FFE27A'; lvUpN++; if (!c.gone && !c.grr) c.joy = {t: -0.25}; if (b >= FUR_XP.length) { const bg = c.lvB.children[0]; bg.clear(); bg.roundRect(-22, -20, 44, 44, 12).fill(0x10122E); bg.roundRect(-22, -24, 44, 44, 12).fill(0xFFB020).stroke({color: 0x10122E, width: 5}); } },
      done: () => { t.style.fill = '#FFFFFF'; }});
  }
  function clearDeck() { for (const c of cards.values()) c.destroy({children: true}); cards.clear(); }
  // ---------- HECHIZO (AB2: Golden Duck) — ¡LLUVIA DE ESTAMBRE! ----------
  // Carta morada al final del mazo: al tocarla (con un gato listo en la resortera) caen ~24 bolas de estambre sobre la fortaleza,
  // rebotan y rompen lo que pueden. Una por nivel, prohibida en el nivel del jefe (como AB2). No gasta gato: si quedan ratones,
  // el mismo gato sigue en la resortera; si limpia la sala, cuenta como sala despejada.
  // Inventario en localStorage (empieza con 3; +1 al ganar un nivel con 3 estrellas SIN usar hechizo, tope 5). ?yarn=n lo fija (pruebas).
  const SPELL_ID = 1e9, YARN_R = 50, YARN_N = 10, YARN_MAX = 5;
  const YARN_COL = [['#FF7A7A', '#B8283A', '#FFD0D0'], ['#FFB3D9', '#C9407E', '#FFE6F2'], ['#86D8FF', '#2A72C0', '#DDF4FF'], ['#FFE27A', '#CF8A12', '#FFF6CF'], ['#B9F27A', '#4A9A26', '#E9FFD2'], ['#CDA6FF', '#6A38C0', '#EFE2FF']];
  function drawYarn(k, x, y, r, [c1, c2, c3], seed) {
    let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
    k.lineCap = 'round';
    k.strokeStyle = '#1F2240'; k.lineWidth = 7; k.beginPath(); k.moveTo(x + r * 0.55, y + r * 0.7); k.bezierCurveTo(x + r * 1.05, y + r * 0.95, x + r * 0.6, y + r * 1.25, x + r * 1.2, y + r * 1.22); k.stroke();
    k.strokeStyle = c2; k.lineWidth = 3.5; k.stroke();                                                       // hebra suelta
    k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.fillStyle = ART.rad(k, x - r * 0.35, y - r * 0.4, r * 0.1, r * 1.25, [[0, c3], [0.45, c1], [1, c2]]); k.fill();
    k.save(); k.clip();
    for (let g = 0; g < 3; g++) { // tres "madejas" de hebras que se cruzan
      const a = rnd() * Math.PI + g * 1.05, n = 6;
      for (let i = 0; i < n; i++) { const o = (i / (n - 1) - 0.5) * r * 1.7;
        k.save(); k.translate(x, y); k.rotate(a); k.beginPath(); k.ellipse(0, o * 0.25, r * 1.05, Math.abs(o) * 0.9 + r * 0.12, 0, Math.PI * 0.05, Math.PI * 0.95);
        k.strokeStyle = i % 2 ? 'rgba(255,255,255,0.5)' : 'rgba(30,20,60,0.3)'; k.lineWidth = 3.4; k.stroke(); k.restore(); } }
    k.fillStyle = 'rgba(255,255,255,0.55)'; k.beginPath(); k.ellipse(x - r * 0.38, y - r * 0.42, r * 0.26, r * 0.15, -0.6, 0, Math.PI * 2); k.fill();
    k.restore();
    k.beginPath(); k.arc(x, y, r, 0, Math.PI * 2); k.lineWidth = 5; k.strokeStyle = '#1F2240'; k.stroke();
  }
  const yarnTex = YARN_COL.map((c, i) => canvasTex(YARN_R * 2 + 30, YARN_R * 2 + 30, k => drawYarn(k, YARN_R + 12, YARN_R + 12, YARN_R, c, i + 1), 2));
  const yarnFur = YARN_COL.map(c => parseInt(c[0].slice(1), 16));
  let yarnInv = 3; try { const v = localStorage.getItem('gatos.yarn'); if (v != null) yarnInv = +v; } catch (e) {}
  { const q = new URLSearchParams(location.search); if (q.has('yarn')) yarnInv = +q.get('yarn'); }
  const saveYarn = () => { try { localStorage.setItem('gatos.yarn', String(yarnInv)); } catch (e) {} };
  const spell = {used: false, run: null, kind: null};
  const isBoss = () => rooms().some(R => R.blocks.some(b => b.patrol));
  // RETO DEL DÍA (AB2 Daily Challenge): cada día un nivel ya ganado (o 1-1 si eres nuevo) con un SOLO tipo de gato para todas las cartas
  // (+1 carta de colchón). La primera victoria del día da +1 hechizo. Fecha local; ?daydate=AAAA-MM-DD para pruebas.
  let daily = null, modRoom = -1; const DAILY_KEY = 'gatos.daily', DAILY_CATS = ['mako', 'omi', 'miu'];
  // MODIFICADOR del reto (como los retos temáticos de AB2): algunos días la fortaleza arranca CONGELADA (ventisca gratis en cada sala,
  // todo frágil) o TODOS LOS RATONES CON CASCO (ratoncitos → dedal, más duros). ?daymod=ice|helmet|none para pruebas.
  // 'tnt' = ¡RATONES CON CUETES! (los cerdos con TNT de AB2): uno sí y uno no de los ratones normales carga su cajita → reacciones en cadena.
  const DAILY_MODS = [null, 'ice', 'helmet', 'tnt', 'dark'], MOD_TXT = {ice: '¡FORTALEZA CONGELADA!', helmet: '¡TODOS CON CASCO!', tnt: '¡RATONES CON CUETES!', dark: '¡SE FUE LA LUZ!'};
  let modT = null; const modTexs = () => modT || (modT = {ice: blizTex, helmet: mouseTex('thimble', 50, 'normal'), tnt: blockTex('tnt', 64, 50, 5, 0, true), dark: canvasTex(64, 64, k => {   // noche: luna menguante y ojitos de ratón brillando
    k.fillStyle = '#20264A'; k.beginPath(); k.arc(32, 32, 30, 0, Math.PI * 2); k.fill(); k.fillStyle = '#FFE9A8'; k.beginPath(); k.arc(24, 22, 13, 0, Math.PI * 2); k.fill(); k.fillStyle = '#20264A'; k.beginPath(); k.arc(31, 17, 12, 0, Math.PI * 2); k.fill();
    k.drawImage(mEyeTex.source.resource, 14, 34, 36, 18); [[44, 14], [50, 26], [40, 24]].forEach(([x, y]) => { k.fillStyle = '#FFF6D0'; k.fillRect(x, y, 2, 2); }); })});   // medallones (calendario y HUD)
  const dayStr = () => { const q = new URLSearchParams(location.search).get('daydate'); if (q) return q; const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dayHash = s => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
  // ---------- MISIONES DEL DÍA (AB2 Daily Quests) ----------
  // decisión tomada (revisar con Samuel): 3 misiones nuevas cada día (elegidas por la fecha), de fácil a difícil; cada una se COBRA
  // en su panel (mechones o hechizos) y al cobrar las 3 se abre la caja de bono (zarpazo + mechones). Cuentan en cualquier nivel y en el reto.
  const QUEST_KEY = 'gatos.quests', QCATS = {mako: 'MAKO', omi: 'OMI', miu: 'MIU'};
  const QUEST_POOL = {mice: [12, 18, 25], jar: [8, 12, 16], box: [12, 18, 25], can: [5, 8, 12], win: [2, 3, 4], star3: [1, 1, 2], cat: [4, 6, 8], power: [4, 6, 8], spell: [1, 1, 2], multi: [1, 2, 3], tnt: [2, 4, 6], strike: [1, 1, 2], wake: [2, 3, 5], daily: [1, 1, 1], gold: [1, 1, 1], ropa: [3, 4, 6]};
  const QUEST_RW = [{fur: 4}, {yarn: 1}, {chi: 1}, {bal: 1}, {ice: 1}];
  const questTxt = o => ({mice: `TUMBA ${o.n} RATONES`, jar: `ROMPE ${o.n} FRASCOS`, box: `ROMPE ${o.n} CAJAS DE CARTÓN`, can: `TRUENA ${o.n} LATAS`, win: `GANA ${o.n} NIVELES`,
    star3: o.n > 1 ? `GANA ${o.n} NIVELES CON 3 ESTRELLAS` : 'GANA UN NIVEL CON 3 ESTRELLAS', cat: `LANZA A ${QCATS[o.cat]} ${o.n} VECES`, power: `USA ${o.n} PODERES EN EL AIRE`, spell: o.n > 1 ? `USA ${o.n} HECHIZOS` : 'USA UN HECHIZO', multi: o.n > 1 ? `TUMBA 2 RATONES DE UN TIRO (${o.n} VECES)` : 'TUMBA 2 RATONES DE UN SOLO TIRO',
    tnt: `TRUENA ${o.n} CAJAS DE CUETES`, strike: o.n > 1 ? `HAZ ¡CHUZA! ${o.n} VECES` : 'HAZ UNA ¡CHUZA! (SALA CON 1 GATO)', wake: `DESPIERTA A ${o.n} RATONES DORMIDOS`, daily: 'GANA EL RETO DEL DÍA', gold: 'ATRAPA UNA LATA DORADA', ropa: `DESTIENDE ${o.n} PRENDAS EN LA AZOTEA`})[o.k];
  const roofOpen = () => { try { return !!localStorage.getItem('gatos.best.3-6'); } catch (e) { return false; } };   // la ropa solo existe en el mundo 4
  let questS = null;
  function genQuests(date) {
    const h = dayHash('misiones' + date), dI = dailyInfo(), wonN = LEVELS.filter(id => { try { return !!localStorage.getItem('gatos.best.' + id); } catch (e) { return false; } }).length,
      ks = Object.keys(QUEST_POOL).filter(k => k === 'spell' ? yarnInv + balInv + chiInv + iceInv + pawInv > 0 : k === 'daily' ? !dI.done : k === 'ropa' ? roofOpen() : k === 'wake' || k === 'tnt' || k === 'gold' ? wonN >= 2 : true), q = [];
    for (let i = 0, r = h; q.length < 3 && i < 40; i++, r = Math.imul(r ^ (r >>> 13), 0x5bd1e995) >>> 0) { const k = ks[r % ks.length]; if (!q.some(o => o.k === k)) q.push({k}); }
    q.forEach((o, i) => { o.n = QUEST_POOL[o.k][i]; o.p = 0; o.claimed = false; if (o.k === 'cat') o.cat = ['omi', 'mako', 'miu'][(h >>> 5) % 3];
      o.rw = i === 0 ? {fur: 4} : {...QUEST_RW[1 + ((h >>> (8 + i * 3)) % 4)]}; if (i === 2) o.rw[Object.keys(o.rw)[0]] = 2; });
    return {date, q, bonus: false};
  }
  const quests = () => { const D = dayStr(); if (questS?.date === D) return questS;
    try { const s = JSON.parse(localStorage.getItem(QUEST_KEY) || 'null'); if (s?.date === D && s.q?.length === 3) return questS = s; } catch (e) {}
    questS = genQuests(D); saveQuests(); return questS; };
  const saveQuests = () => { try { localStorage.setItem(QUEST_KEY, JSON.stringify(questS)); } catch (e) {} };
  let multiOk = false;   // el turno fue un tiro de gato (no un hechizo) → cuenta para 'multi'
  function questProg(k, n = 1, cat = null) { if (k === 'spell') multiOk = false; else if (k === 'cat') multiOk = true; const Q = quests(); let ch = false;
    for (const o of Q.q) { if (o.k !== k || (o.cat && o.cat !== cat) || o.p >= o.n) continue; o.p = Math.min(o.n, o.p + n); ch = true; if (o.p >= o.n) questToast(o); }
    if (ch) saveQuests(); if (k !== 'cat') weekProg(k, n); }
  const QUEST_BONUS = {paw: 1, fur: 8};
  // ---------- MISIONES DE LA SEMANA (decisión tomada, revisar con Samuel) ----------
  // 3 misiones largas que se juntan de lunes a domingo; al cobrar las 3 se abre el COFRE (premio grande: 2 de cada hechizo + 25 mechones).
  const WEEK_KEY = 'gatos.week', WEEK_POOL = {mice: [50, 80, 120], jar: [30, 50, 70], box: [40, 60, 90], can: [20, 35, 50], win: [6, 10, 14], star3: [3, 5, 7], power: [15, 25, 40], multi: [4, 7, 10], tnt: [8, 14, 20], strike: [2, 4, 6], wake: [8, 14, 20], daily: [3, 4, 5], gold: [2, 3, 4], ropa: [8, 12, 18]};
  const WEEK_RW = [{fur: 10}, {yarn: 2, bal: 1}, {chi: 2, ice: 1}, {paw: 1, fur: 6}], WEEK_BONUS = {yarn: 2, bal: 2, chi: 2, ice: 2, paw: 2, fur: 25};
  const weekTxt = o => o.k === 'daily' ? `GANA ${o.n} RETOS DEL DÍA` : o.k === 'gold' ? `ATRAPA ${o.n} LATAS DORADAS` : o.k === 'star3' ? `GANA ${o.n} NIVELES CON 3 ESTRELLAS` : o.k === 'spell' ? `USA ${o.n} HECHIZOS` : questTxt(o);
  const weekStr = () => { const [y, m, d] = dayStr().split('-').map(Number), D = new Date(y, m - 1, d); D.setDate(D.getDate() - (D.getDay() + 6) % 7);   // lunes de esta semana
    return `${D.getFullYear()}-${String(D.getMonth() + 1).padStart(2, '0')}-${String(D.getDate()).padStart(2, '0')}`; };
  const weekLeft = () => { const [y, m, d] = weekStr().split('-').map(Number), end = new Date(y, m - 1, d + 7), now = new Date(), q = new URLSearchParams(location.search).get('daydate');
    if (q) { const [a, b, c] = q.split('-').map(Number), T = new Date(a, b - 1, c, now.getHours(), now.getMinutes(), now.getSeconds()); return Math.max(0, (end - T) / 1000); } return Math.max(0, (end - now) / 1000); };
  let weekS = null;
  function genWeek(wk) { const h = dayHash('semana' + wk), wonN = LEVELS.filter(id => { try { return !!localStorage.getItem('gatos.best.' + id); } catch (e) { return false; } }).length,
      ks = Object.keys(WEEK_POOL).filter(k => k === 'wake' || k === 'tnt' || k === 'gold' || k === 'strike' ? wonN >= 3 : k === 'ropa' ? roofOpen() : true), q = [];
    for (let i = 0, r = h; q.length < 3 && i < 60; i++, r = Math.imul(r ^ (r >>> 13), 0x5bd1e995) >>> 0) { const k = ks[r % ks.length]; if (!q.some(o => o.k === k)) q.push({k}); }
    q.forEach((o, i) => { o.n = WEEK_POOL[o.k][i]; o.p = 0; o.claimed = false; o.rw = i === 0 ? {...WEEK_RW[0]} : {...WEEK_RW[1 + ((h >>> (7 + i * 4)) % 3)]}; if (i === 2) for (const k in o.rw) o.rw[k] += k === 'fur' ? 4 : 1; });
    return {week: wk, q, bonus: false}; }
  const weekQ = () => { const W = weekStr(); if (weekS?.week === W) return weekS;
    try { const s = JSON.parse(localStorage.getItem(WEEK_KEY) || 'null'); if (s?.week === W && s.q?.length === 3) return weekS = s; } catch (e) {}
    weekS = genWeek(W); saveWeek(); return weekS; };
  const saveWeek = () => { try { localStorage.setItem(WEEK_KEY, JSON.stringify(weekS)); } catch (e) {} };
  function weekProg(k, n) { const Q = weekQ(); let ch = false;
    for (const o of Q.q) { if (o.k !== k || o.p >= o.n) continue; o.p = Math.min(o.n, o.p + n); ch = true; if (o.p >= o.n) questToast({...o, wk: 1}); }
    if (ch) saveWeek(); }
  const weekInfo = () => { const Q = weekQ(); return {list: Q.q.map(o => ({...o, txt: weekTxt(o), done: o.p >= o.n})), bonus: {rw: WEEK_BONUS, claimed: Q.bonus, ready: Q.q.every(o => o.claimed)}, left: weekLeft(), ready: Q.q.filter(o => o.p >= o.n && !o.claimed).length + (Q.q.every(o => o.claimed) && !Q.bonus ? 1 : 0)}; };
  function claimWeek(i) { const Q = weekQ(), o = i < 0 ? null : Q.q[i];
    if (o ? !(o.p >= o.n) || o.claimed : Q.bonus || !Q.q.every(q => q.claimed)) return null;
    const rw = o ? o.rw : WEEK_BONUS; if (o) o.claimed = true; else Q.bonus = true; saveWeek();
    for (const k in rw) menus.o.addSpell(k, rw[k]); return rw; }
  // avance de misiones EN ESTE INTENTO (AB2: tarjeta de misiones en el panel de fin): foto al armar el nivel y diferencia al terminar
  let qSnap = null;
  const qSnapNow = () => { const D = quests(), K = weekQ(); return {d: D.date, w: K.week, dp: D.q.map(o => o.p), wp: K.q.map(o => o.p)}; };
  function questRun() { if (!qSnap) return []; const D = quests(), K = weekQ(), out = [];
    if (D.date === qSnap.d) D.q.forEach((o, i) => { if (o.p > qSnap.dp[i] && !o.claimed) out.push({o: {...o}, txt: questTxt(o), p0: qSnap.dp[i], p1: o.p, n: o.n, wk: 0, i}); });
    if (K.week === qSnap.w) K.q.forEach((o, i) => { if (o.p > qSnap.wp[i] && !o.claimed) out.push({o: {...o}, txt: weekTxt(o), p0: qSnap.wp[i], p1: o.p, n: o.n, wk: 1, i}); });
    // primero las que se cumplieron, luego las del día; máximo 3 filas
    return out.map((r, j) => [r, (r.p1 >= r.n ? 0 : 10) + r.wk * 5 + j]).sort((a, b) => a[1] - b[1]).slice(0, 3).map(x => x[0]); }
  // para el panel (menus.js): lista con textos + cobrar
  const questInfo = () => { const Q = quests(); return {list: Q.q.map(o => ({...o, txt: questTxt(o), done: o.p >= o.n})), bonus: {rw: QUEST_BONUS, claimed: Q.bonus, ready: Q.q.every(o => o.claimed)}, ready: Q.q.filter(o => o.p >= o.n && !o.claimed).length + (Q.q.every(o => o.claimed) && !Q.bonus ? 1 : 0)}; };
  function claimQuest(i) { const Q = quests(), o = i < 0 ? null : Q.q[i];
    if (o ? !(o.p >= o.n) || o.claimed : Q.bonus || !Q.q.every(q => q.claimed)) return null;
    const rw = o ? o.rw : QUEST_BONUS; if (o) o.claimed = true; else Q.bonus = true; saveQuests();
    for (const k in rw) menus.o.addSpell(k, rw[k]); return rw; }
  // aviso arriba al centro cuando se cumple una misión jugando (AB2: banderita que baja con palomita)
  const qToast = new Container(); qToast.visible = false; const qToastQ = []; let qToastT = -1, qToastN = 0;
  const qCheckT = canvasTex(96, 96, k => { k.beginPath(); k.arc(48, 50, 40, 0, 7); k.fillStyle = '#1F2240'; k.fill(); k.beginPath(); k.arc(48, 46, 40, 0, 7); k.fillStyle = '#4CC22A'; k.fill(); k.lineWidth = 7; k.strokeStyle = '#1F2240'; k.stroke();
    k.lineCap = k.lineJoin = 'round'; k.beginPath(); k.moveTo(28, 47); k.lineTo(42, 61); k.lineTo(68, 32); k.lineWidth = 12; k.strokeStyle = '#FFFFFF'; k.stroke(); }, 1.5);
  function questToast(o) { qToastQ.push(o); qToastN++; }
  function updateQuestToast(rdt, hs) {
    if (qToastT < 0 && qToastQ.length && !menus.blocking && !(ui.open && ui.t < 3.4)) { const o = qToastQ.shift(); qToast.removeChildren().forEach(c => c.destroy({children: true}));
      const t1 = new Text({text: o.wk ? '¡MISIÓN SEMANAL!' : '¡MISIÓN CUMPLIDA!', style: {fontFamily: 'Luckiest Guy', fontSize: 54, fill: '#FFE27A', stroke: {color: '#1F2240', width: 10, join: 'round'}}}),
        t2 = new Text({text: o.wk ? weekTxt(o) : questTxt(o), style: {fontFamily: 'Luckiest Guy', fontSize: 36, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 7, join: 'round'}}});
      const PW = Math.max(t1.width, t2.width) + 250, bg = new Graphics().roundRect(-PW / 2, -66, PW, 150, 46).fill(0x0E1030).roundRect(-PW / 2, -74, PW, 150, 46).fill(o.wk ? 0x6A2E9A : 0x2E3488).stroke({color: o.wk ? 0xFF9A3C : 0xFFC93C, width: 8}).roundRect(-PW / 2 + 14, -62, PW - 28, 60, 30).fill({color: 0xFFFFFF, alpha: 0.1});
      const ck = new Sprite(qCheckT); ck.anchor.set(0.5); ck.position.set(-PW / 2 + 92, 0); t1.anchor.set(0, 0.5); t2.anchor.set(0, 0.5); t1.position.set(-PW / 2 + 168, -24); t2.position.set(-PW / 2 + 170, 34);
      qToast.addChild(bg, ck, t1, t2); qToast.ck = ck; qToastT = 0; /* con el panel de victoria abierto espera a que caigan las estrellas (ui.t ≥ 3.4) para no adelantar el resultado */ qToast.sp = []; SFX.star(2); setTimeout(() => SFX.star(1), 180); }
    if (qToastT < 0) { qToast.visible = false; return; }
    qToastT += rdt; const T = qToastT, sw = app.screen.width / hs, inU = Math.min(1, T / 0.42), outU = Math.max(0, (T - 2.7) / 0.3);
    qToast.visible = !menus.blocking; qToast.scale.set(hs); qToast.x = app.screen.width / 2;
    qToast.y = (-130 + 260 * backOutE(inU, 2.2) - 290 * outU * outU) * hs; qToast.rotation = Math.sin(T * 9) * 0.03 * Math.max(0, 1 - T / 0.9);
    const qk = qToast.ck, cu = Math.max(0, Math.min(1, (T - 0.3) / 0.3)); qk.scale.set(cu > 0 ? backOutE(cu, 3) * (1 + Math.max(0, 0.9 - T) * 0.25) : 0.01); qk.rotation = (1 - cu) * -1.2;
    if (T > 0.45 && !qToast.sp.length) for (let j = 0; j < 10; j++) { const p = new Sprite(sparkT), a = j / 10 * Math.PI * 2; p.anchor.set(0.5); p.position.set(qk.x, 0); p.vx = Math.cos(a) * 260; p.vy = Math.sin(a) * 260 - 80; p.t = 0; qToast.addChild(p); qToast.sp.push(p); }
    for (const p of qToast.sp) if (!p.destroyed) { p.t += rdt; p.x += p.vx * rdt; p.y += p.vy * rdt; p.vy += 420 * rdt; p.alpha = Math.max(0, 1 - p.t / 0.6); p.rotation += rdt * 7; }
    void sw; if (T > 3.05) { qToastT = -1; qToast.visible = false; }
  }
  function dailyInfo() {
    const date = dayStr(), h = dayHash('gatos' + date), won = LEVELS.filter(id => !BOSS_LVS.includes(id) && (() => { try { return !!localStorage.getItem('gatos.best.' + id); } catch (e) { return false; } })());
    const pool = won.length ? won : ['1-1'], id = pool[h % pool.length], cat = DAILY_CATS[(h >>> 8) % 3], qm = new URLSearchParams(location.search).get('daymod');
    const mod = qm ? (qm === 'none' ? null : qm) : won.length ? DAILY_MODS[(h >>> 16) % DAILY_MODS.length] : null;   // el primer reto (nivel 1-1) siempre normal
    let done = false, st = null; try { done = localStorage.getItem(DAILY_KEY) === date; st = JSON.parse(localStorage.getItem(DAILY_KEY + 'Streak') || 'null'); } catch (e) {}
    // racha: días seguidos cumpliendo el reto (se rompe si te saltas un día); cada 3.er día de racha el premio es doble
    const [y, mo, dd] = date.split('-').map(Number), yd = new Date(y, mo - 1, dd - 1), yest = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`;
    const streak = st && (st.last === date || st.last === yest) ? st.n : 0, next = st && st.last === yest ? st.n + 1 : st && st.last === date ? st.n : 1;
    return {date, id, cat, n: (levels[id]?.cats?.length || 3) + 1, done, day: +date.slice(8, 10), name: levels[id]?.name || id, streak, next, big: !done && next % 3 === 0, mod};
  }
  const startDaily = () => { daily = dailyInfo(); buildLevel(daily.id, true); };
  const spellOk = () => !spell.used && !isBoss();
  // se puede lanzar un hechizo con gato en la resortera, o en la ÚLTIMA OPORTUNIDAD (sin gatos, AB2: "¿sin pájaros? usa un hechizo")
  const castOk = () => { if (state === 'last') { lastHide(true); return true; } return state === 'ready' && !!onSling && !onSling.hop; };
  const spellAvail = () => spellOk() && yarnInv > 0;
  CARD_COL.spell = ['#D9B8FF', '#6A34C8'];
  // carta de hechizo (morada = estambre, rosa = globos): dibujo grande + 2 mini, nombre y contador del inventario
  function spellCard(kind, faceTex, faceSc, minis, label, inv, cast) {
    const c = new Container(), glow = new Sprite(cardGlow), bg = new Sprite(cardBg(kind)), face = new Sprite(faceTex);
    glow.anchor.set(0.5); glow.alpha = 0; bg.anchor.set(0.5); bg.scale.set(0.5); face.anchor.set(0.5); face.scale.set(faceSc); face.position.set(-2, -24);
    const mini = minis.map(([tx, sc], i) => { const m = new Sprite(tx); m.anchor.set(0.5); m.scale.set(sc); m.position.set(i ? 46 : -46, i ? 8 : 14); return m; });
    const name = new Text({text: label, style: {fontFamily: 'Luckiest Guy', fontSize: 25, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 6, join: 'round'}}}); name.anchor.set(0.5); name.position.set(0, CARD_H / 2 - 26);
    const b = new Graphics(); b.circle(0, 3, 22).fill(0x1F2240); b.circle(0, 0, 22).fill(0xFFE27A).stroke({color: 0x1F2240, width: 5}); b.position.set(CARD_W / 2 - 14, -CARD_H / 2 + 12);
    const cnt = new Text({text: String(inv), style: {fontFamily: 'Luckiest Guy', fontSize: 28, fill: '#1F2240'}}); cnt.anchor.set(0.5, 0.42); b.addChild(cnt);
    c.addChild(glow, bg, mini[0], face, mini[1], name, b);
    c.eventMode = 'static'; c.cursor = 'pointer'; c.hitArea = {contains: (x, y) => Math.abs(x) < CARD_W / 2 + 6 && Math.abs(y) < CARD_H / 2 + 10};
    c.on('pointerdown', () => { deckHit = performance.now(); SFX.unlockAudio(); if (!cast()) c.wig = 0.35; });
    Object.assign(c, {face, glow, cx: null, lift: 0, pop: 0, enter: 0, wig: 0, gone: 0, spell: true, kind, cnt, badge: b}); deck.addChild(c); return c;
  }
  const makeSpellCard = () => Object.assign(spellCard('spell', yarnTex[5], 0.5, [[yarnTex[0], 0.3], [yarnTex[3], 0.3]], 'ESTAMBRE', yarnInv, castSpell), {qid: SPELL_ID, kind: 'yarn'});
  function castSpell() {
    if (!castOk() || !spellAvail() || sling.aiming || ui.cardOpen || cam.mode === 'flyover') return false;
    if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; }
    questProg('spell'); spell.used = true; spell.kind = 'yarn'; yarnInv--; saveYarn(); tutDone = true; state = 'spell'; roomShots += 3; // con hechizo la sala ya no da ¡CHUZA!/¡DOBLETE!
    const live = dyn.filter(d => !d.dead), xs = live.map(d => d.body.position.x);
    const mice = live.filter(d => d.mat === 'mouse').map(d => d.body.position.x);
    spell.run = {t: 0, balls: [], x0: Math.min(...xs) - 70, x1: Math.max(...xs) + 70, mice, n: 0, next: 0.55, still: 0};
    ui.banner('¡LLUVIA DE ESTAMBRE!', 'HECHIZO'); SFX.whoosh(); setTimeout(() => SFX.fanfare(), 120);
    // la cámara se acerca a la fortaleza (como AB2 con los patos) y regresa al terminar
    const zk = Math.max(1, Math.min(1.7, (LEVEL_W + 200) / (spell.run.x1 - spell.run.x0 + 700))), z = cam.fitZoom * zk;
    cam.follow({position: {x: (spell.run.x0 + spell.run.x1) / 2, y: GROUND - cam.sh / z * 0.36}}, zk);
    queue.forEach((q, i) => { q.alert = 1.2; });                          // los gatos de la fila se emocionan
    return true;
  }
  function dropYarn(r) {
    const i = r.n++, top = cam.toWorld(0, 0).y;
    // 1 de cada 4 cae cerca de un ratón (AB2: los patos apuntan a la estructura), el resto repartido sobre la fortaleza
    const x = r.mice.length && i % 4 === 1 ? r.mice[i % r.mice.length] + (Math.random() - 0.5) * 260 : r.x0 + Math.random() * (r.x1 - r.x0);
    const body = Bodies.circle(x, Math.min(top, GROUND - 1200) - 80 - Math.random() * 260, YARN_R, {density: 0.0022, friction: 0.5, frictionAir: 0, restitution: 0.45, label: 'yarn'});
    Body.setVelocity(body, {x: (Math.random() - 0.5) * 3, y: 9 + Math.random() * 5}); Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.3);
    Composite.add(engine.world, body);
    const sp = new Sprite(yarnTex[i % yarnTex.length]); sp.anchor.set(0.5); sp.scale.set(0.5); actors.addChild(sp);
    r.balls.push({body, sp, age: 0, col: yarnFur[i % yarnFur.length], fade: 0, hitT: -1});
    if (i === 3) { const alive = dyn.filter(o => o.mat === 'mouse' && !o.dead && !bubbles.some(b => b.d === o));   // un ratón ve lo que viene
      if (alive.length) { const o = alive[Math.floor(Math.random() * alive.length)]; o.hurt = 0.3; say(o, ['¡CÚBRANSE!', '¡LLUEVE\nESTAMBRE!', '¡MAMÁÁÁ!', '¡¿Y ESO?!'][Math.floor(Math.random() * 4)], 1.5, 0.8); SFX.squeak(); } }
  }
  function updateSpell(dt) {
    const r = spell.run; if (!r || dt <= 0) return; r.t += dt;
    if (r.type === 'balloon') return updateBalloon(r, dt);
    if (r.type === 'chili') return updateChili(r, dt);
    if (r.type === 'ice') return updateIce(r, dt);
    if (r.type === 'paw') { updatePaw(r, dt); if (r.t > PAW_T.gone) { const busy = restless(); r.still = busy ? 0 : r.still + dt; } if ((r.t > PAW_T.gone && r.still > 0.8) || r.t > PAW_T.gone + 5) endSpell(); return; }
    if (r.t > 1.5 && !r.banOff) { r.banOff = true; ui.hideBanner(); }
    if (r.n < YARN_N && r.t >= r.next) { dropYarn(r); r.next = r.t + 0.07 + Math.random() * 0.08; }
    for (let i = r.balls.length - 1; i >= 0; i--) { const o = r.balls[i], b = o.body; o.age += dt;
      o.sp.position.set(b.position.x, b.position.y); o.sp.rotation = b.angle;
      if (o.sq > 0) { o.sq = Math.max(0, o.sq - dt); const k = o.sq / 0.18 * 0.25; o.sp.scale.set(0.5 * (1 + k), 0.5 * (1 - k)); } else o.sp.scale.set(0.5);
      // se van con un puf cuando se quedan quietas o a los ~3.5 s (no estorban al siguiente tiro)
      if (!o.fade && (o.age > 3.6 || (o.age > 1.6 && b.speed < 0.6) || b.position.y > GROUND + 100)) { o.fade = 0.001; Composite.remove(engine.world, b);
        fx.smoke(b.position.x, b.position.y, YARN_R * 1.3, 4); const n0 = fx.parts.length; fx.burst('fur', b.position.x, b.position.y, 5, 260, {up: 120, size: 0.8, life: 0.8, drag: 2.4, g: 300});
        for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = o.col; if (i % 3 === 0) SFX.poof(); }
      if (o.fade) { o.fade += dt; o.sp.alpha = Math.max(0, 1 - o.fade / 0.2); o.sp.scale.set(0.5 * (1 + o.fade * 2)); if (o.fade > 0.2) { o.sp.destroy(); r.balls.splice(i, 1); } }
    }
    if (r.n >= YARN_N && !r.balls.length) { const busy = restless(); r.still = busy ? 0 : r.still + dt; }
    if ((r.n >= YARN_N && !r.balls.length && r.still > 0.8) || r.t > 11) endSpell();
  }
  function clearSpell() { const r = spell.run; if (!r) return; r.clean?.(); if (r.type === 'chili') for (const H of r.hots) { if (!H.done) H.sp.destroy(); const d = H.d; if (d.heat) { if (!d.heat.gl.destroyed) d.heat.gl.destroy(); if (!d.dead) { d.sprite.scale.set(d.heat.sx, d.heat.sy); d.sprite.tint = 0xFFFFFF; } } d.heat = null; } if (r.type === 'balloon') for (const d of r.mice) if (d.infl && !d.dead) { Body.scale(d.body, 1 / d.infl.bs, 1 / d.infl.bs); d.infl = null; d.body.sleepThreshold = 60; d.sprite.tint = 0xFFFFFF; } for (const o of r.balls) { if (!o.fade) Composite.remove(engine.world, o.body); o.sp.destroy(); } spell.run = null; }
  function endSpell() {
    clearSpell(); cam.release();
    if (dyn.some(d => d.mat === 'mouse' || d.mat === 'robot')) { if (!onSling && !queue.length) { state = 'between'; endTurn(); return; } state = 'ready'; return; }   // (última oportunidad gastada: sin gatos → se pierde)
    unSling(); endTurn();                                                  // limpió la sala: el gato de la resortera regresa a la fila
  }
  // ---------- HECHIZO 2 (AB2: Pig Inflater) — ¡RATONES GLOBO! ----------
  // Todos los ratones se inflan a bocanadas (3 "puf" con rebote elástico), flotan temblando y TRUENAN como globos; el tronido
  // empuja lo de alrededor (puede tirar la torre). Los duros (dedal y Rata con corona) no truenan: se desinflan como globo suelto y
  // quedan lastimados (-50 % de vida) y mareados — así el hechizo ayuda mucho pero no gana solo el nivel. Mismas reglas que el estambre (1 hechizo por nivel, no en el jefe, no gasta gato).
  // Inventario localStorage['gatos.balloon'] (empieza con 2; el premio de 3★ da el hechizo del que tengas menos). ?balloon=n lo fija.
  const BAL_ID = SPELL_ID + 1, BAL_K = {small: 2.5, thimble: 2.3, boss: 2.0}, PUFF = 0.42, NPUFF = 3;
  CARD_COL.balloon = ['#FFC0D8', '#D2386E'];
  function drawBalloonMouse(k, x, y, r) { // ratón-globo (carta, selector, premio)
    k.lineCap = 'round'; k.lineJoin = 'round';
    k.strokeStyle = '#1F2240'; k.lineWidth = 6; k.beginPath(); k.moveTo(x, y + r * 1.1); k.bezierCurveTo(x - r * 0.4, y + r * 1.4, x + r * 0.4, y + r * 1.65, x - r * 0.05, y + r * 2.0); k.stroke();
    k.strokeStyle = '#F4F0FF'; k.lineWidth = 2.5; k.stroke();                                                  // hilo rizado
    k.fillStyle = '#8E8AA6'; k.strokeStyle = '#1F2240'; k.lineWidth = 4; k.beginPath(); k.moveTo(x - r * 0.16, y + r * 1.18); k.lineTo(x + r * 0.16, y + r * 1.18); k.lineTo(x, y + r * 0.98); k.closePath(); k.fill(); k.stroke(); // nudito
    k.save(); k.translate(x, y); k.scale(1.12, 1.05); ART.mouse(k, 0, 0, r, 'small', {look: -1, expr: 'scared'}); k.restore();
    k.fillStyle = 'rgba(255,255,255,0.5)'; k.beginPath(); k.ellipse(x - r * 0.52, y - r * 0.3, r * 0.14, r * 0.28, 0.5, 0, Math.PI * 2); k.fill(); // brillo de globo
  }
  const balloonTex = canvasTex(150, 190, k => drawBalloonMouse(k, 75, 78, 40), 2);
  let balInv = 2; try { const v = localStorage.getItem('gatos.balloon'); if (v != null) balInv = +v; } catch (e) {}
  { const q = new URLSearchParams(location.search); if (q.has('balloon')) balInv = +q.get('balloon'); }
  const saveBal = () => { try { localStorage.setItem('gatos.balloon', String(balInv)); } catch (e) {} };
  const balAvail = () => spellOk() && balInv > 0;
  const makeBalloonCard = () => Object.assign(spellCard('balloon', balloonTex, 0.5, [[balloonTex, 0.26], [balloonTex, 0.26]], 'GLOBOS', balInv, castBalloon), {qid: BAL_ID, kind: 'balloon'});
  const SPELLS = [{id: SPELL_ID, avail: spellAvail, make: makeSpellCard}, {id: BAL_ID, avail: balAvail, make: makeBalloonCard}];
  const elasticOut = u => u >= 1 ? 1 : Math.pow(2, -10 * u) * Math.sin((u * 10 - 0.75) * Math.PI * 2 / 3) + 1;
  function castBalloon() {
    if (!castOk() || !balAvail() || sling.aiming || ui.cardOpen || cam.mode === 'flyover') return false;
    const mice = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.ride).sort((a, b) => a.body.position.x - b.body.position.x);
    if (!mice.length) return false;
    if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; }
    questProg('spell'); spell.used = true; spell.kind = 'balloon'; balInv--; saveBal(); tutDone = true; state = 'spell'; roomShots += 3;
    mice.forEach((d, i) => { d.infl = {t: -0.7 - i * 0.22, k: 1, from: 1, bs: 1, puff: 0, max: BAL_K[d.kind] || 2.3}; Sleeping.set(d.body, false); d.body.sleepThreshold = Infinity; d.laugh = 0; });
    spell.run = {type: 'balloon', t: 0, balls: [], mice, still: 0};
    ui.banner('¡RATONES GLOBO!', 'HECHIZO'); SFX.whoosh(); setTimeout(() => SFX.fanfare(), 120);
    const xs = mice.map(d => d.body.position.x), ys = mice.map(d => d.body.position.y), x0 = Math.min(...xs) - 350, x1 = Math.max(...xs) + 350;
    const zk = Math.max(1, Math.min(1.7, (LEVEL_W + 200) / (x1 - x0 + 700))), z = cam.fitZoom * zk;
    cam.follow({position: {x: (x0 + x1) / 2, y: Math.min(GROUND - cam.sh / z * 0.36, Math.min(...ys) - 60)}}, zk);
    queue.forEach(q => { q.alert = 1.2; });
    setTimeout(() => { const o = mice[Math.floor(Math.random() * mice.length)]; // uno se da cuenta de lo que le pasa
      if (o && !o.dead && dyn.includes(o)) { say(o, ['¡ME SIENTO\nRARO!', '¡¿QUÉ ME\nPASA?!', '¡AY, MI\nPANCITA!'][Math.floor(Math.random() * 3)], 1.3, 0.8); SFX.squeak(); } }, 350);
    return true;
  }
  function updateBalloon(r, dt) {
    if (r.t > 1.5 && !r.banOff) { r.banOff = true; ui.hideBanner(); }
    for (const d of r.mice) { const I = d.infl; if (!I || d.dead) continue; I.t += dt; if (I.t < 0) continue;
      const b = d.body;
      if (!I.end) {
        const n = Math.min(NPUFF, Math.floor(I.t / PUFF) + 1), u = Math.min(1, (I.t - (n - 1) * PUFF) / 0.3);
        if (n > I.puff) { I.puff = n; I.from = I.k; SFX.inflate(); }                  // cada bocanada: "fuuu" y rebote
        if (I.t < NPUFF * PUFF) I.k = I.from + (1 + (I.max - 1) * n / NPUFF - I.from) * elasticOut(u);
        else { I.k = I.max * (1 + Math.sin(I.t * 38) * 0.025 * Math.min(1, (I.t - NPUFF * PUFF) / 0.4));   // ya inflado: flota y tiembla
          Body.setVelocity(b, {x: b.velocity.x * 0.9, y: b.velocity.y + (-1.5 - b.velocity.y) * Math.min(1, dt * 4)});
          Body.setAngularVelocity(b, b.angularVelocity * 0.85 + Math.sin(I.t * 9) * 0.003);
          if (I.t > NPUFF * PUFF + 0.75) { popBalloon(d); continue; } }
      } else { // la grandota se desinfla como globo suelto (zigzag) y queda lastimada
        I.e += dt; const u = Math.min(1, I.e / 0.8), a = I.dir + Math.sin(I.e * 25) * 0.8; I.k = I.max + (1 - I.max) * u;
        Body.setVelocity(b, {x: Math.cos(a) * 4 * (1 - u), y: Math.sin(a) * 4 * (1 - u) + b.velocity.y * 0.3}); Body.setAngularVelocity(b, Math.sin(I.e * 20) * 0.08 * (1 - u));
        if (Math.random() < dt * 30) fx.burst('smoke', b.position.x, b.position.y + d.r * I.k * 0.8, 1, 60, {up: -20, life: 0.5, size: 0.25, drag: 3});
        if (u >= 1) { Body.scale(b, 1 / I.bs, 1 / I.bs); d.infl = null; b.sleepThreshold = 60; d.sprite.tint = 0xFFFFFF; damage(d, d.max * 0.5); d.grace = time + 1.2; Body.setVelocity(b, {x: 0, y: Math.max(0, b.velocity.y)}); Body.setAngularVelocity(b, 0); if (!d.dead) { d.dizzyT = 2.5; say(d, '¡ME LAS\nPAGARÁN!', 1.4, 0.8); } continue; }
      }
      // el cuerpo crece con el dibujo (un poco menos) y empuja lo que tenga alrededor
      const pk = 1 + (I.k - 1) * 0.8; if (Math.abs(pk - I.bs) > 0.005) { Body.scale(b, pk / I.bs, pk / I.bs); I.bs = pk; }
    }
    r.mice = r.mice.filter(d => d.infl && !d.dead);
    if (!r.mice.length) { const busy = restless(); r.still = busy ? 0 : r.still + dt; }
    if ((!r.mice.length && r.still > 0.8) || r.t > 12) endSpell();
  }
  function popBalloon(d) {
    const I = d.infl, x = d.body.position.x, y = d.body.position.y, R = d.r * I.k;
    if (d.kind !== 'small') { I.end = true; I.e = 0; I.dir = -Math.PI / 2 + (Math.random() - 0.5) * 1.4; SFX.deflate();
      if (d.kind === 'thimble' && d.hat !== 'none') { hatOff(d, I.k, 1.2); fx.burst('star', x, y - R * 0.8, 6, 360, {up: 160, size: 0.5, life: 0.5, drag: 2}); } // ¡plinc! al estirarse la cabeza, el dedal sale disparado
      return; }
    fx.ring(x, y, R * 2.2, 0xFFFFFF);
    const n0 = fx.parts.length; fx.burst('fur', x, y, 14, 560, {up: 120, size: 1, life: 0.9, drag: 2, g: 420, w: R, h: R});
    for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = [0xB9B2C8, 0xFFB3C8, 0x8E86A0][j % 3];   // pedacitos de "hule"
    fx.burst('star', x, y, 6, 420, {up: 160, size: 0.5, life: 0.6, drag: 1.5});
    SFX.bang(); cam.shake(9);
    d.infl = null; destroyDyn(d);                        // puf + 5,000 + los vecinos voltean
    blast(x, y, R * 2.4, 6, 0);                           // el tronido solo empuja lo de alrededor (sin daño: no detona cuetes)
  }
  function balloonLook(d) {
    const I = d.infl, f = Math.min(1, (I.k - 1) / 1.5);
    d.sprite.scale.x *= I.k; d.sprite.scale.y *= I.k * (I.end ? 1 : 1 + 0.04 * f);    // un pelín más alto: forma de globo
    d.sprite.tint = (255 << 16) | (Math.round(255 - 50 * f) << 8) | Math.round(255 - 36 * f);   // la piel estirada se pone rosita
    if (!I.end && I.t > NPUFF * PUFF) d.sprite.x += Math.sin(time * 60) * 3;            // tiembla antes de tronar
  }
  // ---------- HECHIZO 3 (AB2: Hot Chili) — ¡CHILE PICOSO! ----------
  // Caen 3 chiles enojados sobre los bloques "clave" (los que tienen más ratones cerca); cada bloque se calienta al rojo vivo
  // (tiembla, se hincha, echa vapor y chispas, chisporrotea cada vez más rápido) y a los ~1.3 s EXPLOTA como un cuete.
  // Mismas reglas que los otros (1 hechizo por nivel, no en el jefe, no gasta gato). Inventario localStorage['gatos.chili'] (empieza con 2), ?chili=n.
  const CHILI_ID = SPELL_ID + 2, CHILI_N = 2, HEAT = 1.3, DROP = 0.42;
  CARD_COL.chili = ['#FFB98A', '#D8361C'];
  function drawChili(k, x, y, s) { // chile rojo con cejas de enojo (carta, selector, premio y el que cae)
    k.save(); k.translate(x, y); k.rotate(-0.25); k.lineCap = 'round'; k.lineJoin = 'round';
    const body = () => { k.beginPath(); k.moveTo(-0.42 * s, -0.62 * s); k.bezierCurveTo(0.4 * s, -0.78 * s, 0.82 * s, 0.05 * s, 0.5 * s, 1.0 * s);
      k.bezierCurveTo(0.34 * s, 0.3 * s, -0.08 * s, -0.12 * s, -0.56 * s, -0.22 * s); k.quadraticCurveTo(-0.74 * s, -0.46 * s, -0.42 * s, -0.62 * s); k.closePath(); };
    k.strokeStyle = '#1F2240'; k.lineWidth = 15; k.beginPath(); k.moveTo(-0.55 * s, -0.5 * s); k.quadraticCurveTo(-0.62 * s, -0.9 * s, -0.3 * s, -1.02 * s); k.stroke();
    k.strokeStyle = '#4FA82E'; k.lineWidth = 8; k.stroke();                                                    // rabito
    body(); k.fillStyle = ART.rad(k, -0.05 * s, -0.42 * s, 0.05 * s, 1.3 * s, [[0, '#FF9A7A'], [0.35, '#F0321E'], [1, '#8E0E10']]); k.fill();
    k.save(); k.clip(); k.strokeStyle = 'rgba(255,255,255,0.6)'; k.lineWidth = 0.1 * s; k.beginPath(); k.moveTo(-0.25 * s, -0.56 * s); k.bezierCurveTo(0.3 * s, -0.6 * s, 0.6 * s, -0.1 * s, 0.56 * s, 0.4 * s); k.stroke(); k.restore();
    body(); k.lineWidth = 5; k.strokeStyle = '#1F2240'; k.stroke();
    k.beginPath(); k.ellipse(-0.5 * s, -0.5 * s, 0.26 * s, 0.15 * s, -0.5, 0, Math.PI * 2); k.fillStyle = '#6BCB45'; k.fill(); k.lineWidth = 4.5; k.stroke(); // corona verde
    for (const [ex, ey] of [[-0.06, -0.28], [0.24, -0.2]]) { k.beginPath(); k.ellipse(ex * s, ey * s, 0.1 * s, 0.12 * s, 0, 0, Math.PI * 2); k.fillStyle = '#FFFFFF'; k.fill(); k.lineWidth = 3; k.stroke();
      k.beginPath(); k.arc(ex * s + 0.03 * s, ey * s + 0.03 * s, 0.05 * s, 0, Math.PI * 2); k.fillStyle = '#1F2240'; k.fill(); }
    k.lineWidth = 5; k.beginPath(); k.moveTo(-0.2 * s, -0.46 * s); k.lineTo(0.04 * s, -0.36 * s); k.moveTo(0.36 * s, -0.4 * s); k.lineTo(0.15 * s, -0.31 * s); k.stroke(); // cejas de enojo
    k.restore();
  }
  const chiliTex = canvasTex(160, 170, k => drawChili(k, 80, 92, 62), 2);
  const heatTex = canvasTex(128, 128, k => { k.fillStyle = ART.rad(k, 64, 64, 0, 64, [[0, 'rgba(255,220,120,1)'], [0.35, 'rgba(255,120,40,0.75)'], [1, 'rgba(255,40,0,0)']]); k.fillRect(0, 0, 128, 128); });
  let chiInv = 2; try { const v = localStorage.getItem('gatos.chili'); if (v != null) chiInv = +v; } catch (e) {}
  { const q = new URLSearchParams(location.search); if (q.has('chili')) chiInv = +q.get('chili'); }
  const saveChi = () => { try { localStorage.setItem('gatos.chili', String(chiInv)); } catch (e) {} };
  const chiAvail = () => spellOk() && chiInv > 0;
  const makeChiliCard = () => Object.assign(spellCard('chili', chiliTex, 0.5, [[chiliTex, 0.26], [chiliTex, 0.26]], 'CHILE', chiInv, castChili), {qid: CHILI_ID, kind: 'chili'});
  SPELLS.push({id: CHILI_ID, avail: chiAvail, make: makeChiliCard});
  const hotOk = d => !d.dead && !d.enter && !d.heat && !d.patrol && d.mat !== 'mouse' && d.mat !== 'robot' && d.mat !== 'tnt' && d.mat !== 'rocket'; // los cuetes no: la cadena ganaría sola
  // el bloque "clave": el que tiene más ratones cerca (los duros pesan más); un poco de premio a los grandes
  function hotScore(d) { const p = d.body.position; let s = 0.15 * Math.min(1, d.w * d.h / 20000);
    for (const m of dyn) if (m.mat === 'mouse' && !m.dead) { const mp = m.body.position, k = m.kind === 'small' ? 1 : 1.4;
      s += Math.max(0, 1 - Math.hypot(mp.x - p.x, mp.y - p.y) / 420) * k;
      if (d.hung && mp.y > p.y + 60 && Math.abs(mp.x - p.x) < d.w / 2 + 140) s += 0.7 * k; }   // colgado/con globos: al quemarse la cuerda cae encima
    return s; }
  function pickHot(taken) {
    let best = null, bs = -1;
    for (const d of dyn) { if (!hotOk(d) || taken.some(o => o === d || Math.hypot(o.body.position.x - d.body.position.x, o.body.position.y - d.body.position.y) < 320)) continue;
      const s = hotScore(d); if (s > bs) { bs = s; best = d; } }
    return best;
  }
  function castChili() {
    if (!castOk() || !chiAvail() || sling.aiming || ui.cardOpen || cam.mode === 'flyover') return false;
    const taken = []; for (let i = 0; i < CHILI_N; i++) { const d = pickHot(taken); if (d) taken.push(d); }
    if (!taken.length) return false;
    if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; }
    questProg('spell'); spell.used = true; spell.kind = 'chili'; chiInv--; saveChi(); tutDone = true; state = 'spell'; roomShots += 3;
    const hots = taken.map((d, i) => { const sp = new Sprite(chiliTex); sp.anchor.set(0.5); sp.scale.set(0.5); sp.visible = false; actors.addChild(sp); return {d, sp, t: -0.75 - i * 0.5, x: d.body.position.x, y: d.body.position.y}; });
    spell.run = {type: 'chili', t: 0, balls: [], hots, still: 0, said: false};
    ui.banner('¡CHILE PICOSO!', 'HECHIZO'); SFX.whoosh(); setTimeout(() => SFX.fanfare(), 120);
    const xs = taken.map(d => d.body.position.x), ys = taken.map(d => d.body.position.y), x0 = Math.min(...xs) - 300, x1 = Math.max(...xs) + 300;
    const zk = Math.max(1.25, Math.min(1.9, (LEVEL_W + 200) / (x1 - x0 + 500))), z = cam.fitZoom * zk;
    cam.follow({position: {x: (x0 + x1) / 2, y: Math.min(GROUND - cam.sh / z * 0.36, Math.min(...ys) - 80)}}, zk);
    queue.forEach(q => { q.alert = 1.2; });
    return true;
  }
  function updateChili(r, dt) {
    if (r.t > 1.5 && !r.banOff) { r.banOff = true; ui.hideBanner(); }
    for (const H of r.hots) { if (H.done) continue; H.t += dt;
      // el bloque ya no está (lo tumbó otra explosión) antes de que caiga su chile: busca otro bloque clave
      if (H.t < DROP && H.d.dead) { const n = pickHot(r.hots.filter(o => o !== H && !o.done).map(o => o.d)); if (n) H.d = n; else { H.done = true; H.sp.destroy(); continue; } }
      if (H.t < 0) continue;
      const d = H.d, p = d.dead ? H : d.body.position, an = d.dead ? 0 : d.body.angle, top = p.y - (Math.abs(Math.cos(an)) * d.h + Math.abs(Math.sin(an)) * d.w) * 0.5;
      if (!d.dead) { H.x = p.x; H.y = p.y; }
      if (H.t < DROP) { // cae girando desde arriba
        const u = H.t / DROP; H.sp.visible = true; H.sp.position.set(p.x + (1 - u) * 160, top - 30 - (1 - u * u) * 900); H.sp.rotation = (1 - u) * 6; H.sp.scale.set(0.65);
        fx.streak(H.sp.x, H.sp.y, 14, 0xFFB080); continue; }
      if (!H.heat) { H.heat = true; const gl = new Sprite(heatTex); gl.anchor.set(0.5); gl.alpha = 0; actors.addChildAt(gl, Math.max(0, actors.getChildIndex(d.sprite))); d.heat = {t: 0, nx: 0, sx: d.sprite.scale.x, sy: d.sprite.scale.y, gl}; SFX.thump(0.5); SFX.pop(); Sleeping.set(d.body, false);
        fx.burst('flame', p.x, top, 8, 260, {up: 160, g: -120, drag: 2, life: 0.5, size: 1}); fx.ring(p.x, top, 90, 0xFFB060, 0.3);
        if (!r.said) { r.said = true; const nb = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.ride).sort((a, b) => Math.hypot(a.body.position.x - p.x, a.body.position.y - p.y) - Math.hypot(b.body.position.x - p.x, b.body.position.y - p.y))[0];
          if (nb) { nb.hurt = 0.3; say(nb, ['¡HUELE A\nQUEMADO!', '¡¿QUIÉN PIDIÓ\nPICANTE?!', '¡ESTO VA A\nTRONAR!', '¡AGUAAA!'][Math.floor(Math.random() * 4)], 1.4, 0.8); SFX.squeak(); } } }
      const e = H.t - DROP;
      if (e < 0.18) { const u = e / 0.18; H.sp.position.set(p.x, top - 30 + u * 40); H.sp.scale.set(0.65 * (1 + u * 0.5), 0.65 * (1 - u * 0.7)); H.sp.alpha = 1 - u; H.sp.rotation = 0; } // se "derrite" dentro del bloque
      else H.sp.visible = false;
      if (!d.dead) d.heat.t = e;
      if (e >= HEAT || d.dead) { H.done = true; H.sp.destroy(); chiliBoom(d, H.x, H.y); }
    }
    if (r.hots.every(H => H.done)) { const busy = restless() || booms.length || rockets.length; r.still = busy ? 0 : r.still + dt; }
    if ((r.hots.every(H => H.done) && r.still > 0.8) || r.t > 12) endSpell();
  }
  function chiliBoom(d, x, y) {
    if (d.heat) { d.heat.gl.destroy(); d.heat = null; } if (!d.dead) destroyDyn(d);                        // pedazos + puntos (y si era caja de cuetes, también truena)
    fx.explosion(x, y, 190); fx.shock(x, y, 330, 0xFFD8A8, 0.42, bgTheme === 'garden' ? 0xEEE0C6 : dustTint(ground)); fx.burst('flame', x, y, 18, 620, {up: 220, g: -60, drag: 2.2, life: 0.6, size: 1.3});
    blast(x, y, 200, 14, 8, {can: 1.2});
    cam.shake(22); cam.punch(0.04); SFX.boom(); SFX.crackle(); screenFlash = 0.08; startle(x, 0.7);
  }
  // al rojo vivo: el bloque se tiñe rojo-naranja latiendo cada vez más rápido, se hincha, tiembla, echa vapor y chispas, chisporrotea
  function heatLook(d, dt) {
    const H = d.heat, u = Math.min(1, H.t / HEAT), p = d.body.position, f = 6 + 26 * u * u, pul = 0.5 + 0.5 * Math.sin(H.t * f);
    const v = Math.min(1, u * 2) * (0.65 + 0.35 * pul), g = Math.round(255 - 170 * v), b = Math.round(255 - 215 * v);
    d.sprite.tint = (255 << 16) | (g << 8) | b;
    const sw = 1 + 0.07 * u * pul; d.sprite.scale.set(H.sx * sw, H.sy * sw); d.sprite.x += Math.sin(time * 70) * 4 * u; d.sprite.y += Math.cos(time * 63) * 2 * u;
    if (H.gl.parent === d.sprite.parent) { H.gl.position.set(p.x, p.y); H.gl.rotation = d.body.angle; H.gl.scale.set((d.w + 120) / 128 * (1 + 0.15 * pul * u), (d.h + 120) / 128 * (1 + 0.15 * pul * u)); H.gl.alpha = Math.min(1, u * 1.6) * (0.45 + 0.35 * pul); }
    if (Math.random() < dt * (6 + 18 * u)) { const n0 = fx.parts.length;
      fx.burst('smoke', p.x + (Math.random() - 0.5) * d.w * 0.7, p.y - d.h * 0.4, 1, 30, {up: 90, g: -90, drag: 1.5, life: 0.9, size: 0.3 + d.w / 900, grow: 1.6});
      for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xEEE8F0; fx.parts[i].maxA = 0.55; fx.parts[i].s.alpha = 0; } }
    if (u > 0.3 && Math.random() < dt * 14 * u) fx.burst('flame', p.x + (Math.random() - 0.5) * d.w * 0.8, p.y + (Math.random() - 0.5) * d.h * 0.6, 1, 120, {up: 120, g: -150, drag: 2, life: 0.35, size: 0.6 + u * 0.5, grow: -0.6});
    if (H.t >= H.nx) { H.nx = H.t + 0.3 - 0.2 * u; SFX.sizzle(0.4 + 0.6 * u); }
    if (u > 0.2) heatRopes(d, p, u, dt);
  }
  // el calor alcanza cuerdas y globos: los globos de cerca se hinchan y truenan; la cuerda/hilo del bloque al rojo se quema y se suelta
  function heatRopes(d, p, u, dt) {
    const R = Math.max(d.w, d.h) / 2 + 190;
    for (const r of ropes) { if (r.cut) continue;
      if (r.d === d) { if (u < 0.55 || Math.random() > dt * 3) continue; const B = ropeEnd(r), v = r.bal ? 0.82 : 0.9, x = r.A.x + (B.x - r.A.x) * v, y = r.A.y + (B.y - r.A.y) * v;
        fx.burst('flame', x, y, 6, 160, {up: 120, g: -150, drag: 2, life: 0.4, size: 0.7}); fx.burst('smoke', x, y, 2, 40, {up: 80, g: -90, life: 0.8, size: 0.4, grow: 1.5}); SFX.sizzle(0.7);
        cutRope(r, v); continue; }
      if (!r.bal) continue; const dd = balDist(r, p.x, p.y); if (dd > R) continue;
      const Q = r.bal; if (!Q.wob) { Q.wob = 0.5; SFX.stretch(0.15); }                                      // se zangolotea con el aire caliente
      if (Math.random() < dt * 5 * u * (1 - dd / R + 0.3)) cutRope(r, 'pop');
    }
  }
  // ---------- HECHIZO 5 (AB2: Mighty Eagle) — ¡ZARPAZO GIGANTE! ----------
  // Un gato GIGANTE (atigrado con calcetín blanco, como Omi) asoma la pata desde arriba de la pantalla: su sombra oscurece la fortaleza,
  // los ratones miran hacia arriba aterrados, la pata baja, se echa para atrás (anticipación) y barre la fortaleza de izquierda a derecha
  // como un péndulo con las garras de fuera (4 estelas de garra). Lo que toca sale volando en la dirección del zarpazo (ratones casi
  // siempre mueren; cartón/frascos se rompen; las latas salen volando) y los bloques que aguantan quedan RAYADOS (3 arañazos).
  // Corta cuerdas y revienta globos al pasar. Es el más fuerte → inventario empieza en 1 y el premio de 3 estrellas casi no lo da.
  // Mismas reglas (1 hechizo por nivel, no en el jefe, no gasta gato). localStorage['gatos.paw'], ?paw=n.
  const PAW_ID = SPELL_ID + 4, PAW_S = 150, PAW_SC = 2.0, PAW_R = 300, PAW_ARM = 600;
  const PAW_T = {enter: 0.85, hold: 1.5, swing: 1.68, swEnd: 2.2, out: 2.6, gone: 3.2};
  CARD_COL.paw = ['#FFE2B8', '#B8661E'];
  // dedos (centro, en unidades de s respecto al centro de la pata) y garras: base dentro del dedo, punta curva hacia adelante y abajo
  const PAW_TOES = [[0.5, -0.4], [0.76, -0.08], [0.74, 0.28], [0.48, 0.56]];
  const PAW_TIPS = PAW_TOES.map(([x, y]) => { const dx = x - 0.02, dy = y - 0.08, l = Math.hypot(dx, dy); return [x + dx / l * 0.68, y + dy / l * 0.68 + 0.16]; });
  // pata de gato gigante vista de lado: brazo atigrado peludo que sube, calcetín blanco, mano con 4 dedos hacia +x, garras curvas y cojincitos rosas
  function drawPaw(k, x, y, s, armLen) {
    let sd = 7; const rnd = () => ((sd = (sd * 9301 + 49297) % 233280) / 233280);
    const lw = Math.max(4, s * 0.075); k.save(); k.translate(x, y); k.lineJoin = 'round'; k.lineCap = 'round';
    // brazo con orillas de pelo (mechones irregulares que apuntan hacia abajo)
    const xl = -0.74 * s, xr = 0.46 * s, y0 = -0.15 * s, y1 = -armLen, wid = yy => (y0 - yy) * 0.035;
    const edgeR = [], edgeL = [];
    for (let yy = y0; yy > y1; ) { const st = (0.16 + rnd() * 0.16) * s; edgeR.push([xr + wid(yy), yy, (0.03 + rnd() * 0.06) * s, st]); yy -= st; }
    for (let yy = y0; yy > y1; ) { const st = (0.16 + rnd() * 0.16) * s; edgeL.push([xl - wid(yy), yy, (0.03 + rnd() * 0.06) * s, st]); yy -= st; }
    const arm = () => { k.beginPath(); k.moveTo(xr, y0);
      for (const [ex, ey, a, st] of edgeR) { k.lineTo(ex + a, ey - st * 0.15); k.lineTo(ex - a * 0.2, ey - st); }
      k.lineTo(xr + wid(y1), y1); k.lineTo(xl - wid(y1), y1);
      for (let i = edgeL.length - 1; i >= 0; i--) { const [ex, ey, a, st] = edgeL[i]; k.lineTo(ex + a * 0.2, ey - st); k.lineTo(ex - a, ey - st * 0.15); }
      k.closePath(); };
    arm(); k.fillStyle = ART.lin(k, xl - s * 0.3, 0, xr + s * 0.3, 0, [[0, '#6B5843'], [0.4, '#A89273'], [0.72, '#C4AD8C'], [1, '#7E6A52']]); k.fill();
    k.save(); arm(); k.clip();
    // rayas atigradas: irregulares, curvas (el brazo es redondo), adelgazan en las puntas y no siempre cruzan todo el brazo
    for (let yy = -0.95 * s, i = 0; yy > y1; yy -= (0.34 + rnd() * 0.2) * s, i++) {
      const w = wid(yy), A = xl - w - 0.05 * s, Bx = xr + w + 0.05 * s, full = rnd() < 0.6, fromL = i % 2 === 0;
      const a = full || fromL ? A : A + (Bx - A) * (0.25 + rnd() * 0.2), b = full || !fromL ? Bx : Bx - (Bx - A) * (0.25 + rnd() * 0.2);
      const th = (0.13 + rnd() * 0.12) * s, bow = 0.12 * s, m = (a + b) / 2 + (rnd() - 0.5) * 0.2 * s;
      k.beginPath(); k.moveTo(a, yy); k.quadraticCurveTo(m, yy + bow + th, b, yy + (rnd() - 0.5) * 0.08 * s); k.quadraticCurveTo(m, yy + bow - th, a, yy); k.closePath();
      k.fillStyle = 'rgba(62,46,31,0.8)'; k.fill();
      if (rnd() < 0.5) { const fx2 = a + (b - a) * (0.2 + rnd() * 0.6); k.beginPath(); k.ellipse(fx2, yy - 0.2 * s, 0.05 * s, 0.025 * s, 0, 0, 7); k.fill(); } }   // manchitas sueltas
    k.strokeStyle = 'rgba(255,244,222,0.22)'; k.lineWidth = 0.022 * s;                                           // pelitos claros
    for (let yy = y0 - 0.3 * s; yy > y1; yy -= 0.16 * s) { const xx = xl + (xr - xl) * (0.15 + rnd() * 0.75); k.beginPath(); k.moveTo(xx, yy); k.lineTo(xx + 0.02 * s, yy + 0.14 * s); k.stroke(); }
    k.strokeStyle = 'rgba(255,240,215,0.3)'; k.lineWidth = s * 0.07; k.beginPath(); k.moveTo(xr - 0.16 * s, y0 - 0.4 * s); k.lineTo(xr - 0.16 * s + (y0 - y1) * 0.025, y1); k.stroke(); // brillo del pelo
    // calcetín blanco con orilla de mechones
    k.beginPath(); k.moveTo(xl - 0.2 * s, -1.15 * s); for (let i = 0; i <= 9; i++) { const u = i / 9; k.lineTo(xl - 0.2 * s + u * (xr - xl + 0.4 * s), -1.15 * s + (i % 2 ? 0.17 + rnd() * 0.06 : -0.04) * s); }
    k.lineTo(xr + 0.3 * s, 0); k.lineTo(xl - 0.3 * s, 0); k.closePath(); k.fillStyle = ART.lin(k, xl, 0, xr, 0, [[0, '#D6D1C8'], [0.5, '#FFFFFF'], [1, '#E6E1D8']]); k.fill();
    k.restore(); arm(); k.lineWidth = lw; k.strokeStyle = '#1F2240'; k.stroke();
    // mano: mitón + dedos (contorno de toda la unión primero, luego relleno encima)
    const shapes = [() => k.ellipse(-0.04 * s, 0.06 * s, 0.74 * s, 0.56 * s, 0.1, 0, Math.PI * 2), ...PAW_TOES.map(([tx, ty]) => () => k.arc(tx * s, ty * s, 0.26 * s, 0, Math.PI * 2))];
    for (const f of shapes) { k.beginPath(); f(); k.lineWidth = lw * 2; k.strokeStyle = '#1F2240'; k.stroke(); }
    for (const f of shapes) { k.beginPath(); f(); k.fillStyle = ART.rad(k, 0, -0.25 * s, 0.1 * s, 1.05 * s, [[0, '#FFFFFF'], [0.7, '#F1ECE4'], [1, '#CFC8BC']]); k.fill(); }
    k.strokeStyle = '#1F2240'; k.lineWidth = lw * 0.75;                                                    // surcos entre dedos
    for (let i = 0; i < 3; i++) { const [ax, ay] = PAW_TOES[i], [bx, by] = PAW_TOES[i + 1], mx = (ax + bx) / 2, my = (ay + by) / 2, dx = mx - 0.02, dy = my - 0.08, l = Math.hypot(dx, dy);
      k.beginPath(); k.moveTo((mx + dx / l * 0.1) * s, (my + dy / l * 0.1) * s); k.lineTo((mx - dx / l * 0.16) * s, (my - dy / l * 0.16) * s); k.stroke(); }
    // cojincitos rosas asomando por abajo (dedos de abajo + cojín grande)
    for (const [bx, by, rx, ry, a] of [[0.5, 0.72, 0.13, 0.08, 0.5], [0.8, 0.44, 0.12, 0.075, 1.1], [0.02, 0.52, 0.3, 0.11, 0.08]]) {
      k.beginPath(); k.ellipse(bx * s, by * s, rx * s, ry * s, a, 0, Math.PI * 2); k.fillStyle = '#F49AAE'; k.fill(); k.lineWidth = lw * 0.55; k.strokeStyle = '#B5586E'; k.stroke(); }
    k.fillStyle = 'rgba(255,255,255,0.8)'; k.beginPath(); k.ellipse(-0.22 * s, -0.22 * s, 0.28 * s, 0.11 * s, -0.25, 0, Math.PI * 2); k.fill(); // brillo
    // garras ENCIMA: ganchos largos color marfil que salen del frente de cada dedo y se curvan hacia abajo
    PAW_TOES.forEach(([tx, ty], i) => { const [cx, cy] = PAW_TIPS[i], dx = tx - 0.02, dy = ty - 0.08, l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, px = -uy, py = ux;
      const bx = (tx + ux * 0.1) * s, by = (ty + uy * 0.1) * s, w = 0.1 * s, mx = (tx + ux * 0.46) * s, my = (ty + uy * 0.46) * s;
      const sh = () => { k.beginPath(); k.moveTo(bx + px * w, by + py * w); k.quadraticCurveTo(mx + px * w * 0.9, my + py * w * 0.9 - 0.04 * s, cx * s, cy * s);
        k.quadraticCurveTo(mx - px * w * 0.3, my - py * w * 0.3 + 0.02 * s, bx - px * w, by - py * w); k.closePath(); };
      sh(); k.lineWidth = lw * 1.5; k.strokeStyle = '#1F2240'; k.stroke();
      sh(); k.fillStyle = ART.lin(k, bx, by, cx * s, cy * s, [[0, '#D9CDB4'], [0.5, '#F6F0E2'], [1, '#FFFFFF']]); k.fill();
      k.strokeStyle = 'rgba(255,255,255,0.9)'; k.lineWidth = lw * 0.45; k.beginPath(); k.moveTo(bx + px * w * 0.4, by + py * w * 0.4); k.quadraticCurveTo(mx + px * w * 0.35, my + py * w * 0.35 - 0.03 * s, (cx * 0.7 + mx / s * 0.3) * s, (cy * 0.7 + my / s * 0.3) * s); k.stroke(); });
    k.restore();
  }
  const clawMarks = (k, x, y, sz, lw) => { k.save(); k.translate(x, y); k.lineCap = 'round';                        // tres arañazos curvos
    for (const [c, w] of [['rgba(255,160,70,0.55)', lw * 2.6], ['#1F2240', lw * 1.7], ['#FFFFFF', lw]]) { k.strokeStyle = c; k.lineWidth = w;
      for (let i = -1; i <= 1; i++) { k.beginPath(); k.moveTo(-sz * 0.5 + i * sz * 0.3, -sz * 0.5 + i * sz * 0.05); k.quadraticCurveTo(i * sz * 0.3 + sz * 0.05, -sz * 0.05, sz * 0.42 + i * sz * 0.3, sz * 0.55 - i * sz * 0.05); k.stroke(); } }
    k.restore(); };
  const pawCardTex = canvasTex(180, 170, k => { clawMarks(k, 128, 112, 70, 4.5); k.save(); k.translate(90, 112); k.rotate(-0.55); drawPaw(k, 0, 0, 44, 66); k.restore(); }, 2);
  const clawTex = canvasTex(110, 110, k => clawMarks(k, 55, 55, 72, 6), 2);
  let pawTex = null, pawShTex = null;
  const pawTexes = () => { pawTex = pawTex || canvasTex(420, 2400, k => drawPaw(k, 190, 2400 - 150, PAW_S, 2400 - 160)); // brazo largo: siempre sale de arriba de la pantalla
    pawShTex = pawShTex || canvasTex(256, 64, k => { k.fillStyle = ART.rad(k, 128, 32, 4, 128, [[0, 'rgba(20,14,30,0.9)'], [0.6, 'rgba(20,14,30,0.45)'], [1, 'rgba(20,14,30,0)']]); k.save(); k.scale(1, 0.25); k.translate(0, 96); k.fillRect(0, -128, 256, 256); k.restore(); }); };
  let pawInv = 1; try { const v = localStorage.getItem('gatos.paw'); if (v != null) pawInv = +v; } catch (e) {}
  { const q = new URLSearchParams(location.search); if (q.has('paw')) pawInv = +q.get('paw'); }
  const savePaw = () => { try { localStorage.setItem('gatos.paw', String(pawInv)); } catch (e) {} };
  const pawAvail = () => spellOk() && pawInv > 0;
  const makePawCard = () => Object.assign(spellCard('paw', pawCardTex, 0.5, [[clawTex, 0.26], [clawTex, 0.26]], 'ZARPAZO', pawInv, castPaw), {qid: PAW_ID, kind: 'paw'});
  SPELLS.push({id: PAW_ID, avail: pawAvail, make: makePawCard});
  let pawLog = [];
  function castPaw() {
    if (!castOk() || !pawAvail() || sling.aiming || ui.cardOpen || cam.mode === 'flyover') return false;
    const live = dyn.filter(d => !d.dead && !d.enter && !d.patrol); if (!live.length) return false;
    if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; }
    questProg('spell'); spell.used = true; spell.kind = 'paw'; pawInv--; savePaw(); tutDone = true; state = 'spell'; roomShots += 3; pawTexes();
    const xs = live.map(d => d.body.position.x), x0 = Math.min(...xs) - 60, x1 = Math.max(...xs) + 60;
    const arm = new Sprite(pawTex); arm.anchor.set(190 / 420, (2400 - 150) / 2400); arm.scale.set(PAW_SC); arm.visible = false;
    const sh = new Sprite(pawShTex); sh.anchor.set(0.5); sh.alpha = 0; lvlBehind.addChild(sh);
    const tr = new Graphics(), hh = ART.HATS.includes(hats.omi) ? hats.omi : 'none', FT = cached('pawFace.' + hh, () => Object.fromEntries(['angry', 'blink'].map(x => [x, catTex(imgs.omi, CATS.omi.fur, [eyes.omi.eyeL, eyes.omi.eyeR], x, CAT_R * 2.3 * 2 * 3, hh)])));   // con su sombrero puesto
    const face = new Sprite(FT.angry.tex); face.anchor.set(FT.angry.ax, FT.angry.ay); face.visible = false; actors.addChild(tr, arm, face);   // la cara del gato gigante se asoma por arriba, sobre el hombro: el brazo sale de detrás de su cabeza
    spell.run = {type: 'paw', t: 0, balls: [], x0, x1, arm, sh, tr, face, FT, tips: PAW_TIPS.map(() => []), hit: new Set(), nHit: 0, still: 0, said: false, g: null, trA: 1,
      fl: [], ft: new Graphics(), clean() { for (const o of [arm, sh, tr, face, this.ft]) if (!o.destroyed) o.destroy(); }};
    actors.addChildAt(spell.run.ft, 0);   // la estela va DETRÁS de los ratones y bloques
    pawLog = []; ui.banner('¡ZARPAZO GIGANTE!', 'HECHIZO'); SFX.whoosh(); setTimeout(() => SFX.fanfare(), 120);
    const zk = Math.max(1, Math.min(1.6, (LEVEL_W + 200) / (x1 - x0 + 900))), z = cam.fitZoom * zk;
    spell.run.camT = {position: {x: (x0 + x1) / 2, y: GROUND - cam.sh / z * 0.4}}; spell.run.camX = (x0 + x1) / 2; cam.follow(spell.run.camT, zk);   // la cámara acompaña tantito el barrido (updatePaw)
    queue.forEach(q => { q.alert = 1.4; });
    return true;
  }
  const spdK = r => Math.sin(Math.max(0, Math.min(1, (r.t - PAW_T.swing) / (PAW_T.swEnd - PAW_T.swing))) * Math.PI) * 0.6 + 0.4;
  const ease3 = u => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  function pawPose(r) { // ángulo del péndulo y largo del brazo según la fase
    const T = PAW_T, G = r.g, t = r.t, back = 0.16;
    if (t < T.hold) { const u = Math.min(1, (t - T.enter) / (T.hold - T.enter)), e = 1 - Math.pow(1 - u, 3); return [G.a0 + 0.02 * Math.sin(t * 9) * u, G.L - 1300 * (1 - e)]; }
    if (t < T.swing) { const u = (t - T.hold) / (T.swing - T.hold); return [G.a0 - back * Math.sin(u * Math.PI / 2) + 0.012 * Math.sin(t * 60), G.L - 40 * u]; } // se echa para atrás y tiembla
    if (t < T.swEnd) { const u = (t - T.swing) / (T.swEnd - T.swing); return [G.a0 - back + (G.a1 - G.a0 + back) * ease3(u), G.L - 40 + 40 * Math.sin(u * Math.PI)]; }
    if (t < T.out) { const u = (t - T.swEnd) / (T.out - T.swEnd); return [G.a1 + 0.07 * Math.sin(u * Math.PI) * (1 - u), G.L]; }       // se pasa tantito y regresa
    const u = Math.min(1, (t - T.out) / (T.gone - T.out)); return [G.a1 + 0.25 * u, G.L - 1900 * u * u];                              // se retira hacia arriba
  }
  // la cara del gato gigante (Omi real, enojado) baja desde arriba de la pantalla, mira el barrido y al final parpadea satisfecho
  function pawFace(r) {
    const T = PAW_T, F = r.face; if (F.destroyed) return;
    const kIn = r.t < 0.5 ? 0 : Math.min(1, (r.t - 0.5) / 0.6), eb = kIn >= 1 ? 1 : 1 + 2.2 * Math.pow(kIn - 1, 3) + 1.2 * Math.pow(kIn - 1, 2), kOut = r.t < T.out ? 0 : Math.min(1, (r.t - T.out) / 0.5);
    const k = Math.max(0, eb - kOut * kOut * 1.4); F.visible = k > 0.01;
    if (!F.visible) return;
    const S = app.screen.height * 0.46, z = cam.zoom, sw = (r.t - T.swing) / (T.swEnd - T.swing);
    const sx = Math.max(0.26, Math.min(0.6, toScreen(r.g ? r.g.px : (r.x0 + r.x1) / 2, 0).x / app.screen.width)) * app.screen.width, sy = -S * 0.6 + k * S * 0.92 + Math.sin(r.t * 3) * S * 0.01, q = cam.toWorld(sx, sy);
    F.position.set(q.x, q.y); F.scale.set(S / z / F.texture.height * 1.25);
    // se ladea curioso; en la anticipación se encoge (aprieta), en el barrido sigue la pata con la cabeza
    F.rotation = 0.2 + (r.t > T.hold && r.t < T.swing ? -0.1 * Math.sin((r.t - T.hold) / (T.swing - T.hold) * Math.PI / 2) : 0) + (sw > 0 && sw < 1.6 ? -0.1 + 0.28 * Math.min(1, sw) : 0);
    const smug = r.t > T.swEnd + 0.15 && r.t < T.out + 0.1 && Math.floor((r.t - T.swEnd) * 3) % 3 !== 1, ex = smug ? r.FT.blink : r.FT.angry;
    if (F.texture !== ex.tex) { F.texture = ex.tex; F.anchor.set(ex.ax, ex.ay); }
  }
  function updatePaw(r, dt) {
    const T = PAW_T, cx = (r.x0 + r.x1) / 2;
    if (r.t > 1.5 && !r.banOff) { r.banOff = true; ui.hideBanner(); }
    // la sombra de la pata gigante oscurece el piso de la fortaleza (crece mientras baja)
    if (r.t < T.gone && !r.sh.destroyed) { const k = Math.min(1, r.t / 1.2), px = r.g ? r.arm.x : cx - 260 + 120 * k;
      r.sh.position.set(px, GROUND - 6); r.sh.width = (900 + 500 * k) * (r.t > T.out ? 1 - (r.t - T.out) / (T.gone - T.out) : 1); r.sh.height = 140 + 60 * k; r.sh.alpha = 0.7 * k * (r.t > T.out ? Math.max(0, 1 - (r.t - T.out) / 0.4) : 1); }
    if (r.t > 0.45 && !r.said) { r.said = true; const ms = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz);   // todos miran hacia arriba aterrados
      ms.forEach(o => { o.hurt = 0.45; o.aimK = Math.max(o.aimK || 0, 0.6); }); SFX.squeak();
      const o = ms[Math.floor(Math.random() * ms.length)]; if (o) say(o, ['¡¿UN GATO\nGIGANTE?!', '¡NOS VA A\nBARRER!', '¡MAMÁÁÁ!', '¡¿Y ESA\nSOMBRA?!'][Math.floor(Math.random() * 4)], 1.6, 0.9); }
    pawFace(r); pawFlStep(r, dt);
    if (r.t >= T.enter && !r.g) { // geometría del péndulo: el hombro arriba de la pantalla, la pata roza el piso en el centro de la fortaleza
      const top = cam.toWorld(0, 0).y, py = Math.min(top - 320, GROUND - 1300), L = GROUND - 120 - py, hw = (r.x1 - r.x0) / 2 + 180;
      const am = Math.asin(Math.min(0.92, hw / L)); r.g = {px: cx, py, L, a0: -am - 0.42, a1: am + 0.5}; r.arm.visible = true; SFX.bigGrowl(); cam.shake(6);
      queue.forEach(q => { q.alert = 1.6; q.shiver = 0.6; }); }
    if (!r.g || r.arm.destroyed) return;
    const [a, L] = pawPose(r), ca = Math.cos(a), sa = Math.sin(a), P = {x: r.g.px + L * sa, y: r.g.py + L * ca};
    r.arm.position.set(P.x, P.y); r.arm.rotation = -a; r.arm.visible = r.t < T.gone;
    // la cámara acompaña tantito a la pata (18 % del camino, suave) y regresa al centro cuando se retira
    { const wgt = r.t < T.hold ? 0 : r.t < T.out ? 0.18 : 0.18 * Math.max(0, 1 - (r.t - T.out) / 0.8), goal = r.camX + (P.x - r.camX) * wgt;
      r.camT.position.x += (goal - r.camT.position.x) * Math.min(1, dt * 6); }
    const sw = r.t >= T.swing && r.t < T.swEnd;
    if (sw && !r.swOn) { r.swOn = true; SFX.clawSwipe(); }
    // squash & stretch: se estira en lo más rápido del barrido
    const v = sw ? Math.sin((r.t - T.swing) / (T.swEnd - T.swing) * Math.PI) : 0; r.arm.scale.set(PAW_SC * (1 - 0.06 * v), PAW_SC * (1 + 0.04 * v));
    // estelas de las 4 garras
    const S = PAW_S * PAW_SC, tw = q => ({x: P.x + (q[0] * ca + q[1] * sa) * S, y: P.y + (-q[0] * sa + q[1] * ca) * S});
    if (sw || (r.t < T.swEnd + 0.06 && r.swOn)) PAW_TIPS.forEach((q, i) => { r.tips[i].push(tw(q)); if (r.tips[i].length > 16) r.tips[i].shift(); });
    if (r.t > T.swEnd) r.trA = Math.max(0, r.trA - dt / 0.45);
    if (!r.tr.destroyed) { r.tr.clear(); if (r.trA > 0) for (const pts of r.tips) if (pts.length > 1) {
      for (const [w, c, al] of [[110, 0xFFB45A, 0.28], [62, 0x1F2240, 0.25], [40, 0xFFFFFF, 0.95]]) { r.tr.moveTo(pts[0].x, pts[0].y); for (let j = 1; j < pts.length; j++) r.tr.lineTo(pts[j].x, pts[j].y);
        r.tr.stroke({color: c, width: w * (0.5 + 0.5 * r.trA), alpha: al * r.trA, cap: 'round', join: 'round'}); } } }
    // al terminar el barrido los gatos de la fila brincan de gusto
    if (r.t > T.swEnd + 0.1 && !r.cheer) { r.cheer = true; queue.forEach((q, i) => { q.alert = Math.max(q.alert || 0, 1); if (!q.hop) q.hop = {t: -0.1 - i * 0.09, dur: 0.5, x0: q.sprite.x, y0: q.sprite.y, x1: q.sprite.x, y1: q.sprite.y, h: 120}; }); }
    if (!sw) return;
    // la pata raspa el piso: polvo en abanico hacia adelante y atrás (del color del piso) + rayones de tierra
    const low = P.y + PAW_S * PAW_SC * 0.62;
    if (low > GROUND - 60 && Math.random() < dt * 40) { const n0 = fx.parts.length;
      fx.burst('smoke', P.x, GROUND - 16, 2, 700 * spdK(r), {dir: -0.25, spread: 0.5, up: 120, g: -40, drag: 3, life: 0.9, size: 1.3, grow: 1.6});
      fx.burst('smoke', P.x, GROUND - 16, 1, 380, {dir: Math.PI + 0.25, spread: 0.4, up: 80, g: -40, drag: 3, life: 0.8, size: 1.0, grow: 1.5});
      for (let j = n0; j < fx.parts.length; j++) { fx.parts[j].s.tint = bgTheme === 'garden' ? 0xD9C7A2 : dustTint(ground) ?? 0xEDE3D3; fx.parts[j].maxA = 0.75; }
      if (!r.scrape) { r.scrape = true; SFX.thump(0.9); cam.shake(10); } }
    // golpe: cápsula pata → antebrazo; empuja en la dirección del barrido (tangente del péndulo) + un poco hacia arriba
    const B = {x: P.x - sa * PAW_ARM, y: P.y - ca * PAW_ARM}, tx = ca, ty = -sa, spd = 0.45 + 0.55 * v;
    cutRopesNear(P.x, P.y, PAW_R);
    for (const d of [...dyn]) { if (d.dead || d.enter || d.patrol || r.hit.has(d)) continue;
      const p = d.body.position, ex = B.x - P.x, ey = B.y - P.y, u = Math.max(0, Math.min(1, ((p.x - P.x) * ex + (p.y - P.y) * ey) / (ex * ex + ey * ey)));
      const dist = Math.hypot(p.x - P.x - ex * u, p.y - P.y - ey * u) - Math.min(d.w, d.h) * 0.45; if (dist > PAW_R) continue;
      r.hit.add(d); r.nHit++; const m = Math.min(1.5, Math.sqrt(40 / d.body.mass)), push = 24 * spd;
      Sleeping.set(d.body, false); if (d.zz) wakeMouse(d);
      Body.setVelocity(d.body, {x: tx * push * m + d.body.velocity.x * 0.2, y: ty * push * m * 0.6 - (6 + 5 * spd) * m});
      Body.setAngularVelocity(d.body, d.body.angularVelocity + (0.12 + Math.random() * 0.15) * m);
      const hp = d.max || 10, dmg = (d.mat === 'mouse' ? 16 : 24) * spd * FRAGILE[d.mat] * (d.frz ? FRZ_K[d.mat] ?? 1 : 1);
      if (d.mat === 'mouse' && !d.ride && d.life - dmg <= 0 && !d.infl && time >= (d.grace || 0)) pawFling(r, d, tx, ty, m, push);   // AB2 Mighty Eagle: sale volando gritando y revienta al caer
      else damage(d, (d.mat === 'mouse' ? 16 : 24) * spd * FRAGILE[d.mat], push);
      pawLog.push([d.mat, Math.round(p.x), +spd.toFixed(2), d.dead ? 'muere' : d.pawFl ? 'vuela' : Math.round(Math.max(0, d.life) / hp * 100) + '%']);
      fx.burst('star', p.x, p.y, 4, 420, {up: 160, size: 0.8, life: 0.5}); { const n0 = fx.parts.length; fx.burst('fur', P.x, P.y, 3, 300, {up: 100, size: 0.9, life: 0.9, drag: 2.2, g: 260});
        for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = j % 2 ? 0xB59A74 : 0xFFFFFF; }
      SFX.hit(d.mat, 1);
      if (!d.dead && d.mat !== 'mouse') scratch(d, a);
      if (r.nHit === 1) { cam.shake(22); cam.punch(0.05); screenFlash = 0.07; startle(P.x, 1); SFX.slam(); }
    }
  }
  // ratón que recibió un zarpazo mortal: NO revienta en su lugar → sale volando dando vueltas, gritando, con estela de velocidad,
  // y hace ¡puf! al chocar con algo / tocar el piso / salir del nivel (o a los 1.3 s). Así se ve el golpazo (cerdos del Mighty Eagle en AB2).
  const PAW_YELL = ['¡AAAAH!', '¡AAAYYY!', '¡MI\nQUESOOO!', '¡ME VOOOY!', '¡UIIIII!'];
  function pawFling(r, d, tx, ty, m, push) {
    d.life = Math.min(d.life, 0.01); d.pawFl = {t: 0, pts: [], x0: d.body.position.x}; d.grace = time + 2; d.hurt = 2; d.dizzyT = 0; r.fl.push(d);   // inmune: revienta solo cuando pawFlStep lo decide
    const sx = tx >= 0 ? 1 : -1;   // velocidad acotada: un arco largo que se alcanza a ver (sin tope salía disparado fuera del nivel en 0.1 s)
    Body.setVelocity(d.body, {x: sx * (15 + 5 * Math.random()), y: -(13 + 5 * Math.random())});
    Body.setAngularVelocity(d.body, (tx > 0 ? 1 : -1) * (0.35 + Math.random() * 0.2));
    const nY = r.fl.filter(o => o.pawFl.yell).length;
    if (nY < 2 && Math.random() < (nY ? 0.6 : 1)) { d.pawFl.yell = 1; say(d, PAW_YELL[Math.floor(Math.random() * PAW_YELL.length)], 1.1, 0.8); SFX.squeak(); }
  }
  function pawFlStep(r, dt) {
    const g = r.ft; if (g.destroyed) return; g.clear();
    for (const d of r.fl) { const F = d.pawFl; F.t += dt;
      if (!d.dead) { const p = d.body.position, v = d.body.velocity, sp = Math.hypot(v.x, v.y);
        F.pts.push({x: p.x, y: p.y}); if (F.pts.length > 14) F.pts.shift();
        const sp0 = F.sp; F.sp = sp;
        const land = F.t > 0.3 && (p.y > GROUND - d.h * 0.6 || sp < 3 || sp < (sp0 || 0) * 0.55), out = p.x < BOUNDS.x0 - 60 || p.x > BOUNDS.x1 + 60 || p.y < cam.toWorld(0, 0).y - 400;
        if (land || out || F.t > 1.3) { F.end = F.t; d.grace = 0; d.hurt = 0; const pp = {x: p.x, y: p.y};
          fx.burst('star', pp.x, pp.y, 6, 520, {up: 220, size: 0.9, life: 0.6}); damage(d, 999, 30); if (!d.dead) destroyDyn(d);
          pawLog.push(['puf', Math.round(F.x0), Math.round(pp.x), +F.t.toFixed(2), land ? 'cae' : out ? 'fuera' : 'tiempo']); }
      } else if (F.end == null) { F.end = F.t; pawLog.push(['puf', Math.round(d.body.position.x), +F.t.toFixed(2), 'choque']); }
      // estela: banda blanca con contorno oscuro que se adelgaza hacia atrás y se desvanece al reventar
      let al = F.end == null ? 1 : Math.max(0, 1 - (F.t - F.end) / 0.3);
      const spK = d.dead ? 1 : Math.min(1, Math.max(0, (Math.hypot(d.body.velocity.x, d.body.velocity.y) - 4) / 10));   // lento = sin estela (si no, se amontona en una mancha)
      if (al > 0 && spK > 0 && F.pts.length > 2) { const n = F.pts.length - (d.dead ? 0 : 1); const al0 = al; al = al0 * spK;
        for (const [w, c, aa] of [[d.w * 1.25, 0x1F2240, 0.35], [d.w * 0.95, 0xFFFFFF, 0.9]]) for (let j = 1; j < n; j++) { const u = j / (n - 1);
          g.moveTo(F.pts[j - 1].x, F.pts[j - 1].y).lineTo(F.pts[j].x, F.pts[j].y).stroke({color: c, width: w * (0.15 + 0.85 * u), alpha: aa * al * u, cap: 'round'}); }
        if (F.end != null && F.t - F.end > 0.3) F.pts.length = 0; } }
  }
  // tres arañazos en el bloque que aguantó el zarpazo (siguen al cuerpo; se van con él)
  function scratch(d, a) {
    if (d.scr && !d.scr.destroyed) d.scr.destroy();
    const g = new Graphics(), l = Math.min(d.w, d.h) * 0.75 + Math.min(60, Math.max(d.w, d.h) * 0.2), s = Math.min(18, Math.min(d.w, d.h) * 0.16), ang = -0.6 - a - d.body.angle;
    for (let i = -1; i <= 1; i++) { const ox = -Math.sin(ang) * s * i, oy = Math.cos(ang) * s * i, dx = Math.cos(ang) * l / 2, dy = Math.sin(ang) * l / 2;
      g.moveTo(ox - dx, oy - dy).quadraticCurveTo(ox + dy * 0.12, oy - dx * 0.12, ox + dx, oy + dy).stroke({color: 0x2A1C14, width: 7, alpha: 0.75, cap: 'round'});
      g.moveTo(ox - dx * 0.8 + 2, oy - dy * 0.8 + 3).quadraticCurveTo(ox + dy * 0.12 + 2, oy - dx * 0.12 + 3, ox + dx * 0.8 + 2, oy + dy * 0.8 + 3).stroke({color: 0xFFF2DC, width: 2.5, alpha: 0.6, cap: 'round'}); }
    const par = d.sprite.parent || actors; par.addChildAt(g, par.getChildIndex(d.sprite) + 1); g.position.copyFrom(d.body.position); g.rotation = d.body.angle; d.scr = g;
  }
  // ---------- HECHIZO 4 (AB2: Blizzard) — ¡VENTISCA! ----------
  // Una ventisca barre la fortaleza de izquierda a derecha: todo lo que toca el frente de viento se CONGELA (azul hielo, capita
  // de nieve, carambanitos, escarcha que brilla; los ratones tiritan con vaho y castañean). Lo congelado queda FRÁGIL toda la
  // sala (como el hielo de AB2: cartón ×1.8, frascos ×1.5, latas ×3, ratones ×1.5). Luego caen 3–6 carámbanos (1 por cada ~230 u de fortaleza) que truenan como vidrio.
  // Mismas reglas que los otros (1 hechizo por nivel, no en el jefe, no gasta gato). Inventario localStorage['gatos.ice'] (empieza con 2), ?ice=n.
  const ICE_ID = SPELL_ID + 3, ICE_N = 6, FRZ_K = {box: 1.8, jar: 1.5, can: 3, mouse: 1.5, tnt: 1, rocket: 1}, SWEEP = 1.1;
  CARD_COL.ice = ['#E6FAFF', '#2F8FD0'];
  function drawIcicle(k, x, y, w, h) { // carámbano: cono con brillo, punta hacia abajo
    k.save(); k.translate(x, y); k.lineJoin = 'round';
    const sh = () => { k.beginPath(); k.moveTo(-w / 2, 0); k.quadraticCurveTo(-w * 0.3, -h * 0.06, 0, -h * 0.04); k.quadraticCurveTo(w * 0.3, -h * 0.06, w / 2, 0);
      k.quadraticCurveTo(w * 0.28, h * 0.45, w * 0.05, h * 0.92); k.lineTo(0, h); k.lineTo(-w * 0.05, h * 0.92); k.quadraticCurveTo(-w * 0.32, h * 0.4, -w / 2, 0); k.closePath(); };
    sh(); k.fillStyle = ART.lin(k, -w / 2, 0, w / 2, h * 0.3, [[0, '#FFFFFF'], [0.45, '#BFEFFF'], [1, '#5FB8E8']]); k.fill();
    k.save(); k.clip(); k.fillStyle = 'rgba(255,255,255,0.8)'; k.beginPath(); k.moveTo(-w * 0.28, h * 0.02); k.quadraticCurveTo(-w * 0.18, h * 0.4, -w * 0.02, h * 0.85); k.lineTo(-w * 0.08, h * 0.2); k.closePath(); k.fill();
    k.strokeStyle = 'rgba(40,120,180,0.35)'; k.lineWidth = Math.max(2, w * 0.06); k.beginPath(); k.moveTo(w * 0.12, h * 0.15); k.lineTo(w * 0.08, h * 0.5); k.stroke(); k.restore();
    sh(); k.lineWidth = Math.max(3, w * 0.1); k.strokeStyle = '#1F2240'; k.stroke(); k.restore();
  }
  function drawFlake(k, x, y, r, lw = 6) { // copo de 6 brazos con ramitas
    k.save(); k.translate(x, y); k.lineCap = 'round';
    for (const [c, l] of [['#1F2240', lw + 5], ['#FFFFFF', lw]]) { k.strokeStyle = c; k.lineWidth = l;
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, ca = Math.cos(a), sa = Math.sin(a); k.beginPath(); k.moveTo(0, 0); k.lineTo(ca * r, sa * r);
        for (const f of [0.5, 0.78]) { const bx = ca * r * f, by = sa * r * f, bl = r * (f < 0.6 ? 0.3 : 0.2);
          for (const s of [-1, 1]) { const b = a + s * 0.75; k.moveTo(bx, by); k.lineTo(bx + Math.cos(b) * bl, by + Math.sin(b) * bl); } } k.stroke(); } }
    k.restore();
  }
  // carta: nube de ventisca enojada que sopla, con copos (el resto del hechizo usa carámbanos)
  const blizTex = canvasTex(170, 160, k => {
    k.lineJoin = 'round'; k.lineCap = 'round';
    for (const [cx, cy, r] of [[118, 112, 16], [140, 132, 11]]) drawFlake(k, cx, cy, r, 3.5);
    k.strokeStyle = '#FFFFFF'; k.lineWidth = 6; for (const [y0, l] of [[96, 46], [114, 30]]) { k.beginPath(); k.moveTo(128, y0); k.quadraticCurveTo(128 + l * 0.6, y0 - 8, 128 + l, y0 + 2); k.stroke(); }
    const cloud = () => { k.beginPath(); k.arc(48, 78, 30, Math.PI * 0.55, Math.PI * 1.45); k.arc(80, 52, 36, Math.PI * 1.1, Math.PI * 1.9); k.arc(118, 70, 28, Math.PI * 1.4, Math.PI * 0.35); k.quadraticCurveTo(84, 118, 46, 106); k.closePath(); };
    cloud(); k.fillStyle = ART.rad(k, 70, 50, 8, 90, [[0, '#FFFFFF'], [0.6, '#D8F2FF'], [1, '#8CCBF0']]); k.fill(); k.lineWidth = 7; k.strokeStyle = '#1F2240'; k.stroke();
    for (const [ex, ey] of [[64, 74], [92, 72]]) { k.beginPath(); k.ellipse(ex, ey, 8, 10, 0, 0, 7); k.fillStyle = '#FFFFFF'; k.fill(); k.lineWidth = 3; k.stroke(); k.beginPath(); k.arc(ex + 2.5, ey + 2, 4, 0, 7); k.fillStyle = '#1F2240'; k.fill(); }
    k.lineWidth = 5; k.beginPath(); k.moveTo(52, 58); k.lineTo(72, 66); k.moveTo(104, 58); k.lineTo(85, 65); k.stroke();                    // cejas de enojo
    k.beginPath(); k.ellipse(108, 92, 8, 6, 0.3, 0, 7); k.fillStyle = '#2A4A7A'; k.fill(); k.lineWidth = 3.5; k.stroke();                     // boca soplando
    for (const [x, y] of [[30, 128], [62, 136], [92, 142]]) { const s = 32; k.save(); k.translate(x, y - s * 0.3); k.rotate(0.15); drawIcicle(k, 0, 0, s * 0.42, s); k.restore(); }
  }, 2);
  const icicleTex = canvasTex(70, 190, k => drawIcicle(k, 35, 8, 50, 176), 1);
  fx.T.flake = [canvasTex(40, 40, k => drawFlake(k, 20, 20, 14, 2.6))]; fx.T.snow = [canvasTex(28, 28, k => { const g = k.createRadialGradient(14, 14, 1, 14, 14, 13); g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.5, 'rgba(235,248,255,0.9)'); g.addColorStop(1, 'rgba(220,240,255,0)'); k.fillStyle = g; k.beginPath(); k.arc(14, 14, 13, 0, 7); k.fill(); })];
  fx.T.ice = [['rgba(230,250,255,0.95)', 'rgba(60,140,200,0.95)'], ['rgba(190,235,255,0.92)', 'rgba(50,120,190,0.95)'], ['#FFFFFF', 'rgba(80,160,210,0.95)']].map(([f, s]) => canvasTex(48, 48, k => { k.beginPath(); [[22, 2], [40, 18], [30, 46], [8, 36]].forEach(([x, y], i) => i ? k.lineTo(x, y) : k.moveTo(x, y)); k.closePath(); k.fillStyle = f; k.fill(); k.lineWidth = 3; k.strokeStyle = s; k.stroke(); }));
  const iceVig = new Sprite(canvasTex(512, 512, k => { k.fillStyle = ART.rad(k, 256, 256, 140, 380, [[0, 'rgba(200,235,255,0)'], [0.6, 'rgba(190,230,255,0.22)'], [1, 'rgba(215,242,255,0.8)']]); k.fillRect(0, 0, 512, 512); }));
  iceVig.alpha = 0; iceVig.visible = false; app.stage.addChildAt(iceVig, app.stage.getChildIndex(flashSp)); let iceVigA = 0;
  let iceInv = 2; try { const v = localStorage.getItem('gatos.ice'); if (v != null) iceInv = +v; } catch (e) {}
  { const q = new URLSearchParams(location.search); if (q.has('ice')) iceInv = +q.get('ice'); }
  const saveIce = () => { try { localStorage.setItem('gatos.ice', String(iceInv)); } catch (e) {} };
  const iceAvail = () => spellOk() && iceInv > 0;
  const makeIceCard = () => Object.assign(spellCard('ice', blizTex, 0.5, [[icicleTex, 0.3], [icicleTex, 0.3]], 'VENTISCA', iceInv, castIce), {qid: ICE_ID, kind: 'ice'});
  SPELLS.push({id: ICE_ID, avail: iceAvail, make: makeIceCard});
  const frzOk = d => !d.dead && !d.enter && !d.frz && !d.patrol && d.mat !== 'robot';
  let frzN = 0; const frzLog = [];
  function castIce(free) {
    if (!(free === true ? state === 'ready' && onSling && !onSling.hop : castOk()) || !(free === true ? !isBoss() : iceAvail()) || sling.aiming || ui.cardOpen || cam.mode === 'flyover') return false;
    const live = dyn.filter(frzOk); if (!live.length) return false;
    if (sling.held) { sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; }
    spell.kind = 'ice'; state = 'spell'; roomShots += 3; if (free !== true) { spell.used = true; iceInv--; saveIce(); tutDone = true; questProg('spell'); }   // modificador del reto: gratis y no gasta el hechizo del nivel
    const xs = live.map(d => d.body.position.x), x0 = Math.min(...xs) - 90, x1 = Math.max(...xs) + 90;
    spell.run = {type: 'ice', t: 0, balls: [], x0, x1, N: Math.max(3, Math.min(ICE_N, Math.round((x1 - x0) / 230))), n: 0, next: SWEEP * 0.7, still: 0, said: 0, flk: 0, gust: 0};
    if (free === true) ui.banner(MOD_TXT.ice, 'RETO DEL DÍA'); else ui.banner('¡VENTISCA!', 'HECHIZO'); SFX.whoosh(); SFX.blizzard(); setTimeout(() => SFX.fanfare(), 120);
    const zk = Math.max(1, Math.min(1.7, (LEVEL_W + 200) / (x1 - x0 + 700))), z = cam.fitZoom * zk;
    cam.follow({position: {x: (x0 + x1) / 2, y: GROUND - cam.sh / z * 0.36}}, zk);
    queue.forEach(q => { q.alert = 1.2; q.shiver = 1.4; });                  // los gatos de la fila también sienten el frío
    return true;
  }
  // congela una pieza: tinte hielo + capa de escarcha (nieve arriba, carambanitos abajo, borde brillante) que sigue al cuerpo
  function freeze(d) {
    const p = d.body.position, g = new Graphics(), cr = d.body.circleRadius, ms = d.mat === 'mouse';
    if (ms) { /* ratón: solo tinte + tiritar + vaho */ }
    else if (cr) { const R = cr + 2; g.circle(0, 0, R).stroke({color: 0xF2FCFF, width: 5, alpha: 0.85});
      if (!ms) g.ellipse(0, -R * 0.78, R * 0.62, R * 0.24).fill({color: 0xFFFFFF, alpha: 0.95}).stroke({color: 0x9FD4F0, width: 2.5}); }
    else { const w = d.w, h = d.h, cap = Math.min(16, h * 0.28);
      g.roundRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4, 8).stroke({color: 0xF2FCFF, width: 5, alpha: 0.8});
      // capita de nieve con bordes redondos (borde de arriba)
      g.roundRect(-w / 2 - 3, -h / 2 - cap * 0.55, w + 6, cap, cap / 2).fill({color: 0xFFFFFF}).stroke({color: 0x9FD4F0, width: 2.5});
      for (let x = -w / 2 + 10; x < w / 2 - 6; x += 22 + (Math.abs(Math.sin(x * 1.7)) * 14)) g.circle(x, -h / 2 - cap * 0.5, cap * 0.42).fill({color: 0xFFFFFF});
      // carambanitos colgando del borde de abajo
      const n = Math.max(1, Math.min(6, Math.round(w / 45)));
      for (let i = 0; i < n; i++) { const x = -w / 2 + (i + 0.5) * w / n + Math.sin(i * 3.1 + w) * 6, L = 10 + Math.abs(Math.sin(i * 2.3 + h)) * 16;
        g.poly([x - 6, h / 2 - 2, x + 6, h / 2 - 2, x, h / 2 - 2 + L]).fill({color: 0xDDF6FF}).stroke({color: 0x5FA8D8, width: 2}); }
      // escarcha en las esquinas
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const cx = sx * (w / 2 - 10), cy = sy * (h / 2 - 10);
        for (let j = 0; j < 3; j++) { const a = Math.atan2(-sy, -sx) + (j - 1) * 0.45; g.moveTo(cx, cy).lineTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14); } }
      g.stroke({color: 0xFFFFFF, width: 2.5, alpha: 0.85}); }
    g.alpha = 0; actors.addChildAt(g, Math.min(actors.children.length, actors.getChildIndex(d.sprite) + 1));
    d.frz = {t: 0, g, nx: 0.4 + Math.random() * 0.8, br: 0}; frzN++; frzLog.push(d.mat); if (frzLog.length > 60) frzLog.shift();
    fx.burst('snow', p.x, p.y - (d.h || d.w) * 0.3, ms ? 3 : 4, 160, {up: 80, g: 120, drag: 2, life: 0.8, size: 0.7});
    const n0 = fx.parts.length; fx.burst('smoke', p.x, p.y, 2, 60, {up: 30, g: -30, drag: 3, life: 0.6, size: 0.25 + (d.w || 60) / 500, grow: 1.5});
    for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xE6F6FF; fx.parts[i].maxA = 0.6; }
    SFX.freeze(ms ? 1.3 : d.mat === 'can' ? 0.8 : 1);
    if (ms && !d.zz) { d.hurt = 0.25; d.frz.br = 1.8; }      // brrr: tiritan fuerte el primer rato
  }
  function frzLook(d, dt) {
    const F = d.frz, p = d.body.position; F.t += dt;
    if (F.g.destroyed) return;
    const a = Math.min(1, F.t / 0.25); F.g.alpha = a; F.g.position.set(d.sprite.x, d.sprite.y); F.g.rotation = d.sprite.rotation;
    // tinte hielo (por encima de mojado/hollín) que destella blanco al congelarse
    const fl = Math.max(0, 1 - F.t / 0.3), r = Math.round(170 + 85 * fl), gC = Math.round(222 + 33 * fl);
    if (!d.zapFlash && !d.heat) d.sprite.tint = (r << 16) | (gC << 8) | 255;
    if (d.mat === 'mouse' && !d.zz) {
      F.br = Math.max(0, F.br - dt); const k = 0.35 + Math.min(1, F.br);                  // tiritan siempre un poquito; fuerte al principio
      d.sprite.x += Math.sin(time * 55 + d.w) * 1.6 * k; F.g.position.x = d.sprite.x;
      if (time > (F.vaho || 0)) { F.vaho = time + 0.9 + Math.random() * 0.9; const sd = d.sprite.scale.x < 0 ? -1 : 1, n0 = fx.parts.length;   // vaho por la nariz
        fx.burst('smoke', p.x + sd * d.w * 0.32, p.y + d.h * 0.05, 1, 40, {dir: sd > 0 ? 0 : Math.PI, spread: 0.5, up: 25, g: -25, drag: 2.5, life: 0.7, size: 0.18 + d.w / 900, grow: 1.6});
        for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xF4FBFF; fx.parts[i].maxA = 0.5; } if (F.br > 0) SFX.chatter(); }
    }
    if (F.t > F.nx) { F.nx = F.t + 0.7 + Math.random() * 1.4;            // destellito de escarcha
      fx.burst('star', p.x + (Math.random() - 0.5) * (d.w || 40) * 0.8, p.y + (Math.random() - 0.5) * (d.h || 40) * 0.8, 1, 20, {up: 10, g: 0, drag: 3, life: 0.45, size: 0.3, tint: 0xEAF8FF}); }
  }
  // GLOBO CONGELADO: el frío encoge el helio (ley de Charles) → se escarcha, se encoge, pierde fuerza (el hilo se afloja y lo que
  // carga baja) y a los ~1.5 s truena como hielo (pedacitos de hule + astillas): lo que colgaba se cae.
  let balFrzN = 0; const balFrzLog = [];
  function freezeBal(r) {
    const Q = r.bal, C = balPos(r), R = BAL_R, g = new Graphics();
    g.ellipse(0, -R - 6, R * 0.86, R).fill({color: 0xE8F8FF, alpha: 0.42});                                  // velo de escarcha
    g.ellipse(0, -R * 1.86 - 6, R * 0.5, R * 0.2).fill({color: 0xFFFFFF}).stroke({color: 0x9FD4F0, width: 2.5});   // capita de nieve arriba
    for (const x of [-R * 0.32, 0, R * 0.3]) g.circle(x, -R * 1.9 - 6, R * 0.14).fill({color: 0xFFFFFF});
    for (const [x, L] of [[-6, 16], [5, 22]]) g.poly([x - 4, 2, x + 4, 2, x, 2 + L]).fill({color: 0xDDF6FF}).stroke({color: 0x5FA8D8, width: 2});   // carambanitos del nudo
    for (const [a, l] of [[-2.3, 26], [-2.0, 18], [-2.6, 18], [0.6, 22], [0.9, 15]]) { const cx = Math.cos(a) * R * 0.6, cy = -R - 6 + Math.sin(a) * R * 0.68;   // rayitas de escarcha
      g.moveTo(cx, cy).lineTo(cx + Math.cos(a + 2.4) * l, cy + Math.sin(a + 2.4) * l); }
    g.stroke({color: 0xFFFFFF, width: 3, alpha: 0.9}); g.alpha = 0; Q.sp.addChild(g);
    const sib = ropes.filter(q => q !== r && q.d === r.d && q.bal?.frz).length;   // del mismo racimo: truenan uno tras otro
    Q.frz = {t: 0, g, pop: 1.2 + sib * 0.38 + Math.random() * 0.25, L0: r.c.length, said: 0}; balFrzN++; balFrzLog.push(ropes.indexOf(r));
    fx.burst('snow', C.x, C.y, 5, 180, {up: 80, g: 120, drag: 2, life: 0.8, size: 0.7}); SFX.freeze(1.2);
  }
  function frzBalStep(r, dt) {
    const Q = r.bal, F = Q.frz; F.t += dt; const C = balPos(r), k = Math.min(1, F.t / F.pop);
    F.g.alpha = Math.min(1, F.t / 0.25); Q.sp.tint = Math.min(1, F.t / 0.3) > 0.99 ? 0xC8E8FF : 0xFFFFFF;
    r.c.length = F.L0 + 55 * k * k;                                                          // pierde fuerza: lo que carga baja
    Q.wob = Math.max(Q.wob, 0.06 * k);                                                       // tiembla de frío
    if (F.t > 0.35 && !F.sh) { F.sh = 1; SFX.balShrink(); }
    if (F.t > 0.5 && !F.said) { F.said = 1; const o = r.d; if (o.mat === 'mouse' && !o.dead && !o.zz && time - (sayT.bfz || 0) > 2) { sayT.bfz = time;
      o.shock = {x: C.x, y: C.y, t: -0.05, fl: 0, look: 1.4, side: 1}; say(o, ['¡SE ME\nENCOGE EL\nGLOBO!', '¡MI GLOBO\nTIENE FRÍO!', '¡NO TE\nCONGELES!'][Math.floor(Math.random() * 3)], 1.2, 0.72); SFX.squeak(); } }
    if (Math.random() < dt * 6) fx.burst('snow', C.x + (Math.random() - 0.5) * BAL_R, C.y + BAL_R * 0.6, 1, 30, {up: -20, g: 60, drag: 2, life: 0.6, size: 0.5});
    if (F.t >= F.pop) {                                                                      // ¡CRAC! truena como hielo
      fx.burst('ice', C.x, C.y, 8, 460, {up: 180, size: 0.6, life: 0.85, drag: 0.8}); fx.burst('flake', C.x, C.y, 3, 220, {up: 140, g: 200, drag: 2, life: 0.8, size: 0.5});
      SFX.iceBreak(); cutRope(r, 'pop');
    }
  }
  // TRAGONA CONGELADA (VENTISCA): la boca se tapa con hielo y NO traga (lo que llegue rebota en la silueta sólida); la tetera y la
  // caldera se apagan (sin flama, sin vapor, la tapa pegada), la flor tirita y echa vaho. Un golpe medio la cuartea, uno fuerte
  // (o una explosión cerca) la descongela de un trancazo: el hielo truena en astillas y la tragona vuelve a tener hambre.
  let trapFrzN = 0; const trapFrzLog = [];
  function trapMouth(F) {   // tapón(es) de hielo en coordenadas del mundo: [x, y, rx, ry]
    if (F.lv) { const o = [[F.x, F.y - F.r * 0.76, F.r * 0.46, F.r * 0.15]];
      o.push(F.kind === 'boiler' ? [F.cx, F.cy + F.r * 0.04, F.r * 0.16, F.r * 0.11] : [F.mx, F.my, F.r * 0.15, F.r * 0.13]); return o; }
    const ca = Math.cos(F.a), sa = Math.sin(F.a); return [[F.x + ca * F.r * 0.86, F.y + sa * F.r * 0.86, F.r * 0.42, F.r * 0.42]];
  }
  function iceBlob(g, x, y, rx, ry, seed) {   // pegote de hielo irregular con brillo
    const pts = []; for (let k = 0; k < 9; k++) { const q = k / 9 * Math.PI * 2, j = 0.82 + 0.2 * Math.abs(Math.sin(k * 2.7 + seed)); pts.push(x + Math.cos(q) * rx * j, y + Math.sin(q) * ry * j); }
    g.poly(pts).fill({color: 0xCFEFFF, alpha: 0.92}).stroke({color: 0x5FA8D8, width: 3});
    g.moveTo(x - rx * 0.45, y - ry * 0.2).lineTo(x - rx * 0.1, y - ry * 0.5).stroke({color: 0xFFFFFF, width: 4, cap: 'round', alpha: 0.95});
    g.circle(x + rx * 0.3, y + ry * 0.25, Math.min(rx, ry) * 0.12).fill({color: 0xFFFFFF, alpha: 0.8});
  }
  function freezeTrap(F) {
    const g = new Graphics(), r = F.r, H = (F.hull || []).map(([u, v]) => [u * r, v * r]);
    if (H.length) { const cx = H.reduce((s, p) => s + p[0], 0) / H.length, cy = H.reduce((s, p) => s + p[1], 0) / H.length, S = H.map(([x, y]) => [cx + (x - cx) * 1.07, cy + (y - cy) * 1.07]);
      g.poly(S.flat()).fill({color: 0xDFF4FF, alpha: 0.3}).stroke({color: 0xF2FCFF, width: 6, alpha: 0.85});
      g.poly(S.flat()).stroke({color: 0x9FD4F0, width: 2, alpha: 0.9});
      // capita de nieve arriba y carambanitos colgando de sus orillas
      const top = Math.min(...S.map(p => p[1])), tp = S.filter(p => p[1] < top + r * 0.16), x0 = Math.min(...tp.map(p => p[0])) - r * 0.12, x1 = Math.max(...tp.map(p => p[0])) + r * 0.12, cap = r * 0.15;
      g.roundRect(x0, top - cap * 0.6, x1 - x0, cap, cap / 2).fill({color: 0xFFFFFF}).stroke({color: 0x9FD4F0, width: 2.5});
      for (let x = x0 + cap * 0.6; x < x1 - cap * 0.4; x += cap * 1.1) g.circle(x, top - cap * 0.55, cap * 0.45).fill({color: 0xFFFFFF});
      for (const [x, L] of [[x0 + cap * 0.5, r * 0.22], [x0 + cap * 1.3, r * 0.14], [x1 - cap * 0.5, r * 0.25], [x1 - cap * 1.4, r * 0.12]])
        g.poly([x - 6, top + cap * 0.35, x + 6, top + cap * 0.35, x, top + cap * 0.35 + L]).fill({color: 0xDDF6FF}).stroke({color: 0x5FA8D8, width: 2});
      // escarcha en las esquinas (vértices de la silueta, apuntando hacia adentro)
      S.forEach(([x, y], k) => { if (k % 2) return; const a0 = Math.atan2(cy - y, cx - x); for (let j = -1; j <= 1; j++) g.moveTo(x, y).lineTo(x + Math.cos(a0 + j * 0.45) * r * 0.16, y + Math.sin(a0 + j * 0.45) * r * 0.16); });
      g.stroke({color: 0xFFFFFF, width: 2.5, alpha: 0.85}); }
    trapMouth(F).forEach(([x, y, rx, ry], k) => iceBlob(g, x - F.x, y - F.y, rx, ry, k + F.i));
    const cg = new Graphics(); g.addChild(cg);
    g.position.set(F.x, F.y); g.alpha = 0; actors.addChildAt(g, Math.min(actors.children.length, actors.getChildIndex(F.sp) + 1)); roomSp.push(g);
    let plug = null; if (!F.lv) { const [px, py, pr] = trapMouth(F)[0];   // la flor: la boca (abierta, sin cuerpo) se vuelve un tapón de hielo SÓLIDO
      plug = Bodies.circle(px, py, pr * 0.95, {isStatic: true, friction: 0.05, restitution: 0.25, label: 'trap'}); plug.trapF = F; Composite.add(engine.world, plug); shelves.push(plug); }
    F.frz = {t: 0, g, cg, cr: 0, vaho: 0.6, chat: 0, plug}; F.want = 0; F.kick = Math.max(F.kick, 0.5); F.blinkAt = 0.05; trapFrzN++; trapFrzLog.push([F.i, F.kind || 'flor']);
    fx.burst('snow', F.x, F.y - r * 0.5, 7, 200, {up: 90, g: 120, drag: 2, life: 0.9, size: 0.8});
    const n0 = fx.parts.length; fx.burst('smoke', F.x, F.y, 3, 80, {up: 30, g: -30, drag: 3, life: 0.7, size: r / 160, grow: 1.6});
    for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xE6F6FF; fx.parts[i].maxA = 0.6; }
    if (F.lv) { const n1 = fx.parts.length; fx.burst('smoke', F.x, F.y + r * 0.8, 4, 120, {dir: -Math.PI / 2, spread: 1.2, up: 60, g: -80, drag: 2.5, life: 0.8, size: r / 200, grow: 1.6});   // ¡fsss! se apaga la flama
      for (let i = n1; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xC8C8D0; fx.parts[i].maxA = 0.55; } }
    SFX.freeze(0.75);
  }
  function frzTrapStep(F, dt) {
    const Z = F.frz; Z.t += dt; if (Z.g.destroyed) return;
    Z.g.alpha = Math.min(1, Z.t / 0.25); const fl = Math.max(0, 1 - Z.t / 0.3), c = Math.round(185 + 70 * fl), cg = Math.round(225 + 30 * fl);
    F.sp.tint = (c << 16) | (cg << 8) | 255;
    Z.g.position.set(F.x + Math.sin(time * 55 + F.i) * (Z.t < 1.6 ? 1.8 : 0.6), F.y);   // tirita con todo y escarcha
    if (Z.t > Z.vaho) { Z.vaho = Z.t + 1 + Math.random() * 0.8; const [mx, my] = trapMouth(F)[0], n0 = fx.parts.length;   // vaho por la boca tapada
      fx.burst('smoke', mx, my - F.r * 0.1, 1, 40, {dir: -Math.PI / 2, spread: 0.6, up: 25, g: -30, drag: 2.5, life: 0.8, size: F.r / 330, grow: 1.7});
      for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xF4FBFF; fx.parts[i].maxA = 0.5; }
      if (Z.chat++ < 2) SFX.chatter(); }
    if (Math.random() < dt * 1.2) fx.burst('star', F.x + (Math.random() - 0.5) * F.r * 1.4, F.y + (Math.random() - 0.5) * F.r * 1.2, 1, 20, {up: 10, g: 0, drag: 3, life: 0.45, size: 0.3, tint: 0xEAF8FF});
  }
  function crackTrap(F, k) {   // golpe medio: se cuartea (2 cuarteaduras = se rompe); fuerte (k > 0.75): se rompe de una
    const Z = F.frz; if (!Z || Z.gone) return; Z.cr += k > 0.75 ? 2 : 1;
    if (Z.cr >= 2) return thawTrap(F);
    const [mx, my, rx] = trapMouth(F)[0], ox = mx - F.x, oy = my - F.y;
    for (let j = 0; j < 4; j++) { let a = j * 1.6 + Math.random() * 0.6, x = ox, y = oy; Z.cg.moveTo(x, y);
      for (let s = 0; s < 3; s++) { a += (Math.random() - 0.5) * 0.9; x += Math.cos(a) * rx * 0.38; y += Math.sin(a) * rx * 0.38; Z.cg.lineTo(x, y); } }
    Z.cg.stroke({color: 0xFFFFFF, width: 3, alpha: 0.95}); fx.burst('ice', mx, my, 4, 260, {up: 120, size: 0.45, life: 0.6, drag: 1}); SFX.crack ? SFX.crack(0.6) : SFX.iceBreak();
  }
  function thawTrap(F) {
    const Z = F.frz; if (!Z || Z.gone) return; Z.gone = 1; F.frz = null; F.thaw = (F.thaw || 0) + 1;
    for (const [x, y, rx] of trapMouth(F)) fx.burst('ice', x, y, Math.round(4 + rx / 8), 480, {up: 200, size: 0.65, life: 0.85, drag: 0.8});
    fx.burst('ice', F.x, F.y - F.r * 0.5, 6, 420, {up: 220, size: 0.55, life: 0.8, drag: 0.8}); fx.burst('flake', F.x, F.y - F.r * 0.3, 5, 260, {up: 160, g: 200, drag: 2, life: 0.9, size: 0.6});
    fx.ring(F.x, F.y, F.r * 1.3, 0xE6F8FF, 0.3); SFX.iceBreak(); cam.shake(4);
    Z.g.destroy({children: true}); const k = roomSp.indexOf(Z.g); if (k >= 0) roomSp.splice(k, 1);
    if (Z.plug) { Composite.remove(engine.world, Z.plug); const j = shelves.indexOf(Z.plug); if (j >= 0) shelves.splice(j, 1); }
    F.sp.tint = 0xFFFFFF; F.kick = 1; F.blinkAt = 0.05; if (F.lv) { F.lv.vy = -700; F.lv.vr = (Math.random() - 0.5) * 12; F.flame.alpha = 1; }   // ¡se le prende la flama de nuevo!
  }
  function balScale(Q) { return Q.frz ? 1 - 0.3 * Math.min(1, Q.frz.t / Q.frz.pop) ** 0.7 : 1; }
  function dropIcicle(r) {
    const i = r.n++, top = cam.toWorld(0, 0).y, frz = dyn.filter(d => d.frz && !d.dead && d.mat !== 'mouse');
    // reparto parejo sobre la fortaleza (franjas) con un poco de azar; la mitad apunta a un bloque congelado de esa franja
    const u = (i + 0.2 + Math.random() * 0.6) / r.N, xs = r.x0 + u * (r.x1 - r.x0);
    const near = frz.filter(d => Math.abs(d.body.position.x - xs) < (r.x1 - r.x0) / r.N);
    const x = i % 2 && near.length ? near[Math.floor(Math.random() * near.length)].body.position.x + (Math.random() - 0.5) * 30 : xs;
    const body = Bodies.rectangle(x, top - 140 - Math.random() * 120, 40, 150, {density: 0.006, friction: 0.3, frictionAir: 0, restitution: 0, label: 'icicle', chamfer: {radius: 10}});
    Body.setVelocity(body, {x: 0.6, y: 22 + Math.random() * 4}); Composite.add(engine.world, body);
    const sp = new Sprite(icicleTex); sp.anchor.set(0.5, 0.48); sp.scale.set(0.9); actors.addChild(sp);
    r.balls.push({body, sp, age: 0, fade: 0, hitT: -1, ice: true});
    SFX.icicleFall();
  }
  function shatterIce(o) {
    const b = o.body, p = b.position; o.fade = 0.001; Composite.remove(engine.world, b);
    fx.burst('ice', p.x, p.y + 50, 9, 520, {up: 260, size: 0.75, life: 0.9, drag: 0.6}); fx.burst('flake', p.x, p.y + 40, 4, 240, {up: 160, g: 200, drag: 2, life: 0.9, size: 0.6});
    fx.ring(p.x, p.y + 55, 70, 0xE6F8FF, 0.28); SFX.iceBreak(); cam.shake(5);
  }
  function updateIce(r, dt) {
    if (r.t > 1.5 && !r.banOff) { r.banOff = true; ui.hideBanner(); }
    // frente de viento: barre de x0-500 a x1+300 en SWEEP s; lo que alcanza se congela
    const fr = r.x0 - 500 + (r.x1 + 300 - (r.x0 - 500)) * Math.min(1, r.t / SWEEP); r.front = fr;
    for (const d of dyn) if (frzOk(d) && d.body.position.x < fr) freeze(d);
    for (const q of ropes) if (q.bal && !q.cut && !q.bal.frz && balPos(q).x < fr) freezeBal(q);
    for (const F of flowers) if (!F.frz && !F.hold && F.body && F.x < fr) freezeTrap(F);
    for (const bp of bumpers) if (!bp.frz && !bp.thaw && bp.body.position.x < fr) freezeBump(bp);
    for (const P of portals) if (!P.frz && !P.thaw && P.frzAt == null && P.x < fr) freezePort(P);
    wind.freezeTo(fr);
    for (const m of movers) if (m.spin && !m.frz && !m.thaw && m.x0 < fr) freezeSpin(m);
    for (const m of movers) if (isLift(m) && !m.frz && !m.thaw && (m.whl ? m.whl.CX : m.body.position.x) < fr) freezeLift(m);
    for (const q of ropes) if (!q.bal && !q.cut && !q.frz && q.d.skin !== 'lamp' && q.A.x < fr) freezeRope(q);
    if (r.t < SWEEP + 0.4 && !r.said && r.t > 0.5) { const nb = dyn.filter(o => o.mat === 'mouse' && o.frz && !o.dead && !o.zz && !o.ride);
      if (nb.length) { r.said = 1; const o = nb[Math.floor(Math.random() * nb.length)]; say(o, ['¡BRRRRR!', '¡¿QUIÉN DEJÓ\nABIERTO EL\nCONGELADOR?!', '¡SE ME\nCONGELAN\nLOS BIGOTES!', '¡QUÉ FRÍO,\nMAMÁ!'][Math.floor(Math.random() * 4)], 1.6, 0.8); SFX.squeak(); } }
    // nieve: copos que cruzan la pantalla en diagonal con el viento (más densos durante el barrido)
    const tl = cam.toWorld(0, 0), br = cam.toWorld(app.screen.width, app.screen.height), dens = r.t < SWEEP + 0.6 ? 70 : r.t < 4 ? 22 : 0;
    r.flk += dt * dens * (fx.k ?? 1);
    while (r.flk >= 1) { r.flk--; const left = Math.random() < 0.55, x = left ? tl.x - 40 : tl.x + Math.random() * (br.x - tl.x), y = left ? tl.y + Math.random() * (br.y - tl.y) * 0.8 : tl.y - 30, sz = 0.5 + Math.random() * 0.9;
      fx.burst(Math.random() < 0.3 ? 'flake' : 'snow', x, y, 1, (900 + Math.random() * 500) / Math.max(0.3, cam.zoom) * 0.6, {dir: 0.35 + Math.random() * 0.15, spread: 0.1, up: 0, g: 40, drag: 0, life: 1.8 + Math.random(), size: sz / Math.max(0.35, cam.zoom) * 0.5}); }
    if (r.t < SWEEP + 0.2 && Math.random() < dt * 9) { const y = tl.y + Math.random() * (br.y - tl.y), n0 = fx.parts.length;   // jirones de viento
      fx.burst('smoke', Math.max(tl.x, fr - 150), y, 1, 1300 / Math.max(0.3, cam.zoom) * 0.5, {dir: 0.12, spread: 0.08, up: 0, g: 0, drag: 0.6, life: 0.7, size: 1.2 / Math.max(0.35, cam.zoom) * 0.5, grow: 1.2, w: 40, h: 20});
      for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xF2FAFF; fx.parts[i].maxA = 0.45; fx.parts[i].s.scale.y *= 0.35; } }
    // carámbanos
    if (r.n < r.N && r.t >= r.next) { dropIcicle(r); r.next = r.t + 0.12 + Math.random() * 0.12; }
    for (let i = r.balls.length - 1; i >= 0; i--) { const o = r.balls[i], b = o.body; o.age += dt;
      if (!o.fade) { o.sp.position.set(b.position.x, b.position.y); o.sp.rotation = b.angle; if (o.age > 0.05 && Math.random() < dt * 20) fx.burst('snow', b.position.x, b.position.y - 70, 1, 30, {up: -20, g: 0, drag: 2, life: 0.35, size: 0.7}); }
      if (!o.fade && (o.hitT >= 0 || o.age > 4 || b.position.y > GROUND + 100)) shatterIce(o);
      if (o.fade) { o.fade += dt; o.sp.alpha = Math.max(0, 1 - o.fade / 0.08); if (o.fade > 0.08) { o.sp.destroy(); r.balls.splice(i, 1); } }
    }
    if (r.n >= r.N && !r.balls.length) { const busy = restless() || booms.length || rockets.length; r.still = busy ? 0 : r.still + dt; }
    if ((r.n >= r.N && !r.balls.length && r.still > 0.8) || r.t > 11) endSpell();
  }
  // el carámbano truena al primer golpe (el daño lo pone el manejador general de colisiones: congelado = frágil)
  Matter.Events.on(engine, 'collisionStart', ev => {
    const r = spell.run; if (!r || r.type !== 'ice') return;
    for (const pr of ev.pairs) { const ib = pr.bodyA.label === 'icicle' ? pr.bodyA : pr.bodyB.label === 'icicle' ? pr.bodyB : null; if (!ib) continue;
      const other = ib === pr.bodyA ? pr.bodyB : pr.bodyA; if (other.label === 'icicle') continue;
      const o = r.balls.find(q => q.body === ib); if (o && o.hitT < 0) o.hitT = o.age; }
  });
  // velo de frío en pantalla (sube con la ventisca y se va despacio) + limpieza de escarchas de piezas que ya no existen
  function iceTick(dt) {
    const tgt = spell.run && spell.run.type === 'ice' ? (spell.run.t < SWEEP + 0.8 ? 1 : 0.35) : 0;
    iceVigA += (tgt - iceVigA) * Math.min(1, dt * (tgt > iceVigA ? 4 : 1.2));
    iceVig.visible = iceVigA > 0.01; iceVig.alpha = iceVigA * 0.9; iceVig.width = app.screen.width; iceVig.height = app.screen.height;
  }
  // el gato de la resortera se baja y regresa al principio de la fila (sin gastarlo)
  function unSling() {
    const cur = onSling; if (!cur) return; onSling = null;
    const tc = catT[cur.name].calm; cur.sprite.texture = tc.tex; cur.sprite.anchor.set(tc.ax, tc.ay); cur.sprite.rotation = 0;
    slingCat.removeChild(cur.sprite); actors.addChild(cur.sprite);
    queue.unshift({name: cur.name, sprite: cur.sprite, shadow: contactShadow(cur.sprite.x, 170), x: cur.sprite.x, phase: Math.random() * 6, hop: null, extra: cur.extra, id: cur.id});
    queue.forEach((o, i) => { const x = slotX(i); o.hop = {t: -i * 0.08, dur: 0.5, x0: o.sprite.x, y0: o.sprite.y, x1: x, y1: GROUND - catT[o.name].calm.footY, h: i ? 70 : 170}; o.x = x; });
  }
  // golpecitos de las bolas: "pomf" acolchado, se aplastan y sueltan pelusa de su color
  Matter.Events.on(engine, 'collisionStart', ev => {
    const r = spell.run; if (!r) return;
    for (const pr of ev.pairs) { const yb = pr.bodyA.label === 'yarn' ? pr.bodyA : pr.bodyB.label === 'yarn' ? pr.bodyB : null; if (!yb) continue;
      const o = r.balls.find(q => q.body === yb); if (!o || o.age - o.hitT < 0.15) continue;
      const A = pr.bodyA, B = pr.bodyB, n = pr.collision.normal, closing = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
      if (closing < 3) continue; o.hitT = o.age; o.sq = 0.18; SFX.thump(Math.min(0.6, closing / 30));
      const n0 = fx.parts.length; fx.burst('fur', yb.position.x, yb.position.y + YARN_R * 0.6, Math.round(Math.min(5, 1 + closing * 0.2)), 200 + closing * 10, {up: 90, size: 0.6, life: 0.9, drag: 2.4, g: 320});
      for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = o.col;
      if (closing > 10) cam.shake(Math.min(6, closing * 0.3));
    }
  });
  function shoot(v) {
    const q = onSling; onSling = null;
    turnCat = q.name; shotCats.push(q.name); questProg('cat', 1, q.name);
    const p = sling.pouch;
    const body = Bodies.circle(p.x, p.y, CAT_R, {density: 0.004, friction: 0.6, frictionAir: 0, restitution: 0.15, label: 'cat'});
    Body.setVelocity(body, {x: v.x / 1000 * V_UNIT, y: v.y / 1000 * V_UNIT});
    Composite.add(engine.world, body);
    const t = flyTex(q.name); q.sprite.texture = t.tex; q.sprite.anchor.set(t.ax, t.ay);
    slingCat.removeChild(q.sprite); actors.addChild(q.sprite);
    trail.removeChildren().forEach(c => c.destroy()); // el rastro anterior se borra al disparar el nuevo
    turnKills = 0; roomShots++;
    flying = {q, body, sprite: q.sprite, t: 0, still: 0, hit: false, lastDot: {x: p.x, y: p.y}, dots: 0, power: false};
    state = 'flying'; cam.follow(body);
  }
  // fin de turno: ¿ganó? ¿se acabaron los gatos? si no, el siguiente
  function endTurn() {
    endT = 0;
    if (turnKills >= 2 && multiOk) questProg('multi'); multiOk = false;   // misión: 2+ ratones de un solo tiro
    const cleared = !dyn.some(d => d.mat === 'mouse' || d.mat === 'robot'), bonus = cleared && roomBonus();
    if (cleared && roomIdx < rooms().length - 1) { nextRoom(bonus); return; }
    if (cleared) { state = 'win'; if (dark.on && !dark.back) { dark.back = dark.t; SFX.click(); } if (bonus) endT = stampT - 1.3; endT0 = false; SFX.duck(BOSS_LVS.includes(levelId) ? 6 : 4); (BOSS_LVS.includes(levelId) ? SFX.fanfare : SFX.win)(); return; }
    laughAll = 1.3;
    if (!queue.length) { if (SPELLS.some(S => S.avail() && cards.has(S.id) && !cards.get(S.id).gone)) { lastStart(); return; } loseNow(); return; }
    state = 'between'; turnWait = 0.9;
    // tiro sin ratones caídos: uno se burla cuando la cámara regresa (la vista general muestra la fortaleza)
    if (!turnKills && Math.random() < 0.65) { const alive = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz && !bubbles.some(b => b.d === o));
      if (alive.length) { const o = alive[Math.floor(Math.random() * alive.length)];
        setTimeout(() => { if (!o.dead && dyn.includes(o)) { o.laugh = 1.4; setTimeout(grrQueue, 450); say(o, ['¡FALLASTE!', '¡JA JA!\n¡NI CERCA!', '¡ÁNDALE,\nGATITO!', '¡AQUÍ\nSEGUIMOS!', '¡BUUU!'][Math.floor(Math.random() * 5)], 1.6, 0.85); SFX.giggle(); } }, 650); } }
  }
  function loseNow() { lastHide('sad'); state = 'lose'; endT = 0; laughAll = 1e9; SFX.duck(4); SFX.giggle(); setTimeout(SFX.lose, 700);
    const alive = dyn.filter(o => o.mat === 'mouse' && !o.dead); if (alive.length) say(alive[Math.floor(Math.random() * alive.length)], '¡JI JI JI!\n¡SIN ATÚN!', 3); }
  // ---------- ÚLTIMA OPORTUNIDAD (AB2: al acabarse los pájaros con cerdos vivos sale "¿sin pájaros?" con reloj; si tienes hechizos aún puedes usarlos) ----------
  // Letrero ¡SIN GATOS! que cae con rebote, flecha que rebota sobre la carta del hechizo (que late fuerte), y botón ME RINDO con anillo de
  // cuenta regresiva (LAST_T s). Tocar el hechizo lo lanza sin gato en la resortera; si después quedan ratones, se pierde. Los ratones se ponen nerviosos.
  const LAST_T = 7; let last = null, lastN = 0;
  function lastStart() {
    if (last && !last.C.destroyed) last.C.destroy({children: true});   // por si el festejo del aviso anterior seguía en pantalla
    state = 'last'; lastN++; laughAll = 0; SFX.duck(2); SFX.whoosh();
    const sw = app.screen.width / hud.scale.x, sh = app.screen.height / hud.scale.y, C = new Container(); hud.addChild(C);
    const pan = new Graphics().roundRect(-380, -86, 760, 172, 44).fill({color: 0x1F2240, alpha: 0.88}).stroke({color: 0xFFE27A, width: 7});
    const t1 = new Text({text: '¡SE ACABARON LOS GATOS!', style: {fontFamily: 'Luckiest Guy', fontSize: 56, fill: '#FFE27A', stroke: {color: '#1F2240', width: 10, join: 'round'}}}); t1.anchor.set(0.5); t1.y = -30;
    const t2 = new Text({text: '¡TODAVÍA PUEDES USAR UN HECHIZO!', style: {fontFamily: 'Luckiest Guy', fontSize: 35, fill: '#D9B8FF', stroke: {color: '#1F2240', width: 8, join: 'round'}}}); t2.anchor.set(0.5); t2.y = 44;
    const top = new Container(); top.addChild(pan, t1, t2); top.position.set(sw * 0.455, sh * 0.2); C.addChild(top);
    const btn = new Container(), bb = new Graphics(); bb.roundRect(-150, -44, 300, 96, 34).fill(0x7A1E2A); bb.roundRect(-150, -52, 300, 92, 34).fill(0xE2475A).stroke({color: 0x1F2240, width: 6});
    const bt = new Text({text: 'ME RINDO', style: {fontFamily: 'Luckiest Guy', fontSize: 44, fill: '#FFFFFF', stroke: {color: '#1F2240', width: 8, join: 'round'}}}); bt.anchor.set(0.5); bt.position.set(26, -6);
    const ring = new Graphics(); ring.position.set(-98, -6); btn.addChild(bb, bt, ring);
    btn.position.set(sw * 0.455, sh * 0.2 + 168); btn.eventMode = 'static'; btn.cursor = 'pointer';
    btn.on('pointerdown', () => { if (!last || last.out) return; SFX.click(); btn.scale.set(0.92); last.give = 1; });
    C.addChild(btn);
    const arrow = new Graphics().poly([-34, -40, 34, -40, 34, 0, 60, 0, 0, 56, -60, 0, -34, 0]).fill(0xFFE27A).stroke({color: 0x1F2240, width: 7}); C.addChild(arrow);
    // los gatos ya lanzados se asoman por la orilla izquierda, preocupados: miran la carta, parpadean y sudan la gota gorda
    const peek = [...new Set(shotCats)].slice(-3).map((n, i) => { const T = catT[n].calm, g = new Container(), sp = new Sprite(T.tex); sp.anchor.set(T.ax, T.ay); sp.scale.set(165 / T.tex.width);
      const drop = new Graphics().moveTo(0, -16).bezierCurveTo(9, -4, 12, 4, 0, 12).bezierCurveTo(-12, 4, -9, -4, 0, -16).fill(0x9FE3FF).stroke({color: 0x1F2240, width: 4}); drop.position.set(58, -52); drop.alpha = 0;
      g.addChild(sp, drop); C.addChildAt(g, 0); g.x = -200; return {g, sp, drop, n, i, blinkAt: 1.2 + i * 0.7 + Math.random(), bl: 0, dt0: 0.8 + i * 0.9}; });
    last = {C, top, btn, ring, arrow, peek, t: 0, out: 0, give: 0};
    // los ratones se ponen nerviosos: uno pregunta (ya no se ríen hasta saber qué pasa)
    const alive = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.zz); if (alive.length) { const o = alive[Math.floor(Math.random() * alive.length)]; setTimeout(() => { if (state === 'last' && !o.dead) say(o, ['¿Y AHORA\nQUÉ?', '¿YA SE\nACABARON?', '¡¿UN\nHECHIZO?!'][lastN % 3], 1.8, 0.9); }, 900); }
  }
  function lastHide(cast) { if (!last || last.out) return; last.out = 0.001; if (cast === 'sad') { last.sad = 1; peekSad(last); } else if (cast) { last.cast = 1; peekCheer(last); } }
  // globito de diálogo de un gato asomado (espacio del HUD, la cola apunta abajo-izquierda hacia su cara). Sale con rebote, dura `dur` s.
  function peekSay(L, P, text, dur, col = '#2B2F45') {
    if (P.bub) P.bub.c.destroy({children: true});
    const c = new Container(), t = new Text({text, style: {fontFamily: 'Luckiest Guy', fontSize: 38, fill: col, align: 'center', lineHeight: 40}}); t.anchor.set(0.5, 0.42);
    const w = t.width + 46, h = t.height + 30, g = new Graphics();
    g.roundRect(-w / 2 + 5, -h / 2 + 7, w, h, 28).fill({color: 0x1F2240, alpha: 0.35});
    g.poly([-w / 2 + 14, h / 2 - 22, -w / 2 + 44, h / 2 - 4, -w / 2 - 26, h / 2 + 26]).fill(0xFFFFFF).stroke({color: 0x1F2240, width: 6, join: 'round'});
    g.roundRect(-w / 2, -h / 2, w, h, 28).fill(0xFFFFFF).stroke({color: 0x1F2240, width: 6});
    g.poly([-w / 2 + 10, h / 2 - 24, -w / 2 + 46, h / 2 - 7, -w / 2 + 20, h / 2 - 2]).fill(0xFFFFFF);   // tapa el contorno donde entra la cola
    c.addChild(g, t); c.pivot.set(-w / 2 - 26, h / 2 + 26); c.scale.set(0); L.C.addChild(c);   // pivote = punta de la cola: crece desde la cara
    P.bub = {c, t: 0, dur, w}; P.hop = 0.001;
  }
  // al rendirse (o acabarse el reloj) el de arriba se lamenta y todos bajan las orejas antes de hundirse
  function peekSad(L) { if (!L.peek?.length) return; const P = L.peek[0];
    for (const Q of L.peek) if (Q.bub) Q.bub.dur = Math.min(Q.bub.dur, Q.bub.t); peekSay(L, P, ['¡NOOO!', 'MIAU…', '¡AY NO!'][lastN % 3], 0.9, '#3B6FD1'); P.hop = 0; }
  // los asomados festejan cuando por fin se usa el hechizo (uno tras otro) — AB2: los pájaros gritan de gusto
  function peekCheer(L) { if (!L.peek) return; const W = ['¡ESO!', '¡ÁNDALE!', '¡MIAU!'];
    L.peek.forEach((P, k) => setTimeout(() => { if (last === L && !L.C.destroyed) { peekSay(L, P, W[(k + lastN) % 3], 1.1, '#1E8A3C'); SFX.meow(P.i); } }, 60 + k * 170)); }
  // gatos que se asoman (ÚLTIMA OPORTUNIDAD): entran deslizándose uno tras otro, inclinados; al lanzar el hechizo brincan de gusto, al rendirse se hunden
  function updatePeek(L, dt) {
    const sh = app.screen.height / hud.scale.y, t = L.t, n = L.peek.length;
    for (const P of L.peek) { const u = Math.min(1, Math.max(0, (t - 0.45 - P.i * 0.18) / 0.45)), k = u > 0 ? backOutE(u, 2) : 0;
      const o = L.out ? Math.min(1, L.sad ? Math.max(0, (L.out - 0.75) / 0.45) : L.out / 0.3) : 0, y0 = sh * 0.6 - (n - 1 - P.i) * 128;
      // al lanzar el hechizo: dos brincos de gusto (desfasados) y luego se retiran por la orilla; al rendirse se hunden
      const oc = L.cast ? Math.max(0, L.out - P.i * 0.08) : 0, jmp = L.cast && oc < 0.84 ? Math.abs(Math.sin(oc * Math.PI / 0.42)) * (oc < 0.42 ? 62 : 36) : 0, sl = L.cast ? Math.min(1, Math.max(0, (oc - 0.95) / 0.4)) : 0;
      P.g.x = -150 + k * 175 + (L.cast ? -sl * sl * 240 : -o * 120); P.g.y = y0 + Math.sin(t * 1.8 + P.i) * 5 - (L.cast ? jmp : -o * 30);
      P.g.rotation = 0.2 + Math.sin(t * 1.3 + P.i * 2) * 0.05 + (L.cast ? -Math.min(1, oc / 0.2) * 0.32 + sl * 0.3 : o * 0.2);
      // parpadeo
      if (t > P.blinkAt) { P.bl = 0.12; P.blinkAt = t + 2 + Math.random() * 1.5; } if (P.bl > 0) { P.bl -= dt; if (P.bl <= 0) P.sp.texture = catT[P.n].calm.tex; else P.sp.texture = catT[P.n].blink.tex; }
      // gota de sudor que resbala y se va (cada ~2.2 s)
      const dp = (t - P.dt0) % 2.2; if (t > P.dt0 && dp < 1) { P.drop.alpha = dp < 0.15 ? dp / 0.15 : dp > 0.75 ? (1 - dp) / 0.25 : 1; P.drop.y = -52 + dp * 40; P.drop.scale.set(0.8 + dp * 0.3); } else P.drop.alpha = 0;
      // brinquito al hablar (rápido, con squash al caer)
      if (P.hop) { P.hop += dt; const h = Math.min(1, P.hop / 0.32); P.g.y -= Math.sin(h * Math.PI) * 26; P.sp.scale.y = P.sp.scale.x * (h < 1 ? 1 + Math.sin(h * Math.PI) * 0.06 : 1); if (h >= 1) P.hop = 0; }
      if (P.bub) { const B = P.bub; B.t += dt; const a = Math.min(1, B.t / 0.28), e = B.t > B.dur ? Math.max(0, 1 - (B.t - B.dur) / 0.18) : backOutE(a, 2.6);
        B.c.scale.set(e); B.c.rotation = Math.sin(B.t * 6) * 0.03; B.c.position.set(P.g.x + 92, P.g.y - 54);
        if (e <= 0 && B.t > B.dur) { B.c.destroy({children: true}); P.bub = null; } } }
    // mientras esperan, los asomados le echan porras al jugador (uno a la vez): ¡ÚSALO! → ¡RÁPIDO! → ¡ÁNDALE! con el reloj encima
    if (!L.out && n) { const lines = [[1.5, '¡USA EL\nHECHIZO!'], [3.6, '¡RÁPIDO!'], [5.3, '¡ÁNDALE,\nÁNDALE!']];
      for (let j = 0; j < lines.length; j++) if (t - dt < lines[j][0] && t >= lines[j][0]) { const P = L.peek[(n - 1 + j * 2) % n]; peekSay(L, P, lines[j][1], j === 2 ? 1.5 : 1.3, j === 2 ? '#C2273A' : '#2B2F45'); SFX.meow(P.i); } }
  }
  function updateLast(dt) {
    const L = last; if (!L) return;
    if (L.C.destroyed) { last = null; return; }
    L.t += dt; const t = L.t;
    if (L.peek) updatePeek(L, dt);
    if (L.out) { L.out += dt; const u = Math.min(1, L.out / 0.3);
      if (L.cast || L.sad) { for (const o of [L.top, L.btn, L.arrow]) o.alpha = 1 - u; L.top.scale.set(1 + 0.1 * u); if (L.out > 1.5) { L.C.destroy({children: true}); last = null; } return; }   // los asomados se quedan a festejar
      L.C.alpha = 1 - u; L.top.scale.set(1 + 0.1 * u); if (u >= 1) { L.C.destroy({children: true}); last = null; } return; }
    const sh = app.screen.height / hud.scale.y, a = Math.max(0, backOutE(Math.min(1, t / 0.5), 2.2));
    L.top.scale.set(a); L.top.y = sh * 0.2 - (1 - Math.min(1, t / 0.35)) * 120; L.top.rotation = Math.sin(t * 2.2) * 0.015;
    L.btn.scale.set(Math.max(0, backOutE(Math.min(1, Math.max(0, t - 0.25) / 0.4), 2.5)) * (L.give ? 0.92 : 1 + Math.sin(t * 4) * 0.02));
    const left = Math.max(0, 1 - t / LAST_T); L.ring.clear().circle(0, 0, 26).fill(0x7A1E2A).arc(0, 0, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left).lineTo(0, 0).fill(left < 0.3 && Math.sin(t * 16) > 0 ? 0xFFFFFF : 0xFFE27A); L.ring.circle(0, 0, 26).stroke({color: 0x1F2240, width: 5});
    if (left < 0.43 && Math.floor(t - dt) !== Math.floor(t)) SFX.clockTick(Math.floor(t) % 2 === 1, 1.4);   // tic-tac los últimos 3 s
    // flecha que rebota sobre la carta del hechizo (la de más a la izquierda)
    const sc = [...cards.values()].filter(c => c.spell && !c.gone).sort((a, b) => a.cx - b.cx)[0];
    if (sc) { const g = hud.toLocal(sc.getGlobalPosition()); L.arrow.visible = t > 0.4; L.arrow.position.set(g.x, g.y - CARD_H * SPELL_SC * 0.5 - 70 - Math.abs(Math.sin(t * 5)) * 26); L.arrow.scale.set(1 + Math.abs(Math.sin(t * 5)) * 0.06, 1 - Math.abs(Math.sin(t * 5)) * 0.06); }
    else L.arrow.visible = false;
    if (L.give || t > LAST_T) { if (state === 'last') loseNow(); else lastHide(); }
  }
  let endT0 = false, resultsShown = false; // el panel sale una sola vez por intento (al ir al menú no debe reaparecer)
  function showResults(win) {
    resultsShown = true;
    const key = 'gatos.best.' + levelId; let prev = null;
    try { prev = JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) {}
    const st = level.stars || [0, 1e9, 1e9];
    const stars = win ? 1 + (score >= st[1]) + (score >= st[2]) : 0;
    const record = win && (!prev || score > prev.score);
    // premio: +1 hechizo (el que menos tenga; empate → estambre)
    const rk = [['yarn', yarnInv], ['balloon', balInv], ['chili', chiInv], ['ice', iceInv], ['paw', pawInv + 2]].filter(([, n]) => n < YARN_MAX).sort((a, b) => a[1] - b[1])[0]?.[0] || null;
    const dFirst = win && daily && !dailyInfo().done; // reto del día: la 1.ª victoria del día SIEMPRE da premio (con o sin 3 estrellas)
    const dI = dFirst ? dailyInfo() : null;
    if (dFirst) try { localStorage.setItem(DAILY_KEY, daily.date); localStorage.setItem(DAILY_KEY + 'Streak', JSON.stringify({last: daily.date, n: dI.next})); } catch (e) {}
    const reward = (daily ? dFirst : win && stars === 3 && !spell.used && !isBoss()) && rk;   // en el reto solo el premio del día
    const rwN = reward && dI?.big && {yarn: yarnInv, balloon: balInv, chili: chiInv, ice: iceInv, paw: pawInv}[reward] < YARN_MAX - 1 ? 2 : 1;   // racha de 3, 6, 9… días: premio doble
    if (reward) rwGain = {id: {yarn: SPELL_ID, balloon: BAL_ID, chili: CHILI_ID, ice: ICE_ID, paw: PAW_ID}[reward], n: rwN, ttl: 2};   // vuela a su carta en el siguiente nivel
    for (let i = 0; i < rwN; i++) { if (reward === 'yarn') { yarnInv++; saveYarn(); } else if (reward === 'balloon') { balInv++; saveBal(); } else if (reward === 'chili') { chiInv++; saveChi(); } else if (reward === 'ice') { iceInv++; saveIce(); } else if (reward === 'paw') { pawInv++; savePaw(); } }
    if (win && !daily) try { localStorage.setItem(key, JSON.stringify({score: Math.max(score, prev?.score || 0), stars: Math.max(stars, prev?.stars || 0)})); } catch (e) {}
    if (win) { questProg('win'); if (stars === 3) questProg('star3'); if (dFirst) questProg('daily'); }
    const final = win && BOSS_LVS.includes(levelId); // jefa vencida: panel especial
    // mechones: lanzados 2 + estrellas c/u, sobrantes 1 c/u (se reparten por nombre; se guarda el antes/después para animar las barras)
    let furGain = null;
    if (win) { const g = {}; for (const n of shotCats) g[n] = (g[n] || 0) + 2 + stars; for (const q of [...(onSling ? [onSling] : []), ...queue]) g[q.name] = (g[q.name] || 0) + 1;
      lvGain = {ttl: 2}; furGain = ['mako', 'omi', 'miu'].filter(n => g[n]).map(n => { const before = furInfo(n); fur[n] = Math.min(FUR_XP[FUR_XP.length - 1], (fur[n] || 0) + g[n]); if (furLv(n) > before.lv) lvGain[n] = [before.lv, furLv(n)]; return {i: ['mako', 'omi', 'miu'].indexOf(n), n: g[n], from: before.xp, to: fur[n], xp: FUR_XP}; });
      try { localStorage.setItem(FUR_KEY, JSON.stringify(fur)); } catch (e) {} }
    const qR0 = questInfo().ready, qR1 = weekInfo().ready;
    // NIVEL FALLIDO (AB2 muestra cuánto te faltó): fila de ratones del nivel — los caídos mareados en gris, los que se salvaron riéndose
    let miceRow = null;
    if (!win) { const all = rooms().flatMap(R => (R.mice || []).map(m => m.k)), alive = [...dyn.filter(o => o.mat === 'mouse' && !o.dead).map(o => o.kind), ...rooms().slice(roomIdx + 1).flatMap(R => (R.mice || []).map(m => m.k))];
      const left = [...alive], dead = []; for (const k of all) { const j = left.indexOf(k); if (j >= 0) left.splice(j, 1); else dead.push(k); }
      miceRow = {total: dead.length + alive.length, left: alive.length, icons: [...dead.map(k => ({tex: mouseTex(k, 24, 'dizzy'), dead: true})), ...alive.map(k => ({tex: mouseTex(k, 24, 'laugh'), dead: false}))]}; }
    ui.show({mice: miceRow, quests: questRun(), qReady: qR0 + qR1, qTab: qR0 > 0 || !qR1 ? 'day' : 'week', qIcon: o => menus.questIcon(o), chest: menus.chestTex?.()[0], fur: furGain, win, stars, score, best: Math.max(win && !daily ? score : 0, prev?.score || 0), record: record && !daily, name: daily ? (daily.mod ? `${MOD_TXT[daily.mod]} · ${levelId}` : `RETO DEL DÍA · ${level.name}`) : final ? (levelId === '3-6' ? '¡PERO SE ESCAPÓ A LA AZOTEA!' : '¡TODO EL ATÚN ES NUESTRO!') : level.name, hasNext: levelId !== LEVELS[LEVELS.length - 1] && !daily, final: final && !daily, modTex: daily?.mod ? modTexs()[daily.mod] : null, modRing: {ice: 0xCFEFFF, tnt: 0xFFC9A0, dark: 0xB8C0F0}[daily?.mod] || 0xFFE9B0, daily: daily ? {first: !!dFirst, cat: DAILY_CATS.indexOf(daily.cat), streak: dI?.next || 0} : null, rewardN: rwN, reward: reward ? {yarn: yarnTex[5], balloon: balloonTex, chili: chiliTex, ice: blizTex, paw: pawCardTex}[reward] : null, gold: win && goldRun, goldTex: goldCanTex, goldGlow: goldTex, rewardName: {balloon: 'GLOBOS', chili: 'CHILE', ice: 'VENTISCA', paw: 'ZARPAZO'}[reward] || 'ESTAMBRE'});
  }
  // compat. con la prueba anterior: GAME.launch(vx, vy) dispara el gato que esté en la resortera
  function launch(vx, vy) { ui.closeCard(true); if (state === 'ready') { tutDone = true; sling.held = false; sling.pouch = {...sling.rest}; shoot({x: vx, y: vy}); } }

  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) {
      const A = pr.bodyA, B = pr.bodyB, n = pr.collision.normal;
      const closing = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
      if (closing < 1.0) continue;
      for (const [me, other] of [[A, B], [B, A]]) {
        const d = byBody(me); if (!d) continue;
        if (d.lit?.fly && closing > 2.5) d.lit.hit = true;   // cohete en vuelo que choca: ¡truena!
        SFX.hit(d.skin || d.mat, closing / 18);
        // polvo al golpear el piso (bloques y ratones que caen), una vez cada 0.3 s por cuerpo
        // AB2: lo que cae plano sobre el piso o una repisa fija levanta un abanico de polvo hacia los lados (más grande según su ancho)
        // y, si es pesado y cae fuerte (lata, tabla grande), un "tum" grave con temblorcito de cámara
        if (d.mat === 'mouse' && closing > 2.2 && started > 1 && Math.abs(n.y) > 0.55 && !d.zz && !(d.dshake > 0)) { d.dusty = 1; d.dustAt = time + 0.6 + Math.random() * 0.3; }   // se sacudirá el polvo si sobrevive
        if (other.isStatic && !other.isSensor && closing > 2 && started > 1 && Math.abs(n.y) > 0.55 && time - (d.dustT || -9) > 0.3) { d.dustT = time; landN++; landLog.push([d.mat, +closing.toFixed(1), Math.round(me.mass), +n.y.toFixed(2)]); if (landLog.length > 40) landLog.shift();
          const sps = (pr.collision.supports || []).slice(0, pr.collision.supportCount ?? 2).filter(Boolean), sp = sps[0] || {x: me.position.x, y: me.bounds.max.y};
          const sy = other === ground ? GROUND - 6 : sp.y - 6, k = Math.min(1, (closing - 2) / 5.5), ow = Math.max(0.7, Math.min(2, (me.bounds.max.x - me.bounds.min.x) / 110));
          const grassy = bgTheme === 'garden' && (other === ground || other.grassy);   // Jardín: polvo color tierra + briznas de pasto y terrones
          const tint = grassy ? 0xEEE0C6 : dustTint(other);   // Guarida: polvo ceniza; Cocina: harina (blanco)
          fx.smoke(sp.x, sy, Math.min(70, 18 + closing * 3) * Math.min(1.4, ow), Math.round(Math.min(6, 2 + closing * 0.3) * Math.min(1, fx.k ?? 1)), tint);
          if (grassy) grassKick(sp.x, sy, k, ow, me.bounds.max.x - me.bounds.min.x); else floorKick(sp.x, sy, k, ow, me.bounds.max.x - me.bounds.min.x, other);
          const xs = sps.length > 1 ? [Math.min(sps[0].x, sps[1].x), Math.max(sps[0].x, sps[1].x)] : [sp.x - (me.bounds.max.x - me.bounds.min.x) * 0.4, sp.x + (me.bounds.max.x - me.bounds.min.x) * 0.4];
          if (k > 0.15 && (fx.k ?? 1) > 0.4) xs.forEach((x, j) => fx.burst('smoke', x, sy, 2 + (k > 0.6 ? 1 : 0), 160 + 280 * k, {dir: j ? 0 : Math.PI, spread: 0.3, up: 25, g: -50, drag: 2.8, life: 0.6 + 0.4 * k, size: (0.45 + 0.45 * k) * ow, grow: 2, tint}));
          const E = me.mass * closing * closing;   // energía del golpe: sólo lo pesado sacude la cámara (rate global)
          if (d.mat !== 'mouse' && E > 1200 && time - heavyT > 0.18) { heavyT = time; heavyN++; const h = Math.min(1, (E - 1200) / 3000); cam.shake(2 + 5 * h, 0.22); SFX.thump(0.25 + 0.55 * h); } }
        if (started < 1) continue;
        let mf = other.isStatic ? 1.15 : Math.min(1.35, Math.sqrt(2 * other.mass / (other.mass + me.mass)));
        if (d.mat === 'tnt') mf = Math.max(1, mf);   // cuetes como la TNT de AB2: una tabla que les cae encima basta para encenderlos
        const l0 = d.life, s0 = d.dmg;
        damage(d, Math.max(0, closing - (d.mat === 'mouse' ? 0.6 : d.mat === 'tnt' ? 0.5 : 1.2)) * mf * FRAGILE[d.mat], closing); // los ratones resienten hasta los golpes chicos
        // AB2: la pieza que aguanta un golpe fuerte suelta astillitas de su material en el punto del golpe (más si se le abre otra grieta)
        if (!d.dead && d.mat !== 'mouse' && d.mat !== 'robot' && d.mat !== 'tnt' && d.max && fx.T[d.skin] && (l0 - d.life) > d.max * 0.08 && time - (d.chipT || -9) > 0.15) { d.chipT = time; chipN++; chipLog.push(d.skin); if (chipLog.length > 30) chipLog.shift();
          const sps = (pr.collision.supports || []).slice(0, pr.collision.supportCount ?? 1).filter(Boolean), c = sps[0] || me.position, sg = me === A ? -1 : 1;   // Matter: la normal apunta de B hacia A → afuera de "me" (hacia el otro) es -n si me es A
          const crack = d.dmg !== s0, q = Math.min(1, fx.k ?? 1), nn = Math.max(1, Math.round(((crack ? 4 : 2) + Math.min(3, (l0 - d.life) / d.max * 6)) * q));
          fx.burst(d.skin, c.x, c.y, nn, 260 + closing * 22, {dir: Math.atan2(n.y * sg, n.x * sg), spread: 1.6, up: 120, size: d.mat === 'jar' ? 0.6 : 0.72, life: 0.9, drag: 0.5, w: 10, h: 10}); }
        // AB2: el ratón "gelatinea" con el golpe (se aplasta en el eje del impacto y rebota amortiguado)
        if (d.mat === 'mouse' && !d.dead && closing > 1.5) { const la = Math.atan2(n.y, n.x) - me.angle;
          const a = Math.min(0.3, 0.06 + closing * 0.025); if (!d.jig || d.jig.t > 0.15 || a > d.jig.a) d.jig = {t: 0, a, vert: Math.abs(Math.sin(la)) > 0.6}; }
        // bloques que aguantan el golpe vibran un instante (la madera/vidrio de AB2 tiembla al recibir el impacto)
        if (d.mat !== 'mouse' && d.mat !== 'robot' && !d.dead && closing > 2.5 && (!d.wob || d.wob.t > 0.12)) d.wob = {t: 0, a: Math.min(0.045, closing * 0.004)};
      }
    }
  });
  Matter.Events.on(engine, 'collisionStart', ev => {
    if (!flying || flying.hit) return;
    for (const pr of ev.pairs) if (pr.bodyA === flying.body || pr.bodyB === flying.body) {
      flying.hit = true; flying.hitT = flying.t; cam.shake(Math.min(18, flying.body.speed * 0.6));
      if (flying.body.speed > 7 && !flying.dive) { const sp = pr.collision.supports?.[0] || flying.body.position; fx.impact(sp.x, sp.y, Math.min(110, 40 + flying.body.speed * 3), Math.random()); }
      let gk = null; { const o = pr.bodyA === flying.body ? pr.bodyB : pr.bodyA, v = flying.body.speed;   // gato que se estrella en el pasto del Jardín: briznas (Miu en picada: un montón)
        if (bgTheme === 'garden' && (o === ground || o.grassy) && (v > 4 || flying.dive)) { const sp = pr.collision.supports?.[0] || flying.body.position;
          gk = [sp.x, o === ground ? GROUND - 6 : sp.y - 6, flying.dive ? 1 : Math.min(1, (v - 3) / 9), flying.dive ? 1.6 : 0.9, flying.dive ? 260 : CAT_R * 2]; } }
      if (flying.dive) { // Miu: onda de choque + temblor de estructuras
        const p = flying.body.position; flying.dive = false;
        blast(p.x, p.y + CAT_R, 240, 16, 34, {can: 2.0, box: 0.85}); dyn.forEach(o => { Sleeping.set(o.body, false); Body.setAngularVelocity(o.body, (Math.random() - 0.5) * 0.05); });
        { const n0 = fx.parts.length; fx.smoke(p.x, p.y + CAT_R, 140, 14); if (fx.under) for (let i = n0; i < fx.parts.length; i++) fx.under.addChild(fx.parts[i].s); } fx.ring(p.x, p.y + CAT_R, 240, 0xCFEFFF, 0.45); // humo detrás: Miu se sigue viendo
        fx.bloom(p.x, p.y + CAT_R * 0.6, 120, {halo: 0x3F8CFF, core: 0xBFE2FF, rays: 0x9CD0FF, peak: 0.5, life: 0.6, back: 1, screen: 0x6FB0FF, sk: 0.45}); fx.slam(p.x, p.y + CAT_R, 260); cam.shake(30, 0.5); cam.punch(0.06); SFX.slam(); startle(p.x, 0.8);
      }
      if (gk) grassKick(...gk);   // después del humo de la picada: las briznas se ven encima
      break;
    }
  });

  // plataformas con máquina (carrito, montacargas, balancín): un golpe fuerte las cimbra y suena el fierro
  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, m = A.mover || B.mover; if (!m) continue;
      const n = pr.collision.normal, closing = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
      if (m.fall) { const o = m === A.mover ? B : A; if (closing > 2.5 && started >= 1) hurtCar(m, (closing - 2.5) * (o.isStatic ? 1.15 : Math.min(1.35, Math.sqrt(2 * o.mass / (o.mass + m.body.mass)))) * 0.9); continue; }
      if (closing < 4) continue; const k = Math.min(1, closing / 18);
      if (k > (m.jolt || 0) + 0.15) { m.jolt = k; SFX.clank(0.25 + 0.5 * k); }
      // AB2: un buen golpe a una canastilla de la noria le zafa el perno y se cae con todo y pasajeros
      const o = m === A.mover ? B : A; if (m.whl && closing > 7.5 && (o.label === 'cat' || o.label === 'yarn' || o.mass > 6)) dropCar(m, (o.velocity.x - (m === A.mover ? A : B).velocity.x) * 0.25); }
  });
  // en cada golpe fuerte el gato suelta mechones de pelo de SU color (como las plumas de AB2)
  Matter.Events.on(engine, 'collisionStart', ev => {
    if (!flying || flying.exploded) return;
    for (const pr of ev.pairs) if (pr.bodyA === flying.body || pr.bodyB === flying.body) {
      const A = pr.bodyA, B = pr.bodyB, n = pr.collision.normal;
      const closing = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
      if (closing < 5 || flying.t - (flying.furT ?? -1) < 0.18) break;
      flying.furT = flying.t; const p = flying.body.position, fur = CATS[flying.q.name].fur, n0 = fx.parts.length;
      fx.burst('fur', p.x, p.y, Math.round(Math.min(12, 3 + closing * 0.4)), 260 + closing * 18, {up: 80, size: 0.9, life: 1.3, drag: 2.2, g: 380, w: CAT_R, h: CAT_R});
      for (let i = n0; i < fx.parts.length; i++) fx.parts[i].s.tint = fur[i % 3];
      // squash al chocar (se recupera solo con el suavizado de escala) y, si es el piso, polvo + "tump" acolchado
      if (!flying.inflate && closing > 7) { const k = Math.min(0.28, closing * 0.012); flying.sprite.scale.set(0.5 * (1 + k), 0.5 * (1 - k)); }
      if ((A === ground || B === ground) && closing > 4) { fx.smoke(p.x, GROUND - 6, Math.min(90, 24 + closing * 3), Math.round(Math.min(8, 3 + closing * 0.3)), bgTheme === 'garden' ? 0xEEE0C6 : dustTint(ground)); SFX.thump(Math.min(1, closing / 20)); if (bgTheme !== 'garden') floorKick(p.x, GROUND - 6, Math.min(1, (closing - 4) / 10), 0.9, CAT_R * 2, ground); }
      break;
    }
  });
  // derrape (AB2): el gato que resbala o rueda rápido sobre el piso o una repisa levanta una estela de polvito detrás
  // (y también las piezas sueltas que patinan por la barra o una repisa; tope global de bocanadas por rendimiento)
  let dustyN = 0, slideBudgetT = 0, slideN = 0, chipN = 0, chipLog = [], landLog = [], landN = 0, heavyN = 0, heavyT = -9;
  // AB2 (mundos con pasto): el golpe contra el césped avienta briznas que giran y caen flotando, unas hojitas y terrones de tierra.
  // k 0..1 = fuerza del golpe, ow = escala por ancho, w = ancho del objeto (las briznas salen de toda la base)
  let grassN = 0;
  function grassKick(x, y, k, ow, w) {
    const q = Math.min(1, fx.k ?? 1); grassN++;
    const nb = Math.max(4, Math.round((4 + 7 * k) * Math.min(1.5, ow) * q)), sp = 220 + 320 * k;
    fx.burst('blade', x, y - 4, nb, sp, {dir: -Math.PI / 2, spread: 1.9, up: 60, g: 520, drag: 2.0, life: 1.1 + 0.6 * k, size: 0.8 + 0.4 * k, w: w * 0.7, h: 6});
    if (k > 0.15) fx.burst('leaf', x, y - 6, Math.max(1, Math.round((1 + 2 * k) * q)), sp * 0.8, {dir: -Math.PI / 2, spread: 1.6, up: 80, g: 420, drag: 2.6, life: 1.3, size: 0.55 + 0.3 * k, w: w * 0.5, h: 6});
    if (k > 0.4) fx.burst('dirt', x, y - 4, Math.max(1, Math.round((2 + 3 * k) * q)), sp * 0.9, {dir: -Math.PI / 2, spread: 1.4, up: 120, life: 0.8, size: 0.3 + 0.2 * k, w: w * 0.5, h: 4});
  }
  // polvo con color del mundo: en La Guarida (concreto viejo) sale gris ceniza; en la Cocina, blanco harina (sin tinte)
  function slideTint(o) { return bgTheme === 'garden' && (o === ground || o.grassy) ? 0xEEE0C6 : dustTint(o); }
  function dustTint(o) { return bgTheme === 'lair' ? 0xC4BDB4 : bgTheme === 'roof' ? 0xE8C4B4 : undefined; }
  // AB2: además del polvo, un golpe fuerte en el piso avienta pedacitos del suelo que rebotan: piedritas de concreto (Guarida),
  // migajas en la barra de la Cocina. En el piso y en repisas fijas (fx.floors: los pedacitos rebotan y se quedan ahí).
  let kickN = 0;
  function floorKick(x, y, k, ow, w, o) {
    if (k < 0.2 || o !== ground && !(o.label === 'shelf' && !o.mover && !o.grassy && Math.abs(o.angle) < 0.3)) return; const q = Math.min(1, fx.k ?? 1), lair = bgTheme === 'lair' || bgTheme === 'roof';
    const t = lair ? 'pebble' : bgTheme === 'kitchen' ? 'crumb' : null; if (!t) return; kickN++;
    const n = Math.max(3, Math.round((3 + 6 * k) * Math.min(1.5, Math.max(1, ow)) * q)), sp = 240 + 340 * k;
    fx.burst(t, x, y - 4, n, sp, {dir: -Math.PI / 2, spread: 2.2, up: 140, life: 1.0 + 0.4 * k, drag: 0.6, size: (lair ? 0.5 : 0.42) + 0.2 * k, w: w * 0.6, h: 4});
  }
  Matter.Events.on(engine, 'collisionActive', ev => {
    if (started > 1 && time > slideBudgetT) for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, o = A.isStatic ? B : B.isStatic ? A : null;
      if (!o || o.isStatic || o.isSleeping || o.speed < 4 || o.label === 'cat' || (flying && o === flying.body) || time - (o.slideT ?? -1) < 0.09) continue;
      const n = pr.collision.normal, v = o.velocity, sp = pr.collision.supports?.[0] || {x: o.position.x, y: o.bounds.max.y}, w = o.angularVelocity;
      const cx = v.x - w * (sp.y - o.position.y), cy = v.y + w * (sp.x - o.position.x), tv = Math.abs(cx * n.y - cy * n.x); // deslizamiento real en el contacto (una lata que RUEDA no levanta polvo)
      if (tv < 4 || Math.abs(n.y) < 0.6) continue;
      o.slideT = time; slideN++; slideBudgetT = time + 0.025 / (fx.k ?? 1); const k = Math.min(1, (tv - 4) / 8);
      const ow = Math.max(0.8, Math.min(1.8, (o.bounds.max.x - o.bounds.min.x) / 110)); // una caja grande levanta más polvo que un frasquito
      for (const q of ((pr.collision.supports || []).slice(0, Math.min(2, pr.collision.supportCount ?? 2)).filter(Boolean).concat(sp).slice(0, 2))) // en ambas esquinas que rozan
        fx.burst('smoke', q.x, q.y - 8, 1, 110 + 150 * k, {dir: v.x > 0 ? Math.PI : 0, spread: 0.6, up: 50, g: -60, drag: 3.5, life: 0.5 + 0.35 * k, size: (0.34 + 0.3 * k) * ow, grow: 1.8, tint: slideTint(o === A ? B : A)});
      break; }
    const f = flying; if (!f || f.exploded || f.fade || f.gulp || !f.hit) return;
    for (const pr of ev.pairs) { const o = pr.bodyA === f.body ? pr.bodyB : pr.bodyB === f.body ? pr.bodyA : null; if (!o || !o.isStatic) continue;
      const n = pr.collision.normal, v = f.body.velocity, tv = Math.abs(v.x * n.y - v.y * n.x); // velocidad a lo largo de la superficie
      if (tv < 3.2 || Math.abs(n.y) < 0.5 || f.t - (f.slideT ?? -1) < 0.07) break;
      f.slideT = f.t; const sp = pr.collision.supports?.[0] || {x: f.body.position.x, y: f.body.bounds.max.y}, dir = v.x > 0 ? Math.PI : 0, k = Math.min(1, (tv - 3.2) / 8);
      fx.burst('smoke', sp.x, sp.y - 6, 1 + (k > 0.5 ? 1 : 0), 120 + 160 * k, {dir, spread: 0.5, up: 50, g: -60, drag: 3.5, life: 0.5 + 0.3 * k, size: 0.22 + 0.25 * k, grow: 1.7, tint: slideTint(o)});
      break; }
  });
  function updateTurn(dt) {
    sling.update(dt); updateSpell(dt); iceTick(dt);
    if (state === 'loading' && onSling && !onSling.hop) state = 'ready';
    // reto del día CONGELADO: al primer momento listo de cada sala cae la ventisca sola (sin carta, sin gastar inventario)
    if (state === 'ready' && daily?.mod === 'dark' && !dark.on && onSling && !onSling.hop && !ui.cardOpen && !sling.aiming && cam.mode !== 'flyover') blackout();
    if (state === 'ready' && daily?.mod === 'ice' && modRoom !== roomIdx && onSling && !onSling.hop && !ui.cardOpen && !sling.aiming && cam.mode !== 'flyover') { modRoom = roomIdx; castIce(true); }
    // GATO NUEVO (AB2): la primera vez que cada gato sube a la resortera sale su carta con el poder (el juego se pausa)
    if (state === 'ready' && onSling && !onSling.hop && !ui.cardOpen && CARDS && !metCats.has(onSling.name)) {
      metCats.add(onSling.name); try { localStorage.setItem('gatos.met', JSON.stringify([...metCats])); } catch (e) {} ui.card(onSling.name); }
    // nivel con cajas de cuetes: la primera vez que el jugador puede tirar, un ratón junto a una caja avisa (enseña la mecánica, con humor)
    if (state === 'ready' && !warnedTnt && !ui.cardOpen) { warnedTnt = true; const tn = dyn.filter(o => o.mat === 'tnt');
      const ms = tn.length && dyn.filter(o => o.mat === 'mouse' && !o.ride && !o.zz).sort((a, b) => Math.min(...tn.map(t => Math.hypot(t.body.position.x - a.body.position.x, t.body.position.y - a.body.position.y))) - Math.min(...tn.map(t => Math.hypot(t.body.position.x - b.body.position.x, t.body.position.y - b.body.position.y))));
      // las primeras 4 veces es la pista; después casi siempre platican de otra cosa (antes los 28 niveles abrían con la misma frase)
      if (ms && ms.length) { let n = 0; try { n = +localStorage.getItem('gatos.tntWarn') || 0; localStorage.setItem('gatos.tntWarn', n + 1); } catch (e) {} const hint = n < 4 || Math.random() < 0.3, o = hint ? ms[0] : ms[Math.floor(Math.random() * ms.length)], W = hint ? (n < 4 ? TALK.tnt.slice(0, 2) : TALK.tnt) : TALK[level.world || 1].concat(TALK.all);
        o.hurt = 0.35; setTimeout(() => { if (!o.dead && dyn.includes(o)) { say(o, W[Math.floor(Math.random() * W.length)], 2.2, 0.8); SFX.squeak(); } }, 400); } }
    // nivel con PORTALES: la primera vez, ya que el jugador se tomó un momento, el ratón más cercano a un aro presume que "eso no se toca" (pista con humor)
    // nivel con FLOR TRAGONA: un ratón avisa (y la flor se relame: aprieta los cachetes)
    if (state === 'ready' && !warnedFl && flowers.length && readyIdle > 2.2) { warnedFl = true;
      const ms = dyn.filter(o => o.mat === 'mouse' && !o.ride && !o.dead && !o.zz), dist = o => Math.min(...flowers.map(F => Math.hypot(F.x - o.body.position.x, F.y - o.body.position.y)));
      if (ms.length) { const o = ms.reduce((a, c) => dist(c) < dist(a) ? c : a); o.hurt = 0.3; say(o, flowers.some(F => F.kind === 'boiler') ? ['¡NO TOQUEN\nLA CALDERA!', '¡ESA CALDERA\nESTÁ QUE ARDE!'][Math.floor(Math.random() * 2)] : flowers.some(F => F.kind === 'kettle') ? ['¡CUIDADO, LA\nTETERA HIERVE!', '¡NO TOQUEN\nLA TETERA!'][Math.floor(Math.random() * 2)] : ['¡NO ALIMENTEN\nA LA FLOR!', '¡ESA FLOR\nMUERDE!'][Math.floor(Math.random() * 2)], 2.4, 0.8); SFX.squeak();
        for (const F of flowers) F.kick = 1; } }
    if (state === 'ready' && !warnedPort && portals.length > 1 && readyIdle > 2.2) { warnedPort = true;
      const ms = dyn.filter(o => o.mat === 'mouse' && !o.ride && !o.dead && !o.zz), dist = o => Math.min(...portals.map(P => Math.hypot(P.x - o.body.position.x, P.y - o.body.position.y)));
      if (ms.length) { const o = ms.reduce((a, c) => dist(c) < dist(a) ? c : a); o.hurt = 0.3; say(o, ['¡NI SE LES\nOCURRA EL ARO!', '¡ESE ARO\nNO SE TOCA!', '¡NO USEN EL\nARO MÁGICO!'][Math.floor(Math.random() * 3)], 2.4, 0.8); SFX.squeak();
        for (const P of portals) P.pulse = 1; } }
    // nivel con VIENTO: el ratón más cercano a una turbina se queja del aire (y la turbina suelta una ráfaga)
    if (state === 'ready' && !warnedWind && wind.winds.length && readyIdle > 2.2 && !ropa.busy) { warnedWind = true;
      const ms = dyn.filter(o => o.mat === 'mouse' && !o.ride && !o.dead && !o.zz && !o.ghost), dist = o => Math.min(...wind.winds.map(W => Math.hypot(W.x - o.body.position.x, W.y - o.body.position.y)));
      if (ms.length) { const o = ms.reduce((a, c) => dist(c) < dist(a) ? c : a); o.hurt = 0.3; say(o, ['¡QUÉ AIRONAZO!', '¡AGUAS CON\nEL AIRE!', '¡CIERREN ESA\nVENTANA!'][Math.floor(Math.random() * 3)], 2.4, 0.8); SFX.squeak(); for (const W of wind.winds) W.kick = 1; } }
    const STR = slingStrainUpdate(dt);
    if (onSling && !onSling.hop) {
      const p = sling.pouch, pw = sling.power;
      // en la resortera: sigue a la bolsa; al estirar se aplasta en la dirección del jalón y se inclina hacia el tiro
      const tilt = (sling.aiming || sling.held) && pw > 0.05 ? Math.max(-0.45, Math.min(0.45, Math.atan2(-sling.pull.y, -sling.pull.x) * 0.5)) : Math.sin(time * 1.7) * 0.04;
      // impaciencia (AB2): si el jugador tarda, el gato da dobles brinquitos en la bolsa cada ~3 s
      const ip = readyIdle > 6 && !sling.held ? Math.max(0, Math.sin((readyIdle - 6) * 4.2)) ** 3 * (Math.sin((readyIdle - 6) * 2.1) > 0 ? 1 : 0) : 0;
      const G = slingGrrUpdate(dt) || [0, 1, 1, 0, 0], E = STR || [0, 0, 0];
      onSling.sprite.position.set(p.x + G[4] + E[0], p.y - ip * 30 + G[0] + E[1]); onSling.sprite.rotation = tilt + ip * Math.sin(readyIdle * 9) * 0.08 + G[3] + E[2];
      const br = sling.aiming || sling.held ? 0 : Math.sin(time * 3.4) * 0.03 + ip * 0.06;
      onSling.sprite.scale.set(0.5 * (1 - pw * 0.1 - br * 0.5) * G[1], 0.5 * (1 + pw * 0.07 + br) * G[2]);
    }
    if (flying) {
      const f = flying, b = f.body; f.t += dt;
      // un ratón ve venir al gato y grita (una vez por tiro, no siempre, y nunca dos globos encima)
      if (!f.shout && !f.hit && f.t > 0.5 && b.velocity.x > 2) {
        const sees = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.ride && !bubbles.some(o => o.d === d) && d.body.position.x > b.position.x && Math.hypot(d.body.position.x - b.position.x, d.body.position.y - b.position.y) < 1400);
        if (sees.length) { f.shout = true; if (Math.random() < 0.7) { const d = sees.reduce((a, o) => a.body.position.x < o.body.position.x ? a : o);
          say(d, ['¡AHÍ\nVIENE!', '¡CUIDADO!', '¡MAMÁÁÁ!', '¡AGÁCHENSE!', '¡UN GATO!'][Math.floor(Math.random() * 5)], 1.3, 0.72); d.hurt = 0.25; SFX.squeak(); } } }
      updatePower(f, dt);
      // auto-poder tras chocar (research/AB2_NIVELES.md §2): Mako 1.5 s parpadeando en rojo el último medio segundo (aviso, como Bomb); Omi 1.5 s
      if (f.hit && !f.power && (f.q.name === 'mako' || f.q.name === 'omi')) { const w = f.t - f.hitT;
        if (f.q.name === 'mako') { const on = w > 1.0 && Math.sin((w - 1.0) * 38) > 0; f.sprite.tint = on ? 0xFF5A4A : 0xFFFFFF; if (on && !f.tick) SFX.click(); f.tick = on; }
        if (w > AUTO_POWER) { f.sprite.tint = 0xFFFFFF; f.power = true; activatePower(f); } }
      f.sprite.position.set(b.position.x, b.position.y);
      if (!f.hit && !f.loop) {
        // en el aire: inclinación hacia la velocidad y estirón según rapidez (squash & stretch)
        const va = Math.atan2(b.velocity.y, b.velocity.x), sp = Math.min(1, b.speed / 28);
        f.sprite.rotation = Math.max(-0.6, Math.min(0.6, va * 0.35)); // sin girar: la cara real se lee mejor
        const wk = f.warpT > 0 ? 1 - Math.sin(f.warpT / 0.25 * Math.PI) * 0.45 : 1; if (f.warpT > 0) f.warpT -= dt;
        if (!f.inflate) f.sprite.scale.set(0.5 * (1 + sp * 0.08) * wk, 0.5 * (1 - sp * 0.06) * wk);
      }
      // TIRO CARGADO: los primeros 0.4 s deja una estela gruesa de aire (bocanadas que se encogen), como el arrancón de AB2
      if (f.charged && !f.hit && f.t < 0.4) { const C = f.charged, L = Math.hypot(b.position.x - C.x, b.position.y - C.y), u = f.t / 0.4;
        for (let k = 1; k <= Math.floor(L / 20); k++) fx.streak(C.x + (b.position.x - C.x) * k * 20 / L, C.y + (b.position.y - C.y) * k * 20 / L, CAT_R * (1.5 - 0.7 * u), 0xD9CFC4);
        if (L >= 20) f.charged = {x: b.position.x, y: b.position.y}; } else if (f.charged) f.charged = null;
      // rastro de puntitos (uno grande cada 5); sigue durante el loop de Miu y su picada
      if (!f.hit && !f.exploded && Math.hypot(b.position.x - f.lastDot.x, b.position.y - f.lastDot.y) > 52) {
        const d = new Sprite(dotTex); d.anchor.set(0.5); const big = ++f.dots % 5 === 0;
        d.tgt = big ? 0.46 : 0.3; d.pop = 0; d.scale.set(0.05); d.position.set(b.position.x, b.position.y); trail.addChild(d); f.lastDot = {x: b.position.x, y: b.position.y};
      }
      if (f.hit || f.loop) {
        // mareado tras el golpe (AB2): ojos cerrados + estrellitas girando sobre la cabeza
        if (!f.dizzy && !f.inflate && !f.exploded && f.t - f.hitT > 0.15) {
          const T = catT[f.q.name].dizzy || catT[f.q.name].blink; f.sprite.texture = T.tex; f.sprite.anchor.set(T.ax, T.ay);
          f.dizzy = [0, 1, 2].map(i => { const st = new Sprite(dizzyTex); st.anchor.set(0.5); dizzyC.addChild(st); return st; });
        }
        if (f.dizzy) f.dizzy.forEach((st, i) => { const a = f.t * 5 + i * Math.PI * 2 / 3, z = Math.sin(a);
          st.position.set(b.position.x + Math.cos(a) * CAT_R * 0.95, b.position.y - CAT_R * 1.05 + z * CAT_R * 0.22);
          st.scale.set(0.42 + z * 0.1); st.alpha = f.inflate || f.exploded ? 0 : (0.75 + z * 0.25) * f.sprite.alpha; st.rotation = f.t * 4; });
        f.sprite.rotation = b.angle; if (!f.inflate) { f.sprite.scale.x += (0.5 - f.sprite.scale.x) * 0.2; f.sprite.scale.y += (0.5 - f.sprite.scale.y) * 0.2; }
      }
      // fin de turno: todo quieto ~1 s (o 10 s máx, o fuera del nivel)
      const busy = restless();
      f.still = (b.speed < 0.35 && !busy) ? f.still + dt : 0;
      const gone = b.position.x > BOUNDS.x1 + 300 || b.position.x < BOUNDS.x0 - 300;
      if (f.exploded) { const busy2 = restless(); f.still2 = busy2 ? 0 : (f.still2 || 0) + dt; }
      if ((f.exploded ? f.still2 > 1 || f.t > 10 : (f.still > 1 && !f.inflate) || f.t > 10 || (gone && !ropa.busy))) {
        // el gato se va con un "puf" (escala + fade) y la cámara regresa
        // AB2: el pájaro se deshace en plumas; aquí el gato se va en un "puf" de humito y mechones de pelo
        if (!f.fade && !f.exploded && !gone) { const p = b.position; fx.smoke(p.x, p.y, CAT_R * 1.9, 9); fx.burst('fur', p.x, p.y, 14, 520, {up: 220, size: 1.4, life: 1, drag: 2}); SFX.poof(); }
        f.fade = (f.fade || 0) + dt;
        f.sprite.alpha = Math.max(0, 1 - f.fade / 0.3); f.sprite.scale.set(0.5 * (1 + f.fade));
        if (f.fade > 0.3) {
          if (!f.exploded) Composite.remove(engine.world, b); f.sprite.destroy(); flying = null; dizzyC.removeChildren().forEach(o => o.destroy());
          cam.release(); endTurn();
        }
      }
    }
    if (state === 'between') { turnWait -= dt; if (turnWait <= 0) loadNext(); }
    // el último ratón cayó tarde (ya con el siguiente gato en la resortera): se gana sin tener que tirar otra vez
    if (state === 'ready' && onSling && !onSling.hop && !sling.aiming && !spell.run && started > 1 && !dyn.some(d => d.mat === 'mouse' || d.mat === 'robot')) { if ((lateT += dt) > 0.5) { lateT = 0; unSling(); endTurn(); } } else lateT = 0;
    if (roomFx) updateRoom(dt);
    if (state === 'win') {
      // gatos sobrantes saltan uno a uno con giro: +10,000 cada uno
      endT += dt; const i = Math.floor((endT - 0.6) / 0.6);
      // la cámara se acerca a los gatos que celebran (como AB2)
      if (queue.length && !endT0) { endT0 = true; cam.follow({position: {x: (queue[0].x + queue[queue.length - 1].x) / 2 + 140, y: GROUND - 260}}, 2.4); }
      if (endT > 0.6 && i < queue.length && !queue[i].bonus) {
        const q = queue[i]; q.bonus = true; q.sprite.texture = catT[q.name].angry.tex;
        q.hop = {t: 0, dur: 0.75, x0: q.sprite.x, y0: q.sprite.y, x1: q.sprite.x, y1: q.sprite.y, h: 300, spin: true,
          onEnd: () => { q.land = 0.32; SFX.thump(0.25); // AB2: aterriza con aplastón y polvito a los lados
            const dy = GROUND - 12; fx.burst('smoke', q.x - 30, dy, 4, 260, {dir: Math.PI, spread: 0.5, up: 30, g: -50, drag: 4, life: 0.6, size: 0.42, grow: 1.6});
            fx.burst('smoke', q.x + 30, dy, 4, 260, {dir: 0, spread: 0.5, up: 30, g: -50, drag: 4, life: 0.6, size: 0.42, grow: 1.6}); }};
        addScore(10000, q.x, GROUND - 540, '#FFE27A', true, 1.5); fx.burst('star', q.x, GROUND - 330, 10, 600, {up: 300, size: 1.1, life: 0.8}); SFX.meow(i);
      }
      if (!resultsShown && endT > 0.6 + queue.length * 0.6 + 1.1) showResults(true);
    }
    if (state === 'lose') { endT += dt; if (!resultsShown && endT > 1.8) showResults(false); }
    updateLast(dt);
    // gatos en espera: respiran, dan saltitos de vez en cuando y avanzan con saltos
    const hopAnim = (o, base) => {
      const h = o.hop; h.t += dt; if (h.t < 0) return false;
      const u = Math.min(1, h.t / h.dur);
      o.sprite.x = h.x0 + (h.x1 - h.x0) * u; o.sprite.y = h.y0 + (h.y1 - h.y0) * u - Math.sin(u * Math.PI) * h.h;
      const sq = u < 0.15 ? 1 - u / 0.15 * 0.12 : u > 0.9 ? 0.92 : 1 + Math.sin(u * Math.PI) * 0.08;
      o.sprite.scale.set(0.5 / Math.sqrt(sq), 0.5 * sq); o.sprite.rotation = h.spin ? -u * Math.PI * 2 : Math.sin(u * Math.PI * 2) * 0.15;
      if (h.fall) { o.sprite.y = h.y0 + (h.y1 - h.y0) * u * u; o.sprite.scale.set(0.5 * (u < 1 ? 0.92 : 1.12), 0.5 * (u < 1 ? 1.1 : 0.85)); }
      if (u >= 1) { o.hop = null; o.sprite.rotation = 0; h.onEnd?.(); }
      return true;
    };
    if (onSling && onSling.hop) hopAnim(onSling);
    queue.forEach(q => {
      q.shadow.x = q.sprite.x;
      // con el mazo de cartas visible la fila del piso se esconde (AB2); reaparece al final para el bono de gatos sobrantes
      q.sprite.alpha = q.shadow.alpha = 1 - deckA;
      if (q.hop && hopAnim(q)) return;
      const t = time + q.phase, hop = Math.max(0, Math.sin(t * 2.2)) ** 8 * (Math.sin(t * 0.37) > 0.3 ? 26 : 0);
      const br = 1 + Math.sin(t * 3.1) * 0.025;
      // parpadeo (a veces doble, como en AB2)
      if (q.alert > 0) { q.alert -= dt; if (!q.bonus && q.sprite.texture !== catT[q.name].angry.tex) q.sprite.texture = catT[q.name].angry.tex; }
      else if (!q.bonus) {
        if (q.blinkAt == null) q.blinkAt = time + 1 + Math.random() * 3;
        const bt = time - q.blinkAt, closed = (bt > 0 && bt < 0.12) || (q.dbl && bt > 0.22 && bt < 0.33);
        const T = closed ? catT[q.name].blink : catT[q.name].calm; if (q.sprite.texture !== T.tex) q.sprite.texture = T.tex;
        if (bt > 0.4) { q.blinkAt = time + 2 + Math.random() * 3.5; q.dbl = Math.random() < 0.3; }
      }
      let sq = br; if (q.land > 0) { q.land -= dt; const k = Math.max(0, q.land) / 0.32; sq *= 1 - 0.2 * k * Math.cos((1 - k) * Math.PI * 2); } // aplastón al aterrizar con rebote
      q.sprite.scale.set(0.5 / Math.sqrt(sq), 0.5 * sq); q.sprite.y = GROUND - catT[q.name].calm.footY * sq - hop; // pies pegados al piso al aplastarse
      if (q.shiver > 0) { q.shiver -= dt; const k = Math.max(0, q.shiver) / 0.45; q.sprite.x = q.x + Math.sin(time * 70) * 5 * k; q.sprite.rotation = Math.sin(time * 55) * 0.05 * k; }
      else { // AB2: los de la fila siguen con la cabeza al gato que va volando (se inclinan hacia él, más si va alto)
        const fb = flying && !flying.fade ? flying.body.position : null, a = fb ? Math.atan2(fb.y - q.sprite.y, Math.abs(fb.x - q.x) + 200) : 0;
        q.look = (q.look || 0) + ((fb ? Math.max(-0.05, Math.min(0.3, 0.08 - a * 0.35)) : 0) - (q.look || 0)) * Math.min(1, dt * 5);
        q.sprite.x = q.x + q.look * 18; q.sprite.rotation = q.look; }
      q.shadow.sb ??= q.shadow.scale.x; q.shadow.scale.x = q.shadow.sb * (1 - hop / 80); q.shadow.alpha *= 1 - hop / 60; // al saltar la sombra se encoge y aclara
    });
    sling.draw(); slBack.rotation = slFront.rotation = sling.sway;
  }

  // ---------- input: resortera, tap en el aire, pinch-zoom / pan (2 dedos), arrastre y rueda ----------
  const ptrs = new Map(); let pinch = null, aimPtr = null;
  const el = app.canvas; el.style.touchAction = 'none';
  // AB2: el poder se activa tocando en CUALQUIER parte de la pantalla. Mako (Bomb) y Omi (Bubbles) también después de chocar,
  // mientras no se hayan activado solos; Miu (Silver) solo en el aire antes del primer golpe
  const canPower = f => !!f && !f.power && !f.gulp && !f.exploded && !f.fade && (!f.hit || f.q.name === 'mako' || f.q.name === 'omi');
  el.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, {x: e.clientX, y: e.clientY}); el.setPointerCapture(e.pointerId); SFX.unlockAudio();
    if (menus.blocking) { menus.skipIntro(); return; }
    if (ui.open || ui.cardOpen) return;
    if (performance.now() - deckHit < 60) { ptrs.delete(e.pointerId); return; } // tocó una carta del mazo
    if (cam.mode === 'flyover') { cam.skipFlyover(); return; }
    if (ptrs.size === 1) {
      const w = cam.toWorld(e.clientX, e.clientY);
      if (state === 'ready' && Math.hypot(w.x - sling.pouch.x, w.y - sling.pouch.y) < Math.max(CAT_R * 2, 70 / cam.zoom)) {
        aimPtr = e.pointerId; sling.aiming = true; sling.grab = {dx: sling.pouch.x - w.x, dy: sling.pouch.y - w.y}; if (onSling) SFX.growl(['omi', 'mako', 'miu'].indexOf(onSling.name));
        if (cam.mode === 'user') cam.mode = 'rest';
        return;
      }
      if (state === 'flying' && canPower(flying)) { flying.power = true; activatePower(flying); return; }
      if (state === 'ready') { const R = Math.max(CAT_R * 1.5, 46 / cam.zoom), dq = q => Math.hypot(w.x - q.x, w.y - (GROUND - catT[q.name].calm.footY)), i = queue.reduce((bi, q, j) => dq(q) < R && (bi < 0 || dq(q) < dq(queue[bi])) ? j : bi, -1);
        if (i >= 0) { if (sling.held) { tutDone = true; sling.held = false; sling.pull = {x: 0, y: 0}; sling.pv = {x: 0, y: 0}; } if (swapCat(i)) { tutDone = true; return; } } }
    }
    if (ptrs.size === 2) {
      if (aimPtr != null) return; // mientras apunta no hay pinch
      const [a, b] = [...ptrs.values()]; pinch = {d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2};
    }
  });
  el.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId); if (!p || menus.blocking || ui.open || ui.cardOpen) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (e.pointerId === aimPtr) { const w = cam.toWorld(e.clientX, e.clientY); sling.aimTo({x: w.x + sling.grab.dx, y: w.y + sling.grab.dy}); SFX.stretch(sling.power); return; }
    if (ptrs.size >= 2 && pinch) {
      const [a, b] = [...ptrs.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      cam.panBy(mx - pinch.mx, my - pinch.my); cam.zoomAt(d / pinch.d, mx, my);
      pinch = {d, mx, my};
    } else if (ptrs.size === 1 && state !== 'flying') cam.panBy(dx, dy);
  });
  const up = e => {
    ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
    if (e.pointerId === aimPtr) { aimPtr = null; const pw = sling.power, v = sling.release(); if (v && onSling) { SFX.release(pw); const nm = onSling.name, chg = strain && strain.on, P0 = {x: sling.pouch.x, y: sling.pouch.y}; shoot(v);
        if (chg) { chargedShot(P0, v); } setTimeout(() => SFX.meow(['omi', 'mako', 'miu'].indexOf(nm)), 90); } } // grito de guerra al salir (AB2)
  };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); cam.zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, {passive: false});
  // doble toque = volver a la vista completa
  el.addEventListener('dblclick', () => { if (cam.mode === 'user') cam.mode = 'rest'; });

  // ---------- loop ----------
  const resize = () => {
    cam.resize(app.screen.width, app.screen.height);
    vignette.width = app.screen.width; vignette.height = app.screen.height; slowVigSp.width = app.screen.width; slowVigSp.height = app.screen.height; flashSp.width = app.screen.width; flashSp.height = app.screen.height;
    const fs = Math.max(app.screen.width, app.screen.height) / 2048 * 0.75;
    bg.fl.scale.set(fs); bg.fr.scale.set(-fs, fs);
  };
  resize(); window.addEventListener('resize', resize);

  // ---------- construir / reiniciar un nivel (sin recargar la página) ----------
  let fortX = 0;
  function buildLevel(id, fly) {
    if (last) { if (!last.C.destroyed) last.C.destroy({children: true}); last = null; }
    levelId = id; level = levels[id]; qSnap = qSnapNow(); useBg(THEME[(level.world || 1) - 1] || 'kitchen'); SFX.musicTheme(level.world || 1);
    Composite.clear(engine.world, false); Composite.add(engine.world, ground);
    dyn.forEach(d => { if (d.bar && !d.bar.destroyed) d.bar.destroy(); });
    clearSpell(); spell.used = false; spell.kind = null;
    ropes.length = 0; dyn.length = 0; shelves.length = 0; movers.length = 0; bumpers.length = 0; portals.length = 0; flowers.length = 0; wind.clear(); ropa.clear(); queue.length = 0; clearDeck();
    if (rwGain && (rwGain.c || --rwGain.ttl <= 0)) rwGain = null; if (lvGain && --lvGain.ttl <= 0) lvGain = null; gainClear();   // el premio solo se luce en el nivel que sigue
    flyShadow.parent?.removeChild(flyShadow); // se reutiliza: que no la destruya la limpieza
    slingGrr = null; strain = null; for (const c of [actors, lvlBehind, trail, slingCat, dizzyC, mDizzyC]) c.removeChildren().forEach(o => o.destroy());
    fx.clear(); ui.hide(); ui.setLevelName(level.name); for (const b of bubbles) b.c.destroy({children: true}); bubbles.length = 0;
    booms.length = rockets.length = 0; warnedTnt = warnedPort = warnedFl = warnedWind = false; score = shownScore = 0; resetHudStars(); resultsShown = false; started = 0; slow = 0; slowVig = 0; slowVigSp.visible = false; bloomP = null; bloomSp.visible = false; screenFlash = 0; lastFocus = 0; laughAll = 0; endT = 0;
    state = 'intro'; onSling = null; flying = null; aimPtr = null; aimHold = aimNerv = aimPeak = 0; aimPrev = false; sling.aiming = sling.held = false; sling.pull = {x: 0, y: 0}; sling.pouch = {...sling.rest}; sling.pv = {x: 0, y: 0};
    turnCat = null; shotCats = [];
    roomIdx = 0; roomShots = 0; stampT = null; stamp.visible = false; roomSp.length = 0; ui.setRooms(rooms().length, 0);
    if (daily && daily.id !== id) daily = null;
    if (daily) ui.setLevelName(level.name, {mod: daily.mod ? modTexs()[daily.mod] : null, ring: {ice: 0xCFEFFF, tnt: 0xFFC9A0, dark: 0xB8C0F0}[daily.mod] || 0xFFE9B0});
    modRoom = -1; darkReset(); buildRoom(level, fly); placeGold(level); syncFloors();
    const lvCats = daily ? Array(daily.n).fill(daily.cat) : level.cats;
    lvCats.forEach((n, i) => {
      const t = catT[n].calm, sp = new Sprite(t.tex); sp.anchor.set(t.ax, t.ay); sp.scale.set(0.5);
      const sx = slotX(i, lvCats.length); sp.position.set(sx, GROUND - t.footY);
      actors.addChild(sp); const sh = contactShadow(sx, 170);
      queue.push({name: n, sprite: sp, shadow: sh, x: sx, phase: i * 1.7, hop: null, id: ++qid});
    });
    resetMeter();
    cam.snapRest();
    ui.hideBanner();
    if (fly) { cam.flyover(fortX, SLING.x, () => { ui.hideBanner(); if (state === 'intro') { state = 'between'; turnWait = 0.2; } }, dyn.some(d => d.enter) ? 1.3 : 0);
      const w = level.world || 1; if (daily) ui.banner('¡RETO DEL DÍA!', daily.mod ? `¡SOLO ${daily.cat.toUpperCase()}! · ${MOD_TXT[daily.mod]}` : `${level.name} · ¡SOLO ${daily.cat.toUpperCase()}!`); else ui.banner(level.name, `MUNDO ${w} · ${WORLDS[w - 1].name}`); }
    else { state = 'between'; turnWait = 0.35; }
    for (const t of staleTex.splice(0)) if (t && !t.destroyed) t.destroy(true);
  }
  // ---------- CUERDAS (AB2): bloques colgados de un gancho; el gato, algo que vuela rápido o una explosión revientan la cuerda ----------
  // nivel: {"t": "can", …, "y": altura de la cara de arriba, "hang": largo de la cuerda} → gancho en (x + hx, GROUND - y - hang)
  const ropes = [];
  // "ropes": [f, …] → varias cuerdas en la cara de arriba (f = fracción del ancho desde el centro; [-0.4, 0.4] = columpio de dos cuerdas)
  function makeRope(d, b, top, f = 0) {
    const px = f * b.w, A = {x: b.x + px + (b.hx || 0), y: GROUND - top - b.hang}, pB = {x: px, y: -d.h / 2};
    const c = Matter.Constraint.create({pointA: A, bodyB: d.body, pointB: pB, length: Math.hypot(b.hx || 0, b.hang), stiffness: 0.95, damping: 0.05});
    Composite.add(engine.world, c); d.body.sleepThreshold = Infinity; Sleeping.set(d.body, false); d.hung = true;
    const g = new Graphics(); actors.addChildAt(g, 0);
    ropes.push({c, A, d, g, px, len: c.length, cut: null});
  }
  const ropeEnd = r => { const b = r.d.body, a = b.angle, c = Math.cos(a), s = Math.sin(a), h = r.d.h / 2;
    return {x: b.position.x + r.px * c + h * s, y: b.position.y + r.px * s - h * c}; };
  // distancia de un punto al segmento gancho→bloque (y en qué fracción del largo cae)
  function segDist(r, x, y) { const B = ropeEnd(r), dx = B.x - r.A.x, dy = B.y - r.A.y, l2 = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - r.A.x) * dx + (y - r.A.y) * dy) / l2)); return {dist: Math.hypot(r.A.x + dx * u - x, r.A.y + dy * u - y), u, x: r.A.x + dx * u, y: r.A.y + dy * u}; }
  function cutRope(r, u = 0.5, quiet = false) {
    if (r.cut) return; Composite.remove(engine.world, r.c); const pop = u === 'pop'; u = pop ? 0 : Math.max(0.15, Math.min(0.85, u));
    const B = ropeEnd(r), x = r.A.x + (B.x - r.A.x) * u, y = r.A.y + (B.y - r.A.y) * u;
    // el pedazo de arriba queda colgando del gancho y se columpia; el de abajo se va con el bloque y se desvanece
    r.cut = {t: 0, top: r.len * u, bot: r.len * (1 - u), th: Math.atan2(B.x - r.A.x, B.y - r.A.y) + 0.5 * (Math.random() < 0.5 ? -1 : 1), w: 0};
    // con dos cuerdas, al reventar una el bloque se ladea y se columpia de la otra (sigue sin dormirse)
    const still = ropes.some(o => o !== r && o.d === r.d && !o.cut);
    if (!r.d.dead) { if (!still) { r.d.body.sleepThreshold = 40; r.d.hung = false; } dyn.forEach(o => Sleeping.set(o.body, false)); }
    if (r.bal) balloonGone(r, pop, quiet);
    if (quiet) return;
    if (!r.bal) { SFX.snap(); cam.shake(5); fx.burst('box', x, y, 7, 240, {up: 120, size: 0.32, life: 0.6}); }
    // un ratón que está debajo voltea hacia arriba y grita (como los cerdos de AB2 cuando les va a caer algo)
    const nb = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.ride && o.body.position.y > B.y && Math.abs(o.body.position.x - B.x) < 260 && !bubbles.some(bb => bb.d === o));
    for (const o of nb) o.shock = {x: B.x, y: B.y, t: -0.05, fl: 0, look: 1.2, side: 1};
    if (nb.length) say(nb[0], ['¡AGUAS\nARRIBA!', '¡CUIDADO!', '¡MAMÁÁÁ!'][Math.floor(Math.random() * 3)], 1.1, 0.72);
    // los que van montados en el columpio se agarran: miran al cabo roto y gritan
    const bp = r.d.body.position, on = dyn.filter(o => o.mat === 'mouse' && !o.dead && !o.ride && o.body.position.y < bp.y && Math.abs(o.body.position.x - bp.x) < r.d.w / 2 + 20 && bp.y - o.body.position.y < 200);
    for (const o of on) o.shock = {x, y, t: -0.05, fl: 0, look: 1.4, side: 1};
    if (on.length && (still || r.bal)) say(on[0], r.bal ? (still ? ['¡NOS\nHUNDIMOS!', '¡SE NOS\nVA UNO!', '¡SOPLEN\nMÁS!'] : ['¡AY NOOO!', '¡MAMÁÁÁ!', '¡NO SÉ\nVOLAR!'])[Math.floor(Math.random() * 3)]
      : ['¡SE ROMPIÓ!', '¡AGÁRRENSE!', '¡NOS VAMOS!'][Math.floor(Math.random() * 3)], 1.1, 0.72);
  }
  function cutRopesNear(x, y, R) { for (const r of ropes) if (!r.cut) { if (r.bal && balDist(r, x, y) < R + BAL_R) { cutRope(r, 'pop'); continue; } const s = segDist(r, x, y); if (s.dist < R) cutRope(r, s.u); } }
  // ---------- GLOBOS de helio (AB2): un bloque con "balloons": [f, …] flota amarrado a globos ----------
  // f = punto de amarre (fracción del ancho desde el centro), "lift" = largo del hilo. Cada globo es el ancla de una cuerda:
  // el gato, una pieza que vuela rápido o una explosión lo revientan (¡pum! y lo que cargaba se cae); si lo que se corta es
  // el hilo, el globo se escapa volando con su pedazo de hilo. Con varios globos, al tronar uno el bloque se ladea.
  const BAL_COL = [0xE8413C, 0xF7C52B, 0x3D8BE8, 0xF06FA8, 0x58C24A], BAL_R = 62;
  function makeBalloon(d, b, top, f, i) {
    const n = b.balloons.length, lift = (b.lift || 170) + (n > 1 && i % 2 ? 34 : 0), px = f * b.w, fan = (i - (n - 1) / 2) * 34;
    const c = Matter.Constraint.create({pointA: {x: b.x + px + fan, y: GROUND - top - lift}, bodyB: d.body, pointB: {x: px, y: -d.h / 2}, length: Math.hypot(fan, lift), stiffness: 0.9, damping: 0.08});
    Composite.add(engine.world, c); d.body.sleepThreshold = Infinity; Sleeping.set(d.body, false); d.hung = true;
    const g = new Graphics(), col = BAL_COL[(Math.round(b.x / 7) + i * 2) % BAL_COL.length], sp = balloonGfx(col); actors.addChildAt(sp, 0); actors.addChildAt(g, 0);
    // ojo: Matter copia pointA, así que el ancla que se mueve es c.pointA
    ropes.push({c, A: c.pointA, d, g, px, len: c.length, cut: null, bal: {sp, col, ph: Math.random() * 6, t: 0, wob: 0, dx: c.pointA.x - (b.x + px), lean: 0}});
  }
  function balloonGfx(col) {
    const g = new Graphics(), R = BAL_R, dark = 0x1F2240;
    g.ellipse(0, -R - 6, R * 0.86, R).fill(col).stroke({color: dark, width: 6});
    g.ellipse(R * 0.16, -R * 0.92 - 6, R * 0.64, R * 0.8).fill({color: 0x000000, alpha: 0.13});             // sombra abajo-der. (luz arriba-izq.)
    g.ellipse(-R * 0.1, -R * 1.12 - 6, R * 0.6, R * 0.72).fill({color: col});
    g.ellipse(-R * 0.36, -R * 1.42 - 6, R * 0.15, R * 0.27).fill({color: 0xFFFFFF, alpha: 0.75});            // brillo de hule
    g.circle(-R * 0.5, -R * 1.07 - 6, R * 0.07).fill({color: 0xFFFFFF, alpha: 0.6});
    g.poly([-9, 4, 9, 4, 0, -9]).fill(col).stroke({color: dark, width: 4, join: 'round'});                 // nudito
    return g;
  }
  const balPos = r => { const Q = r.bal, a = Q.lean; return {x: r.A.x + Math.sin(Q.t * 1.3 + Q.ph) * 5 + Math.sin(a) * BAL_R, y: r.A.y + Math.sin(Q.t * 1.9 + Q.ph) * 6 - Math.cos(a) * BAL_R}; };
  const balDist = (r, x, y) => { const C = balPos(r); return Math.hypot(C.x - x, C.y - y); };
  function balloonGone(r, pop, quiet) {
    const Q = r.bal, C = balPos(r);
    if (!pop) { Q.away = {vx: (Math.random() - 0.5) * 40, vy: -30}; if (!quiet) SFX.pop(); return; }   // hilo cortado: el globo se escapa
    Q.sp.visible = false; if (quiet) return;
    // el ratón que colgaba del globo se da cuenta de que ya no flota
    const o = r.d; if (o.mat === 'mouse' && !o.dead && !ropes.some(q => q !== r && q.d === o && !q.cut)) { o.shock = {x: C.x, y: C.y, t: -0.05, fl: 0, look: 1.4, side: 1}; say(o, ['¡MI\nGLOBITO!', '¡AY NOOO!', '¡NO SÉ\nVOLAR!'][Math.floor(Math.random() * 3)], 1.1, 0.72); SFX.squeak(); }
    fx.ring(C.x, C.y, BAL_R * 2, 0xFFFFFF);
    const n0 = fx.parts.length; fx.burst('fur', C.x, C.y, 12, 520, {up: 100, size: 0.8, life: 0.8, drag: 2, g: 420, w: BAL_R * 0.7, h: BAL_R * 0.7});
    for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = Q.col;                              // pedacitos de hule del color del globo
    fx.burst('star', C.x, C.y, 5, 380, {up: 140, size: 0.45, life: 0.5, drag: 1.5});
    SFX.bang(0.8); cam.shake(4);
  }
  function updateBalloonRope(r, dt) {
    const Q = r.bal; Q.t += dt; Q.wob = Math.max(0, Q.wob - dt);
    if (!r.cut) {
      if (dt > 0) {
        if (Q.frz) { frzBalStep(r, dt); if (r.cut) return drawBalloonRope(r); }
        const B = ropeEnd(r);
        // el globo se ladea hacia donde lo jala el hilo (el ancla NO persigue al bloque: así se iban caminando de lado)
        Q.lean += (Math.atan2(r.A.x - B.x, B.y - r.A.y) * 0.5 + Math.sin(Q.t * 1.1 + Q.ph) * 0.05 + Math.sin(Q.wob * 30) * Q.wob * 0.6 + (Q.aimK || 0) * 0.32 - Q.lean) * Math.min(1, dt * 5);   // apuntado: se hace a un lado
        const C = balPos(r), hits = []; if (flying && !flying.exploded) hits.push([flying.body, (flying.body.circleRadius || CAT_R) * 0.95, true]);
        for (const o of dyn) if (o !== r.d && !o.dead && o.body.speed > 4) hits.push([o.body, Math.min(o.w || o.r * 2, o.h || o.r * 2) * 0.45]);
        if (spell.run?.balls) for (const o of spell.run.balls) if (!o.fade) hits.push([o.body, o.body.circleRadius || 30]);   // las bolas de estambre del hechizo
        for (const [b, rad, cat] of hits) {
          const dd = Math.hypot(b.position.x - C.x, b.position.y - C.y);
          if (dd < rad + BAL_R * 0.85) { if (cat) Body.setVelocity(b, {x: b.velocity.x * 0.93, y: b.velocity.y * 0.93}); cutRope(r, 'pop'); return drawBalloonRope(r); }
          if (dd < rad + BAL_R * 2.2 && !Q.wob) { Q.wob = 0.5; SFX.stretch(0.2); }                                // algo pasa cerquita: el globo se zangolotea
          const s = segDist(r, b.position.x, b.position.y); if (s.dist < rad * 0.9 && s.u > 0.08 && s.u < 0.95) { cutRope(r, s.u); return drawBalloonRope(r); }
        }
      }
    } else if (Q.away && dt > 0) { const w = Q.away; w.vy = Math.max(-320, w.vy - 260 * dt); w.vx += Math.sin(Q.t * 2 + Q.ph) * 60 * dt; // se va al cielo meneándose
      r.A.x += w.vx * dt; r.A.y += w.vy * dt; Q.lean += (Math.sin(Q.t * 2.4 + Q.ph) * 0.25 - Q.lean) * Math.min(1, dt * 3); r.cut.t += dt;
    } else if (dt > 0) r.cut.t += dt;
    drawBalloonRope(r);
  }
  function drawBalloonRope(r) {
    const g = r.g, Q = r.bal; g.clear();
    // hilo rizado (dibujado como en la carta del hechizo de globos)
    const curl = (x0, y0, x1, y1, a = 1) => { const L = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L, ny = (x1 - x0) / L, pts = [];
      for (let k = 0; k <= 14; k++) { const u = k / 14, o = Math.sin(u * Math.PI * 3 + Q.t * 3 + Q.ph) * 5 * Math.sin(u * Math.PI); pts.push(x0 + (x1 - x0) * u + nx * o, y0 + (y1 - y0) * u + ny * o); }
      g.poly(pts, false).stroke({color: 0x1F2240, width: 5, alpha: a, cap: 'round', join: 'round'}); g.poly(pts, false).stroke({color: 0xF4F0FF, width: 2.2, alpha: a, cap: 'round', join: 'round'}); };
    const C = balPos(r), K = {x: C.x - Math.sin(Q.lean) * BAL_R, y: C.y + Math.cos(Q.lean) * BAL_R};
    const aK = Q.aimK || 0, jx = aK ? (Math.sin(Q.t * 53 + Q.ph) + Math.sin(Q.t * 31)) * 2.2 * aK : 0;   // tiembla de miedo
    Q.sp.position.set(K.x + jx, K.y); Q.sp.rotation = Q.lean + jx * 0.008; const sq = Math.sin(Q.wob * 26) * Q.wob * 0.16, sh = 1 - aK * (0.12 + 0.03 * Math.sin(Q.t * 19));   // se encoge
    const fs = balScale(Q); Q.sp.scale.set((1 + sq) * sh * fs, (1 - sq) * (1 - aK * 0.08) * (1 + 0.04 * aK) * fs);
    if (!r.cut) return curl(K.x, K.y, ...Object.values(ropeEnd(r)));
    const c = r.cut, fade = Math.max(0, 1 - c.t / 1.4);
    // el pedazo de abajo sigue al bloque y se desvanece
    if (fade > 0 && !r.d.dead && c.bot > 10) { const B = ropeEnd(r), v = r.d.body.velocity, sp = Math.hypot(v.x, v.y), th = sp > 1 ? Math.atan2(-v.x, -v.y) : Math.PI + r.d.body.angle, l = c.bot * 0.7;
      curl(B.x, B.y, B.x + Math.sin(th) * l, B.y + Math.cos(th) * l, fade); }
    if (Q.away) { const a = Math.max(0, Math.min(1, 1 - (c.t - 2.5) / 1.5)); Q.sp.alpha = a; if (c.top > 8 && a > 0) curl(K.x, K.y, K.x + Math.sin(Q.lean * 0.5) * 6, K.y + c.top * 0.8, a);
      if (a <= 0) Q.sp.visible = false; }
  }
  function updateRopes(dt) {
    for (const r of ropes) {
      if (r.bal) { if (!r.cut && r.d.dead) cutRope(r, 0.85, true);   // se rompió lo que cargaba: el globo se va
        updateBalloonRope(r, dt); continue; }
      if (!r.cut) {
        if (r.d.dead) { cutRope(r, 0.5, true); continue; }
        if (dt > 0) { // ¿algo atraviesa la cuerda? el gato en vuelo (aunque vaya lento) o cualquier pieza que vuele rápido
          const cuts = []; if (flying && !flying.exploded) cuts.push([flying.body, (flying.body.circleRadius || CAT_R) * 0.9]);
          for (const o of dyn) if (o !== r.d && !o.dead && o.body.speed > (r.frz ? 1.5 : 4)) cuts.push([o.body, Math.min(o.w, o.h) * (r.frz ? 0.55 : 0.45)]);   // congelada: quebradiza
          for (const [b, rad] of cuts) { const s = segDist(r, b.position.x, b.position.y); if (s.dist < rad && s.u > 0.04 && s.u < 0.97) { cutRope(r, s.u); break; } }
        }
        if (r.frz) r.frz.t += dt;
      } else if (dt > 0) { const c = r.cut; c.t += dt; if (r.frz) r.frz.t += dt; // péndulo amortiguado para el pedazo que queda en el gancho
        c.w += (-Math.sin(c.th) * 765 / Math.max(40, c.top) - c.w * 1.2) * dt; c.th += c.w * dt; }
      drawRope(r);
    }
  }
  function drawRope(r) {
    const g = r.g; g.clear(); const A = r.A;
    if (r.d.skin === 'lamp') return drawCord(r);
    const line = (x0, y0, x1, y1, a = 1) => { g.moveTo(x0, y0).lineTo(x1, y1).stroke({color: 0x3E2A16, width: 11, alpha: a, cap: 'round'});
      g.moveTo(x0, y0).lineTo(x1, y1).stroke({color: 0xB8894E, width: 6, alpha: a, cap: 'round'});
      // trenzado: rayitas diagonales a lo largo
      const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / (L || 1), uy = (y1 - y0) / (L || 1);
      for (let s = 9; s < L - 4; s += 13) { const cx = x0 + ux * s, cy = y0 + uy * s; g.moveTo(cx - uy * 3 - ux * 3, cy + ux * 3 - uy * 3).lineTo(cx + uy * 3 + ux * 3, cy - ux * 3 + uy * 3); }
      g.stroke({color: 0x6E4C26, width: 2, alpha: a});
      if (r.frz) { const f = Math.min(1, r.frz.t / 0.3) * a;   // escarcha: capa azul translúcida, brillo, cuentas de hielo y carambanitos si va ladeada
        g.moveTo(x0, y0).lineTo(x1, y1).stroke({color: 0xCFEFFF, width: 12, alpha: 0.6 * f, cap: 'round'}); g.moveTo(x0 - uy * 2, y0 + ux * 2).lineTo(x1 - uy * 2, y1 + ux * 2).stroke({color: 0xFFFFFF, width: 2.5, alpha: 0.85 * f, cap: 'round'});
        for (let s = 16, j = 0; s < L - 8; s += 30, j++) { const cx = x0 + ux * s, cy = y0 + uy * s, sd = j % 2 ? 1 : -1;
          if (Math.abs(ux) > 0.4) g.poly([cx - 4, cy + 2, cx + 4, cy + 2, cx, cy + 12 + (j % 3) * 5]).fill({color: 0xDDF6FF, alpha: f}).stroke({color: 0x5FA8D8, width: 1.5, alpha: f});
          else g.circle(cx + sd * 5, cy, 3.5).fill({color: 0xFFFFFF, alpha: 0.9 * f}).stroke({color: 0x9FD4F0, width: 1.2, alpha: f}); } } };
    const fray = (x, y, ang, a = 1) => { for (const k of [-0.5, 0, 0.5]) g.moveTo(x, y).lineTo(x + Math.sin(ang + k) * 12, y + Math.cos(ang + k) * 12); g.stroke({color: 0xB8894E, width: 3, alpha: a, cap: 'round'}); };
    const K = r.aimK || 0;
    if (!r.cut && K > 0.01) { const B = ropeEnd(r), dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L;
      const zf = Math.min(2, Math.max(1, 34 / (cam.zoom * CAT_R))), kick = r.revT != null && r.revT < 0.4 ? Math.sin(r.revT / 0.4 * Math.PI) : 0;
      const amp = (3.5 * K + 8 * kick) * zf, pts = [];   // cuerda de guitarra: modo 1 + un poco del 2
      for (let i = 0; i <= 14; i++) { const s = i / 14, o = amp * (Math.sin(Math.PI * s) * Math.sin(time * 41) + 0.45 * Math.sin(2 * Math.PI * s) * Math.sin(time * 67 + 1));
        pts.push(A.x + dx * s + nx * o, A.y + dy * s + ny * o); }
      for (const [c, w] of [[0x3E2A16, 11], [0xB8894E, 6]]) { g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.stroke({color: c, width: w, cap: 'round', join: 'round'}); }
      for (let i = 1; i < 14; i++) { const cx = pts[i * 2], cy = pts[i * 2 + 1], ux = dx / L, uy = dy / L; g.moveTo(cx - uy * 3 - ux * 3, cy + ux * 3 - uy * 3).lineTo(cx + uy * 3 + ux * 3, cy - ux * 3 + uy * 3); }
      g.stroke({color: 0x6E4C26, width: 2});
      // deshilache donde pasaría el tiro: pelitos parados a los dos lados, más largos mientras más se le apunta
      const u = r.fu ?? 0.5, si = Math.min(13, Math.max(1, Math.round(u * 14))), fx0 = pts[si * 2], fy0 = pts[si * 2 + 1], fl = (7 + 12 * K) * zf;
      for (const [k, sd] of [[-0.9, 1], [-0.3, 1], [0.4, 1], [-0.6, -1], [0.1, -1], [0.7, -1]]) { const a = Math.atan2(ny * sd, nx * sd) + k * 0.7 + Math.sin(time * 30 + k * 9) * 0.15, l = fl * (0.6 + 0.4 * Math.abs(Math.sin(k * 7)));
        g.moveTo(fx0 + (dx / L) * k * 6, fy0 + (dy / L) * k * 6).lineTo(fx0 + (dx / L) * k * 6 + Math.cos(a) * l, fy0 + (dy / L) * k * 6 + Math.sin(a) * l); }
      g.stroke({color: 0xD8B07A, width: 2.5 * Math.min(zf, 1.5), cap: 'round'});
      g.circle(fx0, fy0, 4.5 * K * zf).fill({color: 0xF2DDB0, alpha: 0.8 * K});   // la parte que se adelgaza se ve clarita
      g.circle(B.x, B.y, 9).fill(0x8E6638).stroke({color: 0x3E2A16, width: 3}); }
    else if (!r.cut) { const B = ropeEnd(r); line(A.x, A.y, B.x, B.y); g.circle(B.x, B.y, 9).fill(0x8E6638).stroke({color: 0x3E2A16, width: 3}); }
    else { const c = r.cut, ex = A.x + Math.sin(c.th) * c.top, ey = A.y + Math.cos(c.th) * c.top; line(A.x, A.y, ex, ey); fray(ex, ey, c.th);
      const a = Math.max(0, 1 - c.t / 1.4); // el cabo de abajo sigue al bloque y se desvanece
      if (a > 0 && !r.d.dead) { const B = ropeEnd(r), v = r.d.body.velocity, sp = Math.hypot(v.x, v.y), th = sp > 1 ? Math.atan2(-v.x, -v.y) : Math.PI + r.d.body.angle, l = c.bot * 0.6;
        const tx = B.x + Math.sin(th) * l, ty = B.y + Math.cos(th) * l; line(B.x, B.y, tx, ty, a); fray(tx, ty, th, a); } }
    // gancho atornillado: placa de metal con tornillo y gancho (rechina y tiembla si le apuntan a la cuerda)
    const hj = K > 0.01 ? Math.sin(time * 71) * 1.8 * K : 0; if (hj) g.position.x = hj; else if (g.position.x) g.position.x = 0;
    g.roundRect(A.x - 20, A.y - 30, 40, 22, 6).fill(0x9AA0AA).stroke({color: 0x2E3140, width: 4});
    g.circle(A.x, A.y - 19, 4).fill(0x4A4F5C);
    if (r.frz) { const f = Math.min(1, r.frz.t / 0.3); g.roundRect(A.x - 24, A.y - 38, 48, 12, 6).fill({color: 0xFFFFFF, alpha: f}).stroke({color: 0x9FD4F0, width: 2, alpha: f}); for (const dx of [-14, 13]) g.poly([A.x + dx - 4, A.y - 9, A.x + dx + 4, A.y - 9, A.x + dx, A.y + 6]).fill({color: 0xDDF6FF, alpha: f}).stroke({color: 0x5FA8D8, width: 1.5, alpha: f}); }   // nieve en la placa del gancho
    g.moveTo(A.x, A.y - 9).arc(A.x - 6, A.y + 2, 9, -Math.PI / 2 + 0.6, Math.PI * 0.9).stroke({color: 0x2E3140, width: 9, cap: 'round'});
    g.moveTo(A.x, A.y - 9).arc(A.x - 6, A.y + 2, 9, -Math.PI / 2 + 0.6, Math.PI * 0.9).stroke({color: 0xC9CED6, width: 4, cap: 'round'});
  }
  // RAMA de árbol en el plano de juego (Jardín, para colgar cosas): "branch": -1/1 = de qué lado está el tronco.
  // Todo es decorado detrás del plano de juego (no choca): solo sirve de gancho. Con colisión, la rama se comía los tiros bombeados.
  function drawBranch(b, cy) {
    const g = new Graphics(), s = b.branch, tx = b.x + s * (b.w / 2 + 10), x1 = b.x - s * (b.w / 2), top = cy - b.h / 2, bot = cy + b.h / 2;
    const BARK = 0x8A5A30, DARK = 0x3E2A16, LITE = 0xB07A44;
    // tronco: ancho con raíces abajo, se adelgaza hacia la rama, un poco chueco
    g.moveTo(tx - 95, GROUND + 6).quadraticCurveTo(tx - 52, GROUND - 20, tx - 50, GROUND - 120).bezierCurveTo(tx - 40, GROUND - 420, tx - 46, top + 160, tx - 30, top - 150)
     .lineTo(tx + 30, top - 150).bezierCurveTo(tx + 44, top + 200, tx + 38, GROUND - 380, tx + 52, GROUND - 120).quadraticCurveTo(tx + 56, GROUND - 20, tx + 100, GROUND + 6).closePath().fill(BARK).stroke({color: DARK, width: 7, join: 'round'});
    g.moveTo(tx + 14, GROUND - 60).bezierCurveTo(tx + 24, GROUND - 400, tx + 8, top + 260, tx + 14, top - 80).stroke({color: LITE, width: 8, alpha: 0.45, cap: 'round'});
    g.moveTo(tx - 22, GROUND - 30).bezierCurveTo(tx - 26, GROUND - 300, tx - 30, top + 300, tx - 20, top - 60).stroke({color: DARK, width: 5, alpha: 0.25, cap: 'round'});
    for (let k = 0; k < 8; k++) { const y = GROUND - 140 - k * (GROUND - top) / 9, o = (k % 2 ? 10 : -12); g.moveTo(tx - 16 + o, y).quadraticCurveTo(tx - 4 + o, y - 20, tx + 10 + o, y - 6).stroke({color: DARK, width: 3, alpha: 0.4, cap: 'round'}); }
    g.ellipse(tx - 2, top + 260, 9, 13).fill(DARK).stroke({color: LITE, width: 3, alpha: 0.5});   // hueco de nudo
    // rama: de grueso (pegada al tronco) a delgada en la punta, con una ramita hacia arriba
    const r0 = b.h * 0.8, r1 = b.h * 0.42;
    g.moveTo(tx, top - 6).lineTo(x1, cy - r1).quadraticCurveTo(x1 - s * 16, cy, x1, cy + r1).lineTo(tx, bot + 14 + r0 * 0.2).closePath().fill(BARK).stroke({color: DARK, width: 6, join: 'round'});
    g.moveTo(tx - s * 10, top + 3).lineTo(x1 + s * 10, cy - r1 + 4).stroke({color: LITE, width: 4, alpha: 0.6, cap: 'round'});
    const mx = b.x - s * b.w * 0.15; g.moveTo(mx, top + 4).quadraticCurveTo(mx - s * 30, top - 50, mx - s * 70, top - 80).stroke({color: DARK, width: 13, cap: 'round'}).moveTo(mx, top + 4).quadraticCurveTo(mx - s * 30, top - 50, mx - s * 70, top - 80).stroke({color: BARK, width: 7, cap: 'round'});
    // copa: racimos de hojas con contorno, sombra abajo y brillo arriba-izquierda (luz del mundo)
    const blob = (x, y, r) => { g.circle(x, y, r).fill(0x3F8A2E).stroke({color: 0x1F4A18, width: 6}); };
    const crown = [[tx - s * 40, top - 280, 175], [tx - s * 230, top - 200, 125], [tx + s * 150, top - 230, 140], [tx + s * 300, top - 120, 95],
      [tx - s * 330, top - 90, 80], [tx - s * 120, top - 120, 120], [mx - s * 60, top - 95, 70], [x1 - s * 10, cy - 40, 46], [tx + s * 90, top - 70, 70]];
    for (const [x, y, r] of crown) blob(x, y, r);
    for (const [x, y, r] of crown) g.circle(x, y, r - 3).fill(0x4FA23A);
    for (const [x, y, r] of crown) g.circle(x - r * 0.18, y - r * 0.2, r * 0.68).fill(0x67BC48);
    for (const [x, y, r] of crown) g.circle(x - r * 0.35, y - r * 0.4, r * 0.28).fill({color: 0x9BDB6A, alpha: 0.8});
    lvlBehind.addChildAt(g, 0); return g;
  }
  // LÁMPARA colgante (Guarida): el foco ilumina la pared (halo + cono de luz, aditivos, detrás de los bloques);
  // parpadea cuando se columpia o la golpean, se apaga con el foco roto y al romperse suelta vidrio y chispas.
  const lampGlowT = canvasTex(128, 128, k => { k.fillStyle = ART.rad(k, 64, 64, 0, 64, [[0, 'rgba(255,240,200,1)'], [0.15, 'rgba(255,210,130,0.8)'], [0.5, 'rgba(255,170,80,0.18)'], [1, 'rgba(255,150,60,0)']]); k.fillRect(0, 0, 128, 128); });
  const lampConeT = canvasTex(200, 300, k => { k.filter = 'blur(6px)'; k.beginPath(); k.moveTo(80, 0); k.lineTo(120, 0); k.lineTo(195, 295); k.lineTo(5, 295); k.closePath();
    k.fillStyle = ART.lin(k, 0, 0, 0, 300, [[0, 'rgba(255,215,140,0.55)'], [0.5, 'rgba(255,200,120,0.2)'], [1, 'rgba(255,190,110,0)']]); k.fill(); });
  function lampOn(d) {
    const glow = new Sprite(lampGlowT), cone = new Sprite(lampConeT); glow.anchor.set(0.5); cone.anchor.set(0.5, 0.02); glow.blendMode = cone.blendMode = 'add';
    lvlBehind.addChild(cone, glow); d.lamp = {glow, cone, lit: 1, fl: 0, off: false};
  }
  function lampLook(d, dt) {
    const L = d.lamp, b = d.body, a = b.angle, oy = d.h * 0.24, x = b.position.x - Math.sin(a) * oy, y = b.position.y + Math.cos(a) * oy;
    if (!L.off && d.dmg >= 3) { L.off = true; L.fl = 0.5; SFX.buzz(0.8); fx.burst('star', x, y, 8, 380, {up: 140, size: 0.35, life: 0.45}); } // foco roto: chispazo y se apaga
    // parpadeo: al columpiarse fuerte o tras un golpe; el foco estrellado (dmg 2) chisporrotea solo de vez en cuando
    const shake = b.speed > 4 || Math.abs(b.angularVelocity) > 0.06;
    if (L.fl > 0) L.fl -= dt; else if (!L.off && (shake ? Math.random() < dt * 6 : d.dmg >= 2 && Math.random() < dt * 0.5)) { L.fl = 0.08 + Math.random() * 0.18; if (Math.random() < 0.5) SFX.buzz(0.4); }
    const tgt = L.off ? (L.fl > 0 && Math.random() < 0.5 ? 0.6 : 0) : L.fl > 0 ? (Math.random() < 0.5 ? 0.2 : 0.9) : 0.92 + Math.sin(time * 9) * 0.04;
    L.lit += (tgt - L.lit) * Math.min(1, dt * 30);
    L.glow.position.set(x, y); L.glow.scale.set(d.w * 5 / 128); L.glow.alpha = L.lit;
    L.cone.position.set(x, y); L.cone.rotation = a; L.cone.scale.set(d.w * 2.6 / 200, 900 / 300); L.cone.alpha = 0.7 * L.lit;
  }
  function lampBreak(d) {
    const L = d.lamp, p = d.body.position; d.lamp = null; L.glow.destroy(); L.cone.destroy();
    fx.burst('jar', p.x, p.y + d.h * 0.2, 10, 380, {w: d.w * 0.4, h: d.h * 0.3, size: 0.6}); fx.burst('star', p.x, p.y + d.h * 0.2, 10, 420, {up: 160, size: 0.4, life: 0.5});
    SFX.breakSfx('jar'); SFX.buzz(0.9);
    // el chispazo del foco roto enciende los cuetes que tenga pegaditos (cadena como la TNT de AB2)
    for (const o of dyn) if (o.mat === 'tnt' && !o.dead && Math.hypot(o.body.position.x - p.x, o.body.position.y - p.y) < d.w * 0.9 + 80) {
      fx.burst('star', o.body.position.x, o.body.position.y - o.h * 0.4, 6, 260, {up: 120, size: 0.3, life: 0.35}); SFX.crackle();
      setTimeout(() => { if (!o.dead && dyn.includes(o)) damage(o, 99, 10); }, 280); }
  }
  // cable de la lámpara: negro y delgado, con florón en el techo; cortado, la punta suelta chispas un ratito
  function drawCord(r) {
    const g = r.g, A = r.A, cord = (x0, y0, x1, y1, a = 1) => { g.moveTo(x0, y0).lineTo(x1, y1).stroke({color: 0x0C0A08, width: 7, alpha: a, cap: 'round'}); g.moveTo(x0 - 1.5, y0).lineTo(x1 - 1.5, y1).stroke({color: 0x4A4440, width: 2, alpha: 0.6 * a}); };
    const K = r.aimK || 0;
    if (!r.cut) { const B = ropeEnd(r);
      if (K > 0.01) { const dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, kick = r.revT != null && r.revT < 0.4 ? Math.sin(r.revT / 0.4 * Math.PI) : 0, amp = (4 * K + 8 * kick) * Math.min(2, Math.max(1, 34 / (cam.zoom * CAT_R)));
        let px = A.x, py = A.y; for (let i = 1; i <= 10; i++) { const s = i / 10, o = amp * Math.sin(Math.PI * s) * Math.sin(time * 47), x = A.x + dx * s + nx * o, y = A.y + dy * s + ny * o; cord(px, py, x, y); px = x; py = y; } }
      else cord(A.x, A.y, B.x, B.y); }
    else { const c = r.cut, ex = A.x + Math.sin(c.th) * c.top, ey = A.y + Math.cos(c.th) * c.top; cord(A.x, A.y, ex, ey);
      g.moveTo(ex, ey).lineTo(ex + Math.sin(c.th - 0.4) * 9, ey + Math.cos(c.th - 0.4) * 9).moveTo(ex, ey).lineTo(ex + Math.sin(c.th + 0.4) * 9, ey + Math.cos(c.th + 0.4) * 9).stroke({color: 0xC07A3A, width: 2.5}); // cobre pelado
      if (c.t < 2.5 && Math.random() < 0.12) { fx.burst('star', ex, ey, 1, 160, {up: 60, size: 0.22, life: 0.35}); if (Math.random() < 0.3) SFX.buzz(0.25); } }
    g.ellipse(A.x, A.y - 12, 26, 9).fill(0x2A2A30).stroke({color: 0x0C0C10, width: 4}); g.roundRect(A.x - 8, A.y - 12, 16, 14, 3).fill(0x55555E).stroke({color: 0x0C0C10, width: 3});
  }
  function clearRopes() { for (const r of ropes) { if (!r.cut) Composite.remove(engine.world, r.c); if (!r.g.destroyed) r.g.destroy(); if (r.bal && !r.bal.sp.destroyed) r.bal.sp.destroy({children: true}); } ropes.length = 0; }
  // SALAS (AB2): un nivel puede tener varias fortalezas seguidas (level.rooms = [{blocks, mice}, …] después de la principal).
  // Al limpiar una sala, la siguiente entra con las cartas que quedan; el puntaje y el Destructómetro siguen.
  let roomIdx = 0; const roomSp = []; wind = createWind(azD); blimp = createBlimp(azD); ropa = createLaundry(azD);
  // PLATAFORMAS QUE SE MUEVEN (AB2): repisa fija con b.move = {dx, dy, T} (recorrido desde su lugar y periodo en s; ph = desfase 0–1).
  // Va y viene con vaivén suave (seno); se mueve dentro de cada paso de física con velocidad, así lo que lleva encima viaja con ella.
  // Atrás se dibuja su riel con topes para que se lea el recorrido.
  const movers = [], bumpers = [];
  function makeMover(body, sp, b, cy) {
    const m = {body, sp, x0: b.x, y0: cy, dx: b.move.dx || 0, dy: -(b.move.dy || 0), T: b.move.T || 4, t: (b.move.ph || 0) * (b.move.T || 4)};
    body.mover = m; movers.push(m);
    if (b.move.rot) return makeSeesaw(m, b, cy);
    if (Math.abs(m.dy) > Math.abs(m.dx) && (b.move.hoist ?? bgTheme === 'lair')) return makeHoist(m, b, cy);
    const oy = b.h * 0.3 + 14, g = new Graphics(), x1 = b.x + m.dx, y1 = cy + oy + m.dy, L = Math.hypot(m.dx, m.dy) || 1, ux = m.dx / L, uy = m.dy / L;
    // elevador: el poste baja hasta el suelo con su base, para que se lea plantado
    if (Math.abs(m.dy) > Math.abs(m.dx)) { const yb = Math.max(cy + oy, y1);
      for (const [c, w] of [[0x1A1410, 10], [0x6B625A, 4]]) g.moveTo(b.x, GROUND).lineTo(b.x, yb).stroke({color: c, width: w, alpha: 0.85});
      g.roundRect(b.x - 22, GROUND - 12, 44, 14, 5).fill(0x3A342E).stroke({color: 0x1A1410, width: 4}); }
    for (const [c, w] of [[0x1A1410, 10], [0x6B625A, 4]]) g.moveTo(b.x - ux * 14, cy + oy - uy * 14).lineTo(x1 + ux * 14, y1 + uy * 14).stroke({color: c, width: w, cap: 'round', alpha: 0.85});
    for (let k = 1; k < L / 46; k++) g.circle(b.x + ux * k * 46, cy + oy + uy * k * 46, 2.2).fill({color: 0x1A1410, alpha: 0.6});
    for (const [x, y] of [[b.x, cy + oy], [x1, y1]]) g.circle(x, y, 11).fill(0x3A342E).stroke({color: 0x1A1410, width: 4}).circle(x - 3, y - 3, 3).fill({color: 0xFFFFFF, alpha: 0.35});
    actors.addChildAt(g, 0); roomSp.push(g);
    // carrito de dos ruedas abajo de la plataforma, montado en el riel (las ruedas giran al avanzar)
    // (elevador vertical: en vez del carrito, una abrazadera con dos ruedas que muerden el poste y giran en sentidos opuestos)
    const cart = new Container(), S = 1.5, wh = [], vert = Math.abs(m.dy) > Math.abs(m.dx);
    const wheel = () => new Graphics().circle(0, 0, 10 * S).fill(0x2A2622).stroke({color: 0x1A1410, width: 3 * S}).rect(-1.5 * S, -8 * S, 3 * S, 16 * S).fill(0x8A8078).circle(0, 0, 3 * S).fill(0xC9BFB4);
    if (vert) {
      cart.addChild(new Graphics().roundRect(-30 * S, b.h * 0.3 * S, 60 * S, 10 * S, 4 * S).fill(0x4A423A).stroke({color: 0x1A1410, width: 3 * S})
        .roundRect(-9 * S, (b.h * 0.3 + 6) * S, 18 * S, 22 * S, 4 * S).fill(0x5A5148).stroke({color: 0x1A1410, width: 3 * S}));
      for (const sx of [-1, 1]) { const w = wheel(); w.position.set(sx * 17 * S, (b.h * 0.3 + 16) * S); w.dir = sx; cart.addChild(w); wh.push(w); }
    } else {
      cart.addChild(new Graphics().roundRect(-b.w * 0.32 * S, b.h * 0.3 * S, b.w * 0.64 * S, 12 * S, 5 * S).fill(0x4A423A).stroke({color: 0x1A1410, width: 3 * S}));
      for (const sx of [-0.24, 0.24]) { const w = wheel(); w.position.set(sx * b.w * S, (b.h * 0.3 + 14) * S); cart.addChild(w); wh.push(w); }
    }
    sp.addChildAt(cart, 0); m.wheels = wh;
  }
  // MONTACARGAS (La Guarida): el elevador cuelga de una cadena que pasa por una polea en una viga del techo, con contrapeso
  // del otro lado que sube cuando la plataforma baja; la plataforma lleva eslinga de cadenas a un aro. Rechina y golpea en los topes.
  const chainLine = (g, x0, y0, x1, y1, off = 0) => { const L = Math.hypot(x1 - x0, y1 - y0); if (L < 1) return; const ux = (x1 - x0) / L, uy = (y1 - y0) / L, P = 13;
    g.moveTo(x0, y0).lineTo(x1, y1).stroke({color: 0x0C0A08, width: 3, alpha: 0.6});
    for (let k = Math.floor(-off / P) - 1; k * P + off < L; k++) { const a = Math.max(0, k * P + off), e = Math.min(L, k * P + off + P - 2); if (e - a < 2) continue;
      const odd = k & 1, ax = x0 + ux * a, ay = y0 + uy * a, ex = x0 + ux * e, ey = y0 + uy * e;
      if (odd) g.moveTo(ax, ay).lineTo(ex, ey).stroke({color: 0x0C0A08, width: 4, cap: 'round'});
      else g.moveTo(ax, ay).lineTo(ex, ey).stroke({color: 0x0C0A08, width: 9, cap: 'round'}).moveTo(ax, ay).lineTo(ex, ey).stroke({color: 0x7A726A, width: 3.5, cap: 'round'}); } };
  function makeHoist(m, b, cy) {
    const R = 26, HR = b.move.ring || 150, yTop = cy + Math.min(0, m.dy) - b.h / 2, PY = yTop - HR - (b.move.hook || 420), bx = b.x;
    const g = new Graphics(), ix = bx + R;
    // tirantes al techo + viga de fierro con remaches + horquilla de la polea
    for (const sx of [-34, 2 * R + 34]) g.moveTo(bx + sx, PY - 1600).lineTo(bx + sx, PY - R - 30).stroke({color: 0x0C0A08, width: 8}).moveTo(bx + sx - 1.5, PY - 1600).lineTo(bx + sx - 1.5, PY - R - 30).stroke({color: 0x5A524A, width: 2});
    g.rect(bx - 70, PY - R - 44, 2 * R + 140, 20).fill(0x3A342E).stroke({color: 0x0C0A08, width: 4}).rect(bx - 66, PY - R - 41, 2 * R + 132, 4).fill({color: 0xFFFFFF, alpha: 0.12});
    for (let x = bx - 58; x < bx + 2 * R + 66; x += 24) g.circle(x, PY - R - 34, 2.6).fill(0x8A8078);
    g.poly([ix - 12, PY - R - 24, ix + 12, PY - R - 24, ix + 7, PY, ix - 7, PY]).fill(0x4A423A).stroke({color: 0x0C0A08, width: 3});
    const pul = new Graphics().circle(0, 0, R).fill(0x3A342E).stroke({color: 0x0C0A08, width: 5}).circle(0, 0, R - 7).stroke({color: 0x1A1410, width: 2});
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; pul.moveTo(0, 0).lineTo(Math.cos(a) * (R - 7), Math.sin(a) * (R - 7)).stroke({color: 0x6B625A, width: 4}); }
    pul.circle(0, 0, 6).fill(0xC9BFB4).stroke({color: 0x0C0A08, width: 2}).circle(-R * 0.45, -R * 0.45, 3).fill({color: 0xFFFFFF, alpha: 0.3});
    pul.position.set(ix, PY);
    // contrapeso: pesas de fierro apiladas con gancho
    const cw = new Graphics().roundRect(-20, 14, 40, 74, 6).fill(0x2E2A26).stroke({color: 0x0C0A08, width: 4});
    for (const y of [36, 60]) cw.moveTo(-18, y).lineTo(18, y).stroke({color: 0x0C0A08, width: 2.5});
    cw.rect(-16, 18, 6, 66).fill({color: 0xFFFFFF, alpha: 0.1}).circle(0, 6, 7).stroke({color: 0x0C0A08, width: 4}).moveTo(0, 13).lineTo(0, 16).stroke({color: 0x0C0A08, width: 4});
    const ch = new Graphics();
    actors.addChildAt(g, 0); actors.addChildAt(ch, 1); actors.addChildAt(cw, 2); actors.addChildAt(pul, 3); roomSp.push(g, ch, cw, pul);
    // eslinga: dos cadenas de las esquinas de la plataforma a un aro (coords de textura ×1.5); armellas en las esquinas
    const S = 1.5, sl = new Graphics(), rx = b.w * 0.42, top = -b.h / 2;
    for (const sx of [-1, 1]) chainLine(sl, sx * rx * S, top * S, 0, (top - HR) * S, 0);
    for (const sx of [-1, 1]) sl.circle(sx * rx * S, top * S, 7).stroke({color: 0x0C0A08, width: 4}).fill(0x6B625A);
    sl.circle(0, (top - HR) * S, 13).stroke({color: 0x0C0A08, width: 7}).circle(0, (top - HR) * S, 13).stroke({color: 0x8A8078, width: 2.5});
    m.sp.addChild(steelDeck(b)); m.sp.addChildAt(sl, 0);
    m.wheels = []; m.hoist = {R, HR, PY, ch, cw, pul, bx, ix, ringMax: cy + Math.max(0, m.dy) - b.h / 2 - HR};
    drawHoist(m);
  }
  // charola de fierro con franja de peligro amarilla y negra (se lee "máquina", no repisa); coords de textura ×1.5
  // taza de té (canastilla de la noria de la Cocina): el borde coincide con la cara de arriba del cuerpo; plato abajo y asa al lado
  function teacup(b, k) {
    const S = 1.5, W = b.w * S, Hh = b.h * S, top = -Hh / 2, D = Math.max(Hh * 1.9, 64 * S * 0.6), INK = 0x2A1A10;
    const C = [0xF4A6B8, 0x9EDDC8, 0x9CC8F0, 0xF6D776][k % 4], g = new Graphics();
    // asa (atrás del cuerpo de la taza)
    g.circle(W * 0.5, top + D * 0.42, D * 0.26).stroke({color: INK, width: 14}).circle(W * 0.5, top + D * 0.42, D * 0.26).stroke({color: C, width: 7});
    // plato
    g.ellipse(0, top + D + 6, W * 0.46, 11).fill(0xF6F1E6).stroke({color: INK, width: 4}).ellipse(0, top + D + 3, W * 0.3, 5).fill({color: 0xD8D0C0, alpha: 0.8});
    // cuerpo: tazón que se angosta hacia abajo
    g.moveTo(-W / 2, top).bezierCurveTo(-W / 2, top + D * 0.75, -W * 0.36, top + D, -W * 0.22, top + D).lineTo(W * 0.22, top + D)
      .bezierCurveTo(W * 0.36, top + D, W / 2, top + D * 0.75, W / 2, top).closePath().fill(C).stroke({color: INK, width: 5});
    // lunares blancos, sombra del lado derecho y brillo del izquierdo
    for (const [x, y, r] of [[-0.3, 0.3, 7], [0, 0.42, 8], [0.28, 0.28, 6], [-0.14, 0.7, 6], [0.16, 0.72, 5]]) g.circle(x * W, top + y * D, r).fill({color: 0xFFFFFF, alpha: 0.85});
    g.moveTo(W * 0.3, top + 6).bezierCurveTo(W * 0.44, top + D * 0.5, W * 0.3, top + D * 0.85, W * 0.16, top + D - 4).stroke({color: 0x000000, width: 7, alpha: 0.12});
    g.moveTo(-W * 0.4, top + 10).bezierCurveTo(-W * 0.4, top + D * 0.45, -W * 0.32, top + D * 0.7, -W * 0.24, top + D * 0.8).stroke({color: 0xFFFFFF, width: 5, alpha: 0.5, cap: 'round'});
    // borde: aro con filo dorado
    g.ellipse(0, top, W / 2, 9).fill(0xFFFDF6).stroke({color: INK, width: 4}).ellipse(0, top + 1, W / 2 - 6, 5).stroke({color: 0xE0B040, width: 2.5});
    return g;
  }
  function steelDeck(b) {
    const S = 1.5, W = b.w * S, Hh = b.h * S, dk = new Graphics().roundRect(-W / 2, -Hh / 2, W, Hh, 6).fill(0x4A4744);
    for (let x = -W / 2 + 4; x < W / 2 - 4; x += 22) dk.poly([x, Hh * 0.05, x + 11, Hh * 0.05, x + 1, Hh / 2 - 3, x - 10, Hh / 2 - 3].map((v, i) => i & 1 ? v : Math.max(-W / 2 + 3, Math.min(W / 2 - 3, v)))).fill(0xF2B92B);
    dk.rect(-W / 2 + 3, -Hh / 2 + 3, W - 6, 6).fill({color: 0xFFFFFF, alpha: 0.18});
    for (const sx of [-0.4, -0.13, 0.13, 0.4]) dk.circle(sx * W, -Hh * 0.2, 3).fill(0x8A8078);
    return dk.roundRect(-W / 2, -Hh / 2, W, Hh, 6).stroke({color: 0x0C0A08, width: 5});
  }
  function drawHoist(m) {
    const H = m.hoist, q = m.body.position;
    const ry = q.y - (m.body.bounds.max.y - m.body.bounds.min.y) / 2 - H.HR, cwy = H.PY + 70 + (H.ringMax - ry), g = H.ch.clear();
    chainLine(g, H.bx, H.PY, H.bx, ry - 11, (ry - H.PY) % 26);
    chainLine(g, H.bx + 2 * H.R, H.PY, H.bx + 2 * H.R, cwy - 1, (cwy - H.PY) % 26);
    H.cw.position.set(H.bx + 2 * H.R, cwy - 1); H.pul.rotation = -(ry - H.ringMax) / H.R;
  }
  // BALANCÍN MOTORIZADO: "move": {"rot": grados, "T": s, "ph"} → la repisa se ladea ±rot alrededor de su centro (seno).
  // Va montada en un poste plantado con un engrane de motor detrás del eje; lo de encima gira con ella alrededor del eje.
  function makeSeesaw(m, b, cy) {
    m.rot = b.move.rot * Math.PI / 180; m.w = b.w; m.h = b.h; m.wheels = [];
    const g = new Graphics(), R = Math.max(30, b.h * 1.1), gear = new Graphics(), wood = bgTheme !== 'lair';
    if (wood) {
      // Cocina/Jardín: tabla de madera sobre un poste de madera clavado en un montoncito de tierra, con rueda de manivela
      if (bgTheme === 'kitchen') {
        // en la Cocina no hay tierra: el poste se atornilla a un pie de madera con dos escuadras
        for (const sx of [-1, 1]) g.poly([b.x + sx * 10, GROUND - 70, b.x + sx * 10, GROUND - 14, b.x + sx * 46, GROUND - 14]).fill(0x7A4E2A).stroke({color: 0x2A1A10, width: 4});
        g.roundRect(b.x - 58, GROUND - 18, 116, 18, 5).fill(0x9A6A3A).stroke({color: 0x2A1A10, width: 4}).rect(b.x - 52, GROUND - 15, 104, 4).fill({color: 0xFFFFFF, alpha: 0.18});
        for (const sx of [-40, 40]) g.circle(b.x + sx, GROUND - 9, 3.5).fill(0x6A6460).stroke({color: 0x2A1A10, width: 1.5});
      } else g.ellipse(b.x, GROUND - 2, 46, 14).fill(0x5A3A22).stroke({color: 0x2A1A10, width: 4}).ellipse(b.x - 10, GROUND - 7, 18, 5).fill({color: 0xFFFFFF, alpha: 0.12});
      g.roundRect(b.x - 11, cy, 22, GROUND - cy - 6, 4).fill(0x8A5A32).stroke({color: 0x2A1A10, width: 4});
      for (let y = cy + 40; y < GROUND - 30; y += 70) g.moveTo(b.x - 4, y).lineTo(b.x - 2, y + 30).stroke({color: 0x5A3A22, width: 2});
      g.rect(b.x - 7, cy + 6, 4, GROUND - cy - 18).fill({color: 0xFFFFFF, alpha: 0.12});
      gear.circle(0, 0, R).stroke({color: 0x2A1A10, width: 10}).circle(0, 0, R).stroke({color: 0xA8743F, width: 5});
      for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; gear.moveTo(0, 0).lineTo(Math.cos(a) * R, Math.sin(a) * R).stroke({color: 0x2A1A10, width: 7}).moveTo(0, 0).lineTo(Math.cos(a) * R, Math.sin(a) * R).stroke({color: 0xA8743F, width: 3}); }
      gear.moveTo(R * 0.7, 0).lineTo(R * 0.7, -R * 0.15).stroke({color: 0x2A1A10, width: 4}).roundRect(R * 0.7 - 6, -R * 0.15 - 18, 12, 20, 5).fill(0xC0392B).stroke({color: 0x2A1A10, width: 3});
      m.sp.texture = blockTex('wood', b.w, b.h, 7, 0);
    } else {
      for (const [c, w] of [[0x1A1410, 16], [0x6B625A, 7]]) g.moveTo(b.x, GROUND).lineTo(b.x, cy).stroke({color: c, width: w, alpha: 0.9});
      g.roundRect(b.x - 30, GROUND - 14, 60, 16, 5).fill(0x3A342E).stroke({color: 0x1A1410, width: 4});
      g.roundRect(b.x - 34, cy + 34, 68, 46, 8).fill(0x4A423A).stroke({color: 0x1A1410, width: 4}).circle(b.x + 18, cy + 57, 5).fill(0xE04A2A).stroke({color: 0x1A1410, width: 2});
      for (let y = cy + 44; y < cy + 74; y += 9) g.moveTo(b.x - 26, y).lineTo(b.x + 6, y).stroke({color: 0x1A1410, width: 2.5});
      const n = 12;
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, c = Math.cos(a), s2 = Math.sin(a);
        gear.poly([c * R - s2 * 6, s2 * R + c * 6, c * (R + 10) - s2 * 4, s2 * (R + 10) + c * 4, c * (R + 10) + s2 * 4, s2 * (R + 10) - c * 4, c * R + s2 * 6, s2 * R - c * 6]).fill(0x5A5148).stroke({color: 0x1A1410, width: 3}); }
      gear.circle(0, 0, R).fill(0x5A5148).stroke({color: 0x1A1410, width: 4}).circle(0, 0, R * 0.55).stroke({color: 0x1A1410, width: 3});
      for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; gear.circle(Math.cos(a) * R * 0.78, Math.sin(a) * R * 0.78, 4).fill(0x1A1410); }
      m.sp.addChild(steelDeck(b));
    }
    gear.position.set(b.x, cy);
    actors.addChildAt(g, 0); actors.addChildAt(gear, 1); roomSp.push(g, gear); m.gear = gear; m.wood = wood;
    // perno del eje encima de la repisa
    m.sp.addChild(new Graphics().circle(0, 0, 15).fill(wood ? 0x6B4A2A : 0x8A8078).stroke({color: 0x0C0A08, width: 5}).moveTo(-8, 0).lineTo(8, 0).stroke({color: 0x0C0A08, width: 3}).circle(-4, -5, 3).fill({color: 0xFFFFFF, alpha: 0.4}));
  }
  // ASPAS QUE GIRAN (AB2: molinos/ventiladores): repisa fija con "move": {"spin": grados/s, "arms": 2|3|4} → aspas de b.w × b.h
  // que dan vueltas sin parar sobre un eje (b.a = ángulo inicial). Cuerpo compuesto estático con velocidad angular, así lo que
  // golpean sale barrido (gato incluido). Cocina/Jardín: molino de madera con velas de tela; La Guarida: hélice de fierro con motor.
  function makeSpinner(b, cy, i) {
    if (b.move.fan ?? bgTheme === 'kitchen') return makeFan(b, cy);
    const n = b.move.arms || 4, a0 = b.a || 0, parts = [];
    for (let k = 0; k < n; k++) { const a = Math.PI * k / n; parts.push(Bodies.rectangle(b.x, cy, b.w, b.h, {angle: a, chamfer: {radius: b.h * 0.3}})); }
    const body = Body.create({parts, isStatic: true, friction: 0.6, label: 'shelf'}); Body.setAngle(body, a0);
    Composite.add(engine.world, body); shelves.push(body);
    const sp = new Container(), wood = bgTheme !== 'lair', S = 1 / 1.5;
    sp.position.set(b.x, cy); sp.rotation = a0; actors.addChild(sp);
    const m = {body, sp, x0: b.x, y0: cy, spin: b.move.spin * Math.PI / 180, a0, t: 0, wheels: [], arms: n};
    body.mover = m; for (const q of body.parts) q.mover = m; movers.push(m);
    // eje: poste plantado (madera en montoncito de tierra / fierro con base) que llega hasta el centro
    const g = new Graphics();
    if (wood) {
      g.ellipse(b.x, GROUND - 2, 50, 15).fill(0x5A3A22).stroke({color: 0x2A1A10, width: 4}).ellipse(b.x - 10, GROUND - 7, 18, 5).fill({color: 0xFFFFFF, alpha: 0.12});
      g.poly([b.x - 9, cy, b.x + 9, cy, b.x + 20, GROUND - 6, b.x - 20, GROUND - 6]).fill(0x8A5A32).stroke({color: 0x2A1A10, width: 4});
      for (let y = cy + 50; y < GROUND - 40; y += 80) g.moveTo(b.x - 3, y).lineTo(b.x - 1, y + 34).stroke({color: 0x5A3A22, width: 2});
      g.poly([b.x - 6, cy + 6, b.x - 2, cy + 6, b.x - 10, GROUND - 12, b.x - 15, GROUND - 12]).fill({color: 0xFFFFFF, alpha: 0.12});
    } else {
      for (const [c, w] of [[0x1A1410, 18], [0x6B625A, 8]]) g.moveTo(b.x, GROUND).lineTo(b.x, cy).stroke({color: c, width: w, alpha: 0.9});
      g.roundRect(b.x - 32, GROUND - 14, 64, 16, 5).fill(0x3A342E).stroke({color: 0x1A1410, width: 4});
      g.roundRect(b.x - 30, cy + 26, 60, 44, 8).fill(0x4A423A).stroke({color: 0x1A1410, width: 4}).circle(b.x + 16, cy + 48, 5).fill(0xE04A2A).stroke({color: 0x1A1410, width: 2});
      for (let y = cy + 36; y < cy + 64; y += 9) g.moveTo(b.x - 22, y).lineTo(b.x + 4, y).stroke({color: 0x1A1410, width: 2.5});
    }
    actors.addChildAt(g, 0); roomSp.push(g, sp);
    // aspas (coordenadas de mundo dentro del contenedor; las texturas vienen ×1.5)
    for (let k = 0; k < n; k++) { const a = Math.PI * k / n;
      if (wood) {
        // cada aspa = travesaño de madera + una vela de tela a cada lado del eje, en el borde que "empuja"
        const arm = new Container(); arm.rotation = a; sp.addChild(arm);
        for (const sx of [-1, 1]) { const x0 = sx * b.w * 0.14, x1 = sx * b.w * 0.49, hh = b.h * 1.9;
          const sail = new Graphics().poly([x0, 0, x1, 0, x1, sx * hh, x0, sx * hh * 0.75]).fill(k & 1 ? 0xF4E6C8 : 0xE8D4A8).stroke({color: 0x2A1A10, width: 3});
          for (let f = 1; f < 4; f++) { const fx0 = x0 + (x1 - x0) * f / 4; sail.moveTo(fx0, 0).lineTo(fx0, sx * hh * (0.75 + 0.25 * f / 4)).stroke({color: 0xB89A6A, width: 2}); }
          sail.moveTo(x0, sx * hh * 0.37).lineTo(x1, sx * hh * 0.5).stroke({color: 0xB89A6A, width: 2});
          arm.addChild(sail); }
        const plank = new Sprite(blockTex('wood', b.w, b.h, i + 2 + k, 0)); plank.anchor.set(0.5); plank.scale.set(S); arm.addChild(plank);
      } else {
        const arm = new Container(); arm.rotation = a; arm.scale.set(S); arm.addChild(steelDeck(b)); sp.addChild(arm);
      } }
    // cubo del eje encima de todo
    const hub = new Graphics().circle(0, 0, b.h * 0.95).fill(wood ? 0x6B4A2A : 0x5A5148).stroke({color: 0x0C0A08, width: 5});
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; hub.circle(Math.cos(a) * b.h * 0.6, Math.sin(a) * b.h * 0.6, 3).fill(0x1A1410); }
    hub.circle(0, 0, b.h * 0.32).fill(wood ? 0xC0392B : 0x8A8078).stroke({color: 0x0C0A08, width: 3}).circle(-b.h * 0.3, -b.h * 0.35, 4).fill({color: 0xFFFFFF, alpha: 0.35});
    sp.addChild(hub);
    spinFx(m, b.w / 2, wood ? 'mill' : 'prop', wood ? null : [b.x + 16, cy + 48]);
  }
  // desenfoque de giro (se ve cuando las aspas "suben de vueltas" al apuntarles) + foquito que parpadea; ver spinAim
  function spinFx(m, R, kind, lampAt) {
    m.R = R; m.kind = kind;
    const c = kind === 'fan' ? 0x8ED6C6 : kind === 'mill' ? 0xF4E6C8 : 0xA8A098, g = new Graphics();
    g.circle(0, 0, R * 0.97).fill({color: c, alpha: 0.16});
    for (let j = 0; j < 3; j++) { const r = R * (0.45 + 0.17 * j);
      for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3 + j * 0.7; g.moveTo(Math.cos(a) * r, Math.sin(a) * r).arc(0, 0, r, a, a + 1.25).stroke({color: k ? c : 0xFFFFFF, width: 7 - j, alpha: 0.75, cap: 'round'}); } }
    g.visible = false; m.sp.addChildAt(g, m.sp.children.length - 1); m.blur = g;
    if (!lampAt) return;
    const L = new Graphics(), col = kind === 'fan' ? 0xFFD54A : 0xFF4A2A;
    L.circle(0, 0, 22).fill({color: col, alpha: 0.25}).circle(0, 0, 13).fill({color: col, alpha: 0.4}).circle(0, 0, 7).fill(col).circle(-2, -2, 2.5).fill({color: 0xFFFFFF, alpha: 0.9});
    L.position.set(lampAt[0], lampAt[1]); L.alpha = 0; actors.addChild(L); roomSp.push(L); m.lamp = L;
  }
  // VENTILADOR DE PEDESTAL (Cocina): mismas aspas que giran, pero con skin de ventilador retro visto de frente: "blades" aspas
  // de plástico (default 3, b.w = diámetro, b.h = grueso físico), rejilla trasera de alambre, poste cromado y base con botones.
  // Cuerpo compuesto: una tabla por aspa (del cubo a la punta) + el cubo redondo. Barre lo que toca, como el molino.
  function makeFan(b, cy) {
    const n = b.move.blades || 3, a0 = b.a || 0, R = b.w / 2, r0 = b.h * 0.5, parts = [Bodies.circle(b.x, cy, b.h * 0.95)];
    for (let k = 0; k < n; k++) { const a = Math.PI * 2 * k / n, L = R - r0, o = r0 + L / 2;
      parts.push(Bodies.rectangle(b.x + Math.cos(a) * o, cy + Math.sin(a) * o, L, b.h, {angle: a, chamfer: {radius: b.h * 0.3}})); }
    const body = Body.create({parts, isStatic: true, friction: 0.4, label: 'shelf'}); Body.setPosition(body, {x: b.x, y: cy}); Body.setAngle(body, a0);
    Composite.add(engine.world, body); shelves.push(body);
    const sp = new Container(); sp.position.set(b.x, cy); sp.rotation = a0;
    const m = {body, sp, x0: b.x, y0: cy, spin: b.move.spin * Math.PI / 180, a0, t: 0, wheels: [], arms: n, fan: true};
    body.mover = m; for (const q of body.parts) q.mover = m; movers.push(m);
    const CH = 0xD8DEE4, INK = 0x1C2A30, MINT = 0x8ED6C6, MINTD = 0x5BAE9E, CREAM = 0xF4EAD2;
    // poste cromado telescópico + base redonda con teclas de velocidad (la "2" hundida y con foquito)
    const g = new Graphics(), Rg = R + 16, yb = GROUND - 8;
    g.ellipse(b.x, yb + 2, 96, 20).fill({color: 0x000000, alpha: 0.18});
    g.ellipse(b.x, yb - 6, 92, 24).fill(CREAM).stroke({color: INK, width: 5}).ellipse(b.x - 22, yb - 14, 40, 7).fill({color: 0xFFFFFF, alpha: 0.45});
    for (const [k, c] of [[-1, 0xE8DCC0], [0, 0xE05A3A], [1, 0xE8DCC0]]) { const x = b.x + k * 30, dn = k === 0 ? 4 : 0;
      g.roundRect(x - 11, yb - 2 + dn, 22, 13 - dn, 4).fill(c).stroke({color: INK, width: 3}); }
    const yc = cy + Rg + 40;   // collar donde el tubo grueso recibe al delgado
    for (const [x0, x1, w] of [[yc, yb - 20, 24], [cy, yc, 15]]) {
      g.roundRect(b.x - w / 2, x0, w, x1 - x0, 5).fill(CH).stroke({color: INK, width: 4}).rect(b.x - w / 2 + 4, x0 + 4, w * 0.22, x1 - x0 - 8).fill({color: 0xFFFFFF, alpha: 0.7}).rect(b.x + w / 2 - 6, x0 + 4, 3, x1 - x0 - 8).fill({color: 0x6A7880, alpha: 0.6}); }
    g.roundRect(b.x - 18, yc - 8, 36, 16, 6).fill(0xB8C2CA).stroke({color: INK, width: 4}).circle(b.x + 26, yc, 7).fill(0x9AA6AE).stroke({color: INK, width: 3});
    // rejilla trasera: aro, aro interior y alambres radiales (se ve detrás de las aspas)
    const gr = new Graphics(); gr.position.set(b.x, cy);
    gr.circle(0, 0, Rg).fill({color: 0x2A3A40, alpha: 0.10});
    for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; gr.moveTo(Math.cos(a) * b.h * 1.2, Math.sin(a) * b.h * 1.2).lineTo(Math.cos(a) * Rg, Math.sin(a) * Rg).stroke({color: 0x8A969E, width: 2, alpha: 0.75}); }
    for (const [r, w] of [[Rg * 0.42, 2.5], [Rg * 0.72, 2.5]]) gr.circle(0, 0, r).stroke({color: 0x8A969E, width: w, alpha: 0.75});
    gr.circle(0, 0, Rg).stroke({color: INK, width: 8}).circle(0, 0, Rg).stroke({color: CH, width: 4}).circle(0, 0, Rg - 1).stroke({color: 0xFFFFFF, width: 1.5, alpha: 0.6});
    actors.addChildAt(gr, 0); actors.addChildAt(g, 0); actors.addChild(sp); roomSp.push(g, gr, sp);
    // aspas de plástico menta, en forma de remo barrido; detrás de cada una, una estela translúcida (se lee que va rápido)
    const dir = Math.sign(m.spin) || 1, wR = b.h * 0.75, wT = b.h * 1.5;
    for (let k = 0; k < n; k++) { const arm = new Container(); arm.rotation = Math.PI * 2 * k / n; sp.addChild(arm);
      const bl = new Graphics();
      for (let j = 1; j <= 3; j++) bl.moveTo(0, 0).arc(0, 0, R - 4, -0.14 * j - 0.12, -0.14 * j + 0.12, false).lineTo(0, 0).fill({color: MINT, alpha: 0.16});
      const blade = (o, c, al) => bl.moveTo(r0, -wR / 2 * o).bezierCurveTo(r0 + (R - r0) * 0.45, -wR / 2 * o, R - wT * 0.7, -wT / 2 * o, R - wT * 0.4, -wT / 2 * o)
        .bezierCurveTo(R + 4, -wT / 2 * o, R + 4, wT / 2 * o - 4, R - wT * 0.35, wT / 2 * o).bezierCurveTo(r0 + (R - r0) * 0.5, wT * 0.32 * o, r0 + (R - r0) * 0.2, wR / 2 * o, r0, wR / 2 * o).closePath().fill({color: c, alpha: al});
      blade(1, MINT, 0.95); bl.stroke({color: INK, width: 4});
      // canto de atrás más oscuro y brillo en el canto de adelante (el plástico curvo)
      bl.moveTo(r0 + 6, wR * 0.12).bezierCurveTo(r0 + (R - r0) * 0.5, wT * 0.22, R - wT * 0.6, wT * 0.34, R - wT * 0.3, wT * 0.38).stroke({color: MINTD, width: 6, alpha: 0.8});
      bl.moveTo(r0 + 10, -wR * 0.28).bezierCurveTo(r0 + (R - r0) * 0.45, -wR * 0.3, R - wT * 0.75, -wT * 0.36, R - wT * 0.45, -wT * 0.36).stroke({color: 0xFFFFFF, width: 4, alpha: 0.55, cap: 'round'});
      if (dir < 0) bl.scale.y = -1;
      arm.addChild(bl); }
    // cubo: tapa crema con aro cromado y perilla al centro
    const hub = new Graphics().circle(0, 0, b.h * 1.0).fill(CREAM).stroke({color: INK, width: 5}).circle(0, 0, b.h * 0.72).stroke({color: CH, width: 4});
    hub.circle(0, 0, b.h * 0.34).fill(0xC9D2D8).stroke({color: INK, width: 3}).circle(-b.h * 0.12, -b.h * 0.12, b.h * 0.1).fill({color: 0xFFFFFF, alpha: 0.9})
      .circle(-b.h * 0.45, -b.h * 0.5, b.h * 0.16).fill({color: 0xFFFFFF, alpha: 0.55});
    sp.addChild(hub);
    m.gr = gr; spinFx(m, R, 'fan', [b.x + 62, yb - 10]);
  }
  // NORIA (AB2: ruedas de feria): "move": {"wheel": grados/s, "cars": n, "r": radio, "drop": cuelgue} con b.y = altura del EJE.
  // n canastillas de b.w × b.h cuelgan del aro y NO giran (siempre planas): cada una es una repisa que viaja en círculo y acarrea
  // lo que lleva encima con el mismo código que las plataformas. Atrás, la rueda de madera con foquitos de feria sobre caballete.
  function makeWheel(b, i) {
    const W = b.move, n = W.cars || 4, R = W.r || 260, drop = W.drop || 64, CX = b.x, CY = GROUND - b.y, om = W.wheel * Math.PI / 180, a0 = b.a || -Math.PI / 2;
    // La Guarida: rueda de FIERRO (vigas grises, placas atornilladas al piso, foquitos de alarma ámbar/rojo, charolas de fierro sin toldo)
    const lair = bgTheme === 'lair', INK = lair ? 0x0C0A08 : 0x2A1A10, WD = lair ? 0x4A4542 : 0x9A6A3A, WL = lair ? 0x8A8078 : 0xC08A50;
    // Cocina: noria de JUGUETE de cocina (aro de molde de pay, rayos de brocheta, centro de galleta, TAZAS de té colgando)
    const kit = bgTheme === 'kitchen', TIN = 0xC9D2D8, TIND = 0x8A969E;
    // caballete en A (dos patas por lado) con travesaño
    const g = new Graphics();
    for (const sx of [-1, 1]) { const fx = CX + sx * R * 0.62;
      g.poly([CX - 9, CY, CX + 9, CY, fx + 14 * sx + 9, GROUND - 4, fx + 14 * sx - 9, GROUND - 4]).fill(WD).stroke({color: INK, width: 4});
      if (lair) { g.roundRect(fx + 14 * sx - 32, GROUND - 12, 64, 14, 3).fill(0x3A342E).stroke({color: INK, width: 3});
        for (const k of [-20, 20]) g.circle(fx + 14 * sx + k, GROUND - 5, 3).fill(0x8A8078);
        for (let t = 0.2; t < 0.95; t += 0.25) { const ax = CX + (fx + 14 * sx - CX) * t, ay = CY + (GROUND - CY) * t; g.circle(ax, ay, 2.6).fill(0xC9BFB4); } }
      else if (kit) { const px = fx + 14 * sx;   // pata = cuchara de palo de cabeza: la cuchara hace de pie
        g.ellipse(px, GROUND - 10, 40, 13).fill(WL).stroke({color: INK, width: 3.5}).ellipse(px - 6, GROUND - 13, 22, 5).fill({color: 0xFFFFFF, alpha: 0.3}); }
      else g.ellipse(fx + 14 * sx, GROUND - 2, 34, 9).fill(0x5A3A22).stroke({color: INK, width: 3}); }
    const yb = CY + (GROUND - CY) * 0.55, xb = R * 0.62 * 0.55 + 6;
    g.roundRect(CX - xb, yb - 7, xb * 2, 14, 4).fill(WL).stroke({color: INK, width: 3.5});
    // rueda: aro doble con rayos, foquitos de colores y pernos de las canastillas (gira completa)
    const wc = new Container(), rg = new Graphics(); wc.position.set(CX, CY); wc.addChild(rg);
    if (kit) {
      // rayos = brochetas de metal; entre ellas, cucharas de palo que salen del centro (forman una flor alrededor de la galleta)
      for (let k = 0; k < n * 2; k++) { const a = Math.PI * k / n + Math.PI / (n * 2), c = Math.cos(a), sn = Math.sin(a);
        rg.moveTo(c * 16, sn * 16).lineTo(c * R, sn * R).stroke({color: INK, width: 7}).moveTo(c * 16, sn * 16).lineTo(c * R, sn * R).stroke({color: TIN, width: 3}); }
      for (let k = 0; k < n * 2; k++) { const a = Math.PI * k / n, c = Math.cos(a), sn = Math.sin(a), sp2 = new Graphics();
        sp2.roundRect(30, -6, R * 0.62, 12, 6).fill(WL).stroke({color: INK, width: 3.5}).ellipse(R * 0.62 + 34, 0, 30, 17).fill(WL).stroke({color: INK, width: 3.5})
          .ellipse(R * 0.62 + 30, -4, 16, 7).fill({color: 0x7A4A22, alpha: 0.35}).moveTo(40, -2).lineTo(R * 0.6, -2).stroke({color: 0xFFFFFF, width: 2, alpha: 0.35});
        sp2.rotation = a; rg.addChild(sp2); }
      // aro = molde de pay: lámina con orilla rizada (festón) y brillo
      rg.circle(0, 0, R).stroke({color: INK, width: 22}).circle(0, 0, R).stroke({color: TIN, width: 15}).circle(0, 0, R - 5).stroke({color: TIND, width: 3})
        .circle(0, 0, R + 4).stroke({color: 0xFFFFFF, width: 2, alpha: 0.55});
      const nf = Math.round(R / 9);
      for (let k = 0; k < nf; k++) { const a = Math.PI * 2 * k / nf; rg.circle(Math.cos(a) * (R + 11), Math.sin(a) * (R + 11), 5).fill(TIN).stroke({color: INK, width: 2}); }
    } else {
    for (let k = 0; k < n * 2; k++) { const a = Math.PI * k / n, c = Math.cos(a), sn = Math.sin(a);
      rg.moveTo(c * 16, sn * 16).lineTo(c * R, sn * R).stroke({color: INK, width: 9}).moveTo(c * 16, sn * 16).lineTo(c * R, sn * R).stroke({color: WL, width: 4}); }
    for (const [r, w] of [[R, 16], [R * 0.6, 11]]) rg.circle(0, 0, r).stroke({color: INK, width: w}).circle(0, 0, r).stroke({color: WD, width: w - 7});
    rg.circle(0, 0, R - 2).stroke({color: 0xFFFFFF, width: 1.5, alpha: 0.25}); }
    const lights = [];
    for (let k = 0; k < n * 4; k++) { const a = Math.PI * 2 * k / (n * 4), l = new Graphics().circle(0, 0, 6).fill((lair ? [0xFFB020, 0xFF3A2A] : [0xFFD84A, 0xFF6A5A, 0x7FD4FF, 0xB8F070])[k % (lair ? 2 : 4)]).stroke({color: INK, width: 2});
      l.position.set(Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8); wc.addChild(l); lights.push(l); }
    for (let k = 0; k < n; k++) { const a = Math.PI * 2 * k / n; rg.circle(Math.cos(a) * R, Math.sin(a) * R, 9).fill(0x6A6460).stroke({color: INK, width: 3}); }
    if (kit) { const hb = new Graphics();   // centro = galleta con chispas de chocolate (encima de las cucharas)
      hb.circle(0, 0, 40).fill(0xD9A05B).stroke({color: INK, width: 5}).circle(0, 0, 33).stroke({color: 0xB97A3A, width: 3, alpha: 0.6});
      for (const [x, y] of [[-14, -12], [12, -16], [18, 8], [-4, 4], [-18, 14], [4, 22], [24, -4]]) hb.ellipse(x, y, 5, 4).fill(0x4A2A14);
      hb.circle(-14, -20, 7).fill({color: 0xFFFFFF, alpha: 0.3}); rg.addChild(hb); }
    else rg.circle(0, 0, 26).fill(WD).stroke({color: INK, width: 5}).circle(0, 0, 10).fill(0xC0392B).stroke({color: INK, width: 3}).circle(-8, -9, 4).fill({color: 0xFFFFFF, alpha: 0.4});
    actors.addChildAt(wc, 0); actors.addChildAt(g, 0); roomSp.push(g, wc); const cars = [];
    for (let k = 0; k < n; k++) {
      const ph = a0 + Math.PI * 2 * k / n, x = CX + Math.cos(ph) * R, y = CY + Math.sin(ph) * R + drop;
      const body = Bodies.rectangle(x, y, b.w, b.h, {isStatic: true, friction: 0.9, label: 'shelf'}); Composite.add(engine.world, body); shelves.push(body);
      const sp = new Container(); sp.position.set(x, y); actors.addChild(sp); roomSp.push(sp);
      // canastilla: colgadero en V desde el perno + techito de lona a rayas + piso de madera con barandal
      const S = 1.5, hg = new Graphics(), top = -drop * S, hw = b.w / 2 * S;
      for (const sx of [-1, 1]) if (lair) chainLine(hg, 0, top + 18, sx * hw * 0.9, -b.h / 2 * S);
        else hg.moveTo(0, top).lineTo(sx * hw * 0.9, -b.h / 2 * S).stroke({color: INK, width: 5}).moveTo(0, top).lineTo(sx * hw * 0.9, -b.h / 2 * S).stroke({color: 0x8A8078, width: 2});
      const cl = [0xE0483A, 0xF6EEDC][k & 1], roof = new Graphics();
      if (kit) roof.circle(0, top + 8, 8).stroke({color: INK, width: 6}).circle(0, top + 8, 8).stroke({color: TIN, width: 3});   // argolla
      else if (lair) roof.circle(0, top + 10, 9).stroke({color: INK, width: 7}).circle(0, top + 10, 9).stroke({color: 0x7A726A, width: 3});   // aro de la eslinga
      else { roof.poly([-hw * 0.55, top + 34, 0, top + 8, hw * 0.55, top + 34]).fill(cl).stroke({color: INK, width: 3.5});
        roof.moveTo(-hw * 0.55, top + 34).lineTo(hw * 0.55, top + 34).stroke({color: INK, width: 3.5}); }
      if (!kit) { for (const sx of [-1, 1]) hg.moveTo(sx * hw * 0.96, -b.h / 2 * S).lineTo(sx * hw * 0.96, -b.h / 2 * S - 26).stroke({color: INK, width: 5});
      hg.moveTo(-hw * 0.96, -b.h / 2 * S - 24).lineTo(hw * 0.96, -b.h / 2 * S - 24).stroke({color: INK, width: 4}).moveTo(-hw * 0.96, -b.h / 2 * S - 24).lineTo(hw * 0.96, -b.h / 2 * S - 24).stroke({color: WL, width: 1.5}); }
      const deck = lair ? steelDeck(b) : kit ? teacup(b, k) : new Sprite(blockTex('wood', b.w, b.h, i + 3 + k, 0)); deck.anchor?.set(0.5);
      const inner = new Container(); inner.scale.set(1 / S); inner.addChild(hg, roof); deck.scale.set(1 / S);
      sp.addChild(inner, deck);
      const m = {body, sp, x0: x, y0: y, dx: 0, dy: 0, T: 1, t: 0, wheels: [], whl: {CX, CY, R, drop, om, ph}, deck, dtex: !lair && !kit && [b.w, b.h, i + 3 + k], cup: kit};
      if (k === 0) { m.wc = wc; m.lights = lights; m.wa0 = a0; }
      body.mover = m; movers.push(m); cars.push(m); m.grp = cars;
    }
  }
  // ---------- REBOTADORES (AB2: hongos/cosas que rebotan) ----------
  // repisa `static` con `"bump": true`: Jardín = HONGO rojo con puntos (con tallo hasta el piso), Cocina/Guarida = GELATINA en su plato.
  // Lo que cae ENCIMA sale rebotado con MÁS fuerza (e hasta 1.15 gatos, 0.85 lo demás; de lado ~0.45), "boing" y el sprite gelatinea.
  function makeBumper(b, cy) {
    const w = b.w, h = b.h, shroom = (b.bump === 'shroom') || (b.bump === true && bgTheme === 'garden'), INK = 0x2A1A10;
    const bed = (b.bump === 'spring') || (b.bump === true && bgTheme === 'lair'), ch = bed ? Math.min(h * 0.3, 22) : h * 0.85;
    const body = Bodies.rectangle(b.x, cy, w, h, {isStatic: true, friction: 0.4, label: 'bumper', chamfer: {radius: [ch, ch, 6, 6]}});
    Composite.add(engine.world, body); shelves.push(body);
    const base = cy + h / 2, g = new Graphics(), sp = new Container(); sp.position.set(b.x, base); sp.addChild(g);
    if (shroom) {
      // tallo hasta el piso (también sólido; no rebota)
      const sh = b.stem ?? GROUND - base;   // `stem`: tallo corto (hongo que nace en una repisa/piedra alta)
      if (sh > 8) { const sw = w * 0.3, st = Bodies.rectangle(b.x, base + sh / 2, sw * 0.9, sh, {isStatic: true, friction: 0.9, label: 'shelf'}); Composite.add(engine.world, st); shelves.push(st);
        const sg = new Graphics(); sg.poly([-sw * 0.42, 0, sw * 0.42, 0, sw * 0.55, sh, -sw * 0.55, sh]).fill(0xF4E9D2).stroke({color: INK, width: 5});
        sg.poly([sw * 0.12, 4, sw * 0.38, 4, sw * 0.48, sh - 4, sw * 0.2, sh - 4]).fill({color: 0xC9B48E, alpha: 0.6});
        sg.ellipse(0, sh, sw * 0.9, 12).fill({color: 0x2E5A1A, alpha: 0.5}); sg.position.set(b.x, base); actors.addChild(sg); roomSp.push(sg); }
      const pts = []; for (let k = 0; k <= 24; k++) { const a = Math.PI + Math.PI * k / 24; pts.push(Math.cos(a) * w / 2, Math.sin(a) * h * 1.05 + h * 0.08); }
      g.ellipse(0, h * 0.06, w * 0.46, h * 0.16).fill(0xEADBB8).stroke({color: INK, width: 4});                       // laminillas de abajo
      for (let k = -4; k <= 4; k++) g.moveTo(k * w * 0.045, h * 0.0).lineTo(k * w * 0.075, h * 0.17).stroke({color: 0xB8A47E, width: 2});
      g.poly(pts).fill(0xE0372C).stroke({color: INK, width: 6});
      g.ellipse(w * 0.06, -h * 0.25, w * 0.36, h * 0.5).fill({color: 0xFF7A5A, alpha: 0.35});
      for (const [x, y, r] of [[-0.28, -0.35, 0.09], [0.05, -0.7, 0.11], [0.3, -0.3, 0.08], [-0.05, -0.22, 0.06], [-0.38, -0.08, 0.05], [0.4, -0.06, 0.05]])
        g.ellipse(x * w, y * h, r * w, r * w * 0.8).fill(0xFFF6E8).stroke({color: 0xC9B8A0, width: 2});
      g.ellipse(-w * 0.22, -h * 0.72, w * 0.12, h * 0.12).fill({color: 0xFFFFFF, alpha: 0.55});
    } else if (bed) {
      // La Guarida: COLCHÓN de resortes viejo (rayas de cotí, manchas, un resorte zafado) sobre su base de resortes y una tarima
      const mh = h * 0.5, kh = h - mh - 12, top = -h;
      g.rect(-w / 2 - 6, -12, w + 12, 12).fill(0x5A3E26).stroke({color: 0x0C0A08, width: 4});                                    // tarima
      for (let k = -2; k <= 2; k++) g.rect(k * w * 0.2 - 4, -12, 8, 12).fill({color: 0x2A1A10, alpha: 0.5});
      const ns = Math.max(3, Math.round(w / 55)), sw = w / ns;
      for (let k = 0; k < ns; k++) { const cx = -w / 2 + sw * (k + 0.5), pts = []; const turns = 4;                        // resortes en zigzag
        for (let j = 0; j <= turns * 2; j++) pts.push(cx + (j % 2 ? 1 : -1) * sw * 0.32, -12 - kh * j / (turns * 2));
        g.poly(pts, false).stroke({color: 0x1A1612, width: 7}); g.poly(pts, false).stroke({color: 0xA8A49C, width: 3.5}); }
      g.roundRect(-w / 2, top, w, mh, Math.min(22, mh * 0.45)).fill(0xE6D9B8).stroke({color: 0x0C0A08, width: 5});         // colchón
      for (let x = -w / 2 + 14; x < w / 2 - 6; x += 22) g.rect(x, top + 5, 7, mh - 10).fill({color: 0x3E6A9E, alpha: 0.75});   // rayas de cotí
      g.ellipse(-w * 0.18, top + mh * 0.55, w * 0.14, mh * 0.22).fill({color: 0x8A6A2A, alpha: 0.35});                      // manchas
      g.ellipse(w * 0.24, top + mh * 0.35, w * 0.08, mh * 0.16).fill({color: 0x6A4A1A, alpha: 0.3});
      for (let k = 1; k < 4; k++) { const tx = -w / 2 + w * k / 4; g.circle(tx, top + mh * 0.5, 4).fill(0x3A2A1A); }        // botones del capitonado
      g.moveTo(-w / 2 + 6, top + mh - 8).lineTo(w / 2 - 6, top + mh - 8).stroke({color: 0x8A7A5A, width: 3});            // costura
      g.roundRect(-w / 2 + 8, top + 4, w - 16, mh * 0.22, 8).fill({color: 0xFFFFFF, alpha: 0.25});
      const hx = -w * 0.3, hy = top + mh * 0.3;                                                                                   // rasgadura con relleno
      g.ellipse(hx, hy, w * 0.07, mh * 0.16).fill(0x2A1A10); g.circle(hx - 4, hy - 2, mh * 0.12).fill(0xF2EEE2).circle(hx + 6, hy + 3, mh * 0.09).fill(0xE0D8C4);
      g.roundRect(-w / 2, top, w, mh, Math.min(22, mh * 0.45)).stroke({color: 0x0C0A08, width: 5});
      const rx = w * 0.32; g.moveTo(rx, top + 6).bezierCurveTo(rx + 6, top - 22, rx - 22, top - 20, rx - 10, top - 8)          // resorte zafado
        .bezierCurveTo(rx, top - 2, rx + 12, top - 30, rx + 4, top - 34).stroke({color: 0x1A1612, width: 6});
      g.moveTo(rx, top + 6).bezierCurveTo(rx + 6, top - 22, rx - 22, top - 20, rx - 10, top - 8).bezierCurveTo(rx, top - 2, rx + 12, top - 30, rx + 4, top - 34).stroke({color: 0xB8B4AC, width: 3});
    } else {
      // gelatina de molde (verde limón translúcida, con estrías) en su plato, con cereza arriba
      g.ellipse(0, 4, w * 0.62, 14).fill(0xF4F2EC).stroke({color: INK, width: 4}); g.ellipse(0, 1, w * 0.48, 8).fill(0xE2DED4);
      const tw = w * 0.42;
      g.poly([-w / 2, 0, -tw, -h * 0.92, -tw * 0.7, -h, tw * 0.7, -h, tw, -h * 0.92, w / 2, 0]).fill({color: 0x7BD84A, alpha: 0.88}).stroke({color: 0x2E6A1A, width: 5});
      for (let k = -2; k <= 2; k++) g.moveTo(k * w * 0.19, -4).lineTo(k * tw * 0.42, -h * 0.94).stroke({color: 0x4FA82A, width: 4, alpha: 0.8});
      g.poly([-w * 0.36, -8, -tw * 0.8, -h * 0.84, -tw * 0.55, -h * 0.88, -w * 0.24, -10]).fill({color: 0xFFFFFF, alpha: 0.4});
      g.moveTo(4, -h - 18).quadraticCurveTo(14, -h - 40, 26, -h - 44).stroke({color: 0x5A3A1A, width: 4});
      g.circle(0, -h - 12, 15).fill(0xD81E2C).stroke({color: INK, width: 4}).circle(-5, -h - 17, 5).fill({color: 0xFFFFFF, alpha: 0.6});
    }
    actors.addChild(sp); roomSp.push(sp);
    const bp = {body, sp, wob: 0, t: 0, bed}; body.bumper = bp; bumpers.push(bp);
  }
  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, bp = A.bumper || B.bumper; if (!bp) continue;
      const o = A.bumper ? B : A; if (o.isStatic) continue;
      let nx = pr.collision.normal.x, ny = pr.collision.normal.y; if ((o.position.x - bp.body.position.x) * nx + (o.position.y - bp.body.position.y) * ny < 0) { nx = -nx; ny = -ny; }
      bp.dbg = [Math.round(nx * 100) / 100, Math.round(ny * 100) / 100, Math.round(o.velocity.x * 10) / 10, Math.round(o.velocity.y * 10) / 10];
      if (-ny > 0.5) { nx *= 0.35; const l = Math.hypot(nx, ny); nx /= l; ny /= l; }   // desde arriba: trampolín (casi vertical; la cúpula no lo regresa)
      const vn = o.velocity.x * nx + o.velocity.y * ny; if (vn > -1.5) continue;   // sólo lo que llega de frente
      if (bp.frz) { const k = Math.min(1, -vn / 16), sp = pr.collision.supports?.[0] || o.position; bp.n = (bp.n || 0) + 1; bp.hitT = time; bp.frzHit = (bp.frzHit || 0) + 1;   // congelado: no rebota, suena a hielo
        bp.wob = Math.max(bp.wob, 0.05 + 0.1 * k); bp.t = 0; SFX.clink(0.3 + 0.5 * k); fx.burst('snow', sp.x, sp.y, Math.round(2 + 4 * k), 200, {up: 100, g: 200, drag: 2, life: 0.6, size: 0.6});
        if (k > 0.35) crackBump(bp, k, sp.x, sp.y); continue; }
      const again = o.bumpT != null && time - o.bumpT < 1.2; o.bumpT = time;   // rebotes seguidos se apagan (si no, trampolín infinito)
      const up = Math.max(0, -ny), cat = o.label === 'cat', e = again ? 0.5 : 0.45 + (cat ? 0.7 : 0.4) * up, out = Math.max(-vn * e, up > 0.5 && !again ? (cat ? 7 : 3) : 0), dv = out - vn;   // de arriba: trampolín; de lado: rebote suave
      Sleeping.set(o, false); Body.setVelocity(o, {x: o.velocity.x + nx * dv, y: o.velocity.y + ny * dv});
      const k = Math.min(1, -vn / 16); if (k > bp.wob * 0.6) { bp.wob = 0.12 + 0.2 * k; bp.t = 0; }
      bp.n = (bp.n || 0) + 1; bp.aimK = 0; bp.hitT = time;   // el agachado se suelta de golpe en el rebote
       (bp.bed ? SFX.spring : SFX.boing)(0.35 + 0.6 * k); const sp = pr.collision.supports?.[0] || o.position;
      fx.burst('star', sp.x, sp.y, Math.round(3 + 5 * k), 260, {up: 120, size: 0.5, life: 0.6, g: 500}); if (bp.bed) fx.burst('smoke', sp.x, sp.y, Math.round(2 + 4 * k), 160, {up: 40, size: 0.6, life: 0.9, g: -30});   // polvo viejo del colchón if (k > 0.4) cam.shake(4 + 6 * k);
      if (o.label === 'cat' && flying && o === flying.body && k > 0.3) flying.sprite.scale.set(0.5 * 1.25, 0.5 * 0.75);   // squash del gato
    }
  });
  // REBOTADOR CONGELADO (VENTISCA): la gelatina/hongo/colchón queda dentro de un bloque de hielo → ya NO rebota (es una repisa dura
  // y resbalosa); un golpe medio lo cuartea, uno fuerte o una explosión lo truena y vuelve a ser rebotador.
  let bumpFrzN = 0; const bumpFrzLog = [];
  function freezeBump(bp) {
    const b = bp.body, w = b.bounds.max.x - b.bounds.min.x, h = b.bounds.max.y - b.bounds.min.y, g = new Graphics(), top = -h - (bp.bed ? 4 : 22), cap = 16;
    g.roundRect(-w / 2 - 8, top, w + 16, -top + 4, 14).fill({color: 0xDFF4FF, alpha: 0.42}).stroke({color: 0xF2FCFF, width: 6, alpha: 0.9});
    g.roundRect(-w / 2 - 8, top, w + 16, -top + 4, 14).stroke({color: 0x7FC0E8, width: 2.5});
    g.poly([-w / 2 + 2, -8, -w / 2 + 14, top + 10, -w / 2 + 30, top + 10, -w / 2 + 16, -8]).fill({color: 0xFFFFFF, alpha: 0.45});   // brillo del hielo
    g.roundRect(-w / 2 - 12, top - cap * 0.6, w + 24, cap, cap / 2).fill({color: 0xFFFFFF}).stroke({color: 0x9FD4F0, width: 2.5});
    for (let x = -w / 2 - 2; x < w / 2 + 4; x += 24) g.circle(x, top - cap * 0.5, cap * 0.45).fill({color: 0xFFFFFF});
    for (const sx of [-1, 1]) for (const [d, L] of [[6, 22], [20, 14]]) { const x = sx * (w / 2 + 8 - d);
      g.poly([x - 5, top + cap * 0.4, x + 5, top + cap * 0.4, x, top + cap * 0.4 + L]).fill({color: 0xDDF6FF}).stroke({color: 0x5FA8D8, width: 2}); }
    for (const [sx, sy] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { const cx = sx * (w / 2 - 4), cy = sy ? -10 : top + 14;
      for (let j = -1; j <= 1; j++) { const a = Math.atan2(sy ? -1 : 1, -sx) + j * 0.45; g.moveTo(cx, cy).lineTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16); } }
    g.stroke({color: 0xFFFFFF, width: 2.5, alpha: 0.85});
    const cg = new Graphics(); g.addChild(cg); g.alpha = 0; bp.sp.addChild(g);
    bp.frz = {t: 0, g, cg, cr: 0, w, top}; bp.aimK = 0; bp.wob = 0.25; bp.t = 0; b.friction = 0.05; bumpFrzN++; bumpFrzLog.push(bumpers.indexOf(bp));
    const p = b.position; fx.burst('snow', p.x, p.y - h * 0.5, 6, 180, {up: 90, g: 120, drag: 2, life: 0.9, size: 0.8});
    const n0 = fx.parts.length; fx.burst('smoke', p.x, p.y, 3, 70, {up: 30, g: -30, drag: 3, life: 0.6, size: w / 400, grow: 1.6});
    for (let i = n0; i < fx.parts.length; i++) { fx.parts[i].s.tint = 0xE6F6FF; fx.parts[i].maxA = 0.6; }
    SFX.freeze(0.85);
  }
  function crackBump(bp, k, sx, sy) {
    const Z = bp.frz; Z.cr += k > 0.7 ? 2 : 1; if (Z.cr >= 2) return thawBump(bp);
    const cx = sx - bp.sp.x, cy = Math.max(Z.top + 8, sy - bp.sp.y);
    for (let j = 0; j < 4; j++) { let a = -Math.PI / 2 + (j - 1.5) * 0.9 + Math.random() * 0.4, x = cx, y = cy; Z.cg.moveTo(x, y);
      for (let s = 0; s < 3; s++) { a += (Math.random() - 0.5) * 0.9; x += Math.cos(a) * 18; y += Math.sin(a) * 18; Z.cg.lineTo(x, y); } }
    Z.cg.stroke({color: 0xFFFFFF, width: 3, alpha: 0.95}); fx.burst('ice', sx, sy, 4, 260, {up: 120, size: 0.45, life: 0.6, drag: 1}); SFX.iceBreak();
  }
  function thawBump(bp) {
    const Z = bp.frz; if (!Z) return; bp.frz = null; bp.thaw = (bp.thaw || 0) + 1; const p = bp.body.position;
    fx.burst('ice', p.x, bp.sp.y + Z.top * 0.5, Math.round(6 + Z.w / 30), 520, {up: 240, size: 0.7, life: 0.9, drag: 0.8});
    fx.burst('flake', p.x, bp.sp.y + Z.top * 0.6, 5, 260, {up: 160, g: 200, drag: 2, life: 0.9, size: 0.6});
    fx.ring(p.x, bp.sp.y + Z.top * 0.5, Z.w * 0.8, 0xE6F8FF, 0.3); SFX.iceBreak(); (bp.bed ? SFX.spring : SFX.boing)(0.6); cam.shake(4);
    Z.g.destroy({children: true}); bp.sp.tint = 0xFFFFFF; bp.body.friction = 0.4; bp.wob = 0.3; bp.t = 0;   // ¡boing! se libera sacudiéndose
  }
  function animBumpers(dt) { for (const bp of bumpers) {
    if (bp.frz) { const Z = bp.frz; Z.t += dt; Z.g.alpha = Math.min(1, Z.t / 0.25); const fl = Math.max(0, 1 - Z.t / 0.3), c = Math.round(185 + 70 * fl), cg = Math.round(225 + 30 * fl);
      bp.sp.tint = (c << 16) | (cg << 8) | 255; bp.t += dt; const s = Math.sin(bp.t * 34) * bp.wob; bp.wob *= Math.exp(-dt * 7); bp.sp.scale.set(1 + s * 0.15, 1 - s * 0.15);   // tieso: solo un temblorcito
      if (Math.random() < dt * 1.2) { const q = bp.body.position; fx.burst('star', q.x + (Math.random() - 0.5) * Z.w, bp.sp.y + Z.top * Math.random(), 1, 20, {up: 10, g: 0, drag: 3, life: 0.45, size: 0.3, tint: 0xEAF8FF}); }
      continue; }
    // agachado de anticipación al apuntarle: se aplasta (base fija), se ensancha y tiembla de ganas; al entrar da un "bwip" (rebotito)
    const K = bp.aimK || 0, hop = bp.aimHop != null && bp.aimHop < 0.35 ? Math.sin(bp.aimHop / 0.35 * Math.PI) * (1 - bp.aimHop / 0.35) : 0;
    const cr = K * (0.17 + 0.04 * Math.sin(time * 38)) - hop * 0.2, ax = 1 + cr * 0.55, ay = 1 - cr;
    if (bp.wob <= 0.002) { bp.sp.scale.set(ax, ay); continue; } bp.t += dt; const s = Math.sin(bp.t * 34) * bp.wob;
    bp.sp.scale.set((1 + s * 0.8) * ax, (1 - s) * ay); bp.wob *= Math.exp(-dt * 5); } }
  // la canastilla se zafa: deja de ser repisa fija y cae como pieza suelta (con el impulso de la rueda + el del golpe),
  // chasquido del perno, astillas y un crujido; el ratón que iba arriba cae con ella
  function dropCar(m, kx = 0) {
    if (m.fall || !m.whl) return; m.fall = true; const b = m.body, W = m.whl, wa = W.ph + W.om * m.t, v = W.om * W.R / 60;
    const i = shelves.indexOf(b); if (i >= 0) shelves.splice(i, 1);
    // (nació estática: Matter no guardó su masa original → hay que dársela a mano, si no queda masa ∞ y todo se vuelve NaN)
    const cw = b.bounds.max.x - b.bounds.min.x, ch = b.bounds.max.y - b.bounds.min.y, mass = 0.0012 * cw * ch;
    Body.setStatic(b, false); b.density = 0.0012; b.mass = mass; b.inverseMass = 1 / mass; b.inertia = 4 * mass * (cw * cw + ch * ch) / 12; b.inverseInertia = 1 / b.inertia;
    b.friction = 0.9; b.restitution = 0.05; b.frictionAir = 0.004;
    Sleeping.set(b, false);   // de estática acumuló sleepCounter: sin esto se duerme al instante y se queda flotando
    // ya suelta es una pieza más: se agrieta por etapas y se rompe con golpes fuertes (la de fierro aguanta más)
    m.life = m.max = bgTheme === 'lair' ? 16 : 7; m.dmg = 0; m.fallT = time;
    Body.setVelocity(b, {x: -Math.sin(wa) * v + Math.max(-4, Math.min(4, kx)), y: Math.cos(wa) * v - 1.5}); Body.setAngularVelocity(b, (Math.random() - 0.5) * 0.06 + kx * 0.004);
    for (const d of dyn) { const q = d.body; if (q.bounds.max.x > b.bounds.min.x - 6 && q.bounds.min.x < b.bounds.max.x + 6 && q.bounds.max.y > b.bounds.min.y - 40 && q.bounds.min.y < b.bounds.max.y) { Sleeping.set(q, false);
      // el pasajero se da cuenta de que se cae (cara de susto + grito)
      if (d.mat === 'mouse' && !d.dead) { d.hurt = 0.5; say(d, ['¡AAAAH!', '¡MI JUEGO!', '¡ME BAJOOO!'][Math.floor(Math.random() * 3)], 1.3, 0.85); SFX.squeak(); } } }
    const P = b.position, hy = P.y - W.drop; SFX.snap(0.9); const lair = bgTheme === 'lair'; if (lair) SFX.clank(0.6); else SFX.creak('wood', 0.5);
    fx.burst(lair ? 'can' : 'box', P.x, hy, 7, 320, {up: 120, size: 0.5, life: 1.0, g: 900, w: 20, h: 20}); fx.smoke(P.x, hy, 40, 3);
  }
  function hurtCar(m, amount) {
    if (!m.fall || m.broke || time - m.fallT < 0.12 || amount <= 0) return;
    m.life -= amount; m.jolt = Math.max(m.jolt || 0, Math.min(1, amount / 6));
    const st = Math.min(3, Math.floor((1 - m.life / m.max) * 4));
    if (st !== m.dmg && m.life > 0) { m.dmg = st;
      if (m.dtex) { m.deck.texture = blockTex('wood', ...m.dtex, st); SFX.creak('wood', 0.35); }
      else { m.deck.tint = [0xFFFFFF, 0xD8D0C6, 0xB4AAA0, 0x908680][st]; SFX.creak(m.cup ? 'jar' : 'can', 0.35); } }   // fierro: se va abollando/oscureciendo
    if (m.life <= 0) breakCar(m);
  }
  // la canastilla suelta se hace pedazos: astillas (o fierros), techito de lona que sale volando, puntos de bloque
  function breakCar(m) {
    m.broke = true; const b = m.body, P = b.position, lair = bgTheme === 'lair', w = b.bounds.max.x - b.bounds.min.x;
    Composite.remove(engine.world, b); m.sp.visible = false;
    const mt = lair ? 'can' : m.cup ? 'jar' : 'box';   // la taza de la Cocina se hace añicos como porcelana
    fx.burst(mt, P.x, P.y, 16, 460, {w: w * 0.8, h: 40, size: 1.0}); fx.smoke(P.x, P.y, w * 0.4, 6);
    if (m.cup) { const n0 = fx.parts.length; fx.burst('box', P.x, P.y, 8, 380, {w: w * 0.6, h: 30, size: 0.8}); for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = 0xF4C6D0; }
    else if (!lair) { const n0 = fx.parts.length; fx.burst('fur', P.x, P.y - 40, 6, 300, {up: 200, size: 1.1, life: 1.4, drag: 1.8, g: 420});   // jirones del toldo
      for (let j = n0; j < fx.parts.length; j++) fx.parts[j].s.tint = j & 1 ? 0xE0483A : 0xF6EEDC; }
    SFX.breakSfx(mt); if (lair) SFX.clank(0.8); cam.shake(8);
    dyn.forEach(o => Sleeping.set(o.body, false));
    const v = PTS[mt]; addScore(v, P.x, P.y - 30, PTS_COL[mt]); wreck(v);
  }
  function moveMovers(ms) {
    const h = ms / 1000;
    for (const m of movers) {
      if (m.fall) { m.t += h; continue; }   // canastilla zafada: ya es pieza suelta (el reloj sigue para la rueda)
      if (m.spin) { m.t += h; const sk = m.frz ? m.frz.sk0 * Math.max(0, 1 - m.frz.t / SPIN_STOP) ** 1.5 : m.spK ?? 1; m.ang = (m.ang ?? m.a0) + m.spin * sk * h; const b = m.body, a = m.ang;   // sk: congeladas se frenan y traban; al descongelar aceleran
        // velocidad angular de verdad: lo que toca un aspa sale barrido en vez de quedar atravesado
        Body.setAngle(b, a, true);
        const turn = Math.floor(Math.abs(m.ang - m.a0) / (Math.PI * 2 / m.arms)); if (m.half != null && turn !== m.half) { if (m.fan) SFX.fan(0.5 + 0.5 * (m.aimK || 0)); else SFX.creak(bgTheme === 'lair' ? 'can' : 'wood', 0.12); } m.half = turn;
        for (const d of dyn) { const q = d.body; if (q.isSleeping && q.bounds.max.x > b.bounds.min.x - 4 && q.bounds.min.x < b.bounds.max.x + 4 && q.bounds.max.y > b.bounds.min.y - 4 && q.bounds.min.y < b.bounds.max.y + 4) Sleeping.set(q, false); }
        continue; }
      if (m.rot) { m.t += h * liftK(m); const b = m.body, P = b.position, A = b.angle, a = m.rot * Math.sin(m.t / m.T * Math.PI * 2), da = a - A, c = Math.cos(-A), sn = Math.sin(-A);
        const half = Math.floor(m.t / m.T * 2 + 0.5); if (m.half != null && half !== m.half) SFX.creak('can', 0.25); m.half = half;
        const ride = [], tops = [];
        const onDeck = q => { const rx = q.position.x - P.x, ry = q.position.y - P.y, lx = rx * c - ry * sn, ly = rx * sn + ry * c, hh = (q.bounds.max.y - q.bounds.min.y) / 2;
          return Math.abs(lx) < m.w / 2 + 6 && ly + hh > -m.h / 2 - 9 && ly + hh < -m.h / 2 + 14 && ly < 0; };
        for (let pass = 0; pass < 3; pass++) for (const d of dyn) { const q = d.body; if (d.dead || ride.includes(q) || d.enter) continue; const cx = q.position.x;
          if (onDeck(q) || tops.some(t => cx > t.bounds.min.x - 6 && cx < t.bounds.max.x + 6 && q.bounds.max.y > t.bounds.min.y - 7 && q.bounds.max.y < t.bounds.min.y + 12 && q.position.y < t.position.y)) { ride.push(q); tops.push(q); } }
        Body.setAngle(b, a);
        for (const q of ride) { Body.rotate(q, da, P); if (!q.isSleeping) { Body.setVelocity(q, {x: q.velocity.x * 0.8, y: q.velocity.y}); Body.setAngularVelocity(q, q.angularVelocity * 0.8); } }
        for (const d of dyn) { const q = d.body; if (q.isSleeping && !ride.includes(q) && q.bounds.max.x > b.bounds.min.x - 2 && q.bounds.min.x < b.bounds.max.x + 2 && q.bounds.max.y > b.bounds.min.y && q.bounds.min.y < b.bounds.max.y + 2) Sleeping.set(q, false); }
        continue; }
      m.t += h * liftK(m); const half = Math.floor(m.t / m.T * 2); if (m.hoist && m.half != null && half !== m.half) SFX.clank(0.5); if (m.wc && m.half != null && half !== m.half && !(half & 3)) SFX.creak(bgTheme === 'lair' ? 'can' : 'wood', 0.1); m.half = half;
      const k = 0.5 - 0.5 * Math.cos(m.t / m.T * Math.PI * 2), b = m.body, W = m.whl, wa = W && W.ph + W.om * m.t;
      const nx = W ? W.CX + Math.cos(wa) * W.R : m.x0 + m.dx * k, ny = W ? W.CY + Math.sin(wa) * W.R + W.drop : m.y0 + m.dy * k;
      const dx = nx - b.position.x, dy = ny - b.position.y;
      // lo que va ENCIMA (y lo apilado sobre eso) viaja con ella aunque esté dormido: si no, un ratón redondo rueda en su lugar y se cae
      const ride = [], tops = [b];
      for (let pass = 0; pass < 3; pass++) for (const d of dyn) { const q = d.body; if (d.dead || ride.includes(q) || d.enter) continue;
        const cx = q.position.x;
        if (tops.some(t => cx > t.bounds.min.x - 6 && cx < t.bounds.max.x + 6 && q.bounds.max.y > t.bounds.min.y - 7 && q.bounds.max.y < t.bounds.min.y + 12 && q.position.y < t.position.y)) { ride.push(q); tops.push(q); } }
      // la plataforma se teletransporta sin velocidad propia (si no, su fricción empuja de más a los que ya acarreamos)
      Body.setPosition(b, {x: nx, y: ny});
      for (const q of ride) { Body.translate(q, {x: dx, y: dy}); if (!q.isSleeping) { Body.setVelocity(q, {x: q.velocity.x * 0.8, y: q.velocity.y}); Body.setAngularVelocity(q, q.angularVelocity * 0.8); } }
      // lo que se le atraviesa en el camino se despierta para que lo empuje
      for (const d of dyn) { const q = d.body; if (q.isSleeping && !ride.includes(q) && q.bounds.max.x > b.bounds.min.x - 2 && q.bounds.min.x < b.bounds.max.x + 2 && q.bounds.max.y > b.bounds.min.y && q.bounds.min.y < b.bounds.max.y + 2) Sleeping.set(q, false); }
    }
  }

  const rooms = () => [level, ...(level.rooms || [])];
  // ---------- PORTALES (AB2, Bosque de Bambú): pares de aros mágicos — lo que entra por uno sale por su pareja con la MISMA rapidez,
  // girada según hacia dónde mira cada aro (gato, bloques, rocas, ratones, cohetes). Nivel o sala: "portals": [{x, y (altura del CENTRO),
  // r (medio alto del óvalo), a (rad: hacia dónde escupe; 0 = derecha, 3.14159 = izquierda, -1.5708 = arriba)}, …] en parejas 0↔1, 2↔3.
  // Arte de casa: un BASTIDOR de bordar (aro de madera con tornillo de latón) con un remolino de estambre mágico adentro.
  const portals = [], portLog = [];
  const PORT_COL = [[0x5B2BD9, 0x3FE0FF, 0xB89BFF], [0xD9306E, 0xFFC93F, 0xFF9BC4]];
  function makePortals(list) {
    list.forEach((P, i) => {
      const [cDeep, cGlow, cArm] = PORT_COL[(i >> 1) % 2], x = P.x, y = GROUND - P.y, r = P.r || 110, a = P.a || 0, rx = r * 0.5;
      const sp = new Container(); sp.position.set(x, y); sp.rotation = a; if (Math.cos(a) < -0.01) sp.scale.y = -1;   // el tornillo siempre arriba
      const gl = new Sprite(lampGlowTex); gl.anchor.set(0.5); gl.blendMode = 'add'; gl.tint = cGlow; gl.scale.set(rx * 3.4 / 60, r * 2.6 / 60); gl.alpha = 0.55;
      // remolino: un óvalo oscuro con brazos en espiral que gira adentro (el padre lo aplasta en óvalo)
      const ov = new Container(); ov.scale.x = rx / r; const rot = new Container(); ov.addChild(rot);
      const core = new Graphics().circle(0, 0, r * 0.94).fill(cDeep).circle(0, 0, r * 0.62).fill({color: 0x14082E, alpha: 0.45}).circle(0, 0, r * 0.3).fill({color: 0x0A0418, alpha: 0.6});
      const arms = new Graphics();
      for (let k = 0; k < 5; k++) { let px = null, py = null;
        for (let j = 0; j <= 26; j++) { const t = j / 26, rr = r * (0.9 - t * 0.82), an = k * Math.PI * 2 / 5 + t * 3.6, qx = Math.cos(an) * rr, qy = Math.sin(an) * rr;
          if (px != null) arms.moveTo(px, py).lineTo(qx, qy).stroke({color: j < 13 ? cArm : cGlow, width: r * 0.16 * (1 - t * 0.85), alpha: 0.85 - t * 0.35, cap: 'round'});
          px = qx; py = qy; } }
      rot.addChild(core, arms);
      const eye = new Sprite(lampGlowTex); eye.anchor.set(0.5); eye.blendMode = 'add'; eye.tint = 0xFFFFFF; eye.scale.set(r * 0.9 / 60); ov.addChild(eye);
      // bastidor: aro de madera (doble), tornillo de latón arriba y brillo
      const fr = new Graphics(), W = 0x6B3A1C;
      fr.ellipse(0, 0, rx + 10, r + 10).stroke({color: 0x2A1606, width: 32}).ellipse(0, 0, rx + 10, r + 10).stroke({color: W, width: 26}).ellipse(0, 0, rx + 10, r + 10).stroke({color: 0xD9A15E, width: 17})
        .ellipse(0, 0, rx + 4, r + 4).stroke({color: 0xF2C88A, width: 4, alpha: 0.8}).ellipse(0, 0, rx - 2, r - 2).stroke({color: W, width: 6})
        .ellipse(-rx * 0.35, -r * 0.55, rx * 0.25, r * 0.22).stroke({color: 0xFFFFFF, width: 5, alpha: 0.18});
      for (let k = 0; k < 22; k++) { const t = k / 22 * Math.PI * 2, q = 0.07, x0 = Math.cos(t - q) * (rx - 8), y0 = Math.sin(t - q) * (r - 8), x1 = Math.cos(t + q) * (rx - 8), y1 = Math.sin(t + q) * (r - 8);   // puntadas de estambre en la tela
        fr.moveTo(x0, y0).lineTo(x1, y1).stroke({color: cGlow, width: 4, alpha: 0.85, cap: 'round'}); }
      for (let k = 0; k < 7; k++) { const t = -1.9 + k * 0.32; fr.moveTo(Math.cos(t) * (rx + 3), Math.sin(t) * (r + 3)).lineTo(Math.cos(t + 0.12) * (rx + 17), Math.sin(t + 0.12) * (r + 17)).stroke({color: 0xB07A3E, width: 2.5, alpha: 0.7}); }  // veta
      fr.roundRect(-15, -r - 40, 30, 30, 6).fill(0xE8B83A).stroke({color: 0x3A2208, width: 5}).rect(-15, -r - 30, 30, 4).fill({color: 0x8A5A10, alpha: 0.6})
        .circle(0, -r - 52, 13).fill(0xF4CF5A).stroke({color: 0x3A2208, width: 5}).moveTo(-7, -r - 52).lineTo(7, -r - 52).stroke({color: 0x8A5A10, width: 4});
      // chispitas que salen por la cara de salida (+x local): se lee hacia dónde escupe
      const motes = []; for (let k = 0; k < 7; k++) { const m = new Sprite(lampGlowTex); m.anchor.set(0.5); m.blendMode = 'add'; m.tint = k % 2 ? cGlow : 0xFFFFFF; motes.push({sp: m, t: k / 7, v: (Math.random() - 0.5) * 1.4, s: 0.09 + Math.random() * 0.08}); }
      sp.addChild(gl, ov, ...motes.map(m => m.sp), fr);
      actors.addChildAt(sp, 0); roomSp.push(sp);
      portals.push({x, y, r, rx, a, sp, rot, ov, eye, gl, motes, pulse: 0, i});
    });
  }
  function animPortals(dt) {
    // zumbido suave cuando el gato en vuelo pasa cerca de un aro (más fuerte entre más cerca)
    if (flying && !flying.fade && portals.length) { const q = flying.body.position; let dm = Infinity; for (const P of portals) dm = Math.min(dm, Math.hypot(q.x - P.x, q.y - P.y));
      if (dm < 650) SFX.portHum(1 - dm / 650 * 0.8); }
    for (const P of portals) { P.pulse = Math.max(0, P.pulse - dt * 2.2); P.spinK = Math.min(1, (P.spinK ?? 1) + dt * 1.6); if (P.frz) continue; const pu = Math.sin(P.pulse * Math.PI) * P.pulse;
      const K = P.aimK || 0, br = K * (0.04 + 0.03 * Math.sin(time * 9 + P.i));   // apuntado: gira, brilla y "respira"
      P.rot.rotation -= dt * (2.2 + P.pulse * 9 + K * 7); P.eye.alpha = 0.55 + Math.sin(time * 4 + P.i) * 0.15 + P.pulse * 0.45 + K * 0.4; P.gl.alpha = 0.5 + Math.sin(time * 2.3 + P.i) * 0.08 + P.pulse * 0.5 + K * 0.35;
      P.eye.scale.set(P.r * 0.9 / 60 * (1 + K * 0.8)); P.gl.scale.set(P.rx * 3.4 / 60 * (1 + K * 0.9), P.r * 2.6 / 60 * (1 + K * 0.5));
      P.ov.scale.y = 1 + pu * 0.18 + br; P.ov.scale.x = P.rx / P.r * (1 + pu * 0.3 + br);
      const suck = P === stgOn ? K : 0;   // el aro apuntado aspira sus chispitas hacia el centro (en vez de escupirlas)
      for (const m of P.motes) { m.t += dt * (0.6 + K * 0.8); if (m.t > 1) { m.t -= 1; m.v = (Math.random() - 0.5) * 1.4; }
        const tt = suck > 0.5 ? 1 - m.t : m.t, rr = suck > 0.5 ? 1.25 : 0.95;
        m.sp.position.set(tt * P.r * rr, m.v * P.r * 0.55 * (suck > 0.5 ? tt * 1.4 : 1 - tt * 0.6)); m.sp.alpha = Math.sin(m.t * Math.PI) * (0.9 + K * 0.1); m.sp.scale.set(m.s * (1 - tt * 0.5) * (1 + K * 0.5)); } }
  }
  // en cada paso de física: ¿algo entró a un aro? → sale por su pareja (se ignora el aro de salida hasta que el objeto salga de él)
  function portalStep() {
    if (portals.length < 2) return;
    const objs = [], tied = new Set(ropes.filter(r => !r.cut).map(r => r.d));
    if (flying && !flying.loop && !flying.exploded && !flying.fade) objs.push({b: flying.body, f: flying});
    for (const d of dyn) if (!d.dead && !d.ride && !d.patrol && !tied.has(d) && !d.body.isSleeping && !d.body.isStatic) objs.push({b: d.body, d});
    for (const o of objs) { const b = o.b, p = b.position;
      if (b.portSkip) { const S = b.portSkip; if (Math.hypot(p.x - S.x, p.y - S.y) > S.r * 1.15) b.portSkip = null; }
      const size = Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y);
      for (const P of portals) { if (P === b.portSkip || P.frz || portals[P.i ^ 1]?.frz || size > P.r * 1.7) continue;
        const dx = p.x - P.x, dy = p.y - P.y, ca = Math.cos(P.a), sa = Math.sin(P.a), u = dx * ca + dy * sa, v = -dx * sa + dy * ca;
        if ((u / (P.rx * 0.8 + size * 0.15)) ** 2 + (v / (P.r * 0.85)) ** 2 > 1) continue;
        const Q = portals[P.i ^ 1]; if (!Q) continue;
        const vel = b.velocity, s = Math.max(Math.hypot(vel.x, vel.y), 3), va = Math.atan2(vel.y, vel.x);
        let phi = Math.atan2(Math.sin(va - P.a - Math.PI), Math.cos(va - P.a - Math.PI)); if (Math.abs(phi) > Math.PI / 2) phi = Math.sign(phi) * Math.PI - phi;   // entró por atrás: como si fuera por delante
        phi = Math.max(-0.45, Math.min(0.45, phi * 0.5));   // los aros "enderezan" el tiro (más fácil de leer y de apuntar)
        const out = Q.a + phi, vv = -v * 0.4;   // rotación pura: lo que entra ladeado sale ladeado igual
        Sleeping.set(b, false);
        Body.setPosition(b, {x: Q.x - Math.sin(Q.a) * vv + Math.cos(Q.a) * Q.rx * 0.3, y: Q.y + Math.cos(Q.a) * vv + Math.sin(Q.a) * Q.rx * 0.3});
        Body.setVelocity(b, {x: Math.cos(out) * s, y: Math.sin(out) * s}); Body.setAngle(b, b.angle + out - va);
        b.portSkip = Q; P.pulse = Q.pulse = 1;
        fx.burst('star', P.x, P.y, 7, 380, {size: 0.7, life: 0.5, drag: 3}); fx.burst('star', Q.x, Q.y, 10, 520, {size: 0.8, life: 0.6, drag: 3}); SFX.warp();
        if (o.f) { o.f.warpT = 0.25; if (cam.mode === 'follow') cam.punch(0.04); }
        if (o.d && o.d.mat === 'mouse' && !o.d.warped) { o.d.warped = true; o.d.hurt = 0.4; say(o.d, ['¡WIIII!', '¡¿QUÉ PASÓ?!', '¡MAREO!'][Math.floor(Math.random() * 3)], 1.2, 0.72); }
        portLog.push({t: +time.toFixed(2), from: P.i, to: Q.i, who: o.f ? 'cat' : o.d.mat, s: +s.toFixed(1), out: +out.toFixed(2)});
        break; } }
  }
  // ARO CONGELADO (VENTISCA): el remolino de estambre se frena y queda atrapado bajo una lámina de hielo (como charco congelado dentro
  // del bastidor) → ya NO teletransporta: es un disco sólido y resbaloso. Los aros van en PAREJA: si se congela uno, el frío "viaja por
  // el túnel" y su pareja se congela también; si truenas uno (golpe fuerte, dos medianos o explosión cerca), se descongelan los dos.
  let portFrzN = 0; const portFrzLog = [];
  function portOutline(P, k, n = 28) {   // puntos del óvalo del aro en coords de mundo (k = margen)
    const ca = Math.cos(P.a), sa = Math.sin(P.a), pts = [];
    for (let j = 0; j < n; j++) { const q = j / n * Math.PI * 2, u = Math.cos(q) * (P.rx + k), v = Math.sin(q) * (P.r + k); pts.push({x: P.x + u * ca - v * sa, y: P.y + u * sa + v * ca}); }
    return pts;
  }
  function freezePort(P, link) {
    if (P.frz) return; const g = new Graphics(), rx = P.rx - 3, r = P.r - 3;
    // lámina de hielo (local, se gira/aplasta con el aro): velo translúcido, vetas de escarcha desde la orilla, burbujitas atrapadas y brillo
    g.ellipse(0, 0, rx, r).fill({color: 0xDDF3FF, alpha: 0.68}).ellipse(0, 0, rx, r).stroke({color: 0xF4FCFF, width: 7, alpha: 0.9});
    for (let j = 0; j < 9; j++) { const q = j / 9 * Math.PI * 2 + 0.3, L = 0.3 + 0.25 * Math.abs(Math.sin(j * 2.3)), x0 = Math.cos(q) * rx * 0.95, y0 = Math.sin(q) * r * 0.95;
      const x1 = Math.cos(q) * rx * (0.95 - L), y1 = Math.sin(q) * r * (0.95 - L); g.moveTo(x0, y0).lineTo(x1, y1);
      const xm = (x0 + x1) / 2, ym = (y0 + y1) / 2; g.moveTo(xm, ym).lineTo(xm + Math.cos(q + 2.4) * rx * 0.13, ym + Math.sin(q + 2.4) * r * 0.13); }
    g.stroke({color: 0xFFFFFF, width: 2.5, alpha: 0.8, cap: 'round'});
    for (let j = 0; j < 6; j++) { const q = j * 2.1 + 0.5, d = 0.25 + 0.45 * ((j * 37) % 10) / 10; g.circle(Math.cos(q) * rx * d, Math.sin(q) * r * d, 2.5 + (j % 3) * 1.5).stroke({color: 0xFFFFFF, width: 1.5, alpha: 0.7}); }
    g.poly([-rx * 0.55, -r * 0.5, -rx * 0.2, -r * 0.78, -rx * 0.02, -r * 0.7, -rx * 0.42, -r * 0.3]).fill({color: 0xFFFFFF, alpha: 0.4});
    g.poly([rx * 0.15, r * 0.35, rx * 0.4, r * 0.15, rx * 0.46, r * 0.24, rx * 0.22, r * 0.46]).fill({color: 0xFFFFFF, alpha: 0.25});
    const cg = new Graphics(); g.addChild(cg); g.alpha = 0; P.sp.addChildAt(g, P.sp.getChildIndex(P.ov) + 1);
    // nieve sobre la orilla de ARRIBA del bastidor y carambanitos colgando de la de ABAJO (en coords de mundo: sirve para cualquier giro)
    const cap = new Graphics(), O = portOutline(P, 22, 36).map(p => ({x: p.x - P.x, y: p.y - P.y})), top = Math.min(...O.map(p => p.y)), bot = Math.max(...O.map(p => p.y)), hh = bot - top;
    const up = O.filter(p => p.y < top + hh * 0.13).sort((a, b) => a.x - b.x);
    if (up.length > 1) { cap.moveTo(up[0].x, up[0].y); for (const p of up) cap.lineTo(p.x, p.y - 4); cap.stroke({color: 0x9FD4F0, width: 22, cap: 'round', join: 'round'});
      cap.moveTo(up[0].x, up[0].y); for (const p of up) cap.lineTo(p.x, p.y - 4); cap.stroke({color: 0xFFFFFF, width: 17, cap: 'round', join: 'round'});
      for (let j = 0; j < up.length; j += 2) cap.circle(up[j].x, up[j].y - 9, 8 + (j % 3) * 2).fill(0xFFFFFF); }
    const dn = O.filter(p => p.y > bot - hh * 0.08).sort((a, b) => a.x - b.x);
    dn.forEach((p, j) => { if (j % 2) return; const L = 16 + ((j * 7) % 3) * 9; cap.poly([p.x - 6, p.y - 6, p.x + 6, p.y - 6, p.x, p.y + L]).fill({color: 0xDDF6FF}).stroke({color: 0x5FA8D8, width: 2}); });
    const crW = new Graphics(); cap.addChild(crW); cap.position.set(P.x, P.y); cap.alpha = 0; actors.addChild(cap); roomSp.push(cap);
    // cuerpo sólido: el óvalo del aro (convexo) → lo que llega rebota en el hielo
    const body = Bodies.fromVertices(P.x, P.y, [portOutline(P, -4, 16)], {isStatic: true, friction: 0.04, restitution: 0.3, label: 'portIce'});
    Body.setPosition(body, {x: P.x, y: P.y}); body.portP = P; Composite.add(engine.world, body); shelves.push(body);
    P.frz = {t: 0, g, cap, cg: crW, cr: 0, body, spin: 2.2 + (P.aimK || 0) * 7, link: !!link}; P.aimK = 0; P.pulse = 0.6; portFrzN++; portFrzLog.push([P.i, link ? 'pareja' : 'viento']);
    fx.burst('snow', P.x, P.y - P.r * 0.6, 7, 200, {up: 90, g: 120, drag: 2, life: 0.9, size: 0.8}); fx.burst('flake', P.x, P.y, 4, 220, {up: 120, g: 150, drag: 2, life: 0.9, size: 0.6});
    fx.ring(P.x, P.y, P.r * 1.2, 0xE6F8FF, 0.3); SFX.portFreeze(); SFX.freeze(0.95);
    const Q = portals[P.i ^ 1]; if (Q && !Q.frz && !Q.thawing) Q.frzAt = time + 0.35;   // el frío viaja por el túnel a su pareja
  }
  function crackPort(P, k, sx, sy) {
    const Z = P.frz; if (!Z || Z.out) return; Z.cr += k > 0.7 ? 2 : 1; if (Z.cr >= 2) return thawPort(P);
    const cx = sx - P.x, cy = sy - P.y;
    for (let j = 0; j < 5; j++) { let a = Math.atan2(-cy, -cx) + (j - 2) * 0.7 + Math.random() * 0.3, x = cx, y = cy; Z.cg.moveTo(x, y);
      for (let s = 0; s < 3; s++) { a += (Math.random() - 0.5) * 0.9; x += Math.cos(a) * 20; y += Math.sin(a) * 20; Z.cg.lineTo(x, y); } }
    Z.cg.stroke({color: 0x4F8FC0, width: 6, alpha: 0.7}); Z.cg.stroke({color: 0xFFFFFF, width: 3, alpha: 0.95}); fx.burst('ice', sx, sy, 5, 280, {up: 120, size: 0.5, life: 0.6, drag: 1}); SFX.iceBreak(); P.pulse = 0.4;
  }
  function thawPort(P, chain) {
    const Z = P.frz; if (!Z || Z.out) return; Z.out = true; P.frz = null; P.thaw = (P.thaw || 0) + 1; P.thawing = true; portFrzLog.push(['roto', P.i, chain ? 'cadena' : 'hielo']);
    fx.burst('ice', P.x, P.y, Math.round(10 + P.r / 15), 560, {up: 220, size: 0.75, life: 0.9, drag: 0.8});
    fx.burst('flake', P.x, P.y, 6, 280, {up: 160, g: 200, drag: 2, life: 0.9, size: 0.6}); fx.burst('star', P.x, P.y, 10, 480, {size: 0.8, life: 0.6, drag: 3});
    fx.ring(P.x, P.y, P.r * 1.4, 0xE6F8FF, 0.32); SFX.iceBreak(); SFX.portThaw(); cam.shake(chain ? 3 : 5);
    Z.g.destroy({children: true}); Z.cap.destroy({children: true}); const k = roomSp.indexOf(Z.cap); if (k >= 0) roomSp.splice(k, 1);
    Composite.remove(engine.world, Z.body); const j = shelves.indexOf(Z.body); if (j >= 0) shelves.splice(j, 1);
    P.rot.tint = 0xFFFFFF; P.pulse = 1; P.spinK = 0;   // el remolino arranca de cero con un jalón
    const Q = portals[P.i ^ 1]; if (Q && Q.frz && !chain) Q.thawAt = time + 0.3; if (Q) Q.frzAt = null;
  }
  function animPortFrz(dt) {
    for (const P of portals) {
      if (P.frzAt != null && time >= P.frzAt) { P.frzAt = null; if (!P.frz) freezePort(P, true); }
      if (P.thawAt != null && time >= P.thawAt) { P.thawAt = null; if (P.frz) thawPort(P, true); }
      if (P.thawing && !P.frz && (P.spinK ?? 1) >= 1) P.thawing = false;
      const Z = P.frz; if (!Z) continue; Z.t += dt; const a = Math.min(1, Z.t / 0.35); Z.g.alpha = a; Z.cap.alpha = a;
      Z.spin *= Math.exp(-dt * 4); P.rot.rotation -= dt * Z.spin;   // el remolino se frena hasta quedarse quieto (atrapado)
      const fl = Math.max(0, 1 - Z.t / 0.3), c = Math.round(150 + 105 * fl); P.rot.tint = (c << 16) | (Math.round(190 + 65 * fl) << 8) | 255;
      P.eye.alpha = 0.12 + 0.5 * fl; P.gl.tint = 0xBFE8FF; P.gl.alpha = 0.22 + 0.3 * fl; for (const m of P.motes) m.sp.alpha = 0;
      P.ov.scale.set(P.rx / P.r, 1); P.eye.scale.set(P.r * 0.9 / 60);
      if (Math.random() < dt * 1.5) { const q = portOutline(P, -P.r * 0.4, 12)[Math.floor(Math.random() * 12)]; fx.burst('star', q.x, q.y, 1, 20, {up: 10, g: 0, drag: 3, life: 0.45, size: 0.3, tint: 0xEAF8FF}); }   // destellos de escarcha
    }
  }
  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, P = A.portP || B.portP; if (!P || !P.frz) continue;
      const o = A.portP ? B : A; if (o.isStatic) continue;
      const n = pr.collision.normal, closing = Math.abs(o.velocity.x * n.x + o.velocity.y * n.y); if (closing < 3) continue;
      const k = Math.min(1, closing / 16) * (o.label === 'icicle' ? 0.5 : 1), sp = pr.collision.supports?.[0] || o.position; P.frz.hit = (P.frz.hit || 0) + 1; portFrzLog.push(['golpe', P.i, o.label, +closing.toFixed(1), Math.round(sp.x), Math.round(sp.y)]); P.pulse = Math.max(P.pulse, 0.25);
      SFX.clink(0.3 + 0.5 * k); fx.burst('snow', sp.x, sp.y, Math.round(2 + 4 * k), 200, {up: 100, g: 200, drag: 2, life: 0.6, size: 0.6});
      if (k > 0.35) crackPort(P, k, sp.x, sp.y);
      if (o.label === 'cat' && flying && o === flying.body && P.frz && time - (sayT.pfz || -9) > 4) {   // el gato rebota en el aro congelado → un ratón se burla
        const ms = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.zz && !d.ride); if (ms.length) { sayT.pfz = time;
          const d = ms.sort((a, b) => Math.hypot(a.body.position.x - P.x, a.body.position.y - P.y) - Math.hypot(b.body.position.x - P.x, b.body.position.y - P.y))[0];
          d.laugh = Math.max(d.laugh || 0, 1.2); say(d, ['¡JA! ¡ATAJO\nCERRADO!', '¡SE CONGELÓ\nEL ARO! ¡JA!', '¡PUERTA\nDE HIELO!'][Math.floor(Math.random() * 3)], 1.5, 0.75); } }
    }
  });
  // ASPAS CONGELADAS (VENTISCA): ventilador / molino / hélice se cubren de hielo, se frenan rechinando y se TRABAN (quedan quietas:
  // ya no barren nada, son repisa resbalosa). Al quedarse quietas les cae nieve encima y les cuelgan carambanitos. Un golpe medio
  // las cuartea; uno fuerte (o dos) o una explosión truena el hielo → el motor vuelve a arrancar (SFX.spinRev) y aceleran poco a poco.
  let spinFrzN = 0; const spinFrzLog = [];
  const SPIN_STOP = 0.7;
  function spinPolys(m) {   // polígonos (coords locales de m.sp) de cada pieza física de las aspas
    const b = m.body, c = Math.cos(-b.angle), s = Math.sin(-b.angle);
    return (b.parts.length > 1 ? b.parts.slice(1) : [b]).map(q => q.vertices.map(v => { const x = v.x - m.x0, y = v.y - m.y0; return {x: x * c - y * s, y: x * s + y * c}; }));
  }
  function freezeSpin(m) {
    if (m.frz) return; const g = new Graphics();
    for (const P of spinPolys(m)) { const cx = P.reduce((a, p) => a + p.x, 0) / P.length, cy = P.reduce((a, p) => a + p.y, 0) / P.length, E = P.flatMap(p => [cx + (p.x - cx) * 1.1 + Math.sign(p.x - cx) * 3, cy + (p.y - cy) * 1.25 + Math.sign(p.y - cy) * 3]);
      g.poly(E).fill({color: 0xDFF4FF, alpha: 0.55}).stroke({color: 0xF4FCFF, width: 5, alpha: 0.9}); g.poly(E).stroke({color: 0x7FC0E8, width: 2}); }
    const hr = (m.body.parts.find(q => q.circleRadius)?.circleRadius || 20) * 1.15;   // cubo del eje
    g.circle(0, 0, hr).fill({color: 0xDFF4FF, alpha: 0.5}).stroke({color: 0xF4FCFF, width: 4});
    const cg = new Graphics(), dg = new Graphics(); g.addChild(cg, dg); g.alpha = 0; m.sp.addChild(g);
    m.frz = {t: 0, g, cg, dg, cr: 0, sk0: m.spK ?? 1, dressed: false}; m.aimK = 0; if (m.blur) m.blur.visible = false; if (m.lamp) m.lamp.alpha = 0;
    m.body.friction = 0.05; for (const q of m.body.parts) q.friction = 0.05; spinFrzN++; spinFrzLog.push([movers.indexOf(m), m.kind]);
    fx.burst('snow', m.x0, m.y0, 8, 220, {up: 90, g: 120, drag: 2, life: 0.9, size: 0.8}); fx.burst('flake', m.x0, m.y0, 4, 260, {up: 120, g: 150, drag: 2, life: 0.9, size: 0.6});
    SFX.freeze(0.9); setTimeout(() => SFX.spinJam(), 80);
  }
  function frostEdges(g, P, down) {   // polígono local P: nieve en orillas que miran ARRIBA (mundo), carambanitos en las que miran ABAJO
    const cx = P.reduce((s, p) => s + p.x, 0) / P.length, cy = P.reduce((s, p) => s + p.y, 0) / P.length;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], ex = q.x - p.x, ey = q.y - p.y, L = Math.hypot(ex, ey); if (L < 4) continue;
      let nx = ey / L, ny = -ex / L; if (nx * ((p.x + q.x) / 2 - cx) + ny * ((p.y + q.y) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
      const dn = nx * down.x + ny * down.y;   // >0: la orilla mira abajo (mundo)
      if (dn < -0.55) { g.moveTo(p.x - nx * 2, p.y - ny * 2).lineTo(q.x - nx * 2, q.y - ny * 2).stroke({color: 0x9FD4F0, width: 15, cap: 'round'}).moveTo(p.x, p.y).lineTo(q.x, q.y).stroke({color: 0xFFFFFF, width: 11, cap: 'round'});
        for (let u = 12; u < L - 6; u += 26) g.circle(p.x + ex * u / L - nx * 4, p.y + ey * u / L - ny * 4, 6).fill(0xFFFFFF); }
      else if (dn > 0.55) for (let u = 10; u < L - 4; u += 30) { const bx = p.x + ex * u / L, by = p.y + ey * u / L, tx = ex / L, ty = ey / L, len = 14 + ((u * 13) % 3) * 8;
        g.poly([bx - tx * 6, by - ty * 6, bx + tx * 6, by + ty * 6, bx + down.x * len, by + down.y * len]).fill({color: 0xDDF6FF}).stroke({color: 0x5FA8D8, width: 2}); } }
  }
  function dressSpin(m) {   // ya trabadas: nieve en las orillas que miran ARRIBA y carambanitos en las que miran ABAJO (en el mundo)
    const Z = m.frz, g = Z.dg, a = m.body.angle, down = {x: Math.sin(a), y: Math.cos(a)};   // (0,1) del mundo en coords locales
    for (const P of spinPolys(m)) frostEdges(g, P, down);
    Z.dressed = true; fx.burst('snow', m.x0, m.y0 - 20, 5, 120, {up: 60, g: 200, drag: 2, life: 0.7, size: 0.6}); SFX.freeze(1.15);
  }
  function crackSpin(m, k, sx, sy) {
    const Z = m.frz; if (!Z) return; Z.cr += k > 0.7 ? 2 : 1; if (Z.cr >= 2) return thawSpin(m);
    const a = m.body.angle, c = Math.cos(-a), s = Math.sin(-a), lx = (sx - m.x0) * c - (sy - m.y0) * s, ly = (sx - m.x0) * s + (sy - m.y0) * c;
    for (let j = 0; j < 5; j++) { let an = j / 5 * Math.PI * 2 + Math.random() * 0.5, x = lx, y = ly; Z.cg.moveTo(x, y);
      for (let t = 0; t < 3; t++) { an += (Math.random() - 0.5) * 0.9; x += Math.cos(an) * 17; y += Math.sin(an) * 17; Z.cg.lineTo(x, y); } }
    Z.cg.stroke({color: 0x4F8FC0, width: 6, alpha: 0.7}); Z.cg.stroke({color: 0xFFFFFF, width: 3, alpha: 0.95});
    fx.burst('ice', sx, sy, 5, 280, {up: 120, size: 0.5, life: 0.6, drag: 1}); SFX.iceBreak(); m.jolt = Math.max(m.jolt || 0, 0.35);
  }
  function thawSpin(m) {
    const Z = m.frz; if (!Z) return; m.frz = null; m.thaw = (m.thaw || 0) + 1; m.spK = 0; spinFrzLog.push(['roto', movers.indexOf(m)]);
    fx.burst('ice', m.x0, m.y0, Math.round(8 + m.R / 25), 600, {up: 220, size: 0.75, life: 0.9, drag: 0.8}); fx.burst('flake', m.x0, m.y0, 6, 300, {up: 160, g: 200, drag: 2, life: 0.9, size: 0.6});
    fx.ring(m.x0, m.y0, m.R * 1.1, 0xE6F8FF, 0.3); SFX.iceBreak(); SFX.spinRev(m.kind); cam.shake(5); m.revT = 0; m.jolt = 0.6;
    Z.g.destroy({children: true}); m.sp.tint = 0xFFFFFF; m.body.friction = 0.6; for (const q of m.body.parts) q.friction = 0.6;
  }
  function animSpinFrz(dt) {
    for (const m of movers) { if (!m.spin) continue;
      if (!m.frz) { if (m.spK != null && m.spK < 1) m.spK = Math.min(1, m.spK + dt / 1.3); continue; }   // tras descongelar: acelera poco a poco
      const Z = m.frz; Z.t += dt; Z.g.alpha = Math.min(1, Z.t / 0.3); const fl = Math.max(0, 1 - Z.t / 0.3); m.sp.tint = (Math.round(195 + 60 * fl) << 16) | (Math.round(228 + 27 * fl) << 8) | 255; if (m.blur) m.blur.visible = false; if (m.lamp) m.lamp.alpha = 0; m.aimK = 0;
      if (!Z.dressed && Z.t >= SPIN_STOP + 0.05) dressSpin(m);
      if (Z.t < SPIN_STOP && Math.random() < dt * 10) { const a = Math.random() * Math.PI * 2, r = m.R * (0.5 + Math.random() * 0.5);   // raspones de escarcha mientras se frena
        fx.burst('snow', m.x0 + Math.cos(a) * r, m.y0 + Math.sin(a) * r, 1, 160, {up: 40, g: 200, drag: 2, life: 0.5, size: 0.5}); }
      if (Math.random() < dt * 1.2) { const a = Math.random() * Math.PI * 2, r = m.R * Math.random(); fx.burst('star', m.x0 + Math.cos(a) * r, m.y0 + Math.sin(a) * r, 1, 20, {up: 10, g: 0, drag: 3, life: 0.45, size: 0.3, tint: 0xEAF8FF}); }
    }
  }
  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, m = A.mover || B.mover; if (!m || !m.frz || !m.spin) continue;
      const o = A.mover ? B : A; if (o.isStatic) continue;
      const n = pr.collision.normal, closing = Math.abs(o.velocity.x * n.x + o.velocity.y * n.y); if (closing < 3) continue;
      const k = Math.min(1, closing / 16) * (o.label === 'icicle' ? 0.5 : 1), sp = pr.collision.supports?.[0] || o.position; m.frz.hit = (m.frz.hit || 0) + 1;
      spinFrzLog.push(['golpe', movers.indexOf(m), o.label, +closing.toFixed(1)]);
      SFX.clink(0.3 + 0.5 * k); fx.burst('snow', sp.x, sp.y, Math.round(2 + 4 * k), 200, {up: 100, g: 200, drag: 2, life: 0.6, size: 0.6});
      if (k > 0.35) crackSpin(m, k, sp.x, sp.y);
    }
  });
  // PLATAFORMAS CONGELADAS (VENTISCA): noria, elevador, carrito, montacargas y balancín motorizado se cubren de hielo y su
  // reloj se frena rechinando hasta quedar TRABADOS donde iban (la noria deja de girar y apaga sus foquitos, el balancín se
  // queda ladeado). El piso queda RESBALOSO (lo de encima se patina si está ladeado). Golpe medio cuartea; fuerte/explosión
  // truena el hielo → el motor arranca (rechinido) y acelera poco a poco. Una noria es UNA pieza: sus canastillas van juntas.
  let liftFrzN = 0; const liftFrzLog = [];
  const LIFT_STOP = 0.8;
  const liftK = m => m.frz ? m.frz.sk0 * Math.max(0, 1 - m.frz.t / LIFT_STOP) ** 1.5 : m.lK ?? 1;
  const liftGrp = m => m.grp || [m];
  function liftPoly(m) {   // polígono del cuerpo en coords locales del sprite (el sprite gira con el cuerpo en el balancín)
    const b = m.body, P = b.position, c = Math.cos(-b.angle), s = Math.sin(-b.angle);
    return b.vertices.map(v => { const x = v.x - P.x, y = v.y - P.y; return {x: x * c - y * s, y: x * s + y * c}; });
  }
  function freezeLift(m0) {
    const G = liftGrp(m0); if (G.every(m => m.fall || m.frz)) return;
    const Z0 = {cr: 0, hit: 0};   // grietas/golpes compartidos por toda la noria
    for (const m of G) { if (m.frz || m.fall) continue; const g = new Graphics(), P = liftPoly(m), cx = 0, cy = 0;
      const E = P.flatMap(p => [cx + p.x * 1.04 + Math.sign(p.x) * 5, cy + p.y * 1.12 + Math.sign(p.y) * 5]);
      g.poly(E).fill({color: 0xDFF4FF, alpha: 0.5}).stroke({color: 0xF4FCFF, width: 5, alpha: 0.9}); g.poly(E).stroke({color: 0x7FC0E8, width: 2});
      const w = (Math.max(...P.map(p => p.x)) - Math.min(...P.map(p => p.x))) / 2;
      for (let k = 0; k < 3; k++) { const x = -w * 0.7 + k * w * 0.6 + 10, y = -4; g.moveTo(x, y).lineTo(x + 22, y - 8).stroke({color: 0xFFFFFF, width: 3, alpha: 0.7, cap: 'round'}); }   // brillos
      const cg = new Graphics(), dg = new Graphics(); g.addChild(cg, dg); g.alpha = 0; m.sp.addChild(g);
      m.frz = {t: 0, g, cg, dg, sk0: m.lK ?? 1, dressed: false, Z: Z0, fr: m.body.friction}; m.aimK = 0; m.body.friction = 0.05; }
    if (G[0].wc) G[0].wc.tint = 0xC8E6FF;
    liftFrzN++; liftFrzLog.push([movers.indexOf(G[0]), liftKind(G[0])]);
    const q = m0.whl ? {x: m0.whl.CX, y: m0.whl.CY} : m0.body.position;
    fx.burst('snow', q.x, q.y, 8, 220, {up: 90, g: 120, drag: 2, life: 0.9, size: 0.8}); fx.burst('flake', q.x, q.y, 4, 260, {up: 120, g: 150, drag: 2, life: 0.9, size: 0.6});
    SFX.freeze(0.85); setTimeout(() => SFX.spinJam(), 80);
    // el ratón que va montado se queja de quedarse atorado allá arriba
    const on = G.flatMap(m => liftRiders(m)); if (on.length && time - (sayT.lfz ?? -9) > 3) { sayT.lfz = time; const o = on[Math.floor(Math.random() * on.length)];
      setTimeout(() => { if (!o.dead) { o.hurt = Math.max(o.hurt || 0, 0.5); say(o, m0.whl ? ['¡ME QUEDÉ\nATORADO\nALLÁ ARRIBA!', '¡SE PARÓ\nLA RUEDA!\n¡BRRR!'] : m0.rot ? ['¡QUE NO\nME RESBALE!', '¡ESTÁ\nPATINOSO!'] : ['¡SE ATORÓ!\n¡BRRR!', '¡YA NO\nBAJA!'], 1.6, 0.75); SFX.chatter(); } }, 900); }
  }
  function dressLift(m) {
    const Z = m.frz, a = m.body.angle + (m.whl ? m.sp.rotation : 0); frostEdges(Z.dg, liftPoly(m), {x: Math.sin(a), y: Math.cos(a)});
    Z.dressed = true; const q = m.body.position; fx.burst('snow', q.x, q.y - 30, 4, 120, {up: 60, g: 200, drag: 2, life: 0.7, size: 0.6});
  }
  function crackLift(m, k, sx, sy) {
    const Z = m.frz; if (!Z) return; Z.Z.cr += k > 0.7 ? 2 : 1; if (Z.Z.cr >= 2) return thawLift(m);
    const b = m.body, a = b.angle + (m.whl ? m.sp.rotation : 0), c = Math.cos(-a), s = Math.sin(-a), lx = (sx - b.position.x) * c - (sy - b.position.y) * s, ly = (sx - b.position.x) * s + (sy - b.position.y) * c;
    for (let j = 0; j < 5; j++) { let an = j / 5 * Math.PI * 2 + Math.random() * 0.5, x = lx, y = ly; Z.cg.moveTo(x, y);
      for (let t = 0; t < 3; t++) { an += (Math.random() - 0.5) * 0.9; x += Math.cos(an) * 17; y += Math.sin(an) * 17; Z.cg.lineTo(x, y); } }
    Z.cg.stroke({color: 0x4F8FC0, width: 6, alpha: 0.7}); Z.cg.stroke({color: 0xFFFFFF, width: 3, alpha: 0.95});
    fx.burst('ice', sx, sy, 5, 280, {up: 120, size: 0.5, life: 0.6, drag: 1}); SFX.iceBreak(); for (const o of liftGrp(m)) o.jolt = Math.max(o.jolt || 0, 0.35);
    liftFrzLog.push(['cuartea', movers.indexOf(m)]);
  }
  function thawLift(m0) {
    const G = liftGrp(m0); liftFrzLog.push(['roto', movers.indexOf(G[0])]);
    for (const m of G) { const Z = m.frz; if (!Z) continue; m.frz = null; m.thaw = (m.thaw || 0) + 1; m.lK = 0; const q = m.body.position;
      fx.burst('ice', q.x, q.y, 9, 560, {up: 220, size: 0.7, life: 0.9, drag: 0.8}); fx.burst('flake', q.x, q.y, 4, 300, {up: 160, g: 200, drag: 2, life: 0.9, size: 0.6});
      Z.g.destroy({children: true}); m.sp.tint = 0xFFFFFF; m.body.friction = Z.fr ?? 0.9; m.jolt = 0.6; m.revT = 0; }
    const L = G[0]; if (L.wc) L.wc.tint = 0xFFFFFF;
    const q = m0.body.position; fx.ring(q.x, q.y, 160, 0xE6F8FF, 0.3); SFX.iceBreak(); setTimeout(() => SFX.liftSqueal(liftKind(L)), 120); cam.shake(5);
  }
  function animLiftFrz(dt) {
    for (const m of movers) { if (m.spin) continue;
      if (!m.frz) { if (m.lK != null && m.lK < 1) m.lK = Math.min(1, m.lK + dt / 1.3); continue; }
      const Z = m.frz; Z.t += dt; Z.g.alpha = Math.min(1, Z.t / 0.3); const fl = Math.max(0, 1 - Z.t / 0.3); m.sp.tint = (Math.round(195 + 60 * fl) << 16) | (Math.round(228 + 27 * fl) << 8) | 255; m.aimK = 0;
      if (!Z.dressed && Z.t >= LIFT_STOP + 0.05 && !m.fall) dressLift(m);
      const q = m.body.position, B = m.body.bounds;
      if (Z.t < LIFT_STOP && Math.random() < dt * 8) fx.burst('snow', B.min.x + Math.random() * (B.max.x - B.min.x), B.min.y, 1, 140, {up: 40, g: 200, drag: 2, life: 0.5, size: 0.5});   // raspones mientras se frena
      if (Math.random() < dt * 1.1) fx.burst('star', B.min.x + Math.random() * (B.max.x - B.min.x), q.y, 1, 20, {up: 10, g: 0, drag: 3, life: 0.45, size: 0.3, tint: 0xEAF8FF});
    }
  }
  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, mA = A.mover || A.parent?.mover, mB = B.mover || B.parent?.mover, m = mA || mB;
      if (!m || !m.frz || m.spin || m.fall) continue; const o = mA ? B : A; if (o.isStatic) continue;
      const n = pr.collision.normal, closing = Math.abs(o.velocity.x * n.x + o.velocity.y * n.y); if (closing < 3) continue;
      const k = Math.min(1, closing / 16) * (o.label === 'icicle' ? 0.5 : 1), sp = pr.collision.supports?.[0] || o.position; m.frz.Z.hit++;
      liftFrzLog.push(['golpe', movers.indexOf(m), o.label, +closing.toFixed(1)]);
      SFX.clink(0.3 + 0.5 * k); fx.burst('snow', sp.x, sp.y, Math.round(2 + 4 * k), 200, {up: 100, g: 200, drag: 2, life: 0.6, size: 0.6});
      if (k > 0.35) crackLift(m, k, sp.x, sp.y);
    }
  });
  // CUERDA CONGELADA (VENTISCA): la cuerda de colgar se pone tiesa de escarcha (capa azul, carambanitos, nieve en el gancho) y QUEBRADIZA:
  // la corta cualquier cosa que la cruce aunque vaya lento, y un golpe al bloque que cuelga la TRUENA cerca del gancho (hielo que se quiebra).
  let ropeFrzN = 0; const ropeFrzLog = [];
  function freezeRope(r) {
    r.frz = {t: 0}; ropeFrzN++; ropeFrzLog.push(ropes.indexOf(r)); const B = ropeEnd(r);
    fx.burst('snow', (r.A.x + B.x) / 2, (r.A.y + B.y) / 2, 5, 160, {up: 60, g: 150, drag: 2, life: 0.8, size: 0.6, w: 20, h: Math.abs(B.y - r.A.y) * 0.8}); SFX.freeze(1.3);
  }
  function snapRope(r, why) {
    if (r.cut) return; const B = ropeEnd(r), u = 0.15 + Math.random() * 0.25, x = r.A.x + (B.x - r.A.x) * u, y = r.A.y + (B.y - r.A.y) * u;
    fx.burst('ice', x, y, 6, 320, {up: 140, size: 0.5, life: 0.7, drag: 1}); fx.burst('flake', x, y, 3, 160, {up: 80, g: 150, drag: 2, life: 0.8, size: 0.5});
    SFX.iceBreak(); ropeFrzLog.push(['truena', ropes.indexOf(r), why]); cutRope(r, u);
  }
  Matter.Events.on(engine, 'collisionStart', ev => {
    if (!ropes.some(r => r.frz && !r.cut)) return;
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB;
      for (const r of ropes) { if (!r.frz || r.cut || r.frz.t < 0.4 || (A !== r.d.body && B !== r.d.body)) continue;
        const n = pr.collision.normal, closing = Math.abs((A.velocity.x - B.velocity.x) * n.x + (A.velocity.y - B.velocity.y) * n.y);
        const o = A === r.d.body ? B : A; if (closing > 3.5 && o.label !== 'icicle') snapRope(r, o.label); } }   // los carámbanos de la propia ventisca no la truenan (si no, el hechizo tira solo lo colgado)
  });
  // ---------- FLORES TRAGONAS (AB2, Jardín: flores que atrapan al pájaro y lo escupen) ----------
  // Nivel o sala: "flowers": [{x, y (altura del CENTRO de la flor), r (radio ~70), a (rad: hacia dónde ESCUPE), v (rapidez mín. de salida, def. 21)}].
  // Una campanilla gigante con ojitos sobre su tallo: lo que le entra a la boca (gato, ratón, roca chica) se lo traga ("glup", cachetes
  // inflados ~0.4 s) y lo escupe con fuerza en su dirección ("¡ptuí!", estirón y pétalos). El gato conserva su poder.
  const flowers = [], flLog = [];
  // TETERA TRAGONA (versión de Cocina de la flor): tetera de peltre azul moteado sobre su parrilla; lo que le cae encima se lo traga
  // (la tapa brinca), hierve y silba (vapor, tiembla, se pone roja) y lo escupe por el PICO con un chorro de vapor.
  // "flowers": [{kind: 'kettle', x, y (altura del CENTRO del cuerpo), r (~90), a (ángulo del pico; −0.5 = arriba-derecha), v}]
  function makeKettle(F, i) {
    const x = F.x, y = GROUND - F.y, r = F.r || 90, a = F.a ?? -0.6, INK = 0x14203A, sx = Math.cos(a) < 0 ? -1 : 1;
    const la = Math.atan2(Math.sin(a), Math.abs(Math.cos(a)));   // ángulo del pico en coordenadas locales (mirando a la derecha)
    const sp = new Container(); sp.position.set(x, y); sp.scale.x = sx;
    const bell = new Container(), g = new Graphics(); bell.position.set(0, r * 0.78); bell.addChild(g); sp.addChild(bell);   // pivote en la base: se aplasta desde abajo
    const Y = v => v - r * 0.78;
    // parrilla de la estufa (fierro negro) debajo
    const base = new Graphics(); base.ellipse(0, r * 0.86, r * 0.95, r * 0.13).fill(0x23232B).stroke({color: 0x0E0E12, width: 4});
    for (const k of [-0.7, 0, 0.7]) base.moveTo(k * r, r * 0.78).lineTo(k * r * 1.1, r * 0.98).stroke({color: 0x0E0E12, width: 7, cap: 'round'});
    base.ellipse(0, r * 0.84, r * 0.6, r * 0.06).fill({color: 0xFF7A2A, alpha: 0}); sp.addChildAt(base, 0);
    const flame = new Graphics(); for (let k = -3; k <= 3; k++) flame.ellipse(k * r * 0.17, r * 0.8, r * 0.05, r * 0.12).fill({color: k % 2 ? 0x5AB0FF : 0x8FD0FF, alpha: 0.85});
    flame.alpha = 0; flame.blendMode = 'add'; sp.addChildAt(flame, 0);
    // pico: tubo que sale del costado y se adelgaza hacia la punta (en la dirección del tiro)
    const ox = r * 0.55, oy = r * 0.15, L = r * 0.95, tx = ox + Math.cos(la) * L, ty = oy + Math.sin(la) * L, nx = -Math.sin(la), ny = Math.cos(la);
    const spout = [ox + nx * r * 0.3, oy + ny * r * 0.3, ox - nx * r * 0.3 - r * 0.05, oy - ny * r * 0.3, tx - nx * r * 0.1, ty - ny * r * 0.1, tx + nx * r * 0.1, ty + ny * r * 0.1].map((v, k) => k % 2 ? Y(v) : v);
    g.poly(spout).fill(0x2F6FC8).stroke({color: INK, width: 5, join: 'round'});
    g.ellipse(tx, Y(ty), r * 0.07, r * 0.12).fill(0x0A1428).stroke({color: INK, width: 3});   // boquita del pico
    // asa de madera arriba
    g.moveTo(-r * 0.55, Y(-r * 0.55)).bezierCurveTo(-r * 0.5, Y(-r * 1.25), r * 0.5, Y(-r * 1.25), r * 0.55, Y(-r * 0.55)).stroke({color: INK, width: r * 0.17, cap: 'round'}).stroke({color: 0x8A5428, width: r * 0.1, cap: 'round'});
    // cuerpo (domo) azul con motitas blancas (peltre)
    g.moveTo(-r * 0.92, Y(r * 0.78)).bezierCurveTo(-r * 1.05, Y(r * 0.1), -r * 0.8, Y(-r * 0.72), 0, Y(-r * 0.76)).bezierCurveTo(r * 0.8, Y(-r * 0.72), r * 1.05, Y(r * 0.1), r * 0.92, Y(r * 0.78)).closePath()
      .fill(0x2F6FC8).stroke({color: INK, width: 6});
    g.moveTo(-r * 0.62, Y(-r * 0.35)).bezierCurveTo(-r * 0.75, Y(-r * 0.05), -r * 0.78, Y(r * 0.3), -r * 0.72, Y(r * 0.55)).stroke({color: 0x7FB4F0, width: r * 0.1, alpha: 0.75, cap: 'round'});   // brillo
    g.moveTo(r * 0.55, Y(r * 0.5)).bezierCurveTo(r * 0.8, Y(r * 0.2), r * 0.82, Y(-r * 0.1), r * 0.7, Y(-r * 0.35)).stroke({color: 0x1A4590, width: r * 0.09, alpha: 0.6, cap: 'round'});   // sombra
    let sd = 7 + i * 13; const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
    for (let k = 0; k < 26; k++) { const u = rnd() * 2 - 1, v = rnd() * 1.3 - 0.6; if (Math.abs(u) > 0.85 - Math.max(0, -v - 0.2) * 0.5) continue; g.circle(u * r, Y(v * r), r * (0.015 + rnd() * 0.025)).fill({color: 0xFFFFFF, alpha: 0.85}); }
    g.roundRect(-r * 0.95, Y(r * 0.66), r * 1.9, r * 0.14, r * 0.07).fill(0xF4F6FA).stroke({color: INK, width: 4});   // ribete blanco de abajo
    g.ellipse(0, Y(-r * 0.74), r * 0.42, r * 0.09).fill(0x0A1428).stroke({color: INK, width: 3});   // boca de la tapa
    // tapa (brinca al tragar, castañetea al hervir)
    const lid = new Graphics(); lid.ellipse(0, 0, r * 0.46, r * 0.13).fill(0x3A80D8).stroke({color: INK, width: 4}).circle(0, -r * 0.14, r * 0.09).fill(0x8A5428).stroke({color: INK, width: 3});
    lid.position.set(0, Y(-r * 0.78)); bell.addChild(lid);
    // carita: ojos (parpadean), cejas pícaras, cachetes que se inflan, y un rubor rojo que sube al hervir
    const eyes = new Graphics(), pup = new Graphics(), lids = new Graphics(), cheeks = new Graphics(), hot = new Graphics();
    hot.moveTo(-r * 0.92, Y(r * 0.78)).bezierCurveTo(-r * 1.05, Y(r * 0.1), -r * 0.8, Y(-r * 0.72), 0, Y(-r * 0.76)).bezierCurveTo(r * 0.8, Y(-r * 0.72), r * 1.05, Y(r * 0.1), r * 0.92, Y(r * 0.78)).closePath().fill(0xE8301E);
    hot.alpha = 0;
    const EY = Y(-r * 0.12);
    for (const ex of [-0.3, 0.12]) { eyes.ellipse(ex * r, EY, r * 0.14, r * 0.17).fill(0xFFFFFF).stroke({color: INK, width: 3.5});
      pup.circle(ex * r, EY + r * 0.01, r * 0.07).fill(0x1B1D2A).circle(ex * r - r * 0.02, EY - r * 0.03, r * 0.025).fill(0xFFFFFF);
      lids.ellipse(ex * r, EY, r * 0.15, r * 0.18).fill(0x2A62B8).moveTo(ex * r - r * 0.12, EY + r * 0.02).quadraticCurveTo(ex * r, EY + r * 0.12, ex * r + r * 0.12, EY + r * 0.02).stroke({color: INK, width: 3.5}); }
    eyes.moveTo(-r * 0.46, EY - r * 0.27).lineTo(-r * 0.2, EY - r * 0.2).stroke({color: INK, width: 4.5, cap: 'round'}).moveTo(r * 0.02, EY - r * 0.21).lineTo(r * 0.27, EY - r * 0.29).stroke({color: INK, width: 4.5, cap: 'round'});
    eyes.moveTo(-r * 0.2, EY + r * 0.3).quadraticCurveTo(-r * 0.06, EY + r * 0.4, r * 0.1, EY + r * 0.28).stroke({color: INK, width: 4, cap: 'round'});   // sonrisita
    for (const cx of [-0.52, 0.38]) cheeks.circle(cx * r, EY + r * 0.24, r * 0.15).fill(0xF2708A).circle(cx * r - r * 0.04, EY + r * 0.19, r * 0.04).fill({color: 0xFFFFFF, alpha: 0.5});
    lids.visible = false; cheeks.scale.set(0); bell.addChild(hot, cheeks, eyes, pup, lids);
    const sh = new Graphics(); sh.ellipse(x, GROUND - F.y + r * 1.0, r, r * 0.14).fill({color: 0x000000, alpha: 0});   // (sin sombra extra: va sobre su repisa)
    actors.addChild(sp); roomSp.push(sp, sh);
    // punta del pico en el mundo: de ahí sale disparado
    const mx = x + sx * tx, my = y + ty;
    flowers.push({kind: 'kettle', eg: {xs: [-0.3, 0.12], y: EY, rx: 0.15, ry: 0.18, col: 0x2A62B8}, x, y, r, a, v: F.v || 23, sp, bell, pup, lids, cheeks, lid, hot, flame, hold: null, kick: 0, gulp: 0, blinkAt: 2 + Math.random() * 3, i, mx, my, hl: 0.75, lidY: lid.position.y, lidX: lid.position.x, lv: {y: 0, vy: 0, r: 0, vr: 0}, steam: 0});
    addTrap(flowers[flowers.length - 1], [[-0.92, 0.98], [0.92, 0.98], [1.0, 0.1], [0.62, -0.68], [0, -0.78], [-0.62, -0.68], [-1.0, 0.1]]);
  }
  // CALDERA TRAGONA (versión de La Guarida): caldera de cobre remachada sobre su fogón de carbón, con chimenea, manómetro y
  // válvula roja. Lo que le cae por la escotilla se lo traga, la aguja se va al rojo, la válvula gira, ruge la sirena de vapor
  // y lo escupe por el TUBO con un bocanadón de hollín (el ratón sale tiznado y tosiendo).
  // "flowers": [{kind: 'boiler', x, y (altura del CENTRO del tanque), r (~90), a (ángulo del tubo), v}]
  function makeBoiler(F, i) {
    const x = F.x, y = GROUND - F.y, r = F.r || 90, a = F.a ?? -0.4, INK = 0x24130A, sx = Math.cos(a) < 0 ? -1 : 1;
    const la = Math.atan2(Math.sin(a), Math.abs(Math.cos(a)));
    const sp = new Container(); sp.position.set(x, y); sp.scale.x = sx;
    const bell = new Container(), g = new Graphics(); bell.position.set(0, r * 0.78); bell.addChild(g); sp.addChild(bell);
    const Y = v => v - r * 0.78;
    // fogón de fierro con rejilla de brasas (la "flama" = brasas que se avivan)
    const base = new Graphics(); base.roundRect(-r * 0.78, r * 0.6, r * 1.56, r * 0.4, r * 0.06).fill(0x2A2622).stroke({color: 0x0E0C0A, width: 5});
    for (const k of [-0.62, 0.62]) base.rect(k * r - r * 0.08, r * 0.96, r * 0.16, r * 0.06).fill(0x1A1714).stroke({color: 0x0E0C0A, width: 3});   // patitas
    base.roundRect(-r * 0.5, r * 0.68, r * 1.0, r * 0.24, r * 0.04).fill(0x120E0B).stroke({color: 0x0E0C0A, width: 3}); sp.addChildAt(base, 0);
    const flame = new Graphics(); for (let k = -4; k <= 4; k++) flame.roundRect(k * r * 0.105 - r * 0.035, r * 0.71, r * 0.07, r * 0.18, r * 0.03).fill({color: k % 2 ? 0xFF6A1A : 0xFFB02A, alpha: 0.9});
    flame.alpha = 0; flame.blendMode = 'add'; flame.pivot.y = flame.position.y = r * 0.9; sp.addChild(flame);   // crece desde la rejilla
    const grate = new Graphics(); for (let k = -3; k <= 3; k++) grate.moveTo(k * r * 0.14, r * 0.68).lineTo(k * r * 0.14, r * 0.92).stroke({color: 0x2A2622, width: 4}); sp.addChild(grate);
    // chimenea (atrás, a la izquierda): echa humo negro
    g.roundRect(-r * 0.62, Y(-r * 1.3), r * 0.22, r * 0.75, r * 0.04).fill(0x3A3530).stroke({color: INK, width: 5});
    g.roundRect(-r * 0.68, Y(-r * 1.38), r * 0.34, r * 0.13, r * 0.04).fill(0x4A443E).stroke({color: INK, width: 4});
    // tubo de salida: sale del costado, con bridas, y termina en boquilla acampanada (en la dirección del tiro)
    const ox = r * 0.6, oy = r * 0.05, L = r * 0.95, tx = ox + Math.cos(la) * L, ty = oy + Math.sin(la) * L, nx = -Math.sin(la), ny = Math.cos(la), cl = Math.cos(la), sl = Math.sin(la);
    const P = (u, w) => [ox + cl * u + nx * w, Y(oy + sl * u + ny * w)];
    g.poly([...P(0, r * 0.15), ...P(L - r * 0.18, r * 0.15), ...P(L - r * 0.18, -r * 0.15), ...P(0, -r * 0.15)]).fill(0x8A8F96).stroke({color: INK, width: 5, join: 'round'});
    g.poly([...P(r * 0.1, r * 0.06), ...P(L - r * 0.25, r * 0.06), ...P(L - r * 0.25, r * 0.0), ...P(r * 0.1, r * 0.0)]).fill({color: 0xD8DDE2, alpha: 0.7});   // brillo del tubo
    for (const u of [r * 0.15, L * 0.55]) g.poly([...P(u - r * 0.05, r * 0.2), ...P(u + r * 0.05, r * 0.2), ...P(u + r * 0.05, -r * 0.2), ...P(u - r * 0.05, -r * 0.2)]).fill(0xB0782A).stroke({color: INK, width: 3.5});   // bridas de latón
    g.poly([...P(L - r * 0.2, r * 0.16), ...P(L, r * 0.26), ...P(L, -r * 0.26), ...P(L - r * 0.2, -r * 0.16)]).fill(0xC8903A).stroke({color: INK, width: 4.5, join: 'round'});   // boquilla
    g.poly(Array.from({length: 16}, (_, k) => P(L + Math.cos(k * Math.PI / 8) * r * 0.06, Math.sin(k * Math.PI / 8) * r * 0.22)).flat()).fill(0x120A06).stroke({color: INK, width: 3});   // boca del tubo
    // tanque de cobre (barril con tapas redondeadas)
    const tank = (gg, c) => gg.moveTo(-r * 0.8, Y(r * 0.6)).lineTo(-r * 0.82, Y(-r * 0.45)).bezierCurveTo(-r * 0.8, Y(-r * 0.78), r * 0.8, Y(-r * 0.78), r * 0.82, Y(-r * 0.45)).lineTo(r * 0.8, Y(r * 0.6)).closePath().fill(c);
    tank(g, 0xC4703A); g.stroke({color: INK, width: 6});
    g.moveTo(-r * 0.62, Y(-r * 0.45)).lineTo(-r * 0.62, Y(r * 0.5)).stroke({color: 0xF0A870, width: r * 0.1, alpha: 0.6, cap: 'round'});   // brillo
    g.moveTo(r * 0.64, Y(-r * 0.4)).lineTo(r * 0.64, Y(r * 0.5)).stroke({color: 0x7A3A18, width: r * 0.12, alpha: 0.55, cap: 'round'});   // sombra
    for (const bv of [-0.42, 0.38]) { g.rect(-r * 0.83, Y(bv * r - r * 0.06), r * 1.66, r * 0.12).fill(0xD8A84A).stroke({color: INK, width: 3.5});   // cinchos de latón con remaches
      for (let k = -5; k <= 5; k++) g.circle(k * r * 0.145, Y(bv * r), r * 0.025).fill(0x7A5418); }
    // válvula roja (gira al hervir) y manómetro (la aguja se va al rojo)
    const wheel = new Graphics(); wheel.circle(0, 0, r * 0.17).stroke({color: INK, width: r * 0.075}).circle(0, 0, r * 0.17).stroke({color: 0xD8301E, width: r * 0.045});
    for (let k = 0; k < 3; k++) { const q = k * Math.PI / 3; wheel.moveTo(Math.cos(q) * r * 0.16, Math.sin(q) * r * 0.16).lineTo(-Math.cos(q) * r * 0.16, -Math.sin(q) * r * 0.16).stroke({color: 0xB02418, width: r * 0.04}); }
    wheel.circle(0, 0, r * 0.045).fill(0xFFE14A).stroke({color: INK, width: 2.5});
    g.rect(-r * 0.03, Y(-r * 0.92), r * 0.06, r * 0.2).fill(0x6A6E74).stroke({color: INK, width: 3}); wheel.position.set(0, Y(-r * 0.98));
    const gx = r * 0.5, gy = Y(-r * 0.62); g.moveTo(gx, gy + r * 0.05).lineTo(gx - r * 0.08, Y(-r * 0.5)).stroke({color: 0x6A6E74, width: r * 0.06});
    g.circle(gx, gy, r * 0.2).fill(0xD8A84A).stroke({color: INK, width: 4}).circle(gx, gy, r * 0.155).fill(0xFBF4E2);
    g.moveTo(gx + Math.cos(-0.35) * r * 0.12, gy + Math.sin(-0.35) * r * 0.12).arc(gx, gy, r * 0.12, -0.35, 0.75).stroke({color: 0xE0301E, width: r * 0.05});   // zona roja
    for (let k = 0; k <= 6; k++) { const q = Math.PI * 0.8 + k * Math.PI * 0.233; g.moveTo(gx + Math.cos(q) * r * 0.1, gy + Math.sin(q) * r * 0.1).lineTo(gx + Math.cos(q) * r * 0.14, gy + Math.sin(q) * r * 0.14).stroke({color: INK, width: 2}); }
    const ndl = new Graphics(); ndl.moveTo(0, 0).lineTo(r * 0.13, 0).stroke({color: 0xC0201A, width: 3.5, cap: 'round'}).circle(0, 0, r * 0.03).fill(INK); ndl.position.set(gx, gy); ndl.rotation = Math.PI * 0.85;
    // escotilla de arriba (por ahí se traga lo que cae; brinca y castañetea)
    g.ellipse(0, Y(-r * 0.74), r * 0.4, r * 0.08).fill(0x1A0E08).stroke({color: INK, width: 3});
    const lid = new Graphics(); lid.ellipse(0, 0, r * 0.44, r * 0.12).fill(0xD8884A).stroke({color: INK, width: 4}); for (let k = -3; k <= 3; k++) lid.circle(k * r * 0.11, 0, r * 0.02).fill(0x7A3A18);
    lid.position.set(-r * 0.15, Y(-r * 0.8)); bell.addChild(lid);
    // carita gruñona: ojos que siguen al gato, cejotas, y la boca = rejilla de ventilación
    const eyes = new Graphics(), pup = new Graphics(), lids = new Graphics(), cheeks = new Graphics(), hot = new Graphics();
    tank(hot, 0xFF4A12); hot.alpha = 0;
    const EY = Y(-r * 0.1);
    for (const ex of [-0.34, 0.06]) { eyes.ellipse(ex * r, EY, r * 0.135, r * 0.15).fill(0xFFFFFF).stroke({color: INK, width: 3.5});
      pup.circle(ex * r, EY + r * 0.02, r * 0.065).fill(0x1B1D2A).circle(ex * r - r * 0.02, EY - r * 0.01, r * 0.024).fill(0xFFFFFF);
      lids.ellipse(ex * r, EY, r * 0.145, r * 0.16).fill(0xA85A2A).moveTo(ex * r - r * 0.12, EY + r * 0.02).quadraticCurveTo(ex * r, EY + r * 0.1, ex * r + r * 0.12, EY + r * 0.02).stroke({color: INK, width: 3.5}); }
    eyes.moveTo(-r * 0.5, EY - r * 0.2).lineTo(-r * 0.2, EY - r * 0.12).stroke({color: INK, width: 7, cap: 'round'}).moveTo(-r * 0.08, EY - r * 0.12).lineTo(r * 0.22, EY - r * 0.21).stroke({color: INK, width: 7, cap: 'round'});   // cejotas
    eyes.roundRect(-r * 0.3, EY + r * 0.2, r * 0.32, r * 0.17, r * 0.05).fill(0x1A0E08).stroke({color: INK, width: 3.5});   // rejilla-boca
    for (const k of [0.25, 0.5, 0.75]) eyes.moveTo(-r * 0.3 + k * r * 0.32, EY + r * 0.22).lineTo(-r * 0.3 + k * r * 0.32, EY + r * 0.35).stroke({color: 0x8A5428, width: 3});
    for (const cx of [-0.55, 0.32]) cheeks.circle(cx * r, EY + r * 0.18, r * 0.12).fill({color: 0xFF5A2A, alpha: 0.85});
    lids.visible = false; cheeks.scale.set(0); bell.addChild(hot, cheeks, eyes, pup, lids, wheel, ndl);
    actors.addChild(sp); roomSp.push(sp);
    const mx = x + sx * tx, my = y + ty;
    flowers.push({kind: 'boiler', eg: {xs: [-0.34, 0.06], y: EY, rx: 0.145, ry: 0.16, col: 0xA85A2A}, x, y, r, a, v: F.v || 22, sp, bell, pup, lids, cheeks, lid, hot, flame, wheel, ndl, hold: null, kick: 0, gulp: 0, blinkAt: 2 + Math.random() * 3, i, mx, my, hl: 0.8, lidY: lid.position.y, lidX: lid.position.x, lv: {y: 0, vy: 0, r: 0, vr: 0}, steam: 0,
      cx: x - sx * r * 0.51, cy: y - r * 1.36});   // boca de la chimenea
    addTrap(flowers[flowers.length - 1], [[-0.8, 1.0], [0.8, 1.0], [0.84, -0.45], [0.5, -0.74], [-0.5, -0.74], [-0.84, -0.45]]);
  }
  // AB2: las trampas son SÓLIDAS por fuera. Cuerpo estático con la silueta (sin pico/tubo/tallo); lo que la tragona SÍ se puede tragar
  // lo atraviesa (grupo de colisión negativo propio, ver trapFilter) y entra a la boca; lo demás (bloques grandes, el gato que ya
  // tragó 2 veces, Miu en su loop, ratones amarrados) choca: la tetera/caldera retumba y la tapa brinca, la flor se cimbra.
  let trapGrp = 0;
  function addTrap(F, hull) {
    const verts = hull.map(([u, v]) => ({x: u * F.r, y: v * F.r})), c = Matter.Vertices.centre(verts);
    const body = Bodies.fromVertices(F.x + c.x, F.y + c.y, [verts], {isStatic: true, friction: 0.7, restitution: 0.1, label: 'trap'});
    F.grp = body.collisionFilter.group = -(900 + ++trapGrp % 90); body.trapF = F; F.body = body; F.hull = hull;
    Composite.add(engine.world, body); shelves.push(body);
  }
  // ¿lo que se acerca a F se lo puede tragar? (mismo criterio que la captura en flowerStep, sin la distancia)
  function trapFilter(F, objs) {
    if (!F.body) return;
    if (F.frz) { for (const o of objs) if (o.b.collisionFilter.group === F.grp) o.b.collisionFilter.group = 0; return; }
    for (const o of objs) { const b = o.b, p = b.position;
      if (Math.abs(p.x - F.x) > F.r * 3.5 || Math.abs(p.y - F.y) > F.r * 3.5) { if (b.collisionFilter.group === F.grp && !(F.hold && F.hold.b === b)) b.collisionFilter.group = 0; continue; }
      const size = Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y);
      const eat = o.ok && (b.flN || 0) < 2 && (o.f || size <= F.r * 1.4);
      b.collisionFilter.group = eat || b.flSkip === F ? F.grp : 0; }
  }
  // sacudida de una tragona (golpe o explosión): k 0…1, (sx, sy) = de dónde vino; k > 0.65 le vuela la tapa a tetera/caldera
  function trapJolt(F, k, sx, sy, quiet) {
    if (F.frz && k > 0.4) crackTrap(F, k);
    F.kick = Math.max(F.kick, 0.25 + 0.6 * k); F.blinkAt = Math.min(F.blinkAt, 0.1);
    if (F.lv) { F.lv.vy = Math.min(F.lv.vy, -220 - 520 * k); F.lv.vr += (Math.random() - 0.5) * 10 * k;
      if (k > 0.65 && F.lv.y > -F.r * 0.3) { const sd = Math.sign(sx - F.x) || 1; F.lv.vy = -1150 - 350 * k; F.lv.vx = -sd * (220 + 160 * k); F.lv.vr = -sd * (14 + 8 * k); F.lv.big = 1; F.pop = (F.pop || 0) + 1; }
      if (!quiet) { (F.kind === 'boiler' ? SFX.clank : SFX.clink)(0.3 + 0.6 * k); fx.burst('star', sx, sy, Math.round(3 + 5 * k), 300, {up: 100, size: 0.45, life: 0.5, g: 500}); } }
    else if (!quiet) { SFX.thump(0.3 + 0.5 * k); fx.burst('petal', sx, sy, Math.round(3 + 6 * k), 300, {up: 100, size: 0.8, life: 0.8, g: 500, drag: 1.5}); }
  }
  // explosión cerca de una tragona (Mako, cuetes, cohetes): la onda la cimbra y, si está cerquita, le vuela la tapa;
  // a la flor se le vuelan pétalos y hojas. AB2: todo lo que está cerca de la TNT reacciona, aunque no se rompa.
  function blastTraps(x, y, R) {
    for (const F of flowers) { const dd = Math.hypot(F.x - x, F.y - y) - F.r * 0.6; if (dd > R) continue;
      const k = Math.min(1, Math.max(0.2, 1.5 * (1 - Math.max(0, dd) / R))); F.blast = (F.blast || 0) + 1;
      // el golpe llega del lado de la explosión (la tapa sale volando hacia el otro lado)
      const ux = (F.x - x) / (Math.hypot(F.x - x, F.y - y) || 1), sx = F.x - ux * F.r, sy = F.y - F.r * 0.5;
      trapJolt(F, k, sx, sy, true);
      if (F.hold && k > 0.5) { F.hold.t = Math.min(F.hold.t, 0.03); F.hold.s += 6 * k; F.spitB = (F.spitB || 0) + 1; }   // la sacudida le hace escupir YA lo que traía en la boca (con más fuerza)
      if (F.lv) { (F.kind === 'boiler' ? SFX.clank : SFX.clink)(0.4 + 0.5 * k); F.hot.alpha = Math.max(F.hot.alpha, 0.45 * k); F.steam += 0.6 + k;
        fx.burst('star', F.x, F.y - F.r * 0.8, Math.round(2 + 4 * k), 260, {up: 160, size: 0.45, life: 0.6, g: 500}); }
      else fx.burst('petal', F.x, F.y - F.r * 0.3, Math.round(5 + 8 * k), 420 * k, {up: 180, size: 0.9, life: 1.1, g: 420, drag: 1.4});  }
  }
  Matter.Events.on(engine, 'collisionStart', ev => {
    for (const pr of ev.pairs) { const A = pr.bodyA, B = pr.bodyB, F = A.trapF || B.trapF; if (!F) continue;
      const o = A.trapF ? B : A; if (o.isStatic) continue;
      const n = pr.collision.normal, closing = Math.abs(o.velocity.x * n.x + o.velocity.y * n.y); if (closing < 3) continue;
      const k = Math.min(1, closing / 16); F.kick = Math.max(F.kick, 0.25 + 0.6 * k); const sp = pr.collision.supports?.[0] || o.position;
      trapJolt(F, k, sp.x, sp.y); if (k > 0.4) cam.shake(3 + 6 * k); F.bonk = (F.bonk || 0) + 1;
      if (o.label === 'cat' && flying && o === flying.body) { flying.trapHit = (flying.trapHit || 0) + 1;
        // AB2: los cerdos se burlan cuando el pájaro rebota en algo sin hacer daño → el ratón vivo más cercano se ríe
        if (flying.trapHit === 1 && time - (sayT.trap || -9) > 3) { sayT.trap = time; const vis = d => { const q = d.body.position, sx = app.screen.width / 2 + (q.x - cam.x) * cam.zoom, sy = app.screen.height / 2 + (q.y - cam.y) * cam.zoom; return sx > 140 && sx < app.screen.width - 140 && sy > 120; };
          const all = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.ride && !d.zz), ms = all.some(vis) ? all.filter(vis) : all;
          if (ms.length) { const dd = d => Math.hypot(d.body.position.x - F.x, d.body.position.y - F.y), m = ms.reduce((a, c) => dd(c) < dd(a) ? c : a);
            setTimeout(() => { if (!m.dead && dyn.includes(m)) { m.laugh = 1.4; say(m, (F.frz ? ['¡JA! ¡SE\nCONGELÓ!', '¡BOCA DE\nHIELO! ¡JA!'] : F.kind === 'boiler' ? ['¡JA! ¡YA ESTÁ\nLLENA!', '¡TOC, TOC!\n¡JA JA!'] : F.kind === 'kettle' ? ['¡JA! ¡YA NO\nLE CABE!', '¡CLONC!\n¡JA JA!'] : ['¡JA! ¡YA NO\nTIENE HAMBRE!', '¡REBOTÓ!\n¡JA JA!'])[Math.floor(Math.random() * 2)], 1.5, 0.8); SFX.giggle(); } }, 350); } } } }
  });
  function makeFlowers(list) {
    list.forEach((F, i) => { makeFlower1(F, i); addTongue(flowers[flowers.length - 1]); });
  }
  function makeFlower1(F, i) {
    {
      if (F.kind === 'kettle') return makeKettle(F, i);
      if (F.kind === 'boiler') return makeBoiler(F, i);
      const x = F.x, y = GROUND - F.y, r = F.r || 90, a = F.a || 0, INK = 0x3A0E24, ca = Math.cos(a), sa = Math.sin(a);
      // tallo (coordenadas del mundo): de la tierra a la base de la campanilla, con dos hojas
      const bx = x - ca * r * 0.8, by = y - sa * r * 0.8, st = new Graphics(), my = (GROUND + by) / 2;
      for (const [c, w] of [[0x1E3A10, 20], [0x4FA82A, 13], [0x8ED85A, 4]]) st.moveTo(x, GROUND).bezierCurveTo(x - 30, my + 40, bx - ca * 60, by - sa * 60 + 30, bx, by).stroke({color: c, width: w, cap: 'round'});
      for (const sx of [-1, 1]) { const ly = GROUND - Math.min(110, (GROUND - by) * 0.35), lx = x - 10 + sx * 8;
        st.moveTo(lx, ly).bezierCurveTo(lx + sx * 40, ly - 50, lx + sx * 95, ly - 30, lx + sx * 120, ly - 70).bezierCurveTo(lx + sx * 80, ly + 10, lx + sx * 30, ly + 10, lx, ly).fill(0x5CB833).stroke({color: 0x1E3A10, width: 5});
        st.moveTo(lx, ly).quadraticCurveTo(lx + sx * 60, ly - 25, lx + sx * 110, ly - 64).stroke({color: 0x2E6A1A, width: 3}); }
      st.ellipse(x, GROUND, 46, 10).fill({color: 0x2E5A1A, alpha: 0.45});
      // campanilla (local: +x = boca / hacia dónde escupe)
      const sp = new Container(); sp.position.set(x, y); sp.rotation = a; if (ca < -0.01) sp.scale.y = -1;
      const bell = new Container(), g = new Graphics(); bell.addChild(g); sp.addChild(bell);
      for (const sy of [-1, 0, 1]) g.poly([-r * 0.95, sy * r * 0.12, -r * 0.55, sy * r * 0.42 - r * 0.12, -r * 0.5, sy * r * 0.42 + r * 0.12]).fill(0x4FA82A).stroke({color: 0x1E3A10, width: 4});   // cáliz
      g.moveTo(-r * 0.85, -r * 0.32).bezierCurveTo(-r * 0.2, -r * 0.42, r * 0.2, -r * 0.6, r * 0.6, -r * 0.92).lineTo(r * 0.6, r * 0.92).bezierCurveTo(r * 0.2, r * 0.6, -r * 0.2, r * 0.42, -r * 0.85, r * 0.32).closePath()
        .fill(0xE8489A).stroke({color: INK, width: 6});
      g.moveTo(-r * 0.7, -r * 0.2).bezierCurveTo(-r * 0.2, -r * 0.3, r * 0.15, -r * 0.42, r * 0.45, -r * 0.66).stroke({color: 0xFF9BCB, width: r * 0.1, alpha: 0.7, cap: 'round'});   // brillo
      for (const k of [-1, 1]) g.moveTo(-r * 0.6, k * r * 0.1).bezierCurveTo(-r * 0.1, k * r * 0.14, r * 0.25, k * r * 0.24, r * 0.55, k * r * 0.36).stroke({color: 0xB8286E, width: 3, alpha: 0.7});   // nervaduras
      for (let k = 0; k < 5; k++) { const ly = (-0.8 + k * 0.4) * r; g.ellipse(r * 0.66, ly, r * 0.2, r * 0.24).fill(k % 2 ? 0xFF8CC2 : 0xFF6FB0).stroke({color: INK, width: 4.5}); }   // lóbulos de la boca
      g.ellipse(r * 0.66, 0, r * 0.16, r * 0.58).fill(0x5A0A2E).stroke({color: INK, width: 4});   // garganta
      for (const ly of [-0.25, 0, 0.25]) g.moveTo(r * 0.6, ly * r).lineTo(r * 0.82, ly * r * 1.3).stroke({color: 0xFFE14A, width: 3}).circle(r * 0.84, ly * r * 1.3, 4.5).fill(0xFFD23A).stroke({color: INK, width: 2});   // estambres
      // ojitos (parpadean, se cierran al tragar) y cachetes que se inflan
      const eyes = new Graphics(), pup = new Graphics(), lids = new Graphics(), cheeks = new Graphics();
      for (const ex of [-0.38, -0.02]) { eyes.ellipse(ex * r, -r * 0.06, r * 0.13, r * 0.16).fill(0xFFFFFF).stroke({color: INK, width: 3.5});
        pup.circle(ex * r, -r * 0.05, r * 0.065).fill(0x1B1D2A).circle(ex * r - r * 0.02, -r * 0.09, r * 0.025).fill(0xFFFFFF);
        lids.ellipse(ex * r, -r * 0.06, r * 0.14, r * 0.17).fill(0xD83A88).moveTo(ex * r - r * 0.12, -r * 0.04).quadraticCurveTo(ex * r, r * 0.06, ex * r + r * 0.12, -r * 0.04).stroke({color: INK, width: 3.5}); }
      eyes.moveTo(-r * 0.5, -r * 0.3).lineTo(-r * 0.28, -r * 0.24).stroke({color: INK, width: 4, cap: 'round'}).moveTo(-r * 0.12, -r * 0.27).lineTo(r * 0.08, -r * 0.33).stroke({color: INK, width: 4, cap: 'round'});   // cejas pícaras
      for (const sy of [-1, 1]) cheeks.circle(r * 0.18, sy * r * 0.42, r * 0.26).fill(0xF25AA6).stroke({color: INK, width: 4}).circle(r * 0.12, sy * r * 0.42 - r * 0.08, r * 0.07).fill({color: 0xFFFFFF, alpha: 0.5});
      lids.visible = false; cheeks.scale.set(0); bell.addChild(cheeks, eyes, pup, lids);
      actors.addChildAt(st, 0); actors.addChild(sp); roomSp.push(st, sp);
      flowers.push({eg: {xs: [-0.38, -0.02], y: -r * 0.06, rx: 0.14, ry: 0.17, col: 0xD83A88}, x, y, r, a, v: F.v || 21, sp, bell, pup, lids, cheeks, hold: null, kick: 0, gulp: 0, blinkAt: 2 + Math.random() * 3, i});
      addTrap(flowers[flowers.length - 1], Array.from({length: 10}, (_, k) => { const q = k * Math.PI / 5; return [-0.25 * ca + Math.cos(q) * 0.55, -0.25 * sa + Math.sin(q) * 0.55]; }));   // bulbo de la campanilla (sin la boca)
    }
  }
  function animFlowers(dt) {
    for (const F of flowers) { F.kick = Math.max(0, F.kick - dt * 2.4); F.gulp = F.hold ? Math.min(1, F.gulp + dt * 9) : Math.max(0, F.gulp - dt * 5);
      const w = Math.sin((1 - F.kick) * Math.PI * 3) * F.kick, q = F.gulp, hw = (F.want || 0) * (1 - q), hb = hw * (1 + 0.06 * Math.sin(time * 14));
      F.bell.rotation = Math.sin(time * 1.3 + F.i * 2) * 0.05 + (F.hold ? Math.sin(time * 40) * 0.03 : 0) + hw * Math.sin(time * 7) * 0.04;
      // con hambre (le apuntan): se estira hacia la boca y la abre (la flor: más alta de boca; tetera/caldera: más alta, como de puntitas)
      const sd = F.sadT == null ? 0 : sadEnv(F.sadT);
      F.bell.scale.set((1 + Math.sin(time * 2.2 + F.i) * 0.02 - q * 0.18 + w * 0.35 + hb * (F.lv ? -0.04 : 0.12) + sd * 0.05), (1 + q * 0.2 - w * 0.22 + hb * (F.lv ? 0.1 : 0.14) - sd * 0.1));
      F.cheeks.scale.set(q * (1 + Math.sin(time * 30) * 0.05));
      // pupilas: miran al gato en vuelo (o al que está en la resortera); en coordenadas locales de la campanilla
      const tg = flying?.body.position || onSling?.sprite?.position; if (tg) { let dx = tg.x - F.x, dy = tg.y - F.y; const c = Math.cos(F.sp.rotation), s2 = Math.sin(F.sp.rotation);
        const lx = (dx * c + dy * s2) * F.sp.scale.x, ly = (-dx * s2 + dy * c) * F.sp.scale.y, l = Math.hypot(lx, ly) || 1, k = F.r * 0.05; F.pup.position.x += (lx / l * k - F.pup.position.x) * 0.2; F.pup.position.y += (ly / l * k - F.pup.position.y) * 0.2; }
      if (F.kind === 'kettle' || F.kind === 'boiler') animKettle(F, dt);
      if (F.frz) { frzTrapStep(F, dt); const sh = F.frz ? (F.frz.t < 1.6 ? 0.03 : 0.01) : 0; F.bell.rotation = Math.sin(time * 55 + F.i) * sh; F.bell.scale.set(1 + w * 0.2, 1 - w * 0.12); F.cheeks.scale.set(0); F.pup.position.x += Math.sin(time * 61) * 0.6; }
      F.blinkAt -= dt; if (F.blinkAt < 0) F.blinkAt = 2.5 + Math.random() * 3; F.lids.visible = !!F.hold || (F.blinkAt < 0.12 && !(F.want > 0.3)); }   // con hambre no parpadea (ojos clavados en el gato)
  }
  // tetera: la tapa brinca/castañetea (resorte con gravedad), hierve (rubor rojo, flama, vapor por la tapa) mientras sostiene algo,
  // y no se ladea (solo se aplasta desde la base)
  function animKettle(F, dt) {
    const lv = F.lv, boil = F.hold ? Math.min(1, (F.hl - F.hold.t) / F.hl) : 0;
    F.bell.rotation = F.hold ? Math.sin(time * 46) * 0.035 * (0.4 + boil) : Math.sin(time * 1.1 + F.i) * 0.012 + (F.want || 0) * Math.sin(time * 8) * 0.03;
    if (F.hold && lv.y >= 0 && Math.random() < dt * 22) { lv.vy = -120 - boil * 260; lv.vr += (Math.random() - 0.5) * 4; }
    if (lv.y < 0 || lv.vy < 0) { lv.vy += 2600 * dt; lv.y += lv.vy * dt;
      if (lv.y >= 0) { lv.y = 0; const v0 = lv.vy; lv.vy = v0 > 200 ? -v0 * 0.3 : 0;
        if (lv.big) {   // la tapa que salió volando cae de canto: castañetea hasta acomodarse (AB2: las cosas rebotan y traquetean)
          lv.r = ((lv.r % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
          if (Math.abs(lv.r) > 0.5 && lv.big < 4) { lv.big++; lv.vy = -260 - Math.abs(lv.r) * 120; lv.vr = -lv.r * 6; }
          else lv.big = 0;
          (F.kind === 'boiler' ? SFX.clank : SFX.clink)(0.35 + Math.min(0.4, v0 / 3000)); fx.burst('star', F.x + F.lidX + lv.x, F.y + F.lidY, 3, 220, {up: 80, size: 0.35, life: 0.4, g: 500}); }
        else if (lv.vy) SFX.clink(0.25); } }
    lv.x = lv.x || 0; lv.vx = lv.vx || 0;
    if (lv.y < 0) { lv.vx += -lv.x * 14 * dt; lv.x += lv.vx * dt; } else { lv.x += (0 - lv.x) * Math.min(1, dt * 20); lv.vx = 0; }   // vuelo de lado que regresa a su lugar
    lv.vr += -lv.r * (lv.y < 0 ? (lv.big ? 0 : 4) : 90) * dt; lv.vr *= Math.exp(-dt * (lv.big && lv.y < 0 ? 0.6 : 6)); lv.r += lv.vr * dt; if (lv.y >= 0 && !lv.big) lv.r = Math.max(-0.3, Math.min(0.3, lv.r));
    F.lid.position.set(F.lidX + lv.x, F.lidY + lv.y); F.lid.rotation = lv.r;
    if (F.kind === 'boiler') {   // aguja del manómetro (se va al rojo y tiembla), válvula que gira, humo negro por la chimenea
      const tgt = F.hold ? Math.PI * 0.85 + (0.25 + boil * 0.95) * Math.PI * 1.4 + Math.sin(time * 50) * 0.08 : Math.PI * 0.85 + 0.35 + Math.sin(time * 1.7 + F.i) * 0.06;
      F.ndl.rotation += (tgt - F.ndl.rotation) * Math.min(1, dt * (F.hold ? 12 : 3)); F.wv = (F.wv || 0) + ((F.hold ? 16 : 0) - (F.wv || 0)) * Math.min(1, dt * (F.hold ? 6 : 1.5)); F.wheel.rotation += F.wv * dt;
      F.soot = (F.soot || 0) + dt * (F.hold ? 16 : F.frz ? 0 : 2.2);
      while (F.soot > 1) { F.soot--; fx.burst('smoke', F.cx + (Math.random() - 0.5) * 10, F.cy, 1, F.hold ? 200 : 50, {dir: -Math.PI / 2 - 0.25, spread: 0.6, up: 60, g: -110, drag: 2, life: F.hold ? 0.9 : 1.6, size: F.r / (F.hold ? 110 : 160), grow: 2, tint: 0x3A3430}); } }
    F.hot.alpha += ((F.hold ? 0.15 + boil * 0.4 : 0) - F.hot.alpha) * Math.min(1, dt * 8);
    F.flame.alpha += ((F.hold ? 1 : F.frz ? 0 : 0.35 + Math.sin(time * 9 + F.i) * 0.08) - F.flame.alpha) * Math.min(1, dt * 10); F.flame.scale.y = 1 + (F.hold ? 0.5 : 0) + Math.sin(time * 23) * 0.12;
    // vapor: hilito por el pico en reposo; a borbotones por la tapa y el pico mientras hierve
    F.steam += dt * (F.hold ? 13 : F.frz ? 0 : F.kind === 'boiler' ? 0.6 : 3);
    while (F.steam > 1) { F.steam--; const lx = F.x, ly = F.y - F.r * 0.8 + lv.y;
      if (F.hold && Math.random() < 0.5) fx.burst('smoke', lx + (Math.random() - 0.5) * F.r * 0.6, ly - F.r * 0.1, 1, 220, {dir: -Math.PI / 2, spread: 1.0, up: 80, g: -120, drag: 2.5, life: 0.55, size: F.r / 170, grow: 1.4});
      else fx.burst('smoke', F.mx, F.my, 1, F.hold ? 260 : 60, {dir: F.a, spread: 0.5, up: 30, g: -90, drag: 2.5, life: F.hold ? 0.6 : 1.1, size: F.r / (F.hold ? 120 : 200), grow: 1.8}); }
  }
  // en cada paso de física: atrapa lo que le entra a la boca, lo sostiene y lo escupe
  function flowerStep() {
    if (!flowers.length) return; const dt = STEP_MS / 1000;
    for (const F of flowers) { const ca = Math.cos(F.a), sa = Math.sin(F.a);
      if (F.hold) { const H = F.hold, b = H.b; Body.setPosition(b, {x: F.x, y: F.y}); Body.setVelocity(b, {x: 0, y: 0}); Body.setAngularVelocity(b, 0);
        if ((H.t -= dt) > 0 && !(H.f && (H.f.exploded || H.f.fade))) continue;
        F.hold = null; if (H.f) H.f.gulp = false; H.sp.alpha = 1; if (H.f && (H.f.exploded || H.f.fade)) continue;
        const s = Math.max(H.s, F.v);
        const KT = F.kind === 'kettle' || F.kind === 'boiler', BO = F.kind === 'boiler', ex = KT ? F.mx + ca * 10 : F.x + ca * F.r * 0.95, ey = KT ? F.my + sa * 10 : F.y + sa * F.r * 0.95;
        Body.setPosition(b, {x: ex, y: ey}); Body.setVelocity(b, {x: ca * s, y: sa * s}); b.flSkip = F; F.kick = 1;
        if (KT) { fx.burst('smoke', F.mx, F.my, 14, 900, {dir: F.a, spread: 0.45, up: 0, g: -80, drag: 3, life: 0.9, size: F.r / 90, grow: 2.2}); F.lv.vy = -620; F.lv.vr = (Math.random() - 0.5) * 12; SFX.steamJet(); }
        if (BO) { fx.burst('smoke', F.mx, F.my, 12, 700, {dir: F.a, spread: 0.8, up: 0, g: -60, drag: 2.5, life: 1.3, size: F.r / 80, grow: 2.4, tint: 0x2E2824}); fx.burst('star', F.mx, F.my, 8, 600, {dir: F.a, spread: 1, up: 80, size: 0.35, life: 0.5, drag: 1.5}); SFX.boilerBoom();
          if (H.d && H.d.mat === 'mouse') { H.d.soot = 1; H.d.sootT = 0; } }
        else { fx.burst('petal', F.x + ca * F.r, F.y + sa * F.r, 12, 560, {dir: F.a, spread: 1.4, up: 60, size: 0.9, life: 0.9, g: 400, drag: 1.5}); SFX.spit(); }
        if (H.f) { H.f.warpT = 0.25; if (cam.mode === 'follow') cam.punch(KT ? 0.07 : 0.05); }
        if (H.d && H.d.mat === 'mouse') say(H.d, BO ? ['¡COF, COF!', '¡ME TIZNÓ!', '¡QUÉ CALORÓN!'][Math.floor(Math.random() * 3)] : KT ? ['¡QUEMA, QUEMA!', '¡AY, MI COLA!', '¡QUÉ VAPORAZO!'][Math.floor(Math.random() * 3)] : ['¡ME ESCUPIÓ!', '¡GUÁCALA!', '¡BABAS NO!'][Math.floor(Math.random() * 3)], 1.2, 0.72);
        flLog.push({t: +time.toFixed(2), i: F.i, who: H.f ? 'cat' : H.d.mat, s: +s.toFixed(1)}); continue; }
      const all = [], tied = new Set(ropes.filter(r => !r.cut).map(r => r.d));
      if (flying && !flying.exploded && !flying.fade) all.push({b: flying.body, f: flying, ok: !flying.loop && !flying.gulp});
      for (const d of dyn) if (!d.dead && !d.body.isStatic) all.push({b: d.body, d, ok: !d.ride && !d.patrol && !tied.has(d) && !d.body.isSleeping});
      trapFilter(F, all); if (F.frz) continue; const objs = all.filter(o => o.ok);
      for (const o of objs) { const b = o.b, p = b.position;
        if ((b.flN || 0) >= 2) continue;   // tope: lo que cae de vuelta a la boca no se traga sin fin
        if (b.flSkip === F) { if (Math.hypot(p.x - F.x, p.y - F.y) > F.r * 1.6) b.flSkip = null; else continue; }
        const size = Math.max(b.bounds.max.x - b.bounds.min.x, b.bounds.max.y - b.bounds.min.y); if (!o.f && size > F.r * 1.4) continue;
        if (Math.hypot(p.x - F.x, p.y - F.y) > F.r * 0.85 + size * 0.3) continue;
        if (flowers.some(G => G.hold && G.hold.b === b)) continue;
        const sp = o.f ? o.f.sprite : o.d.sprite; sp.alpha = 0; Sleeping.set(b, false);
        b.flN = (b.flN || 0) + 1; F.hold = {b, f: o.f, d: o.d, sp, t: F.hl || 0.42, s: Math.hypot(b.velocity.x, b.velocity.y)}; if (o.f) o.f.gulp = true;
        if (F.kind === 'boiler') { F.lv.vy = -650; F.lv.vr = (Math.random() - 0.5) * 14; fx.burst('smoke', F.x, F.y - F.r * 0.9, 6, 320, {dir: -Math.PI / 2, spread: 2.2, up: 120, g: -100, drag: 2.5, life: 0.6, size: F.r / 150, grow: 1.4, tint: 0x5A524C}); SFX.gulp(); SFX.boilerHorn(F.hl); }
        else if (F.kind === 'kettle') { F.lv.vy = -700; F.lv.vr = (Math.random() - 0.5) * 14; fx.burst('smoke', F.x, F.y - F.r * 0.9, 6, 320, {dir: -Math.PI / 2, spread: 2.2, up: 120, g: -100, drag: 2.5, life: 0.6, size: F.r / 150, grow: 1.4}); SFX.gulp(); SFX.kettleWhistle(F.hl); }
        else { fx.burst('petal', F.x, F.y, 8, 380, {up: 120, size: 0.8, life: 0.8, g: 600}); SFX.gulp(); } break; } }
  }
  // caras de arriba de las repisas/rampas fijas (sin máquina ni tragona) para que las partículas de fx reboten ahí:
  // por cada cuerpo, la arista más alta casi horizontal (|pendiente| < 0.8) → {x0, x1, y0, m}
  // cara de arriba de un cuerpo (arista casi horizontal más alta) → {x0, x1, y0, m}
  function topEdge(b, minW = 20) { const v = b.vertices; let best = null;
    for (let i = 0; i < v.length; i++) { const a = v[i], c = v[(i + 1) % v.length], dx = c.x - a.x; if (Math.abs(dx) < minW) continue;
      const m = (c.y - a.y) / dx; if (Math.abs(m) > 0.8) continue; const my = (a.y + c.y) / 2; if (!best || my < best.my) best = {my, x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), y0: dx > 0 ? a.y : c.y, m}; }
    return best; }
  let floorsS = [];
  function syncFloors() {
    floorsS = [];
    for (const b of shelves) { if (b.mover || b.trapF) continue; const e = topEdge(b); if (e) floorsS.push(e); }
    fx.floors = floorsS;
  }
  // AB2: los pedacitos también se quedan encima de bloques sueltos grandes que están quietos (si el bloque se mueve, ya no los sostiene y caen)
  const FLOOR_MATS = new Set(['box', 'can', 'jar', 'wood', 'pot', 'stone', 'cinder']);
  function dynFloors() {
    const L = floorsS.slice();
    for (const d of dyn) { if (d.dead || !FLOOR_MATS.has(d.mat) || d.w < 110 || d.body.speed > 0.4 || Math.abs(d.body.angularVelocity) > 0.01) continue;
      const e = topEdge(d.body, 90); if (e) { e.dyn = 1; L.push(e); } }
    fx.floors = L;
  }
  function buildRoom(R, fly) {
    if (R.portals) makePortals(R.portals);
    if (R.flowers) makeFlowers(R.flowers);
    if (R.ropa) ropa.make(R.ropa);
    if (curBg?.cloth) curBg.cloth.visible = !R.ropa;   // con tendedero en primer plano, el del fondo se quita para no confundirse
    R.blocks.forEach((b, i) => {
      if (b.t === 'rock') b.h = b.w;
      const top = b.y ?? b.h, cy = GROUND - top + b.h / 2;
      // plataforma fija flotante (AB2): no se rompe ni se mueve; no cuenta para el Destructómetro
      // (b.a = ángulo en radianes → rampa; b.y es la altura del CENTRO de la cara superior)
      if (b.static && b.branch) { roomSp.push(drawBranch(b, cy)); return; }
      if (b.static && b.move?.spin) return makeSpinner(b, cy, i);
      if (b.static && b.move?.wheel) return makeWheel(b, i);
      if (b.static && b.bump) return makeBumper(b, cy);
      if (b.static && b.wind) return wind.make(b, cy);
      if (b.static) { const body = Bodies.rectangle(b.x, cy, b.w, b.h, {isStatic: true, friction: 0.9, angle: b.a || 0, label: 'shelf'}); Composite.add(engine.world, body); shelves.push(body);
        const sk = SKIN[bgTheme].shelf === 'stone' && b.w >= 240 && b.h >= 120 ? (bgTheme === 'garden' ? 'wall' : 'wallx') : SKIN[bgTheme].shelf;   // terrazas anchas = muro de cara plana
        body.grassy = sk === 'wall';   // muro con pasto encima: lo que cae ahí levanta briznas
        const sp = new Sprite(blockTex(sk, b.w, b.h, i + 2, 0)); sp.anchor.set(0.5); sp.scale.set(1 / 1.5); sp.position.set(b.x, cy); sp.rotation = b.a || 0; sp.isShelf = !b.move; actors.addChild(sp); roomSp.push(sp);
        if (b.move) makeMover(body, sp, b, cy);
        return; }
      // roca redonda (AB2): física de lata, rueda; b.w = diámetro
      const round = b.t === 'rock', mat = round ? 'can' : b.t;
      const body = b.fly ? Bodies.circle(b.x, cy, b.w / 2, {density: 0.0005, friction: 0.3, restitution: 0.25, label: 'robot', sleepThreshold: Infinity}) : round ? Bodies.circle(b.x, cy, b.w / 2, {...MAT.can, friction: 0.6, frictionStatic: 1.2, frictionAir: 0.0012, restitution: 0.05, label: 'can', sleepThreshold: 40})
        : Bodies.rectangle(b.x, cy, b.w, b.h, {...MAT[b.t], restitution: 0, chamfer: {radius: Math.min(b.w, b.h) * 0.08}, label: b.t, sleepThreshold: 40, angle: b.t === 'rocket' ? b.a || 0 : 0});
      // las rocas no duermen: si se les quita el tope deben rodar solas (dormidas se quedaban flotando)
      if (round) body.sleepThreshold = Infinity; else Sleeping.set(body, true);
      const skin = b.skin || SKIN[bgTheme][b.t] || b.t, texs = [0, 1, 2, 3].map(dmg => blockTex(skin, b.w, b.h, i + 2, dmg));
      const sp = new Sprite(texs[0]); sp.anchor.set(0.5); sp.scale.set(1 / 1.5);
      Composite.add(engine.world, body); actors.addChild(sp);
      // vida escalada por tamaño (bloques grandes aguantan más)
      const life = b.life ?? LIFE[mat] * Math.sqrt(b.w * b.h / (110 * 110));
      dyn.push({body, sprite: sp, shadow: contactShadow(b.x, b.w * 1.3), w: b.w, h: b.h, mat, skin: mat === 'rocket' ? 'tnt' : skin, life, max: life, texs, dmg: 0});
      if (b.hang) for (const f of b.ropes || [0]) makeRope(dyn[dyn.length - 1], b, top, f);
      if (b.balloons) b.balloons.forEach((f, k) => makeBalloon(dyn[dyn.length - 1], b, top, f, k));
      if (skin === 'lamp') lampOn(dyn[dyn.length - 1]);
      // jefe final: la aspiradora patrulla de lado a lado (nunca se duerme) y lleva barra de vida
      if (b.patrol) { body.sleepThreshold = Infinity; Sleeping.set(body, false); Body.setInertia(body, body.inertia * 6);
        const bar = new Graphics(); front.addChild(bar);
        Object.assign(dyn[dyn.length - 1], {patrol: b.patrol, speed: b.speed || 160, dir: 1, vx: 0, stun: 0, bar, dust: 0});
        if (b.fly) blimp.setup(dyn[dyn.length - 1], b, cy, fly);
        else if (fly) { dyn[dyn.length - 1].enter = {t: 0, y: cy, ry: 0}; bar.alpha = 0; Body.setPosition(body, {x: b.x, y: cy - ENTER_DROP}); } }
    });
    // reto ¡RATONES CON CUETES!: uno sí y uno no de los ratones de a pie (no la Rata Jefa ni el que va montado), mínimo uno por sala
    const tntPick = new Set(); if (daily?.mod === 'tnt') { const el = R.mice.map((m, i) => i).filter(i => !R.mice[i].ride && R.mice[i].k !== 'boss' && !R.mice[i].tnt); el.forEach((i, k) => { if (k % 2 === 0) tntPick.add(i); }); }
    R.mice.forEach((m, mi) => {
      if (daily?.mod === 'helmet' && m.k === 'small') m = {...m, k: 'thimble'};   // reto ¡TODOS CON CASCO!
      if (tntPick.has(mi)) m = {...m, tnt: 1};
      const body = Bodies.circle(m.x, GROUND - m.y, m.r * 0.92, {density: 0.0012, friction: 0.8, restitution: 0.05, label: 'mouse'});
      Sleeping.set(body, true);
      // la Rata Jefa va montada en la aspiradora: despierta, sin rodar (se desliza con la fricción)
      if (m.ride) { body.sleepThreshold = Infinity; Sleeping.set(body, false); Body.setInertia(body, Infinity); body.friction = 1;
        const rb = dyn.find(o => o.enter && !o.enter.fly); if (rb) { rb.enter.ry = body.position.y - rb.enter.y; Body.setPosition(body, {x: m.x, y: body.position.y - ENTER_DROP}); } }
      // ojos normal/susto sin pupilas: las pupilas van aparte y siguen al gato (como los cerdos de AB2)
      // ratoncitos con gorro del mundo: Jardín = gorrito de bellota; Guarida = casco de minero con lamparita que alumbra hacia donde miran
      const hat = m.k !== 'small' ? null : bgTheme === 'lair' ? 'miner' : bgTheme === 'garden' ? 'acorn' : bgTheme === 'roof' ? 'paper' : null;
      const mt = mouseFaces(m.k, m.r, hat);
      const sp = new Sprite(mt.normal); sp.anchor.set(0.5); sp.scale.set(1 / 1.5);
      const R = m.r * 1.5, pup = {normal: new Graphics(), scared: new Graphics()};
      for (const sx of [-0.33, 0.33]) { pup.normal.circle(sx * R, 0, R * 0.1).fill(0x1B1D2A).circle(sx * R - R * 0.03, -R * 0.05, R * 0.035).fill(0xFFFFFF); pup.scared.circle(sx * R, 0, R * 0.065).fill(0x1B1D2A); }
      sp.addChild(pup.normal, pup.scared);
      let beam = null;
      if (hat === 'miner') { beam = new Container(); beam.position.set(0, -m.r * 0.65 * 1.5); const c = new Sprite(beamTex), g = new Sprite(lampGlowTex);
        c.anchor.set(0.02, 0.5); c.scale.set(m.r * 1.5 / 40); c.blendMode = g.blendMode = 'add'; g.anchor.set(0.5); g.scale.set(m.r * 1.5 / 60); c.rotation = Math.PI; beam.addChild(c, g); beam.cone = c; sp.addChild(beam); }
      // ratón con CUETES (los cerdos con TNT de AB2): abraza su cajita con mecha encendida; al morir truena como una caja de cuetes
      let fuse = null;
      if (m.tnt) { const bw = Math.round(m.r * 0.95), bh = Math.round(m.r * 0.75), K = 1.5, bx = new Sprite(blockTex('tnt', bw, bh, 5, 0)); bx.anchor.set(0.5); bx.scale.set(K);
        const cx = -R * 0.62, cy = R * 0.5; bx.position.set(cx, cy); bx.rotation = -0.2; const fg = new Graphics(), fx0 = cx - bh * K * 0.05, fy0 = cy - bh * K * 0.5;
        fg.moveTo(fx0, fy0).quadraticCurveTo(fx0 - R * 0.3, fy0 - R * 0.12, fx0 - R * 0.2, fy0 - R * 0.42).stroke({color: 0x2A1A10, width: 7}).stroke({color: 0xE8D6A8, width: 3.5});
        fuse = new Sprite(lampGlowTex); fuse.anchor.set(0.5); fuse.blendMode = 'add'; fuse.position.set(fx0 - R * 0.2, fy0 - R * 0.42); fuse.tint = 0xFFB040;
        sp.addChild(bx, fg, fuse); }
      // ratón DORMIDO (los cerdos dormidos de AB): "zz": 1 → ojos cerrados, burbuja de moco que se infla y se desinfla, Zzz y ronquido; despierta de un brinco
      let bub = null, mask = null; if (m.zz && !m.ride) { bub = new Graphics(); bub.circle(0, 0, 20).fill({color: 0xCFEFFF, alpha: 0.55}).stroke({color: 0x4F86C0, width: 2, alpha: 0.9}).circle(-7, -7, 5).fill({color: 0xFFFFFF, alpha: 0.95}).circle(8, 9, 2.5).fill({color: 0xFFFFFF, alpha: 0.6});
        bub.position.set(R * 0.12, R * 0.24); bub.scale.set(0.1);
        if (m.zz === 2) { mask = new Sprite(maskTex(R)); mask.anchor.set(0.5); mask.scale.set(0.5); mask.position.set(0, MASK_Y * R); sp.addChild(mask); }   // dormilón con ANTIFAZ
        sp.addChild(bub); }
      Composite.add(engine.world, body); actors.addChild(sp);
      dyn.push({body, sprite: sp, zz: bub ? 1 : 0, bub, mask, zs: bub ? [] : null, zAt: Math.random() * 1.5, shadow: contactShadow(m.x, m.r * 2.4), w: m.r * 2, h: m.r * 2, mat: 'mouse', kind: m.k, r: m.r, hat, bz: 0, tnt: !!m.tnt, fuse, enter: m.ride && dyn.some(o => o.enter) || null, life: LIFE[m.k], max: LIFE[m.k], mt, ph: Math.random() * 6, blinkAt: 1 + Math.random() * 3, tauntAt: 4 + Math.random() * 5, laugh: 0, ride: !!m.ride, pup, beam, look: {x: -1, y: 0}, glanceAt: 2 + Math.random() * 4, glance: null});
      // ratón colgado de globos (los cerdos con globos de AB2): "balloons": [f, …] y "lift" en el ratón
      if (m.balloons) m.balloons.forEach((f, n) => makeBalloon(dyn[dyn.length - 1], {x: m.x, w: m.r * 2, balloons: m.balloons, lift: m.lift}, m.y + m.r * 0.92, f, n));
    });
    fortX = R.blocks.reduce((s, b) => s + b.x, 0) / R.blocks.length; layerShelves();
  }
  // quita la sala actual (bloques, ratones, repisas, efectos); los gatos en espera se quedan
  // ---------- LATA DORADA escondida (decisión tomada, revisar con Samuel: el "huevo dorado" de Angry Birds) ----------
  // Una por nivel (sala 1), flotando ALTO sobre la fortaleza: solo se alcanza con un tiro bombeado a propósito. El gato que la toca
  // se la lleva (+5 mechones para él, la primera vez); queda guardada y en el selector la latita del nivel se vuelve dorada.
  // Nivel JSON: "gold": false (sin lata) o {"x":…, "y":…} (y = altura sobre el piso). Sin reto del día ni jefe.
  const GOLD_KEY = 'gatos.gold'; let goldGot = {}; try { goldGot = JSON.parse(localStorage.getItem(GOLD_KEY) || '{}') || {}; } catch (e) {}
  const goldTex = canvasTex(150, 150, k => { const g = k.createRadialGradient(75, 75, 10, 75, 75, 75); g.addColorStop(0, 'rgba(255,236,150,0.95)'); g.addColorStop(0.45, 'rgba(255,214,90,0.45)'); g.addColorStop(1, 'rgba(255,200,60,0)');
    k.fillStyle = g; k.fillRect(0, 0, 150, 150); }, 1.5);
  const goldCanTex = canvasTex(120, 110, k => ART.can(k, 14, 18, 92, 76, {tuna: true, gold: true, seed: 3}), 1.5);
  const glintTex = canvasTex(48, 48, k => { k.fillStyle = '#FFFFFF'; k.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 5 : 23; k.lineTo(24 + Math.cos(a) * r, 24 + Math.sin(a) * r); } k.closePath(); k.fill(); }, 1.5);
  let gold = null, goldN = 0, goldEye = null, goldWarnN = 0, goldRun = null;   // goldRun: la lata de ESTE intento ('new' = primera vez, 'old' = ya la tenías) → la muestra el panel de victoria
    // goldEye: el gato va directo a la lata → los ratones voltean a verla
  function dropGold() { if (gold) { gold.c.destroy({children: true}); gold = null; } }
  function placeGold(R) {
    goldRun = null; dropGold(); if (daily || isBoss() || R.gold === false) return;
    const h = dayHash("oro" + levelId), G = GRAVITY * 1e6, V = V_MAX * 0.95;   // con ~95 % del estirón: secreto difícil pero no imposible
    let x = R.gold?.x, hg = R.gold?.y;
    if (x == null) { const x0 = Math.round(Math.min(LEVEL_W - 220, Math.max(SLING.x + 1500, fortX + (h % 420) - 210)));
     // se prueba el lugar del sorteo y, si ahí hay globos de helio o un ratón/bloque colgado (los taparía), se recorre a un lado
     for (const o of [0, -300, 300, -460, 460, -620]) { x = Math.min(LEVEL_W - 220, Math.max(SLING.x + 1300, x0 + o));
      const dx = x - SLING.x, reach = SLING.h * 0.85 + V * V / (2 * G) - G * dx * dx / (2 * V * V);   // lo más alto que pasa un tiro a esa distancia
      let tall = 0; for (const b of R.blocks) if (Math.abs(b.x - x) < b.w / 2 + 160) tall = Math.max(tall, b.y ?? b.h);
      for (const m of R.mice || []) if (Math.abs(m.x - x) < 200) tall = Math.max(tall, (m.y ?? 0) + (m.r || 50));
      hg = Math.round(Math.min(reach - 90, Math.max(tall + 280, reach * 0.8)));
      if (!ropes.some(r => { if (!r.bal || r.cut) return false; const q = balPos(r); return Math.abs(q.x - x) < BAL_R + 130 && Math.abs(q.y - (GROUND - hg)) < BAL_R + 190; }) && !dyn.some(d => Math.abs(d.body.position.x - x) < d.w / 2 + 110 && Math.abs(d.body.position.y - (GROUND - hg)) < d.h / 2 + 150)) break; } }
    const c = new Container(), glow = new Sprite(goldTex), can = new Sprite(goldCanTex); glow.anchor.set(0.5); can.anchor.set(0.5); glow.scale.set(1.4); can.scale.set(1.05); glow.blendMode = 'add'; c.addChild(glow, can);
    const gl = [0, 1, 2].map(i => { const s = new Sprite(glintTex); s.anchor.set(0.5); s.blendMode = 'add'; c.addChild(s); return s; });
    c.position.set(x, GROUND - hg); actors.addChild(c);
    gold = {c, glow, can, gl, x, y: GROUND - hg, t: (h % 100) / 10, got: !!goldGot[levelId], take: null};
    if (gold.got) c.alpha = 0.32;   // ya la tienes: se queda como "fantasma" (se puede volver a tocar, sin premio)
  }
  function updateGold(dt) {
    if (!gold || gold.take) goldEye = null; if (!gold) return; const G = gold; G.t += dt; const t = G.t, c = G.c;
    if (G.take) { const u = (G.take.t += dt);   // ¡la agarró! crece con rebote, gira, sube y se encoge hacia arriba
      const k = u < 0.18 ? 1 + 0.9 * backOutE(u / 0.18) : Math.max(0, 1.9 * (1 - (u - 0.18) / 0.7));
      c.scale.set(k); c.rotation += dt * 9; c.y -= dt * 260; c.alpha = Math.min(1, 1.6 - u);
      if (G.lbl) { const q = Math.min(1, u / 0.25); G.lbl.scale.set(backOutE(q) * 1.1); G.lbl.y = G.ly - 60 * u; G.lbl.alpha = u > 1.6 ? Math.max(0, 1 - (u - 1.6) / 0.5) : 1; }
      if (u > 2.2) { if (G.lbl) G.lbl.destroy(); dropGold(); } return; }
    c.y = G.y + Math.sin(t * 2.1) * 16; c.rotation = Math.sin(t * 1.3) * 0.12; G.glow.alpha = 0.7 + 0.3 * Math.sin(t * 4); G.glow.scale.set(1.4 + 0.12 * Math.sin(t * 4));
    G.gl.forEach((s, i) => { const u = ((t * 0.8 + i / 3) % 1); s.position.set(Math.cos(i * 2.1) * 42, Math.sin(i * 2.1) * 30 - 6); s.alpha = Math.sin(u * Math.PI) * (u < 1 ? 1 : 0); s.scale.set(0.3 + 0.7 * Math.sin(u * Math.PI)); s.rotation = t * 2; });
    goldTing(G, dt);
    const f = flying; goldEye = null; if (!f || f.fade || state !== 'flying') return;
    const p = f.body.position, rr = CAT_R * (f.inflate?.k || 1), v = f.body.velocity, gx = G.x - p.x, gy = c.y - p.y, gd = Math.hypot(gx, gy);
    // ¡va por la lata! (cerca y acercándose): los ratones dejan de ver al gato y voltean a SU lata; el más cercano a ella grita
    if (gd < 900 && (gx * v.x + gy * v.y) / (gd * (Math.hypot(v.x, v.y) || 1)) > 0.55) { goldEye = {x: G.x, y: c.y};
      if (G.warn !== f) { G.warn = f; goldWarnN++;
        const m = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.zz).map(d => [d, Math.hypot(d.body.position.x - G.x, d.body.position.y - c.y) + (Math.abs(d.body.position.x - G.x) < 260 ? 900 : 0)]).sort((a, b) => a[1] - b[1])[0]?.[0];   // el más cercano que NO esté justo debajo (su globo taparía la lata)
        if (m) { say(m, ['¡LA LATA DE ORO NO!', '¡VA POR EL ORO!', '¡CUIDEN LA LATA!'][goldWarnN % 3], 1.3); SFX.squeak(); } } }
    if (Math.hypot(p.x - G.x, p.y - c.y) < rr + 70) takeGold(f);
  }
  // PISTA: la lata que aún no tienes lanza un DESTELLO grande (tamaño fijo en pantalla) la primera vez que la cámara la enseña en el
  // sobrevuelo (con "ting" suave) y luego, en la vista alejada, uno chico cada ~5 s sin sonido — en la vista completa la lata mide ~50 px.
  const flareTex = canvasTex(160, 24, k => { const g = k.createLinearGradient(0, 0, 160, 0); g.addColorStop(0, 'rgba(255,240,180,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,240,180,0)');
    k.fillStyle = g; k.beginPath(); k.ellipse(80, 12, 80, 5, 0, 0, Math.PI * 2); k.fill(); }, 1.5);
  function goldTing(G, dt) {
    if (G.ting) { const T = G.ting, u = (T.t += dt) / T.dur, z = cam.zoom || 1;
      const k = u < 0.25 ? backOutE(u / 0.25) : Math.max(0, 1 - (u - 0.25) / 0.75), px = T.big ? 1 : 0.45;
      T.c.scale.set(k * px / z / (G.c.scale.x || 1)); T.c.rotation = -G.c.rotation + u * 1.2; T.c.alpha = Math.min(1, k * 1.3);
      if (u >= 1) { T.c.destroy({children: true}); G.ting = null; } }
    if (G.got || G.ting || state === 'win' || state === 'lose') return;
    const sx = (G.x - cam.x) * cam.zoom + cam.sw / 2, sy = (G.c.y - cam.y) * cam.zoom + cam.sh / 2;
    let seen = sx > cam.sw * 0.06 && sx < cam.sw * 0.94 && sy > cam.sh * 0.1 && sy < cam.sh * 0.85;
    if (seen && ui.ban.visible) { const B = ui.ban.getBounds(); if (sx > B.x - 40 && sx < B.x + B.width + 40 && sy > B.y - 40 && sy < B.y + B.height + 10) seen = false; }   // no gastarlo tras el listón del nivel
    G.tcd = (G.tcd ?? 1.5) - dt;
    if (cam.mode === 'flyover' && seen && cam.flyT > 0.5 && !G.tung) { G.tung = true; goldFlash(G, true); }
    else if (seen && G.tcd <= 0 && (cam.mode === 'rest' || cam.mode === 'user') && (state === 'ready' || state === 'between')) goldFlash(G, false);
  }
  function goldFlash(G, big) {   // estrella de 4 picos con cruz de luz larga + halo, encima de la lata (hijo de la lata: la sigue al mecerse)
    const c = new Container(), h = new Sprite(goldTex), st = new Sprite(glintTex), f1 = new Sprite(flareTex), f2 = new Sprite(flareTex);
    for (const s of [h, st, f1, f2]) { s.anchor.set(0.5); s.blendMode = 'add'; }
    h.scale.set(1.1); h.alpha = 0.8; st.scale.set(2.6); f1.scale.set(1.5, 1.2); f2.scale.set(1.5, 1.2); f2.rotation = Math.PI / 2; f1.tint = f2.tint = 0xFFF1B0;
    c.addChild(h, f1, f2, st); c.position.set(18, -22); c.scale.set(0); G.c.addChild(c);
    G.ting = {c, t: 0, dur: big ? 0.9 : 0.6, big}; G.tcd = 4.5 + Math.random() * 1.5; G.tingN = (G.tingN || 0) + 1;
    if (big) SFX.glint?.(0.6);
  }
  // niveles que tienen lata: todos menos el del jefe y los que dicen "gold": false
  const goldable = id => { const L = levels[id]; return !!L && L.gold !== false && ![L, ...(L.rooms || [])].some(R => R.blocks.some(b => b.patrol)); };
  function takeGold(f) { const G = gold, first = !G.got, x = G.x, y = G.c.y; G.take = {t: 0}; goldN++; goldRun = first ? 'new' : (goldRun || 'old'); questProg('gold');
    // los ratones despiertos se lamentan: ¡era SU lata de oro! (el más cercano lo grita, los demás se agarran la cabeza)
    const ms = dyn.filter(d => d.mat === 'mouse' && !d.dead && !d.zz).sort((a, b) => Math.abs(a.body.position.x - x) - Math.abs(b.body.position.x - x));
    if (ms[0]) setTimeout(() => { if (!ms[0].dead) { say(ms[0], first ? ['¡NUESTRA LATA DE ORO!', '¡ESA ERA NUESTRA!', '¡NOOO, EL ORO!'][goldN % 3] : '¡OTRA VEZ NO!', 1.8); SFX.squeak?.(); } }, 350);
    fx.ring(x, y, 300, 0xFFE27A, 0.5); fx.burst('crumb', x, y, 26, 620, {up: 220, size: 1.2}); SFX.canOpen(); SFX.star(2); setTimeout(() => SFX.star(1), 120);
    if (first) { goldGot[levelId] = 1; try { localStorage.setItem(GOLD_KEY, JSON.stringify(goldGot)); } catch (e) {}
      const n = turnCat; if (n) { fur[n] = (fur[n] || 0) + 5; try { localStorage.setItem(FUR_KEY, JSON.stringify(fur)); } catch (e) {} } cam.shake(8); }
    const hatNow = first && Object.keys(goldGot).length === GOLD_HAT;   // justo la que completa el sombrero
    const wp = WORLDS.findIndex(w => w.levels.includes(levelId)), wNow = first && wp >= 0 && WORLDS[wp].levels.filter(goldable).every(id => goldGot[id]);   // ...o la que completa el mundo
    if (hatNow || wNow) setTimeout(() => { SFX.star(3); }, 500); if (wNow) setTimeout(() => { SFX.win(); cam.shake(10); }, 650);
    const L = new Text({text: first ? '¡LATA DORADA!\n+5 MECHONES' + (hatNow ? '\n¡SOMBRERO NUEVO!' : '') + (wNow ? '\n¡MUNDO DORADO! PREMIO EN EL MAPA' : '') : '¡LATA DORADA!', style: {fontFamily: 'Luckiest Guy', fontSize: 64, align: 'center', fill: '#FFE27A', stroke: {color: '#5A3A00', width: 12, join: 'round'}, dropShadow: {color: '#1F2240', distance: 6, angle: Math.PI / 2, blur: 0, alpha: 0.9}}});
    L.anchor.set(0.5); L.position.set(x, y - 150); L.scale.set(0); front.addChild(L); G.lbl = L; G.ly = y - 150; }
  function clearRoom() {
    for (const d of dyn) { d.dead = true; if (d.frz && !d.frz.g.destroyed) d.frz.g.destroy(); if (d.lit?.fl) d.lit.fl.destroy(); if (d.dz) d.dz.forEach(st => st.destroy()); if (d.lamp) { d.lamp.glow.destroy(); d.lamp.cone.destroy(); d.lamp = null; } Composite.remove(engine.world, d.body); d.sprite.destroy(); d.shadow.destroy(); if (d.bar && !d.bar.destroyed) d.bar.destroy(); }
    clearRopes(); dyn.length = 0; for (const b of shelves) Composite.remove(engine.world, b); shelves.length = movers.length = bumpers.length = portals.length = flowers.length = 0; wind.clear(); ropa.clear(); roomSp.splice(0).forEach(o => o.destroy());
    for (const b of bubbles) b.c.destroy({children: true}); bubbles.length = 0; booms.length = rockets.length = 0;
    for (const c of [trail, mDizzyC]) c.removeChildren().forEach(o => o.destroy()); fx.clear();
  }
  // transición: listón "¡SALA DESPEJADA!", cortinilla que barre la pantalla, se arma la sala nueva y sobrevuelo corto
  let roomFx = null;
  function nextRoom(bonus) {
    state = 'room'; roomFx = {t: bonus ? stampT - 1.5 : meterState.extraT >= 0 ? Math.min(0, meterState.extraT - 1.9) : 0, swapped: false, ban: false}; SFX.duck(2.5);
    queue.forEach((q, i) => { q.alert = 1; if (!q.hop) q.hop = {t: -0.1 - i * 0.12, dur: 0.55, x0: q.sprite.x, y0: q.sprite.y, x1: q.sprite.x, y1: q.sprite.y, h: 150}; });
  }
  function updateRoom(dt) {
    const r = roomFx; if (!r) return; r.t += dt;
    if (!r.ban && r.t >= 0) { r.ban = true; SFX.win(); ui.banner('¡SALA DESPEJADA!', roomIdx + 2 < rooms().length ? '¡VAMOS POR LA SIGUIENTE!' : '¡VAMOS POR LA ÚLTIMA!'); }
    const sw = app.screen.width, sh = app.screen.height, T0 = 1.5, TI = 0.45, TH = 0.25;
    // la cortinilla entra de izquierda a derecha, se queda un instante (aquí se cambia la sala) y sale hacia la derecha
    const uin = Math.min(1, Math.max(0, (r.t - T0) / TI)), uout = Math.min(1, Math.max(0, (r.t - T0 - TI - TH) / TI));
    const ease = u => u * u * (3 - 2 * u), lead = -sw * 0.25 + ease(uin) * sw * 1.5, tail = ease(uout) * sw * 1.5 - sw * 0.25;
    roomWipe.visible = r.t > T0 && uout < 1;
    if (roomWipe.visible) drawWipe(tail, lead, sw, sh);
    if (!r.swapped && uin >= 1) { r.swapped = true; ui.hideBanner();
      clearRoom(); dropGold(); roomIdx++; buildRoom(rooms()[roomIdx], true); syncFloors(); ui.setRooms(rooms().length, roomIdx);
      started = 0; slow = 0; slowVig = 0; slowVigSp.visible = false; lastFocus = 0; laughAll = 0; queue.forEach(q => { if (q.hop) q.sprite.position.set(q.hop.x0, q.hop.y0); q.hop = null; });
      cam.snapRest(); state = 'intro';
      cam.flyover(fortX, SLING.x, () => { if (state === 'intro') endTurn(); }, dyn.some(d => d.enter) ? 1.3 : 0); cam.flyT = 0.6; }
    if (uout >= 1) { roomFx = null; roomWipe.visible = false; }
  }
  // debajo del HUD: las cartas y el puntaje se quedan a la vista durante el cambio de sala (como AB2)
  const roomWipe = new Graphics(); roomWipe.visible = false; app.stage.addChildAt(roomWipe, app.stage.getChildIndex(hud));
  const wipeTxt = new Text({text: '', style: {fontFamily: 'Luckiest Guy', fontSize: 120, fill: '#FFE27A', stroke: {color: '#1F2240', width: 20, join: 'round'}, dropShadow: {color: '#1F2240', distance: 10, angle: Math.PI / 2, blur: 0, alpha: 0.95}}});
  wipeTxt.anchor.set(0.5); roomWipe.addChild(wipeTxt);
  function drawWipe(x0, x1, sw, sh) {
    // banda con orillas onduladas (como nube/cortina), del color oscuro del mundo, con rayitas de velocidad
    const g = roomWipe, col = [0x3A2418, 0x1F3A22, 0x15142A, 0x3A1C48][(level.world || 1) - 1] ?? 0x15142A, n = 9, amp = sw * 0.04;
    g.clear(); const edge = (x, k) => Array.from({length: n + 1}, (_, i) => [x + Math.sin(i * 1.7 + k) * amp + (i % 2 ? amp : 0), sh * i / n]);
    const L = edge(x0, 0), Rr = edge(x1, 2.1).reverse(), pts = [...L, ...Rr].flat();
    g.poly(pts).fill(col).stroke({color: 0x1F2240, width: 22, join: 'round'}); g.poly(pts).stroke({color: 0xFFC93C, width: 8, join: 'round'});
    const Lb = edge(x0 + amp * 0.6, 0), Rb = edge(x1 - amp * 0.6, 2.1).reverse(); g.poly([...Lb, ...Rb].flat()).fill({color: 0x000000, alpha: 0.18});
    for (let i = 0; i < 6; i++) { const y = sh * (0.12 + i * 0.15), w = sw * 0.12; g.roundRect(x1 - w - amp * 2 - (i % 3) * 30, y, w, 8, 4).fill({color: 0xFFFFFF, alpha: 0.12}); }
    wipeTxt.text = `SALA ${roomIdx + (roomFx && roomFx.swapped ? 1 : 2)} DE ${rooms().length}`; wipeTxt.scale.set(Math.min(sw, sh * 1.33) / 2048 * 1.6);
    wipeTxt.position.set(Math.max(x0, Math.min(x1, sw / 2)) , sh * 0.56); wipeTxt.visible = x1 - x0 > sw * 0.5;
  }
  const ui = new UI(app, {
    onRetry: () => buildLevel(levelId, false),
    onNext: () => { daily = null; buildLevel(LEVELS[(LEVELS.indexOf(levelId) + 1) % LEVELS.length], true); },
    onMenu: () => { ui.hide(); if (daily) { daily = null; buildLevel(levelId, false); } menus.showSelect((level.world || 1) - 1); },
    onPause: () => pause(),
    // tocar la tarjeta MISIONES del panel de fin abre el panel de misiones encima (el panel de fin se esconde y vuelve al regresar)
    onQuests: tab => { if (menus.blocking) return; SFX.whoosh(); ui.overlay.visible = false; menus.showQuests('results', tab); },
    mouseTex: mouseTex('boss', 66, 'laugh'), cats: bigCats, furTex: tuftTex,
  });
  let hatDirty = false; const QS0 = new URLSearchParams(location.search);
  const menus = new Menus(app, {
    eyeImg, furInfo, cats: bigCats, worlds: WORLDS, roomsOf: id => 1 + (levels[id]?.rooms?.length || 0), bossTex: mouseTex('boss', 66, 'laugh'), yarnTex: yarnTex[5], getYarn: () => yarnInv, balloonTex, getBalloon: () => balInv, chiliTex, getChili: () => chiInv, blizTex, getIce: () => iceInv, pawTex: pawCardTex, getPaw: () => pawInv, modTex: modTexs(),
    // TORRE DE LA SUERTE (AB2 Tower of Fortune): premios de hechizos que se suman al inventario
    smallMouseTex: mouseTex('small', 66, 'laugh'), bossFace: (expr, bruise = 0) => mouseTex('boss', 90, expr, false, null, bruise), dayStr, towerFree: new URLSearchParams(location.search).has('tower'),
    addSpell: (k, n) => { if (k === 'yarn') { yarnInv += n; saveYarn(); } else if (k === 'bal') { balInv += n; saveBal(); } else if (k === 'chi') { chiInv += n; saveChi(); } else if (k === 'ice') { iceInv += n; saveIce(); } else if (k === 'paw') { pawInv += n; savePaw(); } else if (k === 'fur') { for (const c of ['mako', 'omi', 'miu']) fur[c] = Math.min(FUR_XP[FUR_XP.length - 1], (fur[c] || 0) + n); try { localStorage.setItem(FUR_KEY, JSON.stringify(fur)); } catch (e) {} } }, furTex: tuftTex,
    // MISIONES DEL DÍA: lista + cobrar + íconos de cada tipo
    goldCan: goldCanTex, hasGold: id => !!goldGot[id], goldable: id => goldable(id), goldCount: () => Object.keys(goldGot).length, goldIn: p => WORLDS[p].levels.filter(id => goldGot[id]).length, goldOf: p => WORLDS[p].levels.filter(goldable).length,
    onQuestsBack: () => { ui.overlay.visible = true; ui.qRefresh(questInfo().ready + weekInfo().ready, (wk, i) => !!(wk ? weekQ() : quests()).q[i]?.claimed); }, getQuests: questInfo, claimQuest, getWeek: weekInfo, claimWeek, questIcons: {get ropa() { return shirtTex(); }, gold: goldCanTex, mice: mouseTex('small', 66, 'scared'), tnt: blockTex('tnt', 84, 66, 5, 0, true), wake: mouseTex('small', 66, 'sleep'), jar: blockTex('jar', 70, 110, 3, 0, true), box: blockTex('box', 100, 90, 4, 0, true), can: blockTex('can', 90, 90, 2, 0, true), spell: yarnTex[5]},
    onPlay: id => { daily = null; buildLevel(id, true); }, getDaily: dailyInfo, onDaily: startDaily,
    onPage: p => { if ((level.world || 1) !== p + 1) buildLevel(WORLDS[p].levels[0], false); },
    getHat: n => hats[n] || 'none', onHat: (n, h) => { setHat(n, h); hatDirty = true; }, allHats: QS0.has('allhats'),
    onHatsClose: () => { if (hatDirty) { hatDirty = false; buildLevel(levelId, false); } },
    onResume: () => {}, onRetry: () => buildLevel(levelId, false), onQuit: () => { if (daily) { daily = null; buildLevel(levelId, false); } menus.showSelect((level.world || 1) - 1); },
  });
  app.stage.addChild(qToast);   // aviso de misión cumplida: encima del HUD y del panel de victoria
  const pause = () => { if (!menus.blocking && !ui.open && state !== 'win' && state !== 'lose') menus.showPause(level.name); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); else if (app.renderer.gl?.isContextLost?.()) reloadLevel(); });
  // iPad: si el sistema le quita la memoria de video al juego, al volver se recarga el nivel (antes: pantalla negra)
  const reloadLevel = () => { const q = new URLSearchParams(location.search); q.set('level', levelId); location.replace('?' + q); };
  app.canvas.addEventListener('webglcontextrestored', () => setTimeout(reloadLevel, 50));
  // al girar la tablet a vertical aparece el aviso (CSS) y el juego se pausa
  addEventListener('resize', () => { if (matchMedia('(orientation: portrait) and (pointer: coarse)').matches) pause(); });
  // con ?level=… se entra directo al nivel (pruebas); si no, pantalla de título con el nivel 1-1 congelado detrás
  const QS = new URLSearchParams(location.search);
  if (QS.has('level') || QS.has('nofly')) buildLevel(levelId, !QS.has('nofly'));
  else { buildLevel(levelId, false); menus.showTitle(QS.has('skipintro')); }

  // CALIDAD ADAPTATIVA: en la tablet el cuello de botella es el relleno de GPU a 2048×1536 con resolución 2.
  // Si el promedio de 2 s pasa de ~21 ms/cuadro (<48 fps) bajamos un escalón de resolución (2 → 1.75 → 1.5 → 1.25 → 1);
  // tras ~30 s holgados (<13 ms) se intenta subir uno, pero un escalón que ya falló 2 veces queda vetado.
  // Se recuerda en localStorage para arrancar ya en el escalón bueno. Desactivado en Playwright (headless va a 12–30 fps) salvo ?adapt.
  const maxRes = app.renderer.resolution, RES = [2, 1.75, 1.5, 1.25, 1].filter(r => r <= maxRes + 1e-6);
  if (!RES.length || RES[0] < maxRes) RES.unshift(maxRes);
  const Q = {on: RES.length > 1 && !QS.has('hq') && (!navigator.webdriver || QS.has('adapt')), i: 0, acc: 0, n: 0, good: 0, fails: {}, log: []};
  // presupuesto de partículas que acompaña a la resolución (si la tablet sufre, también menos humo/astillas encimados)
  const fxK = r => r >= 1.75 ? 1 : r >= 1.5 ? 0.8 : r >= 1.25 ? 0.65 : 0.5;
  const setRes = (i, why) => { Q.i = i; app.renderer.resize(app.screen.width, app.screen.height, RES[i]); fx.k = fxK(RES[i]); Q.log.push(why + ' ' + RES[i]);
    try { localStorage.setItem('gatos.res', String(RES[i])); } catch (e) {} };
  if (Q.on) { const sv = +localStorage.getItem('gatos.res'); const j = RES.findIndex(r => Math.abs(r - sv) < 1e-6); if (j > 0) setRes(j, 'guardada'); }
  function adaptRes(ms) {
    if (!Q.on || document.hidden || ms > 250) return; // cuadros sueltos larguísimos = pestaña dormida o carga de nivel
    Q.acc += ms; Q.n++; if (Q.acc < 2000) return;
    const avg = Q.acc / Q.n; Q.acc = Q.n = 0;
    if (avg > 21 && Q.i < RES.length - 1) { Q.fails[Q.i] = (Q.fails[Q.i] || 0) + 1; Q.good = 0; setRes(Q.i + 1, 'baja ' + avg.toFixed(1) + 'ms'); }
    else if (avg < 13 && Q.i > 0 && (Q.fails[Q.i - 1] || 0) < 2) { if (++Q.good >= 15) { Q.good = 0; setRes(Q.i - 1, 'sube ' + avg.toFixed(1) + 'ms'); } }
    else Q.good = 0;
  }

  app.ticker.add(tk => {
    adaptRes(tk.deltaMS);
    const rdt = Math.min(tk.deltaMS, 50) / 1000; if (slow > 0) slow -= rdt;
    // viñeta del último ratón: se cierra rápido (0.15 s), se sostiene y se abre al salir de la cámara lenta
    if (slowVig > 0) { slowVig = slow > 0.3 ? Math.min(1, slowVig + rdt / 0.15) : Math.max(0, slowVig - rdt / 0.45); slowVigSp.alpha = slowVig * 0.85; slowVigSp.visible = slowVig > 0; }
    if (lastFocus > 0) { lastFocus -= rdt; if (lastFocus <= 0 && flying && cam.mode === 'follow') cam.follow(flying.body); }
    // con un menú abierto (título, niveles, pausa) el mundo se congela pero se sigue dibujando
    const dt = menus.blocking || ui.cardOpen ? 0 : rdt * dbgTs * (slow > 0.3 ? 0.3 : slow > 0 ? 1 - 0.7 * slow / 0.3 : 1); time += dt;
    // con el panel de victoria/derrota abierto, el HUD de juego (puntos, estrellas, Destructómetro, cartas) se desvanece (AB2)
    hud.alpha = ui.open ? Math.max(0, hud.alpha - rdt * 5) : 1; hud.visible = !menus.blocking && hud.alpha > 0; ui.hud.visible = !menus.blocking && !ui.open;
    ui.update(rdt); menus.update(rdt);
    if (screenFlash > 0) screenFlash = Math.max(0, screenFlash - rdt); flashSp.alpha = screenFlash / 0.12 * 0.22;
    bloomSp.visible = !!bloomP;
    if (bloomP) { bloomP.t += rdt; const u = bloomP.t / bloomP.life, q = toScreen(bloomP.x, bloomP.y), S = Math.max(app.screen.width, app.screen.height);
      bloomSp.position.set(q.x, q.y); bloomSp.tint = bloomP.tint; bloomSp.width = bloomSp.height = S * (0.55 + 0.35 * Math.min(1, u * 2.5)) * bloomP.k;
      bloomSp.alpha = (bloomP.t < 0.04 ? bloomP.t / 0.04 : Math.pow(Math.max(0, 1 - u), 1.8)) * 0.45 * bloomP.k;
      if (u >= 1) bloomP = null; }
    acc += dt * 1000;
    while (acc >= STEP_MS) { if (movers.length) moveMovers(STEP_MS); wind.step(); blimp.step(); Engine.update(engine, STEP_MS); portalStep(); flowerStep(); acc -= STEP_MS; }
    wind.anim(dt); ropa.anim(dt); animBumpers(dt); animPortals(dt); animPortFrz(dt); animSpinFrz(dt); animLiftFrz(dt); animFlowers(dt);
    for (const m of movers) { const q = m.body.position; if (m.px != null) for (const w of m.wheels) w.rotation += (q.x - m.px + (q.y - m.py) * (w.dir || 1)) / 15; m.px = q.x; m.py = q.y; m.sp.position.set(q.x, q.y); if (m.jolt > 0) { m.jolt = Math.max(0, m.jolt - dt * 2.5); m.sp.position.y += Math.sin(time * 55) * m.jolt * 8; m.sp.position.x += Math.sin(time * 41) * m.jolt * 3; } if (m.hoist) drawHoist(m); if (m.rot) { m.sp.rotation = m.body.angle; m.gear.rotation = m.body.angle * 4 + (m.gearX || 0); } if (m.spin || m.fall) m.sp.rotation = m.body.angle;
      // canastillas/tazas de noria: se columpian un poquito desde su perno (solo visual; más fuerte tras un golpe)
      if (m.whl) { const D = m.whl.drop; if (m.fall) { if (m.sp.pivot.y) { m.sp.pivot.set(0, 0); } }
        else { m.sp.pivot.set(0, -D); m.sp.position.y -= D; if (m.frz) { m.sp.rotation = m.frz.r0 ?? (m.frz.r0 = m.sp.rotation); } else { m.sw = Math.max((m.sw || 0) - dt * 0.6, m.jolt || 0); m.sp.rotation = (0.035 + m.sw * 0.2) * Math.sin(time * (2.1 + m.sw * 2) + m.whl.ph * 1.7); } } } if (m.wc) { m.wc.rotation = m.wa0 + m.whl.om * m.t; m.lights.forEach((l, j) => l.alpha = m.frz ? 0.12 + 0.1 * (j % 2) : 0.55 + 0.45 * ((Math.floor(time * 3) + j) % 3 === 0)); } }
    started += dt; dynFloors(); fx.update(dt); curBg?.update?.(dt, wind.winds.length ? bgFlow : null); if (laughAll > 0) laughAll -= dt;
    if (started > 1 && dt > 0) crush(dt);
    if (dt > 0) for (const d of dyn) if (d.patrol) driveRobot(d, dt); updateBubbles(dt); if (dt > 0) { updateBooms(dt); updateLitRockets(dt); } updateRopes(dt);
    { // zumbido del motor: volumen por distancia a la cámara, paneo según el lado de la pantalla
      const r = !menus.blocking && !ui.open && dyn.find(d => d.patrol && !d.blimp);
      if (r) { const rp = r.body.position, sxp = (rp.x - cam.x) * cam.zoom / (app.screen.width / 2), k = Math.max(0, 1 - Math.max(0, Math.abs(sxp) - 1) * 0.8);
        SFX.motor((0.45 + 0.55 * cam.zoom / 0.9) * k * (r.stun > 0 ? 0.5 : 1), sxp * 0.8, r.stun > 0 ? 0.6 : 0.8 + 0.4 * Math.min(1, Math.abs(r.vx) / r.speed)); }
      else SFX.motor(0);
    }
    aimTense(dt); tntAim(dt); trapHungry(dt); stageAim(dt); aimGaze(dt);
    for (const d of [...dyn]) { // copia: destroyDyn saca elementos durante el recorrido
      const p = d.body.position; d.sprite.position.set(p.x, p.y); d.sprite.rotation = d.body.angle;
      if (d.wob) { const w = d.wob; w.t += dt; const k = w.a * Math.exp(-w.t * 9); d.sprite.rotation += k * Math.sin(w.t * 55); if (w.t > 0.45) d.wob = null; }
      if (d.hurt > 0) { d.hurt -= dt; d.sprite.x += Math.sin(d.hurt * 90) * 6 * d.hurt / 0.35; }
      if (d.aimK > 0) { const k = d.aimK; d.sprite.rotation += Math.sin(time * 41) * 0.03 * k; d.sprite.y -= Math.abs(Math.sin(time * 17)) * d.h * 0.05 * k; d.sprite.x += Math.sin(time * 63) * 1.5 * k; } // le están apuntando: tiembla y da brinquitos
      if (d.lit && !d.lit.fly) { const u = Math.min(1, d.lit.t / R_FUSE); d.sprite.x += Math.sin(time * 80) * 3 * u; d.sprite.y += Math.sin(time * 67) * 1.5 * u; } // cohete con la mecha prendida: tiembla
      // fuera de la vista del nivel (salió volando o rodando por un lado / se hundió): se elimina y cuenta
      if (dt > 0 && started > 1 && !d.enter && (p.x < -100 || p.x > LEVEL_W + 100 || p.y > GROUND + 150 || p.y < BOUNDS.y0 - 300)) { destroyDyn(d); continue; }
      if (d.mat === 'mouse' && dt > 0 && started > 1 && !d.ride && !d.body.isSleeping) {
        // un ratón que rueda o va cayendo se va lastimando poco a poco (los golpes se acumulan hasta que muere)
        const sp = d.body.speed + Math.abs(d.body.angularVelocity) * d.r * 0.5;
        if (sp > 2.5) damage(d, dt * (sp - 2.5) * 0.6);
        // y no rueda para siempre: frenado de giro
        if (!d.dead) Body.setAngularVelocity(d.body, d.body.angularVelocity * Math.exp(-dt * 1.5));
      }
      if (d.dead) continue;
      if (d.soot) updateSoot(d, dt);
      if (d.heat) heatLook(d, dt);
      if (d.lamp) lampLook(d, dt);
      if (d.mat === 'mouse') animMouse(d, dt);
      // crujidos: una pieza que se tambalea (gira lento sin desplazarse mucho) rechina, como las torres de AB2
      else if (dt > 0 && started > 1 && !d.patrol && !d.body.isSleeping && time > (d.creakAt || 0)) {
        const av = Math.abs(d.body.angularVelocity);
        if (av > 0.004 && av < 0.035 && d.body.speed < 3) { SFX.creak(d.skin, Math.min(1, av / 0.02) * Math.min(1, d.w * d.h / 20000)); d.creakAt = time + 0.8 + Math.random() * 0.8; }
      }
      if (d.frz) frzLook(d, dt);
      if (d.scr) { d.scr.position.set(d.sprite.x, d.sprite.y); d.scr.rotation = d.sprite.rotation; }
      // altura = hueco entre el borde de abajo del cuerpo y la superficie (antes d.w/2: las tablas anchas quedaban "pegadas" al piso)
      const sy = surfaceY(p.x, p.y, d), hgt = Math.max(0, sy - d.body.bounds.max.y); d.shadow.position.set(p.x, sy);
      const par = surfStatic ? shelfShade : lvlBehind; if (d.shadow.parent !== par && !par.destroyed) par.addChild(d.shadow);
      // al salirse de la orilla de una repisa (o caer el bloque de abajo) la sombra no brinca encendida: se apaga y vuelve a aparecer abajo con fundido
      if (d.shY !== undefined && Math.abs(sy - d.shY) > 40) d.shK = 0; d.shY = sy; d.shK = Math.min(1, (d.shK ?? 1) + rdt / 0.2);
      d.shadow.alpha = Math.max(0, 1 - hgt / (sy < GROUND ? (d.mat === 'mouse' ? 140 : 260) : 420)) * d.shK * d.shK; // en repisa/bloque se desvanece antes
    }
    // sombra del gato en vuelo (AB2): aparece al acercarse al piso o a una repisa, se encoge con la altura y se apaga con fundido al cambiar de superficie
    { const f = flying, ok = f && !f.fade && !f.exploded && !f.gulp && f.sprite.visible && f.sprite.alpha > 0.5;
      if (!ok) { if (flyShadow.parent) flyShadow.alpha = 0; flyShadow.shY = undefined; }
      else { const b = f.body, p = b.position, sy = surfaceY(p.x, p.y, null), hgt = Math.max(0, sy - b.bounds.max.y), w = b.bounds.max.x - b.bounds.min.x;
        const par = surfStatic ? shelfShade : lvlBehind; if (flyShadow.parent !== par && !par.destroyed) par.addChild(flyShadow);
        if (flyShadow.shY !== undefined && Math.abs(sy - flyShadow.shY) > 40) flyShadow.shK = 0; flyShadow.shY = sy; flyShadow.shK = Math.min(1, (flyShadow.shK ?? 1) + rdt / 0.2);
        const k = Math.min(1, hgt / (sy < GROUND ? 300 : 480)), sw = w * 1.1 * (1 - 0.45 * k);
        flyShadow.position.set(p.x, sy); flyShadow.width = sw; flyShadow.height = Math.min(sw * 0.25, 40); flyShadow.alpha = (1 - k) * flyShadow.shK * flyShadow.shK; } }
    for (const d of trail.children) if (d.pop !== undefined && d.pop < 1) { d.pop = Math.min(1, d.pop + rdt / 0.22); const u = d.pop - 1; d.scale.set(d.tgt * (1 + 2.7 * u * u * u + 1.7 * u * u)); } // brotan con rebote
    updateTurn(dt); updateTutorial(rdt); updateTapHint(rdt);
    cam.update(dt > 0 && slow > 0 ? rdt : dt); // en la cámara lenta del último ratón la cámara se mueve a velocidad real (se acerca de verdad)
    if (shownScore < score) { shownScore = Math.min(score, shownScore + Math.max(50, (score - shownScore) * dt * 6)); }
    scoreTxt.text = Math.round(shownScore).toLocaleString('en-US');
    { const hs = Math.min(app.screen.width / 2048, app.screen.height / 1536) * 1.25; hud.scale.set(hs);
      scoreLbl.position.set(app.screen.width / hs - 40, 26); scoreTxt.position.set(app.screen.width / hs - 40, 62);
      hudStars.position.set(app.screen.width / hs - 40, 172); meter.position.set(app.screen.width / hs - 40, 268); updateQuestToast(rdt, hs); }
    updateGold(dt); updateMeter(rdt); updateStamp(rdt); updateHudStars(rdt); updateDeck(rdt);
    // aplicar cámara a capas (parallax solo en x)
    const sw = app.screen.width, sh = app.screen.height, z = cam.zoom * cam.pz, cx = cam.x + cam.sx, cy = cam.y + cam.sy;
    world.scale.set(z); world.position.set(sw / 2 - cx * z, sh / 2 - cy * z);
    applyLayers(curLayers, sw, sh, z, cx, cy);
    updateDark(rdt);
    // primer plano: un poco de parallax inverso
    const fgx = (cx - X0) * z * 0.12;
    bg.fl.position.set(-fgx - 140 * bg.fl.scale.y, sh + 90 * bg.fl.scale.y); bg.fr.position.set(sw - fgx + 140 * bg.fl.scale.y, sh + 90 * bg.fl.scale.y);
  });

  // cada capa es un Sprite con escala 1/res y posición en mundo: la envolvemos en un contenedor por capa
  const bgFlow = (x, y, f) => wind.flow(x + (cam.x + cam.sx - X0) * (1 - f), y);   // el aire de las turbinas también mece lo del fondo (punto de la capa → mundo)
  function applyLayers(layers, sw, sh, z, cx, cy) {
    layers.forEach((l, i) => {
      const lx = X0 + (cx - X0) * l.f;
      wraps[i].scale.set(z); wraps[i].position.set(sw / 2 - lx * z, sh / 2 - cy * z);
    });
  }

  const toScreen = (x, y) => ({x: app.screen.width / 2 + (x - cam.x) * cam.zoom, y: app.screen.height / 2 + (y - cam.y) * cam.zoom});
  window.GAME = {get ropa() { return ropa; }, get wind() { return wind; }, get tinacoN() { return tinacoN; }, get gold() { return gold ? {x: gold.x, y: Math.round(gold.y), h: GROUND - Math.round(gold.y), got: gold.got, take: !!gold.take, n: goldN, eye: !!goldEye, warn: goldWarnN, ting: gold.tingN || 0, tingOn: !!gold.ting, tcd: +(gold.tcd ?? 0).toFixed(2)} : {n: goldN}; }, get goldGot() { return {...goldGot}; }, resetGold: () => { goldGot = {}; try { localStorage.removeItem(GOLD_KEY); } catch (e) {} }, get quests() { return questInfo(); }, get gain() { const G = gainQ[0]; return {pl: G?.pl && [Math.round(G.pl.x), Math.round(G.pl.y), +G.pl.scale.x.toFixed(2), G.pl.alpha, G.pl.visible, G.pl.text, Math.round(G.pl.width)], n: gainN, lv: lvUpN, rw: !!rwGain, lvG: lvGain && {...lvGain}, q: gainQ.length, fly: !!G?.on, land: !!G?.land, t: G?.t ? +G.t.toFixed(2) : 0}; }, setLvGain: o => { lvGain = Object.assign({ttl: 2}, o); }, set gainHold(v) { gainHold = v; }, setGain: (k, n = 1) => { rwGain = {id: {yarn: SPELL_ID, balloon: BAL_ID, chili: CHILI_ID, ice: ICE_ID, paw: PAW_ID}[k], n, ttl: 2}; }, get week() { return weekInfo(); }, get qRun() { return questRun(); }, qSnapNow: () => { qSnap = qSnapNow(); return qSnap; }, claimWeek, weekProg, resetWeek: () => { weekS = null; try { localStorage.removeItem(WEEK_KEY); } catch (e) {} return weekInfo(); }, questProg, claimQuest, resetQuests: () => { questS = null; try { localStorage.removeItem(QUEST_KEY); } catch (e) {} return questInfo(); }, get qToast() { return {n: qToastN, t: +qToastT.toFixed(2), q: qToastQ.length, vis: qToast.visible}; }, get fur() { return {...fur}; }, furLv, setFur: (n, x) => { fur[n] = x; try { localStorage.setItem(FUR_KEY, JSON.stringify(fur)); } catch (e) {} }, get shotCats() { return shotCats; }, get trailIn() { return trail.parent === dark.top ? 'arriba' : 'mundo'; }, get dark() { return {on: dark.on, back: !!dark.back, k: +dark.k.toFixed(2), eyes: dark.ePool.filter(e => e.visible).length, seen: dark.seen || 0, glN: dark.glN || 0, glare: dyn.filter(d => d.glare && !d.dead).length, paws: dyn.filter(d => d.paws && d.paws.visible && !d.dead).length, seenM: dark.seenM, lights: dark.n2 || 0, cull: dark.cull || 0, L: dark.L.length, booms: dark.booms.length, n: dark.n}; }, blackout, get paw() { const r = spell.run; return {tex: () => [pawTex, pawCardTex].map(t => t?.source?.resource?.toDataURL?.()), log: pawLog, inv: pawInv, t: r?.type === 'paw' ? +r.t.toFixed(2) : null, hit: r?.nHit, g: r?.g}; }, get bmp() { return bumpers.map(bp => [Math.round(bp.body.position.x), Math.round(bp.body.position.y), bp.frzHit || 0, bp.n || 0]); }, crackBump: (i, k) => { const bp = bumpers[i]; if (bp?.frz) crackBump(bp, k, bp.body.position.x, bp.body.bounds.min.y); return !!bumpers[i]?.frz; }, get frzF() { const P = flowers[0]?.frz?.plug; return P ? [P.position.x, P.position.y] : null; }, get flLog() { return flLog; }, get flw() { return flowers.map(F => [Math.round(F.x), Math.round(F.y), F.r, F.kind || 'flor']); }, skipRoom: () => { if (state === 'ready' && roomIdx < rooms().length - 1) { nextRoom(0); return true; } return false; }, crackTrap: (i, k) => { const F = flowers[i]; if (F) trapJolt(F, k, F.x, F.y - F.r); return !!(F && F.frz); }, sayM: (i, s, dur = 2, sc = 1) => say(dyn[i], s, dur, sc), get bubs() { return bubbles.map(b => ({i: dyn.indexOf(b.d), gone: !!b.gone, x: Math.round(b.c.x), y: Math.round(b.c.y), oy: Math.round(b.oy), a: +b.c.alpha.toFixed(2)})); }, get bumpDbg() { return bumpers.map(b => b.dbg); }, get bumps() { return bumpers.map(b => b.n || 0); }, get movers() { return movers.map(m => ({x: m.body.position.x, y: m.body.position.y, t: m.t, fall: !!m.fall, car: !!m.whl, broke: !!m.broke, life: m.life == null ? null : Math.round(m.life * 10) / 10, dmg: m.dmg})); }, get ropes() { return ropes.map(r => ({cut: !!r.cut, x: r.A.x, y: r.A.y, len: r.len, bx: r.d.body.position.x, by: r.d.body.position.y, dead: !!r.d.dead, px: r.px, bal: !!r.bal, away: !!r.bal?.away, pop: !!(r.bal && r.cut && !r.bal.away)})); }, cutRopesNear, dropCar: i => dropCar(movers.filter(m => m.whl)[i], 1), castSpell, castBalloon, castChili, castIce, castPaw, crackPort: (i, k) => { const P = portals[i]; if (P?.frz) crackPort(P, k, P.x, P.y - P.r * 0.5); return !!portals[i]?.frz; }, crackLift: (i, k) => { const m = movers[i]; if (m?.frz) crackLift(m, k, m.body.position.x, m.body.position.y - 10); return !!movers[i]?.frz; }, crackSpin: (i, k) => { const m = movers[i]; if (m?.frz) crackSpin(m, k, m.x0, m.y0 - 30); return !!movers[i]?.frz; }, get frz() { return {rope: [ropeFrzN, ropeFrzLog, ropes.filter(r => !r.bal).map(r => r.frz ? (r.cut ? 'cortada' : +r.frz.t.toFixed(2)) : null)], lift: [liftFrzN, liftFrzLog, movers.map((m, i) => [i, m.frz ? [+m.frz.t.toFixed(2), m.frz.Z.cr, m.frz.Z.hit] : m.thaw ? ['roto', +(m.lK ?? 1).toFixed(2)] : m.spin ? 'aspas' : null, Math.round(m.body.position.x), Math.round(m.body.position.y), +m.t.toFixed(2)])], spin: [spinFrzN, spinFrzLog, movers.filter(m => m.spin).map(m => m.frz ? [+m.frz.t.toFixed(2), m.frz.cr, m.frz.hit || 0, +m.body.angle.toFixed(2)] : m.thaw ? ['roto', +(m.spK ?? 1).toFixed(2)] : null)], port: [portFrzN, portFrzLog, portals.map(P => P.frz ? [+P.frz.t.toFixed(2), P.frz.cr, P.frz.hit || 0] : P.thaw ? 'roto' : null)], bump: [bumpFrzN, bumpFrzLog, bumpers.map(bp => bp.frz ? [+bp.frz.t.toFixed(2), bp.frz.cr] : bp.thaw ? 'roto' : null)], trap: [trapFrzN, trapFrzLog, flowers.map(F => F.frz ? [+F.frz.t.toFixed(2), F.frz.cr] : F.thaw ? 'roto' : null)], bal: [balFrzN, balFrzLog, ropes.filter(r => r.bal).map(r => r.bal.frz ? +r.bal.frz.t.toFixed(2) : null)], N: spell.run?.N, n: frzN, log: frzLog, on: dyn.filter(d => d.frz).length, all: dyn.length, ice: iceInv, vig: +iceVigA.toFixed(2)}; }, get spell() { return {used: spell.used, kind: spell.kind, running: !!spell.run, inv: yarnInv, bal: balInv, chi: chiInv, chiAvail: chiAvail(), avail: spellAvail(), balAvail: balAvail(), balls: spell.run ? spell.run.balls.length : 0, infl: dyn.filter(d => d.infl).length}; }, app, cam, catT, get queue() { return queue; }, swapCat, get onSling() { return onSling; }, menus, pause, engine, sling, launch, ui, buildLevel, get levelId() { return levelId; }, get daily() { return daily; }, dailyInfo, startDaily, get room() { return roomIdx; }, get rooms() { return rooms().length; }, killMice: () => dyn.filter(d => d.mat === 'mouse').forEach(d => destroyDyn(d)), toScreen, tap: () => { if (canPower(flying)) { flying.power = true; activatePower(flying); } }, get score() { return score; }, addPts: v => { score += v; }, meter: meterState, wreck, get dyn() { return dyn; }, debugBreak: i => destroyDyn(dyn[i]), splash: (x, y, w = 120, h = 160) => fx.splash(x, y, w, h), fx, hitRobot: (d, a) => damage(d, a), stirM: i => stirMouse(dyn[i]), wakeM: i => wakeMouse(dyn[i]), boom: (x, y, dmg = 0, push = 0) => { fx.explosion(x, y, 200); blast(x, y, 280, push, dmg); startle(x, 1); cam.shake(30); }, get state() { return state; }, get bg() { return curBg; }, get flying() { return flying; }, get slideN() { return slideN; }, get landN() { return [landN, heavyN, grassN, kickN, chipN, dustyN]; }, get nearN() { return nearN; }, get gaze() { return {n: gazeN, me: meN, dist: dyn.filter(d => d.aimDist != null && d.mat === 'mouse' && !d.dead).map(d => [dyn.indexOf(d), d.aimDist, Math.round(d.w)]), on: dyn.filter(d => d.aimLook).map(d => dyn.indexOf(d)), look: dyn.filter(d => d.look).map(d => [dyn.indexOf(d), +d.look.x.toFixed(2), +d.look.y.toFixed(2)])}; }, get aim() { return {hold: +aimHold.toFixed(2), nerv: +aimNerv.toFixed(2), ep: aimEp, peak: aimPeak, log: aimLog}; }, get grrN() { return grrN; }, get joyN() { return joyN; }, joyQueue, get joy() { return [...cards.values()].filter(c => c.joy).map(c => +c.joy.t.toFixed(2)); }, get chargedN() { return chargedN; }, get stage() { return {n: stgN, log: stgLog, on: stgOn ? (stgOn.bal ? 'bal' + ropes.indexOf(stgOn) : ropes.includes(stgOn) ? 'cue' + ropes.indexOf(stgOn) : stgOn.spin ? 'asp' + movers.indexOf(stgOn) : isLift(stgOn) ? 'pla' + movers.indexOf(stgOn) : portals.includes(stgOn) ? 'aro' + stgOn.i : 'reb' + bumpers.indexOf(stgOn)) : null, gk: ropes.filter(r => r.bal).map(r => +(r.bal.aimK || 0).toFixed(2)), fear: [balFearN, balFearLog], rope: [ropeFearN, ropeFearLog], rk: ropes.filter(r => !r.bal).map(r => +(r.aimK || 0).toFixed(2)), pk: portals.map(P => +(P.aimK || 0).toFixed(2)), bk: bumpers.map(b => +(b.aimK || 0).toFixed(2)), sk: movers.filter(m => m.spin && m.R).map(m => [movers.indexOf(m), +(m.aimK || 0).toFixed(2)]), lift: [liftFearN, liftFearLog], lk: movers.filter(isLift).map(m => [movers.indexOf(m), +(m.aimK || 0).toFixed(2)])}; }, get sad() { return {n: sadN, log: sadLog, on: flowers.map(F => F.sadT == null ? null : +F.sadT.toFixed(2))}; }, get hungry() { return {n: hungN, on: hungF ? flowers.indexOf(hungF) : -1, log: hungLog, w: flowers.map(F => +(F.want || 0).toFixed(2))}; }, get tntAim() { return {n: tntAimN, on: tntAimD ? dyn.indexOf(tntAimD) : -1, log: tntAimLog, k: dyn.filter(d => d.mat === 'tnt').map(d => +(d.aimK || 0).toFixed(2))}; }, get strain() { return strain ? [+strain.t.toFixed(2), strain.on, !!strain.sw, strainN] : [0, false, false, strainN]; }, get slingGrr() { return slingGrr ? [+slingGrr.t.toFixed(2), !!slingGrr.mk, slingGrrN] : [null, false, slingGrrN]; }, grrQueue, get grr() { return [...cards.values()].filter(c => c.grr).map(c => [+c.grr.t.toFixed(2), !!c.grr.mk]); }, get landLog() { return landLog; }, syncFloors, get floors() { return [fx.floors.length, fx.floorHits]; }, get chipLog() { return chipLog; }, set ts(v) { dbgTs = v; }, massLog: () => GAME.dyn.filter(d => !d.dead).map(d => [d.mat, +d.body.mass.toFixed(1)]), get flyShadow() { return {a: +flyShadow.alpha.toFixed(2), x: Math.round(flyShadow.x), y: Math.round(flyShadow.y), w: Math.round(flyShadow.width), on: !!flyShadow.parent}; }, get bubbles() { return bubbles.length; }, rockets, rktLog, portLog, flLog, get warned() { return [warnedTnt, warnedPort, warnedFl, +readyIdle.toFixed(1)]; }, get flowers() { return flowers.map(F => ({kind: F.kind || 'flower', mx: F.mx, my: F.my, x: F.x, y: F.y, r: F.r, a: F.a, hold: !!F.hold, bonk: F.bonk || 0, pop: F.pop || 0, blast: F.blast || 0, lid: F.lv ? [Math.round(F.lv.x || 0), Math.round(F.lv.y), +F.lv.r.toFixed(2)] : null, solid: !!F.body})); }, get portals() { return portals.map(P => ({x: P.x, y: P.y, r: P.r, a: P.a})); }, endTurn, get last() { return {n: lastN, on: !!last, t: last ? +last.t.toFixed(2) : null, state}; }, lastGive: () => { if (last) last.give = 1; }, get turnKills() { return turnKills; }, get roomShots() { return roomShots; }, get stamp() { return stamp.visible ? stampTxt.text : ''; }, get cards() { return [...cards.values()].filter(c => !c.gone).map(c => { const g = c.getGlobalPosition(); return {id: c.qid, x: g.x, y: g.y, sel: !!onSling && onSling.id === c.qid}; }); }, get quality() { return {on: Q.on, res: app.renderer.resolution, fxK: fx.k ?? 1, steps: RES, i: Q.i, fails: Q.fails, log: Q.log}; }, get bloom() { return {n: bloomN, on: !!bloomP, a: +bloomSp.alpha.toFixed(2), w: Math.round(bloomSp.width), x: Math.round(bloomSp.x), y: Math.round(bloomSp.y)}; }, get slowVig() { return {v: +slowVig.toFixed(2), a: +slowVigSp.alpha.toFixed(2), vis: slowVigSp.visible, w: slowVigSp.width, idx: app.stage.children.indexOf(slowVigSp), n: app.stage.children.length, slow: +slow.toFixed(2)}; }, hats, setHat: (n, h) => { setHat(n, h); buildLevel(levelId, false); }, ready: true};
}
main().catch(e => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#fff">${e.stack || e}</pre>`); });
