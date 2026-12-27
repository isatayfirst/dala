// «Наука»: лаборатория. Пять мерных колб, по одной на ветку: пять делений — пять шагов, жидкость показывает, сколько изучено.
// По трубке сверху наука течёт в ту колбу, что изучаем. Табличка под колбой открывает её лист: шаг, что он даст, и путь ветки.
const Lab = (() => {
  let u = null, sel = '';
  const TINT = { ind: '#f29a5c', energy: '#f2cf55', agro: '#8fd672', dig: '#66cdf0', mil: '#f28a8f' }, ICON = { ind: 'fact', energy: 'energy', agro: 'food', dig: 'antenna', mil: 'army' };
  const FAR = { ind: ['metal', 'металл и топливо'], agro: ['food', 'продукты'] }; // чей порог доли снижает ветка
  const STEP = { ind: { 1: 'порог доли 50%', 2: 'третья стройка', 3: 'порог доли 40%' }, agro: { 1: 'порог доли 50%', 3: 'порог доли 40%' }, energy: { 0: 'ветер и солнце', 3: 'АЭС' }, dig: { 1: 'торговый договор', 3: 'торговый договор' }, mil: { 0: 'танки', 2: 'дроны' } }; // что открывает шаг науки
  const SHORT = { 'порог доли 50%': 'доля от 50%', 'порог доли 40%': 'доля от 40%', 'третья стройка': '3-я стройка', 'торговый договор': 'договор', дроны: 'бригады', 'ветер и солнце': 'станции' }; // то же, но чтобы влезло в колбу
  const GOOD = { food: ['Еда', '#f0cf63'], fuel: ['Топливо', '#f29a5c'], metal: ['Металл', '#b9d3ea'] };
  const keys = () => Object.keys(DATA.tech), mods = m => Object.entries(m).map(([k, v]) => DATA.fmtMod(k, v).toLowerCase()).join(', '), mul = (m, n) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v * n]));
  const icon = k => ICON[k] === 'antenna' ? FIcons.svg('chip') : u.ic(ICON[k]);
  const free = k => !Sim.docWhy(u.R, k); // путь ветки можно выбрать сейчас
  // лист открыт у той колбы, которую выбрали; иначе у той, что изучаем, или у первой, где ждёт выбор пути
  const cur = () => keys().includes(sel) ? sel : u.R.res || keys().find(free) || keys().find(k => u.R.tech[k] < 5) || 'ind';
  function need(k) { const { R } = u, l = R.tech[k], c = DATA.techCost[l], left = R.res === k ? c - (R.sciP || 0) : c; return { c, days: u.n0(Math.max(1, left / (R.f.sci * (R.sci > 20 ? 1.7 : 1)))) }; }

  function vessel(k) {
    const { R } = u, T = DATA.tech[k], l = R.tech[k], on = R.res === k, part = on && l < 5 ? Math.min(1, (R.sciP || 0) / DATA.techCost[l]) : 0, open = STEP[k] || {};
    const steps = `<ol>${T.l.map((n, i) => `<li class="${i < l ? 'f' : i === l ? 'nx' : ''}"><b>${n}</b>${open[i] ? `<small>+ ${SHORT[open[i]] || open[i]}</small>` : ''}</li>`).join('')}</ol>`;
    const st = l >= 5 ? 'Изучено' : on ? `ещё ${need(k).days} дн.` : `шаг ${l + 1}, ${need(k).days} дн.`;
    // надписи лежат дважды: светлые на стекле и тёмные внутри жидкости, поэтому читаются на любом уровне
    return `<button class="lb-v${on ? ' now' : ''}${cur() === k ? ' on' : ''}" data-a="lab" data-v="${k}" style="--q:${TINT[k]};--l:${(l + part) / 5}" aria-pressed="${cur() === k}" aria-label="${T.n}: изучено ${l} из 5, ${st}"><span class="lb-t">${steps}<span class="lb-q" aria-hidden="true">${steps}${on ? '<i></i><i></i><i></i><i></i>' : ''}</span><em></em></span><span class="lb-n"><b>${T.n}</b><small>${icon(k)}${st}</small>${free(k) ? '<u title="Можно выбрать путь"></u>' : ''}</span></button>`;
  }
  function sheet(k) {
    const { R, S, me } = u, T = DATA.tech[k], l = R.tech[k], on = R.res === k, open = (STEP[k] || {})[l], burn = R.res && !on && (R.sciP || 0) > 0, got = (R.doc || {})[k], why = Sim.docWhy(R, k), far = FAR[k];
    const go = l >= 5 ? '<p class="lb-ok">Ветка изучена полностью</p>'
      : on ? `<div class="lb-go"><b>Изучаем, ещё ${need(k).days} дн.</b>${u.bar(R.sciP || 0, need(k).c)}</div>`
        : `<button class="b p" data-a="res" data-v="${k}">Изучать, ${need(k).days} дн.</button>${burn ? `<small class="bad" title="Начали: ${DATA.tech[R.res].n}, «${DATA.tech[R.res].l[R.tech[R.res]]}»">Начатый шаг сгорит</small>` : ''}`;
    const facts = [l ? ['Уже даёт', mods(mul(T.m, l))] : 0, l < 5 ? ['Шаг добавит', mods(T.m)] : 0, open ? ['И откроет', open] : 0, far ? [`Чужие ${far[1]}`, `с доли ${Sim.resFar(S, me, far[0])}%`, 'Из предприятий в чужой области товар приходит, если наша доля не меньше порога. Наука его снижает: 60, 50, 40%'] : 0].filter(Boolean);
    return `<section class="bx lb-s" style="--q:${TINT[k]}"><div class="lb-a"><h3>${l < 5 ? `Шаг ${l + 1}. ${T.l[l]}` : T.n}</h3><dl>${facts.map(([a, b, c]) => `<div${c ? ` title="${c}"` : ''}><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl><ol class="lb-l">${T.l.map((n, i) => `<li class="${i < l ? 'f' : i === l ? 'nx' : ''}">${n}${(STEP[k] || {})[i] ? `<small>+ ${STEP[k][i]}</small>` : ''}</li>`).join('')}</ol><div class="lb-b">${go}</div></div>
      <div class="lb-w"><h3>Путь ветки<span>${got !== undefined ? 'выбран навсегда' : why ? `откроется после шага ${DATA.DOC_AT}` : 'выбери один, это навсегда'}</span></h3><div>${DATA.doctrines[k].map((q, i) => `<button class="lb-d${got === i ? ' on' : ''}${got !== undefined && got !== i ? ' no' : ''}" data-a="doc" data-k="${k}" data-v="${i}" aria-pressed="${got === i}" ${why ? 'disabled' : ''}><b>${q.n}</b><small>${Object.entries(q.m).map(([m, v]) => `<span class="${v < 0 ? 'bad' : ''}">${u.up1(DATA.fmtMod(m, v).toLowerCase())}</span>`).join('')}</small>${why ? '' : '<em>Выбрать</em>'}</button>`).join('')}</div></div></section>`;
  }
  // стартапы: банка на каждый товар, три деления по +10%
  function shelf() {
    const { S, R, me } = u, U = Sim.SU, su = R.su || {}, home = Sim.suHome(S, me).length, pct = n => `+${Math.round(U.gain * n * 100)}%`;
    const jar = g => {
      const n = Sim.suStep(S, me, g), x = (su.run || []).find(x => x.g === g), t = x && !x.up && DATA.startups[g][x.v], k = Sim.growCost(S, me, g), e = Sim.growWhy(S, me, g), [name, tint] = GOOD[g];
      const now = x ? `<small${t ? ` title="${u.esc(t.x)}"` : ''}>${t ? `«${u.esc(t.n)}»` : `Растёт до ${pct(n + 1)}`}, ${Math.max(0, x.e - S.day)} дн.</small>` : n >= U.max ? '<small>Это предел</small>' : n ? `<button class="b s" data-a="sugrow" data-v="${g}" ${e || k > R.money ? 'disabled' : ''} title="${e || 'Расширить стартап: без риска, готово через полгода'}">${pct(n + 1)} за ${u.n0(k)} млрд</button>` : '<small>Пока нет</small>';
      return `<div class="lb-j" style="--q:${tint};--l:${n / U.max}"><i>${u.ic(g)}</i><b>${name}${n ? ` ${pct(n)}` : ''}</b>${now}</div>`;
    };
    if (!home && !Sim.GOODS.some(g => Sim.suStep(S, me, g)) && !(su.run || []).length) return `<section class="bx lb-u no"><h3>Стартапы студентов</h3><p>Нужен «${DATA.buildings.uni.n}» ${U.uni}-го уровня в любом районе. Удачная идея даёт +10% к добыче, потом её можно расширить до +30%.</p></section>`;
    const want = ['', ...Sim.GOODS].map(g => `<button class="${(su.want || '') === g ? 'on' : ''}" data-a="suwant" data-v="${g}" ${g && !Sim.suCan(S, me, g) ? 'disabled title="Мало добываем или уже предел"' : ''}>${g ? GOOD[g][0] : 'Любая'}</button>`).join('');
    return `<section class="bx lb-u"><h3>Стартапы студентов</h3>${home ? `<div class="lb-i"><span>Следующая идея</span><div class="seg">${want}</div></div>` : ''}<div class="lb-r">${Sim.GOODS.map(jar).join('')}</div></section>`;
  }
  function panel() {
    const { R } = u, K = keys(), i = K.indexOf(R.res), k = cur();
    const bench = `<section class="lb${i < 0 ? ' dry' : ''}" style="--i:${i};--s:${K.indexOf(k)};--q:${TINT[R.res] || '#58c0c7'}"><span class="lb-p" aria-hidden="true"></span>${i < 0 ? `<p class="lb-h">${K.every(k => R.tech[k] >= 5) ? 'Все ветки изучены' : 'Колба не выбрана: наука копится в запас'}</p>` : ''}${K.map(vessel).join('')}</section>`;
    return ['Наука', bench + sheet(k) + shelf(), [['Наука в день', u.n2(R.f.sci)], ['Запас', u.n0(R.sci)], ['Изучено', `${K.reduce((a, k) => a + R.tech[k], 0)} из ${K.length * 5}`]]];
  }
  const A = { lab(d) { sel = d.v; u.paint(1); }, res(d) { sel = d.v; u.go({ t: 'res', k: d.v }); } };
  return { attach(kit) { u = kit; }, A, panel, reset() { sel = ''; }, steps: STEP };
})();
