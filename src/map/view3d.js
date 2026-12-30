// 3D-карта: страна лежит на столе как войлочная диорама. Рисует землю, шнуры границ, воду, рельеф, города,
// здания со стройкой, фигурки армий и бой. Подписи, фишки, стрелки и выбор остаются в render.js поверх этого слоя:
// render.js двигает камеру (cam), а этот файл по ней ставит 3D-камеру и отдаёт проекцию toS/toW.
// Мир S только читается. Sim.rnd здесь нельзя: на S.seed держится мультиплеер. Вся случайность — свой генератор от id.
import * as THREE from '../../vendor/three.module.min.js';
import * as K from './view3d-kit.js';

const TOP = 12, BOARD = 3, B_SCALE = 2.1, MAXID = 256;
const IVORY = new THREE.Color('#f2efe6'), TYPES = ['farm', 'aqua', 'tec', 'green', 'aes', 'fact', 'mine', 'oil', 'home', 'uni', 'base'];
let V = null, A = null, G = null, built = null;

if (typeof View !== 'undefined' && View.g3) boot();
function boot() {
  V = View; A = View.g3;
  window.Map3D = { set(on) { on ? start() : stop(); }, get on() { return !!G; }, debug: () => G && G.debug() };
  let opt = {}; try { opt = JSON.parse(localStorage.getItem('dala.opt') || '{}'); } catch { }
  if (opt.g3d !== 0) start();
}
async function start() {
  if (G) return;
  try {
    if (!built) built = await build();
    G = built.api; built.show(true); V.use3D(G);
  } catch (e) { console.warn('3D-карта не запустилась, остаётся плоская:', e); window.Map3D.ok = false; stop(); }
}
function stop() { if (built) built.show(false); G = null; V.use3D(null); }

// ---------- геометрия: помощники ----------
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h >>> 0; };
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const area = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; };
function inRing(x, y, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function simplify(pts, tol) { // Дуглас — Пекер, чтобы шнуры не тащили лишние вершины
  if (pts.length < 3) return pts; const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let m = -1, md = tol; const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L; if (d > md) { md = d; m = i; } } if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  return pts.filter((_, i) => keep[i]);
}
function merge(list, names) { // слить геометрии без индексов по выбранным атрибутам
  const geos = list.map(g => g.index ? g.toNonIndexed() : g), out = new THREE.BufferGeometry(), n = geos.reduce((a, g) => a + g.attributes.position.count, 0);
  for (const name of names) { const sz = geos[0].attributes[name].itemSize, arr = new Float32Array(n * sz); let o = 0; for (const g of geos) { arr.set(g.attributes[name].array, o); o += g.attributes[name].count * sz; } out.setAttribute(name, new THREE.BufferAttribute(arr, sz)); }
  return out;
}
// трубка вдоль ломаной: шнуры границ и фронта
function tube(pts, r, y, seg = 6, out) {
  const P = out || { p: [], n: [], u: [] }; if (pts.length < 2) return P; let len = 0;
  const ring = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l; return [-tz, tx]; };
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i], p1 = pts[i + 1], n0 = ring(i), n1 = ring(i + 1), l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), u0 = len, u1 = len + l; len = u1;
    for (let k = 0; k < seg; k++) {
      const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, v = (c, s, n, p) => [p[0] + n[0] * c * r, y + s * r, p[1] + n[1] * c * r], nn = (c, s, n) => [n[0] * c, s, n[1] * c];
      const A0 = v(Math.cos(a0), Math.sin(a0), n0, p0), A1 = v(Math.cos(a1), Math.sin(a1), n0, p0), B0 = v(Math.cos(a0), Math.sin(a0), n1, p1), B1 = v(Math.cos(a1), Math.sin(a1), n1, p1);
      const NA0 = nn(Math.cos(a0), Math.sin(a0), n0), NA1 = nn(Math.cos(a1), Math.sin(a1), n0), NB0 = nn(Math.cos(a0), Math.sin(a0), n1), NB1 = nn(Math.cos(a1), Math.sin(a1), n1);
      P.p.push(...A0, ...B0, ...A1, ...A1, ...B0, ...B1); P.n.push(...NA0, ...NB0, ...NA1, ...NA1, ...NB0, ...NB1);
      const s = 1 / (Math.PI * 2 * r * 1.6), v0 = k / seg, v1 = (k + 1) / seg; P.u.push(u0 * s, v0, u1 * s, v0, u0 * s, v1, u0 * s, v1, u1 * s, v0, u1 * s, v1);
    }
  }
  return P;
}
function ribbon(pts, w, yAt, out) { // плоская лента: реки, дороги, швы
  const P = out || { p: [], n: [], u: [] }; let len = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .01) continue; const nx = -(b[1] - a[1]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2, ya = yAt(a), yb = yAt(b);
    const q = [[a[0] + nx, ya, a[1] + nz], [a[0] - nx, ya, a[1] - nz], [b[0] + nx, yb, b[1] + nz], [b[0] - nx, yb, b[1] - nz]];
    for (const k of [0, 2, 1, 1, 2, 3]) { P.p.push(...q[k]); P.n.push(0, 1, 0); } const u0 = len / 40, u1 = (len + l) / 40; P.u.push(u0, 0, u1, 0, u0, 1, u0, 1, u1, 0, u1, 1); len += l;
  }
  return P;
}
const geoOf = P => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.n, 3)); if (P.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(P.u, 2)); return g; };
function woodTexture() { // тёплый стол из досок
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d'), r = rng(77);
  for (let i = 0; i < 8; i++) { const y = i * 64, base = 58 + r() * 18; x.fillStyle = `rgb(${base + 40},${base + 18},${base - 4})`; x.fillRect(0, y, 512, 64);
    for (let k = 0; k < 90; k++) { x.strokeStyle = `rgba(${30 + r() * 30},${16 + r() * 14},${6},${.08 + r() * .12})`; x.lineWidth = .6 + r() * 1.4; x.beginPath(); const yy = y + r() * 64; x.moveTo(0, yy); x.bezierCurveTo(170, yy + (r() - .5) * 8, 340, yy + (r() - .5) * 8, 512, yy + (r() - .5) * 6); x.stroke(); }
    x.fillStyle = 'rgba(15,8,2,.5)'; x.fillRect(0, y, 512, 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function stitchTexture(base, cross) { // шнур фронта: красный, с белыми крестиками
  const c = document.createElement('canvas'); c.width = 128; c.height = 32; const x = c.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, 128, 32);
  for (let i = 0; i < 128; i += 8) { x.fillStyle = 'rgba(0,0,0,.14)'; x.fillRect(i, 0, 3, 32); }
  if (cross) { x.strokeStyle = cross; x.lineWidth = 3; x.lineCap = 'round'; for (const cx of [32, 96]) { x.beginPath(); x.moveTo(cx - 9, 7); x.lineTo(cx + 9, 25); x.moveTo(cx + 9, 7); x.lineTo(cx - 9, 25); x.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ---------- фигурки армий: части цвета области отдельно, чтобы красить их цветом каждой стопки ----------
function figure(type) {
  const team = [], rest = [], P = K.paintGeo, W = '#ffffff', T = (g, x, y, z) => { g.translate(x, y, z); return g; };
  const soldier = (x, z, rifle) => { // фетровый солдатик: туловище цвета области, лицо, каска, ноги, винтовка
    team.push(T(P(new THREE.CylinderGeometry(.62, .82, 2.1, 10), W), x, 2.05, z));
    rest.push(T(P(new THREE.CylinderGeometry(.3, .32, 1.1, 6), '#3d3a33'), x - .3, .55, z), T(P(new THREE.CylinderGeometry(.3, .32, 1.1, 6), '#3d3a33'), x + .3, .55, z));
    rest.push(T(P(new THREE.SphereGeometry(.56, 10, 8), '#e8cfae'), x, 3.55, z), T(P(new THREE.SphereGeometry(.66, 10, 6, 0, Math.PI * 2, 0, Math.PI * .5), '#4c5d43'), x, 3.72, z));
    if (rifle) { const r = P(new THREE.BoxGeometry(.18, .18, 2.6), '#4a3a2a'); r.rotateX(-.9); rest.push(T(r, x + .7, 2.7, z + .3)); }
  };
  if (type === 'inf') { soldier(-1.5, .6, true); soldier(1.5, .6, true); soldier(0, -1.1, false);
    rest.push(T(P(new THREE.CylinderGeometry(.08, .1, 5.4, 5), '#6f5236'), .55, 4.1, -1.1)); const f = P(new THREE.BoxGeometry(2, 1.2, .08), W); team.push(T(f, 1.6, 6.1, -1.1)); }
  if (type === 'art') { for (const sx of [-1.5, 1.5]) { const w = P(new THREE.CylinderGeometry(1.3, 1.3, .42, 14), '#6e4e33'); w.rotateZ(Math.PI / 2); rest.push(T(w, sx, 1.3, .2)); const hub = P(new THREE.CylinderGeometry(.35, .35, .5, 8), '#d9a74a'); hub.rotateZ(Math.PI / 2); rest.push(T(hub, sx * 1.05, 1.3, .2)); }
    const sh = P(new THREE.BoxGeometry(2.7, 1.9, .3), W); sh.rotateX(-.25); team.push(T(sh, 0, 1.9, .9)); const tr = P(new THREE.BoxGeometry(.9, .45, 3.4), '#5c4632'); tr.rotateX(.18); rest.push(T(tr, 0, .8, -1.5));
    const b = P(new THREE.CylinderGeometry(.34, .5, 4.6, 10), '#3c4547'); b.rotateX(Math.PI / 2 - .36); rest.push(T(b, 0, 2.5, 1.9)); soldier(-2.6, -1.8, false); }
  if (type === 'arm') { for (const sx of [-1.9, 1.9]) { const t = P(new THREE.CapsuleGeometry(.85, 3.4, 4, 10), '#3b3a37'); t.rotateX(Math.PI / 2); rest.push(T(t, sx, .9, 0)); for (const z of [-1.4, 0, 1.4]) { const w = P(new THREE.CylinderGeometry(.5, .5, .2, 10), '#6d6a62'); w.rotateZ(Math.PI / 2); rest.push(T(w, sx * 1.12, .9, z)); } }
    rest.push(T(P(new THREE.BoxGeometry(3.4, 1.4, 4.8), '#5d704e'), 0, 1.5, 0)); team.push(T(P(new THREE.BoxGeometry(3.52, .4, 1.4), W), 0, 1.9, -1.2));
    const tu = P(new THREE.SphereGeometry(1.5, 14, 10), '#667a56'); tu.scale(1, .62, 1.15); rest.push(T(tu, 0, 2.5, -.2)); rest.push(T(P(new THREE.CylinderGeometry(.42, .42, .3, 10), '#4f5f43'), .4, 3.25, -.5));
    const g = P(new THREE.CylinderGeometry(.24, .3, 3.6, 8), '#404845'); g.rotateX(Math.PI / 2 - .06); rest.push(T(g, 0, 2.6, 2.3)); rest.push(T(P(new THREE.CylinderGeometry(.04, .04, 2.6, 4), '#2a2a2a'), -.9, 4.2, -1.2)); }
  if (type === 'air') { rest.push(P(new THREE.BoxGeometry(1.9, .7, 2.5), '#e8e4d8')); const d = P(new THREE.SphereGeometry(.75, 10, 8), W); d.scale(1, .6, 1.2); team.push(T(d, 0, .45, .1));
    for (const a of [Math.PI / 4, -Math.PI / 4]) { const r = P(new THREE.BoxGeometry(5, .2, .3), '#465257'); r.rotateY(a); rest.push(r); }
    for (const [x, z] of [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]]) rest.push(T(P(new THREE.CylinderGeometry(.3, .3, .5, 8), '#2f3638'), x, .3, z));
    rest.push(T(P(new THREE.SphereGeometry(.3, 8, 6), '#1d2224'), 0, -.45, .9)); }
  const m = l => K.mergeGeometries(l); return { team: m(team), rest: m(rest) };
}

// ---------- сборка сцены ----------
async function build() {
  const test = document.createElement('canvas'); if (!test.getContext('webgl2')) throw new Error('нет WebGL2');
  const map = await (await fetch('src/data/map.json')).json();
  const host = document.getElementById('map'), cv2 = document.getElementById('cv');
  const gl = document.createElement('canvas'); gl.id = 'gl'; gl.setAttribute('aria-hidden', 'true'); gl.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none';
  const vign = document.createElement('div'); vign.style.cssText = 'position:absolute;inset:0;pointer-events:none;background:radial-gradient(120% 95% at 50% 45%,transparent 58%,rgba(28,14,4,.42) 100%)';
  host.insertBefore(vign, cv2); host.insertBefore(gl, vign);

  const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true; renderer.shadowMap.autoUpdate = false; let shade = true; // тени пересчитываются, только когда что-то сдвинулось: иначе наезд камеры каждый кадр рисует страну дважды
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = renderer.capabilities.getMaxAnisotropy(), phone = document.documentElement.classList.contains('app') || matchMedia('(max-width:860px),(max-height:500px)').matches;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 20000);
  scene.background = new THREE.Color('#2b2119'); scene.fog = new THREE.Fog('#2b2119', 4000, 9000);

  // свет: тёплое солнце сверху-слева и мягкое небо
  const hemi = new THREE.HemisphereLight('#fff1dc', '#6a5642', .85); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffe3bd', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .8; sun.shadow.radius = 4;
  scene.add(sun, sun.target); const SUN = new THREE.Vector3(-.55, 1, -.42).normalize();

  const felt = K.createProceduralFeltTextures(aniso); K.setFelt(felt); const cord = K.createTwistedCordTextures(aniso);

  // ----- районы из дуг карты -----
  const arcs = map.filter(r => r.k === 'arc').map(r => r.p), arcD = [], D = {}, ids = [];
  for (const r of map) if (r.k === 'd') {
    const rings = r.a.map(g => { const pts = []; for (const a of g) { const A0 = a < 0 ? arcs[~a].slice().reverse() : arcs[a]; pts.push(...(pts.length ? A0.slice(1) : A0)); const i = a < 0 ? ~a : a; (arcD[i] = arcD[i] || []).push(r.id); } return pts; });
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const g of rings) for (const [x, y] of g) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    D[r.id] = { id: r.id, i: ids.length, rings, c: r.c, ar: r.ar, b: [x0, y0, x1, y1], R: Math.max(Math.hypot(x0 - r.c[0], y0 - r.c[1]), Math.hypot(x1 - r.c[0], y1 - r.c[1]), Math.hypot(x0 - r.c[0], y1 - r.c[1]), Math.hypot(x1 - r.c[0], y0 - r.c[1])) }; ids.push(r.id);
  }
  // какой район под точкой: сетка 10×10, считается один раз
  const GS = 10, GW = 320, GH = 190, grid = new Int16Array(GW * GH).fill(-1);
  for (const id of ids) { const q = D[id]; for (let gx = Math.floor(q.b[0] / GS); gx <= Math.ceil(q.b[2] / GS); gx++) for (let gy = Math.floor(q.b[1] / GS); gy <= Math.ceil(q.b[3] / GS); gy++) { if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) continue; const x = gx * GS, y = gy * GS; let n = 0; for (const r of q.rings) if (inRing(x, y, r)) n++; if (n % 2) grid[gx + gy * GW] = q.i; } }
  const idAt = (x, y) => { const gx = Math.round(x / GS), gy = Math.round(y / GS); if (gx < 0 || gy < 0 || gx >= GW || gy >= GH) return -1; return grid[gx + gy * GW]; };
  const inside = (id, x, y, m) => { const i = D[id].i; if (idAt(x, y) !== i) return false; for (const [dx, dy] of [[m, 0], [-m, 0], [0, m], [0, -m]]) if (idAt(x + dx, y + dy) !== i) return false; return true; };

  // один пласт войлока на всю страну; цвет каждого района берётся из таблицы uData по номеру района
  const slabs = [];
  for (const id of ids) {
    const q = D[id], rs = q.rings.map(r => ({ r, a: Math.abs(area(r)) })).sort((a, b) => b.a - a.a), shapes = [];
    for (const o of rs) { const parent = shapes.find(s => inRing(o.r[0][0], o.r[0][1], s.src)); const pts = o.r.map(([x, y]) => new THREE.Vector2(x, -y)); if (parent && !parent.hole) { parent.shape.holes.push(new THREE.Path(pts)); shapes.push({ src: o.r, hole: true }); } else shapes.push({ src: o.r, shape: new THREE.Shape(pts) }); }
    const g = new THREE.ExtrudeGeometry(shapes.filter(s => s.shape).map(s => s.shape), { depth: TOP - BOARD, bevelEnabled: false, curveSegments: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, BOARD, 0);
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2), aid = new Float32Array(p.count).fill(q.i);
    for (let k = 0; k < p.count; k++) { const side = Math.abs(n.getY(k)) < .5; uv[k * 2] = side ? p.getX(k) + p.getZ(k) : p.getX(k); uv[k * 2 + 1] = side ? p.getY(k) * 2 : p.getZ(k); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aId', new THREE.BufferAttribute(aid, 1)); slabs.push(g);
  }
  const dataArr = new Float32Array(MAXID * 4 * 4), data = new THREE.DataTexture(dataArr, MAXID, 4, THREE.RGBAFormat, THREE.FloatType); data.magFilter = data.minFilter = THREE.NearestFilter; for (let i = 0; i < MAXID; i++) dataArr[(MAXID + i) * 4 + 3] = -100; data.needsUpdate = true; // -100: «впитывания» цвета нет
  const U = { uData: { value: data }, uTime: { value: 0 }, uHover: { value: -1 }, uLift: { value: 0 } };
  const landMat = new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: felt.fiberMap, normalMap: felt.normalMap, normalScale: new THREE.Vector2(.42, .42), roughnessMap: felt.roughnessMap, roughness: .95, sheen: .75, sheenRoughness: .62, sheenColor: new THREE.Color('#fff4e2') });
  landMat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aId; uniform float uHover; uniform float uLift; varying float vId; varying vec3 vW; varying float vSide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (abs(aId - uHover) < .5) transformed.y += uLift; vId = aId; vSide = 1. - step(.5, abs(normal.y)); vW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uData; uniform float uTime; varying float vId; varying vec3 vW; varying float vSide;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float du = (vId + .5) / ${MAXID}.;
        vec4 c0 = texture2D(uData, vec2(du, .125)), c1 = texture2D(uData, vec2(du, .375)), c2 = texture2D(uData, vec2(du, .625)), c3 = texture2D(uData, vec2(du, .875));
        vec3 col = c0.rgb; float dt = uTime - c1.a;
        if (dt > -0.01 && dt < 1.3) { float rr = c2.z * smoothstep(0., .8, dt), d = distance(vW.xz, c2.xy); col = d < rr ? c0.rgb : c1.rgb; col = mix(col, vec3(1., .84, .42), smoothstep(10., 0., abs(d - rr)) * (1. - smoothstep(.7, 1.3, dt)) * .85); }
        if (c2.w > .5) { float sp = fract((vW.x + vW.z) * .07); col = mix(col, c3.rgb, smoothstep(.52, .58, sp) * (1. - smoothstep(.9, .96, sp)) * .62); }
        col = mix(col, vec3(.93, .92, .88), c0.a);
        col *= 1. + c3.a * .14; col *= mix(1., .7, vSide);
        diffuseColor.rgb *= col;`);
  };
  landMat.customProgramCacheKey = () => 'dala-land-1';
  const land = new THREE.Mesh(merge(slabs, ['position', 'normal', 'uv', 'aId']), landMat); land.receiveShadow = true; land.castShadow = true; scene.add(land);

  // ----- стол, поле, вода -----
  const wood = woodTexture(); wood.repeat.set(10, 10);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(16000, 12000), new THREE.MeshStandardMaterial({ map: wood, roughness: .72, color: '#c9a684' })); table.rotation.x = -Math.PI / 2; table.position.set(1530, -.5, 900); table.receiveShadow = true; scene.add(table);
  const boardMat = new THREE.MeshPhysicalMaterial({ color: '#d8d1bf', map: felt.fiberMap, normalMap: felt.normalMap, normalScale: new THREE.Vector2(.3, .3), roughness: .96, sheen: .5, sheenRoughness: .7, sheenColor: new THREE.Color('#fff4e2') });
  const bg = new THREE.BoxGeometry(6400, BOARD, 4600); { const p = bg.attributes.position, uv = bg.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) + 3200, p.getZ(k) + 2300); }
  const board = new THREE.Mesh(bg, boardMat); board.position.set(1530, BOARD / 2, 900); board.receiveShadow = true; board.castShadow = true; scene.add(board);
  const water = new THREE.MeshPhysicalMaterial({ color: '#8fbcc6', roughness: .42, sheen: .4, sheenColor: new THREE.Color('#e8fbff'), clearcoat: .35, clearcoatRoughness: .5, normalMap: felt.normalMap, normalScale: new THREE.Vector2(.15, .15) });
  const flat = (rings, y) => { const shapes = rings.filter(r => r.length > 2).map(r => new THREE.Shape(r.map(([x, z]) => new THREE.Vector2(x, -z)))); const g = new THREE.ShapeGeometry(shapes); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); const p = g.attributes.position, uv = g.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k), p.getZ(k)); return g; };
  const seaRings = map.filter(r => r.k === 'sea').flatMap(r => r.r); if (seaRings.length) { const m = new THREE.Mesh(flat(seaRings, BOARD + .25), water); m.receiveShadow = true; scene.add(m); }
  const onLand = (x, y) => idAt(x, y) >= 0, lakes = map.filter(r => r.k === 'lake');
  for (const l of lakes) { const up = l.r.some(r => r.some(([x, y]) => onLand(x, y))), m = new THREE.Mesh(flat(l.r, up ? TOP + .35 : BOARD + .3), water); m.receiveShadow = true; scene.add(m); }
  const riv = { p: [], n: [], u: [] }; for (const r of map.filter(r => r.k === 'river')) for (const line of r.r) ribbon(line, 5.5, ([x, y]) => onLand(x, y) ? TOP + .45 : BOARD + .45, riv);
  const river = new THREE.Mesh(geoOf(riv), new THREE.MeshPhysicalMaterial({ color: '#7fb3c2', roughness: .3, clearcoat: .6, clearcoatRoughness: .3, sheen: .5, sheenColor: new THREE.Color('#f0fdff') })); river.receiveShadow = true; scene.add(river);

  // ----- рельеф: холмы, деревья, дюны, кустики (детерминированно от id района) -----
  const ter = id => Sim.D0[id] ? Sim.D0[id].ter : 's', reserved = {};
  const cities = map.filter(r => r.k === 'city');
  // места под здания: кольцо вокруг центра района (в центре стоят фишки армий и подпись)
  const slots = {};
  for (const id of ids) {
    const q = D[id], r = rng(hash('slot' + id)), R = Math.sqrt(q.ar) * .5, out = []; const busy = cities.filter(c => c.d === id).map(c => [c.p[0], c.p[1], 22 + (3 - c.t) * 8]);
    for (let tries = 0; tries < 900 && out.length < TYPES.length; tries++) { const a = r() * Math.PI * 2, m = 24 + Math.sqrt(r()) * R, x = q.c[0] + Math.cos(a) * m, y = q.c[1] + Math.sin(a) * m * .85; const gap = Math.max(17, 26 - tries / 90);
      if (!inside(id, x, y, 12) || out.some(o => Math.hypot(o[0] - x, o[1] - y) < gap) || busy.some(b => Math.hypot(b[0] - x, b[1] - y) < b[2])) continue; out.push([x, y, (r() - .5) * .9]); }
    out.sort((a, b) => Math.hypot(a[0] - q.c[0], a[1] - q.c[1]) - Math.hypot(b[0] - q.c[0], b[1] - q.c[1])); slots[id] = out; reserved[id] = out.concat(busy.map(b => [b[0], b[1]]), [[q.c[0], q.c[1]]]);
  }
  const deco = { hill: [], tree: [], dune: [], bush: [] };
  for (const id of ids) {
    const q = D[id], t = ter(id), r = rng(hash('deco' + id)), want = { m: ['hill', Math.min(10, 4 + q.ar / 2500)], f: ['tree', Math.min(34, 10 + q.ar / 1100)], d: ['dune', Math.min(5, 1 + q.ar / 6000)], h: ['bush', Math.min(12, 3 + q.ar / 4000)], r: ['tree', Math.min(12, 3 + q.ar / 3000)], s: ['bush', Math.min(4, 1 + q.ar / 8000)] }[t];
    if (!want) continue; const [kind, n] = want, R = Math.sqrt(q.ar) * .75, min = kind === 'hill' ? 15 : kind === 'dune' ? 18 : 6, keep = kind === 'hill' ? 18 : 12;
    for (let tries = 0, k = 0; tries < 700 && k < n; tries++) { const a = r() * Math.PI * 2, m = kind === 'hill' ? R * (.45 + .55 * Math.sqrt(r())) : Math.sqrt(r()) * R, x = q.c[0] + Math.cos(a) * m, y = q.c[1] + Math.sin(a) * m;
      if (!inside(id, x, y, kind === 'hill' ? 11 : 6) || reserved[id].some(o => Math.hypot(o[0] - x, o[1] - y) < keep) || deco[kind].some(o => o.id === id && Math.hypot(o.x - x, o.y - y) < min)) continue; deco[kind].push({ id, x, y, s: .7 + r() * .6, a: r() * Math.PI, v: r() }); k++;
      if (kind === 'hill') for (let j = 0, m2 = 1 + Math.floor(r() * 2); j < m2; j++) { const b = r() * Math.PI * 2, x2 = x + Math.cos(b) * (11 + r() * 5), y2 = y + Math.sin(b) * (9 + r() * 4); if (inside(id, x2, y2, 8) && !reserved[id].some(o => Math.hypot(o[0] - x2, o[1] - y2) < 15)) deco.hill.push({ id, x: x2, y: y2, s: .45 + r() * .3, a: r() * Math.PI, v: r() }); } }
  }
  const inst = (geo, mat, list, place) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); const o = new THREE.Object3D(); list.forEach((it, i) => { place(o, it); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.count = list.length; m.castShadow = m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; scene.add(m); return m; };
  const feltMat = c => new THREE.MeshPhysicalMaterial({ color: c, roughness: .95, sheen: .7, sheenRoughness: .6, sheenColor: new THREE.Color('#fff4e2'), normalMap: felt.normalMap, normalScale: new THREE.Vector2(.3, .3) });
  const bell = (n, top) => { const pts = []; for (let i = 0; i <= n; i++) { const t = i / n, r = Math.pow(1 - t, 1.35) * (1 - .12 * Math.sin(t * Math.PI)); pts.push(new THREE.Vector2(Math.max(.001, r), t * top)); } return pts; };
  const hillGeo = new THREE.LatheGeometry(bell(10, 1), 9); { const p = hillGeo.attributes.position, uv = hillGeo.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) * 3 + p.getY(k), p.getZ(k) * 3); }
  const hh = h => 16 + 22 * h.s * h.s, hills = inst(hillGeo, feltMat('#ffffff'), deco.hill, (o, h) => { o.position.set(h.x, TOP - .6, h.y); o.scale.set(13 * h.s + 5, hh(h), 11 * h.s + 5); o.rotation.y = h.a; });
  const snow = inst(new THREE.LatheGeometry(bell(6, 1), 9), feltMat('#f7f5ef'), deco.hill.filter(h => h.s > .85), (o, h) => { const f = .36; o.position.set(h.x, TOP - .6 + hh(h) * (1 - f) + .25, h.y); o.scale.set((13 * h.s + 5) * Math.pow(f, 1.35) * 1.08, hh(h) * f, (11 * h.s + 5) * Math.pow(f, 1.35) * 1.08); o.rotation.y = h.a; });
  const treeGeo = K.mergeGeometries([(() => { const g = K.paintGeo(new THREE.CylinderGeometry(.5, .7, 3, 6), '#6b4a2f'); g.translate(0, 1.5, 0); return g; })(), (() => { const g = K.paintGeo(new THREE.SphereGeometry(2.6, 10, 8), '#ffffff'); g.translate(0, 4.6, 0); return g; })()]);
  const trees = inst(treeGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .95, sheen: .8, sheenRoughness: .5, sheenColor: new THREE.Color('#e9ffd6') }), deco.tree, (o, t) => { o.position.set(t.x, TOP, t.y); o.scale.setScalar(1.15 * t.s + .3); });
  deco.tree.forEach((t, i) => trees.setColorAt(i, new THREE.Color().setHSL(.26 + t.v * .07, .42, .3 + t.v * .1))); if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
  const duneGeo = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const dunes = inst(duneGeo, feltMat('#ffffff'), deco.dune, (o, d) => { o.position.set(d.x, TOP - .2, d.y); o.scale.set(14 * d.s, .9 * d.s + .4, 3.6 * d.s); o.rotation.y = .5 + d.a * .3; });
  const bushes = inst(new THREE.IcosahedronGeometry(1.6, 1), feltMat('#ffffff'), deco.bush, (o, b) => { o.position.set(b.x, TOP + .5, b.y); o.scale.set(b.s * 1.2, b.s * .8, b.s * 1.2); });
  deco.bush.forEach((b, i) => bushes.setColorAt(i, new THREE.Color().setHSL(.2 + b.v * .05, .28, .34 + b.v * .08))); if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;

  // ----- города: кучки домиков, у центров областей знаковое здание -----
  const houses = []; for (const c of cities) { const r = rng(hash('city' + c.n)), n = c.t === 1 ? 22 : c.t === 2 ? 13 : 6, R = c.t === 1 ? 26 : c.t === 2 ? 17 : 10; for (let k = 0, tries = 0; k < n && tries < 300; tries++) { const a = r() * Math.PI * 2, m = Math.sqrt(r()) * R, x = c.p[0] + Math.cos(a) * m, y = c.p[1] + Math.sin(a) * m * .8; if (houses.some(h => Math.hypot(h.x - x, h.y - y) < 5.2)) continue; const big = m < R * .35 && c.t < 3; houses.push({ x, y, w: 3.6 + r() * 2, h: (big ? 6 : 3) + r() * (big ? 6 : 2.5), d: 3.4 + r() * 1.6, a: (r() - .5) * .6, v: r(), up: idAt(x, y) >= 0 }); k++; } }
  const wallG = new THREE.BoxGeometry(1, 1, 1); wallG.translate(0, .5, 0);
  const roofG = (() => { const s = new THREE.Shape([new THREE.Vector2(-.56, 0), new THREE.Vector2(.56, 0), new THREE.Vector2(0, .55)]); const g = new THREE.ExtrudeGeometry(s, { depth: 1.08, bevelEnabled: false }); g.translate(0, 0, -.54); return g; })();
  const hw = inst(wallG, feltMat('#ffffff'), houses, (o, h) => { o.position.set(h.x, h.up ? TOP : BOARD, h.y); o.scale.set(h.w, h.h, h.d); o.rotation.y = h.a; });
  const hr = inst(roofG, feltMat('#ffffff'), houses, (o, h) => { o.position.set(h.x, (h.up ? TOP : BOARD) + h.h, h.y); o.scale.set(h.w, h.w * .8, h.d); o.rotation.y = h.a; });
  houses.forEach((h, i) => { hw.setColorAt(i, new THREE.Color(['#efe7d6', '#e7d6bd', '#f3efe6', '#d9c7aa'][Math.floor(h.v * 4)])); hr.setColorAt(i, new THREE.Color(['#a8483a', '#3f6f7a', '#8a5a3c', '#b76a4a'][Math.floor(h.v * 7) % 4])); }); if (hw.instanceColor) hw.instanceColor.needsUpdate = hr.instanceColor.needsUpdate = true;
  const capGeo = K.mergeGeometries([(() => { const g = K.paintGeo(new THREE.CylinderGeometry(4.2, 4.6, 7, 16), '#f3efe4'); g.translate(0, 3.5, 0); return g; })(), (() => { const g = K.paintGeo(new THREE.SphereGeometry(3.6, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), '#d7a43c'); g.translate(0, 7, 0); return g; })(), (() => { const g = K.paintGeo(new THREE.CylinderGeometry(.18, .18, 5, 5), '#d9d4c6'); g.translate(0, 12, 0); return g; })()]);
  const capMesh = new THREE.InstancedMesh(capGeo, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .8, sheen: .5, sheenColor: new THREE.Color('#fff4e2') }), 40); capMesh.castShadow = true; capMesh.count = 0; capMesh.frustumCulled = false; scene.add(capMesh);

  // ----- шнуры: белый между областями, красный по фронту, тонкий шов между районами -----
  const cordMat = new THREE.MeshStandardMaterial({ map: cord.albedoMap, normalMap: cord.normalMap, roughness: .8, color: '#f7f4ec' });
  const warTex = stitchTexture('#b3202e', '#fff4ea'); warTex.repeat.set(1, 1);
  const warMat = new THREE.MeshStandardMaterial({ map: warTex, normalMap: cord.normalMap, roughness: .7, emissive: '#3a0508', emissiveIntensity: .25 });
  const seamMat = new THREE.MeshBasicMaterial({ color: '#1f1a14', transparent: true, opacity: .28, depthWrite: false });
  const arcPts = arcs.map(a => simplify(a, .7));
  let cordMesh = null, warMesh = null, seamMesh = null, bordersVer = -1;
  // шнур каждой границы считается один раз; когда область меняет хозяина, готовые куски только складываются заново
  const cut = {}, piece = (i, kind) => cut[kind + i] = cut[kind + i] || (P => ({ p: new Float32Array(P.p), n: new Float32Array(P.n), u: new Float32Array(P.u) }))(kind === 's' ? ribbon(arcPts[i], 1.3, () => TOP + .08) : kind === 'w' ? tube(arcPts[i], 3.4, TOP + 1.2, 7) : tube(arcPts[i], 2.3, TOP + .6, 6));
  const sew = list => { const g = new THREE.BufferGeometry(); for (const [k, name, size] of [['p', 'position', 3], ['n', 'normal', 3], ['u', 'uv', 2]]) { const a = new Float32Array(list.reduce((n, q) => n + q[k].length, 0)); let o = 0; for (const q of list) { a.set(q[k], o); o += q[k].length; } g.setAttribute(name, new THREE.BufferAttribute(a, size)); } return g; };
  function borders() {
    const S = A.S; if (!S || !S.d) return; const c = [], w = [], s = [];
    arcPts.forEach((pts, i) => { const Dd = arcD[i] || []; if (!Dd.length || !S.d[Dd[0]]) return; const a = S.d[Dd[0]].o, b = Dd[1] !== undefined && S.d[Dd[1]] ? S.d[Dd[1]].o : null;
      if (pts.length < 2) return; if (b === a) s.push(piece(i, 's')); else if (b && S.war && Sim.war(S, a, b)) w.push(piece(i, 'w')); else c.push(piece(i, 'c')); });
    for (const m of [cordMesh, warMesh, seamMesh]) if (m) { scene.remove(m); m.geometry.dispose(); }
    cordMesh = new THREE.Mesh(sew(c), cordMat); warMesh = new THREE.Mesh(sew(w), warMat); seamMesh = new THREE.Mesh(sew(s), seamMat); shade = true;
    cordMesh.castShadow = warMesh.castShadow = true; seamMesh.renderOrder = 1; scene.add(cordMesh, warMesh, seamMesh);
    // центры областей: знаковые здания
    const caps = Object.values(S.r).filter(r => r.alive && D[r.cap]).map(r => r.cap), o = new THREE.Object3D(); caps.forEach((d, i) => { const q = D[d], cc = cities.find(c => c.d === d), p = cc ? cc.p : q.c; o.position.set(p[0] + 4, TOP, p[1] - 3); o.scale.setScalar(1.25); o.updateMatrix(); capMesh.setMatrixAt(i, o.matrix); }); capMesh.count = caps.length; capMesh.instanceMatrix.needsUpdate = true;
  }

  // ----- цвета районов -----
  const prevCol = {}, tmp = new THREE.Color(), seenFlash = {}; let colorKey = '', colorAt = 0;
  function colors(now, force) {
    const S = A.S, st = A.st; if (!S || !S.d) return; if (!force && now - colorAt < 180) return; colorAt = now;
    const SP = st.split, me = A.me, key = [A.ver, st.mode, st.pick, st.hover, st.place ? Object.keys(st.place).join() : '', SP ? [...SP.pool].join() + '/' + [...SP.mine].join() + SP.other + SP.hover : '', st.plan ? [...st.plan.pool].join() + '/' + Object.entries(st.plan.give).join() : '', Object.keys(A.flash).join(), (st.stop || []).join(), A.isNight()].join('|') + ids.map(id => A.fillOf(id)).join();
    if (key === colorKey) return; colorKey = key; const tt = performance.now() / 1000;
    for (const id of ids) {
      const q = D[id], d = S.d[id], o = q.i * 4; if (!d) continue; let fill = A.fillOf(id), dim = 0, light = 0;
      if (st.stop && st.stop.includes(id)) fill = '#d1323f'; if (st.place && !st.place[id]) dim = .62; if (st.pick && d.o !== st.pick) dim = .5;
      if (SP) { if (!SP.pool.has(id)) dim = .66; else { const mine = SP.mine.has(id); fill = mine ? V.col(me) : SP.other ? V.col(SP.other) : '#f7f6f1'; dim = mine ? 0 : SP.other ? .35 : .1; if (id === SP.hover) light = 1.6; } }
      const PL = st.plan; if (PL) { if (!PL.pool.has(id)) dim = .66; else { const w = PL.give[id]; fill = w ? V.col(w) : '#f7f6f1'; dim = w ? 0 : .12; if (id === st.hover) light = 1.6; } }
      if (id === st.hover) light = Math.max(light, 1);
      tmp.set(fill); const r = tmp.r, g = tmp.g, b = tmp.b;
      const was = prevCol[id]; if (A.flash[id] && !seenFlash[id + A.flash[id]] && was) { seenFlash[id + A.flash[id]] = 1; dataArr.set([was[0], was[1], was[2], tt + .05], (MAXID + q.i) * 4); if (S.u) plant(id, d.o); }
      dataArr.set([r, g, b, dim], o); prevCol[id] = [r, g, b];
      const hatch = st.mode === 'pol' && d.c !== d.o && !SP && !st.plan; tmp.set(V.col(d.c));
      dataArr.set([q.c[0], q.c[1], q.R, hatch ? 1 : 0], (2 * MAXID + q.i) * 4); dataArr.set([tmp.r, tmp.g, tmp.b, light], (3 * MAXID + q.i) * 4);
    }
    data.needsUpdate = true;
    // холмы и дюны того же цвета, что и земля под ними
    const hc = new THREE.Color(); deco.hill.forEach((h, i) => { const p = prevCol[h.id] || [1, 1, 1]; hc.setRGB(p[0] * .92, p[1] * .92, p[2] * .92); hills.setColorAt(i, hc); }); if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
    deco.dune.forEach((d, i) => { const p = prevCol[d.id] || [1, 1, 1]; hc.setRGB(Math.min(1, p[0] * 1.03), Math.min(1, p[1] * 1.03), Math.min(1, p[2] * 1.02)); dunes.setColorAt(i, hc); }); if (dunes.instanceColor) dunes.instanceColor.needsUpdate = true;
  }

  // ----- здания: по одному InstancedMesh на тип и уровень -----
  const bMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .84, sheen: .6, sheenRoughness: .75, sheenColor: new THREE.Color('#fff3e0') });
  const variants = {}, bake = (type, lvl) => { const k = type + lvl; if (variants[k]) return variants[k]; const g = K.makeBuilding(type, lvl, { regionColor: '#c9a24a' }); g.updateMatrixWorld(true); const list = [];
    g.traverse(o => { if (!o.isMesh || o.isLineSegments) return; let geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); if (!geo.attributes.color) geo = K.paintGeo(geo, o.material.color || '#dddddd'); geo.applyMatrix4(o.matrixWorld); for (const a of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(a)) geo.deleteAttribute(a); list.push(geo); });
    const m = new THREE.InstancedMesh(K.mergeGeometries(list), bMat, 300); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; scene.add(m); return variants[k] = m; };
  const slotOf = {}; // район → тип → номер места: место закрепляется за зданием при первом появлении
  const slotFor = (d, type) => { const s = slotOf[d] = slotOf[d] || {}; if (s[type] !== undefined) return s[type]; const used = new Set(Object.values(s)), n = slots[d].length; let k = 0; while (used.has(k) && k < n) k++; return s[type] = n ? k % n : -1; };
  let bKey = '', hiddenSlots = new Set();
  function buildings(force) {
    const S = A.S; if (!S || !S.d) return; let key = [...hiddenSlots].join(); for (const id of ids) { const b = S.d[id] && S.d[id].b; if (b) for (const t of TYPES) if (b[t]) key += id + t + b[t]; } if (key === bKey && !force) return; bKey = key; shade = true;
    const lists = {}, o = new THREE.Object3D();
    for (const id of ids) { const d = S.d[id]; if (!d || !d.b) continue; for (const t of TYPES) { const L = t === 'aes' ? Math.min(1, d.b[t] || 0) : Math.min(3, d.b[t] || 0); if (!L) continue; const k = slotFor(id, t); if (k < 0 || hiddenSlots.has(id + t)) continue; (lists[t + L] = lists[t + L] || []).push([id, t, k]); } }
    for (const t of TYPES) for (const L of [1, 2, 3]) { const list = lists[t + L]; if (!list && !variants[t + L]) continue; const m = bake(t, L); m.count = 0; if (!list) continue;
      for (const [id, , k] of list) { const p = slots[id][k]; o.position.set(p[0], TOP, p[1]); o.rotation.set(0, p[2], 0); o.scale.setScalar(B_SCALE); o.updateMatrix(); m.setMatrixAt(m.count++, o.matrix); } m.instanceMatrix.needsUpdate = true; }
    roads();
  }
  // дороги: ленты между соседними районами, где они есть
  let roadMesh = null, roadKey = '';
  const roadMat = new THREE.MeshStandardMaterial({ color: '#b9ad97', roughness: .95, map: felt.fiberMap });
  function roads() {
    const S = A.S, has = id => S.d[id] && (S.d[id].b.road || 0) > 0, key = ids.filter(has).map(id => id + S.d[id].b.road).join(); if (key === roadKey) return; roadKey = key; const P = { p: [], n: [], u: [] };
    for (const id of ids) { if (!has(id)) continue; const w = 1.6 + S.d[id].b.road * .7; for (const n of Sim.M.nb[id] || []) { if (!D[n] || (has(n) && n < id)) continue; const a = D[id].c, b = D[n].c, end = has(n) ? b : [a[0] + (b[0] - a[0]) * .45, a[1] + (b[1] - a[1]) * .45], mid = [(a[0] + end[0]) / 2 + (a[1] - end[1]) * .08, (a[1] + end[1]) / 2 + (end[0] - a[0]) * .08], pts = []; for (let k = 0; k <= 12; k++) { const t = k / 12, u = 1 - t; pts.push([u * u * a[0] + 2 * u * t * mid[0] + t * t * end[0], u * u * a[1] + 2 * u * t * mid[1] + t * t * end[1]]); } ribbon(pts, w, ([x, y]) => idAt(x, y) >= 0 ? TOP + .3 : BOARD + .3, P); } }
    if (roadMesh) { scene.remove(roadMesh); roadMesh.geometry.dispose(); } roadMesh = new THREE.Mesh(geoOf(P), roadMat); roadMesh.receiveShadow = true; scene.add(roadMesh);
  }

  // ----- стройка: леса и кран по настоящему прогрессу очереди -----
  const sites = new Map(), fx = [];
  K.kit.wake = () => { }; K.kit.triggerBuildFinishFX = g => fx.push({ kind: 'pop', g, t0: performance.now() }); K.kit.startDemolishTask = g => fx.push({ kind: 'fall', g, t0: performance.now() });
  let prevB = null;
  function construction(now, camK) {
    const S = A.S; if (!S || !S.r || !S.d) return; const want = new Map(), hide = new Set();
    if (camK > .38) for (const r in S.r) { const R = S.r[r]; if (!R.alive || !R.q) continue; const act = Sim.slots ? Sim.slots(S, r) : 2, count = {};
      R.q.forEach((p, i) => { if (p.b === 'road' || !D[p.d] || !TYPES.includes(p.b)) return; const c = count[p.d + p.b] = (count[p.d + p.b] || 0) + 1, L = Math.min(p.b === 'aes' ? 1 : 3, (S.d[p.d].b[p.b] || 0) + c); const k = slotFor(p.d, p.b); if (k < 0) return; const [sx, sy] = V.toS(slots[p.d][k][0], slots[p.d][k][1]); const [W, H] = A.size; if (sx < -120 || sy < -120 || sx > W + 120 || sy > H + 120) return;
        want.set(p.d + '|' + p.b + '|' + L, { d: p.d, b: p.b, L, k, t: i < act ? Math.min(.985, p.p / DATA.buildings[p.b].t) : 0 }); if (c === 1) hide.add(p.d + p.b); }); }
    // готово или снесено: сравнить уровни зданий с прошлым снимком
    if (prevB) for (const id of ids) { const b = S.d[id] && S.d[id].b, pb = prevB[id] || {}; if (!b) continue; for (const t of TYPES) { const a = pb[t] || 0, n = b[t] || 0; if (n === a) continue; const k = slotFor(id, t); if (k < 0) continue;
      if (n > a) { const key = id + '|' + t + '|' + n, s = sites.get(key); if (s && !A.st.calm) { K.setProgress(s.g, 1); sites.delete(key); const f = fx.find(f => f.g === s.g); if (f) f.hide = id + t; else scene.remove(s.g); } }
      else if (!A.st.calm) { const g = K.makeBuilding(t, Math.min(3, a)); place(g, id, k); scene.add(g); K.demolish(g); const f = fx.find(f => f.g === g); if (f) f.hide = id + t; } } }
    prevB = Object.fromEntries(ids.map(id => [id, S.d[id] ? { ...S.d[id].b } : {}]));
    for (const [key, s] of sites) if (!want.has(key)) { scene.remove(s.g); sites.delete(key); shade = true; }
    for (const [key, w] of want) { let s = sites.get(key); if (!s) { const g = K.makeBuilding(w.b, w.L); place(g, w.d, w.k); scene.add(g); s = { g, shown: w.t, t: w.t }; K.setProgress(g, w.t, true); sites.set(key, s); shade = true; } s.t = w.t; }
    for (const f of fx) if (f.hide) hide.add(f.hide);
    const hs = [...hide].sort().join(); if (hs !== [...hiddenSlots].sort().join()) { hiddenSlots = hide; buildings(true); }
  }
  function place(g, d, k) { const p = slots[d][k]; g.position.set(p[0], TOP, p[1]); g.rotation.y = p[2]; g.scale.setScalar(B_SCALE); g.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); }
  function animSites(now, dt) {
    let busy = false;
    for (const s of sites.values()) { if (Math.abs(s.shown - s.t) > .002) { s.shown += (s.t - s.shown) * Math.min(1, dt / 350); K.setProgress(s.g, s.shown, true); busy = true; }
      const ud = s.g.userData; if (ud.buildRig && ud.buildRig.scafGroup.visible && !A.st.calm) { ud.buildRig.craneJib.rotation.y += dt * .0006; busy = true; } }
    for (let i = fx.length - 1; i >= 0; i--) { const f = fx[i], t = (now - f.t0) / (f.kind === 'pop' ? 700 : 2000); busy = true;
      if (f.kind === 'pop') { const e = t < .35 ? t / .35 : 1, sq = t < .35 ? 1 + .25 * Math.sin(e * Math.PI) : 1 + .12 * Math.sin((t - .35) / .65 * Math.PI * 2) * (1 - t); f.g.scale.set(B_SCALE / Math.sqrt(sq), B_SCALE * sq, B_SCALE / Math.sqrt(sq)); if (t < .5) puff(f.g.position.x + (Math.random() - .5) * 14, TOP + 2, f.g.position.z + (Math.random() - .5) * 14, .8, '#f4efe4'); }
      else { const ud = f.g.userData, e = Math.min(1, t * 1.3); ud.contentGroup.rotation.z = .4 * e; ud.contentGroup.position.y = -ud.maxWallY * .9 * e * e; if (ud.rubbleMesh) ud.rubbleMesh.scale.setScalar(.2 + .8 * Math.min(1, t * 2)); if (t < .6 && Math.random() < .3) puff(f.g.position.x + (Math.random() - .5) * 10, TOP + 6, f.g.position.z + (Math.random() - .5) * 10, 1.4, '#8d8a85'); }
      if (t >= 1) { if (f.kind === 'pop') f.g.scale.setScalar(B_SCALE); scene.remove(f.g); fx.splice(i, 1); } }
    return busy;
  }

  // ----- облачка ваты, вспышки, флажки -----
  const PUFFS = 260, puffs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1, color: '#ffffff' }), PUFFS); puffs.count = PUFFS; puffs.frustumCulled = false; puffs.castShadow = true;
  const pool = [], dummy = new THREE.Object3D(); for (let i = 0; i < PUFFS; i++) { pool.push({ t: 1e9, life: 1 }); dummy.scale.setScalar(0); dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix); } scene.add(puffs); let pi = 0;
  function puff(x, y, z, s, col) { const p = pool[pi]; Object.assign(p, { x, y, z, s, t: performance.now(), life: 900 + Math.random() * 500, vy: 4 + Math.random() * 5 }); puffs.setColorAt(pi, new THREE.Color(col || '#ffffff')); puffs.instanceColor.needsUpdate = true; pi = (pi + 1) % PUFFS; }
  function animPuffs(now) { let busy = false; for (let i = 0; i < PUFFS; i++) { const p = pool[i], t = (now - p.t) / p.life; if (t < 0 || t > 1) { if (p.on) { p.on = false; dummy.scale.setScalar(0); dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix); busy = true; } continue; } p.on = busy = true; const k = Math.sin(Math.min(1, t * 1.6) * Math.PI * .5) * (1 - Math.max(0, t - .6) / .4) * p.s * 3.2; dummy.position.set(p.x, p.y + p.vy * t, p.z); dummy.scale.setScalar(Math.max(.001, k)); dummy.updateMatrix(); puffs.setMatrixAt(i, dummy.matrix); } puffs.instanceMatrix.needsUpdate = true; return busy; }
  const flags = [];
  function plant(id, owner) { if (A.st.calm) return; const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(.35, .35, 26, 6), new THREE.MeshStandardMaterial({ color: '#e9e4d6', roughness: .6 })); pole.position.y = 13; const cloth = new THREE.Mesh(new THREE.PlaneGeometry(11, 7, 8, 2).translate(5.5, 0, 0), new THREE.MeshPhysicalMaterial({ color: V.col(owner), side: THREE.DoubleSide, roughness: .85, sheen: .7, sheenColor: new THREE.Color('#fff4e2') })); cloth.position.y = 22; cloth.userData.base = Float32Array.from(cloth.geometry.attributes.position.array); g.add(pole, cloth); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); const c = D[id].c; g.position.set(c[0] - 14, TOP, c[1] - 6); scene.add(g); flags.push({ g, cloth, t0: performance.now() }); }
  function animFlags(now) { for (let i = flags.length - 1; i >= 0; i--) { const f = flags[i], t = (now - f.t0) / 3400; if (t >= 1) { scene.remove(f.g); flags.splice(i, 1); continue; } const drop = t < .18 ? (1 - K.easeOutBounce(t / .18)) * 40 : t > .88 ? -((t - .88) / .12) * 30 : 0; f.g.position.y = TOP + drop; const p = f.cloth.geometry.attributes.position, b = f.cloth.userData.base; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(b[k * 3] * .55 - now / 140) * b[k * 3] * .09); p.needsUpdate = true; } return flags.length > 0; }

  // ----- армии: подставки и фигурки под фишками render.js -----
  const FIG = { inf: figure('inf'), art: figure('art'), arm: figure('arm'), air: figure('air') }, CAP = 1400;
  const figMat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .78, sheen: .6, sheenRoughness: .8, sheenColor: new THREE.Color('#fff4e2') });
  const WH = new THREE.Color('#ffffff'), im = (geo, mat, n, tint) => { const m = new THREE.InstancedMesh(geo, mat, n); if (tint) m.setColorAt(0, WH); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; }; // цвет копий выделяется сразу, чтобы шейдер собрался с ним
  const figs = {}; for (const t in FIG) figs[t] = { team: im(FIG[t].team, figMat, CAP, 1), rest: im(FIG[t].rest, figMat, CAP) };
  const bases = im(new THREE.CylinderGeometry(14, 15, 2.2, 36).translate(0, 1.1, 0), new THREE.MeshPhysicalMaterial({ color: '#3e3328', roughness: .85, sheen: .4, sheenColor: new THREE.Color('#fff4e2') }), 400); // подставка из тёмного дерева, как у настольных миниатюр
  const rims = im(new THREE.TorusGeometry(14.3, 1.1, 8, 44).rotateX(Math.PI / 2).translate(0, 2.1, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .75 }), 400, 1); // ободок цвета области
  const poles = im(K.paintGeo(new THREE.CylinderGeometry(.3, .34, 20, 6).translate(0, 10, 0), '#d9d1bd'), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), 400);
  const clothGeo = new THREE.PlaneGeometry(9, 5.6, 8, 2).translate(4.5, 0, 0); { const p = clothGeo.attributes.position; for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin(p.getX(k) * .8) * p.getX(k) * .08); clothGeo.computeVertexNormals(); }
  const cloths = im(clothGeo, new THREE.MeshStandardMaterial({ color: '#ffffff', side: THREE.DoubleSide, roughness: .85 }), 400, 1);
  const rotors = im(new THREE.BoxGeometry(2.6, .08, .32), new THREE.MeshStandardMaterial({ color: '#f5f2e8', roughness: .6, transparent: true, opacity: .85 }), CAP * 2);
  const rings = im(new THREE.TorusGeometry(17, .9, 8, 44).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 200); rings.castShadow = false;
  // места фигурок на подставке: 1–6 бригад
  const SPOT = [[[0, 0]], [[-4.4, .4], [4.4, -.4]], [[0, -4.6], [-4.8, 3.4], [4.8, 3.4]], [[-4.4, -4.1], [4.4, -4.1], [-4.4, 4.1], [4.4, 4.1]], [[0, -6], [-5.8, -1.7], [5.8, -1.7], [-3.6, 5], [3.6, 5]], [[-5.6, -4.3], [0, -5.3], [5.6, -4.3], [-5.6, 3.9], [0, 5.1], [5.6, 3.9]]];
  const ORDER = { arm: 0, art: 1, air: 2, inf: 3 };
  let groups = [], lastFire = 0;
  function armies(now) {
    const S = A.S, st = A.st, o = new THREE.Object3D(), c = new THREE.Color(), all = [bases, rims, poles, cloths, rotors, rings, ...Object.values(figs).flatMap(f => [f.team, f.rest])]; for (const m of all) m.count = 0; let busy = false;
    if (!S || !S.u) { for (const m of all) m.instanceMatrix.needsUpdate = true; return false; }
    const fire = !st.calm && now - lastFire > 260; if (fire) lastFire = now;
    for (const g of groups) {
      if (bases.count >= 399) break; const x = g.x + g.off * 20, y = g.y + g.off * 12, col = V.col(g.o), hot = g.to && S.d[g.to] && S.d[g.to].bt && S.war && Sim.war(S, g.o, S.d[g.to].o), march = !!g.to && !hot;
      const face = g.to && D[g.to] ? Math.atan2(D[g.to].c[0] - x, D[g.to].c[1] - y) : 0, ca = Math.cos(face), sa = Math.sin(face), wob = hot && !st.calm ? Math.sin(now / 95 + g.x) * .09 : 0; if (hot || (march && !st.calm)) busy = true;
      const put = (m, px, py, pz, ry, sc, color) => { o.position.set(px, py, pz); o.rotation.set(0, ry, 0); o.scale.setScalar(sc); o.updateMatrix(); m.setMatrixAt(m.count, o.matrix); if (color) m.setColorAt(m.count, color); m.count++; };
      c.set(col); put(bases, x, TOP, y, 0, 1); put(rims, x, TOP, y, 0, 1, c);
      c.set(col); put(poles, x - 11, TOP + 2.2, y - 10, 0, 1); o.position.set(x - 11, TOP + 19, y - 10); o.rotation.set(0, st.calm ? 0 : Math.sin(now / 700 + g.x) * .25, 0); o.scale.setScalar(1); o.updateMatrix(); cloths.setMatrixAt(cloths.count, o.matrix); cloths.setColorAt(cloths.count++, c);
      if (g.us.some(u => st.units.has(u.id)) && rings.count < 199) put(rings, x, TOP + .5, y, 0, 1 + (st.calm ? 0 : Math.sin(now / 260) * .03));
      const us = g.us.slice().sort((a, b) => ORDER[a.t] - ORDER[b.t]), n = Math.min(6, us.length), sp = SPOT[n - 1];
      for (let i = 0; i < n; i++) { const t = us[Math.floor(i * us.length / n)].t, f = figs[t]; if (!f || f.team.count >= CAP - 1) continue; const [sx, sz] = sp[i], px = x + sx * ca + sz * sa, pz = y - sx * sa + sz * ca;
        const bob = march && !st.calm ? Math.abs(Math.sin(now / 140 + i * 1.7)) * .7 : 0, hov = t === 'air' ? 11 + (st.calm ? 0 : Math.sin(now / 300 + i) * 1.2) : 0; if (t === 'air' && !st.calm) busy = true;
        o.position.set(px, TOP + 2.2 + hov + bob + (hot ? Math.abs(wob) * 6 : 0), pz); o.rotation.set(march ? .06 : 0, face, wob); o.scale.setScalar(n > 3 ? 1.35 : 1.55); o.updateMatrix(); f.team.setMatrixAt(f.team.count, o.matrix); f.team.setColorAt(f.team.count++, c); f.rest.setMatrixAt(f.rest.count++, o.matrix);
        if (t === 'air') for (const [rx, rz] of [[-1.75, -1.75], [1.75, -1.75], [-1.75, 1.75], [1.75, 1.75]]) { const k = n > 3 ? 1.35 : 1.55; o.position.set(px + (rx * ca + rz * sa) * k, TOP + 2.2 + hov + .62 * k, pz + (-rx * sa + rz * ca) * k); o.rotation.set(0, st.calm ? i : now / 40 + rx, 0); o.scale.setScalar(k); o.updateMatrix(); rotors.setMatrixAt(rotors.count++, o.matrix); } }
      if (hot && fire) { const tc = D[g.to].c, bx = tc[0] * .55 + x * .45, by = tc[1] * .55 + y * .45; puff(bx + (Math.random() - .5) * 22, TOP + 3 + Math.random() * 6, by + (Math.random() - .5) * 16, .7 + Math.random() * .6); if (us.some(u => u.t === 'art') && Math.random() < .5) puff(x + sa * 8, TOP + 6, y + ca * 8, .35, '#ffc46b'); }
    }
    for (const m of all) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    return busy;
  }

  // ----- камера: та же cam {x, y, k}, что и в render.js; наклон растёт с приближением -----
  let W = 1, H = 1, camKey = '', lift = 0, lastT = 0, crowd = ''; const lit = { x: 0, y: 0, s: 0 };
  const tilt = k => { const t = Math.max(0, Math.min(1, (Math.log(k) - Math.log(.3)) / (Math.log(2.6) - Math.log(.3)))); return (16 + 30 * t * t * (3 - 2 * t)) * Math.PI / 180; };
  function sync() {
    const c = A.cam, key = c.x + ',' + c.y + ',' + c.k + ',' + W + ',' + H; if (key === camKey) return; camKey = key;
    const a = tilt(c.k), dist = (H / 2) / (c.k * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); camera.aspect = W / H; camera.near = Math.max(1, dist * .2); camera.far = dist * 6 + 6000;
    camera.position.set(c.x, TOP + dist * Math.cos(a), c.y + dist * Math.sin(a)); camera.lookAt(c.x, TOP, c.y); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    // Свет накрывает экран с запасом: пока камера едет внутри этого запаса, тени остаются на месте.
    const need = Math.max(260, Math.min(3000, W / c.k * .75)), off = Math.max(Math.abs(c.x - lit.x), Math.abs(c.y - lit.y));
    if (need * .74 + off > lit.s || lit.s > need * 1.8) { lit.s = Math.min(3000, need * 1.2); lit.x = c.x; lit.y = c.y; sun.target.position.set(c.x, TOP, c.y); sun.position.copy(sun.target.position).addScaledVector(SUN, 2600); const sc = sun.shadow.camera; sc.left = sc.bottom = -lit.s; sc.right = sc.top = lit.s; sc.near = 100; sc.far = 5200; sc.updateProjectionMatrix(); sun.target.updateMatrixWorld(); shade = true; }
    scene.fog.near = dist * 1.6; scene.fog.far = dist * 4.5 + 2000;
    seamMesh && (seamMesh.visible = c.k > .45);
  }
  const v3 = new THREE.Vector3(), ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP), hitP = new THREE.Vector3(), ndc = new THREE.Vector2();
  const api = {
    el: gl,
    toS(x, y, h = 0) { sync(); v3.set(x, TOP + h, y).project(camera); return [(v3.x + 1) / 2 * W, (1 - v3.y) / 2 * H]; },
    toW(sx, sy) { sync(); ndc.set(sx / W * 2 - 1, -(sy / H) * 2 + 1); ray.setFromCamera(ndc, camera); if (ray.ray.intersectPlane(plane, hitP)) return [hitP.x, hitP.z]; return [A.cam.x, A.cam.y - 4000]; },
    fore() { return Math.cos(tilt(A.cam.k)); },
    resize(w, h, dpr) { W = Math.max(1, w); H = Math.max(1, h); renderer.setPixelRatio(Math.min(dpr || 1, w * h > 2.2e6 ? 1.5 : 2)); renderer.setSize(W, H, false); camKey = ''; },
    stacks(list) { groups = list; },
    debug() { return { groups: groups.map(g => g.d + ':' + g.us.length + (g.to ? '>' + g.to : '')), figs: Object.fromEntries(Object.entries(figs).map(([t, f]) => [t, f.team.count])) }; },
    busy(now) { return now - lastT < 0 || needs; },
    render(now, dt) {
      const S = A.S; if (!S) return; sync(); U.uTime.value = now / 1000; K.kit.calm = A.st.calm;
      for (const id in A.flash) if (now - A.flash[id] > 3000) delete A.flash[id];
      if (A.ver !== bordersVer) { bordersVer = A.ver; borders(); }
      colors(now); buildings(); construction(now, A.cam.k);
      renderer.toneMappingExposure = .42 + .66 * A.light(); scene.background.copy(NIGHT).lerp(DAY, A.dawn()); scene.fog.color.copy(scene.background); boardMat.color.copy(BOARD_DAY).lerp(BOARD_NIGHT, A.stage()); water.color.copy(SEA_DAY).lerp(SEA_NIGHT, A.stage()); boardMat.sheen = .5 - .42 * A.stage();
      const h = A.st.hover && D[A.st.hover] ? D[A.st.hover].i : -1; if (h !== U.uHover.value) { if (h >= 0) { U.uHover.value = h; lift = 0; } else lift = Math.max(0, lift); } const goal = h >= 0 ? 2.2 : 0; lift += (goal - lift) * (A.st.calm ? 1 : Math.min(1, dt / 90)); if (h < 0 && lift < .02) U.uHover.value = -1; U.uLift.value = lift;
      let busy = Math.abs(goal - lift) > .02; busy = armies(now) || busy; busy = animSites(now, dt) || busy; busy = animPuffs(now) || busy; busy = animFlags(now) || busy;
      for (const id in A.flash) if (now - A.flash[id] < 1400) busy = true;
      const who = groups.map(g => [g.x, g.y, g.off, g.o, g.to, g.us.length].join()).join('|'); if (who !== crowd) { crowd = who; shade = true; }
      needs = busy; lastT = now; renderer.shadowMap.needsUpdate = shade || busy || lift > .02; shade = busy || lift > .02; renderer.render(scene, camera);
      if (stats) stats(now);
    }
  };
  const BOARD_DAY = new THREE.Color('#d8d1bf'), BOARD_NIGHT = new THREE.Color('#3d7690'), SEA_DAY = new THREE.Color('#8fbcc6'), SEA_NIGHT = new THREE.Color('#3f7c93'), NIGHT = new THREE.Color('#14262b'), DAY = new THREE.Color('#2b2119'); let needs = true, stats = null;
  if (/[?&]fps\b/.test(location.search)) { const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99;font:600 12px Golos Text,sans-serif;background:#17343b;color:#f3f5ef;padding:4px 8px;border-radius:6px'; document.body.appendChild(el); let n = 0, t0 = performance.now(); stats = now => { n++; if (now - t0 > 1000) { el.textContent = `${Math.round(n * 1000 / (now - t0))} к/с · ${renderer.info.render.calls} вызовов`; n = 0; t0 = now; } }; }
  function show(on) { gl.style.display = vign.style.display = on ? 'block' : 'none'; cv2.style.position = on ? 'relative' : ''; cv2.style.zIndex = on ? '1' : ''; }
  return { api, show };
}
