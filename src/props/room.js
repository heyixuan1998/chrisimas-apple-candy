// 房间与桌面摆件：按参考图还原的背景（地板、墙、窗外雪村、圣诞树）和桌面两侧的摆件。
// 坐标：1 = 10 cm；桌面 y = 0；相机在 +z 一侧，参考图里的"远"是 -z。
import * as THREE from 'three';
import { canvasTexture, woodCanvas, softDotCanvas, drawSnowflake } from '../gfx/textures.js';
import { goldMaterial, glassMaterial, contactShadow } from '../gfx/materials.js';
import { makeCanvas, mulberry32, TAU } from '../core/util.js';
import { createBow } from './tools.js';

const rad = THREE.MathUtils.degToRad;
const std = (color, roughness = 0.6, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const gloss = (color, roughness = 0.3, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 0.8, clearcoatRoughness: 0.15, ...extra });

function add(parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = shadow;
  parent.add(m);
  return m;
}

// 摆件的占地圆 [x, z, r]：拖锅、拖苹果时绕开它们
export const PROP_CIRCLES = [
  [-2.82, -3.27, 0.6], [-3.24, -2.94, 0.36], [-1.93, -2.03, 0.6], [-2.47, -1.29, 0.46], [-2.61, 0.53, 0.5],
  [-2.28, 2.37, 0.8], [-2.15, 4.45, 0.56], [-1.51, 4.08, 0.43], [-0.99, 3.87, 0.24], [-1.11, 4.71, 0.27],
  [5.69, -2.85, 0.58], [4.17, -3.09, 0.3], [4.3, -2.05, 0.36], [4.73, -1.9, 0.4], [5.16, -1.75, 0.36],
  [5.64, -1.64, 0.25], [5.1, -0.6, 0.45], [5.33, -0.22, 0.23], [5.51, 0.43, 0.34], [4.99, 0.51, 0.24],
  [4.78, 2.38, 0.36], [4.29, 3.1, 0.31], [4.1, 4.07, 0.33], [4.6, 4.69, 0.47],
];

// 把 (v.x, v.z) 推到离圆心 (cx, cz) 至少 min 远
export function pushOut(v, cx, cz, min) {
  const dx = v.x - cx;
  const dz = v.z - cz;
  const d = Math.hypot(dx, dz);
  if (d >= min) return;
  if (d < 1e-4) {
    v.x = cx - min;
    return;
  }
  v.x = cx + (dx / d) * min;
  v.z = cz + (dz / d) * min;
}

// ---------- 贴图 ----------
function starPath(g, x, y, R, rot = -Math.PI / 2, k = 0.46) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? R * k : R;
    const a = rot + (i / 10) * TAU;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.closePath();
}

// 靠近画布边缘的图形要在对面再画一次，平铺才无缝
function wrapped(S, x, y, r, fn) {
  for (const ox of [0, -S, S]) {
    for (const oy of [0, -S, S]) {
      if (x + ox + r < 0 || x + ox - r > S || y + oy + r < 0 || y + oy - r > S) continue;
      fn(x + ox, y + oy);
    }
  }
}

function giftPaper(base, seed) {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = base;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 7; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 15 + rnd() * 13;
    wrapped(S, x, y, r, (px, py) => drawSnowflake(g, px, py, r, 'rgba(236,200,112,0.9)', 2.4));
  }
  for (let i = 0; i < 16; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 3 + rnd() * 4;
    wrapped(S, x, y, r, (px, py) => {
      starPath(g, px, py, r);
      g.fillStyle = 'rgba(236,200,112,0.85)';
      g.fill();
    });
  }
  return c;
}

// 彩球：红底金星 / 金底浅星（球面贴图，赤道附近不变形）
function baubleTex(kind, seed) {
  const W = 512;
  const H = 256;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = mulberry32(seed);
  const red = kind === 'red';
  g.fillStyle = red ? '#ad1018' : '#c99a3c';
  g.fillRect(0, 0, W, H);
  const ink = red ? 'rgba(242,208,124,0.95)' : 'rgba(255,244,214,0.9)';
  for (let i = 0; i < 6; i++) {
    const x = ((i + 0.5) / 6) * W + (rnd() - 0.5) * 24;
    const y = H * (0.42 + rnd() * 0.2);
    const r = 22 + rnd() * 9;
    for (const ox of [0, -W, W]) drawSnowflake(g, x + ox, y, r, ink, 3.2);
  }
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = H * (0.2 + rnd() * 0.6);
    const r = 1.5 + rnd() * 3;
    g.fillStyle = ink;
    if (rnd() < 0.35) {
      starPath(g, x, y, r * 2.2);
      g.fill();
    } else {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }
  const sh = g.createLinearGradient(0, 0, 0, H);
  sh.addColorStop(0, 'rgba(0,0,0,0.3)');
  sh.addColorStop(0.3, 'rgba(0,0,0,0)');
  sh.addColorStop(0.75, 'rgba(0,0,0,0)');
  sh.addColorStop(1, 'rgba(0,0,0,0.35)');
  g.fillStyle = sh;
  g.fillRect(0, 0, W, H);
  return c;
}

// 蜡烛：奶白蜡 + 金色雪花
function waxTex() {
  const W = 1024;
  const H = 320;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  const rnd = mulberry32(41);
  g.fillStyle = '#f3e0ba';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 10; i++) {
    const x = ((i + 0.5) / 10) * W + (rnd() - 0.5) * 24;
    const y = H * (0.32 + rnd() * 0.42);
    const r = 26 + rnd() * 14;
    for (const ox of [0, -W, W]) drawSnowflake(g, x + ox, y, r, 'rgba(190,142,66,0.8)', 3);
  }
  for (let i = 0; i < 60; i++) {
    g.fillStyle = 'rgba(190,142,66,0.7)';
    g.beginPath();
    g.arc(rnd() * W, rnd() * H, 1.5 + rnd() * 3, 0, TAU);
    g.fill();
  }
  return c;
}

// 烛面：中间被烛芯烘得发亮
function poolTex() {
  const S = 64;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  rg.addColorStop(0, '#fff6dc');
  rg.addColorStop(0.45, '#ffdfa6');
  rg.addColorStop(1, '#efc88a');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  return c;
}

// 木片截面：年轮 + 树皮边
function sliceTopTex() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  const rnd = mulberry32(9);
  g.fillStyle = '#c4975f';
  g.fillRect(0, 0, S, S);
  for (let r = 4; r < 124; r += 3 + rnd() * 4) {
    g.strokeStyle = `rgba(110,66,30,${0.18 + rnd() * 0.3})`;
    g.lineWidth = 0.8 + rnd() * 1.6;
    g.beginPath();
    g.ellipse(S / 2 + (rnd() - 0.5) * 3, S / 2 + (rnd() - 0.5) * 3, r, r * (0.97 + rnd() * 0.05), rnd() * 0.5, 0, TAU);
    g.stroke();
  }
  g.strokeStyle = '#472a15';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(S / 2, S / 2, S / 2 - 4, 0, TAU);
  g.stroke();
  g.strokeStyle = 'rgba(70,40,18,0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(S / 2, S / 2);
  g.lineTo(S / 2 + 72, S / 2 + 62);
  g.stroke();
  return c;
}

// 水晶球底座：深色漆面 + 一圈金色小杉树
function globeBaseTex() {
  const W = 1024;
  const H = 128;
  const c = makeCanvas(W, H);
  const g = c.getContext('2d');
  g.fillStyle = '#20140e';
  g.fillRect(0, 0, W, H);
  const n = 18;
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * W;
    const hgt = 46 + (i % 3) * 10;
    const y0 = H - 22;
    g.fillStyle = i % 2 ? '#d8aa4e' : '#c8963c';
    for (let k = 0; k < 3; k++) {
      const w = 20 - k * 5;
      const y = y0 - k * (hgt / 3.2);
      g.beginPath();
      g.moveTo(x - w, y);
      g.lineTo(x + w, y);
      g.lineTo(x, y - hgt / 2.6);
      g.closePath();
      g.fill();
    }
    g.fillRect(x - 2.5, y0, 5, 9);
  }
  g.fillStyle = '#d8aa4e';
  g.fillRect(0, 6, W, 3);
  g.fillRect(0, H - 9, W, 3);
  return c;
}

// 姜饼屋正面：门、亮着灯的窗、檐口糖霜（另给一张只画亮窗的发光贴图）
function gingerTex() {
  const S = 256;
  const c = makeCanvas(S, S);
  const e = makeCanvas(S, S);
  const g = c.getContext('2d');
  const ge = e.getContext('2d');
  const rnd = mulberry32(31);
  g.fillStyle = '#8b4c22';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 500; i++) {
    g.fillStyle = `rgba(${rnd() < 0.5 ? '60,28,10' : '190,120,60'},${0.08 + rnd() * 0.12})`;
    g.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 3, 2 + rnd() * 3);
  }
  ge.fillStyle = '#000';
  ge.fillRect(0, 0, S, S);
  const win = (x, y, w, h) => {
    g.fillStyle = '#ffd27a';
    g.fillRect(x, y, w, h);
    ge.fillStyle = '#ffc45a';
    ge.fillRect(x, y, w, h);
    g.strokeStyle = '#fff6e6';
    g.lineWidth = 4;
    g.strokeRect(x, y, w, h);
    g.beginPath();
    g.moveTo(x + w / 2, y);
    g.lineTo(x + w / 2, y + h);
    g.moveTo(x, y + h / 2);
    g.lineTo(x + w, y + h / 2);
    g.stroke();
  };
  win(52, 150, 44, 50);
  win(160, 150, 44, 50);
  win(108, 78, 40, 36);
  g.fillStyle = '#5a2c12';
  g.beginPath();
  g.roundRect(108, 178, 42, 78, [18, 18, 0, 0]);
  g.fill();
  g.strokeStyle = '#fff6e6';
  g.lineWidth = 4;
  g.stroke();
  g.strokeStyle = '#fff6e6';
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(8, 116);
  g.lineTo(128, 10);
  g.lineTo(248, 116);
  g.stroke();
  return { map: c, glow: e };
}

// 星星饼干正面：糖霜勾边 + 雪花
function cookieTex() {
  const S = 256;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#a5672f';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#fff4e2';
  g.lineWidth = 7;
  g.lineJoin = 'round';
  starPath(g, S / 2, S / 2 + 4, 94, -Math.PI / 2, 0.5);
  g.stroke();
  drawSnowflake(g, S / 2, S / 2 + 8, 44, '#fff4e2', 5);
  return c;
}

// 木片挂饰上的刻纹
function carveTex(kind) {
  const S = 128;
  const c = makeCanvas(S, S);
  const g = c.getContext('2d');
  g.fillStyle = '#dcae78';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(120,72,30,0.75)';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  if (kind === 'tree') {
    for (let k = 0; k < 3; k++) {
      const y = 34 + k * 26;
      g.beginPath();
      g.moveTo(40 - k * 2, y);
      g.lineTo(64, y + 14);
      g.lineTo(88 + k * 2, y);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(64, 22);
    g.lineTo(64, 112);
    g.stroke();
  } else {
    g.strokeRect(40, 58, 48, 44);
    g.beginPath();
    g.moveTo(28, 54);
    g.lineTo(64, 24);
    g.lineTo(100, 54);
    g.stroke();
    g.strokeRect(56, 76, 16, 26);
  }
  return c;
}

// 窗外：夜晚的雪村（画在离相机最远的一层，略微虚化）
function windowTex() {
  const W = 1024;
  const H = 1200;
  const src = makeCanvas(W, H);
  const g = src.getContext('2d');
  const rnd = mulberry32(77);
  const sky = g.createLinearGradient(0, 0, 0, 1000);
  sky.addColorStop(0, '#081028');
  sky.addColorStop(0.6, '#17305e');
  sky.addColorStop(1, '#4d74ad');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const moon = g.createRadialGradient(231, 874, 0, 231, 874, 130);
  moon.addColorStop(0, 'rgba(255,252,240,1)');
  moon.addColorStop(0.1, 'rgba(235,240,255,0.85)');
  moon.addColorStop(0.3, 'rgba(170,198,255,0.35)');
  moon.addColorStop(1, 'rgba(120,160,255,0)');
  g.fillStyle = moon;
  g.fillRect(0, 700, 520, 360);
  g.fillStyle = '#27406e';
  g.beginPath();
  g.moveTo(0, 940);
  for (const [x, y] of [[120, 860], [260, 910], [420, 820], [560, 900], [700, 800], [860, 890], [1024, 830]]) g.lineTo(x, y);
  g.lineTo(1024, 1000);
  g.lineTo(0, 1000);
  g.closePath();
  g.fill();
  const snow = g.createLinearGradient(0, 930, 0, H);
  snow.addColorStop(0, '#9fb8e6');
  snow.addColorStop(1, '#e6eeff');
  g.fillStyle = snow;
  g.beginPath();
  g.moveTo(0, 975);
  g.bezierCurveTo(200, 930, 420, 1000, 640, 960);
  g.bezierCurveTo(800, 935, 920, 975, 1024, 950);
  g.lineTo(1024, H);
  g.lineTo(0, H);
  g.closePath();
  g.fill();
  const fir = (x, base, h, w) => {
    for (let k = 0; k < 4; k++) {
      const t = k / 4;
      const y = base - h * t;
      const ww = w * (1 - t * 0.72);
      const hh = h * 0.42;
      g.fillStyle = '#142c3c';
      g.beginPath();
      g.moveTo(x - ww / 2, y);
      g.lineTo(x + ww / 2, y);
      g.lineTo(x, y - hh);
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(214,228,255,0.75)';
      g.beginPath();
      g.moveTo(x - ww / 2, y);
      g.lineTo(x - ww * 0.1, y - hh * 0.45);
      g.lineTo(x, y - hh);
      g.closePath();
      g.fill();
    }
  };
  const house = (x, y, w, h, roof, lit) => {
    g.fillStyle = '#3a2c34';
    g.fillRect(x, y, w, h);
    g.fillStyle = '#e4ecff';
    g.beginPath();
    g.moveTo(x - w * 0.12, y);
    g.lineTo(x + w * 0.5, y - roof);
    g.lineTo(x + w * 1.12, y);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(120,150,210,0.5)';
    g.fillRect(x - w * 0.12, y, w * 1.24, 5);
    g.fillStyle = '#ffc25a';
    for (let i = 0; i < lit; i++) g.fillRect(x + (w * (i + 0.5)) / lit - w * 0.07, y + h * 0.3, w * 0.14, h * 0.32);
  };
  house(40, 1045, 110, 75, 52, 2);
  house(190, 1000, 260, 112, 96, 4);
  g.fillStyle = '#3a2c34';
  g.fillRect(380, 915, 22, 46);
  g.fillStyle = '#e4ecff';
  g.fillRect(376, 909, 30, 9);
  house(610, 965, 150, 130, 70, 3);
  g.fillStyle = '#3a2c34';
  g.fillRect(642, 800, 44, 190);
  g.fillStyle = '#cfdcf8';
  g.beginPath();
  g.moveTo(634, 802);
  g.lineTo(664, 500);
  g.lineTo(694, 802);
  g.closePath();
  g.fill();
  g.fillStyle = '#ffc25a';
  g.fillRect(655, 850, 18, 36);
  house(760, 1010, 150, 100, 64, 3);
  house(900, 1030, 110, 90, 50, 2);
  fir(70, 1150, 330, 170);
  fir(505, 1130, 150, 80);
  fir(780, 1140, 300, 150);
  fir(880, 1150, 250, 130);
  fir(985, 1160, 340, 170);
  for (let i = 0; i < 320; i++) {
    g.fillStyle = `rgba(255,255,255,${0.35 + rnd() * 0.6})`;
    g.beginPath();
    g.arc(rnd() * W, rnd() * H, 1.5 + rnd() * 3.5, 0, TAU);
    g.fill();
  }
  const out = makeCanvas(W, H);
  const o = out.getContext('2d');
  o.filter = 'blur(2.2px)';
  o.drawImage(src, 0, 0);
  return out;
}

// ---------- 摆件 ----------
function giftBox(w, d, h, base, seed, bowScale = 1) {
  const g = new THREE.Group();
  add(g, new THREE.BoxGeometry(w, h, d), std(0xffffff, 0.55, 0, { map: canvasTexture(giftPaper(base, seed)) }), 0, h / 2, 0);
  const rib = new THREE.MeshStandardMaterial({ color: 0xd9b56c, metalness: 0.75, roughness: 0.32 });
  const rw = Math.min(w, d) * 0.2;
  add(g, new THREE.BoxGeometry(rw, h + 0.012, d + 0.012), rib, 0, h / 2, 0);
  add(g, new THREE.BoxGeometry(w + 0.012, h + 0.012, rw), rib, 0, h / 2, 0);
  if (bowScale) {
    const bow = createBow(0xd9b56c);
    bow.rotation.x = -Math.PI / 2; // 平放在盒盖上，飘带朝镜头
    bow.position.y = h + 0.035;
    bow.scale.setScalar(bowScale);
    g.add(bow);
  }
  return g;
}

function giftStack() {
  const g = new THREE.Group();
  g.add(giftBox(0.48, 0.48, 0.5, '#ad1d26', 14, 0));
  const top = giftBox(0.46, 0.46, 0.5, '#1f4d3a', 15, 1.05);
  top.position.y = 0.5;
  g.add(top);
  return g;
}

// 圆柱蜡烛：自发光蜡体 + 烛芯 + 火焰（火焰的光晕由 createRoom 统一收集）
function candle(r, h) {
  const g = new THREE.Group();
  const wax = new THREE.MeshStandardMaterial({ map: canvasTexture(waxTex()), roughness: 0.5, emissive: 0xffa24a, emissiveIntensity: 0.28 });
  add(g, new THREE.CylinderGeometry(r, r, h, 40, 1, true), wax, 0, h / 2, 0);
  const top = add(g, new THREE.CircleGeometry(r, 40), new THREE.MeshBasicMaterial({ map: canvasTexture(poolTex()), toneMapped: false }), 0, h - 0.004, 0, false);
  top.rotation.x = -Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.011, 0.011, 0.09, 8), std(0x2a1a10, 0.9), 0, h + 0.03, 0, false);
  const pts = [[0, 0], [0.03, 0.025], [0.042, 0.07], [0.036, 0.13], [0.02, 0.2], [0, 0.27]].map(([x, y]) => new THREE.Vector2(x, y));
  const flameGeo = new THREE.LatheGeometry(pts, 16);
  add(g, flameGeo, new THREE.MeshBasicMaterial({ color: 0xffb64a, transparent: true, opacity: 0.9, toneMapped: false, depthWrite: false }), 0, h + 0.05, 0, false);
  add(g, flameGeo, new THREE.MeshBasicMaterial({ color: 0xfff6dc, toneMapped: false }), 0, h + 0.05, 0, false).scale.set(0.55, 0.7, 0.55);
  g.userData.glow = [{ p: new THREE.Vector3(0, h + 0.17, 0), s: 1.5, c: 0xffa040 }];
  return g;
}

function woodSlice(r, h) {
  const g = new THREE.Group();
  const bark = std(0xffffff, 0.9, 0, { map: canvasTexture(woodCanvas('#4f3018', '20,10,4', 5), { repeat: [5, 1] }) });
  const top = std(0xffffff, 0.7, 0, { map: canvasTexture(sliceTopTex()) });
  add(g, new THREE.CylinderGeometry(r, r, h, 48), [bark, top, top], 0, h / 2, 0);
  return g;
}

function gingerbreadHouse() {
  const g = new THREE.Group();
  const w = 0.62;
  const d = 0.62;
  const hw = 0.42;
  const ha = 0.77;
  const brown = std(0x8b4c22, 0.85);
  const icing = std(0xfff6e6, 0.6);
  const profile = new THREE.Shape();
  profile.moveTo(-w / 2, 0);
  profile.lineTo(w / 2, 0);
  profile.lineTo(w / 2, hw);
  profile.lineTo(0, ha);
  profile.lineTo(-w / 2, hw);
  profile.closePath();
  const body = new THREE.ExtrudeGeometry(profile, { depth: d, bevelEnabled: false });
  body.translate(0, 0, -d / 2);
  add(g, body, brown);
  // 正面：门和亮窗
  const tex = gingerTex();
  const front = new THREE.ShapeGeometry(profile);
  const pos = front.attributes.position;
  const uv = front.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / ha);
  add(g, front, new THREE.MeshStandardMaterial({ map: canvasTexture(tex.map), roughness: 0.85, emissive: 0xffffff, emissiveMap: canvasTexture(tex.glow), emissiveIntensity: 1.1 }), 0, 0, d / 2 + 0.004, false);
  // 屋顶：两块斜板 + 积雪 + 檐口糖霜
  const slope = Math.hypot(w / 2, ha - hw);
  const ang = Math.atan2(ha - hw, w / 2);
  const snow = std(0xf6f4ef, 0.9);
  for (const s of [-1, 1]) {
    const nx = s * Math.sin(ang);
    const ny = Math.cos(ang);
    const cx = (s * w) / 4;
    const cy = (hw + ha) / 2;
    const slab = add(g, new THREE.BoxGeometry(slope + 0.1, 0.05, d + 0.14), brown, cx + nx * 0.025, cy + ny * 0.025, 0);
    slab.rotation.z = s > 0 ? Math.PI - ang : ang;
    const cap = add(g, new THREE.BoxGeometry(slope + 0.06, 0.035, d + 0.12), snow, cx + nx * 0.066, cy + ny * 0.066, 0);
    cap.rotation.z = slab.rotation.z;
    for (let i = 0; i < 9; i++) {
      const t = i / 8 - 0.5;
      add(g, new THREE.SphereGeometry(0.02, 8, 6), icing, cx + nx * 0.05 + Math.cos(ang) * t * slope * s * -1, cy + ny * 0.05 + Math.sin(ang) * t * slope, d / 2 + 0.075, false);
    }
  }
  const ridge = add(g, new THREE.CylinderGeometry(0.026, 0.026, d + 0.16, 10), icing, 0, ha + 0.07, 0);
  ridge.rotation.x = Math.PI / 2;
  // 烟囱
  add(g, new THREE.BoxGeometry(0.09, 0.2, 0.09), brown, -0.17, 0.66, -0.14);
  add(g, new THREE.BoxGeometry(0.11, 0.035, 0.11), snow, -0.17, 0.775, -0.14);
  // 屋角的红果
  add(g, new THREE.SphereGeometry(0.04, 14, 10), gloss(0xb3121a, 0.25), w / 2 + 0.04, 0.12, d / 2 - 0.02);
  return g;
}

function snowman() {
  const g = new THREE.Group();
  const snow = std(0xf3f1ec, 0.85);
  const coal = std(0x16161a, 0.5);
  add(g, new THREE.SphereGeometry(0.47, 36, 24), snow, 0, 0.47, 0);
  add(g, new THREE.SphereGeometry(0.26, 32, 20), snow, 0, 1.22, 0);
  const onHead = (x, y, r, mat) => add(g, new THREE.SphereGeometry(r, 10, 8), mat, x, y, Math.sqrt(Math.max(0.001, 0.26 ** 2 - x * x - (y - 1.22) ** 2)) + 0.004);
  for (const x of [-0.09, 0.09]) onHead(x, 1.3, 0.028, coal);
  for (let i = 0; i < 5; i++) {
    const a = rad(-50 + i * 25);
    onHead(Math.sin(a) * 0.125, 1.185 - Math.cos(a) * 0.045, 0.016, coal);
  }
  const nose = add(g, new THREE.ConeGeometry(0.036, 0.2, 12), std(0xf08a24, 0.6), 0, 1.235, 0.35);
  nose.rotation.x = Math.PI / 2;
  for (const y of [0.8, 0.62]) add(g, new THREE.SphereGeometry(0.032, 10, 8), coal, 0, y, Math.sqrt(0.47 ** 2 - (y - 0.47) ** 2) + 0.004);
  // 围巾
  const red = std(0xb3202a, 0.9);
  const scarf = add(g, new THREE.TorusGeometry(0.2, 0.065, 12, 28), red, 0, 1.0, 0);
  scarf.rotation.x = Math.PI / 2;
  add(g, new THREE.BoxGeometry(0.1, 0.28, 0.04), red, 0.13, 0.84, 0.37).rotation.z = -0.15;
  add(g, new THREE.BoxGeometry(0.09, 0.17, 0.04), red, 0.215, 0.92, 0.33).rotation.z = -0.3;
  // 礼帽
  const hat = new THREE.Group();
  const felt = std(0x1b1b1f, 0.9);
  add(hat, new THREE.CylinderGeometry(0.3, 0.3, 0.03, 32), felt, 0, 0.015, 0);
  add(hat, new THREE.CylinderGeometry(0.19, 0.21, 0.27, 32), felt, 0, 0.165, 0);
  add(hat, new THREE.CylinderGeometry(0.214, 0.216, 0.075, 32, 1, true), red, 0, 0.075, 0);
  add(hat, new THREE.CylinderGeometry(0.217, 0.217, 0.022, 32, 1, true), std(0x1f6b3a, 0.8), 0, 0.075, 0);
  for (const [x, z] of [[0.1, 0.19], [0.14, 0.165]]) add(hat, new THREE.SphereGeometry(0.022, 8, 6), gloss(0xb3121a, 0.25), x, 0.08, z);
  hat.position.set(0, 1.44, 0);
  hat.rotation.set(-0.18, 0, 0.16);
  g.add(hat);
  // 树枝手臂
  const twig = std(0x4a2c16, 0.9);
  for (const s of [-1, 1]) {
    const arm = add(g, new THREE.CylinderGeometry(0.012, 0.02, 0.44, 6), twig, s * 0.56, 0.78, 0.06);
    arm.rotation.z = s * -1.05;
  }
  return g;
}

function snowGlobe() {
  const g = new THREE.Group();
  const Rb = 0.74;
  const hb = 0.62;
  const Rd = 0.63;
  const gold = goldMaterial();
  const base = new THREE.MeshPhysicalMaterial({ map: canvasTexture(globeBaseTex()), roughness: 0.35, clearcoat: 0.7, clearcoatRoughness: 0.2 });
  add(g, new THREE.CylinderGeometry(Rb, Rb + 0.04, hb, 56, 1, true), base, 0, hb / 2, 0);
  add(g, new THREE.CylinderGeometry(Rb + 0.01, Rb + 0.05, 0.05, 56), gold, 0, 0.025, 0);
  add(g, new THREE.CylinderGeometry(Rb + 0.03, Rb + 0.03, 0.045, 56), gold, 0, hb - 0.02, 0);
  const y0 = hb + 0.08;
  add(g, new THREE.CylinderGeometry(Rb - 0.03, Rb - 0.03, 0.1, 48), std(0xf6f4ef, 0.9), 0, hb + 0.03, 0);
  // 罩子里的小屋
  const house = new THREE.Group();
  const wall = std(0x7a4a26, 0.8);
  const snowM = std(0xf4f2ee, 0.9);
  add(house, new THREE.BoxGeometry(0.3, 0.2, 0.26), wall, 0, 0.1, 0);
  const tri = new THREE.Shape();
  tri.moveTo(-0.19, 0);
  tri.lineTo(0.19, 0);
  tri.lineTo(0, 0.17);
  tri.closePath();
  const roof = new THREE.ExtrudeGeometry(tri, { depth: 0.32, bevelEnabled: false });
  roof.translate(0, 0, -0.16);
  add(house, roof, snowM, 0, 0.2, 0);
  const gable = new THREE.Shape();
  gable.moveTo(-0.13, 0);
  gable.lineTo(0.13, 0);
  gable.lineTo(0, 0.115);
  gable.closePath();
  add(house, new THREE.ShapeGeometry(gable), wall, 0, 0.2, 0.161);
  const lit = new THREE.MeshBasicMaterial({ color: 0xffc860, toneMapped: false });
  for (const x of [-0.08, 0.08]) add(house, new THREE.PlaneGeometry(0.06, 0.07), lit, x, 0.1, 0.131, false);
  add(house, new THREE.PlaneGeometry(0.045, 0.045), lit, 0, 0.245, 0.163, false);
  house.position.set(-0.08, y0, 0.02);
  house.rotation.y = 0.35;
  g.add(house);
  // 罩子里的小树
  const pine = std(0x1f4d3a, 0.8);
  for (const [x, z, s] of [[0.3, -0.12, 1.0], [-0.36, -0.18, 0.8], [0.22, 0.25, 0.62], [-0.3, 0.22, 0.5]]) {
    for (let k = 0; k < 3; k++) {
      add(g, new THREE.ConeGeometry((0.13 - k * 0.035) * s, 0.16 * s, 10), k === 2 ? snowM : pine, x, y0 + (0.07 + k * 0.1) * s, z);
    }
  }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(Rd, 56, 36), glassMaterial({ opacity: 0.045, fresnel: 0.55, haze: 0.3, spec: 0.6, cap: 1 }));
  dome.position.y = 0.97;
  dome.renderOrder = 10;
  g.add(dome);
  g.userData.glow = [{ p: new THREE.Vector3(0, hb + 0.3, 0), s: 0.9, c: 0xffb060 }];
  return g;
}

// 彩球：红 / 金两种花色，顶部带金帽
function bauble(r, kind, seed = 1) {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    map: canvasTexture(baubleTex(kind, seed)),
    metalness: kind === 'red' ? 0.3 : 0.85,
    roughness: 0.2,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  add(g, new THREE.SphereGeometry(r, 48, 32), mat, 0, r, 0).rotation.y = seed * 1.7;
  const gold = goldMaterial();
  add(g, new THREE.CylinderGeometry(r * 0.2, r * 0.24, r * 0.2, 20), gold, 0, r * 2.05, 0);
  add(g, new THREE.TorusGeometry(r * 0.09, r * 0.025, 8, 16), gold, 0, r * 2.2, 0);
  return g;
}

// 松果：一圈圈鳞片叠起来（一次绘制），朝上的鳞片带雪
function pinecone(w, h, seed, snowy = 0.3) {
  const rnd = mulberry32(seed);
  const rings = 9;
  const per = 11;
  const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }), rings * per);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let n = 0;
  for (let i = 0; i < rings; i++) {
    const t = (i + 0.5) / rings;
    const R = (w / 2) * Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.14 + t * 0.83)), 0.75);
    for (let j = 0; j < per; j++) {
      const a = ((j + (i % 2) * 0.5) / per) * TAU;
      dir.set(Math.cos(a), 0.55, Math.sin(a)).normalize();
      p.set(Math.cos(a) * R * 0.8, t * h, Math.sin(a) * R * 0.8);
      q.setFromUnitVectors(up, dir);
      const sc = (w / 2) * (0.36 + rnd() * 0.1);
      s.set(sc, sc * 0.42, sc * 0.9);
      mesh.setMatrixAt(n, m.compose(p, q, s));
      if (rnd() < snowy * (0.35 + t)) col.setRGB(0.9, 0.89, 0.86);
      else col.setHSL(0.065 + rnd() * 0.02, 0.45, 0.17 + rnd() * 0.12);
      mesh.setColorAt(n, col);
      n++;
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const g = new THREE.Group();
  g.add(mesh);
  return g;
}

// 铃铛 + 红蝴蝶结
function bell() {
  const g = new THREE.Group();
  const pts = [[0, 0.36], [0.05, 0.355], [0.09, 0.32], [0.115, 0.25], [0.135, 0.16], [0.165, 0.08], [0.205, 0.025], [0.225, 0], [0.21, 0], [0.19, 0.03]].map(([x, y]) => new THREE.Vector2(x, y));
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9b25e, metalness: 1, roughness: 0.22, side: THREE.DoubleSide });
  add(g, new THREE.LatheGeometry(pts, 40), gold);
  add(g, new THREE.SphereGeometry(0.04, 16, 12), gold, 0, 0.03, 0);
  add(g, new THREE.TorusGeometry(0.035, 0.012, 8, 16), gold, 0, 0.385, 0);
  const bow = createBow(0xb3262b);
  bow.scale.setScalar(1.15);
  bow.position.set(0, 0.42, 0.03);
  g.add(bow);
  const tilt = new THREE.Group();
  tilt.add(g);
  tilt.rotation.set(-0.12, 0, 0.22);
  tilt.position.y = 0.03;
  const out = new THREE.Group();
  out.add(tilt);
  return out;
}

// 摇摇马：两条弧形摇木 + 木马（马头朝本地 -x）
function rockingHorse() {
  const g = new THREE.Group();
  const wood = std(0xdba66e, 0.55);
  const dark = std(0x703a1c, 0.5);
  const red = std(0xb3262b, 0.5);
  const green = std(0x1f4d3a, 0.55);
  const gold = goldMaterial();
  const R = 0.92;
  const a = 0.78;
  const arc = new THREE.Shape();
  arc.absarc(0, R, R, -Math.PI / 2 - a, -Math.PI / 2 + a, false);
  arc.absarc(0, R, R - 0.07, -Math.PI / 2 + a, -Math.PI / 2 - a, true);
  arc.closePath();
  const railGeo = new THREE.ExtrudeGeometry(arc, { depth: 0.075, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 28 });
  railGeo.translate(0, 0, -0.0375);
  for (const z of [-0.2, 0.2]) {
    add(g, railGeo, dark, 0, 0, z);
    for (const sx of [-1, 1]) add(g, new THREE.SphereGeometry(0.055, 14, 10), gold, sx * R * Math.sin(a), R * (1 - Math.cos(a)) + 0.03, z);
  }
  for (const x of [-0.4, 0.4]) add(g, new THREE.BoxGeometry(0.07, 0.05, 0.46), dark, x, 0.2, 0);
  add(g, new THREE.BoxGeometry(0.86, 0.03, 0.34), dark, 0, 0.225, 0);

  const h = new THREE.Group();
  h.position.y = 0.24;
  h.rotation.y = Math.PI;
  h.scale.setScalar(1.3);
  g.add(h);
  const part = (geo, mat, x, y, z, rz = 0, ry = 0) => {
    const m = add(h, geo, mat, x, y, z);
    m.rotation.set(0, ry, rz);
    return m;
  };
  part(new THREE.SphereGeometry(1, 28, 18), wood, 0, 0.55, 0).scale.set(0.3, 0.165, 0.135);
  part(new THREE.CylinderGeometry(0.07, 0.105, 0.4, 16), wood, 0.25, 0.76, 0, -0.5);
  part(new THREE.SphereGeometry(1, 20, 14), wood, 0.41, 0.95, 0, -0.55).scale.set(0.15, 0.085, 0.075);
  part(new THREE.SphereGeometry(1, 16, 12), wood, 0.52, 0.875, 0, -0.55).scale.set(0.075, 0.062, 0.06);
  for (const z of [-0.045, 0.045]) part(new THREE.ConeGeometry(0.028, 0.085, 8), wood, 0.335, 1.06, z, -0.2);
  const black = std(0x16161a, 0.4);
  for (const z of [-0.068, 0.068]) part(new THREE.SphereGeometry(0.017, 8, 6), black, 0.43, 0.975, z);
  const hair = std(0x7a4a22, 0.8);
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    part(new THREE.SphereGeometry(0.05, 10, 8), hair, 0.3 - 0.17 * t, 1.03 - 0.33 * t, 0).scale.set(1, 1, 0.7);
  }
  part(new THREE.SphereGeometry(0.045, 10, 8), hair, 0.37, 1.03, 0);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.27, 0.62, 0), new THREE.Vector3(-0.38, 0.6, 0), new THREE.Vector3(-0.45, 0.45, 0), new THREE.Vector3(-0.43, 0.28, 0),
  ]);
  part(new THREE.TubeGeometry(tailCurve, 16, 0.04, 8), hair, 0, 0, 0);
  part(new THREE.SphereGeometry(0.055, 10, 8), hair, -0.43, 0.27, 0);
  const leg = (x0, y0, x1, y1, z) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    part(new THREE.CylinderGeometry(0.055, 0.04, len, 12), wood, (x0 + x1) / 2, (y0 + y1) / 2, z, -Math.atan2(x1 - x0, y1 - y0));
    part(new THREE.CylinderGeometry(0.046, 0.05, 0.05, 12), dark, x1, y1 + 0.01, z);
  };
  leg(0.2, 0.47, 0.36, 0.04, 0.07);
  leg(0.17, 0.47, 0.27, 0.04, -0.07);
  leg(-0.2, 0.47, -0.14, 0.04, 0.07);
  leg(-0.17, 0.47, -0.3, 0.04, -0.07);
  const dome = new THREE.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI / 2);
  part(dome, green, -0.02, 0.64, 0).scale.set(0.185, 0.075, 0.15);
  part(dome, red, -0.02, 0.655, 0).scale.set(0.17, 0.1, 0.145);
  part(new THREE.TorusGeometry(0.168, 0.014, 8, 24), red, 0.05, 0.55, 0, 0, Math.PI / 2).scale.set(0.8, 1, 1);
  part(new THREE.TorusGeometry(0.105, 0.02, 8, 20), red, 0.2, 0.63, 0, 0, Math.PI / 2);
  part(new THREE.TorusGeometry(0.068, 0.011, 8, 16), red, 0.49, 0.895, 0, 0, Math.PI / 2);
  for (const z of [-0.085, 0.085]) part(new THREE.SphereGeometry(0.04, 12, 10), gold, 0.3, 0.56, z);
  return g;
}

// 六角红灯笼：底座、立柱、玻璃、尖顶、提环，里面一支蜡烛
function lantern() {
  const g = new THREE.Group();
  const red = new THREE.MeshPhysicalMaterial({ color: 0xa81c22, metalness: 0.35, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25 });
  const redFlat = new THREE.MeshPhysicalMaterial({ color: 0xa81c22, metalness: 0.35, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, flatShading: true });
  add(g, new THREE.CylinderGeometry(0.5, 0.53, 0.1, 6), redFlat, 0, 0.05, 0);
  add(g, new THREE.CylinderGeometry(0.47, 0.5, 0.05, 6), redFlat, 0, 0.125, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    add(g, new THREE.BoxGeometry(0.045, 1.15, 0.045), red, Math.sin(a) * 0.455, 0.71, Math.cos(a) * 0.455).rotation.y = a;
  }
  add(g, new THREE.CylinderGeometry(0.49, 0.49, 0.05, 6), redFlat, 0, 1.3, 0);
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.44, 0.44, 1.13, 6, 1, true),
    glassMaterial({ opacity: 0.03, fresnel: 0.35, spec: 0.25, cap: 0.6, side: THREE.DoubleSide }),
  );
  glass.position.y = 0.71;
  glass.renderOrder = 10;
  g.add(glass);
  const roofPts = [[0.6, 0], [0.5, 0.07], [0.33, 0.19], [0.2, 0.3], [0.16, 0.33]].map(([x, y]) => new THREE.Vector2(x, y));
  add(g, new THREE.LatheGeometry(roofPts, 6), redFlat, 0, 1.31, 0);
  add(g, new THREE.CylinderGeometry(0.2, 0.22, 0.13, 6), redFlat, 0, 1.7, 0);
  add(g, new THREE.SphereGeometry(0.2, 24, 12, 0, TAU, 0, Math.PI / 2), red, 0, 1.765, 0).scale.y = 0.55;
  add(g, new THREE.SphereGeometry(0.045, 12, 10), red, 0, 1.9, 0);
  add(g, new THREE.TorusGeometry(0.29, 0.016, 8, 36, Math.PI), red, 0, 1.89, 0);
  // 屋顶上透光的星星
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.022 : 0.05;
    const an = (i / 10) * TAU;
    if (i) star.lineTo(Math.cos(an) * r, Math.sin(an) * r);
    else star.moveTo(Math.cos(an) * r, Math.sin(an) * r);
  }
  star.closePath();
  const starGeo = new THREE.ShapeGeometry(star);
  const starMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, toneMapped: false });
  for (const a of [rad(30), rad(90), rad(150), rad(210), rad(270), rad(330)]) {
    const m = add(g, starGeo, starMat, Math.sin(a) * 0.42, 1.455, Math.cos(a) * 0.42, false);
    m.rotation.set(-0.927, a, 0, 'YXZ');
  }
  const c = candle(0.24, 0.5);
  c.position.y = 0.15;
  g.add(c);
  g.userData.glow = c.userData.glow.map((gl) => ({ ...gl, p: gl.p.clone().add(c.position) }));
  return g;
}

// 星星饼干：立着斜靠在松果上
function starCookie() {
  const g = new THREE.Group();
  const Ro = 0.33;
  const Ri = 0.155;
  const T = 0.07;
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? Ri : Ro;
    const a = Math.PI / 2 + (i / 10) * TAU;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: T, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2 });
  geo.translate(0, 0, -T / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / (2 * Ro) + 0.5, pos.getY(i) / (2 * Ro) + 0.5);
  const face = std(0xffffff, 0.75, 0, { map: canvasTexture(cookieTex()) });
  const side = std(0x9a5c2a, 0.8);
  const front = add(g, geo, [face, side], 0, 0.27, 0);
  front.rotation.x = -0.45;
  const back = add(g, geo, [face, side], 0.1, 0.27, -0.12);
  back.rotation.set(-0.5, 0, -0.3);
  return g;
}

// 玻璃杯蜡烛：木杯垫 + 玻璃杯 + 蜡体 + 火焰
function glassCandle() {
  const g = new THREE.Group();
  const wood = std(0xffffff, 0.7, 0, { map: canvasTexture(woodCanvas('#b98550', '110,66,28', 9)) });
  add(g, new THREE.CylinderGeometry(0.46, 0.46, 0.06, 40), wood, 0, 0.03, 0);
  const c = candle(0.31, 0.75);
  c.position.y = 0.07;
  g.add(c);
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.37, 0.335, 1.12, 48, 1, true),
    glassMaterial({ opacity: 0.04, fresnel: 0.45, haze: 0.25, spec: 0.5, cap: 0.9, side: THREE.DoubleSide }),
  );
  glass.position.y = 0.62;
  glass.renderOrder = 10;
  g.add(glass);
  g.userData.glow = c.userData.glow.map((gl) => ({ ...gl, p: gl.p.clone().add(c.position) }));
  return g;
}

// 木片树挂饰
function woodTree() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  const pts = [[0, 0.34], [0.1, 0.17], [0.05, 0.17], [0.16, 0], [0.09, 0], [0.22, -0.2], [0.04, -0.2], [0.04, -0.27], [-0.04, -0.27], [-0.04, -0.2], [-0.22, -0.2], [-0.09, 0], [-0.16, 0], [-0.05, 0.17], [-0.1, 0.17]];
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
  geo.translate(0, 0, -0.0175);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.44 + 0.5, (pos.getY(i) + 0.27) / 0.61);
  add(g, geo, [std(0xffffff, 0.7, 0, { map: canvasTexture(carveTex('tree')) }), std(0xc99860, 0.8)]);
  return g;
}

function woodHouse() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.17, 0);
  s.lineTo(0.17, 0);
  s.lineTo(0.17, 0.2);
  s.lineTo(0, 0.36);
  s.lineTo(-0.17, 0.2);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
  geo.translate(0, 0, -0.05);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 0.4 + 0.5, pos.getY(i) / 0.4);
  add(g, geo, [std(0xffffff, 0.7, 0, { map: canvasTexture(carveTex('house')) }), std(0xc99860, 0.8)]);
  return g;
}

// ---------- 圣诞树 ----------
function buildTree(glows) {
  const g = new THREE.Group();
  const cx = -1.91;
  const cz = -6.36;
  const R = (y) => Math.max(0.05, 2.49 - (y + 0.3) * 0.283); // 树冠半径：y = -0.3 处 2.49，树顶 8.5
  const rnd = mulberry32(2025);
  g.position.set(cx, 0, cz);
  add(g, new THREE.CylinderGeometry(0.22, 0.34, 2.6, 10), std(0x3a2414, 0.9), 0, -6.2, 0, false);

  const tiers = [];
  for (let y = -5.5; y < 8.2; y += 0.34) tiers.push(y);
  const per = tiers.map((y) => Math.round(7 + R(y) * 6.5));
  const total = per.reduce((s, n) => s + n + Math.round(n * 0.85), 0);
  const cone = new THREE.ConeGeometry(0.17, 1, 5); // 枝叶要细：太粗就成了纸扇
  cone.translate(0, 0.5, 0);
  cone.rotateZ(-Math.PI / 2); // 枝梢朝 +x
  cone.scale(1, 0.5, 1); // 压扁成一片
  const leaves = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }), total);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qy = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const col = new THREE.Color();
  const Y = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  const inner = std(0x0f2a1b, 0.9, 0, { flatShading: true });
  let n = 0;
  const branch = (a, y, r0, pitch, L, snowy) => {
    qy.setFromAxisAngle(Y, -a);
    q.setFromAxisAngle(Z, pitch).premultiply(qy);
    p.set(Math.cos(a) * r0, y, Math.sin(a) * r0);
    s.set(L, L, L);
    leaves.setMatrixAt(n, m.compose(p, q, s));
    if (snowy) col.setRGB(0.24, 0.26, 0.3);
    else col.setHSL(0.375 + rnd() * 0.03, 0.45 + rnd() * 0.1, 0.045 + rnd() * 0.03);
    leaves.setColorAt(n, col);
    n++;
  };
  tiers.forEach((y, k) => {
    const r = R(y);
    const cnt = per[k];
    for (let i = 0; i < cnt; i++) {
      const a = ((i + rnd() * 0.4) / cnt) * TAU;
      branch(a, y + 0.05, r * 0.22, -rad(24 + rnd() * 10), r * 0.9 * (0.9 + rnd() * 0.2), Math.cos(a) > 0.5 && rnd() < 0.06);
    }
    const cnt2 = Math.round(cnt * 0.85);
    for (let i = 0; i < cnt2; i++) {
      const a = ((i + 0.5 + rnd() * 0.4) / cnt2) * TAU;
      branch(a, y + 0.32, r * 0.15, -rad(12 + rnd() * 8), r * 0.66 * (0.9 + rnd() * 0.2), Math.cos(a) > 0.6 && rnd() < 0.03);
    }
    add(g, new THREE.CylinderGeometry(0.02, r * 0.6, 1.25, 9, 1, true), inner, 0, y + 0.6, 0, false);
  });
  leaves.instanceMatrix.needsUpdate = true;
  leaves.instanceColor.needsUpdate = true;
  g.add(leaves);

  // 灯串
  const bulbs = [];
  const lightAt = (y, a, k) => {
    const c = rnd();
    const hex = c < 0.74 ? 0xffd27a : c < 0.84 ? 0xff8a4a : c < 0.92 ? 0x86ff9c : 0xcfe6ff;
    bulbs.push({ x: Math.cos(a) * R(y) * k, y, z: Math.sin(a) * R(y) * k, hex });
  };
  for (let i = 0; i < 150; i++) lightAt(-5.0 + 13 * Math.pow(rnd(), 0.85), rnd() * TAU, 0.82 + rnd() * 0.22);
  for (let i = 0; i < 46; i++) lightAt(-1.7 + rnd() * 3.0, rad(15 + rnd() * 150), 0.86 + rnd() * 0.2);
  const bulbMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.042, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false }), bulbs.length);
  bulbs.forEach((b, i) => {
    bulbMesh.setMatrixAt(i, m.makeTranslation(b.x, b.y, b.z));
    bulbMesh.setColorAt(i, col.set(b.hex));
    glows.push({ p: new THREE.Vector3(cx + b.x, b.y, cz + b.z), s: 0.55, c: b.hex });
  });
  bulbMesh.instanceMatrix.needsUpdate = true;
  bulbMesh.instanceColor.needsUpdate = true;
  g.add(bulbMesh);

  // 挂在树上的装饰：中心位置按参考图里的像素换算（像素射线与树冠圆锥的交点），再沿径向推出一点，露在枝叶外面；
  // lift 是挂件中心离自身原点的距离（彩球原点在球底，木片原点在底边附近）
  const hang = (obj, x, y, z, lift = 0, extra = 0.12) => {
    const dx = x - cx;
    const dz = z - cz;
    const k = 1 + extra / Math.hypot(dx, dz);
    obj.position.set(dx * k, y - lift, dz * k);
    g.add(obj);
    return obj;
  };
  const bow = createBow(0xb3262b);
  bow.scale.setScalar(1.6);
  hang(bow, -1.9, 1.39, -4.35, 0, 0.2);
  const wt = woodTree();
  wt.scale.setScalar(1.25);
  hang(wt, -1.87, 0.59, -4.12, 0.035 * 1.25);
  const wh = woodHouse();
  wh.scale.set(1.08, 1.55, 1.3);
  hang(wh, -0.59, 0.16, -4.4, 0.18 * 1.55);
  hang(bauble(0.225, 'gold', 31), -3.14, 0.86, -4.58, 0.225);
  hang(bauble(0.16, 'gold', 36), -2.5, 1.41, -4.44, 0.16);
  hang(bauble(0.205, 'red', 33), -1.15, 1.2, -4.44, 0.205);
  hang(bauble(0.18, 'gold', 32), -1.1, 0.42, -4.22, 0.18);
  hang(bauble(0.185, 'red', 34), 0.15, 0.68, -5.55, 0.185);
  hang(bauble(0.15, 'red', 35), -0.1, -0.18, -4.7, 0.15);
  hang(bauble(0.155, 'gold', 37), 0.48, -0.6, -5.39, 0.155);
  for (let i = 0; i < 14; i++) {
    const y = -4.6 + rnd() * 12;
    const a = rnd() * TAU;
    const r = R(y);
    const b = bauble(0.16 + rnd() * 0.08, rnd() < 0.5 ? 'red' : 'gold', 40 + i);
    b.position.set(Math.cos(a) * r * 0.95, y - 0.2, Math.sin(a) * r * 0.95);
    g.add(b);
  }
  return g;
}

// ---------- 房间 ----------
function buildShell(group) {
  const floorY = -7.5;
  const wallZ = -9.77;
  const wallTex = canvasTexture(woodCanvas('#4d3120', '26,15,8', 17), { repeat: [7, 5], aniso: 4 });
  wallTex.rotation = Math.PI / 2;
  const wallMat = std(0xffffff, 0.92, 0, { map: wallTex });
  add(group, new THREE.PlaneGeometry(46, 34), wallMat, 1, floorY + 17, wallZ, false);
  add(group, new THREE.PlaneGeometry(42, 34), wallMat, -22, floorY + 17, wallZ + 21, false).rotation.y = Math.PI / 2;
  add(group, new THREE.PlaneGeometry(42, 34), wallMat, 24, floorY + 17, wallZ + 21, false).rotation.y = -Math.PI / 2;
  const floor = add(group, new THREE.PlaneGeometry(46, 42), std(0xffffff, 0.85, 0, { map: canvasTexture(woodCanvas('#3a2616', '18,10,5', 23), { repeat: [9, 8], aniso: 4 }) }), 1, floorY, wallZ + 21, false);
  floor.rotation.x = -Math.PI / 2;

  // 窗：左框 0.47~0.98，中梃 3.54~3.82，右框 6.44~6.75，窗台 -3.09~-2.80，玻璃到 3.6
  const X0 = 0.47;
  const X1 = 6.75;
  const Y0 = -2.8;
  const Y1 = 3.6;
  const frame = std(0x3b2415, 0.6);
  add(group, new THREE.PlaneGeometry(X1 - X0 - 0.5, Y1 - Y0), new THREE.MeshBasicMaterial({ map: canvasTexture(windowTex()), toneMapped: false }), (X0 + X1) / 2, (Y0 + Y1) / 2, wallZ + 0.02, false);
  const bar = (x0, x1, y0, y1, depth, mat, z = wallZ + depth / 2) => add(group, new THREE.BoxGeometry(x1 - x0, y1 - y0, depth), mat, (x0 + x1) / 2, (y0 + y1) / 2, z, false);
  bar(X0, 0.98, Y0 - 0.3, Y1 + 0.35, 0.24, frame);
  bar(3.54, 3.82, Y0, Y1, 0.2, frame);
  bar(6.44, X1, Y0 - 0.3, Y1 + 0.35, 0.24, frame);
  bar(X0, X1, Y1, Y1 + 0.35, 0.24, frame);
  bar(X0 - 0.3, X1 + 0.3, Y0 - 0.29, Y0, 0.5, std(0x6a4a30, 0.55), wallZ + 0.25);

  // 桌腿
  const legMat = std(0x3a2414, 0.7);
  for (const x of [-11.2, 13.7]) {
    for (const z of [-2.6, 6.3]) add(group, new THREE.BoxGeometry(0.55, 7.5, 0.55), legMat, x, floorY / 2, z, false);
  }
}

// ---------- 组装 ----------
export function createRoom() {
  const group = new THREE.Group();
  const glows = []; // 光晕点：{ p: 世界坐标, s: 世界直径, c: 颜色 }
  const needles = []; // 所有松针
  const stems = [];
  const place = (obj, x, z, yaw = 0, y = 0) => {
    obj.position.set(x, y, z);
    obj.rotation.y = yaw;
    group.add(obj);
    obj.updateMatrixWorld(true);
    for (const gl of obj.userData.glow || []) glows.push({ ...gl, p: obj.localToWorld(gl.p.clone()) });
    return obj;
  };
  const berry = (x, z, r = 0.058, y = r) => add(group, new THREE.SphereGeometry(r, 14, 10), gloss(0xb3121a, 0.22), x, y, z);
  // 把摆件歪着放（绕自己的落点转）
  const tilted = (obj, rx = 0, rz = 0) => {
    const g = new THREE.Group();
    obj.rotation.set(rx, 0, rz);
    g.add(obj);
    return g;
  };
  const sprig = (x0, z0, x1, z1, lift = 0, n = 70, len = 0.17) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const L = Math.hypot(dx, dz);
    const ux = dx / L;
    const uz = dz / L;
    const rnd = mulberry32(Math.round((x0 * 31 + z0 * 17 + x1 * 7) * 100) >>> 0);
    stems.push({ x0, z0, x1, z1, lift, L });
    for (let i = 0; i < n; i++) {
      const t = 0.03 + 0.97 * (i / n) + (rnd() - 0.5) * 0.02;
      const ang = rad(36 + rnd() * 32) * (i % 2 ? 1 : -1);
      const c = rnd();
      needles.push({
        x: x0 + dx * t, y: 0.02 + lift * t, z: z0 + dz * t,
        dx: ux * Math.cos(ang) - uz * Math.sin(ang), dy: 0.1 + rnd() * 0.28, dz: ux * Math.sin(ang) + uz * Math.cos(ang),
        l: len * (0.7 + rnd() * 0.6) * (1 - t * 0.35), c,
      });
    }
  };

  // ---- 左侧（由远到近）----
  place(giftBox(0.89, 0.8, 0.65, '#ad1d26', 5, 1.25), -2.82, -3.27, rad(-33.5)).add(contactShadow(0.75, 0.32));
  place(giftBox(0.6, 0.33, 0.45, '#ad1d26', 8, 0.8), -3.24, -2.94, rad(-34.8)).add(contactShadow(0.5, 0.3));
  place(woodSlice(0.56, 0.14), -1.93, -2.03).add(contactShadow(0.74, 0.34));
  place(candle(0.34, 0.67), -2.04, -2.17, 0, 0.14);
  sprig(-1.78, -3.25, -1.02, -2.6, 0.1);
  for (const [x, z] of [[-1.77, -3.21], [-1.68, -2.84], [-1.57, -2.72], [-1.47, -2.63], [-1.61, -3.33]]) berry(x, z, 0.055, 0.07);
  place(gingerbreadHouse(), -2.47, -1.29, rad(32.4)).add(contactShadow(0.62, 0.34));
  sprig(-1.98, -1.02, -1.7, -0.7, 0.04, 34, 0.13);
  place(snowman(), -2.61, 0.53, rad(53)).add(contactShadow(0.66, 0.32));
  place(snowGlobe(), -2.28, 2.37).add(contactShadow(1.05, 0.36));
  sprig(-2.62, 3.0, -1.95, 3.22, 0, 50, 0.15);
  berry(-2.45, 3.22, 0.055, 0.07);
  berry(-2.3, 3.32, 0.055, 0.07);
  place(giftBox(0.8, 0.8, 0.5, '#ad1d26', 12, 1.1), -2.15, 4.45, rad(-15)).add(contactShadow(0.72, 0.32));
  place(tilted(bauble(0.41, 'red', 3), 0, 0.35), -1.51, 4.08, 0.6).add(contactShadow(0.58, 0.34));
  place(pinecone(0.4, 0.52, 21, 0.35), -0.99, 3.87).add(contactShadow(0.34, 0.34));
  place(tilted(pinecone(0.47, 0.5, 22, 0.3), 0.45, 0), -1.11, 4.71, 0.4).add(contactShadow(0.38, 0.34));
  for (const [x, z] of [[-1.0, 4.03], [-0.73, 3.83], [-1.64, 4.39], [-0.95, 4.25], [-0.8, 4.05]]) berry(x, z);
  sprig(-0.89, 4.29, -0.01, 4.71, 0, 80, 0.18);
  place(bauble(0.164, 'gold', 4), -1.49, 5.01).add(contactShadow(0.25, 0.3));

  // ---- 右侧（由远到近）----
  place(lantern(), 5.69, -2.85).add(contactShadow(0.8, 0.34));
  sprig(3.78, -3.1, 4.2, -3.5, 0.3, 60, 0.16);
  place(pinecone(0.53, 0.55, 23, 0.45), 4.17, -3.09).add(contactShadow(0.42, 0.34));
  place(rockingHorse(), 4.73, -1.9, rad(-19)).add(contactShadow(0.85, 0.34));
  place(bauble(0.227, 'red', 6), 5.64, -1.64).add(contactShadow(0.34, 0.32));
  place(bauble(0.425, 'gold', 7), 5.1, -0.6).add(contactShadow(0.6, 0.34));
  place(bauble(0.206, 'red', 9), 5.33, -0.22).add(contactShadow(0.31, 0.32));
  place(bauble(0.316, 'gold', 10), 5.51, 0.43).add(contactShadow(0.46, 0.32));
  place(bell(), 4.99, 0.51, rad(10)).add(contactShadow(0.34, 0.34));
  sprig(4.55, 0.38, 5.3, 0.05, 0, 60, 0.15);
  place(giftStack(), 4.78, 2.38, rad(-54)).add(contactShadow(0.5, 0.34));
  sprig(3.68, 2.98, 4.16, 2.74, 0, 46, 0.15);
  place(pinecone(0.57, 0.55, 24, 0.4), 4.29, 3.1).add(contactShadow(0.45, 0.34));
  place(starCookie(), 4.1, 4.07, rad(8)).add(contactShadow(0.42, 0.34));
  place(glassCandle(), 4.6, 4.69).add(contactShadow(0.66, 0.34));
  berry(3.66, 4.07, 0.078);
  for (const [x, z] of [[3.89, 4.55], [3.72, 4.32], [3.95, 4.42], [3.75, 4.62], [3.92, 4.78]]) berry(x, z, 0.06);
  sprig(3.0, 4.32, 3.98, 4.88, 0, 90, 0.19);

  // ---- 松针和枝条：各一次绘制 ----
  const needleGeo = new THREE.ConeGeometry(0.011, 1, 4);
  needleGeo.translate(0, 0.5, 0);
  const needleMesh = new THREE.InstancedMesh(needleGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), needles.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  needles.forEach((nd, i) => {
    dir.set(nd.dx, nd.dy, nd.dz).normalize();
    q.setFromUnitVectors(up, dir);
    p.set(nd.x, nd.y, nd.z);
    s.set(1, nd.l, 1);
    needleMesh.setMatrixAt(i, m.compose(p, q, s));
    needleMesh.setColorAt(i, col.setHSL(0.36 + nd.c * 0.04, 0.45, 0.15 + nd.c * 0.1));
  });
  needleMesh.instanceMatrix.needsUpdate = true;
  needleMesh.instanceColor.needsUpdate = true;
  needleMesh.castShadow = true;
  group.add(needleMesh);
  const stemMat = std(0x4a3018, 0.9);
  for (const st of stems) {
    const stem = add(group, new THREE.CylinderGeometry(0.01, 0.016, st.L, 6), stemMat, (st.x0 + st.x1) / 2, 0.02 + st.lift / 2, (st.z0 + st.z1) / 2);
    stem.quaternion.setFromUnitVectors(up, dir.set(st.x1 - st.x0, st.lift, st.z1 - st.z0).normalize());
  }

  // ---- 背景 ----
  buildShell(group);
  group.add(buildTree(glows));

  // ---- 光晕：灯串和烛火各一组 ----
  const dot = canvasTexture(softDotCanvas('255,255,255'));
  const glowMats = [];
  for (const [list, world] of [[glows.filter((gl) => gl.s < 1), 0.6], [glows.filter((gl) => gl.s >= 1), 1.7]]) {
    const pos = [];
    const colr = [];
    const c = new THREE.Color();
    for (const gl of list) {
      pos.push(gl.p.x, gl.p.y, gl.p.z);
      c.set(gl.c);
      colr.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    const mat = new THREE.PointsMaterial({ map: dot, size: world * 0.29, sizeAttenuation: true, vertexColors: true, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 20;
    group.add(pts);
    glowMats.push({ mat, world });
  }

  // ---- 暖光：树、灯笼、蜡烛（不投影）----
  const warm = (x, y, z, intensity, distance) => {
    const l = new THREE.PointLight(0xffa850, intensity, distance, 2);
    l.position.set(x, y, z);
    group.add(l);
  };
  warm(-1.9, 1.6, -2.2, 2, 10);
  warm(5.69, 0.75, -2.85, 3, 5);
  warm(-2.04, 1.2, -2.17, 1.6, 3.5);

  // 房间是静止的：算好矩阵后不再逐帧更新
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
  });

  return {
    group,
    // 光晕用点精灵绘制，屏幕大小随视角变化：按当前 fov 换算成世界直径
    setFov(fov) {
      const k = Math.tan(rad(fov) / 2);
      for (const g of glowMats) g.mat.size = g.world * k;
    },
  };
}
