// Мультиплеер в браузере: профиль → список комнат → лобби → партия на сервере.
const Net = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ui = null, me = null, screen = null, v = 0, timer = 0, gen = 0, room = null, joining = null, noteSeen = 0, inGame = false, speed = 0, fails = 0;
  const answered = { ev: new Set(), of: new Set(), split: new Set(), ask: new Set() };

  async function api(path, body) {
    const r = await fetch('api/' + path, { method: body ? 'POST' : 'GET', headers: { 'X-Token': me ? me.token : '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify({ me: me.name, col: me.col, ...body }) : undefined, cache: 'no-store' });
    return r.json();
  }
  async function act(path, body) { // действие с сообщением об ошибке
    try { const r = await api(path, body || {}); if (!r.ok) ui.say(r.error, 1); return r; } catch { ui.say('Нет связи с сервером', 1); return { ok: false }; }
  }

  // ---------- экраны ----------
  function show(name, html) { if (name !== 'rooms' && name !== 'lobby') stop(); screen = name; const e = $('net'), same = e.dataset.page === name; if (same && name === 'lobby') return ui.morph(e, html); e.className = /^(lobby|rooms|howto)$/.test(name) ? name : name === 'settings' ? 'setup' : name === 'profile' ? 'idp' : 'page'; e.dataset.page = name; if (same) ui.morph(e, html); else { e.innerHTML = html; ui.relayout(); } }
  function stop() { gen++; clearTimeout(timer); }
  const head = (title, back, label, aside) => `<header class="ph"><button class="back" data-n="${back}" data-back>← <span>${label}</span> <kbd>Esc</kbd></button><h2 class="nt">${title}</h2>${aside ? `<div class="aside">${aside}</div>` : ''}</header>`;
  const keys = l => `<footer class="keys">${l.map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join('')}</footer>`;

  // игра открыта у себя или в домашней сети (а не с сайта в интернете)
  const local = () => location.protocol === 'file:' || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]$)|\.local$/.test(location.hostname);
  async function open() {
    stop(); const g = gen;
    try { if (!(await (await fetch('api/ping')).json()).ok) throw 0; } catch { if (g !== gen) return; ui.showNet(); return show('off', `${head('Мультиплеер', 'close', 'Главное меню')}<div class="body"><section class="bx off">${local() ? `<h3>Сервер игры не запущен</h3><p>Запусти в папке игры <b>start.bat</b> (или <b>node server.js</b>) и открой http://localhost:3000</p>` : '<h3>Мультиплеер на сайте пока недоступен</h3><p>Играть с друзьями можно на компьютере с папкой игры. А здесь работает одиночная игра.</p>'}</section></div>`); }
    if (g !== gen) return; me = Profiles.mine();
    if (me) return roomsScreen(); Passport.open('multi');
  }
  // список комнат: карточки слева, справа та же карта, что на главной, но мышь её не трогает
  function roomsScreen() { stop(); joining = null; room = null; seen = null; ui.turn(roomsDraw); refresh(gen); }
  function roomsDraw() {
    ui.showNet(); ui.homeMap(); ui.table(.5);
    show('rooms', `${head('Мультиплеер', 'close', 'Главное меню', `<span><i>Профиль: </i><i class="dot" style="--c:${me.col}"></i><b>${esc(me.name)}</b></span><button data-n="profile">Сменить</button>`)}
      <div class="col"><section class="bx rl"><h3>Открытые комнаты<span>обновляется само</span></h3><div id="rooms" class="ls"><p class="none"><span>Загружаю…</span></p></div></section>
      <section class="bx rnew"><h3>Своя комната</h3><form data-f="create"><input name="name" maxlength="32" placeholder="Название комнаты" aria-label="Название комнаты" required autocomplete="off"><input name="pass" type="password" maxlength="100" placeholder="Пароль (можно пустой)" aria-label="Пароль" autocomplete="new-password"><button class="b p">Создать комнату</button></form><p class="note">Друзья увидят её в своём списке. Год и сложность выберешь внутри.</p></section></div>${keys([['N', 'новая комната'], ['1–9', 'войти в комнату'], ['Enter', 'подтвердить'], ['Esc', 'меню']])}`);
    shown = []; $('rooms')._h = '';
  }
  let shown = [];
  function drawRooms() {
    const h = shown.length ? shown.map(r => `<div class="room"><button class="b grow" data-n="want" data-v="${r.id}"><span><b>${esc(r.name)}</b><small>Хозяин: ${esc(r.host)}</small></span><span>${r.players} из ${r.max}<small>${r.locked ? 'с паролем' : 'без пароля'}</small></span><span>${r.y} год<small>${r.mode === 'conq' ? 'завоевание, ' : ''}${r.way ? 'из района' : 'за область'}</small></span><em>Войти</em></button>${joining === r.id ? `<form data-f="join"><input name="pass" type="password" maxlength="100" placeholder="Пароль комнаты" autocomplete="off"><button class="b p">Войти в комнату</button></form>` : ''}</div>`).join('') : '<p class="none"><span>Пока нет ни одной. Создай свою, друзья увидят её здесь.</span></p>';
    const e = $('rooms'); if (e && e._h !== h && !(joining && e.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { e.innerHTML = h; e._h = h; }
  }
  async function refresh(g) {
    try { const r = await api('rooms'); if (g !== gen) return; if (r.mine) return enterRoom(); shown = r.rooms; drawRooms(); } catch { }
    if (g === gen) timer = setTimeout(() => refresh(g), 2000);
  }

  // ---------- корочки соперников ----------
  // Свою отдаём серверу при входе, чужую берём, когда на неё смотрят, и помним, пока не сменится
  const cards = new Map();
  function card(r) { // корочка живого соперника в области r; нет там игрока — null
    const p = inGame && room && room.players.find(x => x.region === r && !x.you); if (!p) return null;
    const key = p.k + ':' + p.card;
    if (p.card && !cards.has(key)) { cards.set(key, null); api('card?k=' + p.k).then(x => { if (x.card) { cards.set(key, x.card); ui.repaint(); } else cards.delete(key); }, () => cards.delete(key)); }
    return { ...cards.get(key), name: p.name, col: p.col || '#3f6fb5' };
  }

  // ---------- комната ----------
  function enterRoom() { cards.clear(); if (me) api('card', Passport.share(me)).catch(() => { }); stop(); v = 0; noteSeen = 0; inGame = false; seen = null; answered.ev.clear(); answered.of.clear(); answered.split.clear(); answered.ask.clear(); poll(gen); }
  async function poll(g) {
    let wait = 0;
    try {
      const d = await api('sync?v=' + v); if (g !== gen) return; fails = 0;
      if (d.phase === 'none') { drawing = null; if (inGame) { inGame = false; ui.toStart(); } ui.say('Комната закрыта', 1); return roomsScreen(); }
      const changed = d.v !== v; v = d.v;
      if (changed) { if (d.phase === 'lobby') lobby(d); else game(d); if (d.note && d.note.id !== noteSeen && !drawing) { noteSeen = d.note.id; ui.say(d.note.text); } }
      wait = d.phase === 'game' ? 200 : 100;
    } catch (e) { if (g !== gen) return; console.error(e); if (++fails === 3) ui.say('Связь с сервером пропала, пробую снова', 1); wait = 1500; }
    timer = setTimeout(() => poll(g), wait);
  }
  // Комната: та же страница, что и одиночная игра, только вместе. Слева настройки и игроки, справа плакат своей области,
  // внизу годы, над картой готовые фразы. Кто что выбрал, видно прямо на карте.
  const inkOf = c => c ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)).join() : '236,236,224'; // цвет из профиля игрока
  let seen = null, drawing = null, target = '';
  const NEW = 1300, SAY = 4500; // мс: сколько въезжает новый игрок и висит фраза
  function news(d) { // что изменилось с прошлого раза: вошли, вышли, готовы, сказали
    const now = Date.now(), first = !seen, was = seen || { in: {}, say: {}, ok: {} }, nx = { in: {}, say: {}, ok: {} }, fx = new Set();
    for (const p of d.players) {
      nx.in[p.name] = was.in[p.name] ?? (first ? 0 : now); nx.ok[p.name] = p.ready; if (!first && !(p.name in was.in)) fx.add('join'); if (!first && p.ready && !was.ok[p.name]) fx.add('ready');
      const w = was.say[p.name]; if (p.say) { const fresh = !w || w.id !== p.say.id; nx.say[p.name] = fresh ? { id: p.say.id, t: first ? 0 : now, at: performance.now() } : w; if (fresh && !first) { fx.add('say'); setTimeout(() => screen === 'lobby' && room && lobby(room), SAY + 50); } }
    }
    if (!first && Object.keys(was.in).some(n => !(n in nx.in))) fx.add('gone'); for (const k of ['join', 'gone', 'ready', 'say']) if (fx.has(k)) { Sound.play(k); break; } seen = nx;
  }
  const phrase = p => p.say && seen.say[p.name] && Date.now() - seen.say[p.name].t < SAY ? DATA.phrases[p.say.i] : '';
  function lobby(d) {
    const first = screen !== 'lobby' || !room || room.id !== d.id; if (first) seen = null; const was = first ? null : room; room = d; news(d);
    if (first) { target = ''; ui.turn(() => { ui.showNet(); if (ui.yearNow() !== d.cfg.y) ui.stageMap(d.cfg.y, d.cfg.diff); show('lobby', lobbyHtml(d)); }); } else { if (was.cfg.y !== d.cfg.y) ui.stageMap(d.cfg.y, d.cfg.diff); show('lobby', lobbyHtml(d)); }
    const L = new Map(), my = d.players.find(p => p.you), key = p => d.cfg.way ? p.d && '#' + p.d : p.region; for (const p of d.players) if (key(p)) L.set(key(p), p.you ? '230,177,74' : inkOf(p.col));
    ui.table(.42); View.hold(L); View.spot(key(my) || null); // выбранные области светятся, остальная страна темнее
    const old = View.st.tags || []; View.st.tags = d.players.filter(p => p.region).map(p => { const o = old.find(t => t.n === p.name && t.o === p.region && t.d === (d.cfg.way ? p.d : null)); return { o: p.region, d: d.cfg.way ? p.d : null, n: p.name, col: p.col, you: p.you, ok: p.ready, say: phrase(p), sayAt: seen.say[p.name] ? seen.say[p.name].at : 0, at: o ? o.at : performance.now() }; }); View.touch();
    const i = info(d), t = i.name + d.cfg.y; $('net').style.setProperty('--me', i.col); if (t !== target) { target = t; Solo.grow(ui.posterVal(i), ui.calm(), $('net')); }
  }
  function info(d) {
    const c = d.cfg, my = d.players.find(p => p.you), busy = new Set(d.players.filter(p => !p.you && p.region).map(p => p.region)); if (my.region) return c.way ? ui.infoWay(my.d, c.y) : ui.infoRegion(my.region, c.y);
    const A = c.way ? Sim.wayAreas(c.y) : null, n = A ? Object.keys(A).filter(r => !busy.has(r)).reduce((s, r) => s + A[r].length, 0) : total(d) - busy.size; return ui.infoRand(c, n, 'Когда все готовы, свет побежит по карте и найдёт место каждому, кто не выбрал. Хочешь выбрать сам, нажми на карту.');
  }
  const total = d => d.cfg.way ? Object.keys(Sim.wayAreas(d.cfg.y)).length : Object.keys(DATA.regions).filter(r => !DATA.scenarios.find(s => s.y === d.cfg.y).merge[r]).length;
  function lobbyHtml(d) {
    const c = d.cfg, Y = DATA.scenarios, y0 = Y[0].y, span = Y[Y.length - 1].y - y0, pos = y => ((y - y0) / span * 100).toFixed(1) + '%', my = d.players.find(p => p.you), busy = new Set(d.players.filter(p => !p.you && p.region).map(p => p.region)), others = d.players.filter(p => !p.host), wait = others.filter(p => !p.ready), all = total(d), rest = all - d.players.length, lock = d.host ? '' : 'disabled', now = Date.now();
    const seg = (name, items, cur) => `<div class="seg">${items.map(([v, n]) => `<button data-n="${name}" data-v="${v}" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}" ${lock}>${n}</button>`).join('')}</div>`;
    const seat = p => p.region ? c.way ? Sim.D0[p.d].n : DATA.regions[p.region].s : 'жребий', st = p => p.host ? '<em class="hs">хозяин</em>' : p.ready ? '<em class="ok">готов ✓</em>' : '<em>выбирает</em>';
    const row = p => { const s = phrase(p); return `<div class="pr${now - seen.in[p.name] < NEW ? ' new' : ''}${p.you ? ' you' : ''}" data-k="${esc(p.name)}"><span class="sw${p.region ? '' : ' un'}" style="background:${p.region ? DATA.regions[c.way ? 'd' + p.d : p.region].col : 'transparent'}"></span><b><i class="dot" style="--c:${p.col || '#ecece0'}"></i>${esc(p.name)}</b>${s ? `<q>${esc(s)}</q>` : `<small>${esc(seat(p))}</small>`}${st(p)}</div>`; };
    const names = l => l.length > 2 ? `${l.length} ${ui.plural(l.length, 'игрока', 'игроков', 'игроков')}` : l.map(p => esc(p.name)).join(' и ');
    const foot = d.host ? `<div class="go"><button class="b p${others.length && !wait.length ? ' lit' : ''}" data-n="start" ${wait.length ? 'disabled' : ''}>Начать игру <kbd>Enter</kbd></button><p>${wait.length ? `Ждём: ${names(wait)}` : others.length ? 'Все готовы' : 'Можно начать и одному'}</p></div>`
      : `<div class="go"><button class="b ${d.ready ? 'on' : 'p'}" data-n="ready">${d.ready ? 'Готов ✓' : 'Готов'} <kbd>Пробел</kbd></button><p>${!d.ready ? 'Хозяин начнёт, когда готовы все' : wait.length ? `Ждём: ${names(wait)}` : 'Все готовы, ждём хозяина'}</p></div>`;
    return `<header class="ph"><button class="back" data-n="leave" data-back>← <span>Выйти из комнаты</span> <kbd>Esc</kbd></button><h2 class="nt" style="--nt:${Math.max(1.02, Math.min(1.8, 32 / d.name.length)).toFixed(2)}" title="${esc(d.name)}">${esc(d.name)}</h2></header>
      <div class="solo"><div class="left"><section class="cx set">${seg('mode', [['', 'Обычный'], ['conq', 'Завоевание']], c.mode || '')}${seg('way', [[0, 'За область'], [1, 'Из района']], c.way)}<label><span class="mut">Выбери здесь или нажми на карту</span>${c.way ? `<select data-c="pickd" aria-label="Мой район"><option value="" ${my.d ? '' : 'selected'}>Решит жребий</option>${ui.wayOptions(c.y, my.d, busy)}</select>` : `<select data-c="pick" aria-label="Моя область"><option value="" ${my.region ? '' : 'selected'}>Случайная</option>${ui.regionOptions(my.region, busy)}</select>`}</label>
        <div class="riv"><h3>Соперники${d.host ? '' : '<span>меняет хозяин</span>'}</h3>${seg('diff', DATA.difficulty.map(x => [x.id, x.n]), c.diff)}</div></section>
      <section class="cx crewx"><h3>Игроки<span>${d.players.length} из ${all}</span></h3><div class="prs${d.players.length > 7 ? ' two' : ''}">${d.players.map(row).join('')}</div><p class="note">${rest > 0 ? c.way ? 'Остальные области возьмёт ИИ' : rest === 1 ? 'Последнюю область возьмёт ИИ' : `Ещё ${ui.lots(rest, 0)} возьмёт ИИ` : 'Все места заняты'}</p></section></div>
      <div class="right poster">${ui.posterHtml(info(d), foot)}</div>
      <nav class="line" aria-label="Год начала"><div class="years" style="--x:${pos(c.y)}">${Y.map(s => `<button data-n="year" data-v="${s.y}" style="--x:${pos(s.y)}" class="${s.y === c.y ? 'on' : s.y < c.y ? 'past' : ''}" aria-pressed="${s.y === c.y}" ${lock}><strong>${s.y}</strong><i></i><b>${s.t}</b></button>`).join('')}</div><p class="yeard">${esc(Y.find(s => s.y === c.y).d)}</p></nav>
      <div class="phr" role="group" aria-label="Готовые фразы">${DATA.phrases.map((t, i) => `<button data-n="say" data-v="${i}">${esc(t)}</button>`).join('')}</div></div>`;
  }
  function game(d) {
    const S = d.S; speed = d.speed;
    S.ev = S.ev.filter(e => !answered.ev.has(e.id)); S.of = S.of.filter(o => !answered.of.has(o.id)); S.split = (S.split || []).filter(o => !answered.split.has(o.id)); S.ask = (S.ask || []).filter(o => !answered.ask.has(o.id));
    if (drawing) { drawing.d = d; return; }
    const first = !inGame; if (first && screen === 'lobby' && d.lots && d.lots.some(l => l.you) && !ui.calm()) return draw(d);
    room = d; screen = null; inGame = true; ui.remote(S, d.you, speed, first); if (first) act('game/here');
  }
  function draw(d) { // партия началась: страница уходит, остаётся карта и общий жребий
    const my = drawing = { d }; screen = null;
    const end = soft => { if (drawing !== my) return; drawing = null; room = my.d; inGame = true; ui.remote(my.d.S, my.d.you, my.d.speed, true, soft); if (my.d.note) { noteSeen = my.d.note.id; ui.say(my.d.note.text); } act('game/here'); };
    ui.roomDraw(d, () => my.d.S).then(() => end(true), e => { console.error(e); end(false); });
  }
  function leave() { stop(); inGame = false; drawing = null; act('room/leave').then(() => me && roomsScreen()); }

  // ---------- партия ----------
  function cmd(c) {
    if (c.t === 'event') answered.ev.add(c.id); if (c.t === 'answer') answered.of.add(c.id); if (c.t === 'split') answered.split.add(c.id); if (c.t === 'ask') answered.ask.add(c.id);
    const back = r => { if (!r.ok) { answered.ev.delete(c.id); answered.of.delete(c.id); answered.split.delete(c.id); if (c.t === 'ask') answered.ask.delete(c.id); } return r; }; // не прошло: окно покажется снова
    return api('game/cmd', { c }).then(r => back(r.ok ? r.r : { ok: 0, m: r.error }), () => back({ ok: 0, m: 'Нет связи с сервером' }));
  }
  const time = n => { act('game/speed', { speed: n }); };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-n]'); if (!el || el.disabled) return; const k = el.dataset.n, val = el.dataset.v;
    if (k === 'close') { stop(); Pages.home(); }
    else if (k === 'profile') Passport.open('multi');
    else if (k === 'want') { const r = shown.find(x => x.id === val); if (!r) return; if (!r.locked) return void act('room/join', { id: val, pass: '' }).then(x => x.ok && enterRoom()); joining = joining === val ? null : val; const box = $('rooms'); box._h = ''; if (document.activeElement) document.activeElement.blur(); drawRooms(); const i = box.querySelector('input'); if (i) i.focus(); }
    else if (k === 'leave') leave();
    else if (k === 'year') act('lobby/settings', { y: +val });
    else if (k === 'diff') act('lobby/settings', { diff: +val });
    else if (k === 'way') act('lobby/settings', { way: +val });
    else if (k === 'mode') act('lobby/settings', { mode: val });
    else if (k === 'say') act('lobby/say', { i: +val });
    else if (k === 'ready') act('lobby/ready', { ready: !room.ready });
    else if (k === 'start') act('lobby/start');
  });
  // горячие клавиши комнат и лобби
  let esc1 = 0;
  document.addEventListener('keydown', e => {
    if ($('net').hidden || $('net').dataset.page === 'profile' || !$('modal').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const typing = /INPUT|SELECT|TEXTAREA/.test(e.target.tagName), press = sel => { const b = $('net').querySelector(sel); if (b && !b.disabled) { e.preventDefault(); b.click(); } };
    if (e.key === 'Escape') { if (typing) return e.target.blur(); if (screen === 'lobby' && Date.now() - esc1 > 3000) { esc1 = Date.now(); return ui.say('Нажми Esc ещё раз, чтобы выйти из комнаты'); } return press('[data-back]'); }
    if (typing || e.target.tagName === 'BUTTON') return;
    if (screen === 'lobby') { if (e.code === 'Space') press('[data-n=ready]'); if (e.key === 'Enter') press('[data-n=start]'); }
    if (screen === 'rooms') { if (e.code === 'KeyN') { e.preventDefault(); $('net').querySelector('[data-f=create] input').focus(); } const n = /^Digit([1-9])$/.exec(e.code); if (n) press(`#rooms .room:nth-child(${n[1]}) [data-n=want]`); }
  });
  // после клика мышью кнопка не держит фокус: Enter и пробел остаются горячими клавишами
  document.addEventListener('click', e => { const b = e.detail && e.target.closest('button'); if (b && !b.closest('#modal')) b.blur(); });
  document.addEventListener('submit', e => {
    const f = e.target.dataset && e.target.dataset.f; if (!f) return; e.preventDefault(); const q = new FormData(e.target);
    if (f === 'create') act('room/create', { name: q.get('name'), pass: q.get('pass') }).then(x => x.ok && enterRoom());
    if (f === 'join') act('room/join', { id: joining, pass: q.get('pass') }).then(x => x.ok && enterRoom());
  });
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.c === 'pick') { act('lobby/pick', { region: e.target.value || null }); e.target.blur(); } if (e.target.dataset && e.target.dataset.c === 'pickd') { act('lobby/pick', { d: e.target.value || null }); e.target.blur(); } });

  return {
    attach(x) { ui = x; }, open, show, cmd, time, leave, card,
    mapPick(r, d) {
      if (screen !== 'lobby' || !room) return; const q = room.players.find(p => p.region === r && !p.you), no = m => { ui.say(m, 1); Sound.play('no'); }; if (q) return no(`Здесь уже ${q.name}. Выбери другую область`);
      if (room.cfg.way) { const l = Sim.wayAreas(room.cfg.y)[r]; if (!l) return no('Эта область слишком мала для такого старта'); if (!l.includes(d)) return no('Это центр области, его предстоит взять'); }
      Sound.play('select'); act('lobby/pick', room.cfg.way ? { d } : { region: r });
    },
    get online() { return inGame; }, get id() { return room && room.id; }, get players() { return room ? room.players : []; }
  };
})();
