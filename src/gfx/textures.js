// 程序化纹理：桌布、苹果皮、果肉、木纹、糖浆波纹等，全部用 Canvas 2D 现画，不依赖图片文件。
import * as THREE from 'three';
import { makeCanvas, mulberry32, TAU } from '../core/util.js';
import { CLOTH_IMAGES } from '../data/cloths.js';

export function canvasTexture(canvas, { repeat = null, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

function grain(g, W, H, rnd, amount) {
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amount;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// 六角雪花（桌布、贺卡共用）
export function drawSnowflake(g, x, y, r, color, width = 2) {
  g.save();
  g.translate(x, y);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    g.rotate(TAU / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -r);
    for (const k of [0.45, 0.72]) {
      const by = -r * k;
      const bl = r * (k === 0.45 ? 0.3 : 0.2);
      g.moveTo(-bl * 0.87, by - bl * 0.5);
      g.lineTo(0, by);
      g.lineTo(bl * 0.87, by - bl * 0.5);
    }
    g.stroke();
  }
  g.restore();
}

// ---------- 桌布 ----------
function clothCreamGingham() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(11);
  g.fillStyle = '#f6efe0';
  g.fillRect(0, 0, S, S);
  g.fillStyle = 'rgba(201,169,110,0.27)';
  g.fillRect(0, 0, S / 2, S);
  g.fillRect(0, 0, S, S / 2);
  g.fillStyle = 'rgba(179,38,43,0.3)';
  g.fillRect(S / 2 - 2, 0, 4, S);
  g.fillRect(0, S / 2 - 2, S, 4);
  grain(g, S, S, rnd, 14);
  return c;
}

function clothPineVelvet() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(23);
  g.fillStyle = '#1f4d3a';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 40 + rnd() * 110;
    const light = rnd() < 0.5;
    for (const ox of [0, -S, S]) {
      for (const oy of [0, -S, S]) {
        if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
        const rg = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        rg.addColorStop(0, light ? 'rgba(120,170,140,0.07)' : 'rgba(0,20,10,0.1)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = rg;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
    }
  }
  g.strokeStyle = 'rgba(201,169,110,0.8)';
  g.lineWidth = 3;
  g.strokeRect(1.5, 1.5, S - 3, S - 3);
  g.strokeStyle = 'rgba(201,169,110,0.35)';
  g.lineWidth = 1.5;
  g.strokeRect(15, 15, S - 30, S - 30);
  grain(g, S, S, rnd, 16);
  return c;
}

function clothRedSnow() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(37);
  g.fillStyle = '#a8202a';
  g.fillRect(0, 0, S, S);
  drawSnowflake(g, 128, 128, 44, 'rgba(255,248,238,0.9)', 3);
  drawSnowflake(g, 384, 384, 44, 'rgba(255,248,238,0.9)', 3);
  drawSnowflake(g, 384, 128, 20, 'rgba(227,207,160,0.85)', 2);
  drawSnowflake(g, 128, 384, 20, 'rgba(227,207,160,0.85)', 2);
  for (let i = 0; i < 46; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 1.5 + rnd() * 3;
    g.fillStyle = `rgba(255,248,238,${0.35 + rnd() * 0.4})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  grain(g, S, S, rnd, 14);
  return c;
}

function clothGoldLinen() {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(53);
  g.fillStyle = '#d8c59d';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1100; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const len = 10 + rnd() * 70;
    const horiz = rnd() < 0.5;
    g.strokeStyle = rnd() < 0.5 ? `rgba(255,250,235,${0.06 + rnd() * 0.12})` : `rgba(120,95,50,${0.05 + rnd() * 0.1})`;
    g.lineWidth = 0.6 + rnd() * 1.4;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(horiz ? x + len : x, horiz ? y : y + len);
    g.stroke();
  }
  g.fillStyle = 'rgba(247,241,229,0.6)';
  g.fillRect(0, S * 0.25 - 3, S, 6);
  g.fillRect(0, S * 0.75 - 8, S, 16);
  g.fillRect(0, S * 0.75 + 16, S, 4);
  grain(g, S, S, rnd, 12);
  return c;
}

// 圣诞红格（照参考图量出来的）：一块 = 2×2 格，格线是深绿细线；
// 每条绿线前 0.07~0.22 格压一条暗红宽带、后 0.155 / 0.2 格各一道浅粉细线；
// 星星只落在 (k + j) 为偶数的格点上，所以是四角 + 中心各一颗。
function clothTartan() {
  const W = 1024;
  const H = 977;
  const cw = W / 2;
  const ch = H / 2;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = mulberry32(71);
  // 颜色按"渲染出来和参考图一致"反推：布面受光后比贴图亮一倍多，所以贴图要压暗
  g.fillStyle = '#822a2c';
  g.fillRect(0, 0, W, H);
  for (let j = 0; j < 2; j++) {
    g.fillStyle = '#761115';
    g.fillRect((j + 0.78) * cw, 0, 0.13 * cw, H);
    g.fillRect(0, (j + 0.78) * ch, W, 0.13 * ch);
  }
  g.fillStyle = 'rgba(40,0,0,0.12)'; // 两条暗带交叠处略深
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.fillRect((i + 0.78) * cw, (j + 0.78) * ch, 0.13 * cw, 0.13 * ch);
  g.fillStyle = 'rgba(255,225,198,0.18)';
  for (let j = 0; j < 2; j++) {
    for (const o of [0.155, 0.2]) {
      g.fillRect((j + o - 0.009) * cw, 0, 0.018 * cw, H);
      g.fillRect(0, (j + o - 0.009) * ch, W, 0.018 * ch);
    }
  }
  // 绿线在格点上；画布首尾相接，所以 p = 0 和 p = 1 各画半条
  const gw = 0.04;
  g.fillStyle = '#364013';
  for (const p of [0, 0.5, 1]) {
    g.fillRect(Math.max(0, (p - gw / 2) * cw), 0, gw * cw, H);
    g.fillRect(0, Math.max(0, (p - gw / 2) * ch), W, gw * ch);
  }
  const star = (x, y, R) => {
    g.save();
    g.translate(x, y);
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? R * 0.46 : R;
      const a = -Math.PI / 2 + (i / 10) * TAU;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = '#bea255';
    g.fill();
    g.lineWidth = R * 0.08;
    g.strokeStyle = 'rgba(110,74,24,0.55)';
    g.stroke();
    g.restore();
  };
  const R = cw * 0.125;
  for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H], [cw, ch]]) star(x, y, R); // 四角是同一颗星，角度必须一致
  // 斜纹，像毛呢
  g.strokeStyle = 'rgba(255,255,255,0.03)';
  g.lineWidth = 1.5;
  for (let d = -H; d < W + H; d += 7) {
    g.beginPath();
    g.moveTo(d, 0);
    g.lineTo(d + H, H);
    g.stroke();
  }
  grain(g, W, H, rnd, 14);
  return c;
}

export const CLOTHS = [
  { id: 'tartan', name: '圣诞红格', make: clothTartan, sheen: 0.07, sheenColor: '#ff9d8f', rough: 1, spec: 0.2, tile: [1, 1] },
  { id: 'gingham', name: '奶油白格', make: clothCreamGingham, sheen: 0.15, sheenColor: '#fff6e6', rough: 0.92, tile: [1.07, 1.02] },
  { id: 'velvet', name: '松绿丝绒', make: clothPineVelvet, sheen: 1.0, sheenColor: '#6fa58a', rough: 0.85, tile: [1.07, 1.02] },
  { id: 'redsnow', name: '圣诞红雪', make: clothRedSnow, sheen: 0.2, sheenColor: '#ffd9d0', rough: 0.9, tile: [1.07, 1.02] },
  { id: 'linen', name: '雾金亚麻', make: clothGoldLinen, sheen: 0.1, sheenColor: '#fff3d6', rough: 0.95, tile: [1.07, 1.02] },
];

// 用户给的桌布图：启动时先把图解码好，再把"画到画布上"的方法补进 CLOTHS（之后的贴图、缩略图都走同一套）
export async function loadClothImages() {
  const imgs = await Promise.all(
    CLOTH_IMAGES.map(
      (c) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('桌布图加载失败：' + c.name));
          img.src = c.img;
        }),
    ),
  );
  imgs.forEach((img, i) => {
    const c = CLOTH_IMAGES[i];
    const cv = makeCanvas(img.naturalWidth, img.naturalHeight);
    cv.getContext('2d').drawImage(img, 0, 0);
    // 桌面贴图一块 = 3.214 × 3.066 个单位；纵向重复次数按图的宽高比算，图案才不会被拉伸
    const tile = [1, +(0.954 / (img.naturalWidth / img.naturalHeight)).toFixed(2)];
    CLOTHS.push({ id: c.id, name: c.name, make: () => cv, tint: c.tint, sheen: c.sheen, sheenColor: c.sheenColor, rough: c.rough, spec: c.spec, tile });
  });
}

// 布料织纹（凹凸）
export function weaveBumpCanvas() {
  const S = 128;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(71);
  g.fillStyle = '#808080';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) {
    for (let x = 0; x < S; x += 4) {
      const over = ((x + y) / 4) % 2 === 0;
      const v = over ? 150 + rnd() * 30 : 100 + rnd() * 30;
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(x, y, 4, 4);
    }
  }
  return c;
}

// ---------- 苹果 ----------
// 四种苹果的果皮。画布底部 = 苹果底，顶部 = 果洼。
// 每种给一组参数：底色渐变、两层纵向条纹（宽的定色调，细的添细节）、几块深浅不一的色斑、果点
const SKINS = {
  // 红富士：通体亮红，一条红一条黄的纵向条纹，果点密布；顶部果洼一圈黄绿
  fuji: {
    seed: 7,
    base: [[0, '#8a1018'], [0.2, '#bd171c'], [0.55, '#d4231f'], [0.8, '#dd4a26'], [0.88, '#cf8a34'], [0.95, '#b3a23c'], [1, '#98943a']],
    wide: { n: 96, len: [110, 410], width: [5, 20], bend: 7, span: 0.85, colors: [['250,196,92', 0.16, 0.36, 0.45], ['120,10,20', 0.08, 0.22, 0.55]] },
    fine: { n: 620, len: [40, 260], width: [0.6, 3], bend: 5, span: 1, colors: [['110,8,18', 0.06, 0.2, 0.4], ['240,96,62', 0.06, 0.18, 0.32], ['250,214,122', 0.16, 0.38, 0.28]] },
    blotch: { n: 46, r: [30, 120], colors: [['90,6,14', 0.2, 0.5], ['246,186,84', 0.2, 0.5]] },
    dots: { n: 1100, r: [0.5, 1.7], color: '255,236,196', a: [0.2, 0.55] },
  },
  // 蛇果：深酒红，条纹很淡，满身细碎的浅色果点；果洼一圈棕绿
  snake: {
    seed: 13,
    base: [[0, '#3d0710'], [0.25, '#6a0c17'], [0.6, '#82101c'], [0.85, '#8a1620'], [0.94, '#7a2a1c'], [1, '#5f3a1e']],
    wide: { n: 70, len: [120, 400], width: [6, 22], bend: 6, span: 0.85, colors: [['48,4,12', 0.12, 0.3, 0.6], ['150,30,40', 0.06, 0.18, 0.4]] },
    fine: { n: 420, len: [40, 240], width: [0.6, 2.6], bend: 5, span: 1, colors: [['50,4,10', 0.08, 0.22, 0.6], ['140,26,36', 0.06, 0.16, 0.4]] },
    blotch: { n: 30, r: [40, 130], colors: [['40,2,8', 0.22, 0.6], ['170,50,50', 0.12, 0.4]] },
    dots: { n: 1500, r: [0.5, 1.5], color: '245,214,200', a: [0.25, 0.6] },
  },
  // 黄苹果：奶黄色，带一点点绿，条纹若有若无，果点是细小的褐色小点
  golden: {
    seed: 29,
    base: [[0, '#d6b44a'], [0.3, '#ebcd6c'], [0.65, '#f3e08a'], [0.88, '#efe08c'], [0.95, '#d9cf78'], [1, '#b9b45a']],
    wide: { n: 50, len: [120, 380], width: [6, 20], bend: 6, span: 0.85, colors: [['255,244,190', 0.12, 0.28, 0.5], ['214,176,70', 0.06, 0.16, 0.5]] },
    fine: { n: 360, len: [40, 220], width: [0.6, 2.4], bend: 5, span: 1, colors: [['206,170,72', 0.05, 0.14, 0.5], ['255,248,205', 0.08, 0.2, 0.5]] },
    blotch: { n: 26, r: [40, 120], colors: [['196,160,60', 0.12, 0.5], ['255,246,196', 0.16, 0.5]] },
    dots: { n: 900, r: [0.4, 1.1], color: '170,130,60', a: [0.18, 0.4] },
  },
  // 青苹果：鲜绿带黄，果点是一粒粒白点
  green: {
    seed: 41,
    base: [[0, '#5c8c1e'], [0.3, '#7dac2d'], [0.65, '#93c23a'], [0.85, '#a6cd48'], [0.94, '#b9d468'], [1, '#a9b860']],
    wide: { n: 50, len: [120, 380], width: [6, 20], bend: 6, span: 0.85, colors: [['190,220,110', 0.1, 0.24, 0.5], ['70,120,20', 0.06, 0.16, 0.5]] },
    fine: { n: 360, len: [40, 220], width: [0.6, 2.4], bend: 5, span: 1, colors: [['60,110,18', 0.05, 0.14, 0.5], ['200,228,130', 0.08, 0.2, 0.5]] },
    blotch: { n: 26, r: [40, 120], colors: [['60,110,20', 0.12, 0.5], ['210,235,150', 0.16, 0.5]] },
    dots: { n: 1000, r: [0.4, 1.3], color: '240,250,200', a: [0.25, 0.55] },
  },
};

export function appleSkinCanvas(kind = 'fuji') {
  const P = SKINS[kind] || SKINS.fuji;
  const W = 1024;
  const H = 512;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = mulberry32(P.seed);
  const grad = g.createLinearGradient(0, H, 0, 0); // 画布底部 = 苹果底
  for (const [at, col] of P.base) grad.addColorStop(at, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.lineCap = 'round';
  // 贴图左右相接：每一笔都按 x、x - W、x + W 画三遍，接缝处才对得上
  const streak = (x, y, len, width, style, bend) => {
    g.strokeStyle = style;
    g.lineWidth = width;
    for (const ox of [0, -W, W]) {
      g.beginPath();
      g.moveTo(x + ox, y);
      g.bezierCurveTo(x + ox + bend, y + len * 0.3, x + ox - bend, y + len * 0.6, x + ox + bend * 0.6, y + len);
      g.stroke();
    }
  };
  // 按权重挑一种颜色：[rgb, 透明度下限, 透明度上限, 权重]
  const pick = (list) => {
    let r = rnd();
    for (const it of list) {
      if (r < it[3]) return it;
      r -= it[3];
    }
    return list[list.length - 1];
  };
  const layer = (L) => {
    for (let i = 0; i < L.n; i++) {
      const [rgb, a0, a1] = pick(L.colors);
      streak(
        rnd() * W, rnd() * H * L.span, L.len[0] + rnd() * (L.len[1] - L.len[0]), L.width[0] + rnd() * (L.width[1] - L.width[0]),
        `rgba(${rgb},${a0 + rnd() * (a1 - a0)})`,
        (rnd() - 0.5) * 2 * L.bend,
      );
    }
  };
  layer(P.wide);
  layer(P.fine);
  for (let i = 0; i < P.blotch.n; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = P.blotch.r[0] + rnd() * (P.blotch.r[1] - P.blotch.r[0]);
    const [rgb, a] = pick(P.blotch.colors);
    for (const ox of [0, -W, W]) {
      if (x + ox + r < 0 || x + ox - r > W) continue;
      const rg = g.createRadialGradient(x + ox, y, 0, x + ox, y, r);
      rg.addColorStop(0, `rgba(${rgb},${a})`);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = rg;
      g.fillRect(x + ox - r, y - r, r * 2, r * 2);
    }
  }
  for (let i = 0; i < P.dots.n; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = P.dots.r[0] + rnd() * (P.dots.r[1] - P.dots.r[0]);
    g.fillStyle = `rgba(${P.dots.color},${P.dots.a[0] + rnd() * (P.dots.a[1] - P.dots.a[0])})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  return c;
}

// 果肉切面：奶黄色，带细细的纤维纹；切面贴果皮的那一圈发褐由顶点色给出
export function fleshCanvas() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(19);
  g.fillStyle = '#f2e0a8';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 170; i++) {
    const a = (rnd() - 0.5) * 1.9;
    const len = 60 + rnd() * 180;
    g.strokeStyle = `rgba(214,182,112,${0.1 + rnd() * 0.16})`;
    g.lineWidth = 0.6 + rnd() * 1.3;
    g.beginPath();
    g.moveTo(6 + rnd() * 12, 128 + (rnd() - 0.5) * 34);
    g.lineTo(Math.cos(a) * len, 128 + Math.sin(a) * len);
    g.stroke();
  }
  grain(g, S, S, rnd, 9);
  g.strokeStyle = 'rgba(188,156,96,0.45)';
  g.lineWidth = 2;
  g.beginPath();
  g.ellipse(27, 112, 12, 7, -0.3, 0, TAU);
  g.stroke();
  g.beginPath();
  g.ellipse(27, 144, 12, 7, 0.3, 0, TAU);
  g.stroke();
  g.strokeStyle = 'rgba(196,166,104,0.3)';
  g.setLineDash([3, 4]);
  g.beginPath();
  g.moveTo(8, 128);
  g.lineTo(70, 128);
  g.stroke();
  return c;
}

// ---------- 木纹 ----------
export function woodCanvas(base = '#c9955a', darkRgb = '124,77,34', seed = 3) {
  const S = 512;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 280; i++) {
    const y = rnd() * S;
    const amp = (rnd() - 0.5) * 16;
    g.strokeStyle = `rgba(${darkRgb},${0.04 + rnd() * 0.15})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    g.moveTo(0, y);
    g.bezierCurveTo(S * 0.3, y + amp, S * 0.7, y - amp, S, y);
    g.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const x = 60 + rnd() * (S - 120);
    const y = 40 + rnd() * (S - 80);
    for (let k = 0; k < 5; k++) {
      g.strokeStyle = `rgba(90,52,22,${0.16 - k * 0.025})`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.ellipse(x, y, 8 + k * 7, 4 + k * 3.5, 0, 0, TAU);
      g.stroke();
    }
  }
  return c;
}

// ---------- 糖浆波纹法线（可平铺） ----------
export function rippleNormalCanvas() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  const rnd = mulberry32(5);
  const waves = [];
  while (waves.length < 9) {
    const fx = Math.round((rnd() - 0.5) * 10);
    const fy = Math.round((rnd() - 0.5) * 10);
    if (!fx && !fy) continue;
    waves.push({ fx, fy, a: 1 / (1 + Math.hypot(fx, fy)), p: rnd() * TAU });
  }
  const h = (x, y) => {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin((TAU * (w.fx * x + w.fy * y)) / S + w.p);
    return v;
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = h(x + 1, y) - h(x - 1, y);
      const dy = h(x, y + 1) - h(x, y - 1);
      const nx = -dx * 2.4;
      const ny = dy * 2.4;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * S + x) * 4;
      d[i] = (nx / l) * 127.5 + 127.5;
      d[i + 1] = (ny / l) * 127.5 + 127.5;
      d[i + 2] = (1 / l) * 127.5 + 127.5;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// 柔边圆点（雪花、接触阴影）
export function softDotCanvas(rgb = '255,255,255') {
  const S = 64;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, `rgba(${rgb},1)`);
  rg.addColorStop(0.45, `rgba(${rgb},0.55)`);
  rg.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  return c;
}

// 温度计读数（动态重画）
export function drawReadout(canvas, temp) {
  const g = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#f7f1e5';
  g.beginPath();
  g.roundRect(2, 2, W - 4, H - 4, 22);
  g.fill();
  g.strokeStyle = '#c9a96e';
  g.lineWidth = 4;
  g.stroke();
  g.fillStyle = '#1f4d3a';
  g.font = '600 30px "PingFang SC","Microsoft YaHei",sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('糖浆温度', W / 2, 34);
  g.font = '700 62px "DIN Alternate","Helvetica Neue",Arial,sans-serif';
  g.fillStyle = temp >= 150 ? '#b3262b' : '#1f4d3a';
  g.fillText(`${Math.round(temp)}°C`, W / 2, 88);
}

// 电磁炉功率读数：四位七段数码管，白色
const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abfgcd' };
export function drawPower(canvas, watts) {
  const g = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  g.clearRect(0, 0, W, H);
  const dw = W * 0.13;
  const dh = H * 0.62;
  const t = dw * 0.2;
  const gap = dw * 0.42;
  const x0 = (W - (4 * dw + 3 * gap)) / 2;
  const y0 = (H - dh) / 2;
  const m = dh / 2;
  g.lineCap = 'round';
  g.lineWidth = t;
  g.strokeStyle = '#f2f6f0';
  [...String(Math.round(watts)).padStart(4, ' ')].forEach((ch, i) => {
    if (ch === ' ') return;
    const x = x0 + i * (dw + gap);
    const y = y0;
    const seg = {
      a: [x + t / 2, y, x + dw - t / 2, y],
      b: [x + dw, y + t / 2, x + dw, y + m - t / 2],
      c: [x + dw, y + m + t / 2, x + dw, y + dh - t / 2],
      d: [x + t / 2, y + dh, x + dw - t / 2, y + dh],
      e: [x, y + m + t / 2, x, y + dh - t / 2],
      f: [x, y + t / 2, x, y + m - t / 2],
      g: [x + t / 2, y + m, x + dw - t / 2, y + m],
    };
    for (const k of SEGMENTS[ch]) {
      g.beginPath();
      g.moveTo(seg[k][0], seg[k][1]);
      g.lineTo(seg[k][2], seg[k][3]);
      g.stroke();
    }
  });
}
