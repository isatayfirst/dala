// Окно конца партии: победители и живые игроки с фото, все области с тем, что они изучили и построили, карта и графики по годам.
// Всё на одном экране без прокрутки и вкладок. Историю для графиков копит sim.js (S.ser), поэтому по сети она общая.
const Ending = (() => {
  let u = null;
  const GOLD = '#e6b14a', BR = { e: 'money', b: 'build', n: 'sci', a: 'inf', d: 'dip', s: 'users', own: 'region' };
  const CHARTS = [['Очки', 0], ['Население', 1], ['Доход в день', 2], ['Сила армии', 3]];
  const esc = s => u.esc(s), col = r => DATA.regions[r].col, at = (S, day) => Sim.iso({ y0: S.y0, day });
  const steps = (R, br) => R.foc.done.filter(f => (br === 'own' ? /^[uv]\d/ : new RegExp(`^${br}\\d`)).test(f)).length;
  const full = (S, r) => DATA.focusBranches.filter(([b]) => Sim.won(S.r[r], b)).map(([b]) => b);
  const humans = S => Object.keys(S.r).filter(r => S.hum.includes(r));
  const order = S => Object.keys(S.r).sort((a, b) => S.r[b].alive - S.r[a].alive || Sim.score(S, b) - Sim.score(S, a));
  const ruler = (S, r) => S.r[r].akim || (DATA.akimRows(r, Sim.iso(S))[0] || [])[1] || '';
  // фото есть только у живых игроков: своё из профиля, чужое из корочки комнаты. Остальным первая буква
  function face(S, r) {
    const p = r === u.me ? (Net.online ? Profiles.mine() : Profiles.list().find(p => p.id === S.pf) || Profiles.current()) : Net.card(r);
    if (p && p.photo) return `<img src="${esc(p.photo)}" alt="">`;
    if (p && p.sign) return FIcons.svg(p.sign);
    return `<b>${esc([...(ruler(S, r) || S.r[r].s).trim()][0]).toUpperCase()}</b>`;
  }

  function winner(S, r) {
    const rw = full(S, r), lv = Object.values(S.r[r].tech).reduce((a, b) => a + b, 0);
    return `<figure class="ewn${S.win.m.includes(r) ? ' ew' : ''}" style="--c:${col(r)}"><div class="efc" data-r="${r}">${face(S, r)}</div><figcaption><b>${esc(ruler(S, r))}</b><span>${esc(S.r[r].s)}${r === u.me ? ', это мы' : ''}</span>
      <small>Районы ${Sim.own(S, r).length}, наука ${lv}/25</small><small class="rw">${rw.length ? rw.map(b => esc(DATA.rewards[b].n)).join(', ') : 'Веток до конца нет'}</small></figcaption></figure>`;
  }

  const PARTS = [['Люди', R => R.f.pop / 12], ['Доход', R => R.f.net * 60], ['Наука', R => Object.values(R.tech).reduce((a, b) => a + b, 0) * 12], ['Быт и природа', R => R.happy * 2 + R.eco], ['Рынок', (R, S) => Sim.progress(S, R.id).econ * 800]];
  function rows(S) {
    const all = order(S), max = Math.max(1, ...all.map(r => Sim.score(S, r))), mine = u.me;
    // областей после восстаний может стать очень много: лишние без игроков не показываем, чтобы всё влезло
    const keep = all.length <= 20 ? all : all.filter((r, i) => i < 18 || r === mine || S.win.m.includes(r) || S.hum.includes(r));
    const row = r => {
      const R = S.r[r], sc = Sim.score(S, r), who = S.hum.includes(r), win = S.win.m.includes(r);
      const parts = R.alive ? PARTS.map(([n, f], i) => { const v = Math.max(0, f(R, S)); return `<i class="pp${i}" style="width:${v / max * 100}%" title="${n}: ${u.n0(v)}"></i>`; }).join('') : '';
      const sci = Object.entries(DATA.tech).map(([k, t]) => `<i style="--v:${R.tech[k] * 20}%" title="${t.n}: ${R.tech[k]} из 5"></i>`).join('');
      const dev = DATA.focusBranches.map(([b, n]) => { const k = steps(R, b), done = Sim.won(R, b), of = b === 'own' ? 8 : 7; return `<i class="${done ? 'done' : k ? '' : 'no'}" style="--v:${Math.min(1, k / of) * 100}%" title="${n}: ${k} из ${of}${done ? `. Награда: ${DATA.rewards[b].n}, ${DATA.rewards[b].d}` : ''}">${u.ic(BR[b])}</i>`; }).join('');
      return `<div class="er${r === mine ? ' me' : ''}${win ? ' ew' : ''}${R.alive ? '' : ' dead'}" data-r="${r}" style="--c:${col(r)}"><i class="epl">${R.alive ? all.indexOf(r) + 1 : '–'}</i>
        <span class="enm"><b>${esc(R.s)}${win ? u.ic('win') : ''}</b><small>${who ? '<em>игрок</em> ' : ''}${R.alive ? esc(ruler(S, r)) : `пала в ${at(S, R.diedAt ?? S.day).slice(0, 4)} году`}</small></span>
        <span class="esc"><b>${R.alive ? u.n0(sc) : ''}</b><span>${parts}</span></span><span class="esci">${sci}</span><span class="edev">${dev}</span><span class="enum">${R.alive ? R.f.n || 0 : 0}</span><span class="enum">${R.kills}</span></div>`;
    };
    const rest = all.length - keep.length;
    return `<div class="eh"><i></i><span>Область и аким</span><span>Очки: из чего сложились</span><span title="${Object.values(DATA.tech).map(t => t.n).join(', ')}">Наука, 5 веток</span><span class="edev">${DATA.focusBranches.map(([b, n]) => `<i title="${n}">${u.ic(BR[b])}</i>`).join('')}</span><span title="Районов сейчас">Районы</span><span title="Сколько раз взяли чужой район">Взято</span></div>
      <div class="ers">${keep.map(row).join('')}</div>${rest ? `<p class="more">И ещё ${rest} ${u.plural(rest, 'область', 'области', 'областей')} внизу таблицы очков.</p>` : ''}`;
  }

  function map(S) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    const list = Object.keys(S.r).filter(r => S.r[r].alive && Sim.own(S, r).length).map(r => {
      const d = View.rings(r).map(l => 'M' + l.map(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); return `${Math.round(x)} ${Math.round(y)}`; }).join('L') + 'Z').join('');
      const win = S.win.m.includes(r);
      return [win, `<path data-r="${r}" class="${win ? 'win' : ''}" style="--c:${col(r)}" d="${d}" fill-rule="evenodd"><title>${esc(S.r[r].n)}</title></path>`];
    }).sort((a, b) => a[0] - b[0]);
    return `<svg class="emap" viewBox="${x0 - 12} ${y0 - 12} ${x1 - x0 + 24} ${y1 - y0 + 24}" role="img" aria-label="Карта на конец партии: победители своим цветом">${list.map(x => x[1]).join('')}</svg>`;
  }

  function charts(S) {
    const H = S.ser, hot = new Set([...S.win.m, ...humans(S), u.me]);
    if (!H || H.t.length < 2) return `<p class="note">Графики появятся в партиях длиннее трёх месяцев.</p>`;
    const t0 = H.t[0], t1 = H.t[H.t.length - 1], X = d => (d - t0) / (t1 - t0) * 300, year = d => at(S, d).slice(0, 4);
    const ids = Object.keys(H.v).sort((a, b) => hot.has(a) - hot.has(b));
    return CHARTS.map(([name, k]) => {
      let max = 1; for (const r of ids) for (const v of H.v[r]) if (v) max = Math.max(max, v[k]);
      const lines = ids.map(r => {
        let d = '', pen = 'M'; H.v[r].forEach((v, i) => { if (!v) { pen = 'M'; return; } d += `${pen}${X(H.t[i]).toFixed(1)} ${(96 - Math.max(0, v[k]) / max * 92).toFixed(1)}`; pen = 'L'; });
        return `<path data-r="${r}" class="${hot.has(r) ? 'hot' : ''}${r === u.me ? ' me' : ''}" style="--c:${col(r)}" d="${d}"><title>${esc(S.r[r].s)}</title></path>`;
      }).join('');
      return `<div class="ech"><p><b>${name}</b><small>до ${u.n0(max)}</small></p><svg viewBox="0 0 300 100" preserveAspectRatio="none">${[4, 50, 96].map(y => `<line x1="0" x2="300" y1="${y}" y2="${y}"/>`).join('')}${lines}</svg><p class="ex"><small>${year(t0)}</small><small>${year(t1)}</small></p></div>`;
    }).join('');
  }

  function html(S) {
    const W = S.win, won = W.m.includes(u.me), al = order(S).filter(r => S.r[r].alive), place = al.indexOf(u.me) + 1;
    const yrs = W.d / 365, keyCol = W.m.filter(r => hum(S, r))[0] || W.id;
    const legend = [...new Set([...W.m, ...humans(S), u.me])].map(r => `<span data-r="${r}" style="--c:${col(r)}"><i></i>${r === u.me ? 'мы' : esc(S.r[r].s)}</span>`).join('') + '<span class="etip">остальные бледные: наведи на область в таблице</span>';
    return `<div class="mo end" style="--me:${col(won ? u.me : keyCol)}">
      <header><div class="et"><p>${u.dt(at(S, W.d), 1)}</p><h2>${won ? 'Победа!' : 'Победили другие'}</h2><p><b>${Goals.LAST[W.w]}</b>. Партия шла ${u.n1(yrs)} ${u.plural(Math.floor(yrs), 'год', 'года', 'лет')}.</p></div>
        <div class="ews">${[...new Set([...W.m, ...humans(S)])].slice(0, 4).map(r => winner(S, r)).join('')}</div>
        <div class="eme">${place ? `<p>Наше место по очкам</p><b>${place}<em>из ${al.length}</em></b>` : '<p>Нашей области больше нет</p>'}<small>Победу даёт выполненный путь, а место считается по очкам.</small></div>
        <div class="eb"><button class="b p" data-a="closem">Играть дальше</button><button class="b" data-a="tostart">Новая игра</button></div></header>
      <div class="bd"><section class="etb">${rows(S)}<p class="ekey">${PARTS.map(([n], i) => `<span><i class="pp${i}"></i>${n}</span>`).join('')}<span class="gold"><i></i>ветка пройдена до конца, есть награда</span></p></section>
        <section class="eside">${map(S)}<div class="eleg">${legend}</div><div class="echs">${charts(S)}</div></section></div></div>`;
  }
  const hum = (S, r) => S.hum.includes(r);

  // корочка соперника с фото приходит по сети позже окна: дорисовываем лица на месте
  function faces(S, root) { for (const e of root.querySelectorAll('.efc')) { const h = face(S, e.dataset.r); if (e.innerHTML !== h && h.startsWith('<img')) e.innerHTML = h; } }
  // наведи на область в таблице или на карте — её линии и граница выделяются
  let lit = null;
  document.addEventListener('pointerover', e => {
    const box = document.querySelector('#modal .mo.end'); if (!box) return; const el = e.target.closest && e.target.closest('.mo.end [data-r]'), r = el ? el.dataset.r : null; if (r === lit) return; lit = r;
    for (const x of box.querySelectorAll('[data-r]')) x.classList.toggle('lit', !!r && x.dataset.r === r);
    box.classList.toggle('picking', !!r);
  });
  return { attach(x) { u = x; }, html, faces };
})();
