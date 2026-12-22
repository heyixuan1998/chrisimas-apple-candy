// 照片 → 贴纸。全程在本机画布上完成，照片不会上传。
// 抠图做法：四边种子泛洪（颜色相近的连通区域算背景）→ 去掉小碎块 → 画笔圈住的地方整块保留 → 羽化 → 加白边。
// 这是"看着还行"的经典算法版；正式上线建议换成本机运行的抠图模型。
import { makeCanvas, TAU } from '../core/util.js';

export const CUT = 384; // 抠图画布的边长
const S = CUT;

function blurRGB(src, passes) {
  const N = S * S;
  let a = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    a[i * 3] = src[i * 4];
    a[i * 3 + 1] = src[i * 4 + 1];
    a[i * 3 + 2] = src[i * 4 + 2];
  }
  let b = new Float32Array(N * 3);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let r = 0;
        let g = 0;
        let bl = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= S) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= S) continue;
            const i = (yy * S + xx) * 3;
            r += a[i];
            g += a[i + 1];
            bl += a[i + 2];
            n++;
          }
        }
        const o = (y * S + x) * 3;
        b[o] = r / n;
        b[o + 1] = g / n;
        b[o + 2] = bl / n;
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

function feather(alpha) {
  const N = S * S;
  let a = Float32Array.from(alpha);
  let b = new Float32Array(N);
  for (let p = 0; p < 2; p++) {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let sum = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= S) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= S) continue;
            sum += a[yy * S + xx];
            n++;
          }
        }
        b[y * S + x] = sum / n;
      }
    }
    [a, b] = [b, a];
  }
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[i] = Math.max(0, Math.min(255, ((a[i] - 120) / 135) * 255));
  return out;
}

export class PhotoCutout {
  constructor() {
    this.cv = makeCanvas(S, S);
    this.g = this.cv.getContext('2d');
    this.tol = 32;
    this.orig = null;
    this.rgb = null;
    this.alpha = null;
    this.base = null;
    this.paint = new Uint8Array(S * S); // 0 没动过 / 1 画笔圈住（保留）/ 2 橡皮擦掉
    this.strokes = [];
    this.cur = null;
    this.maskAlpha = null;
  }

  load(image) {
    const s = Math.min(image.width, image.height);
    const c = makeCanvas(S, S);
    const g = c.getContext('2d');
    g.drawImage(image, (image.width - s) / 2, (image.height - s) / 2, s, s, 0, 0, S, S);
    const d = g.getImageData(0, 0, S, S).data;
    this.orig = new Uint8ClampedArray(d);
    this.rgb = blurRGB(d, 2);
    this.alpha = new Uint8Array(S * S).fill(255);
    this.strokes = [];
    this.auto();
  }

  dist(a, b) {
    const r = this.rgb;
    const dr = r[a * 3] - r[b * 3];
    const dg = r[a * 3 + 1] - r[b * 3 + 1];
    const db = r[a * 3 + 2] - r[b * 3 + 2];
    return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
  }

  // 从种子像素出发，把"颜色相近且连通"的区域标成背景
  flood(seeds, tol) {
    const N = S * S;
    const seen = new Uint8Array(N);
    const queue = new Int32Array(N);
    const origin = new Int32Array(N);
    let qh = 0;
    let qt = 0;
    for (const s of seeds) {
      if (seen[s] || !this.alpha[s]) continue;
      seen[s] = 1;
      origin[s] = s;
      queue[qt++] = s;
    }
    const lim = tol * 2.3;
    while (qh < qt) {
      const i = queue[qh++];
      this.alpha[i] = 0;
      const x = i % S;
      const y = (i - x) / S;
      const o = origin[i];
      for (let k = 0; k < 4; k++) {
        const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0);
        const ny = y + (k === 2 ? 1 : k === 3 ? -1 : 0);
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue;
        const n = ny * S + nx;
        if (seen[n] || !this.alpha[n]) continue;
        seen[n] = 1;
        if (this.dist(n, i) < tol && this.dist(n, o) < lim) {
          origin[n] = o;
          queue[qt++] = n;
        }
      }
    }
  }

  auto() {
    this.alpha.fill(255);
    const seeds = [];
    for (let i = 0; i < S; i++) seeds.push(i, (S - 1) * S + i, i * S, i * S + S - 1);
    this.flood(seeds, this.tol);
    this.dropIslands();
    this.base = this.alpha.slice();
    this.rebuild();
  }

  // 去掉被主体围住、没连到主体的零碎前景
  dropIslands() {
    const N = S * S;
    const label = new Int32Array(N);
    const sizes = [];
    const stack = [];
    for (let i = 0; i < N; i++) {
      if (!this.alpha[i] || label[i]) continue;
      const id = sizes.length;
      let size = 0;
      stack.push(i);
      label[i] = id + 1;
      while (stack.length) {
        const p = stack.pop();
        size++;
        const x = p % S;
        const y = (p - x) / S;
        if (x > 0 && this.alpha[p - 1] && !label[p - 1]) { label[p - 1] = id + 1; stack.push(p - 1); }
        if (x < S - 1 && this.alpha[p + 1] && !label[p + 1]) { label[p + 1] = id + 1; stack.push(p + 1); }
        if (y > 0 && this.alpha[p - S] && !label[p - S]) { label[p - S] = id + 1; stack.push(p - S); }
        if (y < S - 1 && this.alpha[p + S] && !label[p + S]) { label[p + S] = id + 1; stack.push(p + S); }
      }
      sizes.push(size);
    }
    const max = Math.max(0, ...sizes);
    for (let i = 0; i < N; i++) {
      if (label[i] && sizes[label[i] - 1] < max * 0.06) this.alpha[i] = 0;
    }
  }

  // ---------- 画笔 / 橡皮 ----------
  // 一笔：{ eraser, size(半径，画布像素), pts: [{x, y}] }；坐标是 0..1 的比例
  strokeBegin(eraser, size) {
    this.cur = { eraser, size, pts: [] };
  }

  strokeTo(cx, cy) {
    const cur = this.cur;
    if (!cur) return;
    const x = cx * S;
    const y = cy * S;
    const last = cur.pts[cur.pts.length - 1];
    if (last && Math.hypot(x - last.x, y - last.y) < 1.5) return;
    cur.pts.push({ x, y });
    this.segment(last, { x, y }, cur.size, cur.eraser ? 2 : 1);
    this.apply();
  }

  strokeEnd() {
    if (!this.cur) return;
    if (this.cur.pts.length) this.strokes.push(this.cur);
    this.cur = null;
    this.rebuild();
  }

  // 从 a 到 b 的一笔：中间补上足够密的点，指针移得快笔画也不会断
  segment(a, b, r, v) {
    if (a) {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r * 0.5));
      for (let k = 1; k < n; k++) this.dab(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n, r, v);
    }
    this.dab(b.x, b.y, r, v);
  }

  dab(x, y, r, v) {
    const p = this.paint;
    const x0 = Math.max(0, Math.floor(x - r));
    const x1 = Math.min(S - 1, Math.ceil(x + r));
    const y0 = Math.max(0, Math.floor(y - r));
    const y1 = Math.min(S - 1, Math.ceil(y + r));
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        if ((xx - x) * (xx - x) + (yy - y) * (yy - y) <= r * r) p[yy * S + xx] = v;
      }
    }
  }

  // 画笔圈起来的地方整块保留：从四边走不到、又没有用橡皮擦过的像素，就是圈住的
  fillEnclosed() {
    const N = S * S;
    const p = this.paint;
    const out = new Uint8Array(N);
    const queue = new Int32Array(N);
    let qh = 0;
    let qt = 0;
    const push = (i) => {
      if (!out[i] && p[i] !== 1) {
        out[i] = 1;
        queue[qt++] = i;
      }
    };
    for (let i = 0; i < S; i++) {
      push(i);
      push((S - 1) * S + i);
      push(i * S);
      push(i * S + S - 1);
    }
    while (qh < qt) {
      const i = queue[qh++];
      const x = i % S;
      if (x > 0) push(i - 1);
      if (x < S - 1) push(i + 1);
      if (i >= S) push(i - S);
      if (i < N - S) push(i + S);
    }
    for (let i = 0; i < N; i++) if (!out[i] && p[i] === 0) p[i] = 1;
  }

  // 按先后顺序把所有笔画重放一遍：后画的盖住先画的
  rebuild() {
    this.paint.fill(0);
    for (const st of this.strokes) {
      let prev = null;
      for (const pt of st.pts) {
        this.segment(prev, pt, st.size, st.eraser ? 2 : 1);
        prev = pt;
      }
      if (!st.eraser) this.fillEnclosed();
    }
    this.apply();
  }

  // 自动抠图的结果上，圈住的整块保留、擦过的去掉
  apply() {
    const p = this.paint;
    for (let i = 0; i < S * S; i++) this.alpha[i] = p[i] === 1 ? 255 : p[i] === 2 ? 0 : this.base[i];
    this.render();
  }

  undo() {
    this.strokes.pop();
    this.rebuild();
  }

  reset() {
    this.strokes = [];
    this.rebuild();
  }

  render() {
    this.maskAlpha = feather(this.alpha);
    const out = this.g.createImageData(S, S);
    const d = out.data;
    const o = this.orig;
    for (let i = 0; i < S * S; i++) {
      d[i * 4] = o[i * 4];
      d[i * 4 + 1] = o[i * 4 + 1];
      d[i * 4 + 2] = o[i * 4 + 2];
      d[i * 4 + 3] = this.maskAlpha[i];
    }
    this.g.putImageData(out, 0, 0);
  }

  // 裁到主体范围，加一圈白边，输出贴纸
  toSticker() {
    const a = this.maskAlpha;
    let x0 = S;
    let y0 = S;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        if (a[y * S + x] > 40) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < x0) return null;
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    const pad = 14;
    const border = 9;
    const cut = makeCanvas(w, h);
    cut.getContext('2d').drawImage(this.cv, -x0, -y0);
    const sil = makeCanvas(w, h);
    const sg = sil.getContext('2d');
    sg.drawImage(cut, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = '#fffdf8';
    sg.fillRect(0, 0, w, h);

    const out = makeCanvas(w + pad * 2, h + pad * 2);
    const og = out.getContext('2d');
    for (let ring = 1; ring <= border; ring += 2) {
      for (let k = 0; k < 20; k++) {
        const ang = (k / 20) * TAU;
        og.drawImage(sil, pad + Math.cos(ang) * ring, pad + Math.sin(ang) * ring);
      }
    }
    og.drawImage(sil, pad, pad);
    og.drawImage(cut, pad, pad);

    const ormh = makeCanvas(out.width, out.height);
    const og2 = ormh.getContext('2d');
    og2.fillStyle = 'rgb(0,70,0)';
    og2.fillRect(0, 0, out.width, out.height);
    return { color: out, ormh, aspect: out.width / out.height };
  }
}

// 整张贴：不抠图，照片原样做成贴纸（长边最多 max 像素）
export function wholeSticker(image, max = 512) {
  const k = Math.min(1, max / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * k));
  const h = Math.max(1, Math.round(image.height * k));
  const color = makeCanvas(w, h);
  color.getContext('2d').drawImage(image, 0, 0, w, h);
  const ormh = makeCanvas(w, h);
  const g = ormh.getContext('2d');
  g.fillStyle = 'rgb(0,70,0)';
  g.fillRect(0, 0, w, h);
  return { color, ormh, aspect: w / h };
}
