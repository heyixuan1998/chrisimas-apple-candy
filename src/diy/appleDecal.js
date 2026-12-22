// 整颗苹果糖表面的装饰层：贴纸 / 照片 + 刻字。
// 做法和杯身装饰层一样：一张展开的画布贴到糖壳外面那一圈回转面上。
// 刻字的笔画直接画成果肉的颜色，粗糙度调高、高度调低，看起来就像把红色的糖壳刻掉了一层。
import * as THREE from 'three';
import { APPLE } from '../config.js';
import { makeCanvas, lerp, TAU } from '../core/util.js';
import { radiusAt, shellDecalGeo } from '../props/apple.js';

const W = 1536;
const H = 512;
const LIFT = 0.004;
const EDGE = '#a8431f'; // 刻痕边上那一圈：被切开的糖壳
const FLESH = '#fbeeb0'; // 露出来的果肉：淡黄色
const CARVE = 'rgb(0,215,0)'; // 刻痕的高度 / 粗糙度：比表面低、哑光
const BASE = 'rgb(140,150,0)'; // 没刻过的表面

export class AppleDecal {
  constructor(maxAniso = 8) {
    const { geo, y0, y1 } = shellDecalGeo(LIFT);
    this.y0 = y0;
    this.y1 = y1;
    const cv = () => makeCanvas(W, H);
    this.color = cv();
    this.edge = cv(); // 刻痕的边
    this.flesh = cv(); // 刻痕里的果肉
    this.carve = cv(); // 刻痕的高度 / 粗糙度
    this.ormh = cv();
    this.coat = cv(); // 覆膜只给贴纸，刻出来的地方是哑光的
    this.tmp = cv();
    this.normal = cv();
    this.cctx = this.color.getContext('2d');
    this.ectx = this.edge.getContext('2d');
    this.fctx = this.flesh.getContext('2d');
    this.kctx = this.carve.getContext('2d');
    this.octx = this.ormh.getContext('2d');
    this.gctx = this.coat.getContext('2d');
    this.tctx = this.tmp.getContext('2d');
    this.nctx = this.normal.getContext('2d', { willReadFrequently: true });
    this.stickers = []; // { sprite, u, v, size(物理宽度), rot }
    this.strokes = [];
    this.cur = null;

    const tex = (canvas, srgb) => {
      const t = new THREE.CanvasTexture(canvas);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = maxAniso;
      return t;
    };
    this.colorTex = tex(this.color, true);
    this.colorTex.premultiplyAlpha = true;
    this.ormhTex = tex(this.ormh, false);
    this.coatTex = tex(this.coat, false);
    this.tmpTex = tex(this.tmp, false);
    this.normalTex = tex(this.normal, false);
    const mat = new THREE.MeshPhysicalMaterial({
      map: this.colorTex,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      metalness: 1,
      roughnessMap: this.ormhTex,
      metalnessMap: this.ormhTex,
      // 高光只留给贴纸：没贴东西的地方高光为 0，装饰层不会在糖壳上多出一层反光
      specularIntensityMap: this.tmpTex,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(1.2, 1.2),
      clearcoat: 0.5,
      clearcoatMap: this.coatTex,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.3,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.front = new THREE.Mesh(geo, mat);
    this.front.renderOrder = 12;
    this.render();
    this.rebuildNormal();
  }

  // ---------- 坐标换算 ----------
  canvasPos(u, v) {
    return { x: u * W, y: (1 - v) * H };
  }

  // 世界坐标命中点 → {u, v}；没打在装饰面上返回 null
  uvFromWorld(point) {
    const p = this.front.worldToLocal(point.clone());
    const v = (p.y - this.y0) / (this.y1 - this.y0);
    if (v < 0 || v > 1) return null;
    return { u: (Math.atan2(p.x, p.z) + Math.PI) / TAU, v };
  }

  pxPerUnit(v) {
    const r = radiusAt(lerp(this.y0, this.y1, v), APPLE.shell) + LIFT;
    return { x: W / (TAU * Math.max(r, 0.05)), y: H / (this.y1 - this.y0) };
  }

  // ---------- 贴纸 ----------
  drawSticker(ctx, s) {
    const c = this.canvasPos(s.u, s.v);
    const k = this.pxPerUnit(s.v);
    const w = s.size * k.x;
    const h = (s.size / s.sprite.aspect) * k.y;
    for (const ox of [0, -W, W]) {
      if (ox && (c.x + ox + w / 2 < 0 || c.x + ox - w / 2 > W)) continue;
      ctx.save();
      ctx.translate(c.x + ox, c.y);
      ctx.rotate(s.rot);
      ctx.drawImage(s.sprite.color, -w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  addSticker(sprite, u, v, size, rot = 0) {
    this.stickers.push({ sprite, u, v, size, rot });
    this.render();
    this.rebuildNormal();
    return this.stickers.length - 1;
  }

  moveSticker(i, u, v) {
    const s = this.stickers[i];
    s.u = u;
    s.v = v;
    this.render(i);
    this.flattenNormal();
  }

  // 拖动贴纸期间法线图先置平，落定后再 rebuildNormal
  flattenNormal() {
    this.nctx.fillStyle = 'rgb(128,128,255)';
    this.nctx.fillRect(0, 0, W, H);
    this.normalTex.needsUpdate = true;
  }

  removeSticker(i) {
    this.stickers.splice(i, 1);
    this.render();
    this.rebuildNormal();
  }

  clearStickers() {
    this.stickers = [];
    this.render();
    this.rebuildNormal();
  }

  hitSticker(u, v) {
    const p = this.canvasPos(u, v);
    for (let i = this.stickers.length - 1; i >= 0; i--) {
      const s = this.stickers[i];
      const c = this.canvasPos(s.u, s.v);
      const k = this.pxPerUnit(s.v);
      const hw = (s.size * k.x) / 2;
      const hh = (s.size / s.sprite.aspect) * k.y / 2;
      let dx = p.x - c.x;
      if (Math.abs(dx) > W / 2) dx -= Math.sign(dx) * W;
      const dy = p.y - c.y;
      const cs = Math.cos(-s.rot);
      const sn = Math.sin(-s.rot);
      if (Math.abs(dx * cs - dy * sn) <= hw && Math.abs(dx * sn + dy * cs) <= hh) return i;
    }
    return -1;
  }

  // ---------- 刻字 ----------
  beginStroke(width) {
    this.cur = { width, pts: [] };
  }

  // 一段刻痕：从 a 画到 b，线宽 lw
  line(ctx, a, b, lw, color) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    if (a && Math.abs(a.x - b.x) < W / 2) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, lw / 2, 0, TAU);
    ctx.fill();
  }

  strokeTo(u, v, pressure = 0.5) {
    const cur = this.cur;
    if (!cur) return;
    const p = this.canvasPos(u, v);
    const k = this.pxPerUnit(v);
    const w = Math.max(3, cur.width * k.x * (0.55 + pressure * 0.9));
    const a = cur.pts[cur.pts.length - 1];
    const b = { x: p.x, y: p.y, w };
    cur.pts.push(b);
    // 分层留底：边一层、果肉一层。合成时果肉整层压在边上面，笔画接头和交叉处不会露出红圈
    this.line(this.ectx, a, b, w + 5, EDGE);
    this.line(this.fctx, a, b, w, FLESH);
    this.line(this.kctx, a, b, w + 4, CARVE);
    this.render();
  }

  endStroke() {
    if (!this.cur) return;
    if (this.cur.pts.length) this.strokes.push(this.cur);
    this.cur = null;
    this.rebuildNormal(); // 刻痕边缘的斜坡
  }

  undoStroke() {
    this.strokes.pop();
    this.redrawStrokes();
    this.render();
    this.rebuildNormal();
  }

  clearStrokes() {
    this.strokes = [];
    this.cur = null;
    this.redrawStrokes();
    this.render();
    this.rebuildNormal();
  }

  redrawStrokes() {
    this.ectx.clearRect(0, 0, W, H);
    this.fctx.clearRect(0, 0, W, H);
    this.kctx.clearRect(0, 0, W, H);
    for (const st of this.strokes) {
      let prev = null;
      for (const pt of st.pts) {
        this.line(this.ectx, prev, pt, pt.w + 5, EDGE);
        this.line(this.fctx, prev, pt, pt.w, FLESH);
        this.line(this.kctx, prev, pt, pt.w + 4, CARVE);
        prev = pt;
      }
    }
  }

  // ---------- 合成 ----------
  // skip: 正在拖动、暂时不画的那张贴纸
  render(skip = -1) {
    const c = this.cctx;
    c.clearRect(0, 0, W, H);
    c.drawImage(this.edge, 0, 0);
    c.drawImage(this.flesh, 0, 0);
    const o = this.octx;
    o.fillStyle = BASE;
    o.fillRect(0, 0, W, H);
    o.drawImage(this.carve, 0, 0);
    const t = this.tctx;
    t.globalCompositeOperation = 'source-over';
    t.clearRect(0, 0, W, H);
    this.stickers.forEach((s, i) => {
      if (i === skip) return;
      this.drawSticker(c, s);
      if (s.sprite.ormh) this.drawSticker(o, s);
      this.drawSticker(t, s);
    });
    // 贴纸的轮廓填成白色：覆膜只盖在贴纸上
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = '#fff';
    t.fillRect(0, 0, W, H);
    t.globalCompositeOperation = 'source-over';
    const g = this.gctx;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.drawImage(this.tmp, 0, 0);
    this.colorTex.needsUpdate = true;
    this.ormhTex.needsUpdate = true;
    this.coatTex.needsUpdate = true;
    this.tmpTex.needsUpdate = true;
  }

  // 高度图 → 法线图（只在贴纸落定时重算）
  rebuildNormal() {
    const src = this.octx.getImageData(0, 0, W, H).data;
    const out = this.nctx.createImageData(W, H);
    const d = out.data;
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - 1) * W;
      const y1 = Math.min(H - 1, y + 1) * W;
      const row = y * W;
      for (let x = 0; x < W; x++) {
        const xm = (x + W - 1) % W;
        const xp = (x + 1) % W;
        const nx = -(src[(row + xp) * 4] - src[(row + xm) * 4]) * 0.02;
        const ny = (src[(y1 + x) * 4] - src[(y0 + x) * 4]) * 0.02;
        const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        const i = (row + x) * 4;
        d[i] = (nx * l * 0.5 + 0.5) * 255;
        d[i + 1] = (ny * l * 0.5 + 0.5) * 255;
        d[i + 2] = (l * 0.5 + 0.5) * 255;
        d[i + 3] = 255;
      }
    }
    this.nctx.putImageData(out, 0, 0);
    this.normalTex.needsUpdate = true;
  }

  hasContent() {
    return this.stickers.length > 0 || this.strokes.length > 0;
  }
}
