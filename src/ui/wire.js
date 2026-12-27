// «Агенты»: чемоданчик радиста. На шкале приёмника вместо городов стоят области, экран показывает цель,
// шесть клавиш — шесть дел, стрелка прибора — шанс, а две катушки с плёнкой — две группы агентов.
const Wire = (() => {
  let u = null, key = '', shape = { r: null, d: '' };
  const SHORT = { lure: 'Переманить район', stir: 'Раздуть восстание', steal: 'Кража технологий' };
  const chance = (T, O) => Math.max(.12, Math.min(.95, O.p + (u.R.m.spy || 0) - (T.m.spy || 0) * .9)); // та же формула, что в sim.js
  const days = n => `${n} ${u.plural(n, 'день', 'дня', 'дней')}`;

  // почему приказ сейчас не отдать; пустая строка — можно
  function stop(k, r) {
    const { S, R, me } = u, O = DATA.ops[k];
    if (k === 'stir' && !Sim.stirAt(S, r)) return 'Там нет недовольных районов';
    if (k === 'lure' && Sim.locked(S, me, r)) return Sim.lockedT(S, me);
    if (R.ops.length >= 2) return 'Обе группы заняты';
    if (R.infl < O.c) return `Не хватает влияния: нужно ${O.c}`;
    return '';
  }
  // район у нашей границы, который держится слабее всех
  const weak = r => { const { S, me } = u; return Sim.own(S, r).filter(d => d !== S.r[r].cap && Sim.M.nb[d].some(n => S.d[n].o === me)).sort((a, b) => S.d[a].loy - S.d[b].loy)[0]; };
  function about(k, r, low) {
    const { S, esc, n0 } = u, hot = k === 'stir' && Sim.stirAt(S, r);
    if (hot) return hot.r ? `Повстанцы получат бригаду: ${esc(S.r[hot.r].s)}.` : `Район ${esc(Sim.D0[hot.d].n)} недоволен и быстрее дойдёт до восстания.`;
    if (k === 'lure') return !low ? 'Общей границы нет, переманить некого.' : S.d[low].loy < 35 ? `Готов уйти район ${esc(Sim.D0[low].n)}, лояльность ${n0(S.d[low].loy)}. Перейдёт к нам без войны.` : `Пока никто не готов: в районе ${esc(Sim.D0[low].n)} лояльность ${n0(S.d[low].loy)}, а нужна ниже 35.`;
    return DATA.ops[k].d;
  }

  // ---------- шкала ----------
  function dial(al, r) {
    const { S, sw, esc } = u, name = q => esc(S.r[q].s.replace(' Қазақстан', ' Қаз.'));
    return `<section class="wt-d" aria-label="Против кого"><div>${al.map(q => `<button class="${q === r ? 'on' : ''}" data-a="spyon" data-v="${q}" aria-pressed="${q === r}" title="${esc(S.r[q].s)}">${sw(q)}<span>${name(q)}</span></button>`).join('')}</div></section>`;
  }
  // ---------- экран: контур цели и метка слабого района ----------
  function scope(r, low) {
    const { S, R, me, esc, n0, sg } = u, T = S.r[r], rings = View.rings(r); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const g of rings) for (const [x, y] of g) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const W = 160, H = 160, k = Math.min(W * .86 / (x1 - x0 || 1), (H - 40) / (y1 - y0 || 1)), at = ([x, y]) => [(W / 2 + (x - (x0 + x1) / 2) * k).toFixed(1), (H / 2 - 8 + (y - (y0 + y1) / 2) * k).toFixed(1)];
    if (shape.r !== rings) shape = { r: rings, d: rings.map(g => `M${g.map(q => at(q).join(' ')).join('L')}Z`).join('') };
    const [bx, by] = low ? at(View.cityOf(low)) : [], ready = low && S.d[low].loy < 35, seen = (R.intel[r] || 0) - S.day, rel = Sim.rel(S, me, r);
    return `<section class="wt-s"><div class="wt-e"><svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${shape.d}"/>${low ? `<g class="${ready ? 'hot' : ''}" transform="translate(${bx} ${by})"><circle r="4"/><circle class="w" r="4"/></g>` : ''}</svg><i aria-hidden="true"></i><b>${esc(T.s)}</b></div>
      <dl><div><dt>Отношения</dt><dd>${sg(rel, n0)}</dd></div><div><dt>Слабый район</dt><dd>${low ? `${esc(Sim.D0[low].n)}, лояльность ${n0(S.d[low].loy)}` : 'нет общей границы'}</dd></div><div><dt>Разведданные</dt><dd>${seen > 0 ? `ещё ${days(Math.ceil(seen))}` : 'нет'}</dd></div></dl></section>`;
  }
  // ---------- приказ: прибор с шансом, что будет, красная кнопка ----------
  function order(k, r, low) {
    const { S, R, pc } = u, O = DATA.ops[k], p = chance(S.r[r], O), e = stop(k, r), ticks = [...Array(11)].map((_, i) => `<path d="M60 ${i % 5 ? 13 : 10}V18" transform="rotate(${i * 10 - 50} 60 66)"/>`).join('');
    return `<section class="wt-o"><div class="wt-m" title="Шанс успеха. Его поднимает наша разведка и снижает разведка соседа."><svg viewBox="0 0 120 74" aria-hidden="true"><path class="z" d="M23.200 35.100A48 48 0 0 1 51.700 18.700"/><path class="z g" d="M68.300 18.700A48 48 0 0 1 96.800 35.100"/>${ticks}<path class="n" d="M60 66V16" style="transform:rotate(${p * 100 - 50}deg)"/><circle cx="60" cy="66" r="6"/></svg><b>${pc(p)}</b><small>шанс</small></div>
      <div class="wt-t"><h3>${O.n}</h3><p>${about(k, r, low)}</p><small>${O.c} влияния, ${days(O.t)}</small></div>
      <button class="wt-go" data-a="op" data-v="${k}" ${e ? 'disabled' : ''}>${e || 'Отправить группу'}</button></section>`;
  }
  const keys = (k, r) => `<section class="wt-k" aria-label="Что делаем">${Object.entries(DATA.ops).map(([q, O]) => `<button class="${q === k ? 'on' : ''}${stop(q, r) ? ' dim' : ''}" data-a="wire" data-v="${q}" aria-pressed="${q === k}"><i></i>${u.ic('op_' + q)}<b>${SHORT[q] || O.n}</b><small>${u.pc(chance(u.S.r[r], O))}</small></button>`).join('')}</section>`;
  // ---------- две катушки ----------
  const deck = i => {
    const o = u.R.ops[i], O = o && DATA.ops[o.t], q = o ? Math.min(1, o.p / O.t) : 0, reel = v => `<i class="wt-r" style="--f:${v}"><u></u></i>`;
    return `<div class="${o ? 'run' : ''}"><span class="wt-p" aria-hidden="true">${reel(o ? 1 - q : 1)}<s></s>${reel(q)}</span><span class="wt-l">${o ? `<b>${O.n}</b><span>${u.esc(u.S.r[o.b].s)}</span><small>ещё ${days(Math.max(1, O.t - o.p))}</small>` : `<b>Группа ${i + 1}</b><span>Свободна, ждёт приказа</span>`}</span></div>`;
  };
  const decks = () => `<section class="wt-g" aria-label="Группы">${deck(0)}${deck(1)}<p>Если агентов поймают, отношения испортятся.</p></section>`;

  // r — выбранная область, al — все, против кого можно работать
  function panel(r, al) {
    const { S, R, n0 } = u, st = [['Влияние', n0(R.infl)], ['Группы заняты', `${R.ops.length} из 2`]];
    if (!r) return ['Агенты', `<section class="wt-d no"><p>В эфире тихо: все вокруг союзники.</p></section>${decks()}`, st];
    const k = DATA.ops[key] ? key : 'intel', low = weak(r);
    return ['Агенты', dial(al, r) + scope(r, low) + order(k, r, low) + keys(k, r) + decks(), st];
  }
  const A = { wire(d) { key = d.v; u.paint(1); } };
  return { attach(kit) { u = kit; }, A, panel, reset() { key = ''; } };
})();
