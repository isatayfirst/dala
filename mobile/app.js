// Приложение для телефона: долгое нажатие, кнопка «назад», уход в фон. Подключается только в сборке APK (mobile/build.sh).
(() => {
  const HOLD = 430, SLIP = 12; let t = 0, at = null, eat = false;
  const drop = () => { clearTimeout(t); t = 0; at = null; };
  addEventListener('pointerdown', e => {
    eat = false; drop(); if (!e.isPrimary) return; const tip = document.getElementById('tip'), el = e.target.closest && e.target.closest('[data-tip],[title],button[aria-label]'), map = e.target.id === 'cv'; if (!el && !map) return;
    at = [e.clientX, e.clientY];
    t = setTimeout(() => { const p = at; drop(); if (!window.appHost || !p) return; if (map ? appHost.hold(...p) : el.isConnected && appHost.tip(el)) { eat = !map; if (window.DalaDisk) DalaDisk.buzz(); } }, HOLD);
  }, true);
  addEventListener('pointermove', e => { if (at && e.isPrimary && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > SLIP) drop(); }, true);
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, drop, true);
  addEventListener('click', e => { if (!eat) return; eat = false; e.stopImmediatePropagation(); e.preventDefault(); }, true); // палец показал подсказку, кнопку не нажимаем
  addEventListener('contextmenu', e => e.preventDefault(), true);
  window.appSleep = () => { if (window.appHost) appHost.sleep(); Sound.sleep(true); };
  window.appWake = () => Sound.sleep(false);
  // true — нажатие обработано, false — мы на главной, приложение можно свернуть
  window.appBack = () => {
    const net = document.getElementById('net'), start = document.getElementById('start'), tip = document.getElementById('tip'), draw = document.getElementById('draw');
    if (!tip.hidden) { tip.hidden = true; return true; } if (!draw.hidden) return true;
    if (window.appHost && appHost.game()) { appHost.back(); return true; }
    const page = !net.hidden ? net : !start.hidden ? start : null, b = page && page.querySelector('[data-back]'); if (b) { b.click(); return true; } return false;
  };
  if (!window.DalaDisk) document.addEventListener('visibilitychange', () => document.hidden ? appSleep() : appWake());
})();
