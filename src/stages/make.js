// 制作阶段：选桌布 → 选苹果 → 熬糖 → 插棍 → 裹糖 → 分支 →（整颗路径）装饰整颗。
import * as THREE from 'three';
import { ui, ColorWheel } from '../ui.js';
import { sfx } from '../core/audio.js';
import { tween, ease, lerp, makeCanvas, TAU } from '../core/util.js';
import { POS, POT, APPLE } from '../config.js';
import { CLOTHS } from '../gfx/textures.js';
import { APPLES } from '../data/apples.js';
import { SPRINKLE_TYPES } from '../props/sprinkles.js';
import { STAND_TOP } from '../props/tools.js';
import { PROP_CIRCLES, pushOut } from '../props/room.js';
import { createPresetStickers } from '../diy/stickers.js';
import { pickPhoto } from '../diy/photo.js';
import { AppleDecal } from '../diy/appleDecal.js';

const STICK_LIFT = 0.25; // 棍子悬在苹果上方的高度
const HOVER = 0.48; // 蘸好糖后，苹果悬在液面上方多高
const REST = -APPLE.yBottom; // 苹果中心离台面的高度
const STICK_HALF = 0.75; // 棍子半长
// 近景里怎么缩放镜头、怎么转苹果：触屏和鼠标的说法不一样
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const VIEW_HINT = TOUCH
  ? '双指捏合拉近拉远镜头，双指拖动空白处转视角。'
  : '滚轮拉近拉远镜头，按住 Shift 滚轮转苹果；转视角：按住左键拖动空白处，或点左下角方向键（键盘方向键也行）。';

export function typeChips(g) {
  return SPRINKLE_TYPES.map(
    (t) => `<button class="chip${t.id === g.state.sprinkleType ? ' on' : ''}" data-type="${t.id}">${t.name}</button>`,
  ).join('');
}

export function bindTypeChips(g) {
  ui.all('[data-type]').forEach((b) =>
    b.addEventListener('click', () => {
      g.state.sprinkleType = b.dataset.type;
      ui.all('[data-type]').forEach((x) => x.classList.toggle('on', x === b));
      sfx.tick();
    }),
  );
}

// 苹果上的命中点 → 撒糖粒
function dropOnApple(g) {
  const hit = g.pick([g.apple.shell], false);
  if (!hit) return;
  const n = hit.face.normal.clone().transformDirection(g.apple.shell.matrixWorld);
  if (g.sprinkleAt(hit.point, n)) {
    g.shaker.visible = true;
    g.shaker.position.copy(hit.point).add(new THREE.Vector3(0.05, 0.5, 0.1));
  }
}

// (x, z) 处台面的高度：案板 / 炉子 / 桌面
function surfaceY(x, z) {
  if (Math.hypot(x - POS.board[0], z - POS.board[2]) < 0.84) return POS.boardH;
  if (Math.abs(x - POS.pot[0]) < 1 && Math.abs(z - POS.pot[2]) < 1) return POT.stoveH;
  return 0;
}

// 拖动苹果时的落点限制：不出桌面、不压摆件，过锅沿时自动抬高
function constrain(g, v) {
  const pot = g.cook.potWorld();
  v.x = Math.min(4.3, Math.max(-2.0, v.x));
  v.z = Math.min(4.4, Math.max(-2.2, v.z));
  for (const [x, z, r] of PROP_CIRCLES) pushOut(v, x, z, r + APPLE.R + 0.05);
  let floor = surfaceY(v.x, v.z) + REST;
  if (Math.hypot(v.x - pot.x, v.z - pot.z) < POT.r + APPLE.R + 0.04) floor = Math.max(floor, pot.y + POT.h + REST + 0.05);
  v.y = Math.min(3.2, Math.max(floor, v.y));
}

const ZERO = new THREE.Vector3();
// 装饰整颗时的五个选项
const WHOLE_TABS = [
  { v: 'sprinkle', name: '撒糖粒' },
  { v: 'bow', name: '蝴蝶结' },
  { v: 'sticker', name: '贴纸' },
  { v: 'photo', name: '照片' },
  { v: 'carve', name: '刻字' },
];

// 射线和竖直圆柱（锅）求交：返回进去、穿出两个点的参数 t，没碰到返回 null
function rayCylinder(o, d, cx, cz, r) {
  const ox = o.x - cx;
  const oz = o.z - cz;
  const a = d.x * d.x + d.z * d.z;
  if (a < 1e-9) return null;
  const b = ox * d.x + oz * d.z;
  const c = ox * ox + oz * oz - r * r;
  const disc = b * b - a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  return [(-b - s) / a, (-b + s) / a];
}

// 射线和盒子（电磁炉）求交：返回进去那一点的参数 t、所在的面（axis）和外法线方向（sign）
function rayBox(o, d, min, max) {
  let t0 = 0;
  let t1 = Infinity;
  let axis = '';
  let sign = 0;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < min[k] || o[k] > max[k]) return null;
      continue;
    }
    let ta = (min[k] - o[k]) / d[k];
    let tb = (max[k] - o[k]) / d[k];
    let s = -1;
    if (ta > tb) {
      const tmp = ta;
      ta = tb;
      tb = tmp;
      s = 1;
    }
    if (ta > t0) {
      t0 = ta;
      axis = k;
      sign = s;
    }
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return { t: t0, axis, sign };
}

// 裹糖时拖苹果的落点：看指针射线最先碰到的是哪个面——糖浆、锅壁、电磁炉、案板还是桌面，
// 苹果就落在那个面上。指针指着哪儿，苹果就跟到哪儿，不会只在一个竖直面里上下滑
function coatPoint(g, e, off, out) {
  const pot = g.cook.potWorld();
  g.setPointer(e);
  g.raycaster.setFromCamera(g.pointer, g.camera);
  const o = g.raycaster.ray.origin;
  const d = g.raycaster.ray.direction;
  const top = pot.y + POT.base + POT.syrupH; // 糖浆面
  const rim = pot.y + POT.h; // 锅沿
  const R = POT.r + APPLE.R + 0.04; // 苹果贴着锅壁时，中心离锅心的距离
  const plane = (y) => (d.y < -1e-6 ? (y - o.y) / d.y : -1);
  const at = (t) => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });
  let best = null;
  const take = (t, fn) => {
    if (t > 0 && (!best || t < best.t)) best = { t, fn };
  };

  // 搭在朝镜头这一侧锅沿上的落点（x 方向跟着指针走）
  const frontRim = (x) => out.set(x, rim + REST + 0.05, pot.z + Math.sqrt(Math.max(0, R * R - (x - pot.x) ** 2)));

  // 锅：先看从锅壁外侧进去的那一点
  const cyl = rayCylinder(o, d, pot.x, pot.z, POT.r);
  if (cyl) {
    const p1 = at(cyl[0]);
    // 锅壁是透明的：顺着射线往里看，看到糖浆就悬在糖浆上
    const ts = plane(top);
    const ps = ts > 0 ? at(ts) : null;
    const k = ps ? Math.hypot(ps.x - pot.x, ps.z - pot.z) : Infinity;
    // 从锅口上方往里看时，落到后壁后面一点也算指着锅口
    const over = k < POT.r || (p1.y > rim && k < POT.r + 0.5);
    if (p1.y >= pot.y && over) {
      take(ts, () => {
        // 收到锅口里面，免得苹果身子卡进锅沿
        const m = Math.min(1, (POT.r - APPLE.R) / Math.max(k, 1e-6));
        out.set(pot.x + (ps.x - pot.x) * m, top + HOVER, pot.z + (ps.z - pot.z) * m);
      });
    } else if (p1.y >= pot.y && p1.y <= rim) {
      // 只看到锅壁下半截：苹果搭在朝镜头这一侧的锅沿上
      take(cyl[0], () => frontRim(p1.x));
    } else if (p1.y > rim) {
      // 从锅口上方看过去、只看到后壁：苹果搭在后锅沿上
      const p2 = at(cyl[1]);
      if (p2.y >= top && p2.y <= rim) {
        const dz = Math.sqrt(Math.max(0, R * R - (p2.x - pot.x) ** 2));
        take(cyl[1], () => out.set(p2.x, rim + REST + 0.05, pot.z - dz));
      }
    }
  }

  // 电磁炉：一个盒子，顶面可以放苹果，侧面只能贴着站
  const box = rayBox(o, d, { x: pot.x - 1, y: 0, z: pot.z - 1 }, { x: pot.x + 1, y: POT.stoveH, z: pot.z + 1 });
  if (box) {
    const p = at(box.t);
    const out1 = 1 + APPLE.R + 0.05;
    if (box.axis === 'y') {
      // 台面上紧挨着锅的那一圈：和锅壁一样，搭到锅沿上，免得苹果身子压进锅壁
      const near = Math.hypot(p.x - pot.x, p.z - pot.z) < R;
      take(box.t, () => (near ? frontRim(p.x) : out.set(p.x, POT.stoveH + REST, p.z)));
    } else if (box.axis === 'z') take(box.t, () => out.set(p.x, REST, pot.z + out1));
    else take(box.t, () => out.set(pot.x + box.sign * out1, REST, p.z));
  }

  // 案板
  const tb = plane(POS.boardH);
  if (tb > 0) {
    const p = at(tb);
    if (Math.hypot(p.x - POS.board[0], p.z - POS.board[2]) < 0.84) take(tb, () => out.set(p.x, POS.boardH + REST, p.z));
  }

  // 桌面
  const tt = plane(0);
  if (tt > 0) {
    const p = at(tt);
    const out1 = 1 + APPLE.R + 0.05;
    take(tt, () => {
      // 桌面上的落点不能压进电磁炉
      const near = Math.abs(p.x - pot.x) < out1 && Math.abs(p.z - pot.z) < out1;
      out.set(p.x, REST, near ? pot.z + out1 : p.z);
    });
  }

  if (!best) return null;
  best.fn();
  out.x += off.x;
  out.y += off.y;
  out.z += off.z;
  return out;
}

export function makeStages() {
  return {
    // ---------- 0 · 选桌布 ----------
    cloth: {
      async enter(g) {
        g.busy = true;
        g.setStep('cloth');
        ui.guide('');
        const sw = CLOTHS.map(
          (c, i) =>
            `<button class="swatch${i === g.state.cloth ? ' on' : ''}" data-i="${i}" aria-label="${c.name}" style="background-image:url(${g.stage.clothCanvases[i].toDataURL('image/jpeg', 0.85)})"></button>`,
        ).join('');
        // 面板压成一行：总览画面要尽量露出来
        ui.setPanel(
          `<div class="cloth-row"><div class="swatches">${sw}</div><div class="cloth-foot"><div class="swatch-name" id="cloth-name">${CLOTHS[g.state.cloth].name}</div>` +
            `<button class="btn primary" id="go">开始制作</button></div></div>` +
            `<p class="hint">${TOUCH ? '双指捏合缩放 · 双指拖动空白处转视角' : '滚轮或双指缩放 · 左键拖动空白处、左下角方向键或键盘方向键小幅转视角'}</p>`,
        );
        ui.all('.swatch').forEach((b) =>
          b.addEventListener('click', () => {
            const i = Number(b.dataset.i);
            g.setCloth(i);
            sfx.pop();
            ui.all('.swatch').forEach((x) => x.classList.toggle('on', x === b));
            document.getElementById('cloth-name').textContent = CLOTHS[i].name;
          }),
        );
        ui.on('#go', 'click', () => {
          sfx.ding();
          g.goto('apple');
        });
        // 总览：和参考图同一个机位（fov 18.4°、俯角 33°），锁成 4:3 取景框；锅、苹果操作台和杯子都摆在桌面上
        g.setTools(true);
        g.cup.group.visible = true;
        await g.stage.setView({ target: [1.27, 0, 0.08], az: 0, el: 33, dist: 20.2, fov: 18.4, shift: 0, side: 0, fit: 1.34, main: true }, 0.01);
      },
    },

    // ---------- 1 · 选苹果 ----------
    apple: {
      async enter(g) {
        g.busy = true;
        g.setStep('apple');
        ui.guide('');
        const name = (id) => APPLES.find((a) => a.id === id).name;
        const sw = APPLES.map(
          (a) =>
            `<button class="swatch apple-swatch${a.id === g.state.apple ? ' on' : ''}" data-id="${a.id}" aria-label="${a.name}" style="background-image:url(${a.img})"></button>`,
        ).join('');
        ui.setPanel(
          `<div class="cloth-row"><div class="swatches">${sw}</div><div class="swatch-name" id="apple-name">${name(g.state.apple)}</div>` +
            `<button class="btn primary" id="go">下一步：熬糖</button></div>` +
            `<p class="hint">${VIEW_HINT}</p>`,
        );
        ui.all('.swatch').forEach((b) =>
          b.addEventListener('click', () => {
            const id = b.dataset.id;
            if (id === g.state.apple) return;
            g.setApple(id);
            sfx.pop();
            ui.all('.swatch').forEach((x) => x.classList.toggle('on', x === b));
            document.getElementById('apple-name').textContent = name(id);
            // 换好了轻轻弹一下
            tween(0.36, (k) => g.apple.group.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.12), ease.linear);
          }),
        );
        ui.on('#go', 'click', () => {
          sfx.ding();
          g.goto('boil');
        });
        // 镜头推到案板上的苹果：换了品种一眼就能看出来
        g.setTools(true);
        g.cup.group.visible = true;
        await g.stage.setView({ target: [POS.board[0], 0.45, POS.board[2]], az: 0, el: 20, dist: 6.4, shift: 0.1 }, 0.9);
      },
    },

    // ---------- 1 · 熬糖 ----------
    boil: {
      async enter(g) {
        g.busy = true;
        g.setStep('boil');
        ui.guide('在色轮上选糖浆的颜色');
        const s = g.state.syrup;
        ui.setPanel(
          `<div class="wheel-row"><canvas id="wheel" width="240" height="240"></canvas>` +
            `<div class="wheel-side"><p class="status"><i class="syrup-dot" id="syrup-dot"></i><span id="boil-status"></span></p>` +
            `<div class="range-row"><span>深浅</span><input type="range" id="depth" min="0.24" max="0.6" step="0.01" value="${s.l}"></div>` +
            `<p class="hint">糖浆会慢慢熬到 151°C。颜色随时可以换，锅也能拖着挪个位置。</p></div></div>` +
            `<button class="btn primary block" id="go" disabled>下一步：插棍</button>`,
        );
        ui.on('#go', 'click', () => g.goto('stick'));
        const dot = document.getElementById('syrup-dot');
        const show = (hsl) => {
          g.setSyrupColor(hsl);
          dot.style.background = `hsl(${hsl.h}, ${hsl.s * 100}%, ${hsl.l * 100}%)`;
        };
        const wheel = new ColorWheel(document.getElementById('wheel'), s, show);
        const depth = document.getElementById('depth');
        depth.addEventListener('input', () => wheel.setLightness(Number(depth.value)));
        show(s);
        // 工具在总览里已经摆好了，这里只管加热
        g.setTools(true);
        g.cook.heat = 0.25;
        sfx.boil(true);
        tween(8, (k) => {
          g.cook.setTemp(lerp(95, 151, k));
          g.cook.heat = lerp(0.25, 1, k);
        }, ease.out);
        await g.stage.setView({ target: [POS.pot[0] + 0.45, 1.0, POS.pot[2]], az: -8, el: 25, dist: 7.9, shift: 0.1 }, 1.1);
      },
      update(g) {
        const el = document.getElementById('boil-status');
        if (el) el.textContent = `糖浆 ${Math.round(g.cook.temp)}°C · ${g.cook.temp >= 150 ? '熬好了' : '加热中'}`;
        const go = document.getElementById('go');
        if (go) go.disabled = g.cook.temp < 150;
      },
      exit() {
        sfx.boil(false);
      },
    },

    // ---------- 2 · 插棍 ----------
    stick: {
      async enter(g) {
        g.busy = true;
        g.setStep('stick');
        ui.guide('点一下棍子，就插进苹果里');
        ui.setPanel(
          `<button class="btn primary block big" id="go" disabled>下一步：裹糖</button>` +
            `<p class="hint">苹果可以在案板上拖着挪；${VIEW_HINT}</p>`,
        );
        ui.on('#go', 'click', () => g.goto('coat'));
        this.done = false;
        this.drag = null;
        // 棍子从苹果里取出来，竖直悬在苹果正上方：点一下就插下去
        const st = g.apple.stick;
        g.scene.attach(st);
        st.visible = true;
        st.rotation.set(0, 0, 0);
        this.home = new THREE.Vector3(POS.board[0], 1.45, POS.board[2]);
        this.restY = this.home.y;
        st.position.copy(this.home);
        await g.stage.setView({ target: [POS.board[0], 1.1, POS.board[2]], az: 0, el: 16, dist: 6.8, shift: 0.1 }, 1.0);
      },
      update(g, dt, t) {
        if (g.busy || this.drag || this.done) return;
        g.apple.stick.position.y = this.restY + Math.sin(t * 2.6) * 0.035;
      },
      onDown(g, e) {
        if (g.busy) return true;
        const a = g.apple;
        const hit = g.pick([a.stick, a.skin], true);
        if (!hit) return; // 没按到苹果或棍子：交回给游戏，按住左键拖动就是转视角
        if (hit.object === a.stick || hit.object.parent === a.stick) {
          // 棍子（含外面那圈看不见的点击范围）：点一下就插进去
          if (!this.done) this.insert(g);
          return true;
        }
        if (this.done) {
          // 插稳了：直接拖苹果就进入裹糖，不用点按钮
          g.canvas.setPointerCapture(e.pointerId);
          g.carry = true;
          g.goto('coat');
          return true;
        }
        // 苹果：在案板面上拖
        const y = a.group.position.y;
        const p = g.planePoint(e, y);
        if (!p) return;
        this.drag = { y, off: a.group.position.clone().sub(p) };
        g.canvas.setPointerCapture(e.pointerId);
        return true;
      },
      onMove(g, e) {
        const d = this.drag;
        if (!d || g.busy) return;
        const p = g.planePoint(e, d.y);
        if (!p) return;
        let x = p.x + d.off.x;
        let z = p.z + d.off.z;
        const dx = x - POS.board[0];
        const dz = z - POS.board[2];
        const r = Math.hypot(dx, dz);
        if (r > 0.45) {
          x = POS.board[0] + (dx / r) * 0.45;
          z = POS.board[2] + (dz / r) * 0.45;
        }
        g.apple.group.position.x = x;
        g.apple.group.position.z = z;
      },
      onUp() {
        this.drag = null;
      },
      onCancel() {
        this.drag = null; // 留在原地
      },
      async insert(g) {
        g.busy = true;
        const a = g.apple;
        const st = a.stick;
        // 先对到苹果正上方
        const from = st.position.clone();
        const to = a.group.localToWorld(new THREE.Vector3(0, a.stickIn + STICK_HALF + STICK_LIFT, 0));
        await tween(0.3, (k) => st.position.lerpVectors(from, to, k), ease.inOut);
        a.group.attach(st);
        st.position.set(0, a.stickIn + STICK_HALF + STICK_LIFT, 0);
        st.rotation.set(0, 0, 0);
        // 插进去
        await tween(0.26, (k) => a.setStickLift(STICK_LIFT * (1 - k)), ease.in);
        a.stem.visible = false;
        sfx.thud();
        sfx.pop();
        // 晃一晃，再扶正
        const ry = a.group.rotation.y;
        await tween(
          0.9,
          (k, raw) => {
            const amp = 0.16 * (1 - raw);
            a.group.rotation.z = Math.sin(raw * 22) * amp;
            a.group.rotation.x = Math.cos(raw * 19) * amp * 0.6;
          },
          ease.linear,
        );
        a.group.rotation.set(0, ry, 0);
        this.done = true;
        ui.guide('插稳了，直接拖苹果去裹糖');
        const go = document.getElementById('go');
        if (go) go.disabled = false;
        g.busy = false;
      },
    },

    // ---------- 3 · 裹糖 ----------
    coat: {
      async enter(g) {
        g.busy = true;
        g.setStep('coat');
        ui.guide('把苹果拖进锅里，裹一圈糖浆');
        ui.setPanel(
          `<button class="btn primary block big" id="go" disabled>下一步</button>` +
            `<p class="hint">拖到锅口上方，它会自己沉下去滚一圈；裹好后再拖回木垫板。</p>`,
        );
        ui.on('#go', 'click', () => g.goto('branch'));
        this.phase = 'raw'; // raw → dipping → dipped → done
        this.drag = null;
        if (g.carry) {
          // 从插棍阶段直接拖过来的：按着不放就接着拖
          g.carry = false;
          this.startDrag(g);
        }
        // 锅和案板都要在画面里：镜头对准两者之间、略偏案板一侧（案板离镜头近，不让它的前沿出画）
        await g.stage.setView(
          { target: [(POS.pot[0] + POS.board[0]) / 2 - 0.1, 0.95, POS.board[2] * 0.8], az: 0, el: 20, dist: 8.4, shift: 0.1 },
          1.0,
        );
      },
      onDown(g, e) {
        if (g.busy || this.phase === 'dipping') return true;
        const a = g.apple.group;
        if (!g.pick([a], true)) return; // 没按到苹果：交回给游戏，按住左键拖动就是转视角
        g.canvas.setPointerCapture(e.pointerId);
        if (this.phase === 'done') {
          this.phase = 'dipped'; // 又拿起来了：得重新放回木垫板
          const go = document.getElementById('go');
          if (go) go.disabled = true;
        }
        this.startDrag(g);
        return true;
      },
      // 记下抓的时候苹果离落点有多远，后面随拖动慢慢并到落点上：抓着苹果哪儿都不会跳
      startDrag(g) {
        const a = g.apple.group;
        const e = g.lastE;
        const p = e ? coatPoint(g, e, ZERO, new THREE.Vector3()) : null;
        this.drag = {
          off: p ? a.position.clone().sub(p) : new THREE.Vector3(),
          target: a.position.clone(),
          px: e ? e.clientX : 0,
          py: e ? e.clientY : 0,
        };
      },
      update(g, dt, t) {
        const a = g.apple.group;
        if (this.drag) {
          // 每帧按当前相机和指针重算落点：视角在动的时候也跟手
          const d = this.drag;
          const e = g.lastE;
          if (e && coatPoint(g, e, d.off, d.target)) {
            constrain(g, d.target);
            // 偏差随拖动并掉：拖到哪儿，苹果就稳稳落在指针指着的那个面上
            const moved = Math.hypot(e.clientX - d.px, e.clientY - d.py);
            d.off.multiplyScalar(Math.exp(-moved / 120));
            d.px = e.clientX;
            d.py = e.clientY;
          }
          a.position.lerp(d.target, 1 - Math.exp(-dt * 20));
          if (this.phase === 'raw' && !g.busy) {
            // 拖进锅口：自动下锅
            const pot = g.cook.potWorld();
            if (Math.hypot(a.position.x - pot.x, a.position.z - pot.z) < POT.syrupR - 0.12) this.dip(g);
          }
        } else if (this.phase === 'dipped' && !g.busy) {
          // 悬在锅上方轻轻浮动
          const pot = g.cook.potWorld();
          const top = pot.y + POT.base + POT.syrupH;
          const to = new THREE.Vector3(pot.x, top + HOVER + Math.sin(t * 2.4) * 0.03, pot.z);
          a.position.lerp(to, 1 - Math.exp(-dt * 10));
        }
      },
      async onUp(g) {
        const d = this.drag;
        this.drag = null;
        if (!d || g.busy) return;
        const a = g.apple.group;
        const pot = g.cook.potWorld();
        if (this.phase === 'raw') {
          if (Math.hypot(a.position.x - pot.x, a.position.z - pot.z) < POT.r + APPLE.R + 0.04) {
            this.dip(g); // 悬在锅口上方松手：直接下锅
            return;
          }
          // 落在下面的台面上
          g.busy = true;
          const from = a.position.clone();
          const to = new THREE.Vector3(from.x, surfaceY(from.x, from.z) + REST, from.z);
          await tween(0.25, (k) => a.position.lerpVectors(from, to, k), ease.in);
          sfx.thud();
          g.busy = false;
          return;
        }
        if (this.phase !== 'dipped') return;
        const from = a.position.clone();
        if (Math.hypot(from.x - POS.board[0], from.z - POS.board[2]) >= 0.84) return; // 没到案板：回到锅上方
        g.busy = true;
        await tween(
          0.45,
          (k) => {
            a.position.lerpVectors(from, g.appleHome, k);
            a.position.y += Math.sin(k * Math.PI) * 0.2;
          },
          ease.inOut,
        );
        sfx.thud();
        sfx.ding();
        this.phase = 'done';
        ui.guide('裹好啦，亮得能照人');
        const go = document.getElementById('go');
        if (go) go.disabled = false;
        g.busy = false;
      },
      onCancel(g) {
        if (this.drag) this.onUp(g);
      },
      // 下锅、滚一圈、提起来冷却
      async dip(g) {
        g.busy = true;
        this.drag = null;
        this.phase = 'dipping';
        ui.guide('裹糖中…');
        const a = g.apple.group;
        const pot = g.cook.potWorld();
        const top = pot.y + POT.base + POT.syrupH;
        const yIn = top - 0.08;
        const ry = a.rotation.y;
        const p0 = a.position.clone();
        await tween(
          0.6,
          (k) => {
            a.position.set(lerp(p0.x, pot.x, k), lerp(p0.y, yIn, k), lerp(p0.z, pot.z, k));
            a.rotation.z = Math.sin(k * Math.PI) * -0.2;
          },
          ease.inOut,
        );
        a.rotation.z = 0;
        sfx.drip();
        await tween(
          2.4,
          (k) => {
            a.rotation.y = ry + k * TAU * 2;
            g.cook.splash = Math.max(g.cook.splash, 0.5);
          },
          ease.inOut,
        );
        // 提起：糖壳出现，先是雾面
        g.apple.setCoat(0.02);
        const hover = new THREE.Vector3(pot.x, top + HOVER, pot.z);
        const p1 = a.position.clone();
        await tween(0.8, (k) => a.position.lerpVectors(p1, hover, k), ease.inOut);
        g.fallDrops(new THREE.Vector3(a.position.x, a.position.y - 0.3, a.position.z), top, 5);
        // 冷却：雾面 → 镜面高光
        await tween(
          1.7,
          (k) => {
            g.apple.setCoat(0.02 + 0.98 * k);
            a.rotation.y = ry + TAU * 2 + k * TAU;
          },
          ease.out,
        );
        a.rotation.y = ry + TAU * 2;
        this.phase = 'dipped';
        sfx.ding();
        ui.guide('裹好啦，把它拖回木垫板');
        g.busy = false;
      },
    },

    // ---------- 4 · 分支 ----------
    branch: {
      async enter(g) {
        g.busy = true;
        g.setStep('deco');
        ui.guide('裹好啦！想怎么收尾？');
        let pick = g.state.path === 'cup' ? 'cup' : 'whole';
        const hint = () => {
          const el = document.getElementById('branch-hint');
          if (el) el.textContent = pick === 'whole' ? '撒糖粒 · 系蝴蝶结' : '切块 · 装杯 · 挤奶油 · 撒糖粒';
        };
        ui.setPanel(
          ui.seg([{ v: 'whole', name: '直接装饰整颗' }, { v: 'cup', name: '继续装杯' }], pick) +
            `<p class="hint" id="branch-hint"></p>` +
            `<button class="btn primary block big" id="go">下一步</button>`,
        );
        hint();
        ui.bindSeg((v) => {
          pick = v;
          g.state.path = v;
          sfx.pop();
          hint();
          g.setStep('deco');
        });
        ui.on('#go', 'click', () => {
          sfx.ding();
          g.goto(pick === 'whole' ? 'whole' : 'cut');
        });
        g.cook.heat = 0.12;
        await g.stage.setView({ target: [POS.board[0], 1.15, POS.board[2]], az: 0, el: 14, dist: 5.6, shift: 0.1 }, 1.0);
      },
    },

    // ---------- 5A · 装饰整颗 ----------
    whole: {
      async enter(g) {
        g.busy = true;
        g.setStep('deco');
        ui.guide('撒糖粒、系蝴蝶结、贴贴纸、刻字，随你发挥');
        const a = g.apple.group;
        const y0 = a.position.y;
        g.stand.visible = true;
        g.stand.scale.setScalar(0.001);
        a.attach(g.sprinkles.group); // 糖粒跟着苹果一起转
        if (!g.presets) g.presets = await createPresetStickers();
        if (!g.appleDecal) {
          // 贴在糖壳外面的装饰层：贴纸、照片、刻字都画在它上面
          g.appleDecal = new AppleDecal(g.stage.maxAniso);
          g.apple.body.add(g.appleDecal.front);
        }
        await Promise.all([
          tween(0.8, (k) => (a.position.y = y0 + Math.sin(k * Math.PI) * 0.5 + k * (STAND_TOP - POS.boardH)), ease.inOut),
          tween(0.6, (k) => g.stand.scale.setScalar(Math.max(0.001, k)), ease.outBack),
          tween(0.8, (k) => g.cook.group.scale.setScalar(Math.max(0.001, 1 - k)), ease.in), // 炉子和锅原地收起（左边有摆件，滑不过去）
          tween(0.8, (k) => g.board.scale.setScalar(Math.max(0.001, 1 - k)), ease.in),
          tween(0.8, (k) => g.cup.group.scale.setScalar(Math.max(0.001, 1 - k)), ease.in), // 这一支只装饰整颗苹果，杯子也收起来
        ]);
        g.cook.group.visible = false;
        g.board.visible = false;
        g.cup.group.visible = false;
        g.appleShadow.visible = false;

        Object.assign(this, { tab: 'sprinkle', armed: -1, sel: -1, size: 0.22, rot: 0, photo: null, drag: null, preview: -1, trayDrag: null, carving: false, pen: 0.02, bow: '', wheel: null, spin: null }); // 笔画默认用滑杆最小值
        if (!this.ghost) {
          this.ghost = document.createElement('div');
          this.ghost.className = 'drag-ghost';
          this.ghost.hidden = true;
          document.body.appendChild(this.ghost);
        }
        ui.setPanel(
          ui.seg(WHOLE_TABS, this.tab) +
            `<div id="whole-body"></div>` +
            `<div class="row" style="margin-top:10px"><button class="btn ghost sm" id="l">左转</button><button class="btn ghost sm" id="r">右转</button>` +
            `<button class="btn primary grow" id="go">写贺卡 →</button></div>`,
        );
        ui.bindSeg((v) => {
          if (this.tab === v) return;
          this.tab = v;
          this.armed = -1;
          this.sel = -1;
          sfx.tick();
          this.render(g);
        });
        // 左转 / 右转：一次转 45°，转到背面去装饰
        const turn = (dir) => {
          g.spin = 0;
          const from = g.apple.group.rotation.y;
          tween(0.35, (k) => (g.apple.group.rotation.y = from + dir * (Math.PI / 4) * k), ease.inOut);
          sfx.tick();
        };
        ui.on('#l', 'click', () => turn(-1));
        ui.on('#r', 'click', () => turn(1));
        ui.on('#go', 'click', () => g.goto('card'));
        this.render(g);
        await g.stage.setView({ target: [POS.board[0], 1.3, POS.board[2]], az: 0, el: 16, dist: 6.2, shift: 0.12 }, 0.9);
      },

      // 面板内容跟着选项换
      render(g) {
        const body = document.getElementById('whole-body');
        if (!body) return;
        const t = this.tab;
        if (t === 'sprinkle') {
          body.innerHTML = `<div class="chips">${typeChips(g)}</div><p class="hint">点一点苹果，把糖粒撒上去。${TOUCH ? '双指拖动空白处可以转到背面。' : '按住左键拖动空白处可以转到背面。'}</p>`;
          bindTypeChips(g);
        } else if (t === 'bow') {
          body.innerHTML =
            `<div class="chips"><span class="label">蝴蝶结</span>` +
            `<button class="chip" data-bow="">不系</button>` +
            `<button class="chip" data-bow="red"><i class="dot" style="background:#b3262b"></i>红</button>` +
            `<button class="chip" data-bow="green"><i class="dot" style="background:#1f4d3a"></i>绿</button>` +
            `<button class="chip" data-bow="gold"><i class="dot" style="background:#c9a96e"></i>金</button>` +
            `<button class="chip" data-bow="custom"><i class="dot" id="bow-dot" style="background:${g.state.bowColor}"></i>色轮</button></div>` +
            `<div class="wheel-row stack" id="bow-wheel" hidden style="margin-top:10px"><canvas id="wheel" width="240" height="240"></canvas>` +
            `<div class="wheel-side"><div class="range-row"><span>深浅</span><input type="range" id="depth" min="0.2" max="0.72" step="0.01"></div>` +
            `<p class="hint">在色轮上选蝴蝶结的颜色。</p></div></div>`;
          const depth = document.getElementById('depth');
          const dot = document.getElementById('bow-dot');
          // 色轮每选一下：蝴蝶结跟着变色
          const paint = (hsl) => {
            const c = new THREE.Color().setHSL(hsl.h / 360, hsl.s, hsl.l, THREE.SRGBColorSpace);
            g.state.bowColor = `#${c.getHexString()}`;
            dot.style.background = g.state.bowColor;
            const mat = g.bows.custom.children[0].material;
            mat.color.copy(c);
            mat.sheenColor.copy(c).lerp(new THREE.Color(0xffffff), 0.45);
          };
          const pick = (id) => {
            this.bow = id;
            ui.all('[data-bow]').forEach((x) => x.classList.toggle('on', x.dataset.bow === id));
            for (const [k, bow] of Object.entries(g.bows)) {
              const on = k === id;
              if (on && !bow.visible) {
                bow.visible = true;
                tween(0.35, (p) => bow.scale.setScalar(1.3 * (0.5 + 0.5 * p)), ease.outBack);
              } else if (!on) bow.visible = false;
            }
            document.getElementById('bow-wheel').hidden = id !== 'custom';
            if (id === 'custom' && !this.wheel) {
              // 色轮停在上次选的颜色上
              const hsl = { h: 0, s: 0, l: 0 };
              new THREE.Color(g.state.bowColor).getHSL(hsl, THREE.SRGBColorSpace);
              hsl.h *= 360;
              this.wheel = new ColorWheel(document.getElementById('wheel'), hsl, paint);
              depth.value = hsl.l;
              depth.addEventListener('input', () => this.wheel.setLightness(Number(depth.value)));
            }
          };
          this.wheel = null; // 画布每次重画都是新的
          pick(this.bow);
          ui.all('[data-bow]').forEach((b) =>
            b.addEventListener('click', () => {
              pick(b.dataset.bow);
              sfx.pop();
            }),
          );
        } else if (t === 'carve') {
          body.innerHTML =
            `<div class="range-row"><span>笔画</span><input type="range" id="pen" min="0.02" max="0.09" step="0.005" value="${this.pen}"></div>` +
            `<div class="row" style="margin-top:8px"><button class="btn ghost grow" id="undo">撤销一笔</button><button class="btn ghost grow" id="clear">清空</button></div>` +
            `<p class="hint">在苹果上拖动写字：红色的糖壳被刻掉，露出里面黄色的果肉。${TOUCH ? '双指拖动空白处转视角。' : '按住左键拖动空白处可以转到背面。'}</p>`;
          const pen = document.getElementById('pen');
          pen.addEventListener('input', () => (this.pen = Number(pen.value)));
          document.getElementById('undo').addEventListener('click', () => {
            g.appleDecal.undoStroke();
            sfx.tick();
          });
          document.getElementById('clear').addEventListener('click', () => {
            g.appleDecal.clearStrokes();
            sfx.tick();
          });
        } else {
          const list = this.list(g);
          if (!list.length) {
            body.innerHTML = `<button class="btn ghost block" id="pick">选择照片</button><p class="hint">照片只在本机处理，不会上传。</p>`;
          } else {
            body.innerHTML =
              `<div class="tray" id="tray">${list.map((p, i) => `<button class="sticker${this.armed === i ? ' on' : ''}" data-i="${i}" aria-label="${p.name}"></button>`).join('')}${t === 'photo' ? `<button class="sticker add" id="pick">换一张</button>` : ''}</div>` +
              `<div class="range-row"><span>大小</span><input type="range" id="size" min="0.1" max="0.36" step="0.01" value="${this.size}">` +
              `<span>旋转</span><input type="range" id="rot" min="-180" max="180" step="5" value="${this.rot}"></div>` +
              `<p class="hint">拖到苹果上贴；也可以先点选，再点苹果。点一下贴好的贴纸，再用滑杆调大小和旋转。拖动没贴东西的地方可以转到背面。</p>` +
              `<div class="row" style="margin-top:8px"><button class="btn ghost grow" id="back">撤销一张</button></div>`;
          }
          // 贴纸缩略图
          ui.all('.sticker[data-i]').forEach((el) => {
            const s = list[Number(el.dataset.i)].sprite;
            const c = makeCanvas(96, 96);
            const k = Math.min(96 / s.color.width, 96 / s.color.height);
            c.getContext('2d').drawImage(s.color, (96 - s.color.width * k) / 2, (96 - s.color.height * k) / 2, s.color.width * k, s.color.height * k);
            el.appendChild(c);
            el.addEventListener('pointerdown', (e) => {
              if (g.busy) return;
              sfx.ensure();
              this.armed = this.armed === Number(el.dataset.i) ? -1 : Number(el.dataset.i); // 再点一次取消选中
              this.sel = -1;
              this.highlight();
              sfx.peel();
              if (this.armed < 0) return;
              this.trayDrag = { i: this.armed, x0: e.clientX, y0: e.clientY, active: false, mouse: e.pointerType === 'mouse' };
            });
          });
          const pick = document.getElementById('pick');
          if (pick) pick.addEventListener('click', () => this.openPhoto(g));
          // 滑杆：手里拿着贴纸时定下一张的大小和角度；选中苹果上贴好的那张时，就直接改它
          const apply = () => {
            const s = g.appleDecal.stickers[this.sel];
            if (!s) return;
            s.size = this.size;
            s.rot = (this.rot * Math.PI) / 180;
            g.appleDecal.render();
            g.appleDecal.rebuildNormal();
          };
          const size = document.getElementById('size');
          if (size) size.addEventListener('input', () => {
            this.size = Number(size.value);
            apply();
          });
          const rot = document.getElementById('rot');
          if (rot) rot.addEventListener('input', () => {
            this.rot = Number(rot.value);
            apply();
          });
          const back = document.getElementById('back');
          if (back) back.addEventListener('click', () => {
            g.appleDecal.removeSticker(g.appleDecal.stickers.length - 1);
            this.sel = -1;
            sfx.tick();
          });
        }
      },

      // 当前选项里的贴纸：贴纸页是圣诞贴纸 + 水钻，照片页是抠好的那张照片
      list(g) {
        return this.tab === 'photo' ? (this.photo ? [this.photo] : []) : [...g.presets.xmas, ...g.presets.gem];
      },

      highlight() {
        ui.all('.sticker[data-i]').forEach((el) => el.classList.toggle('on', Number(el.dataset.i) === this.armed));
      },

      // 选中苹果上的一张贴纸（-1 为取消）：滑杆跳到它现在的大小和角度
      select(g, i) {
        this.sel = i;
        const s = g.appleDecal.stickers[i];
        if (!s) return;
        this.size = s.size;
        this.rot = Math.round((s.rot * 180) / Math.PI);
        const size = document.getElementById('size');
        const rot = document.getElementById('rot');
        if (size) size.value = this.size;
        if (rot) rot.value = this.rot;
      },

      // 从贴纸栏拖出一张
      onWindowMove(g, e) {
        const d = this.trayDrag;
        if (!d) return;
        const dx = e.clientX - d.x0;
        const dy = e.clientY - d.y0;
        if (!d.active) {
          // 鼠标直接拖；触屏先左右滑动列表，向上拖出才拿起
          if (!(d.mouse ? Math.hypot(dx, dy) > 6 : dy < -14 && Math.abs(dy) > Math.abs(dx))) return;
          d.active = true;
          const sprite = this.list(g)[d.i].sprite;
          this.preview = g.appleDecal.addSticker(sprite, 0.5, 5, this.size, (this.rot * Math.PI) / 180);
          this.parked = true;
          this.showGhost(sprite, e.clientX, e.clientY);
        }
        const uv = g.appleUV(e);
        if (uv) {
          this.ghost.hidden = true;
          g.appleDecal.moveSticker(this.preview, uv.u, uv.v);
          this.parked = false;
        } else {
          this.ghost.hidden = false;
          this.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) rotate(-6deg)`;
          if (!this.parked) {
            g.appleDecal.moveSticker(this.preview, 0.5, 5);
            this.parked = true;
          }
        }
      },

      onWindowUp(g, e) {
        const d = this.trayDrag;
        if (!d) return;
        this.trayDrag = null;
        if (!d.active) return; // 只是点了一下：保持选中，之后点苹果即可贴上
        this.ghost.hidden = true;
        const uv = g.appleUV(e);
        if (uv) {
          g.appleDecal.moveSticker(this.preview, uv.u, uv.v);
          g.appleDecal.render(); // 拖动时这张贴纸没画进画布，落定后补上
          g.appleDecal.rebuildNormal();
          sfx.pop();
          this.armed = -1;
          this.highlight();
          this.select(g, this.preview); // 拖到苹果上落定：这张选中
        } else {
          g.appleDecal.removeSticker(this.preview);
          this.sel = -1;
        }
        this.preview = -1;
      },

      showGhost(sprite, x, y) {
        const c = makeCanvas(168, 168);
        const k = Math.min(168 / sprite.color.width, 168 / sprite.color.height);
        c.getContext('2d').drawImage(sprite.color, (168 - sprite.color.width * k) / 2, (168 - sprite.color.height * k) / 2, sprite.color.width * k, sprite.color.height * k);
        this.ghost.innerHTML = '';
        this.ghost.appendChild(c);
        this.ghost.hidden = false;
        this.ghost.style.transform = `translate(${x}px, ${y}px) rotate(-6deg)`;
      },
      // ---------- 苹果上的操作 ----------
      onDown(g, e) {
        if (g.busy) return true;
        const uv = g.appleUV(e);
        if (!uv) return; // 没按在苹果上：交回给游戏，按住左键拖动就是转视角
        g.canvas.setPointerCapture(e.pointerId);
        if (this.tab === 'sprinkle') {
          g.sprinkling = true;
          dropOnApple(g);
          return true;
        }
        if (this.tab === 'carve') {
          this.carving = true;
          g.appleDecal.beginStroke(this.pen);
          g.appleDecal.strokeTo(uv.u, uv.v, g.pressure(e));
          return true;
        }
        const hit = g.appleDecal.hitSticker(uv.u, uv.v);
        if (this.armed >= 0) {
          // 手里拿着贴纸：点哪贴哪（叠在别的贴纸上面）
          const i = g.appleDecal.addSticker(this.list(g)[this.armed].sprite, uv.u, uv.v, this.size, (this.rot * Math.PI) / 180);
          this.drag = { index: i, fresh: true };
          this.select(g, i); // 新贴上的这张直接选中，可以马上调大小和旋转
          sfx.pop();
        } else if (hit >= 0) {
          this.drag = { index: hit };
          this.select(g, hit); // 点一下贴好的贴纸：选中它，滑杆跟着它走
        } else {
          // 按在苹果空白处：只取消选中，不接住这次按下——接着拖动就是转视角
          this.select(g, -1);
          return;
        }
        g.appleDecal.moveSticker(this.drag.index, uv.u, uv.v);
        return true;
      },
      onMove(g, e) {
        if (this.tab === 'sprinkle') {
          if (g.sprinkling) dropOnApple(g);
        } else if (this.carving) {
          const uv = g.appleUV(e);
          if (uv) g.appleDecal.strokeTo(uv.u, uv.v, g.pressure(e));
        } else if (this.drag) {
          const uv = g.appleUV(e);
          if (uv) g.appleDecal.moveSticker(this.drag.index, uv.u, uv.v);
        }
      },
      onUp(g) {
        g.sprinkling = false;
        this.spin = null;
        if (this.carving) {
          this.carving = false;
          g.appleDecal.endStroke();
        } else if (this.drag) {
          g.appleDecal.render(); // 拖动时这张贴纸没画进画布，落定后补上
          g.appleDecal.rebuildNormal();
          if (this.drag.fresh) {
            this.armed = -1;
            this.highlight();
          }
          this.drag = null;
        }
      },
      onCancel(g) {
        this.onUp(g);
      },

      // ---------- 照片贴纸：整张贴或抠图 ----------
      openPhoto(g) {
        pickPhoto((sprite) => {
          this.photo = { id: 'photo', name: '我的照片', sprite };
          this.tab = 'photo';
          this.armed = 0;
          this.sel = -1;
          this.size = 0.22;
          sfx.ding();
          this.render(g);
        });
      },

      exit(g) {
        g.sprinkling = false;
        g.shaker.visible = false;
        this.trayDrag = null;
        this.spin = null;
        g.cup.group.scale.setScalar(1); // 杯子还是收着的，只是把大小复原，下次做杯子时直接能用
        if (this.ghost) this.ghost.hidden = true;
      },
    },
  };
}
