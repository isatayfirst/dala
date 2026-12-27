// «Развитие»: каждая ветка — дерево, которое растёт снизу вверх. Пройденный шаг одевает свой сук листвой,
// незавершённые видны тонкими побегами, на макушке лежит золотое яйцо Самрука: награда за всю ветку.
const Grow = (() => {
  let u = null, fb = null, forkAsk = '', shown = ''; // forkAsk: развилку берём со второго нажатия; shown: ветка, к которой на телефоне уже подъехали
  const list = () => Sim.focusList(u.me), nm = F => `«${u.esc(F.n)}»`;
  const state = F => { const R = u.R; return R.foc.done.includes(F.id) ? 'done' : R.foc.cur === F.id ? 'cur' : Sim.focusShut(R, F) ? 'shut' : Sim.focusReady(R, F) ? 'ok' : 'lock'; };
  const gives = F => u.up1([u.modT(F.m).toLowerCase(), F.g ? u.fxT(F.g, 1) : '', F.b ? `постройка: ${u.low(DATA.buildings[F.b[1]].n)}` : '', F.u ? `${DATA.units[F.u[0]].n.toLowerCase()} ×${F.u[1]}` : ''].filter(Boolean).join(', '));

  // ---------- подсказка ----------
  // что значит каждый бонус
  const MODH = { money: 'все доходы области', food: 'урожай ферм', fuel: 'добыча нефти и газа', metal: 'добыча руды', energy: 'выработка станций', water: 'реки и водоводы', sci: 'скорость исследований', infl: 'копится быстрее: для договоров и агентов', mp: 'людей в армию больше', att: 'бригады бьют сильнее', def: 'бригады и районы держатся крепче', build: 'здания строятся быстрее', happy: 'к этому уровню тянется быт', eco: 'к этому уровню тянется природа', trade: 'доход торговли и продаж', spy: 'агентам чаще везёт', share: 'доли предприятий дешевле', army: 'набор и содержание бригад', speed: 'бригады ходят быстрее', loy: 'районы вернее, свои и взятые', cheap: 'здания стоят меньше', slot: 'ещё одна стройка одновременно', charm: 'соседи легче соглашаются', treaty: 'больше торговых договоров' };
  function tip(id) {
    const R = u.R, L = list(), F = L.find(x => x.id === id); if (!F) return '';
    const st = state(F), t = Sim.ftime(R, F), busy = R.foc.cur && st !== 'cur', need = (F.p || []).filter(p => !R.foc.done.includes(p)).map(p => nm(L.find(x => x.id === p))), other = F.ex && L.find(x => x.id === F.ex);
    const rows = Object.entries(F.m || {}).map(([k, v]) => [DATA.fmtMod(k, v), MODH[k] || '']).concat(Object.entries(F.g || {}).map(([k, v]) => [u.up1(u.fxT({ [k]: v }, 1)), 'сразу, один раз']), F.b ? [[DATA.buildings[F.b[1]].n, 'бесплатная постройка']] : [], F.u ? [[`${DATA.units[F.u[0]].n} ×${F.u[1]}`, 'бригады сразу в строю']] : []);
    const foot = st === 'done' ? 'Уже сделано' : st === 'cur' ? `Идёт сейчас: ещё ${t - R.foc.p} дн.` : st === 'shut' ? `Закрыто: выбран путь ${nm(other)}` : st === 'lock' ? `Сначала: ${need.join(F.any ? ' или ' : ' и ')}` : busy ? 'Откроется, когда закончишь текущий шаг' : other && !R.foc.done.includes(other.id) ? `Или это, или ${nm(other)}: второй путь закроется навсегда` : 'Нажми, чтобы начать';
    return `<div class="ftip ${st}"><div class="h">${FIcons.of(u.me, F)}<b>${u.esc(F.n)}<small>${st === 'done' ? 'навсегда' : `${t} дн.`}</small></b></div>${rows.map(([a, b]) => `<p><b>${a}</b><span>${b}</span></p>`).join('')}<div class="ft">${foot}</div></div>`;
  }

  // ---------- награда на макушке ----------
  function prize(k, left) {
    const S = u.S, me = u.me, A = DATA.rewards[k], L = DATA.special[me] || [], at = k === 'own' && Object.keys(S.d).find(d => (S.d[d].sp || []).some(q => q[0] === me)), mine = at && S.d[at].o === me, q = at && Sim.special(S.d[at].sp.find(q => q[0] === me));
    const [n, d] = k !== 'own' ? [A.n, u.up1(A.d)] : q ? [u.esc(q.n), `${u.modT(q.m)}. ${u.esc(Sim.D0[at].n)}`] : [A.n, L.map(u.spT).join(' или ') || A.d];
    const s = left ? `Награда за ветку, ещё ${left} ${u.plural(left, 'шаг', 'шага', 'шагов')}` : at && !mine ? 'Здание захвачено' : k === 'own' && !at ? 'Скоро построим' : 'Награда получена';
    return `<div class="prize${left ? '' : ' got'}" title="Награда за ветку, пройденную целиком"><svg class="egg" viewBox="0 0 48 60" aria-hidden="true"><path class="ns" d="M2 46c6 10 38 10 44 0l-5 11H7z"/><path class="yo" d="M24 3c11 0 18 17 18 29S34 53 24 53 6 44 6 32 13 3 24 3z"/><path class="gl" d="M17 13c-4 5-6 11-6 17"/></svg><p><em>${s}</em><b>${n}</b><span>${d}</span></p></div>`;
  }

  // ---------- дерево ----------
  // Узел: x, y — где на дереве сидит почка (в процентах), a…b — границы таблички, side — куда она смотрит от почки.
  const PAIR = [[37, 'l', 0, 37], [63, 'r', 63, 100]], mid = y => ({ x: 50, y, side: 'r', a: 50, b: 100 }), pair = (i, y) => ({ x: PAIR[i][0], y, side: PAIR[i][1], a: PAIR[i][2], b: PAIR[i][3] });
  const ONE = { at: [mid(92), pair(0, 75.5), pair(1, 75.5), mid(59), pair(0, 42.5), pair(1, 42.5), mid(24)], trunk: [{ x: 50, go: [0, 3, 6] }], and: [50, 75.5], or: [50, 42.5] };
  const down = (x, y, w) => ({ x, y, side: 'd', a: x - w / 2, b: x + w / 2 }), beside = y => ({ x: 33, y, side: 'r', a: 33, b: 66 });
  // «Свой путь»: два ствола из одной земли, макушка общая
  const OWN = { at: [beside(92.5), down(16, 59.5, 32), down(49.5, 59.5, 32), beside(41.5), beside(24.5), down(83.5, 78, 33), down(83.5, 48.8, 33), down(83.5, 19.5, 33)], trunk: [{ x: 33, go: [0, 3, 4] }, { x: 83.5, go: [5, 6, 7], top: 33 }], and: [33, 59.5] };
  // телефон: таблички парных шагов висят под почками, ростки «Своего пути» стоят друг над другом
  const hang = (i, y) => down(i ? 76.5 : 23.5, y, 47), ONEP = { ...ONE, at: [mid(94), hang(0, 74), hang(1, 74), mid(59.5), hang(0, 39.5), hang(1, 39.5), mid(25)], and: [50, 74], or: [50, 39.5] };
  const OWNP = { at: [mid(95), hang(0, 81), hang(1, 81), mid(71), mid(60), mid(43), mid(32), mid(21)], trunk: [{ x: 50, go: [0, 3, 4] }, { x: 50, go: [5, 6, 7], base: 49.5 }], and: [50, 81], gap: 51.5 };
  const bez = (p, t) => [0, 1].map(i => (1 - t) ** 3 * p[0][i] + 3 * (1 - t) ** 2 * t * p[1][i] + 3 * (1 - t) * t * t * p[2][i] + t ** 3 * p[3][i]);

  function tree(l, won, left) {
    const R = u.R, own = fb === 'own', ph = u.phone(), M = own ? ph ? OWNP : OWN : ph ? ONEP : ONE, st = l.map(state), on = i => st[i] === 'done', cls = i => on(i) ? 'on' : st[i] === 'cur' ? 'cur' : st[i] === 'ok' ? 'nx' : '';
    const rise = N => N.side === 'd' ? ph ? 5 : 9 : 6.5, segs = []; // [точки, вид, толщина]
    M.trunk.forEach((T, n) => {
      const top = own && ph && !n ? null : T.top ? [T.top, 16.6] : [T.x, 9]; let from = [T.x, T.base || 100];
      T.go.forEach((i, k) => { if (!l[i]) return; const N = M.at[i], to = [N.x, N.y], sway = (k % 2 ? -1 : 1) * 1.6, dy = to[1] - from[1]; segs.push([[from, [from[0] + sway, from[1] + dy * .35], [to[0] + sway, from[1] + dy * .65], to], cls(i), 3 - k, k ? T.go[k - 1] : -1]); from = to; });
      if (top) segs.push([[from, T.top ? [from[0] - 12, top[1]] : [from[0], from[1] - 6], T.top ? [top[0] + 12, top[1]] : [top[0], from[1] - 4], top], won ? 'on' : '', 1]);
    });
    l.forEach((F, i) => { // сучья к парным шагам отходят от ствола чуть ниже почки
      const N = M.at[i], T = M.trunk[0], drop = rise(N); if (M.trunk.some(T => T.go.includes(i))) return;
      segs.push([[[T.x, N.y + drop], [T.x + (N.x - T.x) * .15, N.y + drop * .3], [T.x + (N.x - T.x) * .5, N.y], [N.x, N.y]], cls(i), 1]);
    });
    // до развилки ствол уже вырос, если вырос хотя бы один сук
    const stub = []; l.forEach((F, i) => { const T = M.trunk[0]; if (T.go.includes(i) || M.trunk.some(T => T.go.includes(i)) || !(on(i) || st[i] === 'cur')) return; const y0 = M.at[T.go[M.at[i].y > 55 ? 0 : 1]].y; stub.push([[[T.x, y0], [T.x, y0 - 2], [T.x, M.at[i].y + rise(M.at[i]) + 2], [T.x, M.at[i].y + rise(M.at[i])]], 'on', 2]); });
    const path = ([p, c, w]) => `<path class="${c} w${w}" pathLength="100" d="M${p[0]}C${p[1]} ${p[2]} ${p[3]}"/>`, all = segs.concat(stub), order = ['', 'nx', 'on', 'cur'];
    const leaves = all.filter(s => s[1] === 'on').flatMap(([p]) => [.2, .42, .64, .86].map((t, k) => { const [x, y] = bez(p, t), side = k % 2 ? 1 : -1; return `<i class="glf" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--a:${side > 0 ? 38 - k * 6 : 142 + k * 6}deg"></i>`; })).join('');
    const nodes = l.map((F, i) => {
      const N = M.at[i], s = st[i], t = Sim.ftime(R, F), wait = s === 'ok' && R.foc.cur, ask = forkAsk === F.id && s === 'ok' && !wait, o = F.ex && l.find(x => x.id === F.ex);
      const foot = s === 'cur' ? `<span class="pb"><u style="width:${Math.round(R.foc.p / t * 100)}%"></u></span><span>Растёт, ещё ${t - R.foc.p} дн.</span>` : ask ? `<span>Нажми ещё раз: ${nm(o)} закроется навсегда</span>` : s === 'ok' ? `<span>${wait ? 'Следующий' : 'Начать'}, ${t} дн.</span>` : '';
      return `<button class="nd ${s}${wait ? ' wait' : ''}${ask ? ' ask' : ''} ${N.side}" style="--x:${N.x}%;--y:${N.y}%;--l:${N.a}%;--r:${100 - N.b}%;--n:${i}" data-a="focus" data-v="${F.id}" data-tip="f:${F.id}" aria-disabled="${s !== 'ok' || !!wait}">${s === 'done' ? WREATH : ''}<i class="gbud">${FIcons.of(u.me, F)}</i><span class="gpl"><b>${u.esc(F.n)}</b><small>${gives(F)}</small>${foot}</span></button>`;
    }).join('');
    const tag = (p, i, a, t) => p && l[i] && l[i + 1] && !(on(i) && on(i + 1)) && ![st[i], st[i + 1]].includes('shut') ? `<em class="gor" style="left:${p[0]}%;top:${p[1]}%" title="${t}">${a}</em>` : '';
    const g = l.filter((F, i) => on(i)).length / Math.max(1, l.length);
    return `<div class="tree${own ? ' own' : ''}${won ? ' won' : ''}" data-b="${fb}" style="--g:${g.toFixed(2)}"><div class="crn" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${all.sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1])).map(path).join('')}</svg>${leaves}${prize(fb, left)}${nodes}${tag(M.and, 1, 'оба', 'Чтобы расти выше, нужны оба шага')}${tag(M.or, 4, 'или', 'Можно взять только один из двух шагов')}${M.gap ? `<p class="gap" style="top:${M.gap}%">Второй росток, его можно растить отдельно</p>` : ''}</div>`;
  }
  const WREATH = `<svg class="gwr" viewBox="0 0 80 80" aria-hidden="true">${[200, 236, 270, 304, 340, 20, 90, 160].map((a, i) => `<path class="${i % 2 ? 'b' : ''}" transform="rotate(${a} 40 40)" d="M60 40c5-8 13-8 19-1-6 8-14 8-19 1z"/>`).join('')}</svg>`;

  // ---------- раздел ----------
  function panel() {
    const R = u.R, L = list(), cur = R.foc.cur && L.find(F => F.id === R.foc.cur); if (!fb) fb = cur ? cur.br : 'e';
    const of = k => L.filter(F => F.br === k), got = k => of(k).filter(F => R.foc.done.includes(F.id)).length, all = k => Math.max(of(k).length - of(k).filter(F => F.ex).length / 2, got(k)); // из пары берётся один
    const rail = DATA.focusBranches.map(([k, n]) => { const g = got(k), a = all(k), now = cur && cur.br === k; return `<button data-a="fb" data-v="${k}" class="${fb === k ? 'on' : ''}${g >= a ? ' full' : ''}" title="${n}: пройдено ${g} из ${a}"${fb === k ? ' aria-current="true"' : ''}><i>${FIcons.branch(k)}</i><span>${n}</span><small>${Array.from({ length: a }, (_, i) => `<u class="${i < g ? 'f' : now && i === g ? 'c' : ''}"></u>`).join('')}</small></button>`; }).join('');
    const t = cur && Sim.ftime(R, cur), bn = k => DATA.focusBranches.find(b => b[0] === k)[1], free = L.some(F => Sim.focusReady(R, F));
    const soil = cur ? `<button class="soil" data-a="fb" data-v="${cur.br}" title="Показать на дереве"><i>${FIcons.of(u.me, cur)}</i><b>${u.esc(cur.n)}<small>${bn(cur.br)}</small></b><span class="pb"><u style="width:${Math.round(R.foc.p / t * 100)}%"></u></span><em>ещё ${t - R.foc.p} дн.</em></button>` : `<p class="soil no"><b>${free ? 'Сейчас ничего не растёт' : 'Всё выращено'}</b><span>${free ? 'Выбери золотой шаг на дереве' : 'Все ветки пройдены до конца'}</span></p>`;
    if (u.phone() && shown !== fb) { shown = fb; setTimeout(() => { const n = document.querySelector('#panel .tree .nd.cur') || document.querySelector('#panel .tree .nd.ok'); if (n) n.scrollIntoView({ block: 'center' }); }, 60); }
    const g = DATA.focusBranches.reduce((s, [k]) => s + got(k), 0), a = DATA.focusBranches.reduce((s, [k]) => s + all(k), 0);
    return ['Развитие', `<nav class="ftabs" aria-label="Ветки развития">${rail}</nav>${tree(of(fb), Sim.won(R, fb), Sim.won(R, fb) ? 0 : Math.max(1, all(fb) - got(fb)))}${soil}`, [['Пройдено', `${g} из ${a}`]]];
  }

  const A = {
    fb(d) { fb = d.v; forkAsk = ''; shown = ''; u.paint(1); },
    focus(d) {
      const R = u.R, F = list().find(x => x.id === d.v), o = F && F.ex && list().find(x => x.id === F.ex);
      if (o && state(F) === 'ok' && !R.foc.cur && !R.foc.done.includes(o.id) && forkAsk !== F.id) { forkAsk = F.id; u.say(`Нажми ещё раз: ${nm(o)} закроется навсегда`); return u.paint(1); }
      forkAsk = ''; u.go({ t: 'focus', f: d.v });
    }
  };
  return { attach(kit) { u = kit; }, A, panel, tip, reset() { fb = null; forkAsk = ''; }, closed() { shown = ''; } };
})();
