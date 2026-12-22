// 杯身装饰层：贴纸（水钻 / 照片）+ 马克笔笔迹。
// 做法：2D 画布（展开的杯身）→ 贴到一圈略大于杯壁的圆台上。
// 颜色层用预乘 alpha；另有一张"R 高度 / G 粗糙度 / B 金属度"图，用来让水钻真的反光。
import * as THREE from 'three';
import { CUP, DECAL, cupOuterR } from '../config.js';
import { makeCanvas, lerp, TAU } from '../core/util.js';

const W = DECAL.w;
const H = DECAL.h;

// 装饰层是一圈贴着杯壁的回转面：按杯壁半径一行行铺开，肩线处折一下
function decalGeometry() {
  const SEG = 96;
  const ROWS = 8; // 肩线上下各分几行
  const ys = [];
  for (let i = 0; i <= ROWS; i++) ys.push(lerp(DECAL.y0, CUP.yS - 0.002, i / ROWS));
  for (let i = 0; i <= ROWS; i++) ys.push(lerp(CUP.yS + 0.002, DECAL.y1, i / ROWS));
  const pos = [];
  const nor = [];
  const uv = [];
  const idx = [];
  for (const y of ys) {
    const r = cupOuterR(y) + DECAL.lift;
    const slope = (cupOuterR(y + 0.01) - cupOuterR(y - 0.01)) / 0.02;
    const l = 1 / Math.hypot(1, slope);
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * TAU;
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      nor.push(Math.sin(a) * l, -slope * l, Math.cos(a) * l);
      uv.push(i / SEG, (y - DECAL.y0) / (DECAL.y1 - DECAL.y0));
    }
  }
  for (let j = 0; j + 1 < ys.length; j++) {
    for (let i = 0; i < SEG; i++) {
      const a = j * (SEG + 1) + i;
      const c = a + SEG + 1;
      idx.push(a, a + 1, c + 1, a, c + 1, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.rotateY(Math.PI); // 接缝转到背面，正对镜头的是 u = 0.5
  return geo;
}

export class CupDecal {
  constructor(maxAniso = 8) {
    this.color = makeCanvas(W, H);
    this.strokesCv = makeCanvas(W, H);
    this.ormh = makeCanvas(W, H);
    this.normal = makeCanvas(W, H);
    this.cctx = this.color.getContext('2d');
    this.sctx = this.strokesCv.getContext('2d');
    this.octx = this.ormh.getContext('2d');
    this.nctx = this.normal.getContext('2d', { willReadFrequently: true });

    this.stickers = []; // { sprite, u, v, size(物理宽度), rot }
    this.strokes = [];
    this.cur = null;

    this.colorTex = new THREE.CanvasTexture(this.color);
    this.colorTex.colorSpace = THREE.SRGBColorSpace;
    this.colorTex.premultiplyAlpha = true;
    this.colorTex.wrapS = THREE.RepeatWrapping;
    this.colorTex.anisotropy = maxAniso;
    this.ormhTex = new THREE.CanvasTexture(this.ormh);
    this.ormhTex.wrapS = THREE.RepeatWrapping;
    this.normalTex = new THREE.CanvasTexture(this.normal);
    this.normalTex.wrapS = THREE.RepeatWrapping;

    const geo = decalGeometry();
    const mat = new THREE.MeshPhysicalMaterial({
      map: this.colorTex,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      metalness: 1,
      roughnessMap: this.ormhTex,
      metalnessMap: this.ormhTex,
      normalMap: this.normalTex,
      normalScale: new THREE.Vector2(1.2, 1.2),
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
      envMapIntensity: 1.3,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.front = new THREE.Mesh(geo, mat);
    this.front.renderOrder = 12;
    const backMat = mat.clone();
    backMat.side = THREE.BackSide;
    this.back = new THREE.Mesh(geo, backMat);
    this.back.renderOrder = 10;
    this.group = new THREE.Group();
    this.group.add(this.front, this.back);
    this.render();
    this.rebuildNormal();
  }

  // ---------- 坐标换算 ----------
  // 杯局部坐标 → 画布坐标
  canvasPos(u, v) {
    return { x: u * W, y: (1 - v) * H };
  }

  // 世界坐标命中点 → {u, v}；没打在杯身装饰层上返回 null
  uvFromWorld(point) {
    const p = this.front.worldToLocal(point.clone());
    const y = p.y + this.front.position.y;
    if (y < DECAL.y0 || y > DECAL.y1) return null;
    const u = (Math.atan2(p.x, p.z) + Math.PI) / TAU;
    return { u, v: (y - DECAL.y0) / (DECAL.y1 - DECAL.y0) };
  }

  pxPerUnit(v) {
    const r = cupOuterR(lerp(DECAL.y0, DECAL.y1, v)) + DECAL.lift;
    return { x: W / (TAU * r), y: H / (DECAL.y1 - DECAL.y0) };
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
    const s = { sprite, u, v, size, rot };
    this.stickers.push(s);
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
      const lx = dx * cs - dy * sn;
      const ly = dx * sn + dy * cs;
      if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) return i;
    }
    return -1;
  }

  // ---------- 马克笔 ----------
  beginStroke(color, width, erase = false) {
    this.cur = { color, width, erase, pts: [] };
  }

  strokeTo(u, v, pressure = 0.5) {
    const cur = this.cur;
    if (!cur) return;
    const p = this.canvasPos(u, v);
    const k = this.pxPerUnit(v);
    const w = Math.max(2, cur.width * k.x * (0.55 + pressure * 0.9));
    const prev = cur.pts[cur.pts.length - 1];
    const pt = { x: p.x, y: p.y, w };
    cur.pts.push(pt);
    for (const ctx of [this.sctx, this.cctx]) this.drawSeg(ctx, cur, prev, pt);
    this.colorTex.needsUpdate = true;
  }

  drawSeg(ctx, cur, a, b) {
    ctx.save();
    ctx.globalCompositeOperation = cur.erase ? 'destination-out' : 'source-over';
    ctx.fillStyle = cur.color;
    ctx.strokeStyle = cur.color;
    ctx.lineCap = 'round';
    if (a && Math.abs(a.x - b.x) < W / 2) {
      ctx.lineWidth = (a.w + b.w) / 2;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.w / 2, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  endStroke() {
    if (!this.cur) return;
    if (this.cur.pts.length) this.strokes.push(this.cur);
    this.cur = null;
  }

  undoStroke() {
    this.strokes.pop();
    this.redrawStrokes();
    this.render();
  }

  clearStrokes() {
    this.strokes = [];
    this.redrawStrokes();
    this.render();
  }

  redrawStrokes() {
    this.sctx.clearRect(0, 0, W, H);
    for (const st of this.strokes) {
      let prev = null;
      for (const pt of st.pts) {
        this.drawSeg(this.sctx, st, prev, pt);
        prev = pt;
      }
    }
  }

  // ---------- 合成 ----------
  // skip: 正在拖动、暂时不画的那张贴纸
  render(skip = -1) {
    const c = this.cctx;
    c.clearRect(0, 0, W, H);
    c.drawImage(this.strokesCv, 0, 0);
    const o = this.octx;
    o.fillStyle = 'rgb(0,150,0)';
    o.fillRect(0, 0, W, H);
    this.stickers.forEach((s, i) => {
      if (i === skip) return;
      this.drawSticker(c, s);
      if (s.sprite.ormh) this.drawSticker(o, s);
    });
    this.colorTex.needsUpdate = true;
    this.ormhTex.needsUpdate = true;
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
