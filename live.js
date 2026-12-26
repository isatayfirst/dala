// Живая карта главного меню. Человек задержал мышь на области — камера наезжает на неё, страна вокруг темнеет,
// слева выходит титр с кнопкой игры. Само по себе ничего не двигается: всё начинается только с движения мыши.
const Live = (() => {
  const $ = id => document.getElementById(id), box = $('live'), body = document.body.classList;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DWELL = 300, CALM = 48, LEAVE = 350, WAY = 700, HOLD = 36; // мс и пиксели: задержка, «мышь стоит», уход, путь к кнопке, дрожание руки
  let ui = null, cur = null, at = null, cand = null, from = null, held = null, dwellT = 0, leaveT = 0, hideT = 0, diving = false, facts = {};
  const active = () => ui && !diving && !$('net').hidden && $('net').className.replace(' come', '') === 'home' && $('modal').hidden && !View.st.calm && !ui.phone();
  const owner = (x, y) => { const d = View.hit(x, y), S = View.g3.S; return d && S && S.d[d] ? S.d[d].o : null; };
  const noDwell = () => { clearTimeout(dwellT); dwellT = 0; cand = null; }, noLeave = () => { clearTimeout(leaveT); leaveT = 0; };

  // ---------- что написать об области ----------
  const RICH = { food: 'Хлеб и земля', oil: 'Нефть и газ', metal: 'Металл', coal: 'Уголь', uran: 'Уран', money: 'Деньги' };
  const HARD = [['Лёгкий старт', 'good'], ['Средний старт', ''], ['Трудный старт', 'bad']];
  function count(y) { // богатство — где доля в стране больше всего; сложность — люди, деньги, запасы и число соседей
    if (facts[y]) return facts[y]; const p = Sim.create({ y, me: null, diff: 1, seed: 11 }); Sim.tick(p); const ks = ['food', 'oil', 'metal', 'coal', 'uran'], rs = Object.keys(p.r), v = {}, all = {};
    for (const r of rs) { v[r] = { money: Math.max(0, p.r[r].f.net) }; for (const k of ks) v[r][k] = 0; }
    const nb = {}; for (const d in p.d) { const o = p.d[d].o; for (const k of ks) v[o][k] += Sim.D0[d][k] || 0; for (const n of Sim.M.nb[d]) if (p.d[n].o !== o) (nb[o] = nb[o] || new Set()).add(p.d[n].o); }
    for (const k in RICH) all[k] = rs.reduce((s, r) => s + v[r][k], 0) || 1;
    const pop = rs.reduce((s, r) => s + p.r[r].f.pop, 0), score = r => p.r[r].f.pop / pop + 2 * v[r].money / all.money + ['food', 'oil', 'metal'].reduce((s, k) => s + v[r][k] / all[k], 0) / 2 - (nb[r] ? nb[r].size : 0) * .01;
    const order = rs.slice().sort((a, b) => score(b) - score(a)), out = {};
    for (const r of rs) out[r] = { n: p.r[r].n, s: p.r[r].s, pop: p.r[r].f.pop, rich: RICH[Object.keys(RICH).sort((a, b) => v[r][b] / all[b] - v[r][a] / all[a])[0]], hard: Math.min(2, Math.floor(order.indexOf(r) / rs.length * 3)) };
    return facts[y] = out;
  }
  function title(o) {
    const c = ui.cfg(), q = count(c.y)[o], G = DATA.regions[o], ak = DATA.akimRows(o, `${c.y}-01-01`), first = q.n.startsWith('Область'), kind = '<small>Область</small>';
    const row = (k, v, cl = '') => `<div><dt>${k}</dt><dd class="${cl}">${v}</dd></div>`, words = q.s.split(/(?<=-)|\s+/);
    box.innerHTML = `<div class="card"><h2>${first ? kind : ''}${words.map((w, i) => `<span><b style="--i:${i}">${esc(w)}</b></span>`).join('')}${first ? '' : kind.replace('О', 'о')}</h2>
      <p>${esc(G.trait)}</p>
      <dl>${ak.map(a => row(ak.length > 1 ? `Аким, ${a[0] === 'Область' ? 'область' : esc(a[0])}` : 'Аким', esc(a[1]))).join('')}${row('Население', ui.popT(q.pop))}${row('Богатство', q.rich)}${row('Сложность', ...HARD[q.hard])}</dl>
      <button class="b p" data-live="play">Играть за эту область</button><p class="yr0">${c.y} год, соперники: ${esc(DATA.difficulty.find(d => d.id === c.diff).n.toLowerCase())}</p></div>`;
    box.hidden = false; const h = box.querySelector('h2'), big = Math.max(...[...h.querySelectorAll('b')].map(b => b.offsetWidth)), max = 36 * parseFloat(getComputedStyle(document.documentElement).fontSize);
    h.style.fontSize = parseFloat(getComputedStyle(h).fontSize) * Math.min(1.3, max / big) + 'px'; // самое длинное слово занимает всю ширину титра
  }

  // ---------- камера и свет ----------
  function show(o) {
    noDwell(); noLeave(); clearTimeout(hideT); cur = o; held = at && { ...at }; title(o); body.add('spot'); View.spot(o); View.glide(View.closeUp(o), 560, 'whip'); Sound.play('strike');
  }
  function release() {
    noDwell(); noLeave(); if (!cur) return; cur = held = null; body.remove('spot'); hideT = setTimeout(() => box.hidden = true, 320); View.spot(null); View.glide(View.whole(), 950, 'soft');
  }
  function stop(soft) { noDwell(); noLeave(); cur = held = null; diving = false; body.remove('spot', 'dive'); clearTimeout(hideT); if (soft) hideT = setTimeout(() => box.hidden = true, 320); else box.hidden = true; if (View.st.spot) View.spot(null); if (View.st.dawn) View.dawn(false); }
  function play() {
    if (!cur || diving) return; const o = cur; noDwell(); noLeave(); diving = true; const open = ui.quick(o);
    body.add('dive'); View.spot(null); View.dawn(true); const [x, y] = View.cityOf(View.g3.S.r[o].cap); View.glide({ x, y, k: Math.max(2.4, View.cam.k * 2) }, 900, 'soft');
    setTimeout(() => { if (diving) open(); }, 900);
  }

  // ---------- мышь ----------
  const gap = (r, x, y) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
  function move(e) {
    if (e.pointerType !== 'mouse' || !active()) return; const was = at, x = e.clientX, y = e.clientY; at = { x, y };
    if (e.target.closest('#live .card')) { noDwell(); noLeave(); held = null; return; }
    if (e.target.closest('.tile')) return release();
    const o = owner(x, y);
    if (cur) {
      if (held && Math.hypot(x - held.x, y - held.y) > HOLD) held = null; // камера уехала из-под мыши: пока рука не двинулась, область держим
      if (o === cur || held) { noLeave(); noDwell(); return; }
      const card = box.firstElementChild.getBoundingClientRect(), near = was && gap(card, x, y) < gap(card, was.x, was.y);
      if (near || !leaveT) { noLeave(); leaveT = setTimeout(release, near ? WAY : LEAVE); }
    }
    if (!o) return noDwell();
    if (o !== cand || Math.hypot(x - from.x, y - from.y) > CALM) { noDwell(); cand = o; from = { x, y }; dwellT = setTimeout(() => { const n = active() && owner(at.x, at.y); noDwell(); if (n && n !== cur) show(n); }, DWELL); }
  }
  document.addEventListener('pointermove', move);
  document.documentElement.addEventListener('pointerleave', () => { if (active()) release(); });
  document.addEventListener('click', e => { if (e.target.closest('[data-live=play]')) play(); });
  return { attach(x) { ui = x; }, stop, count };
})();
