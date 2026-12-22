// 预设贴纸：圣诞贴纸（用户给的拼图里抠出来的 20 张）和水钻（另一张拼图里最大的 32 颗）。
// 每张贴纸有两层：color（看到的颜色）和 ormh（R 高度 / G 粗糙度 / B 金属度）。
// 圣诞贴纸是带白边的平面贴纸；水钻按图里的明暗生成高度和金属度，贴在杯子上会反光。
import { makeCanvas } from '../core/util.js';
import { XMAS_STICKERS, GEM_STICKERS } from '../data/stickers.js';

const load = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('贴纸图加载失败'));
    img.src = src;
  });

// 平面贴纸：贴纸范围内是光滑的覆膜质感，范围外保持透明，不影响杯子本来的材质
function flatSprite(img) {
  const color = makeCanvas(img.naturalWidth, img.naturalHeight);
  const c = color.getContext('2d');
  c.drawImage(img, 0, 0);
  const ormh = makeCanvas(color.width, color.height);
  const o = ormh.getContext('2d');
  o.drawImage(color, 0, 0);
  o.globalCompositeOperation = 'source-in';
  o.fillStyle = 'rgb(0,70,0)';
  o.fillRect(0, 0, ormh.width, ormh.height);
  return { color, ormh, aspect: color.width / color.height };
}

// 水钻：切面的明暗当高度，法线图才有棱有角；整体很光滑、全金属
function gemSprite(img) {
  const color = makeCanvas(img.naturalWidth, img.naturalHeight);
  const c = color.getContext('2d');
  c.drawImage(img, 0, 0);
  const src = c.getImageData(0, 0, color.width, color.height).data;
  const ormh = makeCanvas(color.width, color.height);
  const o = ormh.getContext('2d');
  const out = o.createImageData(ormh.width, ormh.height);
  for (let i = 0; i < src.length; i += 4) {
    if (!src[i + 3]) continue;
    const lum = 0.3 * src[i] + 0.59 * src[i + 1] + 0.11 * src[i + 2];
    out.data[i] = 128 + (lum - 128) * 0.4;
    out.data[i + 1] = 30;
    out.data[i + 2] = 255;
    out.data[i + 3] = src[i + 3];
  }
  o.putImageData(out, 0, 0);
  return { color, ormh, aspect: color.width / color.height };
}

export async function createPresetStickers() {
  const [xmas, gems] = await Promise.all([Promise.all(XMAS_STICKERS.map((s) => load(s.img))), Promise.all(GEM_STICKERS.map((s) => load(s.img)))]);
  return {
    xmas: xmas.map((img, i) => ({ id: XMAS_STICKERS[i].id, name: XMAS_STICKERS[i].name, sprite: flatSprite(img) })),
    gem: gems.map((img, i) => ({ id: GEM_STICKERS[i].id, name: GEM_STICKERS[i].name, sprite: gemSprite(img) })),
  };
}
