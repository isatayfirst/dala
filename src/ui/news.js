// Газета «Дала» (раздел открывается клавишей L): свежий и старые номера по месяцам и спецвыпуски с итогами года.
// Берёт только то, что уже есть у игрока: записи S.log и итоги из year.js, поэтому по сети ничего нового не ходит.
const News = (() => {
  let u = null, at0 = null, year = null, seen = -1, mark = -1, open = false, clip = null;
  let allNew = false; // весь номер новый: пометки «новое» ни к чему
  let sheet = 0; // полоса открытого номера
  const BIG = /^(Война|Восстание)!|присоединена|Победа|проект «Будущее»|новую область|независимост|капитулировала/;
  const WAR = /Война|войну|Восстание|восставш|присоединена|капитулировала|вассал|^Взят |^Потерян |ригад|Наступлени|Цель взята|Делёж|поделен|перешёл без боя/;
  const COLS = [['war', 'Война'], ['home', 'Экономика'], ['dip', 'Соседи'], ['world', 'Происшествия']];
  const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  function cat(l) {
    if (l.k === 'w' || WAR.test(l.t)) return 'war';
    if (['d', 'p', 'g', 'v', 's'].includes(l.k)) return 'dip';
    return ['h', 'n', 'x'].includes(l.k) ? 'world' : 'home';
  }
  const weight = (l, me) => (BIG.test(l.t) ? 4 : /^Союз «|вышла из союза/.test(l.t) ? 2 : ['h', 'x', 'w'].includes(l.k) ? 2 : 0) + (l.r.includes(me) ? 1.5 : 0);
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
    for (const l of u.S.log) { if (/в разделе «|можно выбрать путь/.test(l.t) && !/^Прогноз рынка/.test(l.t)) continue; /* подсказки игроку в газету не идут */ const m = month(l.d); if (!map.has(m)) map.set(m, []); map.get(m).push(l); }
    const list = [...map].sort((a, b) => a[0] - b[0]).map(([m, l]) => ({ m, l }));
    const now = month(u.S.day);
    if (!list.length || list[list.length - 1].m < now) list.push({ m: now, l: [] });
    // свежий номер в начале месяца почти пуст: добираем в него конец прошлого
    const last = list[list.length - 1], prev = list[list.length - 2];
    if (prev && last.l.length < 10) last.l = [...prev.l.slice(-(10 - last.l.length)), ...last.l];
    return list;
  }

  const akim = r => { const S = u.S, rows = DATA.akimRows(r, Sim.iso(S), S.r[r].akim); return (rows[0] && rows[0][1]) || S.r[r].akim || ''; };

  // ---------- заметки: из строки журнала делаем заголовок, подводку и место ----------
  const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
  const RID = () => { const m = {}; for (const r in u.S.r) if (DATA.regions[r]) { m[u.S.r[r].s] = r; m[u.S.r[r].n] = r; } return m; };
  function tell(l, names) {
    const s = { l, c: cat(l), rs: inv(l), h: l.t, x: '', at: null, brief: false }; let m;
    if ((m = l.t.match(/^([^:.!]+): (.+)$/)) && names[m[1]]) { s.at = names[m[1]]; s.h = cap(m[2]); }
    if (m = l.t.match(/^Война! (.+?)(?: облысы)? напала\. Обороняется: (.+)$/)) { s.h = `${m[1]} напала на область ${m[2]}`; const [a, b] = l.r; if (u.S.r[a] && u.S.r[b] && akim(a) && akim(b)) s.x = `Наступает аким ${akim(a)}, оборону держит аким ${akim(b)}.`; }
    else if (m = l.t.match(/^Война! (.+?): (.+)$/)) { s.h = m[1]; s.x = cap(m[2]); }
    else if (m = l.t.match(/^Восстание! (.+?): (.+)$/)) { s.h = `Восстание: ${m[1]}`; s.x = cap(m[2]); }
    else if (m = l.t.match(/^(.+?)(?: облысы)? вступает в войну на стороне: (.+?)\. Противник: (.+)$/)) { s.h = `${m[1]} вступает в войну`; s.x = `На стороне области ${m[2]} против области ${m[3]}.`; }
    else if (m = l.t.match(/^(.+?)(?: облысы)? вступает в войну на нашей стороне/)) { s.h = `${m[1]} воюет за нас`; s.x = 'Область вступила в войну на нашей стороне.'; }
    else if (m = l.t.match(/^(.+?) облысы присоединена\. Новый хозяин: (.+)$/)) { s.h = `${m[1]} присоединена`; s.x = `Теперь здесь хозяин ${m[2]}.`; }
    else if (m = l.t.match(/^Союз («.+?»): (.+)$/)) { s.h = `Союз ${m[1]}`; s.x = `В нём ${m[2]}.`; }
    else if (m = l.t.match(/^Прогноз рынка: («.+?») через (\d+)/)) { s.h = `Рынок ждёт: ${m[1]}`; s.x = `Начнётся через ${m[2]} дней, цены уже готовятся.`; }
    else if (m = l.t.match(/^Рынок: («.+?») закончилось/)) { s.h = `${m[1]}: всё позади`; s.x = 'Цены возвращаются к обычным.'; }
    else if (m = l.t.match(/^(\d{4}) год: игра началась/)) { s.h = `Начался ${m[1]} год`; s.x = 'Области Казахстана вступили в борьбу за степь. О главном «Дала» расскажет каждый месяц.'; }
    else if (m = l.t.match(/^(.+?)\. (?:Пострадала область|Где|Началось отсюда): (.+)$/)) { const E = (DATA.random || []).find(e => e.t === m[1]); s.h = m[1]; s.x = E ? E.x : ''; s.at = names[m[2]] || null; }
    else if (!s.at && (m = l.t.match(/^(.{6,90}?)[.!] (.+)$/))) { s.h = m[1]; s.x = m[2]; }
    else { const E = DATA.events.find(e => e.t === l.t); if (E && E.x) s.x = E.x; }
    if (m = s.h.match(/^Построено: (.+), ([^,]+)$/)) { s.h = `Стройка сдана: ${m[1]}`; s.x = `Место: ${m[2]}.`; }
    s.h = s.h.replace(/\. Награда: .*$/, '');
    if (m = s.h.match(/^Готово («.+»)$/)) { s.h = `${m[1]} готово`; s.x = s.x || 'Программа развития завершена.'; }
    else if (m = s.h.match(/^Изучено («.+»)$/)) { s.h = `Изучено ${m[1]}`; }
    if (s.at && !s.rs.includes(s.at) && u.S.r[s.at]) s.rs = [s.at, ...s.rs];
    if (s.at) s.rs = [s.at, ...s.rs.filter(r => r !== s.at)];
    s.brief = weight(l, u.me) < 1 && !['h', 'x', 'w'].includes(l.k) && !!(s.at || ['d', 'p', 'g'].includes(l.k));
    return s;
  }

  // ---------- карты: контуры областей лежат в номере один раз, рисунки ссылаются на них ----------
  let shapes = { sig: '', svg: '', box: {}, all: [] }, water = null;
  const thin = (r, tol) => { const o = [r[0]]; for (const q of r) { const p = o[o.length - 1]; if (Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) > tol) o.push(q); } return o; };
  const line = r => 'M' + r.map(q => `${Math.round(q[0])} ${Math.round(q[1])}`).join('L');
  function atlas() {
    const S = u.S; let sig = ''; for (const d in S.d) sig += S.d[d].o; if (shapes.sig === sig) return shapes.svg;
    if (water === null) { water = { r: '', w: '' }; for (const w of View.water()) for (const q of w.r) { const t = thin(q, 5); if (t.length > 1) water[w.k === 'river' ? 'r' : 'w'] += line(t) + (w.k === 'river' ? '' : 'Z'); } }
    const all = [...new Set(Object.values(S.d).map(d => d.o))], box = {};
    const paths = all.map(o => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const p = View.rings(o).map(r => { for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } const t = thin(r, 4); return t.length > 2 ? line(t) + 'Z' : ''; }).join(''); box[o] = [x0, y0, x1, y1]; return `<path id="gzr-${o}" d="${p}"/>`; }).join('');
    const svg = `<svg class="gz-defs" width="0" height="0" aria-hidden="true"><defs>
      <pattern id="gz-dots" width="13" height="13" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="6.5" cy="6.5" r="2.7" fill="#17242a" opacity=".28"/></pattern>
      <pattern id="gz-wave" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M0 6h12" stroke="#0d6480" stroke-width="3.200"/></pattern>
      ${paths}<g id="gz-kz">${all.map(o => `<use href="#gzr-${o}"/>`).join('')}</g><path id="gz-water" d="${water.w}"/><path id="gz-river" d="${water.r}"/></defs></svg>`;
    shapes = { sig, svg, box, all }; return svg;
  }
  const spotOf = r => { const c = u.S.r[r] && u.S.r[r].cap; return c && Sim.D0[c] ? View.cityOf(c) : null; };
  // маленькая карта страны: где это случилось
  const locator = rs => `<svg class="gz-loc" viewBox="-10 60 3000 1720" aria-hidden="true"><use href="#gz-kz" class="land"/>${rs.filter(r => shapes.box[r]).map(r => `<use href="#gzr-${r}" fill="${colour(r)}" class="hot"/>`).join('')}</svg>`;
  // большая карта к главной новости; war — стрела от нападающего к обороняющемуся
  function plate(rs, war, whole, A = 2) { // A — ширина рамки к высоте
    const live = rs.filter(r => shapes.box[r]), B = (live.length && !whole ? live : shapes.all).map(r => shapes.box[r]);
    let x0 = Math.min(...B.map(b => b[0])), y0 = Math.min(...B.map(b => b[1])), x1 = Math.max(...B.map(b => b[2])), y1 = Math.max(...B.map(b => b[3]));
    const pad = whole ? 30 : 110; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad; let w = Math.max(x1 - x0, (y1 - y0) * A, 1400), h = Math.max(w / A, y1 - y0); const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, f = w / (whole ? 21 : 24);
    const busy = [], side = {}, name = (r, big) => { const p = spotOf(r); if (!p) return ''; const edge = p[0] > cx + w * .3 ? 'end' : p[0] < cx - w * .3 ? 'start' : 'middle', dx = edge === 'end' ? f * .5 : edge === 'start' ? -f * .5 : 0; const hits = b => busy.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]), out = b => b[0] < cx - w / 2 || b[2] > cx + w / 2 || b[1] < cy - h / 2 || b[3] > cy + h / 2, fs = f * (big ? live.length > 2 ? .92 : 1.15 : .62), tw = rname(r).length * fs * .62, tx = p[0] + dx - (edge === 'end' ? tw : edge === 'start' ? 0 : tw / 2), at = () => [tx, p[1] + (side[r] ? 0 : -f * .5 - fs), tx + tw, p[1] + (side[r] ? f * .5 + fs : f * .2)]; let box = at(); /* названия не ложатся друг на друга */ if (big && !side[r] && (hits(box) || box[1] < cy - h / 2)) { side[r] = 1; box = at(); } if (!big && (hits(box) || out(box))) return ''; busy.push(box); return `<circle cx="${p[0]}" cy="${p[1]}" r="${f * (big ? .26 : .15)}" class="dot"/><text x="${p[0] + dx}" y="${p[1] + (side[r] ? f * .45 + fs * .8 : -f * (big ? .55 : .4))}" font-size="${fs.toFixed(1)}" text-anchor="${edge}" class="${big ? 'big' : ''}">${u.esc(rname(r))}</text>`; };
    let arrow = ''; const a = spotOf(live[0]), b = spotOf(live[1]);
    if (war && a && b) { const D = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / D, uy = (b[1] - a[1]) / D, s0 = side[live[uy > 0 ? 1 : 0]] = 1, /* название не ложится на стрелу */ s = [a[0] + ux * f * .9, a[1] + uy * f * .9], e = [b[0] - ux * f * .9, b[1] - uy * f * .9], q = [(s[0] + e[0]) / 2 - uy * D * .16, (s[1] + e[1]) / 2 + ux * D * .16], t = Math.atan2(e[1] - q[1], e[0] - q[0]), hd = f * 1.05, k = [e[0] - Math.cos(t) * hd * .7, e[1] - Math.sin(t) * hd * .7], P = v => v.map(n => Math.round(n)).join(' '), wing = z => P([e[0] - Math.cos(t + z) * hd, e[1] - Math.sin(t + z) * hd]);
      const d = `<path d="M${P(s)}Q${P(q)} ${P(k)}" fill="none" stroke-width="${f * .36}"/><path d="M${P(e)}L${wing(.5)}L${wing(-.5)}Z"/>`; arrow = `<g class="arr halo" stroke-width="${f * .7}">${d.replace(/stroke-width="[^"]+"/, `stroke-width="${f * .75}"`)}</g><g class="arr">${d}</g>`; }
    const rest = shapes.all.filter(r => !live.includes(r) && DATA.regions[r]), main = live.slice(0, whole ? 1 : 6).map(r => name(r, 1)).join(''); // главные названия занимают место первыми
    return `<svg class="gz-plate" viewBox="${[cx - w / 2, cy - h / 2, w, h].map(Math.round).join(' ')}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Карта: ${live.map(r => u.esc(rname(r))).join(', ')}">
      <use href="#gz-kz" class="land"/>${whole ? rest.map(r => `<use href="#gzr-${r}" fill="${colour(r)}" class="part"/>`).join('') : '<use href="#gz-kz" fill="url(#gz-dots)"/>'}${live.map(r => `<use href="#gzr-${r}" fill="${colour(r)}" class="hot"/>`).join('')}${whole ? '' : '<use href="#gz-river" class="river"/>'}<use href="#gz-water" class="water"/>${whole ? '' : arrow + rest.map(r => name(r)).join('')}${main}</svg>`;
  }

  function leaders() {
    const S = u.S, me = u.me, al = Sim.alive(S), top = f => al.reduce((a, r) => !a || f(r) > f(a) ? r : a, null);
    const cell = (n, f, fmt) => { const r = top(f); return `<button ${r === me ? 'data-a="tab" data-v="region"' : `data-a="who" data-v="${r}"`}><span>${n}</span> <b>${r === me ? 'мы' : u.esc(S.r[r].s)}</b>${fmt ? ` <em>${fmt(f(r))}</em>` : ''}</button>`; };
    return `<nav class="gz-strip">${cell('Первое место', r => Sim.score(S, r))}${cell('Сильнейшая армия', r => Sim.strength(S, r), v => u.n0(v))}${cell('Больше всех земель', r => Sim.own(S, r).length, v => `${u.n0(v)} ${u.plural(v, 'район', 'района', 'районов')}`)}</nav>`;
  }

  const neg = t => String(t).replace(/^-/, '−');
  // ---------- инфографика номера: сегодняшние цифры ----------
  const ranks = () => { const S = u.S; return Sim.alive(S).slice().sort((a, b) => Sim.score(S, b) - Sim.score(S, a)); };
  const bars = rows => `<ol class="gz-rank">${rows.map(([p, r, v, max]) => `<li class="${r === u.me ? 'on' : ''}"><i>${p}</i><span>${u.esc(rname(r))}</span><em style="--v:${Math.max(2, v / max * 100)}%"></em><b>${u.n0(v)}</b></li>`).join('')}</ol>`;
  function power(n) {
    const S = u.S, o = ranks(), at = o.indexOf(u.me), l = o.slice(0, n); if (at >= n) l[n - 1] = u.me;
    const max = Math.max(1, ...l.map(r => Sim.score(S, r)));
    return `<section class="gz-box"><h3>Расстановка сил</h3><p class="gz-sub">Очки областей сегодня</p>${bars(l.map(r => [o.indexOf(r) + 1, r, Sim.score(S, r), max]))}</section>`;
  }
  const pts = (v, lo, hi) => v.map((x, i) => `${(i / Math.max(1, v.length - 1) * 100).toFixed(1)},${(30 - (x - lo) / (hi - lo || 1) * 30).toFixed(1)}`).join(' ');
  function prices() {
    const S = u.S, H = (S.mkh || []).slice(-13), now = ['food', 'fuel', 'metal'].map(g => S.mk[g].p);
    return `<section class="gz-box"><h3>Цены на рынке</h3><p class="gz-sub">Обычная цена принята за 100%, линия за год</p><ul class="gz-px">${[['Еда', 0], ['Топливо', 1], ['Металл', 2]].map(([n, i]) => {
      const v = [...H.map(h => h[i]), now[i]]; if (v.length < 2) v.unshift(now[i]); const lo = Math.min(...v, .85), hi = Math.max(...v, 1.15), d = Math.round(now[i] * 100) - Math.round(v[0] * 100);
      return `<li><span>${n}</span><svg viewBox="0 -3 100 36" preserveAspectRatio="none" aria-hidden="true"><path class="norm" d="M0 ${30 - (1 - lo) / (hi - lo) * 30}H100"/><polyline points="${pts(v, lo, hi)}"/></svg><b>${Math.round(now[i] * 100)}%</b><small>${d ? `${d > 0 ? '▲' : '▼'} ${Math.abs(d)}` : 'ровно'}</small></li>`; }).join('')}</ul></section>`;
  }
  function ours() {
    const d = Yearly.current(u.S, u.me); if (!d) return '';
    const L = [['Людей', 'pop', 'popT'], ['Доход в день', 'net', 'n1'], ['В казне, млрд ₸', 'money', 'n0'], ['Бригад', 'units', 'n0']];
    return `<section class="gz-box gz-ours"><h3>Наша область с начала года</h3><div class="gz-nums">${L.map(([n, k, f]) => { const v = d.z[k] - d.a[k], t = u[f](Math.abs(v)), mv = /[1-9]/.test(t); return `<p><span>${n}</span><b>${neg(u[f](d.z[k]))}</b><small class="${mv ? v > 0 ? 'up' : 'down' : ''}">${mv ? `${v > 0 ? '+' : '−'}${t}` : 'без изменений'}</small></p>`; }).join('')}</div></section>`;
  }
  function near(n) {
    const S = u.S, me = u.me, o = ranks(), l = Sim.neighbours(S, me).filter(r => S.r[r].alive && DATA.regions[r]).slice(0, n); if (!l.length || !S.r[me].alive) return '';
    const mine = Sim.strength(S, me), max = Math.max(1, mine, ...l.map(r => Sim.strength(S, r)));
    const how = r => Sim.war(S, me, r) ? ['война', 'down'] : Sim.ally(S, me, r) ? ['союзник', 'up'] : Sim.pact(S, me, r) ? ['мирный договор', ''] : ['договора нет', ''];
    return `<section class="gz-box gz-near"><h3>Кто рядом с нами</h3><p class="gz-sub">Сила армий соседей и наша</p><ol class="gz-rank">${[me, ...l].map(r => { const v = Sim.strength(S, r), [t, c] = r === me ? [`${o.indexOf(me) + 1}-е место`, ''] : how(r); return `<li class="${r === me ? 'on' : ''}"><span>${u.esc(rname(r))}</span><em style="--v:${Math.max(2, v / max * 100)}%"></em><b>${u.n0(v)}</b><small class="${c}">${t}</small></li>`; }).join('')}</ol></section>`;
  }
  function records() { // лучшие в стране: видно и без войн, пока номер тонкий
    const S = u.S, al = Sim.alive(S).filter(r => DATA.regions[r] && S.r[r].f);
    const L = [['Больше всего людей', r => S.r[r].f.pop || 0, u.popT], ['Лучше всех живут', r => S.r[r].happy, v => `быт ${u.n0(v)}`], ['Чище всех', r => S.r[r].eco, v => `экология ${u.n0(v)}`], ['Больше всего бригад', r => Sim.unitsOf(S, r).length, u.n0]];
    return `<section class="gz-box"><h3>Рекорды страны</h3><div class="gz-rec">${L.map(([n, f, t]) => { const r = al.reduce((a, b) => !a || f(b) > f(a) ? b : a, null); return r ? `<p>${locator([r])}<span>${n}</span><b>${u.esc(rname(r))}</b><small>${t(f(r))}</small></p>` : ''; }).join('')}</div></section>`;
  }
  function versus(rs) { // двое из главной новости лицом к лицу
    const S = u.S, [a, b] = rs, o = ranks(); if (!b || !S.r[a].alive || !S.r[b].alive) return '';
    const rows = [['Сила армии', r => Sim.strength(S, r)], ['Районы', r => Sim.own(S, r).length], ['Очки', r => Sim.score(S, r)]];
    return `<div class="gz-vs" style="--a:${colour(a)};--b:${colour(b)}"><p><b>${u.esc(rname(a))}<small>${o.indexOf(a) + 1}-е место</small></b><b>${u.esc(rname(b))}<small>${o.indexOf(b) + 1}-е место</small></b></p>${rows.map(([n, f]) => { const x = f(a), y = f(b), k = x / Math.max(1e-9, x + y) * 100; return `<div><b>${u.n0(x)}</b><span>${n}</span><b>${u.n0(y)}</b><i style="--v:${Math.max(3, Math.min(97, k)).toFixed(1)}%"></i></div>`; }).join('')}</div>`;
  }

  // ---------- полосы номера ----------
  const RUB = Object.fromEntries(COLS), fresh = l => mark >= 0 && l.d > mark && !allNew ? '<b class="gz-new">новое</b>' : '';
  const when = s => `${date(s.l.d)}${s.at ? `, ${u.esc(rname(s.at))}` : ''}`;
  const story = s => `<button class="gz-story c-${s.c}${s.h.length < 17 ? ' sh' : ''}"${go(s.l)}><small class="gz-tag">${RUB[s.c]}${fresh(s.l)}</small><b>${u.esc(s.h)}</b>${s.rs.length ? locator(s.rs.slice(0, 6)) : ''}${s.x ? `<span>${u.esc(s.x)}</span>` : ''}<small>${when(s)}</small></button>`;
  const brief = s => { const r = s.at || s.rs[0]; return `<button class="gz-brief"${go(s.l)}><i style="--c:${colour(r)}"></i><span>${s.at ? `<b>${u.esc(rname(s.at))}.</b> ` : ''}${u.esc(s.at ? s.h : s.l.t)}</span></button>`; };
  const briefs = (l, t) => l.length ? `<section class="gz-brief-box"><h3>${t}</h3><div>${l.map(brief).join('')}</div></section>` : '';
  function front(list, i) {
    const S = u.S, me = u.me, names = RID(), L = list[i].l.slice().reverse().map(l => tell(l, names)); // от новых к старым
    allNew = L.every(s => s.l.d > mark);
    const rate = s => weight(s.l, me), head = L.reduce((a, s) => !a || rate(s) > rate(a) ? s : a, null);
    const rest = L.filter(s => s !== head).sort((a, b) => rate(b) - rate(a) || b.l.d - a.l.d), T = rest.filter(s => !s.brief), K = rest.filter(s => s.brief);
    const one = u.phone(), nT = one || !K.length ? 6 : 4, nK = one ? 12 : T.length > 2 ? 6 : 8, T1 = T.slice(0, nT), K1 = K.slice(0, nK), tall = innerHeight / parseFloat(getComputedStyle(document.documentElement).fontSize) - 15.8, T2 = T.slice(nT), K2 = K.slice(nK);
    const PT = 8, PK = 10, more = Math.max(Math.ceil(T2.length / PT), Math.ceil(K2.length / PK)); // дальше: заметки слева, короткое справа
    const p = sheet = Math.max(0, Math.min(sheet, more)); let body;
    if (p) {
      const t = T2.slice((p - 1) * PT, p * PT), k = K2.slice((p - 1) * PK, p * PK);
      body = `<div class="gz-inner${t.length ? '' : ' just'}${k.length ? '' : ' full'}">${t.length ? `<div class="gz-stories">${t.map(story).join('')}</div>` : ''}${briefs(k, 'Коротко по областям')}${t.length ? '' : near(7)}</div>`;
    } else {
      const war = head && /^Война!/.test(head.l.t), rs = head ? head.rs.slice(0, war ? 2 : 6) : [me], duel = rs.length === 2 ? versus(rs) : rs.length === 1 && rs[0] !== me && S.r[me].alive ? versus([rs[0], me]) : '';
      const lead = `<article class="gz-main"><h2>${u.esc(head ? head.h : 'В степи тихо')}</h2><p class="gz-deck">${head ? `${head.x ? `${u.esc(head.x)} ` : ''}<small>${date(head.l.d)}</small>${fresh(head.l)}` : 'Новостей пока нет. Запустите время, и редакции будет о чём писать.'}</p>
        <button class="gz-photo"${head ? go(head) : ' disabled'}>${plate(rs, war, !rs.length, duel || u.phone() ? 1.7 : 1.3)}${head && other(head.l) ? '<span>Показать на карте</span>' : ''}</button>${duel}</article>`;
      // блоки середины полосы по важности: ставим, пока хватает высоты листа (rem); на телефоне помещается всё
      let room = one ? 1e9 : tall; const put = (h, make) => { if (room < h) return ''; const b = make(); if (b) room -= h + .9; return b; }, k = K1.length, nb = 3;
      const mid = (T1.length ? put(0, () => { room -= T1.length === 1 ? 6.4 : Math.ceil(T1.length / 2) * 9.2; return `<div class="gz-stories">${T1.map(story).join('')}</div>`; }) : '') + (k ? put(0, () => { room -= 2 + Math.ceil(k / 2) * 2.6; return briefs(K1, 'Коротко по областям'); }) : '') + put(5.8, ours) + put(3.2 + (nb + 1) * 1.6, () => near(nb)) + put(9.8, records);
      body = `<div class="gz-page">${lead}<div class="gz-mid">${mid}</div><aside class="gz-side">${power(!one && tall > 36 ? 13 : 10)}${prices()}</aside></div>`;
    }
    const sheets = more ? `<nav aria-label="Полосы номера"><span>Полоса</span>${Array.from({ length: more + 1 }, (_, n) => `<button data-a="nwcp" data-v="${n}" class="${n === p ? 'on' : ''}" aria-label="Полоса ${n + 1}">${n + 1}</button>`).join('')}</nav>` : '';
    return body + `<footer class="gz-foot"><button data-a="nwp" data-v="${i - 1}" ${i ? '' : 'disabled'}>← Прошлый номер</button>${sheets}<button data-a="nwp" data-v="${i + 1}" ${i < list.length - 1 ? '' : 'disabled'}>Следующий номер →</button></footer>`;
  }

  // ---------- спецвыпуск: итоги года ----------
  const ROWS = [['Люди', 'pop', 'popT'], ['Доход в день', 'net', 'n1'], ['Казна, млрд ₸', 'money', 'n0'], ['Наука', 'tech', 'n0'], ['Развитие', 'focus', 'n0'], ['Районы', 'n', 'n0'], ['Бригады', 'units', 'n0'], ['Быт', 'happy', 'n0'], ['Экология', 'eco', 'n0']];
  function headline(d) {
    const move = d.was - d.place;
    if (d.place === 1) return move > 0 ? 'Мы вышли на первое место' : 'Мы удерживаем первое место';
    return `Мы ${move > 0 ? 'поднялись' : move < 0 ? 'опустились' : 'держимся'} на ${d.place}-${move ? 'е' : 'м'} мест${move ? 'о' : 'е'} из ${d.of}`;
  }
  // место по годам: линия, где первое место наверху, а в кружках сами места
  function climb(all, cur) {
    const P = [{ l: 'старт', v: all[0].was, y: 0 }, ...all.map(x => ({ l: x === cur ? 'сейчас' : x.y, v: x.place, y: x.y }))], lo = Math.max(1, Math.min(...P.map(p => p.v)) - 1), hi = Math.max(lo + 4, ...P.map(p => p.v)), X = i => i / (P.length - 1) * 100, Y = v => (v - lo) / (hi - lo) * 100;
    return `<div class="gz-climb"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="norm" d="M0 0H100M0 100H100"/><polyline points="${P.map((p, i) => `${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')}"/></svg>${P.map((p, i) => `<i class="${p.y === year ? 'on' : ''}" style="left:${X(i)}%;top:${Y(p.v)}%">${p.v}</i><small class="${p.y === year ? 'on' : ''}" style="left:${X(i)}%">${p.l}</small>`).join('')}</div>`;
  }
  function special() {
    const S = u.S, me = u.me, past = Yearly.history(), cur = Yearly.current(S, me), all = (cur ? [...past, cur] : past).slice(-8);
    if (!all.length) return '<div class="gz-page one"><article class="gz-main"><h2>Спецвыпуск ещё не готов</h2><p class="gz-deck">Итоги появятся, когда пройдёт время.</p></article></div>';
    if (!all.some(d => d.y === year)) year = (past[past.length - 1] || cur).y;
    const at = all.findIndex(d => d.y === year), d = all[at], isCur = d === cur;
    const names = l => l.slice(0, 3).map(r => u.esc(rname(r))).join(', ') + (l.length > 3 ? ` и ещё ${l.length - 3}` : '');
    const table = ROWS.map(([n, k, f]) => {
      const a = d.a[k], z = d.z[k], v = z - a, diff = u[f](Math.abs(v)), moved = /[1-9]/.test(diff), V = [all[0].a[k] || 0, ...all.map(x => x.z[k] || 0)], lo = Math.min(...V), hi = Math.max(...V), flat = hi - lo < 1e-9, q = flat ? V.map(() => .5) : V.map(x => (x - lo) / (hi - lo)), x = (at + 1) / (V.length - 1) * 100;
      return `<tr><th>${n}</th><td class="gz-spark"><div><svg viewBox="0 -3 100 36" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts(q, 0, 1)}"/></svg><i style="left:${x}%;top:${((33 - q[at + 1] * 30) / 36 * 100).toFixed(1)}%"></i></div></td><td>${neg(u[f](a))}</td><td><b>${neg(u[f](z))}</b></td><td class="${!moved ? '' : v > 0 ? 'up' : 'down'}">${moved ? `${v > 0 ? '+' : '−'}${diff}` : 'ровно'}</td></tr>`; }).join('');
    const max = Math.max(...d.top.map(t => t[2] || 0), 1), five = bars(d.top.map(([r, p, s]) => [p, r, s || 0, max]));
    const events = d.ev.length ? `<ul class="gz-time">${d.ev.slice(-4).map(e => `<li><small>${date(e.d).replace(/ \d{4}$/, '')}</small><span>${u.esc(e.t)}</span></li>`).join('')}</ul>` : '<p class="gz-deck">Год прошёл спокойно.</p>';
    const race = [d.down.length ? `Мы обошли: ${names(d.down)}.` : '', d.up.length ? `Обошли нас: ${names(d.up)}.` : ''].filter(Boolean).join(' ') || 'Соседи по таблице остались прежними.';
    const p = typeof Profiles !== 'undefined' ? Profiles.current() : null, who = akim(me);
    return `<div class="gz-year">
      <div class="gz-hl"><strong>${d.y}</strong><div><h2>${headline(d)}</h2><p class="gz-deck">${race}${isCur ? ' Год ещё идёт.' : ''}${d.partial ? ` Счёт с ${date(d.since)}.` : ''}</p></div>${p && p.photo ? `<figure class="gz-face"><img src="${u.esc(p.photo)}" alt=""><figcaption>${u.esc(who)}</figcaption></figure>` : ''}</div>
      <section class="gz-rise"><h3>Наше место по годам</h3>${climb(all, cur)}<h3>Лучшие по очкам</h3>${five}</section>
      <section class="gz-tab"><h3>Год в цифрах</h3><table><thead><tr><th></th><td>по годам</td><td>было</td><td>стало</td><td>за год</td></tr></thead><tbody>${table}</tbody></table></section>
      <section class="gz-events"><h3>Главные события</h3>${events}<h3>Карта областей сегодня</h3><div class="gz-photo">${plate(S.r[me].alive ? [me] : [], false, 1)}</div></section>
    </div><footer class="gz-foot"><span>Спецвыпуски</span><nav>${all.map(x => `<button data-a="nwy" data-v="${x.y}" class="${x.y === year ? 'on' : ''}">${x === cur ? `${x.y}, идёт` : x.y}</button>`).join('')}</nav></footer>`;
  }

  function panel() {
    const S = u.S; if (!open) { open = true; mark = seen; at0 = null; sheet = 0; } seen = S.day; clip = null;
    const years = u.pgs.log === 'years', list = issues(), i = at0 === null ? list.length - 1 : Math.max(0, Math.min(list.length - 1, list.findIndex(x => x.m >= at0)));
    const d = date(S.day), m = title(list[i].m).toLowerCase(), defs = atlas();
    const mast = `<header class="gz-mast"><p><b>${years ? 'Спецвыпуск' : `№ ${list[i].m + 1}, ${m}`}</b><span>${years ? `Вышел ${d}` : i === list.length - 1 ? 'Свежий номер' : 'Из подшивки'}</span></p><h1>Дала</h1><nav>${u.pages('log', [['news', 'Номер'], ['years', 'Итоги года']])}<button class="gz-x" data-a="tab" data-v="" aria-label="Закрыть">✕</button></nav></header>`;
    return ['Газета', `<div class="gz">${defs}${mast}${years ? '' : leaders()}${years ? special() : front(list, i)}</div>`];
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
      nwcp(d) { sheet = +d.v; u.paint(1); },
      nwp(d) { const l = issues(), i = +d.v; at0 = i >= l.length - 1 ? null : l[i].m; sheet = 0; u.paint(1); },
      nwy(d) { year = +d.v; u.paint(1); },
      nwgo(d) { const own = Sim.own(u.S, d.v); if (!own.length) return; const l = u.S.log[+d.m]; clip = { t: l ? l.t : '', e: performance.now() + 30000 }; u.hide(); u.paint(1); View.reveal(own); },
      nwback() { clip = null; u.pgs.log = 'news'; u.tab = 'log'; open = true; u.paint(1); },
      nwclose() { clip = null; u.paint(1); },
      nwopen() { clip = null; at0 = null; u.pgs.log = 'news'; u.tab = 'log'; u.paint(1); },
      yearopen() { const h = Yearly.history(); year = h.length ? h[h.length - 1].y : null; u.pgs.log = 'years'; Yearly.close(); u.tab = 'log'; u.paint(1); }
    }
  };
})();
