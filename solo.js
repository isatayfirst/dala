// Одиночная игра: шестиугольник сильных сторон на плакате области и жребий перед партией.
const Solo = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- шестиугольник: шесть осей, значения от 0 до 1; при смене области фигура перетекает ----------
  const CX = 130, CY = 104, RAD = 74, dot = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [CX + Math.cos(a) * RAD * v, CY + Math.sin(a) * RAD * v]; };
  const ring = v => [0, 1, 2, 3, 4, 5].map(i => dot(i, Array.isArray(v) ? v[i] : v).map(n => n.toFixed(1)).join()).join(' ');
  let shown = [0, 0, 0, 0, 0, 0], raf = 0;
  function hex(rows) { // rows: [[название, доля]] или null, пока область неизвестна
    const top = rows ? rows.map(r => r[1]).sort((a, b) => b - a)[1] : 2, PUT = [[0, -9, 'middle'], [8, 0, 'start'], [8, 10, 'start'], [0, 19, 'middle'], [-8, 10, 'end'], [-8, 0, 'end']];
    const names = rows ? rows.map(([n, v], i) => { const [x, y] = dot(i, 1), [dx, dy, an] = PUT[i], w = n.split(' и '); return `<text x="${x + dx}" y="${y + dy}" text-anchor="${an}" class="${v >= top && v > .3 ? 'top' : ''}">${w.length > 1 ? `<tspan>${w[0]}</tspan><tspan x="${x + dx}" dy="14">и ${w[1]}</tspan>` : n}</text>`; }).join('') : `<text x="${CX}" y="${CY + 22}" text-anchor="middle" class="ask">?</text>`;
    return `<svg class="hex${rows ? '' : ' un'}" viewBox="0 0 260 208" role="img" aria-label="${rows ? rows.map(([n, v]) => `${n}: ${Math.round(v * 100)} из 100`).join(', ') : 'Пока неизвестно'}">${[1, .66, .33].map(v => `<polygon class="net" points="${ring(v)}"/>`).join('')}${[0, 1, 2].map(i => `<path class="net" d="M${dot(i, 1)}L${dot(i + 3, 1)}"/>`).join('')}<polygon class="val" points="${ring(shown)}"/>${names}</svg>`;
  }
  function grow(to, still, root = document.getElementById('start')) { // дорисовать фигуру до новых значений
    cancelAnimationFrame(raf); const a = shown.slice(), t0 = performance.now(), p = root.querySelector('.hex .val'); if (!p) return;
    const put = e => { shown = a.map((v, i) => v + (to[i] - v) * e); p.setAttribute('points', ring(shown)); }; if (still) return put(1);
    const step = now => { const t = Math.min(1, Math.max(0, (now - t0) / 480)); put(1 - Math.pow(1 - t, 3)); if (t < 1) raf = requestAnimationFrame(step); }; raf = requestAnimationFrame(step);
  }

  // ---------- жребий ----------
  // Свет бежит по карте, замедляется и встаёт на выпавшей области. Мир (load) собирается тем временем;
  // если он ещё не готов, свет бежит дальше. Когда область выбрана человеком, свет сразу загорается на ней.
  // o: { spin, pool, win, light(k) для View.spot, name(k) → [имя, подпись], load() → мир или обещание, zoom(мс) }
  let run = null;
  const wait = (ms, r) => new Promise(done => { if (r.skip) return done(); const t = setTimeout(done, ms); r.wake = () => { clearTimeout(t); done(); }; });
  function text(k, o, won) { const [n, s] = o.name(k), box = $('draw'); box.className = won ? 'won' : ''; box.querySelector('b').textContent = n; box.querySelector('p').textContent = won ? s : `Жребий: ${o.of}`; }
  async function draw(o) {
    const r = run = { skip: false, wake: null }, box = $('draw'), st = View.st; box.innerHTML = '<div><b></b><p></p></div><small>Нажми, чтобы пропустить</small>'; box.className = 'wait'; box.hidden = false; Object.assign(st, { hush: true, deep: .76, brisk: true });
    if (o.spin) View.spot(null); await wait(620, r); // меню разъезжаются, карта встаёт в центр
    let world = null, bad = null; const ready = Promise.resolve().then(o.load).then(w => { world = w; }, e => { bad = e; }); await wait(320, r);
    if (o.spin && !r.skip) {
      let last = null; const hop = async ms => { let k; do k = o.pool[Math.random() * o.pool.length | 0]; while (o.pool.length > 2 && (k === last || k === o.win)); last = k; View.spot(o.light(k)); text(k, o); Sound.play('hop'); await wait(ms, r); };
      const t0 = performance.now(), gone = () => performance.now() - t0; // по часам, а не по числу прыжков: на слабом компьютере жребий не тянется дольше
      while (!r.skip && gone() < 1050) await hop(80);
      while (!world && !bad && !r.skip) await hop(110);
      const t1 = gone(); for (let ms = 95; ms < 430 && !r.skip && gone() - t1 < 2300; ms *= 1.24) await hop(ms);
    }
    st.brisk = false; View.spot(o.light(o.win)); st.win = performance.now(); text(o.win, o, true); Sound.play('strike'); await Promise.all([ready, r.skip ? 0 : wait(o.spin ? 1250 : 750, r)]);
    if (!bad) { box.classList.add('go'); const ms = r.skip ? 650 : 1250; o.zoom(ms); await new Promise(f => setTimeout(f, ms - 60)); }
    box.hidden = true; Object.assign(st, { hush: false, deep: undefined, brisk: false, win: 0 }); run = null; if (bad) throw bad; return world;
  }
  // Общий жребий комнаты: сначала загораются области, выбранные самими игроками, потом свет бежит за каждого, кому место
  // выпадает. Порядок и победители пришли с сервера, прыжки света считаются от номера комнаты: у всех одно и то же.
  // o: { list: [{ key, n, you, rand, tag }], pool, seed, light, name, load, zoom }
  const GOLD = '230,177,74', IVORY = '236,236,224';
  async function lots(o) {
    const r = run = { skip: false, wake: null }, box = $('draw'), st = View.st, lit = new Map(); box.innerHTML = '<div><b></b><p></p></div><small>Нажми, чтобы пропустить</small>'; box.className = 'wait'; box.hidden = false;
    Object.assign(st, { hush: true, deep: .76, brisk: true, tags: [] }); View.spot(null); View.hold(null); let s = [...o.seed].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); const rnd = n => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) % n, put = (b, p, c) => { box.className = c; box.querySelector('b').textContent = b; box.querySelector('p').textContent = p; };
    await wait(900, r); const n = o.list.filter(p => p.rand).length, f = Math.min(1, 9 / (n * 1.9 || 1)), mine = o.list.find(p => p.you); let first = true;
    for (const p of o.list) {
      const free = o.pool.filter(k => !lit.has(o.light(k)) && k !== p.key);
      if (p.rand && free.length > 1 && !r.skip) {
        let last = null; const hop = async ms => { let k; do k = free[rnd(free.length)]; while (k === last); last = k; View.spot(o.light(k)); put(o.name(k), `Жребий: ${p.n}`, ''); Sound.play('hop'); await wait(ms, r); };
        const t0 = performance.now(), fast = first ? 1000 : 380 * f; while (!r.skip && performance.now() - t0 < fast) await hop(80);
        const t1 = performance.now(), slow = first ? 1900 : 1000 * f; for (let ms = 95; ms < (first ? 420 : 330) && !r.skip && performance.now() - t1 < slow; ms *= first ? 1.24 : 1.34) await hop(ms); first = false;
      }
      lit.set(o.light(p.key), p.you ? GOLD : p.col ? [1, 3, 5].map(i => parseInt(p.col.slice(i, i + 2), 16)).join() : IVORY); View.spot(null); View.hold(lit); st.tags = [...st.tags, { ...p.tag, at: performance.now() }]; put(o.name(p.key), p.you ? `${p.n}, это ты` : p.n, 'stop'); if (!r.skip) Sound.play(p.rand ? 'strike' : 'select'); await wait(p.rand ? 420 + 380 * f : 420, r);
    }
    const ready = o.load(); await wait(450, r);
    if (mine) { View.hold(new Map([[o.light(mine.key), GOLD]])); View.spot(o.light(mine.key)); st.tags = st.tags.filter(t => t.you); st.win = performance.now(); put(o.name(mine.key), 'Твоя земля', 'won'); Sound.play('strike'); await wait(1300, r); }
    try { await ready; box.classList.add('go'); st.tags = null; const ms = r.skip ? 650 : 1250; o.zoom(ms); await new Promise(f => setTimeout(f, ms - 60)); }
    finally { box.hidden = true; View.hold(null); View.spot(null); Object.assign(st, { hush: false, deep: undefined, brisk: false, win: 0, tags: null }); run = null; }
  }
  const skip = e => { if (!run) return; e.preventDefault(); e.stopPropagation(); if (e.repeat || e.type === 'keydown' && !/^(Enter|Escape| )$/.test(e.key)) return; run.skip = true; if (run.wake) run.wake(); };
  addEventListener('keydown', skip, true); $('draw').addEventListener('click', skip);
  return { hex, grow, draw, lots, get on() { return !!run; } };
})();
