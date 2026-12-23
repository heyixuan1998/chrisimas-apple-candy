// 装杯路径：切块 → 装杯 → 挤奶油 → 撒糖粒 → DIY 包装（水钻贴纸 / 照片贴纸 / 马克笔）。
import * as THREE from 'three';
import { ui } from '../ui.js';
import { sfx } from '../core/audio.js';
import { tween, wait, ease, lerp, rand, makeCanvas, TAU } from '../core/util.js';
import { POS, CUP, APPLE, cupInnerR } from '../config.js';
import { canvasTexture } from '../gfx/textures.js';
import { radiusAt } from '../props/apple.js';
import { COOKIES, cookieIcon, makeCookie } from '../props/cookies.js';
import { createPresetStickers } from '../diy/stickers.js';
import { pickPhoto } from '../diy/photo.js';
import { typeChips, bindTypeChips } from './make.js';

const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; // 触屏设备：提示文案换成手势说法
const PEN_COLORS = [['#b3262b', '红'], ['#1f4d3a', '绿'], ['#c9a96e', '金'], ['#fffaf0', '白'], ['#2b2a26', '黑'], ['#f08aa8', '粉'], ['#5b9be0', '蓝']];
const PEN_SIZES = [['0.02', '细'], ['0.038', '中'], ['0.065', '粗']];
const KNIFE_BACK = 0.85; // 刀根在苹果中心后方多远（刀身长 1.6）
const KNIFE_HOVER = 0.36; // 刀刃悬在苹果中心上方多高
const SWING_A = 0.55; // 刀离参考线最远多远
const SWING_T = 1.1; // 从最远滑到参考线要多久
const DWELL = 0.8; // 刀在线上停多久
const SNAP = 0.12; // 离参考线这么近的点击都算数
const BAG_SCALE = 0.7; // 裱花袋整体缩放
const BAG_TILT = 0.5; // 裱花袋歪着拿：袋身朝左上

// 预设切法：井字格。先竖着切四刀（顶视图），再横着切两刀（侧视图）
const CUT_PLANES = [
  { axis: 'x', c: -0.125 },
  { axis: 'x', c: 0.125 },
  { axis: 'z', c: -0.125 },
  { axis: 'z', c: 0.125 },
  { axis: 'y', c: 0.125 },
  { axis: 'y', c: -0.125 },
];
const GAP = 0.03; // 切开后小块之间留的缝

// 刀沿摆动轴的位置：滑到参考线上停一会儿，再滑到另一侧
function swingAt(t) {
  const e = (k) => k * k * (3 - 2 * k);
  const u = t % (4 * SWING_T + 2 * DWELL);
  if (u < SWING_T) return -SWING_A * (1 - e(u / SWING_T));
  if (u < SWING_T + DWELL) return 0;
  if (u < 2 * SWING_T + DWELL) return SWING_A * e((u - SWING_T - DWELL) / SWING_T);
  if (u < 3 * SWING_T + DWELL) return SWING_A * (1 - e((u - 2 * SWING_T - DWELL) / SWING_T));
  if (u < 3 * SWING_T + 2 * DWELL) return 0;
  return -SWING_A * e((u - 3 * SWING_T - 2 * DWELL) / SWING_T);
}

// 切了这些刀能切出几块
function pieceCount(cuts) {
  const n = { x: 0, y: 0, z: 0 };
  for (const i of cuts) n[CUT_PLANES[i].axis] += 1;
  return (n.x + 1) * (n.y + 1) * (n.z + 1);
}

function dropOnCream(g) {
  const hit = g.pick([g.cream.mesh, g.cream.cap], false);
  if (!hit) return false;
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  if (!g.sprinkleAt(hit.point, n)) return false;
  if (!g.cur.shown) g.shaker.position.copy(hit.point).add(new THREE.Vector3(0.1, 0.26, 0.12)); // 撒完后糖罐让到一边，别挡着奶油顶
  return true;
}

// 圣诞饼干：选好后先悬在奶油尖上方的半空，用户把它拖到奶油上松手就插进去；没碰到奶油就留在半空
const COOKIE_SCALE = 1.3;
const COOKIE_HOVER = 0.26; // 悬在半空时，饼干底离奶油尖多高
const COOKIE_SINK = 0.06; // 插进奶油时，饼干底埋进表面多深

// 饼干中心 → 饼干底边中点（饼干是立着的，原点在中心）
const cookieBottom = (mesh) => new THREE.Vector3(0, mesh.userData.yMin, 0).multiplyScalar(mesh.scale.x).applyEuler(mesh.rotation);

export function makeCupStages() {
  return {
    // ---------- 5B-1 · 切块 ----------
    cut: {
      async enter(g) {
        g.busy = true;
        g.noSpin = true;
        g.setStep('deco');
        ui.guide('刀停到参考线上时，点一下');
        ui.setPanel(
          `<p class="status" id="cut-status"></p>` +
            `<div class="row"><button class="btn ghost grow" id="undo" disabled>撤销上一刀</button><button class="btn primary grow" id="go" disabled>装杯</button></div>` +
            `<p class="hint">刀会滑到参考线上停一下，趁它停住时点一下。切满 6 刀就是整齐的九宫格。</p>`,
        );
        ui.on('#undo', 'click', () => this.undo(g));
        ui.on('#go', 'click', () => g.goto('cup'));
        g.cup.group.visible = true;
        g.knife.visible = true;
        g.apple.group.rotation.y = 0;
        this.swing = 0;
        this.s = swingAt(0);
        this.pressed = null;
        this.next = g.state.cuts.length;
        if (g.state.cuts.length) {
          g.apple.rebuildPieces(g.state.cuts.map((n) => CUT_PLANES[n]));
          g.apple.setGap(GAP);
        }
        this.refresh(g);
        if (!this.guides) this.buildGuides(g);
        this.showGuide();
        if (this.next < CUT_PLANES.length) this.place(g, this.s);
        else g.knife.visible = false; // 已经切完了
        await Promise.all([
          tween(0.7, (k) => g.cook.group.scale.setScalar(Math.max(0.001, 1 - k)), ease.in), // 炉子和锅原地收起（左边有摆件，滑不过去）
          // 横屏时镜头略偏向杯子一侧（案板和杯子都在画面里）；竖屏太窄，只对案子上的苹果糖
          g.stage.setView({ target: [POS.board[0] + (g.stage.dock > 0 ? 0.5 : 0), 0.3, POS.board[2] - 0.4], az: 0, el: 50, dist: 6.4, shift: 0.1 }, 1.0),
        ]);
        g.cook.group.visible = false;
        // 拔掉棍子
        const st = g.apple.stick;
        await tween(0.45, (k) => g.apple.setStickLift(k * 1.3), ease.out);
        sfx.pop();
        const y = st.position.y;
        await tween(0.55, (k) => {
          st.position.set(2.4 * k, y + 0.1 * k, 0);
          st.rotation.z = -1.3 * k;
        }, ease.in);
        st.visible = false;
      },

      // 参考线：竖切是案板上的虚线 + 苹果顶上的一道弧线；横切是腰上的一圈线
      buildGuides(g) {
        const cv = makeCanvas(128, 16);
        const x = cv.getContext('2d');
        x.fillStyle = '#fff';
        x.fillRect(4, 4, 84, 8);
        const tex = canvasTexture(cv, { repeat: [6, 1] });
        this.guides = CUT_PLANES.map((p) => {
          const grp = new THREE.Group();
          grp.position.set(g.appleHome.x, 0, g.appleHome.z);
          grp.visible = false;
          const lineMat = new THREE.MeshBasicMaterial({ color: 0xffe9a8, toneMapped: false });
          let flat = null;
          if (p.axis === 'y') {
            const ring = new THREE.Mesh(new THREE.TorusGeometry(radiusAt(p.c, APPLE.shell) + 0.008, 0.011, 8, 72), lineMat);
            ring.rotation.x = Math.PI / 2;
            ring.position.y = g.appleHome.y + p.c;
            grp.add(ring);
          } else {
            const dashMat = new THREE.MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
            flat = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 0.04), dashMat);
            flat.rotation.set(-Math.PI / 2, 0, p.axis === 'x' ? Math.PI / 2 : 0);
            flat.position.set(p.axis === 'x' ? p.c : 0, POS.boardH + 0.008, p.axis === 'z' ? p.c : 0);
            // 苹果顶上那道弧线：刀面与糖壳的交线，取上半截
            const side = (y, sgn) => {
              const w = sgn * Math.sqrt(Math.max(0, radiusAt(y, APPLE.shell) ** 2 - p.c * p.c));
              return p.axis === 'x' ? new THREE.Vector3(p.c, y, w) : new THREE.Vector3(w, y, p.c);
            };
            const ys = [];
            for (let y = 0.12; y <= 0.3; y += 0.012) if (radiusAt(y, APPLE.shell) > Math.abs(p.c) + 1e-3) ys.push(y);
            const top = ys[ys.length - 1] + 0.004;
            const pts = [...ys.map((y) => side(y, 1)), side(top, 0), ...ys.slice().reverse().map((y) => side(y, -1))];
            const arc = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 0.007, 6), lineMat);
            arc.position.y = g.appleHome.y;
            grp.add(flat, arc);
          }
          g.scene.add(grp);
          return { grp, flat, lineMat };
        });
      },

      showGuide() {
        this.guides.forEach((gd, i) => (gd.grp.visible = i === this.next));
      },

      // 刀在第 i 刀上方、离参考线 s 处的位置和朝向
      pose(g, i, s, pos, quat) {
        const c = g.appleHome;
        const p = CUT_PLANES[i];
        const X = new THREE.Vector3();
        const Y = new THREE.Vector3();
        if (p.axis === 'x') {
          X.set(0, 0, 1); // 刀身顺着 z，刀面法线朝 x
          Y.set(0, 1, 0);
          pos.set(c.x + p.c + s, c.y + KNIFE_HOVER, c.z - KNIFE_BACK);
        } else if (p.axis === 'z') {
          X.set(1, 0, 0);
          Y.set(0, 1, 0);
          pos.set(c.x - KNIFE_BACK, c.y + KNIFE_HOVER, c.z + p.c + s);
        } else {
          X.set(0, 0, 1); // 横刀：刀面放平，刀刃朝 +x
          Y.set(-1, 0, 0);
          pos.set(c.x - 1.05, c.y + p.c + s, c.z - KNIFE_BACK);
        }
        quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, X.clone().cross(Y)));
      },

      place(g, s) {
        this.pose(g, this.next, s, g.knife.position, g.knife.quaternion);
      },

      refresh(g) {
        const n = g.state.cuts.length;
        const el = document.getElementById('cut-status');
        if (el) el.textContent = n ? `已切 ${n} 刀 · ${pieceCount(g.state.cuts)} 块` : '还没下刀';
        const u = document.getElementById('undo');
        if (u) u.disabled = !n;
        const go = document.getElementById('go');
        if (go) go.disabled = n < 2;
      },

      undo(g) {
        if (g.busy || !g.state.cuts.length) return;
        g.state.cuts.pop();
        g.apple.rebuildPieces(g.state.cuts.map((n) => CUT_PLANES[n]));
        g.apple.setGap(GAP);
        sfx.tick();
        this.refresh(g);
        const had = this.next;
        this.next = g.state.cuts.length;
        if (had === this.next) return;
        g.busy = true;
        this.turnTo(g).then(() => (g.busy = false));
      },

      // 换下一刀：刀转过去，参考线也换一条
      async turnTo(g) {
        const k = g.knife;
        const i = this.next;
        this.showGuide();
        if (i >= CUT_PLANES.length) {
          // 切完了：刀收走
          const y0 = k.position.y;
          await tween(0.35, (t) => (k.position.y = y0 + 0.6 * t), ease.in);
          k.visible = false;
          return;
        }
        k.visible = true;
        const p0 = k.position.clone();
        const q0 = k.quaternion.clone();
        const p1 = new THREE.Vector3();
        const q1 = new THREE.Quaternion();
        this.pose(g, i, this.s, p1, q1);
        await tween(
          0.45,
          (t) => {
            k.position.lerpVectors(p0, p1, t);
            k.quaternion.slerpQuaternions(q0, q1, t);
          },
          ease.inOut,
        );
      },

      update(g, dt) {
        if (g.busy || this.pressed || this.next >= CUT_PLANES.length) return; // 按住时刀停住
        this.swing += dt;
        this.s = swingAt(this.swing);
        this.place(g, this.s);
        this.glow(Math.abs(this.s) <= SNAP);
      },

      glow(on) {
        const gd = this.guides[this.next];
        if (!gd) return;
        if (gd.flat) {
          gd.flat.material.opacity = on ? 1 : 0.75;
          gd.flat.scale.y = on ? 2.2 : 1;
        }
        gd.lineMat.color.set(on ? 0xffffff : 0xffe9a8);
      },

      onDown(g) {
        if (g.busy || this.next >= CUT_PLANES.length) return true;
        this.pressed = { s: this.s };
        return true; // 切苹果是「点一下下刀」，按下都归这个阶段，不触发转视角
      },

      onUp(g) {
        const p = this.pressed;
        this.pressed = null;
        if (!p || g.busy) return;
        if (Math.abs(p.s) > SNAP) {
          ui.toast('等刀刃停到参考线上再点');
          return;
        }
        this.chop(g, p.s);
      },

      onCancel() {
        this.pressed = null;
      },

      async chop(g, s) {
        g.busy = true;
        const k = g.knife;
        const c = g.appleHome;
        const p = CUT_PLANES[this.next];
        if (Math.abs(s) > 1e-4) await tween(0.08, (t) => this.place(g, s * (1 - t)), ease.out); // 吸到线上
        const yTop = c.y + KNIFE_HOVER;
        const yBot = POS.boardH + 0.012;
        const x0 = k.position.x;
        const x1 = c.x + 0.8;
        if (p.axis === 'y') await tween(0.26, (t) => (k.position.x = lerp(x0, x1, t)), ease.in); // 横刀平推过去
        else await tween(0.13, (t) => (k.position.y = lerp(yTop, yBot, t)), ease.in);
        sfx.chop();
        sfx.crunch();
        g.state.cuts.push(this.next);
        g.apple.rebuildPieces(g.state.cuts.map((n) => CUT_PLANES[n]));
        g.burstShards(c, p.axis === 'z' ? 0 : Math.PI / 2, 24);
        this.refresh(g);
        const back = p.axis === 'y' ? tween(0.3, (t) => (k.position.x = lerp(x1, x0, t)), ease.out) : tween(0.24, (t) => (k.position.y = lerp(yBot, yTop, t)), ease.out);
        await Promise.all([back, tween(0.35, (t) => g.apple.setGap(GAP * t), ease.out)]);
        this.next = g.state.cuts.length;
        await this.turnTo(g);
        g.busy = false;
      },

      exit(g) {
        this.pressed = null;
        g.noSpin = false;
        if (this.guides) for (const gd of this.guides) gd.grp.visible = false;
      },
    },

    // ---------- 5B-2 · 装杯 ----------
    cup: {
      async enter(g) {
        g.busy = true;
        g.setStep('deco');
        ui.guide('切好的苹果糖装杯');
        ui.setPanel(`<button class="btn primary block big" id="go" disabled>挤奶油</button>`);
        ui.on('#go', 'click', () => g.goto('cream'));
        g.knife.visible = false;
        // 横屏时镜头略偏向左边（让案子上的块也入画）；竖屏太窄，只对杯子
        await g.stage.setView({ target: [POS.cup[0] - (g.stage.dock > 0 ? 0.3 : 0), 0.72, POS.cup[2] + 0.1], az: 6, el: 24, dist: 5.0, shift: 0.1 }, 0.9);

        // 切好的小块逐个跳进杯里：随意堆叠，角度各异；每块多试几个位置，挑最不挤的，避免互相穿插
        const scale = Math.min(1, cupInnerR(CUP.h * 0.45) / 0.345); // 杯子细了：块太大就整体缩一点，别穿出杯壁
        const pieces = [...g.apple.pieces].sort((a, b) => a.userData.c.y - b.userData.c.y);
        const pileH = Math.min(CUP.h * 0.86, 0.3 + pieces.length * 0.02); // 块越多堆得越高，最多装到八成多
        const placed = []; // 已放好的小块（中心 + 碰撞半径）
        const v = new THREE.Vector3();
        for (let i = 0; i < pieces.length; i++) {
          const w = pieces[i];
          const h = w.userData.size;
          const cr = ((h.x + h.y + h.z) / 6) * scale * 0.95; // 碰撞半径
          const yBase = CUP.bottom + 0.02 + cr + ((i + 0.5) / pieces.length) * Math.max(0.04, pileH - cr * 2);
          // 这一块的全部顶点（件内局部坐标，件里的网格都是单位变换）和按朝向转好的临时数组
          const verts = new Float32Array(w.children.reduce((n, m) => n + m.geometry.attributes.position.array.length, 0));
          let o = 0;
          for (const m of w.children) {
            const a = m.geometry.attributes.position.array;
            verts.set(a, o);
            o += a.length;
          }
          const rot = new Float32Array(verts.length);
          // 按朝向 q 试着摆一次：逐顶点核对杯壁，中心离杯轴多远都不会穿出去；放不进杯子返回 null
          const fit = (q, ang, sc) => {
            const ux = Math.cos(ang);
            const uz = Math.sin(ang);
            let down = 0;
            for (let k = 0; k < verts.length; k += 3) {
              v.set(verts[k], verts[k + 1], verts[k + 2]).applyQuaternion(q);
              rot[k] = v.x * sc;
              rot[k + 1] = v.y * sc;
              rot[k + 2] = v.z * sc;
              if (-rot[k + 1] > down) down = -rot[k + 1];
            }
            const y = Math.max(yBase + rand(-0.05, 0.05), CUP.bottom + 0.012 + down); // 别沉到杯底下面
            // 每个顶点都要求「中心 + 顶点」离杯轴不超过内壁半径，解出中心离杯轴的可行区间 [lo, hi]
            let lo = 0;
            let hi = cupInnerR(y) - 0.008;
            for (let k = 0; k < verts.length; k += 3) {
              const R = cupInnerR(y + rot[k + 1]) - 0.008;
              const b = rot[k] * ux + rot[k + 2] * uz;
              const disc = b * b - (rot[k] * rot[k] + rot[k + 2] * rot[k + 2] - R * R);
              if (disc < 0) return null;
              const s = Math.sqrt(disc);
              if (-b - s > lo) lo = -b - s;
              if (-b + s < hi) hi = -b + s;
            }
            if (hi < lo) return null;
            const rad = Math.min(hi, Math.max(lo, hi * Math.sqrt(rand(0.02, 1))));
            const pos = new THREE.Vector3(POS.cup[0] + ux * rad, y, POS.cup[2] + uz * rad);
            let crowd = Math.abs(y - yBase) * 0.6; // 离自己该在的那层越远越不好
            for (const p of placed) crowd += Math.max(0, cr + p.r - pos.distanceTo(p.p)); // 和已放好的小块挤在一起的程度
            return { pos, target: q, crowd, sc };
          };
          let best = null;
          let sc = scale;
          for (let pass = 0; pass < 8 && !best; pass++) {
            for (let n = 0; n < 36; n++) {
              const ang = rand(0, TAU);
              const out = new THREE.Vector3(Math.cos(ang), 0.25, Math.sin(ang)).normalize(); // 背离杯轴、略朝上
              let q;
              if (w.userData.s.lengthSq() > 0 && Math.random() < 0.82) {
                // 红色糖壳面朝外：把"果心 → 外皮"的方向转到朝外的一侧，再随便转个角度
                q = new THREE.Quaternion()
                  .setFromUnitVectors(w.userData.s.clone().normalize(), out)
                  .premultiply(new THREE.Quaternion().setFromAxisAngle(out, rand(0, TAU)))
                  .premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.3, 0.3), 0, rand(-0.3, 0.3))));
              } else {
                q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, TAU), rand(0, TAU), rand(0, TAU)));
              }
              const r = fit(q, ang, sc);
              if (r && (!best || r.crowd < best.crowd)) best = r;
            }
            if (!best) sc *= 0.9; // 怎么摆都放不进杯子：这一块再缩小一点
          }
          placed.push({ p: best.pos, r: cr });
          const { pos, target, sc: fitScale } = best;
          g.scene.attach(w);
          const p0 = w.position.clone();
          const q0 = w.quaternion.clone();
          const s0 = w.scale.x;
          tween(
            0.55,
            (k) => {
              w.position.lerpVectors(p0, pos, k);
              w.position.y += Math.sin(k * Math.PI) * 0.75;
              w.quaternion.slerpQuaternions(q0, target, k);
              w.scale.setScalar(lerp(s0, fitScale, k));
            },
            ease.inOut,
          ).then(() => sfx.clink());
          await wait(pieces.length > 12 ? 0.07 : 0.13);
        }
        await wait(0.6);
        g.apple.group.visible = false;
        g.appleShadow.visible = false;
        for (const w of pieces) g.cup.group.attach(w);
        const go = document.getElementById('go');
        if (go) go.disabled = false;
      },
    },

    // ---------- 5B-3 · 挤奶油 ----------
    cream: {
      async enter(g) {
        g.busy = true;
        g.setStep('deco');
        ui.guide('长按挤奶油，松手就停');
        ui.setPanel(
          `<button class="btn red block big hold" id="hold">按住挤奶油</button>` +
            `<div class="row" style="margin-top:10px"><button class="btn primary block" id="go" disabled>下一步：撒糖粒</button></div>` +
            `<p class="hint">也可以直接在画面上按住。挤多挤少都随你。</p>`,
        );
        const hold = document.getElementById('hold');
        hold.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          sfx.ensure();
          if (!g.busy) this.squeeze = true;
        });
        hold.addEventListener('pointerleave', () => (this.squeeze = false));
        ui.on('#go', 'click', () => g.goto('sprinkle'));
        this.squeeze = false;
        this.sfxAcc = 0;
        g.cream.group.visible = true;
        g.cream.setProgress(g.state.cream);
        g.pipingBag.visible = true;
        g.pipingBag.scale.setScalar(BAG_SCALE);
        g.pipingBag.position.set(POS.cup[0] + 0.25, 1.75, POS.cup[2]);
        await g.stage.setView({ target: [POS.cup[0] - (g.stage.dock > 0 ? 0.25 : 0), 1.45, POS.cup[2]], az: 0, el: 20, dist: 7.2, shift: 0.1 }, 0.9);
      },
      onDown(g) {
        if (!g.busy) this.squeeze = true;
        return true; // 挤奶油是按住任意处，按下都归这个阶段，不触发转视角
      },
      onUp() {
        this.squeeze = false;
      },
      update(g, dt) {
        const st = g.state;
        const b = g.pipingBag;
        if (this.squeeze && st.cream < 1) {
          st.cream = Math.min(1, st.cream + dt / 4.6);
          g.cream.setProgress(st.cream);
          this.sfxAcc += dt;
          if (this.sfxAcc > 0.11) {
            this.sfxAcc = 0;
            sfx.squeeze();
          }
          if (st.cream >= 1) {
            this.squeeze = false;
            sfx.ding();
            ui.guide('奶油挤好啦');
          }
        }
        // 花嘴跟着奶油走；松手时微微抬起
        const tip = g.cup.group.localToWorld(g.cream.nozzleAt(st.cream, new THREE.Vector3()));
        const lift = this.squeeze ? 0 : 0.12;
        b.position.lerp(new THREE.Vector3(tip.x, tip.y + lift, tip.z), 1 - Math.exp(-dt * 14));
        b.rotation.z = BAG_TILT;
        const sq = (this.squeeze ? 0.93 : 1) * BAG_SCALE;
        b.scale.x += (sq - b.scale.x) * 0.3;
        b.scale.z = b.scale.x;
        const go = document.getElementById('go');
        if (go) go.disabled = st.cream < 0.12;
      },
      exit() {
        this.squeeze = false;
      },
    },

    // ---------- 5B-4 · 撒糖粒 ----------
    sprinkle: {
      async enter(g) {
        g.busy = true;
        g.setStep('deco');
        ui.guide('点一点，撒上圣诞糖粒');
        const cookieName = (id) => (id ? COOKIES.find((c) => c.id === id).name : '不插');
        ui.setPanel(
          `<div class="chips">${typeChips(g)}</div>` +
            `<div class="cookie-row" id="cookie-row" hidden>` +
            `<div class="cookie-title">撒好了，选一块圣诞饼干，拖到奶油上插好</div>` +
            `<div class="swatches">${COOKIES.map((c) => `<button class="swatch cookie-swatch" data-id="${c.id}" aria-label="${c.name}" style="background-image:url(${cookieIcon(c)})"></button>`).join('')}</div>` +
            `<div class="swatch-name" id="cookie-name">不插</div>` +
            `<div class="cookie-rot" id="cookie-rot" hidden>` +
            `<div class="range-row"><span>横向</span><input type="range" id="cookie-y" min="-180" max="180" step="5" value="0"></div>` +
            `<div class="range-row"><span>纵向</span><input type="range" id="cookie-x" min="-90" max="90" step="5" value="-5"></div>` +
            `<div class="range-row"><span>转圈</span><input type="range" id="cookie-z" min="-180" max="180" step="5" value="0"></div>` +
            `<p class="hint">拖滑杆转动饼干：横向绕竖轴转，纵向前后仰，转圈让饼干在画面里打转。</p>` +
            `</div>` +
            `</div>` +
            `<div class="row" style="margin-top:10px"><button class="btn primary block" id="go">装饰杯子 →</button></div>`,
        );
        bindTypeChips(g);
        // 饼干的朝向（角度）：横向绕 y 轴转，纵向绕 x 轴前后仰，转圈绕饼干自己的法线在画面里打转（z 轴）
        if (!this.cookieRot) this.cookieRot = { x: -5, y: 0, z: 0 };
        if (this.cookieRot.z == null) this.cookieRot.z = 0;
        const rotY = document.getElementById('cookie-y');
        const rotX = document.getElementById('cookie-x');
        const rotZ = document.getElementById('cookie-z');
        rotY.value = this.cookieRot.y;
        rotX.value = this.cookieRot.x;
        rotZ.value = this.cookieRot.z;
        const onRot = () => {
          this.cookieRot.y = Number(rotY.value);
          this.cookieRot.x = Number(rotX.value);
          this.cookieRot.z = Number(rotZ.value);
          if (g.cookieMesh) {
            g.cookieMesh.rotation.set(THREE.MathUtils.degToRad(this.cookieRot.x), THREE.MathUtils.degToRad(this.cookieRot.y), THREE.MathUtils.degToRad(this.cookieRot.z));
          }
        };
        rotY.addEventListener('input', onRot);
        rotX.addEventListener('input', onRot);
        rotZ.addEventListener('input', onRot);
        // 回到这一步时，之前选好的饼干还在：把它的旋转控件亮出来
        if (g.cookieMesh) {
          document.getElementById('cookie-rot').hidden = false;
          document.getElementById('cookie-name').textContent = cookieName(g.state.cookie);
          ui.all('.cookie-swatch').forEach((x) => x.classList.toggle('on', x.dataset.id === g.state.cookie));
          onRot();
        }
        ui.all('.cookie-swatch').forEach((b) =>
          b.addEventListener('click', () => {
            const id = g.state.cookie === b.dataset.id ? null : b.dataset.id; // 再点一下同一款就是拿掉
            this.setCookie(g, id);
            sfx.pop();
            ui.all('.cookie-swatch').forEach((x) => x.classList.toggle('on', x.dataset.id === id));
            document.getElementById('cookie-name').textContent = cookieName(id);
          }),
        );
        ui.on('#go', 'click', () => g.goto('pack'));
        this.drops = 0;
        this.shown = false;
        this.cookieGoal = null; // 饼干底边中点该在的位置（世界坐标）
        // 回到这一步时之前插好的饼干还在：以它现在的底边位置为准，转动时绕着这里转
        if (g.cookieMesh) this.cookieGoal = g.cookieMesh.localToWorld(new THREE.Vector3(0, g.cookieMesh.userData.yMin, 0));
        this.cookieDrag = null;
        g.pipingBag.visible = false;
        g.shaker.visible = true;
        g.shaker.position.set(POS.cup[0] + 0.55, 1.25, POS.cup[2] + 0.15);
        await g.stage.setView({ target: [POS.cup[0], 1.0, POS.cup[2]], az: 0, el: 28, dist: 5.0, shift: 0.16 }, 0.9);
      },
      // 选一款饼干：先悬在奶油尖上方的半空，等用户把它拖到奶油上；id 为空就是把饼干拿掉
      setCookie(g, id) {
        g.state.cookie = id;
        const old = g.cookieMesh;
        if (old) {
          g.cream.group.remove(old);
          old.geometry.dispose();
          old.material.forEach((m) => {
            if (m.map) m.map.dispose();
            m.dispose();
          });
          g.cookieMesh = null;
        }
        this.cookieDrag = null;
        const rotBox = document.getElementById('cookie-rot');
        if (rotBox) rotBox.hidden = !id;
        if (!id) return;
        const mesh = makeCookie(id);
        // 朝向：默认微微往后仰，之后可以用滑杆横向 / 纵向 / 转圈转
        const rot = this.cookieRot || { x: -5, y: 0, z: 0 };
        mesh.rotation.set(THREE.MathUtils.degToRad(rot.x), THREE.MathUtils.degToRad(rot.y), THREE.MathUtils.degToRad(rot.z || 0));
        mesh.scale.setScalar(COOKIE_SCALE);
        g.cookieMesh = mesh;
        g.cream.group.add(mesh);
        const tip = g.cream.nozzleAt(g.state.cream, new THREE.Vector3()); // 奶油尖（奶油局部坐标）
        const hover = g.cream.group.localToWorld(new THREE.Vector3(tip.x, tip.y + COOKIE_HOVER, tip.z));
        this.cookieGoal = hover.clone();
        hover.y += 0.35; // 从更高处落下来
        mesh.position.copy(g.cream.group.worldToLocal(hover)).sub(cookieBottom(mesh));
        tween(0.45, (k) => mesh.scale.setScalar((0.6 + 0.4 * k) * COOKIE_SCALE), ease.outBack);
      },

      update(g, dt) {
        const mesh = g.cookieMesh;
        if (!mesh || !this.cookieGoal) return;
        const want = g.cream.group.worldToLocal(this.cookieGoal.clone()).sub(cookieBottom(mesh));
        mesh.position.lerp(want, 1 - Math.exp(-dt * 16));
      },

      // 拖饼干：指针指着奶油，饼干底就插到那一处表面；指着奶油以外，就悬在半空跟着指针走
      aimCookie(g, e) {
        const d = this.cookieDrag;
        const hit = g.pick([g.cream.mesh, g.cream.cap], false);
        if (hit) {
          this.cookieGoal.copy(hit.point);
          this.cookieGoal.y -= COOKIE_SINK;
          d.planted = true;
        } else {
          const p = g.rayPoint(e, d.plane);
          if (!p) return;
          this.cookieGoal.copy(p).add(d.off);
          d.planted = false;
        }
      },

      onDown(g, e) {
        if (g.busy) return true;
        const mesh = g.cookieMesh;
        const hit = mesh && g.pick([mesh, g.cream.mesh, g.cream.cap], false);
        if (hit && hit.object === mesh) {
          // 按住的是饼干：开始拖
          g.canvas.setPointerCapture(e.pointerId);
          const bottom = mesh.localToWorld(new THREE.Vector3(0, mesh.userData.yMin, 0));
          const plane = g.facingPlane(bottom);
          const at = g.rayPoint(e, plane) || bottom;
          this.cookieDrag = { plane, off: bottom.clone().sub(at), planted: false };
          this.cookieGoal.copy(bottom);
          return true;
        }
        g.sprinkling = true;
        if (dropOnCream(g)) this.countDrop(g);
        return true; // 撒糖粒是按住任意处，按下都归这个阶段，不触发转视角
      },
      onMove(g, e) {
        if (this.cookieDrag) {
          this.aimCookie(g, e);
          return;
        }
        if (g.sprinkling && dropOnCream(g)) this.countDrop(g);
      },
      // 撒够了才把饼干选项放出来
      countDrop(g) {
        this.drops++;
        if (this.shown || this.drops < 6) return;
        this.shown = true;
        const row = document.getElementById('cookie-row');
        if (row) row.hidden = false;
        g.shaker.position.set(POS.cup[0] + 0.62, 1.25, POS.cup[2] + 0.15);
        ui.guide('撒好啦，选一块饼干，拖到奶油上（不插也可以）');
        // 镜头往上抬一点、稍微拉远：奶油尖上方留出地方，悬在半空的饼干才不会被引导气泡挡住
        g.stage.setView({ target: [POS.cup[0], 1.25, POS.cup[2]], az: 0, el: 26, dist: 5.6, shift: 0.16 }, 0.6);
        sfx.ding();
      },
      onUp(g) {
        if (this.cookieDrag) {
          if (this.cookieDrag.planted) sfx.pop(); // 插进奶油了
          this.cookieDrag = null;
        }
        g.sprinkling = false;
      },
      onCancel(g) {
        this.cookieDrag = null;
        g.sprinkling = false;
      },
      exit(g) {
        this.cookieDrag = null;
        g.sprinkling = false;
        g.shaker.visible = false;
      },
    },

    // ---------- 6 · DIY 包装 ----------
    pack: {
      async enter(g) {
        g.busy = true;
        g.setStep('pack');
        ui.guide('装饰杯子：圣诞贴纸 / 水钻贴纸 / 照片贴纸 / 马克笔');
        g.board.visible = false; // 装饰杯子和贺卡时不让砧板、糖碎入镜
        g.shardMesh.visible = false;
        if (!g.presets) g.presets = await createPresetStickers();
        Object.assign(this, {
          tab: 'xmas', armed: -1, sel: -1, size: 0.3, rot: 0, photo: null,
          pen: { color: PEN_COLORS[0][0], size: Number(PEN_SIZES[0][0]), erase: false }, // 默认用最细的那档
          drawing: false, drag: null, spin: null, trayDrag: null, preview: -1, parked: true,
        });
        if (!this.ghost) {
          this.ghost = document.createElement('div');
          this.ghost.className = 'drag-ghost';
          this.ghost.hidden = true;
          document.body.appendChild(this.ghost);
        }
        g.cup.group.rotation.y = 0;
        await g.stage.setView({ target: [POS.cup[0], 0.75, POS.cup[2]], az: 0, el: 9, dist: 5.0, shift: 0.15 }, 0.9);
        this.render(g);
      },

      list(g) {
        return this.tab === 'xmas' ? g.presets.xmas : this.tab === 'gem' ? g.presets.gem : this.photo ? [this.photo] : [];
      },

      render(g) {
        const tabs = ui.seg(
          [
            { v: 'xmas', name: '圣诞贴纸' },
            { v: 'gem', name: '水钻贴纸' },
            { v: 'photo', name: '照片贴纸' },
            { v: 'pen', name: '马克笔' },
          ],
          this.tab,
          this.prevTab,
        );
        let body = '';
        if (this.tab === 'pen') {
          body =
            `<div class="chips">${PEN_COLORS.map(([c, n]) => `<button class="chip${c === this.pen.color && !this.pen.erase ? ' on' : ''}" data-color="${c}"><i class="dot" style="background:${c}"></i>${n}</button>`).join('')}</div>` +
            `<div class="row wrap" style="margin-top:8px"><div class="chips grow"><span class="label">粗细</span>` +
            PEN_SIZES.map(([w, n]) => `<button class="chip${Number(w) === this.pen.size ? ' on' : ''}" data-w="${w}">${n}</button>`).join('') +
            `</div><div class="chips"><button class="chip${this.pen.erase ? ' on' : ''}" id="erase">橡皮</button>` +
            `<button class="chip" id="undo">撤销一笔</button><button class="chip" id="clear">清空</button></div></div>` +
            `<p class="hint">直接在杯子上画。${TOUCH ? '双指拖动空白处转视角，可以画到背面。' : '按住左键拖动空白处转视角，可以画到背面。'}</p>`;
        } else {
          const list = this.list(g);
          if (!list.length) {
            body = `<button class="btn ghost block" id="pick">选择照片</button><p class="hint">照片只在本机处理，不会上传。</p>`;
          } else {
            const tray = list.map((p, i) => `<button class="sticker${this.armed === i ? ' on' : ''}" data-i="${i}" aria-label="${p.name}"></button>`).join('');
            body =
              `<div class="tray" id="tray">${tray}${this.tab === 'photo' ? `<button class="sticker add" id="pick">换一张</button>` : ''}</div>` +
              `<div class="range-row"><span>大小</span><input type="range" id="size" min="0.16" max="0.5" step="0.01" value="${this.size}">` +
              `<span>旋转</span><input type="range" id="rot" min="-180" max="180" step="5" value="${this.rot}"></div>` +
              `<p class="hint">拖到杯子上贴；也可以先点选，再点杯子。点一下贴好的贴纸，再用滑杆调大小和旋转。拖动没贴东西的地方可以转到背面。</p>`;
          }
        }
        ui.setPanel(
          tabs + body +
            `<div class="row wrap" style="margin-top:10px"><button class="btn ghost sm" id="l">左转</button><button class="btn ghost sm" id="r">右转</button>` +
            `<button class="btn ghost sm" id="back">${this.tab === 'pen' ? '撤销贴纸' : '撤销'}</button>` +
            `<button class="btn primary grow" id="go">写贺卡 →</button></div>`,
        );

        // 贴纸缩略图
        const list = this.list(g);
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
            this.sel = -1; // 手里拿着新的贴纸，滑杆不再管杯子上贴好的那张
            this.highlight();
            sfx.peel();
            if (this.armed < 0) return;
            this.trayDrag = { i: this.armed, x0: e.clientX, y0: e.clientY, active: false, mouse: e.pointerType === 'mouse' };
          });
        });

        ui.bindSeg((v) => {
          if (this.tab === v) return;
          this.prevTab = this.tab;
          this.tab = v;
          this.armed = -1;
          this.sel = -1;
          sfx.tick();
          this.render(g);
        });
        const pick = document.getElementById('pick');
        if (pick) pick.addEventListener('click', () => this.openPhoto(g));
        // 滑杆：手里拿着贴纸时定下一张的大小和角度；选中杯子上贴好的那张时，就直接改它
        const apply = () => {
          const s = g.decal.stickers[this.sel];
          if (!s) return;
          s.size = this.size;
          s.rot = (this.rot * Math.PI) / 180;
          g.decal.render();
          g.decal.rebuildNormal();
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

        ui.all('[data-color]').forEach((b) =>
          b.addEventListener('click', () => {
            this.pen.color = b.dataset.color;
            this.pen.erase = false;
            sfx.tick();
            this.render(g);
          }),
        );
        ui.all('[data-w]').forEach((b) =>
          b.addEventListener('click', () => {
            this.pen.size = Number(b.dataset.w);
            sfx.tick();
            this.render(g);
          }),
        );
        const erase = document.getElementById('erase');
        if (erase) erase.addEventListener('click', () => {
          this.pen.erase = !this.pen.erase;
          this.render(g);
        });
        const undo = document.getElementById('undo');
        if (undo) undo.addEventListener('click', () => {
          g.decal.undoStroke();
          sfx.tick();
        });
        const clear = document.getElementById('clear');
        if (clear) clear.addEventListener('click', () => {
          g.decal.clearStrokes();
          sfx.tick();
        });

        const turn = (dir) => {
          const cup = g.cup.group;
          const from = cup.rotation.y;
          tween(0.35, (k) => (cup.rotation.y = from + dir * (Math.PI / 4) * k), ease.inOut);
          sfx.tick();
        };
        ui.on('#l', 'click', () => turn(-1));
        ui.on('#r', 'click', () => turn(1));
        ui.on('#back', 'click', () => {
          if (this.tab === 'pen') {
            if (g.decal.stickers.length) g.decal.removeSticker(g.decal.stickers.length - 1);
          } else g.decal.removeSticker(g.decal.stickers.length - 1);
          this.sel = -1;
          sfx.tick();
        });
        ui.on('#go', 'click', () => g.goto('card'));
      },

      highlight() {
        ui.all('.sticker[data-i]').forEach((el) => el.classList.toggle('on', Number(el.dataset.i) === this.armed));
      },

      // 选中杯子上的一张贴纸（-1 为取消）：滑杆跳到它现在的大小和角度
      select(g, i) {
        this.sel = i;
        const s = g.decal.stickers[i];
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
          this.preview = g.decal.addSticker(this.list(g)[d.i].sprite, 0.5, 5, this.size, (this.rot * Math.PI) / 180);
          this.parked = true;
          this.showGhost(this.list(g)[d.i].sprite, e.clientX, e.clientY);
        }
        const uv = g.cupUV(e);
        if (uv) {
          this.ghost.hidden = true;
          g.decal.moveSticker(this.preview, uv.u, uv.v);
          this.parked = false;
        } else {
          this.ghost.hidden = false;
          this.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) rotate(-6deg)`;
          if (!this.parked) {
            g.decal.moveSticker(this.preview, 0.5, 5);
            this.parked = true;
          }
        }
      },

      onWindowUp(g, e) {
        const d = this.trayDrag;
        if (!d) return;
        this.trayDrag = null;
        if (!d.active) return; // 只是点了一下：保持选中，之后点杯子即可贴上
        this.ghost.hidden = true;
        const uv = g.cupUV(e);
        if (uv) {
          g.decal.moveSticker(this.preview, uv.u, uv.v);
          g.decal.render(); // 拖动时这张贴纸没画进画布，落定后补上
          g.decal.rebuildNormal();
          sfx.pop();
          this.armed = -1;
          this.highlight();
          this.select(g, this.preview); // 拖到杯子上落定：这张选中
        } else {
          g.decal.removeSticker(this.preview);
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

      // ---------- 杯身上的操作 ----------
      onDown(g, e) {
        if (g.busy) return true;
        const uv = g.cupUV(e);
        if (!uv) return; // 没按在杯子上：交回给游戏，按住左键拖动就是转视角
        g.canvas.setPointerCapture(e.pointerId);
        if (this.tab === 'pen') {
          this.drawing = true;
          g.decal.beginStroke(this.pen.color, this.pen.size, this.pen.erase);
          g.decal.strokeTo(uv.u, uv.v, g.pressure(e));
          return true;
        }
        const hit = g.decal.hitSticker(uv.u, uv.v);
        if (this.armed >= 0) {
          // 手里拿着贴纸：点哪贴哪（叠在别的贴纸上面）
          const sprite = this.list(g)[this.armed].sprite;
          const i = g.decal.addSticker(sprite, uv.u, uv.v, this.size, (this.rot * Math.PI) / 180);
          this.drag = { index: i, fresh: true };
          this.select(g, i); // 新贴上的这张直接选中，可以马上调大小和旋转
          sfx.pop();
        } else if (hit >= 0) {
          this.drag = { index: hit };
          this.select(g, hit); // 点一下贴好的贴纸：选中它，滑杆跟着它走
        } else {
          // 按在杯身空白处：只取消选中，不接住这次按下——接着拖动就是转视角
          this.select(g, -1);
          return;
        }
        g.decal.moveSticker(this.drag.index, uv.u, uv.v);
        return true;
      },

      onMove(g, e) {
        if (this.drawing) {
          const uv = g.cupUV(e);
          if (uv) g.decal.strokeTo(uv.u, uv.v, g.pressure(e));
        } else if (this.drag) {
          const uv = g.cupUV(e);
          if (uv) g.decal.moveSticker(this.drag.index, uv.u, uv.v);
        }
      },

      onUp(g) {
        if (this.drawing) {
          this.drawing = false;
          g.decal.endStroke();
        } else if (this.drag) {
          g.decal.render(); // 拖动时这张贴纸没画进画布，落定后补上
          g.decal.rebuildNormal();
          if (this.drag.fresh) {
            this.armed = -1;
            this.highlight();
          }
          this.drag = null;
        }
        this.spin = null;
      },

      // ---------- 照片贴纸：整张贴或抠图 ----------
      openPhoto(g) {
        pickPhoto((sprite) => {
          this.photo = { id: 'photo', name: '我的照片', sprite };
          this.tab = 'photo';
          this.armed = 0;
          this.sel = -1;
          this.size = 0.34;
          sfx.ding();
          this.render(g);
        });
      },

      exit() {
        if (this.ghost) this.ghost.hidden = true;
        this.drawing = false;
        this.drag = null;
        this.spin = null;
      },
    },
  };
}
