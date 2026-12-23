// Название союза на карте, как у стран в HOI4: буквы идут по дуге через всю землю союза, размер и наклон — по её форме.
// Здесь только расчёт места; рисует render.js. Всё в координатах карты, поэтому при приближении название не прыгает.
const BlocName = (() => {
  const G = 12, NX = 260, NY = 156, MAX = 135; // клетка сетки, её размер и предел высоты шрифта
  // расстояние от каждой клетки до ближайшей «стены» (в клетках), два прохода
  function far(wall, w, h) {
    const D = new Float32Array(w * h); for (let i = 0; i < D.length; i++) D[i] = wall[i] ? 0 : 1e4;
    const go = (i, x, y, sx, sy) => { let v = D[i]; const a = x - sx >= 0 && x - sx < w, b = y - sy >= 0 && y - sy < h; if (a) v = Math.min(v, D[i - sx] + 1); if (b) v = Math.min(v, D[i - sy * w] + 1); if (a && b) v = Math.min(v, D[i - sx - sy * w] + 1.414); if (b && x + sx >= 0 && x + sx < w) v = Math.min(v, D[i + sx - sy * w] + 1.414); D[i] = v; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) go(y * w + x, x, y, 1, 1);
    for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) go(y * w + x, x, y, -1, -1);
    return D;
  }
  // середины букв вдоль строки, в долях размера шрифта; sp — разрядка
  function line(wd, sp) { let p = 0; const at = wd.map((w, i) => { const c = p + w / 2; p += w + (i < wd.length - 1 ? sp : 0); return c; }); return { at: at.map(v => v - p / 2), len: p }; }
  // место буквы, стоящей в t от середины дуги: n = { x, y, a — наклон, b — на сколько дуга поворачивает, s — размер, sp }
  function spot(n, t, len) { const L = len * n.s, u = t * n.s, k = n.b / L, h = u * k, r = Math.abs(n.b) < .01 ? [u, u * h / 2] : [Math.sin(h) / k, (1 - Math.cos(h)) / k], c = Math.cos(n.a), s = Math.sin(n.a), my = Math.abs(n.b) < .01 ? 0 : (1 - Math.cos(n.b / 2)) / k / 2, y = r[1] - my; return [n.x + r[0] * c - y * s, n.y + r[0] * s + y * c, n.a + h]; }
  // own(i, j) — своя ли клетка; box — границы земли [x0, y0, x1, y1]; wd — ширины букв (0.3 у пробела); no — подписи, которые нельзя закрывать: [x0, y0, x1, y1, вес]
  function fit(own, box, wd, blank, no) {
    const i0 = Math.max(0, Math.floor(box[0] / G) - 1), j0 = Math.max(0, Math.floor(box[1] / G) - 1), w = Math.min(NX, Math.ceil(box[2] / G) + 2) - i0, h = Math.min(NY, Math.ceil(box[3] / G) + 2) - j0;
    const out = new Uint8Array(w * h), lab = new Uint8Array(w * h), city = new Uint8Array(w * h); let cx = 0, cy = 0, n = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x && y && x < w - 1 && y < h - 1 && own(x + i0, y + j0)) { cx += x; cy += y; n++; } else out[y * w + x] = 1;
    if (!n) return null; cx = (cx / n + i0) * G; cy = (cy / n + j0) * G;
    for (const r of no) for (let y = Math.max(0, Math.round(r[1] / G) - j0); y <= Math.min(h - 1, Math.round(r[3] / G) - j0); y++) for (let x = Math.max(0, Math.round(r[0] / G) - i0); x <= Math.min(w - 1, Math.round(r[2] / G) - i0); x++) (r[4] ? lab : city)[y * w + x] = 1;
    const D = far(out, w, h), O = far(lab, w, h), C = far(city, w, h), cell = (x, y) => { const i = Math.round(x / G) - i0, j = Math.round(y / G) - j0; return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; };
    const diag = Math.sqrt(n) * G, SP = [.12, .3, .55, .85, 1.2].map(sp => ({ sp, ...line(wd, sp) }));
    const rad = wd.map(v => Math.hypot(v / 2, .38) + .05); // круг, в который буква влезает при любом наклоне
    let best = null;
    const rate = (q, l) => { // 0, если буквы не помещаются на своей земле
      let hit = 0; for (let i = 0; i < wd.length; i++) { if (blank[i]) continue; const p = spot(q, l.at[i], l.len), c = cell(p[0], p[1]); if (c < 0 || D[c] * G < q.s * rad[i]) return 0; const r = q.s * rad[i] * .92; if (O[c] * G < r) hit += 1; else if (C[c] * G < r) hit += .25; }
      return top(q, l) * Math.pow(.5, hit);
    };
    // длинная и крупная строка лучше; крутой наклон, сильный изгиб и уход от середины — хуже
    const top = (q, l) => q.s * Math.pow(l.len, .72) * (1 - .22 * Math.pow(Math.abs(q.a) / 1.57, 2)) * (1 - .12 * Math.abs(q.b)) * (1 - .25 * Math.min(1, Math.hypot(q.x - cx, q.y - cy) / diag));
    const grow = (q, l) => { // самый крупный размер, который здесь лучше уже найденного
      if (Math.abs(q.a) + Math.abs(q.b) / 2 > 1.5) return; if (best) { q.s = 1; q.s = Math.max(6, best.e / top(q, l) * 1.001); } else q.s = 6;
      for (; q.s <= MAX; q.s *= 1.07) { const e = rate(q, l); if (!e) return; if (!best || e > best.e) best = { ...q, e, l }; }
    };
    const st = Math.max(2, Math.round(Math.sqrt(n) / 13)), pts = []; for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (D[y * w + x] > 1) pts.push([(x + i0) * G, (y + j0) * G]);
    pts.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
    for (const [x, y] of pts) for (let a = -6; a <= 6; a++) for (const b of [0, .5, -.5, 1, -1]) for (const l of SP) grow({ x, y, a: a * .21, b, s: 0, sp: l.sp }, l);
    for (let r = 1; best && r > .1; r *= .6) for (const [k, d] of [['x', st * G], ['y', st * G], ['a', .12], ['b', .25], ['sp', .15]]) for (const v of [-1, 1, -.5, .5]) { const q = { x: best.x, y: best.y, a: best.a, b: best.b, sp: best.sp, s: 0 }; q[k] += d * v * r; if (q.sp < .12) continue; grow(q, k === 'sp' ? line(wd, q.sp) : best.l); }
    return best && { x: best.x, y: best.y, a: best.a, b: best.b, s: best.s, sp: best.sp };
  }
  return { G, NX, NY, line, spot, fit };
})();
if (typeof module !== 'undefined') module.exports = BlocName;
