// 游戏主体：道具搭建、主循环、指针事件、阶段切换。
// 全程没有评分：每个阶段只负责"演"和"引导"，终点是包装 DIY、贺卡和动图。
import * as THREE from 'three';
import { Stage } from './scene.js';
import { ui } from './ui.js';
import { sfx } from './core/audio.js';
import { music } from './core/music.js';
import { showHome, SKIP_HOME_KEY } from './home.js';
import { tween, updateTweens, ease, rand, TAU } from './core/util.js';
import { POS, POT } from './config.js';
import { CandyApple } from './props/apple.js';
import { Cookware } from './props/cookware.js';
import { Cup } from './props/cup.js';
import { createBoard, createKnife, Cream, createPipingBag, createShaker, createBow, createStand, STAND_TOP } from './props/tools.js';
import { createRoom, PROP_CIRCLES, pushOut } from './props/room.js';
import { Sprinkles } from './props/sprinkles.js';
import { contactShadow } from './gfx/materials.js';
import { CupDecal } from './diy/decal.js';
import { Showcase } from './share/showcase.js';
import { makeStages } from './stages/make.js';
import { makeCupStages } from './stages/cup.js';
import { makeShareStages, collectCurrent } from './stages/share.js';

const STEPS = [
  { id: 'cloth', name: '桌布' },
  { id: 'apple', name: '苹果' },
  { id: 'boil', name: '熬糖' },
  { id: 'stick', name: '插棍' },
  { id: 'coat', name: '裹糖' },
  { id: 'deco', name: '装饰' },
  { id: 'pack', name: '包装' },
  { id: 'card', name: '贺卡' },
  { id: 'export', name: '分享' },
];

// 自己或祖先被隐藏的物体
const shown = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

export class Game {
  constructor() {
    this.canvas = document.getElementById('gl');
    this.canvas2d = document.getElementById('stage2d');
    this.btnView = document.getElementById('btn-view');
    this.stage = new Stage(this.canvas);
    this.scene = this.stage.scene;
    this.renderer = this.stage.renderer;
    this.camera = this.stage.camera;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.room = createRoom(); // 背景房间和桌面摆件
    this.scene.add(this.room.group);
    this.stage.onView = (fov) => this.room.setFov(fov);
    this.room.setFov(this.camera.fov);
    this.time = 0;
    this.last = null;
    this.busy = true;
    this.cur = null;
    this.token = 0;
    this.showcaseOn = false;
    this.state = { cloth: 0, apple: 'fuji', path: null, cuts: [], cream: 0, cookie: null, sprinkleType: 'mix', syrup: { h: 355.6, s: 0.83, l: 0.42 }, bowColor: '#d94f8a' };
    this.touches = new Map(); // 触屏上按着的手指
    this.orbitDrag = null; // 左键空白处 / 中键 / 双指转视角
    this.potDrag = null; // 左键拖着锅
    this.gesture = false; // 双指手势进行中：阶段不处理输入
    this.spin = 0; // 滚轮还没转完的角度

    this.buildProps();
    this.setSyrupColor(this.state.syrup);
    this.showcase = new Showcase({ renderer: this.renderer, scene: this.scene, camera: this.camera, canvas: this.canvas2d });
    this.stages = { ...makeStages(), ...makeCupStages(), ...makeShareStages() };
    this.bind();
    this.goto('cloth');
    showHome(); // 首页盖在最上面，点「开始制作」淡出进入游戏
    this.renderer.setAnimationLoop((ms) => this.tick(ms));
  }

  buildProps() {
    const s = this.scene;
    this.cook = new Cookware();
    this.cook.group.position.set(...POS.pot);
    s.add(this.cook.group);

    this.board = createBoard();
    this.board.position.set(...POS.board);
    this.board.add(contactShadow(1.1, 0.3));
    s.add(this.board);

    this.apple = new CandyApple();
    this.appleHome = new THREE.Vector3(POS.board[0], POS.boardH + 0.292, POS.board[2]);
    this.apple.group.position.copy(this.appleHome);
    this.appleShadow = contactShadow(0.44, 0.4);
    this.appleShadow.position.set(POS.board[0], POS.boardH + 0.003, POS.board[2]);
    s.add(this.apple.group, this.appleShadow);

    // custom 这只的颜色可以在色轮上随便调
    this.bows = { red: createBow(0xb3262b), green: createBow(0x1f4d3a), gold: createBow(0xc9a96e), custom: createBow(this.state.bowColor) };
    for (const b of Object.values(this.bows)) {
      b.position.set(0, 0.62, 0.03);
      b.scale.setScalar(1.3);
      b.visible = false;
      this.apple.group.add(b);
    }

    this.knife = createKnife();
    this.knife.scale.setScalar(0.8);
    this.knife.visible = false;
    s.add(this.knife);

    this.cup = new Cup();
    this.cup.group.position.set(...POS.cup);
    this.cup.group.visible = false;
    this.cupShadow = contactShadow(0.58, 0.32);
    this.cup.group.add(this.cupShadow);
    this.decal = new CupDecal(this.stage.maxAniso);
    this.cup.group.add(this.decal.group);
    this.cream = new Cream();
    this.cream.group.visible = false;
    this.cup.group.add(this.cream.group);
    s.add(this.cup.group);

    this.pipingBag = createPipingBag();
    this.pipingBag.visible = false;
    s.add(this.pipingBag);
    this.shaker = createShaker();
    this.shaker.visible = false;
    s.add(this.shaker);
    this.sprinkles = new Sprinkles();
    s.add(this.sprinkles.group);

    this.stand = createStand();
    this.stand.position.set(...POS.board);
    this.stand.visible = false;
    this.stand.add(contactShadow(0.5, 0.3));
    s.add(this.stand);

    // 切糖壳时飞出的碎屑
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.05, 0.012, 0, 0.02, 0.046, 0], 3));
    tri.computeVertexNormals();
    this.shardMesh = new THREE.InstancedMesh(tri, this.apple.rimMat, 260);
    this.shardMesh.count = 0;
    this.shardMesh.frustumCulled = false;
    this.shardMesh.castShadow = true;
    s.add(this.shardMesh);
    this.shards = [];

    // 提起来时滴落的糖浆
    this.drops = [];
    for (let i = 0; i < 6; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), this.apple.rimMat);
      d.visible = false;
      s.add(d);
      this.drops.push(d);
    }
  }

  bind() {
    const c = this.canvas;
    const left = (e) => e.pointerType !== 'mouse' || e.button === 0;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('mousedown', (e) => e.preventDefault()); // 左键拖动只给游戏用，别让浏览器当成原生拖拽 / 手势

    // 页面里除输入框外禁止原生拖拽、划选文字，鼠标按下也交给页面接管：
    // Edge 自带的鼠标手势（按住右键滑动 = 返回 / 关闭标签页）只在页面没接管按下时才会触发，这里整页拦掉
    const isField = (t) =>
      t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t && t.isContentEditable);
    document.addEventListener('dragstart', (e) => {
      if (!isField(e.target)) e.preventDefault();
    });
    document.addEventListener('selectstart', (e) => {
      if (!isField(e.target)) e.preventDefault();
    });
    window.addEventListener('mousedown', (e) => {
      if (!isField(e.target)) e.preventDefault();
    });
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && !isField(e.target)) e.preventDefault();
    });

    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') e.preventDefault(); // 告诉浏览器这次左键按下由页面接管，不触发手势滑动
      sfx.ensure();
      this.setPointer(e);
      this.lastE = e; // 拖拽时每帧按最新的指针位置重算落点
      if (e.pointerType === 'touch') {
        this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.touches.size >= 2) {
          // 第二根手指落下：改成双指手势（拖动转视角、捏合缩放），正在进行的拖拽作废
          this.gesture = true;
          this.dropDrag();
          this.orbitDrag = { ...this.centroid(), d: this.spread(), touch: true };
          return;
        }
      } else if (e.button === 1) {
        // 中键拖动也可以转视角（备用）；右键不转
        this.orbitDrag = { x: e.clientX, y: e.clientY, touch: false };
        c.setPointerCapture(e.pointerId);
        return;
      } else if (!left(e)) return;
      if (this.gesture) return;
      if (!this.busy && !this.showcaseOn && this.grabPot(e)) return;
      if (this.cur && this.cur.onDown && this.cur.onDown(this, e)) return; // 阶段自己接住了这次按下（点苹果、拖贴纸等）
      if (e.pointerType === 'mouse') {
        // 空白处按住左键拖动：转视角
        this.orbitDrag = { x: e.clientX, y: e.clientY, touch: false };
        c.setPointerCapture(e.pointerId);
      }
    });

    c.addEventListener('pointermove', (e) => {
      this.setPointer(e);
      this.lastE = e;
      this.trackTouch(e);
      if (this.gesture || this.potDrag) return;
      if (this.cur && this.cur.onMove) this.cur.onMove(this, e);
    });

    window.addEventListener('pointermove', (e) => {
      this.lastE = e;
      const o = this.orbitDrag;
      if (o) {
        if (o.touch) {
          if (e.pointerType !== 'touch') return;
          this.trackTouch(e);
          if (this.touches.size < 2) return;
          const p = this.centroid();
          const d = this.spread();
          this.stage.orbitBy(p.x - o.x, p.y - o.y);
          if (o.d > 0 && d > 0) this.stage.zoomAt(p.x, p.y, d / o.d); // 捏合：缩放镜头
          o.x = p.x;
          o.y = p.y;
          o.d = d;
          return;
        }
        if (e.pointerType === 'mouse') {
          this.stage.orbitBy(e.clientX - o.x, e.clientY - o.y);
          o.x = e.clientX;
          o.y = e.clientY;
          return;
        }
      }
      if (this.gesture) return;
      if (this.potDrag) this.movePot(e);
      if (this.cur && this.cur.onWindowMove) this.cur.onWindowMove(this, e);
    });

    const up = (e) => {
      const cancel = e.type === 'pointercancel'; // 被浏览器手势 / 切窗口打断时发的是 pointercancel，不是正常松开
      if (e.pointerType === 'touch') {
        const was = this.gesture;
        this.touches.delete(e.pointerId);
        if (this.touches.size < 2 && this.orbitDrag && this.orbitDrag.touch) this.orbitDrag = null;
        if (!this.touches.size) this.gesture = false;
        if (was) return;
      } else {
        if (this.orbitDrag && !this.orbitDrag.touch && (e.button === 0 || e.button === 1 || cancel)) {
          this.orbitDrag = null;
          if (!cancel) return;
        }
        if (!cancel && !left(e)) return; // 取消时不管哪个键，都要把手上的拖拽状态清掉
      }
      if (this.potDrag) {
        this.potDrag = null;
        if (!cancel) return;
      }
      if (this.cur && this.cur.onUp) this.cur.onUp(this, e);
      if (this.cur && this.cur.onWindowUp) this.cur.onWindowUp(this, e);
    };
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    // 焦点被抢走（浏览器手势接管、切窗口）时，把按着的状态都放掉，免得卡在「一直按着左键」
    window.addEventListener('blur', () => {
      this.orbitDrag = null;
      this.gesture = false;
      this.touches.clear();
      this.dropDrag();
    });

    // 滚轮：缩放镜头（主画面里以指针为中心放大，近景里推近 / 拉远）；按住 Shift 悬在苹果上滚动：转苹果
    c.addEventListener(
      'wheel',
      (e) => {
        if (this.showcaseOn) return;
        const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
        if (!e.shiftKey || this.stage.view.main > 0.5) {
          e.preventDefault();
          this.stage.zoomAt(e.clientX, e.clientY, Math.exp(-Math.max(-240, Math.min(240, dy)) * 0.0016));
          return;
        }
        if (this.busy || this.noSpin || !this.apple.group.visible) return;
        this.setPointer(e);
        if (!this.pick([this.apple.group], true)) return;
        e.preventDefault();
        this.spin += ((Math.sign(dy) * Math.min(Math.abs(dy), 120)) / 120) * (Math.PI / 12);
      },
      { passive: false },
    );

    window.addEventListener('resize', () => (this.showcaseOn ? this.layout2d() : this.stage.resize()));
    // 选项栏 / 引导条尺寸变化时：更新 --panel-h（装饰时的旋转按钮贴着选项栏上沿停），
    // 竖屏下让镜头重新按剩下的可见区域框住主体，成品展示的画布也跟着重新让位
    const syncPanelH = () => {
      const h = Math.round(ui.panel.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--panel-h', `${h}px`);
      if (this.showcaseOn) this.layout2d();
      else {
        this.stage.readDocks();
        this.stage.applyCamera();
      }
    };
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(syncPanelH);
      ro.observe(ui.panel);
      ro.observe(ui.guideEl);
    }
    syncPanelH();
    this.btnView.addEventListener('click', () => {
      this.stage.resetOrbit();
      sfx.tick();
    });
    // 装饰时的旋转按钮：左转 / 右转各 45°，中间那颗一键转到背面（再点转回正面）
    this.turnLabel = document.getElementById('turn-half');
    const turn = (deg) => {
      const o = this.cur === this.stages.pack ? this.cup.group : this.apple.group;
      this.spin = 0;
      const from = o.rotation.y;
      tween(0.35, (k) => (o.rotation.y = from + (deg * Math.PI / 180) * k), ease.inOut);
      sfx.tick();
    };
    document.getElementById('turn-l').addEventListener('click', () => turn(-45));
    document.getElementById('turn-r').addEventListener('click', () => turn(45));
    this.turnLabel.addEventListener('click', () => turn(180));
    // 回到首页 / 重来离开前：已经做完的成品先收进图鉴（贺卡 / 导出阶段连同定稿贺卡一起收）
    const collectOnLeave = () => {
      const stage = document.body.dataset.stage;
      if (stage === 'card' || stage === 'export') collectCurrent(this);
      else if (stage === 'whole' || stage === 'pack') collectCurrent(this, false); // 装饰完还没写贺卡就离开：只收成品
    };
    let leaving = false;
    // 回到首页（skipHome=false）/ 重来（skipHome=true）：贺卡动图还在编码就等它编完再刷新
    const leave = async (skipHome) => {
      if (leaving) return;
      collectOnLeave();
      try {
        if (skipHome) sessionStorage.setItem(SKIP_HOME_KEY, '1'); // 重来是重新开始游戏，不再经过首页
        else sessionStorage.removeItem(SKIP_HOME_KEY);
      } catch (e) {
        /* 存不了就正常重载 */
      }
      if (this.cardAnimPromise) {
        leaving = true;
        ui.toast('苹果糖已加入图鉴，正在生成贺卡动图…', 6000);
        await this.cardAnimPromise;
      }
      location.reload();
    };
    document.getElementById('btn-home').addEventListener('click', () => leave(false));
    document.getElementById('btn-restart').addEventListener('click', () => leave(true));

    // 全屏：手机上浏览器地址栏会挡掉一截画面，点一下进全屏（横屏竖屏都适用）；不支持的浏览器给提示
    const fsRoot = document.documentElement;
    const fsRequest = fsRoot.requestFullscreen || fsRoot.webkitRequestFullscreen;
    const fsExit = document.exitFullscreen || document.webkitExitFullscreen;
    const fsOn = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    const btnFs = document.getElementById('btn-fs');
    const syncFs = () => {
      if (btnFs) btnFs.textContent = fsOn() ? '退出全屏' : '全屏';
      this.stage.resize();
    };
    // 浏览器不让网页全屏（微信内置浏览器、iPhone 的 Safari 都是这样）：说清楚还能怎么办
    const fsHelp = () => {
      ui.openModal(
        `<h3>这个浏览器不让网页全屏</h3>` +
          `<p>微信内置浏览器和 iPhone 的 Safari 都不支持网页全屏，画面会被地址栏占掉一截。两个办法：</p>` +
          `<p>1. 点右上角「⋯」→「在默认浏览器中打开」，再横握手机。<br>2. 在浏览器里点「分享」→「添加到主屏幕」，之后从桌面图标打开就是满屏，没有地址栏。</p>` +
          `<button class="btn primary block" id="fs-ok" type="button">知道了</button>`,
      );
      const ok = ui.modal.querySelector('#fs-ok');
      if (ok) ok.addEventListener('click', () => ui.closeModal());
    };
    // silent：点「开始制作」时自动尝试进全屏，不支持就悄悄算了，不弹说明；手动点「全屏」按钮才会弹
    this.enterFullscreen = (silent) => {
      if (fsOn()) return;
      if (!fsRequest) {
        if (!silent) fsHelp();
        return;
      }
      try {
        const p = fsRequest.call(fsRoot);
        if (p && p.catch) p.catch(() => !silent && fsHelp());
      } catch (e) {
        if (!silent) fsHelp();
      }
    };
    if (btnFs) {
      btnFs.addEventListener('click', () => {
        if (fsOn()) {
          if (fsExit) fsExit.call(document);
        } else {
          this.enterFullscreen();
        }
      });
      document.addEventListener('fullscreenchange', syncFs);
      document.addEventListener('webkitfullscreenchange', syncFs);
      syncFs();
    }

    // 手机左下角的视角摇杆：按住拖动就持续转视角，推得越远转得越快；松手回中
    const joy = document.getElementById('joy');
    if (joy) {
      const knob = joy.firstElementChild;
      const R = 30; // 摇杆推到底的偏移（像素）
      let active = null;
      let vx = 0;
      let vy = 0;
      let raf = 0;
      let last = 0;
      const step = (ts) => {
        if (active === null) return;
        const dt = Math.min(0.05, Math.max(0, (ts - last) / 1000));
        last = ts;
        if (!this.showcaseOn && (vx || vy)) this.stage.orbitBy(-vx * dt, -vy * dt);
        raf = requestAnimationFrame(step);
      };
      const move = (e) => {
        if (active === null || e.pointerId !== active) return;
        const r = joy.getBoundingClientRect();
        let dx = e.clientX - (r.left + r.width / 2);
        let dy = e.clientY - (r.top + r.height / 2);
        const len = Math.hypot(dx, dy);
        if (len > R) {
          dx = (dx / len) * R;
          dy = (dy / len) * R;
        }
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        vx = (dx / R) * 260; // 每秒多少像素的拖动量：推到底是每秒转约 78°
        vy = (dy / R) * 200;
      };
      const end = (e) => {
        if (active === null || (e && e.pointerId !== undefined && e.pointerId !== active)) return;
        active = null;
        vx = vy = 0;
        knob.style.transform = '';
        cancelAnimationFrame(raf);
      };
      joy.addEventListener('pointerdown', (e) => {
        if (this.showcaseOn) return;
        e.preventDefault();
        e.stopPropagation();
        active = e.pointerId;
        try {
          joy.setPointerCapture(e.pointerId);
        } catch (err) {
          /* 抓不住指针也能用 */
        }
        last = performance.now();
        move(e);
        raf = requestAnimationFrame(step);
      });
      joy.addEventListener('pointermove', move);
      joy.addEventListener('pointerup', end);
      joy.addEventListener('pointercancel', end);
    }

    // 键盘方向键：不用拖动也能小幅转视角
    const look = (dx, dy, sound) => {
      if (this.showcaseOn) return;
      this.stage.orbitBy(dx, dy);
      if (sound) sfx.tick();
    };
    window.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable)) return;
      const dirs = { ArrowLeft: [6, 0], ArrowRight: [-6, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] };
      const d = dirs[e.key];
      if (!d) return;
      e.preventDefault();
      look(d[0], d[1], !e.repeat);
    });

    // 声音：顶栏音符按钮点开是「音效」「音乐」两行，各有静音键和音量滑杆；
    // 第一次点击 / 按键后开始播背景音乐
    const musicWrap = document.getElementById('music');
    const btnMusic = document.getElementById('btn-music');
    const musicPop = document.getElementById('music-pop');
    const btnMute = document.getElementById('music-mute');
    const musicVol = document.getElementById('music-vol');
    const sfxMute = document.getElementById('sfx-mute');
    const sfxVol = document.getElementById('sfx-vol');
    const syncSound = () => {
      musicVol.value = Math.round(music.vol * 100);
      btnMute.classList.toggle('muted', music.muted);
      btnMute.setAttribute('aria-pressed', String(music.muted));
      sfxVol.value = Math.round(sfx.vol * 100);
      sfxMute.classList.toggle('muted', sfx.muted);
      sfxMute.setAttribute('aria-pressed', String(sfx.muted));
      const musicOff = music.muted || music.vol <= 0;
      const sfxOff = sfx.muted || sfx.vol <= 0;
      btnMusic.classList.toggle('off', musicOff && sfxOff); // 两种声音都关掉时按钮变灰
      btnMusic.classList.toggle('playing', music.started && !musicOff);
    };
    const showMusicPop = (on) => {
      musicPop.hidden = !on;
      btnMusic.setAttribute('aria-expanded', String(on));
    };
    btnMusic.addEventListener('click', () => {
      sfx.ensure();
      music.ensure();
      showMusicPop(musicPop.hidden);
      syncSound();
      sfx.tick();
    });
    btnMute.addEventListener('click', () => {
      music.ensure();
      music.setMuted(!music.muted);
      syncSound();
      sfx.tick();
    });
    musicVol.addEventListener('input', () => {
      music.ensure();
      music.setVol(Number(musicVol.value) / 100);
      if (music.muted && music.vol > 0) music.setMuted(false); // 拉滑杆就取消静音
      syncSound();
    });
    sfxMute.addEventListener('click', () => {
      sfx.ensure();
      sfx.setMuted(!sfx.muted);
      syncSound();
      sfx.tick();
    });
    sfxVol.addEventListener('input', () => {
      sfx.ensure();
      sfx.setVol(Number(sfxVol.value) / 100);
      if (sfx.muted && sfx.vol > 0) sfx.setMuted(false); // 拉滑杆就取消静音
      syncSound();
    });
    sfxVol.addEventListener('change', () => sfx.tick()); // 松手时响一下，听出当前音效音量
    music.onStart = syncSound; // 音乐真正播起来后，音符图标开始摆动
    const kickMusic = () => music.ensure();
    document.addEventListener('pointerdown', (e) => {
      if (!musicPop.hidden && !musicWrap.contains(e.target)) showMusicPop(false); // 点别处收起
      kickMusic();
    });
    // 多挂几个事件：不同浏览器认可的用户操作不一样，任意一次点击 / 触摸 / 按键都让音乐立刻开始
    window.addEventListener('keydown', kickMusic);
    window.addEventListener('click', kickMusic);
    window.addEventListener('touchend', kickMusic, { passive: true });
    syncSound();
    music.ensure(); // 页面一打开就先试着自动播
  }

  trackTouch(e) {
    const t = e.pointerType === 'touch' && this.touches.get(e.pointerId);
    if (t) {
      t.x = e.clientX;
      t.y = e.clientY;
    }
  }

  centroid() {
    let x = 0;
    let y = 0;
    for (const t of this.touches.values()) {
      x += t.x;
      y += t.y;
    }
    return { x: x / this.touches.size, y: y / this.touches.size };
  }

  // 两根手指之间的距离
  spread() {
    const [a, b] = [...this.touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  // 选桌布时桌面中间是空的（和参考图一样），开始制作再把工具摆出来
  setTools(on) {
    this.cook.group.visible = on;
    this.board.visible = on;
    this.apple.group.visible = on;
    this.appleShadow.visible = on;
  }

  // 双指手势开始：把手上的东西放掉
  dropDrag() {
    this.potDrag = null;
    const cur = this.cur;
    if (!cur) return;
    if (cur.onCancel) cur.onCancel(this);
    else if (cur.onUp) cur.onUp(this, null);
  }

  tick(ms) {
    const now = ms / 1000;
    const dt = Math.min(0.25, this.last == null ? 0 : now - this.last); // 切后台回来不会一步跳太远
    this.last = now;
    this.time += dt;
    updateTweens(dt);
    if (this.cur && this.cur.update) this.cur.update(this, dt, this.time);

    // 锅：只要还搭着炉子就坐在炉子上，完全拖出去才落到桌面
    const pg = this.cook.potGroup;
    const onStove = Math.abs(pg.position.x) < 1 + POT.r && Math.abs(pg.position.z) < 1 + POT.r;
    pg.position.y += ((onStove ? POT.stoveH : 0) - pg.position.y) * (1 - Math.exp(-dt * 12));

    // 滚轮转苹果（带一点缓动）
    if (this.spin) {
      const d = this.spin * (1 - Math.exp(-dt * 14));
      this.apple.group.rotation.y += d;
      this.spin -= d;
      if (Math.abs(this.spin) < 1e-4) this.spin = 0;
    }

    // 接触阴影跟着苹果走；抬得越高越淡
    const ap = this.apple.group.position;
    const overBoard = Math.hypot(ap.x - POS.board[0], ap.z - POS.board[2]) < 0.84;
    this.appleShadow.position.set(ap.x, overBoard ? POS.boardH + 0.003 : 0.003, ap.z);
    this.appleShadow.material.opacity = 0.4 * Math.max(0, 1 - (ap.y - this.appleHome.y) / 1.4);

    const orbiting = this.stage.orbiting;
    if (orbiting !== this.viewShown) {
      this.viewShown = orbiting;
      this.btnView.hidden = !orbiting;
    }

    this.cook.update(dt);
    this.sprinkles.update(dt);
    this.updateShards(dt);
    // 中间那颗旋转按钮的文字：正面朝前写"转到背面"，背面朝前写"转回正面"
    const turned = Math.cos((this.cur === this.stages.pack ? this.cup.group : this.apple.group).rotation.y) < 0;
    if (turned !== this.turned) {
      this.turned = turned;
      this.turnLabel.textContent = turned ? '转回正面' : '转到背面';
    }
    if (!this.showcaseOn) this.stage.render();
  }

  async goto(id) {
    const next = this.stages[id];
    if (!next) return;
    if (this.cur && this.cur.exit) this.cur.exit(this);
    this.cur = next;
    document.body.dataset.stage = id; // 给样式用：不同阶段选项栏可以停在不同位置
    this.token += 1;
    const token = this.token;
    try {
      await next.enter(this);
    } catch (err) {
      console.error(err);
      ui.toast('出了点问题：' + (err && err.message ? err.message : err));
    }
    if (token === this.token) this.busy = false;
  }

  setStep(id) {
    const list = this.state.path === 'whole' ? STEPS.filter((s) => s.id !== 'pack') : STEPS;
    ui.setSteps(list, id);
  }

  setCloth(i) {
    this.state.cloth = i;
    this.stage.applyCloth(i);
  }

  setApple(id) {
    this.state.apple = id;
    this.apple.setVariety(id);
  }

  // 糖浆颜色（色轮选出来的 HSL）：同步到锅里、苹果糖壳和碎屑
  setSyrupColor(hsl) {
    this.state.syrup = { ...hsl };
    const c = new THREE.Color().setHSL(hsl.h / 360, hsl.s, hsl.l, THREE.SRGBColorSpace);
    this.cook.setSyrupColor(c);
    this.apple.setTint(c);
  }

  // ---------- 指针 / 拾取 ----------
  setPointer(e) {
    this.pointer.x = (e.clientX / this.stage.w) * 2 - 1;
    this.pointer.y = -(e.clientY / this.stage.h) * 2 + 1;
  }

  pick(objects, recursive = true) {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(objects, recursive);
    return hits.find((h) => shown(h.object)) || null; // 隐藏的东西（比如还没选中的蝴蝶结）不算
  }

  // 指针射线与高度 y 的水平面的交点
  planePoint(e, y) {
    return this.rayPoint(e, new THREE.Plane(new THREE.Vector3(0, 1, 0), -y));
  }

  // 指针射线与任意平面的交点
  rayPoint(e, plane) {
    this.setPointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  // 过 point、正对相机的竖直平面：在上面拖东西，左右拖 = 左右移，上下拖 = 上下移
  facingPlane(point) {
    const n = new THREE.Vector3();
    this.camera.getWorldDirection(n);
    n.y = 0;
    if (n.lengthSq() < 1e-6) n.set(0, 0, -1);
    n.normalize();
    return new THREE.Plane().setFromNormalAndCoplanarPoint(n, point);
  }

  // 世界坐标 → 屏幕像素
  screenPoint(v) {
    const p = v.clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.stage.w, y: ((1 - p.y) / 2) * this.stage.h };
  }

  // ---------- 拖锅 ----------
  grabPot(e) {
    if (!this.cook.group.visible) return false;
    if (this.cur === this.stages.cloth || this.cur === this.stages.apple) return false; // 选桌布、选苹果时锅只是摆着看，不能拖
    if (this.apple.group.visible && this.pick([this.apple.group, this.apple.stick], true)) return false; // 点到苹果或棍子：交给当前环节 // 苹果挡在前面：先拿苹果
    const hit = this.pick([this.cook.potGroup], true);
    if (!hit) return false;
    const p = this.planePoint(e, hit.point.y);
    if (!p) return false;
    this.potDrag = { y: hit.point.y, off: this.cook.potGroup.getWorldPosition(new THREE.Vector3()).sub(p) };
    this.canvas.setPointerCapture(e.pointerId);
    return true;
  }

  movePot(e) {
    const d = this.potDrag;
    const p = this.planePoint(e, d.y);
    if (!p) return;
    const v = this.cook.group.worldToLocal(p.add(d.off));
    v.x = Math.min(3.6, Math.max(-1.5, v.x));
    v.z = Math.min(2.4, Math.max(-1.6, v.z));
    // 不压到案板、杯子和桌上的摆件上
    for (const [c, r] of [[POS.board, 0.84], [POS.cup, 0.5]]) pushOut(v, c[0], c[2], r + POT.r + 0.06);
    for (const [x, z, r] of PROP_CIRCLES) pushOut(v, x, z, r + POT.r + 0.05);
    const pos = this.cook.potGroup.position;
    pos.x = v.x;
    pos.z = v.z;
  }

  // 指针是否打在杯身装饰层上 → { u, v }
  cupUV(e) {
    return this.decalUV(this.decal, e);
  }

  // 指针指着整颗苹果糖表面的哪一点（装饰层上的 u, v）；没指在苹果上返回 null
  appleUV(e) {
    return this.decalUV(this.appleDecal, e);
  }

  // 指针指着装饰层（杯身 / 苹果表面）的哪一点：{u, v}；没指在上面返回 null。
  // 正巧点在贴图接缝那条线上时，射线会从两个三角形的缝里漏过去，这时把射线稍微偏一点再试
  decalUV(decal, e) {
    this.setPointer(e);
    const px = this.pointer.x;
    for (const dx of [0, 0.0006, -0.0006, 0.0015, -0.0015]) {
      this.pointer.x = px + dx;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hit = this.pick([decal.front], false);
      if (hit) {
        this.pointer.x = px;
        return decal.uvFromWorld(hit.point);
      }
    }
    this.pointer.x = px;
    return null;
  }

  // 模拟压感：有真压感（笔 / 部分触屏）就用真值，否则按"画得慢就粗、画得快就细"
  pressure(e) {
    const now = performance.now();
    const dt = Math.max(1, now - (this.pT || now));
    const dist = Math.hypot(e.clientX - (this.pX ?? e.clientX), e.clientY - (this.pY ?? e.clientY));
    this.pT = now;
    this.pX = e.clientX;
    this.pY = e.clientY;
    let p = 0.72 - (dist / dt) * 0.32;
    if (e.pointerType !== 'mouse' && e.pressure > 0 && e.pressure !== 0.5) p = e.pressure;
    p = Math.min(0.75, Math.max(0.15, p));
    this.p = this.p == null ? p : this.p + (p - this.p) * 0.35;
    return this.p;
  }

  sprinkleAt(point, normal) {
    const now = performance.now();
    const far = !this.spLast || this.spLast.distanceTo(point) > 0.05;
    if (!far && now - (this.spT || 0) < 130) return false;
    this.spLast = point.clone();
    this.spT = now;
    this.sprinkles.scatter(this.state.sprinkleType, point, normal, 3);
    sfx.sprinkle();
    return true;
  }

  // ---------- 特效 ----------
  burstShards(center, phi, n) {
    const dir = new THREE.Vector3(Math.cos(phi), 0, Math.sin(phi));
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    for (let i = 0; i < n && this.shards.length < 260; i++) {
      const p = center.clone().addScaledVector(dir, rand(-0.3, 0.3)).addScaledVector(perp, rand(-0.04, 0.04));
      p.y += rand(-0.2, 0.26);
      const side = Math.random() < 0.5 ? -1 : 1;
      const v = perp.clone().multiplyScalar(side * rand(0.5, 1.6)).add(new THREE.Vector3(rand(-0.3, 0.3), rand(0.8, 2.2), rand(-0.3, 0.3)));
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, TAU), rand(0, TAU), rand(0, TAU)));
      this.shards.push({
        p, v, q, rest: false, scale: rand(0.6, 1.5),
        spin: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)),
      });
    }
    this.shardMesh.count = this.shards.length;
  }

  updateShards(dt) {
    if (!this.shards.length) return;
    let dirty = false;
    const m = new THREE.Matrix4();
    const sc = new THREE.Vector3();
    const dq = new THREE.Quaternion();
    const axis = new THREE.Vector3();
    for (const s of this.shards) {
      if (s.rest) continue;
      dirty = true;
      s.v.y -= 7.5 * dt;
      s.p.addScaledVector(s.v, dt);
      const onBoard = Math.hypot(s.p.x - POS.board[0], s.p.z - POS.board[2]) < 0.84;
      const floor = (onBoard ? POS.boardH : 0) + 0.006;
      if (s.p.y < floor) {
        s.p.y = floor;
        if (Math.abs(s.v.y) < 0.6) {
          s.rest = true;
          s.q.setFromEuler(new THREE.Euler(-Math.PI / 2 + rand(-0.12, 0.12), 0, rand(0, TAU)));
        } else {
          s.v.y *= -0.3;
          s.v.x *= 0.5;
          s.v.z *= 0.5;
          s.spin.multiplyScalar(0.5);
        }
      } else {
        const w = s.spin.length();
        if (w > 1e-3) {
          dq.setFromAxisAngle(axis.copy(s.spin).multiplyScalar(1 / w), w * dt);
          s.q.premultiply(dq);
        }
      }
      sc.setScalar(s.scale);
      m.compose(s.p, s.q, sc);
      this.shardMesh.setMatrixAt(this.shards.indexOf(s), m);
    }
    if (dirty) this.shardMesh.instanceMatrix.needsUpdate = true;
  }

  // 从 origin 往下滴 n 滴糖浆，落到 yEnd
  fallDrops(origin, yEnd, n) {
    for (let i = 0; i < n && i < this.drops.length; i++) {
      const d = this.drops[i];
      const ox = origin.x + rand(-0.12, 0.12);
      const oz = origin.z + rand(-0.12, 0.12);
      const oy = origin.y + rand(-0.02, 0.02);
      const delay = i * 0.14 + rand(0, 0.08);
      tween(delay, () => {}, ease.linear).then(() => {
        d.visible = true;
        return tween(0.42, (k) => {
          d.position.set(ox, oy + (yEnd - oy) * k, oz);
          d.scale.set(1, 1 + k * 0.6, 1);
        }, ease.in);
      }).then(() => {
        d.visible = false;
        this.cook.splash = Math.max(this.cook.splash, 0.6);
      });
    }
  }

  // ---------- 成品展示（贺卡 / 导出） ----------
  enterShowcase() {
    const sc = this.showcase;
    sc.headerColor = '#f7f1e5'; // 成品照背后是房间的暗墙，标题统一用浅色
    sc.headerGlow = 'rgba(20,30,24,0.85)';
    this.room.setFov(30);
    this.cook.group.visible = false;
    this.knife.visible = false;
    this.pipingBag.visible = false;
    this.shaker.visible = false;
    this.board.visible = false; // 成品照里不要砧板
    this.shardMesh.visible = false; // 也不要切糖壳时掉下的碎屑
    document.body.classList.add('showcase');
    if (this.state.path === 'cup') {
      this.cup.group.attach(this.sprinkles.group);
      sc.setProduct(this.cup.group, new THREE.Vector3(POS.cup[0], 0.72, POS.cup[2]), 0.76);
    } else {
      this.apple.group.attach(this.sprinkles.group);
      sc.setProduct(this.apple.group, new THREE.Vector3(POS.board[0], STAND_TOP + 0.292 + 0.62, POS.board[2]), 1.25);
    }
    this.showcaseOn = true;
    this.canvas.hidden = true;
    this.canvas2d.hidden = false;
    this.layout2d();
    sc.t0 = this.time;
  }

  layout2d() {
    const top = ui.guideEl.getBoundingClientRect().bottom + 8;
    // 选项栏在右侧时成品照占满高度；竖屏时选项栏在底部，要让出来
    const bottom = this.stage.dock > 0 ? 8 : window.innerHeight - ui.panel.getBoundingClientRect().top + 8;
    this.canvas2d.style.top = `${top}px`;
    this.canvas2d.style.height = `calc(100% - ${top + bottom}px)`;
  }
}
