// 熬糖工位：加热板、圆柱透明糖锅、糖浆（颜色 / 冒泡 / 波纹）、温度计。
// 炉子固定不动；锅、糖浆、温度计都挂在 potGroup 上，可以整体拖走。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { POT } from '../config.js';
import { glassMaterial, goldMaterial } from '../gfx/materials.js';
import { canvasTexture, rippleNormalCanvas, drawReadout, drawPower } from '../gfx/textures.js';
import { clamp, lerp, rand, ease, makeCanvas, TAU } from '../core/util.js';
import { sfx } from '../core/audio.js';

const SYRUP_Y = POT.base + POT.syrupH; // 糖浆液面（锅的局部坐标）
const WHITE = new THREE.Color(0xffffff);

// 圆角方板：w 宽、h 厚、r 圆角、b 上下边的倒角；底面在 y = 0
function roundRectSlab(w, h, r, b) {
  const s = new THREE.Shape();
  const x = -(w - 2 * b) / 2;
  const y = -(w - 2 * b) / 2;
  const d = w - 2 * b;
  const q = r - b;
  s.moveTo(x + q, y);
  s.lineTo(x + d - q, y);
  s.absarc(x + d - q, y + q, q, -Math.PI / 2, 0, false);
  s.lineTo(x + d, y + d - q);
  s.absarc(x + d - q, y + d - q, q, 0, Math.PI / 2, false);
  s.lineTo(x + q, y + d);
  s.absarc(x + q, y + d - q, q, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + q);
  s.absarc(x + q, y + q, q, Math.PI, Math.PI * 1.5, false);
  const geo = new THREE.ExtrudeGeometry(s, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 10 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, b, 0);
  return geo;
}

export class Cookware {
  constructor() {
    this.group = new THREE.Group(); // 炉子
    this.potGroup = new THREE.Group(); // 锅 + 糖浆 + 温度计
    this.potGroup.position.y = POT.stoveH;
    this.group.add(this.potGroup);
    this.heat = 0.2;
    this.temp = 95;
    this.t = 0;
    this.splash = 0;
    this.bubbleAcc = 0;
    this.syrupColor = new THREE.Color(0xc4121f);
    this.buildStove();
    this.buildPot();
    this.buildSyrup();
    this.buildBubbles();
    this.buildThermometer();
    this.setSyrupColor(this.syrupColor);
    this.setTemp(95);
  }

  // 锅底中心的世界坐标
  potWorld(out = new THREE.Vector3()) {
    return this.potGroup.getWorldPosition(out);
  }

  // 糖浆液面的世界高度
  syrupTop() {
    return this.potGroup.getWorldPosition(new THREE.Vector3()).y + SYRUP_Y;
  }

  // 电磁炉：奶白色矮方盒，四角大圆角；顶板略小一圈、微微凸起，上面一圈加热区刻线；
  // 正面左边是黑色数显屏（功率），右边是旋钮，四角各一只小脚
  buildStove() {
    const W = 2.0; // 机身宽
    const footH = 0.07;
    const plateH = 0.04;
    const bodyH = POT.stoveH - footH - plateH;
    const plateW = W - 0.1;
    const body = new THREE.Mesh(
      roundRectSlab(W, bodyH, 0.24, 0.022),
      new THREE.MeshPhysicalMaterial({ color: 0xf2ece0, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.25 }),
    );
    body.position.y = footH;
    body.castShadow = true;
    body.receiveShadow = true;
    const plate = new THREE.Mesh(
      roundRectSlab(plateW, plateH, 0.2, 0.012),
      new THREE.MeshPhysicalMaterial({ color: 0xe9e2d0, roughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.4 }),
    );
    plate.position.y = footH + bodyH;
    plate.castShadow = true;
    plate.receiveShadow = true;

    // 顶板上的加热区刻线：一大圈 + 中心一个小圈
    const R = 0.82;
    const mark = makeCanvas(512, 512);
    const mg = mark.getContext('2d');
    const k = 512 / plateW;
    const circle = (r, style, width) => {
      mg.strokeStyle = style;
      mg.lineWidth = width;
      mg.beginPath();
      mg.arc(256, 256, r * k, 0, TAU);
      mg.stroke();
    };
    circle(R, 'rgba(146,134,108,0.62)', 3);
    circle(R - 0.008, 'rgba(255,252,244,0.6)', 2);
    circle(0.105, 'rgba(146,134,108,0.62)', 3);
    circle(0.097, 'rgba(255,252,244,0.6)', 2);
    const marks = new THREE.Mesh(
      new THREE.PlaneGeometry(plateW, plateW),
      new THREE.MeshBasicMaterial({ map: canvasTexture(mark), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    marks.rotation.x = -Math.PI / 2;
    marks.position.y = POT.stoveH + 0.001;

    // 加热时那一圈发红
    const glow = makeCanvas(256, 256);
    const gg = glow.getContext('2d');
    const rg = gg.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [p, a] of [[0, 0], [0.84, 0], [0.9, 0.6], [0.915, 0.85], [0.945, 0.4], [1, 0]]) rg.addColorStop(p, `rgba(255,255,255,${a})`);
    gg.fillStyle = rg;
    gg.fillRect(0, 0, 256, 256);
    this.ringMat = new THREE.MeshBasicMaterial({ color: 0xff4a1c, map: canvasTexture(glow), transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(R * 0.8, R * 1.1, 96), this.ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = POT.stoveH + 0.003;

    // 正面：数显屏 + 旋钮
    const front = W / 2;
    const yMid = footH + bodyH * 0.44;
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.38, 0.16),
      new THREE.MeshPhysicalMaterial({ color: 0x060606, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    );
    screen.position.set(-0.08, yMid, front + 0.003);
    this.powerCanvas = makeCanvas(256, 96);
    this.powerTex = canvasTexture(this.powerCanvas);
    const digits = new THREE.Mesh(
      new THREE.PlaneGeometry(0.33, 0.124),
      new THREE.MeshBasicMaterial({ map: this.powerTex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    digits.position.set(-0.08, yMid, front + 0.005);
    this.knob = new THREE.Group();
    const dial = new THREE.Mesh(
      new THREE.LatheGeometry([[0.125, 0], [0.125, 0.068], [0.108, 0.085], [0, 0.085]].map(([x, y]) => new THREE.Vector2(x, y)), 40),
      new THREE.MeshPhysicalMaterial({ color: 0xf4efe4, roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.2 }),
    );
    dial.rotation.x = Math.PI / 2;
    dial.castShadow = true;
    const pointer = new THREE.Mesh(
      new THREE.BoxGeometry(0.014, 0.07, 0.004),
      new THREE.MeshStandardMaterial({ color: 0x8f8674, roughness: 0.5 }),
    );
    pointer.position.set(0, 0.062, 0.087);
    this.knob.add(dial, pointer);
    this.knob.position.set(0.43, yMid, front);
    this.lampMat = new THREE.MeshBasicMaterial({ color: 0x9a917f, toneMapped: false });
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.013, 16), this.lampMat);
    lamp.position.set(0.43, yMid + 0.178, front + 0.003);

    const footMat = new THREE.MeshStandardMaterial({ color: 0xb9ad97, roughness: 0.6 });
    this.group.add(body, plate, marks, ring, screen, digits, this.knob, lamp);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, footH, 20), footMat);
        foot.position.set(sx * 0.78, footH / 2, sz * 0.78);
        foot.castShadow = true;
        this.group.add(foot);
      }
    }
    this.syncHeat();
  }

  // 火力（this.heat，由各阶段直接改）：旋钮转过去、数显屏上的功率跟着变、指示灯亮起来
  syncHeat() {
    const heat = this.heat;
    const watts = Math.round(heat * 12) * 100;
    if (watts !== this.shownWatts) {
      this.shownWatts = watts;
      drawPower(this.powerCanvas, watts);
      this.powerTex.needsUpdate = true;
    }
    this.knob.rotation.z = -heat * 1.9;
    this.lampMat.color.set(heat > 0.05 ? 0xff7a3a : 0x9a917f);
  }

  buildPot() {
    const { r, wall, h, base } = POT;
    const pts = [
      [0, 0], [r - 0.03, 0], [r, 0.03], [r, h - 0.03], [r + 0.02, h - 0.008], [r + 0.02, h + 0.012],
      [r - 0.005, h + 0.02], [r - wall, h], [r - wall, base + 0.02], [r - wall - 0.02, base], [0, base],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const glass = glassMaterial({ opacity: 0.05, fresnel: 0.3 });
    this.pot = new THREE.Mesh(new THREE.LatheGeometry(pts, 72), glass);
    this.pot.renderOrder = 3;
    this.potGroup.add(this.pot);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.026, 10, 28), glass);
      ear.rotation.x = Math.PI / 2;
      ear.position.set(s * (r + 0.05), h - 0.14, 0);
      ear.renderOrder = 3;
      this.potGroup.add(ear);
    }
  }

  buildSyrup() {
    const { syrupR, syrupH, base } = POT;
    this.syrupMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.8, clearcoat: 1, clearcoatRoughness: 0.05,
    });
    const side = new THREE.Mesh(new THREE.CylinderGeometry(syrupR, syrupR, syrupH, 64, 1, true), this.syrupMat);
    side.position.y = base + syrupH / 2;
    side.renderOrder = 1;

    this.rippleTex = canvasTexture(rippleNormalCanvas(), { repeat: [2, 2], srgb: false });
    this.topMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff, roughness: 0.08, transparent: true, opacity: 0.8, clearcoat: 1, clearcoatRoughness: 0.03,
      normalMap: this.rippleTex, normalScale: new THREE.Vector2(0.3, 0.3),
    });
    const top = new THREE.Mesh(new THREE.CircleGeometry(syrupR, 64), this.topMat);
    top.rotation.x = -Math.PI / 2;
    top.position.y = SYRUP_Y;
    top.renderOrder = 1;
    this.syrupTopMesh = top;
    this.potGroup.add(side, top);
  }

  buildBubbles() {
    const N = 40;
    this.bubbleMat = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.5, clearcoat: 1 });
    this.bubbleMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), this.bubbleMat, N);
    this.bubbleMesh.renderOrder = 2;
    this.bubbleMesh.frustumCulled = false;
    this.bubbles = [];
    for (let i = 0; i < N; i++) this.bubbles.push({ on: false, x: 0, z: 0, r: 0.03, t: 0, life: 1 });
    this.potGroup.add(this.bubbleMesh);
    this.updateBubbles(0);
  }

  updateBubbles(dt) {
    this.bubbleAcc += this.heat * 14 * dt;
    while (this.bubbleAcc >= 1) {
      this.bubbleAcc -= 1;
      const b = this.bubbles.find((x) => !x.on);
      if (!b) break;
      const a = rand(0, TAU);
      const rr = Math.sqrt(Math.random()) * (POT.syrupR - 0.07);
      b.on = true;
      b.x = Math.cos(a) * rr;
      b.z = Math.sin(a) * rr;
      b.r = rand(0.018, 0.05);
      b.t = 0;
      b.life = rand(0.5, 1.3);
      if (Math.random() < 0.2) sfx.blub();
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    this.bubbles.forEach((b, i) => {
      let k = 0;
      if (b.on) {
        b.t += dt;
        const u = b.t / b.life;
        if (u >= 1) b.on = false;
        else k = u < 0.8 ? ease.outBack(u / 0.8) : 1 - (u - 0.8) / 0.2;
      }
      s.setScalar(Math.max(1e-4, b.r * k));
      p.set(b.x, SYRUP_Y - b.r * 0.35, b.z);
      m.compose(p, q, s);
      this.bubbleMesh.setMatrixAt(i, m);
    });
    this.bubbleMesh.instanceMatrix.needsUpdate = true;
  }

  buildThermometer() {
    const g = new THREE.Group();
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc4121f, roughness: 0.2, clearcoat: 1 });
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.5, 16), glassMaterial({ opacity: 0.08, fresnel: 0.5 }));
    tube.position.y = 0.75;
    tube.renderOrder = 2;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), red);
    this.mercury = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1, 10), red);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.06, 16), goldMaterial());
    cap.position.y = 1.52;
    const plate = new THREE.Mesh(
      new RoundedBoxGeometry(0.16, 1.0, 0.012, 2, 0.005),
      new THREE.MeshStandardMaterial({ color: 0xf7f1e5, roughness: 0.5 }),
    );
    plate.position.set(0, 0.95, -0.03);
    g.add(tube, bulb, this.mercury, cap, plate);
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x1f4d3a });
    for (let i = 0; i <= 20; i++) {
      const long = i % 5 === 0;
      const tick = new THREE.Mesh(new THREE.BoxGeometry(long ? 0.07 : 0.04, 0.006, 0.002), tickMat);
      tick.position.set(long ? -0.03 : -0.045, 0.5 + i * 0.045, -0.023);
      g.add(tick);
    }
    this.readoutCanvas = makeCanvas(256, 128);
    this.readoutTex = canvasTexture(this.readoutCanvas);
    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.28),
      new THREE.MeshBasicMaterial({ map: this.readoutTex, transparent: true, toneMapped: false }),
    );
    screen.position.set(0, 1.72, 0.02);
    g.add(screen);
    g.position.set(-0.42, 0.12, -0.32);
    this.thermo = g;
    this.potGroup.add(g);
  }

  setTemp(t) {
    this.temp = t;
    const k = clamp((t - 60) / 100);
    this.mercury.scale.y = 0.1 + k * 1.2;
    this.mercury.position.y = 0.05 + this.mercury.scale.y / 2;
    const shown = Math.round(t);
    if (shown !== this.shownTemp) {
      this.shownTemp = shown;
      drawReadout(this.readoutCanvas, t);
      this.readoutTex.needsUpdate = true;
    }
  }

  // 糖浆颜色（色轮选出来的）：越浅越透一点
  setSyrupColor(color) {
    this.syrupColor.copy(color);
    const hsl = { h: 0, s: 0, l: 0 };
    color.getHSL(hsl, THREE.SRGBColorSpace);
    const opacity = lerp(0.94, 0.72, clamp((hsl.l - 0.22) / 0.4));
    for (const m of [this.syrupMat, this.topMat]) {
      m.color.copy(color);
      m.opacity = opacity;
    }
    this.bubbleMat.color.copy(color).lerp(WHITE, 0.4);
  }

  update(dt) {
    this.t += dt;
    this.rippleTex.offset.x += dt * 0.035 * (0.4 + this.heat);
    this.rippleTex.offset.y += dt * 0.022 * (0.4 + this.heat);
    this.splash = Math.max(0, this.splash - dt * 1.6);
    const amp = 0.12 + this.heat * 0.5 + this.splash * 1.1;
    this.topMat.normalScale.set(amp, amp);
    this.ringMat.opacity = this.heat * (0.62 + 0.12 * Math.sin(this.t * 5));
    this.syncHeat();
    this.updateBubbles(dt);
  }
}
