// 圣诞饼干：姜饼面团压出来的造型，正面用画布画糖霜，侧面是烤出来的饼色。
// 轮廓用"右半边一串点 + 左右镜像"来写，单位是场景里的长度，y 朝上
import * as THREE from 'three';
import { makeCanvas, mulberry32, TAU } from '../core/util.js';
import { canvasTexture } from '../gfx/textures.js';

const DOUGH = '#bd7a33'; // 饼色
const RIM = '#8a4f1c'; // 烤焦的边
const ICING = '#fffaf0'; // 糖霜白
const RED = '#c8242b';
const GREEN = '#3f7d3a';
const GOLD = '#f2c230';
const THICK = 0.045; // 饼干厚度
const TEX = 320; // 正面贴图边长

// 右半边轮廓（从上到下），左边镜像过去
const half = (pts) => [...pts, ...pts.slice(1, -1).reverse().map(([x, y]) => [-x, y])];

// n 角星：r1 外圈半径，r2 内圈半径，第一个角朝上
const star = (r1, r2, n = 5) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / n;
    const r = i % 2 ? r2 : r1;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });

// 闭合平滑曲线过一遍点：圆头圆脑的造型用
const smooth = (pts, n = 120) => {
  const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
  return curve.getPoints(n).slice(0, -1).map((p) => [p.x, p.y]);
};

const RAW = [
  {
    id: 'man',
    name: '姜饼人',
    size: 0.42,
    outline: half([
      [0, 0.2], [0.045, 0.19], [0.075, 0.155], [0.072, 0.11], [0.05, 0.078], [0.078, 0.058], [0.13, 0.078], [0.165, 0.07],
      [0.175, 0.035], [0.14, 0.008], [0.092, 0.0], [0.086, -0.07], [0.11, -0.15], [0.125, -0.195], [0.09, -0.21], [0.045, -0.19],
      [0.02, -0.11], [0, -0.1],
    ]),
    smooth: true,
    draw(p) {
      p.dot(-0.026, 0.14, 0.011, ICING);
      p.dot(0.026, 0.14, 0.011, ICING);
      p.line([[-0.03, 0.112], [-0.012, 0.096], [0.012, 0.096], [0.03, 0.112]], 0.011);
      p.dot(0, 0.03, 0.013, RED);
      p.dot(0, -0.012, 0.013, GREEN);
      p.dot(0, -0.054, 0.013, RED);
      for (const s of [-1, 1]) {
        p.wave(s * 0.118, 0.012, s * 0.132, 0.066, 2, 0.009, 0.01); // 袖口
        p.wave(s * 0.062, -0.165, s * 0.118, -0.172, 2, 0.009, 0.01); // 裤脚
      }
    },
  },
  {
    id: 'tree',
    name: '圣诞树',
    size: 0.4,
    outline: half([
      [0, 0.185], [0.062, 0.07], [0.036, 0.07], [0.1, -0.03], [0.062, -0.03], [0.135, -0.13], [0.036, -0.13], [0.036, -0.185], [0, -0.185],
    ]),
    draw(p, c) {
      p.fill(c, 0.86, GREEN);
      p.wave(-0.04, 0.07, 0.04, 0.07, 2, 0.012, 0.01);
      p.wave(-0.068, -0.02, 0.068, -0.02, 3, 0.012, 0.01);
      p.wave(-0.1, -0.11, 0.1, -0.11, 4, 0.012, 0.01);
      p.poly(star(0.034, 0.015).map(([x, y]) => [x, y + 0.148]), GOLD);
      for (const [x, y, col] of [[-0.02, 0.0, RED], [0.03, 0.012, GOLD], [0.0, -0.07, ICING], [-0.05, -0.085, RED], [0.05, -0.08, GOLD]]) p.dot(x, y, 0.011, col);
    },
  },
  {
    id: 'star',
    name: '星星',
    size: 0.36,
    outline: star(0.17, 0.082),
    draw(p, c) {
      p.fill(c, 0.84, GOLD);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI / 2 + (i * TAU) / 5;
        p.dot(Math.cos(a) * 0.105, Math.sin(a) * 0.105, 0.011, ICING);
      }
      p.dot(0, 0, 0.014, ICING);
    },
  },
  {
    id: 'santa',
    name: '圣诞老人',
    size: 0.4,
    outline: half([[0, 0.2], [0.05, 0.19], [0.1, 0.145], [0.135, 0.075], [0.15, 0.03], [0.14, -0.05], [0.1, -0.13], [0.045, -0.185], [0, -0.2]]),
    smooth: true,
    draw(p, c) {
      p.fill(c, 0.9, RED); // 帽子
      p.ell(0, 0.005, 0.09, 0.058, '#f3cba8'); // 脸
      p.ell(0, -0.105, 0.118, 0.088, ICING); // 胡子
      p.line([[-0.125, 0.062], [0.125, 0.062]], 0.042); // 帽檐
      p.dot(0, 0.168, 0.032, ICING); // 帽球
      p.ell(-0.03, -0.045, 0.036, 0.018, ICING);
      p.ell(0.03, -0.045, 0.036, 0.018, ICING);
      p.dot(-0.032, 0.016, 0.009, '#2b2a26');
      p.dot(0.032, 0.016, 0.009, '#2b2a26');
      p.dot(0, -0.014, 0.014, RED);
    },
  },
  {
    id: 'deer',
    name: '驯鹿',
    size: 0.4,
    outline: half([
      [0, 0.165], [0.03, 0.15], [0.05, 0.115], [0.07, 0.185], [0.1, 0.19], [0.105, 0.135], [0.135, 0.15], [0.15, 0.11], [0.115, 0.065],
      [0.165, 0.075], [0.175, 0.03], [0.13, 0.0], [0.135, -0.07], [0.105, -0.15], [0.05, -0.195], [0, -0.2],
    ]),
    smooth: true,
    draw(p) {
      p.ell(0, -0.115, 0.075, 0.058, '#dba462'); // 口鼻
      for (const s of [-1, 1]) p.line([[s * 0.075, -0.022], [s * 0.052, -0.04], [s * 0.03, -0.022]], 0.011, '#4a2a12'); // 眯着的眼
      p.dot(0, -0.118, 0.034, RED);
      p.dot(-0.01, -0.108, 0.009, 'rgba(255,255,255,0.7)');
      p.ell(0.05, 0.05, 0.03, 0.016, GREEN); // 冬青叶
      p.ell(0.085, 0.062, 0.03, 0.016, GREEN);
      p.dot(0.066, 0.04, 0.011, RED);
    },
  },
];

// 每块饼干：轮廓点、贴图范围（size）、最低点（插进奶油时用）
export const COOKIES = RAW.map((c, i) => {
  const pts = c.smooth ? smooth(c.outline) : c.outline;
  return { ...c, pts, seed: 11 + i * 7, yMin: Math.min(...pts.map((p) => p[1])) };
});

// 画糖霜用的小工具：坐标都是饼干自己的长度
function painter(g, P, size) {
  const px = (len) => (len / size) * g.canvas.width;
  const path = (pts) => {
    g.beginPath();
    pts.forEach(([x, y], i) => {
      const [a, b] = P(x, y);
      if (i) g.lineTo(a, b);
      else g.moveTo(a, b);
    });
    g.closePath();
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  return {
    px,
    dot(x, y, r, color) {
      g.fillStyle = color;
      g.beginPath();
      g.arc(P(x, y)[0], P(x, y)[1], px(r), 0, TAU);
      g.fill();
    },
    ell(x, y, rx, ry, color) {
      g.fillStyle = color;
      g.beginPath();
      g.ellipse(P(x, y)[0], P(x, y)[1], px(rx), px(ry), 0, 0, TAU);
      g.fill();
    },
    poly(pts, color) {
      g.fillStyle = color;
      path(pts);
      g.fill();
    },
    // 把轮廓缩小一圈填上颜色：留出烤出来的饼边
    fill(c, k, color) {
      this.poly(c.pts.map(([x, y]) => [x * k, y * k]), color);
    },
    line(pts, width, color = ICING) {
      g.strokeStyle = color;
      g.lineWidth = px(width);
      g.beginPath();
      pts.forEach(([x, y], i) => {
        const [a, b] = P(x, y);
        if (i) g.lineTo(a, b);
        else g.moveTo(a, b);
      });
      g.stroke();
    },
    // 从 (x0,y0) 到 (x1,y1) 的波浪线
    wave(x0, y0, x1, y1, n, amp, width, color = ICING) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const pts = [];
      for (let i = 0; i <= n * 2; i++) {
        const t = i / (n * 2);
        const s = i % 2 ? amp : -amp;
        pts.push([x0 + dx * t - (dy / len) * s, y0 + dy * t + (dx / len) * s]);
      }
      this.line(pts, width, color);
    },
  };
}

function cookieCanvas(c) {
  const cv = makeCanvas(TEX, TEX);
  const g = cv.getContext('2d');
  const P = (x, y) => [(x / c.size + 0.5) * TEX, (0.5 - y / c.size) * TEX];
  g.fillStyle = DOUGH;
  g.fillRect(0, 0, TEX, TEX);
  // 烤出来的焦边 + 一点颗粒
  const p = painter(g, P, c.size);
  g.beginPath();
  c.pts.forEach(([x, y], i) => {
    const [a, b] = P(x, y);
    if (i) g.lineTo(a, b);
    else g.moveTo(a, b);
  });
  g.closePath();
  g.strokeStyle = 'rgba(120,62,16,0.5)';
  g.lineWidth = p.px(0.03);
  g.stroke();
  const rnd = mulberry32(c.seed);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(90,45,10,0.16)' : 'rgba(255,220,170,0.14)';
    g.beginPath();
    g.arc(rnd() * TEX, rnd() * TEX, 0.6 + rnd() * 1.6, 0, TAU);
    g.fill();
  }
  c.draw(p, c);
  return cv;
}

// 选项栏缩略图：透明底，只画饼干自己
export function cookieIcon(c) {
  const N = 96;
  const cv = makeCanvas(N, N);
  const g = cv.getContext('2d');
  const S = c.size * 1.12;
  const P = (x, y) => [(x / S + 0.5) * N, (0.5 - y / S) * N];
  const p = painter(g, P, S);
  g.beginPath();
  c.pts.forEach(([x, y], i) => {
    const [a, b] = P(x, y);
    if (i) g.lineTo(a, b);
    else g.moveTo(a, b);
  });
  g.closePath();
  g.fillStyle = DOUGH;
  g.fill();
  g.strokeStyle = RIM;
  g.lineWidth = 3;
  g.stroke();
  c.draw(p, c);
  return cv.toDataURL('image/png');
}

// 一块立着的饼干：正面朝 +z，原点在饼干中心
export function makeCookie(id) {
  const c = COOKIES.find((k) => k.id === id) || COOKIES[0];
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(c.pts.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth: THICK,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  geo.translate(0, 0, -THICK / 2);
  // 正面 / 背面那两片（第一组顶点）的 UV 归一化到饼干自己的范围里
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const lid = geo.groups[0];
  for (let i = lid.start; i < lid.start + lid.count; i++) uv.setXY(i, pos.getX(i) / c.size + 0.5, pos.getY(i) / c.size + 0.5);
  const face = new THREE.MeshPhysicalMaterial({ map: canvasTexture(cookieCanvas(c)), roughness: 0.62, clearcoat: 0.3, clearcoatRoughness: 0.5 });
  const side = new THREE.MeshStandardMaterial({ color: 0xa05f24, roughness: 0.85 });
  const mesh = new THREE.Mesh(geo, [face, side]);
  mesh.castShadow = true;
  mesh.userData.yMin = c.yMin;
  return mesh;
}
