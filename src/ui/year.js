// Итоги года и обучение первых десяти минут. Всё считается в браузере из того состояния, что уже есть у игрока,
// поэтому в игре по сети каждый видит свои итоги, а сервер ничего нового не присылает. Время не останавливают.
const Yearly = (() => {
  const SHOW = 40000, MAJOR = /^(Война|Восстание)!|присоединена|Победа|проект «Будущее»|новую область|независимост/;
  let base = null, data = null, until = 0, seen = -1, past = null; // past: итоги прошедших лет для спецвыпусков газеты
  const year = S => +Sim.iso(S).slice(0, 4);
  function snap(S, me) {
    const R = S.r[me], f = R.f || {}, al = Sim.alive(S);
    return {
      me, y: year(S), from: S.day, ev: [],
      rank: al.slice().sort((a, b) => Sim.score(S, b) - Sim.score(S, a)),
      v: { pop: f.pop || 0, net: f.net || 0, money: R.money, tech: Object.values(R.tech).reduce((a, b) => a + b, 0), n: f.n || 0, units: Sim.unitsOf(S, me).length, happy: R.happy, eco: R.eco, focus: R.foc.done.length }
    };
  }
  function collect(S, me) {
    for (const l of S.log) {
      if (l.d < base.from || l.k === 'b' || !(l.r.includes(me) || MAJOR.test(l.t))) continue;
      if (!base.ev.some(e => e.d === l.d && e.t === l.t)) base.ev.push({ d: l.d, t: l.t, w: (MAJOR.test(l.t) ? 2 : 0) + (l.r.includes(me) ? 1 : 0) });
    }
    if (base.ev.length > 60) base.ev = base.ev.sort((a, b) => b.w - a.w || b.d - a.d).slice(0, 40);
  }
  // итог за прошедший год: что изменилось, кто кого обошёл, главные события
  function sum(S, me, from) {
    const now = snap(S, me), a = base.v, z = now.v, was = base.rank, is = now.rank, at = (l, r) => l.indexOf(r);
    const both = is.filter(r => r !== me && at(was, r) >= 0);
    return {
      y: base.y, partial: base.from - from > 10, since: base.from,
      a, z, place: at(is, me) + 1, was: at(was, me) + 1, of: is.length,
      up: both.filter(r => at(was, r) > at(was, me) && at(is, r) < at(is, me)), // были позади, стали впереди
      down: both.filter(r => at(was, r) < at(was, me) && at(is, r) > at(is, me)),
      ev: base.ev.slice().sort((x, y) => y.w - x.w || y.d - x.d).slice(0, 5).sort((x, y) => x.d - y.d),
      top: [...is.slice(0, 5).map((r, i) => [r, i + 1]), ...(at(is, me) >= 5 ? [[me, at(is, me) + 1]] : [])].map(([r, p]) => [r, p, Sim.score(S, r)])
    };
  }
  function tick(S, me, on) {
    const R = S.r[me]; if (!R || !R.alive || !R.f) return;
    if (!base || base.me !== me || base.y > year(S)) { past = S.yh && S.yh.me === me ? S.yh.l.filter(d => d.y < year(S)) : []; base = S.yb && S.yb.me === me && S.yb.y === year(S) ? S.yb : snap(S, me); data = null; seen = -1; }
    if (S.day === seen) return; seen = S.day;
    if (year(S) !== base.y) {
      const jan = Math.round((Date.UTC(base.y, 0, 1) - Date.UTC(S.y0, 0, 1)) / 864e5), next = Math.round((Date.UTC(base.y + 1, 0, 1) - Date.UTC(S.y0, 0, 1)) / 864e5);
      base.ev = base.ev.filter(e => e.d < next); collect(S, me); base.ev = base.ev.filter(e => e.d < next);
      if (year(S) === base.y + 1) { const d = sum(S, me, Math.max(0, jan)); past = [...past.filter(x => x.y !== d.y), d].slice(-50); if (on) { data = d; until = performance.now() + SHOW; } }
      base = snap(S, me);
    } else collect(S, me);
    S.yb = base; S.yh = { me, l: past }; // сохраняется вместе с партией
  }
  // h — помощники интерфейса: числа, названия областей и даты
  function card(S, h) {
    if (data && performance.now() > until) data = null;
    if (!data) return '';
    const d = data, rows = [['Люди', 'pop', h.popT], ['Доход в день', 'net', h.n1], ['Казна', 'money', h.n0], ['Наука', 'tech', h.n0], ['Развитие', 'focus', h.n0], ['Районы', 'n', h.n0], ['Бригады', 'units', h.n0], ['Быт', 'happy', h.n0], ['Экология', 'eco', h.n0]]
      .map(([n, k, f]) => { const x = d.a[k], y = d.z[k], rel = (y - x) / Math.max(Math.abs(x), k === 'tech' || k === 'focus' || k === 'n' || k === 'units' ? 1 : 10); return { n, f, v: y - x, rel }; })
      .filter(r => /[1-9]/.test(r.f(Math.abs(r.v)))).sort((a, b) => Math.abs(b.rel) - Math.abs(a.rel)).slice(0, 4);
    const names = l => l.slice(0, 3).map(r => h.esc(S.r[r].s)).join(', ') + (l.length > 3 ? ` и ещё ${l.length - 3}` : '');
    return `<div class="yr" style="--c:var(--gold)"><p class="yk">Дала · спецвыпуск</p><p class="yt"><b>Итоги ${d.y} года</b>${d.partial ? `<small>с ${h.date(d.since)}</small>` : ''}<button class="x" data-a="yearx" aria-label="Закрыть">${h.x}</button></p>
      <p>Место <b>${d.place}</b> из ${d.of}${d.was !== d.place ? ` <span class="${d.place < d.was ? 'good' : 'bad'}">(было ${d.was})</span>` : ''}</p>
      ${rows.length ? `<p class="ych">${rows.map(r => `<span>${r.n} <b class="${r.v > 0 ? 'good' : 'bad'}">${r.v > 0 ? '+' : '−'}${r.f(Math.abs(r.v))}</b></span>`).join('')}</p>` : ''}
      ${d.up.length ? `<p class="bad">Обошли нас: ${names(d.up)}</p>` : ''}${d.down.length ? `<p class="good">Мы обошли: ${names(d.down)}</p>` : ''}
      ${d.ev.length ? `<ul>${d.ev.slice().sort((a, b) => b.w - a.w).slice(0, 3).sort((a, b) => a.d - b.d).map(e => `<li>${h.esc(e.t)}</li>`).join('')}</ul>` : ''}
      <div class="row"><button class="b s p" data-a="yearopen">Читать спецвыпуск</button><button class="b s" data-a="yearoff">Не показывать итоги</button></div></div>`;
  }
  // идущий год: от снимка на начало года до сегодняшнего дня
  const current = (S, me) => { const R = S.r[me]; if (!base || base.me !== me || !R || !R.alive || !R.f) return null; collect(S, me); return sum(S, me, base.from); };
  return { tick, card, current, history: () => past || [], close() { data = null; }, reset() { base = null; data = null; seen = -1; past = null; } };
})();

// Первые десять минут: по одной карточке в углу карты. Шаг закрывается сам, когда дело сделано; любой можно пропустить.
const Tutor = (() => {
  // [ключ, заголовок, что и зачем, раздел или '' (пауза) или null (только прочитать), сделано?]
  const STEPS = [
    ['look', 'Это твоя область', 'Сверху деньги, еда, топливо и люди. Наведи на значок: увидишь, из чего складывается число.', null],
    ['focus', 'Выбери шаг развития', 'Он бесплатный и даёт постоянную прибавку. Всегда держи один в работе.', 'focus', (S, me, R) => R.foc.cur || R.foc.done.length],
    ['sci', 'Начни исследование', 'Для денег бери «Промышленность». Наука идёт сама, пока идёт время.', 'sci', (S, me, R) => R.res || Object.values(R.tech).some(v => v > 2)],
    ['build', 'Построй что-нибудь', 'Завод даёт деньги, жильё улучшает быт. Выбери здание, потом район.', 'build', (S, me, R) => R.q.length || S.gb],
    ['dip', 'Предложи торговлю', 'Открой соседа с пометкой «Согласятся». Договор приносит доход каждый день.', 'dip', (S, me) => Sim.trades(S, me) > 0 || S.gt],
    ['time', 'Запусти время', 'Пробел ставит и снимает паузу, цифры меняют скорость.', '', S => S.day > 3],
    ['task', 'Возьми задание', 'Через две недели игры в разделе «Цели» появятся три задания с наградой.', 'win', (S, me, R) => R.mis && (R.mis.on.length || R.mis.n)],
    ['ask', 'Соседи будут просить', 'Просьбы приходят в «Соседи → Запросы». Помощь помнят, отказ тоже.', null],
    ['market', 'Купи долю в предприятии', 'Доля приносит деньги каждый день, а с большой долей и ресурсы.', 'market', (S, me) => S.gc || S.co.some(c => c.sh[me] && S.d[c.d].o !== me)],
    ['army', 'Если придётся воевать', 'Выбери свою бригаду на карте и потяни от неё стрелу к цели. Сначала загляни в «Армию».', 'army']
  ];
  function card(S, me, R, passed, x) {
    for (const s of STEPS) if (s[4] && s[4](S, me, R)) passed.add(s[0]);
    const i = STEPS.findIndex(s => !passed.has(s[0])); if (i < 0) return '';
    const [k, t, why, tab, done] = STEPS[i];
    const go = tab === null ? '' : tab === '' ? '<button class="b s p" data-a="pause">Пустить время</button>' : `<button class="b s p" data-a="tab" data-v="${tab}">Открыть</button>`;
    return `<div class="tt"><p class="th"><i></i><b>${t}</b><span class="mut">${i + 1} из ${STEPS.length}</span></p><p>${why}</p><div class="row">${go}<button class="b s${tab === null ? ' p' : ''}" data-a="tutnext" data-v="${k}">${done ? 'Пропустить шаг' : 'Понятно'}</button><button class="tsk" data-a="noguide">Пропустить обучение</button></div></div>`;
  }
  return { card };
})();
