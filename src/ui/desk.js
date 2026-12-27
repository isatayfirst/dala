// «Соседи»: дипломатический стол. Слева всегда список областей, справа дело выбранной: кто аким, договоры листами, помощь, стройка.
// Подписанный договор лежит на столе бумагой с печатью, неподписанный — пустым бланком с ответом, согласятся ли.
const Desk = (() => {
  let u = null, last = null, sub = 'rel', polP = 0, hq = { b: '', k: 'send', g: 'money', n: 40, p: '', sec: 0, loan: 0, id: 0 };
  const HGN = { money: 'Деньги', food: 'Еда', fuel: 'Топливо', units: 'Бригады' }, HPN = { '': 'в казну', eco: 'на стройку', food: 'на еду', fuel: 'на топливо', mil: 'на армию' };
  const nm = r => u.esc(u.S.r[r].s), col = r => DATA.regions[r].col, rel = r => Math.round(Sim.rel(u.S, u.me, r)), cls = v => v > 0 ? 'good' : v < 0 ? 'bad' : 'mut', mood = v => v >= 60 ? 'Дружба' : v >= 25 ? 'Тёплые отношения' : v > -15 ? 'Ровные отношения' : v > -50 ? 'Холодные отношения' : 'Вражда';
  const others = () => Sim.alive(u.S).filter(r => r !== u.me).sort((a, b) => Sim.rel(u.S, u.me, b) - Sim.rel(u.S, u.me, a)), cool = k => Math.max(0, (u.R.cd[k] || 0) - u.S.day), seen = r => (u.R.intel[r] || 0) > u.S.day || Sim.ally(u.S, u.me, r);
  const live = r => Net.online ? Net.card(r) : null, mine = () => u.offers();

  // ---------- метка области: силуэт её земли, у живого игрока фото с корочки ----------
  const shapes = new Map();
  function shape(r) {
    const ds = Sim.own(u.S, r), sig = ds.join(), c = shapes.get(r); if (c && c.sig === sig) return c.svg;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, d = ''; const rings = ds.length ? View.rings(r) : [];
    for (const q of rings) for (const [x, y] of q) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const w = Math.max(x1 - x0, y1 - y0) || 1, k = 60 / w, tol = 1.1, dx = (64 - (x1 - x0) * k) / 2, dy = (64 - (y1 - y0) * k) / 2;
    for (const q of rings) { let p = null, s = '', n = 0; for (const [x, y] of q) { const X = (x - x0) * k + dx, Y = (y - y0) * k + dy; if (p && Math.abs(X - p[0]) + Math.abs(Y - p[1]) < tol) continue; p = [X, Y]; s += `${n++ ? 'L' : 'M'}${X.toFixed(1)} ${Y.toFixed(1)}`; } if (n > 3) d += s + 'Z'; }
    const svg = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="${d}"/></svg>`; shapes.set(r, { sig, svg }); return svg;
  }
  const mark = (r, big) => { const c = big || live(r) ? live(r) : null; return `<i class="mk${c ? ' pht' : ''}${big ? ' big' : ''}" style="--c:${c ? u.esc(c.col) : col(r)}">${c ? Passport.face(c) : shape(r)}</i>`; };

  // ---------- список слева ----------
  const signs = r => { const { S, me } = u, l = []; if (Sim.war(S, me, r)) l.push(['army', 'war', 'Война']); else if (Sim.soon(S, me, r) || Sim.soon(S, r, me)) l.push(['army', 'war', 'Скоро война']); if (Sim.ally(S, me, r)) l.push(['users', 'al', S.r[r].lord === me ? 'Вассал' : 'Союз']); if (Sim.pact(S, me, r)) l.push(['dip', '', 'Мирный договор']); if (Sim.trade(S, me, r)) l.push(['market', '', 'Торговля']); if (Sim.sanc(S, r, me) || Sim.sanc(S, me, r)) l.push(['x', 'war', 'Санкции']); return l.slice(0, 3); };
  function roster(cur) {
    const { S, me } = u, al = others(), nb = Sim.neighbours(S, me), of = new Map(); for (const o of mine()) if (o.a !== me) of.set(o.a, (of.get(o.a) || 0) + 1);
    const row = r => { const v = rel(r), n = of.get(r), c = live(r); return `<button class="rr${r === cur ? ' on' : ''}${c ? ' hu' : ''}" data-a="who" data-v="${r}" ${r === cur ? 'aria-current="true"' : ''} title="${nm(r)}${c ? `, игрок ${u.esc(c.name)}` : ''}">${mark(r)}<b>${u.esc(u.brief(S.r[r].s))}${c ? `<small>${u.esc(c.name)}</small>` : ''}</b>${n ? `<em title="Ждёт ответа">${n}</em>` : ''}<span class="sgn">${signs(r).map(([i, c, t]) => `<i class="${c}" title="${t}">${u.ic(i)}</i>`).join('')}</span><span class="vl ${cls(v)}">${u.sg(v, u.n0)}</span></button>`; };
    // живой игрок-сосед стоит только среди соседей, остальные живые — отдельной группой; среди соседей живые первыми
    const hum = r => Sim.isHum(S, r), near = al.filter(r => nb.includes(r)).sort((a, b) => hum(b) - hum(a)), far = al.filter(r => !nb.includes(r));
    const part = (n, l) => l.length ? `<h3>${n}</h3>${l.map(row).join('')}` : '';
    return `<nav class="rstr${al.length > 20 ? ' many' : ''}" aria-label="Области">${part('Граничат с нами', near)}${part('Реальные игроки', far.filter(hum))}${part('Остальные', far.filter(r => !hum(r)))}</nav>`;
  }

  // ---------- дело области ----------
  const seal = (t, no) => `<svg class="seal${no ? ' no' : ''}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="40" class="t"/><text x="50" y="54">${t}</text></svg>`;
  function head(r) {
    const { S, me } = u, T = S.r[r], c = live(r), ak = DATA.akimRows(r, Sim.iso(S), T.akim), v = rel(r), my = Sim.strength(S, me), st = Sim.strength(S, r), why = Neigh.why(S, r, me), sum = Math.max(1, my + st);
    const chips = u.stat(r).replace(/<span[^>]*>(Аким: [^<]*|Торговля|Мирный договор|Союз|Ваши санкции)<\/span>/g, '');
    const facts = seen(r) ? [['Население', u.popT(T.f.pop || 0)], ['Казна', u.n0(T.money)], ['Доход в день', u.n2(T.f.total || T.f.net)], ['Еда', u.n0(T.food)], ['Топливо', u.n0(T.fuel)], ['Металл', u.n0(T.metal)], ['Быт', u.n0(T.happy)], ['Экология', u.n0(T.eco)]] : [['Население', u.popT(T.f.pop || 0)]];
    return `<header class="cvr">${c ? `<button class="fp" data-a="idcard" data-v="${r}" title="Открыть удостоверение целиком">${mark(r, 1)}</button>` : mark(r, 1)}
      <div class="ttl"><small>${c ? `Живой игрок${c.no ? `, удостоверение № ${u.esc(c.no)}` : ''}` : u.esc(DATA.regions[r].trait)}</small><h3>${u.esc(T.n)}</h3><p>${c ? `<b>${u.esc(c.name)}</b> <button class="lnk" data-a="idcard" data-v="${r}">Удостоверение</button>` : ak.map(([k, n]) => `${ak.length > 1 ? (k === 'Область' ? 'Аким области' : k) : 'Аким'} <b>${u.esc(n)}</b>`).join('<br>')}</p></div>
      <div class="rel"><p><span>${mood(v)}</span><b class="${cls(v)}">${u.sg(v, u.n0)}</b></p><div class="scl" title="От −100 до +100"><i style="left:${(v + 100) / 2}%"></i></div>${why ? `<small title="${why}">${[Neigh.label(S, r, me), why].filter(Boolean).join(': ')}</small>` : ''}</div>
      <div class="frc"><p><span>Армия</span><b>${u.n0(st)}</b><small>у нас ${u.n0(my)}</small></p><i style="--v:${st / sum * 100}%"></i></div>
      <dl>${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}${seen(r) || Sim.ally(S, me, r) ? '' : `<button class="lnk" data-a="deskspy" data-v="${r}">Разведать казну и склады</button>`}</dl>${chips ? `<div class="chips">${chips}</div>` : ''}</header>`;
  }
  // лист договора: подписан, можно предложить или нельзя
  function sheet(r, k, name, cost, terms, on, act, n) {
    const { S, me, R } = u; if (on) return `<article class="pap on"><h4>${name}</h4><p>${on}</p>${seal(k === 'ally' ? 'СОЮЗ' : 'ПОДПИСАН')}${act ? `<footer>${act}</footer>` : ''}</article>`;
    const hum = Sim.isHum(S, r), q = Sim.consider(S, k, me, r), sent = S.of.some(o => o.t === k && o.a === me && o.b === r), c = cool(k + r), max = q.why.find(x => x[1] <= -150), full = k === 'trade' && Sim.trades(S, me) >= Sim.tradeCap(S, me);
    const no = sent ? 'Ждём ответа' : full ? `Наш предел: ${Sim.tradeCap(S, me)}` : c ? `Снова через ${c} дн.` : R.infl < cost ? 'Мало влияния' : '', say = hum ? ['mut', 'Решит сам'] : q.s >= 0 ? ['good', 'Согласятся'] : q.s > -12 ? ['gold', 'Почти готовы'] : ['bad', 'Откажут'];
    const why = max ? `<li class="bad">${max[0]}</li>` : q.why.slice().sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, n).map(x => `<li><span>${x[0].split(':')[0]}</span><b class="${cls(x[1])}">${u.sg(x[1], u.n0)}</b></li>`).join('');
    return `<article class="pap"><h4>${name}</h4><p>${terms} Влияние ${cost}.</p>${hum ? seal('МЕСТО ПЕЧАТИ', 1) : `<ul title="${q.why.map(x => `${x[0]} ${u.sg(x[1], u.n0)}`).join(', ')}">${why}</ul>`}<footer>${no ? `<strong class="mut">${no}</strong>` : `<strong class="${say[0]}">${say[1]}</strong><button class="b s${hum || q.s >= 0 ? ' p' : ''}" data-a="dip" data-k="${k}" data-b="${r}">Предложить</button>`}</footer></article>`;
  }
  const deed = (at, i, n, d, off, c = '') => `<button class="dd ${c}" ${at} ${off ? 'disabled' : ''}>${u.ic(i)}<b>${n}</b><small>${off || d}</small></button>`;
  const dip = (r, k, i, n, d, c, off) => { const w = cool(k + r); return deed(`data-a="dip" data-k="${k}" data-b="${r}"`, i, n, d, off || (w ? `Снова через ${w} дн.` : ''), c); };
  // что предлагает сама эта область: отвечаем не уходя со стола
  function letter(r) { const l = mine().filter(o => o.a === r); if (!l.length) return ''; const o = l[0]; return `<div class="ltr"><p><b>${u.ofTitle(o).replace(`: ${nm(r)}`, '')}</b> <span>${u.ofText(o)}</span></p><div class="acts">${u.ofBtns(o).replace(/<button[^>]*data-a="who"[^>]*>.*?<\/button>/, '')}${l.length > 1 ? `<button class="b s" data-a="pg" data-t="dip" data-v="req">Ещё ${l.length - 1}</button>` : ''}</div></div>`; }
  const up = t => t.charAt(0).toUpperCase() + t.slice(1);
  const room = (deeds, ...more) => Math.max(1, 3 - (deeds > 3 ? 2 : 0) - more.filter(Boolean).length); // сколько причин показать на листе, чтобы стол не прокручивался
  function peace(r) {
    const { S, me, R } = u, T = S.r[r], al = Sim.ally(S, me, r), B = al && S.bloc[T.bloc], tr = Sim.trade(S, me, r), pa = Sim.pact(S, me, r), way = Sim.inWay(S, me) || Sim.inWay(S, r);
    let good = dip(r, 'visit', 'dip', 'Послать делегацию', 'Отношения +14. Влияние 15', '', R.infl < 15 ? 'Нужно 15 влияния' : '');
    if (!Sim.recogWhy(S, me, r)) good += dip(r, 'recog', 'op_lure', 'Признать область', `С ними +25, с прежней областью −15. Признали ${Sim.recogs(S, r)} из ${Sim.recogNeed(S, r)}`);
    if (Sim.rebels(S, r) && T.by0 !== me && !Sim.ally(S, me, T.by0)) good += dip(r, 'aid', 'help', 'Поддержать восстание', `${Sim.HELP} млрд ₸: деньги и бригада. Прежняя область обидится`);
    const lk = Object.keys(S.r).find(p => S.r[p].low && S.r[p].low.h === r); if (lk && !al) { const e = Sim.lowSendWhy(S, me, lk); good += deed(`data-a="lowhost" data-k="secret" data-b="${lk}"`, 'spy', 'Тайно помочь акиму', `${u.esc(Sim.D0[S.r[lk].low.d].n)}: ${Sim.LOW.help} млрд ₸. Если раскроют, отношения −25`, e); }
    let bad = ''; if (!al) { const sn = Sim.sanc(S, me, r), soon = Sim.soon(S, me, r), bl = T.bloc && S.bloc[T.bloc];
      bad = dip(r, 'sanc', 'market', sn ? 'Снять санкции' : 'Ввести санкции', sn ? 'Отношения станут лучше' : 'Товары −12%. Влияние 20', sn ? '' : 'red', !sn && R.infl < 20 ? 'Нужно 20 влияния' : '');
      if (!pa) bad += Sim.locked(S, me, r) ? deed('', 'army', 'Объявить войну', '', Sim.lockedT(S, me), 'red') : dip(r, 'war', 'army', 'Объявить войну', soon ? `Уже объявлена, начнётся через ${soon.e - S.day} дн.` : Sim.truce(S, me, r) ? `Перемирие ещё ${S.truce[Sim.key(me, r)] - S.day} дн., можно разорвать` : `Влияние 40${bl ? `. Вступится союз: ${bl.m.length - 1 > 2 ? `${bl.m.length - 1} обл.` : bl.m.filter(m => m !== r).map(nm).join(', ')}` : ''}`, 'red'); }
    const lt = letter(r), n = room((good + bad).split('<button').length - 1, !!lt);
    const sheets = sheet(r, 'trade', 'Торговля', 5, 'Каждый день доход обеим областям.', tr && 'Каждый день доход обеим областям.', '', n)
      + (al && !pa ? sheet(r, 'pact', 'Мир', 0, '', 'Союзники не воюют друг с другом.', '', n) : sheet(r, 'pact', 'Мир', 15, 'Два года без нападений.', pa && `Не нападаем друг на друга до ${u.dt(u.dayIso(S.pact[Sim.key(me, r)]), 1)}.`, pa && !al ? `<button class="b s" data-a="dip" data-k="break" data-b="${r}" title="Влияние 60, недоверие всех областей" ${cool('break' + r) ? 'disabled' : ''}>Разорвать <small>60 влияния</small></button>` : '', n))
      + (way && !al ? '<article class="pap"><h4>Союз</h4><p>Пока одна из сторон остаётся районом, союз заключить нельзя.</p></article>' : sheet(r, 'ally', 'Союз', 30, 'Общая оборона и общая победа.', al && (B ? `«${u.esc(B.n)}», областей: ${B.m.length}. Общая оборона и победа.` : 'Общая оборона и общая победа.'), B && B.lead === me ? `<button class="b s" data-a="dip" data-k="kick" data-b="${r}">Исключить</button>` : B && !R.lord ? `<button class="b s" data-a="dip" data-k="leave" data-b="${r}">Выйти из союза</button>` : '', n));
    return `${lt}<div class="shs">${sheets}</div><div class="dds">${good}${bad}</div>`;
  }
  function war(r) {
    const { S, me, R } = u, P0 = Sim.planOf(S, me, r), plan = Object.values(S.plans || {}).find(P => P.b === r && P.ds.length && (P.a === me || P.call.includes(me)));
    const tm = Sim.team(S, r, me), sh = tm.length > 1 ? Sim.shares(S, r, tm) : [], terms = (Sim.yieldWhy(S, r, me) ? '' : deed(`data-a="terms" data-k="demand" data-b="${r}"`, 'money', 'Потребовать дань', 'Останутся целыми, будут платить дань')) + (Sim.yieldWhy(S, me, r) ? '' : deed(`data-a="terms" data-k="yield" data-b="${r}"`, 'dip', 'Сдаться за дань', 'Останемся целыми, потом можно уйти'));
    const more = (plan ? deed(`data-a="planview" data-p="${plan.a}" data-f="${r}"`, 'region', 'План войны на карте', 'Кому какие районы достанутся') : '') + (R.bloc ? S.bloc[R.bloc].m.filter(m => m !== me && !Sim.war(S, m, r)).map(m => deed(`data-a="call" data-b="${m}" data-f="${r}"`, 'army', `Позвать: ${nm(m)}`, Sim.isHum(S, m) ? 'Живой игрок, решит сам' : 'Попросить вступить в войну', Sim.invited(S, me, m, r) ? 'Ждём ответа' : '')).join('') : '');
    const lt = letter(r), con = sh.some(v => v > 0), max = room((terms + more).split('<button').length - 1, lt, con);
    const ask = (k, n, d) => { const q = Sim.consider(S, k, me, r), hum = Sim.isHum(S, r), w = cool(k + r), y = hum ? ['mut', 'Решит сам'] : q.s >= 0 ? ['good', 'Согласятся'] : q.s > -12 ? ['gold', 'Почти готовы'] : ['bad', 'Откажут'];
      return `<article class="pap ask"><h4>${n}</h4><p>${d}</p>${hum ? seal('МЕСТО ПЕЧАТИ', 1) : `<ul title="${q.why.map(x => `${x[0]} ${u.sg(x[1], u.n0)}`).join(', ')}">${q.why.slice().sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, max).map(x => `<li><span>${x[0]}</span><b class="${cls(x[1])}">${u.sg(x[1], u.n0)}</b></li>`).join('')}</ul>`}<footer>${w ? `<strong class="mut">Снова через ${w} дн.</strong>` : `<strong class="${y[0]}">${y[1]}</strong><button class="b s${hum || q.s >= 0 ? ' p' : ''}" data-a="dip" data-k="${k}" data-b="${r}">Предложить</button>`}</footer></article>`; };
    return `${lt}<div class="shs">${ask('white', 'Вернуть всё', 'Занятые районы возвращаются хозяевам.')}${ask('keep', 'По фронту', 'Каждый остаётся при том, что занял.')}${ask('pay', 'Мир за выкуп', 'Они заплатят, мы вернём занятое.')}${P0 && P0.a === me && P0.ds.length ? ask('goal', 'Отдать цели войны', 'Районы, ради которых начали войну, наши.') : ''}</div>
      ${con ? `<div class="ctb" title="По долям делятся занятые районы"><b>Вклад в эту войну</b>${tm.map((x, i) => `<span>${mark(x)}${nm(x)} <b>${u.pc(sh[i])}</b></span>`).join('')}</div>` : ''}${terms || more ? `<div class="dds">${terms}${more}</div>` : ''}`;
  }

  // ---------- помощь ----------
  const hT = h => h.g === 'units' ? `${h.n} ${u.plural(h.n, 'бригада', 'бригады', 'бригад')} на год` : `${u.n0(h.n)} ${h.g === 'money' ? `млрд ₸ ${HPN[h.p || '']}` : h.g === 'food' ? 'еды' : 'топлива'}`;
  function aidRow(h) { const { S, me } = u, out = h.a === me, o = out ? h.b : h.a, my = out || h.b === me; return `<div class="aid">${mark(my ? o : h.a)}<b>${my ? (out ? 'Мы помогаем: ' : 'Нам помогает: ') + nm(o) : `${nm(h.a)} помогает: ${nm(h.b)}`}</b><small>${hT(h)}${h.sec ? ', тайно' : ''}. ${!h.st ? `Дойдёт через ${Math.max(1, h.t - S.day)} дн.` : h.g === 'units' ? `Служат ещё ${Math.max(0, h.e - S.day)} дн.` : h.rest > 0 ? `Долг: осталось ${u.n0(h.rest)}` : 'Дошло'}</small>${my && h.rest > 0 ? `<button class="b s" data-a="hlp" data-k="${out ? 'forgive' : 'refuse'}" data-i="${h.id}">${out ? 'Простить долг' : 'Не платить'}</button>` : out && h.g === 'units' && h.st ? `<button class="b s" data-a="hlp" data-k="back" data-i="${h.id}">Вернуть</button>` : ''}</div>`; }
  function aid(r) {
    const { S, me } = u; if (hq.b !== r) hq = { ...hq, b: r, id: 0 }; const give = hq.k === 'send', from = give ? me : r, to = give ? r : me, max = Sim.helpMax(S, from, hq.g), know = give || Sim.ally(S, me, r); if (give) hq.n = Math.max(0, Math.min(hq.n, max)); if (!give && hq.g === 'units') hq.n = Math.min(hq.n, 6);
    const e = hq.n < 1 ? give ? hq.g === 'units' ? 'Свободных бригад вне центра нет' : 'Сейчас отдать нечего' : 'Укажи, сколько' : give ? Sim.helpWhy(S, from, to, hq.g, hq.n) : '', st = hq.g === 'units' ? 1 : 10, foes = Sim.enemies(S, to).filter(f => f !== me);
    const seg = (n, k, l, half) => `<div class="frr${half ? ' hf' : ''}"><span>${n}</span><div class="seg">${l.map(([v, t]) => `<button data-a="hq" data-k="${k}" data-v="${v}" class="${String(hq[k]) === String(v) ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
    const own = Sim.helpFor(S, me).filter(h => h.a === me && h.b === r || h.b === me && h.a === r).reverse();
    const who = give ? seg('Кто узнает', 'sec', [[0, 'Открыто'], [1, 'Тайно']], 1) : '';
    return `<div class="frm">${hq.id ? `<p class="lead">Меняем условия: <b>${HGN[hq.g].toLowerCase()}</b></p>` : seg('Что делаем', 'k', [['send', 'Отправляем'], ['ask', 'Просим']], 1) + who + seg('Что', 'g', Object.entries(HGN))}
      <div class="frr hf"><span>Сколько</span><div class="hrow"><span class="stp"><button class="b s" data-a="hqn" data-v="${-st}" aria-label="Меньше">−</button><b>${u.n0(hq.n)}</b><button class="b s" data-a="hqn" data-v="${st}" aria-label="Больше">+</button></span>${give ? `<button class="b s" data-a="hqn" data-v="max" title="Всё, что можно отдать">Всё: ${u.n0(max)}</button>` : know ? `<span class="mut">могут дать ${u.n0(max)}</span>` : ''}</div></div>${hq.g === 'units' ? '' : seg('Условия', 'loan', [[0, 'Подарок'], [1, 'В долг']], 1)}${hq.id ? who : ''}
      ${hq.g === 'money' && !hq.id ? seg('На что', 'p', Object.entries(HPN).map(([k, n]) => [k, up(n)])) : ''}
      <div class="go1"><button class="b p" data-a="hqgo" ${e ? 'disabled' : ''}>${hq.id ? 'Отправить условия' : give ? hq.loan ? 'Предложить в долг' : 'Отправить' : 'Попросить'}</button>${hq.id ? '<button class="b" data-a="pg" data-t="dip" data-v="req">Назад к запросам</button>' : ''}<p class="note">${e ? `<span class="bad">${e}.</span> ` : ''}${hq.g === 'units' ? 'Бригады придут через 10 дней, служат год и вернутся. Их содержит получатель.' : hq.loan ? 'Вернут за два года с надбавкой 10%.' : 'Дойдёт за 10 дней. За 90 дней можно отдать четверть запаса.'} ${give && foes.length ? `${hq.sec ? 'Если раскроют, сильно обидятся' : 'Отношения испортятся'}: ${foes.slice(0, 3).map(nm).join(', ')}.` : ''}</p></div></div>${own.length ? `<div class="ars"><h4>Между нами сейчас${own.length > 1 ? '<button class="lnk" data-a="pg" data-t="dip" data-v="all">Показать всё</button>' : ''}</h4>${aidRow(own[0])}</div>` : ''}`;
  }

  // ---------- общие стройки ----------
  const jRow = j => { const { S, me } = u, J = Joint.T[j.k], o = Joint.other(j, me), h = Joint.hold(Sim, S, j); return `<div class="aid">${mark(o)}<b>${J.n}, ${nm(o)}</b><small>${h ? `<span class="bad">Стоит: ${u.esc(h)}</span>` : j.done ? `<span class="good">Работает: ${J.use}</span>` : `Ещё ${J.t - j.p} дн. Потом ${J.use}`}</small><button class="b s" data-a="jpquit" data-v="${j.id}" title="Отношения ухудшатся">Выйти</button>${j.done ? '' : u.bar(j.p, J.t)}</div>`; };
  function joint(r) {
    const { S, me } = u, my = Joint.of(S, me);
    return `<div class="shs">${Object.entries(Joint.T).map(([k, J]) => { const j = my.find(j => j.k === k && Joint.other(j, me) === r); if (j) { const h = Joint.hold(Sim, S, j); return `<article class="pap on"><h4>${J.n}</h4><p>${h ? `<span class="bad">Стоит: ${u.esc(h)}</span>` : j.done ? `Работает: ${J.use}.` : `Строим, ещё ${J.t - j.p} дн. Потом ${J.use}.`}</p>${j.done ? seal('РАБОТАЕТ') : u.bar(j.p, J.t)}<footer><button class="b s" data-a="jpquit" data-v="${j.id}" title="Отношения ухудшатся">Выйти из стройки</button></footer></article>`; }
      const sent = S.of.some(o => o.t === 'joint' && o.a === me && o.b === r), c = cool('jt' + r), e = Joint.why(Sim, S, me, r, k) || (sent ? 'Ждём ответа' : c ? `Спросить снова через ${c} дн.` : ''), hum = Sim.isHum(S, r), y = !e && !hum && Joint.mind(Sim, S, r, me, k).s >= 0;
      return `<article class="pap"><h4>${J.n}</h4><p>${up(J.use)} обеим областям.</p><ul><li><span>С каждого</span><b>${J.c} млрд ₸</b></li><li><span>Строить</span><b>${J.t} дн.</b></li></ul><footer>${e ? `<strong class="mut">${e}</strong>` : `<strong class="${hum ? 'mut' : y ? 'good' : 'bad'}">${hum ? 'Решит сам' : y ? 'Согласятся' : 'Откажут'}</strong><button class="b s${y || hum ? ' p' : ''}" data-a="jpgo" data-v="${k}" data-b="${r}">Предложить</button>`}</footer></article>`; }).join('')}</div><p class="note">Платят пополам, понемногу каждый день. Санкции и вражда замораживают стройку, война её рушит. Всего у нас строек: ${my.length} из ${Joint.MAX}.</p>`;
  }

  function file(r) {
    const { S, me } = u, w = Sim.war(S, me, r), near = Sim.neighbours(S, me).includes(r), T = w ? [['rel', 'Переговоры о мире']] : [['rel', 'Договоры'], ['aid', 'Помощь'], ['joint', 'Общая стройка']]; let k = w ? 'rel' : sub; if (k === 'joint' && !near) k = 'rel';
    return `<section class="file${w ? ' war' : ''}" style="--c:${(live(r) || {}).col || col(r)}">${head(r)}<nav class="ears" aria-label="Что делаем">${T.map(([v, n]) => `<button data-a="dsub" data-v="${v}" class="${k === v ? 'on' : ''}" ${v === 'joint' && !near ? 'disabled title="Строить можно только с соседом"' : ''}>${n}</button>`).join('')}</nav><div class="tb t-${k}">${w ? war(r) : k === 'aid' ? aid(r) : k === 'joint' ? joint(r) : peace(r)}</div></section>`;
  }

  // ---------- общие страницы ----------
  function pol() {
    const { S, me, R } = u, nb = Sim.neighbours(S, me), per = u.phone() ? 7 : 10, l = others().sort((a, b) => nb.includes(b) - nb.includes(a)), n = Math.max(1, Math.ceil(l.length / per)); polP = Math.max(0, Math.min(polP, n - 1));
    const ok = t => `<i class="ok1">${t}</i>`, q = (k, b, t, c) => { const w = cool(k + b), low = R.infl < c, y = ['trade', 'pact', 'ally'].includes(k) && !Sim.isHum(S, b) && Sim.consider(S, k, me, b).s; return `<button class="b s${y !== false && y >= 0 ? ' yes' : ''}" data-a="dip" data-k="${k}" data-b="${b}" ${w || low ? 'disabled' : ''} title="${w ? `Через ${w} дн.` : `Влияние ${c}${y === false ? '' : y >= 0 ? ', согласятся' : ', скорее откажут'}`}">${t}</button>`; };
    const row = b => { const w = Sim.war(S, me, b), al = Sim.ally(S, me, b), sn = Sim.sanc(S, me, b), v = rel(b); return `<div class="pr1"><button class="rr" data-a="who" data-v="${b}">${mark(b)}<b>${u.esc(u.brief(S.r[b].s))}</b><span class="vl ${cls(v)}">${u.sg(v, u.n0)}</span></button>${w ? `<button class="b s wide" data-a="who" data-v="${b}">Идёт война: переговоры о мире</button>` : `${Sim.trade(S, me, b) ? ok('Торгуем') : q('trade', b, 'Торговля', 5)}${Sim.pact(S, me, b) || al ? ok('Мир') : q('pact', b, 'Мир', 15)}${al ? ok('Союз') : Sim.inWay(S, me) || Sim.inWay(S, b) ? '<i></i>' : q('ally', b, 'Союз', 30)}${al ? '<i></i>' : q('sanc', b, sn ? 'Снять' : 'Санкции', sn ? 0 : 20)}${q('visit', b, 'Делегация', 15)}`}</div>`; };
    return `<section class="pgx pls"><h3>Все договоры<span>Золотая рамка: согласятся</span></h3><div class="ls">${l.slice(polP * per, polP * per + per).map(row).join('') || u.empty('dip', 'Других областей не осталось.')}</div>${n > 1 ? u.pager('dpp', polP, n) : ''}</section>`;
  }
  function bloc() {
    const { S, me, R } = u, B = R.bloc && S.bloc[R.bloc], rest = Object.values(S.bloc).filter(b => b.id !== R.bloc), mem = b => b.m.map(m => m === me ? `<span class="mb"><i class="mk" style="--c:${col(m)}">${shape(m)}</i>Мы${m === b.lead ? '<small>главный</small>' : ''}</span>` : `<button class="mb" data-a="who" data-v="${m}">${mark(m)}${u.esc(u.brief(S.r[m].s))}${m === b.lead ? '<small>главный</small>' : ''}</button>`).join(''), pow = b => u.n0(b.m.reduce((q, m) => q + Sim.strength(S, m), 0));
    return `<section class="pgx bl2">${B ? `<article class="cht"><h3>Союз «${u.esc(B.n)}»</h3><p>Областей ${B.m.length} из ${Sim.blocMax(S, B.m)}. Общая сила армий ${pow(B)}. Если останется только ваш союз, вы победите вместе.</p><div class="mbs">${mem(B)}</div>${R.lord ? '' : `<footer>${B.lead === me ? `<input id="bloc-name" maxlength="24" value="${u.esc(B.n)}" aria-label="Название союза"><button class="b s" data-a="blocname">Назвать</button>` : ''}<button class="b s" data-a="dip" data-k="leave" data-b="${B.m.find(m => m !== me)}">Выйти из союза</button></footer>`}</article>` : `<article class="cht no"><h3>Союза пока нет</h3><p>Подружись с соседом до +40 и предложи союз, до ${Sim.blocMax(S, [me])} областей: побеждать можно вместе.</p></article>`}
      <h3>Чужие союзы</h3><div class="ls two">${rest.map(b => `<div class="obl"><p><span class="sw" style="background:${View.blocCol(b.id)}"></span><b>«${u.esc(b.n)}»</b><small>сила ${pow(b)}</small></p><div class="mbs">${mem(b)}</div></div>`).join('') || u.empty('dip', 'Никто ещё не объединился.')}</div></section>`;
  }
  function deals() {
    const { S, me } = u, L = Sim.helpFor(S, me), own = L.filter(h => h.a === me || h.b === me).reverse(), oth = L.filter(h => h.a !== me && h.b !== me).reverse(), J = Joint.of(S, me);
    return `<section class="pgx all2"><h3>Общие стройки<span>${J.length} из ${Joint.MAX}</span></h3><div class="ls">${J.map(jRow).join('') || '<p class="mut">Пока ни одной. Открой соседа, вкладка «Общая стройка».</p>'}</div><h3>Наша помощь и долги</h3><div class="ls">${own.slice(0, 8).map(aidRow).join('') || '<p class="mut">Никому не должны, и нам никто. Открой соседа, вкладка «Помощь».</p>'}</div>${oth.length ? `<h3>Кто кому помогает открыто</h3><div class="ls">${oth.slice(0, 4).map(aidRow).join('')}</div>` : ''}</section>`;
  }

  const pick = () => { const { S, me } = u, al = others(); if (u.who && al.includes(u.who)) return last = u.who; if (last && al.includes(last)) return last; const nb = Sim.neighbours(S, me), of = mine().find(o => al.includes(o.a)); return last = al.find(r => Sim.war(S, me, r)) || of && of.a || al.find(r => nb.includes(r)) || al[0] || null; };
  function panel() {
    const { S, me, R, pgs } = u, ph = u.phone(), pg = pgs.dip, cur = pg === 'over' ? ph ? (u.who && others().includes(u.who) ? u.who : null) : pick() : null, way = Sim.helpFor(S, me).filter(h => !h.st && h.b === me).length;
    const nav = u.pages('dip', [['over', 'За столом'], ['req', 'Запросы', mine().length], ['pol', 'Договоры'], ['bloc', 'Союзы'], ['all', 'Помощь и стройки', way]]), main = pg === 'req' ? u.requests() : pg === 'pol' ? pol() : pg === 'bloc' ? bloc() : pg === 'all' ? deals() : cur ? file(cur) : u.empty('dip', 'Других областей не осталось.');
    const b = ph ? cur ? `<button class="b back3" data-a="who" data-v="">← Все соседи</button>${file(cur)}` : nav + (pg === 'over' ? roster(null) : `<div class="mn p-${pg}">${main}</div>`) : `${nav}${roster(cur)}<div class="mn p-${pg}">${main}</div>`;
    return ['Соседи', b, [['Влияние', u.n0(R.infl)], ['Торговых договоров', `${Sim.trades(S, me)} из ${Sim.tradeCap(S, me)}`]]];
  }
  return {
    attach(k) { u = k; }, panel, mark, hT, HGN,
    reset() { last = null; sub = 'rel'; polP = 0; shapes.clear(); hq = { ...hq, b: '', id: 0 }; },
    key: () => u.phone() ? u.who || '' : u.pgs.dip === 'over' ? (u.who || last) + sub : '', // смена дела или вкладки — новая страница
    // открыли область снаружи (карта, армия): начинаем с договоров
    open(r, inside) { if (!inside) sub = 'rel'; u.pgs.dip = 'over'; last = r || last; if (hq.id) hq = { ...hq, id: 0 }; }, leave() { polP = 0; if (hq.id) hq = { ...hq, id: 0 }; },
    A: {
      dsub(d) { sub = d.v; u.paint(1); }, dpp(d) { polP += +d.v; u.paint(1); }, deskspy(d) { u.who = d.v; u.tab = 'spy'; u.paint(1); },
      hq(d) { hq[d.k] = d.k === 'sec' || d.k === 'loan' ? +d.v : d.v; if (d.k === 'g') { hq.n = d.v === 'units' ? 1 : 40; if (d.v === 'units') hq.loan = 0; } u.paint(1); },
      hqn(d) { hq.n = d.v === 'max' ? Sim.helpMax(u.S, u.me, hq.g) : Math.max(1, Math.min(9999, hq.n + +d.v)); u.paint(1); },
      hqgo() { const { b, k, g, n, p, sec, loan, id } = hq, q = u.go(id ? { t: 'answer', id, n, loan, sec } : { t: 'hlp', k, b, g, n, p, sec, loan }); if (q && q.ok || id) hq = { ...hq, id: 0 }; if (id) u.pgs.dip = 'req'; u.paint(1); },
      hqed(d) { const o = u.S.of.find(o => o.id === +d.i); if (!o) return; hq = { b: o.a, k: o.t === 'hreq' ? 'send' : 'ask', g: o.g, n: o.n, p: o.p || '', sec: o.sec || 0, loan: o.loan || 0, id: o.id }; u.tab = 'dip'; u.who = last = o.a; u.pgs.dip = 'over'; sub = 'aid'; u.land1(); },
      hlp(d) { u.go({ t: 'hlp', k: d.k, id: +d.i }); u.paint(1); },
      jpgo(d) { u.go({ t: 'joint', c: 'offer', b: d.b, k: d.v }); u.paint(1); }, jpquit(d) { u.go({ t: 'joint', c: 'quit', id: +d.v }); u.paint(1); }
    }
  };
})();
