// Набор моделей для 3D-карты: войлочные текстуры, 12 зданий × 3 уровня, стройка и снос.
// Модели и анимация стройки взяты из прототипа prototypes/gemini/proto3d.js (их сделал Gemini), сюда перенесены без изменения формы.
import * as THREE from '../../vendor/three.module.min.js';

// слияние геометрий без индексов: позиция, нормаль, цвет (замена mergeGeometries из дополнений three.js)
export function mergeGeometries(list) {
  const geos = list.map(g => g.index ? g.toNonIndexed() : g), n = geos.reduce((a, g) => a + g.attributes.position.count, 0), out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    if (!geos.every(g => g.attributes[name])) continue; const arr = new Float32Array(n * 3); let o = 0;
    for (const g of geos) { arr.set(g.attributes[name].array, o); o += g.attributes[name].count * 3; } out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}
// служебные вызовы обратно в 3D-вид: просьба перерисовать, эффект окончания стройки, задача сноса
export const kit = { calm: false, wake() { }, triggerBuildFinishFX() { }, startDemolishTask() { } };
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

  // подложки-шайбы под зданием нет: здание стоит прямо на войлоке (на карте шайба выглядела как фишка настолки)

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
      const rotorMesh = new THREE.Mesh(mergeGeometries(bladeGeos), rotorMat);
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
      mergeGeometries(wheelParts),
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

      const beamMesh = new THREE.Mesh(mergeGeometries([beam, head, weight]), beamMat);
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
        mergeGeometries([body, cab]),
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

  const wallsMesh = wallGeos.length ? new THREE.Mesh(mergeGeometries(wallGeos), wallMat) : null;
  if (wallsMesh) {
    wallsMesh.castShadow = true;
    wallsMesh.receiveShadow = true;
    contentGroup.add(wallsMesh);
  }

  const roofGroup = new THREE.Group();
  if (roofGeos.length) {
    const roofMesh = new THREE.Mesh(mergeGeometries(roofGeos), roofMat);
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
    mergeGeometries(pegsGeos),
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
    mergeGeometries(pitGeos),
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
    mergeGeometries(scafGeos),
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
    mergeGeometries(jibGeos),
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
    if (!silent && prev < 0.995 && kit && !kit.calm) {
      kit.triggerBuildFinishFX(group);
    }
    if (kit) kit.wake();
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

  if (kit) kit.wake();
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
      mergeGeometries(rGeos),
      new THREE.MeshStandardMaterial({ roughness: 0.94, vertexColors: true })
    );
    ud.rubbleMesh.castShadow = true;
    group.add(ud.rubbleMesh);
  }
  ud.rubbleMesh.visible = true;
  ud.rubbleMesh.scale.set(0.2, 0.2, 0.2);

  if (kit) {
    kit.startDemolishTask(group);
  }
}


export { hashString, mulberry32, muteRegionColor, smoothstep, easeOutBounce, paintGeo, createProceduralFeltTextures, createTwistedCordTextures, createBuildingClipMaterial, makeBuilding, ensureConstructionRig, setProgress, demolish, makeGableRoofGeo };
export function setFelt(t) { sharedFeltRefs = t; }
