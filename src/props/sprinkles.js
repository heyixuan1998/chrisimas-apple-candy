// 圣诞糖粒：彩糖针、糖珠、星星糖。实例化渲染，带一个"从上方落下再粘住"的小动画。
import * as THREE from 'three';
import { rand, TAU } from '../core/util.js';

export const SPRINKLE_COLORS = {
  rod: [0xc8202a, 0x2f7d4f, 0xfff6e8, 0xd9a441],
  pearl: [0xe0b04a, 0xfffaf0, 0xc8202a],
  star: [0xe8b84a, 0xfffaf0],
};

export const SPRINKLE_TYPES = [
  { id: 'mix', name: '什锦' },
  { id: 'rod', name: '彩糖针' },
  { id: 'pearl', name: '糖珠' },
  { id: 'star', name: '星星糖' },
];

export class Sprinkles {
  constructor() {
    this.group = new THREE.Group();
    const mat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });

    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 0.014 : 0.031;
      const a = (i / 10) * TAU + Math.PI / 2;
      if (i === 0) star.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else star.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    star.closePath();
    const starGeo = new THREE.ExtrudeGeometry(star, { depth: 0.012, bevelEnabled: false });

    this.meshes = {
      rod: new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.011, 0.045, 2, 8), mat, 360),
      pearl: new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 12, 10), mat, 260),
      star: new THREE.InstancedMesh(starGeo, mat, 120),
    };
    this.count = { rod: 0, pearl: 0, star: 0 };
    this.max = { rod: 360, pearl: 260, star: 120 };
    this.falling = [];
    this.active = [];
    for (const m of Object.values(this.meshes)) {
      m.count = 0;
      m.frustumCulled = false;
      m.castShadow = true;
      this.group.add(m);
    }
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this._c = new THREE.Color();
    this._inv = new THREE.Matrix4();
  }

  // 在 target（世界坐标）处落下一颗，normal 为表面法线（世界坐标）。
  // 糖粒组可能挂在苹果 / 杯子上跟着转，所以先换算到组自己的坐标系。
  add(type, target, normal, color) {
    this.group.updateWorldMatrix(true, false);
    this._inv.copy(this.group.matrixWorld).invert();
    target = target.clone().applyMatrix4(this._inv);
    normal = normal.clone().transformDirection(this._inv);
    const mesh = this.meshes[type];
    if (this.count[type] >= this.max[type]) return;
    const i = this.count[type]++;
    mesh.count = this.count[type];
    mesh.setColorAt(i, this._c.set(color));
    mesh.instanceColor.needsUpdate = true;

    // 落定后的姿态：糖针大致贴着表面随机转向，糖珠 / 星星糖贴在表面上
    const q = new THREE.Quaternion();
    if (type === 'rod') {
      const axis = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).cross(normal).normalize();
      if (axis.lengthSq() < 0.5) axis.set(1, 0, 0);
      q.setFromAxisAngle(axis, rand(0, Math.PI));
    } else {
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      if (type === 'star') q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rand(0, TAU)));
    }
    const to = target.clone().addScaledVector(normal, type === 'rod' ? 0.012 : 0.008);
    const from = to.clone().add(new THREE.Vector3(rand(-0.08, 0.08), rand(0.45, 0.7), rand(-0.08, 0.08)));
    const rec = { type, i, from, to, q, t: 0, dur: rand(0.2, 0.32) };
    this.falling.push(rec);
    this.active.push(rec);
  }

  // 随机撒一把
  scatter(type, target, normal, n = 3) {
    const pickType = type === 'mix' ? ['rod', 'rod', 'pearl', 'star'][Math.floor(Math.random() * 4)] : type;
    const colors = SPRINKLE_COLORS[pickType];
    for (let k = 0; k < n; k++) {
      const t = target.clone().add(new THREE.Vector3(rand(-0.05, 0.05), rand(-0.02, 0.02), rand(-0.05, 0.05)));
      this.add(pickType, t, normal, colors[Math.floor(Math.random() * colors.length)]);
    }
  }

  update(dt) {
    if (!this.falling.length) return;
    for (const r of this.falling) {
      r.t += dt;
      const k = Math.min(1, r.t / r.dur);
      this._p.lerpVectors(r.from, r.to, k * k);
      this._s.setScalar(1);
      this._m.compose(this._p, r.q, this._s);
      this.meshes[r.type].setMatrixAt(r.i, this._m);
      this.meshes[r.type].instanceMatrix.needsUpdate = true;
    }
    this.falling = this.falling.filter((r) => r.t < r.dur);
  }

  total() {
    return this.count.rod + this.count.pearl + this.count.star;
  }
}
