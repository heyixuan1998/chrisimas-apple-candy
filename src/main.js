import { Game } from './game.js';
import { loadClothImages } from './gfx/textures.js';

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

// 手机竖握时的横屏提示：横过来立刻消失；点一下、或等 3 秒也会自动消失，不拦着进首页
try {
  const initRotateTip = () => {
    const tip = document.getElementById('rotate-tip');
    const stay = document.getElementById('rt-stay');
    if (!tip) return;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem('apple-candy-stay-portrait') === '1';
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
          sessionStorage.setItem('apple-candy-stay-portrait', '1');
        } catch (e) {
          /* 存不了就只关这一次 */
        }
      }
    };
    const sync = () => {
      const portrait = window.innerWidth <= window.innerHeight;
      const small = Math.min(window.innerWidth, window.innerHeight) <= 1024;
      if (coarse && portrait && small && !dismissed) {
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
