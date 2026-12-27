// Игровой движок. Не знает про экран: состояние S — обычный JSON, ход мира — Sim.tick(S),
// любое действие игрока или ИИ — команда Sim.cmd(S, область, {t:'...'}).
// Случайность берётся из S.seed, поэтому одинаковые команды дают одинаковый мир: на этом позже строится онлайн.
const Sim = (() => {
  if (typeof DATA === 'undefined' && typeof require !== 'undefined') globalThis.DATA = require('../data/data.js');
  if (typeof require !== 'undefined') { require('../data/events.js'); for (const f of ['../data/district-focus.js', '../data/revolt-text.js', '../data/startups.js', './missions.js', './neighbours.js', './joint.js']) try { require(f); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } require('../data/districts.js'); }
  const M = { nb: {}, c: {}, dist: {} };          // карта: соседи, центры, расстояния
  const GOODS = ['food', 'fuel', 'metal'];
  const PRICE = { food: .011, fuel: .021, metal: .013 };  // млрд ₸ за единицу
  const GNAME = { food: 'еда', fuel: 'топливо', metal: 'металл' };
  const KEEP = { food: 250, fuel: 200, metal: 200 };
  const SELL_MAX = 1.08;   // надбавка за торговлю при продаже меньше наценки покупки (1.12), иначе деньги из воздуха
  const DEAL_FEE = .05;    // налог сделки: доля цены, которую получает область, где стоит предприятие
  const LOAN = 50;         // один заём, млрд ₸
  // выравнивание бюджетов: с налогов сверх нормы области центр берёт по ступеням [до скольких норм, доля], собранное получают те, кому до нормы не хватает
  const AID = [[.25, .15], [.75, .35], [Infinity, .5]];
  // большой город: всё, что больше CITY.from тысяч жителей, стоит денег (пробки, коммуналка) и портит воздух
  const CITY = { from: 1000, cost: 1.3, pow: 1.6, road: .1, eco: 5, ecoMax: 12 };
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const key = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const D0 = Object.fromEntries(DATA.districts.map(d => [d.id, d]));

  function init(map) {
    for (const r of map) if (r.k === 'd') { M.nb[r.id] = r.nb; M.c[r.id] = r.c; M.ar = M.ar || {}; M.ar[r.id] = r.ar; }
    for (const a in M.nb) { M.dist[a] = {}; for (const b of M.nb[a]) M.dist[a][b] = Math.hypot(M.c[a][0] - M.c[b][0], M.c[a][1] - M.c[b][1]); }
  }
  const rnd = S => (S.seed = (Math.imul(S.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = (S, a) => a[Math.floor(rnd(S) * a.length)];
  const iso = S => new Date(Date.UTC(S.y0, 0, 1 + S.day)).toISOString().slice(0, 10);
  const alive = S => Object.keys(S.r).filter(r => S.r[r].alive);
  const isHum = (S, r) => S.hum.includes(r);
  const own = (S, r) => { const o = []; for (const d in S.d) if (S.d[d].o === r) o.push(d); return o; };
  const unitsOf = (S, r) => S.u.filter(u => u.o === r);
  const rel = (S, a, b) => S.rel[key(a, b)] || 0;
  const addRel = (S, a, b, n) => { if (a !== b) S.rel[key(a, b)] = clamp(rel(S, a, b) + n, -100, 100); };
  const war = (S, a, b) => S.war[key(a, b)] !== undefined;
  const enemies = (S, a) => alive(S).filter(b => b !== a && war(S, a, b));
  const ally = (S, a, b) => a === b || (S.r[a].bloc && S.r[a].bloc === S.r[b].bloc);
  const pact = (S, a, b) => (S.pact[key(a, b)] || 0) > S.day;
  const truce = (S, a, b) => (S.truce[key(a, b)] || 0) > S.day;
  const trade = (S, a, b) => !!S.trade[key(a, b)];
  const sanc = (S, a, b) => !!(S.sanc[a + '>' + b]);
  const nm = (S, r) => S.r[r].s;
  const neighbours = (S, r) => { const s = new Set(); for (const d in S.d) if (S.d[d].o === r) for (const n of M.nb[d]) if (S.d[n].o !== r) s.add(S.d[n].o); return [...s]; };
  function log(S, txt, kind, who) { S.log.push({ d: S.day, t: txt, k: kind || 'i', r: who || [] }); if (S.log.length > 220) S.log.splice(0, 60); }

  // ---------- новая игра ----------
  function blank(id, tech) { // пустая область
    const R = DATA.regions[id];
    return { id, s: R.s, n: R.n, alive: true, cap: R.cap, money: 0, food: 180, fuel: 140, metal: 140, mp: 0, infl: 40, sci: 10, happy: 58, eco: 70, exh: 0, threat: 0, pol: { tax: 1, draft: 1, social: 1, green: 1 }, tech: { ind: tech, energy: tech, agro: tech, dig: tech, mil: tech }, res: null, foc: { cur: null, p: 0, done: [] }, q: [], rq: [], ops: [], tm: [], auto: { food: 1, fuel: 1, metal: 1 }, gen: 'hold', adv: 0, bloc: null, lord: null, m: {}, f: {}, intel: {}, cd: {}, vic: { econ: 0, peace: 0, proj: 0 }, kills: 0, lost: 0 };
  }
  function create({ y, me, hum, diff, seed, way, mode }) { // way — режим «из района»: список районов, за которые играют люди (по одному в области); mode: 'conq' — «Завоевание»
    const sc = DATA.scenarios.find(s => s.y === y), i = sc.i, dif = DATA.difficulty[diff];
    const S = { v: 1, s0: (seed || 1) >>> 0, seed: (seed || 1) >>> 0, y0: y, day: 0, sc: i, diff, hum: (hum || [me]).filter(Boolean), r: {}, d: {}, u: [], uid: 1, war: {}, pact: {}, truce: {}, trade: {}, sanc: {}, rel: {}, bloc: {}, bid: 1, co: [], mk: {}, log: [], ev: [], of: [], oid: 1, done: {}, hist: [], win: null, pop0: 0 };
    if (mode === 'conq') S.mode = mode; for (const g of GOODS) S.mk[g] = { p: 1, a: 1 };
    const regOf = d => sc.merge[d.r] || d.r;
    for (const id in DATA.regions) {
      if (sc.merge[id]) continue;
      S.r[id] = blank(id, sc.tech); if (i < 2 && id === 'trk') Object.assign(S.r[id], { s: 'Оңтүстік Қазақстан', n: 'Оңтүстік Қазақстан облысы' }); if (i < 2 && DATA.capOld[id]) S.r[id].cap = DATA.capOld[id];
    }
    // районы: население, доля дохода, стартовые здания
    const wsum = {};
    for (const d of DATA.districts) { const g = DATA.popGroupOf[d.id] || d.r; d._g = g; d._w = Math.pow(d.pop, .85) * (d.ter === 'c' ? 1.35 : 1) + 7 * (d.oil + d.metal + d.coal) + 3; wsum[d.r] = (wsum[d.r] || 0) + d._w; }
    const gsum = {}; for (const d of DATA.districts) gsum[d._g] = (gsum[d._g] || 0) + d.pop;
    for (const d of DATA.districts) {
      const r = regOf(d), pop = d.pop * DATA.popGroups[d._g][i] / gsum[d._g];
      const inc = .46 * Math.pow(DATA.regions[d.r].grp, .6) * sc.dev;
      const b = {};
      if (d.food >= 3) b.farm = 2; else if (d.food === 2) b.farm = 1;
      if (d.oil) b.oil = d.oil >= 2 ? (i > 0 ? 2 : 1) : 1;
      if (d.metal || d.uran) b.mine = d.metal >= 3 ? 2 : 1;
      if (pop > 120) b.fact = pop > 900 ? 3 : pop > 300 ? 2 : 1;
      if (pop > 250) b.uni = pop > 900 ? 2 : 1;
      if (pop > 200) b.home = pop > 900 ? 2 : 1;
      if (pop > 150) b.road = i > 1 ? 2 : 1;
      S.d[d.id] = { o: r, c: r, pop, pop0: pop, base: inc * d._w / wsum[d.r], loy: 85, b };
    }
    for (const id in S.r) { const c = S.d[S.r[id].cap].b; c.base = 1; c.uni = Math.max(1, c.uni || 0); c.home = Math.max(1, c.home || 0); c.fact = Math.max(1, c.fact || 0); }
    S.pop0 = Object.values(S.d).reduce((a, d) => a + d.pop, 0);
    S.co = DATA.companies.map((c, j) => ({ id: j, d: c[0], n: c[1], i: c[2] * sc.dev * .65, l: 1, y: c[3], g: /Промысел|НПЗ|Нефть|Газ|газ|промысел/.test(c[1]) ? 'fuel' : /руд|Руд|еталл|еткомб|медь|Медь|Золото|Титан|Цинк|Бокс|сплав|алюм|Уран|уран/.test(c[1]) ? 'metal' : /Элев|Агро|Мясо|Рис|Сахар|Хлопок/.test(c[1]) ? 'food' : '', sh: { [S.d[c[0]].o]: 60 }, free: 40 }));
    // станции и водоводы ставим так, чтобы старт был близок к балансу (у каждой области свой перекос)
    const eT = { pav: 1.5, zko: 1.12, trk: .95, kyz: .97, alm: .97, akm: .97 }, wT = { man: .88, trk: .95, kyz: 1, aty: 1.02, uly: .95, akm: 1 };
    recompute(S);
    for (const id in S.r) {
      const ds = own(S, id), up = (b, sort, test) => { const c = ds.filter(x => (S.d[x].b[b] || 0) < 3).sort(sort)[0]; if (!c) return false; S.d[c].b[b] = (S.d[c].b[b] || 0) + 1; return true; };
      for (let k = 0; k < 40; k++) { const f = econ(S, id, tally(S)[id]); if (f.enS >= f.enD * (eT[id] || 1.05)) break; if (!up('tec', (a, b) => (D0[b].coal * 400 + S.d[b].pop / (1 + 2 * (S.d[b].b.tec || 0))) - (D0[a].coal * 400 + S.d[a].pop / (1 + 2 * (S.d[a].b.tec || 0))))) break; }
      for (let k = 0; k < 40; k++) { const f = econ(S, id, tally(S)[id]); if (f.waS >= f.waD * (wT[id] || 1.08)) break; if (!up('aqua', (a, b) => (S.d[b].pop / (1 + 2 * (S.d[b].b.aqua || 0))) - (S.d[a].pop / (1 + 2 * (S.d[a].b.aqua || 0))))) break; }
      // армия
      const n = Math.round(cap(S, id) * .5), R = S.r[id];
      for (let k = 0; k < n; k++) addUnit(S, id, k % 4 === 3 ? 'art' : (k % 5 === 4 && R.tech.mil >= 1 ? 'arm' : 'inf'), R.cap);
      R.ai = { aggr: .2 + rnd(S) * .8, biz: rnd(S), dip: rnd(S), sci: rnd(S) };
      R.mp = mpCap(S, id) * .6;
    }
    recompute(S); const T = tally(S);
    for (const id in S.r) { const R = S.r[id]; R.f = econ(S, id, T[id]); R.money = 60 + R.f.net * 45; R.happy = clamp(R.f.happyT, 40, 75); R.eco = clamp(R.f.ecoT, 20, 95); if (isHum(S, id)) R.gen = 'man'; else R.adv = 1; }
    for (const a in S.r) for (const b of neighbours(S, a)) if (a < b) addRel(S, a, b, Math.round(rnd(S) * 30 - 12));
    for (const id in S.r) { const nb = neighbours(S, id); if (!isHum(S, id) && nb.length) { let q = pick(S, nb); if (isHum(S, q) && Object.values(S.r).some(x => x.rival === q) && nb.length > 1) q = pick(S, nb.filter(x => x !== q)); S.r[id].rival = q; addRel(S, id, q, -18); } spread(S, id); }
    if (way) for (const d of way) wayStart(S, String(d));
    log(S, `${sc.y} год: игра началась`, 'i');
    sample(S);
    return S;
  }

  // ---------- бонусы ----------
  // в старых сохранениях названия областей записаны по-русски: меняем их на казахские, в ленте и названиях союзов тоже
  function renames(S) {
    const swap = [];
    for (const id in S.r) {
      const R = S.r[id], G = DATA.regions[R.as || id]; let s = G.s, n = G.n;
      if (R.way) { s = D0[R.way.cap].n; n = /район/i.test(s) ? s : `Район ${s}`; }
      else if (id === 'trk' && !R.as && /^(Южно|Оңтүстік)/.test(R.s)) { s = 'Оңтүстік Қазақстан'; n = s + ' облысы'; }
      if (R.s === s && R.n === n) continue;
      const old = R.s.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&');
      swap.push([R.n, n], [new RegExp(old + ' область', 'g'), s + ' облысы'], [new RegExp('(?<![А-Яа-яЁё-])' + old + '(?![А-Яа-яЁё-])', 'g'), s]);
      R.s = s; R.n = n;
    }
    if (!swap.length) return;
    const fix = t => swap.reduce((x, [a, b]) => x.replaceAll(a, b), t);
    for (const l of S.log) l.t = fix(l.t); for (const h of S.hist) h[1] = fix(h[1]); for (const b in S.bloc) S.bloc[b].n = fix(S.bloc[b].n);
    for (const d of [S.yb, ...(S.yh ? S.yh.l : [])]) for (const e of (d && d.ev) || []) e.t = fix(e.t);
  }

  function recompute(S, only) {
    if (!only) renames(S);
    for (const id in S.r) {
      if (only && id !== only) continue;
      const R = S.r[id], m = {}, add = o => { for (const k in o) m[k] = (m[k] || 0) + o[k]; };
      add(DATA.regions[id].m);
      for (const t in R.tech) { const e = DATA.tech[t].m; for (const k in e) m[k] = (m[k] || 0) + e[k] * R.tech[t]; }
      for (const t in R.doc || {}) add(DATA.doctrines[t][R.doc[t]].m);
      for (const f of R.foc.done) { const F = focus(id, f); if (F && F.m) add(F.m); }
      for (const [, q] of specials(S, id)) add(q.m); // особые здания в своих и взятых районах
      for (const p in R.pol) add(DATA.policies[p].o[R.pol[p]][1]);
      for (const t of R.tm) m[t.k] = (m[t.k] || 0) + t.v;
      Joint.bonus(S, id, add); // общие стройки с соседями
      for (const g in (R.su || {}).ok || {}) m[g] = (m[g] || 0) + SU.gain * R.su.ok[g]; // удачные стартапы
      if (R.way) for (const k of ['att', 'def']) m[k] = (m[k] || 0) + WAY.spirit[S.diff]; // дерёмся за свою землю
      R.fv = fateOn(S, id); if (R.fv) add(FATE[R.fate].m); // путь после свободы: месть или мир
      if (unknown(S, id)) for (const k of ['money', 'sci', 'infl']) m[k] = (m[k] || 0) - UNKNOWN; // восставшую область ещё не признали
      const dif = DATA.difficulty[S.diff];
      if (isHum(S, id)) { if (dif.you !== 1) { m.money = (m.money || 0) + dif.you - 1; m.def = (m.def || 0) + dif.you - 1; } }
      else { m.money = (m.money || 0) + (dif.bonus - 1) * .8; m.sci = (m.sci || 0) + dif.bonus - 1; m.att = (m.att || 0) + (dif.bonus - 1) * .4; m.build = (m.build || 0) + dif.bonus - 1; }
      R.m = m;
    }
  }
  const focusList = id => DATA.focusCommon.concat(DATA.focusOwn[id], DATA.focusOwn2[id]);
  const focus = (id, f) => focusList(id).find(x => x.id === f);
  const focusShut = (R, F) => !!F.ex && !R.foc.done.includes(F.id) && (R.foc.done.includes(F.ex) || R.foc.cur === F.ex); // выбран соседний путь развилки
  const focusReady = (R, F) => !R.foc.done.includes(F.id) && !focusShut(R, F) && (F.any ? F.p.some(p => R.foc.done.includes(p)) : (F.p || []).every(p => R.foc.done.includes(p)));
  const docWhy = (R, t) => (R.doc || {})[t] !== undefined ? 'Путь уже выбран' : R.tech[t] < DATA.DOC_AT ? `Откроется на ${DATA.DOC_AT}-м уровне ветки` : '';
  const ftime = (R, F) => Math.round(F.t * (1 + .09 * R.foc.done.length)); // чем больше пройдено, тем дольше следующий шаг
  const gm = (R, k) => R.m[k] || 0;

  // ---------- награды за ветку, пройденную целиком ----------
  // Постоянные правила читают won() на месте, поэтому старые сохранения получают их сразу. Бригада и здание выдаются один раз, отметка в R.gave.
  const AWARD = { loan: .5, slot: 1, proj: 1.25, elite: 4 / 3, bloc: 5, mood: .5 };
  const won = (R, k) => k === 'own' ? R.foc.done.includes('u5') && R.foc.done.includes('v3') : R.foc.done.includes(k + '7'); // к 7-му шагу ведут все остальные, у «Своего пути» два конца
  // S.d[район].sp — особые здания района: [чьё, номер варианта]. Прибавку получает хозяин района.
  const special = ([r, i]) => (DATA.special[r] || [])[i];
  const specials = (S, id) => { const l = []; for (const d in S.d) if (S.d[d].sp && S.d[d].o === id) for (const x of S.d[d].sp) if (special(x)) l.push([d, special(x)]); return l; };
  function putSpecial(S, id, i) {
    const R = S.r[id], q = DATA.special[id][i], d = [q.at, R.cap].find(d => S.d[d].o === id) || own(S, id)[0], x = S.d[d];
    if (Object.values(S.d).some(x => (x.sp || []).some(q => q[0] === id))) { (R.gave || (R.gave = {})).own = 1; return; } // область поднялась второй раз, здание уже стоит
    (R.gave || (R.gave = {})).own = 1; (x.sp || (x.sp = [])).push([id, i]); x.spo = id; recompute(S, id); log(S, `${R.s}: построено особое здание ${/«/.test(q.n) ? q.n : `«${q.n}»`}, ${D0[d].n}`, 'f', [id]);
  }
  function awards(S, id) { // бригада и здание
    const R = S.r[id], g = R.gave || {}; if (!R.alive || R.out || !own(S, id).length) return;
    if (won(R, 'a') && !g.a) { R.gave = { ...g, a: 1 }; addUnit(S, id, 'arm', S.d[R.cap].o === id ? R.cap : own(S, id)[0]).el = 1; log(S, `${R.s}: элитная бригада в строю`, 'f', [id]); }
    if (!won(R, 'own') || g.own || !DATA.special[id]) return;
    if (DATA.special[id].length === 1) return putSpecial(S, id, 0);
    if ((S.ask || []).some(a => a.r === id && a.k === 'spec')) return;
    const a = { id: S.oid++, r: id, d: S.d[R.cap].o === id ? R.cap : own(S, id)[0], k: 'spec', e: S.day + 180 }; (S.ask || (S.ask = [])).push(a); if (!isHum(S, id)) aiReply(S, a);
  }
  // район с особым зданием сменил хозяина: прибавка уходит к новому
  function specialMoves(S) { for (const d in S.d) { const x = S.d[d]; if (x.sp && x.spo !== x.o) { const old = x.spo; x.spo = x.o; if (S.r[old]) recompute(S, old); recompute(S, x.o); } } }

  // ---------- экономика ----------
  const NOK = {};
  function tally(S) {
    const T = {}; for (const id in S.r) T[id] = { pop: 0, base: 0, n: 0, farm: 0, food: 0, aqua: 0, water: 0, tec: 0, green: 0, aes: 0, fact: 0, mine: 0, metal: 0, oil: 0, fuel: 0, home: 0, uni: 0, road: 0, bases: 0, ar: 0, loy: 0, sci: 0, city: 0, smog: 0, cnt: {} };
    for (const id in S.d) {
      const d = S.d[id], t = T[d.o], q = D0[id], b = d.b, k = d.k || NOK, ef = (.3 + .7 * d.loy / 100) * (d.bt ? .5 : 1);
      t.pop += d.pop; t.n++; if (d.pop > CITY.from) { const c = (d.pop - CITY.from) / 1000; t.city += Math.pow(c, CITY.pow) * CITY.cost * (1 - CITY.road * (b.road || 0)); t.smog += c * CITY.eco; } for (const x in b) t.cnt[x] = (t.cnt[x] || 0) + b[x]; t.loy += d.loy; t.ar += M.ar ? M.ar[id] : 1;
      t.base += d.base * (d.pop / d.pop0) * ef * (1 + .1 * (b.road || 0)) * (1 + (k.base || 0)) * (d.aut || d.ak ? .5 : 1);
      if (b.farm) { t.farm += b.farm; t.food += .5 * b.farm * fk(d, 'farm') * q.food * ef * (1 + (k.food || 0)); }
      t.aqua += b.aqua || 0; t.water += q.water * .8 * (.5 + .5 * ef) + (b.aqua || 0) * 3 * fk(d, 'aqua') * ef + (k.water || 0);
      if (b.tec) t.tec += b.tec * fk(d, 'tec') * (5 + q.coal * 1.6) * ef * (1 + (k.energy || 0)); if (b.green) t.green += b.green * fk(d, 'green'); if (b.aes) t.aes++;
      t.fact += (b.fact || 0) * fk(d, 'fact') * ef; if (b.mine) { t.mine += b.mine; t.metal += b.mine * fk(d, 'mine') * (q.metal * .8 + q.uran * .6) * ef * (1 + (k.metal || 0)); }
      if (b.oil) { t.oil += b.oil; t.fuel += b.oil * fk(d, 'oil') * q.oil * .8 * ef * (1 + (k.fuel || 0)); }
      t.home += (b.home || 0) * fk(d, 'home'); t.uni += (b.uni || 0) * fk(d, 'uni') * ef; t.sci += k.sci || 0; t.road += b.road || 0; t.bases += b.base || 0;
    }
    return T;
  }
  // добыча одного района в день: те же формулы, что в tally, и множители области из econ (для подсказки на карте)
  function dyield(S, id) {
    const d = S.d[id], q = D0[id], b = d.b, k = d.k || NOK, R = S.r[d.o], f = R.f || {}, ef = (.3 + .7 * d.loy / 100) * (d.bt ? .5 : 1);
    const enR = f.enR === undefined ? 1 : f.enR, waR = f.waR === undefined ? 1 : f.waR, eE = .55 + .45 * enR;
    return {
      money: d.base * (d.pop / d.pop0) * ef * (1 + .1 * (b.road || 0)) * (1 + (k.base || 0)) * (d.aut || d.ak ? .5 : 1) * (1 + gm(R, 'money')) * (.72 + .5 * R.happy / 100) * eE,
      food: .5 * (b.farm || 0) * fk(d, 'farm') * q.food * ef * (1 + (k.food || 0)) * (1 + gm(R, 'food')) * (.4 + .6 * waR),
      fuel: (b.oil || 0) * fk(d, 'oil') * q.oil * .8 * ef * (1 + (k.fuel || 0)) * (1 + gm(R, 'fuel')) * eE,
      metal: (b.mine || 0) * fk(d, 'mine') * (q.metal * .8 + q.uran * .6) * ef * (1 + (k.metal || 0)) * (1 + gm(R, 'metal')) * eE,
      energy: ((b.tec || 0) * fk(d, 'tec') * (5 + q.coal * 1.6) * ef * (1 + (k.energy || 0)) + (b.green || 0) * fk(d, 'green') * 4 + (b.aes ? 30 : 0)) * (1 + gm(R, 'energy')),
      water: (q.water * .8 * (.5 + .5 * ef) + (b.aqua || 0) * 3 * fk(d, 'aqua') * ef + (k.water || 0)) * (1 + gm(R, 'water'))
    };
  }
  // ---------- рынок меняется: кризисы и подъёмы объявляют заранее ----------
  // p — во сколько раз сдвигается обычная цена, y — урожай. Настоящая сила события от 30 до 150% прогноза, её никто не знает заранее.
  const MKE = {
    oilDown: { g: 'fuel', p: .65, n: 'Обвал нефти' }, oilUp: { g: 'fuel', p: 1.45, n: 'Дорогая нефть' },
    drought: { g: 'food', p: 1.45, y: .75, n: 'Засуха' }, harvest: { g: 'food', p: .75, y: 1.15, n: 'Большой урожай' },
    metalDown: { g: 'metal', p: .7, n: 'Спад строек в мире' }, metalUp: { g: 'metal', p: 1.4, n: 'Стройки в Азии' }
  };
  const MKX = { first: [150, 300], gap: [90, 360], warn: 90, len: 360, ramp: 30, str: [.3, 1.5], cont: .75, water: .35 };
  const mkSpan = (S, [a, b]) => a + Math.floor(rnd(S) * (b - a + 1));
  function mkShift(S, k) { const x = S.mx; if (!x || !x.k || S.day < x.at || S.day >= x.e) return 1; const E = MKE[x.k]; return E[k] ? 1 + (E[k] - 1) * x.s * Math.min(1, (S.day - x.at + 1) / MKX.ramp) : 1; }
  const mkF = (S, g) => S.mx && S.mx.k && MKE[S.mx.k].g === g ? mkShift(S, 'p') : 1;
  const mkY = (S, id) => { const y = mkShift(S, 'y'); return y < 1 && S.r[id].mkw === S.mx.at ? 1 - (1 - y) / 2 : y; }; // полив убирает половину потерь засухи
  // как подготовиться к объявленному событию: null — готовиться не к чему
  function mkPrep(S, id) {
    const x = S.mx, R = S.r[id]; if (!x || !x.k || S.day >= x.at) return null; const E = MKE[x.k];
    if (E.y < 1) return R.f && R.f.food > 0 ? { k: 'water', cost: Math.round(Math.max(10, R.f.food * MKX.water)), done: R.mkw === x.at } : null;
    return E.p < 1 ? { k: 'cont', g: E.g, pr: S.mk[E.g].p * (1 + (E.p - 1) * MKX.cont), done: !!R.mkc && R.mkc.at === x.at } : null;
  }
  function mkAct(S, id) {
    const q = mkPrep(S, id), R = S.r[id]; if (!q || q.done) return 0;
    if (q.k === 'water') { if (R.money < q.cost) return 0; R.money -= q.cost; R.mkw = S.mx.at; } else R.mkc = { at: S.mx.at, e: S.mx.e, g: q.g, pr: q.pr };
    return 1;
  }
  function mkDay(S) {
    if (!S.mx) S.mx = { next: S.day + mkSpan(S, MKX.first) }; // и в старых сохранениях
    if (!S.mkh) S.mkh = [];
    if (S.day % 30 === 0 || !S.mkh.length) { S.mkh.push(GOODS.map(g => Math.round(S.mk[g].p * 100) / 100)); if (S.mkh.length > 24) S.mkh.shift(); }
    const x = S.mx;
    if (x.k && S.day >= x.e) { log(S, `Рынок: «${MKE[x.k].n}» закончилось, цены возвращаются`, 'n'); S.mx = { next: S.day + mkSpan(S, MKX.gap), last: x.k }; return; }
    if (x.k || S.day < x.next) return;
    const ks = Object.keys(MKE).filter(k => k !== x.last), k = ks[Math.floor(rnd(S) * ks.length)], at = S.day + MKX.warn;
    S.mx = { k, at, e: at + MKX.len, s: MKX.str[0] + rnd(S) * (MKX.str[1] - MKX.str[0]) };
    log(S, `Прогноз рынка: «${MKE[k].n}» через ${MKX.warn} дней. Подготовьтесь в разделе «Рынок»`, 'h');
    for (const id of alive(S)) if (!isHum(S, id)) { const q = mkPrep(S, id); if (q && (q.k === 'cont' || S.r[id].money > q.cost * 4)) mkAct(S, id); }
  }
  const coVal = (S, c) =>c.i * c.l * 1095 * (c.g ? .7 + .3 * S.mk[c.g].p : 1);
  const coInc = (S, c) => S.y0 * 1 + S.day / 365 < c.y ? 0 : c.i * c.l * (c.g ? .6 + .4 * S.mk[c.g].p : 1) * (.4 + .6 * S.d[c.d].loy / 100) * (S.d[c.d].bt ? .3 : 1);
  // ---------- что дают предприятия сверх денег ----------
  // S.co[i].id — номер в DATA.companies, вид берётся оттуда, поэтому старые сохранения подходят.
  const coKind = c => DATA.coKinds[(DATA.companies[c.id] || [])[4]] || { n: '', on: '', v: 0, eco: 0 };
  const CO_OUT = { food: 32, fuel: 17, metal: 27, energy: 30, sci: 1.6, trade: .28, build: .2, happy: 8 }; // выпуск на 1 млрд ₸ дневного дохода при доле 100%
  // Единственное место, где записан порог: с какой доли (в %) область id получает выпуск предприятия c.
  // Наука области id снижает порог для чужих предприятий: ветка на уровне 0–1 — 60, 2–3 — 50, 4–5 — 40. На прибавки (свет, наука и прочее) не действует.
  const RES_TECH = { food: 'agro', fuel: 'ind', metal: 'ind' };
  const resFar = (S, id, on) => 60 - 10 * Math.min(2, Math.floor((S.r[id].tech[RES_TECH[on]] || 0) / 2));
  const resNeed = (S, id, c) => S.d[c.d].o === id ? 10 : resFar(S, id, coKind(c).on);
  const coOut = (S, c) => { if (!coOpen(S, c)) return 0; const d = S.d[c.d]; return c.i * c.l * coKind(c).v * (CO_OUT[coKind(c).on] || 0) * (.4 + .6 * d.loy / 100) * (d.bt ? .3 : 1); };
  const coGet = (S, id, c) => (c.sh[id] || 0) >= resNeed(S, id, c) ? coOut(S, c) * c.sh[id] / 100 : 0;
  const coEco = (S, c) => coOpen(S, c) ? coKind(c).eco * c.l : 0;
  const coCut = (S, id, c) => { const h = S.d[c.d].o; return h !== id && (war(S, h, id) || sanc(S, h, id)); }; // война и санкции останавливают выплаты
  const coCount = (S, id) => S.co.reduce((n, c) => n + (c.sh[id] && coOpen(S, c) ? 1 : 0), 0);
  const TAX_FREE = 3, coTax = n => clamp((n - TAX_FREE) * .015, 0, .45); // налог с дохода от долей: чем больше предприятий, тем выше
  const CO_MAX = 2.5, CO_STEP = .25;
  const growPrice = (S, c) => coVal(S, c) / c.l * CO_STEP * (.6 + .9 * c.l);  // каждый следующий шаг дороже
  // продажа всегда на 10% дешевле покупки, со скидкой области тоже
  const buyPrice = (S, id, c) => coVal(S, c) * .1 * Math.max(.5, 1 - gm(S.r[id], 'share'));
  const sellPrice = (S, id, c) => buyPrice(S, id, c) * .9;
  const coOpen = (S, c) => S.y0 + S.day / 365 >= c.y;

  function econ(S, id, t) {
    const R = S.r[id], f = {}, us = unitsOf(S, id);
    f.pop = t.pop; f.n = t.n; f.cnt = t.cnt;
    // доли в предприятиях: деньги, товар (f.shr) и прибавки (f.prk) по доле, природа страдает там, где предприятие стоит
    let co = 0, coE = 0; const shr = f.shr = { food: 0, fuel: 0, metal: 0 }, pk = f.prk = { energy: 0, sci: 0, trade: 0, build: 0, happy: 0 };
    for (const c of S.co) {
      if (S.d[c.d].o === id) coE += coEco(S, c);
      if (!c.sh[id] || coCut(S, id, c)) continue; co += coInc(S, c) * c.sh[id] / 100;
      const k = coKind(c).on, v = coGet(S, id, c); if (k in shr) shr[k] += v; else if (k) pk[k] += v;
    }
    for (const g in (R.su || {}).ok || {}) shr[g] *= 1 + SU.gain * R.su.ok[g]; // удачные стартапы поднимают и товар по долям
    f.co = co;
    // свет и вода
    f.enD = t.pop * .006 + t.fact * 1.6 + t.mine * .7 + t.oil * .7 + t.uni * .8 + t.home * .4 + t.aqua * .35;
    f.enS = (t.tec + t.green * 4 + t.aes * 30) * (1 + gm(R, 'energy')) + pk.energy;
    f.waD = t.pop * .0042 + t.farm * .55 + t.tec * .05 + t.fact * .3 + t.aes * 3;
    f.waS = t.water * (1 + gm(R, 'water'));
    const miss = Math.max(0, f.enD - f.enS); f.enImp = Math.min(miss, f.enD * .25, S.grid || 0);
    f.enR = f.enD ? Math.min(1, (f.enS + f.enImp) / f.enD) : 1; f.waR = f.waD ? Math.min(1, f.waS / f.waD) : 1;
    const eE = .55 + .45 * f.enR, hE = .72 + .5 * R.happy / 100;
    // товары
    f.food = t.food * (1 + gm(R, 'food')) * (.4 + .6 * f.waR) * mkY(S, id) + shr.food; f.foodD = t.pop * .0098 + us.length * .12;
    f.fuel = t.fuel * (1 + gm(R, 'fuel')) * eE + shr.fuel; f.fuelD = t.pop * .0018 + us.reduce((a, u) => a + DATA.units[u.t].fuel * (u.path.length ? 2 : 1), 0);
    f.metal = t.metal * (1 + gm(R, 'metal')) * eE + shr.metal; f.metalD = t.fact * .55;
    // дань едой и топливом: подчинённая область отдаёт долю добычи, покровитель получает
    if (R.lord) { const q = terms(S, id); f.gv = { food: f.food * q.f / 100, fuel: f.fuel * q.u / 100 }; f.food -= f.gv.food; f.fuel -= f.gv.fuel; }
    for (const b in S.r) if (S.r[b].lord === id && S.r[b].alive && S.r[b].f.gv) { f.food += S.r[b].f.gv.food; f.fuel += S.r[b].f.gv.fuel; }
    // деньги
    const mon = 1 + gm(R, 'money'); f.in = {}; f.out = {};
    f.in['Налоги и бюджет'] = t.base * mon * hE * eE; f.in['Заводы'] = t.fact * .15 * mon * eE * (R.metal > 0 ? 1 : .6); if (t.uni) f.in['IT и наука'] = t.uni * .04 * mon;
    if (co) f.in['Доли в предприятиях'] = co; f.coN = coCount(S, id); f.coT = coTax(f.coN); if (co && f.coT) f.out['Налог на предприятия'] = co * f.coT;
    let tr = 0; for (const b in S.r) if (b !== id && S.r[b].alive && trade(S, id, b)) tr += .045 * Math.sqrt(t.base * (S.r[b].f.base || .5)); tr *= 1 + gm(R, 'trade') + pk.trade; f.base = t.base; if (tr) f.in['Торговые договоры'] = tr;
    for (const b in S.r) if (S.r[b].lord === id && S.r[b].alive) f.in['Дань вассалов'] = (f.in['Дань вассалов'] || 0) + terms(S, b).m / 100 * (S.r[b].f.in ? S.r[b].f.in['Налоги и бюджет'] : 0);
    for (const b in S.r) if (tribOn(S, b) && S.r[b].trib.to === id) f.in['Дань за свободу'] = (f.in['Дань за свободу'] || 0) + tribPay(S, b, S.r[b].f.in);
    if (tribOn(S, id)) f.out['Дань за свободу'] = tribPay(S, id, f.in);
    if (R.lord) f.out['Дань'] = terms(S, id).m / 100 * f.in['Налоги и бюджет'];
    const surplus = Math.max(0, f.enS - f.enD); if (surplus && S.gridNeed > 0) { f.in['Продажа света'] = surplus * Math.min(1, S.gridNeed / Math.max(1, S.grid)) * .012 * (1 + gm(R, 'trade')); }
    if (f.enImp) f.out['Покупка света'] = f.enImp * .016;
    const up = us.reduce((a, u) => a + DATA.units[u.t].up, 0); if (up) f.out['Армия'] = up * 1.5 * Math.max(.4, 1 - gm(R, 'army'));
    if (R.money > 500) f.out['Деньги лежат без дела'] = (R.money - 500) * .0012; f.out['Управление'] = .009 * Math.pow(t.n, 1.55); f.out['Содержание зданий'] = (t.farm + t.aqua + t.tec / 5 + t.green + t.fact + t.mine + t.oil + t.road) * .006 + (t.home + t.uni) * .012 + t.bases * .015 + t.aes * .1;
    if (t.city) f.out['Большой город'] = t.city;
    const aid = S.aid && S.aid[id] || 0; if (aid > 0) f.in['Субвенция из центра'] = aid; if (R.way) f.in['Поддержка Астаны'] = WAY.grant; if (aid < 0) f.out['Изъятие в центр'] = -aid;
    f.rate = loanRate(S, id); if (R.debt > 0) f.out['Проценты по займам'] = R.debt * f.rate / 100 / 365;
    f.net = Object.values(f.in).reduce((a, b) => a + b, 0) - Object.values(f.out).reduce((a, b) => a + b, 0);
    f.sci = (.35 + t.uni * .3 + t.sci + t.pop * .0001) * (1 + gm(R, 'sci')) * (.6 + .4 * f.enR) + pk.sci; f.infl = .22 * (1 + gm(R, 'infl')) * (.6 + R.happy / 125) + (R.bloc ? .03 : 0);
    // быт и экология: к чему стремятся
    const hp = f.hp = {}, per = t.n || 1;
    hp['Основа'] = 50; hp['Жильё и школы'] = Math.min(22, t.home / Math.max(4, t.pop / 160) * 22); hp['Решения и дела'] = gm(R, 'happy'); if (pk.happy) hp['Свои предприятия'] = pk.happy;
    if (f.enR < .995) hp['Нехватка света'] = -(1 - f.enR) * 60; if (f.waR < .995) hp['Нехватка воды'] = -(1 - f.waR) * 60; if (R.food <= 0) hp['Голод'] = -22;
    if (R.exh > 1) hp['Усталость от войны'] = -Math.min(25, R.exh); if (R.money < 0) hp['Пустая казна'] = -8; if (R.eco < 45) hp['Плохой воздух'] = -(45 - R.eco) * .3; else if (R.eco > 70) hp['Чистая природа'] = (R.eco - 70) * .15;
    f.happyT = clamp(Object.values(hp).reduce((a, b) => a + b, 0), 0, 100);
    const ec = f.ec = {}; ec['Природа'] = 86; ec['Заводы и станции'] = -Math.min(60, (t.fact * 2.4 + t.tec * .42 + t.oil * 1.6 + t.mine * 1.4) / Math.sqrt(per) * 2.1); ec['Чистая энергия'] = Math.min(12, t.green * 1.2); ec['Решения и дела'] = gm(R, 'eco'); if (coE) ec['Предприятия области'] = clamp(coE, -14, 6);
    if (t.smog) ec['Большой город'] = -Math.min(CITY.ecoMax, t.smog);
    f.ecoT = clamp(Object.values(ec).reduce((a, b) => a + b, 0), 0, 100);
    f.loy = t.loy / per; f.bases = t.bases;
    return f;
  }
  const mpCap = (S, id) => { const p = S.r[id].f.pop || own(S, id).reduce((a, d) => a + S.d[d].pop, 0); return p * .016 * (1 + gm(S.r[id], 'mp')) + (S.r[id].way ? WAY.mp : 0); };
  const cap = (S, id) => { let p = 0, b = 0; for (const d in S.d) if (S.d[d].o === id) { p += S.d[d].pop; b += (S.d[d].b.base || 0) * (S.d[d].spec === 'mil' ? 1.5 : 1); } return Math.min(40, waySent(S, id), Math.round(4 + Math.pow(p / 100, .62) * 1.15 + b * 2)); };
  const slots = (S, id) => 2 + gm(S.r[id], 'slot') + (won(S.r[id], 'b') ? AWARD.slot : 0) + (S.r[id].tech.ind >= 3 ? 1 : 0) + (S.r[id].f.pop > 2000 ? 1 : 0);
  const cost = (S, id, kind, k, d) => kind === 'b' ? Math.round(DATA.buildings[k].c * (1 + .4 * (d ? (S.d[d].b[k] || 0) : 0)) * (1 + (DATA.buildings[k].g || .06) * (((S.r[id].f.cnt || {})[k] || 0) + S.r[id].q.filter(p => p.b === k).length)) * Math.max(.6, 1 - gm(S.r[id], 'cheap')) * (d && suits(S, d, k) ? SPK.off : 1)) : Math.round(DATA.units[k].c * Math.max(.5, 1 - gm(S.r[id], 'army')));
  // Места под стройку растут вместе с районом: от людей, пройденных шагов развития, науки области и крупных вложений (расширение района).
  const EXT = { max: 4, add: 2, c: [110, 190, 300, 450], t: 90, pop: 900 }; // pop: в людном районе земля дороже, при 900 тыс. жителей вдвое
  const slotParts = (S, d) => { const x = S.d[d], t = S.r[x.o].tech.ind; return { pop: x.pop > 900 ? 16 : x.pop > 250 ? 12 : x.pop > 80 ? 9 : 7, way: ((x.st || {}).done || []).length, sci: (t >= 2 ? 1 : 0) + (t >= 4 ? 1 : 0), ext: (x.ext || 0) * EXT.add }; };
  const slotsOf = (S, d) => { const p = slotParts(S, d); return p.pop + p.way + p.sci + p.ext; };
  const extCost = (S, id, d) => Math.round(EXT.c[S.d[d].ext || 0] * (1 + S.d[d].pop / EXT.pop) * Math.max(.6, 1 - gm(S.r[id], 'cheap')));
  const extBar = (S, d) => { const x = S.d[d]; return x.exE ? `Уже расширяем: ещё ${Math.max(1, x.exE - S.day)} дн.` : (x.ext || 0) >= EXT.max ? 'Расширять больше некуда' : x.bt ? 'Здесь идёт бой' : ''; };
  const extWhy = (S, id, d) => { if (S.d[d].o !== id) return 'Это не твой район'; const k = extCost(S, id, d); return extBar(S, d) || (S.r[id].money < k ? `Нужно ${k} млрд ₸` : ''); };
  // Специализация района: подходящие здания дешевле, отдают больше и строятся до 5-го уровня. Остальные доступны как обычно.
  const SPEC = { ind: ['Промышленный', ['fact', 'mine', 'oil', 'tec']], agro: ['Аграрный', ['farm', 'aqua', 'road']], sci: ['Научный', ['uni', 'home', 'green']], city: ['Деловой город', ['home', 'road', 'fact']], pow: ['Энергетический', ['tec', 'green', 'aes', 'aqua']], mil: ['Военный', ['base', 'fact', 'road']] };
  const SPK = { off: .85, up: .15, lvl: 2, c: 80, cd: 730 }, suits = (S, d, b) => { const q = SPEC[S.d[d].spec]; return !!q && q[1].includes(b); }, fk = (x, b) => { const q = SPEC[x.spec]; return q && q[1].includes(b) ? 1 + SPK.up : 1; };
  const maxOf = (S, d, b) => DATA.buildings[b].max + (b !== 'aes' && suits(S, d, b) ? SPK.lvl : 0);
  function specHint(S, d) { const q = D0[d], x = S.d[d], v = { ind: (q.metal + q.uran + q.oil) * 2.2 + (x.b.fact || 0), agro: q.food * 1.8 + q.water * .3, sci: (x.b.uni || 0) * 2.4, city: x.pop > 250 ? 3.5 + x.pop / 600 : x.pop / 150, pow: q.coal * 2 + (q.water > 2 ? .6 : 0), mil: M.nb[d].some(n => S.d[n].o !== x.o) ? 1.9 : .8 }; return Object.keys(v).sort((a, b) => v[b] - v[a])[0]; }
  const specWhy = (S, id, d, v) => { const x = S.d[d]; if (x.o !== id) return 'Это не твой район'; if ((x.spec || '') === v) return 'Уже выбрано'; if (x.spec === undefined) return ''; if ((x.spT || 0) > S.day) return `Сменить можно через ${x.spT - S.day} дн.`; return S.r[id].money < SPK.c ? `Нужно ${SPK.c} млрд ₸` : ''; };
  const used = (S, d) => Object.values(S.d[d].b).reduce((a, b) => a + b, 0);

  function canBuild(S, id, d, b) {
    const B = DATA.buildings[b], q = D0[d], x = S.d[d], R = S.r[id];
    if (x.o !== id) return 'Это не твой район';
    if ((x.b[b] || 0) + R.q.filter(p => p.d === d && p.b === b).length >= maxOf(S, d, b)) return 'Уже предел';
    if (B.need === 'food' && !q.food) return 'Земля не родит';
    if (B.need === 'metal' && !q.metal && !q.uran) return 'Руды здесь нет';
    if (B.need === 'oil' && !q.oil) return 'Нефти и газа здесь нет';
    if (B.need === 'water2' && q.water < 2) return 'Нужна большая вода';
    if (B.tech && R.tech[B.tech[0]] < B.tech[1]) return `Нужна технология «${DATA.tech[B.tech[0]].l[B.tech[1] - 1]}»`;
    if (used(S, d) + R.q.filter(p => p.d === d).length >= slotsOf(S, d)) return 'В районе нет места: расширь его или пройди шаг развития';
    if (x.bt) return 'Здесь идёт бой';
    return '';
  }
  const DECAY = { food: .99985, fuel: 1, metal: 1 };

  // ставка: базовая по году старта, плюс надбавка за долг и войну
  const loanRate = (S, id) => { const R = S.r[id]; return ((DATA.scenarios.find(s => s.y === S.y0).rate || 16) + Math.round(6 * Math.min(1.5, (R.debt || 0) / loanLimit(S, id))) + (enemies(S, id).length ? 4 : 0)) * (won(R, 'e') ? AWARD.loan : 1); };
  // лимит долга: примерно девять месяцев налогов, шагами по LOAN
  const loanLimit = (S, id) => Math.max(2, Math.round(((S.r[id].f.in || {})['Налоги и бюджет'] || 0) * 270 / LOAN)) * LOAN;
  // норма растёт с населением медленнее, чем само население, поэтому и богатая нефтью, и просто очень большая область отдают часть налогов.
  // Воюющим центр не платит и с них не берёт. Заводы, доли и торговля в расчёт не идут: развиваться выгодно.
  function aidTake(tax, norm) { let k = 0, from = 0; const over = tax / norm - 1; for (const [to, part] of AID) { if (over > from) k += (Math.min(over, to) - from) * part; from = to; } return k * norm; }
  function budgetAid(S, T, ids) {
    const aid = {}, calm = ids.filter(id => !enemies(S, id).length && T[id].pop > 0), tax = id => ((S.r[id].f || {}).in || {})['Налоги и бюджет'] || T[id].base;
    const root = calm.reduce((a, id) => a + Math.pow(T[id].pop, .6), 0); if (!root) return aid;
    const all = calm.reduce((a, id) => a + tax(id), 0), norm = id => all * Math.pow(T[id].pop, .6) / root, lack = id => Math.max(0, norm(id) - tax(id));
    let pool = 0; for (const id of calm) { const k = aidTake(tax(id), norm(id)); if (k > 0) { aid[id] = -k; pool += k; } }
    const need = calm.reduce((a, id) => a + lack(id), 0); if (need) for (const id of calm) if (lack(id)) aid[id] = pool * lack(id) / need;
    return aid;
  }
  function dailyEcon(S) {
    specialMoves(S); const T = tally(S), ids = alive(S);
    S.aid = budgetAid(S, T, ids);
    S.grid = 0; S.gridNeed = 0;
    for (const id of ids) { const f = S.r[id].f; if (f.enS) { const x = f.enS - f.enD; if (x > 0) S.grid += x; else S.gridNeed += Math.min(-x, f.enD * .25); } }
    S.grid += 12; // обмен с энергосистемами соседних стран
    mkDay(S);
    const flow = { food: 0, fuel: 0, metal: 0 };
    for (const id of ids) {
      const R = S.r[id]; if (fateOn(S, id) !== (R.fv || 0)) recompute(S, id); R.f = econ(S, id, T[id]); const f = R.f;
      let mk = 0; const sc = alive(S).filter(b => sanc(S, b, id)).length, tb = Math.min(SELL_MAX, 1 + gm(R, 'trade') * .4) * (1 - Math.min(.45, sc * .12));
      for (const g of GOODS) {
        R[g] = R[g] * DECAY[g] + f[g] - f[g + 'D'];
        const pr = PRICE[g] * S.mk[g].p;
        // купленное на рынке авто не продаёт: hold тает только вместе с самим запасом
        if (R.hold && R.hold[g]) R.hold[g] = Math.min(R.hold[g], R[g]);
        const keep = Math.max(KEEP[g], (R.hold || {})[g] || 0);
        if (R.auto[g] && R[g] > keep) { const n = (R[g] - keep) * .12; R[g] -= n; mk += n * pr * tb; flow[g] += n;
          const c = R.mkc; if (c && c.g === g && S.day >= c.at && S.day < c.e) mk += Math.min(n, Math.max(0, f[g] - f[g + 'D'])) * PRICE[g] * (c.pr - S.mk[g].p) * tb; } // по контракту идут только свои излишки: купленное на рынке так не перепродать
        else if (R[g] < 40 && R.auto[g] && R.money > 5) { const n = Math.max(0, (f[g + 'D'] - f[g]) * 1.02 + 1); R[g] += n; mk -= n * pr * 1.15; flow[g] -= n; }
        if (R[g] < 0) R[g] = 0;
      }
      f.mk = mk; R.mkA = (R.mkA || 0) * .9 + mk * .1; f.total = f.net + mk;
      R.money += f.total; R.sci += 0; R.infl = Math.min(300, R.infl + f.infl);
      if (R.res) { R.sciP = (R.sciP || 0); const L = R.tech[R.res]; R.sciP += f.sci + Math.min(R.sci, f.sci); R.sci = Math.max(0, R.sci - f.sci); if (R.sciP >= DATA.techCost[L]) { R.sciP -= DATA.techCost[L]; R.tech[R.res]++; log(S, `${R.s}: изучено «${DATA.tech[R.res].l[L]}»`, 't', [id]); if (!docWhy(R, R.res) && R.tech[R.res] === DATA.DOC_AT) log(S, `${R.s}: «${DATA.tech[R.res].n}» — можно выбрать путь`, 't', [id]); if (R.tech[R.res] >= 5) R.res = null; recompute(S, id); } }
      else R.sci = Math.min(400, R.sci + f.sci);
      R.happy += (f.happyT - R.happy) * .018; R.eco += (f.ecoT - R.eco) * .008;
      R.mp = Math.min(mpCap(S, id), R.mp + f.pop * .00005 * (1 + gm(R, 'mp')) + (R.way ? WAY.mpDay : 0));
      const w = enemies(S, id).length; R.exh = w ? Math.min(40, R.exh + .035) : Math.max(0, R.exh - .06); R.threat = Math.max(0, R.threat - .025);
      if (R.tm.length) { const n = R.tm.length; R.tm = R.tm.filter(t => t.e > S.day); if (R.tm.length !== n) recompute(S, id); }
      // стройка
      const bs = (1 + gm(R, 'build') + f.prk.build) * (R.money < -60 ? .3 : 1); const sl = slots(S, id);
      for (let k = 0; k < Math.min(sl, R.q.length); k++) if (!S.d[R.q[k].d].bt) R.q[k].p += bs; // в бою стройка стоит
      R.q = R.q.filter(p => { if (S.d[p.d].o !== id) return false; if (p.p >= DATA.buildings[p.b].t) { S.d[p.d].b[p.b] = (S.d[p.d].b[p.b] || 0) + 1; caring(S, p.d, 15); Missions.built(R); if (isHum(S, id)) log(S, `Построено: ${DATA.buildings[p.b].n.toLowerCase()}, ${D0[p.d].n}`, 'b', [id]); return false; } return true; });
      // набор
      const rs = 1 + (f.bases >= 3 ? 1 : 0) + (f.bases >= 6 ? 1 : 0), rsp = 1 + Math.min(.6, T[id].fact * .04);
      for (let k = 0; k < Math.min(rs, R.rq.length); k++) R.rq[k].p += rsp;
      R.rq = R.rq.filter(p => { if (p.p >= DATA.units[p.t].t) { const c = muster(S, id); if (c) addUnit(S, id, p.t, c); return false; } return true; });
      // развитие
      if (R.foc.cur) { R.foc.p++; const F = focus(id, R.foc.cur); if (R.foc.p >= ftime(R, F)) { R.foc.done.push(F.id); R.foc.cur = null; R.foc.p = 0; doneFocus(S, id, F); } }
      if (R.vic.projOn) { R.vic.proj += f.sci * (won(R, 'n') ? AWARD.proj : 1); if (R.vic.proj >= NEED.proj) R.vic.projDone = 1; }
      ops(S, id);
    }
    for (const g of GOODS) { const m = S.mk[g]; m.a += (1 - m.a) * .0035; m.p = clamp(m.p * (1 - clamp(flow[g] * .0002, -.02, .02)) + (m.a * mkF(S, g) - m.p) * .03 + (rnd(S) - .5) * .012, .35, 3.2); }
    // районы: рост, лояльность
    for (const id in S.d) {
      const d = S.d[id], R = S.r[d.o]; const hm = d.b.home || 0; if (d.exE && S.day >= d.exE) { d.ext = Math.min(EXT.max, (d.ext || 0) + 1); delete d.exE; if (isHum(S, d.o)) log(S, `${D0[id].n}: район вырос, мест под стройку +${EXT.add}`, 'b', [d.o]); }
      d.pop *= 1 + (.008 + hm * .004 + (R.happy - 55) * .0004 + (d.ter === 'c' ? .006 : 0) + ((d.k || NOK).grow || 0)) / 365;
      let t = d.o === d.c ? clamp(45 + R.happy * .6 + gm(R, 'loy') * 12, 0, 100) : clamp(R.happy * .75 + gm(R, 'loy') * 25, 0, 92);
      t = clamp(t + ((d.k || NOK).loy || 0) - Math.max(0, (d.g || 0) - 35) * .4, 0, 100);
      d.loy += clamp(t - d.loy, -1, 1) * (t > d.loy ? .055 * (1 + gm(R, 'loy')) : .05);
      if (d.o !== d.c && d.loy > 80 && S.day - (d.sn || 0) > 3650) d.c = d.o; // стал своим
    }
  }
  // куда приходят новобранцы: в свою столицу, а если её нет или там бой — в район с базой, ближайший к ней
  function muster(S, id) {
    const R = S.r[id], c = R.cap, ok = d => S.d[d].o === id && !S.d[d].bt; if (ok(c)) return c; const l = own(S, id).filter(ok); if (!l.length) return own(S, id)[0];
    const at = M.c[c] || M.c[l[0]]; return l.sort((a, b) => (S.d[b].b.base || 0) - (S.d[a].b.base || 0) || Math.hypot(M.c[a][0] - at[0], M.c[a][1] - at[1]) - Math.hypot(M.c[b][0] - at[0], M.c[b][1] - at[1]))[0];
  }
  const room = (S, d, b) => (S.d[d].b[b] || 0) < maxOf(S, d, b) && used(S, d) < slotsOf(S, d); // подарок помещается в район
  function doneFocus(S, id, F) {
    const R = S.r[id];
    if (F.g) fx(S, id, F.g, 1);
    if (F.b) { const d = F.b[0] === 'cap' ? R.cap : F.b[0]; if (S.d[d].o === id && room(S, d, F.b[1])) S.d[d].b[F.b[1]] = (S.d[d].b[F.b[1]] || 0) + 1; else R.money += DATA.buildings[F.b[1]].c; } // места нет — деньгами
    if (F.u) for (let k = 0; k < F.u[1]; k++) { const c = muster(S, id); if (c) addUnit(S, id, F.u[0], c); }
    recompute(S, id); log(S, `${R.s}: готово «${F.n}»`, 'f', [id]);
    if (F.br && won(R, F.br)) { log(S, `${R.s}: ветка «${DATA.focusBranches.find(b => b[0] === F.br)[1]}» пройдена до конца. Награда: ${DATA.rewards[F.br].n.toLowerCase().replace('будущее', 'Будущее')}`, 'f', [id]); awards(S, id); }
  }
  // at — где случилось (x — район, n — сосед), soft — смягчение постройкой
  function fx(S, id, o, k, at = {}) {
    const R = S.r[id], soft = at.soft || 1, d = at.x && S.d[at.x] && S.d[at.x].o === id ? at.x : null;
    for (const q in o) {
      let v = o[q]; if (soft < 1 && typeof v === 'number' && v < 0) v *= soft;
      if (q === 'money') R.money += v * k; else if (q === 'food' || q === 'fuel' || q === 'metal') R[q] = Math.max(0, R[q] + v * k);
      else if (q === 'sci') R.sci = Math.max(0, R.sci + v); else if (q === 'infl') R.infl = clamp(R.infl + v, 0, 300);
      else if (q === 'happy') R.happy = clamp(R.happy + v, 0, 100); else if (q === 'eco') R.eco = clamp(R.eco + v, 0, 100);
      else if (q === 'mp') R.mp = Math.max(0, R.mp + v);
      else if (q === 'mod') { R.tm.push({ k: o.mod[0], v: o.mod[1], e: S.day + o.mod[2] }); recompute(S, id); }
      else if (q === 'rel') { const t = S.r[o.rel[0]] ? o.rel[0] : 'vko'; if (S.r[t] && t !== id) addRel(S, id, t, o.rel[1]); }
      else if (q === 'nr') { if (at.n && S.r[at.n].alive) addRel(S, id, at.n, v); }
      else if (q === 'nbr') { for (const b of neighbours(S, id)) addRel(S, id, b, v); }
      else if (d && q === 'pop') S.d[d].pop *= 1 + v / 100;
      else if (d && q === 'loy') S.d[d].loy = clamp(S.d[d].loy + v, 0, 100);
      else if (d && q === 'add') { if (room(S, d, v)) S.d[d].b[v] = (S.d[d].b[v] || 0) + 1; }
      else if (d && q === 'brk') { if (S.d[d].b[v] && soft === 1) S.d[d].b[v]--; }
    }
  }
  const evK = (S, id) => { const n = S.r[id].f.in ? S.r[id].f.in['Налоги и бюджет'] : 1.5; return clamp(Math.round(n / 1.4 * 10) / 10, .7, 3.5); };

  // ---------- армия ----------
  function addUnit(S, o, t, d) { const u = { id: S.uid++, o, t, d, s: 100, org: 70, xp: 0, path: [], p: 0, r: 0 }; S.u.push(u); return u; }
  const passable = (S, o, d) => { const w = S.d[d].o; return w === o || ally(S, o, w) || war(S, o, w) && !wayShut(S, o, d); };
  function route(S, o, a, b, safe) {
    if (a === b) return []; const D = { [a]: 0 }, P = {}, Q = [a];
    while (Q.length) {
      let bi = 0; for (let i = 1; i < Q.length; i++) if (D[Q[i]] < D[Q[bi]]) bi = i; const x = Q.splice(bi, 1)[0]; if (x === b) break;
      for (const n of M.nb[x]) { if (!passable(S, o, n) || (safe && n !== b && war(S, o, S.d[n].o))) continue; const c = D[x] + M.dist[x][n] / DATA.terrain[D0[n].ter].spd * (war(S, o, S.d[n].o) ? 3 : 1); if (D[n] === undefined || c < D[n]) { if (D[n] === undefined) Q.push(n); D[n] = c; P[n] = x; } }
    }
    if (P[b] === undefined) return null; const r = []; for (let x = b; x !== a; x = P[x]) r.unshift(x); return r;
  }
  const garrison = (S, d) => { const x = S.d[d]; return (1 + Math.min(7, x.pop / 130) + (x.b.base || 0) * 2.5) * (.35 + .65 * x.loy / 100); };
  // Потери: каждый день боя первая линия теряет людей по полученному урону, поэтому сильный враг обходится дороже.
  // Состав восстанавливается медленно, за деньги и призывников (R.fill — темп), усталость от войны мешает отдыхать.
  const LOSS = .36, FILL = [['Экономно', .3, .8], ['Обычно', .6, 1], ['Ускоренно', 1.2, 1.7]], FILLK = [.09, .014]; // [темп в день, цена], цена 1% состава: млрд ₸ и тыс. призывников
  const fillOf = R => FILL[R.fill === undefined ? 1 : R.fill];
  const trust = u => u.nl === undefined ? 1 : .55 + .45 * u.nl / 100; // nl — верность бригады, перешедшей от побеждённых
  // Тактика: у области (R.tac) или у отдельной армии (R.arm[g].tac). att, def — сила, loss — свои потери, go — занятие района
  const TAC = { '': {}, blitz: { fast: 1.18, go: 1.4, loss: 1.2 }, pincer: { flank: .09, one: .94 }, siege: { att: .9, loss: .62, sup: .15, supMax: .45, go: .7 }, wide: { att: .94, w: 2 }, deep: { att: .85, def: 1.12, loss: .75 } };
  const arrowOf = (S, u) => ((S.go || {})[u.o] || []).find(a => a.id === u.ar); // стрела наступления, по которой идёт бригада
  const tacK = (S, u) => { if (u.tk !== undefined) return u.tk; /* прогноз */ const a = u.ar && arrowOf(S, u); if (a) return a.tac || ''; const R = S.r[u.o], A = u.g && (R.arm || {})[u.g]; return A && A.tac !== undefined ? A.tac : R.tac || ''; }, tacOf = (S, u) => TAC[tacK(S, u)] || TAC[''];
  const TACCD = 5, stay = (S, u) => { if (u.d === S.r[u.o].cap) return 0; if (u.bk !== undefined) return u.bk; const a = u.ar && arrowOf(S, u); return (a && a.back !== undefined ? a.back : S.r[u.o].back) || 0; }; // stay — при каком составе бригада отходит сама; центр держат до конца
  const eff = u => Math.max(0, u.s) / 100 * (.4 + .6 * Math.max(0, u.org) / 100) * (1 + .04 * u.xp) * (u.el ? AWARD.elite : 1) * trust(u); // разбитая за этот день бригада силы не даёт
  // ---------- бой ----------
  // Ширина фронта: сколько бригад одной стороны дерётся сразу. Остальные стоят в резерве и сменяют уставших.
  // Удар с нескольких направлений расширяет фронт атакующих (+2 за каждое, до +4).
  const WIDTH = { s: 6, f: 5, d: 5, h: 5, r: 4, c: 4, m: 3 };
  const widthOf = (d, dirs = 1) => WIDTH[D0[d].ter] + Math.min(4, 2 * Math.max(0, dirs - 1));
  // окоп: пехота за день на месте +2% обороны (до 30%), остальные +1% (до 10%); дроны не окапываются
  const DIG = { inf: [.02, .3], art: [.01, .1], arm: [.01, .1], air: [0, 0] };
  const dig = u => Math.min(DIG[u.t][1], (u.dig || 0) * DIG[u.t][0]);
  const ready = u => Math.max(0, u.org) >= 25; // свежие идут в первую линию, уставшие отходят в резерв
  function line(us, w, val) { const l = us.map(u => [u, val(u)]).sort((a, b) => ready(b[0]) - ready(a[0]) || b[1] - a[1]); return { front: l.slice(0, w).map(x => x[0]), reserve: l.slice(w).map(x => x[0]), sum: l.slice(0, w).reduce((s, x) => s + x[1], 0) }; }
  const attVal = (S, u, ter, dirs = 1) => { const U = DATA.units[u.t], K = tacOf(S, u); let a = U.att * eff(u) * (1 + gm(S.r[u.o], 'att')) * (K.att || 1) * (K.fast && (u.t === 'arm' || u.t === 'air') ? K.fast : 1) * (K.flank ? dirs > 1 ? 1 + K.flank * Math.min(2, dirs - 1) : K.one : 1); if (u.t === 'arm') a *= ter === 'm' ? .45 : ter === 'c' ? .7 : 1.1; if (S.r[u.o].fuel <= 0 && u.t !== 'inf') a *= .6; return a; };
  function attack(S, us, d) { // сила наступающих: первая линия по ширине фронта, артиллерия подавляет, дроны бьют сверху
    const ter = D0[d].ter, dirs = new Set(us.map(u => u.d)).size, K = us.length ? tacOf(S, us[0]) : TAC[''], w = widthOf(d, dirs) + (K.w || 0), L = line(us, w, u => attVal(S, u, ter, dirs));
    const air = L.front.filter(u => u.t === 'air').length, art = L.front.filter(u => u.t === 'art').length, sum = L.sum, airA = L.front.filter(u => u.t === 'air').reduce((s, u) => s + attVal(S, u, ter, dirs), 0);
    return { a: L.sum, air: sum ? airA / sum : 0, airN: air, sup: Math.min(K.supMax || .3, (K.sup || .1) * art), art, arm: L.front.filter(u => u.t === 'arm').length, front: L.front, reserve: L.reserve, w, dirs };
  }
  // sup — подавление артиллерией: снимает часть окопа и бонуса местности; air — доля дронов: местность и база им почти не мешают
  function defendX(S, us, d, air = 0, sup = 0) {
    const o = S.d[d].o, T = DATA.terrain[D0[d].ter].def * (1 + .2 * (S.d[d].b.base || 0)), tb = 1 + (T - 1) * (1 - air * .8) * (1 - sup), w = widthOf(d);
    const val = u => DATA.units[u.t].def * eff(u) * (1 + gm(S.r[u.o], 'def')) * (tacOf(S, u).def || 1) * (1 + dig(u) * (1 - sup)) * (u.r ? .5 : 1), L = line(us, w, val), g = garrison(S, d) * 1.1 * (1 + gm(S.r[o], 'def')) * (1 - sup * .5), core = S.d[d].c === o ? 1.15 : 1;
    return { d: (L.sum + g) * tb * core, front: L.front, reserve: L.reserve, w, tb, g, core, dig: L.front.length ? L.front.reduce((s, u) => s + dig(u), 0) / L.front.length : 0 };
  }
  const defend = (S, us, d, air, sup) => defendX(S, us, d, air, sup).d;
  // один день боя за район t: A — атакующие, df — защитники; j — разброс удачи (1 в прогнозе)
  function clash(S, A, df, t, j, forecast) {
    const ab = attack(S, A, t), de = defendX(S, df, t, ab.air, ab.sup), k = Math.max(.01, ab.a / Math.max(.5, de.d));
    const dD = clamp(5.2 * Math.pow(k, .8) * j, .6, 16), dA = clamp(5.2 * Math.pow(1 / k, .8) / j, .6, 16), nD = Math.sqrt(Math.max(1, de.front.length * .5)), nA = Math.sqrt(Math.max(1, ab.front.length * .5));
    for (const u of de.front) { u.org -= dD / nD + ab.airN * .8 / nD; u.s -= dD * LOSS * (tacOf(S, u).loss || 1) / nD; u.xp = Math.min(5, u.xp + .02); u.f = 1; }
    for (const u of ab.front) { u.org -= dA / nA; u.s -= dA * LOSS * (tacOf(S, u).loss || 1) / nA; u.xp = Math.min(5, u.xp + .02); u.f = 1; }
    const out = []; for (const u of de.front) if (u.org < 12 || u.s < Math.max(8, stay(S, u))) { if (ab.arm && k > 1.5) u.s -= 3 * Math.sqrt(ab.arm); out.push(u); } // танки добивают отступающих
    return { k, ab, de, dD, dA, nD, nA, out, stop: ab.front.filter(u => u.org < 12 || u.s < stay(S, u)) };
  }
  function military(S) {
    const was = new Set(); for (const d in S.d) if (S.d[d].bt) { was.add(d); S.d[d].bt = 0; }
    const at = {}, by = {}; for (const u of S.u) { (by[u.d] = by[u.d] || []).push(u); u.dd = 0; }
    for (const u of S.u) {
      u.f = 0; if (!u.path.length) continue;
      const t = u.path[0], o = S.d[t].o;
      if (!passable(S, u.o, t)) { u.path = []; u.p = 0; continue; }
      const foe = (by[t] || []).some(e => e.o !== u.o && war(S, e.o, u.o));
      if (war(S, u.o, o) || foe) { const k = t; (at[k] = at[k] || []).push(u); }
      else {
        u.p += speed(S, u, t) / M.dist[u.d][t]; u.dig = 0;
        if (u.p >= 1) { u.d = t; u.p = 0; u.path.shift(); }
      }
    }
    // сначала защитники: стоящие на месте держат свой район; уходящие в атаку обороняют его, только если больше некому. Кто защищается, в этот день не атакует
    const DF = {}; for (const t in at) { const foes = (by[t] || []).filter(e => at[t].some(u => war(S, u.o, e.o))), still = foes.filter(e => !e.path.length); DF[t] = still.length ? still : foes; for (const e of DF[t]) e.dd = 1; }
    for (const t in at) {
      const A = at[t].filter(u => u.path[0] === t && !u.dd); if (!A.length) continue;
      const o = S.d[t].o, df = DF[t].filter(e => S.u.includes(e) && !e.dead && e.d === t);
      S.d[t].bt = 1; if (!was.has(t)) S.d[t].bs = S.day;
      if (df.length) {
        const c = clash(S, A, df, t, .85 + rnd(S) * .3); S.d[t].ratio = c.k; for (const u of A) u.p = 0; // пока в районе есть защитники, осада начинается заново
        // вклад: урон врагу и свои потери
        const hit = c.dD * .22 / c.nD * c.de.front.length, lost = c.dA * .22 / c.nA; // вклад считается как раньше, от урона, а не от новых потерь
        for (const u of c.ab.front) for (const e of c.de.front) con(S, e.o, u.o, (hit / c.de.front.length / c.ab.front.length + lost / c.de.front.length) * .06);
        for (const e of c.de.front) for (const u of c.ab.front) con(S, u.o, e.o, (lost / c.de.front.length + hit / c.de.front.length / c.ab.front.length) * .06);
        for (const u of c.out) retreat(S, u);
        for (const u of c.stop) { u.path = []; u.p = 0; }
      } else {
        const ab = attack(S, A, t); S.d[t].ratio = ab.a / Math.max(.5, garrison(S, t) * 1.3); const g = garrison(S, t);
        A.forEach(x => x.f = 1); for (const u of A) { u.p += speed(S, u, t) / M.dist[u.d][t] * .5 * clamp(ab.a / (g * 1.3), .25, 1) * (u.t === 'arm' ? 1.8 : 1) * (tacOf(S, u).go || 1); u.org -= .5 + g * .12; u.s -= g * .05; con(S, o, u.o, g * .05 * .06); if (u.org < 8) { u.path = []; u.p = 0; } }
        const lead = A.filter(u => u.p >= 1 && u.path.length).sort((a, b) => b.p - a.p)[0];
        if (lead) { if (war(S, lead.o, o)) capture(S, t, lead.o); for (const u of A) if (u.p >= 1 && u.path[0] === t) { u.d = t; u.p = 0; u.dig = 0; u.path.shift(); } }
      }
    }
    for (const d of was) if (!S.d[d].bt) delete S.d[d].bs;
    // отдых, пополнение, снабжение, окоп
    if (S.day % 5 === 0 || S.cutDirty) { supply(S); S.cutDirty = 0; }
    for (const u of S.u) {
      if (u.nl !== undefined && (u.nl += .16) >= 100) { delete u.nl; delete u.was; } if (u.r) u.r--; const R = S.r[u.o]; if (u.s <= 0) u.dead = 1;
      if (!u.path.length) u.dig = Math.min(15, (u.dig || 0) + 1); else u.dig = 0;
      if (u.f || u.dead) continue; const ok = !S.cut || !S.cut[u.id];
      u.org = Math.min(100, u.org + (ok ? (R.money < -30 ? 1.6 : 3.6) * (1 - Math.min(.4, R.exh * .012)) : .8) * (u.path.length ? .45 : 1)); if (!ok) u.s -= .35;
      if (ok && u.s < 100 && R.mp > 0 && R.money > -20 && !u.path.length) { const [, v, k] = fillOf(R), n = Math.min(v * (1 + .12 * Math.min(3, S.d[u.d].b.base || 0)) * (1 - Math.min(.4, R.exh * .012)), 100 - u.s), c = DATA.units[u.t].c / 28; u.s += n; R.mp = Math.max(0, R.mp - n * FILLK[1]); R.money -= n * FILLK[0] * k * c; }
    }
    if (S.u.some(u => u.dead)) { for (const u of S.u) if (u.dead) { S.r[u.o].lost++; S.r[u.o].exh += 1.2; } S.u = S.u.filter(u => !u.dead); }
  }
  // Один удар на копиях: бригады A бьют по району t, где стоят D. Мир не трогает и Sim.rnd не зовёт. j — удача (1 — средняя).
  function bout(S, id, A, D, t, j = 1) {
    const enemy = o => o !== id && war(S, id, o), owner = S.d[t].o, out = [], s0A = A.reduce((s, u) => s + u.s, 0), s0D = D.reduce((s, u) => s + u.s, 0); let days = 0, k0 = null, win = false;
    for (; days < 120; days++) {
      if (!D.length) { // осталось взять гарнизон
        if (!enemy(owner)) { win = true; break; } const ab = attack(S, A, t), g = garrison(S, t); if (k0 === null) k0 = ab.a / Math.max(.5, g * 1.3); const fast = Math.max(...A.map(u => speed(S, u, t) / ((M.dist[u.d] && M.dist[u.d][t]) || 60) * .5 * clamp(ab.a / (g * 1.3), .25, 1) * (u.t === 'arm' ? 1.8 : 1) * (tacOf(S, u).go || 1)));
        days += Math.ceil(1 / Math.max(.005, fast)); win = true; break;
      }
      const c = clash(S, A, D, t, j, true); if (k0 === null) k0 = c.k; out.push(...c.out.filter(u => u.s > 0)); D = D.filter(u => !c.out.includes(u) && u.s > 0);
      for (const u of A.concat(D)) if (!u.f) u.org = Math.min(100, u.org + 3.6 * (A.includes(u) ? .45 : 1)); for (const u of A.concat(D)) u.f = 0;
      if (A.every(u => u.org < 12 || u.s <= stay(S, u))) break;
    }
    const lossA = s0A ? 1 - A.reduce((s, u) => s + Math.max(0, u.s), 0) / s0A : 0, lossD = s0D ? 1 - D.concat(out).reduce((s, u) => s + Math.max(0, u.s), 0) / s0D : null; // null: в районе только гарнизон
    return { k: k0 || 0, win, days: days + 1, lossA, lossD, out };
  }
  // Прогноз удара: бригады ids области id по району t, если бой пойдёт как сейчас
  function forecast(S, id, ids, t) {
    const mine = new Set(ids), A = S.u.filter(u => mine.has(u.id) && u.o === id).map(u => ({ ...u, path: [t] })); if (!A.length || !S.d[t]) return null;
    const enemy = o => o !== id && war(S, id, o), D = S.u.filter(e => e.d === t && enemy(e.o)).map(u => ({ ...u })); if (!enemy(S.d[t].o) && !D.length) return null;
    const { out, ...q } = bout(S, id, A, D, t); return q;
  }
  // Что сейчас в бою за район t: стороны, ширина фронта, что помогает и что мешает
  function battleInfo(S, t) {
    const x = S.d[t]; if (!x || !x.bt) return null; const A = S.u.filter(u => u.path[0] === t && war(S, u.o, x.o)); if (!A.length) return null;
    const D = S.u.filter(e => e.d === t && A.some(u => war(S, u.o, e.o))), ab = attack(S, A, t), de = defendX(S, D, t, ab.air, ab.sup);
    return { t, A, D, ab, de, k: x.ratio || ab.a / Math.max(.5, de.d), since: x.bs === undefined ? S.day : x.bs, ter: D0[t].ter, base: x.b.base || 0, core: x.c === x.o, cutA: A.filter(u => S.cut && S.cut[u.id]).length, cutD: D.filter(u => S.cut && S.cut[u.id]).length, fuelA: S.r[A[0].o].fuel <= 0, owner: x.o, att: A[0].o };
  }
  const speed = (S, u, t) => DATA.units[u.t].spd * DATA.terrain[D0[t].ter].spd * (1 + .12 * (S.d[t].b.road || 0)) * (1 + gm(S.r[u.o], 'speed')) * (S.r[u.o].fuel <= 0 ? .6 : 1) * 1.15;
  function retreat(S, u) {
    const c = M.nb[u.d].filter(n => (S.d[n].o === u.o || ally(S, u.o, S.d[n].o)) && !S.u.some(e => e.d === n && war(S, e.o, u.o)));
    if (!c.length) { u.dead = 1; if (isHum(S, u.o)) log(S, `Бригада «${DATA.units[u.t].n}» окружена и разбита: ${D0[u.d].n}`, 'w', [u.o]); return; }
    const danger = n => M.nb[n].filter(m => war(S, u.o, S.d[m].o)).length; c.sort((a, b) => danger(a) - danger(b) || (S.d[b].b.base || 0) - (S.d[a].b.base || 0) || M.dist[u.d][a] - M.dist[u.d][b]); u.d = c[0]; u.path = []; u.p = 0; u.r = 6; u.org = Math.max(5, u.org);
  }
  function supply(S) {
    S.cut = {}; const seen = {};
    for (const id of alive(S)) { if (!enemies(S, id).length) continue; const R = S.r[id], st = own(S, id).filter(d => d === R.cap || S.d[d].b.base || S.d[d].pop > 250); const q = st.slice(), v = new Set(q); while (q.length) { const x = q.pop(); for (const n of M.nb[x]) if (!v.has(n) && ally(S, id, S.d[n].o)) { v.add(n); q.push(n); } } seen[id] = v; }
    for (const u of S.u) if (seen[u.o] && !seen[u.o].has(u.d)) S.cut[u.id] = 1;
  }
  // ---------- стрелы наступления ----------
  // S.go[область] = [{ id, path — районы по порядку, i — какой берём, base — откуда вышли, tac, rule, back, st, ph, t0, n — сколько бригад было, fail, m — что сказать игроку }]
  // rule: go — идти дальше, wait — ждать меня, rest — отдохнуть до 80%. st: go, pause, wait — ждёт игрока, back — отходит, done — цель взята, игрок решает: закрепиться или идти дальше (через ask дней закрепляется сама). ph: gather — собираемся, hit — бьём.
  // Стрелы одной операции: op — общий номер, dl — через сколько дней после общего сбора бить, d0 — день, когда собрались все. keep — сколько бригад оставлять в каждом взятом районе.
  // fn — обманка: шумит у границы fd дней (ph: noise), делает короткие вылазки и отходит. bl[область] = 0 — эта область ИИ не поверила.
  // Кроме u.ar бывает занято: u.mu — бригада в сборе (S.mu), u.hd — осталась охранять взятый район.
  // Бригада стрелы помечена u.ar. Чужим стрелы не видны: сервер отдаёт S.go только хозяину (server.js, view).
  const GO = { max: 9, len: 40, rest: 80, wait: 25, sync: 40, restMax: 90, fail: 3, ask: 10 }, RULES = ['go', 'wait', 'rest'];
  const FEINT = { days: [10, 20, 30], jab: 5, low: 75, loud: 2.2, quiet: .3, trust: [.95, .85, .7, .55] }, DELAY = 30, KEEP2 = 2, busy = u => !!(u.ar || u.mu || u.hd);
  const arrows = (S, id) => (S.go || {})[id] || [];
  const isPath = (S, p) => Array.isArray(p) && p.length > 0 && p.length <= GO.len && p.every(d => typeof d === 'string' && Object.prototype.hasOwnProperty.call(S.d, d)) && new Set(p).size === p.length;
  const goSet = c => (c.tac === undefined || Object.prototype.hasOwnProperty.call(TAC, c.tac)) && (c.rule === undefined || RULES.includes(c.rule)) && (c.back === undefined || [0, 30, 50].includes(c.back)) && (c.keep === undefined || int(c.keep, 0, KEEP2)) && (c.fn === undefined || c.fn === 0 || c.fn === 1) && (c.fd === undefined || FEINT.days.includes(c.fd)) && (c.dl === undefined || int(c.dl, 0, DELAY));
  const foeAt = (S, id, d) => S.u.some(u => u.d === d && war(S, id, u.o)), hostile = (S, id, d) => war(S, id, S.d[d].o) || foeAt(S, id, d);
  // своё начало пути не нужно: бригады сами дойдут до последнего нашего района перед первым чужим
  function goTrim(S, id, p) { const k = p.findIndex(d => hostile(S, id, d)); return k < 0 ? { base: null, path: [] } : { base: k ? p[k - 1] : M.nb[p[0]].find(n => ally(S, id, S.d[n].o)) || null, path: p.slice(k) }; }
  function goWhy(S, id, p) { // почему так идти нельзя
    for (let i = 0; i < p.length; i++) { const d = p[i], o = S.d[d].o; if (i && !M.nb[p[i - 1]].includes(d)) return `${D0[d].n} не граничит с предыдущим районом`; if (!ally(S, id, o) && !war(S, id, o)) return `${D0[d].n}: с этой областью нет войны (${nm(S, o)})`; if (war(S, id, o) && wayShut(S, id, d) && i === 0) return wayShutT(S, id); }
    const t = goTrim(S, id, p); return !t.path.length ? 'На пути нет чужих районов' : !t.base ? `К району ${D0[t.path[0]].n} нет подхода с нашей земли` : '';
  }
  const freeUnits = (S, id) => S.u.filter(u => u.o === id && !busy(u) && !u.gd);
  const hike = (S, u, d) => { let x = u.d, k = 0; for (const n of route(S, u.o, u.d, d, true) || route(S, u.o, u.d, d) || []) { k += M.dist[x][n] / speed(S, u, n); x = n; } return k; }; // дней пути
  // кого оставить охранять взятый район: сначала пехоту, из неё самых потрёпанных. Хотя бы одна бригада всегда идёт дальше
  const keepers = (us, n) => us.slice().sort((a, b) => (a.t !== 'inf') - (b.t !== 'inf') || a.s - b.s).slice(0, Math.max(0, Math.min(n, us.length - 1)));
  // тактика стрелы: чем занять и почему нельзя
  function tacWhy(S, id, us, path, tac, mates = []) { // mates — цели других стрел той же операции
    const n = us.length || 1, part = (...t) => us.filter(u => t.includes(u.t)).length / n;
    if (tac === 'blitz') return part('arm', 'air') < .3 ? 'Нужна треть танков или дронов' : S.r[id].fuel < 20 ? 'Мало топлива' : '';
    if (tac === 'siege') return part('art') < .2 ? 'Нужна хотя бы одна артиллерия на пять бригад' : '';
    if (tac === 'wide') return us.length < 5 ? 'Нужно от пяти бригад' : '';
    if (tac === 'pincer') { const t = path && path[path.length - 1], first = path && path.find(d => hostile(S, id, d)); return first && M.nb[first].filter(d => ally(S, id, S.d[d].o)).length > 1 && us.length > 1 || t && mates.includes(t) || t && arrows(S, id).some(a => a.path[a.path.length - 1] === t && !us.some(u => u.ar === a.id)) ? '' : 'Нужны две стороны удара или вторая стрела на ту же цель'; }
    return '';
  }
  function tacHint(S, id, us, path, mates = []) { // [тактика, почему]
    const ok = t => !tacWhy(S, id, us, path, t, mates), n = us.length || 1, art = us.filter(u => u.t === 'art').length / n, hot = path.filter(d => hostile(S, id, d)), D = S.u.filter(u => hot.includes(u.d) && war(S, id, u.o)), hard = hot.some(d => (S.d[d].b.base || 0) > 1 || 'cm'.includes(D0[d].ter)), weak = us.reduce((s, u) => s + u.s, 0) / n < 60, two = path.length && [...mates, ...arrows(S, id).filter(a => !a.fn).map(a => a.path[a.path.length - 1])].includes(path[path.length - 1]);
    if (weak) return ['deep', 'бригады потрёпаны, людей надо беречь']; if (two && ok('pincer')) return ['pincer', 'на эту цель уже идёт другая стрела']; if (hard && art >= .25 && ok('siege')) return ['siege', 'впереди укреплённое место, а у нас есть артиллерия'];
    if (ok('blitz') && D.length <= us.length) return ['blitz', 'много танков, а врагов на пути мало']; if (ok('wide') && us.length > D.length * 2 && D.length) return ['wide', 'нас намного больше']; if (ok('pincer') && D.length) return ['pincer', 'можно ударить с двух сторон']; return ['', 'обычный бой здесь надёжнее всего'];
  }
  const EASE = { org: 2.4, s: .55 }; // сколько в день возвращает отдых, для прогноза
  // Прогноз всей стрелы: по шагу на каждый район, на копиях. Враг считается там, где стоит сейчас; отступившие встречаются на следующем шаге.
  function outlook(S, id, ids, p, o = {}) {
    const mine = new Set(ids), { base, path } = goTrim(S, id, p); let A = S.u.filter(u => u.o === id && mine.has(u.id)).map(u => ({ ...u, path: [], ...(o.tac !== undefined ? { tk: o.tac } : {}), ...(o.back !== undefined ? { bk: o.back } : {}) })); if (!A.length || !path.length) return null;
    const s0 = A.reduce((a, u) => a + u.s, 0), steps = [], met = new Set(), walk = Math.round(Math.max(...A.map(u => M.nb[path[0]].includes(u.d) ? 0 : hike(S, u, base)))); let days = walk, late = [], stop = false;
    for (const u of A) if (!M.nb[path[0]].includes(u.d)) u.d = base; let prev = base;
    for (const t of path) {
      if (stop) { steps.push({ d: t, off: 1 }); continue; }
      if (!hostile(S, id, t)) { const k = Math.round(Math.max(...A.map(u => (M.dist[prev][t] || 60) / speed(S, u, t)))); days += k; for (const u of A) { u.d = t; u.org = Math.min(100, u.org + EASE.org * .45 * k); } prev = t; steps.push({ d: t, own: 1, days: k }); continue; }
      const D = S.u.filter(e => e.d === t && war(S, id, e.o) && !met.has(e.id)).map(u => ({ ...u })).concat(late.map(u => ({ ...u, d: t, dig: 0, org: Math.max(20, u.org) }))); for (const e of D) met.add(e.id);
      const cp = l => l.map(u => ({ ...u })), wins = [.8, .9, 1.1, 1.25].filter(j => bout(S, id, cp(A), cp(D), t, j).win).length, f = bout(S, id, A, D, t), chance = [4, 25, 45, 65, 85, 96][wins + (f.win ? 1 : 0)]; late = f.out; days += f.days;
      const s = A.reduce((a, u) => a + Math.max(0, u.s), 0); steps.push({ d: t, k: f.k, win: f.win, chance, days: f.days, loss: f.lossA, foes: D.length, left: s / s0 }); A = A.filter(u => u.s > 0); if (!f.win || !A.length) { stop = true; continue; }
      for (const u of A) { u.d = t; u.path = []; } prev = t; if (o.keep && t !== path[path.length - 1]) { const l = keepers(A, o.keep); A = A.filter(u => !l.includes(u)); }
      if (o.rule === 'rest' && t !== path[path.length - 1]) { const k = Math.min(GO.restMax, Math.ceil(Math.max(0, ...A.map(u => Math.max((GO.rest - u.org) / EASE.org, (GO.rest - u.s) / EASE.s))))); days += k; for (const u of A) { u.org = Math.min(100, u.org + EASE.org * k); u.s = Math.min(100, u.s + EASE.s * k); } } else for (const u of A) u.org = Math.min(100, u.org + 12);
    }
    const F = steps.filter(x => x.chance !== undefined), bad = F.find(x => !x.win) || F.slice().sort((a, b) => a.chance - b.chance)[0];
    return { base, walk, steps, days, win: !stop, chance: Math.round(100 * F.reduce((a, x) => a * x.chance / 100, 1)), loss: F.reduce((a, x) => 1 - (1 - a) * (1 - x.loss), 0), bad };
  }
  // Что сказать игроку о приказе, одинаково при наведении, щелчке, стреле и уже идущем наступлении. F — прогноз (outlook), ids — кто идёт.
  // days — весь путь или, если задержат, дни до препятствия; stop — где задержат; tone — силы на самом трудном шаге;
  // race — враг может дойти до места сбора раньше, чем там встанет достаточно наших; home — сколько бригад не занято наступлением и остаётся.
  function brief(S, id, ids, F) {
    if (!F) return null; const mine = new Set(ids), us = S.u.filter(u => mine.has(u.id)), all = F.steps.filter(x => x.chance !== undefined), bad = all.find(x => !x.win), low = Math.min(...all.map(x => x.chance)), first = all[0].d;
    const here = us.filter(u => M.nb[first].includes(u.d) || hike(S, u, F.base) < 3).length + S.u.filter(u => u.o === id && !mine.has(u.id) && u.d === F.base && !u.path.length).length;
    const race = F.walk >= 3 && F.base && S.u.filter(u => war(S, id, u.o) && route(S, u.o, u.d, F.base) && hike(S, u, F.base) < F.walk).length > here;
    let days = F.days; if (bad) { days = F.walk; for (const x of F.steps) { if (x === bad) break; days += x.days || 0; } }
    return { days: Math.max(1, Math.round(days)), stop: bad ? bad.d : null, tone: bad ? 'bad' : low >= 85 ? 'good' : 'mid', race: race ? F.base : null, walk: F.walk, home: S.u.filter(u => u.o === id && !mine.has(u.id) && !u.ar && !u.mu && !u.hd).length };
  }
  // Что сейчас делает стрела: где собирается, сколько бригад подошло и кого ждём дольше всех
  function arrowNow(S, id, a) {
    const us = S.u.filter(u => u.o === id && u.ar === a.id), i = Math.min(a.i, a.path.length - 1), t = a.path[i], prev = i ? a.path[i - 1] : a.base, stage = prev && ally(S, id, S.d[prev].o) ? prev : M.nb[t].find(d => ally(S, id, S.d[d].o)) || null;
    const left = us.filter(u => !(M.nb[t].includes(u.d) && ally(S, id, S.d[u.d].o))).map(u => ({ t: u.t, days: stage ? Math.max(1, Math.ceil(hike(S, u, stage) - (u.path.length ? u.p * M.dist[u.d][u.path[0]] / speed(S, u, u.path[0]) : 0))) : 0 })).sort((x, y) => y.days - x.days);
    return { t, stage, n: us.length, at: us.length - left.length, last: left[0] || null, held: !!(stage && S.d[stage].bt), bt: !!S.d[t].bt };
  }
  // Маршрут к цели: fast — быстрее всего, care — в обход войск, городов и баз. От бригад us или, если их нет, от любой нашей границы.
  // skip — первый путь, если ищем второй: по нему идти дорого, а в цель с той же стороны нельзя.
  function aimPath(S, id, us, t, style, skip) {
    const used = skip ? skip.slice(0, -1) : [], door = used[used.length - 1];
    const hard = {}; if (style === 'care') for (const u of S.u) if (war(S, id, u.o)) hard[u.d] = (hard[u.d] || 0) + DATA.units[u.t].def * u.s / 100;
    const D = {}, P = {}, Q = []; for (const d of us.length ? us.map(u => u.d) : own(S, id)) if (D[d] === undefined) { D[d] = 0; Q.push(d); }
    while (Q.length) { let bi = 0; for (let i = 1; i < Q.length; i++) if (D[Q[i]] < D[Q[bi]]) bi = i; const x = Q.splice(bi, 1)[0]; if (x === t) break;
      for (const n of M.nb[x]) { if (!passable(S, id, n) || n === t && x === door) continue; const w = war(S, id, S.d[n].o), c = D[x] + M.dist[x][n] / DATA.terrain[D0[n].ter].spd * (w ? 3 : 1) * (used.includes(n) ? 4 : 1) + (style === 'care' && w ? ((hard[n] || 0) * 1.6 + garrison(S, n)) * DATA.terrain[D0[n].ter].def * 40 : 0); if (D[n] === undefined || c < D[n] - 1e-9) { if (D[n] === undefined) Q.push(n); D[n] = c; P[n] = x; } } }
    if (D[t] === undefined) return null; const r = []; for (let x = t; x !== undefined; x = P[x]) r.unshift(x); const k = r.findIndex(d => hostile(S, id, d)); return k < 0 ? null : r.slice(Math.max(0, k - 1)).slice(0, GO.len);
  }
  // Удар с двух сторон: второй путь входит в цель через другой район и по возможности обходит первый. Стрелы сами дождутся друг друга (march).
  function flankPlan(S, id, us, t, style) {
    if (!hostile(S, id, t) || us.length < 2 || GO.max - arrows(S, id).length < 2) return []; const p = aimPath(S, id, us, t, style), q = p && aimPath(S, id, us, t, style, p); if (!q || q[q.length - 1] !== t || p[p.length - 1] !== t) return [];
    const L = [p, q].map(path => ({ path, us: [] })), far = (u, d) => Math.hypot(M.c[u.d][0] - M.c[d][0], M.c[u.d][1] - M.c[d][1]), left = us.slice(); for (let i = 0; left.length; i++) { const l = L[i % 2]; left.sort((a, b) => far(a, l.path[0]) - far(b, l.path[0])); l.us.push(left.shift()); }
    return L.map(l => ({ ids: l.us.map(u => u.id), path: l.path }));
  }
  // Линия фронта «дойти досюда»: делит бригады между районами линии и ведёт к каждому свою стрелу
  function frontPlan(S, id, us, line, style) {
    const room = GO.max - arrows(S, id).length, goals = line.filter(d => hostile(S, id, d)), n = Math.min(goals.length, room, Math.floor(us.length / 2) || 1); if (!goals.length || n < 1 || !us.length) return [];
    const step = goals.length / n, L = Array.from({ length: n }, (_, i) => goals[Math.floor(i * step + step / 2)]).map(d => ({ d, us: [], need: Math.max(1, defend(S, S.u.filter(u => u.d === d && war(S, id, u.o)), d)) })), far = (u, d) => Math.hypot(M.c[u.d][0] - M.c[d][0], M.c[u.d][1] - M.c[d][1]), left = us.slice();
    while (left.length) { const q = L.slice().sort((a, b) => a.us.length / a.need - b.us.length / b.need || a.us.length - b.us.length)[0]; left.sort((a, b) => far(a, q.d) - far(b, q.d)); q.us.push(left.shift()); }
    return L.map(q => ({ ids: q.us.map(u => u.id), path: aimPath(S, id, q.us, q.d, style) })).filter(q => q.path);
  }
  // Обманка и удар: главный кулак идёт к цели, а четверть бригад шумит у района подальше от его пути
  function feintPlan(S, id, us, t, style) {
    if (!hostile(S, id, t) || us.length < 2 || GO.max - arrows(S, id).length < 2) return []; const p = aimPath(S, id, us, t, style); if (!p) return []; const hit = p.find(d => hostile(S, id, d)), far = (a, b) => Math.hypot(M.c[a][0] - M.c[b][0], M.c[a][1] - M.c[b][1]), o = S.d[hit].o;
    const x = Object.keys(S.d).filter(d => war(S, id, S.d[d].o) && !p.includes(d) && !wayShut(S, id, d) && M.nb[d].some(n => ally(S, id, S.d[n].o))).sort((a, b) => (S.d[b].o === o) - (S.d[a].o === o) || far(b, hit) - far(a, hit))[0]; if (!x) return [];
    const base = M.nb[x].filter(n => ally(S, id, S.d[n].o)).sort((a, b) => far(b, hit) - far(a, hit))[0], few = us.slice().sort((a, b) => far(a.d, base) - far(b.d, base)).slice(0, Math.max(1, Math.round(us.length / 4)));
    return [{ ids: us.filter(u => !few.includes(u)).map(u => u.id), path: p, dl: 5 }, { ids: few.map(u => u.id), path: [base, x], fn: 1 }];
  }
  // ---------- сбор бригад ----------
  // S.mu[область] = [{ id, b — против кого, at: { бригада: район сбора }, ok — все дошли }]. Чужим не виден, как и стрелы.
  const musters = (S, id) => (S.mu || {})[id] || [], musterBy = (S, id, k) => musters(S, id).find(m => m.id === k);
  const edge = (S, id, b) => Object.keys(S.d).filter(d => ally(S, id, S.d[d].o) && M.nb[d].some(n => S.d[n].o === b)).sort((x, y) => (S.d[y].o === id) - (S.d[x].o === id)); // районы у границы с областью b, свои первыми
  const musterWhy = (S, id, b) => ally(S, id, b) ? 'Это союзник' : !edge(S, id, b).length ? 'У нас нет общей границы с этой областью' : locked(S, id, b) ? lockedT(S, id) : '';
  // Кто и куда пойдёт: n — сколько бригад каждого вида, at — выбранные места сбора (пусто: до четырёх мест вдоль границы). Берём ближайших.
  function musterPlan(S, id, b, n, at = []) {
    const E = edge(S, id, b), far = (x, y) => Math.hypot(M.c[x][0] - M.c[y][0], M.c[x][1] - M.c[y][1]), all = Object.values(n).reduce((a, x) => a + x, 0); let pts = at.filter(d => E.includes(d));
    if (!pts.length && E.length) { const own1 = E.filter(d => S.d[d].o === id), P = own1.length ? own1 : E, k = Math.min(P.length, 4, Math.max(1, Math.ceil(all / 2))); pts = [P.slice().sort((x, y) => far(x, S.r[b].cap) - far(y, S.r[b].cap))[0]]; while (pts.length < k) pts.push(P.filter(d => !pts.includes(d)).sort((x, y) => Math.min(...pts.map(q => far(y, q))) - Math.min(...pts.map(q => far(x, q))))[0]); }
    const need = { ...n }, left = freeUnits(S, id).filter(u => need[u.t] > 0), L = []; let miss = 0;
    for (let i = 0; pts.length && miss < pts.length; i++) { const d = pts[i % pts.length], u = left.filter(u => need[u.t] > 0).sort((x, y) => far(x.d, d) - far(y.d, d))[0]; if (!u) break; if (u.d !== d && !route(S, id, u.d, d)) { left.splice(left.indexOf(u), 1); continue; } left.splice(left.indexOf(u), 1); need[u.t]--; L.push({ id: u.id, t: u.t, d, days: Math.ceil(hike(S, u, d)) }); }
    return { pts, L, days: Math.max(0, ...L.map(q => q.days)), first: L.length ? Math.min(...L.map(q => q.days)) : 0 };
  }
  const musterIds = (S, id, m) => S.u.filter(u => u.o === id && u.mu === m.id);
  function musterCmd(S, id, c) {
    if (c.k === 'drop') { const m = musterBy(S, id, c.id); if (!m) return no('Этого сбора уже нет'); for (const u of musterIds(S, id, m)) { delete u.mu; if (!u.f) { u.path = []; u.p = 0; } } S.mu[id] = musters(S, id).filter(x => x !== m); return yes('Сбор распущен, бригады свободны'); }
    const e = musterWhy(S, id, c.b); if (e) return no(e); const P = musterPlan(S, id, c.b, c.n, c.at || []); if (!P.L.length) return no('Выбери, сколько бригад позвать');
    S.mu = S.mu || {}; let m = musters(S, id).find(m => m.b === c.b); if (!m) { m = { id: S.oid++, b: c.b, at: {} }; S.mu[id] = [...musters(S, id), m]; } delete m.ok;
    for (const q of P.L) { const u = S.u.find(u => u.id === q.id); u.mu = m.id; m.at[u.id] = q.d; } musterDay(S, id); return Object.assign(yes(P.days ? `Бригады идут на сбор: ${P.L.length}, все дойдут через ${P.days} дн.` : `Бригады уже у границы: ${P.L.length}`), { id: m.id });
  }
  const tidyMu = (S, id) => { if ((S.mu || {})[id]) S.mu[id] = S.mu[id].filter(m => musterIds(S, id, m).length); }; // пустые сборы не держим
  function musterDay(S, only) { // вести бригады к местам сбора, держать охрану взятых районов
    for (const id of only ? [only] : Object.keys(S.mu || {})) {
      const live = S.r[id] && S.r[id].alive && !S.r[id].out; S.mu[id] = musters(S, id).filter(m => {
        const us = musterIds(S, id, m); if (!us.length) return false; if (!live || !S.r[m.b].alive || ally(S, id, m.b)) { for (const u of us) delete u.mu; return false; } const E = edge(S, id, m.b);
        for (const k in m.at) if (!us.some(u => u.id === +k)) delete m.at[k];
        for (const u of us) { let d = m.at[u.id]; if (!ally(S, id, S.d[d].o) || E.length && !E.includes(d)) { const pts = E.filter(x => Object.values(m.at).includes(x)); d = m.at[u.id] = pts[0] || E[0] || u.d; } if (u.f || u.d === d && !u.path.length || u.path[u.path.length - 1] === d) continue; const p = route(S, id, u.d, d, true) || route(S, id, u.d, d); if (p) { u.path = p; u.p = 0; } }
        if (!m.ok && us.every(u => u.d === m.at[u.id])) { m.ok = 1; if (isHum(S, id)) log(S, `Бригады собрались у границы (${nm(S, m.b)}): ${us.length}. Можно рисовать стрелы`, 'v', [id]); if (isHum(S, m.b)) log(S, `${nm(S, id)} стягивает бригады к нашей границе: ${us.length}`, 'w', [m.b]); } return true;
      });
    }
    if (only) return;
    for (const u of S.u) { if (u.mu && !musterBy(S, u.o, u.mu)) delete u.mu; if (!u.hd) continue; if (!ally(S, u.o, S.d[u.hd].o) || !enemies(S, u.o).length) { delete u.hd; continue; } if (u.f || u.d === u.hd && !u.path.length || u.path[u.path.length - 1] === u.hd) continue; const p = route(S, u.o, u.d, u.hd, true); if (p) { u.path = p; u.p = 0; } }
  }
  // Насколько страшной область id считает чужую бригаду у границы: обманка шумит за двоих, пока ей верят. Разведка (R.intel) обманку раскрывает
  const fooled = (S, id, o, a) => !((S.r[id].intel || {})[o] > S.day || a.bl && a.bl[id] === 0);
  function loud(S, id, u) { const a = u.ar && arrowOf(S, u); return !a || !a.fn ? 1 : fooled(S, id, u.o, a) ? FEINT.loud : FEINT.quiet; }
  // Районы области id, куда её штаб в страхе стянет бригады: [район, сколько]. Только пока обманщики стоят у границы
  const baits = (S, id) => enemies(S, id).flatMap(o => arrows(S, o).filter(a => a.fn && a.st === 'go' && S.d[a.path[0]].o === id && fooled(S, id, o, a)).map(a => [a.path[0], S.u.filter(u => u.o === o && u.ar === a.id && M.nb[a.path[0]].includes(u.d)).length]).filter(q => q[1]).map(([t, n]) => [t, Math.min(4, n + 1)]));
  // Что разведка области id знает о чужих стрелах у её границ: [{ o — чьи, t — район, fn — обманка }]
  const spotFor = (S, id) => Object.keys(S.go || {}).filter(o => o !== id && S.r[id] && (S.r[id].intel || {})[o] > S.day && war(S, id, o)).flatMap(o => arrows(S, o).filter(a => a.st === 'go' && ally(S, id, S.d[a.path[a.i]].o)).map(a => ({ o, t: a.path[a.i], fn: a.fn ? 1 : 0 })));
  const foesNear = (S, id, t) => S.u.filter(u => war(S, id, u.o) && (u.d === t || M.nb[t].includes(u.d))).length; // сколько вражеских бригад в районе t и рядом
  function goFree(S, id, a) { for (const u of S.u) if (u.o === id && u.ar === a.id) { delete u.ar; } S.go[id] = arrows(S, id).filter(x => x !== a); }
  function leave(S, u) { const a = u.ar && arrowOf(S, u); if (a) a.n = Math.max(1, a.n - 1); delete u.ar; } // ушла по приказу: стрела не считает её потерей
  function join(S, id, u, k) { if (u.ar !== k) leave(S, u); u.ar = k; delete u.gd; delete u.mu; delete u.hd; if (!u.f) { u.path = []; u.p = 0; } } // бригада переходит в стрелу; прежняя не считает её потерей
  function feign(S, id, a, fd) { a.fn = 1; a.fd = fd || a.fd || FEINT.days[1]; a.bl = {}; for (const e of enemies(S, id)) if (!isHum(S, e)) a.bl[e] = +(rnd(S) < FEINT.trust[S.diff]); }
  // закрепиться: одна-две бригады остаются охраной взятого района, остальные свободны и стоят там же
  function settle(S, id, a) {
    const us = S.u.filter(u => u.o === id && u.ar === a.id), t = a.path[Math.min(a.i, a.path.length - 1)], in1 = us.filter(u => u.d === t), l = us.length < 2 ? us : keepers(in1.length > 1 ? in1 : us, KEEP2); goFree(S, id, a); for (const u of l) u.hd = t; return [t, l.length, us.length - l.length];
  }
  function goCmd(S, id, c) {
    const L = arrows(S, id), tacNo = (us, p) => { const e = c.tac ? tacWhy(S, id, us, p, c.tac) : ''; return e && `Эта тактика сейчас не подойдёт. ${e}`; };
    if (c.k === 'op' || c.k === 'new') { // операция — одна или несколько стрел сразу; проверяем все, потом начинаем
      const Q = c.k === 'op' ? c.arr : [c], seen = new Set(), P = []; if (L.filter(x => x.st !== 'done').length + Q.length > GO.max) return no(`Больше ${GO.max} стрел сразу нельзя`);
      for (const q of Q) { const us = S.u.filter(u => u.o === id && q.ids.includes(u.id) && !seen.has(u.id)); if (!us.length) return no('Выбери бригады'); for (const u of us) seen.add(u.id); const e = goWhy(S, id, q.path) || !q.fn && q.tac && (e => e && `Эта тактика сейчас не подойдёт. ${e}`)(tacWhy(S, id, us, q.path, q.tac, Q.filter(x => x !== q && !x.fn).map(x => x.path[x.path.length - 1]))); if (e) return no(e); P.push({ q, us }); }
      const op = S.oid, N = P.map(({ q, us }) => { const t = goTrim(S, id, q.path), a = { id: S.oid++, ...t, i: 0, tac: q.fn ? '' : q.tac || '', rule: q.rule || 'go', back: q.back === undefined ? 30 : q.back, st: 'go', ph: 'gather', t0: S.day, n: us.length, fail: 0, op, dl: q.dl || 0, keep: q.keep || 0 }; if (q.fn) { a.path = a.path.slice(0, 1); feign(S, id, a, q.fd); } return { a, us }; });
      S.go = S.go || {}; for (const { a, us } of N) {
        const goal = a.path[a.path.length - 1]; if (!a.fn) for (const x of L) if (!x.fn && x.st === 'go' && x.path[x.i] === goal && x.path[x.path.length - 1] === goal && !S.d[goal].bt) { x.ph = 'gather'; x.t0 = S.day; for (const u of S.u) if (u.o === id && u.ar === x.id && u.path[0] === goal) { u.path = []; u.p = 0; } } // подождут новую и ударят вместе
        for (const u of us) { join(S, id, u, a.id); }
      }
      S.go[id] = [...L.filter(x => S.u.some(u => u.o === id && u.ar === x.id)), ...N.map(x => x.a)]; tidyMu(S, id); const g = N[0].a; return Object.assign(yes(N.length > 1 ? `Операция началась: стрел ${N.length}` : g.fn ? `Обманка началась: ${D0[g.path[0]].n}` : `Наступление началось: ${D0[g.path[g.path.length - 1]].n}`), { id: g.id });
    }
    const a = L.find(a => a.id === c.id); if (!a) return no('Этого наступления уже нет'); const us = S.u.filter(u => u.o === id && u.ar === a.id), halt = () => { for (const u of us) { u.path = []; u.p = 0; } };
    if (c.k === 'add') { const l = S.u.filter(u => u.o === id && c.ids.includes(u.id) && u.ar !== a.id); if (!l.length) return no('Выбери бригады'); for (const u of l) join(S, id, u, a.id); tidyMu(S, id); a.n = us.length + l.length; S.go[id] = L.filter(x => x === a || S.u.some(u => u.o === id && u.ar === x.id)); if (a.st === 'pause' && a.fail) Object.assign(a, { st: 'go', ph: 'gather', t0: S.day, fail: 0, m: '' }); /* застряла — свежие силы пробуют снова */ return yes(`Подкрепление отправлено: ${l.length}`); }
    if (c.k === 'drop') { halt(); goFree(S, id, a); return yes('Наступление отменено'); }
    if (c.k === 'hold') { if (a.st !== 'done' && a.st !== 'wait') return no('Сначала нужно взять район'); const [t, k, f] = settle(S, id, a); return yes(`${D0[t].n}: в охране ${k} бр.${f ? `, свободны ${f}` : ''}`); }
    if (c.k === 'pause') { halt(); a.st = 'pause'; a.m = ''; return yes('Наступление на паузе'); }
    if (c.k === 'run') { a.st = 'go'; a.ph = 'gather'; a.t0 = S.day; a.fail = 0; a.go1 = 1; delete a.ns; delete a.rs; a.m = ''; a.n = us.length; march(S, id, a); return yes('Наступление продолжается'); }
    if (c.k === 'back') { halt(); a.st = 'back'; a.m = ''; march(S, id, a); return yes('Отходим'); }
    if (c.path) { const e = goWhy(S, id, c.path); if (e) return no(e); const t = goTrim(S, id, c.path); halt(); if (c.fn === undefined ? a.fn : c.fn) t.path = t.path.slice(0, 1); Object.assign(a, t, { i: 0, ph: 'gather', t0: S.day }); delete a.ns; }
    if (c.fn !== undefined && c.fn !== (a.fn || 0)) { if (c.fn) { a.path = a.path.slice(a.i, a.i + 1); a.i = 0; feign(S, id, a, c.fd); } else for (const k of ['fn', 'fd', 'bl', 'ns', 'e0']) delete a[k]; halt(); a.ph = 'gather'; a.t0 = S.day; } if (c.keep !== undefined) a.keep = c.keep; if (c.fd && a.fn) a.fd = c.fd; if (c.dl !== undefined && a.d0 === undefined) a.dl = c.dl;
    if (c.tac !== undefined && c.tac !== a.tac) { if ((a.tcd || 0) > S.day) return no(`Войска ещё перестраиваются: ${a.tcd - S.day} дн.`); const e = tacNo(us, a.path.slice(a.i)); if (e) return no(e); a.tac = c.tac; a.tcd = S.day + TACCD; }
    if (c.rule) { a.rule = c.rule; if (a.st === 'wait' && c.rule !== 'wait') a.st = 'go'; } if (c.back !== undefined) a.back = c.back; return yes('');
  }
  function marches(S) { for (const id in S.go || {}) { if (!S.r[id] || !S.r[id].alive || S.r[id].out) { delete S.go[id]; for (const u of S.u) if (u.o === id) delete u.ar; continue; } for (const a of S.go[id].slice()) march(S, id, a); } }
  // один день одной стрелы: собрать бригады, ударить вместе, занять, отдохнуть или подождать игрока, отойти при больших потерях
  function march(S, id, a) {
    let us = S.u.filter(u => u.o === id && u.ar === a.id); const T = D0[a.path[a.path.length - 1]].n, hum = isHum(S, id), tell = (m, k) => { a.m = m; if (hum) log(S, `Наступление на ${T}: ${m}`, k || 'w', [id]); }, send = (u, d) => { if (u.f || u.d === d || u.path[u.path.length - 1] === d) return; const p = route(S, id, u.d, d, true) || route(S, id, u.d, d); if (p) { u.path = p; u.p = 0; } }, halt = () => { for (const u of us) { u.path = []; u.p = 0; } };
    if (!us.length) { goFree(S, id, a); if (hum) log(S, `Наступление на ${T} сорвалось: бригад не осталось`, 'w', [id]); return; }
    if (a.st === 'back') { const back = [...a.path.slice(0, Math.max(0, a.i - 1)).reverse(), a.base, S.r[id].cap].find(d => d && ally(S, id, S.d[d].o)); if (!back || us.every(u => u.d === back)) { if (a.fn) { goFree(S, id, a); if (hum) log(S, `Обманка у района ${T} закончена: бригад свободно ${us.length}`, 'v', [id]); return; } a.st = 'pause'; a.m = a.m || 'отошли и ждём приказа'; return; } for (const u of us) send(u, back); return; }
    if (a.st === 'done') { // цель взята: бригады держат район и ждут решения игрока
      const t = a.path[a.path.length - 1]; if (!ally(S, id, S.d[t].o)) { goFree(S, id, a); if (hum) log(S, `Не удержали: ${T}`, 'w', [id]); return; } if (!enemies(S, id).length) return goFree(S, id, a);
      if (S.day - a.dn >= GO.ask) { const [, k] = settle(S, id, a); if (hum) log(S, `Закрепились: ${T}, в охране ${k} бр.`, 'i', [id]); return; } for (const u of us) send(u, t); return;
    }
    if (a.st !== 'go') return;
    while (a.i < a.path.length && ally(S, id, S.d[a.path[a.i]].o) && !foeAt(S, id, a.path[a.i])) { // район уже наш: подтянуться и решить, что дальше
      const t = a.path[a.i], last = a.i === a.path.length - 1; for (const u of us) send(u, t); if (!us.some(u => u.d === t)) return;
      if (a.hot === t && a.keep && a.kd !== t) { a.kd = t; const l = keepers(us, a.keep); for (const u of l) { delete u.ar; u.hd = t; } us = us.filter(u => !l.includes(u)); a.n = Math.max(1, a.n - l.length); }
      if (last) { if (hum && S.r[id].gen === 'man') { a.st = 'done'; a.dn = S.day; a.m = ''; } else goFree(S, id, a); if (hum) log(S, `Цель взята: ${T}`, 'v', [id]); return; }
      if (a.hot === t && !a.go1) { // только что взяли с боем
        if (a.rule === 'wait') { a.st = 'wait'; tell(`взят ${D0[t].n}, ждём приказа`, 'v'); return; }
        if (a.rule === 'rest') { a.rs = a.rs || S.day; const m = k => us.reduce((s, u) => s + u[k], 0) / us.length; if ((m('s') < GO.rest || m('org') < GO.rest) && S.day - a.rs < GO.restMax) { a.m = `отдыхаем до ${GO.rest}%`; return; } }
      }
      delete a.rs; delete a.hot; delete a.go1; a.i++; a.ph = 'gather'; a.t0 = S.day; a.fail = 0; a.m = '';
    }
    const t = a.path[a.i], o = S.d[t].o; if (!war(S, id, o) && !foeAt(S, id, t)) { halt(); goFree(S, id, a); if (hum) log(S, `Наступление на ${T} окончено: войны с хозяином района ${D0[t].n} нет`, 'p', [id]); return; }
    if (wayShut(S, id, t)) { halt(); a.st = 'pause'; tell(wayShutT(S, id)); return; }
    const near = u => M.nb[t].includes(u.d) && ally(S, id, S.d[u.d].o), prev = a.i ? a.path[a.i - 1] : a.base, stage = prev && ally(S, id, S.d[prev].o) ? prev : M.nb[t].filter(d => ally(S, id, S.d[d].o))[0]; if (!stage) { halt(); a.st = 'pause'; tell('подход отрезан, выбери другой путь'); return; }
    if (a.hot !== t) { a.hot = t; delete a.go1; }
    const mean = us.reduce((s, u) => s + Math.max(0, u.s), 0) / Math.max(1, a.n); if (a.ph !== 'noise' && a.back && mean < a.back + 10) { halt(); a.st = 'back'; tell(`большие потери, осталось ${Math.round(mean)}% состава. Отходим`); march(S, id, a); return; }
    for (const u of us) if (!near(u) && u.path[0] !== t) send(u, stage);
    const at = us.filter(near), fresh = at.filter(u => !u.r && u.org >= (a.fail ? 70 : 50) && u.s > (a.back || 8));
    if (!a.al && at.length * 2 >= us.length) { a.al = 1; if (isHum(S, o)) log(S, `${nm(S, id)} собирает бригады у района ${D0[t].n}: ${at.length}`, 'w', [o]); } // хозяин района видит войска, но не знает, обманка ли это
    if (a.ph === 'noise') { // обманка шумит: раз в пять дней короткая вылазка половиной бригад, потом отход
      const k = S.day - a.ns; if (k >= a.fd || mean < FEINT.low) { halt(); a.st = 'back'; if (hum) log(S, `Обманка у района ${T}: ${k >= a.fd ? 'время вышло' : 'бригады устали'}, отходим`, 'i', [id]); return march(S, id, a); }
      a.m = `шумим у границы, ещё ${a.fd - k} дн.`; for (const u of us) if (u.path[0] === t) { u.path = []; u.p = 0; } if (k % FEINT.jab === 1) for (const u of fresh.filter(u => u.org >= 60).slice(0, Math.ceil(us.length / 2))) { u.path = [t]; u.p = 0; } return;
    }
    if (a.ph === 'gather') {
      const all = fresh.length === us.length, late = S.day - a.t0 >= GO.wait && fresh.length * 2 >= us.length || S.day - a.t0 >= GO.wait * 3 && fresh.length; a.m = 'собираемся'; if (!all && !late) return;
      if (a.i === 0 && a.op !== undefined) { // вся операция ждёт общего сбора, потом каждая стрела отсчитывает свои дни
        if (a.d0 === undefined) { a.up = a.up || S.day; const mates = arrows(S, id).filter(x => x !== a && x.op === a.op && x.st === 'go' && x.i === 0 && x.d0 === undefined); if (S.day - a.up < GO.sync && mates.some(x => !x.up)) { a.m = 'готовы, ждём остальные стрелы'; return; } for (const x of [a, ...mates]) { x.d0 = S.day + (mates.length ? 1 : 0); /* с завтрашнего дня, чтобы ударить в один день */ x.t0 = x.d0 + (x.dl || 0); } }
        const w = a.d0 + (a.dl || 0) - S.day; if (w > 0) { a.m = `готовы, ${a.fn ? 'начнём' : 'удар'} через ${w} дн.`; return; }
      }
      if (a.fn) { a.ph = 'noise'; a.ns = S.day; a.e0 = foesNear(S, id, t); a.m = 'шумим у границы'; return; }
      // вместе с другими стрелами на ту же цель: ждём, пока подойдут и они
      const pals = arrows(S, id).filter(x => x !== a && !x.fn && !(x.op !== undefined && x.op === a.op && x.dl !== a.dl) && x.st === 'go' && x.path[x.path.length - 1] === t && x.path.indexOf(t) >= x.i && !(x.ph === 'hit' && x.path[x.i] === t)); a.rd = 1; if (S.day - a.t0 < GO.sync + GO.wait && pals.some(x => !(x.path[x.i] === t && x.rd))) { a.m = 'ждём вторую стрелу, ударим вместе'; return; }
      a.ph = 'hit'; delete a.rd; for (const x of pals) if (x.path[x.i] === t && x.rd) { x.ph = 'hit'; delete x.rd; }
    }
    a.m = 'бой'; for (const u of fresh) if (u.path[0] !== t) { u.path = [t]; u.p = 0; }
    if (!us.some(u => u.path[0] === t)) { a.fail++; a.ph = 'gather'; a.t0 = S.day; if (a.fail >= GO.fail) { a.st = 'pause'; tell(`${D0[t].n} не взять: ${GO.fail} атаки отбиты`); } }
  }
  // ---------- охрана районов ----------
  // R.gl: none, cap — только центр, 25/50/75/100 — ещё столько процентов остальных районов, хотя бы по бригаде. R.must — районы «держать обязательно».
  const GLS = ['none', 'cap', 25, 50, 75, 100];
  function guardPlan(S, id, gl = S.r[id].gl) { // посты по важности, кто где стоит и скольких не хватает
    const R = S.r[id], ds = own(S, id).filter(d => d !== R.cap), must = (R.must || []).filter(d => ds.includes(d)), risk = d => Math.max(0, ...M.nb[d].map(n => S.d[n].o).filter(o => !ally(S, id, o)).map(o => war(S, id, o) ? 1000 : bound(S, id, o) ? 120 : 300 - rel(S, id, o))) + value(d);
    const n = typeof gl === 'number' ? Math.ceil(ds.length * gl / 100) : 0, rest = ds.filter(d => !must.includes(d)).sort((a, b) => risk(b) - risk(a)), L = !gl || gl === 'none' ? [] : [...(S.d[R.cap].o === id ? [R.cap] : []), ...must, ...rest.slice(0, Math.max(0, n - must.length))]; const posts = L.map(d => ({ d })); if (n && L.length > 3 && S.d[R.cap].o === id) posts.push({ d: R.cap, res: 1 }); // подвижный резерв в центре
    const pool = S.u.filter(u => u.o === id && !u.ar && !u.mu), far = (u, d) => Math.hypot(M.c[u.d][0] - M.c[d][0], M.c[u.d][1] - M.c[d][1]), used = new Set();
    for (const p of posts) { const u = pool.find(u => !used.has(u.id) && (u.gd === (p.res ? 'res' : p.d) || !p.res && u.hd === p.d)); if (u) { p.u = u; used.add(u.id); } }
    for (const p of posts) if (!p.u) { const c = pool.filter(u => !used.has(u.id) && !u.f && !u.hd && !(u.gd && u.gd !== 1)).sort((a, b) => far(a, p.d) + (a.g ? 250 : 0) + (p.res ? 0 : 'armair'.includes(a.t) ? 120 : 0) - far(b, p.d) - (b.g ? 250 : 0) - (p.res ? 0 : 'armair'.includes(b.t) ? 120 : 0))[0]; if (c) { p.u = c; used.add(c.id); } }
    const have = posts.filter(p => p.u).length, mine = S.u.filter(u => u.o === id), all = mine.length, go = mine.filter(u => u.ar || u.mu).length; return { posts, need: posts.length, have, short: posts.length - have, go, free: mine.filter(u => !busy(u) && !used.has(u.id)).length, all };
  }
  function guards(S, only) {
    if (!only && S.day % 2) return;
    for (const id of only ? [only] : S.hum) {
      const R = S.r[id]; if (!R || !R.alive || R.out || R.gl === undefined) continue; const G = guardPlan(S, id), on = new Set(G.posts.filter(p => p.u).map(p => p.u.id)); for (const u of S.u) if (u.o === id && u.gd && !on.has(u.id)) delete u.gd;
      for (const p of G.posts) { const u = p.u; if (!u) continue; u.gd = p.res ? 'res' : p.d; let to = p.d; if (p.res) { const hot = G.posts.filter(q => !q.res && S.d[q.d].bt && q.d !== p.d).map(q => q.d); if (hot.length) to = hot.includes(u.d) ? u.d : hot[0]; } if (u.f || u.d === to && !u.path.length || u.path[u.path.length - 1] === to) continue; const r = route(S, id, u.d, to, true); if (r) { u.path = r; u.p = 0; } }
    }
  }
  // Бой простыми словами: что помогает, что мешает и что сделать. Для стороны me (нападает она или защищается)
  function explain(S, t, me) {
    const I = battleInfo(S, t); if (!I) return null; const att = I.A.some(u => ally(S, me, u.o)), k = att ? I.k : 1 / Math.max(.05, I.k), good = [], bad = [], mine = att ? I.A : I.D, foe = att ? I.D : I.A, ab = I.ab, de = I.de, avg = (l, q) => l.length ? l.reduce((s, u) => s + u[q], 0) / l.length : 100, say = (ok, x) => (ok ? good : bad).push(x);
    if (mine.length !== foe.length) say(mine.length > foe.length, `${mine.length > foe.length ? 'Нас больше' : 'Нас меньше'}: ${mine.length} против ${foe.length}`);
    if (ab.dirs > 1) say(att, `Удар с ${ab.dirs} сторон`); if (ab.reserve.length > 1) say(att, `${ab.reserve.length} бриг. атакующих ждут в резерве: району тесно`);
    if ('cmr'.includes(I.ter)) say(!att, { c: 'Город легче оборонять', m: 'Горы легче оборонять', r: 'Река мешает атаке' }[I.ter]); if (I.base) say(!att, 'Военная база усиливает оборону'); if (de.dig > .12) say(!att, `Защитники окопались: +${Math.round(de.dig * 100)}%`); if (ab.art) say(att, 'Артиллерия подавляет окопы'); if (ab.airN) say(att, 'Дроны бьют сверху');
    if (I.cutA) say(!att, 'Атакующие отрезаны от снабжения'); if (I.cutD) say(att, 'Защитники отрезаны от снабжения'); if (I.fuelA) say(!att, 'У атакующих кончилось топливо'); if (avg(mine, 'org') < 40) say(0, 'Наши бригады устали'); if (foe.length && avg(foe, 'org') < 40) say(1, 'Враг выдыхается'); if (avg(mine, 's') < 50) say(0, 'У наших большие потери');
    const n = unitsOf(S, me).filter(u => !u.f && !u.path.length && !u.gd && !busy(u) && M.nb[t].includes(u.d)).length;
    const tip = k >= 1.5 ? 'Всё идёт хорошо, менять ничего не надо.' : I.fuelA && att ? 'Купи топливо на рынке: без него танки и артиллерия слабеют.' : (att ? I.cutA : I.cutD) ? 'Верни связь с центром: займи район, который отрезал бригады.' : k >= 1 ? (n ? `Рядом свободны ${n} бриг.: добавь их, и бой закончится быстрее.` : 'Силы почти равны. Помогут удар с другой стороны или свежие бригады.') : att ? (ab.dirs < 2 ? 'Лучше отойти и отдохнуть или ударить ещё с одной стороны.' : ab.art ? 'Отведи войска, дождись отдыха и бей снова.' : 'Не хватает артиллерии: она снимает окопы и защиту города.') : n ? `Подведи ${n} бриг. из соседних районов, иначе район потеряем.` : mine.length ? 'Отведи бригады, если район не важен: живые войска нужнее.' : 'Район держит один гарнизон: пришли сюда хотя бы бригаду.';
    return { att, k, word: k >= 1.5 ? 'Побеждаем' : k >= 1.08 ? 'Немного сильнее' : k >= .92 ? 'Силы равны' : k >= .65 ? 'Уступаем' : 'Проигрываем', tone: k >= 1.08 ? 'up' : k >= .92 ? 'mid' : 'dn', good, bad, tip, info: I };
  }
  const value = d => { const q = D0[d]; return q.pop / 60 + q.oil * 3 + q.metal * 2 + q.coal * 2 + q.uran * 2 + 2; };
  const regVal = (S, r) => { let v = 0; for (const d in S.d) if (S.d[d].o === r) v += value(d); return v; };
  // ---------- делёж захваченного между союзниками ----------
  // S.con[враг][область] — вклад в войну против врага: взятые районы и выбитые/потерянные бригады.
  // S.wo[пара] — кто эту войну начал и на кого напал, даже если потом вступились союзники.
  function con(S, foe, r, pts) { if (!war(S, r, foe)) return; const c = S.con || (S.con = {}), t = c[foe] || (c[foe] = {}); t[r] = (t[r] || 0) + pts; }
  function forget(S, a, b) { const c = S.con; if (!c) return; if (c[a]) delete c[a][b]; if (c[b]) delete c[b][a]; }
  // кто из союза области w воевал против x; первым идёт тот, кто начал войну (или на кого напали)
  function team(S, x, w) {
    const c = (S.con || {})[x] || {}, list = alive(S).filter(r => r !== x && ally(S, r, w) && (r === w || c[r] > 0));
    let lead = w;
    for (const r of [w, ...list]) { const o = (S.wo || {})[key(r, x)]; if (!o) continue; const l = o[0] === x ? o[1] : o[0]; if (list.includes(l)) { lead = l; break; } }
    return [lead, ...list.filter(r => r !== lead).sort((a, b) => (c[b] || 0) - (c[a] || 0))];
  }
  function shares(S, x, T) { const c = (S.con || {})[x] || {}, sum = T.reduce((a, r) => a + (c[r] || 0), 0); return T.map(r => sum ? (c[r] || 0) / sum : 0); }
  // сколько районов из n достаётся каждому: по долям, остатки — тем, у кого они больше (при равенстве начавшему)
  function quotas(sh, n) {
    const q = sh.map(v => Math.floor(v * n)); let rest = n - q.reduce((a, b) => a + b, 0);
    for (const i of sh.map((v, i) => i).sort((a, b) => (sh[b] * n - q[b]) - (sh[a] * n - q[a]) || a - b)) { if (rest <= 0) break; q[i]++; rest--; }
    return q;
  }
  // vassal: побеждённый остаётся вассалом — его долю получает он сам, союзники берут свою
  function openSplit(S, x, T, pool, vas) {
    // план войны: «поровну» или «по плану»; кто почти не воевал (вклад меньше четверти от среднего), теряет долю по плану
    const P = planFor(S, T, x), c0 = (S.con || {})[x] || {}, mean = T.reduce((q, r) => q + (c0[r] || 0), 0) / T.length, fought = r => (P && r === P.a) || (c0[r] || 0) >= mean * .25;
    if (P && P.split === 'plan' && T.length > 1) { const pre = {}; for (const d of pool) { const w = P.give[d]; if (w && T.includes(w) && fought(w)) (pre[w] = pre[w] || []).push(d); } for (const w in pre) { for (const d of pre[w]) handOver(S, d, w); pool = pool.filter(d => !pre[w].includes(d)); } if (Object.keys(pre).length) log(S, `Земли по плану войны: ${Object.entries(pre).map(([r, l]) => `${nm(S, r)} +${l.length}`).join(', ')}`, 'v', [x, ...T]); }
    let sh = shares(S, x, T); if (P && P.split === 'equal') { const k = T.filter(fought).length || 1; sh = T.map(r => fought(r) ? 1 / k : 0); }
    if (!pool.length || T.length < 2 || !sh.some(v => v > 0)) return;
    const q = quotas(sh, pool.length), n = {}, pct = {}; T.forEach((r, i) => { n[r] = q[i]; pct[r] = Math.round(sh[i] * 100); });
    const s = { id: S.oid++, x, pool, team: T.slice(), order: vas ? T.slice(1) : T.slice(0, -1), rest: vas ? x : T[T.length - 1], n, pct, got: {}, turn: 0, e: S.day + 30 };
    (S.split || (S.split = [])).push(s);
    log(S, `Делёж земель (${nm(S, x)}): ${T.map(r => `${nm(S, r)} ${n[r]}`).join(', ')}. Первым выбирает: ${nm(S, T[0])}`, 'v', [x, ...T]);
    advance(S, s);
  }
  // районы, которые всё ещё у участников: занятые третьей стороной из дележа выпадают
  const splitPool = (S, s) => s.pool.filter(d => s.team.includes(S.d[d].o) || S.d[d].o === s.rest);
  function handOver(S, d, who) {
    const q = S.d[d], old = q.o; delete q.pre; if (old === who) return;
    calm(S, d); q.o = who; q.loy = q.c === who ? 70 : Math.min(q.loy, 15); S.r[old].q = S.r[old].q.filter(p => p.d !== d); S.dirty = 1;
  }
  function take(S, s, who, ds) { for (const d of ds) { handOver(S, d, who); (s.got[who] || (s.got[who] = [])).push(d); } s.pool = s.pool.filter(d => !ds.includes(d)); }
  const splitSize = (S, s) => Math.min(s.n[s.order[s.turn]] || 0, splitPool(S, s).length);
  // ИИ берёт самое ценное, при прочих равных — рядом со своими землями
  function autoPick(S, s) {
    const who = s.order[s.turn], k = splitSize(S, s);
    for (let i = 0; i < k; i++) {
      const pool = splitPool(S, s), sc = d => value(d) + (M.nb[d].some(n => S.d[n].o === who && !pool.includes(n)) ? 8 : 0);
      take(S, s, who, [pool.sort((a, b) => sc(b) - sc(a))[0]]);
    }
  }
  // двигает очередь, пока не понадобится выбор живого игрока
  function advance(S, s) {
    while (s.turn < s.order.length) {
      const who = s.order[s.turn], k = splitSize(S, s);
      if (k && S.r[who].alive) { if (isHum(S, who) && k < splitPool(S, s).length) return; autoPick(S, s); }
      s.turn++; s.e = S.day + 30;
    }
    if (S.r[s.rest].alive) take(S, s, s.rest, splitPool(S, s));
    S.split = S.split.filter(o => o !== s);
    log(S, `Земли поделены: ${Object.entries(s.got).map(([r, ds]) => `${nm(S, r)} +${ds.length}`).join(', ')}`, 'v', [s.x, ...s.team]);
  }
  function pickSplit(S, id, c) {
    const s = (S.split || []).find(s => s.id === c.id); if (!s || s.order[s.turn] !== id) return no('');
    if (c.auto) autoPick(S, s);
    else {
      const pool = splitPool(S, s), k = splitSize(S, s), ds = [...new Set(c.d)];
      if (ds.length !== k || !ds.every(d => pool.includes(d))) return no(`Выбери районов: ${k}`);
      take(S, s, id, ds);
    }
    s.turn++; s.e = S.day + 30; advance(S, s); return yes('Районы выбраны');
  }

  function capture(S, d, who) {
    const x = S.d[d], old = x.o; if (old === who) return;
    con(S, old, who, value(d));
    if (!x.pre) x.pre = old; // кому район принадлежал до войны
    // освобождаем район союзника, а не забираем его себе
    let to = who; if (x.pre !== old && x.pre !== who && S.r[x.pre].alive && ally(S, who, x.pre)) to = x.pre;
    calm(S, d); x.o = to; if (x.pre === to) { delete x.pre; x.loy = Math.max(x.loy, 60); } else x.loy = x.c === to ? 70 : S.r[to].way ? WAY.loy : 12;
    if (S.r[x.c] && S.r[x.c].by0 === to && S.r[x.c].rose !== undefined) x.back = S.day + 730;
    if (S.r[to].gen === 'man' || true) S.r[old].q = S.r[old].q.filter(p => p.d !== d);
    S.r[who].threat += 1.2; S.r[who].kills++; S.r[old].exh += .8 + (d === S.r[old].cap ? 6 : 0);
    if (isHum(S, who) || isHum(S, old)) log(S, isHum(S, old) ? `Потерян район ${D0[d].n}` : `Взят район ${D0[d].n}`, isHum(S, old) ? 'w' : 'v', [who, old]);
    S.dirty = 1; S.cutDirty = 1; if (S.r[to].way && d === S.r[to].way.cap) return wayWin(S, to); fall(S, old, who);
  }
  function fall(S, x, who) {
    const R = S.r[x]; if (!R.alive || R.out || R.siege || !enemies(S, x).length) return; /* без войны не капитулируют: переманенный агентами район — не повод; область с районом-соперником внутри падает только вместе с центром */ const left = own(S, x); let v = 0; for (const d of left) v += value(d);
    const capLost = S.d[R.cap].o !== x; if (left.length && !(isHum(S, x) ? capLost && v < R.v0 * .22 : v < R.v0 * .38 || (capLost && v < R.v0 * .62))) return;
    // капитуляция: победитель — тот, кто занял больше
    const sc = {}; for (const d in S.d) if (S.d[d].pre === x) sc[S.d[d].o] = (sc[S.d[d].o] || 0) + value(d);
    let w = Object.keys(sc).filter(k => S.r[k].alive && k !== x).sort((a, b) => sc[b] - sc[a])[0] || who;
    w = team(S, x, w)[0]; // судьбу побеждённых решает начавший войну
    if (isHum(S, w) && !isHum(S, x)) { S.of.push({ id: S.oid++, t: 'fall', a: x, b: w, e: S.day + FALLDAYS }); log(S, `${R.s} облысы капитулировала`, 'v', [x, w]); endWars(S, x); R.out = w; return; }
    // ИИ, идущий к «Великому хану», не присоединяет побеждённых, а берёт в данники: пока есть место в союзе — вассалом (через него можно идти дальше), потом договором
    if (conq(S) && !isHum(S, w) && S.r[w].quest === 'khan' && !S.r[w].lord && !R.way && !inWay(S, w)) return blocWhy(S, w, x) ? submit(S, x, w, { m: 20, f: 10, u: 5 }) : vassal(S, x, w);
    const P = planOf(S, w, x); if (P && P.a === w && P.goal === 'vassal' && !blocWhy(S, w, x)) return vassal(S, x, w); // цель войны — вассал
    annex(S, x, w);
  }
  const FALLDAYS = 60; // столько ждём ответа на капитуляцию, потом область присоединяется
  function endWars(S, x) { for (const b in S.r) if (war(S, x, b)) { delete S.war[key(x, b)]; } unstick(S); }
  // после мира: путь обрезается на первом закрытом районе, а бригада, оставшаяся на чужой мирной земле, уходит домой
  function unstick(S) {
    for (const u of S.u) { const i = u.path.findIndex(d => !passable(S, u.o, d)); if (i >= 0) { u.path = u.path.slice(0, i); if (!i) u.p = 0; } if (!passable(S, u.o, u.d)) { u.path = []; u.p = 0; home(S, u); } }
    S.cutDirty = 1;
  }
  // Бригады побеждённых не исчезают: лучшие, на сколько хватает предела, служат новому хозяину. Сначала они ненадёжны: слабее и могут разойтись.
  const NEWLOY = 25;
  function takeArmy(S, x, w) {
    const l = unitsOf(S, x).filter(u => u.s > 15).sort((a, b) => b.s * (1 + b.xp) - a.s * (1 + a.xp)), at = muster(S, w), R = S.r[w], room = Math.max(0, cap(S, w) + Math.ceil(own(S, x).length / 4) - unitsOf(S, w).length - R.rq.length), k = at ? l.slice(0, room) : [];
    for (const u of l) if (!k.includes(u)) R.mp += DATA.units[u.t].mp * u.s / 200;
    for (const u of k) { u.o = w; u.path = []; u.p = 0; u.r = 0; u.f = 0; u.org = 20; u.s = Math.min(u.s, 60); u.xp *= .5; u.nl = NEWLOY; u.was = x; for (const q of ['g', 'gd', 'ar', 'mu', 'hd', 'el', 'dig']) delete u[q]; if (!ally(S, w, S.d[u.d].o) && S.d[u.d].o !== x) u.d = at; }
    S.u = S.u.filter(u => u.o !== x); if (k.length) log(S, `${k.length} ${k.length === 1 ? 'бригада' : k.length < 5 ? 'бригады' : 'бригад'} побеждённых (${nm(S, x)}) теперь служит: ${nm(S, w)}. Год-полтора они ненадёжны`, 'v', [x, w]);
  }
  function desert(S) { // раз в месяц ненадёжная бригада может разойтись: чем хуже быт и меньше верность, тем скорее
    for (const u of S.u) if (u.nl !== undefined && u.nl < 70 && !u.f) { const R = S.r[u.o], p = (70 - u.nl) / 70 * (.02 + (R.happy < 45 ? .05 : 0) + (R.money < 0 ? .06 : 0) + (S.r[u.was] && S.r[u.was].alive && war(S, u.o, u.was) ? .1 : 0)); if (rnd(S) < p) { u.dead = 1; if (isHum(S, u.o)) log(S, `Бригада «${DATA.units[u.t].n}» из бывших противников разошлась по домам`, 'w', [u.o]); } }
    S.u = S.u.filter(u => !u.dead);
  }
  function annex(S, x, w) {
    const R = S.r[x], W = R.way; endWars(S, x); if (W) { delete R.way; delete S.r[W.h].siege; }
    R.land = W ? W.land : Object.keys(S.d).filter(d => S.d[d].c === x); R.pals = blocOf(S, x).filter(b => b !== x); for (const k of ['nextPick', 'carry', 'ban', 'went']) delete R[k]; // понадобится, если игрок вернётся акимом района
    if (!W) takeArmy(S, x, w); const T = team(S, x, w), pool = T.length > 1 ? Object.keys(S.d).filter(d => S.d[d].o === x || (S.d[d].pre === x && T.includes(S.d[d].o))) : [];
    for (const d in S.d) { const q = S.d[d]; if (q.o === x) { calm(S, d); q.o = w; q.loy = Math.min(q.loy, 15); delete q.pre; if (R.rose !== undefined && R.by0 === w) q.back = S.day + 730; } else if (q.pre === x) delete q.pre; }
    for (const c of S.co) if (c.sh[x]) { c.sh[w] = (c.sh[w] || 0) + c.sh[x]; delete c.sh[x]; }
    R.alive = false; R.by = w; R.out = null; R.diedAt = S.day; S.u = S.u.filter(u => u.o !== x); leaveBloc(S, x, 1); R.q = []; R.rq = []; R.ops = []; S.ev = S.ev.filter(e => e.r !== x); if (S.ask) S.ask = S.ask.filter(q => q.r !== x);
    S.r[w].threat += 14; S.r[w].infl = Math.min(300, S.r[w].infl + 30); S.r[w].money += Math.max(0, R.money * .5); S.r[w].debt = (S.r[w].debt || 0) + (R.debt || 0); R.debt = 0; // долг переходит к новому хозяину
    for (const k of ['trade', 'pact', 'truce']) for (const j in S[k]) if (j.split('|').includes(x)) delete S[k][j];
    for (const j in S.sanc) if (j.split('>').includes(x)) delete S.sanc[j];
    for (const r in S.r) if (S.r[r].lord === x) { S.r[r].lord = null; delete S.r[r].terms; } R.lord = null; delete R.terms;
    S.of = S.of.filter(o => o.a !== x || o.t === 'fall'); S.dirty = 1;
    log(S, `${R.s}${W ? '' : ' облысы'} ${W ? 'снова под властью области' : 'присоединена'}. Новый хозяин: ${nm(S, w)}`, 'v', [x, w]);
    if (isHum(S, x)) S.lost = { by: w, day: S.day };
    openSplit(S, x, T, pool); if (S.con) delete S.con[x];
  }
  function vassal(S, x, w) { // отпустить побеждённого союзником-вассалом
    const R = S.r[x], T = team(S, x, w), pool = T.length > 1 ? Object.keys(S.d).filter(d => d !== R.cap && S.d[d].pre === x && T.includes(S.d[d].o)) : [];
    for (const d in S.d) if (S.d[d].pre === x) { if (S.d[d].o === w || ally(S, w, S.d[d].o)) { S.d[d].o = x; S.d[d].loy = 55; } delete S.d[d].pre; }
    endWars(S, x); R.out = null; R.lord = w; delete R.terms; R.exh = 5; R.happy = Math.max(40, R.happy); R.since = S.day; beaten(S, x);
    leaveBloc(S, x, 1); if (!S.r[w].bloc) newBloc(S, w, `Союз: ${nm(S, w)}`); S.bloc[S.r[w].bloc].m.push(x); R.bloc = S.r[w].bloc; S.rel[key(x, w)] = 45; S.r[w].threat += 4; S.dirty = 1;
    log(S, `${R.s} облысы стала вассалом. Покровитель: ${nm(S, w)}`, 'v', [x, w]);
    openSplit(S, x, T, pool, true); if (S.con) delete S.con[x];
  }
  // армия подчинившихся остаётся у них, но потрёпанной; без единой бригады область не бывает
  function beaten(S, x) { const R = S.r[x], c = S.d[R.cap].o === x ? R.cap : own(S, x)[0]; for (const u of unitsOf(S, x)) { u.s = Math.min(u.s, 70); u.org = 30; u.path = []; u.p = 0; if (!passable(S, x, u.d)) u.d = c; } if (!unitsOf(S, x).length) addUnit(S, x, 'inf', c); }
  // ---------- подчинение по договору ----------
  // R.lord — покровитель, R.terms = { m, f, u } — проценты налогов, еды и топлива (без terms, как у старых вассалов, 20% налогов), R.since — с какого дня.
  // Подчинённая область играет дальше сама, но войн не объявляет. Свобода: выкуп через два года, восстание через год или воля покровителя.
  const TERMMAX = { m: 60, f: 60, u: 60 }, FREEDOM = { buy: 730, rise: 365, years: 3 }, OLDTERMS = { m: 20, f: 0, u: 0 };
  const terms = (S, x) => S.r[x].terms || OLDTERMS, subs = (S, w) => alive(S).filter(x => S.r[x].lord === w), weight = t => t.m + t.f * .35 + t.u * .35; // сколько это «в деньгах»
  function submit(S, x, w, t) {
    const R = S.r[x]; for (const y of subs(S, x)) release(S, y, 1); if (R.bloc) leaveBloc(S, x, 1);
    for (const d in S.d) if (S.d[d].pre === x && (S.d[d].o === w || ally(S, w, S.d[d].o) || S.r[S.d[d].o].lord === w)) { S.d[d].o = x; S.d[d].loy = Math.max(45, S.d[d].loy); delete S.d[d].pre; delete S.d[d].back; } else if (S.d[d].pre === w && S.d[d].o === x) { S.d[d].o = w; delete S.d[d].pre; }
    for (const b of enemies(S, x)) { delete S.war[key(x, b)]; S.truce[key(x, b)] = S.day + 540; forget(S, x, b); if (S.plans) delete S.plans[key(x, b)]; }
    unstick(S); R.lord = w; R.terms = { m: t.m, f: t.f, u: t.u }; R.since = S.day; R.out = null; R.exh = Math.min(R.exh, 6); beaten(S, x); S.of = S.of.filter(o => !([o.a, o.b].includes(x) && ['yield', 'demand', 'white', 'keep', 'pay', 'goal', 'fall'].includes(o.t)));
    S.rel[key(x, w)] = Math.max(-10, rel(S, x, w)); S.r[w].threat += 4; S.dirty = 1; log(S, `${R.s} подчиняется. Покровитель: ${nm(S, w)}. Дань: ${termT(t)}`, 'v', [x, w]);
  }
  const termT = t => [t.m && `${t.m}% налогов`, t.f && `${t.f}% еды`, t.u && `${t.u}% топлива`].filter(Boolean).join(', ') || 'без дани';
  function release(S, x, quiet) { const R = S.r[x], w = R.lord; if (!w) return; R.lord = null; delete R.terms; delete R.since; S.dirty = 1; if (!quiet) { S.truce[key(x, w)] = S.day + 540; log(S, `${R.s} снова свободна. Прежний покровитель: ${nm(S, w)}`, 'p', [x, w]); } }
  const ransom = (S, x) => Math.round(Math.max(30, ((S.r[x].f.in || {})['Налоги и бюджет'] || 1) * weight(terms(S, x)) / 100 * 365 * FREEDOM.years));
  const lordWhy = (S, x, k) => { const R = S.r[x], n = S.day - (R.since === undefined ? 0 : R.since), left = FREEDOM[k] - n; if (!R.lord) return 'Мы и так свободны'; if (left > 0) return `Можно через ${left} дн.`; if (k === 'buy' && R.money < ransom(S, x)) return `Нужно ${ransom(S, x)} млрд ₸`; if (k === 'rise' && R.bloc && S.r[R.lord].bloc === R.bloc && !unitsOf(S, x).length) return 'Нет ни одной бригады'; return ''; };
  function lordCmd(S, id, c) {
    const R = S.r[id];
    if (c.k === 'let') { if (S.r[c.b].lord !== id) return no(''); const b = c.b; if (S.r[b].bloc && S.r[b].bloc === R.bloc) leaveBloc(S, b, 1); release(S, b); addRel(S, id, b, 45); R.threat = Math.max(0, R.threat - 8); return yes(`${S.r[b].s}: отпущена с миром`); }
    const e = lordWhy(S, id, c.k), w = R.lord; if (e) return no(e);
    if (c.k === 'buy') { const k = ransom(S, id); R.money -= k; S.r[w].money += k; if (R.bloc && S.r[w].bloc === R.bloc) leaveBloc(S, id, 1); release(S, id); addRel(S, id, w, 10); return yes('Мы выкупили свободу'); }
    if (R.bloc && S.r[w].bloc === R.bloc) leaveBloc(S, id, 1); release(S, id, 1); delete S.truce[key(id, w)]; delete S.pact[key(id, w)]; startWar(S, id, w); S.dirty = 1; R.exh = Math.min(R.exh, 4); log(S, `Война! ${R.s} восстаёт против покровителя: ${nm(S, w)}`, 'w', [id, w]);
    // недруги покровителя помогают деньгами и добровольцами
    for (const x of alive(S)) if (x !== id && x !== w && !isHum(S, x) && !ally(S, x, w) && S.r[x].lord !== w && rel(S, x, w) < -15 && S.r[x].money > 120) { const m = Math.min(60, Math.round(S.r[x].money * .2)); S.r[x].money -= m; R.money += m; addRel(S, x, id, 10); const at = muster(S, id); if (at && strength(S, x) > strength(S, w) * .5) addUnit(S, id, 'inf', at); log(S, `${nm(S, x)} помогает восставшим: ${m} млрд ₸`, 'd', [x, id, w]); }
    return yes('Мы восстали. Теперь свободу надо удержать');
  }
  // Сколько дани область согласна отдавать, чтобы остаться целой, и сколько потребует победитель: от перевеса сил и хода войны
  function fairTerms(S, x, w) { const k = clamp(blocStr(S, w) / Math.max(8, blocStr(S, x)), .3, 6), ws = war(S, x, w) ? warScore(S, w, x) : 0, m = clamp(Math.round((10 + (k - 1) * 11 + ws * 60) / 5) * 5, 5, 50) + (liar(S, x) ? 10 : 0); return { m, f: Math.max(0, m - 10), u: Math.max(0, m - 15) }; }
  function termWhy(S, x, w, t, by) { // согласна ли область by на договор: x подчиняется w на условиях t
    const why = [], add = (n, v) => { v = Math.round(v); if (v) why.push([n, v]); }, q = weight(t), fair = weight(fairTerms(S, x, w)), k = blocStr(S, w) / Math.max(8, blocStr(S, x)), R = S.r[by], ai = R.ai || { aggr: .5 };
    if (by === x) { add('Силы сторон', clamp((k - 1.7) * 26, -70, 45)); add('Размер дани', (fair - q) * 1.1); add('Ход войны', war(S, x, w) ? warScore(S, w, x) * 70 : -12); add('Усталость от войны', R.exh * .8); add('Гордость', -8 - ai.aggr * 14); if (liar(S, w)) add('Нарушили слово', -14); add('Другие враги', enemies(S, x).length > 1 ? 10 : 0); if (R.quest && !isHum(S, by) && subs(S, x).length) add('Есть свои данники', -45); }
    else { add('Размер дани', (q - fair) * 1.6); add('Мир вместо потерь', 10 + R.exh * .8); add('Ход войны', -Math.max(0, warScore(S, w, x)) * 40); add('Хотят всё сразу', -ai.aggr * 16); if (liar(S, x)) add('Нарушили слово', -14); add('Другие враги', enemies(S, w).length > 1 ? 14 : 0); add('Силы сторон', clamp((1.3 - k) * 20, -14, 24)); }
    return { s: why.reduce((a, b) => a + b[1], 0), why };
  }
  const termsOf = c => ({ m: c.m, f: c.f, u: c.u });
  const yieldWhy = (S, x, w) => !war(S, x, w) ? 'Договор о подчинении заключают во время войны' : inWay(S, x) || inWay(S, w) ? 'В борьбе за область так не договариваются' : S.r[x].out || S.r[w].out ? 'Область уже капитулировала' : S.r[w].lord ? 'У них самих есть покровитель' : S.r[x].lord ? 'У них уже есть покровитель' : '';
  // k: yield — подчиняемся мы, demand — требуем подчинения от них
  function treaty(S, a, c) {
    const b = c.b, x = c.k === 'yield' ? a : b, w = c.k === 'yield' ? b : a, R = S.r[a], cd = 'tr' + b, e = yieldWhy(S, x, w); if (e) return no(e); if ((R.cd[cd] || 0) > S.day) return no(`Повторить можно через ${R.cd[cd] - S.day} дн.`);
    const t = termsOf(c); if (isHum(S, b)) { R.cd[cd] = S.day + 5; S.of = S.of.filter(o => !(['yield', 'demand'].includes(o.t) && [o.a, o.b].includes(a) && [o.a, o.b].includes(b))); offer(S, c.k, a, b, t); return yes('Условия отправлены'); }
    const q = termWhy(S, x, w, t, b); R.cd[cd] = S.day + 10; if (q.s < 0) { const v = q.why.slice().sort((p, z) => p[1] - z[1])[0]; return no(`${nm(S, b)}: отказ${v ? `. Главное: ${v[0].toLowerCase()}` : ''}`); }
    submit(S, x, w, t); return yes(c.k === 'yield' ? 'Нас приняли под покровительство' : `${nm(S, b)}: подчиняются`);
  }
  // Война только началась: заведомо слабая сторона сама предлагает договор, заведомо сильная требует его от человека
  function sue(S, a, b) {
    if (yieldWhy(S, b, a)) return; const k = blocStr(S, a) / Math.max(8, blocStr(S, b)), hb = isHum(S, b), ha = isHum(S, a), t = fairTerms(S, b, a);
    if (hb) { if (!ha && k > 1.25) offer(S, 'demand', a, b, t); return; }
    if (k < 1.6 || termWhy(S, b, a, t, b).s < 0) return;
    if (ha) return offer(S, 'yield', b, a, t); if (termWhy(S, b, a, t, a).s >= 0 && rnd(S) < .5) submit(S, b, a, t);
  }
  function answerTerms(S, id, o, c) {
    const x = o.t === 'yield' ? o.a : id, w = o.t === 'yield' ? id : o.a, close = () => S.of = S.of.filter(q => q !== o), e = yieldWhy(S, x, w); if (e) { close(); return no(e); }
    if (c.m !== undefined) { // свои условия: ИИ отвечает сразу, живой игрок получает встречное предложение
      const t = termsOf(c), k = o.t === 'yield' ? 'demand' : 'yield'; if (isHum(S, o.a)) { close(); offer(S, k, id, o.a, t); return yes('Свои условия отправлены'); }
      if ((o.n || 0) >= 3) { close(); return no(`${nm(S, o.a)}: торг окончен, война продолжается`); } o.n = (o.n || 0) + 1;
      const q = termWhy(S, x, w, t, o.a); if (q.s < 0) return no(`${nm(S, o.a)}: на это не согласны. ${o.n >= 3 ? 'Больше торговаться не будут, но прежнее предложение в силе' : `Осталось попыток: ${3 - o.n}`}`);
      submit(S, x, w, t); return yes('Договорились');
    }
    if (!c.y) { close(); addRel(S, o.a, id, -3); return yes(o.t === 'yield' ? 'Отказ: воюем дальше' : 'Мы не сдаёмся'); }
    submit(S, x, w, termsOf(o)); return yes('Договор подписан');
  }

  function spread(S, id) { // разложить армию по границам
    const ds = own(S, id), b = ds.filter(d => M.nb[d].some(n => S.d[n].o !== id)), us = unitsOf(S, id).filter(u => !u.path.length && !u.f); if (!b.length || !us.length) return;
    b.sort((x, y) => value(y) - value(x)); us.forEach((u, i) => { if (S.day === 0) u.d = i === 0 ? S.r[id].cap : b[(i - 1) % b.length]; });
  }

  // ---------- дипломатия ----------
  const strength = (S, r) => unitsOf(S, r).reduce((a, u) => { const U = DATA.units[u.t]; return a + (U.att + U.def) * (u.el ? AWARD.elite : 1) * trust(u) * u.s / 100 * (1 + gm(S.r[r], 'att') + gm(S.r[r], 'def')); }, 0);
  const blocOf = (S, r) => S.r[r].bloc ? S.bloc[S.r[r].bloc].m : [r];
  const blocStr = (S, r) => blocOf(S, r).reduce((a, x) => a + strength(S, x), 0);
  function newBloc(S, r, n) { const id = 'b' + S.bid++; const c = new Set(Object.values(S.bloc).map(b => b.c)); let i = 0; while (c.has(i)) i++; S.bloc[id] = { id, n, m: [r], lead: r, c: i }; S.r[r].bloc = id; S.dirty = 1; return id; } // c — номер цвета на карте
  function leaveBloc(S, r, quiet) { const b = S.r[r].bloc; if (!b) return; const B = S.bloc[b]; B.m = B.m.filter(x => x !== r); S.r[r].bloc = null; S.dirty = 1; if (B.lead === r) B.lead = B.m[0]; if (B.m.length < 2) { for (const x of B.m) { S.r[x].bloc = null; } delete S.bloc[b]; } if (!quiet) log(S, `${nm(S, r)} облысы вышла из союза «${B.n}»`, 'd', [r]); }
  const MAXBLOC = 3;
  // Предел союза: 3, а если хоть у одного участника пройдена ветка «Соседи», то 5. Новичок считается вместе со всеми.
  const blocMax = (S, l) => l.some(r => won(S.r[r], 'd')) ? AWARD.bloc : MAXBLOC;
  const blocFull = (S, a, b) => { const l = [...new Set([...blocOf(S, a), ...(b ? [b] : [])])]; return l.length > blocMax(S, l) || !b && l.length >= blocMax(S, l); };
  const blocWhy = (S, a, b) => blocFull(S, a, b) ? `В союзе нет мест: предел ${blocMax(S, [...blocOf(S, a), b])}` : '';
  // Метки на карте для союзников: help — «помогите здесь», go — «наступаем сюда». Чужим их не отдаёт и сервер (server.js, view).
  const MARKS = 3, MARKT = 365, mates = (S, r) => blocOf(S, r).filter(x => x !== r && isHum(S, x));
  const markLive = (S, m) => m.e > S.day && S.r[m.r].alive && S.r[m.r].bloc === m.b && (m.t !== 'go' || !ally(S, m.r, S.d[m.d].o));
  const marksFor = (S, r) => (S.marks || []).filter(m => S.r[r].bloc === m.b && markLive(S, m));
  function mark(S, id, d) { // повторное нажатие снимает метку, четвёртая вытесняет самую старую
    const t = ally(S, id, S.d[d].o) ? 'help' : 'go', L = (S.marks || []).filter(m => markLive(S, m)), i = L.findIndex(m => m.r === id && m.d === d);
    if (i >= 0) { L.splice(i, 1); S.marks = L; return yes('Метка убрана'); }
    if (!mates(S, id).length) return no('Метки видят только живые игроки твоего союза');
    const my = L.filter(m => m.r === id); if (my.length >= MARKS) L.splice(L.indexOf(my[0]), 1);
    L.push({ id: S.oid++, r: id, b: S.r[id].bloc, d, t, e: S.day + MARKT }); S.marks = L; return yes(t === 'help' ? 'Союзники увидят: «Помогите здесь»' : 'Союзники увидят: «Наступаем сюда»');
  }
  const tradeCap = (S, r) => 3 + gm(S.r[r], 'treaty') + Math.floor(S.r[r].tech.dig / 2), trades = (S, r) => Object.keys(S.trade).filter(k => k.split('|').includes(r)).length;
  function startWar(S, a, b, from) { if (a === b || war(S, a, b) || ally(S, a, b) || locked(S, a, b)) return; forget(S, a, b); (S.wo || (S.wo = {}))[key(a, b)] = from || [a, b]; S.war[key(a, b)] = S.day; delete S.trade[key(a, b)]; delete S.pact[key(a, b)]; for (const x of [a, b]) { if (enemies(S, x).length === 1) S.r[x].v0 = regVal(S, x); } addRel(S, a, b, -60); Neigh.remember(API, S, b, a, 'war', -30); }
  const origin = (S, a, b) => (S.wo || {})[key(a, b)];
  // ---------- план войны ----------
  // S.plans[пара] = { a — начавший, b, goal: land|vassal|annex|pay, ds — районы цели, split: contrib|equal|plan, give — район: кому, call — кого позвали }
  const GOALS = ['land', 'vassal', 'annex', 'pay'], SPLITS = ['contrib', 'equal', 'plan'];
  const planOf = (S, a, b) => (S.plans || {})[key(a, b)];
  const planFor = (S, T, x) => { for (const r of T) { const P = planOf(S, r, x); if (P && P.a === r) return P; } return null; };
  function planShare(S, a, b, x, split, give, call) { // доля союзника x в добыче, 0–1
    const team = [a, ...call.filter(c => c !== a)], ds = own(S, b);
    if (split === 'equal') return 1 / team.length;
    if (split === 'plan') { const tot = ds.reduce((q, d) => q + value(d), 0) || 1; return ds.filter(d => give[d] === x).reduce((q, d) => q + value(d), 0) / tot; }
    const st = team.reduce((q, r) => q + strength(S, r), 0) || 1; return strength(S, x) / st;
  }
  function callWhy(S, a, x, b, share) { // согласится ли x вступить в войну a против b при такой доле добычи
    const why = [], add = (n, v) => { v = Math.round(v); if (v) why.push([n, v]); }, R = S.r[x];
    if (war(S, x, b)) return { s: 999, why: [['Уже воюют с ними', 0]] };
    if (locked(S, x, b)) add('Там борьба за область', -300); if (pact(S, x, b)) add('Мирный договор с ними', -200); if (ally(S, x, b) || S.r[b].lord === x) add('Их союзник', -300); if (truce(S, x, b)) add('Перемирие с ними', -200);
    add('Отношения с нами', rel(S, x, a) * .45); add('Отношения с ними', -rel(S, x, b) * .35);
    add('Силы сторон', clamp(((blocStr(S, a) + (ally(S, a, x) ? 0 : strength(S, x))) / Math.max(10, blocStr(S, b)) - 1) * 22, -25, 25));
    add('Доля добычи', share * 70 - 12); add('Нрав', ((R.ai ? R.ai.aggr : .5) - .5) * 30);
    const busy = enemies(S, x).length; if (busy) add('Уже воюют', -14 * busy); if (R.lord === a) add('Наш вассал', 40);
    return { s: why.reduce((q, w) => q + w[1], 0), why };
  }
  // ---------- нарушенное перемирие ----------
  // Два пути начать войну раньше срока. word — сломать слово: бесплатно, но два года труднее мириться, соседи злятся и все видят отметку. pay — отступные, без последствий.
  // Объявляют сразу всем, а сама война начинается через wait дней (0 — в тот же день). Ждущие войны лежат в S.brk: { a, b, how, e — день начала, c — план войны, al — кому вступаем на помощь }.
  const BRK = { cost: 100, days: 730, wait: 7, rel: 25, foe: 40 }, BRKS = ['word', 'pay'];
  const liar = (S, r) => (S.r[r].word || 0) > S.day, bound = (S, a, b) => truce(S, a, b) || pact(S, a, b), soon = (S, a, b) => (S.brk || []).find(x => x.a === a && x.b === b);
  function breakTruce(S, a, b, how, x) { // вернёт причину отказа или ''
    const R = S.r[a]; if (soon(S, a, b)) return 'Война уже объявлена, ждём начала'; if (how === 'pay' && R.money < BRK.cost) return `Нужно ${BRK.cost} млрд ₸`;
    if (how === 'pay') { R.money -= BRK.cost; log(S, `${R.s} выкупает перемирие за ${BRK.cost} млрд ₸. Против: ${nm(S, b)}${BRK.wait ? `. Война через ${BRK.wait} дн.` : ''}`, 'w'); }
    else { R.word = S.day + BRK.days; R.threat += 8; for (const n of neighbours(S, a)) if (n !== b) addRel(S, a, n, -BRK.rel); addRel(S, a, b, -BRK.foe); log(S, `${R.s} нарушает слово и рвёт перемирие. Против: ${nm(S, b)}${BRK.wait ? `. Война через ${BRK.wait} дн.` : ''}`, 'w'); }
    if (BRK.wait) (S.brk || (S.brk = [])).push({ a, b, how, e: S.day + BRK.wait, ...x }); else { delete S.truce[key(a, b)]; delete S.pact[key(a, b)]; } return '';
  }
  function breakDay(S) { // срок вышел: начинаются объявленные войны
    if (!S.brk || !S.brk.length) return; const due = S.brk.filter(x => x.e <= S.day); S.brk = S.brk.filter(x => x.e > S.day && S.r[x.a].alive && S.r[x.b].alive);
    for (const x of due) {
      const A = S.r[x.a]; if (!A.alive || !S.r[x.b].alive || war(S, x.a, x.b)) continue; delete S.truce[key(x.a, x.b)]; delete S.pact[key(x.a, x.b)];
      if (x.al) { if (S.r[x.al].alive && war(S, x.al, x.b)) enter(S, x.a, x.al, x.b); continue; }
      A.infl += 40; const r = x.c ? planWar(S, x.a, x.c) : dip(S, x.a, { t: 'dip', k: 'war', b: x.b }); if (!r.ok) log(S, `Война с областью ${nm(S, x.b)} не началась. ${r.m}`, 'w', [x.a]);
    }
  }
  function enter(S, x, a, foe) { startWar(S, x, foe, origin(S, a, foe)); if (war(S, x, foe)) log(S, `${nm(S, x)} вступает в войну на стороне: ${nm(S, a)}. Противник: ${nm(S, foe)}`, 'w', [x, a, foe]); S.dirty = 1; }
  // живой игрок принял приглашение: если с противником перемирие или договор, сначала надо решить, как его рвать
  function joinIn(S, id, o, how) {
    if (!war(S, o.a, o.foe)) return no('Эта война уже закончилась'); if (war(S, id, o.foe)) return yes('Мы уже воюем с ними'); if (ally(S, id, o.foe)) return no('Это наш союзник. Сначала выйди из союза'); if (locked(S, id, o.foe)) return no('Там идёт борьба за область, вступить нельзя'); if (S.r[id].out) return no('Мы капитулировали');
    if (bound(S, id, o.foe)) { if (!how) return no(`${truce(S, id, o.foe) ? 'Перемирие' : 'Мирный договор'} с ними ещё действует. Реши, как его разорвать`); const e = breakTruce(S, id, o.foe, how, { al: o.a }); if (e) return no(e); if (BRK.wait) return yes(`Вступаем в войну через ${BRK.wait} дн.`); }
    enter(S, id, o.a, o.foe); return yes('Вступаем в войну');
  }
  function planWar(S, a, c) {
    const b = c.b, call = [...new Set(c.call || [])].filter(x => x !== a && x !== b && has(S.r, x) && S.r[x].alive), give = {}, ds = (c.ds || []).filter(d => has(S.d, d) && S.d[d].o === b);
    for (const d in c.give || {}) if (has(S.d, d) && S.d[d].o === b && (c.give[d] === a || call.includes(c.give[d]))) give[d] = c.give[d];
    if (c.goal === 'land' && !ds.length) return no('Выбери районы, которые хотим забрать');
    const r = dip(S, a, { t: 'dip', k: 'war', b, called: call, brk: c.brk, plan: { t: 'war', b, goal: c.goal, ds, split: c.split, give, call } }); if (!r.ok || r.wait) return r;
    (S.plans || (S.plans = {}))[key(a, b)] = { a, b, goal: c.goal, ds, split: c.split, give, call, day: S.day };
    const went = [], nope = [];
    for (const x of call) {
      if (war(S, x, b)) { went.push(x); continue; } if (isHum(S, x)) { offer(S, 'join', a, x, { foe: b }); continue; }
      const q = callWhy(S, a, x, b, planShare(S, a, b, x, c.split, give, call));
      if (q.s >= 0) { startWar(S, x, b, [a, b]); went.push(x); log(S, `${nm(S, x)} облысы вступает в войну на нашей стороне`, 'w', [x, a, b]); }
      else { nope.push(x); const worst = q.why.slice().sort((p, z) => p[1] - z[1])[0]; log(S, `${nm(S, x)}: отказ вступить в войну${worst ? `. Главное: ${worst[0].toLowerCase()}` : ''}`, 'd', [a, x]); }
    }
    sue(S, a, b); return yes(`Война объявлена${went.length ? `. С нами: ${went.map(x => nm(S, x)).join(', ')}` : ''}${nope.length ? `. Отказ: ${nope.map(x => nm(S, x)).join(', ')}` : ''}`);
  }
  function declare(S, a, b, called) { // called: союзники из плана войны; тогда остальных не зовём
    const A = S.r[a], B = S.r[b]; if (B.lord === a) release(S, b, 1); A.infl -= 40; A.threat += 12; startWar(S, a, b); S.dirty = 1;
    if (A.way || B.way) { log(S, `Война! ${A.s} против ${B.s}: борьба за область`, 'w', [a, b]); return; } // дело внутреннее, союзников не зовут
    log(S, `Война! ${A.s} облысы напала. Обороняется: ${B.s}`, 'w', [a, b]);
    for (const x of blocOf(S, b).slice()) if (x !== b && S.r[x].alive) { if (isHum(S, x)) offer(S, 'help', b, x, { foe: a }); else if (pact(S, x, a) && rnd(S) < .4) { leaveBloc(S, x); } else { startWar(S, x, a, [a, b]); log(S, `${nm(S, x)} облысы вступает в войну на стороне: ${B.s}`, 'w', [x, a, b]); } }
    for (const x of blocOf(S, a).slice()) if (x !== a && S.r[x].alive && !called) { if (isHum(S, x)) offer(S, 'join', a, x, { foe: b }); else if (S.r[x].lord === a || (rel(S, x, a) > 35 && rel(S, x, b) < 30 && !pact(S, x, b) && rnd(S) < .65)) startWar(S, x, b, [a, b]); }
    const L = B.lord; if (L && L !== a && S.r[L].alive && !war(S, L, a) && !ally(S, L, b)) { if (isHum(S, L)) offer(S, 'help', b, L, { foe: a }); else if (!ally(S, L, a) && !pact(S, L, a)) { startWar(S, L, a, [a, b]); log(S, `${nm(S, L)} защищает подчинённую область: ${B.s}`, 'w', [L, a, b]); } }
    for (const x of alive(S)) if (x !== a && x !== b) addRel(S, x, a, ally(S, x, a) ? -2 : -7);
    if (!called) sue(S, a, b);
  }
  const warScore = (S, a, b) => { let s = 0; for (const d in S.d) { const q = S.d[d]; if (q.pre === b && q.o === a) s += value(d) / Math.max(1, S.r[b].v0); if (q.pre === a && q.o === b) s -= value(d) / Math.max(1, S.r[a].v0); } return s; };
  function peace(S, a, b, mode, pay) { // mode: white — вернуть занятое, keep — каждый при своём
    // начавший войну миром закрепляет занятое за союзом: война кончается и у помогавших, земли делятся
    const deals = [], out = [a, b];
    if (mode === 'keep') for (const [s, l] of [[a, b], [b, a]]) {
      const T = team(S, l, s); if (T[0] !== s || T.length < 2) continue;
      const pool = Object.keys(S.d).filter(d => S.d[d].pre === l && T.includes(S.d[d].o)); if (!pool.length) continue;
      deals.push([l, T, pool]);
      for (const r of T.slice(1)) {
        if (war(S, r, l)) { delete S.war[key(r, l)]; S.truce[key(r, l)] = S.day + 540; S.rel[key(r, l)] = Math.max(-35, rel(S, r, l)); out.push(r, l); log(S, `Мир: ${nm(S, r)} и ${nm(S, l)}. Союзник подписал за всех`, 'p', [r, l]); }
        S.of = S.of.filter(o => !((o.a === r && o.b === l) || (o.a === l && o.b === r)));
      }
    }
    delete S.war[key(a, b)]; S.truce[key(a, b)] = S.day + 540; S.rel[key(a, b)] = Math.max(-35, rel(S, a, b));
    for (const [x, y] of [[a, b], [b, a]]) if (S.r[x].by0 === y && unknown(S, x)) accept(S, x); // прежняя область подписала мир: спорить больше не о чем
    const GP = mode === 'goal' && planOf(S, a, b); // цель войны: районы из плана отходят по плану (начавшему или союзнику), остальное занятое возвращается
    const foe = GP && (GP.a === a ? b : a), to = d => { const w = GP.give[d]; return w && S.r[w] && S.r[w].alive && ally(S, GP.a, w) ? w : GP.a; };
    if (GP) for (const r of GP.call) if (war(S, r, foe)) { delete S.war[key(r, foe)]; S.truce[key(r, foe)] = S.day + 540; out.push(r, foe); log(S, `Мир: ${nm(S, r)} и ${nm(S, foe)}. Союзник подписал за всех`, 'p', [r, foe]); }
    if (GP) for (const d in S.d) { const q = S.d[d]; if (q.pre === foe && q.o !== foe && GP.ds.includes(d) && q.o !== to(d)) { q.o = to(d); delete q.pre; } }
    for (const d in S.d) { const q = S.d[d]; if ((q.pre === a && q.o === b) || (q.pre === b && q.o === a)) { if (mode === 'white' || GP && !(q.o === GP.a && GP.ds.includes(d))) { q.o = q.pre; q.loy = Math.max(45, q.loy); delete q.back; } delete q.pre; } else if (GP && q.o === (GP.a === a ? b : a) && GP.ds.includes(d)) { calm(S, d); q.o = to(d); q.loy = Math.min(q.loy, 20); } }
    if (S.plans) delete S.plans[key(a, b)];
    if (pay) { S.r[b].money -= pay; S.r[a].money += pay; }
    for (const u of S.u) if (out.includes(u.o)) { u.path = []; u.p = 0; if (!ally(S, u.o, S.d[u.d].o) && !war(S, u.o, S.d[u.d].o)) home(S, u); }
    S.dirty = 1; S.cutDirty = 1; log(S, `Мир: ${nm(S, a)} и ${nm(S, b)}${mode === 'keep' ? '. Границы по линии фронта' : '. Границы прежние'}`, 'p', [a, b]);
    for (const [l, T, pool] of deals) openSplit(S, l, T, pool);
    for (const [l, T] of deals) for (const r of T) forget(S, r, l);
    forget(S, a, b);
  }
  function home(S, u) { const ds = own(S, u.o); if (!ds.length) { u.dead = 1; return; } ds.sort((x, y) => Math.hypot(M.c[x][0] - M.c[u.d][0], M.c[x][1] - M.c[u.d][1]) - Math.hypot(M.c[y][0] - M.c[u.d][0], M.c[y][1] - M.c[u.d][1])); u.d = ds[0]; }

  // согласится ли область b на предложение a: счёт и причины
  function consider(S, t, a, b, x) {
    const R = S.r[b], why = [], add = (n, v) => { v = Math.round(v); if (v) why.push([n, v]); }, r = rel(S, a, b), diff = S.diff;
    if (R.quest && (t === 'pact' || t === 'ally') && !isHum(S, b)) add('Идут за своей победой', -70);
    add(Neigh.label(S, b, a) && `${Neigh.label(S, b, a)}: ${Neigh.why(S, b, a)}`, Neigh.label(S, b, a) ? Neigh.mind(S, b, a) * .7 : 0);
    const th = S.r[a].threat, lie = liar(S, a); if (lie && ['trade', 'pact', 'ally'].includes(t)) add('Вы нарушили слово', -20);
    if (t === 'trade' || t === 'pact' || t === 'ally') add('Ваша репутация', gm(S.r[a], 'charm'));
    if (t === 'trade') { add('Отношения', r * .6); add('Выгода', 18); add('Вы опасны', -th * .5); if (sanc(S, b, a)) add('Санкции', -60); if (R.rival === a) add('Давний спор', -25); if (trades(S, b) >= tradeCap(S, b)) add('Договоров уже достаточно', -200); }
    if (t === 'pact') { add('Отношения', r * .7); add('Ваша сила', clamp((strength(S, a) / Math.max(10, strength(S, b)) - 1) * 14, -8, 22)); add('Хотят воевать', -R.ai.aggr * 14 * DATA.difficulty[diff].aggr); add('Вы опасны', -th * .35); add('Хочется покоя', 2); if (R.rival === a) add('Давний спор', -25); if (enemies(S, b).length) add('Заняты войной', 15); }
    if (t === 'ally') {
      const ps = new Set([...blocOf(S, a), b]); let pq = 0, pt = 0; for (const z in S.r) if (S.r[z].alive) { pt += S.r[z].f.pop || 0; if (ps.has(z)) pq += S.r[z].f.pop || 0; } if (pq > pt * .34) add('Союз станет слишком сильным', isHum(S, a) ? -18 : -200);
      add('Отношения', r - 38); add('Ваша сила', clamp((strength(S, a) / Math.max(10, strength(S, b)) - .8) * 12, -10, 18)); add('Вы опасны', -th * .5); const e = enemies(S, b).filter(q => war(S, a, q)); if (e.length) add('Общий враг', 25); else if (enemies(S, a).length) add('Вы в войне', -30);
      const lead = leader(S); if (lead && lead !== a && lead !== b && !ally(S, lead, b)) add('Боятся лидера', 14); if (trade(S, a, b)) add('Торгуем', 6); if (R.bloc) add('Уже в союзе', -200); if (R.lord) add('Есть покровитель', -200); if (blocFull(S, a, b)) add('В союзе нет мест', -200); if (S.r[a].bloc && S.bloc[S.r[a].bloc].m.some(q => war(S, q, b))) add('Воюют с союзом', -200);
    }
    if (t === 'white' || t === 'keep' || t === 'pay' || t === 'goal') {
      const w = warScore(S, a, b), days = S.day - (S.war[key(a, b)] ?? S.day); // война могла начаться в день 0
      if (lie) add('Вы нарушили слово', -28); add('Усталость от войны', R.exh * 1.4); add('Ход войны', t === 'white' ? w * 70 - 0 : w * 45); add('Силы', clamp((blocStr(S, a) / Math.max(10, blocStr(S, b)) - 1) * 25, -30, 35)); add('Рано мириться', days < 60 ? -25 : 0);
      if (t === 'white' && w > 0) add('Вернут земли', 30); if (t === 'keep') { const gain = -w; add(w > 0 ? 'Теряют земли' : 'Сохранят занятое', w > 0 ? -w * 60 - 4 : gain * 50); } if (t === 'pay') add('Платить не хотят', -18); if (t === 'goal') { const P = planOf(S, a, b), v = P ? P.ds.reduce((q, d) => q + value(d), 0) / Math.max(1, S.r[b].v0 || regVal(S, b)) : 1; add('Отдают районы цели', -v * 70 - 4); if (P && P.goal === 'pay') add('Цель — только выкуп', 12); } if (enemies(S, b).length > 1) add('Другие враги', 12); add('Упорство', -12 * R.ai.aggr - 6);
    }
    if (t === 'share') { const v = x.price / x.val; add('Цена', (v - 1) * 70); add('Отношения', r * .25); add('Нужны деньги', R.money < 60 ? 18 : R.money > 400 ? -18 : 0); add('Своё не продают', S.d[S.co[x.c].d].o === b ? -22 : -4); }
    return { s: why.reduce((q, w) => q + w[1], 0), why };
  }
  function leader(S) { const ids = alive(S); let b = null, m = 0, sum = 0; for (const r of ids) { const p = S.r[r].f.pop || 0; sum += p; if (p > m) { m = p; b = r; } } const ds = own(S, b).filter(d => S.d[d].c !== b || S.d[d].pre).length; return m > sum * .24 && (S.r[b].threat > 18 || ds > 3) ? b : null; }
  function offer(S, t, a, b, x) { if (t === 'ally' && (inWay(S, a) || inWay(S, b))) return; if (S.of.some(o => o.t === t && o.a === a && o.b === b && (!x || (x.c === undefined || x.c === o.c) && (x.foe === undefined || x.foe === o.foe)))) return; S.of.push(Object.assign({ id: S.oid++, t, a, b, e: S.day + (isHum(S, b) ? 180 : 25) }, x || {})); }
  // ---------- доли между живыми игроками ----------
  // share: a хочет купить 10% у b; sell: a готов продать 10% области b. c — предприятие, p — цена.
  const isCoOffer = o => o.t === 'share' || o.t === 'sell', coSides = o => o.t === 'share' ? [o.a, o.b] : [o.b, o.a]; // [покупатель, продавец]
  const askMax = (S, q) => coVal(S, q) * .1 * 3; // выше тройной цены не просим: иначе это подарок под видом сделки
  function coDealWhy(S, buyer, seller, q, p, id) {
    if (!(q.sh[seller] >= 10)) return 'Этой доли у продавца уже нет'; if (S.r[buyer].money < p) return id === buyer ? `Нужно ${Math.round(p)} млрд ₸` : `У покупателя сейчас нет ${Math.round(p)} млрд ₸`;
    if (war(S, buyer, seller)) return 'Идёт война, сделки остановлены'; if (coCut(S, buyer, q)) return 'Область не пускает этого инвестора'; return '';
  }
  function moveShare(S, buyer, seller, q, p) { S.r[buyer].money -= p; S.r[seller].money += p; q.sh[seller] -= 10; if (!q.sh[seller]) delete q.sh[seller]; q.sh[buyer] = (q.sh[buyer] || 0) + 10; }
  function answerShare(S, id, o, c) {
    const q = S.co[o.c], [buyer, seller] = coSides(o), close = () => S.of = S.of.filter(x => x !== o);
    if (c.p !== undefined) { // своя цена: предложение уходит обратно
      const p = Math.round(c.p * 10) / 10, top = Math.floor(askMax(S, q)); if (p > top) return no(`Не больше ${top} млрд ₸`); if (!(q.sh[seller] >= 10)) { close(); return no('Этой доли у продавца уже нет'); }
      close(); offer(S, o.t === 'share' ? 'sell' : 'share', id, o.a, { c: o.c, p }); return yes('Своя цена отправлена');
    }
    if (!c.y) { close(); S.r[o.a].cd['co' + o.c + id] = S.day + 30; log(S, `${nm(S, id)}: отказ по доле «${q.n}»`, 'i', [o.a]); return yes('Отказ отправлен'); }
    const e = coDealWhy(S, buyer, seller, q, o.p, id); if (e) return no(e);
    close(); moveShare(S, buyer, seller, q, o.p); log(S, `«${q.n}»: 10% за ${Math.round(o.p)} млрд ₸. Продавец: ${nm(S, seller)}, покупатель: ${nm(S, buyer)}`, 'd', [buyer, seller]); return yes('Сделка заключена');
  }
  function deal(S, t, a, b) {
    if (t === 'trade') { S.trade[key(a, b)] = 1; addRel(S, a, b, 8); log(S, `Торговый договор: ${nm(S, a)} и ${nm(S, b)}`, 'd', [a, b]); }
    if (t === 'pact') { S.pact[key(a, b)] = S.day + 730; addRel(S, a, b, 10); log(S, `Мирный договор: ${nm(S, a)} и ${nm(S, b)}`, 'd', [a, b]); }
    if (t === 'ally') {
      if (S.r[b].bloc) leaveBloc(S, b, 1); if (!S.r[a].bloc) newBloc(S, a, pick(S, freeNames(S))); const B = S.bloc[S.r[a].bloc]; B.m.push(b); S.r[b].bloc = B.id; delete S.war[key(a, b)]; addRel(S, a, b, 15); S.dirty = 1; log(S, `Союз «${B.n}»: ${B.m.map(m => nm(S, m)).join(', ')}`, 'd', B.m.slice()); for (const e of enemies(S, a)) if (!war(S, b, e)) { if (isHum(S, b)) offer(S, 'join', a, b, { foe: e }); else if (!pact(S, b, e)) startWar(S, b, e, origin(S, a, e)); } }
    if (t === 'white' || t === 'keep' || t === 'goal') peace(S, a, b, t); if (t === 'pay') peace(S, a, b, 'white', Math.round(Math.min(Math.max(40, S.r[b].money * .5), 400)));
  }
  const BLOCN = ['Шаңырақ', 'Алаш', 'Бірлік', 'Көк ту', 'Ақ жол', 'Жеті қазына', 'Тұлпар', 'Барыс', 'Қыран', 'Самұрық', 'Темірқазық', 'Керуен'];
  const freeNames = S => { const u = Object.values(S.bloc).map(b => b.n), l = BLOCN.filter(n => !u.includes(n)); return l.length ? l : BLOCN; }; // на карте двух союзов с одним названием быть не должно

  // ---------- тайные дела ----------
  function ops(S, id) {
    const R = S.r[id]; if (!R.ops.length) return;
    for (const o of R.ops) o.p++;
    for (const o of R.ops.filter(o => o.p >= DATA.ops[o.t].t)) {
      const T = S.r[o.b], O = DATA.ops[o.t]; if (!T || !T.alive) continue;
      const p = clamp(O.p + gm(R, 'spy') - gm(T, 'spy') * .9, .12, .95), ok = rnd(S) < p; const hum = isHum(S, id), hb = isHum(S, o.b);
      if (ok) {
        let x = '';
        if (o.t === 'intel') { R.intel[o.b] = S.day + 180; x = 'данные получены'; }
        if (o.t === 'propaganda') { T.happy = Math.max(0, T.happy - 7); for (const d of own(S, o.b)) if (M.nb[d].some(n => S.d[n].o === id)) S.d[d].loy = Math.max(0, S.d[d].loy - 18); x = 'люди сомневаются в своём акимате'; }
        if (o.t === 'sabotage') { const c = own(S, o.b).flatMap(d => ['tec', 'fact', 'oil', 'mine'].filter(b => S.d[d].b[b]).map(b => [d, b])); if (c.length) { const [d, b] = pick(S, c); S.d[d].b[b]--; x = `разрушено: ${DATA.buildings[b].n.toLowerCase()}, ${D0[d].n}`; if (hb) log(S, `Диверсия! ${DATA.buildings[b].n}, ${D0[d].n}`, 'w', [o.b]); } }
        if (o.t === 'steal') { R.sci += Object.keys(T.tech).some(k => T.tech[k] > R.tech[k]) ? 60 : 20; x = 'чертежи у нас'; }
        if (o.t === 'lure') { const c = own(S, o.b).filter(d => d !== T.cap && S.d[d].loy < 35 && !locked(S, id, o.b) && M.nb[d].some(n => S.d[n].o === id)).sort((a, b) => S.d[a].loy - S.d[b].loy); if (c.length) { S.d[c[0]].o = id; delete S.d[c[0]].pre; S.d[c[0]].loy = 45; S.dirty = 1; calm(S, c[0]); x = `район ${D0[c[0]].n} переходит к нам`; log(S, `Район ${D0[c[0]].n} перешёл без боя. Теперь он под управлением: ${R.s}`, 'v', [id, o.b]); addRel(S, id, o.b, -25); fall(S, o.b, id); } else x = 'нет района, готового уйти'; }
        if (o.t === 'stir') {
          const g = stirAt(S, o.b); if (!g) x = 'район успокоился, поднять некого';
          else if (g.r) { addUnit(S, g.r, 'inf', S.d[S.r[g.r].cap].o === g.r ? S.r[g.r].cap : own(S, g.r)[0]); addRel(S, id, g.r, 15); x = `оружие у повстанцев: ${S.r[g.r].s}`; }
          else { const q = S.d[g.d]; q.g = Math.min(RISE, q.g + 22); q.loy = Math.max(0, q.loy - 12); delete q.na; if (q.lv !== undefined) q.lv -= 180; x = `${D0[g.d].n}: люди злы на свою область`; }
        }
        if (hum) log(S, `${O.n} (${T.s}): ${x}`, 's', [id]);
      } else { if (hum) log(S, `${O.n} (${T.s}): провал`, 's', [id]); if (rnd(S) < .55) { addRel(S, id, o.b, -14); Neigh.remember(API, S, o.b, id, 'spy', -10); if (hb) log(S, `Поймали чужого агента. Его прислала область: ${R.s}`, 'w', [o.b]); } }
    }
    R.ops = R.ops.filter(o => o.p < DATA.ops[o.t].t && S.r[o.b].alive);
  }

  // ---------- команды ----------
  const no = m => ({ ok: 0, m }), yes = m => ({ ok: 1, m: m || '' });
  // Команда может прийти по сети, поэтому всё проверяется до того, как тронуть мир.
  const has = (o, k) => (typeof k === 'string' || typeof k === 'number') && Object.prototype.hasOwnProperty.call(o, k);
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  function valid(S, id, c) {
    const R = S.r[id], other = b => b !== id && has(S.r, b) && S.r[b].alive;
    switch (c.t) {
      case 'build': case 'raze': return has(S.d, c.d) && has(DATA.buildings, c.b);
      case 'unbuild': case 'unrecruit': return int(c.i, 0, 1000);
      case 'recruit': return has(DATA.units, c.u);
      case 'disband': case 'stop': return Array.isArray(c.ids);
      case 'war': return (c.brk === undefined || BRKS.includes(c.brk)) && other(c.b) && GOALS.includes(c.goal) && SPLITS.includes(c.split) && (!c.ds || Array.isArray(c.ds)) && (!c.call || Array.isArray(c.call)) && (!c.give || (typeof c.give === 'object' && !Array.isArray(c.give)));
      case 'army': return c.k === 'new' ? Array.isArray(c.ids) : (c.k === 'ord' || c.k === 'del') && int(c.g, 1, 9) && (c.k === 'del' || ['man', 'hold', 'att'].includes(c.v));
      case 'move': return Array.isArray(c.ids) && has(S.d, c.d);
      case 'ext': return has(S.d, c.d);
      case 'spec': return has(S.d, c.d) && (c.v === '' || has(SPEC, c.v));
      case 'go': { const one = q => !!q && typeof q === 'object' && Array.isArray(q.ids) && isPath(S, q.path) && goSet(q); return c.k === 'new' ? one(c) : c.k === 'op' ? Array.isArray(c.arr) && c.arr.length > 0 && c.arr.length <= GO.max && c.arr.every(one) : c.k === 'add' ? int(c.id, 1, S.oid) && Array.isArray(c.ids) : ['set', 'pause', 'run', 'drop', 'back', 'hold'].includes(c.k) && int(c.id, 1, S.oid) && goSet(c) && (c.path === undefined || isPath(S, c.path)); }
      case 'mu': return c.k === 'drop' ? int(c.id, 1, S.oid) : c.k === 'new' && other(c.b) && !!c.n && typeof c.n === 'object' && !Array.isArray(c.n) && Object.keys(c.n).every(k => has(DATA.units, k) && int(c.n[k], 0, 999)) && (c.at === undefined || Array.isArray(c.at) && c.at.length < 60 && c.at.every(d => typeof d === 'string' && has(S.d, d)));
      case 'hd': return true;
      case 'gl': return GLS.includes(c.v);
      case 'must': return has(S.d, c.d);
      case 'fill': return int(c.v, 0, 2);
      case 'guard': return int(c.v, 0, 2);
      case 'back': return c.v === 0 || c.v === 30 || c.v === 50;
      case 'tac': return has(TAC, c.v) && (c.g === undefined || int(c.g, 1, 9));
      case 'aim': return (c.d === '' || has(S.d, c.d)) && (c.g === undefined || int(c.g, 1, 9));
      case 'lord': return c.k === 'buy' || c.k === 'rise' || c.k === 'let' && other(c.b);
      case 'gen': return c.v === 'man' || c.v === 'hold' || c.v === 'att';
      case 'adv': return int(c.v, 0, 4);
      case 'res': return has(R.tech, c.k);
      case 'focus': return typeof c.f === 'string';
      case 'doc': return has(DATA.doctrines, c.k) && int(c.v, 0, 1);
      case 'pol': return has(DATA.policies, c.k) && int(c.v, 0, DATA.policies[c.k].o.length - 1);
      case 'auto': return GOODS.includes(c.g) && (c.v === 0 || c.v === 1);
      case 'mkprep': return true;
      case 'deal': return GOODS.includes(c.g) && Number.isFinite(c.n) && c.n !== 0 && Math.abs(c.n) <= 100;
      case 'buyco': case 'sellco': case 'growco': return int(c.c, 0, S.co.length - 1) && coOpen(S, S.co[c.c]);
      case 'askco': return int(c.c, 0, S.co.length - 1) && coOpen(S, S.co[c.c]) && other(c.b) && [1.2, 1.6, 2.2].includes(c.x);
      case 'op': return has(DATA.ops, c.k) && other(c.b);
      case 'joint': return c.c === 'quit' ? int(c.id, 0, S.oid) : c.c === 'offer' && other(c.b) && has(Joint.T, c.k);
      case 'dip': return (c.brk === undefined || BRKS.includes(c.brk)) && typeof c.k === 'string' && other(c.b) && (c.k !== 'call' || other(c.foe)) && (c.k !== 'yield' && c.k !== 'demand' || ['m', 'f', 'u'].every(q => int(c[q], 0, TERMMAX[q]))) && (c.k !== 'kick' || !!(R.bloc && S.bloc[R.bloc].m.includes(c.b)));
      case 'hlp': return c.k === 'send' || c.k === 'ask' ? other(c.b) && HG.includes(c.g) && int(c.n, 1, 1e6) && (c.p === undefined || HPUR.includes(c.p)) : ['forgive', 'refuse', 'back'].includes(c.k) && int(c.id, 0, S.oid);
      case 'answer': return (c.brk === undefined || BRKS.includes(c.brk)) && int(c.id, 0, S.oid) && (c.n === undefined || int(c.n, 1, 1e6)) && (c.p === undefined || Number.isFinite(c.p) && c.p >= 1) && (c.k === undefined || LOW.terms.includes(c.k)) && (c.m === undefined || ['m', 'f', 'u'].every(q => int(c[q], 0, TERMMAX[q])));
      case 'fire': case 'calm': case 'probe': case 'secret': return has(S.r, c.b) && !S.r[c.b].alive && !!S.r[c.b].low;
      case 'split': return int(c.id, 0, S.oid) && (c.auto ? true : Array.isArray(c.d) && c.d.every(d => has(S.d, d)));
      case 'event': { const e = S.ev.find(e => e.id === c.id && e.r === id); return !!e && int(c.o, 0, (e.h ? DATA.events : DATA.random)[e.i].o.length - 1); }
      case 'evq': return c.v === 0 || c.v === 1;
      case 'proj': return !R.vic.projOn;
      case 'ask': { const a = (S.ask || []).find(a => a.id === c.id && a.r === id); return !!a && int(c.o, 0, askOpts(S, a).length - 1); }
      case 'step': return has(S.d, c.d) && int(c.n, 0, 4);
      case 'free': return has(S.d, c.d) && (c.lead === 0 || c.lead === 1);
      case 'loan': return c.v === 1 || c.v === -1;
      case 'mis': return (c.k === 'take' || c.k === 'drop') && int(c.i, 0, 2);
      case 'suwant': return c.g === '' || GOODS.includes(c.g);
      case 'sugrow': return GOODS.includes(c.g);
      case 'capital': return has(S.d, c.d);
      case 'mark': return has(S.d, c.d);
      case 'blocname': return typeof c.n === 'string';
      case 'woo': return has(S.d, c.d) && (c.k === 'talk' || c.k === 'help');
    }
    return false;
  }
  function cmd(S, id, c) {
    const R = has(S.r, id) && S.r[id]; if (R && !R.alive && c) return lowCmd(S, id, c);
    if (!R || !R.alive) return no('Область больше не играет');
    if (!c || !valid(S, id, c)) return no('');
    switch (c.t) {
      case 'build': { const e = canBuild(S, id, c.d, c.b); if (e) return no(e); const k = cost(S, id, 'b', c.b, c.d); if (R.money < k) return no(`Нужно ${k} млрд ₸`); R.money -= k; R.q.push({ d: c.d, b: c.b, p: 0, k }); return yes(`${DATA.buildings[c.b].n}: стройка началась`); }
      case 'unbuild': { const p = R.q[c.i]; if (!p) return no(''); R.money += Math.round(p.k * .8); R.q.splice(c.i, 1); return yes('Стройка отменена, вернули 80%'); }
      case 'raze': { const b = S.d[c.d].b; if (S.d[c.d].o !== id || !b[c.b]) return no(''); b[c.b]--; return yes('Снесено'); }
      case 'recruit': { const U = DATA.units[c.u]; if (U.tech && R.tech[U.tech[0]] < U.tech[1]) return no(`Нужна технология «${DATA.tech[U.tech[0]].l[U.tech[1] - 1]}»`); const k = cost(S, id, 'u', c.u); if (unitsOf(S, id).length + R.rq.length >= cap(S, id)) return no('Предел бригад. Построй военную базу'); if (R.money < k) return no(`Нужно ${k} млрд ₸`); if (R.metal < U.metal) return no(`Нужно металла: ${U.metal}`); if (R.mp < U.mp) return no('Не хватает призывников'); R.money -= k; R.metal -= U.metal; R.mp -= U.mp; R.rq.push({ t: c.u, p: 0, k }); return yes(`${U.n}: набор начат`); }
      case 'unrecruit': { const p = R.rq[c.i]; if (!p) return no(''); R.money += Math.round(p.k * .8); R.mp += DATA.units[p.t].mp; R.rq.splice(c.i, 1); return yes('Набор отменён'); }
      case 'disband': { const l = S.u.filter(u => u.o === id && c.ids.includes(u.id)); if (l.some(u => u.f)) return no('Бригада в бою: сначала отведи её'); if (l.some(u => u.ho)) return no('Это бригада друга, распускать её нельзя'); for (const u of l) R.mp += DATA.units[u.t].mp * Math.max(0, u.s) / 100; S.u = S.u.filter(u => !l.includes(u)); return yes('Бригады распущены'); }
      case 'move': { for (const u of S.u) if (u.o === id && c.ids.includes(u.id)) { leave(S, u); delete u.mu; delete u.hd; } if (wayShut(S, id, c.d) && war(S, id, S.d[c.d].o)) return no(wayShutT(S, id)); let k = 0; for (const u of S.u) if (u.o === id && c.ids.includes(u.id)) { if (u.d === c.d) { u.path = []; u.p = 0; k++; continue; } delete u.gd; const p = route(S, id, u.d, c.d); if (p) { if (u.path[0] !== p[0]) u.p = 0; u.path = p; k++; } } return k ? yes('') : no('Туда не пройти: чужая территория закрыта без войны или союза'); }
      case 'war': return inWay(S, id) ? dip(S, id, { t: 'dip', k: 'war', b: c.b }) : planWar(S, id, c); // за свою область район воюет без плана и союзников
      case 'army': { // армия: до 9 групп бригад со своим приказом (man — сам, hold — держать границу, att — наступать)
        const A = R.arm || (R.arm = {}), has = g => S.u.some(u => u.o === id && u.g === g);
        if (c.k === 'new') { const l = S.u.filter(u => u.o === id && c.ids.includes(u.id)); if (!l.length) return no('Выбери бригады'); let g = 1; while (g <= 9 && A[g] && has(g)) g++; if (g > 9) return no('Армий уже девять'); A[g] = { ord: 'man' }; for (const u of l) u.g = g; return Object.assign(yes(`Армия ${g}`), { g }); }
        if (!A[c.g]) return no('Такой армии нет');
        if (c.k === 'ord') { A[c.g].ord = c.v; return yes(c.v === 'man' ? 'Армия ждёт твоих приказов' : c.v === 'hold' ? 'Армия держит границу' : 'Армия наступает'); }
        delete A[c.g]; for (const u of S.u) if (u.o === id && u.g === c.g) delete u.g; return yes('Армия распущена');
      }
      case 'stop': { for (const u of S.u) if (u.o === id && c.ids.includes(u.id)) { u.path = []; u.p = 0; leave(S, u); delete u.mu; delete u.hd; } return yes(''); }
      case 'go': return goCmd(S, id, c);
      case 'mu': return musterCmd(S, id, c);
      case 'hd': { let k = 0; for (const u of S.u) if (u.o === id && u.hd) { delete u.hd; k++; } return k ? yes(`Охрана взятых районов снята, бригад свободно: ${k}`) : no('Во взятых районах охраны нет'); }
      case 'must': { const l = R.must || []; if (S.d[c.d].o !== id) return no('Это не твой район'); R.must = l.includes(c.d) ? l.filter(d => d !== c.d) : [...l, c.d]; return yes(R.must.includes(c.d) ? `${D0[c.d].n}: держать обязательно` : `${D0[c.d].n}: пометка снята`); }
      case 'gl': R.gl = c.v; for (const u of S.u) if (u.o === id) delete u.gd; guards(S, id); return yes('');
      case 'ext': { const e = extWhy(S, id, c.d); if (e) return no(e); R.money -= extCost(S, id, c.d); S.d[c.d].exE = S.day + EXT.t; caring(S, c.d, 10); return yes(`${D0[c.d].n}: расширяем, через ${EXT.t} дн. мест станет больше`); }
      case 'spec': { const e = specWhy(S, id, c.d, c.v), x = S.d[c.d]; if (e) return no(e); if (x.spec !== undefined) R.money -= SPK.c; x.spec = c.v; x.spT = S.day + SPK.cd; return yes(c.v ? `${D0[c.d].n}: ${SPEC[c.v][0].toLowerCase()}` : 'Специализация снята'); }
      case 'fill': R.fill = c.v; return yes('');
      case 'guard': R.guard = c.v; delete R.gl; for (const u of S.u) if (u.o === id) delete u.gd; return yes('');
      case 'back': R.back = c.v; return yes('');
      case 'tac': { const A = c.g ? (R.arm || {})[c.g] : R, cd = 'tac' + (c.g || ''); if (!A) return no('Такой армии нет'); if (c.g && c.same) { delete A.tac; return yes(''); } if (A.tac === undefined ? !c.g && !c.v : A.tac === c.v) return yes(''); if ((R.cd[cd] || 0) > S.day) return no(`Войска ещё перестраиваются: ${R.cd[cd] - S.day} дн.`); A.tac = c.v; R.cd[cd] = S.day + TACCD; return yes(''); }
      case 'aim': { const A = c.g ? (R.arm || {})[c.g] : R; if (!A) return no('Такой армии нет'); if (c.d === '') { delete A.aim; return yes('Цель снята'); } if (ally(S, id, S.d[c.d].o)) return no('Это наша земля. Выбери чужой район'); A.aim = c.d; return yes(`Цель: ${D0[c.d].n}`); }
      case 'lord': return lordCmd(S, id, c);
      case 'gen': R.gen = c.v; return yes('');
      case 'adv': R.adv = c.v; return yes('');
      case 'res': if (R.tech[c.k] >= 5) return no('Ветка изучена'); if (R.res !== c.k) { R.res = c.k; R.sciP = 0; } return yes('');
      case 'focus': { const F = focus(id, c.f); if (!F || R.foc.done.includes(c.f)) return no(''); if (R.foc.cur) return no('Сначала закончи текущий шаг'); if (focusShut(R, F)) return no('Этот путь закрыт: выбран другой'); if (!focusReady(R, F)) return no('Сначала пройди предыдущие шаги'); R.foc.cur = c.f; R.foc.p = 0; return yes(`Начато: «${F.n}»`); }
      case 'doc': { const w = docWhy(R, c.k); if (w) return no(w); (R.doc = R.doc || {})[c.k] = c.v; recompute(S, id); const n = DATA.doctrines[c.k][c.v].n; log(S, `${R.s}: выбран путь «${n}»`, 't', [id]); return yes(`Выбран путь «${n}»`); }
      case 'pol': if ((R.cd['pol' + c.k] || 0) > S.day) return no('Менять чаще раза в 90 дней нельзя'); if (R.pol[c.k] === c.v) return yes(''); R.pol[c.k] = c.v; R.cd['pol' + c.k] = S.day + 90; recompute(S, id); return yes('');
      case 'auto': R.auto[c.g] = c.v; return yes('');
      case 'mkprep': { const q = mkPrep(S, id); if (!q || q.done) return no('Готовиться сейчас не к чему'); return mkAct(S, id) ? yes(q.k === 'water' ? 'Полив готовим к засухе' : 'Контракт подписан') : no('Не хватает денег'); }
      case 'deal': { const g = c.g, pr = PRICE[g] * S.mk[g].p; if (c.n > 0) { const k = c.n * pr * 1.12; if (R.money < k) return no('Не хватает денег'); R.money -= k; R[g] += c.n; (R.hold || (R.hold = {}))[g] = R[g]; S.mk[g].p = Math.min(3.2, S.mk[g].p * (1 + c.n * .00025)); } else { const n = Math.min(-c.n, R[g]); if (n <= 0) return no('Продавать нечего'); R[g] -= n; R.money += n * pr * Math.min(SELL_MAX, 1 + gm(R, 'trade') * .4); S.mk[g].p = Math.max(.35, S.mk[g].p * (1 - n * .00025)); } return yes(''); }
      case 'buyco': { const q = S.co[c.c], h = S.d[q.d].o; if (!coOpen(S, q)) return no('Предприятие ещё не построено'); if (h !== id && (war(S, h, id) || sanc(S, h, id) || rel(S, h, id) < -45)) return no('Область не пускает ваших инвесторов'); if (q.free < 10) return no('Свободных долей нет. Договаривайся с владельцами'); const k = buyPrice(S, id, q); if (R.money < k) return no(`Нужно ${Math.round(k)} млрд ₸`); R.money -= k; q.free -= 10; q.sh[id] = (q.sh[id] || 0) + 10; if (h !== id) S.r[h].money += k * DEAL_FEE; return yes(`Куплено 10%: ${q.n}`); }
      case 'askco': { const q = S.co[c.c], v = coVal(S, q) * .1, pr = v * c.x; if (!(q.sh[c.b] >= 10)) return no(''); if (R.money < pr) return no('Не хватает денег'); if (war(S, id, c.b)) return no('Идёт война, сделки остановлены'); if (coCut(S, id, q)) return no('Область не пускает ваших инвесторов');
        if (isHum(S, c.b)) { const cd = 'co' + c.c + c.b; if ((R.cd[cd] || 0) > S.day) return no(`Нам отказали. Повторить можно через ${R.cd[cd] - S.day} дн.`); if (S.of.some(o => isCoOffer(o) && o.c === c.c && [o.a, o.b].includes(id) && [o.a, o.b].includes(c.b))) return no('Предложение уже ждёт ответа'); offer(S, 'share', id, c.b, { c: c.c, p: Math.round(pr * 10) / 10 }); return yes('Предложение отправлено'); }
        const a = consider(S, 'share', id, c.b, { c: c.c, val: v, price: pr }); if (a.s < 0) return no(`${nm(S, c.b)}: отказ`); moveShare(S, id, c.b, q, pr); return yes(`Куплено 10%: ${q.n}`); }
      case 'sellco': { const q = S.co[c.c]; if (!(q.sh[id] >= 10)) return no(''); q.sh[id] -= 10; if (!q.sh[id]) delete q.sh[id]; q.free += 10; R.money += sellPrice(S, id, q); return yes(`Продано 10%: ${q.n}`); }
      case 'growco': { const q = S.co[c.c]; if (S.d[q.d].o !== id && !(q.sh[id] > 50)) return no('Нужен контроль больше 50%'); if (q.l + CO_STEP > CO_MAX) return no('Предел роста'); const k = growPrice(S, q); if (R.money < k) return no(`Нужно ${Math.round(k)} млрд ₸`); R.money -= k; q.l = Math.round((q.l + CO_STEP) * 100) / 100; return yes(`${q.n}: доход и выпуск выросли`); }
      case 'suwant': return suWant(S, id, c.g);
      case 'sugrow': return suGrow(S, id, c.g);
      case 'mis': return Missions.cmd(API, S, id, c);
      case 'loan': {
        const debt = R.debt || 0;
        if (c.v > 0) { if (debt + LOAN > loanLimit(S, id)) return no('Лимит долга исчерпан'); R.debt = debt + LOAN; R.money += LOAN; return yes(`Взят заём: ${LOAN} млрд ₸`); }
        if (!debt) return no('Долга нет'); const k = Math.min(LOAN, debt); if (R.money < k) return no(`Нужно ${Math.round(k)} млрд ₸`); R.debt = debt - k; R.money -= k; return yes(`Возвращено ${Math.round(k)} млрд ₸`);
      }
      case 'op': { const O = DATA.ops[c.k]; if (R.infl < O.c) return no(`Нужно влияния: ${O.c}`); if (R.ops.length >= 2) return no('Заняты обе группы агентов'); if (ally(S, id, c.b)) return no('Против союзника нельзя'); if (c.k === 'stir' && !stirAt(S, c.b)) return no('Там нет недовольных районов'); if (c.k === 'lure' && locked(S, id, c.b)) return no(lockedT(S, id)); R.infl -= O.c; R.ops.push({ t: c.k, b: c.b, p: 0 }); return yes(`${O.n}: агенты выехали`); }
      case 'dip': return dip(S, id, c);
      case 'joint': return Joint.cmd(API, S, id, c);
      case 'hlp': return helpCmd(S, id, c);
      case 'answer': return answer(S, id, c);
      case 'split': return pickSplit(S, id, c);
      case 'event': { const i = S.ev.findIndex(e => e.id === c.id && e.r === id); if (i < 0) return no(''); const e = S.ev[i]; S.ev.splice(i, 1); const E = (e.h ? DATA.events : DATA.random)[e.i]; fx(S, id, E.o[c.o][1], evK(S, id), { x: e.x, n: e.n, soft: e.soft }); return yes(''); }
      case 'proj': if (conq(S)) return no('В «Завоевании» этой победы нет'); if (Object.values(R.tech).some(v => v < 5)) return no('Сначала изучи все технологии'); if (R.money < 600) return no('Нужно 600 млрд ₸'); R.money -= 600; R.vic.projOn = 1; log(S, `${R.s}: запущен проект «Будущее». Когда его закончат, это победа`, 'h', [id]); return yes('Проект запущен');
      case 'evq': { if (c.v) { if (!R.evq) for (const e of S.ev) if (e.r === id) e.due = S.day + EVDAYS; R.evq = 1; } else delete R.evq; return yes(''); }
      case 'ask': return reply(S, S.ask.find(a => a.id === c.id && a.r === id), c.o);
      case 'step': return startStep(S, id, c.d, c.n);
      case 'free': return setFree(S, id, c.d, c.lead);
      case 'fire': return lowFire(S, id, c.b);
      case 'calm': return lowCalm(S, id, c.b);
      case 'probe': return lowProbe(S, id, c.b);
      case 'secret': return lowSend(S, id, c.b);
      case 'capital': if (lowAt(S, c.d)) return no('В этом районе свой аким'); if (S.d[c.d].o !== id || R.infl < 60) return no('Нужно 60 влияния'); R.infl -= 60; R.cap = c.d; S.dirty = 1; return yes('Центр области перенесён');
      case 'blocname': if (R.bloc && S.bloc[R.bloc].lead === id) { S.bloc[R.bloc].n = String(c.n).slice(0, 24); S.dirty = 1; } return yes('');
      case 'mark': return mark(S, id, c.d);
      case 'woo': return woo(S, id, c.d, c.k);
    }
    return no('');
  }
  // ---------- помощь: деньги, еда, топливо, бригады ----------
  // S.hlp: { id, a — кто дал, b — кому, g — что, n — сколько, p — на что деньги, sec — тайно, loan — в долг, t — день прибытия, st: 0 в пути, 1 дошло, d — день отправки, e — конец следа или службы, rest — остаток долга }.
  // Чужую тайную помощь сервер игрокам не показывает (helpFor). Предложения: hreq — просят у нас, hoff — предлагают нам.
  const HP = { way: 10, win: 90, part: .25, min: 40, units: 1 / 3, serve: 365, loan: 24, rate: 1.1, expose: .05, trace: 180, uw: 60 }, HG = ['money', 'food', 'fuel', 'units'], HPUR = ['', 'eco', 'food', 'fuel', 'mil'], isHelp = o => o.t === 'hreq' || o.t === 'hoff';
  const helpFor = (S, r) => (S.hlp || []).filter(h => !h.sec || h.a === r || h.b === r), helpWorth = (S, g, n) => g === 'money' ? n : g === 'units' ? n * HP.uw : n * PRICE[g] * S.mk[g].p;
  const lendable = (S, a) => S.u.filter(u => u.o === a && !u.ho && !u.f && !u.gd && u.d !== S.r[a].cap && u.s > 40).sort((x, y) => y.s - x.s);
  function helpMax(S, a, g) { // сколько ещё можно отдать: четверть запаса за 90 дней, треть бригад
    const R = S.r[a], w = R.hw && R.hw.d + HP.win > S.day ? R.hw : {}; if (g === 'units') { const all = S.u.filter(u => u.o === a && !u.ho).length, out = S.u.filter(u => u.ho === a).length + (S.hlp || []).filter(h => h.a === a && h.g === 'units' && !h.st).reduce((k, h) => k + h.n, 0); return Math.max(0, Math.min(lendable(S, a).length, Math.floor((all + out) * HP.units) - out, all - 2)); }
    const used = w[g] || 0, have = Math.max(0, R[g]); return Math.floor(Math.max(0, Math.min(have, Math.max((have + used) * HP.part, HP.min) - used)));
  }
  function helpWhy(S, a, b, g, n) {
    const A = S.r[a], B = S.r[b]; if (a === b || !A.alive || !B.alive) return 'Помогать некому'; if (A.out || B.out) return 'Область капитулировала'; if (war(S, a, b)) return 'С этой областью идёт война'; if (enemies(S, b).some(e => ally(S, a, e))) return 'Они воюют с нашим союзником';
    if (n > helpMax(S, a, g)) return g === 'units' ? `Можно отправить бригад: ${helpMax(S, a, g)}` : `Сейчас можно отдать не больше ${helpMax(S, a, g)}`; return '';
  }
  const helpPart = h => ({ g: h.g, n: h.n, p: h.g === 'money' ? h.p || '' : '', loan: h.g === 'units' ? 0 : h.loan ? 1 : 0, sec: h.sec ? 1 : 0 }); // бригады в долг не дают: они и так вернутся
  function helpSend(S, a, b, x) {
    const h = helpPart(x), e = helpWhy(S, a, b, h.g, h.n), R = S.r[a]; if (e) return no(e); if (!R.hw || R.hw.d + HP.win <= S.day) R.hw = { d: S.day };
    if (h.g === 'units') { const l = lendable(S, a).slice(0, h.n); for (const u of l) { u.path = []; u.p = 0; } h.us = l.map(u => { const q = { ...u }; delete q.g; delete q.ar; return q; }); S.u = S.u.filter(u => !l.includes(u)); S.dirty = 1; } else { R[h.g] -= h.n; R.hw[h.g] = (R.hw[h.g] || 0) + h.n; }
    (S.hlp || (S.hlp = [])).push({ id: S.oid++, a, b, ...h, d: S.day, t: S.day + HP.way, st: 0 }); const v = clamp(helpWorth(S, h.g, h.n) / 10, 3, 18) * (h.loan ? .5 : 1); addRel(S, a, b, v); if (!h.sec) Neigh.remember(API, S, b, a, 'help', v);
    if (!h.sec) { for (const f of enemies(S, b)) if (f !== a) addRel(S, a, f, -v); log(S, `${nm(S, a)} помогает области ${nm(S, b)}: ${helpT(h)}`, 'g', [a, b]); } return yes('Помощь отправлена, дойдёт через ' + HP.way + ' дн.');
  }
  const helpT = h => h.g === 'units' ? `бригад ${h.n}` : `${{ money: 'деньги', food: 'еда', fuel: 'топливо' }[h.g]} ${h.n}${h.loan ? ', в долг' : ''}`;
  function helpUse(S, h) { // дошло: деньги идут туда, на что даны
    const R = S.r[h.b]; if (h.g === 'units') { for (const u of h.us) S.u.push({ ...u, o: h.b, ho: h.a, d: S.d[R.cap].o === h.b ? R.cap : own(S, h.b)[0], path: [], p: 0 }); h.un = h.us.map(u => u.id); delete h.us; S.dirty = 1; return; }
    let n = h.n; if (h.g !== 'money') { R[h.g] += n; return; } if (h.p === 'food' || h.p === 'fuel') { R[h.p] += n / (PRICE[h.p] * S.mk[h.p].p); return; }
    if (h.p === 'eco') for (const q of R.q) { const B = DATA.buildings[q.b], left = B.t - q.p, k = Math.min(n, B.c * left / B.t); q.p += k / B.c * B.t * .98; n -= k; if (n <= 0) break; }
    if (h.p === 'mil') for (const u of unitsOf(S, h.b).sort((x, y) => x.s - y.s)) { const k = Math.min(n, Math.max(0, 100 - u.s) * FILLK[0]); u.s += k / FILLK[0]; n -= k; if (n <= 0) break; }
    R.money += Math.max(0, n);
  }
  function helpHome(S, h) { // не дошло или срок вышел: всё возвращается дарителю
    const A = S.r[h.a]; if (h.g === 'units') { const at = S.d[A.cap].o === h.a ? A.cap : own(S, h.a)[0]; if (h.us) { if (A.alive) for (const u of h.us) S.u.push({ ...u, o: h.a, d: at }); } else for (const u of S.u) if (u.ho === h.a && h.un.includes(u.id)) { delete u.ho; if (A.alive) { u.o = h.a; u.d = at; u.path = []; u.p = 0; delete u.g; delete u.gd; delete u.ar; delete u.mu; delete u.hd; } } S.dirty = 1; } else if (A.alive) A[h.g] += h.n;
  }
  function helpOpen(S, h) { h.sec = 0; const v = clamp(helpWorth(S, h.g, h.n) / 7, 8, 28); for (const f of enemies(S, h.b)) if (f !== h.a) addRel(S, h.a, f, -v); S.r[h.a].threat += 4; log(S, `Раскрыто: ${nm(S, h.a)} тайно помогает области ${nm(S, h.b)}`, 'w', [h.a, h.b, ...enemies(S, h.b)]); }
  function helpDay(S) {
    if (!S.hlp || !S.hlp.length) return; const out = new Set();
    for (const h of S.hlp) {
      const A = S.r[h.a], B = S.r[h.b], cut = !B.alive || war(S, h.a, h.b);
      if (!h.st) { if (cut || !A.alive && h.g === 'units') { helpHome(S, h); out.add(h); } else if (S.day >= h.t) { helpUse(S, h); h.st = 1; h.e = S.day + (h.g === 'units' ? HP.serve : HP.trace); if (h.loan) h.rest = Math.round(h.n * HP.rate); if (isHum(S, h.b) && !h.sec) log(S, `Пришла помощь: ${nm(S, h.a)}, ${helpT(h)}`, 'g', [h.b]); } continue; }
      if (h.g === 'units') { const l = S.u.filter(u => u.ho === h.a && h.un.includes(u.id)); if (!l.length) { out.add(h); continue; } if ((cut || S.day >= h.e || !A.alive) && !l.some(u => u.f) || !B.alive) { helpHome(S, h); out.add(h); continue; } }
      if (h.sec && S.day % 30 === 0 && enemies(S, h.b).length && rnd(S) < HP.expose) helpOpen(S, h);
      if (h.loan && h.rest > 0) { if (cut || !A.alive) h.rest = 0; else if ((S.day - h.t) % 30 === 0) { const k = Math.min(h.rest, Math.ceil(h.n * HP.rate / HP.loan)); if (B[h.g] >= k) { B[h.g] -= k; A[h.g] += k; h.rest -= k; } else addRel(S, h.a, h.b, -3); } }
      if (h.g !== 'units' && S.day >= h.e && !(h.loan && h.rest > 0)) out.add(h);
    }
    if (out.size) S.hlp = S.hlp.filter(h => !out.has(h));
  }
  // согласится ли область помочь (give) или взять в долг: ответ ИИ
  function helpMind(S, me, b, h, give) {
    const why = [], add = (n, v) => { v = Math.round(v); if (v) why.push([n, v]); }, e = helpWhy(S, give ? me : b, give ? b : me, h.g, h.n); add('Отношения', rel(S, me, b) * .6); if (ally(S, me, b)) add('Мы союзники', 25);
    if (give) { if (enemies(S, b).some(x => rel(S, me, x) < -15)) add('Общий недруг', 18); add('Просьба велика', -45 * h.n / Math.max(1, helpMax(S, me, h.g))); if (h.loan) add('В долг', 12); if (enemies(S, me).length) add('Сами воюем', -25); add('Осторожность', -5); if (e) add(e, -200); }
    else { add(h.loan ? 'Придётся возвращать' : 'Подарок', h.loan ? -8 : 60); const R = S.r[me]; if (h.g !== 'units' && R[h.g] < (h.g === 'money' ? 60 : 40)) add('Очень нужно', 25); } return { s: why.reduce((k, x) => k + x[1], 0), why };
  }
  function helpCmd(S, id, c) {
    const L = S.hlp || []; if (c.k === 'forgive' || c.k === 'refuse') { const h = L.find(h => h.id === c.id && h.loan && h.rest > 0 && (c.k === 'forgive' ? h.a : h.b) === id); if (!h) return no('Такого долга нет'); h.rest = 0; addRel(S, h.a, h.b, c.k === 'forgive' ? 15 : -30); if (c.k === 'refuse') S.r[id].threat += 5; return yes(c.k === 'forgive' ? 'Долг прощён, отношения +15' : 'Платить не будем. Отношения -30'); }
    if (c.k === 'back') { const h = L.find(h => h.id === c.id && h.a === id && h.g === 'units' && h.st); if (!h) return no(''); if (S.u.some(u => h.un.includes(u.id) && u.f)) return no('Бригады в бою, вернутся после него'); helpHome(S, h); S.hlp = L.filter(x => x !== h); return yes('Бригады возвращаются домой'); }
    const h = helpPart(c), b = c.b, R = S.r[id]; if (c.k === 'send') { const e = helpWhy(S, id, b, h.g, h.n); if (e) return no(e); if (!h.loan) return helpSend(S, id, b, h); if (isHum(S, b)) { offer(S, 'hoff', id, b, h); return yes('Предложение отправлено'); } return helpMind(S, b, id, h, false).s < 0 ? no(`${S.r[b].s}: в долг не возьмут`) : helpSend(S, id, b, h); }
    if (R.out || war(S, id, b)) return no('Сначала мир'); if ((R.cd['hq' + b] || 0) > S.day) return no(`Просить снова можно через ${R.cd['hq' + b] - S.day} дн.`); R.cd['hq' + b] = S.day + 45; delete h.sec; if (isHum(S, b)) { offer(S, 'hreq', id, b, h); return yes('Просьба отправлена'); }
    return helpMind(S, b, id, h, true).s < 0 ? no(`${S.r[b].s}: отказ`) : helpSend(S, b, id, h).ok ? yes(`${S.r[b].s}: помощь уже в пути`) : no(`${S.r[b].s}: отказ`);
  }
  // ответ на просьбу или предложение: принять, отклонить или вернуть с другими условиями (c.n)
  function answerHelp(S, id, o, c) {
    const drop = () => { S.of = S.of.filter(x => x !== o); }, ask = o.t === 'hreq', h = helpPart({ ...o, ...(c.sec !== undefined && ask ? { sec: c.sec } : {}) }); if (!S.r[o.a].alive) { drop(); return no(''); }
    if (c.n !== undefined) { const q = helpPart({ ...o, n: c.n, loan: c.loan, sec: ask ? c.sec : o.sec }); if (ask) { const e = helpWhy(S, id, o.a, q.g, q.n); if (e) return no(e); } if (isHum(S, o.a)) { drop(); offer(S, ask ? 'hoff' : 'hreq', id, o.a, q); return yes('Другие условия отправлены'); } drop(); return helpMind(S, o.a, id, q, !ask).s < 0 ? no(`${S.r[o.a].s}: на такие условия не согласны`) : ask ? helpSend(S, id, o.a, q) : helpSend(S, o.a, id, q); }
    if (!c.y) { drop(); addRel(S, o.a, id, ask ? -4 : -2); if (ask) Neigh.remember(API, S, o.a, id, 'refuse', -10); return yes(''); } const q = ask ? helpSend(S, id, o.a, h) : helpSend(S, o.a, id, h); if (q.ok) drop(); return q;
  }
  const invited = (S, a, b, foe) => S.of.some(o => (o.t === 'join' || o.t === 'help') && o.a === a && o.b === b && o.foe === foe);
  function dip(S, a, c) {
    const R = S.r[a], b = c.b, B = S.r[b], k = c.k; if (!B || !B.alive) return no('');
    const cd = k + b; if ((R.cd[cd] || 0) > S.day) return no(`Повторить можно через ${R.cd[cd] - S.day} дн.`);
    if (k === 'visit') { if (R.infl < 15) return no('Нужно влияния: 15'); R.infl -= 15; R.cd[cd] = S.day + 30; addRel(S, a, b, 14); return yes('Делегация принята, отношения лучше'); }
    if (k === 'gift') { if (R.money < 40) return no('Нужно 40 млрд ₸'); R.money -= 40; B.money += 40; R.cd[cd] = S.day + 60; addRel(S, a, b, 18); Neigh.remember(API, S, b, a, 'gift', 9); return yes('Помощь отправлена'); }
    if (k === 'recog') { const e = recogWhy(S, a, b); if (e) return no(e); recog(S, a, b); return yes(`Мы признали: ${B.n}`); }
    if (k === 'aid') { if (!rebels(S, b)) return no('Восстание уже закончилось'); if (b === a || B.by0 === a) return no(''); if (ally(S, a, B.by0)) return no('Против союзника нельзя'); if (R.money < HELP) return no(`Нужно ${HELP} млрд ₸`); R.money -= HELP; B.money += HELP; R.cd[cd] = S.day + 120; addUnit(S, b, 'inf', S.d[B.cap].o === b ? B.cap : own(S, b)[0]); addRel(S, a, b, 20); addRel(S, a, B.by0, -18); log(S, `${R.s} помогает восставшим: ${B.s}`, 'w', [a, b, B.by0]); return yes('Деньги и бригада добровольцев отправлены'); }
    if (k === 'sanc') { if (sanc(S, a, b)) { delete S.sanc[a + '>' + b]; addRel(S, a, b, 10); return yes('Санкции сняты'); } if (R.infl < 20) return no('Нужно влияния: 20'); R.infl -= 20; S.sanc[a + '>' + b] = 1; delete S.trade[key(a, b)]; addRel(S, a, b, -30); Neigh.remember(API, S, b, a, 'sanc', -18); log(S, `${R.s} вводит санкции. Под ударом: ${B.s}`, 'd', [a, b]); return yes('Санкции введены'); }
    if (k === 'leave') { leaveBloc(S, a); R.infl = Math.max(0, R.infl - 20); return yes('Вы вышли из союза'); }
    if (k === 'kick') { if (S.bloc[R.bloc].lead !== a) return no('Исключает только глава союза'); leaveBloc(S, b); addRel(S, a, b, -30); return yes(''); }
    if (k === 'break') { if (R.infl < 60) return no('Нужно влияния: 60'); R.infl -= 60; delete S.pact[key(a, b)]; R.threat += 10; for (const x of alive(S)) if (x !== a) addRel(S, a, x, x === b ? -35 : -10); Neigh.remember(API, S, b, a, 'broke', -20); log(S, `${R.s} разрывает мирный договор. Другая сторона: ${B.s}`, 'd', [a, b]); return yes('Договор разорван. Остальные это запомнят'); }
    if (k === 'war' && locked(S, a, b)) return no(lockedT(S, a)); if (k === 'ally' && (inWay(S, a) || inWay(S, b))) return no(R.way ? 'Союзы заключает область. Сначала возьми её центр' : 'Там идёт борьба за область, сейчас не до союзов');
    if (k === 'war') {
      if (R.out || B.out) return no(R.out ? 'Мы капитулировали' : 'Эта область уже капитулировала'); if (ally(S, a, b)) return no('Это союзник'); if (pact(S, a, b)) return no('Действует мирный договор'); if (R.lord) return no('Сначала освободись от покровителя'); if (R.infl < 40) return no('Нужно влияния: 40');
      if (truce(S, a, b)) { if (!c.brk) return no(`Перемирие ещё ${S.truce[key(a, b)] - S.day} дн.`); const e = breakTruce(S, a, b, c.brk, { c: c.plan }); if (e) return no(e); if (BRK.wait) { R.infl -= 40; return Object.assign(yes(`Война начнётся через ${BRK.wait} дн.`), { wait: 1 }); } }
      declare(S, a, b, c.called); return yes('Война объявлена');
    }
    if (k === 'yield' || k === 'demand') return treaty(S, a, c);
    if (k === 'call') { if (!ally(S, a, b) || !war(S, a, c.foe)) return no(''); if (war(S, b, c.foe)) return no('Они уже воюют вместе с нами');
      if (isHum(S, b)) { if (invited(S, a, b, c.foe)) return no('Приглашение уже у них, ждём ответа'); R.cd[cd] = S.day + 5; offer(S, 'join', a, b, { foe: c.foe }); return yes('Приглашение отправлено, ждём ответа'); } // решает живой игрок, за него не отказываем
      R.cd[cd] = S.day + 60; if ( rel(S, a, b) > 20 && !pact(S, b, c.foe)) { startWar(S, b, c.foe, origin(S, a, c.foe)); log(S, `${B.s} вступает в войну на нашей стороне`, 'w', [a, b]); return yes('Союзник вступает в войну'); } return no('Союзник отказался'); }
    if (k === 'goal' && !(planOf(S, a, b) && planOf(S, a, b).a === a && planOf(S, a, b).ds.length)) return no('У этой войны нет цели-районов');
    if (['trade', 'pact', 'ally', 'white', 'keep', 'pay', 'goal'].includes(k)) {
      if (k === 'trade' && trade(S, a, b)) return no('Уже торгуем'); if (k === 'trade' && trades(S, a) >= tradeCap(S, a)) return no('Больше договоров нельзя: развивай ветку «Цифра»'); if (k === 'pact' && pact(S, a, b)) return no('Договор уже действует'); if ((k === 'trade' || k === 'pact' || k === 'ally') && war(S, a, b)) return no('Сначала мир'); if (k === 'ally') { if (ally(S, a, b)) return no('Мы уже в одном союзе'); if (R.lord || B.lord) return no(R.lord ? 'Сначала освободись от покровителя' : 'У них есть покровитель'); const e = blocWhy(S, a, b); if (e) return no(e); }
      const pr = { trade: 5, pact: 15, ally: 30 }[k] || 0; if (R.infl < pr) return no(`Нужно влияния: ${pr}`);
      if (isHum(S, b)) { R.infl -= pr; offer(S, k, a, b); return yes('Предложение отправлено'); }
      const q = consider(S, k, a, b); R.cd[cd] = S.day + (war(S, a, b) ? 10 : 30); if (q.s < 0) return no(`${B.s}: отказ`); R.infl -= pr; deal(S, k, a, b); return yes(`${B.s}: согласие`);
    }
    return no('');
  }
  function answer(S, id, c) {
    const i = S.of.findIndex(o => o.id === c.id && o.b === id); if (i < 0) return no(''); const o = S.of[i]; if (o.t === 'nbr') return Neigh.answer(API, S, id, o, c); if (o.t === 'joint') return Joint.answer(API, S, id, o, c); if (isHelp(o)) return answerHelp(S, id, o, c); if (isLowOffer(o)) return answerLow(S, id, o, c); if (isCoOffer(o)) return answerShare(S, id, o, c); if (o.t === 'yield' || o.t === 'demand') return answerTerms(S, id, o, c); if (o.t === 'fall' && !c.y) { const e = blocWhy(S, id, o.a); if (e) return no(e); }
    if ((o.t === 'join' || o.t === 'help') && c.y && S.r[o.a].alive) { const q = joinIn(S, id, o, c.brk); if (q.ok) Neigh.remember(API, S, o.a, id, 'join', 18); if (q.ok) S.of = S.of.filter(x => x !== o); return q; }
    S.of.splice(i, 1);
    if (o.t === 'fall') { if (c.y === 2) { S.r[o.a].out = null; submit(S, o.a, id, { m: 40, f: 30, u: 30 }); } else if (c.y) annex(S, o.a, id); else vassal(S, o.a, id); return yes(''); }
    if (!S.r[o.a].alive) return no('');
    if (o.t === 'help' && S.r[o.a].lord === id && !ally(S, id, o.a)) { release(S, o.a); addRel(S, id, o.a, -20); return yes(''); }
    if (o.t === 'help') { { leaveBloc(S, id); S.r[id].infl = Math.max(0, S.r[id].infl - 30); addRel(S, id, o.a, -40); } return yes(''); }
    if (o.t === 'join') { addRel(S, id, o.a, -12); Neigh.remember(API, S, o.a, id, 'nojoin', -14); log(S, `${nm(S, id)}: отказ вступить в войну. Противник: ${nm(S, o.foe)}`, 'd', [o.a]); return yes('Отказ отправлен'); }
    if (o.t === 'ally' && c.y) { if (ally(S, o.a, id)) return no('Мы уже в одном союзе'); const e = blocWhy(S, o.a, id); if (e) return no(e); } // пока предложение ждало, места могли кончиться
    if (c.y) deal(S, o.t, o.a, id); else addRel(S, o.a, id, -4); return yes('');
  }

  // ---------- районы: недовольство, требования, восстание ----------
  // S.d[id].g — недовольство 0–100. Растёт годами: просьба не раньше трёх лет запустения, «уходите» после шести, восстание после восьми с лишним.
  // Ещё у района: st — путь развития, k — прибавки за него, aut — самоуправление, pr — данное обещание, lv — когда впервые попросил отпустить.
  const ASK = 35, LEAVE = 70, RISE = 100, FAST = 11.5, PROGS = 2;
  const hash = (S, d, n) => { let h = ((S.s0 || S.y0) ^ n) >>> 0; for (const c of d) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 13; h = Math.imul(h, 1540483477) >>> 0; return (h ^ h >>> 15) >>> 0; };
  // настоящие акимы только в партии 2026 года; характер у каждого случайный в каждой партии
  const akims = (S, d) => { const p = lowAt(S, d); if (p) return [['', S.r[p].akim || `Бывший аким (${S.r[p].s})`]]; const l = S.y0 === 2026 && DATA.raionRows ? DATA.raionRows(d, iso(S)).filter(r => r[1]) : []; return l.length ? l : [['', DATA.fictAkim(hash(S, d, 7))]]; };
  const dakim = (S, d) => akims(S, d)[0][1];
  const CHARS = Object.keys(DATA.chars), charOf = (S, d) => CHARS[hash(S, d, 101) % CHARS.length];
  const tier = p => p > 900 ? 3 : p > 250 ? 2 : 1;
  // что есть у района из нужного людям, каждое 0–1
  function needs(S, d) {
    const x = S.d[d], b = x.b, q = D0[d], n = tier(x.pop), F = S.r[x.o].f;
    return { home: Math.min(1, ((b.home || 0) + (b.uni || 0) * .5) / n), water: Math.min(1, (q.water * .6 + (b.aqua || 0)) / (.6 + .4 * n)) * (F.waR === undefined ? 1 : F.waR), road: Math.min(1, (b.road || 0) / Math.min(2, n)), work: Math.min(1, ((b.fact || 0) * 1.5 + (b.farm || 0) + (b.mine || 0) + (b.oil || 0) + (b.uni || 0)) / n) };
  }
  const steps = (S, d) => (S.d[d].st || {}).done || [];
  const life = (S, d) => { const x = S.d[d], n = needs(S, d), R = S.r[x.o], enR = R.f.enR === undefined ? 1 : R.f.enR; return clamp(.7 * (n.home * 27 + n.water * 25 + n.road * 18 + n.work * 20 + enR * 10) + .3 * Math.min(100, R.happy * 1.25) + steps(S, d).length * 4, 0, 100); };
  // чего люди ждут: с годами больше, а в слишком большой области до районов труднее дотянуться
  const expect = (S, o) => 50 + Math.min(14, S.day / 365 * .35) + clamp(((S.r[o].f.n || 0) - 20) * .7, 0, 34);
  const dev = (S, d) => used(S, d) + steps(S, d).length;
  function strong(S, d) { const x = S.d[d], ds = own(S, x.o); if (d === S.r[x.o].cap || x.aut || x.pop < 60 || ds.length < 4) return false; const v = dev(S, d); return v >= 8 && v >= 1.6 * (ds.reduce((a, q) => a + dev(S, q), 0) - v) / (ds.length - 1); }
  function mood(S, d) { // сколько недовольства прибавится за год и почему
    const x = S.d[d], C = DATA.chars[charOf(S, d)], L = life(S, d), th = expect(S, x.o), alien = x.o !== x.c;
    let v = 0, why = '';
    if (L < th) { v = FAST * Math.min(1, (th - L) / 16) * C.q * (x.aut ? .5 : 1) * (S.day - (x.at === undefined ? -9999 : x.at) < 1095 ? .5 : 1); why = 'poor'; } else v = -3 - Math.min(9, (L - th) * .6);
    if (alien) { v += 8 * C.q; why = why || (v > 0 ? 'alien' : ''); }
    if (v <= 0 && strong(S, d)) { v = 6 * C.s * clamp((95 - x.loy) / 15, .15, 1); why = 'strong'; }
    v = Math.min(v, FAST * C.q); if (v > 0 && won(S.r[x.o], 's')) v *= AWARD.mood;
    return { v, why, life: L, th };
  }
  const calm = (S, d) => { const x = S.d[d]; x.g = 0; delete x.pr; delete x.lv; delete x.na; delete x.aut; delete x.at; delete x.bd; x.sn = S.day; if (x.st) x.st.cur = null; if (S.ask) S.ask = S.ask.filter(a => a.d !== d); }; // новый хозяин начинает с чистого листа
  const ease = (S, d, v) => { const x = S.d[d]; x.g = clamp((x.g || 0) - v, 0, RISE); };
  // чего не хватает сильнее всего и что для этого построить
  function lack(S, d) {
    const n = needs(S, d), o = S.d[d].o, can = k => (k === 'work' ? ['farm', 'mine', 'oil', 'fact'] : [DATA.needs[k][1]]).find(b => !canBuild(S, o, d, b));
    const l = Object.keys(n).filter(k => n[k] < 1).sort((a, b) => n[a] - n[b]).map(k => [k, can(k)]); return l.find(x => x[1]) || (l[0] ? [l[0][0], null] : null);
  }
  const alone = (S, d) => { const q = D0[d]; return S.d[d].pop >= 45 || q.oil + q.metal + q.coal + q.uran >= 2 || dev(S, d) >= 7; }; // хватит ли сил стать областью одному
  function districts(S) {
    // путь развития идёт каждый день
    for (const d in S.d) {
      const x = S.d[d], t = x.st; if (!t || t.cur === null || t.cur === undefined || x.bt) continue; t.p++;
      if (t.p >= DATA.dstep.t[t.cur]) { const n = t.cur; t.done.push(n); t.cur = null; t.p = 0; stepDone(S, d, n); }
    }
    for (const a of (S.ask || []).filter(a => S.day >= a.e)) aiReply(S, a, 1); // полгода без ответа: это тоже ответ
    if (S.day % 30) return;
    const busy = {}; for (const a of S.ask || []) if (a.k !== 'start' && a.k !== 'spec' && a.k !== 'fate' && a.k !== 'bow') busy[a.r] = (busy[a.r] || 0) + 1;
    for (const id of alive(S)) awards(S, id); // старые сохранения и те, кому в день завершения было не до наград
    rebellions(S);
    for (const d of Object.keys(S.d).sort((a, b) => (S.d[b].g || 0) - (S.d[a].g || 0))) {
      const x = S.d[d], o = x.o, R = S.r[o]; if (R.out || !R.alive || d === R.cap || lowAt(S, d)) { x.g = 0; continue; } // района с акимом-игроком это не касается: там решает он сам
      if ((x.back || 0) > S.day) { x.g = 30; continue; } delete x.back; // недавно вернули силой: злятся, но сил восстать пока нет
      if (x.pr) { if ((x.b[x.pr.b] || 0) >= x.pr.n) { delete x.pr; ease(S, d, 25); x.loy = Math.min(100, x.loy + 8); if (isHum(S, o)) log(S, `${D0[d].n}: обещание выполнено, люди довольны`, 'b', [o]); } else if (S.day >= x.pr.e) { const b = x.pr.b; delete x.pr; ease(S, d, -15); x.loy = Math.max(0, x.loy - 10); if (isHum(S, o)) log(S, `${D0[d].n}: обещание не выполнено (${DATA.buildings[b].n.toLowerCase()})`, 'w', [o]); } }
      const m = mood(S, d); ease(S, d, -m.v * 30 / 365); if (x.g < 1) delete x.bd; else if (x.bd === undefined) x.bd = S.day - 365; if (x.g < 15) { delete x.lv; }
      if (x.pr || x.g < ASK || (x.na || 0) > S.day) continue;
      if (x.g >= RISE && inWay(S, o)) { if (R.siege && wayNear(S, R.siege, d)) wayJoin(S, R.siege, d); continue; } // сами по себе здесь не восстают: уходят к соседнему району-сопернику
      if (x.g >= RISE && x.lv !== undefined && S.day - x.lv >= 365) { // год назад просили отпустить, и ничего не изменилось
        const pal = M.nb[d].filter(n => S.d[n].o === o && n !== R.cap && !lowAt(S, n) && (S.d[n].g || 0) >= 60).sort((a, b) => S.d[b].g - S.d[a].g)[0];
        if (own(S, o).length > (pal ? 2 : 1) && (alone(S, d) || pal)) { secede(S, alone(S, d) && !(pal && S.d[pal].g >= 90) ? [d] : [d, pal], 'rise'); continue; }
      }
      if ((busy[o] || 0) >= 2) continue; busy[o] = (busy[o] || 0) + 1; // не больше двух требований сразу
      const k = x.g >= LEAVE ? (m.why === 'strong' ? 'out' : 'leave') : m.why === 'strong' ? 'more' : 'act', l = lack(S, d); if (k === 'act' && !l) { x.na = S.day + 365; continue; }
      if (x.g >= LEAVE && x.lv === undefined) x.lv = S.day; x.na = S.day + (x.g >= LEAVE ? 540 : 730);
      const a = { id: S.oid++, r: o, d, k, n: l && l[0], b: l && l[1], v: Math.floor(rnd(S) * 97), e: S.day + 180 }; (S.ask || (S.ask = [])).push(a);
      if (!isHum(S, o)) aiReply(S, a); else if (R.adv && k === 'act') adviser(S, a);
    }
  }
  // мелкие просьбы решает советник: обещает стройку (сам её и построит) или даёт денег; нет ни того ни другого — спросит игрока
  function adviser(S, a) {
    const R = S.r[a.r], O = askOpts(S, a), due = own(S, a.r).filter(d => S.d[d].pr).length, i = O.findIndex(([k, c]) => k === 'promise' ? due < 2 : k === 'pay' && R.money > c + 60); if (i < 0) return;
    if (reply(S, a, i).ok) log(S, `Советник ответил району ${D0[a.d].n}: ${O[i][0] === 'promise' ? `построим за два года (${DATA.buildings[a.b].n})` : `помощь ${O[i][1]} млрд ₸`}`, 'b', [a.r]);
  }
  // ---------- признание, помощь восставшим, игрок без области ----------
  const UNKNOWN = .25, HELP = 60;
  const unknown = (S, id) => { const R = S.r[id]; return R.rose !== undefined && !R.ok; };
  const rebels = (S, id) => { const R = S.r[id]; return R.alive && R.rose !== undefined && !!S.r[R.by0] && war(S, id, R.by0); };
  // чьё признание считается: соседи новой и прежней области
  const judges = (S, id) => { const p = S.r[id].by0; return [...new Set([...neighbours(S, id), ...(S.r[p] && S.r[p].alive ? neighbours(S, p) : [])])].filter(b => b !== id && b !== p && S.r[b].alive); };
  const recogNeed = (S, id) => Math.min(2, judges(S, id).length);
  const recogs = (S, id) => (S.r[id].rec || []).length;
  function recogWhy(S, a, b) { const B = S.r[b]; if (!unknown(S, b)) return 'Эту область уже признали'; if (B.by0 === a) return 'Наше признание — это мирный договор'; if ((B.rec || []).includes(a)) return 'Мы её уже признали'; if (ally(S, a, B.by0)) return 'Прежняя область наш союзник'; return ''; }
  function accept(S, id) { S.r[id].ok = 1; recompute(S, id); log(S, `${S.r[id].n}: новую область признали`, 'p', [id, S.r[id].by0]); }
  function recog(S, a, b) { const B = S.r[b]; (B.rec || (B.rec = [])).push(a); addRel(S, a, b, 25); addRel(S, a, B.by0, -15); log(S, `${S.r[a].s} признаёт новую область: ${B.s}`, 'd', [a, b, B.by0]); if (B.rec.length >= recogNeed(S, b)) accept(S, b); }
  // за что могут зацепиться агенты: идущее восстание или самый обиженный район
  function stirAt(S, b) { const r = alive(S).find(r => S.r[r].by0 === b && rebels(S, r)); if (r) return { r }; const d = own(S, b).filter(d => d !== S.r[b].cap && (S.d[d].g || 0) >= ASK && !((S.d[d].back || 0) > S.day)).sort((x, y) => S.d[y].g - S.d[x].g)[0]; return d ? { d } : null; }
  // игрок без области может возглавить восставший район, сначала предлагаем свои бывшие
  const heirs = (S, id) => S.r[id].alive ? [] : alive(S).filter(r => S.r[r].rose !== undefined && !isHum(S, r) && !S.r[r].out).sort((a, b) => (S.r[b].from === id) - (S.r[a].from === id) || S.r[b].rose - S.r[a].rose);
  function heir(S, id, b) {
    if (!isHum(S, id) || typeof b !== 'string' || !heirs(S, id).includes(b)) return no('Этот район уже не возглавить');
    const name = S.r[id].akim; lowDrop(S, id); setHuman(S, id, false); setHuman(S, b, true); const B = S.r[b]; if (name) B.akim = name; B.gen = 'hold'; B.money += 150; for (let i = 0; i < 3; i++) addUnit(S, b, 'inf', S.d[B.cap].o === b ? B.cap : own(S, b)[0]); /* с акимом приходят его сторонники */ endWars(S, b); S.truce[key(b, B.by0)] = S.day + 365; /* год перемирия, чтобы встать на ноги */ delete S.lost; recompute(S); return Object.assign(yes(`Теперь ты аким: ${S.r[b].n}`), { region: b });
  }
  function rebellions(S) {
    for (const id of alive(S)) {
      if (!unknown(S, id)) continue; if (!recogNeed(S, id)) { accept(S, id); continue; }
      const p = S.r[id].by0; for (const b of judges(S, id)) if (!isHum(S, b) && !recogWhy(S, b, id) && rnd(S) < .03 + Math.max(0, -rel(S, b, p)) * .0012 + Math.max(0, rel(S, b, id)) * .001) { recog(S, b, id); break; }
    }
  }
  // варианты ответа: [ключ, цена]
  function askOpts(S, a) { if (a.k === 'bow') return wayOpts(S, a.r); if (a.k === 'start') return [['fund', a.c], ['no', 0]]; if (a.k === 'fate') return [['rev', 0], ['peace', 0]]; if (a.k === 'spec') return DATA.special[a.r].map((q, i) => ['s' + i, 0]); const k = evK(S, a.r), big = own(S, a.r).length > 1 && !inWay(S, a.r); return a.k === 'act' ? [...(a.b ? [['promise', 0]] : []), ['pay', Math.round(30 * k)], ['no', 0]] : a.k === 'more' ? [['aut', 0], ['pay', Math.round(45 * k)], ['no', 0]] : [['plan', Math.round(100 * k)], ...(S.d[a.d].aut ? [] : [['aut', 0]]), ...(big ? [['go', 0]] : []), ['no', 0]]; }
  function reply(S, a, i) {
    const [k, c] = askOpts(S, a)[i], x = S.d[a.d], R = S.r[a.r], nd = D0[a.d].n, C = DATA.chars[charOf(S, a.d)]; if (a.k === 'bow') return wayReply(S, a, k, c); if (c && R.money < c) return no(`Нужно ${c} млрд ₸`);
    S.ask = S.ask.filter(q => q !== a); R.money -= c;
    if (a.k === 'start') return fund(S, a, k === 'fund');
    if (a.k === 'fate') return setFate(S, a.r, k);
    if (a.k === 'spec') { putSpecial(S, a.r, i); return yes(`Построено: ${DATA.special[a.r][i].n}`); }
    if (k === 'promise') { x.pr = { b: a.b, n: (x.b[a.b] || 0) + 1, e: S.day + 730 }; ease(S, a.d, 6); return yes(`Обещано за два года: ${DATA.buildings[a.b].n.toLowerCase()}, ${nd}`); }
    if (k === 'pay') { ease(S, a.d, 14 * C.m); x.at = S.day; x.loy = Math.min(100, x.loy + 5); return yes(`${nd}: помощь отправлена`); }
    if (k === 'plan') { ease(S, a.d, 32 * Math.min(1.3, C.m)); x.at = S.day; x.loy = Math.min(100, x.loy + 10); const l = lack(S, a.d); if (l && l[1]) x.b[l[1]] = (x.b[l[1]] || 0) + 1; return yes(`${nd}: большая программа началась`); }
    if (k === 'aut') { x.aut = 1; ease(S, a.d, 40); x.loy = Math.min(100, x.loy + 10); return yes(`${nd}: самоуправление. Половина налогов остаётся району`); }
    if (k === 'go') { secede(S, [a.d], 'free'); return yes(`${nd} уходит с миром`); }
    ease(S, a.d, -4); x.loy = Math.max(0, x.loy - 5); return yes(`${nd}: отказ`);
  }
  function aiReply(S, a, silent) {
    if (a.k === 'start') { reply(S, a, !silent && S.r[a.r].money > a.c * 1.5 + 40 ? 0 : 1); return; }
    if (a.k === 'bow') { if (!reply(S, a, !silent && S.r[a.r].money > askOpts(S, a)[0][1] + 40 ? 0 : 2).ok) reply(S, a, 2); return; }
    if (a.k === 'fate') { reply(S, a, S.r[a.r].rose !== undefined ? 0 : 1); return; }
    if (a.k === 'spec') { reply(S, a, Math.floor(rnd(S) * DATA.special[a.r].length)); return; }
    const R = S.r[a.r], O = askOpts(S, a), i = k => O.findIndex(o => o[0] === k), can = k => i(k) >= 0 && R.money > O[i(k)][1] * 1.5 + 40, w = R.ai ? R.ai.aggr : .5; let k = 'no';
    if (!silent && !(R.ai && R.ai.dip < .3)) { if (a.k === 'act' && a.b && rnd(S) < .8 - w * .3) k = 'promise'; else if (rnd(S) < .75 - w * .35) k = can('plan') ? 'plan' : can('pay') ? 'pay' : i('aut') >= 0 && rnd(S) < .5 ? 'aut' : a.k === 'out' && rnd(S) < .3 ? 'go' : 'no'; }
    reply(S, a, Math.max(0, i(k)));
  }
  // путь развития района
  const progs = (S, id) => own(S, id).filter(d => S.d[d].st && S.d[d].st.cur !== null && S.d[d].st.cur !== undefined).length;
  const stepCost = (S, id, n) => Math.round(DATA.dstep.c[n] * Math.max(.6, 1 - gm(S.r[id], 'cheap')));
  function stepWhy(S, id, d, n) { const x = S.d[d], t = x.st, done = steps(S, d); if (x.o !== id) return 'Это не твой район'; if (done.includes(n)) return 'Уже сделано'; if (t && t.cur === n) return 'Уже идёт'; if (t && t.cur !== null && t.cur !== undefined) return 'В районе уже идёт шаг'; if (DATA.dstep.p[n].some(p => !done.includes(p))) return 'Сначала предыдущие шаги'; if (progs(S, id) >= PROGS) return `Сразу можно вести ${PROGS} района`; return ''; }
  function startStep(S, id, d, n) { const e = stepWhy(S, id, d, n), k = stepCost(S, id, n), R = S.r[id]; if (e) return no(e); if (R.money < k) return no(`Нужно ${k} млрд ₸`); R.money -= k; const x = S.d[d]; x.st = x.st || { done: [], p: 0 }; x.st.cur = n; x.st.p = 0; x.at = S.day; return yes(`${D0[d].n}: «${D0[d].path[n]}»`); }
  function stepDone(S, d, n) {
    const x = S.d[d], F = DATA.dtypes[D0[d].type].steps[n], add = o => { x.k = x.k || {}; for (const k in o) x.k[k] = Math.round(((x.k[k] || 0) + o[k]) * 1000) / 1000; };
    if (F.k) add(F.k); if (F.b) { if (room(S, d, F.b)) x.b[F.b] = (x.b[F.b] || 0) + 1; else add({ base: .1 }); }
    ease(S, d, 12); caring(S, d, 20); x.loy = Math.min(100, x.loy + 4); if (isHum(S, x.o)) log(S, `${D0[d].n}: готово «${D0[d].path[n]}»`, 'f', [x.o]);
  }
  // ---------- новая область ----------
  function secede(S, ds, how) { // how: rise — восстание, free — отпустили
    const o = S.d[ds[0]].o, P = S.r[o], id = 'd' + ds[0], rise = how === 'rise', pop = own(S, o).reduce((a, d) => a + S.d[d].pop, 0), part = ds.reduce((a, d) => a + S.d[d].pop, 0) / pop;
    const from = S.d[ds[0]].c, R = S.r[id] = blank(id, 0); R.from = from; R.tech = { ...P.tech }; R.akim = dakim(S, ds[0]); R.by0 = o;
    for (const d of ds) { calm(S, d); const x = S.d[d]; x.o = x.c = id; delete x.pre; x.loy = 85; }
    // пройденное остаётся: общие шаги области и свой путь района
    R.foc.done = P.foc.done.filter(f => !/^[uv]\d/.test(f)).concat(steps(S, ds[0]).map(n => 'u' + (n + 1)));
    if (won(P, 'a')) R.gave = { a: 1 }; // элитная бригада остаётся у прежней области
    const cash = Math.max(0, P.money) * Math.min(.35, part); P.money -= cash; R.money = cash + 80; for (const g of GOODS) { const n = P[g] * Math.min(.4, part); P[g] -= n; R[g] = n + 120; }
    P.q = P.q.filter(p => !ds.includes(p.d)); R.happy = 62; R.eco = P.eco; R.ai = { aggr: rnd(S) * .7, biz: rnd(S), dip: .3 + rnd(S) * .7, sci: rnd(S) }; R.gen = 'att'; R.adv = 1;
    for (const c of S.co) if (ds.includes(c.d) && c.sh[o]) { const n = rise ? c.sh[o] : Math.floor(c.sh[o] / 20) * 10; if (!n) continue; c.sh[id] = (c.sh[id] || 0) + n; c.sh[o] -= n; if (!c.sh[o]) delete c.sh[o]; }
    for (const k in S.rel) if (k.split('|').includes(id)) delete S.rel[k];
    for (const k of ['war', 'trade', 'pact', 'truce']) for (const j in S[k]) if (j.split('|').includes(id)) delete S[k][j];
    recompute(S, id); const T = tally(S); R.f = econ(S, id, T[id]); P.f = econ(S, o, T[o]); R.mp = mpCap(S, id) * .8;
    for (const u of S.u) if (ds.includes(u.d) && !ally(S, u.o, id) && !war(S, u.o, id)) home(S, u); unstick(S);
    // восставшие поднимают ополчение: сильнее район — больше бригад
    const n = rise ? clamp(Math.round(cap(S, id) * .7), 3, 9) : 2; for (let k = 0; k < n; k++) addUnit(S, id, k % 4 === 3 ? 'art' : 'inf', ds[k % ds.length]);
    const nds = ds.map(d => D0[d].n).join(', ');
    if (rise) { R.rose = S.day; R.rival = o; addRel(S, id, o, -70); P.happy = Math.max(0, P.happy - 6); startWar(S, id, o); log(S, `Восстание! ${nds}: теперь это ${R.n}. Война с областью: ${P.s}`, 'w', [id, o]); }
    else { addRel(S, id, o, 55); S.truce[key(id, o)] = S.day + 1095; log(S, `${nds}: теперь это ${R.n}. ${P.s} облысы отпустила район с миром`, 'p', [id, o]); }
    S.hist.push([S.day, `Новая область: ${R.s}`]); S.dirty = 1; return id;
  }
  const FREE = 60; // влияние
  function freeWhy(S, id, d) { const R = S.r[id]; if (S.d[d].o !== id) return 'Это не твой район'; if (d === R.cap) return 'Это центр области'; if (inWay(S, id)) return 'Сначала возьми центр области'; if (enemies(S, id).length) return 'Сначала мир: идёт война'; if (R.lord) return 'Вассал границы не меняет'; if ((R.cd.free || 0) > S.day) return `Можно через ${R.cd.free - S.day} дн.`; if (R.infl < FREE) return `Нужно влияния: ${FREE}`; return ''; }
  function setFree(S, id, d, lead) {
    const e = freeWhy(S, id, d), R = S.r[id], ak = lowAt(S, d); if (e) return no(e); if (ak && lead) return no('В этом районе свой аким'); R.infl -= FREE;
    if (ak) return yes(`${S.r[breakFree(S, ak, 'free')].n} создана`); R.cd.free = S.day + 730; const n = secede(S, [d], 'free'), W = S.r[n];
    if (!lead || !isHum(S, id)) return yes(`${W.n} создана`);
    // игрок уходит в новую область, в старой остаётся вымышленный аким
    const name = R.akim; setHuman(S, id, false); delete R.keep; setHuman(S, n, true); W.infl = 40; if (name) W.akim = name; R.akim = DATA.fictAkim(hash(S, d, S.day)); recompute(S);
    return Object.assign(yes(`Теперь ты аким: ${W.n}`), { region: n });
  }

  // ---------- перерождение: выбывший игрок становится акимом района внутри чужой области ----------
  // Место игрока остаётся его павшей областью S.r[id], пока район не станет свободным. На ней:
  // land — её бывшие районы, pals — союзники в день поражения, nextPick — с какого дня можно выбирать район, ban — куда пока нельзя,
  // carry — что осталось после снятия (стаж, деньги, поддержка), went — область, в которую игрок ушёл,
  // low — сам район: d район, h хозяин, days стаж, sup поддержка, care забота хозяина (0–100), money бюджет, q стройка,
  // req — просьба о независимости ждёт ответа, no — день последнего отказа, nx — когда можно просить снова.
  // S.d[район].ak — чей это район. S.sec — тайная помощь; сервер показывает её только отправителю и получателю.
  const LOW = { wait: 182, days: 1095, sup: 70, start: 20, grow: 10, min: .2, gift: 40, again: 180, terms: [10, 20, 30], trib: 1825, help: 40, helpCd: 90, calm: 40, calmCd: 180, calmSup: 6, fix: 40, fixUp: 10, fixT: 60, fire: 40, ban: 1095, repick: 90, probe: 20, probeCd: 90, brig: 3 };
  const FATE = { rev: { n: 'Месть', m: { att: .2, def: .1 } }, peace: { n: 'Мир', m: { trade: .25, infl: .1 } } };
  // месть действует, пока идёт война с бывшим хозяином, мир — пока её нет
  const fateOn = (S, id) => { const R = S.r[id]; return R.fate && war(S, id, R.by0) === (R.fate === 'rev') ? 1 : 0; };
  function setFate(S, id, k) { const R = S.r[id]; R.fate = k; if (k === 'peace' && S.r[R.by0].alive) addRel(S, id, R.by0, 25); recompute(S, id); return yes(k === 'rev' ? 'Мы всё помним. В войне с бывшим хозяином будем сильнее' : 'Живём в мире. Торговля пойдёт лучше'); }
  const tribOn = (S, id) => { const R = S.r[id], t = R.trib; return !!t && R.alive && t.e > S.day && S.r[t.to].alive && !war(S, id, t.to); };
  const tribPay = (S, id, inc) => S.r[id].trib.k / 100 * ((inc || {})['Налоги и бюджет'] || 0);

  const lowAt = (S, d) => { const p = S.d[d].ak; return p && S.r[p] && S.r[p].low && S.r[p].low.d === d ? p : null; };
  const isLowOffer = o => o.t === 'indep' || o.t === 'terms', lowLive = (S, o) => { const [p, h] = o.t === 'indep' ? [o.a, o.b] : [o.b, o.a], L = S.r[p].low; return !!L && L.h === h; };
  const lowDay = (S, id) => { const R = S.r[id]; return R.nextPick === undefined ? (R.diedAt || 0) + LOW.wait : R.nextPick; }; // с какого дня можно выбирать район
  // районы на выбор: свои бывшие; если ни один не подходит, то любые у победителя, потом любые в стране
  function lowList(S, id) {
    const R = S.r[id]; if (R.alive || R.low) return [];
    const fit = d => { const h = S.d[d].o, H = S.r[h], N = S.r['d' + d]; return H.alive && !H.out && d !== H.cap && !lowAt(S, d) && own(S, h).length > 1 && !(N && 'd' + d !== id && (N.alive || isHum(S, 'd' + d) || N.keep)); }; // место «области из этого района» не должно быть занято
    const all = Object.keys(S.d).filter(fit), land = R.land && R.land.length ? R.land : Object.keys(S.d).filter(d => S.d[d].c === id || D0[d].r === id), old = all.filter(d => land.includes(d)), ok = old.filter(d => !((R.ban || {})[d] > S.day)), his = all.filter(d => S.d[d].o === R.by);
    return (ok.length ? ok : old.length ? old : his.length ? his : all).sort((a, b) => S.d[b].pop - S.d[a].pop);
  }
  function lowTake(S, id, d) {
    const R = S.r[id]; if (R.low) return no('У тебя уже есть район'); if (S.day < lowDay(S, id)) return no(`Можно через ${lowDay(S, id) - S.day} дн.`); if (!lowList(S, id).includes(d)) return no('Этот район не взять');
    const x = S.d[d], c = R.carry || {}; R.low = { d, h: x.o, days: c.days || 0, sup: LOW.start + (c.sup || 0), care: 0, money: LOW.gift + (c.money || 0), q: null }; delete R.carry;
    x.ak = id; x.g = 0; delete x.pr; delete x.lv; if (S.ask) S.ask = S.ask.filter(a => a.d !== d || a.k === 'start' || a.k === 'spec'); S.dirty = 1;
    log(S, `${D0[d].n}: новый аким района, раньше управлял областью ${R.s}`, 'i', [id, x.o, ...(R.pals || [])]); return yes(`Теперь ты аким района: ${D0[d].n}`);
  }
  function lowDrop(S, id) { const R = S.r[id], L = R.low; if (!L) return; if (S.d[L.d].ak === id) delete S.d[L.d].ak; delete R.low; S.of = S.of.filter(o => !isLowOffer(o) || o.a !== id && o.b !== id); if (S.sec) S.sec = S.sec.filter(s => s.p !== id); S.dirty = 1; }
  // деньги: половина налогов района, но не меньше прожиточного (доплачивает центр)
  const lowInc = (S, id) => Math.max(LOW.min, dyield(S, S.r[id].low.d).money); // ak уже делит налог пополам, вторая половина у хозяина
  // fix — ремонт и пособия: места под здание не требует, каждый следующий дороже
  const lowCost = (S, id, b) => b === 'fix' ? LOW.fix + LOW.fixUp * (S.r[id].low.fixN || 0) : b === 'ext' ? extCost(S, S.r[id].low.h, S.r[id].low.d) : Math.round(DATA.buildings[b].c * (1 + .4 * (S.d[S.r[id].low.d].b[b] || 0)));
  const lowWhy = (S, id, b) => { const L = S.r[id].low; return L.q ? 'Одно дело уже идёт' : b === 'fix' ? '' : b === 'ext' ? extBar(S, L.d) : canBuild(S, L.h, L.d, b); };
  // забота хозяина тормозит рост поддержки: сытый район не спешит уходить
  const lowMul = L => 1 - .7 * L.care / 100;
  const lowRate = (S, id) => { const L = S.r[id].low, H = S.r[L.h]; return (LOW.grow + Math.max(0, 50 - H.happy) * .15 + (S.d[L.d].loy < 50 ? 2 : 0)) * lowMul(L); }; // за год
  const NEEDOF = { home: 'home', uni: 'home', aqua: 'water', road: 'road' };
  const lowTime = b => b === 'fix' ? LOW.fixT : b === 'ext' ? EXT.t : DATA.buildings[b].t, lowName = b => b === 'fix' ? 'Ремонт и пособия' : b === 'ext' ? 'Расширить район' : DATA.buildings[b].n;
  const lowGain = (S, id, b) => { const L = S.r[id].low; if (b === 'fix' || b === 'ext') return 6 * lowMul(L); const k = NEEDOF[b] || 'work'; return (needs(S, L.d)[k] < 1 ? 9 : 6) * lowMul(L); }; // сколько поддержки даст постройка
  // сила района: чем больше построено и накоплено, тем больше бригад будет у новой области
  const lowForce = (S, id) => { const L = S.r[id].low, x = S.d[L.d]; return clamp(Math.round(4 * used(S, L.d) + 12 * (x.b.base || 0) + Math.min(20, x.pop / 25) + Math.min(20, L.money / 10)), 0, 100); };
  const lowBrig = (S, id) => LOW.brig + Math.min(2, Math.floor(lowForce(S, id) / 40));
  function caring(S, d, v) { const p = lowAt(S, d); if (p) S.r[p].low.care = Math.min(100, S.r[p].low.care + v); }
  // характер хозяина: живой игрок, заботливый, расчётливый или жёсткий
  function hostKind(S, h) { if (isHum(S, h)) return 'hum'; const a = S.r[h].ai; return a.aggr >= a.dip && a.aggr >= a.biz ? 'hard' : a.dip >= a.biz ? 'soft' : 'trade'; }

  // район становится областью, игрок переходит в неё; how: free — отпустили, rise — восстание
  function breakFree(S, id, how, trib) {
    const R = S.r[id], L = R.low, h = L.h, name = R.akim, hum = isHum(S, id), n = lowBrig(S, id); lowDrop(S, id);
    if (hum) setHuman(S, id, false); // до secede: новая область может занять то же место
    const to = secede(S, [L.d], how), B = S.r[to]; if (hum) setHuman(S, to, true); if (to !== id) R.went = to; delete S.lost;
    if (name) B.akim = name; B.gen = 'hold'; B.money += 100 + L.money; S.u = S.u.filter(u => u.o !== to); for (let i = 0; i < n; i++) addUnit(S, to, i % 3 === 2 ? 'art' : 'inf', L.d);
    endWars(S, to); for (const b of alive(S)) if (b !== to) S.truce[key(to, b)] = S.day + 365; // год никто не нападает
    if (trib) B.trib = { to: h, k: trib, e: S.day + LOW.trib };
    wayAgain(S, to, h);
    (S.ask || (S.ask = [])).push({ id: S.oid++, r: to, d: L.d, k: 'fate', e: S.day + 180 }); recompute(S); return to;
  }
  // где теперь сидит игрок: он мог уйти в новую область не своей командой, а решением хозяина
  const seat = (S, id) => { const R = S.r[id]; return R && !R.alive && R.went && S.r[R.went] ? R.went : id; };
  const mine = (S, id, how, trib) => { const to = breakFree(S, id, how, trib); return Object.assign(yes(`Теперь ты аким: ${S.r[to].n}`), { region: to }); };

  function lowAskWhy(S, id) {
    const L = S.r[id].low; if (L.req) return 'Хозяин ещё думает'; if (L.days < LOW.days) return `Нужно три года в должности, осталось ${LOW.days - L.days} дн.`; if (!(L.sup > LOW.sup)) return `Нужна поддержка выше ${LOW.sup}%`;
    if ((L.nx || 0) > S.day) return `Просить снова можно через ${L.nx - S.day} дн.`; if (S.r[L.h].out) return 'Область сейчас без власти'; return own(S, L.h).length < 2 ? 'Это последний район области' : '';
  }
  const lowRiseWhy = (S, id) => { const L = S.r[id].low; return L.no === undefined ? 'Сначала попроси по-хорошему' : L.req ? 'Хозяин ещё думает' : !(L.sup > LOW.sup) ? `Нужна поддержка выше ${LOW.sup}%` : S.r[L.h].out ? 'Область сейчас без власти' : own(S, L.h).length < 2 ? 'Это последний район области' : ''; };
  function lowNo(S, id, who) { const L = S.r[id].low; delete L.req; L.no = S.day; L.nx = S.day + LOW.again; S.of = S.of.filter(o => !isLowOffer(o) || o.a !== id && o.b !== id); log(S, who === 'me' ? `${D0[L.d].n}: условия хозяина отклонены` : `${nm(S, L.h)}: району ${D0[L.d].n} отказано в независимости`, 'w', [id, L.h]); }
  function lowTerms(S, id, k) { const L = S.r[id].low; S.of = S.of.filter(o => !isLowOffer(o) || o.a !== id); offer(S, 'terms', L.h, id, { k }); }
  // ИИ-хозяин отвечает по характеру: заботливый чаще отпускает, расчётливый просит дань, жёсткий отказывает
  function lowJudge(S, id) {
    const L = S.r[id].low, k = hostKind(S, L.h), v = { soft: 20, trade: 0, hard: -30 }[k] + (L.sup - LOW.sup) * .8 + (enemies(S, L.h).length ? 15 : 0) - value(L.d) * .5 + rnd(S) * 20 - 10;
    if (v > 10) return 'yes'; if (v > -20) { lowTerms(S, id, k === 'trade' ? 20 : 10); return 'terms'; } lowNo(S, id); return 'no';
  }
  function answerLow(S, id, o, c) {
    const p = o.t === 'indep' ? o.a : o.b, L = S.r[p].low; if (!L || !lowLive(S, o)) return no('');
    if (o.t === 'terms') { if (c.y) { const e = own(S, L.h).length < 2; return e ? no('Это последний район области') : mine(S, p, 'free', o.k); } lowNo(S, p, 'me'); return yes('Условия отклонены'); }
    if (c.y) { if (own(S, id).length < 2) return no('Это последний район области'); return yes(`${S.r[breakFree(S, p, 'free')].n} создана`); }
    if (c.k) { lowTerms(S, p, c.k); return yes('Условия отправлены'); } lowNo(S, p); return yes('Отказано. Район может восстать');
  }
  // команды выбывшего игрока; всё остальное ему недоступно
  function lowCmd(S, id, c) {
    if (!isHum(S, id)) return no('Область больше не играет'); if (c.t === 'heir') return heir(S, id, c.b); if (c.t === 'lowpick') return has(S.d, c.d) ? lowTake(S, id, String(c.d)) : no('');
    const L = S.r[id].low; if (!L) return no('Область больше не играет');
    if (c.t === 'lowbuild') { if (c.b !== 'fix' && c.b !== 'ext' && !has(DATA.buildings, c.b)) return no(''); const e = lowWhy(S, id, c.b), k = lowCost(S, id, c.b); if (e) return no(e); if (L.money < k) return no(`Нужно ${k} млрд ₸`); L.money -= k; L.q = { b: c.b, p: 0, k }; return yes(`${lowName(c.b)}: начали`); }
    if (c.t === 'lowstop') { if (!L.q) return no(''); L.money += Math.round(L.q.k * .8); L.q = null; return yes('Отменено, вернули 80%'); }
    if (c.t === 'lowask') {
      const e = lowAskWhy(S, id); if (e) return no(e); L.req = 1; log(S, `${D0[L.d].n} просит независимость`, 'i', [id, L.h]);
      if (isHum(S, L.h)) { offer(S, 'indep', id, L.h); return yes('Просьба отправлена хозяину'); }
      const a = lowJudge(S, id); return a === 'yes' ? mine(S, id, 'free') : a === 'terms' ? yes('Хозяин согласен, но ставит условие') : yes('Хозяин отказал. Можно ждать или поднять восстание');
    }
    if (c.t === 'lowrise') { const e = lowRiseWhy(S, id); return e ? no(e) : mine(S, id, 'rise'); }
    if (c.t === 'answer' && int(c.id, 0, S.oid)) return answer(S, id, c);
    return no('');
  }
  // что может хозяин
  const lowHost = (S, h, p, cd, key2) => { const R = S.r[h], L = S.r[p].low; return !L || L.h !== h ? 'Это не твой район' : (R.cd[cd + p] || 0) > S.day ? `Можно через ${R.cd[cd + p] - S.day} дн.` : key2[1] > R[key2[0]] ? `Нужно ${key2[0] === 'infl' ? 'влияния: ' + key2[1] : key2[1] + ' млрд ₸'}` : ''; };
  const lowCalmWhy = (S, h, p) => lowHost(S, h, p, 'calm', ['money', LOW.calm]), lowFireWhy = (S, h, p) => lowHost(S, h, p, 'fire', ['infl', LOW.fire]), lowProbeWhy = (S, h, p) => lowHost(S, h, p, 'probe', ['infl', LOW.probe]);
  function lowCalm(S, h, p) { const e = lowCalmWhy(S, h, p), R = S.r[h]; if (e) return no(e); const L = S.r[p].low; R.money -= LOW.calm; R.cd['calm' + p] = S.day + LOW.calmCd; L.sup = Math.max(0, L.sup - LOW.calmSup); caring(S, L.d, 30); S.d[L.d].loy = Math.min(100, S.d[L.d].loy + 5); log(S, `${R.s} раздаёт деньги району ${D0[L.d].n}: поддержка акима упала`, 'i', [h, p]); return yes('Люди довольны, поддержка акима упала'); }
  function lowFire(S, h, p) {
    const e = lowFireWhy(S, h, p), R = S.r[h], P = S.r[p]; if (e) return no(e); const L = P.low, d = L.d; R.infl -= LOW.fire; R.cd['fire' + p] = S.day + LOW.ban;
    lowDrop(S, p); P.carry = { days: L.days, money: Math.round(L.money / 2), sup: L.sup * .3 }; P.nextPick = S.day + LOW.repick; P.ban = { ...P.ban, [d]: S.day + LOW.ban }; S.d[d].loy = Math.max(0, S.d[d].loy - 15);
    log(S, `${R.s}: аким района ${D0[d].n} снят с должности`, 'w', [h, p]); return yes('Аким снят. Районом снова управляет человек области');
  }
  // тайная помощь друга
  const lowSendWhy = (S, a, p) => { const R = S.r[a], L = S.r[p].low; return !L || L.h === a ? 'Это твой район' : ally(S, a, L.h) ? 'Хозяин района наш союзник' : (R.cd['sec' + p] || 0) > S.day ? `Можно через ${R.cd['sec' + p] - S.day} дн.` : R.money < LOW.help ? `Нужно ${LOW.help} млрд ₸` : ''; };
  function lowSend(S, a, p) { const e = lowSendWhy(S, a, p), R = S.r[a]; if (e) return no(e); const L = S.r[p].low; R.money -= LOW.help; L.money += LOW.help; R.cd['sec' + p] = S.day + LOW.helpCd; (S.sec || (S.sec = [])).push({ id: S.oid++, a, p, h: L.h, m: LOW.help, d: S.day, e: S.day + 365 }); return yes('Деньги отправлены. Год хозяин может это раскрыть'); }
  const secFor = (S, r) => (S.sec || []).filter(s => s.a === r || s.p === r);
  function expose(S, s) { // раскрыли: что осталось, забирает хозяин
    const L = S.r[s.p].low, k = Math.min(L.money, s.m); S.sec = S.sec.filter(x => x !== s); L.money -= k; S.r[s.h].money += k; addRel(S, s.h, s.a, -25); S.r[s.a].threat += 4;
    log(S, `Раскрыта тайная помощь: ${nm(S, s.a)} платила району ${D0[L.d].n}`, 'w', [s.h, s.a, s.p]);
  }
  function lowProbe(S, h, p) { const e = lowProbeWhy(S, h, p), R = S.r[h]; if (e) return no(e); R.infl -= LOW.probe; R.cd['probe' + p] = S.day + LOW.probeCd; const s = (S.sec || []).find(s => s.p === p && s.h === h); if (s && rnd(S) < clamp(.6 + gm(R, 'spy') - gm(S.r[s.a], 'spy') * .9, .15, .95)) { expose(S, s); return yes(`Деньги шли отсюда: ${nm(S, s.a)}`); } return yes('Следов чужих денег не нашли'); }

  function lows(S) {
    if (S.sec && S.sec.length) S.sec = S.sec.filter(s => s.e > S.day && S.r[s.a].alive && S.r[s.p].low && S.r[s.p].low.h === s.h);
    for (const id in S.r) {
      const R = S.r[id], L = R.low; if (!L || R.alive) continue; const x = S.d[L.d];
      if (x.o !== L.h) { L.h = x.o; L.care = 0; L.sup = Math.max(5, L.sup - 10); delete L.req; delete L.no; delete L.nx; S.of = S.of.filter(o => !isLowOffer(o) || o.a !== id && o.b !== id); log(S, `${D0[L.d].n}: у района новый хозяин, ${nm(S, x.o)}`, 'w', [id, x.o]); }
      L.days++; L.money += lowInc(S, id);
      if (L.q && !x.bt && ++L.q.p >= lowTime(L.q.b)) { const b = L.q.b; L.q = null; if (b === 'fix') { L.sup = Math.min(100, L.sup + lowGain(S, id, b)); L.fixN = (L.fixN || 0) + 1; x.loy = Math.min(100, x.loy + 3); log(S, `${D0[L.d].n}: ремонт и пособия, люди довольны`, 'b', [id]); } else if (b === 'ext') { L.sup = Math.min(100, L.sup + lowGain(S, id, b)); x.ext = Math.min(EXT.max, (x.ext || 0) + 1); log(S, `${D0[L.d].n}: район вырос, мест под стройку +${EXT.add}`, 'b', [id]); } else if ((x.b[b] || 0) < maxOf(S, L.d, b)) { L.sup = Math.min(100, L.sup + lowGain(S, id, b)); x.b[b] = (x.b[b] || 0) + 1; log(S, `Построено: ${DATA.buildings[b].n.toLowerCase()}, ${D0[L.d].n}`, 'b', [id]); } }
      if (L.req && !S.of.some(o => isLowOffer(o) && (o.a === id || o.b === id))) lowNo(S, id); // молчание хозяина — тоже отказ
      if (S.day % 30) continue;
      L.sup = clamp(L.sup + lowRate(S, id) / 12, 0, 100); L.care *= .94;
      const h = L.h, H = S.r[h], k = hostKind(S, h); if (H.out) continue;
      for (const s of (S.sec || []).filter(s => s.p === id)) if (rnd(S) < (k === 'hard' ? .06 : .03)) expose(S, s);
      for (const a of R.pals || []) if (S.r[a].alive && !isHum(S, a) && rel(S, a, h) < 40 && S.r[a].money > 180 && rnd(S) < .05) lowSend(S, a, id); // союзники по старой памяти
      if (k === 'hum') continue;
      const ask = S.of.find(o => o.t === 'indep' && o.a === id); if (ask) { if (lowJudge(S, id) === 'yes') breakFree(S, id, 'free'); continue; } // хозяин-игрок ушёл, решает ИИ
      if (k !== 'hard' && L.care < 40 && L.sup > (k === 'soft' ? 25 : 45) && H.money > 150 && rnd(S) < (k === 'soft' ? .07 : .05)) lowCalm(S, h, id);
      else if (k === 'hard' && L.sup > 50 && !L.req && H.infl > 80 && rnd(S) < .02) lowFire(S, h, id);
    }
  }

  // ---------- режим «из района» ----------
  // Игрок начинает акимом одного района. Сначала он борется со своей областью, взял её центр — вся область его, и дальше идёт обычная игра.
  // S.way — признак режима. У района-соперника S.r[id].way: h — область, с которой он борется, cap — её центр, land — все её районы,
  // n — заметность 0–100 (от неё зависит, что делает область), dem — когда область может требовать снова, pull — сколько набрал каждый соседний район на пути к нам.
  // У самой области siege — кто с ней борется. Пока борьба идёт, чужие в неё не вмешиваются, а район не воюет ни с кем, кроме своей области.
  const WAY = { min: 6, share: .4, needMin: 3, needMax: 6, base: 2, brig: 3, money: 150, grant: .35, mp: 8, mpDay: .012, loy: 35, dem: 35, press: 60, war: 90, demCd: 540, calmPay: 25, calmSoft: 12, soft: 20, talk: 25, help: 40, wooCd: 90, talkUp: 10, helpUp: 16, join: 8, truce: 180, start: [1460, 1095, 730, 545], rate: [.6, 1, 1.25, 1.5], sent: [1, 2, 3, 5], spirit: [.45, .4, .3, .2] };
  const inWay = (S, id) => !!(S.r[id].way || S.r[id].siege);
  const locked = (S, a, b) => (inWay(S, a) || inWay(S, b)) && !(S.r[a].siege === b || S.r[b].siege === a);
  const lockedT = (S, id) => S.r[id].way ? 'Районом можно бороться только со своей областью. Сначала возьми её центр' : 'Там идёт борьба за область, чужих не пускают';
  const wayBase = (y, d) => { const m = DATA.scenarios.find(s => s.y === y).merge, r = D0[d].r; return m[r] || r; };
  // за какие районы можно начать: { область: [районы без центра] }. Слишком маленьких областей здесь нет: захватывать было бы нечего
  function wayAreas(y) {
    const i = DATA.scenarios.find(s => s.y === y).i, o = {}; for (const d of DATA.districts) { const r = wayBase(y, d.id); (o[r] || (o[r] = [])).push(d.id); }
    for (const r in o) { const c = i < 2 && DATA.capOld[r] || DATA.regions[r].cap; if (o[r].length < WAY.min) delete o[r]; else o[r] = o[r].filter(d => d !== c); }
    return o;
  }
  // сложность старта: 0 лёгкий, 1 средний, 2 трудный. Смотрим на людей, недра и землю
  const wayPow = d => value(d) + D0[d].food * .8 + D0[d].water * .4, wayHard = d => { const v = wayPow(d); return v >= 7.5 ? 0 : v >= 5 ? 1 : 2; };
  const wayNeed = W => clamp(Math.round(W.land.length * WAY.share), WAY.needMin, WAY.needMax); // со скольких районов открывается путь к центру
  const wayShut = (S, id, d) => { const W = S.r[id].way; return !!W && d === W.cap && own(S, id).length < wayNeed(W); };
  const wayShutT = (S, id) => `К центру области пробьёмся, когда соберём районов: ${wayNeed(S.r[id].way)}. Сейчас ${own(S, id).length}`;
  // большая часть войск области стоит на внешних границах; против нас столько бригад, чем больше районов она потеряла, тем больше снимает оттуда
  const waySent = (S, id) => { const p = S.r[id].siege; return p ? Math.round(WAY.sent[S.diff] + S.r[p].way.land.length / 8 + (own(S, p).length - 1) * .6) : 40; };
  const wayNear = (S, id, d) => S.d[d].o === S.r[id].way.h && M.nb[d].some(n => S.d[n].o === id);

  function wayEnroll(S, id, h, land) {
    const R = S.r[id]; S.way = 1; R.way = { h, cap: S.r[h].cap, land, n: 0, dem: 0, pull: {} }; S.r[h].siege = id;
    if (S.r[h].bloc) leaveBloc(S, h); for (const b of alive(S)) if (war(S, h, b) && b !== id) peace(S, h, b, 'white');
    R.s = D0[S.r[id].cap].n; R.n = /район/i.test(R.s) ? R.s : `Район ${R.s}`;
    const us = unitsOf(S, h), k = cap(S, h); us.sort((a, b) => (b.d === R.way.cap) - (a.d === R.way.cap)).slice(k).forEach(u => u.dead = 1); S.u = S.u.filter(u => !u.dead);
  }
  function wayStart(S, d) {
    const h = S.d[d] && S.d[d].o, A = wayAreas(S.y0); if (!h || !A[h] || !A[h].includes(d) || S.r[h].siege) throw new Error('Район не подходит: ' + d);
    const land = own(S, h), id = secede(S, [d], 'free'), R = S.r[id], C = S.d[S.r[h].cap]; S.log.pop(); S.hist.pop();
    delete S.truce[key(id, h)]; S.rel[key(id, h)] = 0; delete R.by0; wayEnroll(S, id, h, land); C.b.base = Math.max(WAY.base, C.b.base || 0);
    S.u = S.u.filter(u => u.o !== id); for (let i = 0; i < WAY.brig; i++) addUnit(S, id, i % 3 === 2 ? 'art' : 'inf', d);
    // свет и вода с первого дня: у области они были общие
    for (const [b, a, z] of [['tec', 'enS', 'enD'], ['aqua', 'waS', 'waD']]) for (let k = 0; k < 3; k++) { const f = econ(S, id, tally(S)[id]); if (f[a] >= f[z] * 1.05 || (S.d[d].b[b] || 0) >= DATA.buildings[b].max) break; S.d[d].b[b] = (S.d[d].b[b] || 0) + 1; }
    S.hum.push(id); R.gen = 'man'; R.adv = 0; R.mp = WAY.mp; R.money = WAY.money; R.infl = 40; recompute(S); const T = tally(S); for (const x of [id, h]) S.r[x].f = econ(S, x, T[x]); R.v0 = regVal(S, id);
  }
  // район вернул себе свободу после поражения: борьба с той же областью начинается заново
  function wayAgain(S, id, h) {
    const d = S.r[id].cap; if (!S.way || !isHum(S, id) || !S.r[h].alive || h !== wayBase(S.y0, d) || S.r[h].siege || S.r[h].way || isHum(S, h)) return;
    const land = [...own(S, h), d]; if (land.length >= WAY.min) wayEnroll(S, id, h, land);
  }

  // сколько заметности прибавится за год
  function wayRise(S, id) {
    const n = own(S, id).length, q = strength(S, id) / Math.max(15, strength(S, S.r[id].way.h));
    return (6 + 9 * (n - 1) + 16 * clamp(q - .4, 0, 1.5)) * WAY.rate[S.diff];
  }
  // насколько за год к нам приблизится соседний район: сравниваем, как живут у нас и у них
  function wayPull(S, id, d) {
    const R = S.r[id], W = R.way, H = S.r[W.h], ds = own(S, id), isCap = d === W.cap; if (isCap && ds.length < Math.max(wayNeed(W), W.land.length / 2)) return 0;
    const my = ds.reduce((a, q) => a + life(S, q), 0) / ds.length, v = (my - life(S, d)) * .9 + (R.happy - H.happy) * .4 + Math.max(0, (S.d[d].g || 0) - 20) * .25;
    return clamp(v, -15, 35) * (isCap ? .5 : 1);
  }
  const wooGain = (S, id, d, k) => Math.round((k === 'talk' ? WAY.talkUp * DATA.chars[charOf(S, d)].s : WAY.helpUp * DATA.chars[charOf(S, d)].m) * (d === S.r[id].way.cap ? .5 : 1));
  function wooWhy(S, id, d, k) {
    const R = S.r[id], W = R.way; if (!W) return 'Область уже наша'; if (!wayNear(S, id, d)) return 'Район с нами не граничит'; if (war(S, id, W.h)) return 'Идёт война, не до разговоров';
    if (d === W.cap && own(S, id).length < Math.max(wayNeed(W), W.land.length / 2)) return 'Центр заговорит с нами, когда у нас будет половина районов';
    if ((R.cd['woo' + d] || 0) > S.day) return `Можно через ${R.cd['woo' + d] - S.day} дн.`; if (k === 'talk' && R.infl < WAY.talk) return `Нужно влияния: ${WAY.talk}`; if (k === 'help' && R.money < WAY.help) return `Нужно ${WAY.help} млрд ₸`; return '';
  }
  function woo(S, id, d, k) {
    const e = wooWhy(S, id, d, k), R = S.r[id]; if (e) return no(e); const W = R.way; if (k === 'talk') R.infl -= WAY.talk; else { R.money -= WAY.help; S.d[d].loy = Math.min(100, S.d[d].loy + 3); }
    R.cd['woo' + d] = S.day + WAY.wooCd; W.pull[d] = (W.pull[d] || 0) + wooGain(S, id, d, k); W.n = Math.min(100, W.n + 2);
    if (W.pull[d] >= 100) { wayJoin(S, id, d); return yes(`${D0[d].n} теперь с нами`); } return yes(k === 'talk' ? `${D0[d].n}: аким нас выслушал` : `${D0[d].n}: помощь дошла до людей`);
  }
  function wayJoin(S, id, d) { // район переходит сам, без боя
    const R = S.r[id], W = R.way, x = S.d[d], h = x.o; calm(S, d); x.o = id; delete x.pre; x.loy = Math.max(60, x.loy); delete W.pull[d]; S.r[h].q = S.r[h].q.filter(p => p.d !== d); S.dirty = 1;
    log(S, `${D0[d].n} без боя переходит на сторону района ${R.s}`, 'v', [id, h]); if (d === W.cap) return wayWin(S, id);
    W.n = Math.min(100, W.n + WAY.join); addRel(S, id, h, -15); for (const u of S.u) if (u.d === d && u.o === h && !war(S, id, h)) { home(S, u); u.path = []; u.p = 0; }
  }
  function wayWin(S, id) { // центр взят: вся область наша, район становится ею
    const R = S.r[id], W = R.way, h = W.h, H = S.r[h]; delete R.way; delete H.siege;
    unitsOf(S, h).forEach((u, i) => { if (i % 2 === 0) { u.o = id; u.path = []; u.p = 0; u.r = 0; u.org = Math.min(u.org, 40); } }); // половина гарнизона переходит к победителю
    for (const g of GOODS) R[g] += H[g] * .5; for (const t in R.tech) if (H.tech[t] > R.tech[t]) { R.tech[t] = H.tech[t]; if (R.res === t) R.sciP = 0; } if (R.res && R.tech[R.res] >= 5) R.res = null;
    const th = R.threat; annex(S, h, id); R.threat = th + 4;
    for (const d of W.land) if (S.d[d].o === id) { const x = S.d[d]; x.c = id; x.loy = Math.max(55, x.loy); delete x.back; }
    for (const u of S.u) if (u.o === id && S.d[u.d].o !== id) home(S, u);
    R.as = h; R.s = H.s; R.n = H.n; R.cap = W.cap; R.won = S.day; R.happy = Math.max(50, R.happy); for (const b of alive(S)) if (b !== id) S.truce[key(id, b)] = S.day + WAY.truce;
    recompute(S, id); S.hist.push([S.day, `${D0[id.slice(1)].n}: район возглавил область (${H.s})`]); log(S, `${H.n}: новая власть. Областью теперь управляет ${D0[id.slice(1)].n}`, 'h', [id]); S.dirty = 1;
  }

  // область требует: [ответ, цена]
  const wayOpts = (S, id) => [['gold', Math.round(50 * evK(S, id))], ['soft', 0], ['hard', 0]];
  function wayReply(S, a, k, c) {
    const R = S.r[a.r], W = R.way, end = () => S.ask = S.ask.filter(q => q !== a); if (!W) { end(); return yes(''); }
    if (k === 'gold') { if (R.money < c) return no(`Нужно ${c} млрд ₸`); end(); R.money -= c; S.r[W.h].money += c; W.n = Math.max(0, W.n - WAY.calmPay); addRel(S, a.r, W.h, 10); return yes('Область получила деньги и пока успокоилась'); }
    if (k === 'soft') { if (R.infl < WAY.soft) return no(`Нужно влияния: ${WAY.soft}`); end(); R.infl -= WAY.soft; W.n = Math.max(0, W.n - WAY.calmSoft); return yes('Область нам поверила. Надолго ли?'); }
    end(); W.n = Math.min(100, W.n + 15); addRel(S, a.r, W.h, -20); R.happy = Math.min(100, R.happy + 4); for (const d of W.land) if (wayNear(S, a.r, d) && d !== W.cap) W.pull[d] = Math.min(99, (W.pull[d] || 0) + 8); return yes('Люди гордятся нами, соседние районы это заметили');
  }
  function ways(S) {
    if (!S.way || S.day % 30) return;
    for (const id of alive(S)) {
      const R = S.r[id], W = R.way; if (!W) continue; const h = W.h, H = S.r[h], fight = war(S, id, h);
      for (const d in W.pull) if (S.d[d].o !== h) delete W.pull[d];
      if (fight) { W.n = Math.max(50, W.n - 2); continue; } // после войны область помнит обиду, но начинает не с нуля
      W.n = clamp(W.n + wayRise(S, id) / 12, 0, 100);
      for (const d of W.land) { if (R.way !== W || !wayNear(S, id, d)) continue; W.pull[d] = Math.max(0, (W.pull[d] || 0) + wayPull(S, id, d) / 12); if (W.pull[d] >= 100) wayJoin(S, id, d); }
      if (R.way !== W) continue;
      const quiet = pact(S, id, h) || truce(S, id, h);
      if (W.n >= WAY.dem && S.day >= W.dem && !quiet) { W.dem = S.day + WAY.demCd; const a = { id: S.oid++, r: id, d: R.cap, k: 'bow', e: S.day + 180 }; (S.ask || (S.ask = [])).push(a); if (!isHum(S, id)) aiReply(S, a); }
      if (W.n >= WAY.press && !sanc(S, h, id) && !quiet) { S.sanc[h + '>' + id] = 1; delete S.trade[key(id, h)]; addRel(S, id, h, -15); R.tm.push({ k: 'happy', v: -4, e: S.day + 365 }); recompute(S, id); log(S, `${H.n} давит на район ${R.s}: санкции, проверки, перекрытые дороги`, 'w', [id, h]); }
      else if (W.n < WAY.press - 20 && sanc(S, h, id)) { delete S.sanc[h + '>' + id]; log(S, `${H.n}: санкции с района ${R.s} сняты`, 'p', [id, h]); }
      if (W.n >= WAY.war && !quiet && S.day >= WAY.start[S.diff]) declare(S, h, id);
    }
  }

  // ---------- стартапы студентов ----------
  // Университет 2-го уровня раз в пару лет приносит идею. Заплатил — через год добыча товара выше навсегда, либо стартап прогорел.
  // R.su: nx — день следующей идеи, want — какой товар заказали, run — что сейчас в работе (up — расширение),
  // ok — ступень по каждому товару, одна ступень +10%. Ступень даёт удачный стартап (дёшево, но с риском) или расширение (дорого, зато наверняка).
  // Прогорит или нет, решается в последний день: по сети заранее не подсмотреть.
  const SU = { uni: 2, gain: .1, max: 3, fail: .25, t: 365, wait: 60, back: 3, min: 10, grow: [0, 5, 7], gt: 180 };
  const suHome = (S, id) => own(S, id).filter(d => (S.d[d].b.uni || 0) >= SU.uni);
  const suWorth = (S, id, g) => (S.r[id].f[g] || 0) * SU.gain * 365 * PRICE[g]; // сколько прибавка даст за год по обычной цене
  // чему студенты могут помочь: товар уже добывают, и предел удачных стартапов не достигнут
  const suBusy = (S, id, g) => (((S.r[id].su || {}).run) || []).filter(x => x.g === g).length + (S.ask || []).filter(a => a.r === id && a.k === 'start' && a.g === g).length;
  const suStep = (S, id, g) => (((S.r[id].su || {}).ok) || {})[g] || 0;
  const suCan = (S, id, g) => suWorth(S, id, g) >= 1 && suStep(S, id, g) + suBusy(S, id, g) < SU.max;
  const suGoods = (S, id) => GOODS.filter(g => suCan(S, id, g));
  // расширение: сколько стоит следующая ступень (в годах прибавки, с округлением до 5) и почему нельзя
  const growCost = (S, id, g) => Math.max(SU.min * 2, Math.round(suWorth(S, id, g) * (SU.grow[suStep(S, id, g)] || 0) / 5) * 5);
  function growWhy(S, id, g) { const n = suStep(S, id, g); if (!n) return 'Сначала нужен удачный стартап'; if (n >= SU.max) return 'Это предел'; if (suBusy(S, id, g)) return 'По этому товару уже идёт работа'; return ''; }
  function suGrow(S, id, g) {
    const e = growWhy(S, id, g), R = S.r[id]; if (e) return no(e); const k = growCost(S, id, g); if (R.money < k) return no(`Нужно ${k} млрд ₸`);
    R.money -= k; (R.su.run || (R.su.run = [])).push({ g, up: 1, e: S.day + SU.gt }); return yes(`Расширяем стартап: ${GNAME[g]}. Будет готово через полгода`);
  }
  function suWant(S, id, g) {
    const u = S.r[id].su || (S.r[id].su = {}); if (!g) { delete u.want; return yes('Следующая идея будет любой'); }
    if (!suCan(S, id, g)) return no(suStep(S, id, g) + suBusy(S, id, g) >= SU.max ? 'По этому товару предел' : 'Такого товара мы почти не добываем');
    u.want = g; return yes(`Студенты думают над темой: ${GNAME[g]}`);
  }
  function startups(S) {
    for (const id of alive(S)) {
      const R = S.r[id], u = R.su || (R.su = {});
      for (const x of (u.run || []).filter(x => S.day >= x.e)) {
        u.run = u.run.filter(y => y !== x);
        if (x.up) { u.ok[x.g] = Math.min(SU.max, u.ok[x.g] + 1); recompute(S, id); log(S, `Стартап расширен: ${GNAME[x.g]}, теперь +${Math.round(SU.gain * 100 * u.ok[x.g])}% к добыче`, 't', [id]); continue; }
        const T = DATA.startups[x.g][x.v];
        if (S.d[x.d].o !== id) log(S, `Стартап «${T.n}» закрылся: ${D0[x.d].n} больше не наш район`, 'n', [id]);
        else if (rnd(S) < SU.fail) log(S, `Стартап «${T.n}» прогорел: ${pick(S, DATA.startupFail)}`, 'n', [id]);
        else { u.ok = u.ok || {}; u.ok[x.g] = (u.ok[x.g] || 0) + 1; recompute(S, id); log(S, `Стартап «${T.n}» удался: ${GNAME[x.g]} +${SU.gain * 100}% к добыче`, 't', [id]); }
      }
      if (S.day % 10) continue;
      const ds = suHome(S, id); if (!ds.length) { delete u.nx; continue; }
      if (u.nx === undefined) { u.nx = S.day + 365 + Math.floor(rnd(S) * 365); continue; }
      if (S.day < u.nx) continue; u.nx = S.day + 600 + Math.floor(rnd(S) * 260);
      const gs = suGoods(S, id); if (!gs.length) continue;
      const g = gs.includes(u.want) ? u.want : pick(S, gs); delete u.want;
      const a = { id: S.oid++, r: id, d: pick(S, ds), k: 'start', g, v: Math.floor(rnd(S) * DATA.startups[g].length), c: Math.max(SU.min, Math.round(suWorth(S, id, g) * SU.back / 5) * 5), e: S.day + SU.wait };
      (S.ask || (S.ask = [])).push(a); if (!isHum(S, id)) aiReply(S, a);
    }
  }
  function fund(S, a, on) {
    const u = S.r[a.r].su, n = DATA.startups[a.g][a.v].n; if (!on) return yes(`Стартапу «${n}» отказали`);
    (u.run || (u.run = [])).push({ g: a.g, v: a.v, d: a.d, e: S.day + SU.t }); return yes(`Стартап «${n}» получил деньги. Итог через год`);
  }

  // ---------- события ----------
  function events(S) {
    const t = iso(S);
    DATA.events.forEach((E, i) => {
      if (E.d !== t || S.done[i]) return; S.done[i] = 1;
      if (i === DATA.events.findIndex(e => e.t === 'Новые области') && S.sc === 3) return;
      if (E.mk) for (const g in E.mk) { S.mk[g].a *= E.mk[g]; S.mk[g].p *= 1 + (E.mk[g] - 1) * .6; }
      for (const id of alive(S)) { if (E.all) fx(S, id, E.all, 1); if (E.hit && E.hit.includes(id)) fx(S, id, E.hitfx, evK(S, id)); if (E.r && !E.r.includes(id)) continue; give(S, id, 1, i); }
      S.hist.push([S.day, E.t]); log(S, E.t, 'h');
    });
    random(S);
  }
  // Случайные события: мелкие часто, крупные редко, катастрофа — одна на всю страну раз в несколько лет.
  const ODDS = { news: 1 / 75, choice: 1 / 150, big: 1 / 1400, doom: 1 / 2000 };
  function random(S) {
    if (S.day <= 40) return;
    const ids = alive(S);
    for (const id of ids) {
      if (rnd(S) < ODDS.news) happen(S, id, [0]);
      if (rnd(S) < ODDS.choice) happen(S, id, rnd(S) < .65 ? [1] : [2]);
      if (S.day > 365 && rnd(S) < ODDS.big) happen(S, id, [3]);
    }
    if (S.day > 730 && ids.length && rnd(S) < ODDS.doom) { const from = Math.floor(rnd(S) * ids.length); for (let k = 0; k < ids.length; k++) if (happen(S, ids[(from + k) % ids.length], [4])) break; }
  }
  // подходит ли событие этой области прямо сейчас; если да — в каком районе и с каким соседом
  function fits(S, id, E, month, nbs) {
    const R = S.r[id];
    if (E.m && !E.m.includes(month)) return null; if (E.r && !E.r.includes(id)) return null; if (E.nb && !nbs.length) return null;
    const w = enemies(S, id).length; if ((E.war && !w) || (E.peace && w)) return null;
    const val = k => k === 'energy' ? R.f.enR : k === 'water' ? R.f.waR : R[k];
    for (const k in E.low || {}) if (!(val(k) < E.low[k])) return null; for (const k in E.high || {}) if (!(val(k) > E.high[k])) return null;
    let ds = own(S, id); if (E.ter) ds = ds.filter(d => E.ter.includes(D0[d].ter)); if (E.need) ds = ds.filter(d => D0[d][E.need] > (E.need === 'water' ? 1 : 0)); if (E.has) ds = ds.filter(d => S.d[d].b[E.has]);
    return ds.length ? { ds } : null;
  }
  function happen(S, id, tiers) {
    const R = S.r[id], month = +iso(S).slice(5, 7), nbs = neighbours(S, id).filter(b => S.r[b].alive), seen = R.seen || (R.seen = []);
    const ok = []; DATA.random.forEach((E, i) => { if (!tiers.includes(E.tier) || seen.includes(i)) return; const f = fits(S, id, E, month, nbs); if (f) ok.push([i, f.ds]); });
    if (!ok.length) return false;
    const [i, ds] = pick(S, ok), E = DATA.random[i], x = pick(S, ds), foes = nbs.filter(b => !war(S, id, b)), n = E.nb && nbs.length ? pick(S, E.peace && foes.length ? foes : nbs) : null;
    seen.push(i); if (seen.length > 45) seen.shift();
    const k = evK(S, id), guarded = E.guard && own(S, id).includes(x) && S.d[x].b[E.guard] ? .5 : 1;
    if (E.hit) fx(S, id, E.hit, k, { x, n, soft: guarded });
    if (E.spill) for (const b of nbs) fx(S, b, E.spill, evK(S, b), {});
    if (E.all) for (const b of alive(S)) fx(S, b, E.all, 1, {});
    // о крупном узнаёт вся страна
    if (E.tier >= 3) { S.hist.push([S.day, `${E.t}: ${R.s}`]); log(S, `${E.t}. Пострадала область: ${R.s}`.replace('Пострадала область', E.tier === 4 && !E.hit ? 'Началось отсюда' : E.hit ? 'Пострадала область' : 'Где'), 'x', [id, ...nbs]); }
    else if (!E.o.length && isHum(S, id)) log(S, `${E.t}${E.has || E.ter ? ` (${D0[x].n})` : ''}. ${E.x}`, 'n', [id]);
    if (E.o.length) give(S, id, 0, i, { x, n, soft: guarded });
    return true;
  }
  function give(S, id, h, i, at) {
    if (isHum(S, id)) { S.ev.push(Object.assign({ id: S.oid++, r: id, h, i, d: S.day }, at)); return; }
    const E = (h ? DATA.events : DATA.random)[i], R = S.r[id]; const k = evK(S, id);
    const sc = E.o.map(([, o]) => worth(R, o, k).reduce((a, b) => a + b, 0) + rnd(S) * 14); fx(S, id, E.o[sc.indexOf(Math.max(...sc))][1], k, at || {});
  }
  // во что обойдётся и что даст вариант ответа, по частям
  const worth = (R, o, k) => [(o.money || 0) * k * (R.money < 60 ? 1.6 : .6), (o.happy || 0) * 6, (o.sci || 0) * .8, (o.infl || 0) * .8, (o.eco || 0) * 2, (o.food || 0) * .15, (o.fuel || 0) * .2, (o.metal || 0) * .2, (o.pop || 0) * 12, (o.mp || 0) * 6, (o.loy || 0) * .5, (o.nr || 0) * .5, o.nbr || 0, o.add ? 40 : 0, o.brk ? -40 : 0, o.mod ? 25 * Math.sign(o.mod[1]) : 0, o.rel ? o.rel[1] * .5 : 0];
  // Игрок отключил окна событий: ответ ждёт в запросах два месяца. Не ответил — берём самый безобидный вариант:
  // где меньше всего потерь, а при равных потерях где больше пользы
  const EVDAYS = 60, evDue = e => e.due ?? e.d + EVDAYS;
  function evSafe(S, e) {
    const E = (e.h ? DATA.events : DATA.random)[e.i], k = evK(S, e.r), v = E.o.map(([, o]) => { const w = worth(S.r[e.r], o, k); return [w.reduce((a, b) => a + Math.min(0, b), 0), w.reduce((a, b) => a + b, 0)]; });
    return v.reduce((best, x, i) => x[0] > v[best][0] || x[0] === v[best][0] && x[1] > v[best][1] ? i : best, 0);
  }
  function evDay(S) {
    for (const e of S.ev.filter(e => S.r[e.r].evq && S.day >= evDue(e))) { const E = (e.h ? DATA.events : DATA.random)[e.i], o = evSafe(S, e); if (cmd(S, e.r, { t: 'event', id: e.id, o }).ok) log(S, `Срок ответа вышел. ${E.t}: выбрано «${E.o[o][0]}»`, 'n', [e.r]); }
  }

  // ---------- победа ----------
  function shareOf(S, id) { let a = 0, t = 0; for (const c of S.co) { const v = coVal(S, c); t += v; a += v * (c.sh[id] || 0) / 100; } return a / t; }
  function progress(S, id) {
    const R = S.r[id], al = alive(S), bl = blocOf(S, id); let p = 0, t = 0; for (const d in S.d) { t += S.d[d].pop; const o = S.d[d].o; if (bl.includes(o)) p += S.d[d].pop; else if (bl.includes(S.r[o].lord)) p += S.d[d].pop * .5; } // подчинённые области считаются наполовину
    const others = al.filter(x => x !== id), calm = others.filter(x => ally(S, id, x) || pact(S, id, x)).length, tech = Object.values(R.tech).reduce((a, b) => a + b, 0);
    return { dom: p / t, domAll: others.every(x => bl.includes(x) || bl.includes(S.r[x].lord)), econ: shareOf(S, id), econD: R.vic.econ, calm, others: others.length, peaceD: R.vic.peace, tech, proj: R.vic.proj, projOn: !!R.vic.projOn, yrs: S.day / 365, caps: capsOf(S, id).length, capD: R.vic.caps || 0, khan: payers(S, id).length, khanN: khanNeed(S), khanD: R.vic.khan || 0 };
  }
  const NEED = { proj: 4000, dom: .75, econ: .5, econD: 1095, peaceD: 1095, years: 50 };
  // «Завоевание»: без науки и мира, рынок труднее, зато есть «Три столицы» (держать самому) и «Великий хан» (половина областей платит дань)
  const CONQ = { ...NEED, econ: .75, econD: 1825, capD: 730, khan: .5, khanMin: 3, khanD: 1095 }, CAPS = ['astana', '2', '145'];
  const conq = S => S.mode === 'conq', need = S => conq(S) ? CONQ : NEED, ways4 = S => conq(S) ? ['dom', 'econ', 'caps', 'khan'] : ['dom', 'econ', 'peace', 'tech'];
  const capsOf = (S, id) => CAPS.filter(d => S.d[d].o === id), payers = (S, id) => subs(S, id).filter(x => weight(terms(S, x)) > 0), khanNeed = S => Math.max(CONQ.khanMin, Math.ceil(alive(S).length * CONQ.khan));
  const score = (S, id) => { const R = S.r[id], f = R.f; return R.alive ? Math.round((f.pop || 0) / 12 + (f.net || 0) * 60 + Object.values(R.tech).reduce((a, b) => a + b, 0) * 12 + R.happy * 2 + R.eco + shareOf(S, id) * 800) : 0; };
  function victory(S) {
    const N = need(S), C = conq(S);
    for (const id of alive(S)) {
      const R = S.r[id], P = progress(S, id); R.vic.econ = P.econ >= N.econ ? R.vic.econ + 10 : 0;
      const quiet = !enemies(S, id).length && P.calm === P.others && R.happy >= 70 && R.eco >= 45 && S.day > 3650; R.vic.peace = quiet ? R.vic.peace + 10 : 0;
      if (C) { R.vic.caps = P.caps === CAPS.length ? (R.vic.caps || 0) + 10 : 0; R.vic.khan = P.khan >= P.khanN ? (R.vic.khan || 0) + 10 : 0; }
      if (S.win) continue;
      let w = null; if (P.domAll || P.dom >= N.dom) w = 'dom'; else if (R.vic.econ >= N.econD) w = 'econ'; else if (C) w = R.vic.caps >= N.capD ? 'caps' : R.vic.khan >= N.khanD ? 'khan' : null; else if (R.vic.peace >= N.peaceD && isHum(S, id)) w = 'peace'; else if (R.vic.projDone) w = 'tech';
      if (w) { S.win = { w, id, m: w === 'dom' ? blocOf(S, id).slice() : [id], d: S.day }; log(S, `Победа: ${S.win.m.map(x => nm(S, x)).join(', ')}`, 'v', S.win.m); }
    }
    if (!S.win && S.day >= NEED.years * 365) { const b = alive(S).sort((x, y) => score(S, y) - score(S, x))[0]; S.win = { w: 'score', id: b, m: [b], d: S.day }; }
  }

  // ---------- история для графиков в конце партии ----------
  // Раз в квартал по каждой области: очки, жители, доход, сила. Когда точек набирается много, оставляем каждую вторую,
  // чтобы долгая партия не раздувала сохранение и пересылку по сети.
  function sample(S) {
    const H = S.ser || (S.ser = { step: 90, t: [], v: {} }), n = H.t.length;
    if (n && H.t[n - 1] === S.day) return;
    for (const id in S.r) { const R = S.r[id], l = H.v[id] || (H.v[id] = Array(n).fill(null)); l.push(R.alive && R.f ? [score(S, id), Math.round(R.f.pop || 0), Math.round((R.f.net || 0) * 100) / 100, Math.round(strength(S, id))] : null); }
    H.t.push(S.day);
    if (H.t.length >= 60) { const thin = l => l.filter((_, i) => i % 2 === (l.length - 1) % 2); H.t = thin(H.t); for (const id in H.v) H.v[id] = thin(H.v[id]); H.step *= 2; }
  }

  // ---------- игрок отошёл или вернулся ----------
  function setHuman(S, id, on) {
    const R = S.r[id]; if (!R || isHum(S, id) === !!on) return;
    if (on) { S.hum.push(id); R.gen = R.keep ? R.keep.gen : 'man'; R.adv = R.keep ? R.keep.adv : 0; delete R.keep; }
    else {
      for (const e of S.ev.filter(e => e.r === id)) cmd(S, id, { t: 'event', id: e.id, o: 0 });
      for (const a of (S.ask || []).filter(a => a.r === id && a.k !== 'fate')) aiReply(S, a);
      for (const o of S.of.filter(o => o.b === id && !isLowOffer(o))) cmd(S, id, { t: 'answer', id: o.id, y: o.t === 'fall' });
      S.hum = S.hum.filter(x => x !== id); R.keep = { gen: R.gen, adv: R.adv }; R.gen = 'hold'; R.adv = 1;
      for (const s of (S.split || []).slice()) advance(S, s);
    }
    recompute(S, id);
  }

  // ---------- один день ----------
  function tick(S) {
    S.day++; events(S); dailyEcon(S); districts(S); lows(S); ways(S); startups(S); military(S); Missions.day(API, S); Neigh.day(API, S); Joint.day(API, S); if (S.day % 30 === 0) desert(S);
    if (S.day % 7 === 0) for (const k in S.rel) { const [a, b] = k.split('|'); if (!S.r[a] || !S.r[b]) continue; let t = (ally(S, a, b) ? 60 : 0) + (trade(S, a, b) ? 22 : 0) + (pact(S, a, b) ? 12 : 0) - (S.r[a].threat + S.r[b].threat) * .6; if (S.r[a].rival === b || S.r[b].rival === a) t -= 28; t += gm(S.r[a], 'charm') + gm(S.r[b], 'charm'); if (war(S, a, b)) t = -80; S.rel[k] += clamp(t - S.rel[k], -1, 1) * .55; }
    if (S.day % 7 === 0) { const al = alive(S); for (let i = 0; i < al.length; i++) for (let j = i + 1; j < al.length; j++) { const k = key(al[i], al[j]); if (S.rel[k] === undefined) S.rel[k] = 0; } for (const k in S.trade) { const [a, b] = k.split('|'); if (rel(S, a, b) < -30) { delete S.trade[k]; log(S, `Торговля прекращена: ${nm(S, a)} и ${nm(S, b)}`, 'd', [a, b]); } } }
    helpDay(S); evDay(S);
    for (const o of S.of.filter(o => o.t === 'fall' && o.e <= S.day)) if (S.r[o.a].alive && S.r[o.a].out && S.r[o.b].alive) { const P = planOf(S, o.b, o.a); if (P && P.goal === 'vassal' && !blocWhy(S, o.b, o.a)) vassal(S, o.a, o.b); else annex(S, o.a, o.b); } // победитель молчит: область присоединяется
    S.of = S.of.filter(o => o.e > S.day && (o.t === 'fall' || (isLowOffer(o) ? lowLive(S, o) : S.r[o.a].alive && S.r[o.b].alive)));
    for (const s of (S.split || []).slice()) if (S.day >= s.e) { autoPick(S, s); s.turn++; s.e = S.day + 30; advance(S, s); } // игрок молчит месяц — выбираем за него
    S.of = S.of.filter(o => o.t !== 'join' && o.t !== 'help' || war(S, o.a, o.foe)); breakDay(S); marches(S); musterDay(S); guards(S);
    if (S.marks && S.marks.length) S.marks = S.marks.filter(m => markLive(S, m));
    if (S.day % 10 === 0) victory(S);
    if (typeof AI !== 'undefined') AI.tick(S);
    const H = S.ser; if (!H || S.day - H.t[H.t.length - 1] >= H.step || S.win && S.win.d === S.day) sample(S);
  }
  const API = { MKE, MKX, mkF, mkPrep, BRK, liar, bound, soon, invited, conq, need, ways: ways4, CAPS, capsOf, payers, khanNeed, arrows, arrowOf, GO, goWhy, goTrim, tacWhy, tacHint, outlook, brief, arrowNow, aimPath, flankPlan, frontPlan, feintPlan, freeUnits, hike, busy, musters, musterWhy, musterPlan, musterIds, edge, loud, baits, spotFor, foesNear, FEINT, KEEP2, guardPlan, GLS, explain, HP, HPUR, isHelp, helpSend, helpFor, helpWorth, helpMax, helpWhy, helpMind, helpT, EXT, slotParts, extCost, extWhy, extBar, SPEC, SPK, suits, maxOf, specHint, specWhy, LOSS, FILL, FILLK, TAC, TACCD, tacK, terms, subs, termT, ransom, lordWhy, FREEDOM, TERMMAX, fairTerms, termWhy, yieldWhy, release, WAY, wayAreas, wayBase, wayHard, wayNeed, wayShut, wayRise, wayPull, wayNear, wooWhy, wooGain, inWay, locked, lockedT, LOW, FATE, fateOn, tribOn, lowAt, isLowOffer, lowDay, lowList, lowInc, lowCost, lowTime, lowName, lowWhy, lowRate, lowGain, lowForce, lowBrig, lowAskWhy, lowRiseWhy, lowCalmWhy, lowFireWhy, lowProbeWhy, lowSendWhy, hostKind, secFor, seat, unknown, UNKNOWN, HELP, rebels, judges, recogNeed, recogs, recogWhy, stirAt, heirs, needs, life, expect, mood, strong, lack, steps, akims, dakim, dev, charOf, askOpts, progs, PROGS, stepCost, stepWhy, FREE, freeWhy, secede, ASK, LEAVE, RISE, team, shares, splitPool, splitSize, M, D0, GOODS, PRICE, EVDAYS, evDue, evSafe, KEEP, NEED, MAXBLOC, AWARD, won, special, specials, blocMax, blocFull, blocWhy, init, create, tick, cmd, setHuman, iso, rnd, pick, alive, isHum, own, unitsOf, rel, addRel, war, enemies, ally, pact, truce, trade, sanc, nm, neighbours, log, recompute, focusList, focus, focusShut, focusReady, docWhy, ftime, gm, tally, econ, dyield, isCoOffer, coSides, askMax, coDealWhy, coVal, coInc, coOpen, coKind, coOut, coGet, coEco, coCut, coCount, coTax, resNeed, growPrice, CO_MAX, CO_STEP, buyPrice, sellPrice, LOAN, loanRate, loanLimit, mpCap, cap, slots, cost, slotsOf, used, canBuild, route, garrison, attack, defend, defendX, planOf, planShare, callWhy, GOALS, forecast, battleInfo, WIDTH, widthOf, dig, speed, value, regVal, strength, blocOf, blocStr, tradeCap, trades, warScore, consider, leader, offer, deal, dip, evK, shareOf, progress, score, passable, clamp, key, SU, suHome, resFar, mates, marksFor, suCan, suStep, suBusy, growCost, growWhy };
  return API;
})();
if (typeof module !== 'undefined') module.exports = Sim;
