// 透明塑料杯：肩线以下细长、以上往外撇，杯口翻出一圈卷边，底部收两道台阶。杯身装饰层由 diy/decal.js 叠加。
import * as THREE from 'three';
import { CUP } from '../config.js';
import { glassMaterial } from '../gfx/materials.js';

export class Cup {
  constructor() {
    this.group = new THREE.Group();
    const { h, r0, rS, yS, r1, wall, bottom, step: s, yStep } = CUP;
    const e = 0.0015; // 折线处留一条极窄的倒角，折痕才清晰
    const pts = [
      [0, 0], [r0 - s * 2 - 0.014, 0], [r0 - s * 2, 0.012],
      [r0 - s * 2, 0.085 - e], [r0 - s - e, 0.1 + e], // 第一道台阶
      [r0 - s, 0.138 - e], [r0 - e, yStep + e], // 第二道台阶
      [rS - e, yS - e], [rS + e, yS + e], // 肩线
      [r1, h - 0.012],
      // 杯口往外翻出的卷边
      [r1 + 0.026, h - 0.003], [r1 + 0.036, h + 0.003], [r1 + 0.034, h + 0.012], [r1 + 0.02, h + 0.013], [r1 - 0.002, h + 0.006],
      [r1 - wall, h - 0.014],
      [rS - wall - e, yS - e], [rS - wall + e, yS + e],
      [r0 - wall, yStep + e], [r0 - wall - s + e, 0.138 - e], [r0 - wall - s, 0.1 + e], [r0 - wall - s * 2 + e, 0.085 - e],
      [r0 - wall - s * 2, bottom + 0.01], [r0 - wall - s * 2 - 0.014, bottom], [0, bottom],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    this.glass = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), glassMaterial({ opacity: 0.05, fresnel: 0.32, spec: 0.18, cap: 0.75 }));
    this.glass.renderOrder = 11;
    this.group.add(this.glass);
  }
}
