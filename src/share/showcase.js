// 成品展示：3D 成品 + 雪花 + 贺卡，合成到一张 2D 画布上。
// 预览、导出 GIF、导出视频用的是同一套绘制逻辑，所见即所得。
import * as THREE from 'three';
import { TAU, mulberry32, makeCanvas, clamp } from '../core/util.js';
import { drawSnowflake, softDotCanvas } from '../gfx/textures.js';

export const LOOP_SEC = 4.8;
export const GIF_FPS = 12.5;
export const GIF_FRAMES = 60;

export const RATIOS = {
  '9:16': { name: '竖版 9:16', w: 720, h: 1280, gifW: 360, gifH: 640, cx: 0.5, cy: 0.375, rx: 0.4, ry: 0.25, card: [0.085, 0.67, 0.83, 0.25], headY: 0.105, headSize: 0.056 },
  '1:1': { name: '方版 1:1', w: 1080, h: 1080, gifW: 480, gifH: 480, cx: 0.5, cy: 0.375, rx: 0.33, ry: 0.26, card: [0.1, 0.69, 0.8, 0.25], headY: 0.105, headSize: 0.05 },
  '16:9': { name: '横版 16:9', w: 1280, h: 720, gifW: 640, gifH: 360, cx: 0.29, cy: 0.56, rx: 0.23, ry: 0.37, card: [0.56, 0.2, 0.38, 0.6], headY: 0.12, headSize: 0.034 },
};

export const CARD_STYLES = [
  { id: 'cream', name: '奶油烫金', paper: '#fbf6ea', line: '#c9a96e', ink: '#1f4d3a', accent: '#b3262b' },
  { id: 'pine', name: '松绿金字', paper: '#1f4d3a', line: '#c9a96e', ink: '#f7f1e5', accent: '#e3cfa0' },
  { id: 'red', name: '圣诞红', paper: '#a8202a', line: '#f7f1e5', ink: '#fff8ee', accent: '#e3cfa0' },
  { id: 'kraft', name: '牛皮纸', paper: '#d9be94', line: '#b3262b', ink: '#4a3320', accent: '#b3262b' },
  { id: 'lace', name: '纸艺蕾丝', paper: '#4a1418', line: '#f6ecd9', ink: '#4a2a22', accent: '#9c2b30' },
];

const FONT_TITLE = 'Georgia, "Times New Roman", "Songti SC", "SimSun", serif';
const FONT_BODY = '"Kaiti SC", "STKaiti", "KaiTi", "楷体", "FangSong", "Songti SC", "SimSun", serif';

function wrapText(g, text, maxW) {
  const lines = [];
  let line = '';
  let word = '';
  const flush = () => {
    line += word;
    word = '';
  };
  for (const ch of text) {
    if (ch === '\n') {
      flush();
      lines.push(line);
      line = '';
      continue;
    }
    if (/[A-Za-z0-9'’,.!?\-]/.test(ch)) {
      word += ch;
      if (g.measureText(line + word).width > maxW && line) {
        lines.push(line);
        line = '';
      }
      continue;
    }
    flush();
    // 标点不单独起行：放不下就让它挂在行尾
    if (g.measureText(line + ch).width > maxW && line && !/[，。！？；：、）》」』”’…]/.test(ch)) {
      lines.push(line);
      line = ch;
    } else line += ch;
  }
  flush();
  if (line || !lines.length) lines.push(line);
  return lines;
}

export class Showcase {
  constructor({ renderer, scene, camera, canvas }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ratioId = '9:16';
    this.card = { style: 'cream', to: '', text: '圣诞快乐，愿你甜一整年', from: '' };
    this.product = null;
    this.center = new THREE.Vector3(0, 0.6, 0);
    this.radius = 0.8;
    this.az = 26; // 背景角度（度）：默认转到能看见圣诞树的一侧
    this.dist = 6;
    this.zoom = 1; // 镜头远近：1 是默认大小，越大苹果糖 / 杯子越大
    this.headerColor = '#1f4d3a';
    this.headerGlow = 'rgba(255,250,238,0.9)';
    this.ss = 1;
    this.flakes = [];
    this.dot = softDotCanvas('255,255,255');
    this.vignette = null;
    this.sizeKey = '';
    this.lace = null; // 纸艺蕾丝卡底的缓存（按尺寸画一次，每帧直接贴）
  }

  get ratio() {
    return RATIOS[this.ratioId];
  }

  setRatio(id) {
    if (!RATIOS[id]) return;
    this.ratioId = id;
  }

  setProduct(object, center, radius) {
    this.product = object;
    this.center.copy(center);
    this.radius = radius;
    // 默认背景角度：镜头站到圣诞树对面，让树正好在成品后面偏左一点（树在 x=-1.91, z=-6.36）
    this.az = THREE.MathUtils.radToDeg(Math.atan2(center.x + 1.91, center.z + 6.36)) - 4;
  }

  resize() {
    const R = this.ratio;
    this.canvas.width = R.w;
    this.canvas.height = R.h;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(R.w * this.ss, R.h * this.ss, false);
    this.camera.aspect = R.w / R.h;
    this.camera.fov = 30;
    this.camera.clearViewOffset();

    const f = R.h / 2 / Math.tan(THREE.MathUtils.degToRad(15));
    const m = Math.min(R.rx * R.w, R.ry * R.h);
    this.dist = (this.radius * f) / m;
    this.camera.setViewOffset(R.w, R.h, R.w / 2 - R.cx * R.w, R.h / 2 - R.cy * R.h, R.w, R.h);
    this.place();

    const rnd = mulberry32(2024);
    const n = Math.round((R.w * R.h) / 14000);
    this.flakes = [];
    for (let i = 0; i < n; i++) {
      this.flakes.push({
        x: rnd(), y: rnd(), k: rnd() < 0.7 ? 1 : 2, amp: 0.008 + rnd() * 0.03, n: 1 + Math.floor(rnd() * 2), ph: rnd(),
        r: (1.6 + rnd() * rnd() * 6) * (R.w / 720), a: 0.45 + rnd() * 0.5,
      });
    }
    this.vignette = makeCanvas(R.w, R.h);
    const vg = this.vignette.getContext('2d');
    const rg = vg.createRadialGradient(R.cx * R.w, R.cy * R.h, Math.min(R.w, R.h) * 0.3, R.w / 2, R.h / 2, Math.hypot(R.w, R.h) * 0.62);
    rg.addColorStop(0, 'rgba(30,18,8,0)');
    rg.addColorStop(1, 'rgba(30,18,8,0.34)');
    vg.fillStyle = rg;
    vg.fillRect(0, 0, R.w, R.h);
    this.sizeKey = this.ratioId;
  }

  // 背景角度（度）：0 = 正对窗户；往正数转，镜头绕到右前方，背景里露出左边的圣诞树
  setAz(deg) {
    this.az = clamp(deg, -90, 90);
    this.place();
  }

  // 聚焦成品：镜头拉近（数值大，苹果糖大）/ 拉远（数值小，苹果糖小）
  setZoom(z) {
    this.zoom = clamp(z, 0.6, 1.9);
    this.place();
  }

  // 镜头绕成品转半圈：成品自己转，背景跟着角度换
  place() {
    const az = THREE.MathUtils.degToRad(this.az);
    const el = THREE.MathUtils.degToRad(13);
    const d = this.dist / this.zoom;
    this.camera.position.set(
      this.center.x + Math.sin(az) * Math.cos(el) * d,
      this.center.y + Math.sin(el) * d,
      this.center.z + Math.cos(az) * Math.cos(el) * d,
    );
    this.camera.lookAt(this.center);
    this.camera.updateProjectionMatrix();
  }

  // 贺卡全部文字的总字数（打字机动画用）
  totalChars() {
    const g = this.ctx;
    const R = this.ratio;
    g.font = `16px ${FONT_BODY}`;
    const lines = wrapText(g, this.card.text || '', R.w * 0.66);
    return (this.card.to ? `To: ${this.card.to}`.length : 0) + lines.reduce((s, l) => s + l.length + 1, 0) + (this.card.from ? `From: ${this.card.from}`.length : 0);
  }

  // t: 秒。typed: 已打出的字数；fullText: 直接显示全文（导出 GIF 用）
  frame(t, { typed = Infinity, fullText = false } = {}) {
    if (this.sizeKey !== this.ratioId) this.resize();
    const R = this.ratio;
    const W = R.w;
    const H = R.h;
    const g = this.ctx;
    const loop = t % LOOP_SEC;
    if (this.product) this.product.rotation.y = (TAU * loop) / LOOP_SEC;
    this.renderer.render(this.scene, this.camera);
    g.drawImage(this.renderer.domElement, 0, 0, W, H);
    g.drawImage(this.vignette, 0, 0);
    this.drawHeader(g, W, H, R);
    this.drawSnow(g, W, H, loop);
    this.drawCard(g, W, H, R, fullText ? Infinity : typed);
  }

  drawHeader(g, W, H, R) {
    const cx = R.cx * W;
    const y = R.headY * H;
    const fs = R.headSize * W;
    const text = 'MERRY CHRISTMAS';
    const track = fs * 0.32;
    g.save();
    g.font = `600 ${fs}px ${FONT_TITLE}`;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    let total = 0;
    for (const ch of text) total += g.measureText(ch).width + track;
    total -= track;
    let x = cx - total / 2;
    g.shadowColor = this.headerGlow;
    g.shadowBlur = fs * 0.55;
    g.fillStyle = this.headerColor;
    for (const ch of text) {
      g.fillText(ch, x, y);
      x += g.measureText(ch).width + track;
    }
    g.shadowBlur = fs * 0.3;
    g.font = `${fs * 0.52}px ${FONT_BODY}`;
    g.textAlign = 'center';
    g.fillText('· 圣诞快乐 ·', cx, y + fs * 0.9);
    g.restore();
  }

  drawSnow(g, W, H, loop) {
    const u = loop / LOOP_SEC;
    for (const f of this.flakes) {
      const y = ((f.y + f.k * u) % 1) * (H + 40) - 20;
      const x = f.x * W + f.amp * W * Math.sin(TAU * (f.n * u + f.ph));
      g.globalAlpha = f.a;
      g.drawImage(this.dot, x - f.r, y - f.r, f.r * 2, f.r * 2);
    }
    g.globalAlpha = 1;
  }

  drawCard(g, W, H, R, typed) {
    const st = CARD_STYLES.find((s) => s.id === this.card.style) || CARD_STYLES[0];
    const [cx, cy, cw, ch] = R.card;
    const x = cx * W;
    const y = cy * H;
    const w = cw * W;
    const h = ch * H;
    const u = Math.min(w / 16, h / 9);
    const rad = u * 0.7;

    // 纸艺蕾丝：整张卡底单独画，文字写在里面的米色内页上
    if (st.id === 'lace') {
      const base = this.laceBase(w, h, u);
      g.drawImage(base.cv, x - base.pad, y - base.pad);
      const inset = this.lacePanel(w, h, u);
      this.drawLaceText(g, x + inset.x, y + inset.y, inset.w, inset.h, u, st, typed);
      return;
    }

    g.save();
    g.shadowColor = 'rgba(40,25,10,0.38)';
    g.shadowBlur = u * 0.9;
    g.shadowOffsetY = u * 0.3;
    g.fillStyle = st.paper;
    g.beginPath();
    g.roundRect(x, y, w, h, rad);
    g.fill();
    g.restore();

    g.save();
    g.beginPath();
    g.roundRect(x, y, w, h, rad);
    g.clip();
    if (st.id === 'red') {
      g.globalAlpha = 0.16;
      for (let j = 0; j < 4; j++) {
        for (let i = 0; i < 7; i++) {
          drawSnowflake(g, x + (i + (j % 2 ? 0.5 : 0)) * (w / 6), y + j * (h / 3) + h / 6, u * 0.8, '#fff8ee', 1.6);
        }
      }
    } else if (st.id === 'pine') {
      g.globalAlpha = 0.3;
      for (const [px, py] of [[0.07, 0.2], [0.93, 0.2], [0.07, 0.82], [0.93, 0.82]]) {
        drawSnowflake(g, x + px * w, y + py * h, u * 0.9, '#e3cfa0', 1.6);
      }
    } else if (st.id === 'kraft') {
      const sh = h * 0.075;
      g.fillStyle = '#b3262b';
      g.fillRect(x, y, w, sh);
      g.fillStyle = 'rgba(255,248,238,0.55)';
      for (let i = 0; i < w / (sh / 2); i += 2) g.fillRect(x + i * (sh / 2), y, sh / 2, sh);
      g.fillRect(x, y + sh * 0.4, w, sh * 0.2);
    }
    g.restore();

    const m = u * 0.42;
    g.strokeStyle = st.line;
    g.lineWidth = Math.max(1, u * 0.05);
    g.beginPath();
    g.roundRect(x + m, y + m, w - 2 * m, h - 2 * m, Math.max(2, rad - m));
    g.stroke();

    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    g.fillStyle = st.accent;
    g.font = `italic 600 ${u * 0.78}px ${FONT_TITLE}`;
    g.fillText('Merry Christmas', x + w / 2, y + h * (st.id === 'kraft' ? 0.27 : 0.21));

    const toLine = this.card.to ? `To: ${this.card.to}` : '';
    const fromLine = this.card.from ? `From: ${this.card.from}` : '';
    g.fillStyle = st.ink;
    g.textAlign = 'left';
    g.font = `${u * 0.72}px ${FONT_BODY}`;
    if (toLine) g.fillText(toLine.slice(0, Math.floor(typed)), x + w * 0.1, y + h * 0.38);

    const areaTop = y + h * 0.44;
    const areaH = h * 0.32;
    let fs = u;
    let lines;
    for (let k = 0; k < 8; k++) {
      g.font = `${fs}px ${FONT_BODY}`;
      lines = wrapText(g, this.card.text || '', w * 0.8);
      const fits = lines.length * fs * 1.42 <= areaH;
      if (fits && (lines.length === 1 || fs <= u * 0.82)) break; // 尽量排成一行，排不下再换行
      fs *= 0.92;
    }
    const lh = fs * 1.42;
    let ty = areaTop + (areaH - lines.length * lh) / 2 + fs * 0.85;
    g.textAlign = 'center';
    let budget = typed - toLine.length;
    for (const ln of lines) {
      if (budget <= 0) break;
      g.fillText(ln.slice(0, Math.floor(budget)), x + w / 2, ty);
      budget -= ln.length + 1;
      ty += lh;
    }
    if (budget > 0 && fromLine) {
      g.textAlign = 'right';
      g.font = `${u * 0.72}px ${FONT_BODY}`;
      g.fillText(fromLine.slice(0, Math.floor(budget)), x + w * 0.9, y + h * 0.88);
    }
  }

  // ---------- 纸艺蕾丝 ----------
  // 米色内页在卡面里的位置和大小
  lacePanel(w, h, u) {
    const off = u * 0.9 + u * 1.32; // 酒红边 + 花边宽
    return { x: off, y: off, w: w - off * 2, h: h - off * 2 };
  }

  // 画一次蕾丝卡底：酒红卡底 + 象牙白镂空花边（扇贝拱、网眼、小花边）+ 米色内页和圆点虚线框
  laceBase(w, h, u) {
    const key = `${Math.round(w)}_${Math.round(h)}_${Math.round(u * 10)}`;
    if (this.lace && this.lace.key === key) return this.lace;
    const pad = Math.ceil(u * 1.4);
    const cv = makeCanvas(Math.ceil(w + pad * 2), Math.ceil(h + pad * 2));
    const g = cv.getContext('2d');
    g.translate(pad, pad);
    const DARK = '#4a1418';
    const LACE = '#fdf7ea';
    const PAGE = '#f8efdd';

    // 酒红卡底 + 投影
    g.save();
    g.shadowColor = 'rgba(25, 10, 8, 0.5)';
    g.shadowBlur = u * 0.9;
    g.shadowOffsetY = u * 0.3;
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#571b20');
    grad.addColorStop(1, '#3e0f12');
    g.fillStyle = grad;
    g.beginPath();
    g.roundRect(0, 0, w, h, u * 0.7);
    g.fill();
    g.restore();

    const mg = u * 0.9; // 卡边到花边外沿的酒红留边
    const lx = mg, ly = mg, lw = w - mg * 2, lh = h - mg * 2;
    const t = u * 1.32; // 花边宽
    const px = lx + t, py = ly + t, pw = lw - t * 2, ph = lh - t * 2; // 米色内页
    const R = t * 0.6; // 扇贝拱半径
    const sw = t * 0.17; // 拱形白边宽
    const rp = t * 0.17; // 小花边圆半径
    const hole = rp * 0.36; // 小花边中间的孔

    // 蕾丝底（外沿带圆角）
    const inset = t * 0.2;
    g.fillStyle = LACE;
    g.beginPath();
    g.roundRect(lx + inset, ly + inset, lw - inset * 2, lh - inset * 2, t * 0.78);
    g.fill();

    // 米色内页
    g.fillStyle = PAGE;
    g.beginPath();
    g.roundRect(px, py, pw, ph, u * 0.3);
    g.fill();

    // 拱形里的网眼圆点
    const dx = u * 0.1, dy = u * 0.088, dr = u * 0.03;
    const dotsIn = (x0, y0, x1, y1) => {
      g.fillStyle = DARK;
      let row = 0;
      for (let yy = y0; yy <= y1; yy += dy, row++) {
        for (let xx = x0 + (row % 2 ? dx / 2 : 0); xx <= x1; xx += dx) {
          g.beginPath();
          g.arc(xx, yy, dr, 0, TAU);
          g.fill();
        }
      }
    };

    // 一个扇贝拱：圆弧 (cx,cy,r,a0→a1)；拱里填网眼，拱沿描白边，拱外一圈带孔小花边
    const scallop = (cx, cy, r, a0, a1, n) => {
      g.save();
      g.beginPath();
      g.moveTo(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r);
      g.arc(cx, cy, r, a0, a1);
      g.closePath();
      g.clip();
      dotsIn(cx - r, cy - r, cx + r, cy + r);
      g.restore();
      g.strokeStyle = LACE;
      g.lineWidth = sw;
      g.beginPath();
      g.arc(cx, cy, r, a0, a1);
      g.stroke();
      const Rp = r + t * 0.24;
      const k0 = 0.06; // 两头各留一点，和相邻的拱接上
      for (let i = 0; i < n; i++) {
        const a = a0 + (a1 - a0) * (k0 + (1 - 2 * k0) * (i / (n - 1)));
        const x = cx + Math.cos(a) * Rp;
        const y = cy + Math.sin(a) * Rp;
        g.fillStyle = LACE;
        g.beginPath();
        g.arc(x, y, rp, 0, TAU);
        g.fill();
        g.fillStyle = DARK;
        g.beginPath();
        g.arc(x, y, hole, 0, TAU);
        g.fill();
      }
    };

    // 上下两条边上的拱
    const archRow = (x0, x1, y, up) => {
      const L = x1 - x0;
      const n = Math.max(1, Math.round(L / (R * 2)));
      const pitch = L / n;
      for (let i = 0; i < n; i++) {
        const cx = x0 + (i + 0.5) * pitch;
        if (up) scallop(cx, y, pitch / 2, Math.PI, Math.PI * 2, 7);
        else scallop(cx, y, pitch / 2, 0, Math.PI, 7);
      }
    };
    // 左右两条边上的拱
    const archCol = (y0, y1, x, left) => {
      const L = y1 - y0;
      const n = Math.max(1, Math.round(L / (R * 2)));
      const pitch = L / n;
      for (let i = 0; i < n; i++) {
        const cy = y0 + (i + 0.5) * pitch;
        if (left) scallop(x, cy, pitch / 2, Math.PI / 2, Math.PI * 1.5, 7);
        else scallop(x, cy, pitch / 2, -Math.PI / 2, Math.PI / 2, 7);
      }
    };
    archRow(px + R, px + pw - R, py, true);
    archRow(px + R, px + pw - R, py + ph, false);
    archCol(py + R, py + ph - R, px, true);
    archCol(py + R, py + ph - R, px + pw, false);
    // 四个角各一个四分之一拱
    scallop(px + R, py + R, R, Math.PI, Math.PI * 1.5, 4);
    scallop(px + pw - R, py + R, R, Math.PI * 1.5, Math.PI * 2, 4);
    scallop(px + pw - R, py + ph - R, R, 0, Math.PI * 0.5, 4);
    scallop(px + R, py + ph - R, R, Math.PI * 0.5, Math.PI, 4);

    // 内页上的圆点虚线框
    const di = u * 0.17;
    const ds = u * 0.33;
    const br = u * 0.05;
    g.fillStyle = DARK;
    const dotRow = (x0, x1, y) => {
      const n = Math.max(2, Math.round((x1 - x0) / ds));
      for (let i = 0; i <= n; i++) {
        g.beginPath();
        g.arc(x0 + ((x1 - x0) * i) / n, y, br, 0, TAU);
        g.fill();
      }
    };
    const dotCol = (y0, y1, x) => {
      const n = Math.max(2, Math.round((y1 - y0) / ds));
      for (let i = 1; i < n; i++) {
        g.beginPath();
        g.arc(x, y0 + ((y1 - y0) * i) / n, br, 0, TAU);
        g.fill();
      }
    };
    dotRow(px + di, px + pw - di, py + di);
    dotRow(px + di, px + pw - di, py + ph - di);
    dotCol(py + di, py + ph - di, px + di);
    dotCol(py + di, py + ph - di, px + pw - di);

    this.lace = { key, cv, pad };
    return this.lace;
  }

  // 蕾丝卡上的文字：全部写在米色内页里
  drawLaceText(g, x, y, w, h, u, st, typed) {
    const toLine = this.card.to ? `To: ${this.card.to}` : '';
    const fromLine = this.card.from ? `From: ${this.card.from}` : '';
    g.textBaseline = 'alphabetic';
    g.textAlign = 'center';
    g.fillStyle = st.accent;
    g.font = `italic 600 ${u * 0.64}px ${FONT_TITLE}`;
    g.fillText('Merry Christmas', x + w / 2, y + h * 0.27);

    g.fillStyle = st.ink;
    g.textAlign = 'left';
    g.font = `${u * 0.62}px ${FONT_BODY}`;
    if (toLine) g.fillText(toLine.slice(0, Math.floor(typed)), x + w * 0.1, y + h * 0.47);

    const areaTop = y + h * 0.5;
    const areaH = h * 0.3;
    let fs = u * 0.82;
    let lines;
    for (let k = 0; k < 8; k++) {
      g.font = `${fs}px ${FONT_BODY}`;
      lines = wrapText(g, this.card.text || '', w * 0.8);
      const fits = lines.length * fs * 1.4 <= areaH;
      if (fits && (lines.length === 1 || fs <= u * 0.7)) break;
      fs *= 0.92;
    }
    const lh = fs * 1.4;
    let ty = areaTop + (areaH - lines.length * lh) / 2 + fs * 0.85;
    g.textAlign = 'center';
    let budget = typed - toLine.length;
    for (const ln of lines) {
      if (budget <= 0) break;
      g.fillText(ln.slice(0, Math.floor(budget)), x + w / 2, ty);
      budget -= ln.length + 1;
      ty += lh;
    }
    if (budget > 0 && fromLine) {
      g.textAlign = 'right';
      g.font = `${u * 0.62}px ${FONT_BODY}`;
      g.fillText(fromLine.slice(0, Math.floor(budget)), x + w * 0.9, y + h * 0.9);
    }
  }
}
