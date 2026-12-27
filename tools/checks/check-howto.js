// Проверка страницы «Как играть»: оба вида на ноутбуке и телефоне, главы, клавиши, уход на главную и в одиночную игру.
// Запуск: node tools/checks/check-howto.js [папка для снимков] (нужен playwright; сервер поднимает сама). Код выхода 1, если что-то не так.
const { chromium } = require('playwright'), { spawn } = require('child_process'), path = require('path');
const PORT = 3978, URL0 = `http://localhost:${PORT}/`, shots = process.argv[2], bad = [], ok = (v, t) => { if (!v) bad.push(t); };
// текст, вылезший из своей рамки или за край экрана, и карточки, наехавшие друг на друга
function look() {
  const out = [], net = document.getElementById('net'), name = e => e.textContent.trim().slice(0, 30), box = e => e.getBoundingClientRect(), seen = e => e.checkVisibility() && !e.closest('[inert]'), wide = innerWidth > 860 && innerHeight > 500;
  for (const e of net.querySelectorAll('.say>*,.say button,.wn,.wn>*,.bx,.bx>*,.key,.key small,.rul dd,.src,.ph,.ph *')) { if (!seen(e)) continue; const b = box(e); if (!b.width) continue; if (b.right > innerWidth + 1 || b.left < -1) out.push(`за краем сбоку: ${name(e)}`); if ((wide || e.closest('.say')) && (b.bottom > innerHeight + 1 || b.top < -1)) out.push(`за краем: ${name(e)}`); if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).display !== 'inline') out.push(`не влезло: ${name(e)}`); }
  const head = box(net.querySelector('.ph')).bottom; for (const e of net.querySelectorAll('.say h2')) if (seen(e) && box(e).top < head - 2) out.push(`под шапкой: ${name(e)}`);
  const K = [...net.querySelectorAll('.wn,.bx,.sheet>.src')].map(e => [name(e), box(e)]); for (let i = 0; i < K.length; i++) for (let j = i + 1; j < K.length; j++) { const [a, p] = K[i], [b, q] = K[j]; if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) out.push(`наехали: ${a} и ${b}`); }
  return out;
}
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '../..', 'server.js')], { env: { ...process.env, PORT }, stdio: 'ignore' }); await new Promise(f => setTimeout(f, 1000)); const b = await chromium.launch();
  const open = async (n, o, opt = {}) => { const c = await b.newContext(o), p = await c.newPage(); p.on('pageerror', e => bad.push(`ошибка (${n}): ${e.message}`)); await p.addInitScript(v => { if (!localStorage.getItem('dala.opt')) localStorage.setItem('dala.opt', v); }, JSON.stringify(opt)); await p.goto(URL0); await p.waitForSelector('.tile'); await p.waitForTimeout(600); await p.click('[data-m=help]'); await p.waitForTimeout(1600); return p; };
  const snap = async (p, n) => { if (shots) await p.screenshot({ path: `${shots}/${n}.png` }); }, page = p => p.evaluate(() => `${document.getElementById('net').hidden ? '' : document.getElementById('net').className}|${document.querySelectorAll('.ghost').length}|${Howto.on}`);
  const chapters = async (p, n) => { const ends = await p.evaluate(() => { const r = document.querySelector('.road'); return [...r.children].map(e => (e.offsetTop + e.offsetHeight - r.clientHeight) / r.clientHeight); }); for (let i = 0; i < ends.length; i++) { await p.evaluate(v => { const r = document.querySelector('.road'); r.scrollTop = v * r.clientHeight; }, ends[i]); await p.waitForTimeout(700); for (const x of await p.evaluate(look)) bad.push(`${n}, глава ${i + 1}: ${x}`); await snap(p, `${n}-${i + 1}`); } };
  const still = async (p, n) => { await p.click('[data-h=mode][data-v=still]'); await p.waitForTimeout(1200); for (const x of await p.evaluate(look)) bad.push(`${n}, статический: ${x}`); await snap(p, `${n}-still`); };
  const size = (width, height, x = {}) => ({ viewport: { width, height }, ...x }), touch = { hasTouch: true, isMobile: true }, flat = { g3d: 0, anim: 0 };
  const jobs = [
    async () => { // путь человека: главы, клавиши, вид запоминается, обратно на главную, оттуда в игру
      const p = await open('путь', size(1366, 650)); ok(await page(p) === 'howto|0|true', 'страница не открылась: ' + await page(p)); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(3800); ok(await p.locator('.dots .on').getAttribute('data-v') === '1', 'стрелка вниз не ведёт к следующей главе');
      await p.click('.dots [data-v="6"]'); await p.waitForTimeout(2800); await p.keyboard.press('KeyM'); await p.waitForTimeout(100); ok(/Рынок/.test(await p.textContent('.kx')) && await p.locator('.key.on').getAttribute('data-k') === 'KeyM', 'клавиша не загорелась'); await p.keyboard.press('Space'); ok(/Пауза/.test(await p.textContent('.kx')), 'пробел не загорелся');
      await p.click('[data-h=mode][data-v=still]'); await p.waitForTimeout(600); await p.keyboard.press('KeyB'); ok(/Стройка/.test(await p.textContent('.kx')), 'клавиша на статической странице не загорелась'); await p.keyboard.press('Escape'); await p.waitForFunction(() => document.getElementById('net').className === 'home' && !document.querySelector('.ghost') && !Howto.on, null, { timeout: 8000 }).catch(() => bad.push('Esc не вернул на главную'));
      ok(await p.evaluate(() => !View.st.paint && !View.g3.S.u), 'карта осталась раскрашенной'); await p.click('[data-m=help]'); await p.waitForTimeout(1500); ok(await p.locator('.sheet').count() === 1, 'вид не запомнился'); await p.click('[data-h=mode][data-v=live]'); await p.waitForTimeout(800); await p.keyboard.press('End'); await p.waitForTimeout(1800); await p.click('[data-h=play]'); await p.waitForTimeout(1600); ok(await p.locator('#start').isVisible() && !await p.locator('#net').isVisible(), 'кнопка «Играть» не открыла одиночную игру');
    },
    async () => { for (const [w, h] of [[1366, 650], [1920, 1080]]) { const p = await open(w, size(w, h), flat); await chapters(p, 'l' + w); await still(p, 'l' + w); await p.close(); } },
    async () => { for (const [w, h] of [[1280, 720], [1536, 730], [1024, 700]]) { const p = await open(w, size(w, h), flat); await chapters(p, 'l' + w); await still(p, 'l' + w); await p.close(); } },
    async () => { for (const [n, w, h] of [['phone', 390, 844], ['small', 360, 640], ['side', 844, 390]]) { const p = await open(n, size(w, h, touch), flat); await chapters(p, n); await still(p, n); await p.close(); } }
  ];
  await Promise.all(jobs.map((j, i) => j().catch(e => bad.push(`часть ${i + 1} не дошла до конца: ${e.message.split('\n')[0]}`)))); await b.close(); srv.kill();
  console.log(bad.length ? [...new Set(bad)].join('\n') : 'Страница «Как играть» в порядке'); process.exit(bad.length ? 1 : 0);
})();
