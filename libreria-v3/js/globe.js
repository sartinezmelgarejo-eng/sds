// Globo WebGL: proyección ortográfica de una textura equirectangular, sombreado día/noche, atmósfera; pines en canvas 2D encima.
const VS = `attribute vec2 p;varying vec2 v;void main(){v=p;gl_Position=vec4(p,0.,1.);}`;
const FS = `precision highp float;varying vec2 v;uniform sampler2D t;uniform float lon0,lat0,R,asp;uniform vec3 sun;uniform float night;
void main(){vec2 q=vec2(v.x*asp,v.y)/R;float d2=dot(q,q);
 if(d2>1.0){float a=smoothstep(1.16,1.0,sqrt(d2));gl_FragColor=vec4(.32,.55,.95,1.)*a*.38;return;}
 float z=sqrt(1.0-d2);float sl=sin(lat0),cl=cos(lat0);
 float lat=asin(q.y*cl+z*sl);float lon=lon0+atan(q.x,z*cl-q.y*sl);
 vec2 uv=vec2(fract((lon+3.14159265)/6.2831853),.5-lat/3.14159265);
 vec3 c=texture2D(t,uv).rgb;float light=.42+.58*pow(z,.6);
 if(night>.5){float l=max(0.,dot(normalize(vec3(q,z)),normalize(sun)));float day=clamp((l+.08)/.3,0.,1.);light*=.36+.64*day;c=mix(c+vec3(.1,.07,.05),c,day);}
 float rim=smoothstep(.80,1.0,d2);c=mix(c*light,vec3(.45,.65,1.),rim*.35);
 gl_FragColor=vec4(c,1.);}`;
const rad = Math.PI / 180;
export class Globe {
  constructor(el, o = {}) {
    this.el = el; this.o = o; this.lon = o.lon ?? -100; this.lat = o.lat ?? 20; this.zoom = o.zoom ?? 1;
    this.pins = []; this.focus = null; this.cb = null; this.night = o.night ?? 1;
    this.gl_c = el.querySelector('.g-gl') || el.appendChild(Object.assign(document.createElement('canvas'), { className: 'g-gl' }));
    this.ov = el.querySelector('.g-ov') || el.appendChild(Object.assign(document.createElement('canvas'), { className: 'g-ov' }));
    const gl = this.gl = this.gl_c.getContext('webgl', { antialias: true, premultipliedAlpha: true, alpha: true });
    this.ok = !!gl;
    if (gl) {
      const sh = (ty, s) => { const x = gl.createShader(ty); gl.shaderSource(x, s); gl.compileShader(x); return x; };
      const pr = this.pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      this.u = {}; for (const k of ['t', 'lon0', 'lat0', 'R', 'asp', 'sun', 'night']) this.u[k] = gl.getUniformLocation(pr, k);
      this.tex = gl.createTexture();
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this.ready = true; this.draw(); this.el.classList.add('on'); };
      img.src = o.tex || (innerWidth < 700 ? 'libreria-v3/img/earth-1024.webp' : 'libreria-v3/img/earth-2048.webp');
    }
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(el);
    this.io = new IntersectionObserver(es => { this.vis = es[0].isIntersecting; if (this.vis) this.draw(); }); this.io.observe(el);
    this._drag(); this.resize();
  }
  resize() {
    const r = this.el.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2);
    const W = Math.max(1, Math.round(r.width)), H = Math.max(1, Math.round(r.height));
    if (W === this.W && H === this.H && d === this.dpr) return;
    this.W = W; this.H = H; this.dpr = d;
    for (const c of [this.gl_c, this.ov]) { c.style.position = 'absolute'; c.style.inset = '0'; c.width = Math.round(this.W * d); c.height = Math.round(this.H * d); c.style.width = this.W + 'px'; c.style.height = this.H + 'px'; }
    this.draw();
  }
  get R() { return Math.min(this.W, this.H) / 2 * 0.92 * this.zoom; }
  proj(la, ln) {
    const φ = la * rad, λ = ln * rad, l0 = this.lon * rad, p0 = this.lat * rad, cφ = Math.cos(φ);
    const x = cφ * Math.sin(λ - l0), y = Math.cos(p0) * Math.sin(φ) - Math.sin(p0) * cφ * Math.cos(λ - l0), z = Math.sin(p0) * Math.sin(φ) + Math.cos(p0) * cφ * Math.cos(λ - l0);
    return { x: this.W / 2 + x * this.R, y: this.H / 2 - y * this.R, z };
  }
  setPins(p) { this.pins = p || []; this.draw(); }      // [{la, ln, n, vago, id, hot}]
  setFocus(f) { this.focus = f; this.draw(); }          // {la, ln, label}
  onPick(cb) { this.cb = cb; }
  flyTo(la, ln, ms = 1100) {
    if (la == null) return; cancelAnimationFrame(this._fa);
    const a = { lon: this.lon, lat: this.lat }; let dl = ((ln - a.lon + 540) % 360) - 180; const t0 = performance.now();
    const red = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = now => { const t = red ? 1 : Math.min(1, (now - t0) / ms), e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.lon = a.lon + dl * e; this.lat = a.lat + (Math.max(-60, Math.min(60, la)) - a.lat) * e; this.draw(); if (t < 1) this._fa = requestAnimationFrame(step); };
    this._fa = requestAnimationFrame(step);
  }
  draw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this._draw(); });
  }
  _draw() {
    const gl = this.gl, d = this.dpr;
    if (gl && this.ready) {
      gl.viewport(0, 0, this.gl_c.width, this.gl_c.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1i(this.u.t, 0); gl.uniform1f(this.u.lon0, this.lon * rad); gl.uniform1f(this.u.lat0, this.lat * rad);
      gl.uniform1f(this.u.R, this.R / (this.H / 2)); gl.uniform1f(this.u.asp, this.W / this.H);
      const h = new Date().getUTCHours() + new Date().getUTCMinutes() / 60, sl = (12 - h) * 15 - this.lon;   // sol real: subsolar
      gl.uniform3f(this.u.sun, Math.sin(sl * rad), 0.25, Math.cos(sl * rad)); gl.uniform1f(this.u.night, this.night);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    const c = this.ov.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, this.W, this.H);
    if (!this.ready) { c.strokeStyle = 'rgba(201,168,106,.35)'; c.beginPath(); c.arc(this.W / 2, this.H / 2, this.R, 0, 7); c.stroke(); }
    const pc = this.o.pinColor || '230,200,130', sc = Math.max(.6, Math.min(1.4, this.R / 260));
    this._hits = [];
    for (const p of this.pins) {
      const q = this.proj(p.la, p.ln); if (q.z < 0.03) continue;
      const r = (1.3 + Math.log2((p.n || 1) + 1) * 1.05) * sc;
      if (p.vago) { const g = c.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.2); g.addColorStop(0, `rgba(${pc},.28)`); g.addColorStop(1, `rgba(${pc},0)`); c.fillStyle = g; c.beginPath(); c.arc(q.x, q.y, r * 3.2, 0, 7); c.fill(); continue; }
      c.globalAlpha = .35 + .6 * q.z; c.fillStyle = p.hot ? 'rgba(255,236,190,.95)' : `rgba(${pc},.55)`; c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.fill();
      c.strokeStyle = `rgba(${pc},.95)`; c.lineWidth = .8; c.stroke(); c.globalAlpha = 1;
      this._hits.push([q.x, q.y, Math.max(r, 7), p]);
    }
    if (this.focus) {
      const q = this.proj(this.focus.la, this.focus.ln);
      if (q.z > 0) { const t = (performance.now() / 900) % 1;
        c.strokeStyle = '#fff3d6'; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y, 8, 0, 7); c.stroke();
        c.fillStyle = '#fff3d6'; c.beginPath(); c.arc(q.x, q.y, 3.2, 0, 7); c.fill();
        c.globalAlpha = 1 - t; c.beginPath(); c.arc(q.x, q.y, 8 + t * 22, 0, 7); c.stroke(); c.globalAlpha = 1;
        if (this.focus.label) { c.font = '600 13px "Fraunces", Georgia, serif'; c.fillStyle = 'rgba(0,0,0,.6)'; const w = c.measureText(this.focus.label).width;
          c.fillRect(q.x + 13, q.y - 11, w + 12, 21); c.fillStyle = '#fff3d6'; c.fillText(this.focus.label, q.x + 19, q.y + 4); }
        if (this.vis && !matchMedia('(prefers-reduced-motion: reduce)').matches) { clearTimeout(this._pt); this._pt = setTimeout(() => this.draw(), 40); }
      }
    }
  }
  _drag() {
    let s = null; const el = this.ov;
    el.addEventListener('pointerdown', e => { s = { x: e.clientX, y: e.clientY, lon: this.lon, lat: this.lat, m: 0 }; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', e => { if (!s) return; const dx = e.clientX - s.x, dy = e.clientY - s.y; s.m = Math.max(s.m, Math.hypot(dx, dy));
      if (s.m > 4) { cancelAnimationFrame(this._fa); const k = 90 / this.R; this.lon = s.lon - dx * k; this.lat = Math.max(-70, Math.min(70, s.lat + dy * k)); this.draw(); } });
    el.addEventListener('pointerup', e => { const tap = s && s.m <= 4; s = null; if (tap && this.cb) { const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      let best = null, bd = 1e9; for (const [hx, hy, hr, p] of this._hits || []) { const dd = Math.hypot(hx - x, hy - y); if (dd < hr + 6 && dd < bd) { bd = dd; best = p; } } if (best) this.cb(best); } });
    el.addEventListener('wheel', e => { if (!this.o.wheel) return; e.preventDefault(); this.zoom = Math.max(.7, Math.min(4, this.zoom * Math.exp(-e.deltaY * .0015))); this.draw(); }, { passive: false });
  }
  destroy() { this.ro.disconnect(); this.io.disconnect(); cancelAnimationFrame(this._fa); clearTimeout(this._pt); const l = this.gl && this.gl.getExtension('WEBGL_lose_context'); l && l.loseContext(); }
}
