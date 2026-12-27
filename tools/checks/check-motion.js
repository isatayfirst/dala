// Проверка смены страниц: быстрые нажатия, возврат с полпути, остатки прошлых страниц, повторные вспышки. Сервер поднимает сама.
// Запуск: node tools/checks/check-motion.js (нужен playwright). Код выхода 1, если что-то не так.
const { chromium } = require('playwright'), { spawn } = require('child_process'), path = require('path');
const PORT = 3983, URL0 = `http://localhost:${PORT}/`, bad = [], ok = (v, t) => { if (!v) bad.push(t); };
const PAGES = { single: 'start', multi: 'rooms', profile: 'idp', settings: 'setup', help: 'howto' };
const BACK = () => [...document.querySelectorAll('[data-back],[data-n=close]')].find(e => e.checkVisibility() && !e.closest('.ghost,.leave'))?.click();
// что осталось от смены, когда всё уже должно стоять на местах
function litter() {
  const out = [], n = document.getElementById('net'), s = document.getElementById('start'), g = document.querySelectorAll('.ghost').length; if (g) out.push('слепков ' + g);
  for (const e of [n, s]) for (const c of ['come', 'leave', 'bare']) if (e.classList.contains(c)) out.push(`#${e.id} остался ${c}`); if (n.hidden === s.hidden) out.push('видно страниц: ' + (n.hidden ? 0 : 2));
  const root = n.hidden ? s : n, st = [...root.querySelectorAll('[style*="--at"],[style*="--op"]')].length; if (st) out.push('деталей с чужим местом: ' + st);
  for (const e of root.querySelectorAll('.hero>*,.tile,.ph,.left,.right,.line,.rl,.rnew,.keys,.bkw,.under,.opts section')) { if (!e.checkVisibility()) continue; const c = getComputedStyle(e); if (c.translate !== 'none' && !/^0(px)?( 0(px)?)?$/.test(c.translate) || +c.opacity < .3) out.push(`${e.className || e.tagName}: сдвиг ${c.translate}, видно ${c.opacity}`); } return out;
}
const at = () => document.getElementById('net').hidden ? 'start' : document.getElementById('net').className.split(' ')[0];
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../..', 'server.js')], { env: { ...process.env, PORT }, stdio: 'ignore' }); await new Promise(f => setTimeout(f, 1200)); const b = await chromium.launch();
  const open = async (n, o = {}, set = {}) => { const c = await b.newContext({ viewport: { width: 1366, height: 650 }, ...o }), p = await c.newPage(); p.on('pageerror', e => bad.push(`${n}: ошибка ${e.message}`)); await p.addInitScript(([set, t]) => { localStorage.setItem('dala.opt', JSON.stringify({ snd: 0, guide: 1, anim: 1, g3d: 0, ...set })); localStorage.setItem('dala.profiles', JSON.stringify([{ id: 'p', name: 'Aset', token: t }])); sessionStorage.setItem('dala.profile', 'p'); }, [set, 'a'.repeat(48)]); await p.goto(URL0); await p.waitForSelector('.home .tile'); await p.waitForTimeout(1500); return p; };
  const rest = async (p, t) => { await p.waitForTimeout(1500); for (const x of await p.evaluate(litter)) bad.push(`${t}: ${x}`); }, go = (p, k) => p.evaluate(k => document.querySelector(`#net [data-m=${k}]`)?.click(), k), cam = p => p.evaluate(() => { const c = game.View.cam; return [c.x, c.y, c.k].map(v => +v.toFixed(2)).join(); });
  const tour = async (n, o, set) => { // каждая страница: туда, обратно, обратно с полпути, снова туда с полпути; после конца смены ничего не вспыхивает заново
    const p = await open(n, o, set), home = await cam(p);
    for (const [k, cls] of Object.entries(PAGES)) {
      const flash = () => p.evaluate(() => new Promise(f => { const seen = new Set(), t0 = performance.now(), s = () => { const t = performance.now() - t0; if (t > 1000) for (const a of document.getAnimations()) if (/^(page|from|bd|ph)-?/.test(a.animationName || '') && a.playState === 'running' && a.currentTime < 200) seen.add(`${a.animationName} у ${a.effect.target.className || a.effect.target.id}`); t < 1400 ? requestAnimationFrame(s) : f([...seen]); }; s(); }));
      await go(p, k); for (const x of await flash()) bad.push(`${n}, ${k}: вспышка после смены: ${x}`); await rest(p, `${n}, ${k}`); ok(await p.evaluate(at) === cls, `${n}, ${k}: открылось ${await p.evaluate(at)}`);
      await p.evaluate(BACK); for (const x of await flash()) bad.push(`${n}, ${k} назад: вспышка после смены: ${x}`); await rest(p, `${n}, ${k} назад`); ok(await p.evaluate(at) === 'home', `${n}, ${k}: назад не вышли`); ok(await cam(p) === home, `${n}, ${k}: карта не вернулась`);
      for (const d of [90, 330]) { await go(p, k); await p.waitForTimeout(d); await p.evaluate(BACK); await p.waitForTimeout(d); await go(p, k); await p.waitForTimeout(d); await p.evaluate(BACK); await rest(p, `${n}, ${k} с полпути ${d}`); ok(await p.evaluate(at) === 'home' && await cam(p) === home, `${n}, ${k} с полпути ${d}: не на главной`); }
    }
  };
  const storm = async (n, o, seed) => { // беспорядочные нажатия
    const p = await open(n, o), home = await cam(p); let r = seed; const rnd = m => (r = r * 48271 % 2147483647) % m, log = [];
    for (let round = 0; round < 4; round++) { for (let i = 0; i < 24; i++) { const k = rnd(3) ? String(2 + rnd(5)) : 'Escape'; log.push(k[0]); await p.keyboard.press(k); await p.waitForTimeout(rnd(260)); } await rest(p, `${n} ${log.splice(0).join('')}`); for (let i = 0; i < 4 && await p.evaluate(at) !== 'home'; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(1300); } ok(await p.evaluate(at) === 'home', `${n}: не вернулись на главную, ${await p.evaluate(at)}`); await p.waitForTimeout(300); ok(await cam(p) === home, `${n}: карта не на месте`); }
  };
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, run = [() => tour('ноутбук'), () => tour('телефон', phone), () => storm('буря', {}, 7), () => storm('буря на телефоне', phone, 11), () => tour('без анимаций', {}, { anim: 0 })];
  for (let i = 0; i < run.length; i += 3) await Promise.all(run.slice(i, i + 3).map(f => f().catch(e => bad.push(e.message.split('\n')[0]))));
  await b.close(); srv.kill(); console.log(bad.length ? [...new Set(bad)].join('\n') : 'Смена страниц в порядке'); process.exit(bad.length ? 1 : 0);
})();
