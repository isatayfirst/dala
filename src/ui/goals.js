// Раздел «Победа»: по странице на каждый путь и общая таблица областей. Условия и подсчёт дней живут в sim.js (need, ways, progress).
const Goals = (() => {
  let u = null, pg = 0;
  const WAY = {
    dom: ['army', 'Армия', 'Объединение'], econ: ['money', 'Рынок', 'Победа на рынке'], peace: ['dip', 'Мир', 'Победа миром'], tech: ['sci', 'Наука', 'Победа наукой'], caps: ['region', 'Три столицы', 'Три столицы'], khan: ['win', 'Великий хан', 'Великий хан']
  };
  const yrs = d => { const y = d / 365; return `${u.n1(y)} ${Number.isInteger(y) ? u.plural(y, 'год', 'года', 'лет') : 'года'}`; };
  // как далеко область r на пути k: [доля 0–1, подпись, условие, что делать]
  function state(r, k, P = Sim.progress(u.S, r)) {
    const N = Sim.need(u.S), { pc, n0 } = u, hold = (d, D) => d ? `, держим ${yrs(d)} из ${D / 365}` : '';
    if (k === 'dom') return [P.domAll ? 1 : P.dom / N.dom, `${pc(P.dom)} из ${pc(N.dom)}`, `Вместе с союзом держать ${pc(N.dom)} жителей страны или остаться одним. Подчинённые области считаются наполовину.`];
    if (k === 'econ') return [P.econ >= N.econ ? .7 + .3 * P.econD / N.econD : .7 * P.econ / N.econ, `${pc(P.econ)} из ${pc(N.econ)}${hold(P.econD, N.econD)}`, `Владеть ${pc(N.econ)} предприятий страны по цене и удержать их ${N.econD / 365} ${u.plural(N.econD / 365, 'год', 'года', 'лет')} подряд.`];
    if (k === 'peace') return [P.peaceD ? .7 + .3 * P.peaceD / N.peaceD : .7 * P.calm / Math.max(1, P.others), `${P.calm} из ${P.others}${hold(P.peaceD, N.peaceD)}`, 'Договор или союз с каждой областью, быт от 70, экология от 45, ни одной войны. Так прожить три года, не раньше десятого года игры.'];
    if (k === 'tech') return [P.projOn ? .75 + .25 * P.proj / N.proj : .75 * P.tech / 25, P.projOn ? `проект ${pc(P.proj / N.proj)}` : `${P.tech} из 25`, 'Изучить все 25 шагов науки, потом запустить проект «Будущее» за 600 млрд ₸ и довести его до конца.'];
    if (k === 'caps') return [P.caps === 3 ? .7 + .3 * P.capD / N.capD : .7 * P.caps / 3, `${P.caps} из 3${hold(P.capD, N.capD)}`, `Самому держать три города (${Sim.CAPS.map(d => Sim.D0[d].n).join(', ')}) ${N.capD / 365} года подряд. Города союзников не считаются.`];
    return [P.khan >= P.khanN ? .7 + .3 * P.khanD / N.khanD : .7 * P.khan / P.khanN, `${P.khan} из ${P.khanN}${hold(P.khanD, N.khanD)}`, `Половина областей страны (сейчас ${P.khanN}) платит тебе дань ${N.khanD / 365} года подряд. Подчинять можно войной: потребуй дань вместо захвата.`];
  }
  const T = (heads, rows, per) => { const n = Math.max(1, Math.ceil(rows.length / per)); pg = Math.max(0, Math.min(pg, n - 1)); return `<table class="gt"><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr>${rows.slice(pg * per, pg * per + per).map(([r, i, ...c]) => `<tr class="${r === u.me ? 'me' : ''}"><td><i class="pl">${i}</i>${u.sw(r)} ${u.esc(u.S.r[r].s)}</td>${c.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table>${n > 1 ? u.pager('glp', pg, n) : ''}`; };
  const cut = (l, n) => l.length > n ? `${l.slice(0, n).join(', ')} +${l.length - n}` : l.join(', ') || '—';
  function table(k, al) {
    const { S, n0, n1, pc, popT, sg } = u, me = u.me, P = Object.fromEntries(al.map(r => [r, Sim.progress(S, r)])), un = r => Sim.unitsOf(S, r), fit = u.phone() ? [40, 40] : !k ? [17, 15] : k === 'caps' ? [10, 8] : [12, 10], per = al.length > fit[0] ? fit[1] : fit[0], name = r => u.esc(S.r[r].s), spy = r => r === me || Sim.ally(S, me, r) || (u.R.intel[r] || 0) > S.day;
    const by = f => al.slice().sort((a, b) => f(b) - f(a) || Sim.score(S, b) - Sim.score(S, a)), row = (l, f) => l.map((r, i) => [r, i + 1, ...f(r)]), day = d => d ? yrs(d) : '—';
    const force = r => { const l = un(r); return l.length ? pc(l.reduce((s, x) => s + Math.max(0, x.s), 0) / l.length / 100) : '—'; };
    if (k === 'dom') return T(['Область', 'Доля жителей', 'Районов', 'Бригад', 'Состав', 'Сила', 'Воюет с'], row(by(r => P[r].dom), r => [`<b>${pc(P[r].dom)}</b>`, S.r[r].f.n || 0, un(r).length, force(r), n0(Sim.strength(S, r)), cut(Sim.enemies(S, r).map(name), 1)]), per);
    if (k === 'econ') { const own = r => S.co.filter(c => c.sh[r] >= 10).length; return T(['Область', 'Доля рынка', 'Предприятий', 'Держит', 'Торговых договоров', 'Сила'], row(by(r => P[r].econ), r => [`<b>${pc(P[r].econ)}</b>`, own(r), day(P[r].econD), Sim.trades(S, r), n0(Sim.strength(S, r))]), per); }
    if (k === 'peace') return T(['Область', 'Мир с областями', 'Воюет с', 'Быт', 'Экология', 'Держит'], row(by(r => P[r].calm), r => [`<b>${P[r].calm} из ${P[r].others}</b>`, cut(Sim.enemies(S, r).map(name), 2), spy(r) ? n0(S.r[r].happy) : '?', spy(r) ? n0(S.r[r].eco) : '?', day(P[r].peaceD)]), per);
    if (k === 'tech') return T(['Область', 'Шагов', ...Object.values(DATA.tech).map(t => t.n), 'Проект'], row(by(r => P[r].tech + (P[r].projOn ? 25 : 0)), r => [`<b>${P[r].tech} из 25</b>`, ...Object.keys(DATA.tech).map(t => S.r[r].tech[t]), P[r].projOn ? pc(P[r].proj / Sim.NEED.proj) : '—']), per);
    if (k === 'caps') return T(['Область', 'Столиц', 'Какие', 'Держит', 'Бригад', 'Сила'], row(by(r => P[r].caps * 1e4 + Sim.strength(S, r)), r => [`<b>${P[r].caps}</b>`, cut(Sim.capsOf(S, r).map(d => Sim.D0[d].n), 3), day(P[r].capD), un(r).length, n0(Sim.strength(S, r))]), per);
    if (k === 'khan') return T(['Область', 'Платят дань', 'Кто', 'Держит', 'Бригад', 'Сила', 'Платит сама'], row(by(r => P[r].khan * 1e4 + Sim.strength(S, r)), r => [`<b>${P[r].khan}</b>`, cut(Sim.payers(S, r).map(name), 1), day(P[r].khanD), un(r).length, n0(Sim.strength(S, r)), S.r[r].lord ? name(S.r[r].lord) : '—']), per);
    return T(['Область', 'Очки', 'Люди', 'Районов', 'Бригад', 'Состав', 'Сила', 'Рынок', 'Наука', 'Союз'], row(by(r => Sim.score(S, r)), r => [`<b>${n0(Sim.score(S, r))}</b>`, popT(S.r[r].f.pop || 0), S.r[r].f.n || 0, un(r).length, force(r), n0(Sim.strength(S, r)), pc(P[r].econ), P[r].tech, S.r[r].bloc && S.bloc[S.r[r].bloc] ? u.esc(S.bloc[S.r[r].bloc].n) : '—']), per);
  }
  // страница «Задания»: что делаем и из чего выбрать. Правила в missions.js
  function tasks() {
    const { S, me } = u, R = u.R, M = R.mis || { on: [], off: null, next: 0, n: 0 }, G = Missions.T;
    const act = (m, i) => { const p = Missions.progress(Sim, S, me, m), g = G[m.k]; return `<div class="ms on"><b>${g.n}</b><p>${u.esc(g.d(m, S))}</p>${u.bar(p.v, 1)}<small>${p.t}, осталось ${u.n0(Math.max(0, m.e - S.day))} дн.</small><em>Награда: ${Missions.rewardText(m.q)}</em><button class="b s" data-a="mis" data-k="drop" data-v="${i}">Бросить</button></div>`; };
    const slot = `<div class="ms free"><p>Место свободно.${M.off ? ' Выбери задание ниже.' : ` Новые задания через ${u.n0(Math.max(1, M.next - S.day))} дн.`}</p></div>`;
    const off = m => { const g = G[m.k]; return `<button class="ms" data-a="mis" data-k="take" data-v="${M.off.indexOf(m)}"><b>${g.n}</b><p>${u.esc(g.d(m, S))}</p><em>Награда: ${Missions.rewardText(m.q)}</em><span class="b s p">Взять</span></button>`; };
    return u.bx('mis', 'Выполняем', `<div class="mscards two">${Array.from({ length: Missions.SLOTS }, (_, i) => M.on[i] ? act(M.on[i], i) : slot).join('')}</div>`, `выполнено: ${M.n}`)
      + (M.off && M.on.length < Missions.SLOTS ? u.bx('mis', 'Выбери одно', `<div class="mscards">${M.off.map(off).join('')}</div>`, `на каждое ${Missions.LIFE / 365} года`) : '');
  }
  function panel() {
    const { S, me } = u, W = Sim.ways(S), al = Sim.alive(S), k = u.pgs.win === 'task' && !u.R.alive ? (u.pgs.win = 'over') : u.pgs.win, all = al.slice().sort((a, b) => Sim.score(S, b) - Sim.score(S, a)), P = Sim.progress(S, me); if (k !== 'task' && k !== 'over' && k !== 'all' && !W.includes(k)) u.pgs.win = 'over';
    const lead = k => { const [r, v] = al.map(r => [r, state(r, k)]).sort((a, b) => b[1][0] - a[1][0])[0]; return [r, v]; }, now = u.pgs.win;
    const nav = u.pages('win', [...(u.R.alive ? [['task', 'Задания', u.R.mis && u.R.mis.off ? '!' : 0]] : []), ['over', 'Победа'], ...W.map(k => [k, WAY[k][1]]), ['all', 'Все области']]), head = [['Режим', Sim.conq(S) ? 'Завоевание' : 'Обычный'], ['Наше место', `${all.includes(me) ? all.indexOf(me) + 1 : '—'} из ${all.length}`], ['Подсчёт очков', `в ${S.y0 + Sim.NEED.years} году`]];
    let b; if (now === 'task') b = tasks(); else if (now === 'over') b = u.bx('ways2', 'Побеждает тот, кто первым пройдёт любой из путей', `<div class="cards">${W.map(k => { const [v, t] = state(me, k), [r, q] = lead(k); return `<button class="wy2" data-a="pg" data-t="win" data-v="${k}">${u.ic(WAY[k][0])}<b>${WAY[k][2]}</b><strong>${t}</strong>${u.bar(v, 1)}<p>${state(me, k)[2]}</p><small>${r === me ? '<span class="good">Мы впереди всех</span>' : `Впереди: ${u.sw(r)} ${u.esc(S.r[r].s)}, ${q[1]}`}</small></button>`; }).join('')}</div>`) + `<p class="note pgw">Нажми на путь: там подробная таблица по всем областям. Если за ${Sim.NEED.years} лет никто не победит, решат очки.</p>`;
    else if (now === 'all') b = u.bx('rank2', 'Все области', table('', al), `очки складываются из людей, дохода, науки и рынка`);
    else {
      const [v, t, d] = state(me, now), x = now === 'tech' && P.tech >= 25 && !P.projOn && u.R.alive ? '<button class="b p" data-a="proj">Запустить проект «Будущее»</button>' : '';
      const c3 = now === 'caps' ? `<div class="c3">${Sim.CAPS.map(d => { const o = S.d[d].o, g = S.u.filter(x => x.d === d && !Sim.war(S, x.o, o)).length; return `<button class="it" data-a="dis" data-v="${d}"><b>${u.esc(Sim.D0[d].n)}</b><small>${u.sw(o)} ${o === me ? 'наш' : u.esc(S.r[o].s)}, бригад: ${g}</small></button>`; }).join('')}</div>` : '';
      b = u.bx('goal1', WAY[now][2], `<div class="gl1">${u.ic(WAY[now][0])}<p>${d}</p><strong>${t}</strong>${u.bar(v, 1)}</div>${c3}${x}`) + u.bx('rank2', 'Все области на этом пути', table(now, al));
    }
    const end = S.win && (now === 'over' || now === 'task') ? '<button class="b p endb" data-a="ending">Итоги партии</button>' : '';
    return [now === 'task' ? 'Задания' : 'Как победить', nav + end + b, head];
  }
  const LAST = { dom: 'Страна объединена', econ: 'Победа на рынке', peace: 'Победа миром', tech: 'Победа наукой', caps: 'Три столицы в одних руках', khan: 'Великий хан всей степи', score: 'Время вышло' };
  return { attach(x) { u = x; }, panel, state, WAY, LAST, A: { glp(d) { pg += +d.v; u.paint(1); }, mis(d) { u.go({ t: 'mis', k: d.k, i: +d.v }); } }, reset() { pg = 0; } };
})();
