// 工具与摆件：木垫板、长水果刀、奶油（螺旋挤花）、裱花袋、撒糖罐、蝴蝶结、蛋糕托、圣诞球。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture, woodCanvas } from '../gfx/textures.js';
import { goldMaterial, steelMaterial, ceramicMaterial } from '../gfx/materials.js';
import { clamp, lerp, TAU } from '../core/util.js';
import { CUP, cupInnerR } from '../config.js';

// ---------- 木垫板 / 切菜板 ----------
export function createBoard() {
  const g = new THREE.Group();
  const R = 0.84;
  const H = 0.06;
  const side = new THREE.Mesh(
    new THREE.CylinderGeometry(R, R, H, 72, 1, true),
    new THREE.MeshStandardMaterial({ map: canvasTexture(woodCanvas('#b98550', '110,66,28', 9), { repeat: [4, 1] }), roughness: 0.6 }),
  );
  side.position.y = H / 2;
  side.castShadow = true;
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(R, 72),
    new THREE.MeshPhysicalMaterial({ map: canvasTexture(woodCanvas('#cfa06a', '124,77,34', 3)), roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 }),
  );
  top.rotation.x = -Math.PI / 2;
  top.position.y = H;
  top.receiveShadow = true;
  g.add(side, top);
  return g;
}

// ---------- 长水果刀 ----------
// 局部坐标：刀身沿 +x（刀尖在 +x），刀刃朝 -y，刀面法线 ±z，原点在刀身根部。
// 刀背平直、刀刃一路弧上来收到刀尖；钢护手；浅色木柄上三颗钢铆钉。
const KNIFE_BELLY = [new THREE.Vector2(0, 0), new THREE.Vector2(0.9, -0.01), new THREE.Vector2(1.6, 0.045), new THREE.Vector2(2.0, 0.27)];
export function createKnife() {
  const g = new THREE.Group();
  const blade = new THREE.Shape();
  blade.moveTo(0, 0);
  blade.bezierCurveTo(0.9, -0.01, 1.6, 0.045, 2.0, 0.27);
  blade.lineTo(0, 0.3);
  blade.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(blade, {
    depth: 0.008, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.018, bevelSegments: 1, curveSegments: 24,
  });
  bladeGeo.translate(0, 0, -0.004);
  const bladeMesh = new THREE.Mesh(bladeGeo, steelMaterial());
  bladeMesh.castShadow = true;

  // 刃口那一窄条磨得更亮
  const belly = new THREE.CubicBezierCurve(...KNIFE_BELLY);
  const edge = new THREE.Shape();
  edge.moveTo(0, 0);
  edge.bezierCurveTo(0.9, -0.01, 1.6, 0.045, 2.0, 0.27);
  for (let i = 24; i >= 0; i--) {
    const t = i / 24;
    const p = belly.getPoint(t);
    edge.lineTo(p.x, p.y + 0.055 * Math.pow(1 - t, 0.7));
  }
  edge.closePath();
  const edgeGeo = new THREE.ExtrudeGeometry(edge, {
    depth: 0.011, bevelEnabled: true, bevelThickness: 0.0045, bevelSize: 0, bevelSegments: 1, curveSegments: 24,
  });
  edgeGeo.translate(0, 0, -0.0055);
  const edgeMesh = new THREE.Mesh(edgeGeo, new THREE.MeshStandardMaterial({ color: 0xf4f6f8, metalness: 1, roughness: 0.1 }));

  const steel = steelMaterial();
  const bolster = new THREE.Mesh(new RoundedBoxGeometry(0.15, 0.31, 0.086, 3, 0.02), steel);
  bolster.position.set(-0.095, 0.15, 0);
  bolster.castShadow = true;

  const hs = new THREE.Shape();
  hs.moveTo(-0.16, 0.29);
  hs.quadraticCurveTo(-0.62, 0.315, -1.1, 0.275);
  hs.quadraticCurveTo(-1.23, 0.26, -1.23, 0.13);
  hs.quadraticCurveTo(-1.22, 0.02, -1.12, -0.03);
  hs.quadraticCurveTo(-0.95, -0.005, -0.7, 0.0);
  hs.quadraticCurveTo(-0.4, 0.01, -0.16, 0.02);
  hs.closePath();
  const handleGeo = new THREE.ExtrudeGeometry(hs, {
    depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 4, curveSegments: 16,
  });
  handleGeo.translate(0, 0, -0.025);
  const wood = canvasTexture(woodCanvas('#ecd3aa', '176,128,72', 31), { repeat: [1, 1] });
  const handle = new THREE.Mesh(handleGeo, new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5 }));
  handle.castShadow = true;

  g.add(bladeMesh, edgeMesh, bolster, handle);
  for (const x of [-0.38, -0.68, -0.98]) {
    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.094, 16), steel);
    rivet.rotation.x = Math.PI / 2;
    rivet.position.set(x, 0.145, 0);
    g.add(rivet);
  }
  return g;
}

// ---------- 奶油 ----------
// 星形花嘴挤出来的奶油：八道棱从杯口螺旋着收到尖顶，底部略微外鼓，尖顶往右带一点弯。
// 底圈半径跟着杯口走：奶油刚好落在杯口里，不会漫出去
const CREAM = { y0: 0.9, rise: 0.64, r0: cupInnerR(CUP.h) - 0.028, ridges: 8, depth: 0.34, twist: 0.6, lean: 0.05 };
const CREAM_ROWS = 96;
const CREAM_COLS = CREAM.ridges * 12; // 每道棱 12 列，第 6 列正好落在棱上

// 高度 t（0 = 杯口，1 = 尖顶）处的外沿半径：底部鼓一圈，往上收成尖
function creamRadius(t) {
  const flare = t < 0.1 ? 0.9 + 0.1 * Math.sin(((t / 0.1) * Math.PI) / 2) : 1;
  const u = Math.max(0, (t - 0.1) / 0.9);
  return CREAM.r0 * flare * (1 - Math.pow(u, 1.5));
}

export class Cream {
  constructor() {
    const M = CREAM_ROWS;
    const K = CREAM_COLS;
    const pos = [];
    const idx = [];
    const left = []; // 每行每列"左半边"用的顶点
    const right = []; // 每行每列"右半边"用的顶点
    for (let i = 0; i <= M; i++) {
      const t = i / M;
      const r = creamRadius(t);
      const phi = -TAU * CREAM.twist * Math.pow(t, 0.9); // 越往上越往右拧，正面看棱是斜着往上的
      const cx = CREAM.lean * t * t * t; // 尖顶往右带一点弯
      const l = [];
      const rr = [];
      for (let j = 0; j < K; j++) {
        const psi = (j / K) * TAU;
        // 星形截面：棱尖利落，棱与棱之间是平滑的凹槽
        const f = 1 - CREAM.depth * (1 - Math.pow(Math.abs(Math.sin((CREAM.ridges * psi) / 2)), 1.7));
        const th = psi + phi;
        const x = Math.cos(th) * r * f + cx;
        const y = CREAM.y0 + CREAM.rise * t;
        const z = Math.sin(th) * r * f;
        const n = pos.length / 3;
        if (j % 12 === 6) {
          pos.push(x, y, z, x, y, z); // 棱上左右各一份顶点，法线不互相平均，棱线才利落
          l.push(n);
          rr.push(n + 1);
        } else {
          pos.push(x, y, z);
          l.push(n);
          rr.push(n);
        }
      }
      left.push(l);
      right.push(rr);
    }
    for (let i = 0; i < M; i++) {
      for (let j = 0; j < K; j++) {
        const jn = (j + 1) % K;
        const a = right[i][j];
        const b = right[i + 1][j];
        const c = left[i + 1][jn];
        const d = left[i][jn];
        idx.push(a, b, d, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    this.material = new THREE.MeshPhysicalMaterial({
      color: 0xfffaf0, roughness: 0.45, clearcoat: 0.3, clearcoatRoughness: 0.45, sheen: 0.4, sheenColor: 0xfff0d8,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    // 挤出口处的小圆头，盖住正在长高的那一圈
    this.cap = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), this.material);
    this.group.add(this.cap);
    this.progress = 0;
    this.setProgress(0);
  }

  setProgress(p) {
    this.progress = clamp(p);
    const n = Math.round(this.progress * CREAM_ROWS);
    this.mesh.geometry.setDrawRange(0, n * CREAM_COLS * 6);
    const t = n / CREAM_ROWS;
    const r = creamRadius(t);
    this.cap.position.set(CREAM.lean * t * t * t, CREAM.y0 + CREAM.rise * t, 0);
    this.cap.scale.set(Math.max(1e-4, r * 0.98), Math.max(1e-4, r * 0.62), Math.max(1e-4, r * 0.98));
    this.cap.visible = this.progress > 0.004;
  }

  // 挤到进度 p 时，喷嘴应该在的位置（奶油局部坐标）
  nozzleAt(p, out) {
    const t = clamp(p);
    out.set(CREAM.lean * t * t * t, CREAM.y0 + CREAM.rise * t + creamRadius(t) * 0.62, 0);
    return out;
  }
}

// ---------- 裱花袋（原点 = 花嘴尖端，袋身朝 +y） ----------
// 透明塑料袋里装着奶油：不锈钢星形花嘴 → 锥形袋身（带褶皱）→ 尾部扎一道皮筋，袋口散成一把扇子
function revolve(fn, segs, rows, shade) {
  const pos = [];
  const col = [];
  const idx = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const [r, y] = fn(a, j / rows);
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r);
      if (shade) col.push(...shade(a, j / rows));
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < segs; i++) {
      const a = j * (segs + 1) + i;
      const c = a + segs + 1;
      idx.push(a, a + 1, c + 1, a, c + 1, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  if (shade) geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nor = geo.attributes.normal;
  for (let j = 0; j <= rows; j++) {
    const a = j * (segs + 1);
    const b = a + segs;
    const x = nor.getX(a) + nor.getX(b);
    const y = nor.getY(a) + nor.getY(b);
    const z = nor.getZ(a) + nor.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    nor.setXYZ(a, x / l, y / l, z / l);
    nor.setXYZ(b, x / l, y / l, z / l);
  }
  return geo;
}

const BAG_STARS = 8;
const bagCurve = (pts) => new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y)));
const BAG_CREAM = bagCurve([[0.045, 0.16], [0.062, 0.24], [0.1, 0.36], [0.2, 0.62], [0.295, 0.95], [0.315, 1.13], [0.275, 1.32], [0.17, 1.45], [0.055, 1.53]]);
const BAG_FILM = bagCurve([[0.086, 0.2], [0.092, 0.27], [0.116, 0.37], [0.213, 0.62], [0.308, 0.95], [0.328, 1.13], [0.288, 1.32], [0.182, 1.45], [0.062, 1.535]]);

export function createPipingBag() {
  const g = new THREE.Group();
  const cream = new THREE.MeshPhysicalMaterial({ color: 0xf2ead4, roughness: 0.55, sheen: 0.5, sheenColor: 0xfff6e0, side: THREE.DoubleSide });

  // 花嘴：锥形不锈钢管，出口一圈八个尖齿；齿谷往里收，尖端在原点
  const tooth = (a) => 0.5 - 0.5 * Math.cos(BAG_STARS * a); // 0 = 齿尖，1 = 齿谷
  const tipMat = steelMaterial();
  tipMat.side = THREE.DoubleSide;
  const tip = new THREE.Mesh(
    revolve((a, t) => {
      const star = (1 - t) * (1 - t);
      return [(0.032 + 0.05 * Math.pow(t, 0.8)) * (1 + 0.26 * star * (1 - 2 * tooth(a))), t * 0.23 + 0.035 * star * tooth(a)];
    }, 64, 14),
    tipMat,
  );
  tip.castShadow = true;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.009, 8, 40), steelMaterial());
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.225;
  // 嘴里的奶油
  const plug = new THREE.Mesh(revolve((a, t) => [0.03 * (1 + 0.2 * (1 - 2 * tooth(a))) * t, 0.045], 64, 1), cream);

  const core = new THREE.Mesh(
    revolve((a, t) => {
      const p = BAG_CREAM.getPoint(t);
      return [p.x * (1 + 0.035 * Math.sin(3 * a + 4 * t) + 0.02 * Math.sin(5 * a - 7 * t + 1)), p.y];
    }, 48, 40),
    cream,
  );
  core.castShadow = true;

  // 塑料袋：比奶油略大一圈，表面有从尾部放射出来的褶皱；褶谷压一点冷灰，褶脊留白，薄膜的褶子才看得出来
  const fold = (a, t) => Math.pow(1 - Math.abs(Math.sin(4.5 * a + 1.8 * Math.sin(t * 4.2))), 2) * (0.3 + 0.7 * t);
  const film = new THREE.Mesh(
    revolve(
      (a, t) => {
        const p = BAG_FILM.getPoint(t);
        return [p.x * (1 + 0.05 * fold(a, t) + 0.014 * Math.sin(13 * a + 7 * t)), p.y];
      },
      96,
      60,
      (a, t) => {
        const k = fold(a, t);
        return [lerp(0.56, 1, k), lerp(0.59, 1, k), lerp(0.64, 1, k)];
      },
    ),
    new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.32, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12, depthWrite: false, side: THREE.DoubleSide }),
  );
  film.renderOrder = 6;

  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.014, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0xf1eee8, roughness: 0.6 }),
  );
  band.rotation.x = Math.PI / 2;
  band.position.y = 1.54;

  // 扎口后面散开的袋口：越往外褶子越大，边缘高低不齐
  const pleat = (a) => 0.66 * Math.sin(9 * a + 0.6) + 0.34 * Math.sin(19 * a + 2); // -1 ~ 1
  const fan = new THREE.Mesh(
    revolve(
      (a, t) => [(0.055 + 0.3 * Math.pow(t, 0.75)) * (1 + 0.26 * t * pleat(a)), 1.545 + t * (0.36 + 0.05 * Math.sin(5 * a + 1) + 0.03 * Math.sin(11 * a))],
      120,
      14,
      (a) => {
        const k = 0.5 + 0.5 * pleat(a);
        return [lerp(0.5, 1, k), lerp(0.53, 1, k), lerp(0.58, 1, k)];
      },
    ),
    new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.3, roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15, depthWrite: false, side: THREE.DoubleSide }),
  );
  fan.renderOrder = 7;

  g.add(tip, collar, plug, core, film, band, fan);
  return g;
}

// ---------- 撒糖罐（原点 = 罐口，朝 -y 出料） ----------
export function createShaker() {
  const g = new THREE.Group();
  const red = new THREE.MeshPhysicalMaterial({ color: 0xb3262b, roughness: 0.3, clearcoat: 0.8 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.2, 28), red);
  body.position.y = 0.2;
  body.castShadow = true;
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.102, 28, 14, 0, TAU, Math.PI / 2, Math.PI / 2), goldMaterial());
  lid.position.y = 0.1;
  lid.scale.y = 0.75;
  g.add(body, lid);
  return g;
}

// ---------- 蝴蝶结 ----------
function ribbonGeo(points, segs, width, thick) {
  const curve = new THREE.CatmullRomCurve3(points);
  const pos = [];
  const idx = [];
  const T = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const p = new THREE.Vector3();
  const ref = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= segs; i++) {
    curve.getPoint(i / segs, p);
    curve.getTangent(i / segs, T);
    N.copy(ref).addScaledVector(T, -ref.dot(T)).normalize();
    B.crossVectors(T, N);
    const w = width / 2;
    const th = thick / 2;
    for (const [a, b] of [[-w, -th], [w, -th], [w, th], [-w, th]]) {
      pos.push(p.x + B.x * a + N.x * b, p.y + B.y * a + N.y * b, p.z + B.z * a + N.z * b);
    }
  }
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < 4; j++) {
      const a = i * 4 + j;
      const b = i * 4 + ((j + 1) % 4);
      const c = a + 4;
      const d = b + 4;
      idx.push(a, c, b, b, c, d);
    }
  }
  let geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  return geo;
}

export function createBow(color = 0xb3262b) {
  const g = new THREE.Group();
  const mat = new THREE.MeshPhysicalMaterial({
    color, roughness: 0.55, sheen: 1, sheenRoughness: 0.4, sheenColor: new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.45),
    side: THREE.DoubleSide,
  });
  for (const s of [-1, 1]) {
    const loop = [];
    for (let i = 0; i <= 24; i++) {
      const a = (Math.PI * i) / 24;
      loop.push(new THREE.Vector3(s * 0.2 * Math.sin(a), 0.085 * Math.sin(2 * a) * (0.6 + 0.4 * Math.sin(a)), 0.05 * Math.sin(a)));
    }
    const tail = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      tail.push(new THREE.Vector3(s * (0.02 + 0.13 * t + 0.02 * Math.sin(t * 7)), -0.02 - 0.3 * t, 0.03 + 0.03 * Math.sin(t * Math.PI)));
    }
    for (const geo of [ribbonGeo(loop, 40, 0.075, 0.008), ribbonGeo(tail, 24, 0.07, 0.008)]) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      g.add(m);
    }
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), mat);
  knot.scale.set(1, 1.15, 0.8);
  g.add(knot);
  return g;
}

// ---------- 蛋糕托 ----------
export const STAND_TOP = 0.29;
export function createStand() {
  const g = new THREE.Group();
  const pts = [
    [0, 0], [0.3, 0], [0.3, 0.02], [0.2, 0.05], [0.09, 0.09], [0.06, 0.16], [0.09, 0.22],
    [0.3, 0.265], [0.52, 0.3], [0.54, 0.315], [0.52, 0.33], [0.3, 0.3], [0, STAND_TOP],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const stand = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), ceramicMaterial());
  stand.castShadow = true;
  stand.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.535, 0.012, 10, 72), goldMaterial());
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.318;
  g.add(stand, rim);
  return g;
}

// ---------- 圣诞球 ----------
export function createOrnament(r, color) {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(
    new THREE.SphereGeometry(r, 40, 28),
    new THREE.MeshPhysicalMaterial({ color, metalness: 0.85, roughness: 0.2, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
  );
  ball.position.y = r;
  ball.castShadow = true;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.24, r * 0.22, 20), goldMaterial());
  cap.position.y = r * 2 + r * 0.06;
  g.add(ball, cap);
  return g;
}
