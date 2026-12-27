// Задания области: у живого игрока до двух сразу, каждое выбирается из трёх. Выполняются сами, по ходу игры, награда приходит тоже сама.
// Всё лежит в S.r[область].mis, старые сохранения получают задания с первого же дня. Случайность — Sim.rnd от копии зерна: выбор заданий не сдвигает случайные события мира.
const Missions = (() => {
  const SLOTS = 2, WAIT = 30, AFTER = 90, DROP = 180, LIFE = 730, YEARS3 = 1095, HOLD = 90;
  const r10 = n => Math.round(n / 10) * 10, pct = v => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
  const income = S => R => Object.values(R.f.in || {}).reduce((a, b) => a + b, 0);
  const money = (A, S, id, k = 1) => ({ money: Math.min(500, Math.max(60, r10(income(S)(S.r[id]) * 40 * k))) });
  const mod = (k, v) => ({ mod: [k, v] });
  const TM = { money: 'доход', food: 'еда', happy: 'быт', trade: 'торговля', att: 'атака', sci: 'наука', build: 'стройка' };
  const levels = R => Object.values(R.tech).reduce((a, b) => a + b, 0);
  const built = R => (R.mis && R.mis.built) || 0;
  const loyalty = (A, S, id) => { const l = A.own(S, id); return l.reduce((a, d) => a + S.d[d].loy, 0) / (l.length || 1); };
  const taken = (A, S, id, m) => A.own(S, id).filter(d => !m.have.includes(d)).length;
  // fit — подходит ли задание сейчас (возвращает вес и цель), now — сколько сделано, need — сколько нужно.
  // hold — условие надо продержать HOLD дней. cat — из трёх предложенных двух из одной группы не бывает.
  const T = {
    grid: { cat: 'land', n: 'Свет с запасом', d: () => `Станции дают на 10% больше, чем нужно, ${HOLD} дней подряд.`, hold: 1, fit: (A, S, id, R) => R.f.enS < R.f.enD * 1.08 && { w: R.f.enR < 1 ? 4 : 1 }, ok: (A, S, id, R) => R.f.enS >= R.f.enD * 1.1, reward: () => mod('money', .06) },
    water: { cat: 'land', n: 'Вода без перебоев', d: () => `Воды на 10% больше, чем нужно, ${HOLD} дней подряд.`, hold: 1, fit: (A, S, id, R) => R.f.waS < R.f.waD * 1.08 && { w: R.f.waR < 1 ? 4 : 1 }, ok: (A, S, id, R) => R.f.waS >= R.f.waD * 1.1, reward: () => mod('food', .15) },
    happy: { cat: 'people', n: 'Жить лучше', d: m => `Поднять быт до ${m.to} и удержать ${HOLD} дней.`, hold: 1, fit: (A, S, id, R) => R.happy < 78 && { w: R.happy < 50 ? 4 : 1.5, to: Math.round(R.happy) + 8 }, ok: (A, S, id, R, m) => R.happy >= m.to, reward: () => ({ infl: 60 }) },
    eco: { cat: 'people', n: 'Чистый воздух', d: m => `Поднять экологию до ${m.to} и удержать ${HOLD} дней.`, hold: 1, fit: (A, S, id, R) => R.eco < 70 && { w: R.eco < 45 ? 4 : 1, to: Math.round(R.eco) + 8 }, ok: (A, S, id, R, m) => R.eco >= m.to, reward: () => mod('happy', 4) },
    loy: { cat: 'people', n: 'Свои люди', d: m => `Поднять среднюю лояльность районов до ${m.to} и удержать ${HOLD} дней.`, hold: 1, fit: (A, S, id) => { const v = loyalty(A, S, id); return v < 82 && { w: v < 65 ? 4 : 1, to: Math.round(v) + 7 }; }, ok: (A, S, id, R, m) => loyalty(A, S, id) >= m.to, reward: (A, S, id) => ({ infl: 30, ...money(A, S, id, .5) }) },
    build: { cat: 'econ', n: 'Большая стройка', d: m => `Достроить ${m.to} здания.`, fit: () => ({ w: 2, to: 4 }), now: (A, S, id, R, m) => built(R) - m.base, base: (A, S, id, R) => built(R), reward: (A, S, id) => money(A, S, id) },
    income: { cat: 'econ', n: 'Богаче прежнего', d: m => `Поднять доходы до ${m.to} млрд ₸ в день.`, fit: (A, S, id, R) => { const v = income(S)(R); return v > 0 && { w: 1.5, to: Math.round((v * 1.2 + .2) * 10) / 10 }; }, now: (A, S, id, R) => Math.round(income(S)(R) * 10) / 10, reward: () => ({ sci: 150 }) },
    shares: { cat: 'econ', n: 'Свои доли', d: m => `Иметь доли в ${m.to} предприятиях.`, fit: (A, S, id) => { const n = A.coCount(S, id); return n < 12 && { w: 1.5, to: n + 2 }; }, now: (A, S, id) => A.coCount(S, id), reward: (A, S, id) => money(A, S, id) },
    trade: { cat: 'dip', n: 'Торговые пути', d: m => `Иметь торговых договоров: ${m.to}.`, fit: (A, S, id) => { const n = A.trades(S, id), c = A.tradeCap(S, id); return n < c && { w: 2, to: Math.min(c, n + 2) }; }, now: (A, S, id) => A.trades(S, id), reward: () => mod('trade', .2) },
    friend: { cat: 'dip', n: 'Добрый сосед', d: (m, S) => `Отношения с областью «${S.r[m.x].s}» не хуже +30.`, fit: (A, S, id) => { const l = A.neighbours(S, id).filter(r => !A.war(S, id, r) && !A.ally(S, id, r) && A.rel(S, id, r) < 15 && A.rel(S, id, r) > -45); return l.length && { w: 2, to: 30, x: l[Math.floor(A.rnd(S.mis_r) * l.length)] }; }, now: (A, S, id, R, m) => Math.round(A.rel(S, id, m.x)), from: m => m.base, base: (A, S, id, R, m) => Math.round(A.rel(S, id, m.x)), lost: (A, S, m) => !S.r[m.x] || !S.r[m.x].alive, reward: (A, S, id) => ({ infl: 50, ...money(A, S, id, .5) }) },
    army: { cat: 'war', n: 'Крепкая армия', d: m => `Держать бригад: ${m.to}.`, fit: (A, S, id) => { const n = A.unitsOf(S, id).length, c = A.cap(S, id); return n + 2 <= c && { w: A.enemies(S, id).length ? 3 : 1.5, to: Math.min(c, n + 3) }; }, now: (A, S, id) => A.unitsOf(S, id).length, reward: (A, S, id) => ({ mp: Math.max(3, Math.round(A.mpCap(S, id) * .3)) }) },
    conquer: { cat: 'war', n: 'Наступление', d: m => `Взять новых районов: ${m.to}.`, fit: (A, S, id) => A.enemies(S, id).length && { w: 5, to: 3 }, now: (A, S, id, R, m) => taken(A, S, id, m), have: 1, reward: () => mod('att', .08) },
    tech: { cat: 'sci', n: 'Прорыв в науке', d: () => 'Изучить два шага науки.', fit: (A, S, id, R) => levels(R) <= 23 && { w: 1.5, to: 2 }, now: (A, S, id, R, m) => levels(R) - m.base, base: (A, S, id, R) => levels(R), reward: () => mod('sci', .12) },
    focus: { cat: 'sci', n: 'Курс развития', d: () => 'Пройти два шага в разделе «Развитие».', fit: (A, S, id, R) => R.foc.done.length + 2 <= A.focusList(id).length && { w: 1.5, to: 2 }, now: (A, S, id, R, m) => R.foc.done.length - m.base, base: (A, S, id, R) => R.foc.done.length, reward: (A, S, id) => ({ ...mod('build', .12), ...money(A, S, id, .4) }) }
  };
  const rewardText = q => [q.money && `${q.money} млрд ₸`, q.infl && `${q.infl} влияния`, q.sci && `${q.sci} науки`, q.mp && `${q.mp} тыс. призывников`, q.mod && `${TM[q.mod[0]]} ${q.mod[0] === 'happy' ? '+' + q.mod[1] : pct(q.mod[1])} на 3 года`].filter(Boolean).join(', ');
  const plays = (A, S, id) => { const R = S.r[id]; return R && R.alive && !R.way && !R.out && A.isHum(S, id) && R.f.in; };

  function offers(A, S, id) {
    S.mis_r = { seed: [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, (S.seed ^ S.day) >>> 0) };
    const R = S.r[id], M = R.mis, busy = M.on.map(m => T[m.k].cat), last = M.last || [];
    let pool = [];
    for (const k in T) { if (M.on.some(m => m.k === k)) continue; const q = T[k].fit(A, S, id, R); if (q) pool.push({ k, q, w: q.w * (busy.includes(T[k].cat) ? .3 : 1) * (last.includes(k) ? .25 : 1) }); }
    const out = [];
    while (out.length < 3 && pool.length) {
      let x = A.rnd(S.mis_r) * pool.reduce((s, p) => s + p.w, 0), i = 0; while (i < pool.length - 1 && (x -= pool[i].w) > 0) i++;
      const { k, q } = pool[i]; pool = pool.filter(p => T[p.k].cat !== T[k].cat);
      const m = { k, to: q.to, x: q.x }; m.q = T[k].reward(A, S, id); if (T[k].base) m.base = T[k].base(A, S, id, R, m); out.push(m);
    }
    delete S.mis_r;
    return out;
  }
  // сколько сделано: доля 0–1 и подпись
  function progress(A, S, id, m) {
    const G = T[m.k], R = S.r[id];
    if (G.hold) { const d = m.h || 0; return { v: d / HOLD, t: d ? `держим ${d} из ${HOLD} дней` : 'условие пока не выполнено' }; }
    const n = G.now(A, S, id, R, m), a = m.k === 'friend' ? m.base : 0;
    return { v: Math.max(0, Math.min(1, (n - a) / ((m.to - a) || 1))), t: m.k === 'income' || m.k === 'friend' ? `${n} из ${m.to}` : `${Math.max(0, n)} из ${m.to}` };
  }
  function give(A, S, id, m) {
    const R = S.r[id], q = m.q;
    if (q.money) R.money += q.money;
    if (q.infl) R.infl = Math.min(300, R.infl + q.infl);
    if (q.sci) R.sci = Math.min(400, R.sci + q.sci);
    if (q.mp) R.mp = Math.min(A.mpCap(S, id), R.mp + q.mp);
    if (q.mod) { R.tm.push({ k: q.mod[0], v: q.mod[1], e: S.day + YEARS3 }); A.recompute(S, id); }
  }
  function day(A, S) {
    for (const id of S.hum) {
      if (!plays(A, S, id)) continue;
      const R = S.r[id], M = R.mis || (R.mis = { on: [], off: null, next: S.day + 14, built: 0, n: 0 });
      for (const m of M.on.slice()) {
        const G = T[m.k]; if (G && G.hold) m.h = G.ok(A, S, id, R, m) ? (m.h || 0) + 1 : 0;
        const done = G && (G.hold ? m.h >= HOLD : G.now(A, S, id, R, m) >= m.to), dead = !G || G.lost && G.lost(A, S, m);
        if (!done && !dead && S.day < m.e) continue;
        M.on = M.on.filter(x => x !== m); M.next = Math.max(M.next, S.day + AFTER); if (!G) continue;
        M.last = [m.k, ...(M.last || [])].slice(0, 3);
        if (done) { M.n++; give(A, S, id, m); A.log(S, `Задание «${G.n}» выполнено. Награда: ${rewardText(m.q)}`, 'f', [id]); }
        else A.log(S, `Задание «${G.n}» не выполнено в срок`, 'f', [id]);
      }
      if (!M.off && M.on.length < SLOTS && S.day >= M.next) { const l = offers(A, S, id); if (l.length) { M.off = l; M.at = S.day; A.log(S, 'Новые задания области: выбери одно в разделе «Цели»', 'f', [id]); } else M.next = S.day + AFTER; }
      else if (M.off && S.day - M.at >= 365) M.off = null; // год не выбирали: положение изменилось, предложим заново
    }
  }
  function cmd(A, S, id, c) {
    const M = S.r[id].mis, no = m => ({ ok: 0, m }), yes = m => ({ ok: 1, m });
    if (!M || S.r[id].way) return no('');
    if (c.k === 'take') {
      const m = M.off && M.off[c.i]; if (!m) return no(''); if (M.on.length >= SLOTS) return no('Сначала закончи или брось одно задание');
      const G = T[m.k]; if (G.lost && G.lost(A, S, m)) { M.off = null; return no('Задание устарело'); }
      if (G.base) m.base = G.base(A, S, id, S.r[id], m); if (G.have) m.have = A.own(S, id);
      m.e = S.day + LIFE; M.on.push(m); M.off = null; M.next = S.day + WAIT; return yes(`Задание взято: ${G.n}`);
    }
    if (!M.on[c.i]) return no(''); const [m] = M.on.splice(c.i, 1); M.last = [m.k, ...(M.last || [])].slice(0, 3); M.next = Math.max(M.next, S.day + DROP); return yes('Задание брошено');
  }
  return { T, SLOTS, HOLD, LIFE, day, cmd, offers, progress, rewardText, built: R => { if (R.mis) R.mis.built = (R.mis.built || 0) + 1; } };
})();
if (typeof globalThis !== 'undefined') globalThis.Missions = Missions;
if (typeof module !== 'undefined') module.exports = Missions;
