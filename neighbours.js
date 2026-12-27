// Живые соседи: ИИ приходит с просьбами и сделками и помнит, как с ним обошлись. Благодарность и обида меняют его поведение, причина видна игроку.
// S.deeds['кто>кого'] — что помнит ИИ (помнят только ИИ, живые игроки решают сами). S.nbq — когда следующая просьба. Старые сохранения заводят всё с нуля. Случайность — Sim.rnd от своего зерна.
const Neigh = (() => {
  const FADE = 1095, CAP = 40, FIRST = 45, GAP = 75, SPREAD = 75, LIVE = 60, KIND = 18, COOL = 365;
  const D = {
    help: 'вы нам помогли', gift: 'вы прислали помощь', food: 'вы дали нам еду в засуху', sold: 'вы продали нам еду', money: 'вы выручили нас деньгами', road: 'общая стройка', sci: 'общая наука', sale: 'вы купили наше зерно', side: 'вы встали на нашу сторону', join: 'вы пошли с нами в войну',
    refuse: 'вы отказали в просьбе', ignore: 'вы не ответили на просьбу', war: 'вы на нас напали', sanc: 'вы ввели санкции', broke: 'вы разорвали договор', spy: 'вы засылали агентов', nojoin: 'вы не пошли с нами в войну', kept: 'вы торгуете с нашим соперником', against: 'вы приняли сторону нашего соперника'
  };
  const list = (S, who, about) => (S.deeds && S.deeds[who + '>' + about]) || [];
  const weight = (S, x) => x.v * Math.max(0, 1 - (S.day - x.d) / FADE);
  const mind = (S, who, about) => Math.round(Math.max(-CAP, Math.min(CAP, list(S, who, about).reduce((s, x) => s + weight(S, x), 0))));
  // самое весомое из того, что склоняет в эту же сторону
  function why(S, who, about) {
    const m = mind(S, who, about); if (!m) return '';
    const x = list(S, who, about).filter(x => x.v * m > 0).sort((a, b) => Math.abs(weight(S, b)) - Math.abs(weight(S, a)))[0]; return x && D[x.k] || '';
  }
  const label = (S, who, about) => { const m = mind(S, who, about); return Math.abs(m) < 5 ? '' : m > 0 ? (m >= KIND ? 'Благодарны' : 'Помнят добро') : (m <= -KIND ? 'Обижены' : 'Недовольны'); };
  function remember(A, S, who, about, k, v) {
    if (who === about || !S.r[who] || !S.r[about] || A.isHum(S, who) || !v) return;
    const l = (S.deeds || (S.deeds = {}))[who + '>' + about] || (S.deeds[who + '>' + about] = []); l.push({ k, v: Math.round(v), d: S.day }); if (l.length > 8) l.shift();
  }

  // ---------- просьбы ----------
  const price = (S, A, n, k) => Math.max(1, Math.round(n * A.PRICE.food * S.mk.food.p * k));
  // какая просьба сейчас уместна: у соседа есть чем объяснить, у игрока есть что дать
  const KINDS = {
    food: (A, S, a, h) => S.r[h].food >= 60 && { n: 40, p: price(S, A, 40, 1.2), w: S.r[a].food < 60 ? 4 : 1.5 },
    money: (A, S, a, h) => S.r[h].money >= 80 && { n: 50, w: S.r[a].money < 60 ? 4 : 1.5 },
    road: (A, S, a, h) => S.r[h].money >= 60 && S.r[a].money >= 40 && !S.r[h].tm.some(t => t.road) && // пока прежняя дорога действует, новую не просят
       { n: 60, w: 2 },
    sci: (A, S, a, h) => S.r[h].money >= 50 && S.r[a].money >= 40 && { n: 50, w: 1.5 },
    rival: (A, S, a, h) => { const x = S.r[a].rival; return x && x !== h && S.r[x] && S.r[x].alive && A.trade(S, h, x) && { n: 0, x, w: 3 }; },
    sale: (A, S, a, h) => S.r[a].food >= 90 && { n: 50, p: price(S, A, 50, .7), w: 2 }
  };
  const can = (A, S, h) => { const R = S.r[h]; return R && R.alive && !R.way && !R.out; };
  const friendly = (A, S, a, h) => !A.isHum(S, a) && S.r[a].alive && !S.r[a].way && !S.r[a].out && !A.war(S, a, h);
  function ask(A, S, h) {
    const r = { seed: [...h].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, ((S.s0 || S.seed) ^ S.day) >>> 0) }; // своё зерно: просьбы не сдвигают случайные события мира
    const l = A.neighbours(S, h).filter(a => friendly(A, S, a, h) && A.rel(S, a, h) > -40 && mind(S, a, h) > -KIND); if (!l.length) return false;
    const a = A.pick(r, l), pool = Object.entries(KINDS).map(([k, f]) => { const q = f(A, S, a, h); return q && { k, ...q }; }).filter(Boolean); if (!pool.length) return false;
    let x = A.rnd(r) * pool.reduce((s, q) => s + q.w, 0), i = 0; while (i < pool.length - 1 && (x -= pool[i].w) > 0) i++;
    const { w, ...q } = pool[i]; S.of.push({ id: S.oid++, t: 'nbr', a, b: h, ...q, e: S.day + LIVE }); return true;
  }
  function answer(A, S, h, o, c) {
    const a = o.a, H = S.r[h], B = S.r[a], no = m => ({ ok: 0, m }), done = m => { S.of = S.of.filter(x => x !== o); return { ok: 1, m }; };
    if (!B.alive || A.war(S, a, h)) { S.of = S.of.filter(x => x !== o); return no('Уже не актуально'); }
    const note = t => A.log(S, `${B.s}: ${t}`, 'd', [h, a]), feel = (rel, k, v) => { A.addRel(S, h, a, rel); remember(A, S, a, h, k, v); };
    const n = c.n === undefined ? (c.y ? 1 : 3) : c.n, refuse = () => { feel(-6, 'refuse', -12); note('получили отказ и запомнили это'); return done('Отказ отправлен'); };
    if (o.k === 'sale') {
      if (n !== 1) return done('');
      if (H.money < o.p) return no(`Нужно ${o.p} млрд ₸`); if (B.food < o.n) return no('У них уже нет этого зерна');
      H.money -= o.p; B.money += o.p; B.food -= o.n; H.food += o.n; feel(5, 'sale', 6); return done(`Куплено: еда ${o.n}`);
    }
    if (n === 3) return refuse();
    if (n !== 1 && !(n === 2 && ['food', 'money', 'road', 'rival'].includes(o.k))) return no('');
    if (o.k === 'food') {
      if (H.food < o.n) return no(`Нужно еды: ${o.n}`);
      if (n === 2) { const p = Math.min(o.p, Math.max(0, Math.floor(B.money))); if (p < o.p) return no('Им нечем платить: можно только подарить'); H.food -= o.n; B.food += o.n; B.money -= p; H.money += p; feel(4, 'sold', 5); return done(`Продано за ${p} млрд ₸`); }
      H.food -= o.n; B.food += o.n; feel(14, 'food', 20); note('благодарят за еду и не забудут этого'); return done('Еда отправлена');
    }
    if (o.k === 'money') {
      if (H.money < o.n) return no(`Нужно ${o.n} млрд ₸`);
      if (n === 2) { const r = A.helpSend(S, h, a, { g: 'money', n: o.n, loan: 1 }); if (!r.ok) return r; return done('Деньги даны в долг на два года с надбавкой'); }
      H.money -= o.n; B.money += o.n; feel(14, 'money', 20); note('благодарят за деньги и не забудут этого'); return done('Деньги отправлены');
    }
    if (o.k === 'road' || o.k === 'sci') {
      const all = o.k === 'road' && n === 2, cost = all ? o.n * 2 : o.n; if (H.money < cost) return no(`Нужно ${cost} млрд ₸`);
      H.money -= cost; if (!all) B.money -= Math.min(o.n, Math.max(0, B.money));
      const mod = (R, id, k, v, t) => { R.tm.push({ k, v, e: S.day + t, ...(o.k === 'road' && id === h ? { road: 1 } : {}) }); A.recompute(S, id); };
      if (o.k === 'road') { mod(H, h, 'money', all ? .08 : .05, FADE); mod(B, a, 'money', .05, FADE); feel(all ? 18 : 12, 'road', all ? 24 : 12); note(all ? 'дорогу построили за ваш счёт, там это ценят' : 'общая дорога открыта, доходы выросли у обеих областей'); return done('Дорога строится: доход выше на 3 года'); }
      mod(H, h, 'sci', .08, 730); mod(B, a, 'sci', .08, 730); feel(10, 'sci', 12); note('открыта общая лаборатория'); return done('Наука быстрее на 2 года');
    }
    if (o.k === 'rival') {
      const x = o.x; if (n === 2) { feel(-6, 'kept', -10); note('вы оставили торговлю с их соперником'); return done('Торговля сохранена'); }
      delete S.trade[A.key(h, x)]; feel(12, 'side', 20); A.addRel(S, h, x, -12); remember(A, S, x, h, 'against', -12); A.log(S, `${H.s} прекращает торговлю с областью ${A.nm(S, x)} по просьбе соседа (${B.s})`, 'd', [h, a, x]); return done('Торговля прекращена');
    }
    return no('');
  }

  // ---------- поведение: добро и обида видны в делах ----------
  function behave(A, S, h) {
    const cd = S.nbc || (S.nbc = {});
    for (const a of A.alive(S)) {
      if (a === h) continue; const k = a + '>' + h, m = mind(S, a, h);
      if (S.nsan && S.nsan[k] && m > -KIND / 2) { delete S.nsan[k]; delete S.sanc[k]; A.log(S, `${A.nm(S, a)} снимает санкции: обида забылась`, 'd', [a, h]); continue; }
      if (!friendly(A, S, a, h) || (cd[k] || 0) > S.day) continue;
      const B = S.r[a];
      if (m >= KIND && A.enemies(S, h).length && !A.enemies(S, h).some(e => A.ally(S, a, e)) && B.money >= 130) { const n = Math.min(60, Math.round(B.money * .15)); B.money -= n; S.r[h].money += n; cd[k] = S.day + COOL; A.log(S, `${A.nm(S, a)} присылает ${n} млрд ₸ на вашу войну: ${why(S, a, h)}`, 'g', [a, h]); return; }
      if (m >= KIND && !A.trade(S, a, h) && !A.sanc(S, h, a) && A.trades(S, a) < A.tradeCap(S, a)) { cd[k] = S.day + COOL; A.offer(S, 'trade', a, h); A.log(S, `${A.nm(S, a)} сама предлагает торговлю: ${why(S, a, h)}`, 'd', [a, h]); return; }
      if (m <= -KIND && !A.sanc(S, a, h) && !A.ally(S, a, h) && !A.enemies(S, a).length) { cd[k] = S.day + COOL; S.sanc[k] = 1; (S.nsan || (S.nsan = {}))[k] = 1; delete S.trade[A.key(a, h)]; A.addRel(S, a, h, -8); A.log(S, `${A.nm(S, a)} вводит санкции: ${why(S, a, h)}`, 'w', [a, h]); return; }
    }
  }
  function day(A, S) {
    for (const o of S.of.filter(o => o.t === 'nbr' && o.e <= S.day)) if (o.k !== 'sale' && S.r[o.a].alive && !A.war(S, o.a, o.b)) { A.addRel(S, o.a, o.b, -4); remember(A, S, o.a, o.b, 'ignore', -6); A.log(S, `Просьба осталась без ответа: ${A.nm(S, o.a)}`, 'd', [o.b]); }
    for (const h of S.hum) {
      if (!can(A, S, h)) continue;
      const q = S.nbq || (S.nbq = {}); if (q[h] === undefined) q[h] = S.day + FIRST;
      if (S.day >= q[h]) q[h] = S.day + (!S.of.some(o => o.t === 'nbr' && o.b === h) && ask(A, S, h) ? GAP + Math.floor(S.day * 7 % SPREAD) : 20);
      if (S.day % 30 === 0) behave(A, S, h);
    }
  }
  return { D, KIND, mind, why, label, remember, day, ask, answer };
})();
if (typeof globalThis !== 'undefined') globalThis.Neigh = Neigh;
if (typeof module !== 'undefined') module.exports = Neigh;
