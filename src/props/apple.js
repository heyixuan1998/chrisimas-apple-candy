// 苹果 + 糖壳 + 细棍 + 切块。
// 建模全部程序化：旋转体 + 轻微形变；切块是"平行刀面切出来的小块"：
// 糖壳曲面按刀面裁开，每个刀面上补一条果肉 + 糖壳边的切面。
import * as THREE from 'three';
import { APPLE } from '../config.js';
import { APPLES } from '../data/apples.js';
import { appleSkinCanvas, fleshCanvas, woodCanvas, canvasTexture } from '../gfx/textures.js';
import { clamp, lerp, TAU } from '../core/util.js';

// 红富士的剖面轮廓 (r, y)，从底部果洼到顶部果洼；别的品种在这上面整体拉高、收腰
const PROFILE = [
  [0, -0.235], [0.035, -0.262], [0.09, -0.285], [0.15, -0.292], [0.215, -0.262], [0.275, -0.19],
  [0.315, -0.09], [0.33, 0.0], [0.322, 0.09], [0.29, 0.175], [0.235, 0.24], [0.17, 0.28],
  [0.11, 0.29], [0.06, 0.272], [0.025, 0.245], [0, 0.228],
];
const Y_MIN = -0.292; // 所有品种的果底都落在这个高度：案板、拖拽落点都是按它算的
const Y_TOP = 0.29;

function profile(shape, n = 60, scale = 1) {
  const y0 = Math.min(...PROFILE.map((p) => p[1]));
  const y1 = Math.max(...PROFILE.map((p) => p[1]));
  const curve = new THREE.CatmullRomCurve3(
    PROFILE.map(([r, y]) => {
      const t = (y - y0) / (y1 - y0); // 0 = 果底，1 = 果顶
      return new THREE.Vector3(r * shape.rw * (shape.waist + (1 - shape.waist) * Math.pow(t, 0.9)), (y - y0) * shape.sy + Y_MIN, 0);
    }),
    false,
    'centripetal',
  );
  return curve.getPoints(n).map((p) => new THREE.Vector2(Math.max(0, p.x) * scale, p.y * scale));
}

// 一个品种的形状：果肉 / 糖壳轮廓、外轮廓、最大半径、果顶高度，还有让苹果不那么"机械"的形变
function shapeOf(id) {
  const { shape } = APPLES.find((a) => a.id === id) || APPLES[0];
  const flesh = profile(shape, 60, 1);
  const shell = profile(shape, 60, APPLE.shell);
  let i0 = 0;
  let i1 = 0;
  flesh.forEach((p, i) => {
    if (p.y < flesh[i0].y) i0 = i;
    if (p.y > flesh[i1].y) i1 = i;
  });
  return {
    flesh,
    shell,
    outer: flesh.slice(i0, i1 + 1), // 外轮廓：y 单调上升的那一段
    yTop: flesh[i1].y,
    R: Math.max(...flesh.map((p) => p.x)),
    // 低频起伏 + 底部五棱
    deform(v) {
      const r = Math.hypot(v.x, v.z);
      if (r < 1e-6) return v;
      const th = Math.atan2(v.x, v.z);
      const h = clamp(v.y / Y_TOP, -1, 1);
      const w = 1 - h * h;
      const k =
        1 +
        0.035 * Math.sin(2 * th + 0.6) * w +
        0.022 * Math.sin(3 * th + 2.0 + 3.0 * h) * w +
        shape.lobes * Math.cos(5 * th) * (0.5 - 0.5 * h);
      v.x *= k;
      v.z *= k;
      v.y += 0.012 * Math.sin(th + 1.1) * Math.min(1, r / 0.3);
      return v;
    },
  };
}

let SHAPE = shapeOf('fuji');
let BASE = null; // 切块用的整只糖壳曲面（不带形变，和切面严丝合缝）

// 高度 y 处的半径：scale = 1 是果肉外沿，APPLE.shell 是糖壳外沿
export function radiusAt(y, scale = 1) {
  const o = SHAPE.outer;
  const yy = y / scale;
  if (yy <= o[0].y || yy >= o[o.length - 1].y) return 0;
  for (let i = 1; i < o.length; i++) {
    if (yy <= o[i].y) return lerp(o[i - 1].x, o[i].x, (yy - o[i - 1].y) / (o[i].y - o[i - 1].y)) * scale;
  }
  return 0;
}

function fixLatheSeam(geo, segs, n) {
  const nor = geo.attributes.normal;
  for (let j = 0; j < n; j++) {
    const a = j;
    const b = segs * n + j;
    const x = nor.getX(a) + nor.getX(b);
    const y = nor.getY(a) + nor.getY(b);
    const z = nor.getZ(a) + nor.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nor.setXYZ(a, x / l, y / l, z / l);
    nor.setXYZ(b, x / l, y / l, z / l);
  }
}

function latheGeo(pts, segs) {
  const geo = new THREE.LatheGeometry(pts, segs);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    SHAPE.deform(v);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  fixLatheSeam(geo, segs, pts.length);
  return geo;
}

// 糖壳外面那层装饰面（贴纸 / 刻字用）：和糖壳同一个轮廓、同样的形变，往外抬 lift 一点；
// u 绕苹果一圈（接缝在背面），v 按高度从果底到果顶
export function shellDecalGeo(lift = 0.004) {
  const pts = SHAPE.shell.filter((p) => p.x > 0.03); // 果洼最里面那一点不要
  const segs = 96;
  const y0 = Math.min(...pts.map((p) => p.y));
  const y1 = Math.max(...pts.map((p) => p.y));
  const geo = new THREE.LatheGeometry(pts, segs);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    SHAPE.deform(v);
    // 接缝转到背面、正对镜头的是 u = 0.5：只挪贴图坐标。几何体不能转——形变后的苹果不是前后对称的，
    // 转半圈就和糖壳对不上了，装饰层会一部分陷进糖壳里被挡住
    uv.setX(i, uv.getX(i) + 0.5);
    uv.setY(i, (v.y - y0) / (y1 - y0));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  fixLatheSeam(geo, segs, pts.length);
  const nor = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(nor, i);
    pos.setXYZ(i, pos.getX(i) + v.x * lift, pos.getY(i) + v.y * lift, pos.getZ(i) + v.z * lift);
  }
  return { geo, y0, y1 };
}

// ---------- 切块 ----------
const BIG = 10; // 这一侧没有刀面

function baseGeos() {
  if (BASE) return BASE;
  const pool = new THREE.SphereGeometry(1, 32, 16);
  pool.scale(0.2, 0.034, 0.2);
  pool.translate(0, -0.288, 0);
  // 糖壳外皮、底部那摊糖、紧贴糖壳里面的果皮（切块时果皮要露在糖壳下面）
  BASE = [new THREE.LatheGeometry(SHAPE.shell, 96), pool, new THREE.LatheGeometry(SHAPE.flesh, 96)];
  return BASE;
}

const WHITE3 = new THREE.Vector3(1, 1, 1);
const BROWN3 = new THREE.Vector3(0.78, 0.58, 0.36); // 果肉贴着果皮那一圈略微发褐

const vert = () => ({ p: new THREE.Vector3(), n: new THREE.Vector3(), uv: new THREE.Vector2() });

// 保留多边形在刀面 (axis = c) 的 sign 侧；交点上的法线 / UV 按边插值
function clip(poly, axis, c, sign) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a.p[axis] - c) * sign;
    const db = (b.p[axis] - c) * sign;
    if (da >= 0) out.push(a);
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      out.push({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), uv: a.uv.clone().lerp(b.uv, t) });
    }
  }
  return out;
}

function pushVert(dst, v) {
  dst[0].push(v.p.x, v.p.y, v.p.z);
  dst[1].push(v.n.x, v.n.y, v.n.z);
  dst[2].push(v.uv.x, v.uv.y);
}

function pushTri(dst, a, b, c) {
  pushVert(dst, a);
  pushVert(dst, b);
  pushVert(dst, c);
}

// 切面上的三角形：绕向要和外法线一致（材质是双面的，绕向反了光照会反过来）
function faceTri(dst, a, b, c, n, ua, ub, uc, ca = WHITE3, cb = WHITE3, cc = WHITE3) {
  const e1 = b.clone().sub(a);
  const e2 = c.clone().sub(a);
  if (e1.cross(e2).dot(n) < 0) {
    [b, c] = [c, b];
    [ub, uc] = [uc, ub];
    [cb, cc] = [cc, cb];
  }
  dst[0].push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let k = 0; k < 3; k++) dst[1].push(n.x, n.y, n.z);
  dst[2].push(ua.x, ua.y, ub.x, ub.y, uc.x, uc.y);
  for (const col of [ca, cb, cc]) dst[3].push(col.x, col.y, col.z);
}

// 刀面 axis = c 上、盒子范围内的那一块切面：按行铺条带，中间是果肉，两侧是糖壳边；
// 果肉贴果皮的那一圈用顶点色染成微微发褐
function cap(axis, c, sign, box, out) {
  const N = 26;
  const along = axis === 'y' ? 'x' : 'y'; // 条带方向
  const across = axis === 'y' ? 'z' : axis === 'x' ? 'z' : 'x'; // 行内方向
  const u0 = box[across][0];
  const u1 = box[across][1];
  const rO = radiusAt(c, APPLE.shell);
  const lim = SHAPE.R * APPLE.shell + 0.03;
  const lo = Math.max(box[along][0], axis === 'y' ? -rO : -lim);
  const hi = Math.min(box[along][1], axis === 'y' ? rO : lim);
  const cl = (w) => Math.min(u1, Math.max(u0, w));
  const rows = [];
  for (let k = 0; k <= N; k++) {
    const p = lerp(lo, hi, k / N);
    const ri = axis === 'y' ? radiusAt(c) : radiusAt(p);
    const ro = axis === 'y' ? rO : radiusAt(p, APPLE.shell);
    const d = axis === 'y' ? p : c;
    const wi = Math.sqrt(Math.max(0, ri * ri - d * d));
    const wo = Math.sqrt(Math.max(0, ro * ro - d * d));
    const wb = Math.max(0, wi - 0.03); // 发褐那一圈的宽度
    rows.push([p, cl(-wo), cl(-wi), cl(-wb), cl(wb), cl(wi), cl(wo)]);
  }
  const n = new THREE.Vector3();
  n[axis] = sign;
  const at = (p, u) => {
    const q = new THREE.Vector3();
    q[along] = p;
    q[across] = u;
    q[axis] = c;
    return q;
  };
  const uv = (p, u) => new THREE.Vector2(u / 0.36, (p + 0.3) / 0.6);
  const col = (i) => (i === 2 || i === 5 ? BROWN3 : WHITE3);
  for (let k = 0; k < N; k++) {
    const A = rows[k];
    const B = rows[k + 1];
    for (const [dst, i, j] of [[out.rim, 1, 2], [out.flesh, 2, 3], [out.flesh, 3, 4], [out.flesh, 4, 5], [out.rim, 5, 6]]) {
      if (Math.abs(A[j] - A[i]) < 1e-6 && Math.abs(B[j] - B[i]) < 1e-6) continue;
      const a = at(A[0], A[i]);
      const b = at(A[0], A[j]);
      const c2 = at(B[0], B[j]);
      const d = at(B[0], B[i]);
      const ua = uv(A[0], A[i]);
      const ub = uv(A[0], A[j]);
      const uc = uv(B[0], B[j]);
      const ud = uv(B[0], B[i]);
      faceTri(dst, a, b, c2, n, ua, ub, uc, col(i), col(j), col(j));
      faceTri(dst, a, c2, d, n, ua, uc, ud, col(i), col(j), col(i));
    }
  }
}

function toGeo(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a[0], 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a[1], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(a[2], 2));
  if (a[3].length) g.setAttribute('color', new THREE.Float32BufferAttribute(a[3], 3));
  return g;
}

function disposeGroup(g) {
  g.traverse((o) => o.geometry && o.geometry.dispose());
}

export class CandyApple {
  constructor() {
    this.group = new THREE.Group(); // 原点 = 苹果中心
    this.body = new THREE.Group(); // 完整的苹果（皮 + 糖壳）
    this.group.add(this.body);

    this.skinMat = new THREE.MeshPhysicalMaterial({
      map: canvasTexture(appleSkinCanvas('fuji')),
      roughness: 0.38,
      clearcoat: 0.5,
      clearcoatRoughness: 0.3,
    });
    this.skin = new THREE.Mesh(latheGeo(SHAPE.flesh, 72), this.skinMat);
    this.skin.castShadow = true;
    this.skin.receiveShadow = true;

    this.shellMat = new THREE.MeshPhysicalMaterial({
      color: 0xc4121f,
      roughness: 0.62,
      metalness: 0,
      clearcoat: 0,
      clearcoatRoughness: 0.02,
      specularIntensity: 0.8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
    });
    this.rimMat = new THREE.MeshPhysicalMaterial({
      color: 0xb80f1c,
      roughness: 0.035,
      clearcoat: 1,
      clearcoatRoughness: 0.02,
      side: THREE.DoubleSide,
      envMapIntensity: 1.25,
    });
    this.fleshMat = new THREE.MeshPhysicalMaterial({
      map: canvasTexture(fleshCanvas()),
      roughness: 0.5,
      clearcoat: 0.3,
      clearcoatRoughness: 0.35,
      vertexColors: true,
      side: THREE.DoubleSide,
    });

    this.shell = new THREE.Mesh(latheGeo(SHAPE.shell, 72), this.shellMat);
    this.shell.castShadow = true;
    this.shell.visible = false;

    // 底部积的一小摊糖
    this.pool = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), this.shellMat);
    this.pool.scale.set(0.2, 0.034, 0.2);
    this.pool.position.y = -0.288;
    this.pool.visible = false;

    this.stem = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.222, 0),
          new THREE.Vector3(0.008, 0.27, 0.004),
          new THREE.Vector3(0.03, 0.315, 0.01),
        ]),
        8,
        0.011,
        6,
      ),
      new THREE.MeshStandardMaterial({ color: 0x5b3a1e, roughness: 0.8 }),
    );

    this.body.add(this.skin, this.shell, this.pool, this.stem);

    // 细棍：两头磨圆的木签，插好后下端在 y = stickIn
    this.stickLen = 1.5;
    this.stickIn = 0.16;
    const half = this.stickLen / 2;
    const grain = canvasTexture(woodCanvas('#ecd4a8', '170,124,68', 31), { repeat: [0.14, 1.6] });
    grain.rotation = Math.PI / 2; // 木纹顺着棍子走
    grain.center.set(0.5, 0.5);
    this.stick = new THREE.Mesh(
      new THREE.LatheGeometry(
        [[0, -half], [0.01, -half + 0.004], [0.019, -half + 0.022], [0.017, half - 0.02], [0.015, half - 0.006], [0.009, half - 0.0015], [0, half]].map(([x, y]) => new THREE.Vector2(x, y)),
        14,
      ),
      new THREE.MeshStandardMaterial({ map: grain, roughness: 0.62 }),
    );
    this.stick.castShadow = true;
    this.stick.visible = false;
    // 棍子太细不好点：套一个看不见的粗圆柱当点击范围（射线检测不看 visible）
    const grab = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, this.stickLen, 8), new THREE.MeshBasicMaterial());
    grab.visible = false;
    this.stick.add(grab);
    this.group.add(this.stick);

    this.pieces = [];
    this.coat = 0;
    this.tint = new THREE.Color(0xc4121f); // 糖壳的颜色 = 糖浆的颜色
    this.gloss = new THREE.Color();
    this.matte = new THREE.Color();
    this.setTint(this.tint);
  }

  // 换品种：轮廓、果皮贴图、果柄和棍子的位置都跟着换；切块用的整只曲面也重算
  setVariety(id) {
    this.variety = id;
    SHAPE = shapeOf(id);
    BASE = null;
    this.skin.geometry.dispose();
    this.skin.geometry = latheGeo(SHAPE.flesh, 72);
    this.shell.geometry.dispose();
    this.shell.geometry = latheGeo(SHAPE.shell, 72);
    this.skinMat.map.dispose();
    this.skinMat.map = canvasTexture(appleSkinCanvas(id));
    this.skinMat.needsUpdate = true;
    this.stem.position.y = SHAPE.yTop - Y_TOP;
    this.stickIn = SHAPE.yTop - 0.13; // 插进去的深度和红富士一样
    this.setStickLift(0);
  }

  // 棍子离"插好"位置的高度偏移
  setStickLift(lift) {
    this.stick.position.y = this.stickIn + this.stickLen / 2 + lift;
  }

  // 糖壳颜色：冷却后是略深的镜面色，刚出锅时是提亮、降饱和的雾面色
  setTint(color) {
    this.tint.copy(color);
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl, THREE.SRGBColorSpace);
    // 糖浆越是接近苹果自己的红色，糖壳越透，果皮的条纹才露得出来；换成别的颜色就裹得实一点
    this.cover = lerp(0.93, 0.62, clamp(1 - Math.min(hsl.h, 360 - hsl.h) / 40, 0, 1));
    this.gloss.setHSL(hsl.h, hsl.s, clamp(hsl.l * 0.92, 0.05, 0.9), THREE.SRGBColorSpace);
    this.matte.setHSL(hsl.h, hsl.s * 0.72, clamp(hsl.l + 0.17, 0, 0.86), THREE.SRGBColorSpace);
    this.setCoat(this.coat);
  }

  // k: 0 雾面 → 1 镜面高光
  setCoat(k) {
    this.coat = k;
    const on = k > 0.001;
    this.shell.visible = on;
    this.pool.visible = on;
    this.shellMat.roughness = lerp(0.62, 0.035, k);
    this.shellMat.clearcoat = k;
    this.shellMat.opacity = this.cover * lerp(0.82, 1, k);
    this.shellMat.envMapIntensity = lerp(1.25, 1.3, k);
    this.shellMat.color.copy(this.matte).lerp(this.gloss, k);
    this.rimMat.color.copy(this.gloss);
  }

  // cuts: [{ axis: 'x' | 'y' | 'z', c }] 平行于坐标轴的刀面。重建全部小块。
  rebuildPieces(cuts) {
    for (const w of this.pieces) {
      this.group.remove(w);
      disposeGroup(w);
    }
    this.pieces = [];
    if (!cuts.length) {
      this.body.visible = true;
      return;
    }
    this.body.visible = false;
    const b = { x: [-BIG, BIG], y: [-BIG, BIG], z: [-BIG, BIG] };
    for (const { axis, c } of cuts) b[axis].push(c);
    for (const k of ['x', 'y', 'z']) b[k].sort((p, q) => p - q);
    const geos = baseGeos();
    for (let i = 0; i + 1 < b.x.length; i++) {
      for (let j = 0; j + 1 < b.y.length; j++) {
        for (let k = 0; k + 1 < b.z.length; k++) {
          const piece = this.buildPiece({ x: [b.x[i], b.x[i + 1]], y: [b.y[j], b.y[j + 1]], z: [b.z[k], b.z[k + 1]] }, geos);
          this.group.add(piece);
          this.pieces.push(piece);
        }
      }
    }
  }

  buildPiece(box, geos) {
    const out = { shell: [[], [], [], []], flesh: [[], [], [], []], rim: [[], [], [], []], skin: [[], [], [], []] };
    const lo = new THREE.Vector3(box.x[0], box.y[0], box.z[0]);
    const hi = new THREE.Vector3(box.x[1], box.y[1], box.z[1]);
    const bb = new THREE.Box3();
    for (const geo of geos) {
      const dst = geo === geos[2] ? out.skin : out.shell;
      const pos = geo.attributes.position;
      const nor = geo.attributes.normal;
      const uv = geo.attributes.uv;
      const idx = geo.index;
      const tris = (idx ? idx.count : pos.count) / 3;
      for (let t = 0; t < tris; t++) {
        const v = [vert(), vert(), vert()];
        bb.makeEmpty();
        for (let k = 0; k < 3; k++) {
          const i = idx ? idx.getX(t * 3 + k) : t * 3 + k;
          v[k].p.fromBufferAttribute(pos, i);
          v[k].n.fromBufferAttribute(nor, i);
          v[k].uv.fromBufferAttribute(uv, i);
          bb.expandByPoint(v[k].p);
        }
        if (bb.max.x <= lo.x || bb.min.x >= hi.x || bb.max.y <= lo.y || bb.min.y >= hi.y || bb.max.z <= lo.z || bb.min.z >= hi.z) continue;
        let poly = v;
        for (const axis of ['x', 'y', 'z']) {
          poly = clip(poly, axis, lo[axis], 1);
          if (poly.length < 3) break;
          poly = clip(poly, axis, hi[axis], -1);
          if (poly.length < 3) break;
        }
        for (let k = 1; k < poly.length - 1; k++) pushTri(dst, poly[0], poly[k], poly[k + 1]);
      }
    }
    for (const axis of ['x', 'y', 'z']) {
      if (Math.abs(lo[axis]) < BIG / 2) cap(axis, lo[axis], -1, box, out);
      if (Math.abs(hi[axis]) < BIG / 2) cap(axis, hi[axis], 1, box, out);
    }

    const g = new THREE.Group();
    const shell = new THREE.Mesh(toGeo(out.shell), this.shellMat);
    shell.castShadow = true;
    shell.receiveShadow = true;
    g.add(shell);
    if (out.skin[0].length) g.add(new THREE.Mesh(toGeo(out.skin), this.skinMat));
    if (out.flesh[0].length) g.add(new THREE.Mesh(toGeo(out.flesh), this.fleshMat));
    if (out.rim[0].length) g.add(new THREE.Mesh(toGeo(out.rim), this.rimMat));
    // 包围盒中心（装杯时用）和"往哪边分开"；把几何体挪到以包围盒中心为原点，摆放时好算
    // 件里所有网格都要算上：九宫格最中间那一块没有糖壳外皮，只有切面
    const bounds = new THREE.Box3();
    for (const m of g.children) {
      m.geometry.computeBoundingBox();
      bounds.union(m.geometry.boundingBox);
    }
    const c = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    for (const m of g.children) m.geometry.translate(-c.x, -c.y, -c.z);
    const sg = (n) => (Math.abs(n) > 1e-3 ? Math.sign(n) : 0);
    g.userData.c = c;
    g.userData.size = size; // 包围盒尺寸（装杯时估堆多高）
    g.userData.r = ((size.x + size.y + size.z) / 6) * 1.15; // 自身半径（装杯时别穿出杯壁）
    g.userData.s = new THREE.Vector3(sg(c.x), sg(c.y), sg(c.z));
    g.position.copy(c);
    return g;
  }

  // 小块沿各自所在的方向微微分开
  setGap(gap) {
    for (const w of this.pieces) {
      const { c, s } = w.userData;
      w.position.set(c.x + s.x * gap, c.y + s.y * gap, c.z + s.z * gap);
    }
  }
}
