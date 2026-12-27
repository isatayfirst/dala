// Профили игрока и страница «Профиль»: удостоверение акима в виде корочки. Игровое, ни на какой настоящий документ не похоже.
const Profiles = (() => {
  const read = (box, k) => { try { return box().getItem(k); } catch { return null; } }, L = () => localStorage, T = () => sessionStorage;
  const parse = (k, d) => { try { return JSON.parse(read(L, k)) || d; } catch { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
  const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
  const COLORS = [['#c1443c', 'Красный'], ['#d9702e', 'Рыжий'], ['#c1901d', 'Охра'], ['#5f8f3a', 'Травяной'], ['#2c8a63', 'Зелёный'], ['#2b8ea0', 'Бирюзовый'], ['#3f6fb5', 'Синий'], ['#6a58b0', 'Фиолетовый'], ['#a8487f', 'Малиновый'], ['#7a5a45', 'Кожаный']];
  // у профилей, созданных до удостоверений, цвета нет: берём постоянный по номеру
  const list = () => parse('dala.profiles', []).map(p => ({ sign: '', photo: '', at: '', ...p, col: p.col || COLORS[parseInt(p.id.slice(0, 6), 16) % COLORS.length || 0][0] }));
  // выбранный профиль свой у каждой вкладки, чтобы два профиля можно было проверить на одном компьютере
  const picked = () => { const id = read(T, 'dala.profile'); return list().find(p => p.id === id) || null; };
  const pick = id => { try { sessionStorage.setItem('dala.profile', id); localStorage.setItem('dala.profile.last', id); } catch { } };
  // для сети: только выбранный в этой вкладке или единственный, иначе две вкладки сядут за одного игрока
  const mine = () => { const p = picked(), l = p ? null : list(); return p || (l.length === 1 ? l[0] : null); };
  const current = () => mine() || list().find(p => p.id === read(L, 'dala.profile.last')) || null;

  // Послужной список: по строке на партию { g: номер партии, r: область, y: год начала, d: сколько дней прожито, w: чем победил, wr: где победил }
  const games = id => parse('dala.rec.' + id, []);
  function note(id, g, r, y, d, w) {
    if (!list().some(p => p.id === id)) return; const l = games(id); let q = l.find(x => x.g === g); if (!q) l.push(q = { g, r, y, d }); q.d = Math.max(q.d, d); if (w && !q.w) { q.w = w; q.wr = r; } put('dala.rec.' + id, l);
  }
  function record(id) { // всё, что показывает страница
    const l = games(id), won = {}, land = {}; let long = null;
    for (const q of l) { const a = land[q.r] = land[q.r] || { n: 0, w: 0 }; a.n++; if (q.w) { won[q.w] = (won[q.w] || 0) + 1; (land[q.wr] = land[q.wr] || { n: 0, w: 0 }).w++; } if (!long || q.d > long.d) long = q; }
    const love = Object.keys(land).sort((a, b) => land[b].n - land[a].n || land[b].w - land[a].w)[0] || null;
    return { n: l.length, wins: l.filter(q => q.w).length, won, land, love, long };
  }
  return {
    COLORS, list, current, mine, pick, note, record,
    add(v) { const p = { id: token().slice(0, 12), token: token(), at: today(), ...v }; if (!put('dala.profiles', [...list(), p])) return null; pick(p.id); return p; },
    edit(id, v) { return put('dala.profiles', list().map(p => p.id === id ? { ...p, ...v, at: p.at || today() } : p)); },
    remove(id) { put('dala.profiles', list().filter(p => p.id !== id)); try { localStorage.removeItem('dala.rec.' + id); } catch { } }
  };
  function today() { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}`; }
})();

const Passport = (() => {
  const $ = id => document.getElementById(id), q = s => $('net').querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SIGNS = 'horns shanyrak yurt horse dombra mountain sun wheat rig rocket swords star'.split(' '), NAMES = 'Рога Шанырак Юрта Конь Домбра Горы Солнце Колос Вышка Ракета Мечи Звезда'.split(' ');
  const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), PALE = rgb('#cfc7ad'); // «играл» — цвет, разбавленный войлоком, как в легенде
  let ui = null, after = null, draft = null, forget = false, busy = false, run = 0;
  const on = () => $('net').dataset.page === 'profile' && !$('net').hidden && !$('net').classList.contains('leave');
  const still = () => ui.calm() || ui.phone();

  // ---------- корочка ----------
  const WAVES = `<svg class="wav" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => `<path d="M-20 ${i * 13 - 12}${Array.from({ length: 11 }, (_, k) => `q20 ${(k % 2 ? -1 : 1) * (9 + 7 * Math.sin(i / 3))} 40 0`).join('')}"/>`).join('')}</svg>`;
  const face = p => p.photo ? `<img src="${esc(p.photo)}" alt="">` : p.sign ? FIcons.svg(p.sign) : `<b>${esc([...p.name.trim()][0] || '?').toUpperCase()}</b>`;
  const ink = name => name ? [...name].map(c => c === ' ' ? ' ' : `<span>${esc(c)}</span>`).join('') : '<em>Имя игрока</em>';
  const stamp = at => `<svg class="stamp" viewBox="0 0 120 120" aria-hidden="true"><defs><path id="ring" d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1 -86 0"/></defs><circle cx="60" cy="60" r="56"/><circle cx="60" cy="60" r="51" class="thin"/><circle cx="60" cy="60" r="35" class="thin"/><text class="arc"><textPath href="#ring" textLength="262">ДАЛА • БИТВА ОБЛАСТЕЙ • </textPath></text><text x="60" y="${at ? 57 : 65}" class="mid">${at ? 'ВЫДАНО' : 'АКИМ'}</text><text x="60" y="71" class="mid d">${esc(at || '')}</text></svg>`;
  const cover = p => `<span class="cov"><strong>Дала</strong><i>${p.sign ? FIcons.svg(p.sign) : FIcons.svg('horns')}</i><small>Удостоверение акима</small><em>${esc(p.name || 'Новое')}</em></span>`;
  const time = d => { const y = Math.floor(d / 365), m = Math.floor(d % 365 / 30); return y ? `${y} ${ui.plural(y, 'год', 'года', 'лет')}${m && m < 12 ? ` ${m} мес.` : ''}` : `${Math.max(1, m)} мес.`; };
  const NONE = { n: 0, wins: 0, won: {} }, num = p => p.id ? p.id.slice(0, 4).toUpperCase() : p.no || '••••';
  // R: послужной список, seal: ставить ли печать (на бланке её ещё нет)
  function book(p, R = p.id ? Profiles.record(p.id) : NONE, seal = !draft) {
    const none = '<span class="nil">пока нет</span>', land = r => esc(DATA.regions[r].s);
    const ways = [['dom', 'swords', 'войной'], ['econ', 'coin', 'деньгами'], ['peace', 'dove', 'миром'], ['tech', 'flask', 'наукой'], ...(R.won.score ? [['score', 'clock', 'очками']] : [])];
    return `<div class="bk" style="--c:${p.col}"><div class="pg rt">${WAVES}<h3>Послужной список</h3><div class="cnts"><div><b>${R.n}</b><span>${ui.plural(R.n, 'партия', 'партии', 'партий')}</span></div><div><b>${R.wins}</b><span>${ui.plural(R.wins, 'победа', 'победы', 'побед')}</span></div></div>
      <div class="wk">${ways.map(([k, i, t]) => `<div class="${R.won[k] ? 'got' : ''}">${FIcons.svg(i)}<b>${R.won[k] || 0}</b><span>${t}</span></div>`).join('')}</div>
      <dl><div><dt>Любимая область</dt><dd>${R.love ? land(R.love) : none}</dd></div><div><dt>Самая долгая партия</dt><dd>${R.long ? time(R.long.d) : none}</dd></div></dl></div>
      <div class="leaf"><div class="pg lf">${WAVES}<header><b>Дала</b><span>Удостоверение акима</span></header><div class="fc">${face(p)}</div><div class="idn"><small>Имя</small><p class="nm">${ink(p.name)}</p><dl><div><dt>Должность</dt><dd>Аким</dd></div><div><dt>Номер</dt><dd>${num(p)}</dd></div></dl></div>${seal ? stamp(p.at) : ''}</div>${cover(p)}</div></div>`;
  }
  // ---------- корочка соперника по сети ----------
  // что о своём удостоверении уходит в комнату
  const share = p => { const R = Profiles.record(p.id); return { sign: p.sign, photo: p.photo, at: p.at, no: num(p), rec: { n: R.n, wins: R.wins, won: R.won, love: R.love, long: R.long ? R.long.d : 0 } }; };
  const card = c => { const R = c.rec || NONE; return book(c, { ...R, love: DATA.regions[R.love] ? R.love : null, long: R.long ? { d: R.long } : null }, true); };
  const mini = (c, r) => { const R = c.rec || NONE; return `<button class="idm" data-a="idcard" data-v="${esc(r)}" style="--c:${esc(c.col)}" title="Открыть корочку целиком"><span class="fc">${face(c)}</span><span class="t"><small>Удостоверение акима${c.no ? ` № ${esc(c.no)}` : ''}</small><b>${esc(c.name)}</b><em>${R.n} ${ui.plural(R.n, 'партия', 'партии', 'партий')}, ${R.wins} ${ui.plural(R.wins, 'победа', 'победы', 'побед')}</em></span><span class="o">Открыть</span></button>`; };

  // остальные удостоверения лежат веером, последним чистый бланк
  function fan(l) {
    const n = l.length + 1, step = Math.min(8.6, 36 / Math.max(1, n - 1)), mid = (n - 1) / 2, at = i => `--x:${((i - mid) * step).toFixed(2)}rem;--y:${(Math.pow(Math.abs(i - mid) / Math.max(1, mid), 2) * 1.3).toFixed(2)}rem;--r:${((i - mid) * Math.min(5, 16 / n)).toFixed(1)}deg`;
    return `<div class="fan">${l.map((p, i) => `<button class="cv" data-p="pick" data-v="${esc(p.id)}" style="--c:${p.col};${at(i)}" aria-label="Взять удостоверение: ${esc(p.name)}">${cover(p)}</button>`).join('')}<button class="cv blank" data-p="new" style="${at(n - 1)}"><span class="cov"><i>+</i><small>Новое удостоверение</small></span></button></div>`;
  }
  const form = d => `<form class="issue" data-f="pass"><div class="f1"><label><span>Имя</span><input name="name" maxlength="20" value="${esc(d.name)}" placeholder="Как тебя звать" autocomplete="off" spellcheck="false"></label><p class="note">Имя, цвет, фото и послужной список увидят игроки в твоей комнате.</p><div class="acts">${Profiles.list().length ? '<button type="button" class="b" data-p="cancel">Отмена</button>' : ''}<button class="b p">${d.id ? 'Выдать заново' : 'Выдать'} <kbd>Enter</kbd></button></div></div>
    <div class="f2"><div role="group" aria-label="Цвет"><span>Цвет</span><div class="cols">${Profiles.COLORS.map(([c, n]) => `<button type="button" data-p="col" data-v="${c}" style="--c:${c}" title="${n}" aria-label="${n}" aria-pressed="${c === d.col}"></button>`).join('')}</div></div>
    <div role="group" aria-label="Значок или фото"><span>Значок или фото</span><div class="sgs"><button type="button" data-p="sign" data-v="" title="Первая буква имени" aria-pressed="${!d.sign && !d.photo}"><b>А</b></button>${SIGNS.map((s, i) => `<button type="button" data-p="sign" data-v="${s}" title="${NAMES[i]}" aria-label="${NAMES[i]}" aria-pressed="${!d.photo && s === d.sign}">${FIcons.svg(s)}</button>`).join('')}<label class="pic${d.photo ? ' on' : ''}" title="Своё фото">${ui.ic('user')}<span>Фото</span><input type="file" accept="image/*"></label></div></div></div></form>`;

  // ---------- страница ----------
  const back = () => after === 'multi' && Profiles.mine() ? 'К комнатам' : 'Главное меню';
  function html() {
    const l = Profiles.list(), me = Profiles.current(), p = draft || me, rest = draft ? [] : l.filter(x => x.id !== me.id);
    const keys = draft ? [['Enter', 'выдать'], ['Esc', l.length ? 'отмена' : 'меню']] : [...(rest.length ? [['← →', 'другое удостоверение']] : []), ['N', 'новое'], ['Esc', after && Profiles.mine() ? 'комнаты' : 'меню']];
    const R = p.id ? Profiles.record(p.id).land : {}, any = Object.keys(R).length;
    return `<header class="ph"><button class="back" data-p="back" data-back>← <span>${back()}</span> <kbd>Esc</kbd></button><h2 class="nt">Профиль</h2></header>
      <div class="desk"><div class="bkw">${book(p)}</div><div class="under">${draft ? form(draft) : `<div class="row bar"><span class="mut">${rest.length ? 'Другие удостоверения' : ''}</span>${after ? '<button class="b p s" data-p="rooms">К комнатам</button>' : ''}<button class="b s" data-p="edit">Изменить</button><button class="b s ${forget ? 'r' : ''}" data-p="del">${forget ? 'Точно удалить, вместе со списком партий?' : 'Удалить'}</button></div>${fan(rest)}`}</div></div>
      <p class="mleg" style="--c:${p.col}">${any ? '<span><i></i>играл</span><span><i class="w"></i>победил</span>' : 'Области, за которые сыграешь, закрасятся на карте твоим цветом'}</p>
      <footer class="keys">${keys.map(([k, t]) => `<span><kbd>${k}</kbd> ${t}</span>`).join('')}</footer>`;
  }
  function paint() { // свои области на карте
    const p = draft || Profiles.current(), R = p.id ? Profiles.record(p.id).land : {}, c = rgb(p.col), m = new Map(), a = new Map();
    for (const r in R) { m.set(r, c.join()); a.set(r, (R[r].w ? c : c.map((v, i) => Math.round(v * .45 + PALE[i] * .55))).join()); } View.hold(m, a);
  }
  function fit() { // длинное имя уменьшается, пока не войдёт в строку
    const e = q('.nm'); if (!e) return; e.style.fontSize = e.style.overflowWrap = ''; const big = ui.phone() ? 1.25 : 1.5; for (let k = 1; e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1; k -= .06) { if (k < .5) { e.style.overflowWrap = 'anywhere'; break; } e.style.fontSize = k * big + 'rem'; }
  }
  function draw() { // страница целиком
    ui.showNet(); ui.mapYear(2026); ui.table(.5); $('net').dataset.page = ''; Net.show('profile', html()); paint(); fit();
  }
  function redraw() { $('net').innerHTML = html(); paint(); fit(); }
  const blank = () => { const used = Profiles.list().map(p => p.col), c = Profiles.COLORS.find(c => !used.includes(c[0])) || Profiles.COLORS[0]; return { name: '', col: c[0], sign: '', photo: '' }; };
  function open(next) {
    after = next || null; forget = false; busy = false; run++; if (after && Profiles.mine()) Profiles.pick(Profiles.mine().id);
    draft = !Profiles.current() && !Profiles.list().length ? blank() : null; if (!draft && !Profiles.current()) Profiles.pick(Profiles.list()[0].id);
    ui.turn(draw); if (!still()) unfold(620); else focus();
  }
  const focus = () => { const i = q('.issue input'); if (i && draft && !ui.phone()) i.focus(); };

  // ---------- движение ----------
  const SHUT = 'translateX(-25%)', go = (e, k, ms, o) => e.animate(k, { duration: ms, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'both', ...o }), later = ms => new Promise(f => setTimeout(f, ms));
  async function unfold(delay = 0) { // корочка раскрывается
    const bk = q('.bk'), lf = q('.leaf'), my = run; if (!bk) return; if (delay) setTimeout(() => my === run && on() && Sound.play('page'), delay + 60); else Sound.play('page');
    const a = [go(bk, { transform: [SHUT, 'none'] }, 620, { delay }), go(lf, { transform: ['rotateY(180deg)', 'rotateY(0deg)'] }, 700, { delay })];
    await later(delay + 710); a.forEach(x => x.cancel()); if (my === run && on()) focus();
  }
  async function fold() { const bk = q('.bk'); Sound.play('page'); go(bk, { transform: ['none', SHUT] }, 380); go(q('.leaf'), { transform: ['rotateY(0deg)', 'rotateY(180deg)'] }, 400); await later(400); }
  // нынешняя корочка закрывается и уходит в веер, другая выезжает вперёд и раскрывается
  async function change(from, set) {
    if (busy) return; if (still()) { set(); redraw(); return focus(); } busy = true; const my = run, was = draft ? null : (Profiles.current() || {}).id, mid = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    const A = from && [...mid(from), from.offsetWidth, getComputedStyle(from).getPropertyValue('--r')]; if (from) from.style.visibility = 'hidden'; await fold(); if (my !== run || !on()) return;
    set(); redraw(); const bk = q('.bk'), [x, y] = mid(bk), W = bk.offsetWidth / 2, old = was && q(`.cv[data-v="${was}"]`), E = 'cubic-bezier(.3,.7,.2,1)'; q('.leaf').style.transform = 'rotateY(180deg)';
    if (A) go(bk, { transform: [`translate(${A[0] - x}px,${A[1] - y}px) rotate(${A[3]}) scale(${A[2] / W}) ${SHUT}`, `translate(0,0) rotate(0deg) scale(1) ${SHUT}`] }, 460, { easing: E });
    else go(bk, { transform: [SHUT, SHUT] }, 460);
    if (old) { const [ox, oy] = mid(old), t = getComputedStyle(old).transform; go(old, { transform: [`translate(${x - ox}px,${y - oy}px) ${t} scale(${W / old.offsetWidth})`, t], zIndex: [5, 0] }, 460, { easing: E }).finished.then(a => a.cancel(), () => { }); }
    await later(470); if (my !== run || !on()) return; q('.leaf').style.transform = ''; bk.getAnimations().forEach(a => a.cancel()); await unfold(); if (my === run) busy = false;
  }
  async function issue() {
    if (busy || !draft) return; const d = draft, name = d.name.trim(); if (!name) { ui.say('Напиши имя', 1); Sound.play('no'); return q('.issue input').focus(); }
    const v = { name, col: d.col, sign: d.sign, photo: d.photo }, ok = d.id ? Profiles.edit(d.id, v) : Profiles.add(v); if (!ok) return ui.say('Браузер не дал сохранить. Попробуй без фото', 1);
    if (document.activeElement) document.activeElement.blur(); draft = null; const p = Profiles.current(), my = run;
    if (still()) { Sound.play('stamp'); redraw(); return leave(0); }
    busy = true; q('.nm').innerHTML = esc(name); q('.lf').insertAdjacentHTML('beforeend', stamp(p.at)); const s = q('.stamp'), R = 'rotate(-14deg)';
    s.animate([{ transform: `${R} scale(2.7)`, opacity: 0 }, { transform: `${R} scale(2.4)`, opacity: .9, offset: .35 }, { transform: `${R} scale(.96)`, opacity: 1, offset: .9 }, { transform: `${R} scale(1)`, opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.7,0,1,.6)' });
    await later(270); if (my !== run || !on()) return; Sound.play('stamp'); q('.bkw').animate({ transform: ['none', 'translate(.1rem,.45rem) rotate(.5deg)', 'translate(-.1rem,-.15rem) rotate(-.2deg)', 'none'] }, { duration: 260, easing: 'ease-out' });
    const f = q('.issue'); await later(420); if (my !== run || !on()) return; f.animate({ opacity: [1, 0], translate: ['0', '0 3rem'] }, { duration: 260, fill: 'both', easing: 'ease-in' }); await later(260); if (my !== run || !on()) return;
    redraw(); q('.under').animate({ opacity: [0, 1], translate: ['0 3rem', '0'] }, { duration: 340, easing: 'ease-out' }); busy = false; leave(500);
  }
  // пришли за профилем из мультиплеера: взял удостоверение и пошёл к комнатам
  function leave(ms) { if (after !== 'multi') return; const my = run; setTimeout(() => { if (my === run && on() && !draft) { after = null; Net.open(); } }, ms); }
  const take = async el => { const id = el.dataset.v; forget = false; await change(el, () => { draft = null; Profiles.pick(id); }); if (Profiles.current().id === id) leave(400); };
  const fresh = el => { forget = false; change(el, () => draft = blank()); };
  function cancel() { if (!Profiles.list().length) return out(); if (busy) return; if (draft.id) { draft = null; return redraw(); } change(null, () => draft = null); }
  function out() { run++; busy = false; const m = after === 'multi' && Profiles.mine(); after = null; draft = null; if (m) Net.open(); else Pages.home(); }

  // ---------- ввод ----------
  const mark = (sel, v) => { for (const b of $('net').querySelectorAll(sel)) b.setAttribute('aria-pressed', b.dataset.v === v); };
  const showFace = () => { q('.fc').innerHTML = face(draft); q('.pic').classList.toggle('on', !!draft.photo); mark('[data-p=sign]', draft.photo ? '-' : draft.sign); };
  async function photo(file) {
    const d = draft; try {
      const im = await createImageBitmap(file), W = 240, H = 300, k = Math.max(W / im.width, H / im.height), c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(im, (W - im.width * k) / 2, (H - im.height * k) * .35, im.width * k, im.height * k);
      if (draft !== d) return; d.photo = c.toDataURL('image/jpeg', .86); showFace(); Sound.play('select');
    } catch { ui.say('Не получилось открыть это фото', 1); }
  }
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-p]'); if (!el || !on()) return; const k = el.dataset.p, v = el.dataset.v;
    if (k === 'back') return out(); if (busy) return;
    if (k === 'rooms') { Profiles.pick(Profiles.current().id); return out(); }
    if (k === 'pick') take(el); else if (k === 'new') fresh(el); else if (k === 'cancel') cancel();
    else if (k === 'edit') { forget = false; draft = { ...Profiles.current() }; redraw(); focus(); }
    else if (k === 'del') { if (!forget) { forget = true; return redraw(); } forget = false; Profiles.remove(Profiles.current().id); const l = Profiles.list(); if (l.length) Profiles.pick(l[0].id); else draft = blank(); redraw(); focus(); }
    else if (k === 'col') { draft.col = v; for (const s of ['.bk', '.mleg']) q(s).style.setProperty('--c', v); mark('[data-p=col]', v); paint(); }
    else if (k === 'sign') { draft.sign = v; draft.photo = ''; showFace(); q('.cov i').innerHTML = FIcons.svg(v || 'horns'); }
  });
  document.addEventListener('input', e => {
    if (!draft || !on() || e.target.name !== 'name') return; const was = [...draft.name].length; draft.name = e.target.value; const nm = q('.nm'); nm.innerHTML = ink(draft.name); fit();
    const now = [...draft.name].length; if (now > was) { Sound.play('type'); if (!still() && nm.lastElementChild) nm.lastElementChild.classList.add('hit'); } if (!draft.sign && !draft.photo) q('.fc').innerHTML = face(draft); q('.cov em').textContent = draft.name || 'Новое';
  });
  document.addEventListener('change', e => { if (draft && on() && e.target.type === 'file' && e.target.files[0]) { photo(e.target.files[0]); e.target.value = ''; } });
  document.addEventListener('submit', e => { if (e.target.dataset && e.target.dataset.f === 'pass') { e.preventDefault(); issue(); } });
  document.addEventListener('keydown', e => {
    if (!on() || !$('modal').hidden || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key === 'Escape') { e.preventDefault(); return draft ? cancel() : out(); }
    if (draft || busy) return; const arrow = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.code === 'KeyN') { e.preventDefault(); fresh(q('.cv.blank')); }
    else if (arrow) { const l = Profiles.list(), i = l.findIndex(p => p.id === Profiles.current().id), p = l[(i + arrow + l.length) % l.length]; if (l.length > 1) { e.preventDefault(); take(q(`.cv[data-v="${p.id}"]`)); } }
  });
  const own = p => book(p, undefined, true); // своё удостоверение целиком, посреди партии
  return { attach(x) { ui = x; }, open, share, card, own, face, mini };
})();
