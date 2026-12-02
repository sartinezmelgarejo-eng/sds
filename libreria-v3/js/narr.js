// Narración con voz (speechSynthesis): una voz por papel, trozos ≤180 caracteres (Chrome corta enunciados largos), karaoke por palabra.
const SS = window.speechSynthesis;
let voices = [];
const loadVoices = () => { voices = SS ? SS.getVoices() : []; };
if (SS) { loadVoices(); SS.onvoiceschanged = loadVoices; }
const FEM = /(paulina|monica|mónica|helena|laura|lucia|lucía|sabina|marisol|elvira|dalia|female|mujer|soledad|angelica|angélica|esperanza|francisca|camila|isabela|ximena|google español de estados unidos)/i;
const MAS = /(juan|jorge|diego|carlos|pablo|enrique|alvaro|álvaro|raul|raúl|male|hombre|andres|andrés|tomás|tomas|gonzalo|reed|daniel)/i;
const pref = v => (/premium|enhanced|mejorad|natural|neural|siri/i.test(v.name) ? 3 : 0) + (/es[-_]MX/i.test(v.lang) ? 2 : /^es/i.test(v.lang) ? 1 : 0);
export function voiceFor(role, lang = 'es') {
  const saved = JSON.parse(localStorage.getItem('v3-voces') || '{}');
  if (saved[role]) { const v = voices.find(x => x.name === saved[role]); if (v) return v; }
  const L = voices.filter(v => v.lang.toLowerCase().startsWith(lang)).sort((a, b) => pref(b) - pref(a));
  if (!L.length) return voices.find(v => /^es/i.test(v.lang)) || null;
  if (role === 'detalle') return L.find(v => FEM.test(v.name)) || L[0];
  if (role === 'fecha' || role === 'titulo') return L.find(v => MAS.test(v.name)) || L[0];
  return L[Math.floor(Math.random() * Math.min(L.length, 4))];
}
export const listVoices = () => voices.filter(v => /^(es|en)/i.test(v.lang));
export const hasVoice = () => !!SS;
export function langOf(t) { const s = ' ' + String(t).toLowerCase() + ' '; const en = (s.match(/ (the|and|of|to|was|were|which|that|with|from|his|their) /g) || []).length; const es = (s.match(/ (el|la|los|las|de|que|y|en|del|por|con|una|su) /g) || []).length; return en > es + 1 ? 'en' : 'es'; }
export function chunks(t, max = 180) {
  const out = []; let s = String(t || '').replace(/\s+/g, ' ').trim();
  while (s.length > max) { let k = s.lastIndexOf('. ', max); if (k < 60) k = s.lastIndexOf(', ', max); if (k < 60) k = s.lastIndexOf(' ', max); if (k < 1) k = max; out.push(s.slice(0, k + 1).trim()); s = s.slice(k + 1).trim(); }
  if (s) out.push(s); return out;
}
// años y números para que la voz los diga bien
export function speakable(t) {
  return String(t).replace(/(\d+)\s*a\.\s*C\./g, '$1 antes de Cristo').replace(/\bd\.\s*C\./g, 'después de Cristo').replace(/\bc\.\s*(?=\d)/g, 'hacia ').replace(/\bp\.\s*(\d+)/g, 'página $1');
}
let gen = 0, rate = parseFloat(localStorage.getItem('v3-rate') || '1');
export const getRate = () => rate;
export function setRate(r) { rate = r; localStorage.setItem('v3-rate', r); }
// segs: [{role, text, lang?}] — cb.onSeg(i), cb.onWord(i, charStart, len), cb.onEnd(completed)
export function speak(segs, cb = {}) {
  stop(); const my = ++gen;
  const flat = [];
  segs.forEach((s, si) => { let off = 0; for (const c of chunks(s.text)) { const at = s.text.indexOf(c.slice(0, 20), off); flat.push({ si, role: s.role, text: c, lang: s.lang || langOf(c), off: at < 0 ? off : at }); off = (at < 0 ? off : at) + c.length; } });
  let k = 0;
  const next = () => {
    if (my !== gen) return;
    if (k >= flat.length) { cb.onEnd && cb.onEnd(true); return; }
    const f = flat[k++]; cb.onSeg && cb.onSeg(f.si);
    if (!SS || !voices.length) { const ms = Math.max(1600, f.text.length * 55 / rate); cb.onWord && cb.onWord(f.si, f.off, f.text.length); setTimeout(next, ms); return; }
    const u = new SpeechSynthesisUtterance(speakable(f.text)); const v = voiceFor(f.role, f.lang); if (v) { u.voice = v; u.lang = v.lang; } else u.lang = f.lang === 'en' ? 'en-US' : 'es-MX';
    u.rate = rate * (f.role === 'fecha' ? .92 : 1); u.pitch = f.role === 'fecha' ? .85 : 1;
    const spoken = speakable(f.text), ratio = f.text.length / Math.max(1, spoken.length);
    u.onboundary = e => { if (e.name === 'word' || e.charIndex != null) cb.onWord && cb.onWord(f.si, f.off + Math.round(e.charIndex * ratio), e.charLength || 6); };
    u.onend = () => setTimeout(next, f.role === 'fecha' ? 150 : 260);
    u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') return; setTimeout(next, 200); };
    SS.speak(u);
  };
  next();
  return () => stop();
}
export function stop() { gen++; if (SS) SS.cancel(); }
let wake = null;
export async function keepAwake(on) { try { if (on && 'wakeLock' in navigator) wake = await navigator.wakeLock.request('screen'); else if (!on && wake) { wake.release(); wake = null; } } catch (e) {} }
