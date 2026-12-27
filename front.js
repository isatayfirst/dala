// Наступление и оборона: рисование стрел на карте, полоса внизу, страницы «Наступление» и «Оборона», разбор боёв простыми словами.
// Правила и прогнозы живут в sim.js (стрелы: S.go, охрана: R.gl), рисунок стрел в render.js (st.draw — черновик, st.arrows — готовые).
const Front = (() => {
  let u = null, D = null, pick = false, arP = 0, gdP = 0, mbP = 0;
  const V = () => View.st, S = () => u.S, me = () => u.me, R = () => u.R, nm = d => u.esc(Sim.D0[d].n);
  const RULE = { go: ['Идти дальше', 'Взяли район и сразу идём к следующему'], wait: ['Ждать меня', 'После каждого взятого района стрела ждёт приказа'], rest: ['Отдохнуть до 80%', 'Перед следующим районом бригады восстановят силы'] };
  const tone = c => c >= 65 ? 'good' : c >= 40 ? 'mid' : 'bad', word = c => c >= 85 ? 'Почти наверняка' : c >= 65 ? 'Скорее возьмём' : c >= 40 ? 'Как повезёт' : 'Скорее не возьмём';
  const enemies = () => Sim.enemies(S(), me()), can = d => { const o = S().d[d].o; return Sim.ally(S(), me(), o) || Sim.war(S(), me(), o); }, foe = d => !Sim.ally(S(), me(), S().d[d].o) || S().u.some(x => x.d === d && Sim.war(S(), me(), x.o));
  const many = () => D.mode === 'line' || D.mode === 'two'; // сразу несколько стрел
  const units = () => D.pool.slice(0, D.n).map(i => S().u.find(x => x.id === i)).filter(Boolean), days = n => `${n} ${u.plural(n, 'день', 'дня', 'дней')}`, br = n => `${n} ${u.plural(n, 'бригада', 'бригады', 'бригад')}`;

  // Прогноз стрелы, которая бьёт по цели вместе с другими: до цели идёт сама, последний бой считаем общими силами
  function outlook(ids, all, path, o) {
    const F = Sim.outlook(S(), me(), ids, path, o); if (!F || all.length <= ids.length) return F; const J = Sim.outlook(S(), me(), all, path, o), a = F.steps[F.steps.length - 1], b = J.steps[J.steps.length - 1]; if (a.d !== b.d || b.chance === undefined) return F;
    F.steps[F.steps.length - 1] = b; const L = F.steps.filter(x => x.chance !== undefined); F.chance = Math.round(100 * L.reduce((k, x) => k * x.chance / 100, 1)); F.loss = L.reduce((k, x) => 1 - (1 - k) * (1 - x.loss), 0); F.days += b.days - (a.days || 0); F.bad = L.find(x => !x.win) || L.slice().sort((x, y) => x.chance - y.chance)[0]; F.win = L.every(x => x.win); return F;
  }

  // ---------- черновик стрелы ----------
  function open(ids, o = {}) {
    if (!enemies().length) return u.say('Стрелы ведут по врагу. Сначала объяви войну', 1);
    if (R().gl === undefined && R().guard !== 0) u.go({ t: 'gl', v: 'cap' }, 1); // центр пустым не оставляем, пока игрок сам не решит иначе
    const free = Sim.freeUnits(S(), me()), pool = ids && ids.length ? ids : free.map(x => x.id); if (!pool.length && !o.edit) return u.say('Свободных бригад нет: все в охране или уже наступают', 1);
    if (!o.edit && Sim.arrows(S(), me()).length >= Sim.GO.max) return u.say(`Больше ${Sim.GO.max} стрел сразу нельзя`, 1);
    u.clear(); D = { mode: o.mode || 'draw', style: 'fast', pool, n: pool.length, path: [], line: [], tac: null, rule: 'go', back: 30, edit: 0, ...o }; V().draw = D; D.key = ''; calc(); u.paint(1);
    const land = new Set(Object.keys(S().d).filter(d => Sim.war(S(), me(), S().d[d].o) && Sim.M.nb[d].some(n => Sim.ally(S(), me(), S().d[n].o)))); if (land.size && !o.edit) View.reveal([...land, ...new Set(units().map(x => x.d))]);
  }
  function edit(id) { const a = Sim.arrowOf ? Sim.arrows(S(), me()).find(a => a.id === id) : null; if (!a) return; const ids = S().u.filter(x => x.o === me() && x.ar === id).map(x => x.id); open(ids, { edit: id, path: [a.i ? a.path[a.i - 1] : a.base, ...a.path.slice(a.i)].filter(Boolean), tac: a.tac, rule: a.rule, back: a.back }); }
  function close() { D = null; pick = false; V().draw = null; V().place = null; View.touch(); }
  const on = () => !!D || pick;
  function calc() { // прогноз и подсветка; раз в день и после каждой правки
    if (!D) return; const s = S(); D.pool = D.pool.filter(i => s.u.some(x => x.id === i && x.o === me())); D.n = Math.max(1, Math.min(D.n, D.pool.length)); if (!D.pool.length) { close(); return u.say('Бригад для этой стрелы не осталось', 1); }
    const key = [s.day, D.n, D.pool.length, D.mode, D.style, D.path, D.line, D.tac, D.rule, D.back].join('|'); if (key === D.key) return; D.key = key;
    if (D.path.length && !many()) { const cut = D.path.findIndex(d => !can(d)); if (cut >= 0) D.path = D.path.slice(0, cut); }
    const us = units(), ids = us.map(x => x.id); D.hint = Sim.tacHint(s, me(), us, D.path); D.use = D.tac === null ? D.hint[0] : D.tac; D.err = ''; D.F = null; D.plan = null;
    if (many()) { const two = D.mode === 'two'; D.line = D.line.filter(foe).slice(two ? -1 : 0); const L = !D.line.length ? [] : two ? Sim.flankPlan(s, me(), us, D.line[0], D.style) : Sim.frontPlan(s, me(), us, D.line, D.style); D.plan = L.map(q => { const l = us.filter(x => q.ids.includes(x.id)), t = D.tac === null ? Sim.tacHint(s, me(), l, q.path)[0] : Sim.tacWhy(s, me(), l, q.path, D.tac) ? '' : D.tac; return { ...q, tac: t, F: outlook(q.ids, two ? ids : q.ids, q.path, { tac: t, rule: D.rule, back: D.back }) }; }); if (D.line.length && !L.length) D.err = !two ? 'К этой линии сейчас не подойти' : us.length < 2 ? 'Для удара с двух сторон нужно хотя бы две бригады' : Sim.arrows(s, me()).length > Sim.GO.max - 2 ? 'Для двух новых стрел нет места: отмени одну из прежних' : 'Сюда ведёт только один путь, с двух сторон не зайти'; }
    else if (D.path.length) { D.err = Sim.goWhy(s, me(), D.path); if (!D.err && D.use) { const e = Sim.tacWhy(s, me(), us, D.path, D.use); if (e) { D.err = `${u.TACT[D.use][0]}: ${u.low(e)}`; } } if (!D.err || D.use) D.F = Sim.outlook(s, me(), ids, D.path, { tac: D.use, rule: D.rule, back: D.back }); }
    const o = {}; for (const d in s.d) if (can(d)) o[d] = 1; V().place = o; View.touch();
  }
  // соединить последний шаг с нажатым районом: ближайший проход по своей и вражеской земле
  function link(a, b, ban) {
    const M = Sim.M, C = { [a]: 0 }, P = {}, Q = [a]; while (Q.length) { let i = 0; for (let k = 1; k < Q.length; k++) if (C[Q[k]] < C[Q[i]]) i = k; const x = Q.splice(i, 1)[0]; if (x === b) break; for (const n of M.nb[x]) { if (!can(n) || ban.includes(n) && n !== b) continue; const c = C[x] + (M.dist[x][n] || 60) * (foe(n) ? 1.5 : 1); if (C[n] === undefined || c < C[n]) { if (C[n] === undefined) Q.push(n); C[n] = c; P[n] = x; } } }
    if (C[b] === undefined) return null; const r = []; for (let x = b; x !== a; x = P[x]) r.unshift(x); return r;
  }
  function tap(h, right) { // нажатие по карте, пока рисуем
    if (pick) { if (h && S().d[h].o === me()) u.go({ t: 'must', d: h }); else if (h) u.say('Выбери свой район', 1); return u.paint(1); }
    if (right) { if (many()) D.line.pop(); else D.path.pop(); calc(); return u.paint(1); }
    if (!h) return; if (!can(h)) return u.say(`${Sim.D0[h].n}: с этой областью войны нет`, 1);
    if (D.mode === 'line') { if (!foe(h)) return u.say('Линию собирай из вражеских районов', 1); const i = D.line.indexOf(h); if (i >= 0) D.line.splice(i, 1); else D.line.push(h); }
    else if (D.mode === 'two') { if (!foe(h)) return u.say('Выбери вражеский район или город', 1); D.line = [h]; calc(); if (D && D.plan.length) { u.paint(1); View.focusOn([...new Set(D.plan.flatMap(q => q.path))], 1.4); } }
    else if (D.mode === 'aim') { if (!foe(h)) return u.say('Выбери вражеский район или город', 1); const p = Sim.aimPath(S(), me(), units(), h, D.style); if (!p) return u.say('Туда сейчас не пройти', 1); D.path = p; D.goal = h; calc(); u.paint(1); View.focusOn(p, 1.4); }
    else {
      const i = D.path.indexOf(h); if (i >= 0) D.path = D.path.slice(0, i === D.path.length - 1 ? i : i + 1);
      else if (!D.path.length) { const p = foe(h) ? Sim.aimPath(S(), me(), units(), h, 'fast') : [h]; if (!p) return u.say('Туда сейчас не пройти', 1); D.path = p; }
      else { const p = link(D.path[D.path.length - 1], h, D.path); if (!p) return u.say('Отсюда туда не пройти', 1); D.path = [...D.path, ...p].slice(0, Sim.GO.len); }
    }
    u.snd(); calc(); u.paint(1);
  }
  function start() {
    if (!D) return; calc(); if (!D) return; if (D.err) return u.say(D.err, 1); const base = { rule: D.rule, back: D.back };
    if (many()) { const two = D.mode === 'two'; if (!D.plan.length) return u.say(two ? 'Нажми на вражеский район или город' : 'Отметь на карте районы, до которых дойти', 1); const L = D.plan, big = D.plan.length; close(); for (const q of L) u.go({ t: 'go', k: 'new', ids: q.ids, path: q.path, tac: q.tac, ...base }, 1); u.say(two ? 'Идём с двух сторон, у цели ударим вместе' : `Фронт пошёл вперёд: стрел ${big}`); }
    else {
      if (!D.path.some(foe)) return u.say('Нарисуй путь по вражеским районам', 1); const q = D; close();
      if (q.edit) { const a = Sim.arrows(S(), me()).find(a => a.id === q.edit); if (a) u.go({ t: 'go', k: 'set', id: q.edit, path: q.path, ...base, ...(q.use !== a.tac ? { tac: q.use } : {}) }); u.say('Путь изменён'); }
      else u.go({ t: 'go', k: 'new', ids: q.pool.slice(0, q.n), path: q.path, tac: q.use, ...base });
    }
    u.show('go');
  }

  // ---------- прогноз словами ----------
  function advise(x, F) { // совет к шагу
    const q = Sim.D0[x.d], fort = (S().d[x.d].b.base || 0) > 0 || 'cm'.includes(q.ter), us = units(), art = us.filter(y => y.t === 'art').length / (us.length || 1), i = F.steps.indexOf(x), tired = i > 0 && F.steps[i - 1].left !== undefined && D.rule !== 'rest';
    if (x.chance >= 65) return x.loss > .3 ? 'Возьмём, но дорого. Помогут артиллерия и «Осада».' : 'Хорошо, можно идти.';
    if (tired) return 'К этому месту бригады устанут. Поставь «Отдохнуть до 80%».'; if (fort && art < .2) return `${q.ter === 'c' ? 'Это город' : 'Это крепкое место'}: добавь артиллерию.`; if (D.n < D.pool.length) return 'Возьми больше бригад.'; return 'Обойди этот район или ударь второй стрелой с другой стороны.';
  }
  function tip(d) {
    if (pick) return ''; if (!D) return ''; const Fs = many() ? (D.plan || []).map(q => q.F).filter(Boolean) : D.F ? [D.F] : []; let F, x; for (const f of Fs) if (x = f.steps.find(x => x.d === d)) { F = f; break; }
    const head = `<b class="h">${nm(d)}</b>`, who = `<div class="who">${u.sw(S().d[d].o)}${u.esc(S().r[S().d[d].o].s)}</div>`;
    if (x && x.chance !== undefined) return `<div class="dtip fct">${head}<div class="row2"><span class="pill ${tone(x.chance)}">${word(x.chance)}</span><span>шанс <b>${x.chance}%</b></span></div><div class="row">≈ ${days(Math.max(1, x.days))} боя, потери ≈ ${u.n0(x.loss * 100)}%, врагов: ${x.foes ? br(x.foes) : 'только гарнизон'}</div><div class="row">${advise(x, F)}</div></div>`;
    if (x && x.own) return `<div class="dtip">${head}<div class="row">Наша земля, пройдём за ${days(Math.max(1, x.days))}</div></div>`;
    if (x && x.off) return `<div class="dtip">${head}<div class="row">До этого района можем не дойти: сначала слабое место раньше</div></div>`;
    if (!can(d)) return `<div class="dtip">${head}${who}<div class="row">С этой областью войны нет, поэтому наши войска здесь не пройдут. Дорогу откроет союз с ней или война.</div></div>`; if (!foe(d)) return '';
    const E = S().u.filter(e => e.d === d && Sim.war(S(), me(), e.o)).length; return `<div class="dtip">${head}${who}<div class="row">${E ? `Стоят: ${br(E)}` : 'Стоит только гарнизон'}. ${u.up1(DATA.terrain[Sim.D0[d].ter].n.toLowerCase())}</div><div class="row">Нажми, чтобы ${D.mode === 'draw' ? 'вести стрелу сюда' : D.mode === 'aim' ? 'выбрать целью' : D.mode === 'two' ? 'ударить сюда с двух сторон' : 'добавить в линию'}</div></div>`;
  }
  const tacOpts = (us, path, cur, auto) => (auto ? [`<option value="auto" ${cur === null ? 'selected' : ''}>Совет: ${u.TACT[D.hint[0]][0]}</option>`] : []).concat(Object.entries(u.TACT).map(([k, [n]]) => { const e = Sim.tacWhy(S(), me(), us, path, k); return `<option value="${k}" ${cur === k ? 'selected' : ''} ${e && cur !== k ? 'disabled' : ''}>${n}${e ? ` (${u.low(e)})` : ''}</option>`; })).join('');
  const opts = (l, cur) => l.map(([k, n]) => `<option value="${k}" ${String(cur) === String(k) ? 'selected' : ''}>${n}</option>`).join(''), BACK = [[0, 'Не отходить'], [30, 'Отход при 30%'], [50, 'Отход при 50%']];
  function bar() { // полоса внизу, пока рисуем
    if (pick) { const n = (R().must || []).length; return `<div class="pkb">${u.ic('base')}<div><b>Держать обязательно</b><p>Нажимай на свои районы. Отмечено: ${n}</p></div><button class="b s p" data-a="fr" data-k="pickoff">Готово</button></div>`; }
    calc(); if (!D) return ''; const us = units(), line = many(), F = D.F, L = D.plan || [], seg = (k, l) => `<span class="seg">${l.map(([v, n, t]) => `<button data-a="fr" data-k="${k}" data-v="${v}" class="${D[k] === v ? 'on' : ''}" title="${t || ''}">${n}</button>`).join('')}</span>`;
    let say = '', cls = '';
    if (D.err) { say = D.err; cls = 'bad'; } else if (D.mode === 'two') say = L.length ? `<span class="pill ${tone(Math.min(...L.map(q => q.F.chance)))}">Шанс ${Math.min(...L.map(q => q.F.chance))}%</span> Две стрелы: ${L.map(q => `через ${nm(q.path[q.path.length - 2])}`).join(' и ')}. У цели подождут друг друга и ударят вместе.` : 'Нажми на вражеский район или город. Бригады разделятся и зайдут с двух сторон.'; else if (line) say = L.length ? `Стрел: ${L.length}. ${L.map((q, i) => `${nm(q.path[q.path.length - 1])} ${q.F ? q.F.chance : 0}%`).join(', ')}` : 'Нажимай на вражеские районы, до которых надо дойти. Бригады поделятся сами.';
    else if (F) { const b = F.bad, w = F.steps.find(x => x === b); say = `<span class="pill ${tone(F.chance)}">${word(F.chance)}: ${F.chance}%</span> ≈ ${days(F.days)}, потери ≈ ${u.n0(F.loss * 100)}%. ${w && w.chance < 85 ? `Слабое место: ${nm(w.d)}, ${w.chance}%. ${advise(w, F)}` : 'Путь хороший.'}`; } else say = D.mode === 'aim' ? 'Нажми на вражеский район или город, путь найдётся сам. Потом его можно поправить.' : 'Нажимай район за районом. Правая кнопка убирает последний шаг.';
    return `<div class="dr1"><b>${D.edit ? 'Меняем путь' : 'Наступление'}</b>${D.edit ? '' : seg('mode', [['draw', 'Рисую сам', 'Район за районом'], ['aim', 'К цели', 'Нажми на город, путь найдётся сам'], ['two', 'С двух сторон', 'Две стрелы обойдут цель и ударят вместе'], ['line', 'Линия фронта', 'Дойти досюда по всей линии']])}${D.mode !== 'draw' ? seg('style', [['fast', 'Быстро', 'Кратчайший путь'], ['care', 'Беречь людей', 'В обход войск и крепостей']]) : ''}${D.edit ? '' : `<span class="stp"><button class="b s" data-a="fr" data-k="n" data-v="-1" aria-label="Меньше бригад" ${D.n < 2 ? 'disabled' : ''}>−</button><b>${br(D.n)}</b><button class="b s" data-a="fr" data-k="n" data-v="1" aria-label="Больше бригад" ${D.n >= D.pool.length ? 'disabled' : ''}>+</button></span>`}</div>
      <p class="dsay ${cls}">${say}</p>
      <div class="dr1"><select data-c="frtac" aria-label="Тактика" title="${u.esc(D.tac === null ? `Почему: ${D.hint[1]}` : u.TACT[D.use][1])}">${tacOpts(us, line ? (L[0] || { path: [] }).path : D.path, D.tac, 1)}</select><select data-c="frrule" aria-label="После каждого района" title="${RULE[D.rule][1]}">${opts(Object.entries(RULE).map(([k, [n]]) => [k, n]), D.rule)}</select><select data-c="frback" aria-label="Когда отходить" title="Если состав бригад упадёт ниже, стрела сама отойдёт">${opts(BACK, D.back)}</select><span class="dgo">${(line ? D.line : D.path).length ? '<button class="b s" data-a="fr" data-k="undo" title="Правая кнопка мыши делает то же">Убрать шаг</button>' : ''}<button class="b s p" data-a="fr" data-k="start" ${D.err || !(line ? L.length : F) ? 'disabled' : ''}>${D.edit ? 'Сохранить' : 'Начать'}</button><button class="b s" data-a="fr" data-k="off">Отмена</button></span></div>${D.tac === null && !line && F ? `<p class="dwhy">Тактика «${u.TACT[D.use][0]}»: ${D.hint[1]}.</p>` : ''}`;
  }

  // ---------- готовые стрелы на карте ----------
  const seen = {}; const look = a => { const T = a.path[a.path.length - 1], pals = Sim.arrows(S(), me()).filter(x => x.id !== a.id && x.st === 'go' && x.path[x.path.length - 1] === T).map(x => x.id), k = [S().day >> 1, a.i, a.st, a.tac, a.path.length, pals].join(), q = seen[a.id]; if (q && q.k === k) return q.F; const ids = S().u.filter(x => x.o === me() && x.ar === a.id).map(x => x.id), F = outlook(ids, a.st === 'go' ? ids.concat(S().u.filter(x => x.o === me() && pals.includes(x.ar)).map(x => x.id)) : ids, a.path.slice(a.i), { tac: a.tac, rule: a.rule, back: a.back }); seen[a.id] = { k, F }; return F; };
  function sync() { if (!S() || !S().u || !R() || !R().alive) { V().arrows = null; return; } const L = Sim.arrows(S(), me()); V().arrows = L.length ? L.map((a, i) => { const F = look(a); return { id: a.id, n: i + 1, base: a.base, path: a.path, i: a.i, tac: a.tac, st: a.st, tone: a.st === 'go' ? F ? tone(F.chance) : 'good' : 'off' }; }) : null; if (D) calc(); }

  // ---------- страницы армии ----------
  const ST = a => a.st === 'pause' ? ['На паузе', ''] : a.st === 'wait' ? ['Ждёт приказа', 'mid'] : a.st === 'back' ? ['Отходит', 'bad'] : a.ph === 'hit' ? ['Бой', 'mid'] : ['Собирается', 'good'];
  function cardOf(a, i) {
    const us = S().u.filter(x => x.o === me() && x.ar === a.id), F = look(a), goal = a.path[a.path.length - 1], [t, c] = ST(a), n = a.path.length, avg = us.length ? us.reduce((s, x) => s + Math.max(0, x.s), 0) / us.length : 0, cool = (a.tcd || 0) - S().day, b = (k, x, cl = '', tt = '') => `<button class="b s ${cl}" data-a="fr" data-k="${k}" data-v="${a.id}" title="${tt}">${x}</button>`;
    return `<div class="it ar1"><header><i class="num">${i + 1}</i><b>${nm(goal)}</b><span class="pill ${c}">${t}</span><small>${br(us.length)}, состав ${u.n0(avg)}%</small></header>${u.bar(a.i, n)}<p>${a.i < n ? `Взято районов: ${a.i} из ${n}. ${n - a.i > 1 ? `Сейчас: ${nm(a.path[a.i])}. ` : ''}` : ''}${F ? `Шанс ${F.chance}%, ≈ ${days(F.days)}, потери ≈ ${u.n0(F.loss * 100)}%.` : ''}${a.m && !/^(бой|собираемся)$/.test(a.m) ? ` ${u.up1(u.esc(a.m))}.` : ''}</p>
      <div class="acts"><select data-c="artac" data-g="${a.id}" aria-label="Тактика" ${cool > 0 ? 'disabled' : ''} title="${cool > 0 ? `Сменить можно через ${days(cool)}` : u.TACT[a.tac][1]}">${tacOpts(us, a.path.slice(a.i), a.tac)}</select><select data-c="arrule" data-g="${a.id}" aria-label="После каждого района">${opts(Object.entries(RULE).map(([k, [n]]) => [k, n]), a.rule)}</select><select data-c="arback" data-g="${a.id}" aria-label="Когда отходить">${opts(BACK, a.back)}</select></div>
      <div class="acts">${a.st === 'go' || a.st === 'back' ? b('pause', 'Пауза') : b('run', 'Продолжить', 'p')}${b('see', 'Показать')}${b('edit', 'Изменить путь')}${b('add', 'Подкрепить', '', 'Отправить сюда все свободные бригады')}${a.st === 'back' ? '' : b('back', 'Отойти')}${b('drop', 'Отменить')}</div></div>`;
  }
  function goBox() {
    const L = Sim.arrows(S(), me()), free = Sim.freeUnits(S(), me()).length, war = enemies().length, per = u.phone() ? 9 : 2, n = Math.max(1, Math.ceil(L.length / per)); arP = Math.max(0, Math.min(arP, n - 1)); const e = war && free ? '' : 'disabled';
    return u.bx('gos', 'Стрелы наступления', `<div class="tools"><button class="b s p" data-a="fr" data-k="new" data-v="draw" ${e}>Нарисовать стрелу</button><button class="b s" data-a="fr" data-k="new" data-v="aim" ${e}>Выбрать цель</button><button class="b s" data-a="fr" data-k="new" data-v="two" ${e}>С двух сторон</button><button class="b s" data-a="fr" data-k="new" data-v="line" ${e}>Линия фронта</button>${u.pager('frp', arP, n)}</div>${L.length ? `<div class="ls">${L.slice(arP * per, arP * per + per).map((a, i) => cardOf(a, arP * per + i)).join('')}</div>` : `<p class="note">${!war ? 'Мы ни с кем не воюем. Стрелы появятся, когда начнётся война.' : !free ? 'Свободных бригад нет. Ослабь охрану на странице «Оборона» или набери новых.' : 'Нарисуй путь район за районом или просто нажми на город. На каждом шаге видно шанс, дни и потери. Несколько стрел на одну цель ударят вместе.'}</p>`}`, `свободно: ${free}, враг стрел не видит`);
  }
  const GLT = { none: ['Никого', 'Все бригады свободны'], cap: ['Центр', 'Только центр области'], 25: ['25%', ''], 50: ['50%', ''], 75: ['75%', ''], 100: ['Все', ''] };
  function defPage() {
    const s = S(), r = R(), gl = r.gl === undefined ? r.guard === 0 ? 'none' : 'cap' : r.gl, G = Sim.guardPlan(s, me(), gl), must = (r.must || []).filter(d => s.d[d].o === me()), per = u.phone() ? 30 : 10, n = Math.max(1, Math.ceil(G.posts.length / per)), mper = u.phone() ? 30 : 8, mn = Math.max(1, Math.ceil(must.length / mper)); gdP = Math.max(0, Math.min(gdP, n - 1)); mbP = Math.max(0, Math.min(mbP, mn - 1));
    const back = r.back || 0;
    return u.bx('grd', 'Сколько районов охранять', `<div class="chs six">${Sim.GLS.map(v => { const q = Sim.guardPlan(s, me(), v); return u.cho(`data-a="fr" data-k="gl" data-v="${v}"`, String(gl) === String(v), GLT[v][0], q.need ? `нужно ${br(q.need)}` : 'без охраны'); }).join('')}</div><div class="mets">${u.met('В охране', G.have, G.all, G.have)}${u.met('В наступлении', G.go, G.all, G.go)}${u.met('Свободны', G.free, G.all, G.free)}</div><p class="note">${G.short ? `<span class="bad">Не хватает: ${br(G.short)}.</span> ${G.go ? 'Набери новых или сними бригады со стрел.' : 'Сначала закрыты центр, отмеченные районы и граница.'} <button class="b s" data-a="pg" data-t="army" data-v="hire">Набрать</button>` : gl === 'none' ? 'Никто не сторожит: враг может взять любой район без боя.' : 'Охрана не ходит в наступление. Первыми закрыты центр, отмеченные районы и граница, запас стоит в центре.'}</p>`, 'в каждом районе хотя бы одна бригада')
      + u.bx('mst', 'Держать обязательно', `<div class="tools"><button class="b s p" data-a="fr" data-k="pick">Отметить на карте</button>${must.length ? '' : '<span class="note">Сюда охрана придёт первой.</span>'}${u.pager('fmp', mbP, mn)}</div>${must.length ? `<div class="chips">${must.slice(mbP * mper, mbP * mper + mper).map(d => `<button class="b s" data-a="fr" data-k="must" data-v="${d}" title="Убрать отметку">${nm(d)} ×</button>`).join('')}</div>` : ''}`, must.length || '')
      + u.bx('rul', '', `<div class="rw"><p><b>Отходить при составе ниже</b><small>Бригада сама выйдет из боя, центр держат до конца</small></p><div class="seg">${[[0, 'Никогда'], [30, '30%'], [50, '50%']].map(([v, t]) => `<button data-a="ar" data-t="back" data-v="${v}" class="${back === v ? 'on' : ''}" aria-pressed="${back === v}">${t}</button>`).join('')}</div></div>`)
      + (G.posts.length ? u.bx('pst', 'Посты', `<div class="cards">${G.posts.slice(gdP * per, gdP * per + per).map(p => `<button class="ps${p.u ? '' : ' no'}" data-a="dis" data-v="${p.d}"><b>${p.res ? 'Запас в центре' : nm(p.d)}</b><small>${p.u ? DATA.units[p.u.t].n + (p.u.d === p.d ? '' : ', идёт') : 'нет бригады'}</small></button>`).join('')}</div>${n > 1 ? u.pager('fgp', gdP, n) : ''}`, `закрыто ${G.have} из ${G.need}`) : '');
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
      if (d.k === 'new') return open([...V().units], { mode: d.v }); if (d.k === 'off' || d.k === 'pickoff') { const p = pick; close(); if (p) u.show('def'); return u.paint(1); } if (d.k === 'start') return start(), u.paint(1); if (d.k === 'undo') return tap(null, 1);
      if (d.k === 'n') { D.n += id; calc(); return u.paint(1); } if (d.k === 'mode' || d.k === 'style') { if (d.k === 'mode' && d.v === 'two') { const g = D.path[D.path.length - 1] || D.line[D.line.length - 1]; D.line = g && foe(g) ? [g] : []; } D[d.k] = d.v; if (D.goal && D.mode === 'aim' && D.path.length) D.path = Sim.aimPath(S(), me(), units(), D.goal, D.style) || D.path; calc(); return u.paint(1); }
      if (d.k === 'gl') { u.go({ t: 'gl', v: isNaN(id) ? d.v : id }); return u.paint(1); } if (d.k === 'must') { u.go({ t: 'must', d: d.v }); return u.paint(1); }
      if (d.k === 'pick') { u.clear(); pick = true; const o = {}; for (const q of Sim.own(S(), me())) o[q] = 1; V().place = o; View.touch(); View.reveal(Object.keys(o)); return u.paint(1); }
      if (d.k === 'fight') { u.sel(d.v); View.focusOn([d.v], 1); return; }
      const a = Sim.arrows(S(), me()).find(a => a.id === id); if (!a) return u.say('Этого наступления уже нет', 1);
      if (d.k === 'see') return View.focusOn([a.base, ...a.path].filter(Boolean), 1.4); if (d.k === 'edit') return edit(id); if (d.k === 'add') { const l = Sim.freeUnits(S(), me()).map(x => x.id); if (!l.length) return u.say('Свободных бригад нет', 1); u.go({ t: 'go', k: 'add', id, ids: l }); return u.paint(1); }
      u.go({ t: 'go', k: d.k, id }); u.paint(1);
    },
    frp(d) { arP += +d.v; u.paint(1); }, fgp(d) { gdP += +d.v; u.paint(1); }, fmp(d) { mbP += +d.v; u.paint(1); }, ffp(d) { fgP += +d.v; u.paint(1); }
  };
  function change(c, v, el) { // выпадающие списки
    if (c === 'frtac') D.tac = v === 'auto' ? null : v; else if (c === 'frrule') D.rule = v; else if (c === 'frback') D.back = +v; else if (c === 'artac' || c === 'arrule' || c === 'arback') u.go({ t: 'go', k: 'set', id: +el.dataset.g, ...(c === 'artac' ? { tac: v } : c === 'arrule' ? { rule: v } : { back: +v }) }); else return; el.blur(); calc(); u.paint(1);
  }
  const key = e => { if (!on()) return false; if (e.key === 'Escape') { const p = pick; close(); if (p) u.show('def'); u.paint(1); return true; } if (D && e.key === 'Enter') { start(); u.paint(1); return true; } if (D && e.key === 'Backspace') { tap(null, 1); return true; } return false; };
  return { attach(x) { u = x; }, A, on, open, close, bar, tap, tip, sync, change, key, goBox, defPage, fights, explain, whyChips, tone, get draft() { return D; } };
})();
