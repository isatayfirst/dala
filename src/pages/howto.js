// Страница «Как играть» в двух видах. Динамический: лендинг, где карта одна и та же, а прокрутка ведёт по ней камеру
// и разыгрывает четыре победы. Статический: всё главное на одном экране, без прокрутки.
// Правила и числа берутся из Sim и DATA. Поверх карты рисует свой холст .fx, места на нём даёт View.toS.
const Howto = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lim = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), part = (v, a, b) => lim((v - a) / (b - a)), soft = t => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  const ME = 'kyz', YEAR = 2026, PAD = '129'; // за кого играет страница и район космодрома
  // hold — сколько экранов прокрутки глава стоит на месте; между главами ещё один экран
  const CH = [['all', 'Степь', .5], ['pick', 'Область', .8], ['war', 'Войной', 1.1], ['money', 'Деньгами', 1.1], ['peace', 'Миром', 1.1], ['sci', 'Наукой', 1.2], ['keys', 'Клавиши', .5], ['end', 'Играть', 0]];
  const OFF = []; CH.reduce((s, c, i) => { OFF[i] = s; return s + 1 + c[2]; }, 0);
  let ui = null, on = false, mode = 'live', box = null, road = null, fx = null, g = null, base = null, W = 0, H = 0, u = 16, cur = 0, seen = -1, cams = null, key = '', world = '', glide = null, tween = null, t0 = 0, last = 0, drawn = '', tour = 0, touched = false, el = {};
  let war = null, money = null, peace = null, bits = null;
  const calm = () => View.st.calm, saved = () => { try { return localStorage.getItem('dala.howto') === 'still' ? 'still' : 'live'; } catch { return 'live'; } };

  // ---------- клавиши: код, знак, название, что делает ----------
  const KEYS = {
    Escape: ['Esc', 'Меню', 'Закрывает открытое окно, а если окон нет, открывает меню игры.'], Space: ['Пробел', 'Пауза', 'Останавливает время. На паузе можно спокойно раздавать приказы.'],
    KeyQ: ['Q', 'Область', 'Законы, советники и всё, что сейчас действует на твою область.'], KeyW: ['W', 'Путь', 'Путь к области. Раздел есть только в партии «Из района».'], KeyR: ['R', 'Районы', 'Условия жизни и обида в каждом районе. Запущенный район может восстать.'],
    KeyP: ['P', 'Запросы', 'Всё, что тебе предлагают соседи: договоры, доли, союзы.'], KeyA: ['A', 'Армия', 'Набор бригад, приказы и идущие войны.'], KeyS: ['S', 'Агенты', 'Разведка и тайные дела в чужих областях.'], KeyD: ['D', 'Соседи', 'Отношения, договоры, союзы и объявление войны.'],
    KeyF: ['F', 'Развитие', 'Дерево развития. За ветку, пройденную до конца, дают награду.'], KeyH: ['H', 'Все клавиши', 'Подсказка со всеми клавишами прямо во время игры.'], KeyL: ['L', 'Газета', 'Газета «Дала»: новости у нас и по стране, старые номера и итоги года.'],
    KeyC: ['C', 'Моя область', 'Камера возвращается домой.'], KeyV: ['V', 'Цели', 'Задания с наградами. Сколько осталось до каждой победы и где стоят остальные области.'], KeyB: ['B', 'Стройка', 'Выбери здание, потом район на карте.'], KeyN: ['N', 'Наука', 'Пять наук по пять шагов.'], KeyM: ['M', 'Рынок', 'Торговля товарами и доли в предприятиях. Кризисы и подъёмы объявляют за три месяца: можно запастись, провести полив или взять контракт.'],
    Minus: ['−', 'Дальше', 'Отдаляет карту. Колесо мыши делает то же самое.'], Equal: ['+', 'Ближе', 'Приближает карту. Колесо мыши делает то же самое.'], Shift: ['Shift', 'Рамка', 'Зажми и обведи мышью несколько армий, чтобы выбрать их сразу. С цифрой выбирает армию по номеру.']
  };
  for (let i = 1; i <= 5; i++) KEYS['Digit' + i] = [String(i), 'Скорость', 'Ход времени: 1 самый медленный, 5 самый быстрый. По сети скоростей три.'];
  for (const [c, s] of [['Up', '↑'], ['Left', '←'], ['Down', '↓'], ['Right', '→']]) KEYS['Arrow' + c] = [s, 'Карта', 'Двигает карту. Её можно и тянуть мышью.'];
  const ROWS = [['Escape', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', '6', '7', '8', '9', '0', 'Minus', 'Equal'], ['.5', 'KeyQ', 'KeyW', 'E', 'KeyR', 'T', 'Y', 'U', 'I', 'O', 'KeyP'], ['.8', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'G', 'KeyH', 'J', 'K', 'KeyL'], ['Shift', 'Z', 'X', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', '=', 'ArrowUp', '1.03'], ['2.4', 'Space', '=', 'ArrowLeft', 'ArrowDown', 'ArrowRight']], WIDE = { Escape: 1.3, Shift: 1.6, Space: 5 };
  const TOUR = ['Space', 'Digit3', 'KeyB', 'KeyA', 'KeyD', 'KeyM', 'KeyN', 'KeyV', 'KeyC', 'Shift'];
  const board = () => `<div class="kb">${ROWS.map(r => `<div>${r.map(c => c === '=' ? '<s></s>' : /^\d?\.\d+$/.test(c) ? `<u style="--w:${c}"></u>` : KEYS[c] ? `<button class="key" data-k="${c}" style="--w:${WIDE[c] || 1}" aria-label="${KEYS[c][0]}: ${KEYS[c][1]}"><b>${KEYS[c][0]}</b><small>${KEYS[c][1]}</small></button>` : `<i class="key">${c}</i>`).join('')}</div>`).join('')}</div>`;
  const TOUCH = [['Нажать на район', 'Откроется его карточка'], ['Нажать на армию, потом на район', 'Армия пойдёт туда'], ['Потянуть от армии к врагу', 'Нарисует стрелу наступления'], ['Провести пальцем', 'Двигает карту'], ['Свести или развести два пальца', 'Масштаб']];
  const hands = () => `<ul class="tch">${TOUCH.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ul>`;

  // ---------- тексты ----------
  const N = () => Sim.NEED, pct = v => Math.round(v * 100) + '%', yrs = d => Math.round(d / 365);
  const SRC = 'Население: переписи 1999, 2009 и 2021 годов, 2026 год с оценкой по части областей. ВРП за 2024 год: Бюро национальной статистики. Акимы: Википедия, декабрь 2026. Границы районов: geoBoundaries, реки и озёра: Natural Earth. Часть больших районов разделена для игры. Войны, решения и всё после 2026 года выдуманы.';
  const meter = (k, t, goal, need) => `<div class="mt" data-e="${k}" style="--g:${goal}"><span>${t}</span><b>0%</b><i></i>${need ? `<small>${need}</small>` : ''}</div>`, years = (k, t) => `<div class="yrs" data-e="${k}"><span>${t}</span><i></i><i></i><i></i></div>`;
  const facts = l => `<dl>${l.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`;
  function pages() {
    const S = base, q = Live.count(YEAR)[ME], n = Object.values(S.r).filter(r => r.alive).length, ak = DATA.akimRows(ME, `${YEAR}-01-01`), land = Object.values(S.d).filter(d => d.o === ME).length;
    return {
      all: `<h2>${n} областей.<br>Одна степь</h2><p>У каждой свой аким, и один из них ты. Впереди до ${N().years} лет и четыре пути к победе.</p><button class="more" data-h="next">${ui.phone() ? 'Листай вниз' : 'Крути вниз'}</button>`,
      pick: `<h2>Выбери свою</h2><p>У каждой области своя земля, свои соседи и свои богатства. Возьмём для примера ${esc(q.n)}.</p>${facts([...ak.map(a => [ak.length > 1 ? `Аким, ${a[0].toLowerCase()}` : 'Аким', a[1]]), ['Население', ui.popT(q.pop)], ['Районов', land], ['Чем живёт', DATA.regions[ME].trait]])}`,
      war: `<h2>Войной</h2><p>Объедини всю страну или собери под собой три четверти её жителей. Земли союзников тоже считаются.</p>${meter('dom', 'Жители под нашей властью', pct(N().dom), `Победа с ${pct(N().dom)}`)}`,
      money: `<h2>Деньгами</h2><p>Скупай доли в предприятиях по всей стране. Доли приносят доход каждый день, а половина всех долей приносит победу.</p>${meter('econ', 'Наша доля в предприятиях страны', pct(N().econ), `Победа с ${pct(N().econ)}, если удержать`)}${years('econY', 'Удержать три года')}`,
      peace: `<h2>Миром</h2><p>Ни одной войны и договор или союз с каждой областью. Людям живётся хорошо, воздух чистый. Так нужно прожить три года, но не раньше десятого года игры.</p><div class="cnt" data-e="calm"><b>0</b><span>договоров из ${n - 1}</span></div><ul class="chk"><li>Быт от 70</li><li>Экология от 45</li></ul>${years('peaceY', 'Прожить три года')}`,
      sci: `<h2>Наукой</h2><p>Изучи все пять наук до последнего шага, потом запусти проект «Будущее» за 600 млрд ₸. Когда он закончится, партия твоя.</p><div class="tch5" data-e="tech">${Object.values(DATA.tech).map(t => `<div><span>${t.n}</span><i></i><i></i><i></i><i></i><i></i></div>`).join('')}</div>${meter('proj', 'Проект «Будущее»', '100%', '')}`,
      keys: `<h2>${ui.phone() ? 'Управление' : 'Всё под рукой'}</h2>${ui.phone() ? hands() : `<div class="kx" aria-live="polite"><p>Нажми любую светлую клавишу на своей клавиатуре.</p></div>${board()}`}`,
      end: `<h2>Степь ждёт</h2><div class="acts"><button class="b p" data-h="play">Играть</button>${document.documentElement.classList.contains('app') ? '' : '<button class="b" data-h="multi">С друзьями</button>'}</div><small class="src">${SRC}</small>`
    };
  }
  const SIDE = { all: 'mid', pick: 'left', war: 'right', money: 'left', peace: 'right', sci: 'left', keys: 'full', end: 'low' };
  function liveHtml() {
    const P = pages(); return `<canvas class="fx" aria-hidden="true"></canvas><div class="road" tabindex="-1">${CH.map(([k, , h]) => `<section class="sc ${SIDE[k]}" data-c="${k}" style="--h:${h}"><div class="pin"><div class="say">${P[k]}</div></div></section>`).join('')}</div>
      <nav class="dots" aria-label="Разделы">${CH.map(([, t], i) => `<button data-h="go" data-v="${i}" aria-label="${t}"><span>${t}</span><i></i></button>`).join('')}</nav>`;
  }
  function stillHtml() {
    const way = (c, i, t, big, sub, d) => `<div class="wn ${c}"><h3>${ui.ic(i)}${t}</h3><strong>${big}</strong><b>${sub}</b><p>${d}</p></div>`;
    const rules = [[`До ${N().years} лет`, 'Если к этому сроку никто не победил, решают очки.'], ['Пауза', 'Время стоит, а приказы отдавать можно.'], ['Быт', 'Чем он выше, тем больше доход, влияние и верность районов.'], ['Экология', 'Ниже 45 быт падает.'], ['Влияние', 'Тратится на договоры, союзы, агентов и войну.'], ['Районы', 'Запущенный район копит обиду и может восстать.'], ['Завоевание', 'Режим без победы наукой и миром. Рынок: 75% и 5 лет. Ещё два пути: три столицы и Великий хан.'], ['Поражение', 'Это не конец: через полгода вернёшься акимом района.']];
    return `<canvas class="fx" aria-hidden="true"></canvas><div class="sheet"><section class="wins" aria-label="Четыре пути к победе">${way('w1', 'army', 'Войной', pct(N().dom), 'жителей страны', 'Вместе с землями союзников. Или остаться последним союзом.')}${way('w2', 'money', 'Деньгами', pct(N().econ), 'долей в предприятиях', `Собрать и удержать ${yrs(N().econD)} года.`)}${way('w3', 'dip', 'Миром', `${yrs(N().peaceD)} года`, 'в договорах со всеми', 'После десятого года, без войн. Быт от 70, экология от 45.')}${way('w4', 'sci', 'Наукой', '25 + 1', 'шагов и проект «Будущее»', 'Проект стоит 600 млрд ₸ и ждёт, пока изучено всё.')}</section>
      <section class="bx kbx"><h3>${ui.phone() ? 'Управление' : 'Клавиши'}</h3>${ui.phone() ? hands() : `<div class="kx" aria-live="polite"><p>Наведи на клавишу или нажми её, и здесь появится пояснение.</p></div>${board()}`}</section>
      <section class="bx rul"><h3>Главные правила</h3><dl>${rules.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></section><small class="src">${SRC}</small></div>`;
  }
  const html = () => `<header class="ph"><button class="back" data-m="home" data-back>← <span>Главное меню</span> <kbd>Esc</kbd></button><h2 class="nt">Как играть</h2><div class="aside"><div class="seg" role="group" aria-label="Вид страницы">${[['still', 'Статический'], ['live', 'Динамический']].map(([k, t]) => `<button data-h="mode" data-v="${k}" class="${mode === k ? 'on' : ''}" aria-pressed="${mode === k}">${t}</button>`).join('')}</div></div></header>${mode === 'live' ? liveHtml() : stillHtml()}`;

  // ---------- открыть и закрыть ----------
  const open = () => { mode = saved(); ui.turn(draw); };
  function draw() {
    ui.showNet(); ui.yearMap(YEAR); base = View.g3.S; ui.table(.6); View.dawn(true); Net.show('howto', html()); enter();
  }
  function enter() {
    box = $('net'); box.dataset.mode = mode; road = box.querySelector('.road'); fx = box.querySelector('.fx'); g = fx.getContext('2d'); on = true; cur = 0; seen = -1; cams = null; drawn = key = ''; tween = null; touched = false; tour = 0; t0 = performance.now(); glide = { from: null, t: t0, ms: 850 };
    el = {}; for (const e of box.querySelectorAll('[data-e]')) el[e.dataset.e] = e; if (road && !ui.phone()) road.focus({ preventScroll: true });
  }
  function setMode(m) { if (m === mode) return; mode = m; try { localStorage.setItem('dala.howto', m); } catch { } setWorld('base'); View.spot(null); $('net').innerHTML = html(); enter(); glide.from = { ...View.cam }; $('net').classList.add('swap'); }
  function stop() { // карта снова такая, какой её взяли
    if (!on) return; on = false; setWorld('base'); View.st.paint = null; View.spot(null); View.dawn(false); View.halt(); bits = null; $('net').classList.remove('swap'); delete $('net').dataset.mode;
  }

  // ---------- миры: обычный, война, мир ----------
  const own = (S, o) => Object.keys(S.d).filter(d => S.d[d].o === o), city = r => View.cityOf(base.r[r].cap), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function plan() { // порядок событий считается из настоящих данных один раз
    if (war) return; const S = Sim.create({ y: YEAR, me: ME, diff: 1, seed: 11 }), home = Object.fromEntries(Object.keys(S.d).map(d => [d, S.d[d].o])), pop = Object.values(S.d).reduce((s, d) => s + d.pop, 0), nb = Sim.M.nb, c0 = View.cityOf(S.r[ME].cap);
    const mine = new Set(own(S, ME)), order = []; let sum = [...mine].reduce((s, d) => s + S.d[d].pop, 0); const share = [sum / pop];
    while (sum / pop < N().dom) { // берём соседнюю область, ближайшую к нашей столице, район за районом от границы
      const near = [...new Set([...mine].flatMap(d => nb[d]).filter(d => !mine.has(d)).map(d => home[d]))].sort((a, b) => far(View.cityOf(S.r[a].cap), c0) - far(View.cityOf(S.r[b].cap), c0))[0]; if (!near) break;
      for (let go = true; go;) { go = false; for (const d of Object.keys(home).filter(d => home[d] === near && !mine.has(d) && nb[d].some(x => mine.has(x)))) { mine.add(d); order.push(d); sum += S.d[d].pop; share.push(sum / pop); go = true; } }
    }
    war = { S, home, order, share, steps: 14 }; S.u = [];
    const val = c => Sim.coVal(S, c), all = S.co.filter(c => Sim.coOpen(S, c)), tot = all.reduce((s, c) => s + val(c), 0), list = all.sort((a, b) => (home[b.d] === ME) - (home[a.d] === ME) || far(View.cityOf(a.d), c0) - far(View.cityOf(b.d), c0)); let got = 0; const sh = [0]; for (const c of list) { got += val(c); sh.push(got / tot); }
    money = { list: list.map(c => ({ d: c.d, n: c.n, v: val(c), mine: home[c.d] === ME })), share: sh, first: list.filter(c => home[c.d] === ME).length, need: sh.findIndex(v => v >= N().econ) };
    peace = Object.keys(S.r).filter(r => r !== ME && S.r[r].alive).sort((a, b) => far(View.cityOf(S.r[a].cap), c0) - far(View.cityOf(S.r[b].cap), c0));
  }
  const taken = k => Math.round(war.order.length * k / war.steps);
  function warMap(k) { // карта на шаге k: занятое наше, три армии идут на следующие районы
    const { S, home, order } = war, n = taken(k), mine = new Set(order.slice(0, n)), next = order.slice(n, taken(k + 1)), aim = k < war.steps ? [...new Set([next[0], next[next.length >> 1], next[next.length - 1]])] : [];
    for (const d in home) { S.d[d].o = mine.has(d) ? ME : home[d]; S.d[d].c = S.d[d].o; S.d[d].bt = 0; } for (const r in S.r) S.r[r].alive = Object.values(S.d).some(d => d.o === r); S.war = {}; S.u = [];
    aim.forEach((t, i) => { const at = Sim.M.nb[t].find(d => S.d[d].o === ME); if (!at) return; const foe = home[t]; S.war[Sim.key(ME, foe)] = 0; S.d[t].bt = 1; S.d[t].ratio = 1.7; const unit = (id, o, t, d, path) => S.u.push({ id, o, t, d, path, p: .6, s: 92, org: 84, xp: 0, r: 0 }); for (let j = 0; j < 3; j++) unit(i * 10 + j, ME, ['arm', 'inf', 'art'][j], at, [t]); unit(100 + i * 10, foe, 'inf', t, []); });
  }
  function setWorld(w) { // 'base', 'war:5' или 'peace:7'; карта перестраивается, только когда шаг сменился
    if (w === world) return; const [k, v] = w.split(':'), was = world.split(':')[0]; world = w;
    if (k === 'war') { warMap(+v); if (was === 'war') View.rebuild(); else View.set(war.S, ME); View.vis(); }
    else if (was === 'war') View.set(base, null);
    if (k === 'peace') { const P = View.st.paint = {}, green = r => View.mix(View.col(r), '#55a866', .8); P[ME] = green(ME); peace.slice(0, +v).forEach(r => { P[r] = green(r); }); } else View.st.paint = null;
    View.touch();
  }

  // ---------- камера ----------
  function layout() {
    const k = [W, H, u, !!(window.Map3D && Map3D.on)].join(); if (k === key && cams) return; key = k; bits = null; const sm = ui.phone(), wide = W > H, top = 4.6 * u;
    const P = sm ? wide ? { mid: { l: 6, r: 6, t: 50, b: 6 }, left: { l: W * .5, r: 6, t: 50, b: 6 }, right: { l: W * .5, r: 6, t: 50, b: 6 }, low: { l: 6, r: 6, t: 50, b: 6 } } : { mid: { l: 8, r: 8, t: 60, b: 60 }, left: { l: 8, r: 8, t: 64, b: H * .54 }, right: { l: 8, r: 8, t: 64, b: H * .54 }, low: { l: 8, r: 8, t: 64, b: H * .5 } }
      : { mid: { l: 4 * u, r: 4 * u, t: top, b: 2 * u }, left: { l: 37 * u, r: 6 * u, t: top, b: 2 * u }, right: { l: 3 * u, r: 40 * u, t: top, b: 2 * u }, low: { l: 10 * u, r: 10 * u, t: top, b: 17 * u } };
    const whole = s => { View.pad(P[s]); return View.whole(); }, on = (s, l, k) => { View.pad(P[s]); return View.frame(l, k); }, land = own(base, ME), o = OFF, h = CH.map(c => c[2]);
    const mid = whole('mid'), front = on('right', [...land, ...war.order.slice(0, 30)], 1), by = View.cityOf(PAD)[1], pad = on('left', [PAD], 1.9); pad.y = by - (sm ? H * .16 : H * .2) / pad.k;
    cams = { mid, list: [[0, mid], [1, mid], [o[1], on('left', land, 1.3)], [o[1] + h[1] + .1, on('left', land, 1.3)], [o[2], front], [o[2] + h[2] * .25, front], [o[2] + h[2] * .9, whole('right')], [o[2] + h[2] + .15, whole('right')], [o[3], whole('left')], [o[3] + h[3] + .15, whole('left')], [o[4], whole('right')], [o[4] + h[4] + .1, whole('right')], [o[5], pad], [o[5] + h[5] * .4, pad], [o[5] + h[5], whole('left')], [o[6], mid], [o[6] + h[6], mid], [o[7], whole('low')]] };
    View.pad(P.mid);
  }
  const between = (a, b, t) => { const k = a.k * Math.pow(b.k / a.k, t), m = Math.abs(b.k / a.k - 1) > .15 ? (1 / k - 1 / a.k) / (1 / b.k - 1 / a.k) : t; return { x: mix(a.x, b.x, m), y: mix(a.y, b.y, m), k }; };
  function camAt(p) { const L = cams.list; let i = 0; while (i < L.length - 2 && p > L[i + 1][0]) i++; return between(L[i][1], L[i + 1][1], soft(part(p, L[i][0], L[i + 1][0]))); }

  // ---------- рисунки поверх карты ----------
  const circle = (x, y, r, c) => { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, 7); g.fillStyle = c; g.fill(); };
  function build() { // куски карты: снимок настоящей карты, разрезанный по границам областей
    const keep = { ...View.cam }; Object.assign(View.cam, cams.mid); const shot = View.shot(), dpr = shot.width / W, c0 = View.toS(1484, 900); bits = [];
    for (const r of Object.keys(base.r)) {
      if (!base.r[r].alive) continue; const rings = View.rings(r).map(l => l.map(q => View.toS(q[0], q[1]))); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const l of rings) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (x1 < x0) continue;
      const m = 14, c = document.createElement('canvas'), q = c.getContext('2d'), w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m; c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr); q.scale(dpr, dpr); q.translate(m - x0, m - y0); const p = new Path2D(); for (const l of rings) { l.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath(); }
      q.save(); q.translate(0, 6); q.fillStyle = '#0a171b'; q.fill(p, 'evenodd'); q.restore(); q.save(); q.clip(p, 'evenodd'); q.drawImage(shot, 0, 0, W, H); q.restore(); q.strokeStyle = 'rgba(247,246,241,.8)'; q.lineWidth = 1.4; q.lineJoin = 'round'; q.stroke(p);
      const x = (x0 + x1) / 2, y = (y0 + y1) / 2, s = (r.charCodeAt(0) * 7 + r.charCodeAt(1) * 13 + r.charCodeAt(2) * 5) % 17 / 17; bits.push({ c, w, h, x, y, s, dx: x - c0[0], dy: y - c0[1] });
    }
    // места вокруг названия: по кругу в том же порядке, что на карте, и на равном расстоянии друг от друга
    const rx = W * (W > H ? .41 : .36), ry = H * .37, ring = [], cy = H * .545; let len = 0; for (let k = 0; k <= 360; k++) { const an = k / 180 * Math.PI, x = W / 2 + Math.cos(an) * rx, y = cy + Math.sin(an) * ry; if (k) len += Math.hypot(x - ring[k - 1][0], y - ring[k - 1][1]); ring.push([x, y, len]); }
    const turn = q => { const v = Math.atan2(q.dy / ry, q.dx / rx); return v < 0 ? v + 2 * Math.PI : v; }; bits.sort((a, b) => turn(a) - turn(b)); const slot = n => ring.find(k => k[2] >= (n % bits.length + .3) / bits.length * len) || ring[0];
    let best = 0, sum = 1e18; for (let sh = 0; sh < bits.length; sh++) { const v = bits.reduce((t, q, n) => t + Math.hypot(slot(n + sh)[0] - q.x, slot(n + sh)[1] - q.y), 0); if (v < sum) { sum = v; best = sh; } } bits.forEach((q, n) => { [q.tx, q.ty] = slot(n + best); });
    Object.assign(View.cam, keep); View.touch();
  }
  function pieces(b, now) { // b: 0 — карта целая, 1 — области разлетелись и парят вокруг названия
    if (b <= 0) return; if (!bits) build(); const a = soft(part(b, 0, .1)), bob = calm() ? 0 : b * u * .3; g.globalAlpha = a; g.fillStyle = '#17343b'; g.fillRect(0, 0, W, H);
    const gr = g.createRadialGradient(W / 2, H * .5, 0, W / 2, H * .5, Math.max(W, H) * .6); gr.addColorStop(0, 'rgba(48,96,108,.55)'); gr.addColorStop(1, 'rgba(12,30,35,.6)'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (const q of bits) {
      const t = soft(lim(b * 1.35 - q.s * .35)), x = mix(q.x, q.tx, t) + Math.sin(now / 1700 + q.s * 40) * bob, y = mix(q.y, q.ty, t) + Math.cos(now / 1500 + q.s * 60) * bob, z = mix(1, Math.min(.86, W * .125 / q.w, H * .25 / q.h), t);
      g.save(); g.translate(x, y); g.rotate((q.s - .5) * .5 * t); g.scale(z, z); g.globalAlpha = a * (1 - (W > H ? .12 : .5) * t); g.drawImage(q.c, -q.w / 2, -q.h / 2, q.w, q.h); g.restore();
    }
    g.globalAlpha = 1;
  }
  function pins(p, a) { // богатства области: булавки с названиями предприятий
    const l = money.list.filter(c => c.mine).map(c => ({ n: c.n, at: View.toS(...View.cityOf(c.d), 8) })).sort((x, y) => x.at[0] - y.at[0] || x.at[1] - y.at[1]), f = Math.max(12, u * .92), box = []; g.font = `600 ${f}px "Golos Text", sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left';
    l.forEach((c, i) => {
      const t = soft(part(p, .12 + i * .16, .3 + i * .16)) * a, [x, y] = c.at, w = g.measureText(c.n).width + f * 1.3, h = f * 1.9; let bx = lim(x - w * .3, 8, W - w - 8), by = y - f * 4.2; const hits = () => box.some(q => bx < q[0] + q[2] + 6 && bx + w + 6 > q[0] && by < q[1] + h + 6 && by + h + 6 > q[1]); for (let n = 0; n < 12 && hits(); n++) by = y + (n % 2 ? 1 : -1) * f * (4.2 + (n >> 1) * 2.3); box.push([bx, by, w]); if (t <= 0) return;
      const cy = mix(y, by + h / 2, t); g.globalAlpha = t; g.strokeStyle = '#ffd98a'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(lim(x, bx + 10, bx + w - 10), cy); g.stroke(); circle(x, y, f * .42, '#14282d'); circle(x, y, f * .28, '#ffd98a');
      g.fillStyle = '#f4f3ea'; g.beginPath(); g.roundRect(bx, cy - h / 2, w, h, f * .4); g.fill(); g.fillStyle = '#14282d'; g.fillText(c.n, bx + f * .65, cy + 1);
    }); g.globalAlpha = 1;
  }
  const arc = (a, b, t, up = .22) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - d * up - u, q = 1 - t; return [q * q * a[0] + 2 * q * t * mx + t * t * b[0], q * q * a[1] + 2 * q * t * my + t * t * b[1]]; };
  function coin(x, y, r, turn = 1) { g.save(); g.translate(x, y); g.scale(Math.max(.18, Math.abs(turn)), 1); circle(0, r * .14, r, '#8a5f17'); circle(0, 0, r, '#e6b14a'); circle(0, 0, r * .78, '#f6cf76'); g.strokeStyle = '#7a5210'; g.lineWidth = r * .17; g.beginPath(); g.moveTo(-r * .4, -r * .42); g.lineTo(r * .4, -r * .42); g.moveTo(-r * .4, -r * .12); g.lineTo(r * .4, -r * .12); g.moveTo(0, -r * .12); g.lineTo(0, r * .5); g.stroke(); g.restore(); }
  const bought = p => Math.round(mix(money.first, money.need, soft(part(p, .08, .68))));
  function coins(p, a, now) {
    const n = bought(p), z = lim(W / (62 * u), .5), to = View.toS(...city(ME), 14); g.globalAlpha = a;
    money.list.forEach((c, i) => { const at = View.toS(...View.cityOf(c.d), 6); if (i >= n) { circle(...at, u * .34, 'rgba(20,40,45,.85)'); g.strokeStyle = 'rgba(230,177,74,.75)'; g.lineWidth = 1.5; g.stroke(); return; } c.x = at; });
    money.list.slice(0, n).forEach((c, i) => { if (far(c.x, to) < u * 2) return; g.strokeStyle = 'rgba(255,217,138,.3)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(...c.x); for (let t = .1; t <= 1.001; t += .1) g.lineTo(...arc(c.x, to, t)); g.stroke(); if (!calm()) { const t = (now / 2800 + i * .381) % 1; coin(...arc(c.x, to, soft(t)), u * .42 * z, Math.cos(now / 170 + i)); } });
    money.list.slice(0, n).forEach(c => coin(...c.x, u * (.42 + .5 * Math.sqrt(c.v / money.list.reduce((m, q) => Math.max(m, q.v), 0))) * z)); coin(...to, u * (1.05 + (calm() ? 0 : .07 * Math.sin(now / 240))) * z); g.globalAlpha = 1;
  }
  const deals = p => part(p, .06, .66) * peace.length;
  function lines(p, a, now) { // договоры: нить дотягивается до столицы, и область зеленеет
    const n = deals(p), from = View.toS(...city(ME), 14); g.lineCap = 'round';
    peace.forEach((r, i) => {
      const t = lim((n - i) * 1.02); if (t <= 0) return; const to = View.toS(...city(r), 14), path = () => { g.beginPath(); g.moveTo(...from); for (let q = 1; q <= 24; q++) { if (q / 24 > t) { g.lineTo(...arc(from, to, t)); break; } g.lineTo(...arc(from, to, q / 24)); } };
      g.globalAlpha = a; path(); g.strokeStyle = 'rgba(14,40,30,.55)'; g.lineWidth = 5; g.stroke(); path(); g.strokeStyle = '#c9f5d1'; g.lineWidth = 2.2; g.setLineDash([u * .5, u * .4]); g.lineDashOffset = calm() ? 0 : -now / 40; g.stroke(); g.setLineDash([]);
      const h = arc(from, to, t); circle(...h, u * .4, '#1f6d47'); circle(...h, u * .24, '#e9fbe9');
    }); g.globalAlpha = a; circle(...from, u * .62, '#1f6d47'); circle(...from, u * .4, '#ffd98a'); g.globalAlpha = 1;
  }
  function rocket(p, a, now) {
    const [bx, by] = View.toS(...View.cityOf(PAD), 10), f = part(p, .3, 1), rise = f * f * (1.7 - .7 * f), at = v => [bx + W * .13 * v * v, by - v * (by + u * 8)], shake = calm() ? 0 : f > 0 && rise < .1 ? Math.sin(now / 18) * u * .06 : 0; g.globalAlpha = a;
    const puff = (x, y, r, o) => { const q = g.createRadialGradient(x, y - r * .2, 0, x, y, r); q.addColorStop(0, `rgba(250,246,236,${o})`); q.addColorStop(.6, `rgba(222,216,204,${o * .55})`); q.addColorStop(1, 'rgba(200,196,188,0)'); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
    if (f > 0) { const m = Math.min(1, f * 7); for (let i = 0; i < 12; i++) { const an = i / 12 * 6.283, w = Math.sin(now / 900 + i * 2) * u * .1 * !calm(); puff(bx + Math.cos(an) * u * 3.4 * m + w, by + Math.sin(an) * u * 1.1 * m, u * (1.2 + (i % 3) * .45) * m, .75 * (1 - rise * .8)); } }
    for (let i = 0; i < 46; i++) { const v = i / 46 * rise, age = rise - v, [x, y] = at(v), j = Math.sin(i * 12.9) * u * .35; puff(x + j * (1 + age * 3), y, u * (.55 + age * 2.6), .8 * Math.max(0, 1 - age * .95)); }
    const [x, y0] = at(rise), y = y0 - u * 1.5, s = u * mix(.115, .075, rise), [ax, ay] = at(rise + .02), turn = rise > .02 ? Math.atan2(ax - x, y0 - ay) : 0; g.save(); g.translate(x + shake, y); g.rotate(turn); g.scale(s, s);
    if (f > 0) { const l = 26 + (calm() ? 0 : Math.sin(now / 40) * 5) + rise * 10; for (const [w, k, c] of [[7, 1, '#e8662f'], [5, .72, '#ffc14d'], [2.6, .42, '#fff6d8']]) { g.fillStyle = c; g.beginPath(); g.moveTo(-w, 17); g.quadraticCurveTo(-w * .8, 17 + l * k * .6, 0, 17 + l * k); g.quadraticCurveTo(w * .8, 17 + l * k * .6, w, 17); g.fill(); } }
    g.strokeStyle = '#14282d'; g.lineWidth = 1.6; g.lineJoin = 'round'; const shape = (c, d) => { const q = new Path2D(d); g.fillStyle = c; g.fill(q); g.stroke(q); };
    shape('#c22f3d', 'M-8 4L-15 17L-7 15z'); shape('#c22f3d', 'M8 4L15 17L7 15z'); shape('#f4f3ea', 'M0-34C7-25 9-14 9-4L7 17H-7L-9-4C-9-14-7-25 0-34z'); shape('#c22f3d', 'M0-34C4-29 6.500-24 7.700-18H-7.700C-6.500-24-4-29 0-34z'); shape('#e6b14a', 'M-8.300 6H8.300L7.600 11H-7.600z'); g.beginPath(); g.arc(0, -8, 3.9, 0, 7); g.fillStyle = '#58c0c7'; g.fill(); g.stroke(); g.restore(); g.globalAlpha = 1;
  }
  function shades(p) { // тень под текстом с той стороны, где он стоит
    const sm = ui.phone(), tone = a => `rgba(17,42,49,${a})`; CH.forEach(([k], i) => {
      const a = near(p, i), s = SIDE[k]; if (a <= 0) return; g.globalAlpha = soft(a); let q;
      if (s === 'full') { g.fillStyle = tone(.8); g.fillRect(0, 0, W, H); return; } if (s === 'mid') return;
      if (s === 'low' || sm && W < H) { const h = s === 'low' && !sm ? 24 * u : W > H ? H * .95 : H * .62; q = g.createLinearGradient(0, H, 0, H - h); q.addColorStop(0, tone(1)); q.addColorStop(.6, tone(.92)); }
      else { const w = sm ? W * .56 : 50 * u, r = s === 'right' && !sm; q = g.createLinearGradient(r ? W : 0, 0, r ? W - w : w, 0); q.addColorStop(0, tone(1)); q.addColorStop(.3, tone(.97)); q.addColorStop(.68, tone(.84)); }
      q.addColorStop(1, tone(0)); g.fillStyle = q; g.fillRect(0, 0, W, H);
      if (s === 'low') { q = g.createLinearGradient(0, 0, W, 0); for (const [v, t] of [[0, 1], [.08, .96], [.3, 0], [.7, 0], [.92, .96], [1, 1]]) q.addColorStop(v, tone(t)); g.fillStyle = q; g.fillRect(0, 0, W, H); } // края стола прячем в темноту
    }); g.globalAlpha = 1;
  }
  const near = (p, i) => lim(Math.min(p - (OFF[i] - 1), OFF[i] + CH[i][2] + 1 - p)), hold = (p, i) => CH[i][2] ? lim((p - OFF[i]) / CH[i][2]) : 0;

  // ---------- цифры рядом с картой ----------
  const put = (e, k, v) => { if (e && e['_' + k] !== v) { e['_' + k] = v; if (k === 't') e.querySelector('b').textContent = v; else e.style.setProperty('--' + k, v); } };
  const fill = (e, n) => { if (e) [...e.querySelectorAll('i')].forEach((x, i) => put(x, 'v', (lim(n - i) * 100).toFixed(0) + '%')); };
  const gauge = (e, v, goal) => { if (!e) return; put(e, 't', pct(v)); put(e, 'v', (v * 100).toFixed(1) + '%'); e.classList.toggle('won', v >= goal); };
  function numbers(i, p) {
    if (i === 2) gauge(el.dom, war.share[taken(warStep(p))], N().dom);
    if (i === 3) { gauge(el.econ, money.share[bought(p)], N().econ); fill(el.econY, part(p, .7, .96) * 3); }
    if (i === 4) { const n = Math.floor(deals(p) + .001); put(el.calm, 't', String(n)); el.calm.classList.toggle('won', n === peace.length); fill(el.peaceY, part(p, .7, .96) * 3); }
    if (i === 5) { const n = part(p, .02, .32) * 25; if (el.tech) [...el.tech.children].forEach((row, r) => fill(row, lim(n - r * 5, 0, 5))); gauge(el.proj, part(p, .34, .98), 1); }
  }
  const warStep = p => Math.floor(part(p, .12, .92) * war.steps + .001);

  // ---------- прокрутка ----------
  function go(i, still) { // встать на главу и дать ей проиграться самой; колесо или палец сразу перехватывают
    i = lim(i, 0, CH.length - 1); const h = road.clientHeight, to = OFF[i] + CH[i][2] * (i ? .97 : 0), from = road.scrollTop / h; Sound.play('select'); touched = false;
    if (calm() || still) { cur = to; road.scrollTop = to * h; return; }
    if (Math.abs(i - seen) > 1) { glide = { from: { ...View.cam }, t: performance.now(), ms: 900 }; cur = OFF[i]; road.scrollTop = cur * h; road.animate([{ opacity: 0 }, { opacity: 1 }], 600); tween = { a: OFF[i], b: to, t: performance.now() + 700, ms: 400 + CH[i][2] * 2600 }; }
    else tween = { a: from, b: to, t: performance.now(), ms: 900 + CH[i][2] * 2600 * (to > from ? 1 : 0) };
  }
  const free = () => { tween = null; };
  function frame(now) {
    if (!on || !box) return; const dt = Math.min(60, now - last || 16); last = now; const r = fx.getBoundingClientRect(); if (!r.width) return;
    u = parseFloat(getComputedStyle(document.documentElement).fontSize); const dpr = Math.min(2, devicePixelRatio || 1); if (W !== r.width || H !== r.height || fx.width !== Math.round(r.width * dpr)) { W = r.width; H = r.height; fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr); drawn = ''; }
    plan(); layout(); let p = 0;
    if (road) {
      const h = road.clientHeight; if (tween && now >= tween.t) { const t = lim((now - tween.t) / tween.ms); road.scrollTop = mix(tween.a, tween.b, t * t * (3 - 2 * t)) * h; if (t >= 1) tween = null; }
      const goal = road.scrollTop / h; cur = calm() || Math.abs(goal - cur) < .0008 ? goal : cur + (goal - cur) * (1 - Math.exp(-dt / 90)); p = cur;
    }
    let i = 0; while (i < CH.length - 1 && p >= OFF[i + 1] - .5) i++; const q = hold(p, i), live = mode === 'live';
    if (live && i !== seen) { seen = i; box.querySelectorAll('.dots button').forEach((b, n) => { b.classList.toggle('on', n === i); b.setAttribute('aria-current', n === i); }); box.querySelectorAll('.sc').forEach((s, n) => { s.inert = n !== i; }); View.spot(CH[i][0] === 'pick' ? ME : null); if (i !== 6) light(null); tour = 0; }
    setWorld(!live ? 'base' : i === 2 ? 'war:' + warStep(q) : i === 4 ? 'peace:' + Math.floor(deals(q) + .001) : 'base'); if (live) numbers(i, q);
    // камера
    let c = live ? camAt(p) : cams.mid; View.halt(); if (glide) { glide.from = glide.from || { ...View.cam }; const t = calm() || ui.phone() && now - t0 < 100 ? 1 : lim((now - glide.t) / glide.ms); c = between(glide.from, c, soft(t)); if (t >= 1) glide = null; }
    const m = View.cam, moved = Math.abs(m.x - c.x) + Math.abs(m.y - c.y) > .02 || Math.abs(m.k / c.k - 1) > 1e-5; if (moved) { Object.assign(m, c); View.touch(); }
    if (live && i === 6 && !touched && !calm() && near(p, 6) > .9 && now - tour > 1500) { tour = now; light(TOUR[Math.floor(now / 1500) % TOUR.length]); }
    // рисунок: заново, только если что-то сдвинулось или в сцене есть своё движение
    const boom = live ? (calm() ? 1 : soft(part(now, t0 + (ui.phone() ? 250 : 780), t0 + (ui.phone() ? 1450 : 1980)))) * (1 - soft(part(p, .06, 1))) : 0, alive = !calm() && live && (boom > 0 || near(p, 3) > .3 || near(p, 4) > .3 || near(p, 5) > .3), sig = [p.toFixed(4), boom.toFixed(3), mode, W, H, key].join(); if (!alive && !moved && sig === drawn) return; drawn = sig;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); if (!live) { g.fillStyle = 'rgba(17,42,49,.84)'; g.fillRect(0, 0, W, H); return; }
    pieces(boom, now); const a = n => soft(part(near(p, n), .3, .9)); if (a(1)) pins(hold(p, 1) * .7 + part(p, OFF[1] - .35, OFF[1]) * .3, a(1)); shades(p); if (a(3)) coins(hold(p, 3), a(3), now); if (a(4)) lines(hold(p, 4), a(4), now); if (a(5)) rocket(hold(p, 5), a(5), now);
  }

  // ---------- клавиатура ----------
  function light(c) { // клавиша загорается, рядом её смысл
    if (!box) return; for (const b of box.querySelectorAll('.key.on')) b.classList.remove('on'); const x = box.querySelector('.kx'); if (!c || !KEYS[c] || !x) return; const b = box.querySelector(`.key[data-k="${c}"]`); if (b) b.classList.add('on');
    if (x._c !== c) { x._c = c; x.innerHTML = `<b>${KEYS[c][0]}</b><strong>${KEYS[c][1]}</strong><p>${KEYS[c][2]}</p>`; }
  }
  const codeOf = e => e.key === 'Shift' ? 'Shift' : e.code === 'NumpadAdd' ? 'Equal' : e.code === 'NumpadSubtract' ? 'Minus' : e.code;
  document.addEventListener('keydown', e => {
    if (!on || !$('modal').hidden || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Escape' || e.key === 'Tab') return; const c = codeOf(e), btn = e.target.closest && e.target.closest('button'); if (btn && (c === 'Space' || c === 'Enter')) return;
    if ((mode === 'still' || seen === 6) && KEYS[c]) { e.preventDefault(); if (!e.repeat) { touched = true; light(c); Sound.play('hop'); } return; }
    if (mode !== 'live') return; const d = /^(ArrowDown|ArrowRight|PageDown|Space)$/.test(c) ? 1 : /^(ArrowUp|ArrowLeft|PageUp)$/.test(c) ? -1 : 0, to = c === 'Home' ? 0 : c === 'End' ? CH.length - 1 : d ? seen + d : null; if (to === null) return; e.preventDefault(); if (!e.repeat) go(to);
  });
  document.addEventListener('pointerover', e => { const b = on && e.pointerType === 'mouse' && e.target.closest('.key[data-k]'); if (b) { touched = true; light(b.dataset.k); } });
  document.addEventListener('click', e => {
    if (!on) return; const b = e.target.closest('.key[data-k]'); if (b) { touched = true; light(b.dataset.k); return; }
    const q = e.target.closest('[data-h]'); if (!q) return; const k = q.dataset.h; if (k === 'mode') { Sound.play('select'); setMode(q.dataset.v); } else if (k === 'go') go(+q.dataset.v); else if (k === 'next') go(1); else if (k === 'play') ui.toStart(); else if (k === 'multi') Net.open();
  });
  for (const t of ['wheel', 'touchstart', 'pointerdown']) document.addEventListener(t, free, { passive: true });
  return { attach(x) { ui = x; }, open, stop, frame, get on() { return on; } };
})();
