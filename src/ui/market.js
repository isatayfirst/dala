// Раздел «Рынок» (клавиша M): биржевое табло. Слева товары с графиками цен и займы, справа таблица предприятий.
// Правила и цены считает sim.js, здесь только показ, фильтры и порядок строк.
const Market = (() => {
  let u = null;
  const F = { who: 'free', on: '', sort: 'cheap', regs: new Set() };
  let picking = false; // открыт выбор областей
  let page = 0, part = 'goods'; // part — страница на телефоне: товары или предприятия
  const keep = new Set(); // с чем уже торговали на этой странице: строка не пропадает из-под курсора, пока не сменили фильтр
  const flaps = {}; // что показывают створки табло: переворачиваются только сменившиеся цифры
  const PER = 12, SPAN = 24;
  const SHORT = { build: 'Стройка' };
  const hum = r => r !== u.me && Sim.isHum(u.S, r);

  // ---------- створки ----------
  function flap(id, text) {
    const old = flaps[id] || (flaps[id] = []); old.length = text.length;
    return `<span class="flap" role="img" aria-label="${text}">${[...text].map((c, i) => {
      const q = old[i] || (old[i] = { c, t: '' }); if (q.c !== c) { q.c = c; q.t = q.t === 'a' ? 'b' : 'a'; }
      return `<i class="${q.t}${c === '%' ? ' u' : ''}" aria-hidden="true">${c}</i>`;
    }).join('')}</span>`;
  }

  // ---------- график цены: два года назад, а при объявленном событии ещё и прогноз ----------
  function chart(g, ev, say) {
    const { S, pc } = u, i = Sim.GOODS.indexOf(g), now = S.mk[g].p, h = (S.mkh || []).map(x => x[i]).slice(-SPAN), v = [...h, now];
    const fut = ev && S.day < ev.x.at ? [.3, 1, 1.5].map(k => now * (1 + (ev.E.p - 1) * k)) : null; // сила события бывает от 30 до 150% прогноза
    const all = [...v, ...(fut || [])], lo = Math.min(.9, ...all) - .05, hi = Math.max(1.05, ...all) + .1, W = fut ? 78 : 100;
    const n = Math.max(SPAN, h.length), x = k => W * (1 - (v.length - 1 - k) / n), y = p => 100 - (p - lo) / (hi - lo) * 100, f = q => q.toFixed(1);
    const day0 = Math.floor(S.day / 30) * 30, when = k => k === v.length - 1 ? 'сейчас' : u.dt(u.dayIso(Math.max(0, day0 - 30 * (h.length - 1 - k))));
    const pts = v.map((p, k) => `${f(x(k))},${f(y(p))}`), base = f(y(1));
    return `<figure class="mkc"><div class="plot"><svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Цена за два года: от ${pc(Math.min(...v))} до ${pc(Math.max(...v))}">
      <line class="nz" x1="0" x2="100" y1="${base}" y2="${base}"/>${v.length > 1 ? `<path class="mar" d="M${f(x(0))},${base}L${pts.join('L')}L${W},${base}Z"/><polyline class="pl2" points="${pts.join(' ')}"/>` : ''}
      ${fut ? `<path class="fz" d="M${W},${f(y(now))}L88,${f(y(fut[0]))}H100V${f(y(fut[2]))}H88Z"/><polyline class="fm" points="${W},${f(y(now))} 88,${f(y(fut[1]))} 100,${f(y(fut[1]))}"/>` : ''}
      ${v.map((p, k) => `<rect x="${f(x(k) - W / n / 2)}" y="0" width="${f(W / n)}" height="100"><title>${when(k)}: ${pc(p)} от обычной</title></rect>`).join('')}</svg>
      <i class="dotn" style="left:${W}%;top:${f(y(now))}%"></i><small class="nrm${Math.max(...v.slice(0, 9)) > 1 ? ' dn' : ''}" style="top:${base}%">обычная, 100%</small></div>
      <figcaption><span>${v.length > 1 ? when(0) : 'график растёт каждый месяц'}</span>${say ? `<b>${say}</b>` : ''}<span style="right:${100 - W}%">сейчас</span>${fut ? '<em>прогноз</em>' : ''}</figcaption></figure>`;
  }

  // ---------- товары ----------
  function news(g) {
    const { S, R, me, pc, n0, dt, dayIso, esc } = u, x = S.mx; if (!x || !x.k || Sim.MKE[x.k].g !== g) return null;
    const E = Sim.MKE[x.k], soon = S.day < x.at, q = Sim.mkPrep(S, me), c = !soon && R.mkc && R.mkc.at === x.at ? R.mkc : null, crop = E.y ? E.y < 1 ? ', урожай хуже' : ', урожай выше' : '';
    const day = d => dt(dayIso(d)).replace(/ \d+$/, ''), act = !q ? '' : q.done ? `<span class="good">${q.k === 'water' ? 'Полив готов' : `Контракт: ${pc(R.mkc.pr)}`}</span>` : `<button class="b s p" data-a="mkprep" title="${q.k === 'water' ? 'Потери урожая от засухи станут вдвое меньше' : `Свои излишки весь год продаются по ${pc(q.pr)} от обычной цены, даже если рынок окажется выгоднее`}">${q.k === 'water' ? `Полив ${n0(q.cost)}` : `Контракт ${pc(q.pr)}`}</button>`;
    return { x, E, html: `<p class="mev" title="Сила события может оказаться меньше или больше прогноза"><span><b>${esc(E.n)}</b> ${soon ? `с ${day(x.at)}: около ${pc(S.mk[g].p * E.p)}` : `до ${day(x.e)}`}${crop}${c ? `, наш контракт ${pc(c.pr)}` : ''}</span>${act}</p>` };
  }
  function good(g) {
    const { S, R, ic, n0, n1, sg, pc } = u, p = S.mk[g].p, pr = Sim.PRICE[g] * p, ev = news(g), d = R.f[g] - R.f[g + 'D'], k = 100 * pr * 1.12;
    const say = p < .92 ? 'Дёшево: пора покупать' : p > 1.08 ? 'Дорого: пора продавать' : '';
    return `<section class="mkg"><header>${ic(g)}<h3>${u.GN[g]}</h3><small>на складе <b>${n0(R[g])}</b>, <span class="${d < 0 ? 'bad' : 'good'}">${sg(d, n1)}</span> в день</small>${flap(g, pc(p))}</header>
      ${ev ? ev.html : ''}${chart(g, ev, ev ? '' : say)}
      <div class="acts"><button class="b s" data-a="deal" data-g="${g}" data-n="-100" title="Продать до 100" ${R[g] < 1 ? 'disabled' : ''}>Продать +${n1(Math.min(100, R[g]) * pr)}</button><button class="b s" data-a="deal" data-g="${g}" data-n="100" title="Купить 100" ${R.money < k ? 'disabled' : ''}>Купить −${n1(k)}</button><button class="b s auto ${R.auto[g] ? 'on' : ''}" data-a="auto" data-g="${g}" aria-pressed="${!!R.auto[g]}" title="Продаёт излишки выше ${Sim.KEEP[g]} и докупает нехватку. Купленное на рынке не продаёт">Авто</button></div></section>`;
  }
  function loan() {
    const { S, R, me, n0, n1 } = u, debt = R.debt || 0, lim = Sim.loanLimit(S, me), pay = Math.min(Sim.LOAN, debt);
    return `<section class="mkl" title="Ставка растёт с долгом и во время войны"><h3>Займы</h3><p><span>Долг <b>${n0(debt)}</b> из ${n0(lim)}</span><span>Ставка <b>${n1(Sim.loanRate(S, me))}%</b> в год</span></p><i class="meter"><i style="width:${Math.min(100, debt / lim * 100)}%"></i></i>
      <div class="acts"><button class="b s" data-a="loan" data-v="1" ${debt + Sim.LOAN > lim ? 'disabled' : ''}>Занять ${Sim.LOAN}</button><button class="b s" data-a="loan" data-v="-1" ${!debt || R.money < pay ? 'disabled' : ''}>Вернуть ${n0(pay || Sim.LOAN)}</button></div></section>`;
  }

  // ---------- предприятия ----------
  const owner = (c, f) => Object.entries(c.sh).filter(([r, n]) => r !== u.me && n >= 10 && f(r)).sort((a, b) => b[1] - a[1])[0]; // самый крупный владелец, кроме нас
  const WHO = { free: c => c.free >= 10, my: c => c.sh[u.me], hum: c => owner(c, hum), ai: c => owner(c, r => !hum(r)), all: () => 1 };
  const back = c => Sim.coVal(u.S, c) / Math.max(1e-6, Sim.coInc(u.S, c) * 365); // за сколько лет окупится
  const SORT = { cheap: (a, b) => Sim.coVal(u.S, a) - Sim.coVal(u.S, b), dear: (a, b) => Sim.coVal(u.S, b) - Sim.coVal(u.S, a), inc: (a, b) => Sim.coInc(u.S, b) - Sim.coInc(u.S, a), pay: (a, b) => back(a) - back(b) };
  function list() {
    const { S } = u; if (F.who === 'hum' && !Sim.alive(S).some(hum)) F.who = 'free'; for (const r of [...F.regs]) if (!S.r[r] || !S.r[r].alive) F.regs.delete(r);
    return S.co.filter(c => Sim.coOpen(S, c) && (keep.has(c.id) || WHO[F.who](c)) && (!F.on || (F.on === 'eco' ? Sim.coKind(c).eco >= 0 : Sim.coKind(c).on === F.on)) && (!F.regs.size || F.regs.has(S.d[c.d].o))).sort((a, b) => SORT[F.sort](a, b) || a.id - b.id);
  }
  function deals(c, o) {
    const { S, R, me, n0, n1, esc } = u, h = S.d[c.d].o, my = c.sh[me] || 0, cut = Sim.coCut(S, me, c), no = '<span class="mut" title="Мешают война, санкции или отношения хуже −45">Нас не пускают</span>';
    if (o) {
      if (S.of.some(x => Sim.isCoOffer(x) && x.c === c.id && [x.a, x.b].includes(me) && [x.a, x.b].includes(o[0]))) return '<span class="mut">Ждём ответа</span>';
      if (cut || Sim.war(S, me, o[0])) return no;
      const v = Sim.coVal(S, c) * .1, live = hum(o[0]);
      return [1.2, 1.6, 2.2].map(x => { const yes = live || Sim.consider(S, 'share', me, o[0], { c: c.id, val: v, price: v * x }).s >= 0; return `<button class="b s" data-a="askco" data-c="${c.id}" data-b="${o[0]}" data-x="${x}" ${R.money < v * x ? 'disabled' : ''} title="${esc(S.r[o[0]].s)}: 10% за ${n0(v * x)} млрд ₸${live ? '' : yes ? ', продадут' : ', откажут'}">${live ? 'Дать ' : ''}${n0(v * x)}${live ? '' : ` <span class="${yes ? 'good' : 'bad'}">${yes ? '✓' : '✕'}</span>`}</button>`; }).join('');
    }
    const buy = Sim.buyPrice(S, me, c), grow = Sim.growPrice(S, c), shut = h !== me && (cut || Sim.rel(S, h, me) < -45), slot = x => x || '<i></i>';
    return slot(c.free < 10 ? '' : shut ? no : `<button class="b s p" data-a="buyco" data-c="${c.id}" title="Купить 10% за ${n0(buy)} млрд ₸" ${R.money < buy ? 'disabled' : ''}>Купить ${n0(buy)}</button>`)
      + slot(my >= 10 && `<button class="b s" data-a="sellco" data-c="${c.id}" title="Продать 10% на рынок">Продать ${n0(Sim.sellPrice(S, me, c))}</button>`)
      + slot((h === me || my > 50) && c.l + Sim.CO_STEP <= Sim.CO_MAX && `<button class="b s" data-a="growco" data-c="${c.id}" title="Расширить: доход и выпуск вырастут. Предел ×${n1(Sim.CO_MAX)}" ${R.money < grow ? 'disabled' : ''}>Рост ${n0(grow)}</button>`);
  }
  function row(c) {
    const { S, me, esc, sw, ic, n1, n2, sg, cls, CON, coQ } = u, h = S.d[c.d].o, my = c.sh[me] || 0, K = Sim.coKind(c), need = Sim.resNeed(S, me, c), eco = Sim.coEco(S, c), inc = Sim.coInc(S, c);
    const big = owner(c, F.who === 'hum' ? hum : F.who === 'ai' ? r => !hum(r) : () => 1), ask = big && (F.who === 'hum' || F.who === 'ai' || F.who === 'all' && c.free < 10 && !my) ? big : null;
    const parts = Object.entries(c.sh).sort((a, b) => (b[0] === me) - (a[0] === me) || b[1] - a[1]); // наша доля всегда слева
    const get = !K.on ? '' : my >= need ? `<span class="good">нам ${coQ(K.on, Sim.coGet(S, me, c))}</span>` : `<span title="Нужна доля не меньше ${need}%, на полоске это золотая черта">нам с ${need}%</span>`;
    return `<li class="mkr${my ? ' ours' : ''}"><button class="mnm" data-a="mksee" data-v="${h}" title="${esc(c.n)}. Показать область на карте"><b>${esc(c.n)}</b><small>${sw(h)} ${esc(S.r[h].s)}${c.l > 1 ? `, рост ×${n2(c.l)}` : ''}</small></button>
      <span class="mgv" title="Весь выпуск предприятия. Экология меняется у области, где оно стоит"><b>${K.on ? `${SHORT[K.on] || CON[K.on]} ${coQ(K.on, Sim.coOut(S, c))}` : ''}</b><small>${get}${eco ? ` <span class="ec ${cls(eco)}" title="Экология ${sg(eco)}">${ic('eco')}${sg(eco)}</span>` : ''}</small></span>
      <span class="minc" title="Доход всего предприятия, млрд ₸ в день"><b class="good">+${n2(inc)}</b><small>в день</small></span><span class="myr" title="За сколько лет доля вернёт свою цену"><b>${inc > 0 ? n1(back(c)) : '–'}</b><small>лет</small></span>
      <span class="msh" title="${parts.map(([r, s]) => `${esc(S.r[r].s)} ${s}%`).join(', ')}${c.free ? `, свободно ${c.free}%` : ''}"><i class="lots">${parts.map(([r, s]) => `<u style="width:${s}%;background:${DATA.regions[r].col}"></u>`).join('')}</i>${K.on && my < need ? `<i class="mth" style="left:${need}%"></i>` : ''}<small>${ask ? `${esc(S.r[ask[0]].s)}: ${ask[1]}%` : [my && `<b>наши ${my}%</b>`, c.free && `свободно ${c.free}%`].filter(Boolean).join(', ') || 'всё занято'}</small></span>
      <span class="mdl">${deals(c, ask)}</span></li>`;
  }
  function table() {
    const { S, me, esc, sw, CON, empty, phone } = u, all = list(), n = Math.max(1, Math.ceil(all.length / PER)); page = Math.max(0, Math.min(page, n - 1));
    const sel = (k, t, o) => `<select data-c="${k}" aria-label="${t}" title="${t}">${o.map(([v, x]) => `<option value="${v}" ${v === F[k] ? 'selected' : ''}>${x}</option>`).join('')}</select>`;
    const tabs = [['free', 'В продаже'], ['my', 'Мои'], ...(Sim.alive(S).some(hum) ? [['hum', 'У игроков']] : []), ['ai', 'У ИИ'], ['all', 'Все']];
    const tools = `<div class="mkt"><div class="seg">${tabs.map(([k, t]) => `<button data-a="cof" data-v="${k}" class="${F.who === k ? 'on' : ''}" aria-pressed="${F.who === k}">${t}</button>`).join('')}</div>${sel('on', 'Что даёт', [['', 'Даёт: любое'], ...Object.entries(CON), ['eco', 'Без вреда природе']])}<button class="b s ${picking || F.regs.size ? 'on' : ''}" data-a="coregs" aria-expanded="${picking}">${F.regs.size === 1 ? esc(S.r[[...F.regs][0]].s) : F.regs.size ? `Областей: ${F.regs.size}` : 'Все области'}</button>${phone() ? sel('sort', 'Порядок', [['cheap', 'Сначала дешёвые'], ['dear', 'Сначала дорогие'], ['inc', 'Больше доход'], ['pay', 'Быстрее окупятся']]) : ''}<div class="pager"><button class="b s" data-a="copage" data-v="-1" aria-label="Назад" ${page ? '' : 'disabled'}>←</button><span>${page + 1} из ${n}</span><button class="b s" data-a="copage" data-v="1" aria-label="Дальше" ${page < n - 1 ? '' : 'disabled'}>→</button></div></div>`;
    if (picking) return `<section class="mkb">${tools}<div class="tg rgs">${Sim.alive(S).sort((a, b) => (b === me) - (a === me) || S.r[a].s.localeCompare(S.r[b].s, 'ru')).map(r => `<button class="${F.regs.has(r) ? 'on' : ''}" data-a="coreg" data-v="${r}" aria-pressed="${F.regs.has(r)}">${sw(r)}<span>${esc(S.r[r].s)}</span></button>`).join('')}</div><div class="acts rgo"><button class="b s" data-a="coreg" data-v="">Все области</button><button class="b s p" data-a="coregs">Показать: ${all.length}</button></div></section>`;
    const by = (k, t, on = F.sort === k, a = '↓') => `<button data-a="mksort" data-v="${k}" class="${on ? 'on' : ''}" title="Упорядочить">${t}${on ? ` ${a}` : ''}</button>`, dear = F.sort === 'dear';
    const head = `<div class="mkh"><span>Предприятие</span><span>Даёт</span>${by('inc', 'Доход')}${by('pay', 'Окупится', F.sort === 'pay', '↑')}<span>Доли</span>${by(F.sort === 'cheap' ? 'dear' : 'cheap', F.who === 'hum' || F.who === 'ai' ? 'Предложить за 10%, млрд ₸' : 'Цена за 10%, млрд ₸', dear || F.sort === 'cheap', dear ? '↓' : '↑')}</div>`;
    return `<section class="mkb">${tools}${head}<ol class="mkls">${all.slice(page * PER, page * PER + PER).map(row).join('') || `<li class="emp">${F.who === 'my' && !F.on && !F.regs.size ? empty('market', 'Долей пока нет. Первую можно купить на странице «В продаже».') : empty('market', 'По этим фильтрам ничего нет.')}</li>`}</ol></section>`;
  }

  function panel() {
    const { S, R, me, pc, sg, n2, plural, phone } = u, f = R.f, co = (f.in['Доли в предприятиях'] || 0) - (f.out['Налог на предприятия'] || 0), ph = phone();
    const left = () => `<div class="mks">${Sim.GOODS.map(good).join('')}${loan()}</div>`;
    const nav = ph ? `<nav class="seg pgs" aria-label="Страницы раздела">${[['goods', 'Товары и займы'], ['cos', 'Предприятия']].map(([k, t]) => `<button data-a="mkpart" data-v="${k}" class="${part === k ? 'on' : ''}" ${part === k ? 'aria-current="page"' : ''}>${t}</button>`).join('')}</nav>` : '';
    return ['Рынок', nav + (!ph || part === 'goods' ? left() : '') + (!ph || part === 'cos' ? table() : ''),
      [['Доход с долей в день', sg(co, n2), 'good'], [`Налог, ${f.coN} ${plural(f.coN, 'предприятие', 'предприятия', 'предприятий')}`, pc(f.coT)], ['Доля в стране', `${pc(Sim.shareOf(S, me))} из ${pc(Sim.need(S).econ)}`]]];
  }
  const top = () => { const b = document.querySelector('#panel .bd'); if (b) b.scrollTop = 0; }, fresh = () => { page = 0; keep.clear(); u.paint(1); };
  return {
    attach(k) { u = k; }, panel,
    closed() { keep.clear(); }, traded(id) { keep.add(+id); },
    reset() { page = 0; picking = false; F.regs.clear(); keep.clear(); for (const k in flaps) delete flaps[k]; },
    set(k, v) { F[k] = v; fresh(); },
    A: {
      cof(d) { F.who = d.v; fresh(); }, mksort(d) { F.sort = d.v; fresh(); }, copage(d) { page += +d.v; keep.clear(); u.paint(1); if (u.phone()) top(); },
      coregs() { picking = !picking; fresh(); }, coreg(d) { if (!d.v) F.regs.clear(); else if (!F.regs.delete(d.v)) F.regs.add(d.v); fresh(); },
      mkpart(d) { part = d.v; u.paint(1); top(); },
      mksee(d) { const own = Sim.own(u.S, d.v); if (!own.length) return; u.hide(); u.paint(1); View.reveal(own); }
    }
  };
})();
