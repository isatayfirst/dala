// Общие стройки соседних областей: трасса, канал, ЛЭП. Платят пополам по дням, польза обеим. Война рушит, санкции и плохие отношения замораживают.
// S.jp — список строек {id, k, a, b, p (дни работы), done}. S.jpq — когда ИИ в следующий раз подумает о предложении игроку. Старые сохранения начинают с пустого.
const Joint = (() => {
  const T = { // c — взнос каждой стороны, t — дней стройки, m — бонус обеим, пока стройка работает
    road: { n: 'Трасса', low: 'трассу', ic: 'b:road', c: 60, t: 180, m: { money: .05 }, use: 'доход +5%' },
    canal: { n: 'Канал', low: 'канал', ic: 'b:water', c: 70, t: 270, m: { food: .12, water: .08 }, use: 'еда +12%, вода +8%' },
    line: { n: 'ЛЭП', low: 'ЛЭП', ic: 'b:tec', c: 60, t: 210, m: { energy: .1 }, use: 'свет +10%' }
  };
  const MAX = 2, COLD = -30, NEED = 10, CD = 90, FIRST = 120, EVERY = 240, QUIT = -8;
  const list = S => S.jp || (S.jp = []);
  const of = (S, id) => (S.jp || []).filter(j => j.a === id || j.b === id);
  const other = (j, id) => j.a === id ? j.b : j.a;
  // почему стройка сейчас стоит
  function hold(A, S, j) {
    if (A.sanc(S, j.a, j.b) || A.sanc(S, j.b, j.a)) return 'санкции между областями';
    if (A.rel(S, j.a, j.b) < COLD) return 'отношения слишком плохие';
    if (!j.done) { const d = T[j.k].c / T[j.k].t; for (const x of [j.a, j.b]) if (S.r[x].money < d) return `нет денег у области: ${S.r[x].s}`; }
    return '';
  }
  // можно ли вообще предложить
  function why(A, S, a, b, k) {
    const X = S.r[a], Y = S.r[b], J = T[k]; if (!J || a === b || !X || !Y || !Y.alive || !X.alive) return 'Так нельзя';
    if (X.out || Y.out || X.way || Y.way) return 'Сейчас не до строек';
    if (!A.neighbours(S, a).includes(b)) return 'Строить можно только с соседом';
    if (A.war(S, a, b)) return 'Идёт война';
    if (A.sanc(S, a, b) || A.sanc(S, b, a)) return 'Мешают санкции';
    for (const x of [a, b]) {
      const l = of(S, x); if (l.some(j => j.k === k)) return x === a ? 'У нас это уже есть' : 'У них это уже есть';
      if (l.length >= MAX) return x === a ? `У нас уже ${MAX} общие стройки` : `У них уже ${MAX} общие стройки`;
    }
    return '';
  }
  // что решит ИИ-сосед b на предложение от a: s >= 0 — согласен
  function mind(A, S, b, a, k) {
    const w = [['Отношения', Math.round(A.rel(S, a, b) / 2)]], add = (t, v) => { if (v) w.push([t, v]); };
    add('Торгуем', A.trade(S, a, b) ? 10 : 0); add('Союзники', A.ally(S, a, b) ? 20 : 0); add('Мирный договор', A.pact(S, a, b) ? 8 : 0);
    add('Память', Math.round(Neigh.mind(S, b, a) * .7)); add('Соперник', S.r[b].rival === a ? -20 : 0); add('Пустая казна', S.r[b].money < T[k].c / 2 ? -40 : 0);
    return { s: w.reduce((n, x) => n + x[1], 0) - NEED, why: w };
  }
  function start(A, S, a, b, k) {
    list(S).push({ id: S.oid++, k, a, b, p: 0 }); S.of = S.of.filter(o => !(o.t === 'joint' && why(A, S, o.a, o.b, o.k)));
    A.addRel(S, a, b, 6); Neigh.remember(A, S, a, b, 'road', 6); Neigh.remember(A, S, b, a, 'road', 6);
    A.log(S, `${S.r[a].s} и ${S.r[b].s} вместе строят ${T[k].low}`, 'd', [a, b]);
  }
  function drop(A, S, j) { S.jp = list(S).filter(x => x !== j); if (j.done) for (const x of [j.a, j.b]) A.recompute(S, x); }
  function cmd(A, S, id, c) {
    const no = m => ({ ok: 0, m }), yes = m => ({ ok: 1, m });
    if (c.c === 'quit') {
      const j = list(S).find(j => j.id === c.id && (j.a === id || j.b === id)); if (!j) return no('');
      const b = other(j, id); drop(A, S, j); A.addRel(S, id, b, QUIT); Neigh.remember(A, S, b, id, 'broke', QUIT);
      A.log(S, `${S.r[id].s} выходит из общей стройки: ${T[j.k].n} (${S.r[b].s})`, 'd', [id, b]); return yes('Вышли из стройки');
    }
    const b = c.b, k = c.k, e = why(A, S, id, b, k); if (e) return no(e);
    const R = S.r[id], cd = 'jt' + b; if ((R.cd[cd] || 0) > S.day) return no(`Спросить снова можно через ${R.cd[cd] - S.day} дн.`);
    if (S.of.some(o => o.t === 'joint' && [o.a, o.b].includes(id) && [o.a, o.b].includes(b))) return no('Предложение уже ждёт ответа');
    if (A.isHum(S, b)) { R.cd[cd] = S.day + 5; A.offer(S, 'joint', id, b, { k }); return yes('Предложение отправлено'); }
    R.cd[cd] = S.day + CD; if (mind(A, S, b, id, k).s < 0) return no(`${S.r[b].s}: сейчас не будем`);
    delete R.cd[cd]; start(A, S, id, b, k); return yes('Согласны, стройка началась');
  }
  function answer(A, S, id, o, c) {
    const gone = () => { S.of = S.of.filter(x => x !== o); };
    if (!c.y) { gone(); A.addRel(S, o.a, id, -3); A.log(S, `${S.r[id].s} отказывается строить ${T[o.k].low}`, 'd', [o.a]); return { ok: 1, m: 'Отказ отправлен' }; }
    const e = why(A, S, id, o.a, o.k); if (e) return { ok: 0, m: e };
    gone(); start(A, S, o.a, id, o.k); return { ok: 1, m: 'Стройка началась' };
  }
  // ИИ-сосед сам предлагает игроку (без случайностей мира)
  function ask(A, S, h) {
    if (S.of.some(o => o.t === 'joint' && o.b === h)) return;
    const l = []; for (const a of A.neighbours(S, h)) if (!A.isHum(S, a)) for (const k in T) if (!why(A, S, a, h, k)) { const s = mind(A, S, a, h, k).s; if (s >= 0) l.push({ a, k, s: s + (S.day + k.length * 13 + a.charCodeAt(0)) % 17 }); }
    l.sort((x, y) => y.s - x.s); if (l[0]) A.offer(S, 'joint', l[0].a, h, { k: l[0].k });
  }
  function day(A, S) {
    for (const j of (S.jp || []).slice()) {
      const X = S.r[j.a], Y = S.r[j.b], J = T[j.k];
      if (!X.alive || !Y.alive) { drop(A, S, j); continue; }
      if (A.war(S, j.a, j.b)) { drop(A, S, j); A.log(S, `Война разрушила общую стройку: ${J.n} (${X.s}, ${Y.s})`, 'w', [j.a, j.b]); continue; }
      const h = hold(A, S, j);
      if (j.done) { if (!!h !== !!j.off) { j.off = h ? 1 : 0; A.recompute(S, j.a); A.recompute(S, j.b); A.log(S, h ? `${J.n} не работает: ${h}` : `${J.n} снова работает`, 'd', [j.a, j.b]); } continue; }
      if (h) continue;
      X.money -= J.c / J.t; Y.money -= J.c / J.t; j.p++;
      if (j.p >= J.t) { j.done = 1; A.recompute(S, j.a); A.recompute(S, j.b); A.log(S, `Готово: ${J.n} (${X.s}, ${Y.s}), обеим ${J.use}`, 'g', [j.a, j.b]); }
    }
    for (const h of S.hum) {
      const R = S.r[h]; if (!R || !R.alive || R.out || R.way) continue;
      const q = S.jpq || (S.jpq = {}); if (q[h] === undefined) q[h] = S.day + FIRST;
      if (S.day >= q[h]) { q[h] = S.day + EVERY; ask(A, S, h); }
    }
  }
  // бонус области от готовых и работающих строек
  const bonus = (S, id, add) => { for (const j of S.jp || []) if (j.done && !j.off && (j.a === id || j.b === id)) add(T[j.k].m); };
  return { T, MAX, of, other, hold, why, mind, cmd, answer, day, bonus };
})();
if (typeof globalThis !== 'undefined') globalThis.Joint = Joint;
if (typeof module !== 'undefined') module.exports = Joint;
