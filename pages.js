// Страницы меню: главная, профиль, настройки, «Как играть». Рисуются в тот же слой, что и мультиплеер.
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
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ui = null, after = null, forget = null;
  const page = (title, body) => `<div class="wrap"><header class="ph"><button class="b" data-m="home">← Главное меню</button><h2 class="nt">${title}</h2></header>${body}</div>`;
  const show = (name, html) => { ui.showNet(); Net.show(name, html, true); };

  function home() {
    after = null; forget = null;
    const me = Profiles.current(), sv = ui.autosave();
    const item = (k, t, d, cls) => `<button class="mi ${cls || ''}" data-m="${k}"><b>${t}</b><small>${d}</small></button>`;
    show('home', `<div class="wrap home"><h1>Дала</h1><p class="lead">Возьми свою область и объедини степь: войной, деньгами, миром или наукой.</p><nav class="menu">
      ${sv ? item('resume', 'Продолжить', esc(sv), 'p') : ''}
      ${item('single', 'Одиночная игра', 'Ты против ИИ', sv ? '' : 'p')}
      ${item('multi', 'Мультиплеер', 'Комнаты и игра с друзьями')}
      ${item('profile', 'Профиль', me ? esc(me.name) : 'Не выбран')}
      ${item('settings', 'Настройки', 'Звук, подсказки, карта')}
      ${item('help', 'Как играть', 'Победа, управление, откуда данные')}
    </nav></div>`);
  }
  function profile(next) {
    if (next !== undefined) after = next;
    const l = Profiles.list(), me = Profiles.current();
    show('profile', page('Профиль', `<div class="cols"><section class="card"><h3>Выбери профиль</h3>${l.length ? `<div class="ls">${l.map(p => `<div class="row"><button class="b grow ${me && me.id === p.id ? 'on' : ''}" data-m="use" data-v="${esc(p.id)}"><span>${esc(p.name)}</span><span>${me && me.id === p.id ? 'выбран' : ''}</span></button><button class="b s ${forget === p.id ? 'r' : ''}" data-m="forget" data-v="${esc(p.id)}" aria-label="Удалить профиль">${forget === p.id ? 'Точно удалить?' : '✕'}</button></div>`).join('')}</div>` : '<p class="mut">Профилей пока нет.</p>'}</section>
      <section class="card"><h3>Новый профиль</h3><form data-f="profile"><input name="name" maxlength="20" placeholder="Имя игрока" required autocomplete="off"><button class="b p">Создать профиль</button></form><p class="note">Это имя увидят друзья в комнате. Профиль хранится в этом браузере.</p></section></div>`));
  }
  const chosen = () => { const go = after; after = null; if (go === 'multi') Net.open(); else profile(); };
  function settings() {
    const o = ui.opt(), row = (k, t, d) => `<div class="set"><div><b>${t}</b><small class="mut">${d}</small></div><div class="seg"><button data-m="opt" data-k="${k}" data-v="1" class="${o[k] ? 'on' : ''}">Вкл</button><button data-m="opt" data-k="${k}" data-v="0" class="${o[k] ? '' : 'on'}">Выкл</button></div></div>`;
    show('settings', page('Настройки', `<section class="card">${row('snd', 'Звук', 'Домбра на событиях и нажатиях')}${row('guide', 'Первые шаги', 'Подсказка «С чего начать» в игре')}${row('anim', 'Анимация карты', 'Плавные перелёты и мигание боёв')}</section>`));
  }
  function help() {
    show('help', page('Как играть', `<div class="cols"><section class="card"><h3>Как победить</h3><p><b>Войной:</b> объединить страну или набрать три четверти населения.</p><p><b>Деньгами:</b> собрать 42% долей в предприятиях страны и удержать год.</p><p><b>Миром:</b> год жить без войн, в договорах со всеми, с хорошим бытом и природой.</p><p><b>Наукой:</b> изучить всё и закончить проект «Будущее».</p></section>
      <section class="card"><h3>Управление</h3><p>Пробел: пауза. Цифры 1–5: скорость (по сети 1–3). Колесо или щипок: масштаб. Shift и рамка мышью: выбрать несколько армий. Esc: закрыть.</p><p class="note">В игре по сети паузу ставит любой, скорость меняет хозяин комнаты.</p><h3>Откуда данные</h3><p class="note">Население: переписи 1999, 2009 и 2021 годов, 2026 год с оценкой по части областей. ВРП за 2024 год: Бюро национальной статистики. Акимы по датам: Википедия, декабрь 2026. Границы районов: geoBoundaries, реки и озёра: Natural Earth. Часть больших районов разделена для игры. Войны, решения и всё после 2026 года выдуманы.</p></section></div>`));
  }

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
    else if (k === 'help') help();
    else if (k === 'opt') { ui.setOpt(el.dataset.k, +v); settings(); }
  });
  document.addEventListener('submit', e => {
    if (!e.target.dataset || e.target.dataset.f !== 'profile') return; e.preventDefault();
    const name = String(new FormData(e.target).get('name')).trim(); if (!name) return; Profiles.add(name); chosen();
  });
  return { attach(x) { ui = x; }, home, profile };
})();
