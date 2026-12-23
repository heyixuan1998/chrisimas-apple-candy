import { Game } from './game.js';
import { loadClothImages } from './gfx/textures.js';

// 老版 iPad Safari（iOS 15 及更早）没有 CanvasRenderingContext2D.roundRect：补一个，否则启动就报错
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  const num = (v) => (v && typeof v === 'object' ? Number(v.x) || 0 : Number(v) || 0);
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const list = r == null ? [0, 0, 0, 0] : Array.isArray(r) ? r : [r, r, r, r];
    const lim = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const c = (v) => Math.max(0, Math.min(lim, num(v)));
    const tl = c(list[0]);
    const tr = c(list.length > 1 ? list[1] : list[0]);
    const br = c(list.length > 2 ? list[2] : list[0]);
    const bl = c(list.length > 3 ? list[3] : list[0]);
    this.moveTo(x + tl, y);
    this.lineTo(x + w - tr, y);
    if (tr) this.arcTo(x + w, y, x + w, y + tr, tr);
    this.lineTo(x + w, y + h - br);
    if (br) this.arcTo(x + w, y + h, x + w - br, y + h, br);
    this.lineTo(x + bl, y + h);
    if (bl) this.arcTo(x, y + h, x, y + h - bl, bl);
    this.lineTo(x, y + tl);
    if (tl) this.arcTo(x, y, x + tl, y, tl);
    this.closePath();
    return this;
  };
}

// 防止浏览器手势 / 侧滑「返回」把游戏页退出去：先垫一条同页历史记录，退回来时立刻补回去
try {
  const guard = () => history.pushState({ appleCandyGuard: 1 }, '', location.href);
  guard();
  window.addEventListener('popstate', () => {
    if (!history.state || !history.state.appleCandyGuard) guard();
  });
} catch (e) {
  /* file:// 等环境不允许改写历史时忽略 */
}

// 手机横握时的竖屏提示：竖过来立刻消失；点一下、或等 3 秒也会自动消失，不拦着玩
try {
  const initRotateTip = () => {
    const tip = document.getElementById('rotate-tip');
    const stay = document.getElementById('rt-stay');
    if (!tip) return;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem('apple-candy-stay-landscape') === '1';
    } catch (e) {
      /* 读不到就按没关过处理 */
    }
    let timer = 0;
    const hide = (remember) => {
      clearTimeout(timer);
      tip.classList.remove('show');
      if (remember) {
        dismissed = true;
        try {
          sessionStorage.setItem('apple-candy-stay-landscape', '1');
        } catch (e) {
          /* 存不了就只关这一次 */
        }
      }
    };
    const sync = () => {
      const portrait = window.innerWidth <= window.innerHeight;
      const phone = Math.min(window.innerWidth, window.innerHeight) <= 520; // 只针对手机横握，平板横屏照常用
      if (coarse && !portrait && phone && !dismissed) {
        if (!tip.classList.contains('show')) {
          tip.classList.add('show');
          clearTimeout(timer);
          timer = setTimeout(() => hide(true), 3200); // 不点也会自己消失
        }
      } else {
        hide(false);
      }
    };
    tip.addEventListener('click', () => hide(true));
    if (stay)
      stay.addEventListener('click', (e) => {
        e.stopPropagation();
        hide(true);
      });
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', () => setTimeout(sync, 150));
    if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', sync);
    sync();
  };
  if (document.readyState === 'complete') initRotateTip();
  else window.addEventListener('load', initRotateTip, { once: true });
} catch (e) {
  /* 忽略 */
}

(async () => {
  await loadClothImages(); // 桌布图先解码，选项栏缩略图和桌面贴图才画得出来
  window.__game = new Game();
})().catch((err) => {
  console.error(err);
  const el = document.getElementById('guide');
  if (el) el.textContent = '启动失败：' + (err && err.message ? err.message : err) + '（需要支持 WebGL 2 的浏览器）';
});
