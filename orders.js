// Приказы прямо на карте: выбрал бригады, потянул от них стрелу к врагу, отпустил — это весь приказ.
// Щелчок по готовой стреле открывает её полосу внизу: удар или обманка, сколько бригад, пауза, настройки. Правила — в sim.js (goCmd), прогноз общий с front.js.
const Orders = (() => {
  let u = null, P = null, sel = 0, pool = [], mark = '', more = false, fr = false, want = 0, note = '';
  const was = {}; // путь стрелы до того, как её сделали обманкой
  const V = () => View.st, S = () => u.S, me = () => u.me, R = () => u.R, F = Front, nm = d => u.esc(Sim.D0[d].n), key = l => [...l].sort((a, b) => a - b).join(), byId = l => S().u.filter(x => l.includes(x.id)), mine = id => S().u.filter(x => x.o === me() && x.ar === id);
  const arrow = () => Sim.arrows(S(), me()).find(a => a.id === sel), STEP = 8, STAY = 22; // STAY — сколько пикселей надо вести по району, чтобы он вошёл в путь: задетый краем не считается
  const busyUi = () => F.on() || V().plan || V().split || V().place || V().mode === 'bld';
  // кто пойдёт: охрана остаётся, если выбрана не она одна. Пока игрок не решил об охране сам, центр держит одна бригада
  const wary = () => R().gl === undefined && R().guard !== 0;
  function troops() { const us = byId([...V().units]), G = new Set(wary() ? Sim.guardPlan(S(), me(), 'cap').posts.filter(p => p.u).map(p => p.u.id) : us.filter(x => x.gd).map(x => x.id)), go = us.filter(x => !G.has(x.id)); return go.length ? go : us; }
  const loose = us => { const f = us.filter(x => !Sim.busy(x)); return f.length ? f : us; }; // из кучи берём свободных: те, кто уже на стреле, идут своим путём
  const setSel = ids => { V().units = new Set(ids); };

  // ---------- тянем стрелу ----------
  function grab(x, y, touch) { // нажали на свою фишку: дальше либо щелчок, либо стрела
    if (busyUi()) return false; const g = View.stackAt(x, y, touch ? 12 : 5); if (!g || g.o !== me()) return false; const own = g.us.some(q => V().units.has(q.id));
    P = { ids: loose(g.us).map(q => q.id), own, on: false, W: [g.d], cur: g.d, way: STAY, x, y, kind: '' }; return true;
  }
  function walk(h) { if (h === P.cur) { P.way += STEP; return false; } const c = P.cur; if (c && P.way >= STAY && c !== P.W[P.W.length - 1]) keep(c); P.cur = h; P.way = 0; return true; }
  function keep(d) { const i = P.W.indexOf(d); if (i >= 0) P.W.length = i + 1; else if (F.can(d)) P.W.push(d); } // вернулись назад — путь укоротился
  function pull(x, y) {
    if (!P) return; if (!P.on) { P.on = true; if (!P.own) setSel(P.ids); sel = 0; P.us = troops(); }
    const n = Math.max(1, Math.ceil(Math.hypot(x - P.x, y - P.y) / STEP)); let turn = false; for (let i = 1; i <= n; i++) turn = walk(View.hit(P.x + (x - P.x) * i / n, P.y + (y - P.y) * i / n)) || turn; P.x = x; P.y = y;
    if (turn) route(); V().pull = { d: P.path ? P.path[P.path.length - 1] : P.W[0], to: [x, y], bad: P.kind === 'bad' }; View.touch(); if (turn) u.army();
  }
  function route() { // путь по тому, как вели палец или мышь
    const t = P.cur, W = P.W; P.path = P.F = null; P.why = ''; P.kind = ''; V().draw = null; if (!t || t === W[0] && W.length === 1) return;
    if (!F.can(t)) { P.kind = 'bad'; P.why = `${nm(t)}: с этой областью войны нет`; return; } if (!F.foe(t)) { P.kind = P.own ? 'move' : ''; return; }
    const i = W.indexOf(t), Q = [...(i >= 0 ? W.slice(0, i) : W), t]; let p = [Q[0]]; for (const d of Q.slice(1)) { if (p.includes(d)) continue; const l = F.link(p[p.length - 1], d, p); if (!l) { p = null; break; } p.push(...l); }
    if (p) { const k = p.findIndex(F.foe); p = p.slice(Math.max(0, k - 1)).slice(0, Sim.GO.len); } if (!p || Sim.goWhy(S(), me(), p)) p = Sim.aimPath(S(), me(), P.us, t, 'fast'); P.why = p ? Sim.goWhy(S(), me(), p) : 'Туда сейчас не пройти'; if (P.why) { P.kind = 'bad'; return; }
    P.kind = 'go'; P.path = p; P.tac = Sim.tacHint(S(), me(), P.us, p)[0]; P.F = F.together(P.us.map(x => x.id), p, { tac: P.tac, rule: 'go', back: 30, keep: 0 }); V().draw = { A: [{ path: p, F: P.F, use: P.tac, fn: 0 }], cur: 0 };
  }
  function drop() { const q = P; stop(); if (!q || !q.on) return; if (q.kind === 'go') order(q.us, q.path, q.tac); else if (q.kind === 'move') u.go({ t: 'move', ids: [...V().units], d: q.cur }); else if (q.why) u.say(q.why, 1); u.paint(1); }
  function stop() { if (P && P.on) V().draw = null; P = null; V().pull = null; View.touch(); }
  function order(us, path, tac) {
    const ids = us.map(x => x.id), ar = us[0] && us[0].ar, one = ar && us.every(x => x.ar === ar) && mine(ar).length === us.length && Sim.arrows(S(), me()).find(a => a.id === ar); if (wary()) u.go({ t: 'gl', v: 'cap' }, 1);
    if (one) { u.go({ t: 'go', k: 'set', id: ar, path }); if (one.st !== 'go') u.go({ t: 'go', k: 'run', id: ar }, 1); delete was[ar]; } // те же бригады — та же стрела, только путь новый
    else { if (Sim.arrows(S(), me()).length >= Sim.GO.max) return u.say(`Больше ${Sim.GO.max} стрел сразу нельзя`, 1); const r = u.go({ t: 'go', k: 'op', arr: [{ ids, path, tac, rule: 'go', back: 30, keep: 0 }] }); if (r && !r.ok && r.m) return; }
    const left = byId(pool).filter(x => !ids.includes(x.id) && !x.gd && !Sim.busy(x)).map(x => x.id); more = false; if (left.length && !one) { setSel(left); pool = left; mark = key(left); sel = 0; note = `Стрела ушла. Осталось ${F.br(left.length)}: веди следующую.`; } else { V().units.clear(); want = ids[0]; note = ''; settle(); }
  }
  function settle() { if (want) { const x = S().u.find(x => x.id === want); if (!x || V().units.size) want = 0; else if (x.ar) { sel = x.ar; want = 0; } } if (sel && !arrow()) sel = 0; V().arrow = sel; } // по сети стрела приходит не сразу
  // ---------- нажатия ----------
  function flag(x, y) { if (busyUi()) return false; const id = View.arrowAt(x, y, true); if (!id) return false; pick(id); return true; } // номер стрелы: работает и с выбранными бригадами
  function tap(h, x, y, right) {
    if (busyUi()) return false; if (right && sel) { sel = 0; return true; }
    if (V().units.size && h && F.can(h) && F.foe(h)) { const us = troops(), p = Sim.aimPath(S(), me(), us, h, 'fast'); if (!p) { u.say('Туда сейчас не пройти', 1); return true; } order(us, p, Sim.tacHint(S(), me(), us, p)[0]); return true; }
    if (!V().units.size) { const id = View.arrowAt(x, y); if (id) { pick(id); return true; } } sel = 0; return false;
  }
  function pick(id) { sel = id; more = false; u.land(); u.snd(); View.touch(); }
  const near = a => { const t = Sim.M.c[a.path[Math.min(a.i, a.path.length - 1)]], far = x => Math.hypot(Sim.M.c[x.d][0] - t[0], Sim.M.c[x.d][1] - t[1]), f = Sim.freeUnits(S(), me()); return (f.length ? f : S().u.filter(x => x.o === me() && x.hd)).sort((x, y) => far(x) - far(y))[0]; };
  const A = { or(d) {
    const a = arrow(), id = +d.v, go = (k, o) => u.go({ t: 'go', k, id: a.id, ...o });
    if (d.k === 'sel') { const q = Sim.arrows(S(), me()).find(q => q.id === id); if (q) { V().units.clear(); pick(id); View.focusOn([q.base, ...q.path].filter(Boolean), 1.3); if (u.phone()) u.hide(); } }
    else if (d.k === 'all') { const l = Sim.freeUnits(S(), me()); if (!l.length) return u.say('Свободных бригад нет: все в охране или уже наступают', 1); sel = 0; setSel(l.map(x => x.id)); if (u.phone()) u.hide(); u.land(); View.reveal([...new Set(l.map(x => x.d))]); }
    else if (d.k === 'frame') { fr = !fr; if (fr && u.phone()) u.hide(); }
    else if (d.k === 't') { const l = byId(pool).filter(x => x.t === d.v), on = l.filter(x => V().units.has(x.id)); if (+d.n > 0) { const x = l.find(x => !V().units.has(x.id)); if (x) V().units.add(x.id); } else if (on.length && V().units.size > 1) V().units.delete(on[on.length - 1].id); mark = key(V().units); }
    else if (d.k === 'more') more = !more;
    else if (d.k === 'x') { sel = 0; V().units.clear(); note = ''; }
    else if (!a) return;
    else if (d.k === 'fn') { if (id && !a.fn) { was[a.id] = a.path.slice(a.i); go('set', { fn: 1 }); } else if (!id && a.fn) { const p = was[a.id]; go('set', { fn: 0, ...(p && !Sim.goWhy(S(), me(), p) ? { path: p } : {}) }); delete was[a.id]; } }
    else if (d.k === 'plus') { const x = near(a); if (x) go('add', { ids: [x.id] }); }
    else if (d.k === 'minus') { const l = mine(a.id).sort((x, y) => x.s - y.s); if (l.length > 1) u.go({ t: 'stop', ids: [l[0].id] }, 1); }
    else if (d.k === 'join') { const ids = troops().map(x => x.id); V().units.clear(); go('add', { ids }); }
    else if (d.k === 'redo') { setSel(mine(a.id).map(x => x.id)); note = 'Тяни от бригад новый путь: стрела пойдёт по нему.'; pool = [...V().units]; mark = key(pool); sel = 0; }
    else { go(d.k); if (d.k === 'drop') sel = 0; }
    settle(); View.touch(); u.paint(1);
  } };
  // ---------- полоса внизу ----------
  const btn = (k, t, cl = '', tt = '', v = '', off = false) => `<button class="b s ${cl}" data-a="or" data-k="${k}" data-v="${v}" title="${tt}" ${off ? 'disabled' : ''}>${t}</button>`, X = `<button class="x" data-a="or" data-k="x" aria-label="Закрыть">`;
  const MODE = [['man', 'Я сам', 'Рисуешь стрелы сам'], ['hold', 'На границе', 'ИИ сам расставит бригады и будет защищаться'], ['att', 'Наступать', 'ИИ сам поведёт бригады на врага']], modes = () => `<span class="seg gen3" role="group" aria-label="Кто командует">${MODE.map(([v, n, t]) => `<button data-a="gen" data-v="${v}" class="${R().gen === v ? 'on' : ''}" aria-pressed="${R().gen === v}" title="${t}">${n}</button>`).join('')}</span>`;
  const fore = f => f ? `<span class="pill ${F.tone(f.chance)}">${F.word(f.chance)}: ${f.chance}%</span> ≈ ${F.days(Math.max(1, f.days))}, потери ≈ ${u.n0(f.loss * 100)}%.` : '';
  function pullBar() {
    const t = P.cur, n = P.us.length, stay = V().units.size - n; if (P.kind === 'go') return `<div class="dr1 dtop"><p class="dsay"><b>${nm(t)}</b> · ${F.br(n)} · ${fore(P.F)}${stay ? ` ${F.br(stay)} останется в охране.` : ''}</p><small class="mut">Отпусти, чтобы отдать приказ</small></div>`;
    return `<p class="dsay ${P.kind === 'bad' ? 'bad' : ''}">${P.kind === 'bad' ? P.why : P.kind === 'move' ? `Перейти: ${nm(t)}` : 'Веди к вражескому району. Как поведёшь, так бригады и пойдут.'}</p>`;
  }
  function arrowBar(a) {
    const L = Sim.arrows(S(), me()), us = mine(a.id), f = F.look(a), goal = a.path[a.path.length - 1], [st, c] = F.ST(a), plus = near(a), pickd = V().units.size, w = f && f.bad, cool = (a.tcd || 0) - S().day, now = a.fn && a.ph === 'noise' ? Sim.foesNear(S(), me(), goal) : 0, set = (c, name, body, off, t = '') => `<select data-c="${c}" data-g="${a.id}" aria-label="${name}" title="${t || name}" ${off ? 'disabled' : ''}>${body}</select>`;
    const say = a.fn ? (a.ph === 'noise' ? `Врагов рядом: было ${a.e0}, стало ${now}. ${now > a.e0 ? 'Обман работает.' : 'Пока никто не пришёл.'}` : `Шумит у границы ${F.days(a.fd)} и отходит, район не берёт.`) : `${fore(f)}${w && w.chance < 85 ? ` Слабое место: ${nm(w.d)}. ${F.advise(w, f, us, a.rule, plus)}` : ''}`, msg = a.m && !/^(бой|собираемся)$/.test(a.m) ? ` ${u.up1(u.esc(a.m))}.` : '';
    return `<div class="dr1 dtop"><p class="dsay"><i class="num${a.fn ? ' fk' : ''}">${L.indexOf(a) + 1}</i> <b>${nm(goal)}</b> <span class="pill ${c}">${st}</span> ${say}${msg}</p>${X}${u.ic('x')}</button></div>
      <div class="dr1">${pickd ? btn('join', `Добавить выбранных: ${troops().length}`, 'p') : ''}<span class="seg">${[[0, 'Удар', 'Берёт районы и идёт до цели'], [1, 'Обманка', 'Шумит у границы, отвлекает врага и отходит']].map(([v, n, t]) => `<button data-a="or" data-k="fn" data-v="${v}" class="${(a.fn || 0) === v ? 'on' : ''}" title="${t}">${n}</button>`).join('')}</span>
      <span class="stq"><span>${F.mix(F.cnt(us))}</span><button data-a="or" data-k="minus" aria-label="Убрать бригаду" title="Убрать самую потрёпанную" ${us.length > 1 ? '' : 'disabled'}>−</button><b>${us.length}</b><button data-a="or" data-k="plus" aria-label="Добавить бригаду" title="${plus ? 'Подойдёт ближайшая свободная' : 'Свободных бригад нет'}" ${plus ? '' : 'disabled'}>+</button></span>
      ${a.st === 'go' || a.st === 'back' ? btn('pause', 'Пауза') : btn('run', a.st === 'wait' ? 'Дальше' : 'Продолжить', 'p')}${a.fn ? '' : btn('redo', 'Другой путь', '', 'Нарисовать эту стрелу заново')}${btn('drop', 'Отменить', '', 'Стрела исчезнет, бригады станут свободны')}<span class="lnk"><button data-a="or" data-k="more" aria-expanded="${more}">${more ? 'Скрыть настройки' : 'Настройки'}</button></span></div>
      ${more ? `<div class="dr1">${a.d0 === undefined && a.op !== undefined ? set('ardl', 'Когда начать', F.opts(F.WHEN, a.dl || 0)) : ''}${a.fn ? set('arfd', 'Сколько шуметь', F.opts(F.NOISE, a.fd)) : set('arkeep', 'Охрана взятых районов', F.opts(F.KEEP, a.keep || 0)) + set('arrule', 'После каждого района', F.opts(Object.entries(F.RULE).map(([k, [n]]) => [k, n]), a.rule)) + set('arback', 'Когда отходить', F.opts(F.BACK, a.back)) + set('artac', 'Тактика', F.tacOpts(us, a.path.slice(a.i), a.tac), cool > 0, cool > 0 ? `Сменить можно через ${F.days(cool)}` : u.TACT[a.tac][1])}</div>` : ''}`;
  }
  function unitBar() {
    const ids = V().units, k = key(ids); if (k !== mark) { if (!P) note = ''; pool = [...ids]; mark = k; } const us = byId([...ids]), all = F.cnt(byId(pool)), on = F.cnt(us), av = q => us.reduce((s, x) => s + Math.max(0, x[q]), 0) / us.length, war = u.enemies().length, go = war ? troops() : us, gs = new Set(us.map(x => x.g)), g = gs.size === 1 ? [...gs][0] : 0, AR = g && (R().arm || {})[g], moving = us.some(x => x.path.length), stay = us.length - go.length;
    return `<div class="dr1 dtop"><p class="dsay">${note || (war ? '<b>Тяни от бригад стрелу к врагу</b> или нажми на его район.' : 'Нажми на район, куда идти.')} Состав ${u.n0(av('s'))}%, дух ${u.n0(av('org'))}%.${stay ? ` ${F.br(stay)} останется в охране.` : ''}</p>${X}${u.ic('x')}</button></div>
      <div class="dr1">${F.TY.filter(t => all[t]).map(t => `<span class="stq" title="${DATA.units[t].n}">${u.ic(t)}<button data-a="or" data-k="t" data-v="${t}" data-n="-1" aria-label="${DATA.units[t].n}: меньше" ${on[t] && us.length > 1 ? '' : 'disabled'}>−</button><b>${on[t] || 0}</b><button data-a="or" data-k="t" data-v="${t}" data-n="1" aria-label="${DATA.units[t].n}: больше" ${(on[t] || 0) < all[t] ? '' : 'disabled'}>+</button><small>из ${all[t]}</small></span>`).join('')}${moving || us.some(Sim.busy) ? '<button class="b s" data-a="stop" title="Бригады остановятся и станут свободны">Стоп</button>' : ''}<span class="lnk"><button data-a="or" data-k="more" aria-expanded="${more}">${more ? 'Скрыть' : 'Ещё'}</button></span></div>
      ${more ? `<div class="dr1">${AR ? `<b class="gnum">Армия ${g}</b>${u.ordSeg(g, AR.ord)}` : '<button class="b s" data-a="anew" title="Номер 1–9, потом звать их вместе: Shift и цифра">Объединить в армию</button>'}<button class="b s" data-a="disband" title="Бригады исчезнут навсегда">Расформировать</button></div>` : ''}`;
  }
  function idleBar() { // война, ничего не выбрано: кто командует и с чего начать
    const n = Sim.freeUnits(S(), me()).length, g = R().gen; return `<div class="dr1 idl">${modes()}<p class="dsay">${fr ? 'Обведи бригады на карте.' : g === 'man' ? n ? 'Нажми на бригады и тяни от них стрелу к врагу.' : 'Все бригады заняты.' : g === 'hold' ? 'ИИ сам держит границу.' : 'ИИ сам ведёт бригады на врага.'}</p><span class="dgo">${btn('frame', 'Обвести', fr ? 'p' : '', 'Выбрать бригады рамкой. На компьютере можно с Shift')}${n ? btn('all', `Все: ${n}`, '', 'Выбрать все свободные бригады') : ''}</span></div>`;
  }
  function bar(idle) { settle(); if (P && P.on) return pullBar(); const a = arrow(); if (a) return arrowBar(a); if (V().units.size) return unitBar(); note = ''; more = false; return idle ? idleBar() : ''; }
  const keyb = e => { if (e.key === 'Escape') { if (P && P.on) { stop(); u.paint(1); return true; } if (fr || sel) { fr = false; sel = 0; settle(); View.touch(); u.paint(1); return true; } } if (e.key === 'Delete' && arrow()) { A.or({ k: 'drop' }); return true; } return false; };
  return { attach(x) { u = x; }, A, loose, grab, pull, drop, stop, flag, tap, bar, keyb, modes, off() { stop(); sel = 0; fr = false; note = ''; want = 0; V().arrow = 0; }, unpick() { sel = 0; V().arrow = 0; }, get hold() { return !!P; }, get pulling() { return !!P && P.on; }, get frame() { return fr; }, framed() { fr = false; } };
})();
