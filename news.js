// Газета «Дала» (раздел открывается клавишей L): свежий и старые номера по месяцам и спецвыпуски с итогами года.
// Берёт только то, что уже есть у игрока: записи S.log и итоги из year.js, поэтому по сети ничего нового не ходит.
const News = (() => {
  let u = null, at0 = null, year = null, seen = -1, mark = -1, open = false, clip = null;
  const col0 = {}; // какая страница открыта в каждой колонке
  const BIG = /^(Война|Восстание)!|присоединена|Победа|проект «Будущее»|новую область|независимост|капитулировала/;
  const WAR = /Война|войну|Восстание|восставш|присоединена|капитулировала|вассал|^Взят |^Потерян |ригад|Наступлени|Цель взята|Делёж|поделен|перешёл без боя/;
  const COLS = [['war', 'Война'], ['home', 'Экономика'], ['dip', 'Соседи'], ['world', 'Происшествия']];
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  function cat(l) {
    if (l.k === 'w' || WAR.test(l.t)) return 'war';
    if (['d', 'p', 'g', 'v', 's'].includes(l.k)) return 'dip';
    return ['h', 'n', 'x'].includes(l.k) ? 'world' : 'home';
  }
  const weight = (l, me) => (BIG.test(l.t) ? 4 : ['h', 'x', 'w'].includes(l.k) ? 2 : 0) + (l.r.includes(me) ? 1.5 : 0);
  const date = d => u.dt(u.dayIso(d));
  const rname = r => u.S.r[r] ? u.S.r[r].s : r;
  const inv = l => [...new Set(l.r)].filter(r => u.S.r[r] && DATA.regions[r]);
  const other = l => inv(l).find(r => r !== u.me) || inv(l)[0] || null;
  const colour = r => r && DATA.regions[r] ? DATA.regions[r].col : '#8a7a55';
  const go = l => { const r = other(l); return r && Sim.own(u.S, r).length ? ` data-a="nwgo" data-v="${r}" data-k="${l.d}" data-m="${u.S.log.indexOf(l)}" title="Показать на карте"` : ' disabled'; };

  // ---------- номера: по одному на месяц игры ----------
  const month = d => { const s = u.dayIso(d); return (+s.slice(0, 4) - u.S.y0) * 12 + +s.slice(5, 7) - 1; };
  const title = m => `${MONTHS[m % 12]} ${u.S.y0 + Math.floor(m / 12)}`;
  function issues() {
    const map = new Map();
    for (const l of u.S.log) { if (/в разделе «/.test(l.t)) continue; /* подсказки игроку в газету не идут */ const m = month(l.d); if (!map.has(m)) map.set(m, []); map.get(m).push(l); }
    const list = [...map].sort((a, b) => a[0] - b[0]).map(([m, l]) => ({ m, l }));
    const now = month(u.S.day);
    if (!list.length || list[list.length - 1].m < now) list.push({ m: now, l: [] });
    // свежий номер в начале месяца почти пуст: добираем в него конец прошлого
    const last = list[list.length - 1], prev = list[list.length - 2];
    if (prev && last.l.length < 10) last.l = [...prev.l.slice(-(10 - last.l.length)), ...last.l];
    return list;
  }

  // ---------- портреты ----------
  const akim = r => { const S = u.S, rows = DATA.akimRows(r, Sim.iso(S), S.r[r].akim); return (rows[0] && rows[0][1]) || S.r[r].akim || ''; };
  const bust = '<svg viewBox="0 0 100 116" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path fill="#2a241c" d="M8 116c2-24 17-33 30-37l5-7c-9-6-13-15-13-27 0-15 8-24 20-24s20 9 20 24c0 12-4 21-13 27l5 7c13 4 28 13 30 37z"/><path fill="#efe6d0" d="M41 77l9 11 9-11 4 3-13 26-13-26z"/><path fill="#2a241c" d="M47 87h6l3 19-6 8-6-8z"/></svg>';
  function face(r) {
    const me = r === u.me, p = me && typeof Profiles !== 'undefined' ? Profiles.current() : null;
    const pic = p && p.photo ? `<img src="${u.esc(p.photo)}" alt="">` : bust;
    const name = akim(r);
    return `<figure class="gz-face" style="--c:${colour(r)}"><div>${pic}</div><figcaption><b>${u.esc(name || (me ? 'Наш аким' : 'Аким'))}</b><span>${u.esc(rname(r))}</span></figcaption></figure>`;
  }

  // ---------- первая полоса ----------
  function figures(rs) { // сравнение тех, о ком главная новость: сегодняшние цифры
    const S = u.S, al = Sim.alive(S), order = al.slice().sort((a, b) => Sim.score(S, b) - Sim.score(S, a));
    const live = rs.filter(r => S.r[r].alive); if (!live.length) return '';
    const rows = [['Сила армии', r => Sim.strength(S, r)], ['Районы', r => Sim.own(S, r).length], ['Очки', r => Sim.score(S, r)]].map(([n, f]) => {
      const v = live.map(f), max = Math.max(...v, 1);
      return `<div class="gz-cmp"><span>${n}</span>${live.map((r, i) => `<p><i style="--c:${colour(r)};--v:${Math.max(2, v[i] / max * 100)}%"></i><b>${u.n0(v[i])}</b></p>`).join('')}</div>`;
    }).join('');
    return `<div class="gz-fig"><h4>Сегодня в цифрах <em>${live.map(r => `${u.esc(rname(r))}: ${order.indexOf(r) + 1}-е место`).join(' · ')}</em></h4>${rows}</div>`;
  }
  function note(l) {
    return `<button class="gz-note${l.r.includes(u.me) ? ' mine' : ''}" style="--c:${colour(other(l))}"${go(l)}><span>${u.esc(l.t)}</span><small>${mark >= 0 && l.d > mark ? '<b>новое</b> · ' : ''}${date(l.d)}</small></button>`;
  }
  function leaders() {
    const S = u.S, me = u.me, al = Sim.alive(S), top = f => al.reduce((a, r) => !a || f(r) > f(a) ? r : a, null);
    const cell = (n, f, fmt) => { const r = top(f); return `<button ${r === me ? 'data-a="tab" data-v="region"' : `data-a="who" data-v="${r}"`}><small>${n}:</small> ${u.sw(r)}<b>${r === me ? 'мы' : u.esc(S.r[r].s)}</b>${fmt ? ` <em>${fmt(f(r))}</em>` : ''}</button>`; };
    return `<nav class="gz-lead-line">${cell('Первое место', r => Sim.score(S, r))}${cell('Сильная армия', r => Sim.strength(S, r), v => u.n0(v))}${cell('Больше земель', r => Sim.own(S, r).length, v => `${u.n0(v)} ${u.plural(v, 'район', 'района', 'районов')}`)}</nav>`;
  }
  function front(list, i) {
    const me = u.me, L = list[i].l.slice().reverse(); // от новых к старым
    const head = L.reduce((a, l) => !a || weight(l, me) > weight(a, me) ? l : a, null);
    const rs = head ? inv(head).slice(0, 2) : [];
    const lead = head ? `<article class="gz-main">
        <p class="gz-kick">${COLS.find(c => c[0] === cat(head))[1]} · ${date(head.d)}${head.r.includes(me) ? ' · про нас' : ''}</p>
        <h2>${u.esc(head.t)}</h2>
        <div class="gz-faces n${rs.length || 1}">${(rs.length ? rs : [me]).map(face).join('')}</div>
        ${figures(rs.length ? rs : [me])}
        ${rs.length ? `<button class="gz-map"${go(head)}>Показать на карте →</button>` : ''}
      </article>` : `<article class="gz-main"><h2>В степи тихо</h2><div class="gz-faces n1">${face(me)}</div><p class="gz-none">Новостей пока нет. Запустите время, и редакции будет о чём писать.</p></article>`;
    const per = 4;
    const cols = COLS.map(([k, t]) => {
      const all = L.filter(l => l !== head && cat(l) === k).sort((a, b) => weight(b, me) - weight(a, me) || b.d - a.d);
      const pages = Math.max(1, Math.ceil(all.length / per)), p = col0[k] = Math.max(0, Math.min(col0[k] || 0, pages - 1));
      return `<section class="gz-col"><h3>${t}</h3><div>${all.length ? all.slice(p * per, (p + 1) * per).map(note).join('') : '<p class="gz-none">Без новостей.</p>'}</div>${pages > 1 ? `<p class="gz-turn"><button data-a="nwcp" data-v="${k}" data-n="-1" aria-label="Назад" ${p ? '' : 'disabled'}>←</button><span>${p + 1} из ${pages}</span><button data-a="nwcp" data-v="${k}" data-n="1" aria-label="Дальше" ${p < pages - 1 ? '' : 'disabled'}>→</button></p>` : ''}</section>`;
    }).join('');
    const foot = `<footer class="gz-foot"><button data-a="nwp" data-v="${i - 1}" ${i ? '' : 'disabled'}>← Прошлый номер</button><span>№ ${list[i].m + 1} · ${title(list[i].m)}${i === list.length - 1 ? ' · свежий' : ''}</span><button data-a="nwp" data-v="${i + 1}" ${i < list.length - 1 ? '' : 'disabled'}>Следующий →</button></footer>`;
    return leaders() + `<div class="gz-page">${lead}<div class="gz-cols">${cols}</div></div>` + foot;
  }

  // ---------- спецвыпуск: итоги года ----------
  const CHARTS = [['Казна, млрд ₸', 'money', 'n0'], ['Доход в день', 'net', 'n1'], ['Районы', 'n', 'n0'], ['Бригады', 'units', 'n0'], ['Люди', 'pop', 'popT'], ['Наука', 'tech', 'n0']];
  const ROWS = [['Люди', 'pop', 'popT'], ['Доход в день', 'net', 'n1'], ['Казна, млрд ₸', 'money', 'n0'], ['Наука', 'tech', 'n0'], ['Развитие', 'focus', 'n0'], ['Районы', 'n', 'n0'], ['Бригады', 'units', 'n0'], ['Быт', 'happy', 'n0'], ['Экология', 'eco', 'n0']];
  // столбики по годам: первый столбик показывает, с чего начинали
  function bars(pts, fmt, sel) {
    const max = Math.max(...pts.map(p => Math.abs(p.v)), 1e-9);
    return `<div class="gz-bars">${pts.map((p, i) => `<i class="${p.y === sel ? 'on' : ''}${p.v < 0 ? ' neg' : ''}" style="--v:${Math.abs(p.v) / max * 100}%" title="${p.t}: ${p.s || fmt(p.v)}">${p.y === sel || !i && pts[1].y !== sel && pts[2]?.y !== sel ? `<b>${p.s || fmt(p.v)}</b>` : ''}<small>${p.l}</small></i>`).join('')}</div>`;
  }
  function headline(d, cur) {
    const move = d.was - d.place, y = cur ? `${d.y} год идёт` : `Итоги ${d.y} года`;
    if (d.place === 1) return [y, move > 0 ? 'Мы вышли на первое место' : 'Мы удерживаем первое место'];
    if (move > 0) return [y, `Мы поднялись на ${d.place}-е место из ${d.of}`];
    if (move < 0) return [y, `Мы опустились на ${d.place}-е место из ${d.of}`];
    return [y, `Мы держимся на ${d.place}-м месте из ${d.of}`];
  }
  function special() {
    const S = u.S, me = u.me, past = Yearly.history(), cur = Yearly.current(S, me), all = (cur ? [...past, cur] : past).slice(-8);
    if (!all.length) return '<div class="gz-page one"><article class="gz-main"><h2>Спецвыпуск ещё не готов</h2><p class="gz-none">Итоги появятся, когда пройдёт время.</p></article></div>';
    if (!all.some(d => d.y === year)) year = (past[past.length - 1] || cur).y;
    const d = all.find(d => d.y === year), isCur = d === cur, [kick, head] = headline(d, isCur);
    const names = l => l.slice(0, 3).map(r => u.esc(rname(r))).join(', ') + (l.length > 3 ? ` и ещё ${l.length - 3}` : '');
    const first = all[0], lab = y => `’${String(y).slice(2)}`;
    const series = k => [{ y: 0, l: 'было', t: `Начало ${first.y}`, v: first.a[k] || 0 }, ...all.map(x => ({ y: x.y, l: lab(x.y), t: x === cur ? `${x.y}, сейчас` : `Конец ${x.y}`, v: x.z[k] || 0 }))];
    const rank = [{ y: 0, l: 'было', t: `Начало ${first.y}`, v: first.of - first.was + 1, s: String(first.was) }, ...all.map(x => ({ y: x.y, l: lab(x.y), t: `${x.y}`, v: x.of - x.place + 1, s: String(x.place) }))];
    const table = ROWS.map(([n, k, f]) => { const a = d.a[k], z = d.z[k], v = z - a, diff = u[f](Math.abs(v)), rel = Math.max(-1, Math.min(1, v / Math.max(Math.abs(a), k === 'tech' || k === 'focus' || k === 'n' || k === 'units' ? 3 : 10))), moved = /[1-9]/.test(diff);
      return `<tr><th>${n}</th><td>${u[f](a)}</td><td><b>${u[f](z)}</b></td><td class="gz-delta"><i class="${v > 0 ? 'up' : 'down'}" style="--v:${moved ? Math.max(4, Math.abs(rel) * 50) : 0}%"></i></td><td class="${!moved ? '' : v > 0 ? 'up' : 'down'}">${moved ? `${v > 0 ? '+' : '−'}${diff}` : '='}</td></tr>`; }).join('');
    const sMax = Math.max(...d.top.map(t => t[2] || 0), 1);
    const five = d.top.map(([r, p, s]) => `<li class="${r === me ? 'on' : ''}"><i>${p}</i><span>${u.esc(rname(r))}</span>${s ? `<em style="--c:${colour(r)};--v:${s / sMax * 100}%"></em><b>${u.n0(s)}</b>` : ''}</li>`).join('');
    const events = d.ev.length ? `<ul class="gz-time">${d.ev.slice(-4).map(e => `<li><small>${date(e.d)}</small><span>${u.esc(e.t)}</span></li>`).join('')}</ul>` : '<p class="gz-none">Год прошёл спокойно.</p>';
    const race = (d.down.length ? `<p class="up">▲ Мы обошли: ${names(d.down)}</p>` : '') + (d.up.length ? `<p class="down">▼ Обошли нас: ${names(d.up)}</p>` : '');
    const chips = `<footer class="gz-foot"><span>Спецвыпуски:</span><nav>${all.map(x => `<button data-a="nwy" data-v="${x.y}" class="${x.y === year ? 'on' : ''}">${x === cur ? `${x.y} идёт` : x.y}</button>`).join('')}</nav></footer>`;
    return `<div class="gz-year">
      <div class="gz-hl"><p class="gz-kick">${kick}${d.partial ? ` · с ${date(d.since)}` : ''}</p><h2>${head}</h2>${race}</div>
      <section class="gz-graphs"><h3>Наше место по годам</h3>${bars(rank, v => v, year)}<div>${CHARTS.map(([n, k, f]) => `<figure><figcaption>${n}</figcaption>${bars(series(k), u[f], year)}</figure>`).join('')}</div></section>
      <section class="gz-tab"><h3>Год в цифрах</h3><table><thead><tr><th></th><td>было</td><td>стало</td><td></td><td>разница</td></tr></thead><tbody>${table}</tbody></table><h3>Первая пятёрка по очкам</h3><ol class="gz-five">${five}</ol></section>
      <section class="gz-events"><h3>Главные события</h3>${events}<div class="gz-faces n1">${face(me)}</div></section>
    </div>` + chips;
  }

  function panel() {
    const S = u.S; if (!open) { open = true; mark = seen; at0 = null; for (const k in col0) delete col0[k]; } seen = S.day; clip = null;
    const years = u.pgs.log === 'years', list = issues(), i = at0 === null ? list.length - 1 : Math.max(0, Math.min(list.length - 1, list.findIndex(x => x.m >= at0)));
    const mast = `<header class="gz-mast"><p><b>${years ? 'Спецвыпуск' : `№ ${list[i].m + 1}`}</b><span>${u.dt(u.dayIso(S.day), 1)}</span></p><h1>Дала<small>газета областей Казахстана</small></h1><nav>${u.pages('log', [['news', 'Номер'], ['years', 'Итоги года']])}<button class="gz-x" data-a="tab" data-v="" aria-label="Закрыть">✕</button></nav></header>`;
    return ['Газета', `<div class="gz">${mast}${years ? special() : front(list, i)}</div>`];
  }
  return {
    attach(k) { u = k; }, panel, BIG,
    closed() { open = false; },
    reset() { at0 = year = clip = null; seen = mark = -1; open = false; u && (u.pgs.log = 'news'); },
    // точка на кнопке раздела: случилось крупное, пока газета была закрыта
    fresh(S, me) { if (seen < 0) seen = S.day; return S.log.some(l => l.d > seen && BIG.test(l.t)); },
    // вырезка в углу карты после «показать на карте»: по ней возвращаются в тот же номер
    clip() { if (clip && performance.now() > clip.e) clip = null; return clip; },
    A: {
      nwcp(d) { col0[d.v] = (col0[d.v] || 0) + +d.n; u.paint(1); },
      nwp(d) { const l = issues(), i = +d.v; at0 = i >= l.length - 1 ? null : l[i].m; for (const k in col0) delete col0[k]; u.paint(1); },
      nwy(d) { year = +d.v; u.paint(1); },
      nwgo(d) { const own = Sim.own(u.S, d.v); if (!own.length) return; const l = u.S.log[+d.m]; clip = { t: l ? l.t : '', e: performance.now() + 30000 }; u.hide(); u.paint(1); View.reveal(own); },
      nwback() { clip = null; u.pgs.log = 'news'; u.tab = 'log'; open = true; u.paint(1); },
      nwclose() { clip = null; u.paint(1); },
      nwopen() { clip = null; at0 = null; u.pgs.log = 'news'; u.tab = 'log'; u.paint(1); },
      yearopen() { const h = Yearly.history(); year = h.length ? h[h.length - 1].y : null; u.pgs.log = 'years'; Yearly.close(); u.tab = 'log'; u.paint(1); }
    }
  };
})();
