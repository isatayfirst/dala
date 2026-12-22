// Карта: сырмақ. Области — крашеный войлок, границы между ними прошиты белым шнуром.
const View = (() => {
  let cv, cx, W = 0, H = 0, dpr = 1, map, S = null, me = null, dirty = true, soft = false, lastD = 0, fight = false, hatch = {}, felt = null;
  const P = { d: {}, land: [], sea: null, lake: [], river: [], all: null, arcs: [], arcD: [], city: [] };
  const cam = { x: 1480, y: 900, k: .4 }, st = { mode: 'pol', hover: null, sel: null, units: new Set(), place: null, box: null, pick: null, split: null, calm: matchMedia('(prefers-reduced-motion:reduce)').matches };
  let own = { big: null, war: null, thin: null, edge: null, reg: {}, lab: [], vis: {} };
  const IVORY = '#f7f6f1', INK = '#1b2629', WAR = '#b3202e';
  const ICON = {
    inf: new Path2D('M4 15a8 8 0 0 1 16 0v1H4zM2.5 17.2h19v2.3h-19z'), arm: new Path2D('M2 14h20l-2.6 5H4.6zM6.5 8.6h8.4V13H6.5zM15 9.6h7.4v1.7H15z'),
    art: new Path2D('M3 16.5a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0M8.8 11.6L20.2 4l1.9 2.9L11 14.4zM11.5 18h9v2.2h-9z'), air: new Path2D('M2 6.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M15.2 6.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M2 17.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M15.2 17.5a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0-6.8 0M8 9.5l2-1.5h4l2 1.5v5L14 16h-4l-2-1.5z')
  };
  // қошқар мүйіз (бараньи рога): розетка из четырёх завитков, вышитая в середине каждой области
  const HORNS = (() => { const one = new Path2D('M0 -6C0 -30 10 -45 26 -45C42 -45 47 -23 32 -19C21 -17 17 -31 28 -32M0 -6C0 -30 -10 -45 -26 -45C-42 -45 -47 -23 -32 -19C-21 -17 -17 -31 -28 -32M0 -6L7 -15L0 -24L-7 -15Z'), all = new Path2D(); for (let i = 0; i < 4; i++) all.addPath(one, new DOMMatrix().rotate(i * 90)); return all; })();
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
    P.arcs = arcs.map(a => { const p = new Path2D(); ring(p, a); return p; });
    makeFelt(); new ResizeObserver(size).observe(cv.parentElement); size();
  }
  function makeFelt() { // волокна войлока
    const c = document.createElement('canvas'); c.width = c.height = 220; const x = c.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) { const a = r() * 6.3, l = 3 + r() * 9, px = r() * 220, py = r() * 220; x.strokeStyle = r() < .5 ? `rgba(255,255,255,${.05 + r() * .13})` : `rgba(15,20,25,${.03 + r() * .09})`; x.lineWidth = .5 + r() * .9; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + Math.cos(a) * l, py + Math.sin(a) * l, px + Math.cos(a + .8) * l * 1.6, py + Math.sin(a + .8) * l * 1.6); x.stroke(); }
    felt = cx.createPattern(c, 'repeat');
  }
  function size() { const r = cv.parentElement.getBoundingClientRect(); if (!r.width) return; const f = !W; dpr = Math.min(2, devicePixelRatio || 1); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; if (f) fit(); dirty = true; }
  let pad = { l: 0, r: 0, t: 0, b: 0 };
  function fit(p) { if (p) pad = p; const w = W - pad.l - pad.r, h = H - pad.t - pad.b; cam.k = Math.max(.1, Math.min(w / 3060, h / 1760)); cam.x = 1484 - (pad.l - pad.r) / 2 / cam.k; cam.y = 900 - (pad.t - pad.b) / 2 / cam.k; dirty = true; }
  const toW = (x, y) => [(x - W / 2) / cam.k + cam.x, (y - H / 2) / cam.k + cam.y], toS = (x, y) => [(x - cam.x) * cam.k + W / 2, (y - cam.y) * cam.k + H / 2];
  function zoom(f, x, y) { const a = toW(x, y); cam.k = Math.max(.12, Math.min(6, cam.k * f)); const b = toW(x, y); cam.x += a[0] - b[0]; cam.y += a[1] - b[1]; clampCam(); dirty = true; }
  function pan(dx, dy) { cam.x -= dx / cam.k; cam.y -= dy / cam.k; clampCam(); dirty = true; }
  function clampCam() { cam.x = Math.max(-50, Math.min(3050, cam.x)); cam.y = Math.max(0, Math.min(1800, cam.y)); }
  function focusOn(list, kmax) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const d of list) { const b = P.d[d].b; x0 = Math.min(x0, b[0]); y0 = Math.min(y0, b[1]); x1 = Math.max(x1, b[2]); y1 = Math.max(y1, b[3]); } const w = Math.max(200, W - pad.l - pad.r), h = Math.max(200, H - pad.t - pad.b); const k = Math.min(kmax || 1.6, Math.min(w / (x1 - x0 + 160), h / (y1 - y0 + 160))); fly((x0 + x1) / 2 - (pad.l - pad.r) / 2 / k, (y0 + y1) / 2 - (pad.t - pad.b) / 2 / k, k); }
  let fl = null; function fly(x, y, k) { if (st.calm) { cam.x = x; cam.y = y; cam.k = k; dirty = true; return; } fl = { a: { ...cam }, b: { x, y, k }, t: performance.now() }; }
  function hit(x, y) { const w = toW(x, y); cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0); let r = null, ar = 1e12; for (const d in P.d) { const q = P.d[d], b = q.b; if (w[0] < b[0] || w[0] > b[2] || w[1] < b[1] || w[1] > b[3]) continue; if (q.ar < ar && cx.isPointInPath(q.p, w[0], w[1], 'evenodd')) { r = d; ar = q.ar; } } cx.restore(); return r; }

  const col = o => DATA.regions[o] ? DATA.regions[o].col : '#999';
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), mix = (a, b, t) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; };
  function hatchOf(c) { if (hatch[c]) return hatch[c]; const q = document.createElement('canvas'); q.width = q.height = 10; const x = q.getContext('2d'); x.strokeStyle = c; x.lineWidth = 3.4; for (const o of [-10, 0, 10]) { x.beginPath(); x.moveTo(o - 2, 12); x.lineTo(o + 12, -2); x.stroke(); } return hatch[c] = cx.createPattern(q, 'repeat'); }
  function rebuild() { // границы и подписи после смены владельцев
    own.big = new Path2D(); own.war = new Path2D(); own.thin = new Path2D(); own.edge = new Path2D(); own.reg = {}; own.lab = []; const ag = {};
    const reg = o => own.reg[o] || (own.reg[o] = { area: new Path2D(), edge: new Path2D() });
    for (const d in S.d) reg(S.d[d].o).area.addPath(P.d[d].p);
    P.arcs.forEach((p, i) => { const D = P.arcD[i] || []; const a = S.d[D[0]].o, b = D[1] !== undefined ? S.d[D[1]].o : null; if (b === a) own.thin.addPath(p); else if (b && S.war && Sim.war(S, a, b)) own.war.addPath(p); else own.big.addPath(p); if (b !== a) { reg(a).edge.addPath(p); if (b) reg(b).edge.addPath(p); else own.edge.addPath(p); } });
    for (const d in S.d) { const o = S.d[d].o, q = P.d[d], g = ag[o] = ag[o] || { x: 0, y: 0, a: 0, l: [], x0: 1e9, x1: -1e9 }; g.x += q.c[0] * q.ar; g.y += q.c[1] * q.ar; g.a += q.ar; g.l.push(d); g.x0 = Math.min(g.x0, q.b[0]); g.x1 = Math.max(g.x1, q.b[2]); }
    for (const o in ag) { const g = ag[o]; let x = g.x / g.a, y = g.y / g.a; let best = null, bd = 1e9; for (const d of g.l) { const c = P.d[d].c, q = Math.hypot(c[0] - x, c[1] - y); if (q < bd) { bd = q; best = c; } } if (bd > 150) { x = best[0]; y = best[1]; } const t = (S.r[o] ? S.r[o].s : DATA.regions[o].s).replace(/(но|ско)-/, '$1-\n').split('\n'); const w = Math.max(...t.map(s => s.length)); own.lab.push({ o, x, y, t, s: Math.max(15, Math.min(42, Math.sqrt(g.a) * .07, (g.x1 - g.x0) / w * 1.02)) }); }
    vis(); dirty = true;
  }
  function vis() { own.vis = {}; if (!S.u || !me) return; const R = S.r[me]; for (const o in S.r) { if (o === me || Sim.ally(S, me, o) || Sim.war(S, me, o) || (R.intel[o] || 0) > S.day || !R.alive) own.vis[o] = 1; } own.near = new Set(); for (const d in S.d) if (S.d[d].o === me) for (const n of Sim.M.nb[d]) own.near.add(n); }
  const sees = u => own.vis[u.o] || own.near.has(u.d);
  function fillOf(id) {
    const d = S.d[id];
    if (st.mode === 'loy' && d.loy !== undefined) return mix('#b3202e', '#2f7d6b', Math.max(0, Math.min(1, d.loy / 90)));
    if (st.mode === 'res') { const q = Sim.D0[id]; const m = [['oil', '#3a3440'], ['metal', '#a9683f'], ['coal', '#5a5f68'], ['uran', '#7f9a35'], ['food', '#d8b54e']].map(([k, c]) => [k === 'food' ? q.food * .62 : q[k], c]).sort((a, b) => b[0] - a[0])[0]; return m[0] ? mix('#e9e7de', m[1], .25 + m[0] * .25) : '#e2dfd5'; }
    if (st.mode === 'pop') return mix('#eceae1', '#9c2f45', Math.min(1, Math.pow(d.pop / 1500, .42)));
    if (st.mode === 'dip' && me) { const o = d.o; if (o === me) return '#2b8ea0'; if (Sim.war(S, me, o)) return '#8e1622'; if (Sim.ally(S, me, o)) return '#2f7d4f'; const r = Sim.rel(S, me, o); return r >= 0 ? mix('#d9d6ca', '#6fae84', Math.min(1, r / 60)) : mix('#d9d6ca', '#c9584a', Math.min(1, -r / 60)); }
    return col(d.o);
  }
  function draw(now) {
    if (fl) { const t = Math.min(1, (now - fl.t) / 520), e = 1 - Math.pow(1 - t, 3); for (const k of ['x', 'y', 'k']) cam[k] = fl.a[k] + (fl.b[k] - fl.a[k]) * e; if (t >= 1) fl = null; dirty = true; }
    const k = cam.k; if (!S || !dirty && !(soft && now - lastD > 32) && !(fight && !st.calm && now - lastD > 80) && !(st.split && !st.calm && now - lastD > 40)) return; dirty = soft = fight = false; lastD = now;
    const T = () => cx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (W / 2 - cam.x * k), dpr * (H / 2 - cam.y * k)), scr = () => cx.setTransform(dpr, 0, 0, dpr, 0, 0), px = n => n / k;
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#dcdfd8'; cx.fillRect(0, 0, cv.width, cv.height); T(); cx.lineJoin = cx.lineCap = 'round';
    cx.fillStyle = '#a3c6ce'; cx.fill(P.sea); cx.strokeStyle = '#88b1bb'; cx.lineWidth = px(1); cx.stroke(P.sea); cx.strokeStyle = '#c2c7bf'; cx.lineWidth = px(1.2); for (const p of P.land) cx.stroke(p);
    // мягкая тень под ковром и его кайма: тёмная полоса со стежками по краю страны
    const rim = Math.max(px(6), Math.min(16, px(18)));
    cx.save(); cx.translate(px(4), px(7)); cx.fillStyle = cx.strokeStyle = 'rgba(40,50,48,.22)'; cx.lineWidth = rim * 2.3; cx.stroke(own.edge); cx.fill(P.all); cx.restore();
    cx.strokeStyle = '#17343b'; cx.lineWidth = rim * 2; cx.stroke(own.edge); cx.strokeStyle = '#e9c46a'; cx.lineWidth = rim * 1.3; cx.setLineDash([rim * .5, rim * .45]); cx.stroke(own.edge); cx.setLineDash([]); cx.strokeStyle = '#17343b'; cx.lineWidth = rim * .8; cx.stroke(own.edge);
    const [vx0, vy0] = toW(0, 0), [vx1, vy1] = toW(W, H), on = b => b[2] > vx0 && b[0] < vx1 && b[3] > vy0 && b[1] < vy1;
    const C = {}; for (const id in P.d) { if (!on(P.d[id].b)) continue; const c = fillOf(id); (C[c] = C[c] || []).push(id); }
    for (const c in C) { cx.fillStyle = cx.strokeStyle = c; cx.lineWidth = px(.8); for (const id of C[c]) { cx.fill(P.d[id].p, 'evenodd'); cx.stroke(P.d[id].p); } }
    if (st.mode === 'pol') for (const id in S.d) { const d = S.d[id]; if (d.c === d.o || !on(P.d[id].b)) continue; cx.save(); const h = hatchOf(col(d.c)); if (h.setTransform) h.setTransform(new DOMMatrix().scale(1 / k * 1.1)); cx.globalAlpha = .62; cx.fillStyle = h; cx.fill(P.d[id].p, 'evenodd'); cx.restore(); }
    if (st.mode === 'pol') {
      const band = Math.max(px(3.5), Math.min(12, px(12))), orn = Math.max(0, Math.min(1, (1.7 - k) * 1.6));
      for (const o in own.reg) {
        const g = own.reg[o], c = col(o); cx.save(); cx.clip(g.area);
        cx.strokeStyle = mix(c, '#101418', .26); cx.lineWidth = band * 4.6; cx.stroke(g.edge); // тёмная полоса вдоль шнура
        cx.strokeStyle = mix(c, '#f7f6f1', .5); cx.lineWidth = band * 3.1; cx.stroke(g.edge);   // светлый кант
        cx.strokeStyle = c; cx.lineWidth = band * 2.5; cx.stroke(g.edge);
        const L = own.lab.find(l => l.o === o);
        if (L && orn) { const z = Math.min(2.6, L.s / 17); cx.globalAlpha = orn * .24; cx.translate(L.x, L.y); cx.scale(z, z); cx.lineWidth = 6.5; cx.strokeStyle = mix(c, '#101418', .5); cx.stroke(HORNS); cx.lineWidth = 2.6; cx.strokeStyle = IVORY; cx.stroke(HORNS); }
        cx.restore();
      }
    }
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
    // шнур: тёмная подкладка, белый стежок
    const b = Math.max(1, Math.min(2.1, k * 2.2)); cx.strokeStyle = INK; cx.lineWidth = px(4.2 * b); cx.stroke(own.big); cx.strokeStyle = IVORY; cx.lineWidth = px(1.7 * b); cx.setLineDash([px(6 * b), px(4 * b)]); cx.stroke(own.big);
    cx.setLineDash([]); cx.strokeStyle = IVORY; cx.lineWidth = px(6.6 * b); cx.stroke(own.war); cx.strokeStyle = WAR; cx.lineWidth = px(4.4 * b); cx.stroke(own.war);
    if (st.hover && P.d[st.hover]) { cx.fillStyle = 'rgba(255,255,255,.16)'; cx.fill(P.d[st.hover].p, 'evenodd'); }
    if (st.sel && P.d[st.sel]) { cx.strokeStyle = INK; cx.lineWidth = px(5); cx.stroke(P.d[st.sel].p); cx.strokeStyle = '#fff'; cx.lineWidth = px(2.6); cx.stroke(P.d[st.sel].p); }
    if (SP) {
      const wave = st.calm ? .5 : (Math.sin(now / 220) + 1) / 2;
      for (const id of SP.pool) { const p = P.d[id].p, mine = SP.mine.has(id); cx.setLineDash(mine ? [] : [px(7), px(5)]); cx.strokeStyle = INK; cx.lineWidth = px(mine ? 5 + wave * 2 : 2); cx.stroke(p); if (mine) { cx.strokeStyle = '#fff'; cx.lineWidth = px(2 + wave * 2); cx.stroke(p); } }
      cx.setLineDash([]);
      if (SP.hover && SP.pool.has(SP.hover)) { const p = P.d[SP.hover].p; cx.strokeStyle = INK; cx.lineWidth = px(9 + wave * 3); cx.stroke(p); cx.strokeStyle = '#f2c14e'; cx.lineWidth = px(5 + wave * 3); cx.stroke(p); }
    }
    scr(); const halo = (t, x, y, f, c, w) => { cx.font = f; cx.lineWidth = w || 3; cx.strokeStyle = 'rgba(20,28,30,.72)'; cx.strokeText(t, x, y); cx.fillStyle = c || IVORY; cx.fillText(t, x, y); };
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    const lf = k < .9 ? 1 : Math.max(0, 1 - (k - .9) * 6);
    if (lf > 0) { cx.globalAlpha = lf * (st.mode === 'pol' ? 1 : .9); for (const L of own.lab) { if (k < .2 && L.o !== st.pick && L.o !== me) continue; const s = Math.max(9.5, Math.min(34, L.s * k * 1.15)), [x, y] = toS(L.x, L.y); L.t.forEach((t, i) => halo(t, x, y + (i - (L.t.length - 1) / 2) * s * 1.12, `600 ${s}px Unbounded, "Golos Text", sans-serif`, IVORY, s * .2)); } cx.globalAlpha = 1; }
    if (k > 1.02) { cx.globalAlpha = Math.min(1, (k - 1.02) * 6); for (const id in P.d) { const q = P.d[id]; if (!on(q.b) || (q.b[2] - q.b[0]) * k < 80) continue; const [x, y] = toS(...q.c); halo(DATA_N[id], x, y + 15, `500 ${k > 2 ? 13 : 11.5}px "Golos Text", sans-serif`, '#fff', 3); } cx.globalAlpha = 1; }
    cx.textAlign = 'left'; for (const c of P.city) { if (c.t === 2 && k < .5 || c.t === 3 && k < 1) continue; const [x, y] = toS(...c.p); if (x < -80 || y < -20 || x > W + 80 || y > H + 20) continue; const cap = S.r && Object.values(S.r).some(r => r.cap === c.d && r.alive && c.t < 3), r = c.t === 1 ? 4.6 : c.t === 2 ? 3.6 : 2.6; cx.beginPath(); cx.arc(x, y, r + 1.4, 0, 7); cx.fillStyle = INK; cx.fill(); cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = cap ? '#fff' : '#d9d6ca'; cx.fill(); if (cap) { cx.beginPath(); cx.arc(x, y, r * .45, 0, 7); cx.fillStyle = WAR; cx.fill(); } if (k > (c.t === 1 ? .34 : .62)) halo(c.n, x + r + 5, y, `${c.t < 3 ? 600 : 500} ${c.t === 1 ? 13 : 12}px "Golos Text", sans-serif`, '#fff', 3); }
    if (k > 1.7 && S.d) builds(on);
    if (S.u) armies(now, on);
    if (SP) { // названия свободных районов, отметка и расходящееся кольцо на только что взятом
      cx.textAlign = 'center'; cx.textBaseline = 'middle';
      for (const id of SP.pool) {
        const [x, y] = toS(...P.d[id].c), mine = SP.mine.has(id), age = now - (SP.anim[id] || -1e9);
        if (mine && !st.calm && age < 700) { const t = age / 700; cx.beginPath(); cx.arc(x, y, 14 + t * 70, 0, 7); cx.strokeStyle = `rgba(242,193,78,${1 - t})`; cx.lineWidth = 6 * (1 - t) + 1; cx.stroke(); }
        halo((mine ? '✓ ' : '') + Sim.D0[id].n, x, y, `${mine ? 700 : 600} ${id === SP.hover ? 16 : 13}px "Golos Text", sans-serif`, id === SP.hover ? '#f2c14e' : '#fff', 4);
      }
    }
    if (st.box) { cx.strokeStyle = INK; cx.lineWidth = 1.5; cx.setLineDash([5, 4]); cx.strokeRect(st.box[0], st.box[1], st.box[2] - st.box[0], st.box[3] - st.box[1]); cx.setLineDash([]); }
  }
  let DATA_N = null;
  function terrain(px, on) { // горы, пески, леса: редкие стежки по войлоку
    cx.lineWidth = 1.5; for (const d of DATA.districts) { const q = P.d[d.id]; if (!on(q.b)) continue; const n = Math.min(9, Math.round(q.ar / 2600) + 2), r = Math.sqrt(q.ar) * .32; let s = q.c[0] * 7 + q.c[1]; const rn = () => (s = (s * 9301 + 49297) % 233280) / 233280; if (d.ter === 's' || d.ter === 'c' || d.ter === 'r') continue;
      if (d.ter === 'm' || d.ter === 'f') { // горы и леса — нашивки из войлока
        for (let i = 0; i < n; i++) { const a = rn() * 6.28, m = Math.sqrt(rn()) * r, x = q.c[0] + Math.cos(a) * m * 1.2, y = q.c[1] + Math.sin(a) * m * .8, z = .8 + rn() * .5;
          cx.beginPath(); if (d.ter === 'm') { cx.moveTo(x - 11 * z, y + 7 * z); cx.lineTo(x, y - 10 * z); cx.lineTo(x + 11 * z, y + 7 * z); } else { cx.moveTo(x - 6 * z, y + 4 * z); cx.lineTo(x, y - 9 * z); cx.lineTo(x + 6 * z, y + 4 * z); cx.moveTo(x, y + 4 * z); cx.lineTo(x, y + 8 * z); }
          cx.fillStyle = d.ter === 'm' ? 'rgba(52,40,34,.5)' : 'rgba(24,70,48,.55)'; cx.fill(); cx.strokeStyle = 'rgba(247,246,241,.55)'; cx.stroke();
          if (d.ter === 'm') { cx.beginPath(); cx.moveTo(x - 4.2 * z, y - 3.5 * z); cx.lineTo(x, y - 10 * z); cx.lineTo(x + 4.2 * z, y - 3.5 * z); cx.lineTo(x + 1.5 * z, y - 5 * z); cx.lineTo(x, y - 3 * z); cx.lineTo(x - 2 * z, y - 5 * z); cx.closePath(); cx.fillStyle = 'rgba(247,246,241,.92)'; cx.fill(); } }
        continue; }
      cx.strokeStyle = 'rgba(60,40,20,.3)'; cx.beginPath(); for (let i = 0; i < n; i++) { const a = rn() * 6.28, m = Math.sqrt(rn()) * r, x = q.c[0] + Math.cos(a) * m * 1.2, y = q.c[1] + Math.sin(a) * m * .8; cx.moveTo(x - 7, y); cx.quadraticCurveTo(x - 3.5, y - 5, x, y); cx.quadraticCurveTo(x + 3.5, y - 5, x + 7, y); } cx.stroke(); }
  }
  function builds(on) { // маленькие значки зданий под названием района
    for (const id in P.d) { const q = P.d[id]; if (!on(q.b)) continue; const b = S.d[id].b, ks = Object.keys(b).filter(x => b[x]); if (!ks.length || (q.b[2] - q.b[0]) * cam.k < 130) continue; const [x, y] = toS(...q.c), w = 19; ks.forEach((t, i) => { const X = x + (i - (ks.length - 1) / 2) * w, Y = y + 34; cx.fillStyle = 'rgba(247,246,241,.92)'; cx.beginPath(); cx.roundRect(X - 8, Y - 8, 16, 16, 4); cx.fill(); cx.save(); cx.translate(X - 6.5, Y - 6.5); cx.scale(13 / 24, 13 / 24); cx.strokeStyle = INK; cx.lineWidth = 2.2; cx.stroke(BI[t]); cx.restore(); for (let j = 0; j < b[t]; j++) { cx.fillStyle = INK; cx.fillRect(X - 6 + j * 4.4, Y + 9.5, 3.2, 2.2); } }); }
  }
  let BI = {}; const setIcons = o => { for (const k in o) BI[k] = new Path2D(o[k]); };
  let stacks = [];
  function armies(now, on) {
    const G = {}; stacks = [];
    for (const u of S.u) { if (!sees(u)) continue; const a = P.d[u.d].c; let tx = a[0], ty = a[1]; if (u.path.length) { const b = P.d[u.path[0]].c, hot = Sim.war(S, u.o, S.d[u.path[0]].o), t = hot ? Math.min(.42, .12 + u.p * .4) : u.p; tx += (b[0] - tx) * t; ty += (b[1] - ty) * t; }
      const key = u.o + u.d + (u.path[0] || ''), g = G[key] = G[key] || { o: u.o, d: u.d, to: u.path[0], us: [], x: tx, y: ty }; g.us.push(u); g.x = g.us.length === 1 ? tx : Math.max(g.x, tx) === tx && u.p > g.us[0].p ? tx : g.x; g.y = g.us.length === 1 ? ty : g.y; }
    const per = {}, L = Object.values(G); for (const g of L) { const n = per[g.d + g.to] = (per[g.d + g.to] || 0) + 1; g.off = n - 1; }
    // приказы
    for (const g of L) { const mine = g.o === me, sel = mine && g.us.some(u => st.units.has(u.id)); if (!g.to) continue; const hot = Sim.war(S, g.o, S.d[g.to].o); if (!(sel || hot)) continue; const a = toS(g.x, g.y), p = sel ? g.us[0].path.map(d => toS(...P.d[d].c)) : [toS(...P.d[g.to].c)]; cx.beginPath(); cx.moveTo(...a); for (const q of p) cx.lineTo(...q); cx.lineWidth = hot ? 5 : 3.6; cx.strokeStyle = 'rgba(20,28,30,.6)'; cx.stroke(); cx.lineWidth = hot ? 3 : 2; cx.strokeStyle = hot ? (mine ? '#ffd9c9' : '#e0606b') : '#fff'; cx.setLineDash(hot ? [] : [7, 5]); cx.stroke(); cx.setLineDash([]); const e = p[p.length - 1], f = p.length > 1 ? p[p.length - 2] : a, an = Math.atan2(e[1] - f[1], e[0] - f[0]); cx.fillStyle = cx.strokeStyle; cx.beginPath(); cx.moveTo(...e); cx.lineTo(e[0] - 11 * Math.cos(an - .45), e[1] - 11 * Math.sin(an - .45)); cx.lineTo(e[0] - 11 * Math.cos(an + .45), e[1] - 11 * Math.sin(an + .45)); cx.fill(); }
    const z = cam.k < .32 ? .72 : cam.k < .5 ? .86 : 1;
    for (const g of L) {
      let [x, y] = toS(g.x, g.y); if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue; y -= 15 * z; x += g.off * 14 * z; y += g.off * 8 * z; const w = 34 * z, h = 23 * z, sel = g.us.some(u => st.units.has(u.id)), c = col(g.o); stacks.push({ x, y, w, h, g });
      cx.fillStyle = 'rgba(20,28,30,.4)'; cx.beginPath(); cx.roundRect(x - w / 2 + 1.5, y - h / 2 + 2.5, w, h, 5); cx.fill(); if (g.us.length > 1) { cx.fillStyle = mix(c, '#101010', .35); cx.beginPath(); cx.roundRect(x - w / 2 + 2.5, y - h / 2 - 2.5, w, h, 5); cx.fill(); cx.strokeStyle = IVORY; cx.lineWidth = .8; cx.stroke(); }
      cx.fillStyle = c; cx.beginPath(); cx.roundRect(x - w / 2, y - h / 2, w, h, 5); cx.fill(); cx.strokeStyle = sel ? '#fff' : INK; cx.lineWidth = sel ? 3 : 1.6; cx.stroke(); if (sel) { cx.strokeStyle = INK; cx.lineWidth = 1; cx.beginPath(); cx.roundRect(x - w / 2 - 2.4, y - h / 2 - 2.4, w + 4.8, h + 4.8, 7); cx.stroke(); }
      const cnt = {}; g.us.forEach(u => cnt[u.t] = (cnt[u.t] || 0) + 1); const t = ['arm', 'air', 'art', 'inf'].sort((a, b) => (cnt[b] || 0) - (cnt[a] || 0))[0]; cx.save(); cx.translate(x - w / 2 + 3 * z, y - h / 2 + 2 * z); cx.scale(.7 * z, .7 * z); cx.fillStyle = '#fff'; cx.fill(ICON[t], 'evenodd'); cx.restore();
      cx.fillStyle = '#fff'; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.font = `700 ${12 * z}px "Golos Text", sans-serif`; cx.fillText(g.us.length, x + w / 2 - 8 * z, y - 1.5 * z);
      const s = g.us.reduce((a, u) => a + u.s, 0) / g.us.length / 100, o = g.us.reduce((a, u) => a + u.org, 0) / g.us.length / 100; cx.fillStyle = 'rgba(15,20,22,.65)'; cx.fillRect(x - w / 2 + 3, y + h / 2 - 6 * z, w - 6, 4 * z); cx.fillStyle = '#f2c14e'; cx.fillRect(x - w / 2 + 3, y + h / 2 - 6 * z, (w - 6) * Math.max(0, s), 2 * z); cx.fillStyle = '#9fe0c0'; cx.fillRect(x - w / 2 + 3, y + h / 2 - 4 * z, (w - 6) * Math.max(0, o), 2 * z);
    }
    // бои
    for (const id in S.d) if (S.d[id].bt && on(P.d[id].b)) { const at = S.u.filter(u => u.path[0] === id && Sim.war(S, u.o, S.d[id].o)); if (!at.length || !at.some(sees) && !own.vis[S.d[id].o]) continue; fight = true; const a = P.d[id].c, b = P.d[at[0].d].c, [x, y] = toS(a[0] * .55 + b[0] * .45, a[1] * .55 + b[1] * .45), r = 10.5 + (st.calm ? 0 : Math.sin(now / 170) * 1.2), mine = at[0].o === me, good = (S.d[id].ratio > 1) === mine; cx.beginPath(); cx.arc(x, y, r, 0, 7); cx.fillStyle = mine || S.d[id].o === me ? (good ? '#2f7d4f' : WAR) : '#5b5348'; cx.fill(); cx.strokeStyle = IVORY; cx.lineWidth = 2; cx.stroke(); cx.lineWidth = 2; cx.beginPath(); cx.moveTo(x - 4.5, y - 4.5); cx.lineTo(x + 4.5, y + 4.5); cx.moveTo(x + 4.5, y - 4.5); cx.lineTo(x - 4.5, y + 4.5); cx.stroke(); }
  }
  const stackAt = (x, y) => { for (let i = stacks.length - 1; i >= 0; i--) { const s = stacks[i]; if (Math.abs(x - s.x) < s.w / 2 + 5 && Math.abs(y - s.y) < s.h / 2 + 5) return s.g; } return null; };
  const inBox = (a, b, c, d) => stacks.filter(s => s.g.o === me && s.x > Math.min(a, c) && s.x < Math.max(a, c) && s.y > Math.min(b, d) && s.y < Math.max(b, d)).flatMap(s => s.g.us.map(u => u.id));
  return { init, draw, rebuild, vis, fit, focusOn, zoom, pan, hit, toW, toS, stackAt, inBox, cam, st, setIcons, names(n) { const c = P.city.find(c => c.d === 'astana'); if (c.n !== n) { c.n = n; if (DATA_N) DATA_N.astana = n; Sim.D0.astana.n = n; dirty = true; } }, set(s, m) { S = s; me = m; DATA_N = DATA_N || Object.fromEntries(DATA.districts.map(d => [d.id, d.n])); rebuild(); }, touch(s) { if (s) soft = true; else dirty = true; }, pad(p) { pad = p; }, get size() { return [W, H]; }, col, mix };
})();
