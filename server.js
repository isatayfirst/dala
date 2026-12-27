// Сервер мультиплеера: комнаты, лобби и сама партия. Мир считается здесь, браузеры только шлют команды.
// Запуск: node server.js  (порт можно поменять: PORT=8080 node server.js). Зависимостей нет.
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto'), os = require('os');
globalThis.DATA = require('./src/data/data.js'); require('./src/data/events.js'); globalThis.Sim = require('./src/engine/sim.js'); globalThis.AI = require('./src/engine/ai.js');
Sim.init(JSON.parse(fs.readFileSync(path.join(__dirname, 'src/data/map.json'), 'utf8')));

const PORT = +process.env.PORT || 3000;
const RATE = [0, 1.4, 4, 9];                     // дней в секунду
const MAX_SPEED = RATE.length - 1;               // по сети только 1–3
const LOBBY_GONE = +process.env.LOBBY_GONE || 25000; // не отвечает в лобби: убираем
const GAME_AWAY = +process.env.GAME_AWAY || 20000;   // не отвечает в партии: область берёт ИИ
const DRAW_WAIT = 40000;                        // столько ждём тех, кто ещё смотрит жребий
const ROOM_GONE = 15 * 60000;                   // в партии никого: комнату удаляем
const MAX_ROOMS = 50;
const FILES = { '/': 'index.html', '/index.html': 'index.html', '/src/ui/audio.js': 'src/ui/audio.js', '/music/tracks.json': 'music/tracks.json', '/src/engine/joint.js': 'src/engine/joint.js', '/styles/style.css': 'styles/style.css', '/styles/lab.css': 'styles/lab.css', '/src/ui/lab.js': 'src/ui/lab.js', '/styles/wire.css': 'styles/wire.css', '/src/ui/wire.js': 'src/ui/wire.js', '/styles/laptop.css': 'styles/laptop.css', '/styles/phone.css': 'styles/phone.css', '/styles/menus.css': 'styles/menus.css', '/src/data/data.js': 'src/data/data.js', '/src/data/events.js': 'src/data/events.js', '/src/data/district-focus.js': 'src/data/district-focus.js', '/src/data/revolt-text.js': 'src/data/revolt-text.js', '/src/data/startups.js': 'src/data/startups.js', '/src/engine/missions.js': 'src/engine/missions.js', '/src/engine/neighbours.js': 'src/engine/neighbours.js', '/src/data/districts.js': 'src/data/districts.js', '/src/engine/sim.js': 'src/engine/sim.js', '/src/engine/ai.js': 'src/engine/ai.js', '/src/data/kz.js': 'src/data/kz.js', '/src/map/bloc-name.js': 'src/map/bloc-name.js', '/src/map/front.js': 'src/map/front.js', '/src/map/orders.js': 'src/map/orders.js', '/src/ui/goals.js': 'src/ui/goals.js', '/src/ui/troops.js': 'src/ui/troops.js', '/styles/troops.css': 'styles/troops.css', '/src/map/buildmap.js': 'src/map/buildmap.js', '/src/ui/yard.js': 'src/ui/yard.js', '/styles/yard.css': 'styles/yard.css', '/src/ui/year.js': 'src/ui/year.js', '/src/ui/news.js': 'src/ui/news.js', '/src/ui/market.js': 'src/ui/market.js', '/src/ui/desk.js': 'src/ui/desk.js', '/styles/desk.css': 'styles/desk.css', '/src/ui/grow.js': 'src/ui/grow.js', '/styles/grow.css': 'styles/grow.css', '/src/ui/akimat.js': 'src/ui/akimat.js', '/styles/akimat.css': 'styles/akimat.css', '/src/ui/ending.js': 'src/ui/ending.js', '/src/map/render.js': 'src/map/render.js', '/src/ui/net.js': 'src/ui/net.js', '/src/pages/pages.js': 'src/pages/pages.js', '/src/pages/passport.js': 'src/pages/passport.js', '/src/map/live.js': 'src/map/live.js', '/src/pages/solo.js': 'src/pages/solo.js', '/src/pages/howto.js': 'src/pages/howto.js', '/src/ui/ui.js': 'src/ui/ui.js', '/src/ui/icons.js': 'src/ui/icons.js', '/src/data/map.json': 'src/data/map.json', '/src/map/view3d.js': 'src/map/view3d.js', '/src/map/view3d-kit.js': 'src/map/view3d-kit.js', '/vendor/three.module.min.js': 'vendor/three.module.min.js' };
const TYPE = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };

const rooms = new Map(), where = new Map(); // where: игрок → номер комнаты
const playable = y => { const sc = DATA.scenarios.find(s => s.y === y); return sc ? Object.keys(DATA.regions).filter(r => !sc.merge[r]) : []; };
const seats = cfg => cfg.way ? Object.keys(Sim.wayAreas(cfg.y)) : playable(cfg.y); // режим «из района»: один живой игрок на область
const SIGNS = 'horns shanyrak yurt horse dombra mountain sun wheat rig rocket swords star'.split(' '), WAYS = ['dom', 'econ', 'peace', 'tech', 'score'];
const PHOTO = 60000; // предел фото в корочке, знаков; браузер присылает JPEG 240×300
// Корочка игрока приходит из его браузера: берём только известные поля известного вида
function idCard(b) {
  const int = (v, max) => Number.isInteger(v) && v > 0 ? Math.min(v, max) : 0, str = (v, re) => typeof v === 'string' && re.test(v) ? v : '', R = b.rec || {}, photo = String(b.photo || '');
  if (photo && (photo.length > PHOTO || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(photo))) fail('Это фото не подходит');
  return { sign: SIGNS.includes(b.sign) ? b.sign : '', photo, at: str(b.at, /^\d\d\.\d\d\.\d{4}$/), no: str(b.no, /^[0-9A-F]{4}$/),
    rec: { n: int(R.n, 99999), wins: int(R.wins, 99999), won: Object.fromEntries(WAYS.map(w => [w, int((R.won || {})[w], 99999)])), love: typeof R.love === 'string' && Object.hasOwn(DATA.regions, R.love) ? R.love : null, long: int(R.long, 1e6) } };
}
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);
class Fail extends Error { }
const fail = m => { throw new Fail(m); };

function touch(room) { room.v++; room.json = null; const w = room.wait; room.wait = []; for (const f of w) f(); }
function mine(pid) { const room = rooms.get(where.get(pid)); if (!room) fail('Ты не в комнате'); return [room, room.players.get(pid)]; }
function addPlayer(room, pid, name, col) {
  let n = name, i = 2; const taken = new Set([...room.players.values()].map(p => p.name)); while (taken.has(n)) n = `${name} ${i++}`;
  room.players.set(pid, { pid, name: n, col: /^#[0-9a-f]{6}$/.test(col) ? col : null, region: null, d: null, ready: false, say: null, seen: Date.now(), open: 0, away: false, k: ++room.noteId, card: null, cardV: 0 }); where.set(pid, room.id); touch(room);
}
function note(room, text) { room.note = { id: ++room.noteId, text }; touch(room); }

function drop(room, pid) { // игрок уходит совсем
  const p = room.players.get(pid); if (!p) return;
  room.players.delete(pid); where.delete(pid);
  if (room.S && p.region) { Sim.setHuman(room.S, p.region, false); const R = room.S.r[p.region]; if (R.by0 || R.from) R.akim = Sim.dakim(room.S, R.cap); else delete R.akim; }
  if (!room.players.size) { rooms.delete(room.id); touch(room); return; }
  if (room.host === pid) room.host = room.players.keys().next().value;
  note(room, room.S ? `${p.name} вышел из игры, областью управляет ИИ` : `${p.name} вышел из комнаты`);
}

// хозяин отпустил район: выбывший игрок пересаживается в новую область
function follow(room) { for (const p of room.players.values()) { const to = Sim.seat(room.S, p.region); if (to !== p.region) { p.region = to; note(room, `${p.name} теперь возглавляет другую область: ${room.S.r[to].s}`); } } }

function start(room) {
  const free = seats(room.cfg), ps = [...room.players.values()], way = room.cfg.way, A = way && Sim.wayAreas(room.cfg.y), rand = new Set(ps.filter(p => way ? !p.d : !p.region));
  for (const p of ps) if (p.region) free.splice(free.indexOf(p.region), 1);
  for (const p of ps) if (!p.region) p.region = free.splice(crypto.randomInt(free.length), 1)[0];
  if (way) for (const p of ps) if (!p.d) p.d = A[p.region][crypto.randomInt(A[p.region].length)];
  room.S = Sim.create({ y: room.cfg.y, me: null, ...(way ? { way: ps.map(p => p.d) } : { hum: ps.map(p => p.region) }), diff: room.cfg.diff, ...(room.cfg.mode ? { mode: room.cfg.mode } : {}), seed: crypto.randomInt(1, 2 ** 31) });
  room.lots = [...ps].sort((a, b) => rand.has(a) - rand.has(b)).map(p => ({ pid: p.pid, n: p.name, col: p.col, r: p.region, d: p.d, rand: rand.has(p) })); room.t0 = Date.now(); for (const p of ps) p.here = false; // общий жребий: у всех один порядок и одни победители
  if (way) for (const p of ps) p.region = 'd' + p.d; // дальше игрок сидит в своём районе
  for (const p of ps) room.S.r[p.region].akim = p.name; // игрок сам аким своей области
  room.speed = 0; room.prev = 1; room.acc = 0; room.won = false;
  note(room, 'Игра началась. Время стоит: нажмите паузу (пробел), когда все готовы');
}

const API = {
  'room/create'(pid, name, b) {
    if (where.has(pid)) fail('Ты уже в комнате');
    if (rooms.size >= MAX_ROOMS) fail('Слишком много комнат на сервере');
    const title = clean(b.name, 32); if (!title) fail('Напиши название комнаты');
    const room = { id: crypto.randomBytes(5).toString('hex'), name: title, pass: String(b.pass ?? '').slice(0, 100), host: pid, players: new Map(), cfg: { y: 2026, diff: 1, way: 0, mode: '' }, S: null, v: 1, wait: [], json: null, note: null, noteId: 0, speed: 0, prev: 1, acc: 0, sent: 0 };
    rooms.set(room.id, room); addPlayer(room, pid, name, b.col);
  },
  'room/join'(pid, name, b) {
    if (where.has(pid)) fail('Ты уже в комнате');
    const room = rooms.get(String(b.id)); if (!room) fail('Комнаты уже нет');
    if (room.S) fail('Игра уже началась');
    if (room.players.size >= seats(room.cfg).length) fail('Мест нет');
    if (room.pass !== String(b.pass ?? '').slice(0, 100)) fail('Неверный пароль');
    addPlayer(room, pid, name, b.col);
  },
  card(pid, name, b) {
    const [room, p] = mine(pid), c = idCard(b); if (JSON.stringify(c) === JSON.stringify(p.card)) return; // та же: никого не тревожим
    p.card = c; p.cardV++; touch(room);
  },
  'room/leave'(pid) { const [room] = mine(pid); drop(room, pid); },
  'lobby/pick'(pid, name, b) {
    const [room, p] = mine(pid); if (room.S) fail('Игра уже идёт');
    if (room.cfg.way) { // выбирают район, область занимается вместе с ним
      const d = b.d ?? null, r = d === null ? null : typeof d === 'string' && Object.hasOwn(Sim.D0, d) ? Sim.wayBase(room.cfg.y, d) : ''; if (d !== null && !(Sim.wayAreas(room.cfg.y)[r] || []).includes(d)) fail('С этого района начать нельзя: это центр или слишком маленькая область');
      if (r && [...room.players.values()].some(q => q !== p && q.region === r)) fail('В этой области уже есть игрок'); p.region = r; p.d = d; p.ready = false; touch(room); return;
    }
    if (b.region !== null) { if (!playable(room.cfg.y).includes(b.region)) fail('Такой области в этом году нет'); if ([...room.players.values()].some(q => q !== p && q.region === b.region)) fail('Эту область уже выбрали'); }
    p.region = b.region; p.ready = false; touch(room);
  },
  'lobby/ready'(pid, name, b) { const [room, p] = mine(pid); if (room.S) return; p.ready = !!b.ready; touch(room); },
  'lobby/say'(pid, name, b) { // готовая фраза: видна в списке и над областью
    const [room, p] = mine(pid), now = Date.now(); if (room.S || !Number.isInteger(b.i) || !DATA.phrases[b.i]) return; if (p.say && now - p.say.at < 900) fail('Не так быстро'); p.say = { id: ++room.noteId, i: b.i, at: now }; touch(room);
  },
  'game/here'(pid) { // жребий досмотрен
    const [room, p] = mine(pid); if (!room.S) return; p.here = true; if (room.lots && [...room.players.values()].every(q => q.here)) { room.lots = null; touch(room); }
  },
  'lobby/settings'(pid, name, b) {
    const [room] = mine(pid); if (room.S) fail('Игра уже идёт'); if (room.host !== pid) fail('Настройки меняет хозяин комнаты');
    const y = b.y ?? room.cfg.y, diff = b.diff ?? room.cfg.diff, way = b.way ?? room.cfg.way, mode = b.mode ?? room.cfg.mode;
    if (!DATA.scenarios.some(s => s.y === y) || !DATA.difficulty.some(d => d.id === diff) || way !== 0 && way !== 1 || mode !== '' && mode !== 'conq') fail('Неверные настройки');
    const list = seats({ y, way }), same = way === room.cfg.way, A = way && Sim.wayAreas(y); if (room.players.size > list.length) fail(`В ${y} году только ${list.length} областей, а игроков ${room.players.size}`);
    room.cfg = { y, diff, way, mode }; const got = new Set(); for (const q of room.players.values()) { if (way && same && q.d) q.region = Sim.wayBase(y, q.d); /* в прошлые годы области были крупнее */ if (!same || q.region && (!list.includes(q.region) || way && (got.has(q.region) || !A[q.region].includes(q.d)))) q.region = q.d = null; if (q.region) got.add(q.region); q.ready = false; } touch(room);
  },
  'lobby/start'(pid) {
    const [room] = mine(pid); if (room.S) return; if (room.host !== pid) fail('Начинает игру хозяин комнаты');
    const wait = [...room.players.values()].filter(q => q.pid !== pid && !q.ready); if (wait.length) fail(`Ещё не готовы: ${wait.map(q => q.name).join(', ')}`);
    start(room);
  },
  'game/cmd'(pid, name, b) {
    const [room, p] = mine(pid); if (!room.S) fail('Игра ещё не началась');
    const S = room.S, r = Sim.cmd(S, p.region, b.c); if (r.region) { p.region = r.region; note(room, `${p.name} теперь возглавляет другую область: ${S.r[r.region].s}`); } Sim.recompute(S, p.region); follow(room); touch(room); return { r };
  },
  'game/speed'(pid, name, b) {
    const [room, p] = mine(pid); if (!room.S) fail('Игра ещё не началась');
    const n = b.speed; if (!Number.isInteger(n) || n < 0 || n > MAX_SPEED) fail('Неверная скорость');
    if (n === 0) { if (room.speed) { room.prev = room.speed; room.speed = 0; note(room, `${p.name}: пауза`); } return; }
    if (n === -1) return;
    const late = room.lots && Date.now() - room.t0 < DRAW_WAIT ? [...room.players.values()].filter(q => !q.here && !q.away) : []; if (late.length) fail(`Ещё смотрят жребий: ${late.map(q => q.name).join(', ')}`); room.lots = null;
    if (room.speed && room.host !== pid) fail('Скорость меняет хозяин комнаты');
    const to = room.host === pid ? n : room.prev; // гость может только снять паузу
    if (!room.speed) note(room, `${p.name}: игра продолжается`);
    room.speed = room.prev = to; room.acc = 0; touch(room);
  }
};

function view(room, pid) { // что видит один игрок
  if (!room) return '{"phase":"none"}';
  const p = room.players.get(pid), head = {
    v: room.v, phase: room.S ? 'game' : 'lobby', id: room.id, name: room.name, host: room.host === pid, cfg: room.cfg, you: p.region, ready: p.ready, speed: room.speed, note: room.note, lots: room.lots ? room.lots.map(({ pid: q, ...l }) => ({ ...l, you: q === pid })) : undefined,
    players: [...room.players.values()].map(q => ({ name: q.name, col: q.col, region: q.region, d: q.d, ready: q.ready, away: q.away, say: q.say && { id: q.say.id, i: q.say.i }, k: q.k, card: q.cardV, host: q.pid === room.host, you: q === p }))
  };
  const h = JSON.stringify(head); if (!room.S) return h;
  room.json = room.json || JSON.stringify({ ...room.S, marks: undefined, sec: undefined, hlp: undefined, of: undefined, go: undefined, mu: undefined }); // общая часть одна на всех; метки союза, тайная помощь и стрелы наступления у каждого свои
  return `${h.slice(0, -1)},"S":${room.json.slice(0, -1)},"hlp":${JSON.stringify(Sim.helpFor(room.S, p.region))},"of":${JSON.stringify(room.S.of.filter(o => !o.sec || o.a === p.region || o.b === p.region))},"go":${JSON.stringify(room.S.go && room.S.go[p.region] ? { [p.region]: room.S.go[p.region] } : {})},"mu":${JSON.stringify(room.S.mu && room.S.mu[p.region] ? { [p.region]: room.S.mu[p.region] } : {})},"spot":${JSON.stringify(Sim.spotFor(room.S, p.region))},"marks":${JSON.stringify(Sim.marksFor(room.S, p.region))},"sec":${JSON.stringify(Sim.secFor(room.S, p.region))}}}`;
}

const list = () => [...rooms.values()].filter(r => !r.S && r.players.size < seats(r.cfg).length)
  .map(r => ({ id: r.id, name: r.name, host: (r.players.get(r.host) || {}).name, players: r.players.size, max: seats(r.cfg).length, y: r.cfg.y, way: r.cfg.way, mode: r.cfg.mode, locked: !!r.pass }));

function send(req, res, code, body, type) {
  const head = { 'Content-Type': (type || 'application/json') + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if (body.length > 2000 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { body = zlib.gzipSync(body, { level: 1 }); head['Content-Encoding'] = 'gzip'; }
  res.writeHead(code, head); res.end(body);
}

// Файлы игры сжимаем один раз и помним. Браузер при каждом открытии только спрашивает, не изменился ли файл (ETag),
// и если нет, получает пустой ответ 304. Изменённый файл перечитывается сам: сверяем время и размер.
const packed = new Map();
function file(req, res, name) {
  const at = path.join(__dirname, name), st = fs.statSync(at), tag = `W/"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  const head = { 'Content-Type': (TYPE[path.extname(name)] || 'application/json') + '; charset=utf-8', 'Cache-Control': 'no-cache', ETag: tag, Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, head); return res.end(); }
  let f = packed.get(name);
  if (!f || f.tag !== tag) { const raw = fs.readFileSync(at); packed.set(name, f = { tag, raw, gz: zlib.gzipSync(raw, { level: 9 }) }); }
  const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || ''); if (gz) head['Content-Encoding'] = 'gzip';
  res.writeHead(200, head); res.end(gz ? f.gz : f.raw);
}

function music(req, res, name) { // музыка: без сжатия, браузеру можно хранить
  fs.readFile(path.join(__dirname, name), (err, body) => {
    if (err) return send(req, res, 404, 'Не найдено', 'text/plain');
    res.writeHead(200, { 'Content-Type': /\.ogg$/i.test(name) ? 'audio/ogg' : /\.m4a$/i.test(name) ? 'audio/mp4' : 'audio/mpeg', 'Content-Length': body.length, 'Cache-Control': 'max-age=86400', 'X-Content-Type-Options': 'nosniff' }); res.end(body);
  });
}

// Свои записи игрока: всё, что он сам положил в music/ сверх списка tracks.json. В git и на сайт они не попадают
function ownMusic() {
  try { const known = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, 'music/tracks.json'), 'utf8')).map(t => t.file)); return fs.readdirSync(path.join(__dirname, 'music')).filter(f => /\.(mp3|ogg|m4a)$/i.test(f) && !f.startsWith('.') && !known.has(f)).sort(); }
  catch { return []; }
}

function sync(req, res, pid, since) { // долгий запрос: отвечаем, как только что-то изменилось
  const room = rooms.get(where.get(pid)); if (!room) return send(req, res, 200, view(null));
  const p = room.players.get(pid); p.seen = Date.now();
  if (p.away) { p.away = false; if (room.S) Sim.setHuman(room.S, p.region, true); note(room, `${p.name} вернулся`); }
  let done = false, timer = null; p.open++;
  const finish = answer => { if (done) return; done = true; clearTimeout(timer); p.open--; p.seen = Date.now(); if (answer) send(req, res, 200, view(rooms.get(where.get(pid)), pid)); };
  res.on('close', () => finish(false));
  if (room.v !== since) return finish(true);
  room.wait.push(() => finish(true)); timer = setTimeout(() => finish(true), 8000);
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (!url.pathname.startsWith('/api/')) {
      if (req.method === 'GET' && url.pathname === '/music/local.json') return send(req, res, 200, JSON.stringify(ownMusic()));
      if (req.method === 'GET' && /^\/music\/[\w-]+\.(ogg|mp3)$/.test(url.pathname)) return music(req, res, url.pathname);
      if (req.method === 'GET' && url.pathname.startsWith('/music/')) { const own = decodeURIComponent(url.pathname.slice(7)); if (ownMusic().includes(own)) return music(req, res, 'music/' + own); } // только имя из списка папки
      const f = Object.hasOwn(FILES, url.pathname) && FILES[url.pathname];
      if (!f || req.method !== 'GET') return send(req, res, 404, 'Не найдено', 'text/plain');
      return file(req, res, f);
    }
    const what = url.pathname.slice(5), token = String(req.headers['x-token'] || '');
    if (what === 'ping') return send(req, res, 200, '{"ok":true}');
    if (!/^[0-9a-f]{32,64}$/.test(token)) return send(req, res, 401, '{"error":"Нет профиля"}');
    const pid = crypto.createHash('sha256').update(token).digest('hex').slice(0, 24);
    if (what === 'sync') return sync(req, res, pid, +url.searchParams.get('v') || 0);
    if (what === 'rooms') return send(req, res, 200, JSON.stringify({ rooms: list(), mine: rooms.has(where.get(pid)) }));
    if (what === 'card' && req.method === 'GET') { // корочку видят только соседи по комнате
      const room = rooms.get(where.get(pid)), p = room && [...room.players.values()].find(q => q.k === +url.searchParams.get('k'));
      return send(req, res, 200, JSON.stringify({ card: p && p.card }));
    }
    if (req.method !== 'POST' || !Object.hasOwn(API, what)) return send(req, res, 404, '{"error":"Не найдено"}');
    let raw = '';
    req.on('data', d => { raw += d; if (raw.length > (what === 'card' ? PHOTO + 20000 : 20000)) req.destroy(); });
    req.on('end', () => {
      try {
        const b = JSON.parse(raw || '{}') || {}, name = clean(b.me, 20) || 'Игрок';
        const out = API[what](pid, name, b) || {};
        send(req, res, 200, JSON.stringify({ ok: true, ...out }));
      } catch (e) {
        if (!(e instanceof Fail)) console.error(e);
        send(req, res, 200, JSON.stringify({ ok: false, error: e instanceof Fail ? e.message : 'Ошибка сервера' }));
      }
    });
  } catch (e) { console.error(e); if (!res.headersSent) send(req, res, 500, '{"error":"Ошибка сервера"}'); }
});

// ход времени и присутствие игроков
let last = Date.now();
setInterval(() => {
  const now = Date.now(), dt = Math.min(.5, (now - last) / 1000); last = now;
  for (const room of rooms.values()) {
    try {
      for (const p of [...room.players.values()]) {
        if (p.open || p.away) continue;
        if (!room.S && now - p.seen > LOBBY_GONE) drop(room, p.pid);
        else if (room.S && now - p.seen > GAME_AWAY) { p.away = true; Sim.setHuman(room.S, p.region, false); if (room.speed) { room.prev = room.speed; room.speed = 0; } note(room, `${p.name} пропал из сети. Пауза; если продолжить, за него играет ИИ`); }
      }
      if (!room.S) continue;
      const ps = [...room.players.values()];
      if (ps.every(p => p.away)) { room.speed = 0; if (now - Math.max(...ps.map(p => p.seen)) > ROOM_GONE) { for (const p of ps) where.delete(p.pid); rooms.delete(room.id); } continue; }
      if (!room.speed) continue;
      room.acc += dt * RATE[room.speed]; let n = 0; const t0 = Date.now();
      while (room.acc >= 1 && n < 12) {
        Sim.tick(room.S); follow(room); room.acc--; n++; room.dirty = true;
        if (room.S.win && !room.won) { room.won = true; room.prev = room.speed; room.speed = 0; room.acc = 0; break; }
        if (Date.now() - t0 > 30) { room.acc = Math.min(room.acc, 1); break; }
      }
      room.S.dirty = 0;
      if (room.dirty && (now - room.sent > 280 || !room.speed)) { room.dirty = false; room.sent = now; touch(room); }
    } catch (e) { console.error(e); room.speed = 0; }
  }
}, 100);

server.listen(PORT, () => {
  console.log(`Дала: сервер запущен. Открой http://localhost:${PORT}`);
  for (const a of Object.values(os.networkInterfaces()).flat()) if (a && a.family === 'IPv4' && !a.internal) console.log(`Друзьям в той же сети: http://${a.address}:${PORT}`);
});
