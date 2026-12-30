// Страницы меню: главная и настройки. Рисуются в тот же слой, что и мультиплеер.
const Pages = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ui = null; const APP = document.documentElement.classList.contains('app');
  const bx = (c, t, b, x = '') => `<section class="bx ${c}">${t ? `<h3>${t}${x ? `<span>${x}</span>` : ''}</h3>` : ''}${b}</section>`;
  const page = (title, body, c = '') => `<header class="ph"><button class="back" data-m="home" data-back>← <span>Главное меню</span> <kbd>Esc</kbd></button><h2 class="nt">${title}</h2></header><div class="body ${c}">${body}</div>`;
  const show = (name, html) => { ui.showNet(); Net.show(name, html); };
  const sound = () => typeof Sound === 'undefined' ? null : Sound;

  // Размеры плиток постоянные: «Продолжить» стоит на своём месте и тогда, когда сохранений ещё нет.
  const home = () => ui.turn(drawHome);
  function drawHome() {
    if (typeof Sound !== 'undefined') Sound.setMood('menu');
    ui.homeMap();
    const me = Profiles.current(), sv = ui.autosave();
    const items = [['resume', 'play', 'Продолжить', sv ? esc(sv) : 'Сохранений нет', !sv], ['single', 'region', 'Одиночная игра', 'Ты против ИИ'], ['multi', 'users', 'Мультиплеер', 'Игра с друзьями'], ['profile', 'user', 'Профиль', me ? `<i class="dot" style="--c:${me.col}"></i>${esc(me.name)}` : 'Получить удостоверение'], ['settings', 'gear', 'Настройки', 'Звук, экран, игра'], ['help', 'help', 'Как играть', APP ? 'Победа и жесты' : 'Победа и клавиши']].filter(x => !APP || x[0] !== 'multi');
    show('home', `<div class="hero"><h1>Дала</h1><p class="sub">Битва областей</p><div class="orn"></div><p class="lead">Возьми свою область и объедини степь: войной, деньгами, миром или наукой.</p></div>
      <nav class="menu">${items.map(([k, i, t, d, off], n) => `<button class="tile" data-m="${k}" ${off ? 'disabled' : ''}><kbd>${n + 1}</kbd>${ui.ic(i)}<b>${t}</b><small>${d}</small></button>`).join('')}</nav>`);
    $('net').className = 'home'; ui.relayout(); const first = $('net').querySelector('.tile:not([disabled])'); if (first && !ui.phone()) first.focus({ preventScroll: true });
  }
  // мини-плеер в окне паузы: что играет, три кнопки и громкость, которая раскрывается у значка звука
  const PI = { prev: 'M7 5v14M19 5L9 12l10 7z', next: 'M17 5v14M5 5l10 7-10 7z', off: 'M4 9h4l5-4v14l-5-4H4zM16.5 9.5l5 5M21.5 9.5l-5 5' }, clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const pic = n => PI[n] ? `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${PI[n]}"/></svg>` : ui.ic(n);
  let loud = .5; // к какой громкости вернуться, когда музыку включат снова
  function player() {
    const A = sound(); if (!A) return ''; const o = A.settings(), n = A.now(), quiet = o.muted || !o.music, one = (k, t) => `<label><span>${t}</span><input type="range" min="0" max="100" value="${o.muted ? 0 : Math.round(o[k] * 100)}" data-s="${k}" style="--v:${o.muted ? 0 : Math.round(o[k] * 100)}%"><output>${o.muted ? 0 : Math.round(o[k] * 100)}%</output></label>`;
    return `<section class="plr${n.on ? ' live' : ''}" id="plr" aria-label="Музыка"><i class="eq" aria-hidden="true"><u></u><u></u><u></u><u></u></i><p><b>${esc(n.title || 'Музыка не выбрана')}</b><small>${esc(n.composer || 'Нажми «продолжить»')}</small></p>
      <div class="pbs"><button data-m="prev" aria-label="Предыдущая мелодия" title="Предыдущая">${pic('prev')}</button><button class="pp" data-m="toggle" aria-label="${n.on ? 'Пауза' : 'Продолжить'}" title="${n.on ? 'Пауза' : 'Продолжить'}">${pic(n.on ? 'pause' : 'play')}</button><button data-m="next" aria-label="Следующая мелодия" title="Следующая">${pic('next')}</button></div>
      <div class="ptl"><span id="plr-at">${clock(n.at)}</span><i><u id="plr-bar" style="width:${n.len ? n.at / n.len * 100 : 0}%"></u></i><span id="plr-len">${n.len ? clock(n.len) : ''}</span></div>
      <div class="pvl"><div class="vol">${one('music', 'Музыка')}${one('sfx', 'Эффекты')}</div><button data-m="quiet" aria-label="${quiet ? 'Включить музыку' : 'Выключить музыку'}" aria-pressed="${quiet}" title="${quiet ? 'Включить музыку' : 'Выключить музыку'}">${pic(quiet ? 'off' : 'snd')}</button></div></section>`;
  }
  const drawPlayer = () => { const e = $('plr'); if (e && !$('modal').hidden) { ui.morph(e.parentElement, player()); for (const r of e.querySelectorAll('input')) r.value = r.getAttribute('value'); } };
  setInterval(() => { const b = $('plr-bar'); if (!b || $('modal').hidden) return; const n = sound().now(); b.style.width = (n.len ? n.at / n.len * 100 : 0) + '%'; $('plr-at').textContent = clock(n.at); $('plr-len').textContent = n.len ? clock(n.len) : ''; }, 500);
  // Настройки: простая таблица, слева название, справа выбор
  const full = { can: () => !!document.fullscreenEnabled, on: () => !!document.fullscreenElement };
  full.set = v => {
    if (!v) return full.on() ? document.exitFullscreen().catch(() => { }) : null;
    // Esc нужен самой игре, поэтому где браузер разрешает, забираем его себе; выйти тогда можно, удерживая Esc
    return document.documentElement.requestFullscreen().then(() => navigator.keyboard && navigator.keyboard.lock && navigator.keyboard.lock(['Escape'])).catch(() => ui.say('Браузер не дал открыть на весь экран', 1));
  };
  const onSettings = () => $('net').dataset.page === 'settings' && !$('net').hidden;
  function settingsHtml() {
    const o = ui.opt(), A = sound(), S = A.settings(), song = A.nowPlaying();
    const row = (t, d, ctl, c = '') => `<div class="sr ${c}"><div><b>${t}</b><small>${d}</small></div>${ctl}</div>`;
    const seg = (t, at, cur, l) => `<div class="seg" role="group" aria-label="${t}">${l.map(([v, n]) => `<button ${at} data-v="${v}" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}">${n}</button>`).join('')}</div>`;
    const flip = (t, d, at, on) => row(t, d, seg(t, at, on ? 1 : 0, [[1, 'Вкл'], [0, 'Выкл']])), opt = (k, t, d) => flip(t, d, `data-m="opt" data-k="${k}"`, o[k]);
    const vol = (k, t, d) => { const v = Math.round(S[k] * 100); return row(t, d, `<div class="sl"><input type="range" min="0" max="100" value="${v}" data-s="${k}" aria-label="${t}" ${S.muted ? 'disabled' : ''}><output>${v}%</output></div>`, S.muted ? 'wide mute' : 'wide'); };
    const part = (t, b) => `<section><h3>${t}</h3>${b}</section>`;
    return page('Настройки', `<div class="opts">${part('Звук', flip('Звук', 'Музыка и эффекты сразу.', 'data-m="sound"', !S.muted)
      + (A.hasRock() ? row('Стиль музыки', 'Что играет в партии. Рок — твои записи из папки music.', seg('Стиль музыки', 'data-m="style"', S.style, [['classic', 'Классика'], ['rock', 'Рок'], ['all', 'Всё']]), 'wide') : '') + vol('music', 'Громкость музыки', 'Музыка в партии и тема в меню.') + vol('sfx', 'Громкость эффектов', 'Домбра, барабаны, нажатия кнопок.')
      + row('Мелодия', song ? esc(song) : 'Сейчас ничего не играет.', `<button class="b" data-m="next" ${song ? '' : 'disabled'}>Другая мелодия</button>`, 'wide'))}${part('Экран и карта', (full.can() && !APP ? flip('Полный экран', 'Игра без вкладок и рамок браузера.', 'data-m="full"', full.on()) : '')
      + opt('g3d', 'Объёмная карта', 'Здания и фигурки в 3D. На слабом компьютере лучше выключить.') + opt('anim', 'Анимация', 'Плавные перелёты карты, смена страниц, мигание боёв.'))}${part('Игра', opt('guide', 'Обучение и подсказки', 'Карточка в углу карты: что сделать дальше.')
      + opt('year', 'Итоги года', 'В январе: что выросло, кто обошёл, что случилось. Игру не останавливает.')
      + row('Скорость на старте', 'С ней пойдёт время, когда снимешь паузу в начале партии.', seg('Скорость на старте', 'data-m="opt" data-k="spd"', o.spd, [1, 2, 3, 4, 5].map(n => [n, n])), 'wide')
      + (APP ? '' : row('Меню в партии', 'Верхняя полоса и разделы на ноутбуке.', seg('Меню в партии', 'data-m="opt" data-k="menu"', o.menu, [[0, 'Обычное'], [1, 'Острова'], [2, 'Снизу'], [3, 'Минимум']]), 'wide')
      + row('Главная страница', 'Как стоят кнопки на ноутбуке.', seg('Главная страница', 'data-m="opt" data-k="home"', o.home, [[0, 'Плитки'], [1, 'Столбец'], [2, 'Полоса']]), 'wide'))
      + opt('ev', 'Окна событий', 'Выкл: события не прерывают игру, а два месяца ждут в запросах.')
      + opt('stop', 'Пауза на предложениях', 'Время встаёт и тогда, когда сосед что-то предлагает.'))}</div>`);
  }
  const drawSettings = () => show('settings', settingsHtml()), settings = () => ui.turn(drawSettings);
  document.addEventListener('fullscreenchange', () => { if (onSettings()) drawSettings(); });
  if (sound()) Sound.onTrack(() => { if (onSettings()) drawSettings(); drawPlayer(); }); // сменилась мелодия: в таблице новое название

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-m]'); if (!el) return; const k = el.dataset.m, v = el.dataset.v;
    if (k === 'home') home();
    else if (k === 'resume') ui.resume();
    else if (k === 'single') ui.toStart();
    else if (k === 'multi') Net.open();
    else if (k === 'profile') Passport.open();
    else if (k === 'settings') settings();
    else if (k === 'help') Howto.open();
    else if (k === 'next') { sound().next(); if (onSettings()) drawSettings(); }
    else if (k === 'sound') { Sound.set({ muted: v !== '1' }); drawSettings(); }
    else if (k === 'style') { Sound.set({ style: v }); drawSettings(); }
    else if (k === 'full') full.set(v === '1');
    else if (k === 'prev') sound().prev();
    else if (k === 'toggle') sound().toggle();
    else if (k === 'quiet') { const o = Sound.settings(); if (o.muted || !o.music) Sound.set({ muted: false, music: loud }); else { loud = o.music; Sound.set({ music: 0 }); } drawPlayer(); }
    else if (k === 'opt') { ui.setOpt(el.dataset.k, +v); drawSettings(); }
  });
  document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.s; if (!k) return; Sound.set({ [k]: e.target.value / 100, ...(e.target.closest('.plr') ? { muted: false } : {}) }); e.target.style.setProperty('--v', e.target.value + '%'); const out = e.target.nextElementSibling; if (out && out.tagName === 'OUTPUT') out.textContent = e.target.value + '%'; });
  // отпустил ползунок: музыка могла появиться или пропасть, обновляем строку «Мелодия»
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.s) { if (onSettings()) drawSettings(); drawPlayer(); } });
  // горячие клавиши меню и настройки партии
  document.addEventListener('keydown', e => {
    if (!$('modal').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
    const net = !$('net').hidden && !$('net').classList.contains('leave'), kind = net ? $('net').className.split(' ')[0] : !$('start').hidden ? 'start' : '';
    const click = b => { if (b) { e.preventDefault(); b.click(); } };
    if (kind === 'home') {
      const all = [...$('net').querySelectorAll('.tile')], items = all.filter(b => !b.disabled), at = items.indexOf(document.activeElement), n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      const fwd = e.key === 'ArrowDown' || e.key === 'ArrowRight'; if (fwd || e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); items[(at + (fwd ? 1 : -1) + items.length) % items.length].focus(); }
      else if (n) { if (all[n[1] - 1] && !all[n[1] - 1].disabled) click(all[n[1] - 1]); }
      else if (e.key === 'Enter' && at < 0) click(items[0]);
    } else if (/^(page|howto|setup)$/.test(kind) && e.key === 'Escape' && /^(settings|howto)$/.test($('net').dataset.page)) click($('net').querySelector('[data-back]'));
    else if (kind === 'start') {
      if (e.target.tagName === 'SELECT') return;
      const years = [...$('years').children], n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const i = years.findIndex(b => b.classList.contains('on')); click(years[i + (e.key === 'ArrowRight' ? 1 : -1)]); }
      else if (n) click($('diffs').children[n[1] - 1]);
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') click(document.querySelector('#pick [data-a=play]'));
      else if (e.key === 'Escape') click($('start').querySelector('[data-back]'));
    }
  });
  return { attach(x) { ui = x; }, home, player };
})();
