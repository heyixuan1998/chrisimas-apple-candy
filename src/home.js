// 首页：盖在游戏上面的一层。
// 底图铺满裁切，标题艺术字悬浮 + 鼠标碰到晃动摇落雪花；「开始制作」淡出首页直接进入游戏；
// 「声音」点开弹出声音设置面板（音效 / 背景音乐 滑杆 + 开关）；「图鉴」点开弹出图鉴面板（3×3 格子展示收藏的苹果糖）。
import bgUrl from './assets/home/bg.webp';
import titleUrl from './assets/home/title.webp';
import startUrl from './assets/home/start.webp';
import soundUrl from './assets/home/sound.webp';
import bookUrl from './assets/home/book.webp';
import panelUrl from './assets/home/panel.webp';
import panelCloseUrl from './assets/home/panel-close.webp';
import bookPanelUrl from './assets/home/book-panel.webp';
import { music } from './core/music.js';
import { sfx } from './core/audio.js';
import { loadCollection, loadCardAnim } from './collection.js';

// 重来时不回首页：重来按钮刷新前打一个标记，刷新后读到就跳过首页
export const SKIP_HOME_KEY = 'apple-candy-skip-home';

// 雪花图标（六角雪花）
const FLAKE_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
  '<path d="M12 2.8V21.2M4.03 7.4L19.97 16.6M19.97 7.4L4.03 16.6"/>' +
  '<path d="M12 5.8L8.4 5.3M12 5.8L15.6 5.3M12 18.2L8.4 18.7M12 18.2L15.6 18.7' +
  'M17.4 15.1L19.6 12.3M17.4 15.1L16 18.4M6.6 8.9L4.4 11.7M6.6 8.9L8 5.6' +
  'M6.6 15.1L8 18.4M6.6 15.1L4.4 12.3M17.4 8.9L16 5.6M17.4 8.9L19.6 11.7"/></g></svg>';

export function showHome() {
  let skip = false;
  try {
    skip = sessionStorage.getItem(SKIP_HOME_KEY) === '1';
    if (skip) sessionStorage.removeItem(SKIP_HOME_KEY);
  } catch (e) {
    /* 隐私模式下读不到，就正常显示首页 */
  }
  if (skip) return null;

  const el = document.createElement('div');
  el.id = 'home';
  el.innerHTML =
    `<div class="home-bg" style="background-image:url(${bgUrl})"></div>` +
    `<div class="home-inner">` +
    `<div class="home-title" id="home-title">` +
    `<div class="home-title-art"><img src="${titleUrl}" alt="圣诞苹果糖" draggable="false"></div>` +
    `</div>` +
    `<button class="home-btn home-start" id="home-start" type="button" aria-label="开始制作">` +
    `<img src="${startUrl}" alt="开始制作" draggable="false">` +
    `</button>` +
    `<div class="home-minis">` +
    `<button class="home-btn home-mini" id="home-sound" type="button" aria-label="声音">` +
    `<img src="${soundUrl}" alt="声音" draggable="false">` +
    `</button>` +
    `<button class="home-btn home-mini" id="home-book" type="button" aria-label="图鉴">` +
    `<img src="${bookUrl}" alt="图鉴" draggable="false">` +
    `</button>` +
    `</div>` +
    `</div>` +
    `<div class="home-snow" id="home-snow" aria-hidden="true"></div>` +
    // 声音设置面板：叠在首页上面，点首页声音挂饰弹出
    `<div class="home-sound-mask" id="home-sound-mask" hidden>` +
    `<div class="hs-panel" role="dialog" aria-modal="true" aria-label="声音设置">` +
    `<img class="hs-art" src="${panelUrl}" alt="" draggable="false">` +
    `<button class="hs-close" id="hs-close" type="button" aria-label="关闭" style="background-image:url(${panelCloseUrl})"></button>` +
    `<div class="hs-row hs-row1">` +
    `<div class="hs-slider" data-kind="sfx" role="slider" aria-label="音效音量" tabindex="0"><div class="hs-fill"></div><div class="hs-knob"></div></div>` +
    `<span class="hs-pct" id="hs-sfx-pct">50%</span>` +
    `<button class="hs-switch" data-kind="sfx" type="button" role="switch" aria-label="音效开关"><i></i></button>` +
    `</div>` +
    `<div class="hs-row hs-row2">` +
    `<div class="hs-slider" data-kind="music" role="slider" aria-label="背景音乐音量" tabindex="0"><div class="hs-fill"></div><div class="hs-knob"></div></div>` +
    `<span class="hs-pct" id="hs-music-pct">50%</span>` +
    `<button class="hs-switch" data-kind="music" type="button" role="switch" aria-label="背景音乐开关"><i></i></button>` +
    `</div>` +
    `</div>` +
    `</div>` +
    // 图鉴面板：叠在首页上面，点首页图鉴挂饰弹出，冰箱里 3×3 个格子放收藏的苹果糖
    `<div class="home-book-mask" id="home-book-mask" hidden>` +
    `<div class="hb-panel" role="dialog" aria-modal="true" aria-label="苹果糖图鉴">` +
    `<img class="hb-art" src="${bookPanelUrl}" alt="" draggable="false">` +
    `<div class="hb-slots" id="hb-slots"></div>` +
    `<button class="hb-close" id="hb-close" type="button" aria-label="关闭"></button>` +
    `</div>` +
    `</div>` +
    // 图鉴里点收藏的苹果糖：弹出它当时的贺卡大图（旧版收藏没存贺卡，就放大显示苹果糖并提示）
    `<div class="home-card-mask" id="home-card-mask" hidden>` +
    `<div class="hc-wrap">` +
    `<img class="hc-img" id="hc-img" alt="当时的贺卡" draggable="false">` +
    `<p class="hc-cap" id="hc-cap" hidden>这颗苹果糖还没有存下当时的贺卡</p>` +
    `</div>` +
    `<button class="hc-close" id="hc-close" type="button" aria-label="关闭" style="background-image:url(${panelCloseUrl})"></button>` +
    `</div>`;
  document.body.appendChild(el);

  const title = el.querySelector('#home-title');
  const art = el.querySelector('.home-title-art');
  const snowBox = el.querySelector('#home-snow');
  const startBtn = el.querySelector('#home-start');
  const soundBtn = el.querySelector('#home-sound');
  const bookBtn = el.querySelector('#home-book');

  // 从标题上摇落一簇雪花：各自随机位置、大小、飘向、转速，飘出画面下方后自动移除
  const spawnSnow = (count) => {
    const rect = art.getBoundingClientRect();
    for (let i = 0; i < count; i++) {
      const size = 10 + Math.random() * 12;
      const x = rect.left + rect.width * (0.08 + Math.random() * 0.84);
      const y = rect.top + rect.height * (0.3 + Math.random() * 0.6);
      const drift = (Math.random() - 0.5) * Math.min(150, rect.width * 0.24);
      const fall = Math.max(220, window.innerHeight * (0.5 + Math.random() * 0.35));
      const spin = (Math.random() < 0.5 ? -1 : 1) * (140 + Math.random() * 260);
      const dur = 1900 + Math.random() * 1500;
      const delay = Math.random() * 280;
      const flake = document.createElement('div');
      flake.className = 'home-flake';
      flake.style.width = `${size}px`;
      flake.style.height = `${size}px`;
      flake.style.left = `${x}px`;
      flake.style.top = `${y}px`;
      flake.innerHTML = FLAKE_SVG;
      snowBox.appendChild(flake);
      const anim = flake.animate(
        [
          { transform: 'translate(0px, 0px) rotate(0deg)', opacity: 0 },
          { transform: `translate(${drift * 0.3}px, ${fall * 0.26}px) rotate(${spin * 0.3}deg)`, opacity: 0.95, offset: 0.28 },
          { transform: `translate(${drift * 0.62}px, ${fall * 0.58}px) rotate(${spin * 0.62}deg)`, opacity: 0.8, offset: 0.62 },
          { transform: `translate(${drift}px, ${fall}px) rotate(${spin}deg)`, opacity: 0 },
        ],
        { duration: dur, delay, easing: 'linear', fill: 'both' }
      );
      anim.onfinish = () => flake.remove();
    }
  };

  // 标题：鼠标碰到（手机上点一下）轻轻晃一下，同时摇落雪花
  let lastShake = 0;
  let shakeTimer = 0;
  const shake = () => {
    const now = performance.now();
    if (now - lastShake < 600) return; // 冷却：来回划过不会狂刷
    lastShake = now;
    art.classList.remove('shake');
    void art.offsetWidth; // 强制重排，晃动动画可以反复触发
    art.classList.add('shake');
    clearTimeout(shakeTimer);
    shakeTimer = setTimeout(() => art.classList.remove('shake'), 800);
    spawnSnow(12);
  };
  title.addEventListener('mouseenter', shake);
  title.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse') shake();
  });

  // ---- 声音设置面板：音效 / 背景音乐 各有滑杆和开关，直接控制同一套声音 ----
  const mask = el.querySelector('#home-sound-mask');
  const closeBtn = el.querySelector('#hs-close');
  const rows = [
    { kind: 'sfx', obj: sfx, slider: el.querySelector('.hs-slider[data-kind="sfx"]'), pct: el.querySelector('#hs-sfx-pct'), sw: el.querySelector('.hs-switch[data-kind="sfx"]') },
    { kind: 'music', obj: music, slider: el.querySelector('.hs-slider[data-kind="music"]'), pct: el.querySelector('#hs-music-pct'), sw: el.querySelector('.hs-switch[data-kind="music"]') },
  ];
  const isOn = (obj) => !obj.muted && Math.round(obj.vol * 100) > 0; // 按显示的百分比判断，拖到 0% 就算关
  const syncPanel = () => {
    for (const r of rows) {
      r.slider.style.setProperty('--p', r.obj.vol);
      r.pct.textContent = `${Math.round(r.obj.vol * 100)}%`;
      const on = isOn(r.obj);
      r.sw.classList.toggle('off', !on);
      r.sw.setAttribute('aria-checked', String(on));
    }
  };
  const kick = (r) => {
    if (r.kind === 'sfx') sfx.ensure();
    else music.ensure();
  };
  for (const r of rows) {
    const setFromX = (clientX) => {
      const sr = r.slider.getBoundingClientRect();
      const k = sr.height * (86 / 50); // 圆钮直径（素材里钮 86、轨道高 50），按圆心走过的范围换算
      const x0 = sr.left + k / 2;
      const p = Math.min(1, Math.max(0, (clientX - x0) / (sr.width - k)));
      kick(r);
      r.obj.setVol(p);
      if (r.obj.muted && p > 0) r.obj.setMuted(false); // 拉滑杆就取消静音
      syncPanel();
    };
    r.slider.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      r.slider.setPointerCapture(e.pointerId);
      r.dragging = true;
      setFromX(e.clientX);
    });
    r.slider.addEventListener('pointermove', (e) => {
      if (r.dragging) setFromX(e.clientX);
    });
    const end = () => {
      if (!r.dragging) return;
      r.dragging = false;
      if (r.kind === 'sfx') sfx.tick(); // 松手响一下，听出当前音效音量
    };
    r.slider.addEventListener('pointerup', end);
    r.slider.addEventListener('pointercancel', end);
    r.sw.addEventListener('click', () => {
      kick(r);
      if (isOn(r.obj)) r.obj.setMuted(true);
      else {
        if (Math.round(r.obj.vol * 100) <= 0) r.obj.setVol(0.5); // 音量拖到 0 再打开时回到默认一半
        r.obj.setMuted(false);
      }
      syncPanel();
      sfx.tick();
    });
  }
  let panelOpen = false;
  let closeTimer = 0;
  const openPanel = (on) => {
    clearTimeout(closeTimer);
    if (on) {
      syncPanel();
      mask.hidden = false;
      void mask.offsetWidth; // 强制重排，弹出动画能触发
      mask.classList.add('open');
      panelOpen = true;
      soundBtn.setAttribute('aria-expanded', 'true');
    } else {
      mask.classList.remove('open');
      panelOpen = false;
      soundBtn.setAttribute('aria-expanded', 'false');
      closeTimer = setTimeout(() => (mask.hidden = true), 220);
    }
  };
  soundBtn.addEventListener('click', () => {
    sfx.ensure();
    music.ensure();
    if (!panelOpen && bookOpen) openBook(false); // 打开声音面板时把图鉴收起
    openPanel(!panelOpen);
    sfx.tick();
  });
  closeBtn.addEventListener('click', () => openPanel(false));
  mask.addEventListener('click', (e) => {
    if (e.target === mask) openPanel(false); // 点面板外收起
  });

  // ---- 图鉴面板：冰箱里 3×3 个格子，放做完的苹果糖（做完时自动抠好背景存进来） ----
  const bookMask = el.querySelector('#home-book-mask');
  const bookClose = el.querySelector('#hb-close');
  const slotBox = el.querySelector('#hb-slots');
  // 格子在图鉴素材（1284×1199）里的位置，换算成百分比
  const SLOT_COLS = [[33.02, 16.2], [51.79, 16.12], [71.03, 16.2]];
  const SLOT_ROWS = [[24.6, 11.51], [45.45, 11.34], [66.64, 11.51]];
  const syncBook = () => {
    const list = loadCollection();
    slotBox.textContent = '';
    let i = 0;
    for (const [top, h] of SLOT_ROWS) {
      for (const [left, w] of SLOT_COLS) {
        const cell = document.createElement('div');
        cell.className = 'hb-slot';
        cell.style.cssText = `left:${left}%;top:${top}%;width:${w}%;height:${h}%`;
        const entry = list[i++];
        if (entry && entry.apple) {
          const img = document.createElement('img');
          img.src = entry.apple;
          img.alt = '收藏的苹果糖';
          img.draggable = false;
          cell.appendChild(img);
          // 存了当时的贺卡：点这颗苹果糖看回那张贺卡；旧版收藏没存贺卡，点开就放大看苹果糖
          cell.classList.add('clickable');
          cell.title = entry.card ? '点击查看当时的贺卡' : '点击查看';
          cell.addEventListener('click', () => {
            sfx.pop();
            openCard(entry);
          });
        }
        slotBox.appendChild(cell);
      }
    }
  };
  // ---- 贺卡大图：点图鉴里的苹果糖弹出 ----
  const cardMask = el.querySelector('#home-card-mask');
  const cardImg = el.querySelector('#hc-img');
  const cardCap = el.querySelector('#hc-cap');
  const cardClose = el.querySelector('#hc-close');
  let cardTimer = 0;
  let cardAnimUrl = null; // 当前正在放的贺卡动图（blob URL）
  let cardSeq = 0;
  const releaseAnim = () => {
    if (cardAnimUrl) {
      URL.revokeObjectURL(cardAnimUrl);
      cardAnimUrl = null;
    }
  };
  const openCard = (entry) => {
    clearTimeout(cardTimer);
    releaseAnim();
    const seq = ++cardSeq;
    const appleOnly = !entry.card;
    // 先放静态贺卡图（清晰版）垫着；有做好的动图就换成循环动图
    cardImg.src = entry.card || entry.apple;
    cardImg.classList.toggle('apple', appleOnly);
    cardCap.hidden = !appleOnly;
    cardMask.hidden = false;
    void cardMask.offsetWidth; // 强制重排，弹出动画能触发
    cardMask.classList.add('open');
    if (!appleOnly && entry.id) {
      loadCardAnim(entry.id).then((blob) => {
        if (!blob || seq !== cardSeq) return; // 已经关了或换了另一条
        releaseAnim();
        cardAnimUrl = URL.createObjectURL(blob);
        cardImg.src = cardAnimUrl;
      });
    }
  };
  const closeCard = () => {
    if (cardMask.hidden) return;
    cardMask.classList.remove('open');
    cardSeq++;
    cardTimer = setTimeout(() => {
      cardMask.hidden = true;
      releaseAnim();
    }, 200);
  };
  cardClose.addEventListener('click', () => {
    sfx.tick();
    closeCard();
  });
  cardMask.addEventListener('click', (e) => {
    if (e.target === cardMask) closeCard(); // 点贺卡外面收起
  });
  let bookOpen = false;
  let bookTimer = 0;
  const openBook = (on) => {
    clearTimeout(bookTimer);
    if (on) {
      syncBook();
      bookMask.hidden = false;
      void bookMask.offsetWidth; // 强制重排，弹出动画能触发
      bookMask.classList.add('open');
      bookOpen = true;
      bookBtn.setAttribute('aria-expanded', 'true');
    } else {
      closeCard(); // 收起图鉴时连贺卡大图一起收
      bookMask.classList.remove('open');
      bookOpen = false;
      bookBtn.setAttribute('aria-expanded', 'false');
      bookTimer = setTimeout(() => (bookMask.hidden = true), 220);
    }
  };
  bookBtn.addEventListener('click', () => {
    sfx.ensure();
    if (!bookOpen && panelOpen) openPanel(false); // 打开图鉴时把声音面板收起
    openBook(!bookOpen);
    sfx.tick();
  });
  bookClose.addEventListener('click', () => openBook(false));
  bookMask.addEventListener('click', (e) => {
    if (e.target === bookMask) openBook(false); // 点面板外收起
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!cardMask.hidden) closeCard();
    else if (panelOpen) openPanel(false);
    else if (bookOpen) openBook(false);
  });
  syncPanel();

  // 三个按钮 + 两个面板的关闭按钮：按下缩小，松开回弹
  const btns = [startBtn, soundBtn, bookBtn, closeBtn, bookClose, cardClose];
  const timers = new Map();
  const press = (b) => {
    clearTimeout(timers.get(b));
    b.__downAt = performance.now();
    b.classList.add('down');
  };
  const lift = (b) => {
    if (!b.classList.contains('down')) return;
    // 点得再快也先缩到位再弹回来，保证每次点击都看得到「缩小 + 回弹」
    const wait = Math.max(0, 55 - (performance.now() - (b.__downAt || 0)));
    clearTimeout(timers.get(b));
    timers.set(
      b,
      setTimeout(() => b.classList.remove('down'), wait)
    );
  };
  const liftAll = () => btns.forEach(lift);
  for (const b of btns) {
    b.addEventListener('pointerdown', () => press(b));
    b.addEventListener('pointerleave', () => lift(b)); // 按住拖出按钮也弹回
    b.addEventListener('pointerup', () => lift(b));
    b.addEventListener('pointercancel', () => lift(b));
    // 键盘回车 / 空格触发时也给同样的按压效果
    b.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) press(b);
    });
    b.addEventListener('keyup', (e) => {
      if (e.key === 'Enter' || e.key === ' ') lift(b);
    });
  }
  window.addEventListener('pointerup', liftAll);
  window.addEventListener('pointercancel', liftAll);

  // 开始制作：按下的缩小弹回来一点就淡出首页，露出后面的游戏界面
  let left = false;
  startBtn.addEventListener('click', () => {
    if (left) return;
    left = true;
    // 触屏设备点「开始制作」时顺手进全屏（这次点击就是浏览器认可的用户操作）；不支持就算了
    if (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && window.__game && window.__game.enterFullscreen) {
      try {
        window.__game.enterFullscreen(true);
      } catch (e) {
        /* 忽略 */
      }
    }
    setTimeout(() => {
      el.classList.add('leaving');
      setTimeout(() => {
        window.removeEventListener('pointerup', liftAll);
        window.removeEventListener('pointercancel', liftAll);
        el.remove();
      }, 320);
    }, 50);
  });

  return el;
}
