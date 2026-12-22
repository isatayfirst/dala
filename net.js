// Мультиплеер в браузере: профиль → список комнат → лобби → партия на сервере.
const Net = (() => {
  const $ = id => document.getElementById(id), esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ui = null, me = null, screen = null, v = 0, timer = 0, gen = 0, room = null, joining = null, noteSeen = 0, inGame = false, speed = 0, fails = 0;
  const answered = { ev: new Set(), of: new Set() };

  // профили лежат в браузере; выбранный профиль свой у каждой вкладки
  const profiles = () => { try { return JSON.parse(localStorage.getItem('dala.profiles')) || []; } catch { return []; } };
  const keep = l => { try { localStorage.setItem('dala.profiles', JSON.stringify(l)); } catch { } };
  const current = id => { try { if (id !== undefined) sessionStorage.setItem('dala.profile', id); return sessionStorage.getItem('dala.profile'); } catch { return null; } };
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');

  async function api(path, body) {
    const r = await fetch('api/' + path, { method: body ? 'POST' : 'GET', headers: { 'X-Token': me ? me.token : '', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify({ me: me.name, ...body }) : undefined, cache: 'no-store' });
    return r.json();
  }
  async function act(path, body) { // действие с сообщением об ошибке
    try { const r = await api(path, body || {}); if (!r.ok) ui.say(r.error, 1); return r; } catch { ui.say('Нет связи с сервером', 1); return { ok: false }; }
  }

  // ---------- экраны ----------
  const panel = (title, body, back) => `<h2 class="nt">${title}</h2>${body}<div class="row nav"><button class="b" data-n="${back}">Назад</button></div>`;
  function show(name, html) { screen = name; ui.showNet(); $('net').innerHTML = html; }
  function stop() { gen++; clearTimeout(timer); }

  async function open() {
    try { if (!(await (await fetch('api/ping')).json()).ok) throw 0; } catch { return show('off', panel('Мультиплеер', '<p>Сервер игры не запущен. Запусти в папке игры <b>start.bat</b> (или <b>node server.js</b>) и открой http://localhost:3000</p>', 'close')); }
    me = profiles().find(p => p.id === current()) || null;
    if (me) return roomsScreen(); profileScreen();
  }
  function profileScreen() {
    stop(); const l = profiles();
    show('profile', panel('Профиль', `${l.length ? `<div class="ls">${l.map(p => `<div class="row"><button class="b grow" data-n="use" data-v="${esc(p.id)}">${esc(p.name)}</button><button class="b s" data-n="forget" data-v="${esc(p.id)}" aria-label="Удалить профиль">✕</button></div>`).join('')}</div>` : '<p class="mut">Создай профиль: это имя увидят друзья.</p>'}
      <form data-f="profile"><input name="name" maxlength="20" placeholder="Имя игрока" required autocomplete="off"><button class="b p">Создать профиль</button></form>`, 'close'));
  }
  function roomsScreen() {
    stop(); joining = null; room = null;
    show('rooms', panel(`Комнаты`, `<p class="mut">Профиль: <b>${esc(me.name)}</b> <button class="b s" data-n="profile">Сменить</button></p>
      <h3>Активные комнаты</h3><div id="rooms" class="ls"><p class="mut">Загружаю…</p></div>
      <h3>Своя комната</h3><form data-f="create"><input name="name" maxlength="32" placeholder="Название комнаты" required autocomplete="off"><input name="pass" type="password" maxlength="100" placeholder="Пароль (можно пустой)" autocomplete="new-password"><button class="b p">Создать</button></form>`, 'close'));
    refresh(gen);
  }
  let shown = [];
  function drawRooms() {
    const h = shown.length ? shown.map(r => `<div class="room"><button class="b grow" data-n="want" data-v="${r.id}"><span><b>${esc(r.name)}</b><small>Хозяин: ${esc(r.host)} · ${r.y} год · ${r.players} из ${r.max}${r.locked ? ' · с паролем' : ''}</small></span><span>Войти</span></button>${joining === r.id ? `<form data-f="join"><input name="pass" type="password" maxlength="100" placeholder="Пароль комнаты" autocomplete="off"><button class="b p">Войти в комнату</button></form>` : ''}</div>`).join('') : '<p class="mut">Пока нет ни одной. Создай свою.</p>';
    const e = $('rooms'); if (e && e._h !== h && !(joining && e.contains(document.activeElement) && document.activeElement.tagName === 'INPUT')) { e.innerHTML = h; e._h = h; }
  }
  async function refresh(g) {
    try { const r = await api('rooms'); if (g !== gen) return; if (r.mine) return enterRoom(); shown = r.rooms; drawRooms(); } catch { }
    if (g === gen) timer = setTimeout(() => refresh(g), 2000);
  }

  // ---------- комната ----------
  function enterRoom() { stop(); v = 0; noteSeen = 0; inGame = false; answered.ev.clear(); answered.of.clear(); poll(gen); }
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
    const first = screen !== 'lobby' || !room || room.id !== d.id, y = d.cfg.y, sc = DATA.scenarios.find(s => s.y === y), regions = Object.keys(DATA.regions).filter(r => !sc.merge[r]);
    const mapChanged = first || room.cfg.y !== y || room.you !== d.you; room = d;
    const taken = new Set(d.players.filter(p => !p.you && p.region).map(p => p.region)), others = d.players.filter(p => !p.host);
    const seg = (name, items, cur) => `<div class="seg">${items.map(([val, label]) => `<button data-n="${name}" data-v="${val}" class="${val === cur ? 'on' : ''}" ${d.host ? '' : 'disabled'}>${label}</button>`).join('')}</div>`;
    const html = panel(esc(d.name), `<h3>Игроки: ${d.players.length} из ${regions.length}</h3><div class="ls">${d.players.map(p => `<div class="pl-row"><span class="sw" style="background:${p.region ? DATA.regions[p.region].col : 'transparent'}"></span><b>${esc(p.name)}${p.you ? ' (ты)' : ''}</b><span class="mut">${p.region ? esc(regName(p.region, y)) : 'Случайная'}</span><span class="${p.host || p.ready ? 'good' : 'mut'}">${p.host ? 'хозяин' : p.ready ? 'готов' : 'ждём'}</span></div>`).join('')}</div>
      <h3>Моя область</h3><select data-c="pick" aria-label="Моя область"><option value="">Случайная</option>${regions.sort((a, b) => regName(a, y).localeCompare(regName(b, y), 'ru')).map(r => `<option value="${r}" ${d.you === r ? 'selected' : ''} ${taken.has(r) ? 'disabled' : ''}>${esc(regName(r, y))}${taken.has(r) ? ' (занята)' : ''}</option>`).join('')}</select><p class="note">Область можно выбрать и нажатием на карту.</p>
      <h3>Период</h3>${seg('year', DATA.scenarios.map(s => [s.y, s.y]), y)}<p class="note">${esc(sc.t)}. ${esc(sc.d)}</p>
      <h3>Сложность ИИ</h3>${seg('diff', DATA.difficulty.map(x => [x.id, x.n]), d.cfg.diff)}<p class="note">${esc(DATA.difficulty[d.cfg.diff].d)} Остальными областями играет ИИ.</p>
      <div class="go">${d.host ? `<button class="b p" data-n="start" ${others.every(p => p.ready) ? '' : 'disabled'}>Начать игру</button>` : `<button class="b p ${d.ready ? 'on' : ''}" data-n="ready">${d.ready ? 'Готов ✓ (отменить)' : 'Я готов'}</button>`}</div>`, 'leave');
    const top = $('net').scrollTop; show('lobby', html); $('net').scrollTop = top;
    if (mapChanged) ui.showMap(y, d.you);
  }
  function game(d) {
    const S = d.S; speed = d.speed; room = d; screen = null;
    S.ev = S.ev.filter(e => !answered.ev.has(e.id)); S.of = S.of.filter(o => !answered.of.has(o.id));
    ui.remote(S, d.you, speed, !inGame); inGame = true;
  }
  function leave() { stop(); inGame = false; act('room/leave').then(() => me && roomsScreen()); }

  // ---------- партия ----------
  function cmd(c) {
    if (c.t === 'event') answered.ev.add(c.id); if (c.t === 'answer') answered.of.add(c.id);
    const back = r => { if (!r.ok) { answered.ev.delete(c.id); answered.of.delete(c.id); } return r; }; // не прошло: окно покажется снова
    return api('game/cmd', { c }).then(r => back(r.ok ? r.r : { ok: 0, m: r.error }), () => back({ ok: 0, m: 'Нет связи с сервером' }));
  }
  const time = n => { act('game/speed', { speed: n }); };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-n]'); if (!el || el.disabled) return; const k = el.dataset.n, val = el.dataset.v;
    if (k === 'close') { stop(); ui.toStart(); }
    else if (k === 'use') { me = profiles().find(p => p.id === val); current(val); roomsScreen(); }
    else if (k === 'forget') { keep(profiles().filter(p => p.id !== val)); profileScreen(); }
    else if (k === 'profile') profileScreen();
    else if (k === 'want') { const r = shown.find(x => x.id === val); if (!r) return; if (!r.locked) return void act('room/join', { id: val, pass: '' }).then(x => x.ok && enterRoom()); joining = joining === val ? null : val; const box = $('rooms'); box._h = ''; if (document.activeElement) document.activeElement.blur(); drawRooms(); const i = box.querySelector('input'); if (i) i.focus(); }
    else if (k === 'leave') leave();
    else if (k === 'year') act('lobby/settings', { y: +val });
    else if (k === 'diff') act('lobby/settings', { diff: +val });
    else if (k === 'ready') act('lobby/ready', { ready: !room.ready });
    else if (k === 'start') act('lobby/start');
  });
  document.addEventListener('submit', e => {
    const f = e.target.dataset && e.target.dataset.f; if (!f) return; e.preventDefault(); const q = new FormData(e.target);
    if (f === 'profile') { const name = String(q.get('name')).trim(); if (!name) return; me = { id: token().slice(0, 12), name, token: token() }; keep([...profiles(), me]); current(me.id); roomsScreen(); }
    if (f === 'create') act('room/create', { name: q.get('name'), pass: q.get('pass') }).then(x => x.ok && enterRoom());
    if (f === 'join') act('room/join', { id: joining, pass: q.get('pass') }).then(x => x.ok && enterRoom());
  });
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.c === 'pick') { act('lobby/pick', { region: e.target.value || null }); e.target.blur(); } });

  return {
    attach(x) { ui = x; }, open, cmd, time, leave,
    mapPick(r) { if (screen === 'lobby') act('lobby/pick', { region: r }); },
    get online() { return inGame; }, get players() { return room ? room.players : []; }
  };
})();
