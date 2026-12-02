/* Librería v3 · engine.js · Ronda 2 (Fable)
   ES module: stars(), spectrum(), crawl helpers, utilidades de era.
   El globo lo implementa la app (WebGL) en <div class="globe"><canvas class="g-gl"><canvas class="g-ov"></div>. */

export const ERA_COL=['#5b6b8a','#8a7a5b','#9a6b3b','#4e8f7a','#2e8f6a','#7a8f3a','#a0623c','#b9414a','#8e6a2f','#6e7b2f','#2f7f8f','#3a6fa8','#6b4a9a','#c6453b','#2f6fb8','#8a3a7a','#2a5aa0','#2f8f5a'];
/* fin de cada era (el inicio viene de core.eras[i].y0) */
export const ERA_END=[-3000,-1500,-500,250,900,1325,1519,1570,1700,1810,1857,1876,1910,1940,1976,1988,2018,2030];
export const ERA_MAT=['polvo','barro','jade','piedra','estuco','obsidiana','oro','hierro','plata','madera','bronce','papel','laton','acero','concreto','plastico','vidrio','pantalla'];
export function eraOf(year,eras){for(let i=0;i<eras.length;i++){if(year<ERA_END[i])return i}return eras.length-1}
export function setEraVars(root=document.documentElement){ERA_COL.forEach((c,i)=>root.style.setProperty('--era-'+i,c))}
export const seeded=seed=>{let s=Math.floor(seed)%2147483647||7;return()=>{s=s*16807%2147483647;return s/2147483647}};
export const daySeed=(d=new Date())=>d.getFullYear()*372+d.getMonth()*31+d.getDate();
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- Cielo de estrellas (canvas 2D, estático, sembrado por la fecha) ----------
   stars(canvas,{n,seed,color:[r,g,b],bg:[c1,c2]|null,nebulae:[[fx,fy,fr,rgba]],maxR,minA,alpha,twinkle})
   → {redraw(), resize(), destroy()}  · se repinta en resize (debounce) · pausa fuera de pantalla. */
export function stars(cv,o={}){
  const dpr=Math.min(2,devicePixelRatio||1);let raf=0,vis=true,io=null,t0=0;
  function paint(time){
    const W=cv.clientWidth||innerWidth,H=cv.clientHeight||innerHeight;cv.width=W*dpr;cv.height=H*dpr;const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);
    const rnd=seeded((o.seed??daySeed())+1);
    if(o.bg){const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,o.bg[0]);g.addColorStop(1,o.bg[1]);c.fillStyle=g;c.fillRect(0,0,W,H)}else c.clearRect(0,0,W,H);
    for(const [fx,fy,fr,col] of (o.nebulae||[[.2,.15,.35,'rgba(59,47,107,.28)'],[.8,.75,.4,'rgba(47,163,154,.14)'],[.55,.4,.3,'rgba(201,168,106,.07)']])){const rg=c.createRadialGradient(W*fx,H*fy,0,W*fx,H*fy,W*fr);rg.addColorStop(0,col);rg.addColorStop(1,'rgba(0,0,0,0)');c.fillStyle=rg;c.fillRect(0,0,W,H)}
    const n=o.n??Math.round(W*H/4200),col=o.color||[235,232,220];const tw=o.twinkle&&!reduced()?time/1000:0;
    for(let i=0;i<n;i++){const x=rnd()*W,y=rnd()*H,r=rnd()*rnd()*(o.maxR||2.6)+.4,ph=rnd()*6.28;let a=(o.minA??.35)+rnd()*(1-(o.minA??.35));if(tw)a*=.75+.25*Math.sin(tw*1.3+ph);c.fillStyle=`rgba(${col[0]},${col[1]},${col[2]},${a*(o.alpha??1)})`;c.beginPath();c.arc(x,y,r,0,7);c.fill();
      if(r>2.2&&!o.noCross){c.strokeStyle=`rgba(${col[0]},${col[1]},${col[2]},.25)`;c.lineWidth=1;c.beginPath();c.moveTo(x-r*4,y);c.lineTo(x+r*4,y);c.moveTo(x,y-r*4);c.lineTo(x,y+r*4);c.stroke()}}
  }
  function loop(t){if(vis&&o.twinkle&&!reduced()){paint(t);raf=requestAnimationFrame(loop)}}
  function redraw(){cancelAnimationFrame(raf);paint(performance.now());if(o.twinkle)raf=requestAnimationFrame(loop)}
  let tm=0;const onR=()=>{clearTimeout(tm);tm=setTimeout(redraw,120)};addEventListener('resize',onR);
  if('IntersectionObserver' in window){io=new IntersectionObserver(e=>{vis=e[0].isIntersecting;if(vis)redraw();else cancelAnimationFrame(raf)});io.observe(cv)}
  redraw();
  return{redraw,resize:redraw,destroy(){cancelAnimationFrame(raf);removeEventListener('resize',onR);io&&io.disconnect()}};
}

/* ---------- Espectro del tiempo ----------
   Eje por tramos: un tramo por era (ancho ∝ √eventos); las eras 0–5 (antes de 1325) se agrupan en un tramo "Antes de 1325"
   con sub-etiquetas al pasar el puntero. Histograma por década de density.json ([[year,n]] por año).
   spectrum(svg, eras(core.eras con y0,n,short), density, {year, onScrub(year, {live}), labelsEl, cursorEl, hist:'decade'|'year'})
   → {setYear(y), X(y), yearAt(px), redraw(), destroy()} · el cursor es el div .sp-cursor (hermano del svg) vía --x. */
export function spectrum(svg,eras,density,o={}){
  const GROUP_END=5;let year=o.year??1913,W=0,H=0,segs=[],maxd=1,D=[],drag=false;
  const host=svg.parentElement,cursor=o.cursorEl||host.querySelector('.sp-cursor');
  function build(){W=svg.clientWidth||host.clientWidth||1200;H=svg.clientHeight||host.clientHeight||74;
    const groupN=eras.slice(0,GROUP_END+1).reduce((a,e)=>a+e.n,0);const units=[{i:-1,n:groupN,y0:eras[0].y0,y1:ERA_END[GROUP_END],short:'Antes de 1325',group:true}].concat(eras.slice(GROUP_END+1).map((e,k)=>({i:k+GROUP_END+1,n:e.n,y0:e.y0,y1:ERA_END[k+GROUP_END+1],short:e.short})));
    const tot=units.reduce((a,u)=>a+Math.sqrt(u.n),0);let x=0;segs=units.map(u=>{const w=W*Math.sqrt(u.n)/tot;const s={...u,x0:x,x1:x+w};x+=w;return s});
    const dec={};for(const [y,n] of density){if(y>2030)continue;const k=o.hist==='year'?y:Math.floor(y/10)*10;dec[k]=(dec[k]||0)+n}D=Object.entries(dec).map(([y,n])=>[+y,n]);maxd=Math.max(1,...D.map(d=>d[1]))}
  const seg=y=>segs.find(s=>y>=s.y0&&y<s.y1)||(y<segs[0].y0?segs[0]:segs[segs.length-1]);
  function X(y){const s=seg(y);if(s.group){/* dentro del tramo agrupado: escala log hacia el pasado */const t=y<-3000?Math.max(0,1-Math.log10(Math.max(1,-y-3000))/7)*.25:.25+.75*(y+3000)/(1325+3000);return s.x0+Math.min(1,Math.max(0,t))*(s.x1-s.x0)}return s.x0+Math.min(1,Math.max(0,(y-s.y0)/(s.y1-s.y0)))*(s.x1-s.x0)}
  function yearAt(px){const s=segs.find(s=>px>=s.x0&&px<s.x1)||segs[segs.length-1];const t=(px-s.x0)/(s.x1-s.x0);if(s.group){return t<.25?Math.round(-3000-Math.pow(10,(1-t/.25)*7)):Math.round(-3000+(t-.25)/.75*(1325+3000))}return Math.round(s.y0+t*(s.y1-s.y0))}
  function redraw(){build();const top=16,bot=10;let bars='',ticks='',subs='';
    for(const [yy,n] of D){const step=o.hist==='year'?1:10;const x0=X(yy),x1=Math.max(x0+1.2,X(yy+step)-(step>1?1:0));const h=Math.max(2,Math.pow(n/maxd,.5)*(H-top-bot));const ei=eraOf(yy,eras);const on=year>=yy&&year<yy+step;bars+=`<rect x="${x0.toFixed(1)}" y="${(H-bot-h).toFixed(1)}" width="${(x1-x0).toFixed(1)}" height="${h.toFixed(1)}" fill="${ERA_COL[ei]}" opacity="${on?1:.55}"/>`}
    for(const s of segs){const col=s.group?'url(#spg)':ERA_COL[s.i];ticks+=`<rect x="${s.x0}" y="${H-bot+3}" width="${Math.max(1,s.x1-s.x0-1.5)}" height="4" fill="${col}" opacity="${year>=s.y0&&year<s.y1?1:.5}"/>`}
    const grad=`<defs><linearGradient id="spg">${eras.slice(0,6).map((e,i)=>`<stop offset="${i/5}" stop-color="${ERA_COL[i]}"/>`).join('')}</linearGradient></defs>`;
    svg.innerHTML=grad+bars+ticks;
    /* etiquetas de tramo (HTML, para poder usar las fuentes del sistema) */
    host.querySelectorAll('.tramo-lab,.sub').forEach(e=>e.remove());
    let lastEnd=-1;for(const s of segs){const w=s.x1-s.x0,tw=s.short.length*6.3+8;if(s.x0<lastEnd||(w<tw&&!s.group))continue;const el=document.createElement('span');el.className='tramo-lab'+(s.group?' antes':'');el.style.left=(s.x0+3)+'px';el.textContent=s.short.toUpperCase();host.appendChild(el);lastEnd=s.x0+3+tw}
    const g=segs[0];eras.slice(0,6).forEach((e,i)=>{const x=X(e.y0+(ERA_END[i]-e.y0)/2);const el=document.createElement('span');el.className='sub';el.style.left=x+'px';el.style.transform='translateX(-50%)';el.textContent=e.short;host.appendChild(el)});
    place()}
  function place(){if(cursor){cursor.style.setProperty('--x',X(year).toFixed(1)+'px');const b=cursor.querySelector('b');if(b)b.textContent=year<0?(-year).toLocaleString('es-MX')+' a.C.':String(year)}}
  function setYear(y,silent){year=y;place();if(!silent)svg.querySelectorAll('rect').forEach(()=>{});}
  /* scrub: pointer drag/tap */
  const px=e=>e.clientX-host.getBoundingClientRect().left;
  const onDown=e=>{drag=true;host.classList.add('touch');host.setPointerCapture?.(e.pointerId);const y=yearAt(px(e));setYear(y);o.onScrub&&o.onScrub(y,{live:true})};
  const onMove=e=>{if(!drag)return;const y=yearAt(px(e));setYear(y);o.onScrub&&o.onScrub(y,{live:true})};
  const onUp=e=>{if(!drag)return;drag=false;host.classList.remove('touch');o.onScrub&&o.onScrub(year,{live:false})};
  host.addEventListener('pointerdown',onDown);host.addEventListener('pointermove',onMove);host.addEventListener('pointerup',onUp);host.addEventListener('pointercancel',onUp);
  host.addEventListener('wheel',e=>{if(!o.onWheel)return;e.preventDefault();o.onWheel(Math.sign(e.deltaY),yearAt(px(e)))},{passive:false});
  let tm=0;const onR=()=>{clearTimeout(tm);tm=setTimeout(redraw,120)};addEventListener('resize',onR);
  redraw();
  return{setYear,X,yearAt,redraw,segs:()=>segs,destroy(){removeEventListener('resize',onR);host.removeEventListener('pointerdown',onDown);host.removeEventListener('pointermove',onMove);host.removeEventListener('pointerup',onUp)}};
}

/* ---------- Banda de recorridos (Star Wars) ----------
   crawl(wrapEl, rutas, {cover(id)→url, href(ruta)→url, secondsPerRuta:19})
   Estructura generada: .crawl > .track > a.b × (rutas ×2 para el bucle) ; la animación es CSS (@keyframes crawl, --beltdur). */
export function crawl(wrap,rutas,o={}){
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const b=r=>`<a class="b" href="${o.href?o.href(r):'#/recorrido/'+r.id}">${r.steps.slice(0,3).map(s=>`<img src="${o.cover?o.cover(s.b):'covers/th/'+s.b+'.jpg'}" alt="" loading="lazy">`).join('')}<span class="t">${esc(r.title)}<small>${r.steps.length} libros</small></span></a>`;
  wrap.innerHTML=`<div class="crawl"><div class="track">${rutas.map(b).join('')}${rutas.map(b).join('')}</div></div>`;
  wrap.style.setProperty('--beltdur',(o.secondsPerRuta||19)*rutas.length+'s');
  let touchT=0;wrap.addEventListener('touchstart',()=>{wrap.classList.add('paused');clearTimeout(touchT);touchT=setTimeout(()=>wrap.classList.remove('paused'),6000)},{passive:true});
  wrap.addEventListener('wheel',e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){/* la rueda horizontal hojea */const t=wrap.querySelector('.track');t.style.animationPlayState='paused';t.style.transform=`translateX(${(parseFloat(t.dataset.off||0)-e.deltaX)}px)`;t.dataset.off=parseFloat(t.dataset.off||0)-e.deltaX;e.preventDefault()}},{passive:false});
  return{pause(){wrap.classList.add('paused')},play(){wrap.classList.remove('paused')},destroy(){wrap.innerHTML=''}};
}

/* ---------- Órbita de cabezas (Entrada) ----------
   orbit(container, heads:[{slug,name,img}], {rx,ry,big:[idx], formation:'ring'|'arc'}) → coloca .head con --x/--y y dibuja hilos en <svg>.
   El movimiento lento entre formaciones es CSS (transition de left/top en .head); la JS solo cambia --x/--y cada N segundos. */
export function orbit(el,heads,o={}){
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const forms={ring:(i,n,W,H)=>{const a=-Math.PI/2+i/n*Math.PI*2+(i%2?.12:-.1);const r=W/2-24-(i%3)*18;return[W/2+Math.cos(a)*r,H/2+Math.sin(a)*r*.82]},
    arc:(i,n,W,H)=>{const a=Math.PI+i/(n-1)*Math.PI;return[W/2+Math.cos(a)*(W/2-30),H/2+Math.sin(a)*(H/2-30)]},
    pair:(i,n,W,H)=>{const a=i/n*Math.PI*2;return[W/2+Math.cos(a)*(W*.42),H/2+Math.sin(a)*(H*.3)]}};
  const names=Object.keys(forms);let fi=0,timer=0;
  function layout(){const W=el.clientWidth,H=el.clientHeight,f=forms[o.formation||names[fi%names.length]];const pts=heads.map((h,i)=>f(i,heads.length,W,H));
    heads.forEach((h,i)=>{let a=el.querySelector(`[data-slug="${h.slug}"]`);if(!a){a=document.createElement('a');a.className='head in '+(i%5==0?'l':i%3==0?'s':'');a.dataset.slug=h.slug;a.href=h.href||('#/personaje/'+h.slug);a.innerHTML=`<img src="${h.img}" alt="${esc(h.name)}" loading="lazy">${i%2==0?`<span class="n">${esc(h.name)}</span>`:''}`;el.appendChild(a)}a.style.setProperty('--x',pts[i][0]+'px');a.style.setProperty('--y',pts[i][1]+'px')});
    let svg=el.querySelector('svg');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');el.prepend(svg)}
    svg.innerHTML=pts.map((p,i)=>{if(i%4==3)return'';const q=pts[(i+1)%pts.length];return`<line x1="${p[0]}" y1="${p[1]}" x2="${q[0]}" y2="${q[1]}"/>`}).join('')}
  layout();if(!o.formation&&!reduced())timer=setInterval(()=>{fi++;layout()},o.every||30000);
  addEventListener('resize',layout);
  return{relayout:layout,destroy(){clearInterval(timer);removeEventListener('resize',layout)}};
}

/* reparto diario: 12–14 de los personajes, sembrado por la fecha */
export function dailyCast(personajes,n=13,seed=daySeed()){const rnd=seeded(seed);return personajes.slice().sort(()=>rnd()-.5).slice(0,n)}
