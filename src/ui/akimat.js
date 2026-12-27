// «Область»: здание акимата. Каждый закон — этаж, в окне выбранного горит свет; за дверями внизу сидит советник по стройке.
// Слева удостоверение игрока и стела с описанием области, перед входом площадь: всё, что сейчас действует.
const Akimat = (() => {
  let u = null;
  const LAWS = { tax: 'coin', draft: 'helmet', social: 'people', green: 'leaf' };
  const DOORS = [['Строю сам', 'Решаешь всё сам'], ['Поровну', 'Всего понемногу'], ['Деньги', 'Доход области'], ['Люди', 'Быт и жильё'], ['Армия', 'Базы и бригады']];
  const tone = v => v > 0 ? 'good' : v < 0 ? 'bad' : '';
  // чьё удостоверение показать: в сети и в сохранённой партии оно привязано к игроку, иначе берём текущее
  const holder = () => Net.online ? Profiles.mine() : Profiles.list().find(p => p.id === u.S.pf) || Profiles.current();

  function pass() {
    const p = holder(); if (!p) return `<button class="kpass no" data-a="mypass"><span class="fc">${FIcons.svg('horns')}</span><span class="t"><small>Удостоверение акима</small><b>Ещё не выдано</b></span></button>`;
    return `<button class="kpass" data-a="mypass" style="--c:${u.esc(p.col)}" title="Открыть своё удостоверение"><span class="fc">${Passport.face(p)}</span><span class="t"><small>Удостоверение акима</small><b>${u.esc(p.name)}</b><em>Открыть</em></span></button>`;
  }
  function stele() {
    const { R, S, me, esc } = u, D = DATA.regions[me], A = DATA.akimRows(me, Sim.iso(S), R.akim);
    return `<div class="stele"><h3>${esc(D.trait)}</h3><p title="${esc(D.td)}">${esc(D.td)}</p><dl>${A.map(a => `<div><dt>Аким${A.length > 1 ? ', ' + (a[0] === 'Область' ? 'область' : esc(a[0])) : ''}</dt><dd>${esc(a[1])}</dd></div>`).join('')}</dl></div>`;
  }
  function floor([k, P]) {
    const { R, S } = u, wait = Math.max(0, (R.cd['pol' + k] || 0) - S.day);
    return `<div class="kflr" role="group" aria-label="${P.n}"><div class="klbl">${FIcons.svg(LAWS[k])}<b>${P.n}</b>${wait ? `<small title="Закон меняют не чаще раза в 90 дней">ещё ${wait} дн.</small>` : ''}</div>${P.o.map(([n, m], i) => {
      const on = R.pol[k] === i, E = Object.entries(m);
      return `<button class="kwin${on ? ' lit' : ''}" data-a="pol" data-k="${k}" data-v="${i}" aria-pressed="${on}" ${!on && wait ? 'disabled' : ''}><b>${n}</b><small>${E.length ? E.map(([q, v]) => `<span class="${tone(v)}">${DATA.fmtMod(q, v)}</span>`).join(' ') : 'Без изменений'}</small></button>`;
    }).join('')}</div>`;
  }
  function doors() {
    const a = u.R.adv;
    return `<div class="kgrd" role="group" aria-label="Советник по стройке" title="${a ? 'Советник тратит лишние деньги, 60 млрд ₸ не трогает. В войну набирает бригады, в мирное время держит гарнизон.' : 'Если экономика утомит, поручи её советнику.'}"><div class="klbl">${FIcons.svg('crane')}<b>Советник по стройке</b></div>${DOORS.map(([n, d], v) => `<button class="kdoor${a === v ? ' lit' : ''}" data-a="adv" data-v="${v}" aria-pressed="${a === v}"><b>${n}</b><small>${d}</small></button>`).join('')}</div>`;
  }
  function square() {
    const { R, S, me } = u, chip = (t, c, h) => `<span class="${c}"${h ? ` title="${h}"` : ''}>${t}</span>`, l = [];
    if (Sim.liar(S, me)) l.push(chip(`Мы нарушили слово, до ${u.dt(u.dayIso(R.word))}`, 'bad', 'Мы разорвали перемирие без откупа: мириться с нами соглашаются труднее'));
    if (Sim.unknown(S, me)) l.push(chip(`Нас признали ${Sim.recogs(S, me)} из ${Sim.recogNeed(S, me)}, доход −25%`, 'bad', 'Доход, наука и влияние −25%, пока область не признали соседи или прежняя область не подписала мир'));
    for (const t of R.tm.slice(0, 4)) l.push(chip(`${DATA.fmtMod(t.k, t.v)}, ${t.e - S.day} дн.`, 'tm ' + tone(t.v), 'Временно'));
    for (const [k, v] of Object.entries(R.m)) if (Math.abs(v) > .004) l.push(chip(DATA.fmtMod(k, v), tone(v)));
    return `<div class="ksqr"><h3>Что действует</h3><div class="chips">${l.join('') || '<span>Пока ничего</span>'}</div></div>`;
  }
  function panel() {
    const R = u.R;
    return [R.n, `<div class="kyard">${pass()}${stele()}</div>
      <div class="khall"><div class="kroof" aria-hidden="true"><i class="kflag"></i><i class="kgab">${FIcons.svg('shanyrak')}</i><b>Акимат</b></div>${Object.entries(DATA.policies).map(floor).join('')}${doors()}</div>${square()}`,
      [['Население', u.popT(R.f.pop)], ['Районов', R.f.n]]];
  }

  const A = {
    mypass() {
      const p = holder(); if (!p) return u.say('Удостоверение выдают в «Профиле», в главном меню', 1);
      Sound.play('page'); u.modalOn(`<div class="mo idc mine">${Passport.own(p)}<button class="b p" data-a="closem">Закрыть <kbd>Esc</kbd></button></div>`);
    }
  };
  return { attach(kit) { u = kit; }, A, panel };
})();
