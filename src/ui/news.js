// Раздел «Лента»: первая полоса (главная новость, отбор по темам, кто впереди) и подробные итоги годов.
// Берёт только то, что уже есть у игрока: записи S.log и итоги из year.js, поэтому по сети ничего нового не ходит.
const News = (() => {
  let u = null, filt = 'all', page = 0, year = null, seen = -1, mark = -1, open = false;
  const BIG = /^(Война|Восстание)!|присоединена|Победа|проект «Будущее»|новую область|независимост|капитулировала/;
  const CATS = [['all', 'Всё'], ['ours', 'Про нас'], ['war', 'Война'], ['dip', 'Дипломатия'], ['home', 'Хозяйство'], ['world', 'Страна']];
  const ICON = { war: 'army', dip: 'dip', home: 'build', world: 'log' };
  function cat(l) {
    if (l.k === 'w' || /Война|войну|Восстание|восставш|присоединена|капитулировала|вассал|^Взят |^Потерян |ригад|Наступлени|Цель взята|Делёж|поделен|перешёл без боя/.test(l.t)) return 'war';
    if (['d', 'p', 'g', 'v', 's'].includes(l.k)) return 'dip';
    return l.k === 'h' ? 'world' : 'home';
  }
  const weight = (l, me) => (BIG.test(l.t) ? 4 : l.k === 'h' ? 2 : l.k === 'w' ? 2 : 0) + (l.r.includes(me) ? 1 : 0);
  const date = d => u.dt(u.dayIso(d));
  const other = (l, me) => l.r.find(r => r !== me && u.S.r[r]) || (u.S.r[l.r[0]] ? l.r[0] : null);
  const col = (l, me) => { const r = other(l, me); return r ? DATA.regions[r].col : 'var(--gold)'; };
  const at = (l, me) => { const r = other(l, me); return r && Sim.own(u.S, r).length ? ` data-a="nwgo" data-v="${r}" title="Показать на карте"` : ' disabled'; };

  function item(l) {
    const me = u.me, c = cat(l);
    return `<button class="nwi ${l.k === 'w' ? 'w' : ''}${l.r.includes(me) ? ' mine' : ''}" style="--c:${col(l, me)}"${at(l, me)}><i>${u.ic(ICON[c])}</i><span>${u.esc(l.t)}</span><small>${mark >= 0 && l.d > mark ? '<b>новое</b> ' : ''}${date(l.d)}</small></button>`;
  }
  function hero(L) {
    const S = u.S, me = u.me, last = L.filter(l => l.d > S.day - 120);
    return last.reduce((a, l) => !a || weight(l, me) > weight(a, me) ? l : a, null); // L идёт от новых к старым
  }
  function leaders() {
    const S = u.S, me = u.me, al = Sim.alive(S), top = f => al.reduce((a, r) => !a || f(r) > f(a) ? r : a, null);
    const cell = (n, f, fmt) => { const r = top(f); return `<button ${r === me ? 'data-a="tab" data-v="region"' : `data-a="who" data-v="${r}"`}><small>${n}</small><b>${u.sw(r)}<span>${r === me ? 'Мы' : u.esc(S.r[r].s)}</span></b><em>${fmt(f(r))}</em></button>`; };
    return `<div class="nwl">${cell('Первое место', r => Sim.score(S, r), () => 'по очкам')}${cell('Сильная армия', r => Sim.strength(S, r), v => `сила ${u.n0(v)}`)}${cell('Больше земель', r => Sim.own(S, r).length, v => `${u.n0(v)} ${u.plural(v, 'район', 'района', 'районов')}`)}</div>`;
  }
  function news() {
    const S = u.S, me = u.me, L = S.log.slice().reverse(), h = filt === 'all' ? hero(L) : null;
    const list = L.filter(l => l !== h && (filt === 'all' || (filt === 'ours' ? l.r.includes(me) : cat(l) === filt)));
    const n = u.phone() ? 14 : 5, pages = Math.max(1, Math.ceil(list.length / n)); page = Math.max(0, Math.min(page, pages - 1));
    const top = h ? `<button class="nwh ${cat(h)}" style="--c:${col(h, me)}"${at(h, me)}><i>${u.ic(ICON[cat(h)])}</i><small>Главное · ${date(h.d)}${h.r.includes(me) ? ' · про нас' : ''}</small><b>${u.esc(h.t)}</b></button>` : '';
    const chips = `<nav class="nwc">${CATS.map(([k, t]) => `<button data-a="nwf" data-v="${k}" class="${filt === k ? 'on' : ''}">${t}</button>`).join('')}</nav>`;
    return leaders() + top + u.bx('nws', '', chips + (list.length ? `<div class="nwr">${list.slice(page * n, page * n + n).map(item).join('')}</div>` : u.empty('log', filt === 'all' && !h ? 'Пока тихо. Запусти время.' : 'Здесь пока пусто.')) + u.pager('nwp', page, pages));
  }

  const ROWS = [['Люди', 'pop', 'popT'], ['Доход в день', 'net', 'n1'], ['Казна, млрд ₸', 'money', 'n0'], ['Наука', 'tech', 'n0'], ['Развитие', 'focus', 'n0'], ['Районы', 'n', 'n0'], ['Бригады', 'units', 'n0'], ['Быт', 'happy', 'n0'], ['Экология', 'eco', 'n0']];
  function chart(list) { // место по годам: выше значит лучше
    if (list.length < 2) return '';
    const l = list.slice(-12), max = Math.max(...l.map(d => d.of), 2);
    return `<div class="nwg" aria-label="Наше место по годам">${l.map(d => `<i class="${d.y === year ? 'on' : ''}" style="--v:${(max - d.place + 1) / max * 100}%" title="${d.y} год: место ${d.place}"><b>${d.place}</b></i>`).join('')}</div>`;
  }
  function years() {
    const S = u.S, me = u.me, past = Yearly.history(), cur = Yearly.current(S, me), all = cur ? [...past, cur] : past;
    if (!all.length) return u.bx('nwy', '', u.empty('log', 'Итоги появятся, когда пройдёт время.'));
    if (!all.some(d => d.y === year)) year = (past[past.length - 1] || cur).y;
    const d = all.find(d => d.y === year), names = l => l.slice(0, 3).map(r => u.esc(S.r[r] ? S.r[r].s : r)).join(', ') + (l.length > 3 ? ` и ещё ${l.length - 3}` : '');
    const chips = `<nav class="nwc">${all.slice(-8).map(x => `<button data-a="nwy" data-v="${x.y}" class="${x.y === year ? 'on' : ''}">${x === cur ? `${x.y} идёт` : x.y}</button>`).join('')}</nav>`;
    const move = d.was - d.place, head = `<div class="nwp"><div><small>${d === cur ? 'Наше место сейчас' : `Место в конце ${d.y} года`}</small><b>${d.place}<em>из ${d.of}</em></b><span class="${move > 0 ? 'good' : move < 0 ? 'bad' : 'mut'}">${move > 0 ? `вверх на ${move}` : move < 0 ? `вниз на ${-move}` : 'без перемен'}</span></div>${chart(all)}</div>`;
    const rows = ROWS.map(([n, k, f]) => { const a = d.a[k], z = d.z[k], v = z - a, diff = u[f](Math.abs(v)); return `<div class="kv"><span class="mut">${n}</span><b>${u[f](z)}</b><em class="${v > 0 ? 'good' : 'bad'}">${/[1-9]/.test(diff) ? `${v > 0 ? '+' : '−'}${diff}` : ''}</em></div>`; }).join('');
    const race = `${d.down.length ? `<p class="good">Мы обошли: ${names(d.down)}</p>` : ''}${d.up.length ? `<p class="bad">Обошли нас: ${names(d.up)}</p>` : ''}`;
    const five = d.top.map(([r, p]) => `<li class="${r === me ? 'on' : ''}"><i>${p}</i>${u.sw(r)}<span>${u.esc(S.r[r] ? S.r[r].s : r)}</span></li>`).join('');
    const events = d.ev.length ? `<ul>${d.ev.slice(-4).map(e => `<li><small>${date(e.d)}</small><span>${u.esc(e.t)}</span></li>`).join('')}</ul>` : '<p class="note">Год прошёл спокойно.</p>';
    return chips + `<div class="nwb"><div>${head}${u.bx('nwn', d === cur ? `С начала ${d.y} года` : `Что изменилось за ${d.y} год`, rows + race)}</div><div>${u.bx('nwe', 'Главные события', events)}${u.bx('nwf', 'Первая пятёрка', `<ol>${five}</ol>`)}</div></div>`;
  }

  function panel() {
    const S = u.S; if (!open) { open = true; mark = seen; page = 0; } seen = S.day;
    const R = S.r[u.me], al = Sim.alive(S), place = R.alive ? al.slice().sort((a, b) => Sim.score(S, b) - Sim.score(S, a)).indexOf(u.me) + 1 : 0;
    return ['Лента', u.pages('log', [['news', 'Новости'], ['years', 'Итоги года']]) + (u.pgs.log === 'years' ? years() : news()), [['Год', u.dayIso(S.day).slice(0, 4)], ...(place ? [['Наше место', `${place} из ${al.length}`]] : [])]];
  }
  return {
    attach(k) { u = k; }, panel,
    closed() { open = false; },
    reset() { filt = 'all'; page = 0; year = null; seen = mark = -1; open = false; },
    // точка на кнопке раздела: случилось крупное, пока лента была закрыта
    fresh(S, me) { if (seen < 0) seen = S.day; return S.log.some(l => l.d > seen && BIG.test(l.t)); },
    A: {
      nwf(d) { filt = d.v; page = 0; u.paint(1); },
      nwp(d) { page += +d.v; u.paint(1); },
      nwy(d) { year = +d.v; u.paint(1); },
      nwgo(d) { const l = Sim.own(u.S, d.v); if (!l.length) return; if (u.phone()) u.hide(); u.paint(1); View.reveal(l); },
      yearopen() { const h = Yearly.history(); year = h.length ? h[h.length - 1].y : null; u.pgs.log = 'years'; Yearly.close(); u.tab = 'log'; u.paint(1); }
    }
  };
})();
