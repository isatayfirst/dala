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
  function grow(to, still) { // дорисовать фигуру до новых значений
    cancelAnimationFrame(raf); const a = shown.slice(), t0 = performance.now(), p = document.querySelector('.hex .val'); if (!p) return;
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
  const skip = e => { if (!run) return; e.preventDefault(); e.stopPropagation(); if (e.repeat || e.type === 'keydown' && !/^(Enter|Escape| )$/.test(e.key)) return; run.skip = true; if (run.wake) run.wake(); };
  addEventListener('keydown', skip, true); $('draw').addEventListener('click', skip);
  return { hex, grow, draw, get on() { return !!run; } };
})();
