// Карта: сырмақ. Области — крашеный войлок, границы между ними прошиты белым шнуром.
const View = (() => {
  let cv, cx, W = 0, H = 0, dpr = 1, map, S = null, me = null, dirty = true, soft = false, lastD = 0, fight = false, hatch = {}, felt = null;
  const P = { d: {}, land: [], sea: null, lake: [], river: [], all: null, arcs: [], arcD: [], city: [] };
  const cam = { x: 1480, y: 900, k: .4 }, st = { mode: 'pol', hover: null, sel: null, units: new Set(), place: null, box: null, pick: null, split: null, calm: matchMedia('(prefers-reduced-motion:reduce)').matches };
  let own = { big: null, war: null, thin: null, lab: [], vis: {} };
  let G = null; // 3D-слой (view3d.js): если он подключён, карту рисует он, а здесь остаются подписи, фишки и стрелки
  const IVORY = '#f7f6f1', INK = '#1b2629', WAR = '#b3202e';
  const ICON = {
    inf: new Path2D('M4 15a8 8 0 0 1 16 0v1H4zM2.5 17.2h19v2.3h-19z'), arm: new Path2D('M2 14h20l-2.6 5H4.6zM6.5 8.6h8.4V13H6.5zM15 9.6h7.4v1.7H15z'),
    art: new Path2D('M3 16.5a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0M8.8 11.6L20.2 4l1.9 2.9L11 14.4zM11.5 18h9v2.2h-9z'), air: new Path2D('M2 6.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M15.2 6.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M2 17.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M15.2 17.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M8 9.5l2-1.5h4l2 1.5v5L14 16h-4l-2-1.5z')
  };
  const kzCity = n => KZ.cities[n] || n; // подписи на карте — по-казахски, см. kz.js
  const ring = (p, r) => { r.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); };
  function init(canvas, m) {
    cv = canvas; cx = cv.getContext('2d'); map = m; const arcs = m.filter(r => r.k === 'arc').map(r => r.p); P.all = new Path2D();
    for (const r of m) {
      if (r.k === 'sea') { P.sea = new Path2D(); r.r.forEach(q => { ring(P.sea, q); P.sea.closePath(); }); }
      if (r.k === 'land') { const p = new Path2D(); r.r.forEach(q => { ring(p, q); p.closePath(); }); P.land.push(p); }
      if (r.k === 'lake') { const p = new Path2D(); r.r.forEach(q => { ring(p, q); p.closePath(); }); P.lake.push(p); }
      if (r.k === 'river') { const p = new Path2D(); r.r.forEach(q => ring(p, q)); P.river.push(p); }
      if (r.k === 'city') P.city.push(r);
      if (r.k === 'd') {
        const p = new Path2D(); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
        for (const g of r.a) { const pts = []; for (const a of g) { const A = a < 0 ? arcs[~a].slice().reverse() : arcs[a]; pts.push(...(pts.length ? A.slice(1) : A)); const i = a < 0 ? ~a : a; (P.arcD[i] = P.arcD[i] || []).push(r.id); } ring(p, pts); p.closePath(); for (const q of pts) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } }
        P.d[r.id] = { p, c: r.c, ar: r.ar, b: [x0, y0, x1, y1] }; P.all.addPath(p);
      }
    }
    P.pts = arcs; P.arcs = arcs.map(a => { const p = new Path2D(); ring(p, a); return p; });
    makeFelt(); new ResizeObserver(size).observe(cv.parentElement); size(); land(0, 0); // сетка для названий союзов: сразу, чтобы карта потом не дёргалась
  }
  function makeFelt() { // волокна войлока
    const c = document.createElement('canvas'); c.width = c.height = 220; const x = c.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) { const a = r() * 6.3, l = 3 + r() * 9, px = r() * 220, py = r() * 220; x.strokeStyle = r() < .5 ? `rgba(255,255,255,${.05 + r() * .13})` : `rgba(15,20,25,${.03 + r() * .09})`; x.lineWidth = .5 + r() * .9; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l, py + Math.sin(a) * l, px + Math.cos(a + .8) * l * 1.6, py + Math.sin(a + .8) * l * 1.6); x.stroke(); }
    felt = cx.createPattern(c, 'repeat');
  }
  function size() { const r = cv.parentElement.getBoundingClientRect(); if (!r.width) return; const f = !W; dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; if (f) fit(); if (L) L.ok = L0.ok = false; stamps.clear(); glyphs.clear(); own.at = null; if (G) G.resize(W, H, dpr); dirty = true; }
  let pad = { l: 0, r: 0, t: 0, b: 0 };
  function whole() { const w = W - pad.l - pad.r, h = H - pad.t - pad.b, k = Math.max(.1, Math.min(w / 3060, h / 1760)); return { x: 1484 - (pad.l - pad.r) / 2 / k, y: 900 - (pad.t - pad.b) / 2 / k, k }; } // вид «вся страна»
  function fit(p) { if (p) pad = p; halt(); Object.assign(cam, whole()); dirty = true; }
  const toW = (x, y) => G ? G.toW(x, y) : [(x - W / 2) / cam.k + cam.x, (y - H / 2) / cam.k + cam.y], toS = (x, y, h) => G ? G.toS(x, y, h) : [(x - cam.x) * cam.k + W / 2, (y - cam.y) * cam.k + H / 2];
  // Камера двигается плавно: колесо задаёт цель (tz), стрелки и бросок карты мышью задают остаток пути (sl).
  let tz = null, sl = null; const lim = k => Math.max(.12, Math.min(6, k));
  function zoomTo(k, x, y) { const a = toW(x, y); cam.k = k; const b = toW(x, y); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; clampCam(); dirty = true; }
  function zoom(f, x, y, now) { fl = sl = null; const k = lim((tz ? tz.k : cam.k) * f); if (now || st.calm) { tz = null; zoomTo(k, x, y); } else { tz = { k, x, y }; dirty = true; } }
  function pan(dx, dy) { fl = tz = sl = null; move(dx, dy); }
  function move(dx, dy) { cam.x -= dx / cam.k; cam.y -= dy / cam.k / (G ? G.fore() : 1); clampCam(); dirty = true; } // в 3D земля под наклоном: по вертикали карта сжата
  function slide(dx, dy) { if (st.calm) return pan(dx, dy); fl = tz = null; sl = { x: (sl ? sl.x : 0) + dx, y: (sl ? sl.y : 0) + dy }; dirty = true; }
  const halt = () => { fl = tz = sl = null; };
  function step(now, dt) { // один шаг камеры; true, пока она в пути
    if (fl) { const t = Math.min(1, (now - fl.t) / fl.ms), e = (fl.ease || EASE.out)(t); cam.k = fl.a.k * Math.pow(fl.b.k / fl.a.k, e); const m = fl.ease && Math.abs(fl.b.k / fl.a.k - 1) > .15 ? (1 / cam.k - 1 / fl.a.k) / (1 / fl.b.k - 1 / fl.a.k) : e; /* наезд идёт прямо в цель, без дуги */ for (const k of ['x', 'y']) cam[k] = fl.a[k] + (fl.b[k] - fl.a[k]) * m; if (t >= 1) fl = null; return true; }
    if (tz) { const r = tz.k / cam.k, e = 1 - Math.exp(-dt / 65); if (Math.abs(r - 1) < .002) { zoomTo(tz.k, tz.x, tz.y); tz = null; } else zoomTo(cam.k * Math.pow(r, e), tz.x, tz.y); return true; }
    if (sl) { const e = 1 - Math.exp(-dt / 110), x = sl.x * e, y = sl.y * e; move(x, y); sl.x -= x; sl.y -= y; if (Math.hypot(sl.x, sl.y) < .5) sl = null; return true; }
    return false;
  }
  function clampCam() { cam.x = Math.max(-50, Math.min(3050, cam.x)); cam.y = Math.max(0, Math.min(1800, cam.y)); }
  function frame(list, kmax) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const d of list) { const b = P.d[d].b; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } const w = Math.max(200, W - pad.l - pad.r), h = Math.max(200, H - pad.t - pad.b); const k = Math.min(kmax || 1.6, Math.min(w / (x1 - x0 + 160), h / (y1 - y0 + 160))); return { x: (x0 + x1) / 2 - (pad.l - pad.r) / 2 / k, y: (y0 + y1) / 2 - (pad.t - pad.b) / 2 / k, k }; } // вид, в котором районы list помещаются на свободном месте
  function focusOn(list, kmax, ms) { const f = frame(list, kmax); fly(f.x, f.y, f.k, ms); }
  let fl = null; function fly(x, y, k, ms = 560) { halt(); if (st.calm) { cam.x = x; cam.y = y; cam.k = k; dirty = true; return; } fl = { a: { ...cam }, b: { x, y, k }, t: performance.now(), ms }; dirty = true; }
  const EASE = { out: t => 1 - Math.pow(1 - t, 3), whip: t => 1 - Math.pow(1 - t, 4), soft: t => t * t * (3 - 2 * t) };
  function glide(to, ms, ease) { fly(to.x, to.y, to.k, ms); if (fl) fl.ease = EASE[ease]; }
  // ---------- живая карта главного меню (live.js): одна область освещена, остальная страна темнеет ----------
  const lamp = new Map(); let lampK = 0, dawn = 0, hushK = 0, deep = .8, stage = 0; // область -> { rings, k }; k от 0 до 1 — насколько она освещена
  let ringVer = -1; const ringOf = new Map();
  function outline(o) { if (ringVer !== ver) { ringVer = ver; ringOf.clear(); } let r = ringOf.get(o); if (!r) ringOf.set(o, r = seek(o)); return r; } // контур запоминается, пока границы те же
  function seek(o) { // внешний контур области: сшиваем дуги, у которых по другую сторону чужая земля
    const L = [], key = q => q[0] + ',' + q[1], out = []; P.arcs.forEach((_, i) => { const D = P.arcD[i] || [], n = D.filter(d => o[0] === '#' ? d === o.slice(1) : S.d[d].o === o).length; if (n === 1) L.push(P.pts[i]); });
    const at = {}; L.forEach((a, i) => { for (const q of [a[0], a[a.length - 1]]) (at[key(q)] = at[key(q)] || []).push(i); }); const used = new Set();
    L.forEach((a, i) => { if (used.has(i)) return; used.add(i); const r = a.slice(); for (;;) { const e = key(r[r.length - 1]), n = (at[e] || []).find(j => !used.has(j)); if (n === undefined) break; used.add(n); const b = L[n]; r.push(...(key(b[0]) === e ? b : b.slice().reverse()).slice(1)); } out.push(r); });
    return out;
  }
  function spot(o) { // область или, с решёткой впереди, один район: '#130'
    st.spot = o; if (o && !lamp.has(o)) lamp.set(o, { rings: outline(o), k: 0 }); dirty = true; }
  let held = new Map(); // области, на которых свет горит постоянно (комната и общий жребий): ключ -> цвет обводки
  let inked = new Map(); // страница «Профиль»: какой краской залиты области, за которые играл человек
  function hold(m, a) { held = m || new Map(); inked = a || new Map(); for (const o of held.keys()) if (!lamp.has(o)) lamp.set(o, { rings: outline(o), k: 0 }); dirty = true; }
  function setDawn(on) { st.dawn = on; dirty = true; }
  function lampStep(dt) { // true, пока свет меняется
    let go = false; for (const [o, l] of lamp) { const up = o === st.spot || held.has(o), k = Math.max(0, Math.min(1, l.k + (up ? dt / (st.brisk ? 70 : 380) : -dt / (st.brisk ? 260 : 520)))); if (k !== l.k) { l.k = k; go = true; } else if (!up) lamp.delete(o); }
    const goal = st.dawn || !isNight() ? 1 : 0; if (dawn !== goal) { dawn = st.calm ? goal : goal ? Math.min(1, dawn + dt / 700) : Math.max(0, dawn - dt / 700); go = true; } // рассвет и сумерки: меню ночное, партия дневная
    // жребий: страна темна и между вспышками (hush); deep — насколько темнеет всё вокруг освещённого; stage — тёмный стол под страной
    const to = (v, g, ms) => { if (v === g) return v; go = true; return st.calm ? g : v < g ? Math.min(g, v + dt / ms) : Math.max(g, v - dt / ms); };
    hushK = to(hushK, st.hush ? 1 : 0, 420); deep = to(deep, st.deep || .8, 900); stage = to(stage, st.stage ? 1 : 0, 700); if (st.win && performance.now() - st.win < 1000) go = true;
    lampK = hushK; for (const l of lamp.values()) lampK = Math.max(lampK, l.k); return go;
  }
  const shade = o => lampK ? 1 - 1.1 * deep * Math.max(0, lampK - (lamp.has(o) ? lamp.get(o).k : 0)) : 1; // яркость подписей области o
  function lampDraw() {
    if (!lampK) return; const e = k => k * k * (3 - 2 * k), A = deep * e(lampK), all = new Path2D(); all.rect(0, 0, W, H); const ps = [];
    for (const [o, l] of lamp) { const p = new Path2D(); for (const r of l.rings) { r.forEach((q, i) => { const [x, y] = toS(q[0], q[1]); i ? p.lineTo(x, y) : p.moveTo(x, y); }); p.closePath(); } all.addPath(p); ps.push([p, l.k, o]); }
    cx.fillStyle = `rgba(6,16,20,${A})`; cx.fill(all, 'evenodd');
    for (const [p, k, o] of ps) { const a = A - deep * e(k); if (a > .004) { cx.fillStyle = `rgba(6,16,20,${a})`; cx.fill(p, 'evenodd'); } if (inked.has(o)) { cx.fillStyle = `rgba(${inked.get(o)},${.86 * e(k)})`; cx.fill(p, 'evenodd'); } cx.strokeStyle = `rgba(${held.get(o) || '230,177,74'},${.9 * e(k)})`; cx.lineWidth = st.hush && o[0] === '#' ? 4.5 : 2.5; cx.stroke(p);
      const w = st.win ? (performance.now() - st.win) / 1000 : 1; if (w < 1 && o === st.spot && k > .3) { cx.strokeStyle = `rgba(255,217,138,${.7 * (1 - w) * (1 - w)})`; cx.lineWidth = 4 + w * 46; cx.lineJoin = 'round'; cx.stroke(p); } } // выпавшая область вспыхивает
  }
  // имена игроков на карте: табличка под названием области, над ней готовая фраза
  function tags(now) {
    if (!st.tags) return; const u = parseFloat(getComputedStyle(document.documentElement).fontSize), f = Math.max(11, u * .84); cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (const t of st.tags) {
      const L = own.lab.find(l => l.o === t.o); if (!L) continue; const [x, y0] = t.d ? toS(...P.d[t.d].c) : toS(L.x, L.y), s = labS(L), a = st.calm ? 1 : Math.min(1, (now - t.at) / 260), y = y0 + (t.d ? 0 : L.t.length / 2 * s * 1.12 + f * .95); if (a < 1) live = true;
      const pill = (text, y, fill, ink, k) => { cx.font = `700 ${f}px "Golos Text", sans-serif`; const w = cx.measureText(text).width + f * 1.1, h = f * 1.55; cx.save(); cx.translate(x, y); cx.scale(k, k); cx.fillStyle = 'rgba(6,16,20,.45)'; cx.beginPath(); cx.roundRect(-w / 2 + 1, -h / 2 + 2, w, h, f * .42); cx.fill(); cx.fillStyle = fill; cx.beginPath(); cx.roundRect(-w / 2, -h / 2, w, h, f * .42); cx.fill(); cx.fillStyle = ink; cx.fillText(text, 0, f * .06); cx.restore(); };
      const pop = 1 + .25 * Math.sin(a * Math.PI); cx.globalAlpha = a; pill((t.ok ? '✓ ' : '') + t.n, y, t.you ? '#e6b14a' : t.col || '#f4f3ea', t.you || !t.col ? '#14282d' : '#fff', pop); cx.globalAlpha = 1;
      if (t.say) { const q = st.calm ? 1 : Math.min(1, (now - t.sayAt) / 200); if (q < 1) live = true; pill(t.say, y0 - L.t.length / 2 * s * 1.12 - f * 1.1, '#17343b', '#ffd98a', .6 + .4 * q); }
    }
  }
  // куда встать камере, чтобы область заняла свободное место экрана
  function closeUp(o) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const d in S.d) if (S.d[d].o === o) { const b = P.d[d].b; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } const w = W - pad.l - pad.r, h = H - pad.t - pad.b, k = Math.min(1.5, w / (x1 - x0) * .92, h / (y1 - y0) * .92); return { x: (x0 + x1) / 2 - (pad.l - pad.r) / 2 / k, y: (y0 + y1) / 2 - (pad.t - pad.b) / 2 / k, k }; }
  function nudge(dx, dy) { const c = fl ? fl.b : cam; fly(c.x - dx / c.k, c.y - dy / c.k, c.k, 320); } // подвинуть вид, когда сбоку открылось окно
  // показать районы, если их закрывает окно или они за краем экрана; масштаб не меняется
  function reveal(list) { if (!list.length) return; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const c = fl ? fl.b : cam, X = v => (v - c.x) * c.k + W / 2, Y = v => (v - c.y) * c.k + H / 2; for (const d of list) { const [x, y] = P.d[d].c; x0 = Math.min(x0, X(x)); x1 = Math.max(x1, X(x)); y0 = Math.min(y0, Y(y)); y1 = Math.max(y1, Y(y)); }
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, g = 60, cl = (v, a, b) => a > b ? (a + b) / 2 : Math.max(a, Math.min(b, v)), nx = cl(x, pad.l + g, W - pad.r - g), ny = cl(y, pad.t + g, H - pad.b - g); if (Math.hypot(nx - x, ny - y) > 2) nudge(nx - x, ny - y); }
  function hit(x, y) { return atW(...toW(x, y)); }
  function atW(wx, wy) { if (!map) return null; const w = [wx, wy]; cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0); let r = null, ar = 1e12; for (const d in P.d) { const q = P.d[d], b = q.b; if (w[0] < b[0] || w[0] > b[2] || w[1] < b[1] || w[1] > b[3]) continue; if (q.ar < ar && cx.isPointInPath(q.p, w[0], w[1], 'evenodd')) { r = d; ar = q.ar; } } cx.restore(); return r; }

  const col = o => DATA.regions[o] ? DATA.regions[o].col : '#999';
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
  function hatchOf(c) { if (hatch[c]) return hatch[c]; const q = document.createElement('canvas'); q.width = q.height = 10; const x = q.getContext('2d'); x.strokeStyle = c; x.lineWidth = 3.4; for (const o of [-10, 0, 10]) { x.beginPath(); x.moveTo(o - 2, 12); x.lineTo(o + 12, -2); x.stroke(); } return hatch[c] = cx.createPattern(q, 'repeat'); }
  // ---------- союзы в слое «Отношения» ----------
  const BLOC = ['#3f62b0', '#d98a1f', '#7a4f9e', '#b8487f', '#8a6a2f', '#5fa8d0', '#c9b02c', '#56707f', '#e08a8a', '#8f9a3a'];
  const blocNo = b => S.bloc[b].c ?? +b.slice(1), blocCol = b => S && S.bloc && S.bloc[b] ? BLOC[(blocNo(b) || 0) % BLOC.length] : '#999';
  const dip = () => st.mode === 'dip' && me && S.bloc && S.r[me], side = o => S.r[o] && S.r[o].bloc ? 'b' + S.r[o].bloc : o;
  function blocs() { // внешние границы союзов, тонкие границы внутри и куски земли, на каждом из которых стоит название
    own.out = new Path2D(); own.in = new Path2D(); own.rest = new Path2D(); own.name = []; own.at = null; if (!S.bloc) return;
    P.arcs.forEach((p, i) => { const D = P.arcD[i] || [], a = S.d[D[0]].o, b = D[1] !== undefined ? S.d[D[1]].o : null; if (a === b || b && S.war && Sim.war(S, a, b)) return; const x = side(a), y = b && side(b); if (x === y) own.in.addPath(p); else if (x !== a || y && y !== b) own.out.addPath(p); else own.rest.addPath(p); });
    for (const id in S.bloc) {
      const B = S.bloc[id], left = new Set(Object.keys(S.d).filter(d => B.m.includes(S.d[d].o))), parts = [];
      while (left.size) { const q = [left.values().next().value], l = []; left.delete(q[0]); while (q.length) { const d = q.pop(); l.push(d); for (const n of Sim.M.nb[d]) if (left.delete(n)) q.push(n); } parts.push({ l, a: l.reduce((s, d) => s + P.d[d].ar, 0) }); }
      // союз разорван: название стоит на каждом большом куске, а самый большой подписан всегда
      parts.sort((a, b) => b.a - a.a); const all = parts.reduce((s, p) => s + p.a, 0), max = parts[0] && parts[0].a;
      for (const p of parts) if (p.a === max || p.a >= all * .15) own.name.push({ id, t: B.n.toUpperCase(), l: p.l.sort() });
    }
  }
  const DS = .78, labS = (L, k = cam.k, D = dip()) => Math.max(9.5, Math.min(34, L.s * k * 1.15)) * (D ? DS : 1), bfont = s => `800 ${s}px "Golos Text", sans-serif`; // в Unbounded нет Қ, Ө, Ұ, Ң: буквы вышли бы разными
  let grid = null; // чей район под точкой карты: сетка BlocName, считается один раз
  function land(i, j) {
    if (!grid) { const { G: GB, NX, NY } = BlocName; grid = new Array(NX * NY).fill(null); for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) grid[y * NX + x] = atW(x * GB, y * GB); } // по мировым точкам: в 3D проекция не линейная
    return grid[j * BlocName.NX + i];
  }
  const fits = new Map(), shown = new Map(), MORPH = 700; // готовые места; что сейчас на экране: при смене границ название перетекает на новое место
  function placeNames(now) { // место, размер и изгиб каждого названия; подписи областей и городов остаются открытыми
    const k = Math.max(.3, Math.min(.6, Math.min(W / 3060, H / 1760))), R = []; own.at = 1; cx.save(); // считаем для вида «вся карта»: там подписи областей крупнее всего относительно земли
    for (const L of own.lab) { const s = labS(L, k, true); cx.font = `600 ${s}px Unbounded, "Golos Text", sans-serif`; const w = (Math.max(...L.t.map(t => cx.measureText(t).width)) + 4) / k, h = ((L.t.length + (L.o === me ? 0 : 1)) * s * 1.12) / k, y = L.y + (L.o === me ? 0 : s * .56 / k); R.push([L.x - w / 2, y - h / 2, L.x + w / 2, y + h / 2, 1]); }
    for (const c of P.city) if (c.t === 1) R.push([c.p[0] - 6 / k, c.p[1] - 7 / k, c.p[0] + (12 + kzCity(c.n).length * 7.4) / k, c.p[1] + 7 / k, 0]);
    cx.font = bfont(100); if (fits.size > 60) fits.clear(); const seen = new Set();
    for (const g of own.name) {
      const mine = new Set(g.l), b = [1e9, 1e9, -1e9, -1e9]; for (const d of g.l) { const q = P.d[d].b; b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[2]); b[3] = Math.max(b[3], q[3]); }
      const near = R.filter(r => r[2] > b[0] && r[0] < b[2] && r[3] > b[1] && r[1] < b[3]), key = g.t + g.l + near.map(r => r.map(Math.round)); g.ch = [...g.t]; g.w = g.ch.map(c => c === ' ' ? .3 : cx.measureText(c).width / 100);
      if (!fits.has(key)) fits.set(key, BlocName.fit((i, j) => mine.has(land(i, j)), b, g.w, g.ch.map(c => c === ' '), near));
      g.to = fits.get(key); if (!g.to) continue;
      let n = 0; while (seen.has(g.id + '/' + n)) n++; g.key = g.id + '/' + n; seen.add(g.key); const o = shown.get(g.key); // куски идут от большего к меньшему
      g.from = o && o.t === g.t && !st.calm && Math.abs(o.at.a - g.to.a) < 1.6 ? { ...o.at } : null; g.t0 = now;
    }
    for (const q of shown.keys()) if (!seen.has(q)) shown.delete(q);
    cx.restore();
  }
  const glyphs = new Map(); // буквы с обводкой готовыми картинками: повернуть и поставить их дешевле, чем обводить каждый кадр
  function glyph(c, s) {
    const key = c + s; let g = glyphs.get(key); if (g) return g; if (glyphs.size > 400) glyphs.clear();
    const e = document.createElement('canvas'), n = Math.ceil(s * 1.9 * dpr); e.width = e.height = n; const x = e.getContext('2d'); x.scale(dpr, dpr); x.font = bfont(s); x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; const m = n / dpr / 2, y = m + s * .36;
    x.lineWidth = Math.max(2.4, s * .17); x.strokeStyle = 'rgba(20,28,30,.8)'; x.strokeText(c, m, y); x.fillStyle = '#ffe9b0'; x.fillText(c, m, y); g = { e, m }; glyphs.set(key, g); return g;
  }
  function names(now, alpha, still) {
    if (own.at === null) placeNames(now);
    for (const g of own.name) {
      if (!g.to) continue; let n = g.to;
      if (g.from) { const t = Math.min(1, (now - g.t0) / MORPH), e = t * t * (3 - 2 * t); if (t < 1) { live = true; n = {}; for (const f in g.to) n[f] = g.from[f] + (g.to[f] - g.from[f]) * e; } else g.from = null; }
      shown.set(g.key, { t: g.t, at: n }); const s = n.s * cam.k, L = BlocName.line(g.w, n.sp); if (still && !g.from || !g.px || s / g.px > 1.6 || s / g.px < .6) g.px = Math.max(4, Math.round(s)); const f = s / g.px;
      cx.globalAlpha = alpha;
      for (let i = 0; i < g.ch.length; i++) { if (g.ch[i] === ' ') continue; const [wx, wy, a] = BlocName.spot(n, L.at[i], L.len), [x, y] = toS(wx, wy); if (x < -s || y < -s || x > W + s || y > H + s) continue; const q = glyph(g.ch[i], g.px); cx.save(); cx.translate(x, y); cx.rotate(a); cx.scale(f, f); cx.drawImage(q.e, -q.m, -q.m, q.m * 2, q.m * 2); cx.restore(); }
    }
  }
  // метки союзников: булавка с подписью; видны только своим (Sim.marksFor)
  const MARK = { help: ['Помогите здесь', '#b3202e', new Path2D('M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM12 8v5M12 16v.100')], go: ['Наступаем сюда', '#d98a1f', new Path2D('M4 12h15M13 6l6 6-6 6')] };
  function marks(now, halo) {
    const n = {}; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (const m of Sim.marksFor(S, me)) {
      const [t, c, ic] = MARK[m.t], i = n[m.d] = (n[m.d] || 0) + 1, [x0, y] = toS(...P.d[m.d].c), x = x0 + (i - 1) * 34, Y = y - 52; if (x < -90 || y < -20 || x > W + 90 || y > H + 90) continue;
      if (!st.calm && i === 1) { fight = true; const a = now / 1600 % 1; cx.beginPath(); cx.arc(x0, y, 5 + a * 26, 0, 7); cx.strokeStyle = c; cx.globalAlpha = 1 - a; cx.lineWidth = 3; cx.stroke(); cx.globalAlpha = 1; }
      cx.beginPath(); cx.moveTo(x0, y); cx.lineTo(x - 7, Y + 11); cx.lineTo(x + 7, Y + 11); cx.closePath(); cx.fillStyle = c; cx.fill(); cx.beginPath(); cx.arc(x, Y, 14, 0, 7); cx.fill(); cx.strokeStyle = IVORY; cx.lineWidth = 2; cx.stroke();
      cx.save(); cx.translate(x - 9, Y - 9); cx.scale(.75, .75); cx.lineWidth = 2.6; cx.lineCap = cx.lineJoin = 'round'; cx.stroke(ic); cx.restore();
      if (i === 1) { halo(t, x, Y - 37, '700 13px "Golos Text", sans-serif', '#fff', 4); halo(S.r[m.r].akim || S.r[m.r].s, x, Y - 23, '500 12px "Golos Text", sans-serif', IVORY, 3); }
    }
  }
  // район, где аким — выбывший игрок
  const SEAT = new Path2D('M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-5 3-7 8-7s8 2 8 7');
  function seats(halo) {
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (const p in S.r) {
      const L = S.r[p].low; if (!L) continue; const [x, y] = toS(...P.d[L.d].c), Y = y - 30; if (x < -90 || y < -20 || x > W + 90 || y > H + 60) continue;
      cx.beginPath(); cx.moveTo(x, y); cx.lineTo(x - 6, Y + 8); cx.lineTo(x + 6, Y + 8); cx.closePath(); cx.fillStyle = DATA.regions[p].col; cx.fill(); cx.beginPath(); cx.arc(x, Y, 12, 0, 7); cx.fill(); cx.strokeStyle = IVORY; cx.lineWidth = 2; cx.stroke();
      cx.save(); cx.translate(x - 7.5, Y - 8); cx.scale(.62, .62); cx.lineWidth = 2.8; cx.lineCap = cx.lineJoin = 'round'; cx.stroke(SEAT); cx.restore();
      halo(p === me ? 'Мой район' : Sim.dakim(S, L.d), x, Y - 21, '600 12px "Golos Text", sans-serif', '#fff', 4);
    }
  }
  let ver = 0, owners = '', was = null; const flash = {};
  function rebuild() { // границы и подписи после смены владельцев
    const key = Object.values(S.d).map(d => d.o).join() + Object.keys(S.war || {}).join() + '|' + Object.values(S.bloc || {}).map(b => b.id + b.n + b.m).join(); if (key === owners) { vis(); dirty = true; return; } owners = key; ver++;
    if (S.u && was) { const l = Object.keys(S.d).filter(d => was[d] !== S.d[d].o); if (l.length < 60 && !st.calm) for (const d of l) flash[d] = performance.now(); } was = S.u ? Object.fromEntries(Object.entries(S.d).map(([d, v]) => [d, v.o])) : null;
    own.big = new Path2D(); own.war = new Path2D(); own.thin = new Path2D(); own.lab = []; const ag = {};
    P.arcs.forEach((p, i) => { const D = P.arcD[i] || []; const a = S.d[D[0]].o, b = D[1] !== undefined ? S.d[D[1]].o : null; if (b === a) own.thin.addPath(p); else if (b && S.war && Sim.war(S, a, b)) own.war.addPath(p); else own.big.addPath(p); });
    for (const d in S.d) { const o = S.d[d].o, q = P.d[d], g = ag[o] = ag[o] || { x: 0, y: 0, a: 0, l: [], x0: 1e9, x1: -1e9 }; g.x += q.c[0] * q.ar; g.y += q.c[1] * q.ar; g.a += q.ar; g.l.push(d); g.x0 = Math.min(g.x0, q.b[0]); g.x1 = Math.max(g.x1, q.b[2]); }
    for (const o in ag) { const g = ag[o]; let x = g.x / g.a, y = g.y / g.a; let best = null, bd = 1e9; for (const d of g.l) { const c = P.d[d].c, q = Math.hypot(c[0] - x, c[1] - y); if (q < bd) { bd = q; best = c; } } if (bd > 150) { x = best[0]; y = best[1]; } const t = (KZ.regions[S.r[o] && S.r[o].as || o] || (DATA.regions[o].kz || '').replace(/ облысы$/, '') || (S.r[o] ? S.r[o].s : DATA.regions[o].s)).replace(/^(Шығыс|Батыс|Солтүстік) /, '$1\n').split('\n'); const w = Math.max(...t.map(s => s.length)); own.lab.push({ o, x, y, t, s: Math.max(15, Math.min(42, Math.sqrt(g.a) * .07, (g.x1 - g.x0) / w * 1.02)) }); }
    blocs(); vis(); dirty = true;
  }
  function vis() { own.vis = {}; if (!S.u || !me) return; const R = S.r[me]; for (const o in S.r) { if (o === me || Sim.ally(S, me, o) || Sim.war(S, me, o) || (R.intel[o] || 0) > S.day || !R.alive) own.vis[o] = 1; } own.near = new Set(); for (const d in S.d) if (S.d[d].o === me) for (const n of Sim.M.nb[d]) own.near.add(n); }
  const sees = u => own.vis[u.o] || own.near.has(u.d);
  function fillOf(id) {
    const d = S.d[id]; if (st.paint && st.paint[d.o]) return st.paint[d.o]; // страница «Как играть» красит области сама
    if (st.mode === 'loy' && d.loy !== undefined) return mix('#b3202e', '#2f7d6b', Math.max(0, Math.min(1, d.loy / 90)));
    if (st.mode === 'res') { const q = Sim.D0[id]; const m = [['oil', '#3a3440'], ['metal', '#a9683f'], ['coal', '#5a5f68'], ['uran', '#7f9a35'], ['food', '#d8b54e']].map(([k, c]) => [k === 'food' ? q.food * .62 : q[k], c]).sort((a, b) => b[0] - a[0])[0]; return m[0] ? mix('#e9e7de', m[1], .25 + m[0] * .25) : '#e2dfd5'; }
    if (st.mode === 'pop') return mix('#eceae1', '#9c2f45', Math.min(1, Math.pow(d.pop / 1500, .42)));
    if (st.mode === 'dip' && me) { const o = d.o, b = S.r[o] && S.r[o].bloc; if (b) return o === me ? mix(blocCol(b), '#ffffff', .28) : blocCol(b); if (o === me) return '#2b8ea0'; if (Sim.war(S, me, o)) return '#8e1622'; if (Sim.ally(S, me, o)) return '#2f7d4f'; const r = Sim.rel(S, me, o); return r >= 0 ? mix('#d9d6ca', '#6fae84', Math.min(1, r / 60)) : mix('#d9d6ca', '#c9584a', Math.min(1, -r / 60)); }
    if (st.mode === 'bld' && st.bm && st.bm[id]) return st.bm[id].c;
    return col(d.o);
  }
  // Сама карта (суша, краски, фактура, границы) рисуется в отдельный холст с запасом по краям и дальше просто
  // сдвигается и масштабируется. Заново она рисуется, только когда поменялась или камера остановилась на новом масштабе.
  const isNight = () => !!st.stage || !!document.querySelector('#net:not([hidden])'); // во всём меню вокруг страны темно, чтобы не было белого поля
  const layer = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d', { alpha: false }), ok: false }; };
  let L = null, L0 = null, urgent = '', fills = '', lastFill = 0, fadeT = -1e9, FADE = 240, nightWas = true;
  const sigNow = () => { const SP = st.split; return [ver, st.mode, st.pick, isNight(), SP ? [...SP.pool].join() + '/' + [...SP.mine].join() + '/' + SP.other : '', st.plan ? [...st.plan.pool].join() + '/' + Object.entries(st.plan.give).join() : '', st.place ? Object.keys(st.place).join() : ''].join('|'); };
  const sigFill = () => { let s = ''; for (const id in S.d) s += fillOf(id) + (S.d[id].c === S.d[id].o ? '' : S.d[id].c); return s; };
  const edge = () => Math.round(Math.min(180, Math.min(W, H) * .24)); // запас карты за краем экрана
  function base(l, c) { // нарисовать карту в слой l для камеры c
    const m = edge(), w = Math.round((W + 2 * m) * dpr), h = Math.round((H + 2 * m) * dpr); if (l.c.width !== w || l.c.height !== h) { l.c.width = w; l.c.height = h; }
    const keep = [cx, W, H, cam.x, cam.y, cam.k]; cx = l.x; W += 2 * m; H += 2 * m; cam.x = c.x; cam.y = c.y; cam.k = c.k; ground(); [cx, W, H, cam.x, cam.y, cam.k] = keep; Object.assign(l, { ok: true, cx: c.x, cy: c.y, k: c.k, w: W + 2 * m, h: H + 2 * m });
  }
  const covers = (l, c) => { const q = c.k / l.k, dx = Math.abs(l.cx - c.x) * c.k, dy = Math.abs(l.cy - c.y) * c.k; return l.w * q / 2 - dx >= W / 2 - 1 && l.h * q / 2 - dy >= H / 2 - 1; };
  function blit(l) { const q = cam.k / l.k; let x = (l.cx - cam.x) * cam.k + W / 2 - l.w * q / 2, y = (l.cy - cam.y) * cam.k + H / 2 - l.h * q / 2; if (q === 1) { x = Math.round(x * dpr) / dpr; y = Math.round(y * dpr) / dpr; } cx.drawImage(l.c, x, y, l.w * q, l.h * q); }
  let moving = false, live = false, lastF = 0, lastK = 0, stillT = 0, hov = {}, selId = null, selT = 0;
  function draw(now) {
    const dt = Math.min(60, now - lastF || 16); lastF = now; if (!S || !W) return;
    const go = [step(now, dt), lampStep(dt)].some(Boolean), fading = now - fadeT < FADE + 40;
    if (!dirty && !go && !soft && !live && !fading && !(fight && !st.calm && now - lastD > 32) && !(st.split && !st.calm && now - lastD > 32) && !(G && G.busy(now))) return;
    const hard = dirty; dirty = soft = fight = live = false; const gap = Math.min(120, now - lastD); lastD = now;
    if (G) { G.render(now, dt); cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, W, H); moving = go || hard; over(now, dt, gap); return; }
    if (!L) { L = layer(); L0 = layer(); }
    if (hard || !L.ok) { const u = sigNow(); if (u !== urgent) { urgent = u; const n = isNight(); FADE = n === nightWas ? 240 : 560; nightWas = n; if (L.ok && !st.calm) { [L, L0] = [L0, L]; fadeT = now; } L.ok = false; } }
    if (L.ok && now - lastFill > (st.mode === 'pol' ? 200 : 500)) { lastFill = now; if (sigFill() !== fills) L.ok = false; }
    if (cam.k !== lastK) { lastK = cam.k; stillT = now; }
    const q = cam.k / L.k, rest = now - stillT > 90; // пока масштаб меняется, хватает растянутой картинки
    if (!L.ok || !covers(L, cam) || q > 1.7 || q < .6 || rest && q !== 1) {
      let to = cam; if (tz && tz.k < cam.k) { const a = toW(tz.x, tz.y), c = { k: tz.k, x: a[0] - (tz.x - W / 2) / tz.k, y: a[1] - (tz.y - H / 2) / tz.k }, m = 2 * edge(); if (cam.k / c.k < 1.7 && covers({ w: W + m, h: H + m, k: c.k, cx: c.x, cy: c.y }, cam)) to = c; } // при отдалении рисуем сразу конечный вид
      if (!L.ok) { fills = sigFill(); lastFill = now; } base(L, to);
    }
    if (cam.k !== L.k) live = true;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.imageSmoothingQuality = 'medium';
    const a = Math.min(1, (now - fadeT) / FADE); if (a < 1 && L0.ok) { live = true; /* последний кадр перехода нужен, даже если этот затянулся */ cx.fillStyle = isNight() ? '#17343b' : '#dcdfd8'; cx.fillRect(0, 0, W, H); blit(L0); cx.globalAlpha = a; blit(L); cx.globalAlpha = 1; } else blit(L);
    over(now, dt, gap);
  }
  const stamps = new Map(); // подписи с обводкой дорогие: пока масштаб не меняется, берём готовую картинку
  function stamp(t, x, y, f, c, w = 3, free) { // free: без подгонки к пикселям, чтобы подпись в движении не дрожала
    const left = cx.textAlign === 'left', key = t + f + c + w + left; let s = stamps.get(key);
    if (!s) { if (stamps.size > 500) stamps.clear(); cx.font = f; const hh = parseFloat(f.split(' ')[1]) * .9 + w, ww = cx.measureText(t).width + 2 * w + 4, e = document.createElement('canvas'); e.width = Math.ceil(ww * dpr); e.height = Math.ceil(hh * 2 * dpr); const g = e.getContext('2d'); g.scale(dpr, dpr); g.lineJoin = g.lineCap = 'round'; g.font = f; g.textBaseline = 'middle'; g.textAlign = cx.textAlign; const X = left ? w + 1 : ww / 2; g.lineWidth = w; g.strokeStyle = 'rgba(20,28,30,.72)'; g.strokeText(t, X, hh); g.fillStyle = c || IVORY; g.fillText(t, X, hh); s = { e, X, Y: hh }; stamps.set(key, s); }
    if (free) cx.drawImage(s.e, x - s.X, y - s.Y, s.e.width / dpr, s.e.height / dpr); else cx.drawImage(s.e, Math.round((x - s.X) * dpr) / dpr, Math.round((y - s.Y) * dpr) / dpr, s.e.width / dpr, s.e.height / dpr);
  }
  // Пока камера едет, размер подписи меняется каждый кадр. Обводить буквы заново дорого, поэтому берётся готовая картинка
  // ближайшего размера и чуть растягивается; когда камера встанет, подпись рисуется точно.
  const STEP = Math.log(1.12);
  function drift(t, x, y, f, c, w = 3) {
    const m = /^(\d+) ([\d.]+)px (.+)$/.exec(f), size = +m[2], near = Math.exp(Math.ceil(Math.log(size) / STEP) * STEP), q = size / near;
    cx.save(); cx.translate(x, y); cx.scale(q, q); stamp(t, 0, 0, `${m[1]} ${near.toFixed(2)}px ${m[3]}`, c, +(w / q).toFixed(1), true); cx.restore();
  }
  const T = () => cx.setTransform(dpr * cam.k, 0, 0, dpr * cam.k, dpr * (W / 2 - cam.x * cam.k), dpr * (H / 2 - cam.y * cam.k)), scr = () => cx.setTransform(dpr, 0, 0, dpr, 0, 0), px = n => n / cam.k;
  const view = () => { const [vx0, vy0] = toW(0, 0), [vx1, vy1] = toW(W, H); return b => b[2] > vx0 && b[0] < vx1 && b[3] > vy0 && b[1] < vy1; };
  function ground() {
    const k = cam.k, night = isNight(); cx.setTransform(1, 0, 0, 1, 0, 0);
    cx.fillStyle = night ? '#17343b' : '#dcdfd8'; cx.fillRect(0, 0, cx.canvas.width, cx.canvas.height); T(); cx.lineJoin = cx.lineCap = 'round';
    cx.fillStyle = night ? '#245762' : '#a3c6ce'; cx.fill(P.sea); cx.strokeStyle = night ? '#32707c' : '#88b1bb'; cx.lineWidth = px(1); cx.stroke(P.sea); cx.strokeStyle = night ? 'rgba(238,243,240,.16)' : '#c2c7bf'; cx.lineWidth = px(1.2); for (const p of P.land) cx.stroke(p);
    // мягкая тень под ковром
    cx.save(); cx.translate(px(3), px(5)); cx.fillStyle = 'rgba(40,50,48,.25)'; cx.fill(P.all); cx.restore();
    const on = view(), C = {}; for (const id in P.d) { if (!on(P.d[id].b)) continue; const c = fillOf(id); (C[c] = C[c] || []).push(id); }
    for (const c in C) { cx.fillStyle = cx.strokeStyle = c; cx.lineWidth = px(.8); for (const id of C[c]) { cx.fill(P.d[id].p, 'evenodd'); cx.stroke(P.d[id].p); } }
    if (st.mode === 'pol') for (const id in S.d) { const d = S.d[id]; if (d.c === d.o || !on(P.d[id].b)) continue; cx.save(); const h = hatchOf(col(d.c)); if (h.setTransform) h.setTransform(new DOMMatrix().scale(1 / k * 1.1)); cx.globalAlpha = .62; cx.fillStyle = h; cx.fill(P.d[id].p, 'evenodd'); cx.restore(); }
    if (dip()) for (const id in S.d) { const o = S.d[id].o; if (!S.r[o].bloc || !Sim.war(S, me, o) || !on(P.d[id].b)) continue; cx.save(); const h = hatchOf(WAR); if (h.setTransform) h.setTransform(new DOMMatrix().scale(1 / k * 1.1)); cx.fillStyle = h; cx.fill(P.d[id].p, 'evenodd'); cx.restore(); } // враг из союза: цвет союза и красная штриховка
    if (felt.setTransform) felt.setTransform(new DOMMatrix().scale(1 / Math.max(.5, Math.min(1.4, k)) * .9)); cx.fillStyle = felt; cx.globalAlpha = .85; cx.fill(P.all); cx.globalAlpha = 1;
    if (k > .55) terrain(px, on);
    cx.strokeStyle = '#7fb3c2'; cx.lineWidth = Math.max(px(1.3), 2.2); for (const p of P.river) cx.stroke(p); cx.fillStyle = '#a3c6ce'; cx.strokeStyle = 'rgba(30,70,80,.35)'; cx.lineWidth = px(1); for (const p of P.lake) { cx.fill(p); cx.stroke(p); }
    cx.strokeStyle = `rgba(20,28,30,${k > .6 ? .34 : .2})`; cx.lineWidth = px(k > .6 ? 1 : .7); cx.stroke(own.thin);
    // выбор места под стройку
    if (st.place) { cx.fillStyle = 'rgba(247,246,241,.72)'; for (const id in P.d) if (!st.place[id] && on(P.d[id].b)) cx.fill(P.d[id].p, 'evenodd'); }
    if (st.pick) { cx.fillStyle = 'rgba(220,223,216,.5)'; for (const id in S.d) if (S.d[id].o !== st.pick && on(P.d[id].b)) cx.fill(P.d[id].p, 'evenodd'); }
    // делёж земель: всё лишнее приглушено, свободные районы светлые, выбранные — нашим цветом
    const SP = st.split;
    if (SP) {
      cx.fillStyle = 'rgba(220,223,216,.66)'; for (const id in P.d) if (!SP.pool.has(id) && on(P.d[id].b)) cx.fill(P.d[id].p, 'evenodd');
      for (const id of SP.pool) { const mine = SP.mine.has(id); cx.fillStyle = mine ? col(me) : SP.other ? col(SP.other) : IVORY; cx.globalAlpha = mine ? 1 : SP.other ? .55 : .82; cx.fill(P.d[id].p, 'evenodd'); cx.globalAlpha = 1; }
    }
    // план войны: районы врага в цвет того, кому достанутся, остальное приглушено
    const PLN = st.plan;
    if (PLN) { cx.fillStyle = 'rgba(220,223,216,.62)'; for (const id in P.d) if (!PLN.pool.has(id) && on(P.d[id].b)) cx.fill(P.d[id].p, 'evenodd'); for (const id of PLN.pool) { const w = PLN.give[id]; cx.fillStyle = w ? col(w) : IVORY; cx.globalAlpha = w ? .95 : .8; cx.fill(P.d[id].p, 'evenodd'); cx.globalAlpha = 1; } }
    // шнур: тёмная подкладка, белый стежок
    const b = Math.max(1, Math.min(2.1, k * 2.2)); cx.strokeStyle = INK; cx.lineWidth = px(4.2 * b); const D = dip(), big = D ? own.rest : own.big; if (D) { cx.stroke(own.out); cx.lineWidth = px(1.5 * b); cx.stroke(own.in); cx.lineWidth = px(4.2 * b); } cx.stroke(big); cx.strokeStyle = IVORY; cx.lineWidth = px(1.7 * b); if (D) cx.stroke(own.out); cx.setLineDash([px(6 * b), px(4 * b)]); cx.stroke(big); // вокруг союза шнур сплошной, внутри него граница тонкая
    cx.setLineDash([]); cx.strokeStyle = IVORY; cx.lineWidth = px(6.6 * b); cx.stroke(own.war); cx.strokeStyle = WAR; cx.lineWidth = px(4.4 * b); cx.stroke(own.war);
  }
  function over(now, dt, gap) { // то, что меняется каждый кадр: подсветка, подписи, города, армии
    const k = cam.k, on = view(), SP = st.split; T(); cx.lineJoin = cx.lineCap = 'round';
    if (!G) {
    if (st.hover) hov[st.hover] = hov[st.hover] || 0;
    for (const id in hov) { const up = id === st.hover, v = st.calm ? +up : Math.max(0, Math.min(1, hov[id] + (up ? 1 : -1) * gap / 130)); if (!v && !up || !P.d[id]) { delete hov[id]; continue; } if (v < 1) live = true; hov[id] = v; cx.fillStyle = `rgba(255,255,255,${.18 * v})`; cx.fill(P.d[id].p, 'evenodd'); }
    for (const id in flash) { const t = (now - flash[id]) / 1100; if (t >= 1) { delete flash[id]; continue; } live = true; cx.fillStyle = `rgba(255,244,214,${.75 * (1 - t) * (1 - t)})`; cx.fill(P.d[id].p, 'evenodd'); }
    if (st.sel !== selId) { selId = st.sel; selT = now; }
    if (st.sel && P.d[st.sel]) { const t = st.calm ? 1 : Math.min(1, (now - selT) / 320), w = (1 - t) * (1 - t) * 9; if (t < 1) live = true; if (w > .1) { cx.strokeStyle = `rgba(255,255,255,${.5 * (1 - t)})`; cx.lineWidth = px(5 + w * 2); cx.stroke(P.d[st.sel].p); } cx.strokeStyle = INK; cx.lineWidth = px(5); cx.stroke(P.d[st.sel].p); cx.strokeStyle = '#fff'; cx.lineWidth = px(2.6); cx.stroke(P.d[st.sel].p); }
    if (SP) {
      const wave = st.calm ? .5 : (Math.sin(now / 220) + 1) / 2;
      for (const id of SP.pool) { const p = P.d[id].p, mine = SP.mine.has(id); cx.setLineDash(mine ? [] : [px(7), px(5)]); cx.strokeStyle = INK; cx.lineWidth = px(mine ? 5 + wave * 2 : 2); cx.stroke(p); if (mine) { cx.strokeStyle = '#fff'; cx.lineWidth = px(2 + wave * 2); cx.stroke(p); } }
      cx.setLineDash([]);
      if (SP.hover && SP.pool.has(SP.hover)) { const p = P.d[SP.hover].p; cx.strokeStyle = INK; cx.lineWidth = px(9 + wave * 3); cx.stroke(p); cx.strokeStyle = '#f2c14e'; cx.lineWidth = px(5 + wave * 3); cx.stroke(p); }
    }
    }
    stops(); scr(); lampDraw(); const still = G ? !moving : cam.k === L.k, halo = (t, x, y, f, c, w) => still ? stamp(t, x, y, f, c, w) : drift(t, x, y, f, c, w);
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const lf = k < .9 ? 1 : Math.max(0, 1 - (k - .9) * 6);
    if (lf > 0) { if (dip()) names(now, lf, still); for (const L of own.lab) { cx.globalAlpha = lf * (st.mode === 'pol' ? 1 : .9) * shade(L.o); if (k < .17 && L.o !== st.pick && L.o !== me || st.mode === 'bld' && L.o === me) continue; const s = labS(L), [x, y] = toS(L.x, L.y); L.t.forEach((t, i) => halo(t, x, y + (i - (L.t.length - 1) / 2) * s * 1.12, `600 ${s}px Unbounded, "Golos Text", sans-serif`, IVORY, s * .2)); if (dip() && L.o !== me && S.r[L.o]) { const v = Math.round(Sim.rel(S, me, L.o)); halo((v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v), x, y + (L.t.length + 1) / 2 * s * 1.12, `700 ${Math.max(10, s * .9)}px "Golos Text", sans-serif`, v > 0 ? '#b9efc4' : v < 0 ? '#ffb3a8' : IVORY, 3); } } cx.globalAlpha = 1; }
    if (k > 1.02) { for (const id in P.d) { const q = P.d[id]; cx.globalAlpha = Math.min(1, (k - 1.02) * 6) * shade(S.d[id].o); if (!on(q.b) || (q.b[2] - q.b[0]) * k < 80) continue; const [x, y] = toS(...q.c); halo(id === 'astana' ? kzCity(Sim.D0.astana.n) : KZ.districts[id], x, y + 15, `500 ${k > 2 ? 13 : 11.5}px "Golos Text", sans-serif`, '#fff', 3); } cx.globalAlpha = 1; }
    cx.textAlign = 'left'; const marks0 = S.u && st.mode === 'bld' && st.bm ? Object.keys(P.d).filter(id => st.bm[id] && !st.bm[id].far && (P.d[id].b[2] - P.d[id].b[0]) * cam.k >= 26).map(id => { const [x, y] = toS(...P.d[id].c); return (P.d[id].b[2] - P.d[id].b[0]) * cam.k > 48 ? [x - 30, x + 30, y - 36, y + 22] : [x - 10, x + 10, y - 18, y + 9]; }) : null; const caps = new Set(S.r ? Object.values(S.r).filter(r => r.alive).map(r => r.cap) : []); for (const c of P.city) { if (c.t === 2 && k < .5 || c.t === 3 && k < 1) continue; const [x, y] = toS(...c.p); if (x < -80 || y < -20 || x > W + 80 || y > H + 20) continue; cx.globalAlpha = c.d && S.d[c.d] ? shade(S.d[c.d].o) : 1; const cap = c.t < 3 && caps.has(c.d), r = c.t === 1 ? 4.6 : c.t === 2 ? 3.6 : 2.6; let free = true; if (marks0) { if (marks0.some(m => x > m[0] - r && x < m[1] + r && y > m[2] - r && y < m[3] + r)) continue; cx.font = '600 13px "Golos Text", sans-serif'; const x2 = x + r + 5 + cx.measureText(kzCity(c.n)).width; free = !marks0.some(m => x2 > m[0] && x + r < m[1] && y + 8 > m[2] && y - 8 < m[3]); } if (!G) { cx.beginPath(); cx.arc(x, y, r + 1.4, 0, 7); cx.fillStyle = INK; cx.fill(); cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = cap ? '#fff' : '#d9d6ca'; cx.fill(); if (cap) { cx.beginPath(); cx.arc(x, y, r * .45, 0, 7); cx.fillStyle = WAR; cx.fill(); } } if (free && k > (c.t === 1 ? .34 : .62)) halo(kzCity(c.n), x + r + 5, y, `${c.t < 3 ? 600 : 500} ${c.t === 1 ? 13 : 12}px "Golos Text", sans-serif`, '#fff', 3); }
    cx.globalAlpha = 1; tags(now); if (k > 1.7 && S.d && !G) builds(on);
    if (S.u && st.mode === 'bld' && st.bm) board(on, halo);
    if (S.u && st.mode !== 'bld' && (st.arrows || st.draw || st.camp || st.pull)) fronts(now, halo);
    if (S.u && st.mode === 'bld' && !st.units.size) { stacks = []; if (G) G.stacks([], now); } else if (S.u) armies(now, on, gap); if (S.u && st.mode !== 'bld' && st.arrows && !st.camp && (!st.draw || st.draw.ghost)) going(st.arrows, d => toS(...P.d[d].c));
    if (S.u) seats(halo); if (S.u && dip()) marks(now, halo);
    if (SP) { // названия свободных районов, отметка и расходящееся кольцо на только что взятом
      cx.textAlign = 'center'; cx.textBaseline = 'middle';
      for (const id of SP.pool) {
        const [x, y] = toS(...P.d[id].c), mine = SP.mine.has(id), age = now - (SP.anim[id] || -1e9);
        if (mine && !st.calm && age < 700) { const t = age / 700; cx.beginPath(); cx.arc(x, y, 14 + t * 70, 0, 7); cx.strokeStyle = `rgba(242,193,78,${1 - t})`; cx.lineWidth = 6 * (1 - t) + 1; cx.stroke(); }
        halo((mine ? '✓ ' : '') + KZ.districts[id], x, y, `${mine ? 700 : 600} ${id === SP.hover ? 16 : 13}px "Golos Text", sans-serif`, id === SP.hover ? '#f2c14e' : '#fff', 4);
      }
    }
    if (st.plan) { cx.textAlign = 'center'; cx.textBaseline = 'middle'; for (const id of st.plan.pool) { const [x, y] = toS(...P.d[id].c), w = st.plan.give[id]; if (x < -80 || y < -20 || x > W + 80 || y > H + 20) continue; halo((w ? '✓ ' : '') + KZ.districts[id], x, y, `${w ? 700 : 600} ${id === st.hover ? 15 : 13}px "Golos Text", sans-serif`, '#fff', 4); } }
    if (st.box) { cx.strokeStyle = INK; cx.lineWidth = 1.5; cx.setLineDash([5, 4]); cx.strokeRect(st.box[0], st.box[1], st.box[2] - st.box[0], st.box[3] - st.box[1]); cx.setLineDash([]); }
  }
  function terrain(px, on) { // горы, пески, леса: редкие стежки по войлоку
    cx.lineWidth = 1.5; for (const d of DATA.districts) { const q = P.d[d.id]; if (!on(q.b)) continue; const n = Math.min(9, Math.round(q.ar / 2600) + 2), r = Math.sqrt(q.ar) * .32; let s = q.c[0] * 7 + q.c[1]; const rn = () => (s = (s * 9301 + 49297) % 233280) / 233280; if (d.ter === 's' || d.ter === 'c' || d.ter === 'r') continue;
      cx.strokeStyle = d.ter === 'm' ? 'rgba(20,28,30,.42)' : d.ter === 'f' ? 'rgba(20,50,35,.35)' : 'rgba(60,40,20,.28)'; cx.beginPath(); for (let i = 0; i < n; i++) { const a = rn() * 6.28, m = Math.sqrt(rn()) * r, x = q.c[0] + Math.cos(a) * m * 1.2, y = q.c[1] + Math.sin(a) * m * .8; if (d.ter === 'm') { cx.moveTo(x - 8, y + 5); cx.lineTo(x, y - 8); cx.lineTo(x + 8, y + 5); cx.moveTo(x, y - 8); cx.lineTo(x + 2, y + 1); } else if (d.ter === 'f') { cx.moveTo(x, y + 5); cx.lineTo(x, y - 5); cx.moveTo(x - 4, y + 1); cx.lineTo(x, y - 5); cx.lineTo(x + 4, y + 1); } else { cx.moveTo(x - 7, y); cx.quadraticCurveTo(x - 3, y - 4, x, y); cx.quadraticCurveTo(x + 3, y + 4, x + 7, y); } } cx.stroke(); }
  }
  function builds(on) { // маленькие значки зданий под названием района
    for (const id in P.d) { const q = P.d[id]; if (!on(q.b)) continue; const b = S.d[id].b, ks = Object.keys(b).filter(x => b[x]); if (!ks.length || (q.b[2] - q.b[0]) * cam.k < 130) continue; const [x, y] = toS(...q.c), w = 19; ks.forEach((t, i) => { const X = x + (i - (ks.length - 1) / 2) * w, Y = y + 34; cx.fillStyle = 'rgba(247,246,241,.92)'; cx.beginPath(); cx.roundRect(X - 8, Y - 8, 16, 16, 4); cx.fill(); cx.save(); cx.translate(X - 6.5, Y - 6.5); cx.scale(13 / 24, 13 / 24); cx.strokeStyle = INK; cx.lineWidth = 2.2; cx.stroke(BI[t]); cx.restore(); for (let j = 0; j < b[t]; j++) { cx.fillStyle = INK; cx.fillRect(X - 6 + j * 4.4, Y + 9.5, 3.2, 2.2); } }); }
  }
  // «Карта стройки»: на каждом своём районе специализация, беды и ход стройки. Состояние собирает buildmap.js
  function chip(t, x, y, r, bg, fg) { cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = bg; cx.fill(); cx.lineWidth = 1.4; cx.strokeStyle = INK; cx.stroke(); if (!BI[t]) return; const z = r * 1.35 / 24; cx.save(); cx.translate(x - 12 * z, y - 12 * z); cx.scale(z, z); cx.strokeStyle = fg; cx.lineWidth = 2.3; cx.stroke(BI[t]); cx.restore(); }
  function board(on, halo) {
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    for (const id in P.d) {
      const b = st.bm[id], q = P.d[id]; if (!b || b.far || !on(q.b)) continue; const w = (q.b[2] - q.b[0]) * cam.k, [x, y] = toS(...q.c), big = w > 92, r = big ? 11 : 8.5; if (w < 26) continue;
      if (b.ic) chip(b.ic, x, y - (big ? 8 : 0), r, '#f7f6f1', INK); else { cx.beginPath(); cx.arc(x, y - (big ? 8 : 0), r, 0, 7); cx.fillStyle = '#fff'; cx.fill(); cx.setLineDash([3, 2]); cx.lineWidth = 1.6; cx.strokeStyle = '#8d2430'; cx.stroke(); cx.setLineDash([]); cx.fillStyle = '#8d2430'; cx.font = `800 ${r * 1.3}px "Golos Text", sans-serif`; cx.fillText('?', x, y - (big ? 7.5 : -.5)); }
      if (big && cam.k <= 1.02) halo(id === 'astana' ? kzCity(Sim.D0.astana.n) : KZ.districts[id], x, y + 11, '600 11px "Golos Text", sans-serif', '#fff', 3.4);
      if (w > 48) b.bad.forEach((t, i) => chip(t, x + (i - (b.bad.length - 1) / 2) * 15, y - (big ? 28 : 18), 6.6, b.hot ? '#d1323f' : '#e07a3c', '#fff'));
      if (b.q) { const bw = Math.min(54, Math.max(30, w * .5)), by = y + (big ? 24 : 15); cx.beginPath(); cx.roundRect(x - bw / 2, by - 3.5, bw, 7, 3.5); cx.fillStyle = 'rgba(20,28,30,.8)'; cx.fill(); if (b.q.v > 0) { cx.beginPath(); cx.roundRect(x - bw / 2 + 1, by - 2.5, Math.max(5, (bw - 2) * Math.min(1, b.q.v)), 5, 2.5); cx.fillStyle = '#f2c14e'; cx.fill(); } chip(b.q.b, x - bw / 2 - 5, by, 7.5, '#f2c14e', INK); }
    }
  }
  // Стрелы наступления: st.arrows — идущие, st.draw — операция, которую рисуют сейчас, st.camp — места сбора. Обманка пунктирная. Вид стрелы показывает тактику, цвет — шанс.
  const TONE = { good: '#3f9d6b', mid: '#e0a23a', bad: '#cf4450', off: '#9aa3a5', fake: '#8a6fc0' };
  function curve(p) { const c = new Path2D(); c.moveTo(...p[0]); for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); c.lineTo(...p[p.length - 1]); return c; }
  function fat(p, tac, c, now, dim, fake) { // p — точки на экране
    if (p.length < 2) return; const w = (tac === 'wide' ? 15 : tac === 'blitz' ? 7 : 9.5) * (cam.k < .4 ? .75 : 1), e = p[p.length - 1], f = p[p.length - 2], an = Math.atan2(e[1] - f[1], e[0] - f[0]), hd = w * 2.1, s = [e[0] - hd * .8 * Math.cos(an), e[1] - hd * .8 * Math.sin(an)], body = curve([...p.slice(0, -1), s]);
    const head = (x, y, a, k) => { const h = new Path2D(); h.moveTo(x, y); h.lineTo(x - hd * k * Math.cos(a - .52), y - hd * k * Math.sin(a - .52)); h.lineTo(x - hd * k * .7 * Math.cos(a), y - hd * k * .7 * Math.sin(a)); h.lineTo(x - hd * k * Math.cos(a + .52), y - hd * k * Math.sin(a + .52)); h.closePath(); return h; };
    const heads = tac === 'pincer' ? [-1, 1].map(q => head(e[0] - w * 1.1 * q * Math.sin(an) , e[1] + w * 1.1 * q * Math.cos(an), an - q * .35, .85)) : [head(e[0], e[1], an, tac === 'wide' ? 1.25 : 1.15)];
    cx.save(); cx.globalAlpha = dim ? .45 : .95; cx.lineJoin = 'round'; cx.lineCap = tac === 'siege' ? 'butt' : 'round'; cx.strokeStyle = INK; cx.lineWidth = w + 3.4; cx.stroke(body); cx.lineWidth = 3.4; for (const h of heads) cx.stroke(h);
    cx.strokeStyle = c; cx.lineWidth = w; if (fake) { cx.strokeStyle = '#e9e2f7'; cx.stroke(body); cx.strokeStyle = c; cx.lineCap = 'butt'; cx.setLineDash([w * 1.1, w * .9]); } else if (tac === 'siege') cx.setLineDash([w * 1.5, w * .55]); cx.stroke(body); cx.setLineDash([]); cx.fillStyle = c; for (const h of heads) cx.fill(h);
    if (tac === 'deep') { cx.strokeStyle = 'rgba(20,28,30,.75)'; cx.lineWidth = w * .42; cx.stroke(body); } // полая
    if (tac === 'blitz') { cx.strokeStyle = 'rgba(255,255,255,.9)'; cx.lineWidth = w * .4; cx.setLineDash([w * 1.3, w * 2]); cx.lineDashOffset = st.calm ? 0 : -now / 22; cx.stroke(body); cx.setLineDash([]); if (!st.calm) live = true; }
    cx.restore();
  }
  function pill(t, x, y, c, f = 12) { cx.font = `700 ${f}px "Golos Text", sans-serif`; const w = cx.measureText(t).width + 11, h = f + 6; cx.beginPath(); cx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); cx.fillStyle = c; cx.fill(); cx.lineWidth = 1.4; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(t, x, y + .5); }
  // Район, где наступление задержат: красная заливка и обводка (в объёмной карте цвет района меняет view3d.js по st.stop)
  function stops() { const D = st.draw, L = new Set(); if (S.u && st.mode !== 'bld') { if (D && D.A) { for (const q of D.A) if (q.F && !q.fn && !q.F.win) L.add(q.F.bad.d); } else for (const a of st.arrows || []) if (a.stop) L.add(a.stop); } st.stop = [...L]; if (G) return; for (const d of L) { const p = P.d[d].p; cx.fillStyle = 'rgba(209,50,63,.42)'; cx.fill(p, 'evenodd'); cx.strokeStyle = '#d1323f'; cx.lineWidth = px(3); cx.stroke(p); } }
  // Строка хода у стрелы: тёмная табличка под участком, где сейчас дело. Если строки мешают друг другу, следующая опускается ниже
  function going(L, pt) {
    const box = []; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = '600 11.5px "Golos Text", sans-serif'; for (const a of L.slice().sort((x, y) => (y.id === st.arrow) - (x.id === st.arrow))) {
      if (!a.say || cam.k < .3 && a.id !== st.arrow) continue; const k = Math.max(0, Math.min(a.i, a.path.length - 1)), t = pt(a.path[k]), b = k ? pt(a.path[k - 1]) : a.base ? pt(a.base) : t, w = cx.measureText(a.say).width + 14, h = 19, done = a.st === 'done'; let x = done ? t[0] : (t[0] + b[0]) / 2, y = (done ? t[1] : (t[1] + b[1]) / 2) + 24; if (x < -40 || x > W + 40 || y < 0 || y > H) continue; x = Math.max(w / 2 + 4, Math.min(W - w / 2 - 4, x));
      for (let i = 0; i < 6 && box.some(q => Math.abs(q[0] - x) < (q[2] + w) / 2 && Math.abs(q[1] - y) < h + 2); i++) y += h + 3; box.push([x, y, w]); cx.beginPath(); cx.roundRect(x - w / 2, y - h / 2, w, h, 6); cx.fillStyle = 'rgba(20,28,30,.86)'; cx.fill(); cx.fillStyle = '#fff'; cx.fillText(a.say, x, y + .5);
    }
  }
  function fronts(now, halo) {
    const pt = d => toS(...P.d[d].c), full = new Set(S.u.map(u => u.d)), up = d => full.has(d) ? 38 : 17 /* над фишкой бригады */, D = st.draw, late = !D || D.ghost, tn = c => c >= 85 ? 'good' : c >= 65 ? 'mid' : 'bad', wave = st.calm ? .5 : (Math.sin(now / 260) + 1) / 2, spot = (d, r, c) => { const [x, y] = pt(d); cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = c; cx.fill(); cx.lineWidth = 1.8; cx.strokeStyle = INK; cx.stroke(); };
    if (st.camp) { for (const q of st.camp.pts) { if (q.n) { const [x, y] = pt(q.d); pill(`${q.on ? '✓ ' : ''}${q.n} бр.`, x, y + 17, '#3f9d6b', 13); } else spot(q.d, 5 + wave * 2, 'rgba(255,255,255,.85)'); } if (!st.calm) live = true; return; }
    for (const a of st.arrows || []) { if (a.st === 'done') continue; const all = [a.base, ...a.path].filter(d => d && P.d[d]).map(pt), k = Math.max(0, Math.min(a.i, a.path.length - 1)); if (a.id === st.arrow && !D && all.length > 1) { cx.save(); cx.lineJoin = cx.lineCap = 'round'; cx.strokeStyle = '#fff'; cx.lineWidth = 19; cx.stroke(curve(all.slice(k))); cx.restore(); } fat(all.slice(k), a.tac, TONE[a.tone], now, !!D || !!st.arrow && a.id !== st.arrow, a.fn); }
    if (st.pull) { const [x, y] = st.pull.to, a = pt(st.pull.d); cx.beginPath(); cx.moveTo(...a); cx.lineTo(x, y); cx.setLineDash([7, 6]); cx.lineCap = 'round'; cx.lineWidth = 5; cx.strokeStyle = INK; cx.stroke(); cx.lineWidth = 2.6; cx.strokeStyle = st.pull.bad ? '#ff8f86' : '#fff'; cx.stroke(); cx.setLineDash([]); cx.lineCap = 'butt'; }
    if (late) for (const a of st.arrows || []) { const [x, y] = pt(a.path[a.path.length - 1]); pill(a.fn ? `${a.n} обманка` : a.st === 'done' ? `${a.n} ✓` : a.st === 'pause' ? `${a.n} пауза` : a.st === 'wait' ? `${a.n} ждёт` : a.st === 'back' ? `${a.n} отход` : String(a.n), x, y - up(a.path[a.path.length - 1]), TONE[a.tone]); }
    if (!D) return; const L = D.A.map((q, i) => ({ q, i, on: i === D.cur })).filter(x => x.q.path.length).sort((a, b) => a.on - b.on), num = D.A.length > 1; // выбранная стрела сверху
    for (const { q, on } of L) { if (q.path.length === 1) spot(q.path[0], 9, '#f2c14e'); fat(q.path.map(pt), q.use, TONE[q.fn ? 'fake' : q.F ? tn(q.F.bad.chance) : 'off'], now, !on && num, q.fn); }
    for (const { q, i, on } of L) {
      const end = q.path[q.path.length - 1], [ex, ey] = pt(end), no = num ? `${i + 1}: ` : ''; if (q.fn) { pill(`${no}обманка`, ex, ey - up(end), TONE.fake, 12.5); continue; } if (!q.F) { if (num) pill(String(i + 1), ex, ey - up(end), TONE.off, 12.5); continue; }
      const small = q.F.steps.length > 6 && cam.k < .8;
      q.F.steps.forEach(s => { const [x, y] = pt(s.d), last = s.d === end; if (!on && !last) return; if (s.chance !== undefined) { pill(`${last ? no : ''}${s.win ? s.chance >= 85 ? '✓' : '≈' : '✕'}`, x, y - up(s.d), TONE[tn(s.chance)], small ? 11 : 12.5); if (on && !small && cam.k > .8) halo(`${Math.max(1, s.days)} дн.${s.loss >= .005 ? `, −${Math.round(s.loss * 100)}%` : ''}`, x, y + 15, '600 11.5px "Golos Text", sans-serif', '#fff', 3.4); } else if (s.off) pill(`${last ? no : ''}?`, x, y - up(s.d), TONE.off, 12); });
    }
    const a = D.A && D.A[D.cur]; if (a && a.path.length && !a.fn) { const last = a.path[a.path.length - 1]; for (const n of Sim.M.nb[last]) if (st.place && st.place[n] && !a.path.includes(n)) spot(n, 5 + wave * 2.5, 'rgba(255,255,255,.85)'); if (!st.calm) live = true; }
  }
  let BI = {}; const setIcons = o => { for (const k in o) BI[k] = new Path2D(o[k]); };
  let stacks = [];
  const at = new Map(); // где фишка нарисована сейчас: она догоняет расчётное место, а не прыгает раз в день
  function armies(now, on, gap) { const ease = 1 - Math.exp(-gap / 260); if (at.size > S.u.length * 1.5 + 20) at.clear();
    const GR = {}; stacks = [];
    for (const u of S.u) { if (!sees(u)) continue; const a = P.d[u.d].c; let tx = a[0], ty = a[1]; if (u.path.length) { const b = P.d[u.path[0]].c, hot = Sim.war(S, u.o, S.d[u.path[0]].o), t = hot ? Math.min(.42, .12 + u.p * .4) : u.p; tx += (b[0] - tx) * t; ty += (b[1] - ty) * t; }
      const w = at.get(u.id), dx = w ? tx - w[0] : 0, dy = w ? ty - w[1] : 0, far = Math.hypot(dx, dy); if (!w || st.calm || far > 500) at.set(u.id, [tx, ty]); else if (far * cam.k > .25) { w[0] = tx = w[0] + dx * ease; w[1] = ty = w[1] + dy * ease; live = true; }
      const key = u.o + u.d + (u.path[0] || ''), g = GR[key] = GR[key] || { o: u.o, d: u.d, to: u.path[0], us: [], x: tx, y: ty, p: u.p }; g.us.push(u); if (u.p > g.p) { g.x = tx; g.y = ty; g.p = u.p; } }
    const per = {}, L = Object.values(GR); for (const g of L) { const n = per[g.d + g.to] = (per[g.d + g.to] || 0) + 1; g.off = n - 1; }
    const D = dip(), pal = o => D && o !== me && Sim.ally(S, me, o); // в слое «Отношения» видно, куда идут союзники и чья фишка
    // приказы
    for (const g of L) { const mine = g.o === me, sel = mine && g.us.some(u => st.units.has(u.id)); if (!g.to) continue; const hot = Sim.war(S, g.o, S.d[g.to].o); if (!(sel || hot || pal(g.o))) continue; const a = toS(g.x, g.y), p = sel || pal(g.o) ? g.us[0].path.map(d => toS(...P.d[d].c)) : [toS(...P.d[g.to].c)]; cx.beginPath(); cx.moveTo(...a); for (const q of p) cx.lineTo(...q); cx.lineWidth = hot ? 5 : 3.6; cx.strokeStyle = 'rgba(20,28,30,.6)'; cx.stroke(); cx.lineWidth = hot ? 3 : 2; cx.strokeStyle = hot ? (mine ? '#ffd9c9' : pal(g.o) ? '#b9efc4' : '#e0606b') : pal(g.o) ? '#b9efc4' : '#fff'; cx.setLineDash(hot ? [] : [7, 5]); cx.stroke(); cx.setLineDash([]); const e = p[p.length - 1], f = p.length > 1 ? p[p.length - 2] : a, an = Math.atan2(e[1] - f[1], e[0] - f[0]); cx.fillStyle = cx.strokeStyle; cx.beginPath(); cx.moveTo(...e); cx.lineTo(e[0] - 11 * Math.cos(an - .45), e[1] - 11 * Math.sin(an - .45)); cx.lineTo(e[0] - 11 * Math.cos(an + .45), e[1] - 11 * Math.sin(an + .45)); cx.fill(); }
    const z = cam.k < .32 ? .72 : cam.k < .5 ? .86 : 1;
    for (const g of L) {
      let [x, y] = G ? toS(g.x + g.off * 20, g.y + g.off * 12, 30) : toS(g.x, g.y); if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue; if (!G) { y -= 15 * z; x += g.off * 14 * z; y += g.off * 8 * z; } const w = 34 * z, h = 23 * z, sel = g.us.some(u => st.units.has(u.id)), c = col(g.o); stacks.push({ x, y, w, h, g });
      cx.fillStyle = 'rgba(20,28,30,.4)'; cx.beginPath(); cx.roundRect(x - w / 2 + 1.5, y - h / 2 + 2.5, w, h, 5); cx.fill(); if (g.us.length > 1) { cx.fillStyle = mix(c, '#101010', .35); cx.beginPath(); cx.roundRect(x - w / 2 + 2.5, y - h / 2 - 2.5, w, h, 5); cx.fill(); cx.strokeStyle = IVORY; cx.lineWidth = .8; cx.stroke(); }
      cx.fillStyle = c; cx.beginPath(); cx.roundRect(x - w / 2, y - h / 2, w, h, 5); cx.fill(); cx.strokeStyle = sel ? '#fff' : INK; cx.lineWidth = sel ? 3 : 1.6; cx.stroke(); if (pal(g.o) || D && Sim.war(S, me, g.o)) { cx.strokeStyle = pal(g.o) ? '#b9efc4' : '#ff6b6b'; cx.lineWidth = 2; cx.stroke(); } if (sel) { cx.strokeStyle = INK; cx.lineWidth = 1; cx.beginPath(); cx.roundRect(x - w / 2 - 2.4, y - h / 2 - 2.4, w + 4.8, h + 4.8, 7); cx.stroke(); }
      const cnt = {}; g.us.forEach(u => cnt[u.t] = (cnt[u.t] || 0) + 1); const t = ['arm', 'air', 'art', 'inf'].sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0))[0]; cx.save(); cx.translate(x - w / 2 + 3 * z, y - h / 2 + 2 * z); cx.scale(.7 * z, .7 * z); cx.fillStyle = '#fff'; cx.fill(ICON[t], 'evenodd'); cx.restore();
      cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `700 ${12 * z}px "Golos Text", sans-serif`; cx.fillText(g.us.length, x + w / 2 - 8 * z, y - 1.5 * z);
      if (g.us.some(u => u.el)) { cx.font = `700 ${15 * z}px "Golos Text", sans-serif`; cx.lineWidth = 3; cx.strokeStyle = INK; cx.strokeText('★', x - w / 2, y - h / 2); cx.fillStyle = '#ffd98a'; cx.fillText('★', x - w / 2, y - h / 2); }
      const gn = g.o === me && g.us[0].g; if (gn && g.us.every(u => u.g === gn)) { const r = 7.5 * z, bx2 = x + w / 2, by2 = y - h / 2; cx.beginPath(); cx.arc(bx2, by2, r, 0, 7); cx.fillStyle = IVORY; cx.fill(); cx.lineWidth = 1.5; cx.strokeStyle = INK; cx.stroke(); cx.fillStyle = INK; cx.font = `800 ${10 * z}px "Golos Text", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(gn, bx2, by2 + .5); } // номер армии // элитная бригада
      const s = g.us.reduce((a, u) => a + u.s, 0) / g.us.length / 100, o = g.us.reduce((a, u) => a + u.org, 0) / g.us.length / 100; cx.fillStyle = 'rgba(15,20,22,.65)'; cx.fillRect(x - w / 2 + 3, y + h / 2 - 6 * z, w - 6, 4 * z); cx.fillStyle = '#f2c14e'; cx.fillRect(x - w / 2 + 3, y + h / 2 - 6 * z, (w - 6) * Math.max(0, s), 2 * z); cx.fillStyle = '#9fe0c0'; cx.fillRect(x - w / 2 + 3, y + h / 2 - 4 * z, (w - 6) * Math.max(0, o), 2 * z);
    }
    if (G) G.stacks(L, now);
    // бои: щит из двух цветов, доля атакующих = перевес / (1 + перевес); над тем, кто теряет, всплывают потери
    losses(now);
    for (const id in S.d) if (S.d[id].bt && on(P.d[id].b)) {
      const at = S.u.filter(u => u.path[0] === id && Sim.war(S, u.o, S.d[id].o)); if (!at.length || !at.some(sees) && !own.vis[S.d[id].o]) continue; fight = true;
      const a = P.d[id].c, b = P.d[at[0].d].c, [x, y] = toS(a[0] * .55 + b[0] * .45, a[1] * .55 + b[1] * .45, 22), us = o => o === me || pal(o), mine = D ? at.some(u => us(u.o)) : at[0].o === me, theirs = us(S.d[id].o), ratio = S.d[id].ratio || 1, good = (ratio > 1) === mine;
      const sz = cam.k < .35 ? .8 : cam.k < .7 ? .92 : 1.08, w = 30 * sz, h = 34 * sz, share = Math.max(.08, Math.min(.92, ratio / (1 + ratio)));
      if (!st.calm) { const t = now / 1300 % 1; cx.beginPath(); cx.arc(x, y, (16 + t * 22) * sz, 0, 7); cx.strokeStyle = `rgba(179,32,46,${.55 * (1 - t)})`; cx.lineWidth = 3; cx.stroke(); }
      const sh = new Path2D(); sh.moveTo(x - w / 2, y - h / 2 + 4); sh.quadraticCurveTo(x - w / 2, y - h / 2, x - w / 2 + 4, y - h / 2); sh.lineTo(x + w / 2 - 4, y - h / 2); sh.quadraticCurveTo(x + w / 2, y - h / 2, x + w / 2, y - h / 2 + 4); sh.lineTo(x + w / 2, y + h * .05); sh.quadraticCurveTo(x + w / 2, y + h * .34, x, y + h / 2); sh.quadraticCurveTo(x - w / 2, y + h * .34, x - w / 2, y + h * .05); sh.closePath();
      cx.save(); cx.shadowColor = 'rgba(15,20,22,.5)'; cx.shadowBlur = 6; cx.shadowOffsetY = 2; cx.fillStyle = col(S.d[id].o); cx.fill(sh); cx.restore();
      cx.save(); cx.clip(sh); cx.fillStyle = col(at[0].o); cx.fillRect(x - w / 2, y - h / 2, w * share, h); cx.fillStyle = 'rgba(255,255,255,.85)'; cx.fillRect(x - w / 2 + w * share - 1, y - h / 2, 2, h); cx.restore();
      cx.lineWidth = 3.2; cx.strokeStyle = INK; cx.stroke(sh); cx.lineWidth = 1.6; cx.strokeStyle = IVORY; cx.stroke(sh);
      cx.save(); cx.translate(x, y - 1); cx.scale(sz, sz); cx.lineCap = 'round'; for (const [c, l] of [[INK, 4.6], ['#fff', 2.2]]) { cx.strokeStyle = c; cx.lineWidth = l; cx.beginPath(); cx.moveTo(-7, -8); cx.lineTo(7, 6); cx.moveTo(7, -8); cx.lineTo(-7, 6); cx.moveTo(-8.5, 3); cx.lineTo(-3.5, 8); cx.moveTo(8.5, 3); cx.lineTo(3.5, 8); cx.stroke(); } cx.restore();
      if (cam.k > .45) { const t = (Math.round(ratio * 10) / 10).toLocaleString('ru-RU'), f = `700 ${Math.round(12 * sz)}px "Golos Text", sans-serif`; cx.font = f; const tw = cx.measureText(t).width + 12, py = y + h / 2 + 9 * sz; cx.beginPath(); cx.roundRect(x - tw / 2, py - 8 * sz, tw, 16 * sz, 8 * sz); cx.fillStyle = mine || theirs ? (good ? '#1f6d47' : '#8d2430') : 'rgba(27,38,41,.85)'; cx.fill(); cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(t, x, py + .5); }
    }
    for (let i = floats.length - 1; i >= 0; i--) { const f = floats[i], t = (now - f.t) / 1500; if (t >= 1) { floats.splice(i, 1); continue; } live = true; if (cam.k < 1.15) continue; /* издалека цифры потерь не показываем: только при приближении */ const [x, y] = toS(f.x, f.y, 20); cx.globalAlpha = t < .15 ? t / .15 : 1 - Math.max(0, (t - .55) / .45); cx.font = '800 17px Unbounded, "Golos Text", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineWidth = 4; cx.strokeStyle = INK; const Y = y - 24 - t * 30; cx.strokeText(f.v, x, Y); cx.fillStyle = f.c; cx.fillText(f.v, x, Y); cx.globalAlpha = 1; }
  }
  // потери за прошедший игровой день по каждому бою: насколько упал состав бригад, погибшие считаются целиком
  const floats = []; let prev = new Map(), seenDay = -1;
  function losses(now) {
    if (S.day === seenDay) return; const jump = S.day - seenDay; seenDay = S.day; const cur = new Map(S.u.map(u => [u.id, u])), per = {};
    if (jump >= 1 && jump <= 4 && !st.calm) for (const [id, w] of prev) {
      const u = cur.get(id), v = u ? w.s - u.s : w.s; if (v <= 0) continue; const q = w.to && S.d[w.to].bt ? (per[w.to] = per[w.to] || { a: 0, d: 0, from: w.d }) : S.d[w.d].bt ? (per[w.d] = per[w.d] || { a: 0, d: 0 }) : null;
      if (q) { if (w.to && S.d[w.to].bt) q.a += v; else q.d += v; }
    }
    prev = new Map(S.u.map(u => [u.id, { s: u.s, d: u.d, to: u.path[0] && Sim.war(S, u.o, S.d[u.path[0]].o) ? u.path[0] : null }]));
    for (const id in per) {
      const q = per[id], c = P.d[id].c, b = q.from ? P.d[q.from].c : c, at = S.u.find(u => u.path[0] === id); if (!(at && sees(at)) && !own.vis[S.d[id].o]) continue;
      if (q.a >= .5) floats.push({ v: '−' + Math.round(q.a), x: c[0] * .35 + b[0] * .65, y: c[1] * .35 + b[1] * .65, c: '#ffa595', t: now });
      if (q.d >= .5) floats.push({ v: '−' + Math.round(q.d), x: c[0], y: c[1], c: '#ffa595', t: now + 140 });
    }
  }
  const arrowAt = (x, y, flag) => { // стрела под пальцем: flag — только её номер
    const pt = d => toS(...P.d[d].c), L = (st.arrows || []).slice().reverse(); for (const a of L) { const e = a.path[a.path.length - 1], [ex, ey] = pt(e); if (Math.hypot((x - ex) / 1.6, y - (ey - (S.u.some(u => u.d === e) ? 38 : 17))) < 14) return a.id; } if (flag) return 0;
    for (const a of L) { const all = [a.base, ...a.path].filter(d => d && P.d[d]).map(pt), p = all.slice(Math.max(0, Math.min(a.i, a.path.length - 1))); let q = p[0]; const near = (b) => { const dx = b[0] - q[0], dy = b[1] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * dx + (y - q[1]) * dy) / (dx * dx + dy * dy || 1))), r = Math.hypot(x - q[0] - dx * t, y - q[1] - dy * t); q = b; return r < 13; }; for (let i = 1; i < p.length; i++) { const last = i === p.length - 1, b = last ? p[i] : [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2], s = q; if (last) { if (near(b)) return a.id; } else for (let t = .25; t <= 1; t += .25) if (near([0, 1].map(k => (1 - t) * (1 - t) * s[k] + 2 * t * (1 - t) * p[i][k] + t * t * b[k]))) return a.id; } } return 0;
  };
  const stackAt = (x, y, pad = 5) => { for (let i = stacks.length - 1; i >= 0; i--) { const s = stacks[i]; if (Math.abs(x - s.x) < s.w / 2 + pad && Math.abs(y - s.y) < s.h / 2 + pad) return s.g; } return null; };
  const inBox = (a, b, c, d) => stacks.filter(s => s.g.o === me && s.x > Math.min(a, c) && s.x < Math.max(a, c) && s.y > Math.min(b, d) && s.y < Math.max(b, d)).flatMap(s => s.g.us.map(u => u.id));
  // связь с 3D-слоем: он читает мир и состояние карты отсюда, а камеру cam двигает этот файл
  const g3 = { get S() { return S; }, get me() { return me; }, get ver() { return ver; }, get size() { return [W, H, dpr]; }, cam, st, flash, fillOf: id => fillOf(id), sees: u => sees(u), seen: o => !!own.vis[o], isNight, light: () => Math.max(dawn, lampK * .62), dawn: () => dawn, stage: () => stage, dip: () => !!dip() };
  function shot() { // снимок карты без подписей, при полном свете: из него «Как играть» вырезает области
    const c = document.createElement('canvas'), x = c.getContext('2d'), was = dawn; c.width = W * dpr; c.height = H * dpr; dawn = 1;
    if (G) { G.render(performance.now(), 0); x.drawImage(G.el, 0, 0, c.width, c.height); } else { const l = layer(); base(l, cam); x.drawImage(l.c, -edge() * dpr, -edge() * dpr); } dawn = was; return c;
  }
  function use3D(g) { G = g; if (G) G.resize(W, H, dpr); dirty = true; }
  return { resize: size, frame, shot, rings: outline, water: () => map.filter(r => ['sea', 'lake', 'river'].includes(r.k)), spot, hold, closeUp, whole, glide, dawn: setDawn, get flying() { return !!fl; }, travel(from, ms, go) { Object.assign(cam, from); glide(whole(), ms, go ? 'out' : 'soft'); }, cityOf: d => (P.city.find(c => c.d === d) || { p: P.d[d].c }).p, use3D, g3, blocCol, init, draw, rebuild, vis, fit, focusOn, reveal, nudge, zoom, pan, slide, halt, hit, toW, toS, stackAt, arrowAt, inBox, cam, st, setIcons, names(n) { const c = P.city.find(c => c.d === 'astana'); if (c.n !== n) { c.n = n; Sim.D0.astana.n = n; dirty = true; } }, set(s, m) { S = s; me = m; rebuild(); }, fonts() { stamps.clear(); glyphs.clear(); fits.clear(); own.at = null; dirty = true; }, touch(s) { if (s) soft = true; else dirty = true; }, pad(p) { pad = p; }, get size() { return [W, H]; }, col, mix };
})();
