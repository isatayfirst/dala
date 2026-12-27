// 3D-прототип карты «Дала: битва областей» — настольная диорама из казахского войлока.
// Единственный глобальный объект: window.Proto3D.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const TOP_Y = 8.0; // Высота верхней поверхности войлочного лоскута над столом (Y = 0)
const WATER_Y = 2.0; // Высота поверхности моря и озёр

const TERRAIN_NAMES = {
  s: 'Степь',
  f: 'Лесостепь',
  d: 'Пустыня',
  h: 'Полупустыня',
  m: 'Горы',
  r: 'Речная долина',
  c: 'Большой город'
};

const BUILDING_NAMES = {
  farm: 'Ферма',
  aqua: 'Водовод',
  tec: 'ТЭЦ',
  green: 'Ветер и солнце',
  aes: 'АЭС',
  fact: 'Завод',
  mine: 'Рудник',
  oil: 'Промысел',
  home: 'Жильё и школы',
  uni: 'Университет и IT',
  road: 'Дороги',
  base: 'Военная база'
};

const BUILDING_ORDER = [
  'farm', 'aqua', 'tec', 'green', 'aes', 'fact',
  'mine', 'oil', 'home', 'uni', 'road', 'base'
];

const RES_NAMES = [
  ['food', 'Еда'],
  ['water', 'Вода'],
  ['oil', 'Нефть'],
  ['coal', 'Уголь'],
  ['metal', 'Металл'],
  ['uran', 'Уран']
];

// Детерминированный 32-битный хеш строки (FNV-1a) для получения seed из id района.
function hashString(str) {
  let h = 2166136261 >>> 0;
  const s = String(str);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Детерминированный ГПСЧ mulberry32; ждёт 32-битное целое seed и возвращает функцию () => [0, 1).
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Приглушает цвет области на ~10% к тёплому войлочному серому (#a9a296).
function muteRegionColor(hex, amount = 0.10) {
  const c = new THREE.Color(hex);
  const warmGray = new THREE.Color('#a9a296');
  c.lerp(warmGray, amount);
  return c;
}

// Плавный шаг Эрмита для мягких переходов.
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)));
  return t * t * (3 - 2 * t);
}

// Кривая отскока для посадки крыши сверху в конце стройки.
function easeOutBounce(x) {
  const n1 = 7.5625;
  const d1 = 2.75;
  let t = Math.max(0, Math.min(1, x));
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) { t -= 1.5 / d1; return n1 * t * t + 0.75; }
  if (t < 2.5 / d1) { t -= 2.25 / d1; return n1 * t * t + 0.9375; }
  t -= 2.625 / d1;
  return n1 * t * t + 0.984375;
}

// Записывает вертексный цвет во все вершины BufferGeometry и удаляет UV/индексы для совместимости при mergeGeometries.
function paintGeo(geo, hexOrColor) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.deleteAttribute('uv1');
  const col = hexOrColor instanceof THREE.Color ? hexOrColor : new THREE.Color(hexOrColor);
  const count = g.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!g.attributes.normal) g.computeVertexNormals();
  return g;
}

// Знаковая площадь 2D-контура [[x, y], ...].
function signedArea2D(pts) {
  let a = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % n];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a * 0.5;
}

// Проверка «точка внутри 2D-кольца» (алгоритм луча).
function pointInRing2D(px, py, ring) {
  let inside = false;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];
    if (((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi)) {
      inside = !inside;
    }
  }
  return inside;
}

// Минимальное расстояние от точки (px, py) до рёбер кольца.
function distToRingEdges2D(px, py, ring) {
  let minD2 = Infinity;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const ax = ring[i][0], ay = ring[i][1];
    const bx = ring[(i + 1) % n][0], by = ring[(i + 1) % n][1];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 1e-8 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t - px;
    const cy = ay + dy * t - py;
    const d2 = cx * cx + cy * cy;
    if (d2 < minD2) minD2 = d2;
  }
  return Math.sqrt(minD2);
}

// Очищает кольцо от подряд идущих совпадающих точек.
function cleanRingPoints(rawRing) {
  const out = [];
  for (let i = 0; i < rawRing.length; i++) {
    const p = rawRing[i];
    if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 0.05) {
      out.push([p[0], p[1]]);
    }
  }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 0.08) {
    out.pop();
  }
  return out;
}

// Мягко срезает сверхузкие углы (< minDeg), чтобы фаска ExtrudeGeometry не давала шипов и самопересечений.
function chamferAcuteCorners(ring, minDeg = 27, cutDist = 1.6) {
  if (ring.length < 4) return ring;
  const cosLimit = Math.cos((minDeg * Math.PI) / 180);
  const res = [];
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const p0 = ring[(i - 1 + n) % n];
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
    const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 > 0.2 && l2 > 0.2) {
      const cosA = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (cosA > cosLimit) {
        const d1 = Math.min(cutDist, l1 * 0.3);
        const d2 = Math.min(cutDist, l2 * 0.3);
        res.push([p1[0] + (v1x / l1) * d1, p1[1] + (v1y / l1) * d1]);
        res.push([p1[0] + (v2x / l2) * d2, p1[1] + (v2y / l2) * d2]);
        continue;
      }
    }
    res.push(p1);
  }
  return res;
}

// Проверяет, лежит ли точка (x, z) строго внутри района (внутри внешнего кольца, вне дыр-анклавов и не ближе margin к краю).
function isPointInsideDistrict(distMeta, x, z, margin = 0) {
  let inOuter = false;
  for (const outer of distMeta.outerRings) {
    if (pointInRing2D(x, z, outer)) {
      inOuter = true;
      if (margin > 0 && distToRingEdges2D(x, z, outer) < margin) return false;
      break;
    }
  }
  if (!inOuter) return false;
  for (const hole of distMeta.holeRings) {
    if (pointInRing2D(x, z, hole)) return false;
    if (margin > 0 && distToRingEdges2D(x, z, hole) < margin) return false;
  }
  return true;
}

// Шум мягких барханов-складок для пустынных районов (детерминированный тригонометрический FBM).
function duneHeightAt(x, z, seedOffset) {
  const s = (seedOffset % 997) * 0.013;
  const w1 = Math.sin(x * 0.048 + z * 0.024 + s * 6.1);
  const w2 = Math.sin(x * 0.021 - z * 0.056 + s * 3.7 + Math.cos(x * 0.032) * 0.7);
  const w3 = Math.cos((x + z) * 0.075 + s * 11.3) * 0.4;
  return (w1 * 0.5 + w2 * 0.4 + w3 * 0.25) * 1.65;
}

// Шейдер пост-обработки: миниатюрный tilt-shift при приближении и мягкая виньетка краёв стола.
const TiltShiftVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTiltAmount: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1280, 720) }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTiltAmount;
    uniform vec2 uResolution;
    varying vec2 vUv;

    void main() {
      float edgeY = smoothstep(0.24, 0.50, abs(vUv.y - 0.50));
      float blurPx = edgeY * uTiltAmount * 4.5;
      vec4 col = texture2D(tDiffuse, vUv);

      if (blurPx > 0.08) {
        vec2 texel = blurPx / uResolution;
        vec4 acc = col * 0.22;
        acc += texture2D(tDiffuse, vUv + vec2(-texel.x,  0.0)) * 0.13;
        acc += texture2D(tDiffuse, vUv + vec2( texel.x,  0.0)) * 0.13;
        acc += texture2D(tDiffuse, vUv + vec2( 0.0, -texel.y)) * 0.13;
        acc += texture2D(tDiffuse, vUv + vec2( 0.0,  texel.y)) * 0.13;
        acc += texture2D(tDiffuse, vUv + vec2(-texel.x * 0.8, -texel.y * 0.8)) * 0.065;
        acc += texture2D(tDiffuse, vUv + vec2( texel.x * 0.8, -texel.y * 0.8)) * 0.065;
        acc += texture2D(tDiffuse, vUv + vec2(-texel.x * 0.8,  texel.y * 0.8)) * 0.065;
        acc += texture2D(tDiffuse, vUv + vec2( texel.x * 0.8,  texel.y * 0.8)) * 0.065;
        col = acc;
      }

      vec2 centered = (vUv - 0.5) * vec2(1.05, 1.15);
      float vig = 1.0 - smoothstep(0.46, 0.92, length(centered)) * 0.34;
      gl_FragColor = vec4(col.rgb * vig, col.a);
    }
  `
};

// ============================================================================
// ПРОЦЕДУРНЫЕ ТЕКСТУРЫ ВОЙЛОКА, ВИТОГО ШНУРА, АТЛАСА ВОДЫ И СТОЛА
// ============================================================================

// Генерирует бесшовную текстуру войлока 512x512 (тысячи изогнутых волокон), карту нормалей и карту шероховатости.
function createProceduralFeltTextures(maxAnisotropy = 4) {
  const S = 512;
  const rnd = mulberry32(hashString('kazakh_syrmak_felt_v1'));

  const hCanvas = document.createElement('canvas');
  hCanvas.width = S;
  hCanvas.height = S;
  const hx = hCanvas.getContext('2d');

  // Мягкая облачная подложка валяной шерсти
  hx.fillStyle = 'rgb(128,128,128)';
  hx.fillRect(0, 0, S, S);
  for (let i = 0; i < 420; i++) {
    const cx = rnd() * S;
    const cy = rnd() * S;
    const r = 14 + rnd() * 28;
    const bright = rnd() < 0.5 ? 152 : 104;
    const alpha = 0.05 + rnd() * 0.06;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (cx + ox < -r || cx + ox > S + r || cy + oy < -r || cy + oy > S + r) continue;
        const g = hx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, r);
        g.addColorStop(0, `rgba(${bright},${bright},${bright},${alpha})`);
        g.addColorStop(1, `rgba(${bright},${bright},${bright},0)`);
        hx.fillStyle = g;
        hx.beginPath();
        hx.arc(cx + ox, cy + oy, r, 0, Math.PI * 2);
        hx.fill();
      }
    }
  }

  // Тысячи коротких изогнутых волокон (светлых и тёмных) с бесшовным переносом по краям
  hx.lineCap = 'round';
  const fiberCount = 7200;
  for (let i = 0; i < fiberCount; i++) {
    const x0 = rnd() * S;
    const y0 = rnd() * S;
    const ang = rnd() * Math.PI * 2;
    const len = 5 + rnd() * 14;
    const bend = (rnd() - 0.5) * 1.4;
    const x1 = x0 + Math.cos(ang) * (len * 0.55);
    const y1 = y0 + Math.sin(ang) * (len * 0.55);
    const x2 = x0 + Math.cos(ang + bend) * len;
    const y2 = y0 + Math.sin(ang + bend) * len;
    const isLight = rnd() < 0.52;
    const lum = isLight ? Math.round(175 + rnd() * 75) : Math.round(35 + rnd() * 65);
    const alpha = 0.14 + rnd() * 0.24;
    hx.strokeStyle = `rgba(${lum},${lum},${lum},${alpha.toFixed(3)})`;
    hx.lineWidth = 0.7 + rnd() * 1.25;

    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        if (x0 + ox < -20 || x0 + ox > S + 20 || y0 + oy < -20 || y0 + oy > S + 20) continue;
        hx.beginPath();
        hx.moveTo(x0 + ox, y0 + oy);
        hx.quadraticCurveTo(x1 + ox, y1 + oy, x2 + ox, y2 + oy);
        hx.stroke();
      }
    }
  }

  // Извлекаем карту высот и строим карту нормалей (фильтр Собеля по модулю 512) + шероховатость + тонкий альбедо-ворс
  const src = hx.getImageData(0, 0, S, S).data;
  const hMap = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) hMap[i] = src[i * 4] / 255;

  const normData = new Uint8Array(S * S * 4);
  const roughData = new Uint8Array(S * S * 4);
  const albedoData = new Uint8Array(S * S * 4);
  const strength = 2.6;

  const at = (x, y) => hMap[((y + S) % S) * S + ((x + S) % S)];

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const tl = at(x - 1, y - 1), t = at(x, y - 1), tr = at(x + 1, y - 1);
      const l = at(x - 1, y), c = at(x, y), r = at(x + 1, y);
      const bl = at(x - 1, y + 1), b = at(x, y + 1), br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;

      const idx = (y * S + x) * 4;
      normData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normData[idx + 3] = 255;

      const rv = Math.max(195, Math.min(252, Math.round(230 + (0.5 - c) * 55)));
      roughData[idx] = rv;
      roughData[idx + 1] = rv;
      roughData[idx + 2] = rv;
      roughData[idx + 3] = 255;

      // Мягкая модуляция яркости волокон (228..255), чтобы ворс читался и в диффузе при приближении
      const av = Math.max(216, Math.min(255, Math.round(240 + (c - 0.5) * 46)));
      albedoData[idx] = av;
      albedoData[idx + 1] = Math.max(214, av - 1);
      albedoData[idx + 2] = Math.max(210, av - 3);
      albedoData[idx + 3] = 255;
    }
  }

  const setupTex = (tex, isSRGB = false) => {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    if (isSRGB) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const normalMap = setupTex(new THREE.DataTexture(normData, S, S, THREE.RGBAFormat));
  const roughnessMap = setupTex(new THREE.DataTexture(roughData, S, S, THREE.RGBAFormat));
  const fiberMap = setupTex(new THREE.DataTexture(albedoData, S, S, THREE.RGBAFormat), true);

  // В ExtrudeGeometry мировые UV измеряются в единицах сцены -> тайл ~46 ед. даёт чёткий ворс вблизи без ряби вдали
  normalMap.repeat.set(1 / 46, 1 / 46);
  roughnessMap.repeat.set(1 / 46, 1 / 46);
  fiberMap.repeat.set(1 / 46, 1 / 46);

  return { normalMap, roughnessMap, fiberMap };
}

// Генерирует спиральную карту нормалей и текстуру для витого шнура границ областей.
function createTwistedCordTextures(maxAnisotropy = 4) {
  const S = 128;
  const norm = new Uint8Array(S * S * 4);
  const col = new Uint8Array(S * S * 4);
  const strands = 3;

  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const u = x / S;
      const v = y / S;
      const phase = (u * 2.0 + v * strands) * Math.PI * 2;
      const groove = Math.cos(phase);
      const slope = -Math.sin(phase);

      let nx = slope * 0.55;
      let ny = slope * 0.72;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const i = (y * S + x) * 4;

      norm[i] = Math.round(((nx * inv) * 0.5 + 0.5) * 255);
      norm[i + 1] = Math.round(((ny * inv) * 0.5 + 0.5) * 255);
      norm[i + 2] = Math.round(((nz * inv) * 0.5 + 0.5) * 255);
      norm[i + 3] = 255;

      const shade = Math.round(226 + groove * 26);
      col[i] = shade;
      col[i + 1] = Math.max(200, shade - 3);
      col[i + 2] = Math.max(195, shade - 9);
      col[i + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(norm, S, S, THREE.RGBAFormat);
  const albedoMap = new THREE.DataTexture(col, S, S, THREE.RGBAFormat);
  for (const t of [normalMap, albedoMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(8, maxAnisotropy);
    t.needsUpdate = true;
  }
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  return { normalMap, albedoMap };
}

// Генерирует текстуру атласной речной ленты со светлой кромкой и продольным переливом нитей.
function createRiverRibbonTexture(maxAnisotropy = 4) {
  const W = 256, H = 64;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const cx = cv.getContext('2d');
  const rnd = mulberry32(hashString('river_satin_ribbon'));

  const grad = cx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, '#9ad0dc');
  grad.addColorStop(0.14, '#6aa7b8');
  grad.addColorStop(0.5, '#7cbacf');
  grad.addColorStop(0.86, '#639fb0');
  grad.addColorStop(1.0, '#9ad0dc');
  cx.fillStyle = grad;
  cx.fillRect(0, 0, W, H);

  // Мягкие продольные переливы шёлковых нитей для заметного течения при сдвиге UV
  for (let i = 0; i < 95; i++) {
    const x = rnd() * W;
    const y = 6 + rnd() * (H - 12);
    const len = 26 + rnd() * 56;
    const a = 0.08 + rnd() * 0.16;
    cx.strokeStyle = rnd() < 0.65 ? `rgba(235,250,255,${a})` : `rgba(38,88,104,${a * 0.8})`;
    cx.lineWidth = 1.1 + rnd() * 1.8;
    cx.beginPath();
    cx.moveTo(x - W, y);
    cx.lineTo(x - W + len, y);
    cx.moveTo(x, y);
    cx.lineTo(x + len, y);
    cx.moveTo(x + W, y);
    cx.lineTo(x + W + len, y);
    cx.stroke();
  }

  // Пунктирная строчка по кромкам атласной ленты
  cx.strokeStyle = 'rgba(244,248,246,0.55)';
  cx.lineWidth = 1.5;
  cx.setLineDash([8, 6]);
  cx.beginPath();
  cx.moveTo(0, 4); cx.lineTo(W, 4);
  cx.moveTo(0, H - 4); cx.lineTo(W, H - 4);
  cx.stroke();

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

// Генерирует текстуру тёмного деревянного стола с мягким переплетением волокон.
function createTableWoodTexture(maxAnisotropy = 4) {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S;
  cv.height = S;
  const cx = cv.getContext('2d');
  const rnd = mulberry32(hashString('walnut_table_cloth'));

  cx.fillStyle = '#211a16';
  cx.fillRect(0, 0, S, S);

  // Тёплые доски тёмного ореха
  const planks = 6;
  const ph = S / planks;
  for (let p = 0; p < planks; p++) {
    const y0 = p * ph;
    const tone = Math.round(28 + (rnd() - 0.5) * 7);
    cx.fillStyle = `rgb(${tone + 8}, ${tone + 1}, ${tone - 3})`;
    cx.fillRect(0, y0, S, ph - 1.5);
    cx.fillStyle = 'rgba(10, 7, 5, 0.55)';
    cx.fillRect(0, y0 + ph - 1.5, S, 1.5);

    for (let g = 0; g < 46; g++) {
      const gy = y0 + 2 + rnd() * (ph - 4);
      const alpha = 0.04 + rnd() * 0.07;
      cx.strokeStyle = rnd() < 0.5 ? `rgba(62,46,36,${alpha})` : `rgba(14,10,8,${alpha})`;
      cx.lineWidth = 0.8 + rnd() * 2.2;
      cx.beginPath();
      cx.moveTo(0, gy);
      cx.bezierCurveTo(S * 0.33, gy + (rnd() - 0.5) * 5, S * 0.66, gy + (rnd() - 0.5) * 5, S, gy);
      cx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

// Генерирует тонкую тканевую карту нормалей для гладкой воды (море и озёра).
function createSilkClothNormalMap(maxAnisotropy = 4) {
  const S = 128;
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const wx = Math.sin((x / S) * Math.PI * 32) * 0.14 + Math.sin((x / S) * Math.PI * 4 + (y / S) * Math.PI * 2) * 0.12;
      const wy = Math.sin((y / S) * Math.PI * 32) * 0.14 + Math.cos((y / S) * Math.PI * 4) * 0.10;
      const inv = 1 / Math.hypot(wx, wy, 1);
      const i = (y * S + x) * 4;
      data[i] = Math.round(((wx * inv) * 0.5 + 0.5) * 255);
      data[i + 1] = Math.round(((wy * inv) * 0.5 + 0.5) * 255);
      data[i + 2] = Math.round((inv * 0.5 + 0.5) * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / 28, 1 / 28);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// СОЗДАНИЕ МАТЕРИАЛА ЛОСКУТА С ШЕЙДЕРОМ РАДИАЛЬНОГО ВПИТЫВАНИЯ ЦВЕТА И БЛИКА
// ============================================================================

// Создаёт MeshPhysicalMaterial войлока с поддержкой шейдера захвата района (onBeforeCompile) и подсветки при наведении.
function createDistrictFeltMaterial(baseColor, feltTextures) {
  const uniforms = {
    uOldColor: { value: baseColor.clone() },
    uNewColor: { value: baseColor.clone() },
    uCaptureCenter: { value: new THREE.Vector2(0, 0) },
    uCaptureRadius: { value: 0.0 },
    uCaptureActive: { value: 0.0 },
    uHoverBright: { value: 0.0 }
  };

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: feltTextures.fiberMap,
    normalMap: feltTextures.normalMap,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughnessMap: feltTextures.roughnessMap,
    roughness: 0.90,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.80,
    sheenColor: new THREE.Color('#fff5e4'),
    vertexColors: true
  });

  mat.userData.uniforms = uniforms;
  mat.customProgramCacheKey = () => 'dala_felt_district_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOldColor = uniforms.uOldColor;
    shader.uniforms.uNewColor = uniforms.uNewColor;
    shader.uniforms.uCaptureCenter = uniforms.uCaptureCenter;
    shader.uniforms.uCaptureRadius = uniforms.uCaptureRadius;
    shader.uniforms.uCaptureActive = uniforms.uCaptureActive;
    shader.uniforms.uHoverBright = uniforms.uHoverBright;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec2 vWorldXZ;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 dalaWorldPos = modelMatrix * vec4(transformed, 1.0);
         vWorldXZ = dalaWorldPos.xz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform vec3 uOldColor;
         uniform vec3 uNewColor;
         uniform vec2 uCaptureCenter;
         uniform float uCaptureRadius;
         uniform float uCaptureActive;
         uniform float uHoverBright;
         varying vec2 vWorldXZ;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec3 patchCol = uNewColor;
         float rimGlow = 0.0;
         if (uCaptureActive > 0.5) {
           float fiberWobble = sin(vWorldXZ.x * 0.28) * cos(vWorldXZ.y * 0.28) * 3.2;
           float distC = length(vWorldXZ - uCaptureCenter) + fiberWobble;
           float mask = 1.0 - smoothstep(uCaptureRadius - 7.5, uCaptureRadius + 2.5, distC);
           patchCol = mix(uOldColor, uNewColor, mask);
           rimGlow = exp(-pow((distC - uCaptureRadius) / 5.5, 2.0));
         }
         patchCol = patchCol * (1.0 + uHoverBright) + vec3(uHoverBright * 0.16);
         patchCol += vec3(1.0, 0.80, 0.30) * (rimGlow * 0.72);
         diffuseColor.rgb *= patchCol;`
      );
  };

  return mat;
}

// Создаёт материал фетра/дерева для зданий с локальным отсечением по высоте во время стройки (0.55–0.90).
function createBuildingClipMaterial(feltTextures) {
  const uniforms = {
    uClipY: { value: 999.0 },
    uKnittingBand: { value: 0.0 }
  };

  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
    sheen: 0.65,
    sheenRoughness: 0.82,
    sheenColor: new THREE.Color('#fff5e6'),
    normalMap: feltTextures ? feltTextures.normalMap : null,
    normalScale: new THREE.Vector2(0.24, 0.24),
    vertexColors: true,
    side: THREE.DoubleSide
  });

  mat.userData.uniforms = uniforms;
  mat.customProgramCacheKey = () => 'dala_building_clip_v1';

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uClipY = uniforms.uClipY;
    shader.uniforms.uKnittingBand = uniforms.uKnittingBand;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vLocalBuildY;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vLocalBuildY = position.y;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uClipY;
         uniform float uKnittingBand;
         varying float vLocalBuildY;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
         if (vLocalBuildY > uClipY) discard;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         if (uKnittingBand > 0.5 && (uClipY - vLocalBuildY) < 0.55) {
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.93, 0.82), 0.65);
         }`
      );
  };

  return mat;
}

// ============================================================================
// ГЕОМЕТРИЯ РЕЛЬЕФА, ВОДЫ И СТОЛА: buildTerrain
// ============================================================================

// Подразделяет крупные треугольники верхней грани лоскута без Т-стыков для мягких дюн и запечённого AO.
function subdivideTopCapGeometry(nonIndexedGeo, maxEdgeLen = 28, passes = 3) {
  let pos = Array.from(nonIndexedGeo.attributes.position.array);

  for (let pass = 0; pass < passes; pass++) {
    const nextPos = [];
    let splits = 0;
    for (let i = 0; i < pos.length; i += 9) {
      const ax = pos[i], ay = pos[i + 1], az = pos[i + 2];
      const bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5];
      const cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];

      const isTop = ay >= TOP_Y - 0.04 && by >= TOP_Y - 0.04 && cy >= TOP_Y - 0.04;
      if (!isTop) {
        nextPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        continue;
      }

      const dab = Math.hypot(bx - ax, bz - az) > maxEdgeLen;
      const dbc = Math.hypot(cx - bx, cz - bz) > maxEdgeLen;
      const dca = Math.hypot(ax - cx, az - cz) > maxEdgeLen;
      const cnt = (dab ? 1 : 0) + (dbc ? 1 : 0) + (dca ? 1 : 0);

      if (cnt === 0) {
        nextPos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
        continue;
      }
      splits++;
      const mab = [(ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5];
      const mbc = [(bx + cx) * 0.5, (by + cy) * 0.5, (bz + cz) * 0.5];
      const mca = [(cx + ax) * 0.5, (cy + ay) * 0.5, (cz + az) * 0.5];

      const pushTri = (p1, p2, p3) => nextPos.push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2]);
      const A = [ax, ay, az], B = [bx, by, bz], C = [cx, cy, cz];

      if (cnt === 3) {
        pushTri(A, mab, mca);
        pushTri(mab, B, mbc);
        pushTri(mca, mbc, C);
        pushTri(mab, mbc, mca);
      } else if (cnt === 1) {
        if (dab) { pushTri(A, mab, C); pushTri(mab, B, C); }
        else if (dbc) { pushTri(A, B, mbc); pushTri(A, mbc, C); }
        else { pushTri(A, B, mca); pushTri(mca, B, C); }
      } else {
        if (!dca) { pushTri(mab, B, mbc); pushTri(A, mab, mbc); pushTri(A, mbc, C); }
        else if (!dab) { pushTri(mbc, C, mca); pushTri(A, B, mbc); pushTri(A, mbc, mca); }
        else { pushTri(mca, A, mab); pushTri(mca, mab, B); pushTri(mca, B, C); }
      }
    }
    pos = nextPos;
    if (!splits) break;
  }

  const out = new THREE.BufferGeometry();
  const posArr = new Float32Array(pos);
  out.setAttribute('position', new THREE.BufferAttribute(posArr, 3));

  // Восстанавливаем мировые UV (X, Z) для бесшовного наложения текстуры ворса войлока
  const vCount = posArr.length / 3;
  const uvs = new Float32Array(vCount * 2);
  for (let i = 0; i < vCount; i++) {
    uvs[i * 2] = posArr[i * 3];
    uvs[i * 2 + 1] = posArr[i * 3 + 2];
  }
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.computeVertexNormals();
  return out;
}

// Строит 3D-рельеф всех районов, украшения местности (s/f/d/h/m/r/c), воду (море, озёра, реки) и стол.
// Ждёт объект данных proto-data.json, текстуры и ссылку на состояние сцены.
function buildTerrain(data, textures, state) {
  const root = new THREE.Group();
  root.name = 'TerrainRoot';

  const [bx0, by0, bx1, by1] = data.bounds;
  const centerX = (bx0 + bx1) * 0.5;
  const centerZ = (by0 + by1) * 0.5;

  // 1. Тёмный деревянный стол с мягким круговым виньетированием, чтобы края мира не были видны
  const tableGeo = new THREE.PlaneGeometry(11000, 11000, 48, 48);
  tableGeo.rotateX(-Math.PI / 2);
  const tPos = tableGeo.attributes.position;
  const tColors = new Float32Array(tPos.count * 3);
  for (let i = 0; i < tPos.count; i++) {
    const dx = tPos.getX(i);
    const dz = tPos.getZ(i);
    const r = Math.hypot(dx, dz);
    const fade = 1.0 - smoothstep(780, 3200, r) * 0.82;
    tColors[i * 3] = fade;
    tColors[i * 3 + 1] = fade;
    tColors[i * 3 + 2] = fade;
  }
  tableGeo.setAttribute('color', new THREE.BufferAttribute(tColors, 3));
  const tableMat = new THREE.MeshStandardMaterial({
    map: textures.tableWood,
    roughness: 0.88,
    metalness: 0.04,
    vertexColors: true
  });
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.position.set(centerX, 0, centerZ);
  tableMesh.receiveShadow = true;
  root.add(tableMesh);

  // 2. Сборка геометрии 27 районов (проверка ориентации колец и внутренних дыр-анклавов)
  const districtMetas = new Map();
  const raycastMeshes = [];

  // Накопители для инстансированных украшений местности (деревья-помпоны и кустики из ниток)
  const treeTransforms = [];
  const bushTransforms = [];

  for (const dist of data.districts) {
    const seed = hashString(dist.id);
    const rnd = mulberry32(seed);
    const cleanedRings = dist.rings.map(cleanRingPoints).filter(r => r.length >= 3);

    // Определяем внешние контуры и внутренние дыры (например, Жанаозен внутри Каракии)
    const parents = cleanedRings.map((ring, idx) => {
      let parentIdx = -1;
      let parentArea = Infinity;
      for (let j = 0; j < cleanedRings.length; j++) {
        if (idx === j) continue;
        const aj = Math.abs(signedArea2D(cleanedRings[j]));
        const ai = Math.abs(signedArea2D(ring));
        if (aj > ai && pointInRing2D(ring[0][0], ring[0][1], cleanedRings[j])) {
          if (aj < parentArea) {
            parentArea = aj;
            parentIdx = j;
          }
        }
      }
      return parentIdx;
    });

    const outerIndices = [];
    const holesByOuter = new Map();
    const outerRings = [];
    const holeRings = [];

    cleanedRings.forEach((ring, idx) => {
      let depth = 0;
      let p = parents[idx];
      while (p !== -1) { depth++; p = parents[p]; }
      if (depth % 2 === 0) {
        outerIndices.push(idx);
        holesByOuter.set(idx, []);
        outerRings.push(ring);
      } else {
        const host = parents[idx];
        if (!holesByOuter.has(host)) holesByOuter.set(host, []);
        holesByOuter.get(host).push(idx);
        holeRings.push(ring);
      }
    });

    // Строим ExtrudeGeometry толщиной 8 с фаской (bevelSize 2, bevelThickness 2, bevelSegments 3)
    const partGeos = [];
    for (const oIdx of outerIndices) {
      const rawOuter = chamferAcuteCorners(cleanedRings[oIdx], 26, 1.5);
      // В пространстве Shape: sx = x, sy = -y -> после rotateX(-PI/2) получаем X = x, Z = y, Y вверх
      const shapePts = rawOuter.map(p => new THREE.Vector2(p[0], -p[1]));
      if (signedArea2D(shapePts.map(v => [v.x, v.y])) < 0) shapePts.reverse(); // Внешнее кольцо — против часовой (CCW)

      const shape = new THREE.Shape(shapePts);
      const holeList = holesByOuter.get(oIdx) || [];
      for (const hIdx of holeList) {
        const rawHole = chamferAcuteCorners(cleanedRings[hIdx], 26, 1.5);
        const holePts = rawHole.map(p => new THREE.Vector2(p[0], -p[1]));
        if (signedArea2D(holePts.map(v => [v.x, v.y])) > 0) holePts.reverse(); // Дыра — по часовой (CW)
        const holePath = new THREE.Path(holePts);
        shape.holes.push(holePath);
      }

      const areaAbs = Math.abs(signedArea2D(rawOuter));
      const isTinyIsland = areaAbs < 260;
      const bSize = isTinyIsland ? 0.7 : 2.0;
      const bOffset = isTinyIsland ? -0.65 : -1.75;

      let extGeo = new THREE.ExtrudeGeometry(shape, {
        depth: 8,
        bevelEnabled: true,
        bevelSize: bSize,
        bevelThickness: 2,
        bevelSegments: 3,
        bevelOffset: bOffset,
        curveSegments: 1
      });

      extGeo.rotateX(-Math.PI / 2);
      // После rotateX(-PI/2) ось экструзии [ -2 .. 10 ] лежит вдоль Y. Сдвигаем на -2, чтобы верх лоскута стал ровно Y = 8.
      extGeo.translate(0, -2.0, 0);

      if (dist.terrain === 'd' && !isTinyIsland) {
        extGeo = subdivideTopCapGeometry(extGeo, 28, 3);
      } else if (!isTinyIsland && areaAbs > 6000) {
        extGeo = subdivideTopCapGeometry(extGeo, 46, 2);
      } else {
        const pArr = extGeo.attributes.position.array;
        const uvArr = new Float32Array((pArr.length / 3) * 2);
        for (let k = 0; k < pArr.length / 3; k++) {
          uvArr[k * 2] = pArr[k * 3];
          uvArr[k * 2 + 1] = pArr[k * 3 + 2];
        }
        extGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
      }

      // Смещение дюн для пустыни ('d') + запечённое краевое/щелевое затенение (AO) в вертексные цвета
      const posAttr = extGeo.attributes.position;
      const vColors = new Float32Array(posAttr.count * 3);
      for (let k = 0; k < posAttr.count; k++) {
        const vx = posAttr.getX(k);
        let vy = posAttr.getY(k);
        const vz = posAttr.getZ(k);
        if (vy < 0) {
          vy = 0;
          posAttr.setY(k, 0);
        }

        let borderDist = distToRingEdges2D(vx, vz, cleanedRings[oIdx]);
        for (const hIdx of holeList) {
          borderDist = Math.min(borderDist, distToRingEdges2D(vx, vz, cleanedRings[hIdx]));
        }

        if (dist.terrain === 'd' && vy >= TOP_Y - 0.05 && !isTinyIsland) {
          const mask = smoothstep(3.5, 22.0, borderDist);
          const dy = duneHeightAt(vx, vz, seed) * mask;
          vy = TOP_Y + Math.max(-1.8, Math.min(2.0, dy));
          posAttr.setY(k, vy);
        }

        // Мягкое затенение в швах и по краям лоскута
        const heightAO = 0.75 + 0.25 * smoothstep(0.0, TOP_Y, vy);
        const edgeAO = 0.92 + 0.08 * smoothstep(0.0, 11.0, borderDist);
        const ao = heightAO * edgeAO;
        vColors[k * 3] = ao;
        vColors[k * 3 + 1] = ao * 0.995;
        vColors[k * 3 + 2] = ao * 0.985;
      }
      extGeo.setAttribute('color', new THREE.BufferAttribute(vColors, 3));
      extGeo.computeVertexNormals();
      partGeos.push(extGeo);
    }

    const mergedGeo = partGeos.length === 1 ? partGeos[0] : mergeGeometries(partGeos, false);
    const regionInfo = data.regions[dist.region];
    const baseColor = muteRegionColor(regionInfo ? regionInfo.color : '#999999', 0.10);
    const mat = createDistrictFeltMaterial(baseColor, textures.felt);

    const patchMesh = new THREE.Mesh(mergedGeo, mat);
    patchMesh.castShadow = true;
    patchMesh.receiveShadow = true;
    patchMesh.userData.districtId = dist.id;

    // Контейнер района (при наведении поднимается вместе со зданиями и декором)
    const distGroup = new THREE.Group();
    distGroup.name = `District_${dist.id}`;
    distGroup.add(patchMesh);
    root.add(distGroup);
    raycastMeshes.push(patchMesh);

    // Ограничивающий прямоугольник и максимальный радиус от центра (для шейдера захвата)
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    let totalArea = 0;
    for (const r of outerRings) {
      totalArea += Math.abs(signedArea2D(r));
      for (const p of r) {
        if (p[0] < minX) minX = p[0];
        if (p[0] > maxX) maxX = p[0];
        if (p[1] < minZ) minZ = p[1];
        if (p[1] > maxZ) maxZ = p[1];
      }
    }
    for (const h of holeRings) totalArea -= Math.abs(signedArea2D(h));

    const cx = dist.center[0];
    const cz = dist.center[1];
    let maxCornerDist = 40;
    for (const r of outerRings) {
      for (const p of r) {
        const d = Math.hypot(p[0] - cx, p[1] - cz);
        if (d > maxCornerDist) maxCornerDist = d;
      }
    }

    const surfaceYAt = (x, z) => {
      if (dist.terrain !== 'd') return TOP_Y;
      let bd = Infinity;
      for (const r of outerRings) bd = Math.min(bd, distToRingEdges2D(x, z, r));
      for (const h of holeRings) bd = Math.min(bd, distToRingEdges2D(x, z, h));
      const mask = smoothstep(3.5, 22.0, bd);
      return TOP_Y + Math.max(-1.8, Math.min(2.0, duneHeightAt(x, z, seed) * mask));
    };

    const meta = {
      id: dist.id,
      data: dist,
      owner: dist.region,
      baseColor: baseColor.clone(),
      group: distGroup,
      mesh: patchMesh,
      material: mat,
      seed,
      rnd,
      outerRings,
      holeRings,
      bbox: [minX, minZ, maxX, maxZ],
      area: Math.max(200, totalArea),
      maxCornerDist,
      surfaceYAt,
      occupiedSpots: [], // [x, z, radius] занятых мест под города, холмы и здания
      hoverLift: 0,
      targetLift: 0
    };
    districtMetas.set(dist.id, meta);

    // Поиск случайной свободной точки внутри контура района
    const pickPointInDistrict = (margin = 7, minClearance = 0, attempts = 90) => {
      for (let a = 0; a < attempts; a++) {
        const px = minX + rnd() * (maxX - minX);
        const pz = minZ + rnd() * (maxZ - minZ);
        if (!isPointInsideDistrict(meta, px, pz, margin)) continue;
        if (minClearance > 0) {
          let clash = false;
          for (const s of meta.occupiedSpots) {
            if (Math.hypot(px - s[0], pz - s[1]) < minClearance + s[2]) { clash = true; break; }
          }
          if (clash) continue;
        }
        return [px, pz];
      }
      return null;
    };
    meta.pickPoint = pickPointInDistrict;

    // 3. Декор местности по типу terrain (s, f, d, h, m, r, c)
    if (dist.terrain === 'm') {
      // m: 2–4 валяных холма высотой 18–30 внутри контура со светлыми снежными макушками
      const hillCount = 2 + Math.floor(rnd() * 3);
      const hillGeos = [];
      for (let h = 0; h < hillCount; h++) {
        const pt = pickPointInDistrict(14, 18, 100);
        if (!pt) continue;
        const height = 18 + rnd() * 12;
        const rad = 11 + rnd() * 7;
        meta.occupiedSpots.push([pt[0], pt[1], rad * 0.95]);

        const hGeo = new THREE.ConeGeometry(rad, height, 14, 5, false);
        const hp = hGeo.attributes.position;
        const hc = new Float32Array(hp.count * 3);
        const snowCol = new THREE.Color('#f4f1e8');
        const woolCol = baseColor.clone().lerp(new THREE.Color('#6e655a'), 0.35);

        for (let vi = 0; vi < hp.count; vi++) {
          let x = hp.getX(vi);
          let y = hp.getY(vi) + height * 0.5; // 0..height
          let z = hp.getZ(vi);
          const t = Math.max(0, Math.min(1, y / height));
          // Округляем конус в мягкий валяный купол
          const domeScale = Math.sin((1 - t * 0.86) * Math.PI * 0.5) / Math.max(0.12, 1 - t + 0.08) * 0.78;
          x *= Math.min(1.35, domeScale);
          z *= Math.min(1.35, domeScale);
          y = Math.pow(t, 0.78) * height;
          hp.setXYZ(vi, x + pt[0], surfaceYAt(pt[0], pt[1]) + y - 0.8, z + pt[1]);

          const snowMix = smoothstep(0.58, 0.82, t);
          const c = woolCol.clone().lerp(snowCol, snowMix);
          hc[vi * 3] = c.r; hc[vi * 3 + 1] = c.g; hc[vi * 3 + 2] = c.b;
        }
        hGeo.setAttribute('color', new THREE.BufferAttribute(hc, 3));
        const nonIdx = hGeo.toNonIndexed();
        nonIdx.deleteAttribute('uv');
        nonIdx.computeVertexNormals();
        hillGeos.push(nonIdx);
      }
      if (hillGeos.length) {
        const hillsMesh = new THREE.Mesh(
          mergeGeometries(hillGeos, false),
          new THREE.MeshPhysicalMaterial({
            roughness: 0.92, sheen: 0.85, sheenRoughness: 0.8, vertexColors: true
          })
        );
        hillsMesh.castShadow = true;
        hillsMesh.receiveShadow = true;
        distGroup.add(hillsMesh);
      }
    } else if (dist.terrain === 'f') {
      // f: 6–14 деревьев-помпонов
      const treeCount = 6 + Math.floor(rnd() * 9);
      for (let t = 0; t < treeCount; t++) {
        const pt = pickPointInDistrict(7, 6, 70);
        if (!pt) continue;
        treeTransforms.push({
          distId: dist.id,
          x: pt[0],
          y: surfaceYAt(pt[0], pt[1]),
          z: pt[1],
          scale: 0.85 + rnd() * 0.5,
          tint: rnd()
        });
      }
    } else if (dist.terrain === 'h') {
      // h: редкие кустики из ниток
      const bushCount = Math.max(5, Math.min(16, Math.round(meta.area / 2100)));
      for (let b = 0; b < bushCount; b++) {
        const pt = pickPointInDistrict(6, 5, 60);
        if (!pt) continue;
        bushTransforms.push({
          distId: dist.id,
          x: pt[0],
          y: surfaceYAt(pt[0], pt[1]),
          z: pt[1],
          rot: rnd() * Math.PI * 2,
          scale: 0.8 + rnd() * 0.55
        });
      }
    } else if (dist.terrain === 'r') {
      // r: зелёная кромка вдоль речной долины + несколько прибрежных деревьев-помпонов
      const stripGeos = [];
      const greenFelt = new THREE.Color('#6e9859');
      const count = 9;
      for (let g = 0; g < count; g++) {
        const pt = pickPointInDistrict(5, 4, 80);
        if (!pt) continue;
        const pad = paintGeo(new THREE.CylinderGeometry(5 + rnd() * 4, 6 + rnd() * 4, 0.7, 10), greenFelt);
        pad.translate(pt[0], surfaceYAt(pt[0], pt[1]) + 0.25, pt[1]);
        stripGeos.push(pad);
        if (g % 2 === 0) {
          treeTransforms.push({
            distId: dist.id,
            x: pt[0] + (rnd() - 0.5) * 3,
            y: surfaceYAt(pt[0], pt[1]) + 0.4,
            z: pt[1] + (rnd() - 0.5) * 3,
            scale: 0.75 + rnd() * 0.35,
            tint: rnd()
          });
        }
      }
      if (stripGeos.length) {
        const greenEdge = new THREE.Mesh(
          mergeGeometries(stripGeos, false),
          new THREE.MeshPhysicalMaterial({ roughness: 0.9, sheen: 0.8, vertexColors: true })
        );
        greenEdge.receiveShadow = true;
        distGroup.add(greenEdge);
      }
    } else if (dist.terrain === 'c') {
      // c: плотная городская застройка внутри района
      const blockGeos = [];
      for (let b = 0; b < 16; b++) {
        const pt = pickPointInDistrict(6, 5, 70);
        if (!pt) continue;
        const bh = 3.5 + rnd() * 5.5;
        const bw = 3.2 + rnd() * 2.4;
        const bd = 3.2 + rnd() * 2.4;
        const box = paintGeo(new THREE.BoxGeometry(bw, bh, bd), rnd() < 0.5 ? '#dfd8c8' : '#c99b78');
        box.rotateY(rnd() * Math.PI);
        box.translate(pt[0], surfaceYAt(pt[0], pt[1]) + bh * 0.5, pt[1]);
        blockGeos.push(box);
      }
      if (blockGeos.length) {
        const cityDense = new THREE.Mesh(
          mergeGeometries(blockGeos, false),
          new THREE.MeshStandardMaterial({ roughness: 0.85, vertexColors: true })
        );
        cityDense.castShadow = true;
        cityDense.receiveShadow = true;
        distGroup.add(cityDense);
      }
    }
  }

  // Инстансированные деревья-помпоны (InstancedMesh: ствол + шарик из шерсти — 1 вызов отрисовки)
  if (treeTransforms.length > 0) {
    const trunk = paintGeo(new THREE.CylinderGeometry(0.45, 0.65, 3.0, 6), '#6b4c35');
    trunk.translate(0, 1.5, 0);
    const pom1 = paintGeo(new THREE.IcosahedronGeometry(2.3, 1), '#5d8a4e');
    pom1.translate(0, 4.1, 0);
    const pom2 = paintGeo(new THREE.IcosahedronGeometry(1.5, 1), '#74a15e');
    pom2.translate(0.9, 5.1, 0.4);
    const treeProto = mergeGeometries([trunk, pom1, pom2], false);

    const treeMat = new THREE.MeshPhysicalMaterial({
      roughness: 0.9, sheen: 0.8, sheenRoughness: 0.8, vertexColors: true
    });
    const treeInst = new THREE.InstancedMesh(treeProto, treeMat, treeTransforms.length);
    treeInst.castShadow = true;
    treeInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    treeTransforms.forEach((tr, i) => {
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.rotation.set(0, tr.tint * Math.PI * 2, 0);
      dummy.scale.setScalar(tr.scale);
      dummy.updateMatrix();
      treeInst.setMatrixAt(i, dummy.matrix);
      col.setRGB(0.92 + tr.tint * 0.16, 0.94 + tr.tint * 0.12, 0.90);
      treeInst.setColorAt(i, col);
      tr.index = i;
    });
    treeInst.instanceMatrix.needsUpdate = true;
    if (treeInst.instanceColor) treeInst.instanceColor.needsUpdate = true;
    root.add(treeInst);
    state.treeInst = { mesh: treeInst, items: treeTransforms };
  }

  // Инстансированные кустики из ниток для полупустынь ('h') — 1 вызов отрисовки
  if (bushTransforms.length > 0) {
    const s1 = paintGeo(new THREE.CapsuleGeometry(0.32, 1.9, 3, 5), '#8c8358');
    s1.rotateZ(0.42); s1.translate(-0.5, 0.9, 0);
    const s2 = paintGeo(new THREE.CapsuleGeometry(0.32, 2.1, 3, 5), '#9e9263');
    s2.rotateZ(-0.38); s2.rotateY(1.1); s2.translate(0.5, 1.0, 0.2);
    const s3 = paintGeo(new THREE.CapsuleGeometry(0.3, 1.7, 3, 5), '#7a754c');
    s3.rotateX(0.48); s3.translate(0, 0.85, -0.45);
    const bushProto = mergeGeometries([s1, s2, s3], false);

    const bushInst = new THREE.InstancedMesh(
      bushProto,
      new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true }),
      bushTransforms.length
    );
    bushInst.castShadow = true;
    const dummy = new THREE.Object3D();
    bushTransforms.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.rot, 0);
      dummy.scale.setScalar(b.scale);
      dummy.updateMatrix();
      bushInst.setMatrixAt(i, dummy.matrix);
      b.index = i;
    });
    bushInst.instanceMatrix.needsUpdate = true;
    root.add(bushInst);
    state.bushInst = { mesh: bushInst, items: bushTransforms };
  }

  // 4. ВОДА: Море и озёра (плоская ткань на высоте Y = 2 с мягким бликом) + Реки (атласная лента шириной 6–10)
  const waterGroup = new THREE.Group();
  waterGroup.name = 'WaterGroup';

  const waterClothMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#699fad'),
    normalMap: textures.silkNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.44,
    metalness: 0.0,
    sheen: 0.72,
    sheenRoughness: 0.42,
    sheenColor: new THREE.Color('#d8f3f8'),
    clearcoat: 0.16,
    clearcoatRoughness: 0.48
  });

  const seaPolys = data.water
    .filter(w => w.kind === 'sea')
    .map(w => cleanRingPoints(w.points))
    .filter(pts => pts.length >= 3 && Math.abs(signedArea2D(pts)) > 5);

  // Проверяем вложенность колец моря (остров внутри Каспия становится дырой в форме моря)
  if (seaPolys.length > 0) {
    const sorted = seaPolys.slice().sort((a, b) => Math.abs(signedArea2D(b)) - Math.abs(signedArea2D(a)));
    const mainSeaPts = sorted[0].map(p => new THREE.Vector2(p[0], -p[1]));
    if (signedArea2D(mainSeaPts.map(v => [v.x, v.y])) < 0) mainSeaPts.reverse();
    const seaShape = new THREE.Shape(mainSeaPts);

    for (let i = 1; i < sorted.length; i++) {
      if (pointInRing2D(sorted[i][0][0], sorted[i][0][1], sorted[0])) {
        const hPts = sorted[i].map(p => new THREE.Vector2(p[0], -p[1]));
        if (signedArea2D(hPts.map(v => [v.x, v.y])) > 0) hPts.reverse();
        seaShape.holes.push(new THREE.Path(hPts));
      }
    }
    const seaGeo = new THREE.ShapeGeometry(seaShape);
    seaGeo.rotateX(-Math.PI / 2);
    seaGeo.translate(0, WATER_Y, 0);
    const seaMesh = new THREE.Mesh(seaGeo, waterClothMat);
    seaMesh.receiveShadow = true;
    waterGroup.add(seaMesh);
  }

  // Озёра (Сарыкамышское, Большое и Малое Аральское, Барсакелмс) на высоте Y = 2
  const lakeGeos = [];
  for (const w of data.water) {
    if (w.kind !== 'lake') continue;
    const pts = cleanRingPoints(w.points);
    if (pts.length < 3 || Math.abs(signedArea2D(pts)) < 5) continue;
    const sPts = pts.map(p => new THREE.Vector2(p[0], -p[1]));
    if (signedArea2D(sPts.map(v => [v.x, v.y])) < 0) sPts.reverse();
    const g = new THREE.ShapeGeometry(new THREE.Shape(sPts));
    g.rotateX(-Math.PI / 2);
    g.translate(0, WATER_Y + 0.05, 0);
    lakeGeos.push(g);
  }
  if (lakeGeos.length) {
    const lakeMat = waterClothMat.clone();
    lakeMat.color = new THREE.Color('#74aebc');
    const lakeMesh = new THREE.Mesh(mergeGeometries(lakeGeos, false), lakeMat);
    lakeMesh.receiveShadow = true;
    waterGroup.add(lakeMesh);
  }

  // Функция определения высоты поверхности карты в любой точке (x, z) для укладки речной ленты поверх лоскутов
  const findDistrictAtPoint = (x, z) => {
    for (const meta of districtMetas.values()) {
      const [x0, z0, x1, z1] = meta.bbox;
      if (x < x0 || x > x1 || z < z0 || z > z1) continue;
      if (isPointInsideDistrict(meta, x, z, 0)) return meta;
    }
    return null;
  };

  // Реки: атласная лента шириной 7.5 поверх лоскутов с медленным сдвигом текстуры
  const riverMat = new THREE.MeshPhysicalMaterial({
    map: textures.riverRibbon,
    roughness: 0.34,
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.32,
    sheenColor: new THREE.Color('#e6fbff'),
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });

  const riverGeos = [];
  const marginPad = 85;
  for (const w of data.water) {
    if (w.kind !== 'river') continue;
    // Оставляем участки рек в пределах диорамы, чтобы ленты не уходили на сотни единиц в пустоту стола
    const clippedRuns = [];
    let cur = [];
    for (const p of w.points) {
      const nearMap = p[0] >= bx0 - marginPad && p[0] <= bx1 + marginPad && p[1] >= by0 - marginPad && p[1] <= by1 + marginPad;
      if (nearMap) {
        cur.push(p);
      } else {
        if (cur.length >= 3) clippedRuns.push(cur);
        cur = [];
      }
    }
    if (cur.length >= 3) clippedRuns.push(cur);

    for (const run of clippedRuns) {
      const clean = cleanRingPoints(run);
      if (clean.length < 3) continue;
      const curvePts = clean.map(p => {
        const dMeta = findDistrictAtPoint(p[0], p[1]);
        const y = dMeta ? dMeta.surfaceYAt(p[0], p[1]) + 0.38 : WATER_Y + 0.25;
        return new THREE.Vector3(p[0], y, p[1]);
      });
      // Сглаживаем ступеньки высоты на выходе реки с края лоскута на стол/море
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 1; i < curvePts.length - 1; i++) {
          const avgY = (curvePts[i - 1].y + curvePts[i].y * 2 + curvePts[i + 1].y) * 0.25;
          curvePts[i].y = Math.max(curvePts[i].y, avgY);
        }
      }

      const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal', 0.3);
      const totalLen = curve.getLength();
      if (totalLen < 12) continue;
      const steps = Math.max(16, Math.min(220, Math.round(totalLen / 4.5)));
      const halfW = 3.8; // Ширина ленты 7.6 (в диапазоне 6–10)

      const positions = new Float32Array((steps + 1) * 2 * 3);
      const uvs = new Float32Array((steps + 1) * 2 * 2);
      const indices = [];
      let accLen = 0;
      let prevP = curve.getPoint(0);

      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const p = curve.getPoint(t);
        if (s > 0) accLen += p.distanceTo(prevP);
        prevP = p;

        const tan = curve.getTangent(t);
        const nx = -tan.z;
        const nz = tan.x;
        const nLen = Math.hypot(nx, nz) || 1;
        const rx = (nx / nLen) * halfW;
        const rz = (nz / nLen) * halfW;

        // Плавное сужение кончика устья
        const taper = Math.min(1, Math.min(s + 1, steps - s + 1) / 3);
        const vi = s * 2;
        positions[vi * 3] = p.x - rx * taper;
        positions[vi * 3 + 1] = p.y;
        positions[vi * 3 + 2] = p.z - rz * taper;

        positions[(vi + 1) * 3] = p.x + rx * taper;
        positions[(vi + 1) * 3 + 1] = p.y;
        positions[(vi + 1) * 3 + 2] = p.z + rz * taper;

        const uCoord = accLen / 28;
        uvs[vi * 2] = uCoord; uvs[vi * 2 + 1] = 0;
        uvs[(vi + 1) * 2] = uCoord; uvs[(vi + 1) * 2 + 1] = 1;

        if (s < steps) {
          const a = s * 2, b = a + 1, c = a + 2, d = a + 3;
          indices.push(a, c, b, b, c, d);
        }
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      rGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      rGeo.setIndex(indices);
      rGeo.computeVertexNormals();
      riverGeos.push(rGeo);
    }
  }

  if (riverGeos.length) {
    const riverMesh = new THREE.Mesh(mergeGeometries(riverGeos, false), riverMat);
    riverMesh.receiveShadow = true;
    waterGroup.add(riverMesh);
    state.riverTexture = textures.riverRibbon;
  }

  root.add(waterGroup);
  return { root, districtMetas, raycastMeshes, findDistrictAtPoint };
}

// ============================================================================
// ШВЫ И ВИТОЙ БЕЛЫЙ ШНУР ГРАНИЦ: buildBorders и buildFrontLine
// ============================================================================

// Собирает неупорядоченные общие отрезки границ в непрерывные полилинии [[x, z], ...].
function chainBorderSegments(segments) {
  const adj = new Map();
  const ptOf = new Map();
  const used = new Set();

  segments.forEach((seg, idx) => {
    const { k1, k2, p1, p2 } = seg;
    ptOf.set(k1, p1);
    ptOf.set(k2, p2);
    if (!adj.has(k1)) adj.set(k1, []);
    if (!adj.has(k2)) adj.set(k2, []);
    adj.get(k1).push({ to: k2, idx });
    adj.get(k2).push({ to: k1, idx });
  });

  const walkFrom = (startKey) => {
    const chain = [ptOf.get(startKey)];
    let cur = startKey;
    while (true) {
      const list = adj.get(cur) || [];
      const nextEdge = list.find(e => !used.has(e.idx));
      if (!nextEdge) break;
      used.add(nextEdge.idx);
      cur = nextEdge.to;
      chain.push(ptOf.get(cur));
    }
    return chain;
  };

  const chains = [];
  // Сначала стартуем из узлов с нечётной/не равной 2 степенью
  for (const [k, list] of adj.entries()) {
    if (list.length !== 2) {
      while (list.some(e => !used.has(e.idx))) {
        const ch = walkFrom(k);
        if (ch.length >= 2) chains.push(ch);
      }
    }
  }
  // Затем оставшиеся замкнутые петли
  for (const [k, list] of adj.entries()) {
    while (list.some(e => !used.has(e.idx))) {
      const ch = walkFrom(k);
      if (ch.length >= 2) chains.push(ch);
    }
  }
  return chains;
}

// Извлекает все общие рёбра соседних районов из контуров proto-data.json.
function collectSharedEdges(districtMetas) {
  const edgeMap = new Map();
  const keyPt = (p) => `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;

  for (const meta of districtMetas.values()) {
    const allRings = [...meta.outerRings, ...meta.holeRings];
    for (const ring of allRings) {
      const n = ring.length;
      for (let i = 0; i < n; i++) {
        const p1 = ring[i];
        const p2 = ring[(i + 1) % n];
        const k1 = keyPt(p1);
        const k2 = keyPt(p2);
        if (k1 === k2) continue;
        const ek = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        let entry = edgeMap.get(ek);
        if (!entry) {
          entry = {
            k1: k1 < k2 ? k1 : k2,
            k2: k1 < k2 ? k2 : k1,
            p1: k1 < k2 ? p1 : p2,
            p2: k1 < k2 ? p2 : p1,
            districts: []
          };
          edgeMap.set(ek, entry);
        }
        if (!entry.districts.includes(meta.id)) {
          entry.districts.push(meta.id);
        }
      }
    }
  }
  return Array.from(edgeMap.values()).filter(e => e.districts.length === 2);
}

// Строит белый витой шнур (радиус 2.2) между разными областями и тонкий утопленный тёмный шов (радиус 0.6) внутри одной области.
// Ждёт Map метаданных районов и текстуры витого шнура; возвращает THREE.Group.
function buildBorders(districtMetas, cordTextures) {
  const group = new THREE.Group();
  group.name = 'BordersGroup';

  const shared = collectSharedEdges(districtMetas);
  const interSegs = [];
  const intraByOwner = new Map();

  for (const e of shared) {
    const mA = districtMetas.get(e.districts[0]);
    const mB = districtMetas.get(e.districts[1]);
    if (!mA || !mB) continue;
    if (mA.owner !== mB.owner) {
      interSegs.push(e);
    } else {
      if (!intraByOwner.has(mA.owner)) intraByOwner.set(mA.owner, []);
      intraByOwner.get(mA.owner).push(e);
    }
  }

  // 1. Белый витой шнур ТОЛЬКО на границах между разными областями (TubeGeometry радиуса 2.2)
  const whiteCordGeos = [];
  const interChains = chainBorderSegments(interSegs);
  for (const ch of interChains) {
    const pts3 = ch.map(p => new THREE.Vector3(p[0], TOP_Y - 0.35, p[1]));
    const curve = pts3.length > 2
      ? new THREE.CatmullRomCurve3(pts3, false, 'centripetal', 0.15)
      : new THREE.LineCurve3(pts3[0], pts3[1]);
    const len = curve.getLength();
    if (len < 1.5) continue;
    const segs = Math.max(4, Math.min(200, Math.round(len / 3.8)));
    const tube = new THREE.TubeGeometry(curve, segs, 2.2, 10, false);
    // Масштабируем UV вдоль шнура для равномерного шага спиральной скрутки
    const uv = tube.attributes.uv;
    const uScale = Math.max(1, len / 14);
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, uv.getX(i) * uScale);
    }
    whiteCordGeos.push(tube);
  }

  if (whiteCordGeos.length) {
    const cordMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f4f1e6'),
      map: cordTextures.albedoMap,
      normalMap: cordTextures.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.78,
      sheen: 0.75,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#ffffff')
    });
    const whiteCordMesh = new THREE.Mesh(mergeGeometries(whiteCordGeos, false), cordMat);
    whiteCordMesh.castShadow = true;
    whiteCordMesh.receiveShadow = true;
    group.add(whiteCordMesh);
  }

  // 2. Тонкий тёмный шов ТОЛЬКО между районами одной области (трубка радиуса 0.6, темнее лоскута)
  const seamGeos = [];
  for (const [owner, segs] of intraByOwner.entries()) {
    const sampleDistrict = Array.from(districtMetas.values()).find(m => m.owner === owner);
    const seamCol = (sampleDistrict ? sampleDistrict.baseColor.clone() : new THREE.Color('#555555')).multiplyScalar(0.52);
    const chains = chainBorderSegments(segs);
    for (const ch of chains) {
      const pts3 = ch.map(p => new THREE.Vector3(p[0], TOP_Y - 1.05, p[1]));
      const curve = pts3.length > 2
        ? new THREE.CatmullRomCurve3(pts3, false, 'centripetal', 0.1)
        : new THREE.LineCurve3(pts3[0], pts3[1]);
      const len = curve.getLength();
      if (len < 1.5) continue;
      const tSegs = Math.max(3, Math.min(140, Math.round(len / 5.5)));
      const tube = paintGeo(new THREE.TubeGeometry(curve, tSegs, 0.6, 5, false), seamCol);
      seamGeos.push(tube);
    }
  }

  if (seamGeos.length) {
    const seamMesh = new THREE.Mesh(
      mergeGeometries(seamGeos, false),
      new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true })
    );
    seamMesh.receiveShadow = true;
    group.add(seamMesh);
  }

  return group;
}

// Строит красную линию фронта (#c22f3d) толще белого шнура с белыми крестиками-стежками между областями sideA и sideB.
// Ждёт Map районов, текстуры шнура и коды враждующих областей (по умолчанию 'aty' и 'akt').
function buildFrontLine(districtMetas, cordTextures, sideA = 'aty', sideB = 'akt') {
  const group = new THREE.Group();
  group.name = 'FrontLineGroup';

  const shared = collectSharedEdges(districtMetas);
  const frontSegs = shared.filter(e => {
    const a = districtMetas.get(e.districts[0])?.owner;
    const b = districtMetas.get(e.districts[1])?.owner;
    return (a === sideA && b === sideB) || (a === sideB && b === sideA);
  });

  if (!frontSegs.length) return group;

  const chains = chainBorderSegments(frontSegs);
  const redTubes = [];
  const stitchGeos = [];

  for (const ch of chains) {
    const pts3 = ch.map(p => new THREE.Vector3(p[0], TOP_Y + 0.15, p[1]));
    const curve = pts3.length > 2
      ? new THREE.CatmullRomCurve3(pts3, false, 'centripetal', 0.15)
      : new THREE.LineCurve3(pts3[0], pts3[1]);
    const len = curve.getLength();
    if (len < 2) continue;

    const segs = Math.max(6, Math.min(180, Math.round(len / 3.2)));
    const tube = new THREE.TubeGeometry(curve, segs, 3.05, 10, false);
    const uv = tube.attributes.uv;
    const uScale = Math.max(1, len / 14);
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * uScale);
    redTubes.push(tube);

    // Белые крестики-стежки поверх красного шнура каждые ~14 единиц
    const stitchCount = Math.max(2, Math.floor(len / 13.5));
    for (let s = 1; s <= stitchCount; s++) {
      const t = (s - 0.5) / stitchCount;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const yaw = Math.atan2(tan.x, tan.z);

      for (const sign of [-1, 1]) {
        const bar = paintGeo(new THREE.CapsuleGeometry(0.45, 5.4, 3, 6), '#f7f5ec');
        bar.rotateZ(Math.PI / 2);
        bar.rotateY(yaw + sign * 0.68);
        bar.translate(p.x, p.y + 2.85, p.z);
        stitchGeos.push(bar);
      }
    }
  }

  if (redTubes.length) {
    const redMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#c22f3d'),
      emissive: new THREE.Color('#4a0810'),
      emissiveIntensity: 0.25,
      map: cordTextures.albedoMap,
      normalMap: cordTextures.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.72,
      sheen: 0.8,
      sheenRoughness: 0.7
    });
    const redMesh = new THREE.Mesh(mergeGeometries(redTubes, false), redMat);
    redMesh.castShadow = true;
    group.add(redMesh);
    group.userData.redMat = redMat;
    group.userData.redMesh = redMesh;
  }

  if (stitchGeos.length) {
    const stitchMesh = new THREE.Mesh(
      mergeGeometries(stitchGeos, false),
      new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true })
    );
    stitchMesh.castShadow = true;
    group.add(stitchMesh);
    group.userData.stitchMesh = stitchMesh;
  }

  return group;
}

// ============================================================================
// ГОРОДА (InstancedMesh домиков + знаковые здания столиц + метки)
// ============================================================================

// Строит города из proto-data.json: кучки домиков через InstancedMesh, знаковые здания центров областей и данные для HTML-подписей.
function buildCities(data, districtMetas) {
  const group = new THREE.Group();
  group.name = 'CitiesGroup';

  const capitals = new Set(Object.values(data.regions).map(r => String(r.capital)));
  const houseSpecs = [];
  const windowSpecs = [];
  const landmarkGeos = [];
  const cityLabels = [];

  const roofPalette = ['#c96548', '#d49a45', '#709176', '#9e5d47', '#b87d4b'];
  const wallPalette = ['#efeade', '#e6decb', '#f3efe5'];

  for (const city of data.cities) {
    const rnd = mulberry32(hashString(`city_${city.name}_${city.district}`));
    let dMeta = districtMetas.get(String(city.district));
    let [cx, cz] = city.at;

    // Если точка города у самого берега (Актау, Форт-Шевченко), чуть сдвигаем кучку домиков внутрь лоскута
    if (dMeta && !isPointInsideDistrict(dMeta, cx, cz, 4)) {
      const [dcx, dcz] = dMeta.data.center;
      for (let step = 0.08; step <= 0.6; step += 0.08) {
        const tx = cx + (dcx - cx) * step;
        const tz = cz + (dcz - cz) * step;
        if (isPointInsideDistrict(dMeta, tx, tz, 3.5)) {
          cx = tx; cz = tz;
          break;
        }
      }
    }

    const isType2 = city.type === 2;
    const isCap = isType2 || capitals.has(String(city.district));
    const houseCount = isType2 ? (10 + Math.floor(rnd() * 5)) : (4 + Math.floor(rnd() * 3));
    const clusterRadius = isType2 ? 10.5 : 6.5;

    if (dMeta) dMeta.occupiedSpots.push([cx, cz, clusterRadius + 4.5]);
    const baseY = dMeta ? dMeta.surfaceYAt(cx, cz) : TOP_Y;

    // Знаковое здание областного центра (купольный акимат/дворец со шпилем)
    if (isType2) {
      const hall = paintGeo(new THREE.BoxGeometry(4.4, 3.2, 3.4), '#f3efe2');
      hall.translate(cx, baseY + 1.6, cz);
      const colBand = paintGeo(new THREE.BoxGeometry(4.8, 0.5, 3.8), '#d9a74a');
      colBand.translate(cx, baseY + 3.35, cz);
      const dome = paintGeo(new THREE.SphereGeometry(1.65, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), '#4f9aa6');
      dome.translate(cx, baseY + 3.5, cz);
      const spire = paintGeo(new THREE.ConeGeometry(0.32, 2.2, 6), '#e6b14a');
      spire.translate(cx, baseY + 5.9, cz);
      landmarkGeos.push(hall, colBand, dome, spire);
    }

    const placed = isType2 ? [[cx, cz]] : [];
    for (let h = 0; h < houseCount; h++) {
      let hx = cx, hz = cz, ok = false;
      for (let a = 0; a < 35; a++) {
        const ang = (h / houseCount) * Math.PI * 2 + rnd() * 1.1;
        const rad = (isType2 ? 3.6 : 1.4) + Math.sqrt(rnd()) * clusterRadius;
        hx = cx + Math.cos(ang) * rad;
        hz = cz + Math.sin(ang) * rad;
        if (dMeta && !isPointInsideDistrict(dMeta, hx, hz, 2.2)) continue;
        if (placed.some(p => Math.hypot(p[0] - hx, p[1] - hz) < 2.5)) continue;
        ok = true;
        break;
      }
      if (!ok) continue;
      placed.push([hx, hz]);

      const hy = dMeta ? dMeta.surfaceYAt(hx, hz) : TOP_Y;
      const sx = 0.85 + rnd() * 0.45;
      const sy = (isType2 && rnd() < 0.4 ? 1.35 : 0.88) + rnd() * 0.35;
      const sz = 0.85 + rnd() * 0.4;
      const yaw = (rnd() - 0.5) * 0.9;
      const roofCol = roofPalette[Math.floor(rnd() * roofPalette.length)];
      const wallCol = wallPalette[Math.floor(rnd() * wallPalette.length)];

      houseSpecs.push({ distId: dMeta?.id, x: hx, y: hy, z: hz, sx, sy, sz, yaw, roofCol, wallCol });
      windowSpecs.push({ distId: dMeta?.id, x: hx, y: hy + 0.95 * sy, z: hz, sx, sy, sz, yaw });
    }

    cityLabels.push({
      name: city.name,
      type: city.type,
      isCapital: isCap,
      distId: dMeta?.id || String(city.district),
      worldPos: new THREE.Vector3(cx, baseY + (isType2 ? 7.5 : 4.6), cz)
    });
  }

  // InstancedMesh корпусов и крыш городских домиков (2 вызова отрисовки на все города + 1 на светящиеся окошки)
  if (houseSpecs.length) {
    const wallBox = new THREE.BoxGeometry(1.9, 1.5, 1.6);
    wallBox.translate(0, 0.75, 0);
    const roofPrism = new THREE.ConeGeometry(1.48, 1.05, 4);
    roofPrism.rotateY(Math.PI / 4);
    roofPrism.scale(1.05, 1, 0.92);
    roofPrism.translate(0, 1.5 + 0.52, 0);
    const winPatch = new THREE.BoxGeometry(1.98, 0.42, 0.95);

    const wallInst = new THREE.InstancedMesh(
      wallBox,
      new THREE.MeshStandardMaterial({ roughness: 0.88 }),
      houseSpecs.length
    );
    const roofInst = new THREE.InstancedMesh(
      roofPrism,
      new THREE.MeshStandardMaterial({ roughness: 0.85 }),
      houseSpecs.length
    );
    const winInst = new THREE.InstancedMesh(
      winPatch,
      new THREE.MeshBasicMaterial({ color: '#ffe094' }),
      windowSpecs.length
    );

    wallInst.castShadow = true;
    wallInst.receiveShadow = true;
    roofInst.castShadow = true;

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    houseSpecs.forEach((h, i) => {
      dummy.position.set(h.x, h.y, h.z);
      dummy.rotation.set(0, h.yaw, 0);
      dummy.scale.set(h.sx, h.sy, h.sz);
      dummy.updateMatrix();
      wallInst.setMatrixAt(i, dummy.matrix);
      roofInst.setMatrixAt(i, dummy.matrix);
      wallInst.setColorAt(i, col.set(h.wallCol));
      roofInst.setColorAt(i, col.set(h.roofCol));
      h.index = i;
    });

    windowSpecs.forEach((w, i) => {
      dummy.position.set(w.x, w.y, w.z);
      dummy.rotation.set(0, w.yaw, 0);
      dummy.scale.set(w.sx, 1, w.sz);
      dummy.updateMatrix();
      winInst.setMatrixAt(i, dummy.matrix);
      w.index = i;
    });

    wallInst.instanceMatrix.needsUpdate = true;
    roofInst.instanceMatrix.needsUpdate = true;
    winInst.instanceMatrix.needsUpdate = true;
    if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
    if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;

    group.add(wallInst, roofInst, winInst);
    group.userData.instanced = { wallInst, roofInst, winInst, houseSpecs, windowSpecs };
  }

  if (landmarkGeos.length) {
    const lmMesh = new THREE.Mesh(
      mergeGeometries(landmarkGeos, false),
      new THREE.MeshPhysicalMaterial({ roughness: 0.78, sheen: 0.6, vertexColors: true })
    );
    lmMesh.castShadow = true;
    lmMesh.receiveShadow = true;
    group.add(lmMesh);
  }

  return { group, cityLabels };
}

// ============================================================================
// ЗДАНИЯ 12 ТИПОВ × 3 УРОВНЯ, СТРОЙКА И СНОС: makeBuilding, setProgress, demolish
// ============================================================================

let sharedFeltRefs = null;

// Добавляет пунктирные стежки светлой нитью по рёбрам параллелепипеда в общий массив вершин линий.
function pushBoxStitches(lineVerts, w, h, d, tx, ty, tz, ry = 0) {
  const hw = w * 0.505, hh = h * 0.505, hd = d * 0.505;
  const c = Math.cos(ry), s = Math.sin(ry);
  const tr = (x, y, z) => [tx + x * c + z * s, ty + y, tz - x * s + z * c];
  const corners = [
    tr(-hw, hh, -hd), tr(hw, hh, -hd), tr(hw, hh, hd), tr(-hw, hh, hd),
    tr(-hw, -hh, -hd), tr(hw, -hh, -hd), tr(hw, -hh, hd), tr(-hw, -hh, hd)
  ];
  const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (const [a, b] of edges) {
    lineVerts.push(...corners[a], ...corners[b]);
  }
}

// Вспомогательный конструктор двускатной крыши из призм с тёплым фетровым оттенком.
function makeGableRoofGeo(w, h, d, color) {
  const shape = new THREE.Shape([
    new THREE.Vector2(-w * 0.54, 0),
    new THREE.Vector2(w * 0.54, 0),
    new THREE.Vector2(0, h)
  ]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d * 1.06, bevelEnabled: false });
  g.translate(0, 0, -d * 0.53);
  return paintGeo(g, color);
}

// Вспомогательный конструктор гиперболоидной градирни (для ТЭЦ и АЭС).
function makeCoolingTowerGeo(rBottom, rTop, height, color) {
  const pts = [];
  const segs = 7;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const waist = 1 - 0.24 * Math.sin(t * Math.PI * 0.92);
    const r = THREE.MathUtils.lerp(rBottom, rTop, t) * waist;
    pts.push(new THREE.Vector2(r, t * height));
  }
  return paintGeo(new THREE.LatheGeometry(pts, 12), color);
}

// Создаёт процедурную 3D-модель здания (12 типов × уровни 1–3, до 600 треугольников) со всеми стадиями стройки.
// Ждёт type ('farm'|'aqua'|'tec'|'green'|'aes'|'fact'|'mine'|'oil'|'home'|'uni'|'road'|'base'), level (1..3) и опции { regionColor, roadPoints }.
function makeBuilding(type, level = 1, options = {}) {
  const lvl = type === 'aes' ? 1 : Math.max(1, Math.min(3, Math.round(level)));
  const regionColor = options.regionColor || '#e0b548';
  const group = new THREE.Group();
  group.name = `Building_${type}_L${lvl}`;

  const wallGeos = [];
  const roofGeos = [];
  const stitchPts = [];
  const animParts = [];
  let emitter = null; // { kind: 'smoke'|'steam', offset: Vector3 }
  let maxWallY = 7.0;

  const addBox = (target, w, h, d, col, x, y, z, ry = 0, withStitch = true) => {
    const g = paintGeo(new THREE.BoxGeometry(w, h, d), col);
    if (ry) g.rotateY(ry);
    g.translate(x, y + h * 0.5, z);
    target.push(g);
    if (withStitch) pushBoxStitches(stitchPts, w, h, d, x, y + h * 0.5, z, ry);
    if (target === wallGeos) maxWallY = Math.max(maxWallY, y + h);
  };

  const addWindows = (x, y, z, w, d, rows = 1, cols = 2, ry = 0) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let r = 0; r < rows; r++) {
      for (let k = 0; k < cols; k++) {
        const lx = (k - (cols - 1) * 0.5) * (w / (cols + 0.4));
        const ly = y + (r + 0.55) * 1.15;
        const lz = d * 0.51;
        const g = paintGeo(new THREE.BoxGeometry(0.68, 0.58, 0.14), '#ffe196');
        if (ry) g.rotateY(ry);
        g.translate(x + lx * c + lz * s, ly, z - lx * s + lz * c);
        wallGeos.push(g);
      }
    }
  };

  // Войлочная подложка-коврик под зданием (кроме ленты дороги на карте)
  if (!(type === 'road' && options.roadPoints)) {
    const pad = paintGeo(new THREE.CylinderGeometry(7.2, 7.6, 0.5, 14), '#cfc7b6');
    pad.translate(0, 0.25, 0);
    wallGeos.push(pad);
  }

  // ---------------- 1. FARM (Ферма: амбар, полосатое поле, стог; ур. 3 — силос) ----------------
  if (type === 'farm') {
    const strips = 2 + lvl * 2;
    for (let i = 0; i < strips; i++) {
      const col = i % 2 === 0 ? '#89a357' : '#c9b160';
      addBox(wallGeos, 5.6, 0.42, 0.9, col, 2.3, 0.45, -3.2 + i * 1.08, 0, false);
    }
    const bw = 3.8 + lvl * 0.55, bh = 2.6 + lvl * 0.45, bd = 3.2 + lvl * 0.35;
    addBox(wallGeos, bw, bh, bd, '#b84b3e', -2.3, 0.45, -0.5);
    addWindows(-2.3, 0.65, -0.5, bw, bd, 1, 2);
    const roof = makeGableRoofGeo(bw, 1.85, bd, '#e6dfd0');
    roof.translate(-2.3, 0.45 + bh, -0.5);
    roofGeos.push(roof);

    if (lvl >= 2) {
      addBox(wallGeos, 2.4, 2.0, 2.4, '#c75c4c', -2.3, 0.45, 2.7);
      const r2 = makeGableRoofGeo(2.4, 1.1, 2.4, '#dfd7c5');
      r2.translate(-2.3, 2.45, 2.7);
      roofGeos.push(r2);
    }
    // Стога сена
    for (let s = 0; s < Math.min(2, lvl); s++) {
      const hay = paintGeo(new THREE.SphereGeometry(1.25, 9, 7, 0, Math.PI * 2, 0, Math.PI * 0.62), '#dfb756');
      hay.translate(2.5 - s * 2.3, 0.5, 3.6);
      wallGeos.push(hay);
    }
    // Уровень 3 — высокая силосная башня с куполом
    if (lvl === 3) {
      const silo = paintGeo(new THREE.CylinderGeometry(1.35, 1.4, 6.8, 12), '#e8e2d3');
      silo.translate(-5.0, 3.85, 1.8);
      wallGeos.push(silo);
      maxWallY = Math.max(maxWallY, 7.3);
      const cap = paintGeo(new THREE.SphereGeometry(1.42, 12, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), '#b84b3e');
      cap.translate(-5.0, 7.25, 1.8);
      roofGeos.push(cap);
    }
  }

  // ---------------- 2. AQUA (Водовод: насосная и трубы-ленты к воде) ----------------
  else if (type === 'aqua') {
    const hw = 3.4 + lvl * 0.5, hh = 2.5 + lvl * 0.4;
    addBox(wallGeos, hw, hh, 3.2, '#e3e7e4', -1.8, 0.45, -1.2);
    addWindows(-1.8, 0.6, -1.2, hw, 3.2, 1, 2);
    const arch = paintGeo(new THREE.CylinderGeometry(1.7, 1.7, hw * 1.04, 10, 1, false, 0, Math.PI), '#4a8f9e');
    arch.rotateZ(Math.PI / 2);
    arch.rotateY(Math.PI / 2);
    arch.scale(1, 0.65, 1);
    arch.translate(-1.8, 0.45 + hh, -1.2);
    roofGeos.push(arch);

    for (let t = 0; t < lvl; t++) {
      const tank = paintGeo(new THREE.CylinderGeometry(1.35, 1.4, 2.2 + t * 0.4, 12), '#72b3c2');
      tank.translate(2.3, 1.55 + t * 0.2, -2.2 + t * 2.5);
      wallGeos.push(tank);
      const tCap = paintGeo(new THREE.ConeGeometry(1.45, 0.7, 12), '#f0eee6');
      tCap.translate(2.3, 2.95 + t * 0.4, -2.2 + t * 2.5);
      roofGeos.push(tCap);
    }
    // Изогнутые голубые трубы-ленты к воде
    const pipes = Math.min(3, lvl + 1);
    for (let p = 0; p < pipes; p++) {
      const zOff = -1.2 + p * 1.35;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-1.4, 1.4, zOff),
        new THREE.Vector3(1.2, 1.4, zOff + 1.5),
        new THREE.Vector3(4.5, 0.65, zOff + 3.2),
        new THREE.Vector3(6.8, 0.35, zOff + 4.1)
      ]);
      wallGeos.push(paintGeo(new THREE.TubeGeometry(curve, 10, 0.42, 6, false), '#4d9db0'));
    }
    if (lvl === 3) {
      const tower = paintGeo(new THREE.CylinderGeometry(0.55, 0.85, 5.4, 8), '#8a6b4e');
      tower.translate(-4.6, 3.15, 2.0);
      wallGeos.push(tower);
      const bulb = paintGeo(new THREE.SphereGeometry(1.65, 12, 9), '#58a6b8');
      bulb.scale(1, 0.82, 1);
      bulb.translate(-4.6, 6.4, 2.0);
      roofGeos.push(bulb);
      maxWallY = 6.2;
    }
  }

  // ---------------- 3. TEC (ТЭЦ: корпус и 1–2 градирни, пар) ----------------
  else if (type === 'tec') {
    const hallW = 3.8 + lvl * 0.7, hallH = 2.8 + lvl * 0.45;
    addBox(wallGeos, hallW, hallH, 3.2, '#b96d49', -1.8, 0.45, 1.6);
    addWindows(-1.8, 0.7, 1.6, hallW, 3.2, lvl >= 2 ? 2 : 1, 3);
    addBox(roofGeos, hallW + 0.3, 0.45, 3.5, '#5b534d', -1.8, 0.45 + hallH, 1.6, 0, false);

    // Труба с красно-белыми полосками
    const chH = 5.6 + lvl * 1.4;
    const ch = paintGeo(new THREE.CylinderGeometry(0.42, 0.68, chH, 9), '#dfd9cc');
    ch.translate(-3.8, 0.45 + chH * 0.5, -0.5);
    wallGeos.push(ch);
    const band = paintGeo(new THREE.CylinderGeometry(0.47, 0.52, 1.1, 9), '#c23b3b');
    band.translate(-3.8, chH - 0.5, -0.5);
    roofGeos.push(band);

    // 1 градирня на ур. 1, 2 градирни на ур. 2–3
    const towers = lvl === 1 ? 1 : 2;
    for (let i = 0; i < towers; i++) {
      const th = 4.6 + lvl * 0.75 - i * 0.4;
      const tx = 1.9 + i * 3.1 - (towers === 2 ? 1.1 : 0);
      const tz = -1.7 + i * 0.8;
      const ct = makeCoolingTowerGeo(2.05, 1.35, th, '#dad5c8');
      ct.translate(tx, 0.45, tz);
      wallGeos.push(ct);
      const rim = paintGeo(new THREE.TorusGeometry(1.33, 0.16, 6, 12), '#8b8378');
      rim.rotateX(Math.PI / 2);
      rim.translate(tx, 0.45 + th, tz);
      roofGeos.push(rim);
      maxWallY = Math.max(maxWallY, 0.45 + th);
    }
    emitter = { kind: 'steam', offset: new THREE.Vector3(1.4, 5.4 + lvl * 0.7, -1.5) };
  }

  // ---------------- 4. GREEN (Ветер и солнце: ветряки и наклонные панели, лопасти крутятся) ----------------
  else if (type === 'green') {
    const panels = 2 * lvl;
    for (let p = 0; p < panels; p++) {
      const row = Math.floor(p / 3);
      const col = p % 3;
      const px = -3.4 + col * 2.5;
      const pz = 2.0 + row * 2.1;
      const post = paintGeo(new THREE.CylinderGeometry(0.18, 0.22, 1.1, 6), '#7c6248');
      post.translate(px, 0.9, pz);
      wallGeos.push(post);
      const pan = paintGeo(new THREE.BoxGeometry(2.05, 0.18, 1.45), '#34587a');
      pan.rotateX(0.46);
      pan.translate(px, 1.55, pz);
      roofGeos.push(pan);
    }

    // 1..3 ветряка с вращающимися лопастями
    const rotorMat = new THREE.MeshStandardMaterial({ color: '#f6f3ea', roughness: 0.75 });
    for (let w = 0; w < lvl; w++) {
      const wx = (w - (lvl - 1) * 0.5) * 3.8;
      const wz = -2.0 + (w % 2) * 1.1;
      const mastH = 6.4 + w * 1.1 + (lvl === 3 ? 0.6 : 0);
      const mast = paintGeo(new THREE.CylinderGeometry(0.26, 0.48, mastH, 8), '#efece2');
      mast.translate(wx, 0.45 + mastH * 0.5, wz);
      wallGeos.push(mast);
      const nacelle = paintGeo(new THREE.CapsuleGeometry(0.42, 0.8, 4, 6), '#e6b14a');
      nacelle.rotateX(Math.PI / 2);
      nacelle.translate(wx, 0.45 + mastH, wz);
      roofGeos.push(nacelle);
      maxWallY = Math.max(maxWallY, 0.45 + mastH);

      // Вращающийся ротор из 3 фетровых лопастей
      const bladeGeos = [paintGeo(new THREE.SphereGeometry(0.42, 7, 6), '#d9534f')];
      for (let b = 0; b < 3; b++) {
        const bl = paintGeo(new THREE.BoxGeometry(0.44, 3.1, 0.12), '#f7f5ed');
        bl.translate(0, 1.65, 0);
        bl.rotateZ((b * Math.PI * 2) / 3);
        bladeGeos.push(bl);
      }
      const rotorMesh = new THREE.Mesh(mergeGeometries(bladeGeos, false), rotorMat);
      rotorMesh.position.set(wx, 0.45 + mastH, wz + 0.62);
      rotorMesh.castShadow = true;
      animParts.push({ kind: 'spinZ', mesh: rotorMesh, speed: 2.1 + w * 0.35, baseY: 0.45 + mastH });
    }
  }

  // ---------------- 5. AES (АЭС: только 1 уровень — купол и градирня, пар) ----------------
  else if (type === 'aes') {
    // Цилиндрический реактор с полусферическим защитным куполом
    const drum = paintGeo(new THREE.CylinderGeometry(2.65, 2.75, 3.8, 16), '#ebe7dc');
    drum.translate(-2.0, 2.35, 0.8);
    wallGeos.push(drum);
    const ring = paintGeo(new THREE.TorusGeometry(2.7, 0.2, 6, 16), '#e6b14a');
    ring.rotateX(Math.PI / 2);
    ring.translate(-2.0, 4.25, 0.8);
    wallGeos.push(ring);
    const dome = paintGeo(new THREE.SphereGeometry(2.68, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), '#f7f5ed');
    dome.translate(-2.0, 4.2, 0.8);
    roofGeos.push(dome);

    addBox(wallGeos, 3.2, 2.5, 2.6, '#cfd6d2', -1.8, 0.45, 3.6);
    addWindows(-1.8, 0.6, 3.6, 3.2, 2.6, 1, 2);

    // Большая градирня АЭС
    const ct = makeCoolingTowerGeo(2.5, 1.65, 6.8, '#dcd7ca');
    ct.translate(2.8, 0.45, -1.3);
    wallGeos.push(ct);
    const rim = paintGeo(new THREE.TorusGeometry(1.65, 0.18, 6, 14), '#538996');
    rim.rotateX(Math.PI / 2);
    rim.translate(2.8, 7.25, -1.3);
    roofGeos.push(rim);
    maxWallY = 7.3;
    emitter = { kind: 'steam', offset: new THREE.Vector3(2.8, 7.6, -1.3) };
  }

  // ---------------- 6. FACT (Завод: цех с пилообразной крышей, труба, дым) ----------------
  else if (type === 'fact') {
    const teeth = 1 + lvl; // 2, 3 или 4 зубца пилообразной крыши
    const toothW = 2.05;
    const totalW = teeth * toothW;
    const hallH = 2.8 + lvl * 0.45;
    const hallD = 4.2 + lvl * 0.45;

    addBox(wallGeos, totalW, hallH, hallD, '#9e5642', -0.4, 0.45, 0.6);
    addWindows(-0.4, 0.7, 0.6, totalW, hallD, lvl >= 2 ? 2 : 1, teeth + 1);

    // Зубья пилообразной крыши со светлыми зенитными окнами
    for (let i = 0; i < teeth; i++) {
      const x0 = -0.4 - totalW * 0.5 + i * toothW;
      const sawShape = new THREE.Shape([
        new THREE.Vector2(0, 0),
        new THREE.Vector2(toothW, 0),
        new THREE.Vector2(toothW * 0.18, 1.55)
      ]);
      const saw = new THREE.ExtrudeGeometry(sawShape, { depth: hallD * 1.03, bevelEnabled: false });
      saw.translate(x0, 0.45 + hallH, 0.6 - hallD * 0.515);
      roofGeos.push(paintGeo(saw, '#4e5f66'));

      const skyWin = paintGeo(new THREE.BoxGeometry(0.16, 1.15, hallD * 0.9), '#ffe39b');
      skyWin.rotateZ(0.12);
      skyWin.translate(x0 + toothW * 0.12, 0.45 + hallH + 0.65, 0.6);
      roofGeos.push(skyWin);
    }

    if (lvl >= 2) {
      addBox(wallGeos, 2.8, 2.2, 2.6, '#b87654', 2.6, 0.45, -2.8);
      addBox(roofGeos, 3.0, 0.35, 2.8, '#5a686e', 2.6, 2.65, -2.8, 0, false);
    }

    // Дымовые трубы (1 на ур. 1–2, 2 на ур. 3)
    const chH = 6.2 + lvl * 1.45;
    const ch1 = paintGeo(new THREE.CylinderGeometry(0.48, 0.78, chH, 10), '#7a4437');
    ch1.translate(-3.4, 0.45 + chH * 0.5, -2.4);
    wallGeos.push(ch1);
    const crown = paintGeo(new THREE.CylinderGeometry(0.6, 0.52, 0.55, 10), '#332c2a');
    crown.translate(-3.4, 0.45 + chH, -2.4);
    roofGeos.push(crown);

    if (lvl === 3) {
      const ch2 = paintGeo(new THREE.CylinderGeometry(0.38, 0.62, chH * 0.78, 9), '#8c5141');
      ch2.translate(-1.4, 0.45 + chH * 0.39, -2.7);
      wallGeos.push(ch2);
    }
    maxWallY = 0.45 + chH;
    emitter = { kind: 'smoke', offset: new THREE.Vector3(-3.4, 0.75 + chH, -2.4) };
  }

  // ---------------- 7. MINE (Рудник: копёр с вращающимся колесом и отвал) ----------------
  else if (type === 'mine') {
    // Ступенчатый террасный отвал породы
    const dumpTiers = 1 + lvl;
    for (let t = 0; t < dumpTiers; t++) {
      const r = (2.8 + lvl * 0.35) - t * 0.68;
      const tier = paintGeo(new THREE.ConeGeometry(r, 1.5, 9), t % 2 === 0 ? '#966d4a' : '#ad825a');
      tier.translate(2.5, 0.45 + t * 1.05 + 0.75, 1.4);
      wallGeos.push(tier);
    }

    // Шахтный дом и деревянный А-образный копёр
    addBox(wallGeos, 3.0 + lvl * 0.4, 2.3, 2.8, '#6e767a', -2.1, 0.45, 0.2);
    const frameH = 5.4 + lvl * 1.25;
    for (const sx of [-1.05, 1.05]) {
      for (const sz of [-0.95, 0.95]) {
        const leg = paintGeo(new THREE.CylinderGeometry(0.18, 0.24, frameH, 6), '#5e432f');
        leg.rotateZ(sx * 0.14);
        leg.rotateX(-sz * 0.12);
        leg.translate(-2.1 + sx * 0.6, 0.45 + frameH * 0.5, 0.2 + sz * 0.6);
        wallGeos.push(leg);
      }
    }
    addBox(roofGeos, 1.8, 0.45, 1.8, '#8a5d3b', -2.1, 0.45 + frameH, 0.2, 0, false);
    maxWallY = 0.45 + frameH;

    // Вращающееся шкивное колесо на вершине копра
    const wheelParts = [
      paintGeo(new THREE.TorusGeometry(1.15, 0.16, 6, 14), '#d9a441'),
      paintGeo(new THREE.BoxGeometry(2.2, 0.16, 0.14), '#d9a441'),
      paintGeo(new THREE.BoxGeometry(0.16, 2.2, 0.14), '#d9a441')
    ];
    const wheelMesh = new THREE.Mesh(
      mergeGeometries(wheelParts, false),
      new THREE.MeshStandardMaterial({ roughness: 0.7, vertexColors: true })
    );
    wheelMesh.position.set(-2.1, 1.1 + frameH, 0.2);
    wheelMesh.castShadow = true;
    animParts.push({ kind: 'spinZ', mesh: wheelMesh, speed: 1.85, baseY: 1.1 + frameH });
  }

  // ---------------- 8. OIL (Промысел: кивающая качалка и резервуары) ----------------
  else if (type === 'oil') {
    // Цилиндрические резервуары нефти (1..3 по уровню)
    for (let t = 0; t < lvl; t++) {
      const ang = t * 1.45 - 0.6;
      const tx = 2.6 + Math.cos(ang) * 1.6;
      const tz = -1.8 + t * 2.25;
      const th = 2.4 + (t === 0 ? lvl * 0.4 : 0);
      const tank = paintGeo(new THREE.CylinderGeometry(1.45, 1.48, th, 12), '#e8e2d2');
      tank.translate(tx, 0.45 + th * 0.5, tz);
      wallGeos.push(tank);
      const stripe = paintGeo(new THREE.CylinderGeometry(1.50, 1.50, 0.42, 12), '#e0a93f');
      stripe.translate(tx, 0.45 + th * 0.65, tz);
      wallGeos.push(stripe);
      const lid = paintGeo(new THREE.ConeGeometry(1.52, 0.45, 12), '#c7c1b2');
      lid.translate(tx, 0.45 + th + 0.22, tz);
      roofGeos.push(lid);
    }

    // Станок-качалка (1 на ур. 1–2, 2 на ур. 3)
    const jacks = lvl === 3 ? 2 : 1;
    const beamMat = new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true });
    for (let j = 0; j < jacks; j++) {
      const jx = -2.4 + j * 1.2;
      const jz = j === 0 ? 0.4 : -3.2;
      const postH = 3.5 + (lvl >= 2 ? 0.5 : 0);

      // Опорная А-стойка
      for (const s of [-0.55, 0.55]) {
        const leg = paintGeo(new THREE.CylinderGeometry(0.18, 0.24, postH, 6), '#3a484f');
        leg.rotateX(s * 0.22);
        leg.translate(jx, 0.45 + postH * 0.5, jz + s * 0.5);
        wallGeos.push(leg);
      }
      addBox(wallGeos, 1.6, 1.1, 1.3, '#52626b', jx + 1.4, 0.45, jz, 0, false);
      maxWallY = Math.max(maxWallY, 0.45 + postH + 1.2);

      // Качающийся балансир с «головой лошади»
      const beam = paintGeo(new THREE.BoxGeometry(4.2, 0.42, 0.45), '#e0a63b');
      const head = paintGeo(new THREE.CylinderGeometry(1.1, 1.1, 0.52, 8, 1, false, -0.5, 1.3), '#c23b3b');
      head.rotateX(Math.PI / 2);
      head.translate(-1.85, -0.15, 0);
      const weight = paintGeo(new THREE.BoxGeometry(0.95, 1.05, 0.7), '#c23b3b');
      weight.translate(1.9, -0.2, 0);

      const beamMesh = new THREE.Mesh(mergeGeometries([beam, head, weight], false), beamMat);
      beamMesh.position.set(jx, 0.55 + postH, jz);
      beamMesh.castShadow = true;
      animParts.push({ kind: 'nodZ', mesh: beamMesh, speed: 2.3, phase: j * 2.1, baseY: 0.55 + postH });
    }
  }

  // ---------------- 9. HOME (Жильё и школы: 2–4 домика + школа с флажком) ----------------
  else if (type === 'home') {
    // П-образная/Г-образная школа с тёплыми окнами и флажком на крыше
    const sh = 2.4 + lvl * 0.55;
    addBox(wallGeos, 4.4, sh, 2.2, '#f0eadc', 0.0, 0.45, -2.2);
    addWindows(0.0, 0.65, -2.2, 4.4, 2.2, lvl >= 2 ? 2 : 1, 3);
    const sRoof = makeGableRoofGeo(4.4, 1.2, 2.2, '#4d8794');
    sRoof.translate(0.0, 0.45 + sh, -2.2);
    roofGeos.push(sRoof);

    // Флажок над школой
    const pole = paintGeo(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 5), '#6e5239');
    pole.translate(0.0, 0.45 + sh + 1.9, -2.2);
    roofGeos.push(pole);
    const flag = paintGeo(new THREE.BoxGeometry(1.3, 0.75, 0.12), '#52b2bf');
    flag.translate(0.68, 0.45 + sh + 2.55, -2.2);
    roofGeos.push(flag);

    // 2–4 жилых домика вокруг школьного двора
    const houseCount = 1 + lvl; // 2, 3, 4 домика
    const coords = [[-3.1, 2.1], [2.9, 2.0], [0.0, 3.3], [-3.6, -0.6]];
    const roofs = ['#c95f49', '#d99e43', '#73966f', '#b36a4c'];
    for (let i = 0; i < houseCount; i++) {
      const [hx, hz] = coords[i];
      const hh = 1.9 + (lvl === 3 && i < 2 ? 1.2 : 0) + (i % 2) * 0.4;
      addBox(wallGeos, 2.3, hh, 2.0, '#ebe3d1', hx, 0.45, hz, (i - 1) * 0.2);
      addWindows(hx, 0.55, hz, 2.1, 2.0, hh > 2.6 ? 2 : 1, 2, (i - 1) * 0.2);
      const hr = makeGableRoofGeo(2.3, 1.05, 2.0, roofs[i]);
      hr.rotateY((i - 1) * 0.2);
      hr.translate(hx, 0.45 + hh, hz);
      roofGeos.push(hr);
    }
  }

  // ---------------- 10. UNI (Университет и IT: корпус с куполом и антенной) ----------------
  else if (type === 'uni') {
    const mainH = 2.9 + lvl * 0.5;
    addBox(wallGeos, 4.6, mainH, 3.2, '#f2eee3', 0, 0.45, 0.5);
    addWindows(0, 0.65, 0.5, 4.6, 3.2, lvl >= 2 ? 2 : 1, 3);

    // Боковые крылья со 2-го уровня и IT-башня на 3-м уровне
    if (lvl >= 2) {
      addBox(wallGeos, 2.2, mainH * 0.85, 2.6, '#e6e1d3', -3.3, 0.45, 1.1);
      addBox(wallGeos, 2.2, mainH * 0.85, 2.6, '#e6e1d3', 3.3, 0.45, 1.1);
      addBox(roofGeos, 2.4, 0.35, 2.8, '#3f7685', -3.3, 0.45 + mainH * 0.85, 1.1, 0, false);
      addBox(roofGeos, 2.4, 0.35, 2.8, '#3f7685', 3.3, 0.45 + mainH * 0.85, 1.1, 0, false);
    }
    if (lvl === 3) {
      addBox(wallGeos, 2.3, 6.2, 2.3, '#43798a', 2.8, 0.45, -2.1);
      addWindows(2.8, 0.8, -2.1, 2.2, 2.3, 3, 2);
      addBox(roofGeos, 2.5, 0.35, 2.5, '#f2eee3', 2.8, 6.65, -2.1, 0, false);
    }

    // Центральный барабан, купол обсерватории и высокая IT-антенна
    const drum = paintGeo(new THREE.CylinderGeometry(1.75, 1.85, 1.1, 14), '#dfd9c9');
    drum.translate(0, 0.45 + mainH + 0.55, 0.5);
    wallGeos.push(drum);
    const dome = paintGeo(new THREE.SphereGeometry(1.8, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.55), '#367d8e');
    dome.translate(0, 0.45 + mainH + 1.05, 0.5);
    roofGeos.push(dome);

    const antH = 3.0 + lvl * 1.1;
    const ant = paintGeo(new THREE.CylinderGeometry(0.08, 0.22, antH, 6), '#d9a441');
    ant.translate(0, 0.45 + mainH + 2.5 + antH * 0.5, 0.5);
    roofGeos.push(ant);
    const tip = paintGeo(new THREE.SphereGeometry(0.34, 8, 6), '#ffd778');
    tip.translate(0, 0.45 + mainH + 2.5 + antH, 0.5);
    roofGeos.push(tip);
    maxWallY = Math.max(maxWallY, 0.45 + mainH + 1.2);
  }

  // ---------------- 11. ROAD (Дороги: лента дороги через район, машинки-бусины едут) ----------------
  else if (type === 'road') {
    const pts = options.roadPoints || [
      new THREE.Vector3(-6.2, 0.32, 3.2),
      new THREE.Vector3(-2.0, 0.32, -1.4),
      new THREE.Vector3(2.2, 0.32, 1.4),
      new THREE.Vector3(6.2, 0.32, -2.8)
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.35);
    const len = curve.getLength();
    const steps = Math.max(14, Math.min(90, Math.round(len / 3.5)));
    const halfW = 1.15 + lvl * 0.38;

    // Плоская войлочная лента дороги с белыми штрихами разметки
    const pos = new Float32Array((steps + 1) * 2 * 3);
    const idx = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const nx = -tan.z, nz = tan.x;
      const nl = Math.hypot(nx, nz) || 1;
      const rx = (nx / nl) * halfW, rz = (nz / nl) * halfW;
      const vi = s * 2;
      pos[vi * 3] = p.x - rx; pos[vi * 3 + 1] = p.y; pos[vi * 3 + 2] = p.z - rz;
      pos[(vi + 1) * 3] = p.x + rx; pos[(vi + 1) * 3 + 1] = p.y; pos[(vi + 1) * 3 + 2] = p.z + rz;
      if (s < steps) {
        const a = s * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    rGeo.setIndex(idx);
    wallGeos.push(paintGeo(rGeo, '#595854'));

    // Пунктирная осевая строчка дороги
    const dashCount = Math.max(4, Math.floor(len / 5.5));
    for (let d = 0; d < dashCount; d++) {
      const t = (d + 0.5) / dashCount;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      const dash = paintGeo(new THREE.BoxGeometry(0.32, 0.14, 1.5), '#f3efe2');
      dash.rotateY(Math.atan2(tan.x, tan.z));
      dash.translate(p.x, p.y + 0.1, p.z);
      roofGeos.push(dash);
    }

    // На ур. 2–3 деревянная арочка-путепровод в витрине
    if (!options.roadPoints && lvl >= 2) {
      const arch = paintGeo(new THREE.TorusGeometry(2.4, 0.28, 6, 12, Math.PI), '#9e724b');
      arch.translate(0, 0.35, 0);
      roofGeos.push(arch);
    }

    // Деревянные машинки-бусины, которые едут по кривой дороги
    const carColors = ['#e0a63b', '#c94c4c', '#5ca6b5', '#e8e2d2'];
    const carCount = 1 + lvl;
    for (let c = 0; c < carCount; c++) {
      const body = paintGeo(new THREE.CapsuleGeometry(0.52, 0.9, 4, 6), carColors[c % carColors.length]);
      body.rotateX(Math.PI / 2);
      body.translate(0, 0.55, 0);
      const cab = paintGeo(new THREE.SphereGeometry(0.44, 7, 5), '#f7f4eb');
      cab.translate(0, 0.92, -0.05);
      const carMesh = new THREE.Mesh(
        mergeGeometries([body, cab], false),
        new THREE.MeshStandardMaterial({ roughness: 0.65, vertexColors: true })
      );
      carMesh.castShadow = true;
      animParts.push({
        kind: 'roadCar',
        mesh: carMesh,
        curve,
        offset: c / carCount,
        dir: c % 2 === 0 ? 1 : -1,
        lane: (c % 2 === 0 ? 0.42 : -0.42) * halfW,
        speed: (options.roadPoints ? 18 : 7.5) / Math.max(12, len)
      });
    }
    maxWallY = 3.2;
  }

  // ---------------- 12. BASE (Военная база: ангары, вышка, флаг цвета области колышется) ----------------
  else if (type === 'base') {
    // Полукруглые войлочные ангары (1..3 по уровню)
    for (let h = 0; h < lvl; h++) {
      const hx = -2.2 + (h % 2) * 4.2;
      const hz = 1.8 - Math.floor(h / 2) * 3.8;
      const hangar = paintGeo(new THREE.CylinderGeometry(1.75, 1.75, 3.8, 10, 1, false, 0, Math.PI), '#637550');
      hangar.rotateZ(Math.PI / 2);
      hangar.rotateY(Math.PI / 2);
      hangar.translate(hx, 0.45, hz);
      wallGeos.push(hangar);
      const gate = paintGeo(new THREE.BoxGeometry(1.5, 1.3, 3.92), '#3b4731');
      gate.translate(hx, 1.1, hz);
      wallGeos.push(gate);
    }

    // Сторожевая вышка на 4 опорах
    const twH = 4.2 + lvl * 0.9;
    const wx = 2.6, wz = -2.2;
    for (const lx of [-0.6, 0.6]) {
      for (const lz of [-0.6, 0.6]) {
        const post = paintGeo(new THREE.CylinderGeometry(0.14, 0.18, twH, 5), '#6b4d34');
        post.translate(wx + lx, 0.45 + twH * 0.5, wz + lz);
        wallGeos.push(post);
      }
    }
    addBox(wallGeos, 2.0, 1.2, 2.0, '#7c8c62', wx, 0.45 + twH, wz);
    const tRoof = paintGeo(new THREE.ConeGeometry(1.7, 1.1, 4), '#4c593c');
    tRoof.rotateY(Math.PI / 4);
    tRoof.translate(wx, 0.45 + twH + 1.75, wz);
    roofGeos.push(tRoof);

    // Флагшток и колышущийся флаг цвета области
    const poleH = 6.2 + lvl * 0.8;
    const pole = paintGeo(new THREE.CylinderGeometry(0.12, 0.16, poleH, 6), '#dfd9cb');
    pole.translate(-3.6, 0.45 + poleH * 0.5, -2.5);
    wallGeos.push(pole);
    maxWallY = 0.45 + poleH;

    const flagGeo = new THREE.PlaneGeometry(2.8, 1.65, 6, 2);
    flagGeo.translate(1.4, 0, 0);
    const flagMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(regionColor),
      roughness: 0.82,
      sheen: 0.75,
      side: THREE.DoubleSide
    });
    const flagMesh = new THREE.Mesh(flagGeo, flagMat);
    flagMesh.position.set(-3.55, 0.35 + poleH - 0.85, -2.5);
    flagMesh.castShadow = true;
    // Сохраняем базовые координаты для волнового колыхания
    flagMesh.userData.baseX = Float32Array.from(flagGeo.attributes.position.array);
    animParts.push({ kind: 'flagWave', mesh: flagMesh, baseY: flagMesh.position.y });
  }

  // Собираем основные части модели здания в единую структуру для плавной стройки setProgress(group, t)
  const contentGroup = new THREE.Group();
  group.add(contentGroup);

  const wallMat = createBuildingClipMaterial(sharedFeltRefs);
  const roofMat = new THREE.MeshPhysicalMaterial({
    roughness: 0.84, sheen: 0.65, sheenRoughness: 0.8, vertexColors: true, side: THREE.DoubleSide
  });

  const wallsMesh = wallGeos.length ? new THREE.Mesh(mergeGeometries(wallGeos, false), wallMat) : null;
  if (wallsMesh) {
    wallsMesh.castShadow = true;
    wallsMesh.receiveShadow = true;
    contentGroup.add(wallsMesh);
  }

  const roofGroup = new THREE.Group();
  if (roofGeos.length) {
    const roofMesh = new THREE.Mesh(mergeGeometries(roofGeos, false), roofMat);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    roofGroup.add(roofMesh);
  }
  contentGroup.add(roofGroup);

  // Видимые пунктирные стежки светлой нитью по рёбрам здания
  let stitchLines = null;
  if (stitchPts.length) {
    const lGeo = new THREE.BufferGeometry();
    lGeo.setAttribute('position', new THREE.Float32BufferAttribute(stitchPts, 3));
    stitchLines = new THREE.LineSegments(
      lGeo,
      new THREE.LineDashedMaterial({ color: 0xf7f4e8, dashSize: 0.75, gapSize: 0.55, transparent: true, opacity: 0.82 })
    );
    stitchLines.computeLineDistances();
    roofGroup.add(stitchLines);
  }

  for (const ap of animParts) {
    contentGroup.add(ap.mesh);
  }

  // Вспомогательные группы стадий стройки (создаются лениво при вызове setProgress < 1, чтобы не тратить ресурсы на готовых зданиях)
  group.userData = {
    type,
    level: lvl,
    contentGroup,
    wallsMesh,
    wallMat,
    roofGroup,
    stitchLines,
    animParts,
    emitter,
    maxWallY,
    progress: 1.0,
    buildRig: null,
    demolished: false
  };

  return group;
}

// Лениво создаёт реквизит стройплощадки: колышки с ленточкой, котлован с кучкой земли, деревянные леса и поворотный кран.
function ensureConstructionRig(group) {
  if (group.userData.buildRig) return group.userData.buildRig;

  const maxH = group.userData.maxWallY || 7.5;

  // 1. Колышки с красно-золотой ленточкой (t = 0 .. 0.28)
  const pegsGeos = [];
  const R = 5.6;
  const corners = [[-R, -R], [R, -R], [R, R], [-R, R]];
  for (let i = 0; i < 4; i++) {
    const [cx, cz] = corners[i];
    const [nx, nz] = corners[(i + 1) % 4];
    const peg = paintGeo(new THREE.CylinderGeometry(0.24, 0.2, 2.3, 6), '#c99355');
    peg.translate(cx, 1.15, cz);
    pegsGeos.push(peg);

    const midX = (cx + nx) * 0.5, midZ = (cz + nz) * 0.5;
    const len = Math.hypot(nx - cx, nz - cz);
    const rib = paintGeo(new THREE.BoxGeometry(len, 0.34, 0.12), i % 2 === 0 ? '#d94848' : '#e6b14a');
    rib.rotateY(-Math.atan2(nz - cz, nx - cx));
    rib.translate(midX, 1.75, midZ);
    pegsGeos.push(rib);
  }
  const pegsMesh = new THREE.Mesh(
    mergeGeometries(pegsGeos, false),
    new THREE.MeshStandardMaterial({ roughness: 0.8, vertexColors: true })
  );
  pegsMesh.castShadow = true;

  // 2. Разметка, тёмный котлован и кучка выкопанной земли (t = 0 .. 0.25+)
  const pitGeos = [
    paintGeo(new THREE.BoxGeometry(9.2, 0.35, 9.2), '#453528'),
    paintGeo(new THREE.BoxGeometry(9.8, 0.18, 9.8), '#dfd6c3')
  ];
  pitGeos[0].translate(0, 0.22, 0);
  pitGeos[1].translate(0, 0.09, 0);
  const mound1 = paintGeo(new THREE.SphereGeometry(2.3, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), '#7d5f43');
  mound1.translate(6.6, 0.1, 3.6);
  const mound2 = paintGeo(new THREE.SphereGeometry(1.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55), '#8f6e4f');
  mound2.translate(5.1, 0.1, 5.4);
  pitGeos.push(mound1, mound2);
  const pitMesh = new THREE.Mesh(
    mergeGeometries(pitGeos, false),
    new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true })
  );
  pitMesh.castShadow = true;

  // 3. Деревянные леса и поворотный башенный кран (t = 0.25 .. 0.99)
  const scafGroup = new THREE.Group();
  const scafGeos = [];
  const scH = Math.min(9.5, maxH + 0.6);
  const sR = 5.1;
  for (const sx of [-sR, sR]) {
    for (const sz of [-sR, sR]) {
      const post = paintGeo(new THREE.CylinderGeometry(0.18, 0.2, scH, 5), '#9e7448');
      post.translate(sx, scH * 0.5, sz);
      scafGeos.push(post);
    }
  }
  for (let tier = 1; tier <= 3; tier++) {
    const ty = (scH * tier) / 3.2;
    for (const s of [-sR, sR]) {
      const b1 = paintGeo(new THREE.BoxGeometry(sR * 2.05, 0.22, 0.45), '#b88b58');
      b1.translate(0, ty, s);
      const b2 = paintGeo(new THREE.BoxGeometry(0.45, 0.22, sR * 2.05), '#b88b58');
      b2.translate(s, ty, 0);
      scafGeos.push(b1, b2);
    }
  }
  // Мачта крана
  const mastH = scH + 3.4;
  const craneMast = paintGeo(new THREE.BoxGeometry(0.75, mastH, 0.75), '#d99f38');
  craneMast.translate(-6.2, mastH * 0.5, -5.6);
  scafGeos.push(craneMast);

  const scafMesh = new THREE.Mesh(
    mergeGeometries(scafGeos, false),
    new THREE.MeshStandardMaterial({ roughness: 0.82, vertexColors: true })
  );
  scafMesh.castShadow = true;
  scafGroup.add(scafMesh);

  // Стрела крана, которая поворачивается вокруг мачты
  const jibGeos = [];
  const jibArm = paintGeo(new THREE.BoxGeometry(9.6, 0.52, 0.55), '#e6b14a');
  jibArm.translate(2.9, 0, 0);
  const counterWeight = paintGeo(new THREE.BoxGeometry(1.5, 0.9, 0.9), '#5e5852');
  counterWeight.translate(-1.8, -0.1, 0);
  const cable = paintGeo(new THREE.CylinderGeometry(0.06, 0.06, 3.2, 4), '#eae6dc');
  cable.translate(6.6, -1.6, 0);
  const hook = paintGeo(new THREE.BoxGeometry(0.9, 0.65, 0.9), '#c23b3b');
  hook.translate(6.6, -3.2, 0);
  jibGeos.push(jibArm, counterWeight, cable, hook);

  const craneJib = new THREE.Mesh(
    mergeGeometries(jibGeos, false),
    new THREE.MeshStandardMaterial({ roughness: 0.76, vertexColors: true })
  );
  craneJib.position.set(-6.2, mastH + 0.25, -5.6);
  craneJib.castShadow = true;
  scafGroup.add(craneJib);

  group.add(pegsMesh, pitMesh, scafGroup);

  const rig = { pegsMesh, pitMesh, scafGroup, craneJib };
  group.userData.buildRig = rig;
  return rig;
}

// Непрерывно обновляет стадию стройки здания от t = 0 до t = 1.
// Ждёт THREE.Group из makeBuilding и число t ∈ [0, 1] (плюс необязательный флаг silent).
function setProgress(group, t, silent = false) {
  if (!group || !group.userData) return;
  const ud = group.userData;
  const clamped = Math.max(0, Math.min(1, Number(t) || 0));
  const prev = ud.progress;
  ud.progress = clamped;

  // Если здание было разрушено диверсией, восстанавливаем его геометрию
  if (ud.demolished) {
    ud.demolished = false;
    group.visible = true;
    ud.contentGroup.rotation.set(0, 0, 0);
    ud.contentGroup.position.set(0, 0, 0);
    ud.contentGroup.scale.set(1, 1, 1);
    if (ud.rubbleMesh) ud.rubbleMesh.visible = false;
  }

  // Полностью готовое здание (t = 1)
  if (clamped >= 0.999) {
    if (ud.buildRig) {
      ud.buildRig.pegsMesh.visible = false;
      ud.buildRig.pitMesh.visible = false;
      ud.buildRig.scafGroup.visible = false;
    }
    if (ud.wallsMesh) ud.wallsMesh.visible = true;
    ud.wallMat.userData.uniforms.uClipY.value = 999.0;
    ud.wallMat.userData.uniforms.uKnittingBand.value = 0.0;
    ud.roofGroup.visible = true;
    ud.roofGroup.position.y = 0;
    for (const ap of ud.animParts) {
      ap.mesh.visible = true;
      if (ap.baseY !== undefined) ap.mesh.position.y = ap.baseY;
    }

    // Эффект завершения стройки на t = 1: подскок (squash & stretch), облачко ворса и золотая искра
    if (!silent && prev < 0.995 && Proto3D._ctx && !Proto3D._ctx.calm) {
      Proto3D._ctx.triggerBuildFinishFX(group);
    }
    if (Proto3D._ctx) Proto3D._ctx.wake();
    return;
  }

  const rig = ensureConstructionRig(group);

  // Стадия 0 и 0–0.25: колышки с ленточкой, разметка, котлован и кучка земли
  rig.pegsMesh.visible = clamped < 0.60;
  const pegScale = clamped < 0.45 ? 1.0 : 1.0 - (clamped - 0.45) / 0.15;
  rig.pegsMesh.scale.set(1, Math.max(0.01, pegScale), 1);

  if (clamped <= 0.002) {
    rig.pitMesh.visible = false;
  } else {
    rig.pitMesh.visible = clamped < 0.88;
    const pitGrow = smoothstep(0.0, 0.25, clamped) * (1.0 - smoothstep(0.68, 0.88, clamped));
    rig.pitMesh.scale.set(0.65 + 0.35 * smoothstep(0.0, 0.22, clamped), Math.max(0.02, pitGrow), 0.65 + 0.35 * smoothstep(0.0, 0.22, clamped));
  }

  // Стадия 0.25–0.55: поднимаются деревянные леса, поворачивается стрела крана
  if (clamped < 0.25) {
    rig.scafGroup.visible = false;
  } else {
    rig.scafGroup.visible = true;
    const scafT = smoothstep(0.25, 0.55, clamped);
    rig.scafGroup.scale.set(1, Math.max(0.02, scafT), 1);
    rig.craneJib.rotation.y = -0.6 + (clamped - 0.25) * 6.4;
  }

  // Стадия 0.55–0.90: стены растут слоями снизу вверх
  if (clamped < 0.55) {
    if (ud.wallsMesh) ud.wallsMesh.visible = false;
  } else {
    if (ud.wallsMesh) ud.wallsMesh.visible = true;
    const wallFrac = (clamped - 0.55) / 0.35; // 0..1
    // Мягкие «ряды вязки» (14 слоёв с плавным переходом внутри слоя)
    const rows = 14;
    const layered = (Math.floor(wallFrac * rows) + smoothstep(0.15, 0.85, (wallFrac * rows) % 1)) / rows;
    const clipH = 0.25 + Math.min(1, layered) * (ud.maxWallY + 0.6);
    ud.wallMat.userData.uniforms.uClipY.value = clipH;
    ud.wallMat.userData.uniforms.uKnittingBand.value = 1.0;
  }

  // Стадия 0.90–1.00: крыша и верхние детали опускаются сверху с отскоком
  if (clamped < 0.90) {
    ud.roofGroup.visible = false;
    for (const ap of ud.animParts) ap.mesh.visible = false;
  } else {
    ud.roofGroup.visible = true;
    const roofFrac = (clamped - 0.90) / 0.10;
    const dropOffset = (1.0 - easeOutBounce(roofFrac)) * 11.5;
    ud.roofGroup.position.y = dropOffset;
    for (const ap of ud.animParts) {
      ap.mesh.visible = true;
      if (ap.baseY !== undefined) ap.mesh.position.y = ap.baseY + dropOffset;
    }
  }

  if (Proto3D._ctx) Proto3D._ctx.wake();
}

// Анимация диверсии/сноса: здание кренится, оседает в кучку с серым дымом и исчезает через 2 секунды.
// Ждёт THREE.Group здания.
function demolish(group) {
  if (!group || !group.userData) return;
  const ud = group.userData;
  if (ud.buildRig) {
    ud.buildRig.pegsMesh.visible = false;
    ud.buildRig.pitMesh.visible = false;
    ud.buildRig.scafGroup.visible = false;
  }
  ud.wallMat.userData.uniforms.uClipY.value = 999.0;
  ud.wallMat.userData.uniforms.uKnittingBand.value = 0.0;
  if (ud.wallsMesh) ud.wallsMesh.visible = true;
  ud.roofGroup.visible = true;
  ud.roofGroup.position.y = 0;
  ud.demolished = true;

  // Создаём кучку войлочных обломков, в которую оседает здание
  if (!ud.rubbleMesh) {
    const rGeos = [];
    const rnd = mulberry32(hashString('rubble_pile'));
    const cols = ['#8c7d70', '#6e6259', '#a68d76', '#574e48'];
    for (let i = 0; i < 11; i++) {
      const ang = rnd() * Math.PI * 2;
      const rad = rnd() * 4.2;
      const lump = paintGeo(new THREE.DodecahedronGeometry(1.0 + rnd() * 1.1, 0), cols[i % cols.length]);
      lump.scale(1.2, 0.58, 1.1);
      lump.rotateY(rnd() * 3);
      lump.translate(Math.cos(ang) * rad, 0.5 + rnd() * 0.6, Math.sin(ang) * rad);
      rGeos.push(lump);
    }
    ud.rubbleMesh = new THREE.Mesh(
      mergeGeometries(rGeos, false),
      new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true })
    );
    ud.rubbleMesh.castShadow = true;
    group.add(ud.rubbleMesh);
  }
  ud.rubbleMesh.visible = true;
  ud.rubbleMesh.scale.set(0.2, 0.2, 0.2);

  if (Proto3D._ctx) {
    Proto3D._ctx.startDemolishTask(group);
  }
}

// ============================================================================
// СТОПКИ АРМИЙ И ФИГУРКИ 4 ТИПОВ: makeStack
// ============================================================================

// Рисует текстуру знамени со счётчиком бригад и двумя полосками: состав (#f2c14e) и дух (#9fe0c0).
function createStackBannerTexture(regionColor, count, avgStrength, avgOrg) {
  const W = 192, H = 108;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const cx = cv.getContext('2d');

  // Подложка знамени в цвете области со светлой войлочной обводкой
  const bx = 24, by = 8, bw = 144, bh = 56, r = 14;
  cx.fillStyle = 'rgba(15, 24, 27, 0.42)';
  cx.beginPath();
  cx.roundRect(bx + 3, by + 5, bw, bh, r);
  cx.fill();

  cx.fillStyle = regionColor;
  cx.strokeStyle = '#f6f4ec';
  cx.lineWidth = 5;
  cx.beginPath();
  cx.roundRect(bx, by, bw, bh, r);
  cx.fill();
  cx.stroke();

  // Казахский ромбик-тумарша слева и число бригад
  cx.fillStyle = '#f6f4ec';
  cx.save();
  cx.translate(bx + 32, by + bh * 0.5);
  cx.rotate(Math.PI / 4);
  cx.fillRect(-9, -9, 18, 18);
  cx.fillStyle = regionColor;
  cx.fillRect(-4, -4, 8, 8);
  cx.restore();

  cx.fillStyle = '#182427';
  cx.strokeStyle = 'rgba(246,244,236,0.85)';
  cx.lineWidth = 4;
  cx.font = '700 32px "Golos Text", system-ui, sans-serif';
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  const txt = String(count);
  cx.strokeText(txt, bx + bw * 0.63, by + bh * 0.52);
  cx.fillText(txt, bx + bw * 0.63, by + bh * 0.52);

  // Две тонкие полоски под знаменем: состав (жёлтая #f2c14e) и дух (мятная #9fe0c0)
  const px = 28, py = 74, pw = 136, ph = 22;
  cx.fillStyle = 'rgba(16, 26, 29, 0.86)';
  cx.strokeStyle = 'rgba(246, 244, 236, 0.65)';
  cx.lineWidth = 2.5;
  cx.beginPath();
  cx.roundRect(px, py, pw, ph, 7);
  cx.fill();
  cx.stroke();

  const sFrac = Math.max(0.04, Math.min(1, avgStrength / 100));
  const oFrac = Math.max(0.04, Math.min(1, avgOrg / 100));
  const innerW = pw - 10;

  cx.fillStyle = '#f2c14e';
  cx.beginPath();
  cx.roundRect(px + 5, py + 4, innerW * sFrac, 6, 3);
  cx.fill();

  cx.fillStyle = '#9fe0c0';
  cx.beginPath();
  cx.roundRect(px + 5, py + 12, innerW * oFrac, 6, 3);
  cx.fill();

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Строит одну игрушечную фигурку бригады ('inf'|'art'|'arm'|'air', до 250 треугольников).
function createUnitFigurine(unitType, regionColor) {
  const fig = new THREE.Group();
  const geos = [];
  const mat = new THREE.MeshPhysicalMaterial({
    roughness: 0.78, sheen: 0.6, sheenRoughness: 0.8, vertexColors: true
  });
  const regCol = new THREE.Color(regionColor);
  const darkTrim = regCol.clone().multiplyScalar(0.62);

  if (unitType === 'inf') {
    // Солдатики с флажком (пара деревянно-фетровых пешек в касках)
    for (let s = 0; s < 2; s++) {
      const ox = (s - 0.5) * 2.4;
      const oz = (s - 0.5) * 1.1;
      const torso = paintGeo(new THREE.CylinderGeometry(0.85, 1.15, 2.8, 9), regCol);
      torso.translate(ox, 1.4, oz);
      const head = paintGeo(new THREE.SphereGeometry(0.75, 9, 7), '#ead2b5');
      head.translate(ox, 3.25, oz);
      const helm = paintGeo(new THREE.SphereGeometry(0.84, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), '#4e6146');
      helm.translate(ox, 3.38, oz);
      geos.push(torso, head, helm);
    }
    const lance = paintGeo(new THREE.CylinderGeometry(0.11, 0.13, 6.2, 5), '#755538');
    lance.translate(1.3, 3.1, 0.6);
    const pennant = paintGeo(new THREE.ConeGeometry(0.95, 2.1, 3), regCol);
    pennant.rotateZ(-Math.PI / 2);
    pennant.translate(2.35, 5.5, 0.6);
    geos.push(lance, pennant);
  } else if (unitType === 'art') {
    // Пушка на колёсах
    for (const side of [-1.45, 1.45]) {
      const wheel = paintGeo(new THREE.CylinderGeometry(1.35, 1.35, 0.42, 10), '#6e4e33');
      wheel.rotateZ(Math.PI / 2);
      wheel.translate(side, 1.35, 0.2);
      const hub = paintGeo(new THREE.CylinderGeometry(0.4, 0.4, 0.56, 8), '#d9a74a');
      hub.rotateZ(Math.PI / 2);
      hub.translate(side, 1.35, 0.2);
      geos.push(wheel, hub);
    }
    const shield = paintGeo(new THREE.BoxGeometry(2.7, 2.1, 0.35), '#556649');
    shield.rotateX(-0.25);
    shield.translate(0, 1.85, 0.75);
    const trail = paintGeo(new THREE.BoxGeometry(1.1, 0.5, 3.2), '#5c4632');
    trail.rotateX(0.2);
    trail.translate(0, 0.9, -1.3);
    const barrel = paintGeo(new THREE.CylinderGeometry(0.38, 0.56, 4.4, 9), '#3c4547');
    barrel.rotateX(Math.PI / 2 - 0.34);
    barrel.translate(0, 2.35, 1.85);
    geos.push(shield, trail, barrel);
    fig.userData.muzzleOffset = new THREE.Vector3(0, 3.1, 3.9);
  } else if (unitType === 'arm') {
    // Приплюснутый игрушечный танк
    for (const side of [-1.85, 1.85]) {
      const track = paintGeo(new THREE.CapsuleGeometry(0.85, 3.2, 4, 8), '#3b3a37');
      track.rotateX(Math.PI / 2);
      track.translate(side, 0.9, 0);
      geos.push(track);
    }
    const hull = paintGeo(new THREE.BoxGeometry(3.5, 1.45, 4.6), '#5d704e');
    hull.translate(0, 1.45, 0);
    const stripe = paintGeo(new THREE.BoxGeometry(3.62, 0.38, 2.2), regCol);
    stripe.translate(0, 1.7, -0.4);
    const turret = paintGeo(new THREE.SphereGeometry(1.55, 11, 8), darkTrim.lerp(new THREE.Color('#667a56'), 0.6));
    turret.scale(1.0, 0.68, 1.1);
    turret.translate(0, 2.45, -0.15);
    const gun = paintGeo(new THREE.CylinderGeometry(0.28, 0.34, 3.4, 8), '#404845');
    gun.rotateX(Math.PI / 2 - 0.08);
    gun.translate(0, 2.55, 2.2);
    geos.push(hull, stripe, turret, gun);
  } else if (unitType === 'air') {
    // Дрон висит над подставкой, 4 винта крутятся
    const body = paintGeo(new THREE.BoxGeometry(1.8, 0.75, 2.4), '#e8e4d8');
    const dome = paintGeo(new THREE.SphereGeometry(0.75, 8, 6), regCol);
    dome.scale(1, 0.65, 1.2);
    dome.translate(0, 0.45, 0.1);
    const arm1 = paintGeo(new THREE.BoxGeometry(4.8, 0.22, 0.32), '#465257');
    arm1.rotateY(Math.PI / 4);
    const arm2 = paintGeo(new THREE.BoxGeometry(4.8, 0.22, 0.32), '#465257');
    arm2.rotateY(-Math.PI / 4);
    geos.push(body, dome, arm1, arm2);

    const droneBody = new THREE.Mesh(mergeGeometries(geos, false), mat);
    droneBody.castShadow = true;
    const droneHover = new THREE.Group();
    droneHover.position.y = 9.2;
    droneHover.add(droneBody);

    const rotors = [];
    const rMat = new THREE.MeshStandardMaterial({ color: '#f5f2e8', roughness: 0.6 });
    const bladeProto = mergeGeometries([
      paintGeo(new THREE.BoxGeometry(2.0, 0.08, 0.26), '#f5f2e8'),
      (() => { const g = paintGeo(new THREE.BoxGeometry(0.26, 0.08, 2.0), '#f5f2e8'); return g; })()
    ], false);

    const offs = 1.68;
    for (const [rx, rz] of [[-offs, -offs], [offs, -offs], [-offs, offs], [offs, offs]]) {
      const rm = new THREE.Mesh(bladeProto, rMat);
      rm.position.set(rx, 0.32, rz);
      droneHover.add(rm);
      rotors.push(rm);
    }

    fig.add(droneHover);
    fig.userData.isDrone = true;
    fig.userData.droneHover = droneHover;
    fig.userData.rotors = rotors;
    return fig;
  }

  const mesh = new THREE.Mesh(mergeGeometries(geos, false), mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  fig.add(mesh);
  return fig;
}

// Создаёт стопку армий на круглой подставке (диаметр ~26) с до 4 фигурок, знаменем, полосками и кольцами состояний.
// Ждёт цвет области regionColor и массив бригад units = [{ t: 'inf'|'art'|'arm'|'air', s: 0..100, org: 0..100 }].
function makeStack(regionColor, units = []) {
  const stack = new THREE.Group();
  stack.name = 'ArmyStack';

  const list = units.length ? units : [{ t: 'inf', s: 100, org: 100 }];
  const regCol = new THREE.Color(regionColor);

  // Круглая подставка цвета области (диаметр 26 -> радиус 13) с фаской и светлой строчкой по канту
  const baseGeos = [
    (() => { const g = paintGeo(new THREE.CylinderGeometry(12.2, 13.0, 2.2, 24), regCol); g.translate(0, 1.1, 0); return g; })(),
    (() => { const g = paintGeo(new THREE.CylinderGeometry(10.8, 10.8, 0.35, 24), regCol.clone().lerp(new THREE.Color('#f4f1e6'), 0.18)); g.translate(0, 2.25, 0); return g; })(),
    (() => { const g = paintGeo(new THREE.TorusGeometry(11.6, 0.28, 6, 24), '#f6f3e8'); g.rotateX(Math.PI / 2); g.translate(0, 2.25, 0); return g; })()
  ];
  const baseMesh = new THREE.Mesh(
    mergeGeometries(baseGeos, false),
    new THREE.MeshPhysicalMaterial({ roughness: 0.82, sheen: 0.75, sheenRoughness: 0.75, vertexColors: true })
  );
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;

  const tokenPivot = new THREE.Group();
  tokenPivot.add(baseMesh);
  stack.add(tokenPivot);

  // Отбираем до 4 фигурок по преобладающим типам бригад в стопке
  const counts = { inf: 0, art: 0, arm: 0, air: 0 };
  for (const u of list) counts[u.t] = (counts[u.t] || 0) + 1;
  const presentTypes = Object.keys(counts).filter(k => counts[k] > 0).sort((a, b) => counts[b] - counts[a]);
  const chosen = presentTypes.slice(0, 4);
  while (chosen.length < Math.min(4, list.length)) {
    chosen.push(presentTypes[chosen.length % presentTypes.length]);
  }

  const slotOffsets = chosen.length === 1
    ? [[0, 0]]
    : chosen.length === 2
      ? [[-4.8, 0], [4.8, 0]]
      : chosen.length === 3
        ? [[-5.0, 3.2], [5.0, 3.2], [0, -4.6]]
        : [[-4.8, 4.2], [4.8, 4.2], [-4.8, -4.2], [4.8, -4.2]];

  const figurinesGroup = new THREE.Group();
  figurinesGroup.position.y = 2.3;
  tokenPivot.add(figurinesGroup);

  const figurines = [];
  const drones = [];
  const artMuzzles = [];

  chosen.forEach((ut, idx) => {
    const fig = createUnitFigurine(ut, regionColor);
    const [ox, oz] = slotOffsets[idx];
    fig.position.set(ox, 0, oz);
    figurinesGroup.add(fig);
    figurines.push(fig);
    if (fig.userData.isDrone) drones.push(fig);
    if (fig.userData.muzzleOffset) artMuzzles.push({ fig, offset: fig.userData.muzzleOffset });
  });

  // Знамя с числом бригад и двумя полосками (всегда повёрнуто к камере через THREE.Sprite)
  const avgS = list.reduce((a, u) => a + (u.s ?? 100), 0) / list.length;
  const avgOrg = list.reduce((a, u) => a + (u.org ?? 100), 0) / list.length;
  const bannerTex = createStackBannerTexture(regionColor, list.length, avgS, avgOrg);
  const bannerMat = new THREE.SpriteMaterial({ map: bannerTex, transparent: true, depthTest: false });
  const bannerSprite = new THREE.Sprite(bannerMat);
  bannerSprite.scale.set(22, 12.4, 1);
  bannerSprite.position.set(0, drones.length ? 19.5 : 15.5, 0);
  bannerSprite.renderOrder = 12;
  stack.add(bannerSprite);

  // Кольцо состояния «выбрано» (светлое кольцо под подставкой)
  const selRing = new THREE.Mesh(
    new THREE.RingGeometry(13.6, 16.0, 32),
    new THREE.MeshBasicMaterial({ color: '#fff8df', side: THREE.DoubleSide })
  );
  selRing.rotation.x = -Math.PI / 2;
  selRing.position.y = 0.25;
  selRing.visible = false;
  stack.add(selRing);

  // Кольцо состояния «в окружении» (красное пунктирное кольцо из 14 дуговых стежков)
  const encSegs = [];
  const segCount = 14;
  for (let i = 0; i < segCount; i++) {
    const a0 = (i / segCount) * Math.PI * 2;
    const arc = paintGeo(new THREE.RingGeometry(14.0, 16.4, 3, 1, a0, (Math.PI * 2) / (segCount * 1.65)), '#d93240');
    arc.rotateX(-Math.PI / 2);
    encSegs.push(arc);
  }
  const encRing = new THREE.Mesh(
    mergeGeometries(encSegs, false),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
  );
  encRing.position.y = 0.30;
  encRing.visible = false;
  stack.add(encRing);

  stack.userData = {
    regionColor,
    units: list,
    tokenPivot,
    figurinesGroup,
    figurines,
    drones,
    artMuzzles,
    bannerSprite,
    bannerTex,
    selRing,
    encRing,
    marchTrail: null,
    marchCurve: null,
    marchT: 0
  };

  // Метод переключения состояний: selected, encircled, marchPoints
  stack.setState = (opts = {}) => {
    if (opts.selected !== undefined) selRing.visible = !!opts.selected;
    if (opts.encircled !== undefined) encRing.visible = !!opts.encircled;
    if (opts.marchPoints) {
      if (stack.userData.marchTrail && stack.parent) {
        stack.parent.remove(stack.userData.marchTrail);
      }
      const trail = buildMarchPathRibbon(opts.marchPoints, regionColor);
      stack.userData.marchTrail = trail.mesh;
      stack.userData.marchCurve = trail.curve;
      if (stack.parent) stack.parent.add(trail.mesh);
    }
    if (Proto3D._ctx) Proto3D._ctx.wake();
  };

  return stack;
}

// Строит пунктирную ленту пути по земле со стрелкой для стопки на марше.
function buildMarchPathRibbon(points3D, colorHex) {
  const curve = new THREE.CatmullRomCurve3(points3D, false, 'centripetal', 0.35);
  const len = curve.getLength();
  const dashGeos = [];
  const count = Math.max(5, Math.floor(len / 11));
  const col = new THREE.Color(colorHex).lerp(new THREE.Color('#fff7e4'), 0.45);

  for (let i = 0; i < count - 1; i++) {
    const t = (i + 0.35) / count;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t);
    const dash = paintGeo(new THREE.BoxGeometry(2.4, 0.35, 5.4), col);
    dash.rotateY(Math.atan2(tan.x, tan.z));
    dash.translate(p.x, p.y + 0.35, p.z);
    dashGeos.push(dash);
  }

  // Наконечник стрелки в конце маршрута
  const endP = curve.getPoint(1);
  const endTan = curve.getTangent(1);
  const arrowShape = new THREE.Shape([
    new THREE.Vector2(0, 5.2),
    new THREE.Vector2(-4.4, -2.5),
    new THREE.Vector2(4.4, -2.5)
  ]);
  const arrowExt = new THREE.ExtrudeGeometry(arrowShape, { depth: 0.45, bevelEnabled: false });
  arrowExt.rotateX(Math.PI / 2);
  arrowExt.rotateY(Math.atan2(endTan.x, endTan.z));
  arrowExt.translate(endP.x, endP.y + 0.65, endP.z);
  dashGeos.push(paintGeo(arrowExt, '#fff6df'));

  const mesh = new THREE.Mesh(
    mergeGeometries(dashGeos, false),
    new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true })
  );
  mesh.receiveShadow = true;
  return { mesh, curve };
}

// ============================================================================
// БОЙ, ЩИТ ПЕРЕВЕСА И ВЗЯТИЕ РАЙОНА: startBattle, captureDistrict
// ============================================================================

// Рисует геральдический щит боя из двух половин цветов сторон; доля атакующих = share ∈ (0, 1).
function drawBattleShieldCanvas(canvas, attColor, defColor, share) {
  const W = canvas.width, H = canvas.height;
  const cx = canvas.getContext('2d');
  cx.clearRect(0, 0, W, H);

  const shieldPath = () => {
    cx.beginPath();
    cx.moveTo(W * 0.16, H * 0.12);
    cx.lineTo(W * 0.84, H * 0.12);
    cx.lineTo(W * 0.84, H * 0.50);
    cx.quadraticCurveTo(W * 0.84, H * 0.78, W * 0.50, H * 0.92);
    cx.quadraticCurveTo(W * 0.16, H * 0.78, W * 0.16, H * 0.50);
    cx.closePath();
  };

  // Тень щита
  cx.save();
  cx.translate(0, 4);
  shieldPath();
  cx.fillStyle = 'rgba(10, 18, 20, 0.45)';
  cx.fill();
  cx.restore();

  const splitX = W * (0.16 + 0.68 * Math.max(0.05, Math.min(0.95, share)));

  // Левая половина — цвет атакующих
  cx.save();
  shieldPath();
  cx.clip();
  cx.fillStyle = attColor;
  cx.fillRect(0, 0, splitX, H);
  cx.fillStyle = defColor;
  cx.fillRect(splitX, 0, W - splitX, H);

  // Разделительный шов между половинами
  cx.strokeStyle = '#f7f5ec';
  cx.lineWidth = 3.5;
  cx.beginPath();
  cx.moveTo(splitX, H * 0.10);
  cx.lineTo(splitX, H * 0.92);
  cx.stroke();
  cx.restore();

  // Светлая войлочная окантовка щита и скрещённые клинки в центре
  shieldPath();
  cx.strokeStyle = '#f7f5ec';
  cx.lineWidth = 6;
  cx.stroke();

  cx.strokeStyle = 'rgba(24, 34, 38, 0.85)';
  cx.lineWidth = 5;
  cx.lineCap = 'round';
  cx.beginPath();
  cx.moveTo(W * 0.37, H * 0.60); cx.lineTo(W * 0.63, H * 0.34);
  cx.moveTo(W * 0.63, H * 0.60); cx.lineTo(W * 0.37, H * 0.34);
  cx.stroke();
  cx.strokeStyle = '#fff6df';
  cx.lineWidth = 2.5;
  cx.stroke();
}

// Запускает или переключает сцену боя между атакующим районом Атырауской области и соседним районом Актюбинской.
// Ждёт параметры { active, ratio, attackerId, defenderId } и обновляет выдвижение войск, щит и линию фронта.
function startBattle(config = {}) {
  const ctx = Proto3D._ctx;
  if (!ctx) return null;

  const bt = ctx.battle;
  if (config.ratio !== undefined) bt.targetRatio = Math.max(0.3, Math.min(3.0, Number(config.ratio)));
  if (config.active !== undefined) bt.active = !!config.active;

  // Подбираем актуальную соседнюю пару районов aty -> akt, если текущий район уже взят
  let attMeta = ctx.districtMetas.get(config.attackerId || bt.attackerId);
  let defMeta = ctx.districtMetas.get(config.defenderId || bt.defenderId);
  if (!attMeta || !defMeta || attMeta.owner === defMeta.owner) {
    let found = null;
    for (const m of ctx.districtMetas.values()) {
      if (m.owner !== 'aty') continue;
      for (const nbId of m.data.neighbours) {
        const nb = ctx.districtMetas.get(String(nbId));
        if (nb && nb.owner === 'akt') {
          found = [m, nb];
          break;
        }
      }
      if (found) break;
    }
    if (found) {
      [attMeta, defMeta] = found;
      bt.attackerId = attMeta.id;
      bt.defenderId = defMeta.id;
    }
  }

  if (!attMeta || !defMeta) return bt;

  // Находим середину общей границы между атакующим и защищающимся районами
  const shared = collectSharedEdges(ctx.districtMetas).filter(e =>
    e.districts.includes(attMeta.id) && e.districts.includes(defMeta.id)
  );
  let bx = (attMeta.data.center[0] + defMeta.data.center[0]) * 0.5;
  let bz = (attMeta.data.center[1] + defMeta.data.center[1]) * 0.5;
  if (shared.length) {
    const mid = shared[Math.floor(shared.length * 0.5)];
    bx = (mid.p1[0] + mid.p2[0]) * 0.5;
    bz = (mid.p1[1] + mid.p2[1]) * 0.5;
  }

  const ac = attMeta.data.center;
  const dc = defMeta.data.center;
  bt.borderPos.set(bx, TOP_Y + 0.5, bz);
  bt.attHome.set(ac[0], attMeta.surfaceYAt(ac[0], ac[1]), ac[1]);
  bt.defHome.set(dc[0], defMeta.surfaceYAt(dc[0], dc[1]), dc[1]);

  // Атакующие выдвигаются к общей границе, защитники держат позицию напротив
  const dirToBorder = new THREE.Vector3(bx - ac[0], 0, bz - ac[1]);
  const distAB = dirToBorder.length() || 1;
  dirToBorder.normalize();
  bt.attFrontPos.copy(bt.attHome).addScaledVector(dirToBorder, Math.max(12, distAB - 19));
  bt.attFrontPos.y = attMeta.surfaceYAt(bt.attFrontPos.x, bt.attFrontPos.z);

  const dirDef = new THREE.Vector3(bx - dc[0], 0, bz - dc[1]);
  const distDB = dirDef.length() || 1;
  dirDef.normalize();
  bt.defFrontPos.copy(bt.defHome).addScaledVector(dirDef, Math.min(distDB * 0.45, Math.max(8, distDB - 22)));
  bt.defFrontPos.y = defMeta.surfaceYAt(bt.defFrontPos.x, bt.defFrontPos.z);

  // Восстанавливаем стопку защитников, если она была разбита в прошлом захвате
  if (bt.defStack && !bt.defStack.visible) {
    bt.defStack.visible = true;
    bt.defStack.position.copy(bt.defHome);
    bt.defStack.userData.tokenPivot.position.y = 0;
    bt.defStack.userData.figurinesGroup.rotation.set(0, 0, 0);
    bt.defStack.userData.bannerSprite.visible = true;
  }

  bt.shieldSprite.visible = bt.active && !bt.capturing;
  bt.shieldSprite.position.set(bx, TOP_Y + 27, bz);
  if (ctx.frontLineGroup) ctx.frontLineGroup.visible = bt.active;

  if (ctx.calm) {
    bt.attStack.position.copy(bt.active ? bt.attFrontPos : bt.attHome);
    bt.defStack.position.copy(bt.active ? bt.defFrontPos : bt.defHome);
    bt.displayedShare = bt.targetRatio / (1 + bt.targetRatio);
    bt.redrawShield();
  }

  ctx.wake();
  return bt;
}

// Выполняет взятие защищающегося района: защитники падают и уходят в землю, атакующие въезжают, втыкается флаг, цвет впитывается за 0.6 с.
// Ждёт необязательный id района (по умолчанию текущий защищающийся район боя).
function captureDistrict(districtId) {
  const ctx = Proto3D._ctx;
  if (!ctx) return;
  const bt = ctx.battle;
  if (bt.capturing) return;

  const defMeta = ctx.districtMetas.get(districtId || bt.defenderId);
  const attMeta = ctx.districtMetas.get(bt.attackerId);
  if (!defMeta || !attMeta || defMeta.owner === 'aty') return;

  const newColor = muteRegionColor(ctx.data.regions.aty.color, 0.10);
  const oldColor = defMeta.baseColor.clone();
  const [cx, cz] = defMeta.data.center;
  const uniforms = defMeta.material.userData.uniforms;

  uniforms.uOldColor.value.copy(oldColor);
  uniforms.uNewColor.value.copy(newColor);
  uniforms.uCaptureCenter.value.set(cx, cz);
  uniforms.uCaptureRadius.value = 0.0;
  uniforms.uCaptureActive.value = 1.0;

  // Создаём победный флажок для установки в центре захваченного района
  const flagGroup = new THREE.Group();
  const pole = paintGeo(new THREE.CylinderGeometry(0.22, 0.26, 13, 6), '#f5f2e8');
  pole.translate(0, 6.5, 0);
  const cloth = paintGeo(new THREE.BoxGeometry(5.6, 3.4, 0.28), ctx.data.regions.aty.color);
  cloth.translate(2.9, 11.1, 0);
  const finial = paintGeo(new THREE.SphereGeometry(0.55, 8, 6), '#ffd56b');
  finial.translate(0, 13.3, 0);
  const flagMesh = new THREE.Mesh(
    mergeGeometries([pole, cloth, finial], false),
    new THREE.MeshPhysicalMaterial({ roughness: 0.76, sheen: 0.7, vertexColors: true })
  );
  flagMesh.castShadow = true;
  flagGroup.add(flagMesh);
  const centerSurfaceY = defMeta.surfaceYAt(cx, cz);
  flagGroup.position.set(cx, centerSurfaceY + 16, cz);
  flagGroup.visible = false;
  defMeta.group.add(flagGroup);

  if (ctx.calm) {
    // Мгновенный захват в режиме «Без анимации»
    uniforms.uCaptureActive.value = 0.0;
    uniforms.uNewColor.value.copy(newColor);
    defMeta.owner = 'aty';
    defMeta.baseColor.copy(newColor);
    bt.defStack.visible = false;
    bt.attStack.position.set(cx - 8, centerSurfaceY, cz + 4);
    flagGroup.position.y = centerSurfaceY;
    flagGroup.visible = true;
    bt.active = false;
    bt.shieldSprite.visible = false;
    ctx.rebuildBordersAndFront();
    ctx.syncBattleUI();
    ctx.wake();
    return;
  }

  bt.capturing = true;
  bt.shieldSprite.visible = false;
  bt.captureTask = {
    t: 0,
    defMeta,
    attMeta,
    newColor,
    centerPos: new THREE.Vector3(cx - 7, centerSurfaceY, cz + 4),
    startAttPos: bt.attStack.position.clone(),
    maxRadius: defMeta.maxCornerDist + 24,
    flagGroup,
    centerSurfaceY,
    woolBurstDone: false
  };
  ctx.wake();
}

// ============================================================================
// УПРАВЛЕНИЕ КАМЕРОЙ БЕЗ OrbitControls: cameraController
// ============================================================================

// Управляет перспективной камерой над столом без вращения (север вверху): перетаскивание, зум к курсору, щипок и перелёты.
// Ждёт THREE.PerspectiveCamera, canvas, границы карты bounds и функцию пробуждения рендера onWake.
function cameraController(camera, domElement, bounds, onWake) {
  const [bx0, bz0, bx1, bz1] = bounds;
  const centerX = (bx0 + bx1) * 0.5;
  const centerZ = (bz0 + bz1) * 0.5;

  const MIN_DIST = 155;
  const MAX_DIST = 1680;

  const state = {
    target: new THREE.Vector3(centerX + 20, TOP_Y, centerZ + 10),
    goalTarget: new THREE.Vector3(centerX + 20, TOP_Y, centerZ + 10),
    dist: 1360,
    goalDist: 1360,
    zoomCursorNDC: null,
    zoomAnchorWorld: null,
    flight: null,
    velocityXZ: new THREE.Vector2(0, 0),
    isDragging: false,
    calm: false
  };

  const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TOP_Y);
  const raycaster = new THREE.Raycaster();
  const tmpHit = new THREE.Vector3();

  // Угол наклона зависит от зума: ~50° от горизонта вдали, ~35° вблизи, плавно
  const pitchForDist = (d) => {
    const closeT = 1.0 - smoothstep(190, 1320, d);
    const deg = THREE.MathUtils.lerp(50, 35, closeT);
    return (deg * Math.PI) / 180;
  };

  const clampTarget = (v) => {
    v.x = Math.max(bx0 - 160, Math.min(bx1 + 200, v.x));
    v.z = Math.max(bz0 - 160, Math.min(bz1 + 220, v.z));
    v.y = TOP_Y;
  };

  const applyCameraTransform = () => {
    const pitch = pitchForDist(state.dist);
    const dy = Math.sin(pitch) * state.dist;
    const dz = Math.cos(pitch) * state.dist;
    camera.position.set(state.target.x, state.target.y + dy, state.target.z + dz);
    camera.up.set(0, 1, 0);
    camera.lookAt(state.target.x, state.target.y, state.target.z);
    camera.updateMatrixWorld();
  };

  const screenToPlane = (clientX, clientY, outVec) => {
    const rect = domElement.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / (rect.width || 1)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / (rect.height || 1)) * 2 + 1;
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
    return raycaster.ray.intersectPlane(tablePlane, outVec);
  };

  // Перетаскивание одним указателем и щипок двумя пальцами на тач-экране
  const pointers = new Map();
  let dragAnchor = new THREE.Vector3();
  let lastPinchDist = 0;
  let lastMoveTime = 0;

  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    domElement.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    state.flight = null;
    state.zoomAnchorWorld = null;
    state.velocityXZ.set(0, 0);

    if (pointers.size === 1) {
      state.isDragging = true;
      domElement.classList.add('dragging');
      screenToPlane(e.clientX, e.clientY, dragAnchor);
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      screenToPlane((pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5, dragAnchor);
    }
    onWake();
  });

  domElement.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 1 && state.isDragging) {
      if (screenToPlane(e.clientX, e.clientY, tmpHit)) {
        const dx = dragAnchor.x - tmpHit.x;
        const dz = dragAnchor.z - tmpHit.z;
        state.target.x += dx;
        state.target.z += dz;
        clampTarget(state.target);
        state.goalTarget.copy(state.target);
        applyCameraTransform();

        const now = performance.now();
        const dt = Math.max(8, now - lastMoveTime);
        lastMoveTime = now;
        state.velocityXZ.set(dx / dt, dz / dt);
        screenToPlane(e.clientX, e.clientY, dragAnchor);
        onWake();
      }
    } else if (pointers.size === 2) {
      const pts = Array.from(pointers.values());
      const midX = (pts[0].x + pts[1].x) * 0.5;
      const midY = (pts[0].y + pts[1].y) * 0.5;
      const curDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);

      if (lastPinchDist > 8 && curDist > 8) {
        const factor = lastPinchDist / curDist;
        state.dist = Math.max(MIN_DIST, Math.min(MAX_DIST, state.dist * factor));
        state.goalDist = state.dist;
        applyCameraTransform();
      }
      lastPinchDist = curDist;

      if (screenToPlane(midX, midY, tmpHit)) {
        state.target.x += dragAnchor.x - tmpHit.x;
        state.target.z += dragAnchor.z - tmpHit.z;
        clampTarget(state.target);
        state.goalTarget.copy(state.target);
        applyCameraTransform();
        screenToPlane(midX, midY, dragAnchor);
      }
      onWake();
    }
  });

  const endPointer = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size === 1) {
      const rem = Array.from(pointers.values())[0];
      screenToPlane(rem.x, rem.y, dragAnchor);
    } else if (pointers.size === 0) {
      state.isDragging = false;
      domElement.classList.remove('dragging');
      if (performance.now() - lastMoveTime > 70 || state.calm) {
        state.velocityXZ.set(0, 0);
      }
    }
    onWake();
  };
  domElement.addEventListener('pointerup', endPointer);
  domElement.addEventListener('pointercancel', endPointer);

  // Колесо мыши приближает строго к мировой точке под курсором
  domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.flight = null;
    state.velocityXZ.set(0, 0);

    const anchor = new THREE.Vector3();
    if (!screenToPlane(e.clientX, e.clientY, anchor)) return;

    const zoomStep = Math.exp(e.deltaY * 0.0012);
    const nextDist = Math.max(MIN_DIST, Math.min(MAX_DIST, state.goalDist * zoomStep));
    state.goalDist = nextDist;

    const rect = domElement.getBoundingClientRect();
    const ndc = {
      x: ((e.clientX - rect.left) / (rect.width || 1)) * 2 - 1,
      y: -((e.clientY - rect.top) / (rect.height || 1)) * 2 + 1
    };

    if (state.calm) {
      state.dist = nextDist;
      applyCameraTransform();
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(tablePlane, tmpHit)) {
        state.target.x += anchor.x - tmpHit.x;
        state.target.z += anchor.z - tmpHit.z;
        clampTarget(state.target);
        state.goalTarget.copy(state.target);
        applyCameraTransform();
      }
      state.zoomAnchorWorld = null;
    } else {
      state.zoomAnchorWorld = anchor;
      state.zoomCursorNDC = ndc;
    }
    onWake();
  }, { passive: false });

  // Плавный перелёт к заданной точке и дистанции («Далеко», «Средне», «Близко», «Витрина»)
  const flyTo = (x, z, dist, durationMs = 640) => {
    state.velocityXZ.set(0, 0);
    state.zoomAnchorWorld = null;
    const dest = new THREE.Vector3(x, TOP_Y, z);
    clampTarget(dest);
    const d = Math.max(MIN_DIST, Math.min(MAX_DIST, dist));

    if (state.calm) {
      state.flight = null;
      state.target.copy(dest);
      state.goalTarget.copy(dest);
      state.dist = d;
      state.goalDist = d;
      applyCameraTransform();
      onWake();
      return;
    }

    state.flight = {
      startTarget: state.target.clone(),
      endTarget: dest,
      startDist: state.dist,
      endDist: d,
      elapsed: 0,
      duration: durationMs
    };
    state.goalTarget.copy(dest);
    state.goalDist = d;
    onWake();
  };

  // Шаг обновления камеры; возвращает true, пока камера движется
  const update = (dtSec) => {
    let moving = false;

    if (state.flight) {
      state.flight.elapsed += dtSec * 1000;
      const t = Math.min(1, state.flight.elapsed / state.flight.duration);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      state.target.lerpVectors(state.flight.startTarget, state.flight.endTarget, ease);
      state.dist = THREE.MathUtils.lerp(state.flight.startDist, state.flight.endDist, ease);
      applyCameraTransform();
      if (t >= 1) state.flight = null;
      return true;
    }

    if (Math.abs(state.goalDist - state.dist) > 0.25) {
      const k = 1 - Math.exp(-dtSec * 14);
      state.dist = THREE.MathUtils.lerp(state.dist, state.goalDist, k);
      applyCameraTransform();
      if (state.zoomAnchorWorld && state.zoomCursorNDC) {
        raycaster.setFromCamera(state.zoomCursorNDC, camera);
        if (raycaster.ray.intersectPlane(tablePlane, tmpHit)) {
          state.target.x += state.zoomAnchorWorld.x - tmpHit.x;
          state.target.z += state.zoomAnchorWorld.z - tmpHit.z;
          clampTarget(state.target);
          state.goalTarget.copy(state.target);
          applyCameraTransform();
        }
      }
      moving = true;
    } else if (state.zoomAnchorWorld) {
      state.dist = state.goalDist;
      state.zoomAnchorWorld = null;
    }

    if (!state.isDragging && !state.calm && state.velocityXZ.lengthSq() > 0.0004) {
      const stepMs = dtSec * 1000;
      state.target.x += state.velocityXZ.x * stepMs;
      state.target.z += state.velocityXZ.y * stepMs;
      clampTarget(state.target);
      state.goalTarget.copy(state.target);
      state.velocityXZ.multiplyScalar(Math.exp(-dtSec * 8.5));
      applyCameraTransform();
      moving = true;
    }

    return moving;
  };

  applyCameraTransform();

  return {
    state,
    flyTo,
    update,
    setCalm(c) {
      state.calm = !!c;
      if (state.calm) {
        state.flight = null;
        state.velocityXZ.set(0, 0);
        state.dist = state.goalDist;
        state.target.copy(state.goalTarget);
        applyCameraTransform();
      }
    },
    getTiltAmount() {
      return 1.0 - smoothstep(185, 560, state.dist);
    }
  };
}

// ============================================================================
// РАЗМЕЩЕНИЕ ЗДАНИЙ В РАЙОНАХ, ВИТРИНА 12 ЗДАНИЙ И ЛЁГКИЕ ЧАСТИЦЫ
// ============================================================================

// Строит детерминированную кривую дороги через контур района к соседнему району.
function makeDistrictRoadPoints(meta, districtMetas) {
  const [cx, cz] = meta.data.center;
  const nbs = meta.data.neighbours
    .map(id => districtMetas.get(String(id)))
    .filter(Boolean);

  const pts = [];
  if (nbs.length >= 1) {
    const a = nbs[0].data.center;
    const ax = cx + (a[0] - cx) * 0.42;
    const az = cz + (a[1] - cz) * 0.42;
    pts.push(new THREE.Vector3(ax, meta.surfaceYAt(ax, az) + 0.35, az));
  } else {
    pts.push(new THREE.Vector3(cx - 14, meta.surfaceYAt(cx - 14, cz) + 0.35, cz - 8));
  }

  pts.push(new THREE.Vector3(cx, meta.surfaceYAt(cx, cz) + 0.35, cz));

  if (nbs.length >= 2) {
    const b = nbs[1].data.center;
    const bx = cx + (b[0] - cx) * 0.42;
    const bz = cz + (b[1] - cz) * 0.42;
    pts.push(new THREE.Vector3(bx, meta.surfaceYAt(bx, bz) + 0.35, bz));
  } else {
    pts.push(new THREE.Vector3(cx + 14, meta.surfaceYAt(cx + 14, cz) + 0.35, cz + 8));
  }
  return pts;
}

// Детерминированно расставляет здания из districts[i].buildings вокруг центра внутри контура района без пересечений.
function placeDistrictBuildings(data, districtMetas, animRegistry) {
  for (const meta of districtMetas.values()) {
    const bMap = meta.data.buildings || {};
    const entries = Object.entries(bMap).filter(([, lv]) => lv > 0);
    if (!entries.length) continue;

    const rnd = mulberry32(hashString(`slots_${meta.id}`));
    const regColor = data.regions[meta.owner]?.color || '#e0b548';
    const slotsMax = meta.data.slots || 7;

    // В компактных городских районах (Актау, Актобе, Атырау) аккуратно масштабируем домики, чтобы они не пересекались
    const unitScale = Math.max(0.56, Math.min(1.0, Math.sqrt(meta.area / 4600)));
    const footprintR = 8.4 * unitScale;

    // Генерируем список из slotsMax свободных мест по спирали вокруг центра района внутри его многоугольника
    const [cx, cz] = meta.data.center;
    const slots = [];
    for (let ring = 0; ring < 9 && slots.length < slotsMax; ring++) {
      const rad = (ring === 0 ? 7.5 : 12 + ring * 10.5) * unitScale;
      const steps = 6 + ring * 5;
      const phase = rnd() * Math.PI * 2;
      for (let s = 0; s < steps && slots.length < slotsMax; s++) {
        const ang = phase + (s / steps) * Math.PI * 2;
        const px = cx + Math.cos(ang) * rad;
        const pz = cz + Math.sin(ang) * rad;
        if (!isPointInsideDistrict(meta, px, pz, Math.max(2.5, footprintR * 0.65))) continue;
        let clash = false;
        for (const occ of meta.occupiedSpots) {
          if (Math.hypot(px - occ[0], pz - occ[1]) < footprintR + occ[2] * 0.65) { clash = true; break; }
        }
        if (clash) continue;
        slots.push([px, pz]);
        meta.occupiedSpots.push([px, pz, footprintR]);
      }
    }

    let slotIdx = 0;
    for (const [bType, bLevel] of entries) {
      if (bType === 'road') {
        const roadPts = makeDistrictRoadPoints(meta, districtMetas);
        const roadGroup = makeBuilding('road', bLevel, { regionColor: regColor, roadPoints: roadPts });
        meta.group.add(roadGroup);
        animRegistry.push({ group: roadGroup, distMeta: meta, worldCenter: new THREE.Vector3(cx, TOP_Y, cz), radius: 36 });
        continue;
      }

      let spot = slots[slotIdx++];
      if (!spot) spot = meta.pickPoint(3.0, footprintR * 0.7, 80);
      if (!spot) continue;

      const bGroup = makeBuilding(bType, bLevel, { regionColor: regColor });
      const sy = meta.surfaceYAt(spot[0], spot[1]);
      bGroup.position.set(spot[0], sy, spot[1]);
      bGroup.rotation.y = (rnd() - 0.5) * 0.65;
      bGroup.scale.setScalar(unitScale);
      meta.group.add(bGroup);

      if (bGroup.userData.animParts.length || bGroup.userData.emitter) {
        animRegistry.push({
          group: bGroup,
          distMeta: meta,
          worldCenter: new THREE.Vector3(spot[0], sy + 4, spot[1]),
          radius: 16
        });
      }
    }
  }
}

// Строит ряд витрины всех 12 типов зданий у переднего правого края сцены с подписями и переключением уровня 1/2/3.
function buildShowcaseRow(scene, animRegistry, initialLevel = 3) {
  const showcaseRoot = new THREE.Group();
  showcaseRoot.name = 'ShowcaseGroup';

  // Витрина расположена у нижнего правого края диорамы (X: 775..1347, Z: 1470), не перекрывая карту и озёра
  const startX = 775;
  const stepX = 51;
  const rowZ = 1475;
  const width = (BUILDING_ORDER.length - 1) * stepX + 64;

  // Войлочная дорожка-подложка витрины со строчкой
  const matRunner = new THREE.Mesh(
    new THREE.BoxGeometry(width, 2.2, 46),
    new THREE.MeshPhysicalMaterial({ color: '#3b332d', roughness: 0.9, sheen: 0.7 })
  );
  matRunner.position.set(startX + ((BUILDING_ORDER.length - 1) * stepX) * 0.5, 1.1, rowZ);
  matRunner.receiveShadow = true;
  matRunner.castShadow = true;
  showcaseRoot.add(matRunner);

  const itemsGroup = new THREE.Group();
  showcaseRoot.add(itemsGroup);
  scene.add(showcaseRoot);

  const labels = [];
  let showcaseAnimEntries = [];

  const rebuildLevel = (lvl) => {
    while (itemsGroup.children.length) itemsGroup.remove(itemsGroup.children[0]);
    // Удаляем старые анимации витрины из реестра
    for (const old of showcaseAnimEntries) {
      const idx = animRegistry.indexOf(old);
      if (idx !== -1) animRegistry.splice(idx, 1);
    }
    showcaseAnimEntries = [];
    labels.length = 0;

    BUILDING_ORDER.forEach((type, i) => {
      const x = startX + i * stepX;
      const effLvl = type === 'aes' ? 1 : lvl;
      const b = makeBuilding(type, effLvl, { regionColor: '#e0b548' });
      b.position.set(x, 2.25, rowZ - 2);
      b.scale.setScalar(1.22);
      itemsGroup.add(b);

      if (b.userData.animParts.length || b.userData.emitter) {
        const entry = { group: b, distMeta: null, worldCenter: new THREE.Vector3(x, 8, rowZ), radius: 22 };
        animRegistry.push(entry);
        showcaseAnimEntries.push(entry);
      }

      labels.push({
        text: `${BUILDING_NAMES[type]} · ур.${effLvl}`,
        worldPos: new THREE.Vector3(x, 2.2, rowZ + 17.5)
      });
    });
  };

  rebuildLevel(initialLevel);
  return {
    root: showcaseRoot,
    labels,
    rebuildLevel,
    center: new THREE.Vector3(startX + ((BUILDING_ORDER.length - 1) * stepX) * 0.5, TOP_Y, rowZ)
  };
}

// Лёгкий пул частиц из матовых войлочных комочков для пара, дыма, ватных хлопков боя, ворса и искр стройки.
function createWoolParticlePool(scene, maxParticles = 140) {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0.0 });
  const inst = new THREE.InstancedMesh(geo, mat, maxParticles);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.frustumCulled = false;
  scene.add(inst);

  const pool = Array.from({ length: maxParticles }, () => ({
    alive: false,
    x: 0, y: -999, z: 0,
    vx: 0, vy: 0, vz: 0,
    age: 0, life: 1,
    s0: 1, s1: 2,
    color: new THREE.Color('#ffffff')
  }));

  const dummy = new THREE.Object3D();
  const hideDummy = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < maxParticles; i++) inst.setMatrixAt(i, hideDummy);

  let cursor = 0;
  const spawn = (x, y, z, vx, vy, vz, life, s0, s1, hexColor) => {
    const p = pool[cursor];
    cursor = (cursor + 1) % maxParticles;
    p.alive = true;
    p.x = x; p.y = y; p.z = z;
    p.vx = vx; p.vy = vy; p.vz = vz;
    p.age = 0; p.life = life;
    p.s0 = s0; p.s1 = s1;
    p.color.set(hexColor);
    inst.setColorAt((cursor + maxParticles - 1) % maxParticles, p.color);
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  };

  const clearAll = () => {
    for (let i = 0; i < maxParticles; i++) {
      pool[i].alive = false;
      inst.setMatrixAt(i, hideDummy);
    }
    inst.instanceMatrix.needsUpdate = true;
  };

  const update = (dt) => {
    let anyAlive = false;
    for (let i = 0; i < maxParticles; i++) {
      const p = pool[i];
      if (!p.alive) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        inst.setMatrixAt(i, hideDummy);
        continue;
      }
      anyAlive = true;
      const t = p.age / p.life;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const scale = THREE.MathUtils.lerp(p.s0, p.s1, t) * (1.0 - smoothstep(0.62, 1.0, t));
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.setScalar(Math.max(0.01, scale));
      dummy.rotation.set(t * 1.5, t * 2.1, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    return anyAlive;
  };

  return { spawn, update, clearAll };
}

// ============================================================================
// ИНИЦИАЛИЗАЦИЯ СЦЕНЫ, ЦИКЛ РЕНДЕРА ПО ТРЕБОВАНИЮ, НАВЕДЕНИЕ И UI
// ============================================================================

async function initProto() {
  const canvas = document.getElementById('scene-canvas');
  const labelsLayer = document.getElementById('labels-layer');
  const tooltipEl = document.getElementById('district-tooltip');
  const loadingEl = document.getElementById('loading-banner');
  const fpsEl = document.getElementById('fps-badge');

  const resp = await fetch('./proto-data.json');
  const data = await resp.json();

  // Рендерер с мягкими тенями PCFSoftShadowMap, ACESFilmicToneMapping и sRGB без пересвета
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#131a1c');
  scene.fog = new THREE.FogExp2('#131a1c', 0.00024);

  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 12, 5200);

  // Пост-обработка: MSAA 4x + Tilt-Shift при приближении + OutputPass (ACES + sRGB)
  const rt = new THREE.WebGLRenderTarget(window.innerWidth, window.innerHeight, {
    type: THREE.HalfFloatType,
    samples: 4
  });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  composer.addPass(new RenderPass(scene, camera));
  const tiltShiftPass = new ShaderPass(TiltShiftVignetteShader);
  tiltShiftPass.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
  composer.addPass(tiltShiftPass);
  composer.addPass(new OutputPass());

  // Тёплый направленный солнечный свет сверху-слева с картой теней 2048 + небесный HemisphereLight
  const [bx0, bz0, bx1, bz1] = data.bounds;
  const mapCenterX = (bx0 + bx1) * 0.5;
  const mapCenterZ = (bz0 + bz1) * 0.5;

  const hemiLight = new THREE.HemisphereLight('#dfeeff', '#5e4b3c', 0.88);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#fff0d8', 2.05);
  sunLight.position.set(mapCenterX - 560, 920, mapCenterZ - 470);
  sunLight.target.position.set(mapCenterX + 40, 0, mapCenterZ);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -820;
  sunLight.shadow.camera.right = 860;
  sunLight.shadow.camera.top = 760;
  sunLight.shadow.camera.bottom = -760;
  sunLight.shadow.camera.near = 250;
  sunLight.shadow.camera.far = 2300;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.38;
  sunLight.shadow.radius = 3.2;
  scene.add(sunLight, sunLight.target);

  // Мягкий заполняющий отсвет справа-снизу без теней, чтобы в складках не было чёрных провалов
  const bounceLight = new THREE.DirectionalLight('#d6e3e8', 0.32);
  bounceLight.position.set(mapCenterX + 520, 340, mapCenterZ + 520);
  scene.add(bounceLight);

  // Процедурные текстуры войлока, шнура, рек и стола
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const feltTextures = createProceduralFeltTextures(maxAniso);
  sharedFeltRefs = feltTextures;
  const cordTextures = createTwistedCordTextures(maxAniso);
  const textures = {
    felt: feltTextures,
    cord: cordTextures,
    riverRibbon: createRiverRibbonTexture(maxAniso),
    tableWood: createTableWoodTexture(maxAniso),
    silkNormal: createSilkClothNormalMap(maxAniso)
  };

  const ctx = {
    data,
    scene,
    camera,
    renderer,
    composer,
    calm: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    needsRender: true,
    rafRunning: false,
    animBuildings: [],
    demolishTasks: [],
    squashTasks: [],
    floatingLosses: [],
    showcaseLevel: 3
  };
  Proto3D._ctx = ctx;

  let lastFrameTime = performance.now(); // объявлено до wake(): иначе ошибка инициализации
  const wake = () => {
    ctx.needsRender = true;
    if (!ctx.rafRunning) {
      ctx.rafRunning = true;
      lastFrameTime = performance.now();
      requestAnimationFrame(tick);
    }
  };
  ctx.wake = wake;

  // 1. Строим стол, 27 районов, декор местности и воду
  const terrain = buildTerrain(data, textures, ctx);
  scene.add(terrain.root);
  ctx.districtMetas = terrain.districtMetas;

  // 2. Строим белый витой шнур между областями и тёмный шов между районами
  let bordersGroup = buildBorders(ctx.districtMetas, cordTextures);
  scene.add(bordersGroup);

  // 3. Строим города (InstancedMesh) и размещаем здания по районам
  const cities = buildCities(data, ctx.districtMetas);
  scene.add(cities.group);
  placeDistrictBuildings(data, ctx.districtMetas, ctx.animBuildings);

  // 4. Строящийся демонстрационный завод в районе Атырауской области (53 Махамбет — рядом с Атырау и фронтом)
  const buildDistMeta = ctx.districtMetas.get('53') || ctx.districtMetas.get('51');
  const [bcx, bcz] = buildDistMeta.data.center;
  const heroSpot = buildDistMeta.pickPoint(7, 9, 100) || [bcx + 8, bcz + 4];
  const heroFactory = makeBuilding('fact', 3, { regionColor: data.regions.aty.color });
  const heroY = buildDistMeta.surfaceYAt(heroSpot[0], heroSpot[1]);
  heroFactory.position.set(heroSpot[0], heroY, heroSpot[1]);
  heroFactory.scale.setScalar(1.28);
  buildDistMeta.group.add(heroFactory);
  ctx.heroFactory = heroFactory;
  ctx.heroFactoryPos = new THREE.Vector3(heroSpot[0], heroY, heroSpot[1]);
  ctx.animBuildings.push({
    group: heroFactory,
    distMeta: buildDistMeta,
    worldCenter: new THREE.Vector3(heroSpot[0], heroY + 6, heroSpot[1]),
    radius: 22
  });
  setProgress(heroFactory, 0.65, true);

  // 5. Витрина всех 12 зданий на уровне 3 у края сцены
  const showcase = buildShowcaseRow(scene, ctx.animBuildings, 3);
  ctx.showcase = showcase;

  // 6. Армии, состояния стопок и сцена боя (Атырауская '51' Кызылкога атакует Актюбинскую '46' Уил)
  const armiesGroup = new THREE.Group();
  armiesGroup.name = 'ArmiesGroup';
  scene.add(armiesGroup);

  const attStack = makeStack(data.regions.aty.color, [
    { t: 'arm', s: 94, org: 88 },
    { t: 'art', s: 90, org: 84 },
    { t: 'air', s: 96, org: 92 },
    { t: 'inf', s: 86, org: 80 },
    { t: 'inf', s: 85, org: 78 }
  ]);
  attStack.setState({ selected: true }); // Светлое кольцо выбранной стопки
  armiesGroup.add(attStack);

  const defStack = makeStack(data.regions.akt.color, [
    { t: 'inf', s: 82, org: 74 },
    { t: 'art', s: 78, org: 70 },
    { t: 'arm', s: 76, org: 68 },
    { t: 'air', s: 80, org: 72 }
  ]);
  armiesGroup.add(defStack);

  // Демонстрационная стопка «на марше» (пунктирная лента со стрелкой, подставка едет, фигурки подпрыгивают)
  const m47 = ctx.districtMetas.get('47');
  const m53 = ctx.districtMetas.get('53');
  const m48 = ctx.districtMetas.get('48');
  const marchPts = [m47, m53, m48].filter(Boolean).map(m => {
    const [x, z] = m.data.center;
    return new THREE.Vector3(x - 10, m.surfaceYAt(x - 10, z), z);
  });
  const marchStack = makeStack(data.regions.aty.color, [
    { t: 'arm', s: 95, org: 90 },
    { t: 'inf', s: 92, org: 88 }
  ]);
  armiesGroup.add(marchStack);
  if (marchPts.length >= 2) {
    marchStack.setState({ marchPoints: marchPts });
    marchStack.position.copy(marchPts[0]);
  }

  // Демонстрационная стопка «в окружении» (красное пунктирное кольцо вокруг подставки)
  const m45 = ctx.districtMetas.get('45');
  const encStack = makeStack(data.regions.akt.color, [
    { t: 'inf', s: 52, org: 38 },
    { t: 'art', s: 45, org: 34 }
  ]);
  encStack.setState({ encircled: true });
  if (m45) {
    const [ex, ez] = m45.data.center;
    encStack.position.set(ex, m45.surfaceYAt(ex, ez), ez);
  }
  armiesGroup.add(encStack);

  // Линия фронта между Атырауской и Актюбинской областями
  let frontLineGroup = buildFrontLine(ctx.districtMetas, cordTextures, 'aty', 'akt');
  scene.add(frontLineGroup);
  ctx.frontLineGroup = frontLineGroup;

  ctx.rebuildBordersAndFront = () => {
    scene.remove(bordersGroup);
    bordersGroup = buildBorders(ctx.districtMetas, cordTextures);
    scene.add(bordersGroup);

    scene.remove(frontLineGroup);
    frontLineGroup = buildFrontLine(ctx.districtMetas, cordTextures, 'aty', 'akt');
    frontLineGroup.visible = ctx.battle.active;
    scene.add(frontLineGroup);
    ctx.frontLineGroup = frontLineGroup;
  };

  // Щит перевеса боя из двух половин цветов сторон
  const shieldCanvas = document.createElement('canvas');
  shieldCanvas.width = 128;
  shieldCanvas.height = 144;
  const shieldTex = new THREE.CanvasTexture(shieldCanvas);
  shieldTex.colorSpace = THREE.SRGBColorSpace;
  const shieldSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: shieldTex, transparent: true, depthTest: false }));
  shieldSprite.scale.set(19, 21.4, 1);
  shieldSprite.renderOrder = 15;
  scene.add(shieldSprite);

  // Вспышка выстрела артиллерии
  const flashMesh = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.7, 0),
    new THREE.MeshBasicMaterial({ color: '#ffd966' })
  );
  flashMesh.visible = false;
  scene.add(flashMesh);

  ctx.battle = {
    active: true,
    capturing: false,
    captureTask: null,
    attackerId: '51',
    defenderId: '46',
    targetRatio: 1.45,
    displayedShare: 1.45 / 2.45,
    attStack,
    defStack,
    marchStack,
    encStack,
    borderPos: new THREE.Vector3(),
    attHome: new THREE.Vector3(),
    defHome: new THREE.Vector3(),
    attFrontPos: new THREE.Vector3(),
    defFrontPos: new THREE.Vector3(),
    shieldSprite,
    flashMesh,
    flashTimer: 0,
    puffTimer: 0,
    lossTimer: 0.6,
    redrawShield() {
      drawBattleShieldCanvas(shieldCanvas, data.regions.aty.color, data.regions.akt.color, this.displayedShare);
      shieldTex.needsUpdate = true;
    }
  };
  ctx.battle.redrawShield();
  startBattle({ active: true, ratio: 1.45, attackerId: '51', defenderId: '46' });
  attStack.position.copy(ctx.battle.attFrontPos);
  defStack.position.copy(ctx.battle.defFrontPos);

  // Пул частиц из войлока (пар, дым, хлопки боя, искра стройки)
  const particles = createWoolParticlePool(scene, 150);
  ctx.particles = particles;

  ctx.triggerBuildFinishFX = (bGroup) => {
    const wp = new THREE.Vector3();
    bGroup.getWorldPosition(wp);
    ctx.squashTasks.push({ group: bGroup.userData.contentGroup, t: 0 });
    // Облачко ворса и золотые искры
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const spd = 7 + Math.random() * 8;
      particles.spawn(
        wp.x + Math.cos(a) * 3, wp.y + 2.5, wp.z + Math.sin(a) * 3,
        Math.cos(a) * spd, 6 + Math.random() * 7, Math.sin(a) * spd,
        0.75 + Math.random() * 0.35, 1.3, 2.4, i % 3 === 0 ? '#ffd25a' : '#f5f2e6'
      );
    }
    wake();
  };

  ctx.startDemolishTask = (bGroup) => {
    if (ctx.calm) {
      bGroup.visible = false;
      wake();
      return;
    }
    ctx.demolishTasks = ctx.demolishTasks.filter(d => d.group !== bGroup);
    ctx.demolishTasks.push({ group: bGroup, age: 0, smokeAcc: 0 });
    wake();
  };

  // Камера и пресеты перелёта
  const camCtrl = cameraController(camera, canvas, data.bounds, wake);
  camCtrl.setCalm(ctx.calm);
  ctx.camCtrl = camCtrl;

  // HTML-подписи городов, областей и витрины
  const domCityLabels = cities.cityLabels.map(cl => {
    const el = document.createElement('div');
    el.className = 'city-label' + (cl.isCapital ? ' capital' : '');
    el.textContent = cl.name;
    labelsLayer.appendChild(el);
    return { ...cl, el };
  });

  const domRegionLabels = Object.entries(data.regions).map(([rid, rInfo]) => {
    const dists = Array.from(ctx.districtMetas.values()).filter(m => m.data.region === rid);
    let sx = 0, sz = 0, sa = 0;
    for (const m of dists) {
      sx += m.data.center[0] * m.area;
      sz += m.data.center[1] * m.area;
      sa += m.area;
    }
    const el = document.createElement('div');
    el.className = 'region-label';
    el.textContent = rInfo.name.replace(' область', '');
    labelsLayer.appendChild(el);
    return { rid, el, worldPos: new THREE.Vector3(sx / (sa || 1), TOP_Y + 6, sz / (sa || 1)) };
  });

  let domShowcaseLabels = [];
  const syncShowcaseLabels = () => {
    for (const item of domShowcaseLabels) item.el.remove();
    domShowcaseLabels = showcase.labels.map(sl => {
      const el = document.createElement('div');
      el.className = 'showcase-label';
      el.textContent = sl.text;
      labelsLayer.appendChild(el);
      return { ...sl, el };
    });
  };
  syncShowcaseLabels();

  // Всплывающая цифра потерь раз в 2 секунды над стороной, которая теряет больше
  const spawnLossNumber = () => {
    const bt = ctx.battle;
    if (!bt.active || bt.capturing) return;
    const attWinning = bt.targetRatio >= 1.0;
    const targetStack = attWinning ? bt.defStack : bt.attStack;
    const severity = attWinning ? bt.targetRatio : (1 / Math.max(0.3, bt.targetRatio));
    const loss = -(3 + Math.min(9, Math.round(severity * 2.4 + Math.random() * 2)));

    const el = document.createElement('div');
    el.className = 'loss-float';
    el.textContent = `−${Math.abs(loss)}`;
    labelsLayer.appendChild(el);

    const pos = targetStack.position.clone();
    pos.y += 24;
    ctx.floatingLosses.push({ el, worldPos: pos, age: 0, life: 1.45 });
  };

  // Наведение мышью на район (Raycaster: подъём лоскута на 1.5, осветление на 8% и HTML-подсказка)
  const hoverRay = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2(-9, -9);
  let hoveredId = null;
  let lastPointerClient = { x: 0, y: 0 };

  const renderPipsHTML = (val) => {
    let s = '<span class="pips">';
    for (let i = 1; i <= 3; i++) s += `<i class="${i <= val ? 'on' : ''}"></i>`;
    return s + '</span>';
  };

  const updateTooltipContent = (meta) => {
    const d = meta.data;
    const rInfo = data.regions[meta.owner] || data.regions[d.region];
    const resHTML = RES_NAMES.map(([key, label]) =>
      `<div class="tt-res-item"><span>${label}</span>${renderPipsHTML(d.res?.[key] || 0)}</div>`
    ).join('');

    const bEntries = Object.entries(d.buildings || {}).filter(([, lv]) => lv > 0);
    const bHTML = bEntries.length
      ? bEntries.map(([k, lv]) => `<span class="tt-bchip">${BUILDING_NAMES[k] || k} <b>ур.${lv}</b></span>`).join('')
      : '<span class="tt-bchip">Нет построек</span>';

    tooltipEl.innerHTML = `
      <div class="tt-head">
        <span class="tt-swatch" style="background:${rInfo?.color || '#999'}"></span>
        <div class="tt-title">${d.name}</div>
      </div>
      <div class="tt-sub">
        <span>${TERRAIN_NAMES[d.terrain] || d.terrain}</span>
        <span>Население: <b>${d.pop} тыс.</b></span>
      </div>
      <div class="tt-res-grid">${resHTML}</div>
      <div class="tt-buildings">${bHTML}</div>
    `;
  };

  const positionTooltip = (cx, cy) => {
    const pad = 16;
    const w = tooltipEl.offsetWidth || 240;
    const h = tooltipEl.offsetHeight || 150;
    let x = cx + 16;
    let y = cy + 16;
    if (x + w + pad > window.innerWidth) x = cx - w - 14;
    if (y + h + pad > window.innerHeight) y = cy - h - 14;
    tooltipEl.style.transform = `translate3d(${Math.max(8, x)}px, ${Math.max(8, y)}px, 0)`;
  };

  canvas.addEventListener('pointermove', (e) => {
    lastPointerClient.x = e.clientX;
    lastPointerClient.y = e.clientY;
    if (camCtrl.state.isDragging) {
      tooltipEl.classList.remove('visible');
      return;
    }
    const rect = canvas.getBoundingClientRect();
    pointerNDC.x = ((e.clientX - rect.left) / (rect.width || 1)) * 2 - 1;
    pointerNDC.y = -((e.clientY - rect.top) / (rect.height || 1)) * 2 + 1;

    hoverRay.setFromCamera(pointerNDC, camera);
    const hits = hoverRay.intersectObjects(terrain.raycastMeshes, false);
    const nextId = hits.length ? hits[0].object.userData.districtId : null;

    if (nextId !== hoveredId) {
      if (hoveredId && ctx.districtMetas.has(hoveredId)) {
        ctx.districtMetas.get(hoveredId).targetLift = 0;
      }
      hoveredId = nextId;
      if (hoveredId && ctx.districtMetas.has(hoveredId)) {
        const meta = ctx.districtMetas.get(hoveredId);
        meta.targetLift = 1.5;
        updateTooltipContent(meta);
        tooltipEl.classList.add('visible');
      } else {
        tooltipEl.classList.remove('visible');
      }
      wake();
    }
    if (hoveredId) positionTooltip(e.clientX, e.clientY);
  });

  canvas.addEventListener('pointerleave', () => {
    if (hoveredId && ctx.districtMetas.has(hoveredId)) {
      ctx.districtMetas.get(hoveredId).targetLift = 0;
    }
    hoveredId = null;
    tooltipEl.classList.remove('visible');
    wake();
  });

  // Синхронизация инстансированных домиков и деревьев с подъёмом района при наведении
  const tmpInstDummy = new THREE.Object3D();
  const syncDistrictLiftInstanced = (distId, liftY) => {
    const cityInst = cities.group.userData.instanced;
    if (cityInst) {
      let changedH = false, changedW = false;
      for (const h of cityInst.houseSpecs) {
        if (h.distId !== distId) continue;
        tmpInstDummy.position.set(h.x, h.y + liftY, h.z);
        tmpInstDummy.rotation.set(0, h.yaw, 0);
        tmpInstDummy.scale.set(h.sx, h.sy, h.sz);
        tmpInstDummy.updateMatrix();
        cityInst.wallInst.setMatrixAt(h.index, tmpInstDummy.matrix);
        cityInst.roofInst.setMatrixAt(h.index, tmpInstDummy.matrix);
        changedH = true;
      }
      for (const w of cityInst.windowSpecs) {
        if (w.distId !== distId) continue;
        tmpInstDummy.position.set(w.x, w.y + liftY, w.z);
        tmpInstDummy.rotation.set(0, w.yaw, 0);
        tmpInstDummy.scale.set(w.sx, 1, w.sz);
        tmpInstDummy.updateMatrix();
        cityInst.winInst.setMatrixAt(w.index, tmpInstDummy.matrix);
        changedW = true;
      }
      if (changedH) {
        cityInst.wallInst.instanceMatrix.needsUpdate = true;
        cityInst.roofInst.instanceMatrix.needsUpdate = true;
      }
      if (changedW) cityInst.winInst.instanceMatrix.needsUpdate = true;
    }
    if (ctx.bushInst) {
      let changed = false;
      for (const b of ctx.bushInst.items) {
        if (b.distId !== distId) continue;
        tmpInstDummy.position.set(b.x, b.y + liftY, b.z);
        tmpInstDummy.rotation.set(0, b.rot, 0);
        tmpInstDummy.scale.setScalar(b.scale);
        tmpInstDummy.updateMatrix();
        ctx.bushInst.mesh.setMatrixAt(b.index, tmpInstDummy.matrix);
        changed = true;
      }
      if (changed) ctx.bushInst.mesh.instanceMatrix.needsUpdate = true;
    }
    if (ctx.treeInst) {
      let changed = false;
      for (const tr of ctx.treeInst.items) {
        if (tr.distId !== distId) continue;
        tmpInstDummy.position.set(tr.x, tr.y + liftY, tr.z);
        tmpInstDummy.rotation.set(0, tr.tint * Math.PI * 2, 0);
        tmpInstDummy.scale.setScalar(tr.scale);
        tmpInstDummy.updateMatrix();
        ctx.treeInst.mesh.setMatrixAt(tr.index, tmpInstDummy.matrix);
        changed = true;
      }
      if (changed) ctx.treeInst.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  // ============================================================================
  // ПРИВЯЗКА HTML-ПАНЕЛИ УПРАВЛЕНИЯ
  // ============================================================================
  const camBtns = document.querySelectorAll('#cam-presets button');
  const setActiveCamBtn = (mode) => {
    camBtns.forEach(b => b.classList.toggle('active', b.dataset.cam === mode));
  };

  camBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.cam;
      setActiveCamBtn(mode);
      if (mode === 'far') {
        camCtrl.flyTo(mapCenterX + 25, mapCenterZ + 10, 1360);
      } else if (mode === 'mid') {
        const bx = ctx.battle.borderPos.x;
        const bz = ctx.battle.borderPos.z;
        camCtrl.flyTo((bx + ctx.heroFactoryPos.x) * 0.5, (bz + ctx.heroFactoryPos.z) * 0.5, 520);
      } else if (mode === 'near') {
        camCtrl.flyTo(
          (ctx.battle.borderPos.x * 0.55 + ctx.heroFactoryPos.x * 0.45),
          (ctx.battle.borderPos.z * 0.55 + ctx.heroFactoryPos.z * 0.45),
          215
        );
      }
    });
  });

  const buildSlider = document.getElementById('build-slider');
  const buildValEl = document.getElementById('build-val');
  let autoBuildAnim = null;

  buildSlider.addEventListener('input', () => {
    autoBuildAnim = null;
    const pct = Number(buildSlider.value);
    buildValEl.textContent = `${pct}%`;
    setProgress(heroFactory, pct / 100);
  });

  document.getElementById('btn-rebuild').addEventListener('click', () => {
    setActiveCamBtn('');
    camCtrl.flyTo(ctx.heroFactoryPos.x, ctx.heroFactoryPos.z, Math.min(camCtrl.state.dist, 275));
    if (ctx.calm) {
      autoBuildAnim = null;
      buildSlider.value = '100';
      buildValEl.textContent = '100%';
      setProgress(heroFactory, 1.0, true);
    } else {
      setProgress(heroFactory, 0.0, true);
      buildSlider.value = '0';
      buildValEl.textContent = '0%';
      autoBuildAnim = { t: 0, duration: 3.4 };
    }
    wake();
  });

  document.getElementById('btn-demolish').addEventListener('click', () => {
    autoBuildAnim = null;
    camCtrl.flyTo(ctx.heroFactoryPos.x, ctx.heroFactoryPos.z, Math.min(camCtrl.state.dist, 285));
    demolish(heroFactory);
  });

  const ratioSlider = document.getElementById('ratio-slider');
  const ratioValEl = document.getElementById('ratio-val');
  ratioSlider.addEventListener('input', () => {
    const r = Number(ratioSlider.value);
    ratioValEl.textContent = `${r.toFixed(2).replace('.', ',')}×`;
    startBattle({ ratio: r });
  });

  const btnBattle = document.getElementById('btn-battle');
  const syncBattleUI = () => {
    btnBattle.textContent = ctx.battle.active ? 'Бой: вкл' : 'Бой: выкл';
    btnBattle.classList.toggle('active-toggle', ctx.battle.active);
  };
  ctx.syncBattleUI = syncBattleUI;

  btnBattle.addEventListener('click', () => {
    startBattle({ active: !ctx.battle.active });
    syncBattleUI();
  });

  document.getElementById('btn-capture').addEventListener('click', () => {
    if (!ctx.battle.active) {
      startBattle({ active: true });
      syncBattleUI();
    }
    camCtrl.flyTo(ctx.battle.defHome.x, ctx.battle.defHome.z, Math.min(camCtrl.state.dist, 440));
    captureDistrict();
  });

  const btnShowcaseCycle = document.getElementById('btn-showcase-cycle');
  btnShowcaseCycle.addEventListener('click', () => {
    ctx.showcaseLevel = (ctx.showcaseLevel % 3) + 1;
    btnShowcaseCycle.textContent = `Уровень ${ctx.showcaseLevel} (сменить 1/2/3)`;
    showcase.rebuildLevel(ctx.showcaseLevel);
    syncShowcaseLabels();
    wake();
  });

  document.getElementById('btn-focus-showcase').addEventListener('click', () => {
    setActiveCamBtn('');
    camCtrl.flyTo(showcase.center.x, showcase.center.z - 15, 380);
  });

  const chkCalm = document.getElementById('chk-calm');
  chkCalm.checked = ctx.calm;
  const applyCalmSetting = (val) => {
    ctx.calm = !!val;
    chkCalm.checked = ctx.calm;
    camCtrl.setCalm(ctx.calm);
    if (ctx.calm) {
      autoBuildAnim = null;
      particles.clearAll();
      ctx.battle.flashMesh.visible = false;
      for (const fl of ctx.floatingLosses) fl.el.remove();
      ctx.floatingLosses.length = 0;
    }
    wake();
  };
  chkCalm.addEventListener('change', () => applyCalmSetting(chkCalm.checked));
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (e) => {
    applyCalmSetting(e.matches);
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h);
    composer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    composer.setSize(w, h);
    tiltShiftPass.uniforms.uResolution.value.set(w, h);
    wake();
  });

  // ============================================================================
  // ЦИКЛ РЕНДЕРА ПО ТРЕБОВАНИЮ И АНИМАЦИИ ТОЛЬКО ДЛЯ ВИДИМЫХ ОБЪЕКТОВ
  // ============================================================================
  const frustum = new THREE.Frustum();
  const projScreenMatrix = new THREE.Matrix4();
  const tmpSphere = new THREE.Sphere();
  const tmpProj = new THREE.Vector3();

  lastFrameTime = performance.now();
  let simClock = 0;
  let framesCount = 0;
  let fpsTimer = performance.now();

  const updateDOMOverlays = () => {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const dist = camCtrl.state.dist;

    // Названия областей (видны на дальнем и среднем зуме)
    const regOpacity = smoothstep(420, 760, dist);
    for (const rl of domRegionLabels) {
      if (regOpacity <= 0.02) {
        rl.el.style.opacity = '0';
        continue;
      }
      tmpProj.copy(rl.worldPos).project(camera);
      if (tmpProj.z > 1) { rl.el.style.opacity = '0'; continue; }
      const sx = (tmpProj.x * 0.5 + 0.5) * W;
      const sy = (-tmpProj.y * 0.5 + 0.5) * H;
      rl.el.style.opacity = regOpacity.toFixed(2);
      rl.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }

    // Подписи городов (областные центры видны почти всегда, малые города — на среднем и ближнем плане)
    for (const cl of domCityLabels) {
      const vis = cl.type === 2 ? smoothstep(1620, 1280, dist) : smoothstep(1050, 760, dist);
      if (vis <= 0.02) {
        cl.el.style.opacity = '0';
        continue;
      }
      const lift = ctx.districtMetas.get(cl.distId)?.hoverLift || 0;
      tmpProj.copy(cl.worldPos);
      tmpProj.y += lift;
      tmpProj.project(camera);
      if (tmpProj.z > 1) { cl.el.style.opacity = '0'; continue; }
      const sx = (tmpProj.x * 0.5 + 0.5) * W;
      const sy = (-tmpProj.y * 0.5 + 0.5) * H;
      cl.el.style.opacity = vis.toFixed(2);
      cl.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }

    // Подписи витрины 12 зданий
    const showVis = smoothstep(1550, 1100, dist);
    for (const sl of domShowcaseLabels) {
      tmpProj.copy(sl.worldPos).project(camera);
      if (tmpProj.z > 1 || showVis <= 0.02) {
        sl.el.style.opacity = '0';
        continue;
      }
      const sx = (tmpProj.x * 0.5 + 0.5) * W;
      const sy = (-tmpProj.y * 0.5 + 0.5) * H;
      sl.el.style.opacity = showVis.toFixed(2);
      sl.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, 0)`;
    }
  };

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    let keepAlive = false;

    // 1. Движение камеры
    if (camCtrl.update(dt)) keepAlive = true;

    // Обновляем пирамиду видимости камеры для отсечения невидимых анимаций
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projScreenMatrix);
    const camDist = camCtrl.state.dist;

    // 2. Плавный подъём и осветление района при наведении
    for (const meta of ctx.districtMetas.values()) {
      const diff = meta.targetLift - meta.hoverLift;
      if (Math.abs(diff) > 0.005) {
        meta.hoverLift = ctx.calm ? meta.targetLift : (meta.hoverLift + diff * Math.min(1, dt * 16));
        if (Math.abs(meta.targetLift - meta.hoverLift) < 0.006) meta.hoverLift = meta.targetLift;
        else keepAlive = true;

        meta.group.position.y = meta.hoverLift;
        meta.material.userData.uniforms.uHoverBright.value = (meta.hoverLift / 1.5) * 0.08;
        syncDistrictLiftInstanced(meta.id, meta.hoverLift);
      }
    }

    // 3. Автоматическая стройка по кнопке «Построить заново»
    if (autoBuildAnim && !ctx.calm) {
      autoBuildAnim.t += dt / autoBuildAnim.duration;
      const p = Math.min(1, autoBuildAnim.t);
      const pct = Math.round(p * 100);
      buildSlider.value = String(pct);
      buildValEl.textContent = `${pct}%`;
      setProgress(heroFactory, p);
      if (p >= 1) autoBuildAnim = null;
      else keepAlive = true;
    }

    // 4. Подскок здания (squash & stretch) на 100% стройки
    for (let i = ctx.squashTasks.length - 1; i >= 0; i--) {
      const sq = ctx.squashTasks[i];
      sq.t += dt / 0.45;
      if (sq.t >= 1) {
        sq.group.scale.set(1, 1, 1);
        ctx.squashTasks.splice(i, 1);
      } else {
        keepAlive = true;
        const w = Math.sin(sq.t * Math.PI * 2.5) * (1 - sq.t) * 0.18;
        sq.group.scale.set(1 - w * 0.7, 1 + w * 1.15, 1 - w * 0.7);
      }
    }

    // 5. Анимация диверсии (здание кренится, оседает в кучку, серый дым, через 2 с исчезает)
    for (let i = ctx.demolishTasks.length - 1; i >= 0; i--) {
      const dm = ctx.demolishTasks[i];
      dm.age += dt;
      keepAlive = true;
      const ud = dm.group.userData;
      const wp = new THREE.Vector3();
      dm.group.getWorldPosition(wp);

      if (dm.age < 0.85) {
        const k = smoothstep(0, 0.85, dm.age);
        ud.contentGroup.rotation.z = k * 0.42;
        ud.contentGroup.rotation.x = k * 0.22;
        ud.contentGroup.position.y = -k * (ud.maxWallY * 0.68);
        ud.contentGroup.scale.set(1 + k * 0.12, Math.max(0.08, 1 - k * 0.82), 1 + k * 0.12);
        if (ud.rubbleMesh) ud.rubbleMesh.scale.setScalar(0.25 + k * 0.85);

        dm.smokeAcc += dt;
        if (dm.smokeAcc > 0.09) {
          dm.smokeAcc = 0;
          particles.spawn(
            wp.x + (Math.random() - 0.5) * 6, wp.y + 2.0, wp.z + (Math.random() - 0.5) * 6,
            (Math.random() - 0.5) * 4, 5 + Math.random() * 5, (Math.random() - 0.5) * 4,
            1.15, 1.4, 3.4, '#707478'
          );
        }
      } else if (dm.age < 2.0) {
        ud.contentGroup.scale.set(0.01, 0.01, 0.01);
        const fade = 1.0 - smoothstep(1.55, 2.0, dm.age);
        if (ud.rubbleMesh) ud.rubbleMesh.scale.setScalar(Math.max(0.01, 1.1 * fade));
      } else {
        dm.group.visible = false;
        ctx.demolishTasks.splice(i, 1);
      }
    }

    // 6. Анимация взятия района (защитники падают, уходят в землю, атакующие въезжают, шейдер впитывает цвет за 0.6 с)
    const bt = ctx.battle;
    if (bt.capturing && bt.captureTask) {
      const ct = bt.captureTask;
      ct.t += dt;
      keepAlive = true;

      // Фаза впитывания цвета от центра к краям за 0.6 с с золотым бликом
      const shaderT = Math.min(1, ct.t / 0.60);
      const u = ct.defMeta.material.userData.uniforms;
      u.uCaptureRadius.value = shaderT * ct.maxRadius;

      // Защитники падают и подставка уходит в землю
      const fallT = smoothstep(0.0, 0.52, ct.t);
      bt.defStack.userData.figurinesGroup.rotation.z = fallT * 1.38;
      bt.defStack.userData.tokenPivot.position.y = -fallT * 6.5;
      bt.defStack.userData.bannerSprite.visible = fallT < 0.35;
      if (!ct.woolBurstDone && ct.t > 0.12) {
        ct.woolBurstDone = true;
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          particles.spawn(
            bt.defStack.position.x, bt.defStack.position.y + 2, bt.defStack.position.z,
            Math.cos(a) * 6, 5 + Math.random() * 4, Math.sin(a) * 6,
            0.8, 1.3, 2.6, '#ece8dc'
          );
        }
      }

      // Атакующие въезжают в район, на центр втыкается флажок
      const driveT = smoothstep(0.15, 0.85, ct.t);
      bt.attStack.position.lerpVectors(ct.startAttPos, ct.centerPos, driveT);
      bt.attStack.userData.figurinesGroup.position.y = 2.3 + Math.abs(Math.sin(driveT * Math.PI * 4)) * 1.4;

      if (ct.t >= 0.45) {
        ct.flagGroup.visible = true;
        const flagT = Math.min(1, (ct.t - 0.45) / 0.40);
        ct.flagGroup.position.y = ct.centerSurfaceY + (1 - easeOutBounce(flagT)) * 14;
      }

      if (ct.t >= 0.95) {
        u.uCaptureActive.value = 0.0;
        u.uNewColor.value.copy(ct.newColor);
        ct.defMeta.owner = 'aty';
        ct.defMeta.baseColor.copy(ct.newColor);
        bt.defStack.visible = false;
        bt.attStack.userData.figurinesGroup.position.y = 2.3;
        bt.capturing = false;
        bt.captureTask = null;
        bt.active = false;
        ctx.rebuildBordersAndFront();
        syncBattleUI();
      }
    }

    // 7. Видимые циклические анимации (только когда «Без анимации» выключен и объекты в кадре)
    if (!ctx.calm) {
      let anyVisibleLoop = false;

      // Бой, линия фронта, дроны и стопка на марше
      tmpSphere.set(bt.borderPos, 175);
      const battleInView = frustum.intersectsSphere(tmpSphere);

      if (bt.active && !bt.capturing) {
        // Плавная интерполяция доли щита перевеса: ratio / (1 + ratio)
        const goalShare = bt.targetRatio / (1 + bt.targetRatio);
        if (Math.abs(goalShare - bt.displayedShare) > 0.002) {
          bt.displayedShare += (goalShare - bt.displayedShare) * Math.min(1, dt * 8);
          bt.redrawShield();
          anyVisibleLoop = true;
        }

        // Выдвижение атакующих и разворот лицом друг к другу
        if (bt.attStack.position.distanceToSquared(bt.attFrontPos) > 0.1) {
          bt.attStack.position.lerp(bt.attFrontPos, Math.min(1, dt * 5));
          anyVisibleLoop = true;
        }
        if (bt.defStack.position.distanceToSquared(bt.defFrontPos) > 0.1) {
          bt.defStack.position.lerp(bt.defFrontPos, Math.min(1, dt * 5));
          anyVisibleLoop = true;
        }

        const faceAng = Math.atan2(
          bt.defStack.position.x - bt.attStack.position.x,
          bt.defStack.position.z - bt.attStack.position.z
        );
        bt.attStack.userData.figurinesGroup.rotation.y = faceAng;
        bt.defStack.userData.figurinesGroup.rotation.y = faceAng + Math.PI;

        if (battleInView) {
          anyVisibleLoop = true;
          simClock += dt;

          // Пульсация красной линии фронта
          if (ctx.frontLineGroup?.userData.redMat) {
            const pulse = 0.5 + 0.5 * Math.sin(simClock * 4.2);
            ctx.frontLineGroup.userData.redMat.emissiveIntensity = 0.16 + pulse * 0.26;
            const s = 1.0 + pulse * 0.025;
            ctx.frontLineGroup.scale.set(1, s, 1);
          }

          // Покачивание фигурок, вращение винтов и пикирование дронов
          for (const [si, st] of [bt.attStack, bt.defStack].entries()) {
            const dirSign = si === 0 ? 1 : -1;
            st.userData.figurines.forEach((fg, fi) => {
              if (!fg.userData.isDrone) {
                fg.rotation.z = Math.sin(simClock * 5.2 + fi * 1.4 + si) * 0.11;
                fg.position.y = Math.abs(Math.sin(simClock * 4.5 + fi)) * 0.45;
              }
            });
            for (const dr of st.userData.drones) {
              for (const r of dr.userData.rotors) r.rotation.y += dt * 26;
              const diveCycle = (simClock * 0.75 + si * 0.5) % 1;
              const dive = Math.sin(diveCycle * Math.PI);
              dr.userData.droneHover.position.z = dive * 11.5 * dirSign;
              dr.userData.droneHover.position.y = 9.2 - Math.sin(diveCycle * Math.PI * 2) * 2.4;
              dr.userData.droneHover.rotation.x = dive * 0.35 * dirSign;
            }
          }

          // Хлопки облачков ваты и вспышки у артиллерии в зоне боя
          bt.puffTimer += dt;
          if (bt.puffTimer > 0.38) {
            bt.puffTimer = 0;
            const px = bt.borderPos.x + (Math.random() - 0.5) * 22;
            const pz = bt.borderPos.z + (Math.random() - 0.5) * 22;
            particles.spawn(
              px, TOP_Y + 3.0, pz,
              (Math.random() - 0.5) * 4, 4.5 + Math.random() * 4, (Math.random() - 0.5) * 4,
              0.85, 1.5, 3.1, '#f7f5ee'
            );

            // Вспышка у ствола пушки
            const shooter = Math.random() < 0.55 ? bt.attStack : bt.defStack;
            const muz = shooter.userData.artMuzzles[0];
            if (muz) {
              const mw = muz.offset.clone();
              muz.fig.localToWorld(mw);
              bt.flashMesh.position.copy(mw);
              bt.flashMesh.visible = true;
              bt.flashTimer = 0.09;
            }
          }

          if (bt.flashTimer > 0) {
            bt.flashTimer -= dt;
            if (bt.flashTimer <= 0) bt.flashMesh.visible = false;
          }

          // Цифра потерь раз в 2 секунды над проигрывающей стороной
          bt.lossTimer += dt;
          if (bt.lossTimer >= 2.0) {
            bt.lossTimer = 0;
            spawnLossNumber();
          }

          // Движение стопки «на марше» (подставка скользит по пути, фигурки подпрыгивают)
          if (bt.marchStack.userData.marchCurve) {
            bt.marchStack.userData.marchT = (bt.marchStack.userData.marchT + dt * 0.14) % 1;
            const mp = bt.marchStack.userData.marchCurve.getPoint(bt.marchStack.userData.marchT);
            const mt = bt.marchStack.userData.marchCurve.getTangent(bt.marchStack.userData.marchT);
            bt.marchStack.position.copy(mp);
            bt.marchStack.userData.figurinesGroup.rotation.y = Math.atan2(mt.x, mt.z);
            bt.marchStack.userData.figurinesGroup.position.y = 2.3 + Math.abs(Math.sin(simClock * 9.5)) * 1.35;
          }
        }
      } else if (!bt.capturing) {
        bt.flashMesh.visible = false;
        if (bt.attStack.position.distanceToSquared(bt.attHome) > 0.2) {
          bt.attStack.position.lerp(bt.attHome, Math.min(1, dt * 5));
          anyVisibleLoop = true;
        }
        if (bt.defStack.visible && bt.defStack.position.distanceToSquared(bt.defHome) > 0.2) {
          bt.defStack.position.lerp(bt.defHome, Math.min(1, dt * 5));
          anyVisibleLoop = true;
        }
      }

      // Детали зданий (ветряки, колесо рудника, качалки, флаги, машинки, пар и дым) — только когда видимы и не слишком далеко
      if (camDist < 1080) {
        if (!bt.active || !battleInView) simClock += dt;

        if (ctx.riverTexture) {
          ctx.riverTexture.offset.x = (ctx.riverTexture.offset.x - dt * 0.16) % 1;
          anyVisibleLoop = true;
        }

        for (const entry of ctx.animBuildings) {
          const bGroup = entry.group;
          if (!bGroup.visible || bGroup.userData.progress < 0.92 || bGroup.userData.demolished) continue;
          tmpSphere.set(entry.worldCenter, entry.radius);
          if (!frustum.intersectsSphere(tmpSphere)) continue;

          anyVisibleLoop = true;
          for (const ap of bGroup.userData.animParts) {
            if (ap.kind === 'spinZ') {
              ap.mesh.rotation.z -= dt * ap.speed;
            } else if (ap.kind === 'nodZ') {
              ap.mesh.rotation.z = Math.sin(simClock * ap.speed + ap.phase) * 0.26;
            } else if (ap.kind === 'roadCar') {
              const rawT = (simClock * ap.speed + ap.offset) % 1;
              const ct = ap.dir > 0 ? rawT : (1 - rawT);
              const p = ap.curve.getPoint(ct);
              const tan = ap.curve.getTangent(ct);
              const nx = -tan.z, nz = tan.x;
              const nl = Math.hypot(nx, nz) || 1;
              ap.mesh.position.set(p.x + (nx / nl) * ap.lane, p.y + 0.08, p.z + (nz / nl) * ap.lane);
              ap.mesh.rotation.y = Math.atan2(tan.x * ap.dir, tan.z * ap.dir);
            } else if (ap.kind === 'flagWave') {
              const pos = ap.mesh.geometry.attributes.position;
              const base = ap.mesh.userData.baseX;
              for (let vi = 0; vi < pos.count; vi++) {
                const bx = base[vi * 3];
                pos.setZ(vi, Math.sin(simClock * 5.2 - bx * 1.4) * (bx * 0.14));
              }
              pos.needsUpdate = true;
            }
          }

          // Лёгкий пар у ТЭЦ/АЭС и дым у заводов
          const em = bGroup.userData.emitter;
          if (em && camDist < 820) {
            em._acc = (em._acc || 0) + dt;
            if (em._acc > 0.42) {
              em._acc = 0;
              const wp = em.offset.clone();
              bGroup.localToWorld(wp);
              const isSteam = em.kind === 'steam';
              particles.spawn(
                wp.x, wp.y, wp.z,
                0.8 + Math.random() * 1.4, 3.8 + Math.random() * 2.2, (Math.random() - 0.5) * 1.2,
                1.35, 0.85, isSteam ? 2.4 : 2.1, isSteam ? '#f5f6f2' : '#8a8d90'
              );
            }
          }
        }
      }

      if (anyVisibleLoop) keepAlive = true;
    }

    // 8. Всплывающие цифры потерь и частицы
    if (particles.update(dt)) keepAlive = true;

    if (ctx.floatingLosses.length) {
      keepAlive = true;
      const W = window.innerWidth, H = window.innerHeight;
      for (let i = ctx.floatingLosses.length - 1; i >= 0; i--) {
        const fl = ctx.floatingLosses[i];
        fl.age += dt;
        if (fl.age >= fl.life) {
          fl.el.remove();
          ctx.floatingLosses.splice(i, 1);
          continue;
        }
        const k = fl.age / fl.life;
        tmpProj.copy(fl.worldPos);
        tmpProj.y += k * 14;
        tmpProj.project(camera);
        const sx = (tmpProj.x * 0.5 + 0.5) * W;
        const sy = (-tmpProj.y * 0.5 + 0.5) * H;
        fl.el.style.opacity = (1 - smoothstep(0.55, 1.0, k)).toFixed(2);
        fl.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
      }
    }

    // 9. Отрисовка кадра через EffectComposer (с адаптивным Tilt-Shift при приближении)
    if (ctx.needsRender || keepAlive) {
      tiltShiftPass.uniforms.uTiltAmount.value = camCtrl.getTiltAmount();
      composer.render();
      updateDOMOverlays();
      ctx.needsRender = false;
      framesCount++;
    }

    // Счётчик FPS
    if (now - fpsTimer >= 500) {
      const fps = Math.round((framesCount * 1000) / (now - fpsTimer));
      fpsEl.textContent = keepAlive ? `${Math.min(120, Math.max(1, fps))} FPS` : 'Покой · 0 кадр/с';
      framesCount = 0;
      fpsTimer = now;
    }

    // Рендер по требованию: если ничего не движется и камера стоит — останавливаем цикл до следующего события
    if (keepAlive || ctx.needsRender) {
      requestAnimationFrame(tick);
    } else {
      ctx.rafRunning = false;
      fpsEl.textContent = 'Покой · 60 FPS';
    }
  }

  loadingEl.classList.add('hidden');
  wake();
}

// Единственный глобальный объект с API 3D-прототипа карты «Дала»
const Proto3D = {
  buildTerrain,
  buildBorders,
  makeBuilding,
  setProgress,
  demolish,
  makeStack,
  startBattle,
  captureDistrict,
  buildFrontLine,
  cameraController,
  init: initProto,
  _ctx: null
};

window.Proto3D = Proto3D;
export default Proto3D;

initProto().catch((err) => {
  console.error('Ошибка инициализации Proto3D:', err);
  const banner = document.getElementById('loading-banner');
  if (banner) banner.textContent = 'Ошибка загрузки proto-data.json (запустите через http.server)';
});
