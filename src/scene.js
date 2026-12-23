// 舞台：渲染器、相机、灯光、桌布、镜头运动。
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { CLOTHS, weaveBumpCanvas, canvasTexture } from './gfx/textures.js';
import { tween, ease, lerp, clamp } from './core/util.js';

const BG = '#1a0f0a';
// 桌子是有限的一块：参考图里远端桌沿在 z = -3.77，桌布向四周垂下
const TABLE = { x0: -12.5, x1: 15, z0: -3.77, z1: 7.5, drop: 2.3 };
// 桌布格：格宽 1.607、格深 1.533，绿线过 x = x0 + k·w、z = z0 + j·d；贴图一块 = 2×2 格
const CELL = { w: 1.607, d: 1.533, x0: -1.149, z0: -3.098 };
const rad = THREE.MathUtils.degToRad;
const MAIN_ASPECT = 4 / 3; // 参考图构图的宽高比
const ZOOM_MAX = 3.5; // 主画面最多放大到几倍（只放大不缩小：缩到 1 就是参考图构图）
const NEAR_MIN = 0.5; // 近景镜头：最近推近到标准距离的 0.5 倍（放大 2 倍）
const NEAR_MAX = 1.5; // 最远拉远到 1.5 倍；拉回到这个距离时镜头也回到标准构图
const UP = new THREE.Vector3(0, 1, 0);
const ZERO = new THREE.Vector3();

// 桌面 + 四面垂边；贴图坐标按世界坐标算，垂边上的格子接着桌面往下走
function clothGeometry() {
  const { x0, x1, z0, z1, drop } = TABLE;
  const pos = [];
  const uv = [];
  const idx = [];
  const U = (x) => (x - CELL.x0) / (2 * CELL.w);
  const V = (z) => 1 - (z - CELL.z0) / (2 * CELL.d);
  const rip = (t) => 0.07 * Math.sin(t * 1.9) + 0.04 * Math.sin(t * 4.3 + 1.3); // 垂边下摆的波浪
  // 一片网格：fn(u, v) 给出 [x, y, z, 贴图u, 贴图v]；各片都按"朝外"的方向绕
  const sheet = (nu, nv, fn) => {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const v = fn(i / nu, j / nv);
        pos.push(v[0], v[1], v[2]);
        uv.push(v[3], v[4]);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        const b = a + nu + 1;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  };
  sheet(1, 1, (u, v) => [lerp(x0, x1, u), 0, lerp(z0, z1, v), U(lerp(x0, x1, u)), V(lerp(z0, z1, v))]);
  const N = 40;
  sheet(N, 3, (u, v) => {
    const x = lerp(x0, x1, u);
    return [x, -drop * v, z1 + rip(x) * v, U(x), V(z1) - (drop * v) / (2 * CELL.d)];
  });
  sheet(N, 3, (u, v) => {
    const x = lerp(x1, x0, u);
    return [x, -drop * v, z0 - rip(x) * v, U(x), V(z0) + (drop * v) / (2 * CELL.d)];
  });
  sheet(N, 3, (u, v) => {
    const z = lerp(z1, z0, u);
    return [x1 + rip(z + 2) * v, -drop * v, z, U(x1) + (drop * v) / (2 * CELL.w), V(z)];
  });
  sheet(N, 3, (u, v) => {
    const z = lerp(z0, z1, u);
    return [x0 - rip(z + 2) * v, -drop * v, z, U(x0) - (drop * v) / (2 * CELL.w), V(z)];
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BG);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.85;

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 120);
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    // 主光（带阴影）+ 环境补光 + 逆光勾边
    const key = new THREE.DirectionalLight(0xfff0de, 2.3);
    key.position.set(-3.2, 6.5, 4.2);
    key.castShadow = true;
    const mapSize = window.innerWidth < 760 ? 2048 : 4096;
    key.shadow.mapSize.set(mapSize, mapSize);
    const sc = key.shadow.camera;
    sc.left = -7;
    sc.right = 7;
    sc.top = 7;
    sc.bottom = -7;
    sc.near = 1;
    sc.far = 24;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.03;
    key.shadow.radius = 5;
    key.target.position.set(1.2, 0, 0);
    const fill = new THREE.HemisphereLight(0xfff6ea, 0xd8c8b0, 0.5);
    const rim = new THREE.DirectionalLight(0xffffff, 0.6);
    rim.position.set(3, 3.5, -4);
    this.scene.add(key, key.target, fill, rim);

    // 桌布：四套程序化纹样，随时切换
    this.clothCanvases = CLOTHS.map((c) => c.make());
    this.clothTex = this.clothCanvases.map((c, i) => canvasTexture(c, { repeat: CLOTHS[i].tile, aniso: this.maxAniso }));
    this.bumpTex = canvasTexture(weaveBumpCanvas(), { repeat: [(2 * CELL.w) / 0.22, (2 * CELL.d) / 0.22], srgb: false });
    this.tableMat = new THREE.MeshPhysicalMaterial({ bumpMap: this.bumpTex, bumpScale: 0.5, sheenRoughness: 0.5 });
    const table = new THREE.Mesh(clothGeometry(), this.tableMat);
    table.receiveShadow = true;
    this.scene.add(table);

    // 开场是参考图的总览机位；各制作阶段再切到近景
    this.view = { target: new THREE.Vector3(1.27, 0, 0.08), az: 0, el: 33, dist: 20.2, fov: 18.4, shift: 0, side: 0, fit: 1.34, main: 1, sideAuto: true, fitAuto: false };
    this.orbit = { az: 0, el: 0 }; // 右键 / 双指拖出来的视角偏移（度），跨阶段保留
    this.zoom = { z: 1, cx: 0.5, cy: 0.5 }; // 主画面的缩放：倍数 + 放大后画面中心在窗口里的位置（0~1）
    this.dolly = { d: 1, off: new THREE.Vector3() }; // 近景的缩放：镜头距离倍数 + 镜头目标点相对标准机位的偏移
    this.aim = new THREE.Vector3(); // 实际看向的点（标准目标点 + 偏移）
    this.frame = { x: 0, y: 0, w: 1, h: 1 }; // 参考图构图（4:3）在窗口里占的那一块（像素）
    this.shift = 0;
    this.w = 1;
    this.h = 1;
    this.topDock = 0; // 竖屏时顶部引导条占掉的高度（像素）
    this.bottomDock = 0; // 竖屏时底部选项栏占掉的高度（像素）
    this.onView = null; // 镜头参数变化时的回调（fov）
    this.applyCloth(0);
    this.resize();
  }

  // 近景把主体往左让出半个右侧栏（选项栏 + 步骤栏）；竖屏时选项栏在底部，左右居中
  defaultSide() {
    return this.dock > 0 ? this.dock / 2 : 0;
  }

  // 量一下底部选项栏和顶部引导条各占多少高度：竖屏时主体要框在它们中间剩下的可见区域里
  readDocks() {
    if (this.dock > 0) {
      this.topDock = 0;
      this.bottomDock = 0;
      return;
    }
    const box = (id, needText) => {
      const el = document.getElementById(id);
      if (!el || (needText && !el.textContent.trim())) return null;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? r : null;
    };
    const p = box('panel');
    const g = box('guide', true);
    this.bottomDock = p ? Math.max(0, Math.round(this.h - p.top)) : 0;
    this.topDock = g ? Math.max(0, Math.round(g.bottom)) : 0;
  }

  applyCloth(i) {
    const c = CLOTHS[i];
    this.tableMat.map = this.clothTex[i];
    this.tableMat.color.setScalar(c.tint ?? 1);
    this.tableMat.roughness = c.rough;
    this.tableMat.sheen = c.sheen;
    this.tableMat.sheenColor.set(c.sheenColor);
    this.tableMat.specularIntensity = c.spec ?? 1; // 布面压掉镜面反光，免得泛白
  }

  // v: { target:[x,y,z], az, el, dist, fov, shift, side, fit, main }（角度为度；shift 为画面主体上移比例，给底部面板让位；
  // fit 为画面放不下时拉远镜头所按的宽高比；main 为真时锁成参考图构图：铺满窗口、参考图那一块完整入镜，只许缩放和小幅旋转）
  setView(v, dur = 1) {
    const from = { ...this.view, target: this.view.target.clone() };
    // 没有显式给 side / fit 时记成"自动"：横竖屏切换后要按新的屏幕方向重新算，不然主体会偏在一边
    this.view.sideAuto = v.side == null;
    this.view.fitAuto = v.fit == null;
    const to = {
      target: new THREE.Vector3(...v.target),
      az: v.az ?? from.az,
      el: v.el ?? from.el,
      dist: v.dist ?? from.dist,
      fov: v.fov ?? from.fov,
      side: v.side ?? this.defaultSide(),
      fit: v.fit ?? (this.dock > 0 ? 1.25 : 0.82),
      main: v.main ? 1 : 0,
    };
    const fromShift = this.shift;
    // 选项栏在右侧时不用给底部让位，主体居中
    const toShift = (v.shift ?? fromShift) * (this.dock > 0 || v.main ? 0 : 1);
    const fromZoom = { ...this.zoom };
    const fromDolly = { d: this.dolly.d, off: this.dolly.off.clone() };
    return tween(
      dur,
      (k) => {
        const sideTo = this.view.sideAuto ? this.defaultSide() : to.side;
        const fitTo = this.view.fitAuto ? (this.dock > 0 ? 1.25 : 0.82) : to.fit;
        this.view.target.lerpVectors(from.target, to.target, k);
        this.view.az = lerp(from.az, to.az, k);
        this.view.el = lerp(from.el, to.el, k);
        this.view.dist = lerp(from.dist, to.dist, k);
        this.view.fov = lerp(from.fov, to.fov, k);
        this.view.side = lerp(from.side, sideTo, k);
        this.view.fit = lerp(from.fit, fitTo, k);
        this.view.main = lerp(from.main, to.main, k);
        this.shift = lerp(fromShift, toShift, k);
        // 换镜头时缩放归位：主画面的放大、近景的推近拉远都不带到下一个镜头里
        this.zoom.z = lerp(fromZoom.z, 1, k);
        this.zoom.cx = lerp(fromZoom.cx, 0.5, k);
        this.zoom.cy = lerp(fromZoom.cy, 0.5, k);
        this.dolly.d = lerp(fromDolly.d, 1, k);
        this.dolly.off.lerpVectors(fromDolly.off, ZERO, k);
        this.applyCamera();
      },
      ease.inOut,
    );
  }

  // 视角偏移的幅度：主画面只能小幅转（没放大时左右 ±3°、上下 ±2°，放大得越多可以转得越多），近景随意
  clampOrbit() {
    let az = 85;
    let elMin = 6 - this.view.el;
    let elMax = 80 - this.view.el;
    if (this.view.main > 0.5) {
      const k = (this.zoom.z - 1) / (ZOOM_MAX - 1);
      az = lerp(3, 10, k);
      elMin = -lerp(2, 6, k);
      elMax = lerp(2, 6, k);
    }
    this.orbit.az = clamp(this.orbit.az, -az, az);
    this.orbit.el = clamp(this.orbit.el, elMin, elMax);
  }

  // 右键 / 双指拖动：绕当前镜头目标点转（像素 → 度）
  orbitBy(dx, dy) {
    this.orbit.az -= dx * 0.3;
    this.orbit.el += dy * 0.22;
    this.clampOrbit();
    this.applyCamera();
  }

  // 缩放（滚轮 / 双指）：主画面里相机不动，只把整幅画面按 z 倍放大；近景里镜头沿视线推近或拉远
  zoomAt(px, py, factor) {
    if (this.view.main < 0.5) return this.dollyAt(px, py, factor);
    const u = clamp(px / this.w, 0, 1);
    const v = clamp(py / this.h, 0, 1);
    const z0 = this.zoom.z;
    const z1 = clamp(z0 * factor, 1, ZOOM_MAX);
    if (z1 === z0) return;
    const cx = this.zoom.cx + (u - 0.5) / z0;
    const cy = this.zoom.cy + (v - 0.5) / z0;
    this.zoom.z = z1;
    this.zoom.cx = clamp(cx - (u - 0.5) / z1, 0.5 / z1, 1 - 0.5 / z1);
    this.zoom.cy = clamp(cy - (v - 0.5) / z1, 0.5 / z1, 1 - 0.5 / z1);
    this.clampOrbit(); // 缩回参考图构图时，转过的角度也跟着收回来
    this.applyCamera();
  }

  // 近景缩放：factor > 1 推近、< 1 拉远。推近时镜头目标点往指针那边挪，指针下的东西不动；拉远时目标点往标准机位收，
  // 拉回最远时正好回到标准构图
  dollyAt(px, py, factor) {
    const d0 = this.dolly.d;
    const d1 = clamp(d0 / factor, NEAR_MIN, NEAR_MAX);
    if (d1 === d0) return;
    const f = d1 / d0;
    const v = this.view;
    const half = Math.tan(rad(v.fov) / 2);
    const reach = half * (this.w / this.h) * this.baseDist(); // 标准机位下半幅画面有多宽（世界单位）
    if (f < 1) {
      // 指针相对"镜头目标点"的横向偏移（世界单位）：目标点往指针那边挪 (1 - f) 倍，镜头推近后指针下的东西还在原处
      const lx = ((px - (this.w / 2 - v.side)) / (this.w / 2)) * reach;
      const ly = -((py - this.h * (0.5 - this.shift)) / (this.h / 2)) * half * this.baseDist();
      const az = rad(v.az + this.orbit.az);
      const el = rad(clamp(v.el + this.orbit.el, 6, 80));
      const back = new THREE.Vector3(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)); // 视线方向
      const right = new THREE.Vector3().crossVectors(back, UP).normalize();
      const up = new THREE.Vector3().crossVectors(right, back);
      this.dolly.off.addScaledVector(right, (1 - f) * lx).addScaledVector(up, (1 - f) * ly);
    } else {
      this.dolly.off.multiplyScalar(1 / f);
    }
    // 推得越近可以偏得越多，拉得越远越往回收；拉到最远时偏移归零
    const limit = 0.8 * reach * ((NEAR_MAX - d1) / (NEAR_MAX - NEAR_MIN));
    if (this.dolly.off.length() > limit) this.dolly.off.setLength(limit);
    this.dolly.d = d1;
    this.applyCamera();
  }

  resetOrbit() {
    const from = { ...this.orbit, ...this.zoom, d: this.dolly.d, off: this.dolly.off.clone() };
    return tween(
      0.45,
      (k) => {
        this.orbit.az = lerp(from.az, 0, k);
        this.orbit.el = lerp(from.el, 0, k);
        this.zoom.z = lerp(from.z, 1, k);
        this.zoom.cx = lerp(from.cx, 0.5, k);
        this.zoom.cy = lerp(from.cy, 0.5, k);
        this.dolly.d = lerp(from.d, 1, k);
        this.dolly.off.lerpVectors(from.off, ZERO, k);
        this.applyCamera();
      },
      ease.inOut,
    );
  }

  get orbiting() {
    return (
      Math.abs(this.orbit.az) > 0.01 ||
      Math.abs(this.orbit.el) > 0.01 ||
      Math.abs(this.zoom.z - 1) > 0.005 ||
      Math.abs(this.dolly.d - 1) > 0.005 ||
      this.dolly.off.lengthSq() > 1e-6
    );
  }

  // 参考图构图（4:3）在窗口里的位置：整个窗口都是画面，参考图那一块居中；竖屏时略偏上，给底部面板让位
  updateFrame() {
    const f = this.frame;
    if (this.w / this.h >= MAIN_ASPECT) {
      f.w = this.h * MAIN_ASPECT;
      f.h = this.h;
      f.x = (this.w - f.w) / 2;
      f.y = 0;
    } else {
      f.w = this.w;
      f.h = this.w / MAIN_ASPECT;
      f.x = 0;
      f.y = (this.h - f.h) / 2 - Math.min(48, (this.h - f.h) * 0.2);
    }
  }

  // 近景的镜头距离：画面放不下时拉远，保证横向放得下；竖屏时还要保证主体放得进选项栏上方的可见区域
  baseDist() {
    const free = (this.w - this.dock) / this.h; // 右侧栏以外的宽高比
    const d = this.view.dist * Math.max(1, this.view.fit / free);
    if (this.dock > 0) return d;
    const freeH = Math.max(140, this.h - this.topDock - this.bottomDock);
    return d * Math.min(1.8, Math.max(1, (0.68 * this.h) / freeH));
  }

  applyCamera() {
    const v = this.view;
    const k = v.main; // 0 = 铺满窗口（近景），1 = 锁成参考图构图（主画面）
    const f = this.frame;
    const z = this.zoom.z;
    const aspect = this.w / this.h;
    // 主画面按参考图那一块的高度换算视角：参考图构图始终完整落在窗口里，窗口多出来的部分接着往外画
    const half = Math.tan(rad(v.fov) / 2) * lerp(1, this.h / f.h, k);
    const dist = lerp(this.baseDist() * this.dolly.d, v.dist, k);
    const az = rad(v.az + this.orbit.az);
    const el = rad(clamp(v.el + this.orbit.el, 6, 80));
    const t = this.aim.copy(v.target).add(this.dolly.off);
    this.camera.position.set(
      t.x + Math.sin(az) * Math.cos(el) * dist,
      t.y + Math.sin(el) * dist,
      t.z + Math.cos(az) * Math.cos(el) * dist,
    );
    this.camera.lookAt(t);
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(half));
    this.camera.aspect = aspect;
    // 放大：整幅画面按 z 倍放大，窗口里只露出以 (cx, cy) 为中心、1/z 大小的一块；相机位置不动
    const full = lerp(1, z, k);
    const ox = this.zoom.cx * this.w * z - this.w / 2;
    const oy = this.zoom.cy * this.h * z - this.h / 2;
    // 竖屏近景：主体至少挪到选项栏和引导条之间的中点，而不是固定上移一小截
    const bottomDock = this.dock > 0 ? 0 : this.bottomDock;
    const topDock = this.dock > 0 ? 0 : this.topDock;
    const shiftPx = this.dock > 0 ? 0 : Math.max(v.shift * this.h, (bottomDock - topDock) * 0.46);
    this.camera.setViewOffset(this.w * full, this.h * full, lerp(v.side, ox, k), lerp(shiftPx, oy, k), this.w, this.h);
    this.camera.updateProjectionMatrix();
    if (this.onView) this.onView(this.camera.fov);
  }

  // 刘海屏横握时右边被系统占用一截：量一下有多少像素
  safeRight() {
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;right:0;bottom:0;width:var(--safe-right);height:0;visibility:hidden;pointer-events:none';
    document.body.appendChild(el);
    const w = el.getBoundingClientRect().width;
    el.remove();
    return w;
  }

  resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    // 右侧栏总宽（CSS 给出）；刘海屏横握时右边被系统占掉的那截也算进去，主体才不会被挤到选项栏底下
    this.dock = (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock')) || 0) + this.safeRight();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.w, this.h, false);
    this.updateFrame();
    this.readDocks();
    // 横竖屏切换后，自动的让位和宽高比按新方向重算
    if (this.view.sideAuto) this.view.side = this.defaultSide();
    if (this.view.fitAuto) this.view.fit = this.dock > 0 ? 1.25 : 0.82;
    this.applyCamera();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
