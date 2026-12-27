// Наступление и оборона: сбор бригад, операция из нескольких стрел, страницы «Наступление» и «Оборона», разбор боёв простыми словами.
// Правила и прогнозы живут в sim.js (стрелы: S.go, сбор: S.mu, охрана: R.gl), рисунок в render.js (st.draw — черновик операции, st.arrows — готовые стрелы, st.camp — места сбора).
const Front = (() => {
  let u = null, D = null, G = null, pick = false, arP = 0, muP = 0, thP = 0, dfT = 'foe', gdP = 0, mbP = 0;
  const V = () => View.st, S = () => u.S, me = () => u.me, R = () => u.R, nm = d => u.esc(Sim.D0[d].n);
  const RULE = { go: ['Идти дальше', 'Взяли район и сразу идём к следующему'], wait: ['Ждать меня', 'После каждого взятого района стрела ждёт приказа'], rest: ['Отдохнуть до 80%', 'Перед следующим районом бригады восстановят силы'] };
  const tone = c => c >= 85 ? 'good' : c >= 65 ? 'mid' : 'bad', word = c => c >= 85 ? 'Перевес у нас' : c >= 65 ? 'Силы почти равны' : 'Перевес у врага'; // сравнение сил, а не обещание победы: враг за время пути может подойти или ударить первым
  const enemies = () => Sim.enemies(S(), me()), can = d => { const o = S().d[d].o; return Sim.ally(S(), me(), o) || Sim.war(S(), me(), o); }, foe = d => !Sim.ally(S(), me(), S().d[d].o) || S().u.some(x => x.d === d && Sim.war(S(), me(), x.o));
  const TY = Object.keys(DATA.units), cnt = l => l.reduce((o, x) => (o[x.t] = (o[x.t] || 0) + 1, o), {}), total = o => Object.values(o).reduce((a, x) => a + x, 0), byId = l => S().u.filter(x => l.includes(x.id));
  const mix = o => TY.filter(t => o[t]).map(t => `<i class="mx" title="${DATA.units[t].n}">${u.ic(t)}${o[t]}</i>`).join(''); // состав значками
  const step = (t, v, max, k, all) => `<span class="stq" title="${DATA.units[t].n}: можно до ${max}">${u.ic(t)}<button data-a="fr" data-k="${k}" data-v="${t}" data-n="-1" aria-label="${DATA.units[t].n}: меньше" ${v < 1 ? 'disabled' : ''}>−</button><input type="number" inputmode="numeric" min="0" max="${max}" value="${v}" data-c="${k}" data-k="${t}" data-v="${v}" aria-label="${DATA.units[t].n}"><button data-a="fr" data-k="${k}" data-v="${t}" data-n="1" aria-label="${DATA.units[t].n}: больше" ${v >= max ? 'disabled' : ''}>+</button><small>${all}</small></span>`;
  const days = n => `${n} ${u.plural(n, 'день', 'дня', 'дней')}`, br = n => `${n} ${u.plural(n, 'бригада', 'бригады', 'бригад')}`;

  // Прогноз стрелы, которая бьёт по цели вместе с другими: до цели идёт сама, последний бой считаем общими силами
  function outlook(ids, all, path, o) {
    const F = Sim.outlook(S(), me(), ids, path, o); if (!F || all.length <= ids.length) return F; const J = Sim.outlook(S(), me(), all, path, o), a = F.steps[F.steps.length - 1], b = J.steps[J.steps.length - 1]; if (a.d !== b.d || b.chance === undefined) return F;
    F.steps[F.steps.length - 1] = b; const L = F.steps.filter(x => x.chance !== undefined); F.chance = Math.round(100 * L.reduce((k, x) => k * x.chance / 100, 1)); F.loss = L.reduce((k, x) => 1 - (1 - k) * (1 - x.loss), 0); F.days += b.days - (a.days || 0); F.bad = L.find(x => !x.win) || L.slice().sort((x, y) => x.chance - y.chance)[0]; F.win = L.every(x => x.win); return F;
  }

  // ---------- черновик операции ----------
  // D.A — стрелы: path — путь, fix — сколько каких бригад назначил игрок (пусто — делим сами), ids — кто пойдёт, fn — обманка, keep — охрана взятых районов, dl — через сколько дней после сбора
  const mk = o => ({ path: [], fix: null, ids: [], fn: 0, keep: 0, dl: 0, fd: 20, tac: null, rule: 'go', back: 30, ...o }), cur = () => D.A[D.cur], room = () => Sim.GO.max - Sim.arrows(S(), me()).length;
  function open(ids, o = {}) {
    if (!enemies().length) return u.say('Стрелы ведут по врагу. Сначала объяви войну', 1);
    if (R().gl === undefined && R().guard !== 0) u.go({ t: 'gl', v: 'cap' }, 1); // центр пустым не оставляем, пока игрок сам не решит иначе
    const pool = ids && ids.length ? ids : Sim.freeUnits(S(), me()).map(x => x.id); if (!pool.length) return u.say('Свободных бригад нет: все в охране, на сборе или уже наступают', 1);
    if (room() < 1) return u.say(`Больше ${Sim.GO.max} стрел сразу нельзя`, 1);
    u.clear(); close(); D = { pool, A: [mk()], cur: 0, style: 'fast', more: 0, to: null, ...o }; V().draw = D; D.key = ''; calc(); u.paint(1);
    const land = new Set(Object.keys(S().d).filter(d => (D.to ? S().d[d].o === D.to : Sim.war(S(), me(), S().d[d].o)) && Sim.M.nb[d].some(n => Sim.ally(S(), me(), S().d[n].o)))); if (land.size) View.focusOn([...land, ...new Set(byId(pool).map(x => x.d))], 1.2);
  }
  function close() { D = G = null; pick = false; V().draw = V().place = V().camp = null; View.touch(); }
  const on = () => !!D || pick || !!G;
  function share() { // раздать бригады стрелам: сначала назначенное игроком, остальное поровну между остальными (обманке вдвое меньше); каждой стреле ближайшие
    const us = byId(D.pool), left = cnt(us), W = D.A.map(a => a.fix ? { ...a.fix } : {}); D.has = { ...left };
    D.A.forEach((a, i) => { if (a.fix) for (const t of TY) { W[i][t] = a.fix[t] = Math.max(0, Math.min(a.fix[t] || 0, left[t] || 0)); left[t] = (left[t] || 0) - W[i][t]; } });
    const auto = D.A.map((a, i) => i).filter(i => !D.A[i].fix); if (auto.length) for (const t of TY) for (; left[t] > 0; left[t]--) { const i = auto.reduce((x, y) => total(W[y]) / (D.A[y].fn ? .5 : 1) < total(W[x]) / (D.A[x].fn ? .5 : 1) ? y : x); W[i][t] = (W[i][t] || 0) + 1; }
    D.free = left; for (const a of D.A) a.ids = []; const Q = us.slice(), at = a => a.path[0] || null, far = (x, d) => d ? Math.hypot(Sim.M.c[x.d][0] - Sim.M.c[d][0], Sim.M.c[x.d][1] - Sim.M.c[d][1]) : 1e6;
    while (Q.length) { let b = null, z = 1e9; D.A.forEach((a, i) => { for (const x of Q) if ((W[i][x.t] || 0) > 0) { const f = far(x, at(a)); if (f < z) { z = f; b = [i, x]; } } }); if (!b) break; W[b[0]][b[1].t]--; D.A[b[0]].ids.push(b[1].id); Q.splice(Q.indexOf(b[1]), 1); }
  }
  function calc() { // прогноз и подсветка; раз в день и после каждой правки
    if (G) return gcalc(); if (!D) return; const s = S(); D.pool = D.pool.filter(i => s.u.some(x => x.id === i && x.o === me())); if (!D.pool.length) { close(); return u.say('Бригад для операции не осталось', 1); }
    const key = [s.day, D.pool.length, D.cur, D.style, JSON.stringify(D.A, ['path', 'fix', ...TY, 'fn', 'keep', 'dl', 'fd', 'tac', 'rule', 'back'])].join('|'); if (key === D.key) return; D.key = key;
    for (const a of D.A) { const cut = a.path.findIndex(d => !can(d)); if (cut >= 0) a.path = a.path.slice(0, cut); if (a.fn) { const k = a.path.findIndex(foe); if (k >= 0) a.path = a.path.slice(0, k + 1); } } share();
    const goal = a => a.path[a.path.length - 1];
    for (const a of D.A) {
      const us = byId(a.ids), mates = D.A.filter(x => x !== a && !x.fn && x.path.length && x.ids.length), same = mates.filter(x => goal(x) === goal(a) && x.dl === a.dl); a.goals = mates.map(goal); a.hint = Sim.tacHint(s, me(), us, a.path, a.goals); a.use = a.fn ? '' : a.tac === null ? a.hint[0] : a.tac; a.err = ''; a.F = null; if (!a.path.length) continue;
      if (!us.length) { a.err = 'У стрелы нет бригад, добавь их кнопками «+»'; continue; } a.err = Sim.goWhy(s, me(), a.path); if (a.err || a.fn) continue;
      if (a.use) { const e = Sim.tacWhy(s, me(), us, a.path, a.use, a.goals); if (e) a.err = `${u.TACT[a.use][0]}: ${u.low(e)}`; } a.F = outlook(a.ids, a.ids.concat(...same.map(x => x.ids)), a.path, { tac: a.use, rule: a.rule, back: a.back, keep: a.keep });
    }
    const o = {}; for (const d in s.d) if (can(d)) o[d] = 1; V().place = o; View.touch();
  }
  function whole() { // вся операция: сколько стрел дойдёт, дни, потери, слабое место
    const L = D.A.filter(a => a.F), n = L.reduce((k, a) => k + a.ids.length, 0) || 1; return { L, ok: L.filter(a => a.F.win).length, days: Math.max(0, ...L.map(a => a.dl + a.F.days)), loss: L.reduce((k, a) => k + a.F.loss * a.ids.length, 0) / n, weak: L.find(a => !a.F.win), fake: D.A.filter(a => a.fn && a.path.length && a.ids.length).length };
  }
  // Готовые планы: стрелы уже нарисованы, дальше их можно править как обычные
  const TPL = { two: ['Клещи', 'Две стрелы зайдут с разных сторон и ударят вместе'], feint: ['Обманка и удар', 'Четверть бригад шумит в стороне, через 5 дней главные силы бьют по цели'], wide: ['Широкий фронт', 'По стреле на каждый участок границы'] };
  function template(k) {
    const s = S(), us = byId(D.pool), old = D.A.map(a => a.path[a.path.length - 1]).filter(d => d && foe(d)), foeR = D.to && Sim.war(s, me(), D.to) ? D.to : enemies()[0], t = old[old.length - 1] || D.goal || (S().d[S().r[foeR].cap].o === foeR ? S().r[foeR].cap : Sim.own(s, foeR)[0]), rim = Object.keys(s.d).filter(d => s.d[d].o === s.d[t].o && Sim.M.nb[d].some(n => Sim.ally(s, me(), s.d[n].o)));
    const L = k === 'two' ? Sim.flankPlan(s, me(), us, t, D.style) : k === 'feint' ? Sim.feintPlan(s, me(), us, t, D.style) : Sim.frontPlan(s, me(), us, rim, D.style); if (!L.length) return u.say(us.length < 2 ? 'Нужно хотя бы две бригады' : room() < 2 ? 'Для новых стрел нет места: отмени одну из прежних' : k === 'two' ? 'К этой цели ведёт один путь, с двух сторон не зайти' : k === 'feint' ? 'Для обманки нет второго участка границы' : 'К этой границе сейчас не подойти', 1);
    D.goal = t; D.A = L.map(q => mk({ path: q.path, fix: cnt(byId(q.ids)), fn: q.fn || 0, dl: q.dl || 0 })); D.cur = 0; calc(); u.paint(1); View.focusOn([...new Set(L.flatMap(q => q.path))], 1.4);
  }
  // ---------- сбор бригад ----------
  const reach = () => Sim.neighbours(S(), me()).filter(b => !Sim.musterWhy(S(), me(), b)).sort((a, b) => Sim.war(S(), me(), b) - Sim.war(S(), me(), a) || Sim.rel(S(), me(), a) - Sim.rel(S(), me(), b)), have = () => cnt(Sim.freeUnits(S(), me()));
  function gather(b) {
    if (R().gl === undefined && R().guard !== 0) u.go({ t: 'gl', v: 'cap' }, 1); const L = reach(), h = have(); if (!L.length) return u.say('Рядом нет области, к границе которой можно собраться', 1); if (!total(h)) return u.say('Свободных бригад нет: ослабь охрану на странице «Оборона» или набери новых', 1);
    u.clear(); close(); G = { b: L.includes(b) ? b : L[0], n: { ...h }, at: [], key: '' }; gcalc(); u.paint(1); look1();
  }
  const look1 = () => { const rim = Sim.edge(S(), me(), G.b); View.focusOn([...rim, ...Sim.own(S(), G.b).filter(d => Sim.M.nb[d].some(n => rim.includes(n)))], 1.2); };
  function gcalc() {
    const s = S(), h = have(), key = [s.day, G.b, JSON.stringify(G.n), G.at, JSON.stringify(h)].join('|'); if (key === G.key) return; if (!reach().includes(G.b)) { close(); return u.say('К этой области больше не подойти', 1); }
    G.key = key; for (const t of TY) G.n[t] = Math.max(0, Math.min(G.n[t] || 0, h[t] || 0)); const E = Sim.edge(s, me(), G.b); G.at = G.at.filter(d => E.includes(d)); G.P = Sim.musterPlan(s, me(), G.b, G.n, G.at); const o = {}; for (const d of [...E, ...Sim.own(s, G.b)]) o[d] = 1; V().place = o; V().camp = { b: G.b, pts: E.map(d => ({ d, n: G.P.L.filter(q => q.d === d).length, on: G.at.includes(d) })) }; View.touch();
  }
  function gbar() {
    const h = have(), P = G.P, war = Sim.war(S(), me(), G.b), all = total(G.n); return `<div class="dr1"><b>Собрать бригады</b><label class="gto">против <select data-c="frto" aria-label="Против какой области">${reach().map(b => `<option value="${b}" ${b === G.b ? 'selected' : ''}>${u.esc(S().r[b].s)}${Sim.war(S(), me(), b) ? ', воюем' : ''}</option>`).join('')}</select></label>${TY.filter(t => h[t]).map(t => step(t, G.n[t] || 0, h[t], 'gn', `из ${h[t]}`)).join('')}<span class="lnk"><button data-a="fr" data-k="gall" data-v="1">Все</button><button data-a="fr" data-k="gall" data-v="0">Никого</button></span></div>
      <p class="dsay">${P.L.length ? `Пойдут ${br(P.L.length)}. ${P.days ? `Первая дойдёт через ${days(Math.max(1, P.first))}, все через <b>${days(P.days)}</b>.` : 'Все уже на месте.'} ` : 'Выбери, сколько бригад позвать. '}${G.at.length ? 'Лишнее место сбора убери вторым нажатием.' : 'Места сбора выбраны сами. Можно нажать на свои районы у границы и указать точно.'}${war ? '' : ' Войны ещё нет: соберёмся и будем ждать.'}</p>
      <div class="dr1"><span class="mut">${G.at.length ? `Мест сбора: ${G.at.length}` : 'Другую область можно выбрать нажатием на карту'}</span><span class="dgo">${G.at.length ? '<button class="b s" data-a="fr" data-k="gauto">Места выбрать сами</button>' : ''}<button class="b s p" data-a="fr" data-k="ggo" ${all && P.L.length ? '' : 'disabled'}>Собрать</button><button class="b s" data-a="fr" data-k="off">Отмена</button></span></div>`;
  }
  // соединить последний шаг с нажатым районом: ближайший проход по своей и вражеской земле
  function link(a, b, ban) {
    const M = Sim.M, C = { [a]: 0 }, P = {}, Q = [a]; while (Q.length) { let i = 0; for (let k = 1; k < Q.length; k++) if (C[Q[k]] < C[Q[i]]) i = k; const x = Q.splice(i, 1)[0]; if (x === b) break; for (const n of M.nb[x]) { if (!can(n) || ban.includes(n) && n !== b) continue; const c = C[x] + (M.dist[x][n] || 60) * (foe(n) ? 1.5 : 1); if (C[n] === undefined || c < C[n]) { if (C[n] === undefined) Q.push(n); C[n] = c; P[n] = x; } } }
    if (C[b] === undefined) return null; const r = []; for (let x = b; x !== a; x = P[x]) r.unshift(x); return r;
  }
  function tap(h, right) { // нажатие по карте, пока рисуем
    if (pick) { if (h && S().d[h].o === me()) u.go({ t: 'must', d: h }); else if (h) u.say('Выбери свой район', 1); return u.paint(1); }
    if (G) { if (right || !h) return; if (Sim.edge(S(), me(), G.b).includes(h)) { const i = G.at.indexOf(h); if (i >= 0) G.at.splice(i, 1); else G.at.push(h); } else { const o = S().d[h].o; if (o === me()) return u.say('Этот район не у границы с выбранной областью', 1); const e = Sim.musterWhy(S(), me(), o); if (e) return u.say(e, 1); if (o === G.b) return; G.b = o; G.at = []; look1(); } u.snd(); calc(); return u.paint(1); }
    const a = cur(); if (right) { a.path = a.path.slice(0, -1); calc(); return u.paint(1); }
    if (!h) return; if (!can(h)) return u.say(`${Sim.D0[h].n}: с этой областью войны нет`, 1); const i = a.path.indexOf(h), us = byId(a.ids.length ? a.ids : D.pool);
    if (i >= 0) a.path = a.path.slice(0, i === a.path.length - 1 ? i : i + 1);
    else if (!a.path.length || a.fn) { const p = foe(h) ? Sim.aimPath(S(), me(), us, h, D.style) : [h]; if (!p) return u.say('Туда сейчас не пройти', 1); a.path = p; }
    else { const p = link(a.path[a.path.length - 1], h, a.path); if (!p) return u.say('Отсюда туда не пройти', 1); a.path = [...a.path, ...p].slice(0, Sim.GO.len); }
    u.snd(); calc(); u.paint(1);
  }
  function start() {
    if (!D) return; calc(); if (!D) return; const L = D.A.filter(a => a.path.length), bad = L.find(a => a.err || !a.path.some(foe)); if (!L.length) return u.say('Нажми на вражеский район, и появится стрела', 1); if (bad) { D.cur = D.A.indexOf(bad); return u.say(bad.err || 'Веди стрелу до вражеского района', 1); }
    const q = D, opt = a => ({ rule: a.rule, back: a.back, keep: a.keep, dl: a.dl, ...(a.fn ? { fn: 1, fd: a.fd } : {}) }); close();
    u.go({ t: 'go', k: 'op', arr: L.map(a => ({ ids: a.ids, path: a.path, tac: a.use, ...opt(a) })) });
    u.show('go');
  }
  function give(t, n) { // назначить текущей стреле n бригад вида t; если свободных нет, забираем у самой большой соседней
    const a = cur(), was = cnt(byId(a.ids)); n = Math.max(0, Math.min(n, D.has[t] || 0)); if (!a.fix) a.fix = was; const other = () => D.A.reduce((k, x) => k + (x !== a && x.fix ? x.fix[t] || 0 : 0), 0); let over = n + other() - (D.has[t] || 0);
    while (over-- > 0) { const x = D.A.filter(x => x !== a && x.fix && x.fix[t]).sort((p, q) => q.fix[t] - p.fix[t])[0]; if (!x) break; x.fix[t]--; } a.fix[t] = n; calc(); u.paint(1);
  }

  // ---------- прогноз словами ----------
  const spare = () => total(D.free) || D.A.length > 1;
  function advise(x, F, us, rule, more) { // совет к шагу стрелы: us — её бригады, more — есть ли откуда добавить
    const q = Sim.D0[x.d], fort = (S().d[x.d].b.base || 0) > 0 || 'cm'.includes(q.ter), art = us.filter(y => y.t === 'art').length / (us.length || 1), i = F.steps.indexOf(x), tired = i > 0 && F.steps[i - 1].left !== undefined && rule !== 'rest';
    if (x.win) return x.loss > .3 ? 'Возьмём, но дорого. Помогут артиллерия и «Осада».' : 'Хорошо, можно идти.';
    if (us.length <= x.foes && more) return 'Дай этой стреле больше бригад.'; if (tired) return 'К этому месту бригады устанут. Поставь «Отдохнуть до 80%» в настройках.'; if (fort && art < .2) return `${q.ter === 'c' ? 'Это город' : 'Это крепкое место'}: добавь артиллерию.`; if (more) return 'Дай этой стреле больше бригад.'; return 'Обойди этот район или ударь второй стрелой с другой стороны.';
  }
  function tip(d) {
    if (pick) return ''; if (G) { const E = Sim.edge(S(), me(), G.b), n = G.P.L.filter(q => q.d === d); return E.includes(d) ? `<div class="dtip"><b class="h">${nm(d)}</b><div class="row">${n.length ? `Здесь соберутся ${br(n.length)}, дойдут за ${days(Math.max(1, ...n.map(q => q.days)))}` : 'Сюда никто не идёт'}</div><div class="row">Нажми, чтобы ${G.at.includes(d) ? 'убрать место сбора' : 'собрать бригады здесь'}</div></div>` : S().d[d].o === G.b ? '' : ''; }
    if (!D) return ''; let F, x, w; for (const a of [cur(), ...D.A]) if (a.F && (x = a.F.steps.find(x => x.d === d))) { F = a.F; w = a; break; }
    const head = `<b class="h">${nm(d)}</b>`, who = `<div class="who">${u.sw(S().d[d].o)}${u.esc(S().r[S().d[d].o].s)}</div>`;
    if (x && x.chance !== undefined) return `<div class="dtip fct">${head}<div class="row2"><span class="pill ${tone(x.chance)}">${word(x.chance)}</span></div><div class="row">≈ ${days(Math.max(1, x.days))} боя, потери ≈ ${u.n0(x.loss * 100)}%, врагов: ${x.foes ? br(x.foes) : 'только гарнизон'}</div><div class="row">${advise(x, F, byId(w.ids), w.rule, spare())}</div></div>`;
    if (x && x.own) return `<div class="dtip">${head}<div class="row">Наша земля, пройдём за ${days(Math.max(1, x.days))}</div></div>`;
    if (x && x.off) return `<div class="dtip">${head}<div class="row">До этого района можем не дойти: сначала слабое место раньше</div></div>`;
    if (!can(d)) return `<div class="dtip">${head}${who}<div class="row">С этой областью войны нет, поэтому наши войска здесь не пройдут. Дорогу откроет союз с ней или война.</div></div>`; if (!foe(d)) return '';
    const E = S().u.filter(e => e.d === d && Sim.war(S(), me(), e.o)).length; return `<div class="dtip">${head}${who}<div class="row">${E ? `Стоят: ${br(E)}` : 'Стоит только гарнизон'}. ${u.up1(DATA.terrain[Sim.D0[d].ter].n.toLowerCase())}</div><div class="row">Нажми, чтобы ${cur().fn ? 'шуметь здесь' : 'вести стрелу сюда'}</div></div>`;
  }
  const tacOpts = (us, path, now, hint, mates) => (hint ? [`<option value="auto" ${now === null ? 'selected' : ''}>Тактика: сами, ${u.low(u.TACT[hint[0]][0])}</option>`] : []).concat(Object.entries(u.TACT).map(([k, [n]]) => { const e = Sim.tacWhy(S(), me(), us, path, k, mates); return `<option value="${k}" ${now === k ? 'selected' : ''} ${e && now !== k ? 'disabled' : ''}>${n}${e ? ` (${u.low(e)})` : ''}</option>`; })).join('');
  const opts = (l, cur) => l.map(([k, n]) => `<option value="${k}" ${String(cur) === String(k) ? 'selected' : ''}>${n}</option>`).join(''), BACK = [[0, 'Не отходить'], [30, 'Отход при 30%'], [50, 'Отход при 50%']], KEEP = [[0, 'Охрану не оставлять'], [1, 'Оставлять по 1 в районе'], [2, 'Оставлять по 2 в районе']], NOISE = Sim.FEINT.days.map(n => [n, `Шуметь ${n} дней`]), WHEN = [[0, 'Сразу после сбора'], ...[3, 5, 10, 15, 20, 30].map(n => [n, `Через ${n} ${n < 5 ? 'дня' : 'дней'} после сбора`])];
  function bar() { // полоса внизу, пока рисуем
    if (pick) { const n = (R().must || []).length; return `<div class="pkb">${u.ic('base')}<div><b>Держать обязательно</b><p>Нажимай на свои районы. Отмечено: ${n}</p></div><button class="b s p" data-a="fr" data-k="pickoff">Готово</button></div>`; }
    if (G) { gcalc(); return G ? gbar() : ''; } calc(); if (!D) return ''; const a = cur(), k = D.cur + 1, us = byId(a.ids), c = cnt(us), W = whole(), F = a.F, seg = (k, l, v) => `<span class="seg">${l.map(([x, n, t]) => `<button data-a="fr" data-k="${k}" data-v="${x}" class="${String(v) === String(x) ? 'on' : ''}" title="${t || ''}">${n}</button>`).join('')}</span>`;
    const tab = (x, i) => { const g = x.path.length ? nm(x.path[x.path.length - 1]) : 'новая'; return `<button class="at1${i === D.cur ? ' on' : ''}" data-a="fr" data-k="cur" data-v="${i}" title="${x.fn ? 'Обманка' : 'Удар'}: ${g}"><i class="num${x.fn ? ' fk' : ''}">${i + 1}</i><b>${g}</b><small>${x.fn ? 'обманка · ' : x.F ? x.F.win ? 'дойдёт · ' : 'задержат · ' : ''}${x.ids.length} бр.</small></button>`; };
    let say = '', cls = ''; if (a.err) { say = a.err; cls = 'bad'; } else if (!a.path.length) say = D.A.length > 1 ? `Стрела ${k}: нажми на вражеский район, куда ей идти.` : 'Нажми на вражеский район или город, путь найдётся сам. Дальше веди район за районом.';
    else if (a.fn) say = `<span class="pill fk">Обманка</span> ${br(us.length)} шумят у района ${nm(a.path[a.path.length - 1])}, делают короткие вылазки и отходят. Враг стянет сюда войска, если его разведка не раскроет обман.`;
    else if (F) { const w = F.bad; say = `${sayF(F, a.ids)} ${w && w.chance < 85 ? advise(w, F, us, a.rule, spare()) : ''}`; } else say = 'Веди стрелу дальше, до вражеского района.';
    const free = total(D.free), sum = D.A.length > 1 && W.L.length ? `<p class="dsum"><b>Вся операция:</b> <span class="pill ${W.weak ? 'bad' : 'good'}">дойдут ${W.ok} из ${W.L.length}</span> ≈ ${days(W.days)}, потери ≈ ${u.n0(W.loss * 100)}%.${W.weak ? ` <span class="warn">Стрела ${D.A.indexOf(W.weak) + 1} слабая. Добавь ей бригад или сделай её обманкой.</span>` : W.fake ? ' Обманка может увести часть врагов, в прогнозе этого нет.' : ' Слабых стрел нет.'}</p>` : '', ready = D.A.some(x => x.path.length) && !D.A.some(x => x.path.length && x.err);
    return `<div class="dr1 atr"><span class="ats">${D.A.map(tab).join('')}</span><button class="b s addar" data-a="fr" data-k="more1" ${D.A.length >= room() || D.pool.length <= D.A.length ? 'disabled' : ''} title="Ещё одно направление: удар или обманка">+ Ещё стрела</button><span class="tpl"><small>Готовый план:</small>${Object.entries(TPL).map(([k, [n, t]]) => `<button data-a="fr" data-k="tpl" data-v="${k}" title="${t}">${n}</button>`).join('')}</span></div>
      <div class="dr1 dtop"><p class="dsay ${cls}">${say}</p>${a.path.length || D.A.length > 1 ? `<span class="lnk">${a.path.length ? '<button data-a="fr" data-k="undo" title="Правая кнопка мыши делает то же">Убрать шаг</button>' : ''}${D.A.length > 1 ? '<button data-a="fr" data-k="del">Убрать стрелу</button>' : ''}</span>` : ''}</div>
      <div class="dr1">${seg('fn', [[0, 'Удар', 'Берёт районы и идёт до цели'], [1, 'Обманка', 'Шумит у границы, отвлекает врага и отходит']], a.fn)}${TY.filter(t => D.has[t]).map(t => step(t, c[t] || 0, D.has[t], 'n', `из ${D.has[t]}`)).join('') + (D.A.some(x => x.fix) ? `<span class="lnk"><button data-a="fr" data-k="even" title="Разделить бригады между стрелами заново">Поровну</button></span>` : '') + (free ? `<small class="mut">без дела: ${free}</small>` : '')}</div>
      <div class="dr1">${a.fn ? `<select data-c="frfd" aria-label="Сколько шуметь">${opts(NOISE, a.fd)}</select>` : `<select data-c="frkeep" aria-label="Охрана взятых районов" title="Столько бригад останется в каждом взятом районе, остальные пойдут дальше">${opts(KEEP, a.keep)}</select>`}<select data-c="frdl" aria-label="Когда начинать" title="Отсчёт идёт с дня, когда все стрелы собрались у границы">${opts(WHEN, a.dl)}</select>${a.fn ? '' : `<span class="lnk"><button data-a="fr" data-k="more" aria-expanded="${!!D.more}">${D.more ? 'Меньше настроек' : 'Ещё настройки'}</button></span>`}<span class="dgo"><button class="b s p" data-a="fr" data-k="start" ${ready ? '' : 'disabled'}>${D.A.length > 1 ? 'Начать операцию' : 'Начать'}</button><button class="b s" data-a="fr" data-k="off">Отмена</button></span></div>
      ${D.more && !a.fn ? `<div class="dr1"><select data-c="frtac" aria-label="Тактика" title="${u.esc(a.tac === null ? `Почему: ${a.hint[1]}` : u.TACT[a.use][1])}">${tacOpts(us, a.path, a.tac, a.hint, a.goals)}</select><select data-c="frrule" aria-label="После каждого района" title="${RULE[a.rule][1]}">${opts(Object.entries(RULE).map(([k, [n]]) => [k, n]), a.rule)}</select><select data-c="frback" aria-label="Когда отходить" title="Если состав бригад упадёт ниже, стрела сама отойдёт">${opts(BACK, a.back)}</select><select data-c="frway" aria-label="Как искать путь">${opts([['fast', 'Путь: короче'], ['care', 'Путь: в обход войск']], D.style)}</select></div>` : ''}${sum}`;
  }

  // ---------- один расчёт приказа для всех мест ----------
  // Табличка у стрелы: путь, перевес, где задержат, кто остаётся дома. Одна и та же при наведении, щелчке и пока тянем
  const brief = (F, ids) => Sim.brief(S(), me(), ids, F);
  const homeT = n => n ? `Дома ${n % 10 === 1 && n % 100 !== 11 ? 'останется' : 'останутся'} ${br(n)}` : 'Дома никого не останется';
  function plate(t, F, ids) {
    const B = brief(F, ids); if (!B) return ''; const row = (x, c = '') => `<div class="row${c}">${x}</div>`;
    return `<div class="dtip fct plate"><div class="pt"><b>${nm(t)}</b><span>${B.stop && B.stop !== t ? `до задержки ${days(B.days)}` : `путь ${days(B.days)}`}</span></div><div class="row2"><span class="pill ${B.tone}">${word(F.bad.chance)}</span></div>${B.stop ? row(`Задержат: ${nm(B.stop)}`, ' no') : ''}${B.race ? row(`Идём ${days(B.walk)}, враг может раньше занять ${nm(B.race)}`, ' no') : ''}${row(homeT(B.home), B.home ? '' : ' no')}</div>`;
  }
  function sayF(F, ids) { // то же одной строкой для полосы внизу
    const B = brief(F, ids); if (!B) return ''; return `<span class="pill ${B.tone}">${word(F.bad.chance)}</span> ${B.stop ? `Задержат: ${nm(B.stop)}, до него ≈ ${days(B.days)}.` : `≈ ${days(B.days)}, потери ≈ ${u.n0(F.loss * 100)}%.`}${B.race ? ` Враг может раньше занять ${nm(B.race)}.` : ''}`;
  }
  // Строка хода у идущей стрелы
  const WHO = { inf: 'мотострелки', art: 'артиллерия', arm: 'танки', air: 'дроны' };
  function going(a) {
    const P = Sim.arrowNow(S(), me(), a), t = Sim.D0[P.t].n, m = a.m || ''; if (a.st === 'done') return 'взяли, что дальше?'; if (a.st === 'back') return 'отходим'; if (a.st !== 'go' || a.ph === 'noise' || /^отдыхаем/.test(m)) return m;
    if (P.held) return `бой за ${Sim.D0[P.stage].n}, наступление задержано`; if (P.bt) { const E = explain(P.t), d = S().d[P.t]; return `бой за ${t}, ${S().day - (d.bs === undefined ? S().day : d.bs) + 1}-й день${E ? `: ${u.low(E.word)}` : ''}`; }
    if (P.at < P.n) return `подошли ${P.at} из ${P.n}, ${WHO[P.last.t]} через ${days(P.last.days)}`; return /^(готовы|ждём)/.test(m) ? m : a.ph === 'hit' ? `идём на ${t}` : 'все на месте, готовятся';
  }

  // ---------- готовые стрелы на карте ----------
  function together(ids, path, o) { const T = path[path.length - 1], pals = Sim.arrows(S(), me()).filter(x => !x.fn && x.st === 'go' && x.path[x.path.length - 1] === T).map(x => x.id); return outlook(ids, ids.concat(S().u.filter(x => x.o === me() && pals.includes(x.ar) && !ids.includes(x.id)).map(x => x.id)), path, o); } // новая стрела вместе с теми, что уже идут на эту цель
  const seen = {}; const look = a => { if (a.fn) return null; const T = a.path[a.path.length - 1], pals = Sim.arrows(S(), me()).filter(x => x.id !== a.id && !x.fn && x.st === 'go' && x.path[x.path.length - 1] === T).map(x => x.id), from = a.i ? a.path[a.i - 1] : a.base, way = a.path.slice(a.i), k = [S().day >> 1, a.i, a.st, a.tac, a.base, a.path, a.keep, a.rule, a.back, S().u.filter(x => x.ar === a.id).length, pals].join(), q = seen[a.id]; if (q && q.k === k) return q.F; const ids = S().u.filter(x => x.o === me() && x.ar === a.id).map(x => x.id), F = outlook(ids, a.st === 'go' ? ids.concat(S().u.filter(x => x.o === me() && pals.includes(x.ar)).map(x => x.id)) : ids, from && !foe(from) && way.length && Sim.M.nb[from].includes(way[0]) ? [from, ...way] : way, { tac: a.tac, rule: a.rule, back: a.back, keep: a.keep }); seen[a.id] = { k, F }; return F; };
  function sync() { if (!S() || !S().u || !R() || !R().alive) { V().arrows = null; return; } const L = Sim.arrows(S(), me()); V().arrows = L.length ? L.map((a, i) => { const F = a.st === 'done' ? null : look(a); return { id: a.id, say: going(a), stop: a.st === 'go' && F && !F.win ? F.bad.d : null, n: i + 1, base: a.base, path: a.path, i: a.i, tac: a.tac, st: a.st, fn: a.fn, tone: a.fn ? 'fake' : a.st === 'go' ? F ? tone(F.bad.chance) : 'good' : a.st === 'done' ? 'good' : 'off' }; }) : null; if (D) calc(); }

  // ---------- страницы армии ----------
  const ST = a => a.st === 'pause' ? ['На паузе', ''] : a.st === 'wait' ? ['Ждёт приказа', 'mid'] : a.st === 'done' ? ['Взят', 'good'] : a.st === 'back' ? ['Отходит', 'bad'] : a.ph === 'noise' ? ['Шумит', 'fk'] : a.ph === 'hit' ? ['Бой', 'mid'] : /^готовы/.test(a.m || '') ? ['Готова', 'good'] : ['Собирается', 'good'];
  function campOf(m) { // карточка сбора
    const us = Sim.musterIds(S(), me(), m), war = Sim.war(S(), me(), m.b), left = Math.ceil(Math.max(0, ...us.map(x => x.d === m.at[x.id] ? 0 : Sim.hike(S(), x, m.at[x.id])))), here = us.filter(x => x.d === m.at[x.id]).length, b = (k, x, cl = '') => `<button class="b s ${cl}" data-a="fr" data-k="${k}" data-v="${m.id}">${x}</button>`;
    return `<div class="it ar1"><header>${u.sw(m.b)}<b>Сбор: ${u.esc(S().r[m.b].s)}</b><span class="pill ${left ? 'mid' : 'good'}">${left ? `дойдут через ${days(left)}` : 'готовы'}</span><small>${mix(cnt(us))}</small></header><p>На месте ${here} из ${us.length}: ${[...new Set(us.map(x => m.at[x.id]))].map(nm).join(', ')}.</p><div class="acts">${war ? b('plan', 'Рисовать стрелы', 'p') : `<button class="b s p" data-a="dip" data-k="war" data-b="${m.b}">Объявить войну</button>`}${b('gmore', 'Позвать ещё')}${b('gsee', 'Показать')}${b('gdrop', 'Распустить')}</div></div>`;
  }
  function goBox() {
    const L = Sim.arrows(S(), me()), M = Sim.musters(S(), me()).filter(m => Sim.musterIds(S(), me(), m).length), free = Sim.freeUnits(S(), me()).length, war = enemies().length, tall = u.phone(), per = tall ? 9 : M.length ? 3 : 5, n = Math.max(1, Math.ceil(L.length / per)), mn = Math.max(1, Math.ceil(M.length / (tall ? 9 : 1))), hd = S().u.filter(x => x.o === me() && x.hd).length; arP = Math.max(0, Math.min(arP, n - 1)); muP = Math.max(0, Math.min(muP, mn - 1));
    const row = (a, i) => { const F = a.st === 'go' && look(a), [t, c] = ST(a), k = S().u.filter(x => x.o === me() && x.ar === a.id); return `<button class="it arl" data-a="or" data-k="sel" data-v="${a.id}" title="Показать на карте и изменить"><i class="num${a.fn ? ' fk' : ''}">${i + 1}</i><b>${a.fn ? 'Обманка: ' : ''}${nm(a.path[a.path.length - 1])}</b><span class="pill ${c}">${t}</span>${F && !F.win ? `<span class="bad" title="${nm(F.bad.d)}">задержат</span>` : ''}<small>${mix(cnt(k))}</small></button>`; };
    return u.bx('gos', 'Стрелы', `${L.length ? `<div class="ls">${L.slice(arP * per, arP * per + per).map((a, i) => row(a, arP * per + i)).join('')}</div>${u.pager('frp', arP, n)}` : war ? `<ol class="how1"><li><b>Выбери бригады.</b> Нажми на них${tall ? ' или обведи кнопкой «Обвести».' : ' или обведи мышью, держа Shift.'}</li><li><b>Тяни от них к врагу.</b> Как поведёшь, так они и пойдут.</li><li><b>Нажми на стрелу,</b> чтобы сделать её обманкой, усилить или отменить.</li></ol>` : '<p class="note">Стрелы ведут по врагу, а мы ни с кем не воюем. Войну объявляют в разделе «Соседи».</p>'}
      ${M.length ? `<div class="ls">${M.slice(muP * (tall ? 9 : 1), (muP + 1) * (tall ? 9 : 1)).map(campOf).join('')}</div>${u.pager('fup', muP, mn)}` : ''}
      <div class="tools">${war ? `<button class="b s p" data-a="or" data-k="all" ${free ? '' : 'disabled'}>Выбрать свободных: ${free}</button>` : ''}${hd ? `<button class="b s" data-a="fr" data-k="hd" title="Бригады, оставленные во взятых районах, станут свободны">Снять охрану взятых: ${hd}</button>` : ''}<span class="lnk pre"><small>Заранее:</small><button data-a="fr" data-k="gather" ${free ? '' : 'disabled'} title="Позвать бригады нужных видов к границе с областью">собрать у границы</button>${war ? `<button data-a="fr" data-k="new" ${free ? '' : 'disabled'} title="Клещи, обманка и удар, широкий фронт">готовые планы</button>` : ''}</span></div>`, L.length ? 'враг стрел не видит' : '');
  }
  function threats() { // чужие бригады у наших границ и что о них знает разведка: hit — удар, fake — обманка, no — приказа нет
    const s = S(), K = s.spot || Sim.spotFor(s, me()), T = {}; for (const x of s.u) if (Sim.war(s, me(), x.o)) for (const d of Sim.M.nb[x.d]) if (s.d[d].o === me()) { const k = d + x.o; (T[k] = T[k] || { d, o: x.o, n: 0 }).n++; }
    return Object.values(T).sort((a, b) => b.n - a.n).map(q => { const k = K.filter(x => x.o === q.o && x.t === q.d); return { ...q, k: k.some(x => !x.fn) ? 'hit' : k.length ? 'fake' : (R().intel || {})[q.o] > s.day ? 'no' : '' }; });
  }
  const SPOT = { hit: ['готовят удар', 'bad'], fake: ['это обманка', 'fk'], no: ['приказа бить нет', ''], '': ['удар или обманка?', ''] };
  const GLT = { none: ['Никого', 'Все бригады свободны'], cap: ['Центр', 'Только центр области'], 25: ['25%', ''], 50: ['50%', ''], 75: ['75%', ''], 100: ['Все', ''] };
  function defPage() {
    const s = S(), r = R(), gl = r.gl === undefined ? r.guard === 0 ? 'none' : 'cap' : r.gl, G = Sim.guardPlan(s, me(), gl), must = (r.must || []).filter(d => s.d[d].o === me()), thr = threats(), foeP = thr.length && dfT !== 'post', tper = u.phone() ? 30 : 3, tn = Math.max(1, Math.ceil(thr.length / tper)), per = u.phone() ? 30 : 10, n = Math.max(1, Math.ceil(G.posts.length / per)), mper = u.phone() ? 30 : 8, mn = Math.max(1, Math.ceil(must.length / mper)); gdP = Math.max(0, Math.min(gdP, n - 1)); mbP = Math.max(0, Math.min(mbP, mn - 1)); thP = Math.max(0, Math.min(thP, tn - 1));
    const two = thr.length && G.posts.length ? `<div class="tools"><div class="seg dft"><button data-a="fr" data-k="dft" data-v="foe" class="${foeP ? 'on' : ''}">Враг у границы: ${thr.length}</button><button data-a="fr" data-k="dft" data-v="post" class="${foeP ? '' : 'on'}">Посты: ${G.have} из ${G.need}</button></div>${foeP ? u.pager('ftp', thP, tn) : ''}</div>` : '';
    const back = r.back || 0;
    return u.bx('grd', 'Сколько районов охранять', `<div class="chs six">${Sim.GLS.map(v => { const q = Sim.guardPlan(s, me(), v); return u.cho(`data-a="fr" data-k="gl" data-v="${v}"`, String(gl) === String(v), GLT[v][0], q.need ? `нужно ${br(q.need)}` : 'без охраны'); }).join('')}</div><div class="mets">${u.met('В охране', G.have, G.all, G.have)}${u.met('В наступлении', G.go, G.all, G.go)}${u.met('Свободны', G.free, G.all, G.free)}</div><p class="note">${G.short ? `<span class="bad">Не хватает: ${br(G.short)}.</span> ${G.go ? 'Набери новых или сними бригады со стрел.' : 'Сначала закрыты центр, отмеченные районы и граница.'} <button class="b s" data-a="pg" data-t="army" data-v="hire">Набрать</button>` : gl === 'none' ? 'Никто не сторожит: враг может взять любой район без боя.' : 'Охрана не ходит в наступление. Первыми закрыты центр, отмеченные районы и граница, запас стоит в центре.'}</p>`, 'в каждом районе хотя бы одна бригада')
      + u.bx('mst', 'Держать обязательно', `<div class="tools"><button class="b s p" data-a="fr" data-k="pick">Отметить на карте</button>${must.length ? '' : '<span class="note">Сюда охрана придёт первой.</span>'}${u.pager('fmp', mbP, mn)}</div>${must.length ? `<div class="chips">${must.slice(mbP * mper, mbP * mper + mper).map(d => `<button class="b s" data-a="fr" data-k="must" data-v="${d}" title="Убрать отметку">${nm(d)} ×</button>`).join('')}</div>` : ''}`, must.length || '')
      + u.bx('rul', '', `<div class="rw"><p><b>Отходить при составе ниже</b><small>Бригада сама выйдет из боя, центр держат до конца</small></p><div class="seg">${[[0, 'Никогда'], [30, '30%'], [50, '50%']].map(([v, t]) => `<button data-a="ar" data-t="back" data-v="${v}" class="${back === v ? 'on' : ''}" aria-pressed="${back === v}">${t}</button>`).join('')}</div></div>`)
      + (foeP ? u.bx('pst thr2', two ? '' : 'Враг у границы', `${two}<div class="cards">${thr.slice(thP * tper, thP * tper + tper).map(q => `<button class="ps" data-a="dis" data-v="${q.d}" title="Отличить обманку от удара помогает «Разведка» в разделе «Агенты»"><b>${nm(q.d)}: ${br(q.n)}</b><small>${u.esc(S().r[q.o].s)}, <span class="${SPOT[q.k][1]}">${SPOT[q.k][0]}</span></small></button>`).join('')}</div>${two ? '' : u.pager('ftp', thP, tn)}`, two ? '' : thr.length) : G.posts.length ? u.bx('pst', two ? '' : 'Посты', `${two}<div class="cards">${G.posts.slice(gdP * per, gdP * per + per).map(p => `<button class="ps${p.u ? '' : ' no'}" data-a="dis" data-v="${p.d}"><b>${p.res ? 'Запас в центре' : nm(p.d)}</b><small>${p.u ? DATA.units[p.u.t].n + (p.u.d === p.d ? '' : ', идёт') : 'нет бригады'}</small></button>`).join('')}</div>${n > 1 ? u.pager('fgp', gdP, n) : ''}`, two ? '' : `закрыто ${G.have} из ${G.need}`) : '');
  }
  // ---------- бой простыми словами ----------
  const whyChips = E => `<div class="chips whyc">${E.good.map(x => `<span class="good">${x}</span>`).join('')}${E.bad.map(x => `<span class="bad">${x}</span>`).join('')}</div><p class="tipx"><b>Совет:</b> ${E.tip}</p>`;
  const mine = d => { const s = S(); return s.d[d].bt && (Sim.ally(s, me(), s.d[d].o) || s.u.some(x => x.path[0] === d && Sim.ally(s, me(), x.o) && Sim.war(s, x.o, s.d[d].o))); };
  const explain = d => mine(d) ? Sim.explain(S(), d, me()) : null;
  let fgP = 0; function fights() {
    const L = Object.keys(S().d).filter(mine).map(d => [d, Sim.explain(S(), d, me())]).filter(x => x[1]).sort((a, b) => a[1].k - b[1].k), per = u.phone() ? 20 : 1, n = Math.max(1, Math.ceil(L.length / per)); fgP = Math.max(0, Math.min(fgP, n - 1)); if (!L.length) return '';
    return u.bx('fgs', 'Наши бои', `<div class="ls">${L.slice(fgP * per, fgP * per + per).map(([d, E]) => `<div class="it fg1"><header><b>${nm(d)}</b><span class="pill ${E.tone === 'up' ? 'good' : E.tone === 'dn' ? 'bad' : 'mid'}">${E.word}</span><small>${E.att ? 'наступаем' : 'обороняемся'}</small><button class="b s" data-a="fr" data-k="fight" data-v="${d}">Показать</button></header>${whyChips(E)}</div>`).join('')}</div>${n > 1 ? u.pager('ffp', fgP, n) : ''}`, L.length);
  }
  const A = {
    fr(d) {
      const id = +d.v;
      if (d.k === 'new') return open([...V().units]); if (d.k === 'gather') return gather(); if (d.k === 'off' || d.k === 'pickoff') { const p = pick ? 'def' : 'go'; close(); u.show(p); return u.paint(1); } if (d.k === 'start') return start(), u.paint(1); if (d.k === 'undo') return tap(null, 1);
      if (d.k === 'gn') { G.n[d.v] = (G.n[d.v] || 0) + +d.n; calc(); return u.paint(1); } if (d.k === 'gall') { G.n = id ? have() : {}; calc(); return u.paint(1); } if (d.k === 'gauto') { G.at = []; calc(); return u.paint(1); }
      if (d.k === 'ggo') { const q = G; close(); u.go({ t: 'mu', k: 'new', b: q.b, n: q.n, at: q.at }); u.show('go'); return u.paint(1); }
      if (d.k === 'n') return give(d.v, (cnt(byId(cur().ids))[d.v] || 0) + +d.n); if (d.k === 'even') { for (const a of D.A) a.fix = null; calc(); return u.paint(1); } if (d.k === 'cur') { D.cur = id; calc(); return u.paint(1); } if (d.k === 'tpl') return template(d.v);
      if (d.k === 'more1') { D.A.push(mk()); D.cur = D.A.length - 1; calc(); return u.paint(1); } if (d.k === 'del') { D.A.splice(D.cur, 1); D.cur = Math.max(0, D.cur - 1); calc(); return u.paint(1); }
      if (d.k === 'fn') { cur().fn = id; calc(); return u.paint(1); } if (d.k === 'more') { D.more = !D.more; return u.paint(1); } if (d.k === 'hd') { u.go({ t: 'hd' }); return u.paint(1); }
      if (['plan', 'gsee', 'gdrop', 'gmore'].includes(d.k)) { const m = Sim.musters(S(), me()).find(m => m.id === id); if (!m) return u.say('Этого сбора уже нет', 1); if (d.k === 'plan') return open(Sim.musterIds(S(), me(), m).map(x => x.id), { to: m.b }); if (d.k === 'gmore') return gather(m.b); if (d.k === 'gsee') return View.focusOn([...new Set(Object.values(m.at))], 1.4); u.go({ t: 'mu', k: 'drop', id }); return u.paint(1); }
      if (d.k === 'dft') { dfT = d.v; return u.paint(1); } 
      if (d.k === 'gl') { u.go({ t: 'gl', v: isNaN(id) ? d.v : id }); return u.paint(1); } if (d.k === 'must') { u.go({ t: 'must', d: d.v }); return u.paint(1); }
      if (d.k === 'pick') { u.clear(); pick = true; const o = {}; for (const q of Sim.own(S(), me())) o[q] = 1; V().place = o; View.touch(); View.reveal(Object.keys(o)); return u.paint(1); }
      if (d.k === 'fight') { u.sel(d.v); View.focusOn([d.v], 1); return; }
    },
    frp(d) { arP += +d.v; u.paint(1); }, fup(d) { muP += +d.v; u.paint(1); }, ftp(d) { thP += +d.v; u.paint(1); }, fgp(d) { gdP += +d.v; u.paint(1); }, fmp(d) { mbP += +d.v; u.paint(1); }, ffp(d) { fgP += +d.v; u.paint(1); }
  };
  function change(c, v, el) { // выпадающие списки
    const a = D && cur(), n = Math.round(+v) || 0; if (c === 'gn') { if (G) G.n[el.dataset.k] = n; } else if (c === 'n') { el.blur(); if (D) give(el.dataset.k, n); return; } else if (c === 'frto') { G.b = v; G.at = []; look1(); }
    else if (c === 'frtac') a.tac = v === 'auto' ? null : v; else if (c === 'frrule') a.rule = v; else if (c === 'frback') a.back = n; else if (c === 'frkeep') a.keep = n; else if (c === 'frfd') a.fd = n; else if (c === 'frdl') a.dl = n; else if (c === 'frway') { D.style = v; if (a.path.length) a.path = Sim.aimPath(S(), me(), byId(a.ids), a.path[a.path.length - 1], v) || a.path; }
    else if (/^ar/.test(c)) u.go({ t: 'go', k: 'set', id: +el.dataset.g, ...(c === 'artac' ? { tac: v } : c === 'arrule' ? { rule: v } : c === 'arkeep' ? { keep: n } : c === 'ardl' ? { dl: n } : c === 'arfd' ? { fd: n } : { back: n }) }); else return; el.blur(); calc(); u.paint(1);
  }
  const key = e => { if (!on()) return false; if (e.key === 'Escape') { const p = pick ? 'def' : 'go'; close(); u.show(p); u.paint(1); return true; } if (D && e.key === 'Enter') { start(); u.paint(1); return true; } if (G && e.key === 'Enter') { A.fr({ k: 'ggo' }); return true; } if (D && e.key === 'Backspace') { tap(null, 1); return true; } return false; };
  return { attach(x) { u = x; }, A, on, open, close, bar, tap, tip, sync, change, key, goBox, defPage, fights, explain, whyChips, tone, word, days, br, mix, cnt, TY, ST, KEEP, BACK, NOISE, WHEN, RULE, opts, tacOpts, advise, look, plate, sayF, going, together, link, can, foe, get draft() { return D; } };
})();
