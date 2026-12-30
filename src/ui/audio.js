// Звук игры: эффекты и музыка. Эффекты синтезируются прямо в браузере (свои, без чужих файлов),
// музыка берётся из папки music/ по списку music/tracks.json (источники: MUSIC.md),
// а рок — это свои записи игрока в той же папке (сервер отдаёт их список, в git их нет).
const Sound = (() => {
  const KEY = 'dala.sound';
  const cfg = { music: .5, sfx: .8, muted: false, style: 'rock', v: 2 }; // style: classic, rock, all
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved) Object.assign(cfg, saved, saved.v === 2 ? {} : { style: 'rock', v: 2 }); // с появлением своего рока он стал выбором по умолчанию
    else cfg.muted = (JSON.parse(localStorage.getItem('dala.opt')) || {}).snd === 0; // старый переключатель «Звук выключен»
  } catch { }
  const clamp = v => Math.max(0, Math.min(1, +v || 0));
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { } };

  // ---------- синтезатор ----------
  let ac = null, out = null, noise = null, started = false;
  function ctx() {
    if (ac) return ac;
    ac = new AudioContext(); out = ac.createGain(); out.gain.value = cfg.sfx;
    const comp = ac.createDynamicsCompressor(); out.connect(comp).connect(ac.destination);
    noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ac;
  }
  function env(at, v, a, dur) { const g = ac.createGain(); g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(v, at + a); g.gain.exponentialRampToValueAtTime(.0001, at + Math.max(dur, a + .02)); g.connect(out); return g; }
  function tone(f, t, dur, v, type = 'sine', to, a = .005) { const at = ac.currentTime + t, o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur); o.connect(env(at, v, a, dur)); o.start(at); o.stop(at + dur + .05); }
  function hiss(t, dur, v, freq, type = 'lowpass', to, a = .004) { const at = ac.currentTime + t, s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = noise; f.type = type; f.frequency.setValueAtTime(freq, at); if (to) f.frequency.exponentialRampToValueAtTime(to, at + dur); s.connect(f).connect(env(at, v, a, dur)); s.start(at, Math.random()); s.stop(at + dur + .05); }
  const plucks = {}; // домбра (струна Карплуса — Стронга)
  function pluck(f, t = 0, v = .22) {
    let b = plucks[f];
    if (!b) { const sr = ac.sampleRate, N = Math.round(sr / f), len = sr * 1.1 | 0; b = plucks[f] = ac.createBuffer(1, len, sr); const d = b.getChannelData(0), q = Float32Array.from({ length: N }, () => Math.random() * 2 - 1); for (let i = 0; i < len; i++) { const a = i % N, c = (a + 1) % N; d[i] = q[a]; q[a] = (q[a] + q[c]) * .497; } }
    const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = v; s.connect(g).connect(out); s.start(ac.currentTime + t);
  }
  const drum = (t, v = .5, f = 110) => { tone(f, t, .5, v, 'sine', 40); hiss(t, .18, v * .5, 700); };
  const snare = (t, v = .2) => { hiss(t, .14, v, 2400, 'bandpass'); tone(190, t, .09, v * .5, 'triangle', 120); };
  function brass(f, t, dur, v = .12) { const at = ac.currentTime + t, lp = ac.createBiquadFilter(), g = env(at, v, .06, dur); lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 1.5, at); lp.frequency.linearRampToValueAtTime(f * 6, at + .12); lp.frequency.linearRampToValueAtTime(f * 2.5, at + dur); lp.connect(g); for (const det of [-6, 6]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det; o.connect(lp); o.start(at); o.stop(at + dur + .05); } }
  const bell = (f, t, dur = 1.4, v = .16) => [[1, 1], [2.76, .45], [5.4, .22]].forEach(([m, k]) => tone(f * m, t, dur / m ** .4, v * k));
  const coin = (t, f = 1320) => { tone(f, t, .09, .1, 'square'); tone(f * 1.5, t + .06, .22, .09, 'square'); };
  const seq = (notes, step, fn) => notes.forEach((f, i) => fn(f, i * step));

  // длительность в секундах — на это время музыка приглушается (0: не трогать)
  const FX = {
    click: [0, () => hiss(0, .03, .18, 2600, 'bandpass')],
    hop: [0, () => pluck(392, 0, .07)], // жребий: свет перешёл на другую область
    join: [0, () => { pluck(294, 0, .2); pluck(440, .11, .22); pluck(587, .22, .16); }], // в комнату вошёл игрок
    gone: [0, () => { pluck(392, 0, .14); pluck(262, .13, .14); }],
    ready: [0, () => { pluck(440, 0, .16); bell(880, .06, .6, .05); }],
    say: [0, () => pluck(523, 0, .1)],
    strike: [1.2, () => { [[98, 0], [147, .012], [196, .03], [294, .05]].forEach(([f, t]) => pluck(f, t, .34)); drum(0, .3, 90); }], // удар по струнам домбры: наезд на область
    page: [0, () => { hiss(0, .22, .16, 900, 'bandpass', 3200, .05); hiss(.42, .07, .2, 420); }], // корочка раскрылась
    type: [0, () => { hiss(0, .025, .22, 3400, 'bandpass'); tone(240, .004, .03, .07, 'square', 160); }], // буква напечаталась
    stamp: [0, () => { drum(0, .75, 85); hiss(0, .09, .5, 900); tone(170, 0, .09, .2, 'triangle', 60); hiss(.2, .12, .08, 1800, 'bandpass'); }], // печать со стуком
    tab: [0, () => { hiss(0, .12, .12, 500, 'bandpass', 2200); }],
    ok: [0, () => pluck(294)],
    no: [0, () => { tone(130, 0, .16, .18, 'square', 95); }],
    select: [0, () => { pluck(392, 0, .16); snare(0, .06); }],
    move: [0, () => [0, .14, .28].forEach(t => { snare(t, .12); drum(t, .12, 90); })],
    build: [0, () => [0, .17, .34].forEach(t => { tone(820, t, .07, .12, 'triangle', 620); hiss(t, .05, .2, 3000, 'highpass'); })],
    built: [0, () => { tone(760, 0, .08, .14, 'triangle'); bell(523, .1, .9, .1); }],
    recruit: [0, () => { [0, .1, .2, .25, .3].forEach(t => snare(t, .16)); brass(196, .32, .35, .07); }],
    money: [0, () => coin(0)],
    pay: [0, () => coin(0, 990)],
    research: [1, () => seq([784, 988, 1175, 1568], .09, (f, t) => bell(f, t, 1, .09))],
    focus: [1, () => { seq([196, 294, 392, 440, 587], .1, (f, t) => pluck(f, t)); bell(784, .5, 1.2, .07); }],
    order: [0, () => seq([196, 294, 392], .1, (f, t) => pluck(f, t))],
    offer: [1.2, () => { bell(659, 0, .9); bell(880, .18, 1.1); }],
    event: [2, () => { drum(0, .3); seq([196, 294, 392, 294, 440], .13, (f, t) => pluck(f, t, .26)); }],
    news: [0, () => { pluck(294, 0, .14); pluck(440, .09, .14); }],
    disaster: [3.5, () => { hiss(0, 2.8, .55, 260, 'lowpass', 60, .3); tone(58, 0, 2.6, .35, 'sawtooth', 41, .2); [0, .7, 1.4].forEach(t => bell(147, t, 1.2, .18)); }],
    war: [4.5, () => { [0, .34, .68, .85, 1.02, 1.36].forEach(t => drum(t, .65, 95)); [0, .08, .16, .24].forEach(t => snare(1.5 + t, .14)); [[147, .1, .55], [147, .72, .3], [220, 1.05, .6], [175, 1.85, 1.5]].forEach(([f, t, d]) => { brass(f, t, d, .14); brass(f / 2, t, d, .1); }); drum(1.85, .8, 80); hiss(1.85, 1.6, .18, 5000, 'highpass', 9000, .01); }],
    warFar: [1.5, () => { drum(0, .25, 80); drum(.28, .3, 80); brass(147, .3, .9, .05); }],
    alarm: [1.5, () => [0, .28, .56].forEach(t => { brass(220, t, .2, .11); drum(t, .3); })],
    battle: [0, () => { drum(0, .2, 56); hiss(0, .5, .07, 240, 'lowpass', 90); drum(.28 + Math.random() * .35, .14, 68); }],
    capture: [1, () => { drum(0, .35); brass(262, .05, .2, .09); brass(392, .25, .5, .1); }],
    lost: [1.5, () => { drum(0, .4, 80); brass(220, .05, .4, .1); brass(175, .45, .9, .1); }],
    peace: [3, () => [262, 330, 392, 523].forEach((f, i) => { tone(f, i * .22, 2.2 - i * .2, .09, 'triangle', null, .3); bell(f * 2, i * .22, 1.2, .05); })],
    treaty: [1.5, () => { pluck(392, 0); pluck(494, .14); bell(784, .28, 1.3, .1); }],
    spy: [1.2, () => { tone(185, 0, .9, .09, 'sine', 175, .1); tone(196, .15, .9, .09, 'sine', 208, .1); pluck(147, .5, .2); }],
    victory: [6, () => { [[262, 0, .2], [262, .22, .2], [262, .44, .2], [349, .66, .7], [330, 1.4, .3], [349, 1.72, .3], [440, 2.05, 2]].forEach(([f, t, d]) => { brass(f, t, d, .13); brass(f * .75, t, d, .07); drum(t, .3); }); hiss(2.05, 2.4, .2, 6000, 'highpass', null, .02); seq([523, 698, 880, 1047], .16, (f, t) => bell(f, 2.3 + t, 1.6, .1)); }],
    defeat: [5, () => { [[220, 0], [196, .8], [175, 1.6], [147, 2.4]].forEach(([f, t], i) => { brass(f, t, i === 3 ? 2.2 : .75, .11); drum(t, .35, 70); }); }]
  };

  const last = {};
  function play(name) {
    if (cfg.muted || !cfg.sfx || !FX[name]) return;
    // пока браузер не получил первое нажатие, звуки не копим
    if (!started) return;
    const now = performance.now(); if (now - (last[name] || 0) < 120) return; last[name] = now;
    try { ctx(); if (ac.state === 'suspended') ac.resume(); const [len, fn] = FX[name]; fn(); if (len) duck(len); } catch { }
  }

  // ---------- музыка ----------
  let asleep = false, tracks = [], el = null, cur = null, mood = 'menu', recent = [], ducked = 0, fading = 0, failed = 0, held = false; // held — музыку остановил сам игрок
  const past = []; // что играло до этой мелодии, для кнопки «предыдущая»
  const broken = new Set(); // файл не загрузился (например, главной темы нет на сайте): больше его не берём
  // menu — главное меню: только главная тема; в партии peace/war — классика своего настроения и рок (mood: any), по выбору игрока
  const hasRock = () => tracks.some(t => t.style === 'rock' && !broken.has(t.file)); // нет своих записей — играет классика, что бы ни было выбрано
  const styled = t => t.menu || (hasRock() ? cfg.style : 'classic') !== (t.style === 'rock' ? 'classic' : 'rock');
  const fits = (t, m) => !broken.has(t.file) && styled(t) && (m === 'menu' ? !!t.menu : t.mood === m || t.mood === 'any');
  const listeners = [];
  const target = () => !cfg.muted ? cfg.music * (performance.now() < ducked ? .25 : 1) : 0;
  function duck(sec) { ducked = Math.max(ducked, performance.now() + sec * 1000); }
  function pickNext(any) { // any — человек сам нажал «Другая мелодия»: в меню тема одна, поэтому берём и классику
    let pool = tracks.filter(t => fits(t, mood)); if (any && pool.every(t => t === cur)) pool = tracks.filter(t => t !== cur && !broken.has(t.file) && styled(t) && (t.mood === 'peace' || t.mood === 'any')); if (!pool.length) pool = tracks.filter(t => !broken.has(t.file) && styled(t) && t.mood !== 'menu'); if (!pool.length) pool = tracks.filter(t => !broken.has(t.file)); if (!pool.length) return null;
    let fresh = pool.filter(t => !recent.includes(t.file)); if (!fresh.length) { recent = cur ? [cur.file] : []; fresh = pool.filter(t => t !== cur); }
    return fresh[Math.random() * fresh.length | 0] || pool[0];
  }
  const on = () => !cfg.muted && cfg.music > 0, tell = () => listeners.forEach(f => f(cur));
  function start(t, back) {
    if (!t) return; if (cur && !back) { past.push(cur); if (past.length > 40) past.shift(); } cur = t; recent.push(t.file); fading = 0;
    el.src = 'music/' + encodeURIComponent(t.file); el.volume = 0; if (on() && !held) el.play().catch(() => { }); tell();
  }
  const next = any => { if (el && (any === true || on())) start(pickNext(any === true)); };
  function prev() { // первые секунды мелодии — назад к прошлой, дальше — эту сначала, как в обычных плеерах
    if (!el) return; held = false; const t = el.currentTime > 5 ? null : past.pop(); if (t) start(t, 1); else { el.currentTime = 0; tell(); }
  }
  function toggle() { // пауза и продолжить; если звук был выключен, включаем
    if (!el) return; if (on() && !held) held = true; else { held = false; if (!on()) { cfg.muted = false; if (!cfg.music) cfg.music = .5; keep(); } if (!cur) next(); }
    tell();
  }
  function tickVolume() {
    if (!el || asleep) return;
    if (cfg.muted || !cfg.music) { if (!el.paused) el.pause(); return; }
    if (held) { if (!el.paused) { el.volume = clamp(el.volume - .06); if (!el.volume) el.pause(); } return; }
    if (!cur) return next();
    if (el.paused && !el.ended) el.play().catch(() => { });
    const want = fading ? 0 : target(), v = el.volume, step = .03;
    el.volume = clamp(Math.abs(want - v) <= step ? want : v + Math.sign(want - v) * step);
    if (fading && el.volume === 0) next();
  }
  function setMood(m) { if (m === mood) return; mood = m; if (cur && !fits(cur, m) && tracks.some(t => fits(t, m))) fading = 1; }

  function setStyle(v) { // выбрали стиль: сразу включаем подходящую мелодию, чтобы было слышно
    if (v === cfg.style || !['classic', 'rock', 'all'].includes(v)) return;
    cfg.style = v; if (!el) return;
    const m = mood === 'war' ? 'war' : 'peace', pool = tracks.filter(t => !t.menu && fits(t, m) && (v !== 'all' || t.style === 'rock'));
    if (pool.length) { held = false; start(pool[Math.random() * pool.length | 0]); }
  }

  // «AC_DC - Thunderstruck (hitmo.net).mp3» → AC/DC: Thunderstruck
  function own(file) {
    const n = file.replace(/\.[a-z0-9]+$/i, '').replace(/\s*\((hitmo\.net|\d+-\d+)\)/gi, '').replace(/AC_?DC/g, 'AC/DC').replace(/_/g, ' '), i = n.indexOf(' - ');
    return { file, composer: i < 0 ? 'Моя музыка' : n.slice(0, i), title: i < 0 ? n : n.slice(i + 3), mood: 'any', style: 'rock' };
  }

  function boot() { // музыка: сразу при загрузке страницы; если браузер не даёт играть без клика, tickVolume повторяет play()
    if (el) return;
    el = new Audio(); el.preload = 'auto';
    el.addEventListener('ended', next); el.addEventListener('playing', () => failed = 0);
    el.addEventListener('error', () => { if (cur) broken.add(cur.file); if (++failed < 5) setTimeout(next, 500); });
    setInterval(tickVolume, 100);
    const list = url => fetch(url).then(r => r.ok ? r.json() : []).catch(() => []); // на сайте своих записей нет, это не ошибка
    Promise.all([list('music/tracks.json'), list('music/local.json')]).then(([l, mine]) => { tracks = l.concat(mine.map(own)); next(); }).catch(() => { });
  }
  function unlock() { if (started) return; started = true; boot(); if (el && cur && el.paused && on() && !held) el.play().catch(() => { }); }
  if (typeof document !== 'undefined') setTimeout(boot, 0);
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, unlock, true);
  // обычные щелчки кнопок; действия игры озвучиваются отдельно
  addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (!b || b.disabled) return; play(b.dataset.a === 'tab' ? 'tab' : 'click'); }, true);

  return {
    sleep(v) { asleep = v; if (v && el) el.pause(); if (ac) v ? ac.suspend() : ac.resume(); }, // приложение свернули или вернули
    play, setMood, next: () => { held = false; next(true); }, prev, toggle,
    now: () => ({ title: cur ? cur.title : '', composer: cur ? cur.composer : '', on: !!cur && on() && !held, at: el && el.currentTime || 0, len: el && isFinite(el.duration) && el.duration || 0 }),
    settings: () => ({ ...cfg }),
    hasRock,
    set(p) { if ('style' in p) setStyle(p.style); if ('music' in p) cfg.music = clamp(p.music); if ('sfx' in p) cfg.sfx = clamp(p.sfx); if ('muted' in p) cfg.muted = !!p.muted; keep(); if (out) out.gain.value = cfg.sfx; },
    nowPlaying: () => cur && !cfg.muted && cfg.music ? `${cur.composer}: ${cur.title}` : '',
    onTrack(f) { listeners.push(f); },
    names: Object.keys(FX)
  };
})();
