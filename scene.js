/* The living background: drifting mist, the metal trident, and the chained medallion.
   game.js only calls Scene.mode(iron) and Scene.screen(name). */
window.Scene = (() => {
'use strict';

const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

/* ---------- Trident outline ----------
   Right half, top tip to bottom tip, x measured from the centre line. Every row is one
   curve [ctrlX, ctrlY, x, y], given twice: as it is, and as it grows under Vow of Iron. */
const TIP = [[0, 300], [0, 232]];
const HALF = [
  [[14, 335, 41, 360], [10, 332, 60, 374]],
  [[31, 380, 30, 440], [24, 394, 24, 450]],
  [[30, 520, 30, 560], [24, 500, 25, 548]],
  [[30, 575, 30, 590], [42, 534, 66, 496]],
  [[31, 610, 31, 640], [50, 566, 27, 610]],
  [[33, 740, 37, 830], [28, 740, 37, 826]],
  [[72, 798, 125, 798], [66, 806, 104, 798]],
  [[128, 798, 132, 798], [114, 768, 118, 708]],
  [[165, 798, 200, 806], [128, 788, 198, 802]],
  [[194, 740, 190, 650], [192, 740, 187, 660]],
  [[186, 560, 189, 450], [178, 560, 186, 440]],
  [[196, 330, 232, 228], [196, 320, 216, 232]],
  [[270, 215, 298, 183], [270, 196, 326, 112]],
  [[290, 215, 280, 262], [300, 200, 286, 270]],
  [[276, 282, 270, 302], [304, 264, 346, 240]],
  [[266, 318, 262, 335], [300, 300, 268, 342]],
  [[246, 420, 243, 520], [250, 420, 247, 492]],
  [[243, 535, 243, 550], [272, 484, 326, 450]],
  [[243, 565, 244, 590], [272, 530, 250, 582]],
  [[250, 690, 270, 790], [254, 690, 272, 782]],
  [[273, 805, 277, 822], [302, 776, 360, 756]],
  [[281, 838, 286, 852], [306, 812, 290, 852]],
  [[300, 895, 321, 946], [314, 900, 380, 962]],
  [[286, 985, 248, 1016], [300, 985, 234, 1070]],
  [[262, 985, 249, 940], [262, 985, 246, 940]],
  [[225, 866, 130, 866], [222, 872, 134, 870]],
  [[50, 872, 36, 985], [54, 880, 34, 985]],
  [[36, 1018, 50, 1042], [34, 1015, 74, 1040]],
  [[28, 1080, 0, 1122], [20, 1084, 0, 1196]],
];
const BOX = { left: -400, y: 90, w: 800, h: 1130 };

function outline(m) {
  const seg = HALF.map(([a, b]) => a.map((v, i) => lerp(v, b[i], m)));
  const start = TIP[0].map((v, i) => lerp(v, TIP[1][i], m));
  const f = n => n.toFixed(1), X = x => f(x - BOX.left), Y = y => f(y - BOX.y);
  let d = `M${X(start[0])} ${Y(start[1])}`;
  for (const [cx, cy, x, y] of seg) d += `Q${X(cx)} ${Y(cy)} ${X(x)} ${Y(y)}`;
  for (let i = seg.length - 1; i >= 0; i--) { // the left half is the same curves, mirrored and reversed
    const [x, y] = i ? seg[i - 1].slice(2) : start;
    d += `Q${X(-seg[i][0])} ${Y(seg[i][1])} ${X(-x)} ${Y(y)}`;
  }
  return `${d}Z`;
}

/* ---------- Mist and metal ---------- */

const FRAG = `
precision highp float;
uniform vec2 R, M, C; uniform float T, iron, dim, hit; uniform vec4 box; uniform sampler2D S;
float h(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*n(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.1; a*=.5; } return s/.9375; }
void main(){
  vec2 p = vec2(gl_FragCoord.x, R.y-gl_FragCoord.y), u = p/R.y;
  float t = T*.045, d = distance(p,C)/R.y;
  float ring = exp(-pow((d-hit*1.7)*8.,2.))*exp(-hit*2.6);
  u += normalize(p-C+.01)*ring*.05;
  vec2 q = vec2(fbm(u*1.7+t), fbm(u*1.7+7.3-t));
  float f = fbm(u*2.+q*1.8+vec2(t*1.4,-t*.5));
  vec3 lo = mix(vec3(.004,.062,.048), vec3(.018,.034,.040), iron);
  vec3 hi = mix(vec3(.024,.205,.155), vec3(.105,.150,.165), iron);
  vec3 col = mix(lo, hi, smoothstep(.28,.82,f));
  vec2 uv = (p-box.xy)/box.zw;
  vec2 lean = (M-box.xy)/R; uv.x /= 1.-abs(lean.x)*.05; uv += .5; uv += lean*.012*(uv.y-.5);
  if(uv.x>0. && uv.x<1. && uv.y>0. && uv.y<1.){
    vec4 s = texture2D(S,uv);
    float grown = smoothstep(0.,1., iron*1.9-abs(uv.y-.72)*1.1+(n(uv*vec2(14.,18.))-.5)*.35);
    col += s.b*mix(vec3(.02,.09,.07), vec3(.05,.07,.08), iron)*(1.-s.r)*dim;
    vec2 e = 3.2/vec2(800.,1130.);
    float tl=texture2D(S,uv-e).g, br=texture2D(S,uv+e).g, tr=texture2D(S,uv+vec2(e.x,-e.y)).g, bl=texture2D(S,uv+vec2(-e.x,e.y)).g;
    vec2 g = vec2(tr+br-tl-bl, bl+br-tl-tr)*.36;
    vec3 N = normalize(vec3(-g*mix(4.5,10.,grown),1.));
    vec3 L = normalize(vec3((M-p)/R.y,.42)), H = normalize(L+vec3(0,0,1));
    float spec = max(dot(N,H),0.);
    // Pathfinder: worn silver that fades in and out of the mist
    float band = fbm(uv*vec2(2.6,1.5)+vec2(t*2.2,-t*1.6)+q*.7);
    float lit = smoothstep(.32,.60,band);
    vec3 soft = mix(vec3(.10,.24,.20), mix(vec3(.56,.70,.66), vec3(.97), smoothstep(.45,1.,lit)), lit);
    soft *= .92+.30*max(dot(N,L),0.); soft += vec3(.95,.78,.46)*pow(spec,26.)*.32;
    float ghost = mix(.30,1.,smoothstep(.30,.52,band+.08));
    // Vow of Iron: hard chrome
    vec3 r = reflect(vec3(0,0,-1),N);
    float sky = r.y*3.2+r.x*1.7+(uv.y-.5)*2.4+lean.x*2.+sin(T*.35)*.35;
    float c1 = smoothstep(-.22,.26,sin(sky*2.1)), c2 = smoothstep(.2,1.,sin(sky*4.3+1.));
    vec3 hard = mix(vec3(.055,.075,.085), vec3(.74,.80,.82), c1)+c2*.22;
    hard += (n(uv*vec2(520.,9.))-.5)*.10;
    hard *= mix(.45,1.,smoothstep(.45,.80,s.g));
    hard += vec3(1.)*pow(spec,70.)*1.1;
    float sheen = exp(-pow((uv.x*.6+uv.y-fract(T*.11)*2.6+.4)*9.,2.)); hard += sheen*.5;
    vec3 metal = mix(soft,hard,grown);
    float a = s.r*mix(ghost,1.,grown)*dim;
    col = mix(col, metal, a);
    col += ring*s.r*.8*dim;
  }
  float front = fbm(u*vec2(2.1,3.4)+vec2(-t*3.,t*.8)+q*1.3);
  float veil = smoothstep(.46,.92,front)*mix(.62,.50,iron)*smoothstep(-.1,.9,u.y+.15);
  col = mix(col, mix(vec3(.10,.33,.26), vec3(.36,.43,.45), iron), veil);
  col += ring*mix(vec3(.55,.38,.12), vec3(.42,.48,.50), iron)*.45;
  vec2 v = p/R-.5; col *= 1.-dot(v,v)*.75;
  gl_FragColor = vec4(col+(h(p+fract(T))-.5)/160., 1.);
}`;

const fog = $('fog');
let gl = null, U = {}, sheet, drawn = -1, scale = 1;

function setupGL() {
  gl = fog.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return false;
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, make(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a,0,1); }'));
  gl.attachShader(prog, make(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn('Background effect unavailable:', gl.getProgramInfoLog(prog)); gl = null; return false; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(gl.getAttribLocation(prog, 'a'));
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'a'), 2, gl.FLOAT, false, 0, 0);
  for (const k of ['R', 'M', 'C', 'T', 'iron', 'dim', 'hit', 'box']) U[k] = gl.getUniformLocation(prog, k);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  sheet = Object.assign(document.createElement('canvas'), { width: BOX.w, height: BOX.h }).getContext('2d');
  return true;
}

// Red: the shape. Green: softly blurred, read as height for the bevel. Blue: wide glow.
function drawSheet(m) {
  if (Math.abs(m - drawn) < 0.0005) return;
  drawn = m;
  const c = sheet, path = new Path2D(outline(m)), away = 3000;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'source-over';
  c.shadowColor = 'transparent';
  c.fillStyle = '#000';
  c.fillRect(0, 0, BOX.w, BOX.h);
  c.globalCompositeOperation = 'lighter';
  c.fillStyle = '#f00';
  c.fill(path);
  c.shadowOffsetX = away;
  c.translate(-away, 0);
  c.shadowColor = '#0f0'; c.shadowBlur = 24; c.fill(path);
  c.shadowColor = '#00f'; c.shadowBlur = 110; c.fill(path);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, sheet.canvas);
}

function fallback() { // no WebGL: a plain drawn trident on a plain ground
  fog.remove();
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  svg.setAttribute('viewBox', `0 0 ${BOX.w} ${BOX.h}`);
  svg.setAttribute('class', 'plain-trident');
  svg.append(p);
  document.body.prepend(svg);
  return m => p.setAttribute('d', outline(clamp(m)));
}

/* ---------- State ---------- */

let W = 1, H = 1, iron = 0, goal = 0, spike = 0, spikeV = 0, hit = 9, dim = 1, screenName = 'lobby', started = false;
const mouse = { x: 0, y: 0, tx: 0, ty: 0, vx: 0, vy: 0, seen: false };
const drawPlain = setupGL() ? null : fallback();

function paintFog(time) {
  if (!gl) return drawPlain(spike);
  drawSheet(spike);
  const area = fog.clientWidth * fog.clientHeight; // never more than about 1.3 million pixels, however big the screen
  const s = Math.min(scale, Math.sqrt(1.3e6 / area));
  const w = Math.round(fog.clientWidth * s), h = Math.round(fog.clientHeight * s);
  if (fog.width !== w || fog.height !== h) { fog.width = w; fog.height = h; gl.viewport(0, 0, w, h); }
  const wide = W >= 900, pad = 24; // the canvas overhangs the window so a shake never shows an edge
  const tall = wide ? Math.min(H * 0.76, W * 0.49) : Math.min(H * 0.62, W * 1.25);
  const bh = tall * BOX.h / 939, bw = bh * BOX.w / BOX.h;
  const lobby = $('lobby'), top = lobby.hidden ? 0 : -scrollY;
  gl.uniform2f(U.R, w, h);
  gl.uniform2f(U.M, (mouse.x + pad) * s, (mouse.y + pad) * s);
  gl.uniform2f(U.C, (coin.x + pad) * s, (coin.y + top + pad) * s);
  gl.uniform4f(U.box, (W * (wide ? 0.81 : 0.74) + pad) * s, (H * (wide ? 0.525 : 0.40) + pad) * s, bw * s, bh * s);
  gl.uniform1f(U.T, time);
  gl.uniform1f(U.iron, iron);
  gl.uniform1f(U.dim, dim);
  gl.uniform1f(U.hit, hit);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/* ---------- Medallion on chains ---------- */

const cv = $('chains'), ctx = cv.getContext('2d'), holder = $('coin-home'), medal = $('coin');
const coin = { x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0, r: 70, a: 0, drag: false };
const PITCH = 12;
let chains = [], sparks = [];

function sprite(face, light, mid, dark) { // one chain link, seen flat or edge-on
  const c = document.createElement('canvas').getContext('2d');
  c.canvas.width = 72; c.canvas.height = 44;
  c.translate(36, 22);
  c.lineCap = 'round';
  const g = c.createLinearGradient(0, -14, 0, 14);
  g.addColorStop(0, light); g.addColorStop(0.45, mid); g.addColorStop(1, dark);
  const shape = () => { c.beginPath(); if (face) c.ellipse(0, 0, 25, 13, 0, 0, 7); else { c.moveTo(-24, 0); c.lineTo(24, 0); } c.stroke(); };
  c.strokeStyle = '#04100d'; c.lineWidth = 13; shape();
  c.strokeStyle = g; c.lineWidth = 8; shape();
  c.strokeStyle = light; c.globalAlpha = 0.75; c.lineWidth = 1.8; c.translate(0, -2); shape();
  return c.canvas;
}
const LINKS = [['#f0d7a2', '#a97a35', '#4a3212'], ['#f4fafb', '#8d9b9f', '#2c373a']].map(c => [sprite(true, ...c), sprite(false, ...c)]);

function chain(ax, ay, slack, extra = false) {
  const len = Math.hypot(ax - coin.hx, ay - coin.hy) * slack, n = Math.max(4, Math.round(len / PITCH));
  const pts = Array.from({ length: n + 1 }, (_, i) => { const t = i / n, x = lerp(ax, coin.x, t), y = lerp(ay, coin.y, t); return { x, y, px: x, py: y }; });
  return { ax, ay, pts, seg: len / n, extra, grow: extra ? 0 : 1, loose: false, life: 1 };
}

function layout() {
  W = innerWidth; H = innerHeight;
  if ($('lobby').hidden) return;
  const stage = cv.parentElement, box = holder.getBoundingClientRect(), base = stage.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = stage.clientWidth * dpr; cv.height = stage.clientHeight * dpr;
  coin.r = holder.offsetWidth / 2;
  coin.hx = box.left - base.left + coin.r; coin.hy = box.top - base.top + coin.r;
  coin.x = coin.hx; coin.y = coin.hy; coin.vx = coin.vy = 0;
  if (!mouse.seen) { mouse.x = mouse.tx = W * 0.7; mouse.y = mouse.ty = H * 0.2; }
  chains = anchors(false).map(a => chain(...a));
  if (goal) chains.push(...anchors(true).map(a => Object.assign(chain(...a, true), { grow: 1 })));
  for (let i = 0; i < 240; i++) stepChains(1 / 120);
}

function anchors(ironOnes) {
  const w = cv.clientWidth, y = coin.hy, x = coin.hx;
  if (W >= 900) return ironOnes ? [[w + 30, y - H * 0.36, 1.03], [w + 30, y + H * 0.36, 1.03]] : [[x - 165, -24, 1.015], [x + 165, -24, 1.015]];
  return ironOnes ? [[-24, y + 14, 1.02], [w + 24, y + 14, 1.02]] : [[-24, y - 64, 1.05], [w + 24, y - 64, 1.05]];
}

function stepCoin(dt) {
  if (coin.drag) {
    const tx = mouse.tx - coin.gx, ty = mouse.ty + scrollY - coin.gy;
    const reach = 95, dx = tx - coin.hx, dy = ty - coin.hy, l = Math.hypot(dx, dy) || 1, k = reach * (1 - Math.exp(-l / reach)) / l;
    const nx = coin.hx + dx * k, ny = coin.hy + dy * k;
    coin.vx = (nx - coin.x) / dt * 0.4; coin.vy = (ny - coin.y) / dt * 0.4;
    coin.x = nx; coin.y = ny;
  } else {
    coin.vx += (-(coin.x - coin.hx) * 95 - coin.vx * 3.4) * dt;
    coin.vy += (-(coin.y - coin.hy) * 210 - coin.vy * 5.5) * dt;
    coin.x += coin.vx * dt; coin.y += coin.vy * dt;
  }
  coin.a += ((coin.x - coin.hx) * -0.14 - coin.a) * Math.min(1, dt * 14);
}

function stepChains(dt) {
  const my = mouse.y + scrollY, push = Math.hypot(mouse.vx, mouse.vy) > 40;
  for (const c of chains) {
    if (c.extra && !c.loose) c.grow = Math.min(1, c.grow + dt * 4.5);
    if (c.loose) c.life -= dt * 0.9;
    const P = c.pts, n = P.length - 1;
    for (const p of P) {
      const vx = (p.x - p.px) * 0.988, vy = (p.y - p.py) * 0.988;
      p.px = p.x; p.py = p.y;
      p.x += vx; p.y += vy + 1500 * dt * dt;
      if (push && !coin.drag && mouse.seen) {
        const dx = p.x - mouse.x, dy = p.y - my, d = dx * dx + dy * dy;
        if (d < 1500) { p.x += clamp(mouse.vx * 0.0008, -1.5, 1.5); p.y += clamp(mouse.vy * 0.0008, -1.5, 1.5); }
      }
    }
    const ang = Math.atan2(c.ay - coin.y, c.ax - coin.x), rim = coin.r * 0.94;
    const ex = coin.x + Math.cos(ang) * rim, ey = coin.y + Math.sin(ang) * rim;
    const fx = lerp(ex, c.ax, c.grow), fy = lerp(ey, c.ay, c.grow);
    const pin = () => { if (!c.loose) { P[0].x = fx; P[0].y = fy; P[n].x = ex; P[n].y = ey; } };
    const seg = c.seg * Math.max(0.05, c.grow);
    pin();
    for (let k = 0; k < 14; k++) {
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[i + 1], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 0.001, o = (l - seg) / l * 0.5;
        a.x += dx * o; a.y += dy * o; b.x -= dx * o; b.y -= dy * o;
      }
      pin();
    }
  }
  chains = chains.filter(c => c.life > 0);
  for (const s of sparks) { s.vy += 900 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt * s.fade; }
  sparks = sparks.filter(s => s.life > 0);
}

function paintChains() {
  const dpr = cv.width / cv.clientWidth || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
  for (const c of chains) {
    const P = c.pts, show = Math.ceil((P.length - 1) * c.grow);
    for (let i = P.length - 2; i >= P.length - 1 - show && i >= 0; i--) {
      const a = P[i], b = P[i + 1];
      ctx.save();
      ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
      ctx.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      const kind = i % 2;
      if (iron < 1) { ctx.globalAlpha = clamp(c.life); ctx.drawImage(LINKS[0][kind], -12, -7.3, 24, 14.6); }
      if (iron > 0) { ctx.globalAlpha = clamp(c.life) * iron; ctx.drawImage(LINKS[1][kind], -12, -7.3, 24, 14.6); }
      ctx.restore();
    }
  }
  ctx.lineCap = 'round';
  for (const s of sparks) {
    ctx.globalAlpha = clamp(s.life);
    ctx.strokeStyle = s.color; ctx.lineWidth = s.size;
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x - s.vx * 0.022, s.y - s.vy * 0.022); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  medal.style.transform = `translate(${(coin.x - coin.hx).toFixed(2)}px, ${(coin.y - coin.hy).toFixed(2)}px) rotate(${coin.a.toFixed(2)}deg)`;
}

/* ---------- Switching ---------- */

function shake(power) {
  const frames = Array.from({ length: 15 }, (_, i) => {
    const k = power * (1 - i / 14) ** 2, r = () => (Math.random() * 2 - 1) * k;
    return { transform: i === 14 ? 'none' : `translate(${r()}px, ${r()}px) rotate(${r() * 0.035}deg)` };
  });
  for (const el of [fog, $('lobby')]) if (el.isConnected) el.animate(frames, { duration: 560, easing: 'linear' });
}

function mode(on) {
  on = +on;
  if (on === goal && started) return;
  goal = on;
  document.body.dataset.mode = on ? 'iron' : 'path';
  if (!started || still || $('lobby').hidden) { // first paint, or motion is unwelcome: just be there
    iron = spike = goal;
    if (started) { layout(); once(); }
    return;
  }
  hit = 0;
  shake(on ? 17 : 12);
  coin.vy += on ? 450 : -310;
  coin.vx += (Math.random() < 0.5 ? -1 : 1) * 180;
  for (const c of chains) for (const p of c.pts) { p.px -= (Math.random() - 0.5) * 4.5; p.py -= (Math.random() - 0.5) * 4.5; }
  if (on) chains.push(...anchors(true).map(a => chain(...a, true)));
  else for (const c of chains) if (c.extra) c.loose = true;
  const colors = on ? ['#ffffff', '#cfdcdf', '#9fb2b7'] : ['#ffe3a3', '#e3a53c', '#fff6df'];
  for (let i = 0; i < 46; i++) {
    const a = Math.random() * 6.283, v = 180 + Math.random() * 620;
    sparks.push({ x: coin.x + Math.cos(a) * coin.r, y: coin.y + Math.sin(a) * coin.r, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 160, life: 1, fade: 1 + Math.random() * 1.6, size: 1 + Math.random() * 1.8, color: colors[i % 3] });
  }
}

/* ---------- Loop ---------- */

let last = 0, raf = 0, slow = 0, clock = 40, away = false, skip = false;
const awake = () => screenName !== 'race' && !document.hidden && !away;

// Stop everything while another window (a game, say) is in front, so it gets the whole graphics card.
function setAway(on) {
  if (away === on) return;
  away = on;
  for (const a of document.getAnimations()) on ? a.pause() : a.play();
  last = performance.now();
  wake();
}
addEventListener('blur', () => setAway(true));
addEventListener('focus', () => setAway(false));
addEventListener('pointermove', () => setAway(false), { passive: true });

function frame(now) {
  raf = 0;
  if (!awake()) return;
  if (now - last < 14) return wake(); // 60 a second is plenty on fast monitors
  const gap = (now - last) / 1000, dt = Math.min(gap, 0.033);
  last = now;
  clock += dt; hit += dt;
  iron += clamp(goal - iron, -dt * 1.5, dt * 1.5);
  spikeV += ((goal - spike) * 190 - spikeV * 13) * dt; spike += spikeV * dt;
  if (Math.abs(goal - spike) < 0.002 && Math.abs(spikeV) < 0.01) { spike = goal; spikeV = 0; }
  dim += ((screenName === 'result' ? 0.3 : W >= 900 ? 1 : 0.42) - dim) * Math.min(1, dt * 4);
  const ox = mouse.x, oy = mouse.y, ease = Math.min(1, dt * 9);
  mouse.x += (mouse.tx - mouse.x) * ease; mouse.y += (mouse.ty - mouse.y) * ease;
  mouse.vx = (mouse.x - ox) / (dt || 1); mouse.vy = (mouse.y - oy) / (dt || 1);
  if (screenName === 'lobby') {
    stepCoin(dt || 0.016);
    stepChains(dt / 2); stepChains(dt / 2);
    paintChains();
  }
  skip = !skip && hit > 1.6; // the slow mist only needs every other frame; a mode change gets them all
  if (!skip) paintFog(clock);
  // Struggling graphics card: draw the background at a lower resolution.
  if (gap > 0.03 && gap < 0.5) { if (++slow > 40 && scale > 0.5) { scale *= 0.75; slow = 0; } } else slow = Math.max(0, slow - 0.5);
  wake();
}
function wake() { if (!raf && !still && awake()) raf = requestAnimationFrame(frame); }
function once() { dim = screenName === 'result' ? 0.3 : W >= 900 ? 1 : 0.42; paintFog(clock); if (screenName === 'lobby') paintChains(); }

function screen(name) {
  screenName = name;
  document.body.dataset.screen = name;
  if (!started) return;
  if (name === 'lobby') layout();
  if (still) { if (awake()) once(); } else { last = performance.now(); wake(); }
}

addEventListener('pointermove', e => { mouse.tx = e.clientX; mouse.ty = e.clientY; if (!mouse.seen) { mouse.seen = true; mouse.x = e.clientX; mouse.y = e.clientY; } }, { passive: true });
addEventListener('visibilitychange', () => { last = performance.now(); wake(); });
let resizing;
addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { layout(); if (still) once(); }, 80); });

// Drag the medallion around with a mouse; a plain click still flips it.
let from = null;
medal.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button || still) return;
  from = { x: e.clientX, y: e.clientY };
  coin.gx = e.clientX - coin.x; coin.gy = e.clientY + scrollY - coin.y;
});
addEventListener('pointermove', e => {
  if (from && !coin.drag && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 7) { coin.drag = true; document.body.classList.add('dragging'); }
});
addEventListener('pointerup', () => {
  if (coin.drag) setTimeout(() => { coin.dropped = false; }, 0), coin.dropped = true;
  from = null; coin.drag = false; document.body.classList.remove('dragging');
});
medal.addEventListener('click', e => { if (coin.dropped) { e.preventDefault(); coin.dropped = false; } }, true);
medal.addEventListener('dragstart', e => e.preventDefault());

function start() {
  started = true;
  layout();
  once();
  last = performance.now();
  wake();
  document.fonts?.ready.then(() => { layout(); if (still) once(); });
}

return { mode, screen, start, outline };
})();
