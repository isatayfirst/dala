// Мультиплеер в браузере: профиль → список комнат → лобби → партия на сервере.
const Net = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ui = null, me = null, screen = null, v = 0, timer = 0, gen = 0, room = null, joining = null, noteSeen = 0, inGame = false, speed = 0, fails = 0;
  const answered = { ev: new Set(), of: new Set(), split: new Set(), ask: new Set() };

  async function api(path, body) {
    const r = await fetch('api/' + path, { method: body ? 'POST' : 'GET', headers: { 'X-Token': me ? me.token : '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify({ me: me.name, ...body }) : undefined, cache: 'no-store' });
    return r.json();
  }
  async function act(path, body) { // действие с сообщением об ошибке
    try { const r = await api(path, body || {}); if (!r.ok) ui.say(r.error, 1); return r; } catch { ui.say('Нет связи с сервером', 1); return { ok: false }; }
  }

  // ---------- экраны ----------
  function show(name, html) { if (name !== 'rooms' && name !== 'lobby') stop(); screen = name; const e = $('net'), same = e.dataset.page === name; e.className = name === 'lobby' ? 'lobby' : 'page'; e.dataset.page = name; if (same) ui.morph(e, html); else { e.innerHTML = html; ui.relayout(); } }
  function stop() { gen++; clearTimeout(timer); }
  const head = (title, back, label, aside) => `<header class="ph"><button class="back" data-n="${back}" data-back>← <span>${label}</span> <kbd>Esc</kbd></button><h2 class="nt">${title}</h2>${aside ? `<div class="aside">${aside}</div>` : ''}</header>`;
  const keys = l => `<footer class="keys">${l.map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join('')}</footer>`;

  // игра открыта у себя или в домашней сети (а не с сайта в интернете)
  const local = () => location.protocol === 'file:' || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\]$)|\.local$/.test(location.hostname);
  async function open() {
    stop(); ui.showNet();
    try { if (!(await (await fetch('api/ping')).json()).ok) throw 0; } catch { return show('off', `${head('Мультиплеер', 'close', 'Главное меню')}<div class="body"><section class="bx off">${local() ? `<h3>Сервер игры не запущен</h3><p>Запусти в папке игры <b>start.bat</b> (или <b>node server.js</b>) и открой http://localhost:3000</p>` : '<h3>Мультиплеер на сайте пока недоступен</h3><p>Играть с друзьями можно на компьютере с папкой игры. А здесь работает одиночная игра.</p>'}</section></div>`); }
    me = Profiles.current();
    if (me) return roomsScreen(); Pages.profile('multi');
  }
  function roomsScreen() {
    stop(); joining = null; room = null; ui.showNet();
    show('rooms', `${head('Мультиплеер', 'close', 'Главное меню', `<span><i>Профиль: </i><b>${esc(me.name)}</b></span><button data-n="profile">Сменить</button>`)}
      <div class="body split2"><section class="bx rl"><h3>Открытые комнаты<span>обновляется само</span></h3><div id="rooms" class="ls"><p class="none"><span>Загружаю…</span></p></div></section>
      <section class="bx rnew"><h3>Своя комната</h3><form data-f="create"><input name="name" maxlength="32" placeholder="Название комнаты" aria-label="Название комнаты" required autocomplete="off"><input name="pass" type="password" maxlength="100" placeholder="Пароль (можно пустой)" aria-label="Пароль" autocomplete="new-password"><button class="b p">Создать комнату</button></form><p class="note">Друзья увидят комнату в своём списке. Год и сложность выберешь внутри.</p></section></div>${keys([['N', 'новая комната'], ['1–9', 'войти в комнату'], ['Enter', 'подтвердить'], ['Esc', 'меню']])}`);
    shown = []; $('rooms')._h = ''; refresh(gen);
  }
  let shown = [];
  function drawRooms() {
    const h = shown.length ? shown.map(r => `<div class="room"><button class="b grow" data-n="want" data-v="${r.id}"><span><b>${esc(r.name)}</b><small>Хозяин: ${esc(r.host)}${r.way ? ', старт из района' : ''}</small></span><span>${r.y} год</span><span>${r.players} из ${r.max}</span><span>${r.locked ? 'с паролем' : 'открыта'}</span><em>Войти</em></button>${joining === r.id ? `<form data-f="join"><input name="pass" type="password" maxlength="100" placeholder="Пароль комнаты" autocomplete="off"><button class="b p">Войти в комнату</button></form>` : ''}</div>`).join('') : '<p class="none"><span>Пока нет ни одной. Создай свою, друзья увидят её здесь.</span></p>';
    const e = $('rooms'); if (e && e._h !== h && !(joining && e.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { e.innerHTML = h; e._h = h; }
  }
  async function refresh(g) {
    try { const r = await api('rooms'); if (g !== gen) return; if (r.mine) return enterRoom(); shown = r.rooms; drawRooms(); } catch { }
    if (g === gen) timer = setTimeout(() => refresh(g), 2000);
  }

  // ---------- комната ----------
  function enterRoom() { stop(); v = 0; noteSeen = 0; inGame = false; answered.ev.clear(); answered.of.clear(); answered.split.clear(); answered.ask.clear(); poll(gen); }
  async function poll(g) {
    let wait = 0;
    try {
      const d = await api('sync?v=' + v); if (g !== gen) return; fails = 0;
      if (d.phase === 'none') { if (inGame) { inGame = false; ui.toStart(); } ui.say('Комната закрыта', 1); return roomsScreen(); }
      const changed = d.v !== v; v = d.v;
      if (changed) { if (d.phase === 'lobby') lobby(d); else game(d); if (d.note && d.note.id !== noteSeen) { noteSeen = d.note.id; ui.say(d.note.text); } }
      wait = d.phase === 'game' ? 200 : 100;
    } catch (e) { if (g !== gen) return; console.error(e); if (++fails === 3) ui.say('Связь с сервером пропала, пробую снова', 1); wait = 1500; }
    timer = setTimeout(() => poll(g), wait);
  }
  const regName = (r, y) => y < 2020 && r === 'trk' ? 'Южно-Казахстанская' : DATA.regions[r].s;
  function lobby(d) {
    const way = d.cfg.way, areas = way ? Sim.wayAreas(d.cfg.y) : null, first = screen !== 'lobby' || !room || room.id !== d.id, y = d.cfg.y, sc = DATA.scenarios.find(s => s.y === y), regions = way ? Object.keys(areas) : Object.keys(DATA.regions).filter(r => !sc.merge[r]);
    const my = d.players.find(p => p.you), byR = (a, b) => regName(a, y).localeCompare(regName(b, y), 'ru'), seat = p => way ? `${Sim.D0[p.d].n}, ${regName(p.region, y)}` : regName(p.region, y), HARD = ['лёгкий', 'средний', 'трудный'];
    const mapChanged = first || room.cfg.y !== y || room.cfg.way !== way || room.you !== d.you || (room.players.find(p => p.you) || {}).d !== my.d; room = d;
    const taken = new Set(d.players.filter(p => !p.you && p.region).map(p => p.region)), others = d.players.filter(p => !p.host);
    const seg = (name, items, cur) => `<div class="seg">${items.map(([val, label]) => `<button data-n="${name}" data-v="${val}" class="${val === cur ? 'on' : ''}" ${d.host ? '' : 'disabled'}>${label}</button>`).join('')}</div>`;
    const html = `${head(esc(d.name), 'leave', 'Выйти из комнаты')}<div class="sides"><div class="side left"><h3>Игроки<span>${d.players.length} из ${regions.length}</span></h3><div class="pls">${d.players.map(p => `<div class="pl-row"><span class="sw" style="background:${p.region ? DATA.regions[p.region].col : 'transparent'}"></span><b>${esc(p.name)}${p.you ? ' (ты)' : ''}</b><span class="rg mut">${p.region ? esc(seat(p)) : way ? 'Случайный' : 'Случайная'}</span><span class="st ${p.host || p.ready ? 'good' : 'mut'}">${p.host ? 'хозяин' : p.ready ? 'готов' : 'ждём'}</span></div>`).join('')}${Array.from({ length: regions.length - d.players.length }, () => '<div class="pl-row free"><span class="sw"></span><span>Свободно</span></div>').join('')}</div></div><div class="side right"><h3>Режим</h3>${seg('way', [[0, 'За область'], [1, 'Из района']], way)}<h3>${way ? 'Мой район' : 'Моя область'}</h3>${way ? `<div class="rnd"><select data-c="pickd" aria-label="Мой район"><option value="">Сюрприз: узнаю в игре</option>${regions.sort(byR).map(r => `<optgroup label="${esc(regName(r, y))}${taken.has(r) ? ' (занята)' : ''}">${areas[r].slice().sort((a, b) => Sim.D0[a].n.localeCompare(Sim.D0[b].n, 'ru')).map(k => `<option value="${k}" ${my.d === k ? 'selected' : ''} ${taken.has(r) ? 'disabled' : ''}>${esc(Sim.D0[k].n)}: ${HARD[Sim.wayHard(k)]}</option>`).join('')}</optgroup>`).join('')}</select><button class="b" data-n="rnd" title="Выпадет любой район в свободной области. Не понравился, жми ещё раз">Случайный</button></div>` : `<select data-c="pick" aria-label="Моя область"><option value="">Случайная</option>${regions.sort((a, b) => regName(a, y).localeCompare(regName(b, y), 'ru')).map(r => `<option value="${r}" ${d.you === r ? 'selected' : ''} ${taken.has(r) ? 'disabled' : ''}>${esc(regName(r, y))}${taken.has(r) ? ' (занята)' : ''}</option>`).join('')}</select>`}<p class="note">${way ? 'Можно нажать на карту. В одной области только один игрок.' : 'Можно выбрать и нажатием на карту.'}</p>
      <h3>Период</h3>${seg('year', DATA.scenarios.map(s => [s.y, s.y]), y)}<p class="note l3"><b>${esc(sc.t)}.</b> ${esc(sc.d)}</p>
      <h3>Сложность ИИ</h3>${seg('diff', DATA.difficulty.map(x => [x.id, x.n]), d.cfg.diff)}<p class="note l3">${esc(DATA.difficulty[d.cfg.diff].d)} Остальными областями играет ИИ.</p>
      <div class="go">${d.host ? `<button class="b p" data-n="start" ${others.every(p => p.ready) ? '' : 'disabled'}>Начать игру</button>` : `<button class="b p ${d.ready ? 'on' : ''}" data-n="ready">${d.ready ? 'Готов ✓ (отменить)' : 'Я готов'}</button>`}</div></div></div>${keys(d.host ? [['Enter', 'начать игру'], ['Esc', 'дважды: выйти']] : [['Пробел', 'готов'], ['Esc', 'дважды: выйти']])}`;
    ui.showNet(); show('lobby', html);
    if (mapChanged) { ui.showMap(y, d.you, way ? my.d : null); ui.relayout(); }
  }
  function game(d) {
    const S = d.S; speed = d.speed; room = d; screen = null;
    S.ev = S.ev.filter(e => !answered.ev.has(e.id)); S.of = S.of.filter(o => !answered.of.has(o.id)); S.split = (S.split || []).filter(o => !answered.split.has(o.id)); S.ask = (S.ask || []).filter(o => !answered.ask.has(o.id));
    const first = !inGame; inGame = true; ui.remote(S, d.you, speed, first);
  }
  function leave() { stop(); inGame = false; act('room/leave').then(() => me && roomsScreen()); }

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
    else if (k === 'profile') Pages.profile('multi');
    else if (k === 'want') { const r = shown.find(x => x.id === val); if (!r) return; if (!r.locked) return void act('room/join', { id: val, pass: '' }).then(x => x.ok && enterRoom()); joining = joining === val ? null : val; const box = $('rooms'); box._h = ''; if (document.activeElement) document.activeElement.blur(); drawRooms(); const i = box.querySelector('input'); if (i) i.focus(); }
    else if (k === 'leave') leave();
    else if (k === 'year') act('lobby/settings', { y: +val });
    else if (k === 'diff') act('lobby/settings', { diff: +val });
    else if (k === 'way') act('lobby/settings', { way: +val });
    else if (k === 'rnd') { const my = room.players.find(p => p.you), busy = new Set(room.players.filter(p => !p.you && p.region).map(p => p.region)), A = Sim.wayAreas(room.cfg.y), l = Object.keys(A).filter(r => !busy.has(r)).flatMap(r => A[r]).filter(d => d !== my.d); act('lobby/pick', { d: l[Math.random() * l.length | 0] }); }
    else if (k === 'ready') act('lobby/ready', { ready: !room.ready });
    else if (k === 'start') act('lobby/start');
  });
  // горячие клавиши комнат и лобби
  let esc1 = 0;
  document.addEventListener('keydown', e => {
    if ($('net').hidden || !$('modal').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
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
    attach(x) { ui = x; }, open, show, cmd, time, leave,
    mapPick(r, d) { if (screen === 'lobby') act('lobby/pick', room && room.cfg.way ? { d } : { region: r }); },
    get online() { return inGame; }, get players() { return room ? room.players : []; }
  };
})();
