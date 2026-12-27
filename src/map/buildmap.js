// «Карта стройки»: районы красятся по специализации, на них видно беды и ход стройки; выбранное здание подсвечивает, куда его ставить; «Что срочно».
// Цвета и значки рисует render.js по View.st.bm, который собирает sync().
const BuildMap = (() => {
  let u = null, all = false, ugP = 0, legOn = false; // легенда цветов спрятана за кнопкой
  const COL = { ind: '#b0653a', agro: '#93b04a', sci: '#5f7fcf', city: '#c48ab8', pow: '#e2b437', mil: '#8a5a5a' }, NONE = '#ece7d8', FAR = '#55666a', FIT = { best: '#e6b52c', ok: '#d5e4c4', no: '#8d9698' };
  const ICO = { ind: 'fact', agro: 'farm', sci: 'uni', city: 'market', pow: 'energy', mil: 'base' }, NICO = { home: 'home', water: 'water', road: 'road', work: 'users' }, NT = { home: 'нет жилья и школ', water: 'мало воды', road: 'плохие дороги', work: 'нет работы' };
  // что какую беду лечит
  const HEAL = { home: ['home', 'uni'], water: ['aqua'], road: ['road'], work: ['fact', 'farm', 'mine', 'oil', 'uni'] };
  const LG = { ind: 'Заводы', agro: 'Село', sci: 'Наука', city: 'Город', pow: 'Энергия', mil: 'Армия' };
  const on = () => View.st.mode === 'bld' && !!u && !!u.S && !!u.S.u && u.R && u.R.alive;
  const bad = d => { const n = Sim.needs(u.S, d); return Object.keys(n).filter(k => n[k] < .5).sort((a, b) => n[a] - n[b]); }; // беды района, худшая первой
  const heals = (d, b) => bad(d).find(k => HEAL[k].includes(b)), fits = (d, b) => Sim.suits(u.S, d, b) || !!heals(d, b);
  const RES = { farm: q => q.food >= 2, mine: q => q.metal + q.uran >= 2, oil: q => q.oil >= 2, tec: q => q.coal >= 2, aes: () => true };
  // куда ставить здание: best — лучшее место, ok — можно, no — нельзя; и почему
  function fit(d, b) {
    const S = u.S, e = Sim.canBuild(S, u.me, d, b); if (e) return ['no', e]; if (Sim.suits(S, d, b)) return ['best', `Подходит специализации: дешевле и сильнее на 15%`]; const h = heals(d, b); if (h) return ['best', `Решит беду: ${NT[h]}`]; if (RES[b] && RES[b](Sim.D0[d])) return ['best', 'Здесь для этого богатая земля'];
    return ['ok', 'Можно, но в другом месте пользы больше'];
  }
  const days = b => Math.max(1, Math.ceil(DATA.buildings[b].t / (1 + (u.R.m.build || 0))));
  function sync() {
    const st = View.st; if (!on()) { st.bm = null; return; } const S = u.S, o = {}, sl = Sim.slots(S, u.me), b = u.place;
    for (const d in S.d) { if (S.d[d].o !== u.me) { o[d] = { c: FAR, far: 1 }; continue; } const x = S.d[d], f = b ? fit(d, b) : null, i = u.R.q.findIndex(p => p.d === d), p = u.R.q[i]; o[d] = { c: f ? FIT[f[0]] : x.spec ? COL[x.spec] : NONE, sp: x.spec || '', ic: x.spec ? ICO[x.spec] : '', bad: bad(d).slice(0, 3).map(k => NICO[k]), hot: (x.g || 0) >= Sim.ASK, f: f && f[0], q: p ? { b: p.b, v: i < sl ? p.p / DATA.buildings[p.b].t : 0, n: u.R.q.filter(p => p.d === d).length } : null }; }
    st.bm = o;
  }
  const leg = () => u.place ? [['Лучшее место', FIT.best], ['Можно', FIT.ok], ['Нельзя', FIT.no]] : [...Object.keys(COL).map(k => [LG[k], COL[k]]), ['Не выбрана', NONE]];
  const legBtn = () => `<button class="legb${legOn ? ' on' : ''}" data-a="bmleg" aria-expanded="${legOn}">Что значат цвета</button>`;
  const SHORT = { farm: 'Ферма', aqua: 'Вода', tec: 'ТЭЦ', green: 'Ветер', aes: 'АЭС', fact: 'Завод', mine: 'Рудник', oil: 'Нефть', home: 'Жильё', uni: 'Вуз', road: 'Дороги', base: 'База' };
  function tip(d) {
    const S = u.S, x = S.d[d]; if (x.o !== u.me) return ''; const head = `<b class="h">${u.esc(Sim.D0[d].n)}</b><div class="who">${x.spec ? Sim.SPEC[x.spec][0] : 'Специализация не выбрана'}, мест занято ${Sim.used(S, d)} из ${Sim.slotsOf(S, d)}</div>`, b = u.place;
    if (b) { const [f, w] = fit(d, b), B = DATA.buildings[b], k = Sim.cost(S, u.me, 'b', b, d); return `<div class="dtip fct">${head}<div class="row2"><span class="pill ${f === 'best' ? 'good' : f === 'ok' ? 'mid' : 'bad'}">${f === 'best' ? 'Лучшее место' : f === 'ok' ? 'Можно' : 'Нельзя'}</span><span>${f === 'no' ? '' : `<b class="${k > u.R.money ? 'bad' : ''}">${k}</b> млрд ₸, ${days(b)} дн.`}</span></div><div class="row">${w}.</div>${f === 'no' ? '' : `<div class="row">${B.d}</div>`}</div>`; }
    const l = bad(d), q = u.R.q.filter(p => p.d === d), sl = Sim.slots(S, u.me); return `<div class="dtip">${head}${l.length ? `<div class="row bad">${u.up1(l.map(k => NT[k]).join(', '))}</div>` : '<div class="row good">Людям всего хватает</div>'}${q.map(p => `<div class="row">${DATA.buildings[p.b].n}: ${u.R.q.indexOf(p) < sl ? `ещё ${Math.max(1, Math.ceil((DATA.buildings[p.b].t - p.p) / (1 + (u.R.m.build || 0))))} дн.` : 'в очереди'}</div>`).join('')}<div class="row mut">Нажми, чтобы выбрать здание</div></div>`;
  }
  // самое срочное: беды районов и всей области, у каждой одно решение
  function urgent() {
    const S = u.S, R = u.R, f = R.f, own = Sim.own(S, u.me), L = [], can = b => own.filter(d => !Sim.canBuild(S, u.me, d, b) && !R.q.some(p => p.d === d && p.b === b)), top = b => can(b).map(d => [d, (Sim.suits(S, d, b) ? 3 : 0) + (heals(d, b) ? 2 : 0) + (RES[b] && RES[b](Sim.D0[d]) ? 2 : 0) + (Sim.D0[d].food && b === 'farm' ? Sim.D0[d].food : 0)]).sort((a, b) => b[1] - a[1])[0], add = (s, i, t, w, bs) => { for (const b of bs) { const q = top(b); if (q) return L.push({ s, i, t, w, b, d: q[0] }); } L.push({ s: s * .6, i, t, w }); };
    if (f.enD > f.enS) add(60 + 80 * (1 - f.enS / f.enD), 'energy', 'Не хватает света', `Нужно ${u.n1(f.enD)}, свои станции дают ${u.n1(f.enS)}. Встают заводы и падает быт.`, ['green', 'tec', 'aes']); if (f.waD > f.waS) add(60 + 80 * (1 - f.waS / f.waD), 'water', 'Не хватает воды', `Нужно ${u.n1(f.waD)}, есть ${u.n1(f.waS)}. Гибнет урожай.`, ['aqua']);
    const food = (f.food || 0) - (f.foodD || 0); if (food < 0) add(R.food < 200 ? 130 : 45, 'food', 'Едим больше, чем растим', `Каждый день минус ${u.n1(-food)} еды, в запасе ${u.n0(R.food)}.`, ['farm']);
    for (const d of own) for (const k of bad(d).slice(0, 1)) { const n = Sim.needs(S, d)[k], b = HEAL[k].find(b => !Sim.canBuild(S, u.me, d, b)), go = R.q.some(p => p.d === d && HEAL[k].includes(p.b)); if (go) continue; const g = S.d[d].g || 0; L.push({ s: (1 - n) * 30 + g * .9 + Math.min(25, S.d[d].pop / 40), i: NICO[k], t: `${Sim.D0[d].n}: ${NT[k]}`, w: g >= 5 ? `Обида уже ${u.n0(g)} из 100, со временем район захочет уйти.` : 'Пока терпят, но обида будет копиться.', b, d, no: b ? '' : Sim.canBuild(S, u.me, d, HEAL[k][0]) }); }
    const none = own.filter(d => !S.d[d].spec); if (none.length) L.push({ s: 34, i: 'dist', t: `Без специализации: ${none.length} ${u.plural(none.length, 'район', 'района', 'районов')}`, w: 'Первый выбор бесплатный, подходящие здания станут дешевле и сильнее.', d: none.slice().sort((a, b) => S.d[b].pop - S.d[a].pop)[0], sp: 1 });
    const seen = new Set(); return L.sort((a, b) => b.s - a.s).filter(x => { const k = x.b ? x.b + x.d : x.t; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 3);
  }
  const A = {
    bmap() { u.tab = null; u.mode('bld'); u.paint(1); View.focusOn(Sim.own(u.S, u.me), 1); }, bmall() { all = !all; u.paint(1); }, bmleg() { legOn = !legOn; u.paint(1); }, bmurg() { u.place = null; u.tab = 'build'; u.paint(1); },
    bmfix(d) { u.go({ t: 'build', d: d.k, b: d.v }); u.paint(1); }, bmsee(d) { u.tab = null; u.mode('bld'); u.sel(d.v); View.focusOn([d.v], 1.1); }
  };
  return { attach(x) { u = x; }, A, on, bad, NT, NICO, HEAL, heals, fits, fit, sync, leg, legBtn, get legOn() { return legOn; }, COL, ICO, SHORT, days, tip, urgent, get all() { return all; } };
})();
