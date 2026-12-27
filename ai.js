// Соперники и помощники. ИИ пользуется теми же командами Sim.cmd, что и игрок.
// Эти же функции работают на игрока: советник строит (R.adv), генштаб водит войска (R.gen).
const AI = (() => {
  if (typeof Sim === 'undefined' && typeof require !== 'undefined') globalThis.Sim = require('./sim.js');
  const X = Sim, rnd = S => X.rnd(S);

  function tick(S) {
    const ids = X.alive(S), D = DATA.difficulty[S.diff];
    ids.forEach((id, i) => {
      const R = S.r[id], h = X.isHum(S, id); if (!R.alive || R.out) return; // капитулировала: ждёт решения победителя
      const w = X.enemies(S, id).length;
      if ((!h || R.adv) && (S.day + i * 3) % D.think === 0) economy(S, id, h);
      if (!h) {
        if ((S.day + i * 3) % D.think === 0) plans(S, id);
        if ((S.day + i * 5) % (D.think * 2 + 4) === 0) diplomacy(S, id, D);
        if ((S.day + i * 7) % 20 === 0) { business(S, id, D); scale(S, id); spies(S, id, D); }
      }
      // у игрока: штаб области ведёт бригады вне армий, а у каждой армии свой приказ
      const arm = h && R.arm || {}, free = u => !u.g || !arm[u.g], orders = [[(!h || R.gen !== 'man') && (h ? R.gen : 'att'), free]];
      for (const g in arm) if (arm[g].ord !== 'man') orders.push([arm[g].ord, u => u.g === +g, +g]);
      for (const [mode, pick, g] of orders) { if (!mode) continue; if (w) { if ((S.day + i) % 2 === 0) general(S, id, mode, pick, g); } else if ((S.day + i) % 12 === 0) guard(S, id, pick); }
    });
  }

  // ---------- хозяйство ----------
  function economy(S, id, h) {
    const R = S.r[id], f = R.f, w = X.enemies(S, id).length, mode = h ? R.adv : 1, res = h ? 60 : w ? 30 : 25;
    if (!h) finance(S, id, w);
    if (h && w) army(S, id, h, w, res); // в войну советник сначала собирает войска, потом строит
    care(S, id, res); if (!h) grow(S, id, res);
    for (let k = 0; k < 2 && R.q.length < X.slots(S, id) + 1; k++) {
      const soon = b => R.q.filter(p => p.b === b).length; let b = null;
      if (f.enS + soon('tec') * 6 + soon('green') * 4 < f.enD * 1.04) b = R.tech.energy >= 4 && R.money > 700 ? 'aes' : (R.tech.energy >= 1 && (R.eco < 50 || rnd(S) < .35) ? 'green' : 'tec');
      else if (f.waS + soon('aqua') * 3 < f.waD * 1.04) b = 'aqua';
      else if (R.happy < 48) b = 'home'; else if (R.eco < 32 && R.tech.energy >= 1) b = 'green';
      else {
        const W = { fact: R.metal > 60 ? 3 + R.ai.biz * 2 : .5, mine: f.metal < f.metalD + 1 ? 3 : 1.2, oil: 1.8, uni: 1.2 + R.ai.sci * 2, road: 1.6, farm: f.food < f.foodD ? 2.2 : .8, home: R.happy < 62 ? 2.2 : .7, base: .3 + R.ai.aggr * .9 + w, green: R.tech.energy >= 1 ? .6 : 0 };
        if (mode === 2) { W.fact *= 2.5; W.oil *= 2; W.road *= 2; W.base = 0; } if (mode === 3) { W.home *= 4; W.uni *= 2; W.green *= 2; W.base = 0; } if (mode === 4) { W.base *= 6; W.fact *= 1.5; }
        b = wpick(S, W);
      }
      const c = X.cost(S, id, 'b', b) * 1.2; if (R.money < c + res) { if (b === 'aes') continue; return army(S, id, h, w, res); }
      const d = site(S, id, b); if (d) X.cmd(S, id, { t: 'build', d, b }); else if (b === 'tec' || b === 'green') { const e = site(S, id, b === 'tec' ? 'green' : 'tec'); if (e) X.cmd(S, id, { t: 'build', d: e, b: b === 'tec' ? 'green' : 'tec' }); }
    }
    army(S, id, h, w, res);
    if (h && R.money > 350 && !w) business(S, id);
  }
  // места и специализация: выбирает раз и навсегда по земле и людям, расширяет самый тесный из ценных районов
  function grow(S, id, res) {
    const R = S.r[id], ds = X.own(S, id), free = ds.find(d => S.d[d].spec === undefined && X.used(S, d) >= 4); if (free) X.cmd(S, id, { t: 'spec', d: free, v: X.specHint(S, free) });
    if (X.enemies(S, id).length || rnd(S) > .3) return; const d = ds.filter(d => X.slotsOf(S, d) - X.used(S, d) <= 1 && !X.extWhy(S, id, d)).sort((a, b) => X.value(b) - X.value(a))[0]; if (d && R.money > X.extCost(S, id, d) * 1.5 + res) X.cmd(S, id, { t: 'ext', d });
  }
  // районы: сначала обещанное, потом самый обделённый из тех, кто уже недоволен
  function care(S, id, res) {
    const R = S.r[id]; if (R.q.length > X.slots(S, id) || !X.isHum(S, id) && R.ai.dip < .3) return; /* замкнутый аким районы не слушает */ const put = (d, b) => !R.q.some(p => p.d === d && p.b === b) && R.money > X.cost(S, id, 'b', b, d) + res && X.cmd(S, id, { t: 'build', d, b }).ok;
    for (const d of X.own(S, id)) if (S.d[d].pr && put(d, S.d[d].pr.b)) return;
    if (rnd(S) > .12 - R.ai.aggr * .08) return; const d = X.own(S, id).filter(d => (S.d[d].g || 0) > 20).sort((a, b) => S.d[b].g - S.d[a].g)[0]; if (!d) return; const l = X.lack(S, d); if (l && l[1]) put(d, l[1]);
  }
  function programs(S, id, w) {
    const R = S.r[id]; if (w || X.progs(S, id) >= X.PROGS || R.money < 170 || rnd(S) > .35) return; let best = null, bs = 0;
    for (const d of X.own(S, id)) for (let n = 0; n < 5; n++) if (!X.stepWhy(S, id, d, n)) { const s = (X.value(d) + 4 + (S.d[d].g || 0) * .3) * (.5 + rnd(S)); if (s > bs) { bs = s; best = [d, n]; } }
    if (best) X.cmd(S, id, { t: 'step', d: best[0], n: best[1] });
  }
  // займы: в войну или в кассовый разрыв берёт, при запасе возвращает
  function finance(S, id, w) {
    const R = S.r[id];
    if ((R.money < 0 || (w && R.money < 25)) && (R.debt || 0) < X.loanLimit(S, id) * .6) X.cmd(S, id, { t: 'loan', v: 1 });
    else if (R.debt > 0 && !w && R.money > X.LOAN + 120) X.cmd(S, id, { t: 'loan', v: -1 });
  }
  function wpick(S, W) { let s = 0; for (const k in W) s += W[k]; let x = rnd(S) * s; for (const k in W) { x -= W[k]; if (x <= 0) return k; } return 'fact'; }
  function site(S, id, b) {
    const R = S.r[id]; let best = null, bs = -1e9;
    for (const d of X.own(S, id)) {
      if (X.canBuild(S, id, d, b)) continue; const q = X.D0[d], x = S.d[d]; let s = x.loy * .05 - (x.b[b] || 0) * 2 + (X.suits(S, d, b) ? 4 : 0);
      if (b === 'farm') s += q.food * 4; else if (b === 'mine') s += (q.metal + q.uran * .7) * 4; else if (b === 'oil') s += q.oil * 4; else if (b === 'tec') s += q.coal * 5 + Math.min(4, x.pop / 200); else if (b === 'aqua') s += q.water; else if (b === 'base') s += (d === R.cap ? 4 : 0) + (X.M.nb[d].some(n => S.d[n].o !== id && !X.ally(S, id, S.d[n].o)) ? 3 : 0); else if (b === 'road') s += x.base * 30; else if (b === 'green') s += 1; else s += Math.min(8, x.pop / 60);
      s += rnd(S) * 1.5; if (s > bs) { bs = s; best = d; }
    }
    return best;
  }
  function army(S, id, h, w, res) {
    const R = S.r[id]; if (h && !R.adv) return;
    // в мирное время советник (кроме режима «Армия») держит гарнизон и не набирает в убыток
    const calm = h && !w && R.adv !== 4; if (calm && R.f.net < .3) return;
    const us = X.unitsOf(S, id), n = us.length + R.rq.length, cp = X.cap(S, id), fear = Math.max(0, ...X.neighbours(S, id).filter(b => !X.ally(S, id, b)).map(b => X.strength(S, b) / Math.max(20, X.strength(S, id)) - 1));
    const want = w ? cp : calm ? Math.round(cp * .45) : Math.round(cp * Math.min(1, .42 + R.ai.aggr * .28 + Math.min(.25, fear * .15) + S.diff * .05 + Math.min(.15, S.day / 9000)));
    for (let k = 0; k < (w ? 3 : 1) && n + k < want; k++) {
      const c = { inf: 0, art: 0, arm: 0, air: 0 }; us.forEach(u => c[u.t]++); R.rq.forEach(u => c[u.t]++); const t = n + k + 1; let u = 'inf';
      if (R.tech.mil >= 3 && c.air / t < .22 && R.fuel > 40) u = 'air'; else if (R.tech.mil >= 1 && c.arm / t < .2 && R.fuel > 60) u = 'arm'; else if (c.art / t < .24) u = 'art';
      if (R.money < X.cost(S, id, 'u', u) + (w ? 5 : res + 20)) u = 'inf'; if (R.money < X.cost(S, id, 'u', u) + (w ? 5 : res + 20)) return; if (!X.cmd(S, id, { t: 'recruit', u }).ok) return;
    }
  }
  // тактика под положение: слабый обороняется, танковый идёт рывком, у кого пушки — осаждает; восстановление быстрее, пока идёт война и есть деньги
  function warPlan(S, id) {
    const R = S.r[id], en = X.enemies(S, id), us = X.unitsOf(S, id), n = us.length || 1, part = (...t) => us.filter(u => t.includes(u.t)).length / n; R.back = 30; R.fill = R.money > 220 ? 2 : R.money < 25 ? 0 : 1; if (S.diff < 1 || X.inWay(S, id)) return;
    const foe = en.reduce((a, b) => a + X.strength(S, b), 0), k = X.strength(S, id) / Math.max(8, foe), v = !en.length ? R.tac || '' : k < .75 ? 'deep' : part('arm', 'air') > .34 && R.fuel > 60 ? 'blitz' : part('art') > .3 && k < 1.5 ? 'siege' : k > 1.8 ? 'wide' : 'pincer'; if (v !== (R.tac || '')) X.cmd(S, id, { t: 'tac', v });
  }
  function plans(S, id) {
    const R = S.r[id]; warPlan(S, id);
    if (!R.res) { const W = {}; for (const k in R.tech) if (R.tech[k] < 5) W[k] = 1.2 + (5 - R.tech[k]) * .4; if (W.mil) W.mil *= .7 + R.ai.aggr; if (W.energy && R.f.enR < 1) W.energy *= 2.5; if (W.agro && (R.f.waR < 1 || R.food < 60)) W.agro *= 2.5; if (Object.keys(W).length) X.cmd(S, id, { t: 'res', k: wpick(S, W) }); else if (S.diff >= 2 && !X.conq(S) && R.money > 900 && !R.vic.projOn && S.day > (S.diff === 3 ? 11000 : 13500)) X.cmd(S, id, { t: 'proj' }); }
    const way = { ind: R.eco < 50, energy: R.eco < 55 || R.f.enR >= 1.15, agro: R.happy < 55, dig: R.ai.sci > .45, mil: R.ai.aggr < .5 }; // пути науки: 1 — второй
    for (const k in way) if (!X.docWhy(R, k)) X.cmd(S, id, { t: 'doc', k, v: way[k] ? 1 : 0 });
    if (!R.foc.cur) { const a = X.focusList(id).filter(F => X.focusReady(R, F)); if (a.length) { const W = {}; a.forEach(F => W[F.id] = F.own ? 3 : F.br === 'a' ? .5 + R.ai.aggr * 2 : F.br === 'b' ? .8 + R.ai.biz : F.br === 'n' ? .6 + R.ai.sci * 1.4 : F.br === 'd' ? .4 + R.ai.dip * 1.4 : 1.5); X.cmd(S, id, { t: 'focus', f: wpick(S, W) }); } }
    programs(S, id, X.enemies(S, id).length);
    const P = (k, v) => { if (R.pol[k] !== v) X.cmd(S, id, { t: 'pol', k, v }); };
    P('tax', R.happy < 42 ? 0 : R.happy > 64 ? 2 : 1); P('draft', X.enemies(S, id).length && R.happy > 40 ? 2 : 1); P('social', R.money < 0 ? 0 : R.happy < 46 && R.money > 150 ? 2 : 1); P('green', R.eco < 30 ? 2 : 1);
  }
  function business(S, id, D) {
    const R = S.r[id]; if (R.money < 160 + (1 - R.ai.biz) * 200) return; const mine = X.shareOf(S, id); if (mine > (S.diff < 2 ? .2 : S.diff === 2 ? .3 : .45)) return;
    const c = S.co.filter(q => q.free >= 10 && X.coOpen(S, q)).map(q => ({ q, s: (S.d[q.d].o === id ? 2 : 0) + (q.sh[id] ? 1 : 0) + rnd(S) * 2 - X.coVal(S, q) * .1 / R.money * 3 })).sort((a, b) => b.s - a.s)[0]; if (c && X.coVal(S, c.q) * .1 < R.money * .5) X.cmd(S, id, { t: 'buyco', c: c.q.id });
    const g = S.co.filter(q => q.sh[id] >= 50 && S.d[q.d].o === id && q.l + X.CO_STEP <= X.CO_MAX && X.coOpen(S, q) && X.growPrice(S, q) < R.money * .35)[0]; if (g) X.cmd(S, id, { t: 'growco', c: g.id });
  }
  // расширяет удачные стартапы, когда деньги свободны
  function scale(S, id) { const R = S.r[id]; if (X.enemies(S, id).length) return; const g = X.GOODS.find(g => !X.growWhy(S, id, g) && R.money > X.growCost(S, id, g) * 2 + 150); if (g) X.cmd(S, id, { t: 'sugrow', g }); }
  function spies(S, id, D) {
    const hum = S.diff >= 2 && X.enemies(S, id).find(b => X.isHum(S, b) && !((S.r[id].intel || {})[b] > S.day)); if (hum && !S.r[id].ops.length && S.r[id].infl >= DATA.ops.intel.c * 2 && rnd(S) < .3) return void X.cmd(S, id, { t: 'op', k: 'intel', b: hum }); // разведка в войну раскрывает обманки игрока
    const R = S.r[id]; if (S.diff < 1 || R.infl < 90 || R.ops.length || rnd(S) > .25 + D.aggr * .2) return;
    const c = X.neighbours(S, id).filter(b => X.rel(S, id, b) < -5 && !X.ally(S, id, b) && !X.pact(S, id, b)); if (!c.length) return; const b = X.pick(S, c), lure = X.own(S, b).some(d => d !== S.r[b].cap && S.d[d].loy < 34 && X.M.nb[d].some(n => S.d[n].o === id));
    X.cmd(S, id, { t: 'op', k: lure ? 'lure' : X.stirAt(S, b) && rnd(S) < .4 ? 'stir' : X.pick(S, ['propaganda', 'sabotage', 'steal']), b });
  }

  // ---------- «Завоевание»: за какой победой идёт аким ----------
  // caps — «Три столицы» (сильные, у кого уже есть столица), khan — «Великий хан» (остальные из сильных): побеждённых не присоединяет, а берёт в данники.
  function quest(S, id) {
    const R = S.r[id]; if (!X.conq(S) || X.isHum(S, id)) return;
    const my = X.strength(S, id), rank = X.alive(S).filter(b => b !== id && X.strength(S, b) > my).length, n = X.capsOf(S, id).length;
    R.quest = R.lord ? '' : n >= 2 ? 'caps' : X.payers(S, id).length ? 'khan' : rank > 5 ? '' : n && R.ai.aggr >= .5 ? 'caps' : 'khan';
    const t = R.quest === 'caps' && X.CAPS.find(d => X.war(S, id, S.d[d].o));
    if (t) { R.aim = t; R.hunt = 1; } else if (R.hunt) { delete R.aim; delete R.hunt; }
  }

  // ---------- дипломатия ----------
  function diplomacy(S, id, D) {
    const R = S.r[id], al = X.alive(S).filter(b => b !== id), nb = X.neighbours(S, id), en = X.enemies(S, id), go = (k, b, x) => X.cmd(S, id, Object.assign({ t: 'dip', k, b }, x || {}));
    const cool = (k, b) => (R.cd[k + b] || 0) > S.day;
    quest(S, id); const Q = R.quest, miss = Q === 'caps' ? X.CAPS.filter(d => S.d[d].o !== id) : [];
    // мир
    for (const b of en) {
      const ws = X.warScore(S, id, b), days = S.day - S.war[X.key(id, b)]; if (days < 70) continue; const tired = R.exh > 11 || ws < -.12 || days > 420 || en.length > 1;
      if (!tired) continue; const k = ws > .04 ? 'keep' : ws < -.25 ? 'keep' : 'white';
      if (X.consider(S, k, b, id).s > -4 || days > 600) { if (X.isHum(S, b)) { if (!cool('of', b)) { X.offer(S, k, id, b); R.cd['of' + b] = S.day + 45; } } else if (X.consider(S, k, id, b).s >= 0 || days > 800) X.deal(S, k, id, b); }
    }
    // проигрываем сильно: предложить подчинение, пока есть что сохранить; сильно ведём — потребовать дани
    for (const b of en) { if (cool('tr', b) || S.r[b].lord || R.lord || X.locked(S, id, b) || X.yieldWhy(S, id, b)) continue; const ws = X.warScore(S, id, b), k = X.blocStr(S, b) / Math.max(8, X.blocStr(S, id));
      if ((ws < -.18 || k > 2.4) && k > 1.4 && rnd(S) < .5) { const t = X.fairTerms(S, id, b); if (X.termWhy(S, id, b, t, id).s >= 0) { go('yield', b, t); if (R.lord) return; } }
      else if (X.isHum(S, b) && k < .6 && ws > .1 && rnd(S) < .3) go('demand', b, X.fairTerms(S, b, id));
      else if (Q === 'khan' && k < .8 && ws > 0) go('demand', b, X.fairTerms(S, b, id)); }
    // под покровительством: выкупиться, когда есть деньги, или восстать, когда сильнее
    const khan = R.lord && S.r[R.lord].quest === 'khan' && !X.isHum(S, R.lord) && X.rel(S, id, R.lord) >= 20; // хан, который ладит с данниками: выкупаться не торопятся
    if (R.lord) { if (!khan && !X.lordWhy(S, id, 'buy') && R.money > X.ransom(S, id) * 1.6) X.cmd(S, id, { t: 'lord', k: 'buy' }); else if (!X.lordWhy(S, id, 'rise') && X.rel(S, id, R.lord) < 20 && X.strength(S, id) > X.blocStr(S, R.lord) * (1.25 - R.ai.aggr * .45) && rnd(S) < .3) X.cmd(S, id, { t: 'lord', k: 'rise' }); }
    // торговля, делегации, договоры
    const friend = al.filter(b => !en.includes(b)).sort((a, b) => X.rel(S, id, b) - X.rel(S, id, a));
    const ask = (k, b) => { if (X.isHum(S, b)) { if (!cool('of' + k, b)) { X.offer(S, k, id, b); R.cd['of' + k + b] = S.day + 150; } } else if (!cool(k, b)) go(k, b); };
    for (const b of friend) if (!X.trade(S, id, b) && X.rel(S, id, b) > 4 && rnd(S) < .3) { ask('trade', b); break; }
    if (R.infl > 45 && rnd(S) < .3 + R.ai.dip * .4) { const b = X.pick(S, nb.length ? nb : al); if (!en.includes(b) && X.rel(S, id, b) < 50 && !cool('visit', b)) go('visit', b); }
    if (!Q && rnd(S) < .16) { const b = friend.find(q => nb.includes(q) && !X.pact(S, id, q) && !X.ally(S, id, q) && X.rel(S, id, q) > 18 && (X.strength(S, q) > X.strength(S, id) * .9 || R.ai.aggr < .5)); if (b && X.strength(S, b) > X.strength(S, id) * .8) ask('pact', b); }
    const lead = X.leader(S), room = !X.blocFull(S, id);
    if (room && !Q && !R.lord && R.infl > 35 && rnd(S) < .18 + R.ai.dip * .25 + (lead && lead !== id ? .2 : 0)) { const b = !X.inWay(S, id) && friend.find(q => !X.ally(S, id, q) && !X.inWay(S, q) && !S.r[q].bloc && !S.r[q].lord && X.rel(S, id, q) > 36); if (b) ask('ally', b); }
    // помощь союзнику
    for (const b of X.blocOf(S, id)) if (b !== id) for (const e of X.enemies(S, b)) if (!X.war(S, id, e) && !X.ally(S, id, e) && !X.pact(S, id, e) && !X.isHum(S, e) && rnd(S) < .12 && X.rel(S, id, b) > 30) X.cmd(S, id, { t: 'dip', k: 'war', b: e });
    // помощь: попросить при нужде, поддержать союзника на войне или врага своего соперника
    if (rnd(S) < .25) {
      const need = R.food < 15 && R.f.food < R.f.foodD ? 'food' : R.fuel < 12 && en.length ? 'fuel' : R.money < 15 && R.f.net < 0 ? 'money' : '', pal = friend.find(b => X.rel(S, id, b) > 25 || X.ally(S, id, b)); if (need && pal && !cool('hq', pal)) { const n = Math.min(60, X.helpMax(S, pal, need)); if (n >= 15) X.cmd(S, id, { t: 'hlp', k: 'ask', b: pal, g: need, n, loan: +(X.rel(S, id, pal) < 45) }); }
      if (!en.length && R.money > 150 && !cool('hs', '')) { const rv = R.rival, hot = b => X.enemies(S, b).length && !X.enemies(S, b).some(e => X.ally(S, id, e)), other = b => X.enemies(S, b).some(e => e === rv || (S.hlp || []).some(h => h.a === rv && h.b === e && !h.sec)); const b = al.find(b => hot(b) && X.ally(S, id, b)) || al.find(b => hot(b) && b !== rv && other(b) && X.rel(S, id, b) > -10);
        if (b) { const n = Math.min(80, X.helpMax(S, id, 'money')); if (n >= 20) { X.cmd(S, id, { t: 'hlp', k: 'send', b, g: 'money', n, p: 'mil', sec: +(!X.ally(S, id, b) && rnd(S) < .6) }); R.cd.hs = S.day + 150; } } }
    }
    // восстание у недруга: помочь деньгами
    if (R.money > 260 && !en.length && R.ai.aggr > .3) { const b = al.find(b => X.rebels(S, b) && X.judges(S, b).includes(id) && X.rel(S, id, S.r[b].by0) < -10 && !X.ally(S, id, S.r[b].by0) && !cool('aid', b)); if (b && rnd(S) < .06) go('aid', b); }
    // смена соперника
    if (!R.rival || !S.r[R.rival].alive || X.ally(S, id, R.rival)) { const c = nb.filter(b => !X.ally(S, id, b)); R.rival = c.length ? X.pick(S, c) : null; }
    // союз живёт, пока выгоден
    if (R.bloc && !R.lord && !en.length && rnd(S) < .02) X.cmd(S, id, { t: 'dip', k: 'leave', b: X.blocOf(S, id).find(b => b !== id) });
    // хан не забывает своих данников: ездит к самому обиженному
    if (Q === 'khan' && R.infl > 45) { const b = al.filter(b => S.r[b].lord === id && X.rel(S, id, b) < 50 && !cool('visit', b)).sort((a, b) => X.rel(S, id, a) - X.rel(S, id, b))[0]; if (b) go('visit', b); }
    // союзники, которые не данники, мешают идти дальше
    if (Q && R.bloc && !en.length && rnd(S) < .05) { const m = X.blocOf(S, id).filter(b => b !== id); if (m.every(b => S.r[b].lord !== id && !X.isHum(S, b))) X.cmd(S, id, { t: 'dip', k: 'leave', b: m[0] }); }
    // война
    if (X.inWay(S, id)) return; // борьбу района с областью ведёт Sim.ways
    if (S.day < D.peace || en.length || R.infl < 45 || R.lord || R.happy < 38 || R.money < 20 || R.f.loy < (S.diff === 3 ? 50 : 62)) return;
    const my = X.blocStr(S, id); let best = null, bs = 0;
    // у хана соседи — свои же данники: цели ищет и за их землёй, если они в союзе и пропускают войска
    const far = Q ? X.blocOf(S, id).filter(x => S.r[x].lord === id).flatMap(x => X.neighbours(S, x)) : [];
    for (const b of new Set([...nb, ...far])) { if (b === id) continue;
      if (Neigh.mind(S, id, b) >= Neigh.KIND || X.ally(S, id, b) || S.r[b].lord === id || X.locked(S, id, b) || X.pact(S, id, b) || X.truce(S, id, b) || !Q && X.rel(S, id, b) > (b === R.rival ? 25 : 10) + Math.min(30, S.day / 365) /* идущий за победой на дружбу не смотрит */) continue;
      const q = my / Math.max(15, X.blocStr(S, b)), hum = X.isHum(S, b), need = 1.42 - (Q ? .1 : 0) - D.aggr * .12 - R.ai.aggr * .2 - Math.min(.35, S.day / 365 * .015); if (q < need) continue;
      let s = (q - need + .25) * (1 + X.enemies(S, b).length * .6) * (1 - X.rel(S, id, b) / 120) * Math.sqrt(X.regVal(S, b) / 40); if (hum) { if (S.day < D.calm) continue; s *= D.hum; } s *= 1 - Neigh.mind(S, id, b) / 60; /* помнит добро и обиду */ if (miss.some(d => S.d[d].o === b)) s *= 4; else if (miss.some(d => X.M.nb[d].some(n => S.d[n].o === b))) s *= 1.5; /* идёт за столицами */ if (b === lead) s *= 1.5; if (b === R.rival) s *= 1.6; const wu = X.unitsOf(S, b); if (S.r[b].exh > 6 || wu.length && wu.reduce((a, u) => a + u.s, 0) / wu.length < 65) s *= 1.5; /* ослаблен войной */ if (s > bs) { bs = s; best = b; }
    }
    if (best && rnd(S) < Math.min(.4, bs * .04 * D.aggr * (.4 + R.ai.aggr))) go('war', best);
  }

  // ---------- войска ----------
  function near(S, id) { // районы, откуда видно врага
    const F = {}; for (const d in S.d) { const o = S.d[d].o; if (!X.ally(S, id, o)) continue; const e = X.M.nb[d].filter(n => X.war(S, id, S.d[n].o)); if (e.length) F[d] = e; } return F;
  }
  // Охрана центра: сильнейшие бригады штаба стоят в центре области и в наступление не идут. Если к центру подошёл враг, часть войск возвращается.
  const guardN = (S, id) => { const R = S.r[id]; return R.guard !== undefined ? R.guard : X.isHum(S, id) ? 1 : X.unitsOf(S, id).length > 5 ? 2 : 1; };
  function capGuard(S, id, pick) {
    const R = S.r[id], c = R.cap; if (S.d[c].o !== id || S.r[id].way) return new Set(); const all = X.unitsOf(S, id).filter(u => pick(u) && !X.busy(u)), n = all.length < 3 ? 0 : Math.min(guardN(S, id), all.length - 2), pw = u => DATA.units[u.t].def * u.s * (1 + .04 * u.xp);
    const near1 = X.M.nb[c].some(d => X.war(S, id, S.d[d].o) || S.u.some(u => u.d === d && X.war(S, id, u.o))) || S.d[c].bt, G = all.filter(u => u.gd); while (G.length > n) delete G.pop().gd;
    if (n && G.length < n) for (const u of all.filter(u => !u.gd && !u.f && u.nl === undefined).sort((a, b) => pw(b) - pw(a)).slice(0, n - G.length)) { u.gd = 1; G.push(u); }
    const back = near1 ? all.filter(u => !u.gd && !u.f && u.d !== c && u.s > 35).sort((a, b) => Math.hypot(X.M.c[a.d][0] - X.M.c[c][0], X.M.c[a.d][1] - X.M.c[c][1]) - Math.hypot(X.M.c[b.d][0] - X.M.c[c][0], X.M.c[b.d][1] - X.M.c[c][1])).slice(0, Math.max(0, 3 - all.filter(u => u.d === c).length)) : [];
    for (const u of [...G, ...back]) { if (u.f) continue; const to = u.path[u.path.length - 1] || u.d; if (to === c) continue; const p = X.route(S, id, u.d, c, true); if (p) { u.path = p; u.p = 0; } }
    return new Set([...G, ...back].map(u => u.id));
  }
  function hops(S, t) { const D = { [t]: 0 }, q = [t]; while (q.length) { const x = q.shift(); for (const n of X.M.nb[x]) if (D[n] === undefined) { D[n] = D[x] + 1; q.push(n); } } return D; }
  function general(S, id, mode, pick = () => true, g = 0) {
    const R = S.r[id], O = g && (R.arm || {})[g] || R, tac = O.tac === undefined ? R.tac || '' : O.tac, G = R.gl !== undefined ? new Set(X.unitsOf(S, id).filter(u => u.gd).map(u => u.id)) : g ? new Set() : capGuard(S, id, pick), rest = Math.max(35, (R.back || 0) + 12);
    if (O.aim && X.ally(S, id, S.d[O.aim].o)) delete O.aim; const H = O.aim ? hops(S, O.aim) : null;
    const F = near(S, id), by = {}, mine = X.unitsOf(S, id).filter(u => pick(u) && !X.busy(u) && !G.has(u.id)); for (const u of S.u) (by[u.d] = by[u.d] || []).push(u);
    const bad = t => (by[t] || []).filter(e => X.war(S, id, e.o)); const used = new Set();
    for (const u of mine) if (u.path.length) { const t = u.path[0], hot = X.war(S, id, S.d[t].o); if (hot && (u.org < 25 || (S.d[t].bt && S.d[t].ratio < .55))) { u.path = []; u.p = 0; } else if (hot) used.add(u.id); else if (S.day % 10 === 0 && !F[u.path[u.path.length - 1]]) { u.path = []; } else used.add(u.id); }
    for (const [t, n] of X.baits(S, id)) { // поверили обманке: стягиваем к этому району ближайшие бригады, даже с других участков
      let k = n - mine.filter(u => (u.path.length ? u.path[u.path.length - 1] : u.d) === t).length; for (const u of mine) if (u.d === t && !u.path.length) used.add(u.id);
      for (const u of mine.filter(u => !used.has(u.id) && !u.f && !u.r && u.d !== t && u.s > 35).sort((a, b) => Math.hypot(X.M.c[a.d][0] - X.M.c[t][0], X.M.c[a.d][1] - X.M.c[t][1]) - Math.hypot(X.M.c[b.d][0] - X.M.c[t][0], X.M.c[b.d][1] - X.M.c[t][1]))) { if (k-- <= 0) break; const p = X.route(S, id, u.d, t, true); if (p && p.length) { u.path = p; u.p = 0; used.add(u.id); } }
    }
    // удары
    const T = {}; for (const d in F) if ((by[d] || []).some(u => u.o === id)) for (const t of F[d]) if (!X.wayShut(S, id, t)) (T[t] = T[t] || []).push(d);
    const L = Object.keys(T).map(t => {
      const av = T[t].flatMap(d => by[d].filter(u => u.o === id && pick(u) && !X.busy(u) && !G.has(u.id) && !used.has(u.id) && !u.r && u.org > 45 && u.s > rest)), df = bad(t), need = X.defend(S, df, t, .1), a = av.length ? X.attack(S, av, t).a : 0, back = S.d[t].pre && X.ally(S, id, S.d[t].pre);
      return { t, av, df, need, k: a / need, v: (X.value(t) + (S.r[S.d[t].o].cap === t ? 12 : 0)) * (back ? 2.5 : 1) * (df.length ? 1 : 1.8) * (H ? 1 + 4 / (1 + (H[t] === undefined ? 9 : H[t])) : 1) * (tac === 'pincer' && T[t].length > 1 ? 1.5 : 1), back };
    }).filter(q => q.k > (mode === 'att' ? (S.diff >= 2 ? 1.12 : 1.2) + (tac === 'deep' ? .3 : tac === 'siege' ? .1 : 0) : 1.35) && (mode === 'att' || q.back)).sort((a, b) => b.v * Math.min(2.5, b.k) - a.v * Math.min(2.5, a.k));
    for (const q of L) {
      const s = []; for (const u of q.av.filter(u => !used.has(u.id)).sort((a, b) => DATA.units[b.t].att * b.s - DATA.units[a.t].att * a.s)) {
        // не оставлять фронт пустым, если рядом враг
        const left = by[u.d].filter(z => z.o === id && !used.has(z.id) && !s.includes(z)).length, risk = F[u.d].some(e => e !== q.t && bad(e).length); if (left <= 1 && risk && !q.df.length) continue; s.push(u); if (X.attack(S, s, q.t).a > q.need * (tac === 'wide' ? 1.3 : tac === 'blitz' ? 2.3 : 1.9)) break; }
      if (!s.length || X.attack(S, s, q.t).a < q.need * 1.1) continue; for (const u of s) { u.path = [q.t]; u.p = 0; used.add(u.id); }
    }
    // оборона: ставим свободных туда, где тоньше всего
    const fr = Object.keys(F); if (!fr.length) { return; }
    const load = {}; for (const d of fr) { load[d] = { th: F[d].reduce((a, e) => a + bad(e).reduce((x, u) => x + DATA.units[u.t].att * u.s / 100 * X.loud(S, id, u), 0), 0) + 3 + X.value(d) * .25 + (d === S.r[id].cap ? 6 : 0) * (S.d[d].o === id ? 1 : .6) + (R.quest === 'caps' && X.CAPS.includes(d) ? 8 : 0), h: 0 }; }
    for (const u of mine) { const t = u.path.length ? u.path[u.path.length - 1] : u.d; if (load[t]) load[t].h += DATA.units[u.t].def * u.s / 100; }
    for (const u of mine) {
      if (used.has(u.id) || u.path.length || u.r || u.f) continue; const at = load[u.d], my = DATA.units[u.t].def * u.s / 100;
      if (at && at.h - my < at.th * .8) continue; if (u.s < 35 && !at) continue;
      let b = null, bs = at ? at.th / (at.h + .5) * 1.5 : 0; for (const d of fr) { if (d === u.d) continue; const dist = Math.hypot(X.M.c[d][0] - X.M.c[u.d][0], X.M.c[d][1] - X.M.c[u.d][1]); const s = load[d].th / (load[d].h + 3) / (1 + dist / 700); if (s > bs) { bs = s; b = d; } }
      if (b) { const p = X.route(S, id, u.d, b, true); if (p && p.length) { u.path = p; u.p = 0; if (at) at.h -= my; load[b].h += my; } }
    }
  }
  function guard(S, id, pick = () => true) { // мирное время: стоять у опасных границ
    const R = S.r[id], us = X.unitsOf(S, id).filter(u => pick(u) && !X.busy(u) && !(u.gd && R.gl !== undefined)); if (!us.length) return; const B = {};
    for (const d of X.own(S, id)) { let r = d === R.cap ? 1.5 : 0; for (const n of X.M.nb[d]) { const o = S.d[n].o; if (o === id || X.ally(S, id, o)) continue; r = Math.max(r, (X.pact(S, id, o) ? .3 : 1) * (1.2 - X.rel(S, id, o) / 80) * (1 + X.value(d) / 25)); } if (R.quest === 'caps' && X.CAPS.includes(d)) r = Math.max(r, .5) * 2; if (r > 0) B[d] = { r, h: 0 }; }
    for (const u of us) { const t = u.path.length ? u.path[u.path.length - 1] : u.d; if (B[t]) B[t].h++; }
    for (const u of us) { if (u.path.length) continue; const at = B[u.d]; if (at && at.h <= 1) continue; let b = null, bs = at ? at.r / at.h * 1.6 : 0; for (const d in B) { const s = B[d].r / (B[d].h + 1); if (s > bs) { bs = s; b = d; } } if (b) { const p = X.route(S, id, u.d, b); if (p && p.length) { u.path = p; if (at) at.h--; B[b].h++; } } }
  }
  return { care, tick, general, guard, economy, site };
})();
if (typeof module !== 'undefined') module.exports = AI;
