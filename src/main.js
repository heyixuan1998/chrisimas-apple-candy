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

(async () => {
  await loadClothImages(); // 桌布图先解码，选项栏缩略图和桌面贴图才画得出来
  window.__game = new Game();
})().catch((err) => {
  console.error(err);
  const el = document.getElementById('guide');
  if (el) el.textContent = '启动失败：' + (err && err.message ? err.message : err) + '（需要支持 WebGL 2 的浏览器）';
});
