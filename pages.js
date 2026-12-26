// Страницы меню: главная, профиль, настройки. Рисуются в тот же слой, что и мультиплеер.
const Profiles = (() => {
  const list = () => { try { return JSON.parse(localStorage.getItem('dala.profiles')) || []; } catch { return []; } };
  const save = l => { try { localStorage.setItem('dala.profiles', JSON.stringify(l)); } catch { } };
  // выбранный профиль свой у каждой вкладки, чтобы два профиля можно было проверить на одном компьютере
  const pick = id => { try { sessionStorage.setItem('dala.profile', id); } catch { } };
  const current = () => { let id = null; try { id = sessionStorage.getItem('dala.profile'); } catch { } return list().find(p => p.id === id) || null; };
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
  return {
    list, current, pick,
    add(name) { const p = { id: token().slice(0, 12), name, token: token() }; save([...list(), p]); pick(p.id); return p; },
    remove(id) { save(list().filter(p => p.id !== id)); }
  };
})();

const Pages = (() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ui = null, after = null, forget = null;
  const bx = (c, t, b, x = '') => `<section class="bx ${c}">${t ? `<h3>${t}${x ? `<span>${x}</span>` : ''}</h3>` : ''}${b}</section>`;
  const page = (title, body, c = '') => `<header class="ph"><button class="back" data-m="home" data-back>← <span>Главное меню</span> <kbd>Esc</kbd></button><h2 class="nt">${title}</h2></header><div class="body ${c}">${body}</div>`;
  const show = (name, html) => { ui.showNet(); Net.show(name, html); };
  const sound = () => typeof Sound === 'undefined' ? null : Sound;

  // Размеры плиток постоянные: «Продолжить» стоит на своём месте и тогда, когда сохранений ещё нет.
  const home = () => ui.turn(drawHome);
  function drawHome() {
    if (typeof Sound !== 'undefined') Sound.setMood('menu');
    after = null; forget = null; ui.homeMap();
    const me = Profiles.current(), sv = ui.autosave();
    const items = [['resume', 'play', 'Продолжить', sv ? esc(sv) : 'Сохранений нет', !sv], ['single', 'region', 'Одиночная игра', 'Ты против ИИ'], ['multi', 'users', 'Мультиплеер', 'Игра с друзьями'], ['profile', 'user', 'Профиль', me ? esc(me.name) : 'Не выбран'], ['settings', 'gear', 'Настройки', 'Звук, экран, игра'], ['help', 'help', 'Как играть', 'Победа и клавиши']];
    show('home', `<div class="hero"><h1>Дала</h1><p class="sub">Битва областей</p><div class="orn"></div><p class="lead">Возьми свою область и объедини степь: войной, деньгами, миром или наукой.</p></div>
      <nav class="menu">${items.map(([k, i, t, d, off], n) => `<button class="tile" data-m="${k}" ${off ? 'disabled' : ''}><kbd>${n + 1}</kbd>${ui.ic(i)}<b>${t}</b><small>${d}</small></button>`).join('')}</nav>`);
    $('net').className = 'home'; ui.relayout(); const first = $('net').querySelector('.tile:not([disabled])'); if (first && !ui.phone()) first.focus({ preventScroll: true });
  }
  function profile(next) {
    if (next !== undefined) after = next;
    const l = Profiles.list(), me = Profiles.current();
    show('profile', page('Профиль', bx('plist', 'Кто играет', l.length ? `<div class="ppl">${l.map(p => { const on = me && me.id === p.id; return `<div class="pp${on ? ' on' : ''}"><button data-m="use" data-v="${esc(p.id)}"><i>${esc([...p.name][0].toUpperCase())}</i><b>${esc(p.name)}</b><small>${on ? 'Выбран' : 'Выбрать'}</small></button><button class="b s ${forget === p.id ? 'r' : ''}" data-m="forget" data-v="${esc(p.id)}">${forget === p.id ? 'Точно удалить?' : 'Удалить'}</button></div>`; }).join('')}</div>` : `<p class="none">${ui.ic('user')}<span>Профилей пока нет. Создай первый.</span></p>`)
      + bx('pnew', 'Новый профиль', `<form data-f="profile"><input name="name" maxlength="20" placeholder="Имя игрока" aria-label="Имя игрока" required autocomplete="off"><button class="b p">Создать профиль</button></form><p class="note">Это имя увидят друзья в комнате, и так будут звать акима твоей области. Профиль хранится в этом браузере.</p>`), 'split2'));
  }
  const chosen = () => { const go = after; after = null; if (go === 'multi') Net.open(); else profile(); };
  // ползунки музыки и эффектов: появляются, когда подключён audio.js
  function sliders() {
    const A = sound(); if (!A) return ''; const o = A.settings(), now = A.nowPlaying ? A.nowPlaying() : '', one = (k, t) => `<label><span>${t}</span><input type="range" min="0" max="100" value="${Math.round(o[k] * 100)}" data-s="${k}"></label>`;
    return `<div class="vol">${one('music', 'Музыка')}${one('sfx', 'Эффекты')}<button class="b s" data-m="next">Другая мелодия</button>${now ? `<small class="mut">${esc(now)}</small>` : ''}</div>`;
  }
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
      + vol('music', 'Громкость музыки', 'Классика в партии и тема в меню.') + vol('sfx', 'Громкость эффектов', 'Домбра, барабаны, нажатия кнопок.')
      + row('Мелодия', song ? esc(song) : 'Сейчас ничего не играет.', `<button class="b" data-m="next" ${song ? '' : 'disabled'}>Другая мелодия</button>`, 'wide'))}${part('Экран и карта', (full.can() ? flip('Полный экран', 'Игра без вкладок и рамок браузера.', 'data-m="full"', full.on()) : '')
      + opt('g3d', 'Объёмная карта', 'Здания и фигурки в 3D. На слабом компьютере лучше выключить.') + opt('anim', 'Анимация', 'Плавные перелёты карты, смена страниц, мигание боёв.'))}${part('Игра', opt('guide', 'Первые шаги', 'Подсказка в углу карты: что сделать дальше.')
      + row('Скорость на старте', 'С ней пойдёт время, когда снимешь паузу в начале партии.', seg('Скорость на старте', 'data-m="opt" data-k="spd"', o.spd, [1, 2, 3, 4, 5].map(n => [n, n])), 'wide')
      + opt('stop', 'Пауза на предложениях', 'Время встаёт и тогда, когда сосед что-то предлагает.'))}</div>`);
  }
  const drawSettings = () => show('settings', settingsHtml()), settings = () => ui.turn(drawSettings);
  document.addEventListener('fullscreenchange', () => { if (onSettings()) drawSettings(); });
  if (sound()) Sound.onTrack(() => { if (onSettings()) drawSettings(); }); // сменилась мелодия: в таблице новое название

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-m]'); if (!el) return; const k = el.dataset.m, v = el.dataset.v;
    if (k === 'home') home();
    else if (k === 'resume') ui.resume();
    else if (k === 'single') ui.toStart();
    else if (k === 'multi') Net.open();
    else if (k === 'profile') { forget = null; profile(null); }
    else if (k === 'use') { Profiles.pick(v); forget = null; chosen(); }
    else if (k === 'forget') { if (forget !== v) forget = v; else { Profiles.remove(v); forget = null; } profile(); }
    else if (k === 'settings') settings();
    else if (k === 'help') Howto.open();
    else if (k === 'next') { sound().next(); if ($('modal').hidden) drawSettings(); }
    else if (k === 'sound') { Sound.set({ muted: v !== '1' }); drawSettings(); }
    else if (k === 'full') full.set(v === '1');
    else if (k === 'mute') { Sound.set({ muted: !Sound.settings().muted }); ui.redraw(); }
    else if (k === 'opt') { ui.setOpt(el.dataset.k, +v); drawSettings(); }
  });
  document.addEventListener('input', e => { const k = e.target.dataset && e.target.dataset.s; if (!k) return; Sound.set({ [k]: e.target.value / 100 }); const out = e.target.nextElementSibling; if (out && out.tagName === 'OUTPUT') out.textContent = e.target.value + '%'; });
  // отпустил ползунок: музыка могла появиться или пропасть, обновляем строку «Мелодия»
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.s && onSettings()) drawSettings(); });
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
    } else if (/^(page|howto|setup)$/.test(kind) && e.key === 'Escape' && /^(profile|settings|howto)$/.test($('net').dataset.page)) click($('net').querySelector('[data-back]'));
    else if (kind === 'start') {
      if (e.target.tagName === 'SELECT') return;
      const years = [...$('years').children], n = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const i = years.findIndex(b => b.classList.contains('on')); click(years[i + (e.key === 'ArrowRight' ? 1 : -1)]); }
      else if (n) click($('diffs').children[n[1] - 1]);
      else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') click(document.querySelector('#pick [data-a=play]'));
      else if (e.key === 'Escape') click($('start').querySelector('[data-back]'));
    }
  });
  document.addEventListener('submit', e => {
    if (!e.target.dataset || e.target.dataset.f !== 'profile') return; e.preventDefault();
    const name = String(new FormData(e.target).get('name')).trim(); if (!name) return; Profiles.add(name); chosen();
  });
  return { attach(x) { ui = x; }, home, profile, sliders };
})();
