// Свои значки для дерева развития. Рисунок 48×48: заливка вполсилы + толстый контур, цвет берётся от узла.
const FIcons = (() => {
  const f = d => `<path class="t" d="${d}"/>`, s = d => `<path d="${d}"/>`, c = (x, y, r, t) => `<circle ${t ? 'class="t" ' : ''}cx="${x}" cy="${y}" r="${r}"/>`;
  const I = {
    road: f('M17 7h14l10 34H7z') + s('M17 7L7 41M31 7l10 34M24 11v5M24 22v6M24 34v6'),
    shop: f('M9 20h30v21H9z') + s('M9 22v19h30V22M6 19l5-11h26l5 11c0 6-9 6-9 0 0 6-9 6-9 0 0 6-9 6-9 0 0 6-9 6-9 0zM20 41V31h8v10'),
    factory: f('M7 41V23l11 7v-7l11 7V9h9l3 32z') + s('M7 41V23l11 7v-7l11 7V9h9l3 32zM13 35h4M23 35h4M33 35h3'),
    coin: c(24, 24, 17, 1) + c(24, 24, 17) + s('M16 17h16M16 23h16M24 23v13'),
    gears: c(24, 24, 11, 1) + c(24, 24, 11) + c(24, 24, 4) + s('M24 5v8M24 35v8M5 24h8M35 24h8M11 11l5 5M32 32l5 5M37 11l-5 5M16 32l-5 5'),
    wheat: f('M24 8c6 4 6 9 0 13-6-4-6-9 0-13z') + s('M24 43V21M24 8c6 4 6 9 0 13-6-4-6-9 0-13zM24 30c-9 1-12-4-12-9 7 0 11 3 12 9zM24 30c9 1 12-4 12-9-7 0-11 3-12 9zM24 41c-8 0-11-4-11-8 6 0 10 2 11 8zM24 41c8 0 11-4 11-8-6 0-10 2-11 8z'),
    horns: f('M24 41V27C24 9 6 9 7 21c1 9 13 8 11 0zM24 27c0-18 18-18 17-6-1 9-13 8-11 0z') + s('M24 43V27M24 27C24 9 6 9 7 21c1 9 13 8 11 0M24 27c0-18 18-18 17-6-1 9-13 8-11 0M13 43h22'),
    brick: f('M6 14h36v24H6z') + s('M6 14h36v24H6zM6 22h36M6 30h36M18 14v8M32 14v8M12 22v8M26 22v8M38 22v8M18 30v8M32 30v8'),
    shovel: f('M9 31l8-8 8 8-6 8c-4 4-12-4-10-8z') + s('M9 31l8-8 8 8-6 8c-4 4-12-4-10-8zM21 27L37 11M32 7l9 9'),
    plan: f('M10 8h28v32H10z') + s('M10 8h28v32H10zM16 15h16v10H16zM24 15v10M16 31h9M16 35h16'),
    clock: c(24, 26, 16, 1) + c(24, 26, 16) + s('M24 16v10l8 5M18 5h12M24 5v5'),
    bolt: f('M27 5L11 27h11l-2 16 17-24H26z') + s('M27 5L11 27h11l-2 16 17-24H26z'),
    drop: f('M24 6c9 11 13 18 13 24a13 13 0 01-26 0c0-6 4-13 13-24z') + s('M24 6c9 11 13 18 13 24a13 13 0 01-26 0c0-6 4-13 13-24zM17 31c0 4 3 7 7 7'),
    crane: f('M10 41h14V11H10z') + s('M13 41V7h8v34M8 41h32M13 16l8 8-8 8 8 8M13 7l28 8H21M36 15v12M32 27h8v7h-8z'),
    antenna: c(24, 17, 4, 1) + c(24, 17, 4) + s('M24 21L14 42M24 21l10 21M18 34h12M15 25a11 11 0 010-16M33 25a11 11 0 000-16M9 31a19 19 0 010-28M39 31a19 19 0 000-28'),
    wrench: f('M30 7a10 10 0 00-9 14L8 34a4 4 0 006 6l13-13a10 10 0 0014-11l-7 6-7-2-2-7z') + s('M30 7a10 10 0 00-9 14L8 34a4 4 0 006 6l13-13a10 10 0 0014-11l-7 6-7-2-2-7z'),
    cap: f('M3 18l21-9 21 9-21 9z') + s('M3 18l21-9 21 9-21 9zM12 23v11c6 6 18 6 24 0V23M45 18v14'),
    flask: f('M13 32h22l4 7c1 2 0 3-2 3H11c-2 0-3-1-2-3z') + s('M17 6h14M20 6v12L9 39c-1 2 0 3 2 3h26c2 0 3-1 2-3L28 18V6M14 31h20'),
    sprout: f('M24 25C13 27 8 19 9 11c10-1 16 5 15 14zM24 21c0-9 6-13 15-12 0 9-6 14-15 12z') + s('M24 42V21M24 25C13 27 8 19 9 11c10-1 16 5 15 14M24 21c0-9 6-13 15-12 0 9-6 14-15 12M11 42h26'),
    leaf: f('M8 40C8 18 20 8 41 7c1 22-10 33-33 33z') + s('M8 40C8 18 20 8 41 7c1 22-10 33-33 33zM8 40c8-12 15-18 24-24M18 28h10M21 24V16'),
    chip: f('M13 13h22v22H13z') + s('M13 13h22v22H13zM20 20h8v8h-8zM19 13V6M29 13V6M19 42v-7M29 42v-7M13 19H6M13 29H6M42 19h-7M42 29h-7'),
    shield: f('M24 5l16 6v12c0 10-7 16-16 20-9-4-16-10-16-20V11z') + s('M24 5l16 6v12c0 10-7 16-16 20-9-4-16-10-16-20V11zM24 31V22M24 22c0-7-9-7-8-1 0 3 5 3 4 0M24 22c0-7 9-7 8-1 0 3-5 3-4 0'),
    helmet: f('M8 31c0-13 7-21 16-21s16 8 16 21z') + s('M8 31c0-13 7-21 16-21s16 8 16 21M4 31h40v6H4zM24 10v12'),
    crate: f('M8 16h32v25H8z') + s('M8 16h32v25H8zM8 16l6-8h20l6 8M8 16l32 25M40 16L8 41'),
    flag: f('M13 8c9-4 14 6 27 1v19c-13 5-18-5-27-1z') + s('M13 44V6M13 8c9-4 14 6 27 1v19c-13 5-18-5-27-1M7 44h12'),
    tank: f('M7 29h34l-3 11H10zM15 20h16l3 9H12z') + s('M7 29h34l-3 11H10zM12 29l3-9h16l3 9M31 23h14M15 35h.1M24 35h.1M33 35h.1'),
    wall: f('M8 41V14h7v6h6v-6h6v6h6v-6h7v27z') + s('M8 41V14h7v6h6v-6h6v6h6v-6h7v27zM4 41h40M20 41V31a4 4 0 018 0v10'),
    swords: f('M7 7h8l20 22-6 6L9 15z') + s('M7 7h8l20 22-6 6L9 15zM41 7h-8L13 29l6 6 20-20zM30 40l11-11M18 40L7 29M35 35l7 7M13 35l-7 7'),
    tent: f('M6 23L24 8l18 15z') + s('M6 23L24 8l18 15zM10 23v18h28V23M10 31h28M18 23v8M30 23v8'),
    scroll: f('M12 8h25v30H12z') + s('M12 8h25v26M12 8v26M6 34h25v3a4 4 0 008 0M6 34v3a4 4 0 004 4h26M18 16h13M18 22h13M18 28h8'),
    sign: f('M10 9h22l8 6-8 6H10zM38 24H16l-8 6 8 6h22z') + s('M10 9h22l8 6-8 6H10zM38 24H16l-8 6 8 6h22zM24 36v8M24 21v3M24 4v5'),
    dombra: c(17, 31, 11, 1) + s('M25 23L40 8M37 5l6 6M17 20a11 11 0 1011 11c0-6-5-11-11-11zM13 35l8-8') + c(17, 31, 2),
    pylon: f('M19 8h10l8 35H11z') + s('M11 43L19 7h10l8 36M7 15h34M11 24h26M17 24l16 13M31 24L15 37'),
    eye: f('M4 24c10-17 30-17 40 0-10 17-30 17-40 0z') + s('M4 24c10-17 30-17 40 0-10 17-30 17-40 0z') + c(24, 24, 7) + c(24, 24, 2),
    dove: f('M9 27c6 12 21 13 27 0l7-7-9-1c-3-6-10-4-10 3L13 9c-3 8-2 14 2 17z') + s('M9 27c6 12 21 13 27 0l7-7-9-1c-3-6-10-4-10 3L13 9c-3 8-2 14 2 17zM9 27l-5 8 11-2M20 39v4M28 38v5'),
    tap: f('M8 16h19a9 9 0 019 9v4h-9v-4H8z') + s('M8 16h19a9 9 0 019 9v4h-9v-4H8M18 16V8M12 8h12M31 36c4 5 4 8 0 8s-4-3 0-8z'),
    book: f('M24 13C18 8 11 8 5 10v28c6-2 13-2 19 3 6-5 13-5 19-3V10c-6-2-13-2-19 3z') + s('M24 13C18 8 11 8 5 10v28c6-2 13-2 19 3 6-5 13-5 19-3V10c-6-2-13-2-19 3zM24 13v28M11 18h7M11 25h7M30 18h7M30 25h7'),
    tree: f('M24 5c9 0 13 7 11 12 8 4 5 17-5 16H18c-10 1-13-12-5-16-2-5 2-12 11-12z') + s('M24 5c9 0 13 7 11 12 8 4 5 17-5 16H18c-10 1-13-12-5-16-2-5 2-12 11-12zM24 43V22M24 29l6-6M24 25l-6-6M15 43h18'),
    shanyrak: c(24, 24, 18, 1) + c(24, 24, 18) + c(24, 24, 11) + s('M13 24h22M24 13v22M15 17c6 3 12 3 18 0M15 31c6-3 12-3 18 0M24 3v3M24 42v3M3 24h3M42 24h3'),
    cross: f('M18 6h12v12h12v12H30v12H18V30H6V18h12z') + s('M18 6h12v12h12v12H30v12H18V30H6V18h12z'),
    ball: c(24, 24, 17, 1) + c(24, 24, 17) + s('M24 15l9 6-3 11H18l-3-11zM24 15V7M33 21l7-3M30 32l5 7M18 32l-5 7M15 21l-7-3'),
    yurt: f('M7 24c4-9 10-14 17-14s13 5 17 14v17H7z') + s('M7 24c4-9 10-14 17-14s13 5 17 14v17H7zM7 24h34M19 41V30h10v11M20 10l2-5h4l2 5M13 24v17M35 24v17'),
    city: f('M19 9h11v32H19z') + s('M5 41h38M9 41V23h10M19 41V9h11v32M30 19h9v22M23 15h3M23 22h3M23 29h3M13 29h2M13 35h2M34 26h1M34 33h1'),
    flame: f('M24 4c2 9 13 14 13 25a13 13 0 01-26 0c0-6 3-10 6-13 0 5 2 7 4 7-2-8 0-14 3-19z') + s('M24 4c2 9 13 14 13 25a13 13 0 01-26 0c0-6 3-10 6-13 0 5 2 7 4 7-2-8 0-14 3-19zM24 41c-4 0-6-3-6-6s3-5 6-10c3 5 6 7 6 10s-2 6-6 6z'),
    mountain: f('M3 40L18 12l9 16 5-8 13 20z') + s('M3 40L18 12l9 16 5-8 13 20zM13 22l5 4 5-3') + c(37, 10, 4),
    wind: f('M24 21L21 4c6 0 9 6 3 17zM26 23l15 9c-3 5-10 5-15-9zM22 23L7 32c-3-5 1-10 15-9z') + s('M24 21L21 4c6 0 9 6 3 17M26 23l15 9c-3 5-10 5-15-9M22 23L7 32c-3-5 1-10 15-9M24 26l-3 18M24 26l3 18') + c(24, 22, 3),
    train: f('M12 8h24v27H12z') + s('M14 6h20a3 3 0 013 3v23a4 4 0 01-4 4H15a4 4 0 01-4-4V9a3 3 0 013-3zM11 22h26M17 29h.1M31 29h.1M17 36l-6 8M31 36l6 8M18 12h12'),
    apple: f('M24 15c11-8 20 3 15 15-4 10-9 15-15 11-6 4-11-1-15-11-5-12 4-23 15-15z') + s('M24 15c11-8 20 3 15 15-4 10-9 15-15 11-6 4-11-1-15-11-5-12 4-23 15-15zM24 15c0-5 1-8 5-11M24 11c-3-5-7-5-10-4 1 4 5 6 10 4'),
    dome: f('M11 24c0-9 8-10 13-18 5 8 13 9 13 18z') + s('M11 24c0-9 8-10 13-18 5 8 13 9 13 18zM8 24h32M11 24v17h26V24M19 41v-7a5 5 0 0110 0v7M24 6V3'),
    rig: f('M17 41L24 8l7 33z') + s('M15 42L24 6l9 36M19 26h10M17 34h14M19 26l12 8M29 26l-12 8M7 42h34M24 6h8v7'),
    ship: f('M6 30h36l-6 11H12z') + s('M6 30h36l-6 11H12zM12 30V20h24v10M20 20v-8h10v8M25 12V6M4 45c4-3 7-3 10 0s7 3 10 0 7-3 10 0 7 3 10 0'),
    fish: f('M6 24c7-13 22-13 29 0-7 13-22 13-29 0z') + s('M6 24c7-13 22-13 29 0-7 13-22 13-29 0zM35 24l9-9v18zM13 21h.1M22 16c-3 5-3 11 0 16'),
    sun: c(24, 24, 9, 1) + c(24, 24, 9) + s('M24 4v7M24 37v7M4 24h7M37 24h7M10 10l5 5M33 33l5 5M38 10l-5 5M15 33l-5 5'),
    atom: c(24, 24, 5, 1) + c(24, 24, 4) + '<ellipse cx="24" cy="24" rx="20" ry="8"/><ellipse cx="24" cy="24" rx="20" ry="8" transform="rotate(60 24 24)"/><ellipse cx="24" cy="24" rx="20" ry="8" transform="rotate(120 24 24)"/>',
    ore: f('M10 30l7-17 13-5 10 14-5 18H17z') + s('M10 30l7-17 13-5 10 14-5 18H17zM17 13l7 13 16-4M24 26l-7 14M24 26l11 14'),
    cow: f('M14 17h20l-3 18c-2 9-12 9-14 0z') + s('M14 17h20l-3 18c-2 9-12 9-14 0zM14 19C7 19 5 13 8 7c2 6 6 6 10 10M34 19c7 0 9-6 6-12-2 6-6 6-10 10M20 25h.1M28 25h.1M21 35h.1M27 35h.1'),
    horse: f('M15 42c0-11 3-14 9-17l-9 3-6-5 13-13V4l7 6c9 4 12 16 9 32z') + s('M15 42c0-11 3-14 9-17l-9 3-6-5 13-13V4l7 6c9 4 12 16 9 32zM23 16h.1M30 16c5 6 6 14 4 22'),
    gate: f('M7 41V18h9v23zM32 41V18h9v23z') + s('M7 41V18h9v23M32 41V18h9v23M4 41h40M5 18c5-12 33-12 38 0M16 41V29c0-10 16-10 16 0v12'),
    bridge: f('M4 30c10-18 30-18 40 0h-7c-6-9-20-9-26 0z') + s('M4 30c10-18 30-18 40 0M4 30h40M11 30V21M18 30V17M24 30V16M30 30V17M37 30V21M4 30v9M44 30v9M10 42c4-3 7-3 10 0s7 3 10 0 7-3 9 0'),
    people: c(24, 14, 7, 1) + c(24, 14, 7) + s('M12 41c0-10 5-16 12-16s12 6 12 16zM10 24a5 5 0 110-10M38 24a5 5 0 100-10M4 37c0-6 3-9 7-9M44 37c0-6-3-9-7-9'),
    star: f('M24 5l6 12 13 2-9 9 2 14-12-7-12 7 2-14-9-9 13-2z') + s('M24 5l6 12 13 2-9 9 2 14-12-7-12 7 2-14-9-9 13-2z')
  };
  // какой значок у какого шага: общие ветки по порядку, затем свой путь каждой области (5 + 3)
  const COMMON = { e: 'road shop factory coin gears wheat horns', b: 'brick shovel plan clock bolt drop crane', n: 'antenna wrench cap flask sprout leaf chip', a: 'shield helmet crate flag tank wall swords', d: 'tent scroll sign dombra pylon eye dove', s: 'tap book tree shanyrak cross ball yurt' };
  const OWN = {
    akm: 'city flame wheat cap shanyrak mountain wind train', alm: 'city leaf coin chip people apple train shield', trk: 'dome drop city shovel swords people sprout train',
    aty: 'rig flask ship fish coin fish flame ship', man: 'tap ship rig sun sign atom ship wall', zko: 'rig flame bolt ship gate wrench sprout tent',
    akt: 'ore factory rig tank train wind wheat cross', kos: 'sprout ore factory people wheat tent wheat tank', sko: 'wheat cow factory yurt shield tree chip drop',
    pav: 'bolt leaf ore chip pylon wheat crane mountain', kar: 'helmet ore tank factory sign cross ore tank', uly: 'ore flag drop rocket shanyrak yurt sun coin',
    vko: 'drop rocket swords mountain wall horse atom gate', aba: 'book factory leaf ore bridge atom wheat dombra', zhm: 'sprout wind dome flask sign mountain atom shield',
    zht: 'drop train sprout sun gate apple bolt horse', kyz: 'drop wheat rocket flask star cross tree sign'
  };
  I.rocket = f('M24 4c9 7 11 18 7 29H17C13 22 15 11 24 4z') + s('M24 4c9 7 11 18 7 29H17C13 22 15 11 24 4zM17 25l-8 8v8l9-6M31 25l8 8v8l-9-6M21 38l3 6 3-6') + c(24, 18, 4);
  // области, выросшие из районов: пять шагов по типу района и три общих
  const TYPE = { people: 'city road dome factory star', farm: 'sprout drop road gears wheat', herd: 'cow drop tent factory horse', water: 'drop fish road factory ship', oil: 'rig yurt road gears flame', coal: 'bolt yurt train factory pylon', metal: 'ore yurt train factory helmet', uran: 'ore cross flask factory atom', space: 'road city cap factory rocket', trade: 'gate yurt shop factory train', nature: 'road tent tree wrench mountain' };
  const BRANCH = { e: 'coin', b: 'crane', n: 'flask', a: 'shield', d: 'dove', s: 'people', own: 'shanyrak' };
  const key = (region, F) => F.br !== 'own' ? COMMON[F.br].split(' ')[+F.id.slice(1) - 1] : (OWN[region] || TYPE[DATA.districts.find(d => 'd' + d.id === region).type] + ' yurt coin shield').split(' ')[+F.id.slice(1) - 1 + (F.own === 2 ? 5 : 0)];
  const svg = k => `<svg class="fi" viewBox="0 0 48 48" aria-hidden="true">${I[k] || I.horns}</svg>`;
  return { svg, of: (region, F) => svg(key(region, F)), branch: k => svg(BRANCH[k]), key, step: (type, n) => svg(TYPE[type].split(' ')[n]), has: k => !!I[k] };
})();
if (typeof module !== 'undefined') module.exports = FIcons;
