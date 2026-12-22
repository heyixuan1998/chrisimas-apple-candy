// 选照片 → 做成贴纸。两种做法：整张贴（照片原样贴上去）、抠图（去掉背景，画笔圈住的地方整块保留）。
// 杯子和整颗苹果糖共用这一套。全程在本机画布上完成，照片不会上传。
import { ui } from '../ui.js';
import { sfx } from '../core/audio.js';
import { PhotoCutout, wholeSticker, CUT } from './cutout.js';

const TIPS = {
  whole: '整张照片原样贴上去，会跟着苹果或杯子的曲面走。',
  cut: '已自动去掉背景。用画笔圈一圈，圈住的地方整块保留；橡皮可以把多余的部分擦掉。',
};

export function pickPhoto(onSticker) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      openDialog(img, onSticker);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      ui.toast('这张图片打不开');
    };
    img.src = url;
  });
  input.click();
}

// 弹窗里的分段滑块（不和选项栏里的混在一起）
function bindSeg(seg, onPick) {
  const btns = [...seg.querySelectorAll('button')];
  btns.forEach((b, k) =>
    b.addEventListener('click', () => {
      seg.style.setProperty('--i', k);
      btns.forEach((x) => x.classList.toggle('on', x === b));
      onPick(b.dataset.v);
    }),
  );
}

function openDialog(img, onSticker) {
  const co = new PhotoCutout();
  co.load(img);
  let mode = 'whole';
  let eraser = false;
  let size = 16; // 画笔半径（画布像素）
  ui.openModal(
    `<h3>照片贴纸</h3>` +
      ui.seg([{ v: 'whole', name: '整张贴' }, { v: 'cut', name: '抠图' }], mode) +
      `<p id="co-tip"></p>` +
      `<div class="preview" id="co-preview"><i class="brush-ring" id="co-ring" hidden></i></div>` +
      `<div id="co-tools">` +
      `<div class="range-row"><span>容差</span><input type="range" id="co-tol" min="12" max="80" step="2" value="${co.tol}">` +
      `<span>画笔</span><input type="range" id="co-size" min="4" max="40" step="2" value="${size}"></div>` +
      ui.seg([{ v: 'keep', name: '圈住保留' }, { v: 'erase', name: '橡皮擦掉' }], 'keep') +
      `<div class="row"><button class="btn ghost sm grow" id="co-undo">撤销一笔</button><button class="btn ghost sm grow" id="co-reset">重来</button></div>` +
      `</div>` +
      `<div class="row" style="margin-top:10px"><button class="btn ghost grow" id="co-cancel">取消</button>` +
      `<button class="btn primary grow" id="co-ok">做成贴纸</button></div>`,
  );
  const $ = (id) => document.getElementById(id);
  const preview = $('co-preview');
  const ring = $('co-ring');
  const tools = $('co-tools');
  const tip = $('co-tip');
  preview.prepend(co.cv);
  preview.prepend(img);

  const show = () => {
    const cut = mode === 'cut';
    img.hidden = cut;
    co.cv.hidden = !cut;
    tools.hidden = !cut;
    tip.textContent = `${TIPS[mode]}照片只在本机处理，不会上传。`;
  };
  const segs = ui.modal.querySelectorAll('.seg');
  bindSeg(segs[0], (v) => {
    mode = v;
    sfx.tick();
    show();
  });
  bindSeg(segs[1], (v) => {
    eraser = v === 'erase';
    sfx.tick();
  });

  // 画笔大小跟着指针走
  const moveRing = (e) => {
    const r = co.cv.getBoundingClientRect();
    const rad = size * (r.width / CUT);
    ring.style.width = ring.style.height = `${rad * 2}px`;
    ring.style.transform = `translate(${e.clientX - r.left - rad}px, ${e.clientY - r.top - rad}px)`;
  };
  const at = (e) => {
    const r = co.cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  co.cv.addEventListener('pointerdown', (e) => {
    co.cv.setPointerCapture(e.pointerId);
    co.strokeBegin(eraser, size);
    const [x, y] = at(e);
    co.strokeTo(x, y);
    moveRing(e);
  });
  co.cv.addEventListener('pointermove', (e) => {
    if (co.cur) {
      const [x, y] = at(e);
      co.strokeTo(x, y);
    }
    moveRing(e);
  });
  const end = () => co.strokeEnd();
  co.cv.addEventListener('pointerup', end);
  co.cv.addEventListener('pointercancel', end);
  co.cv.addEventListener('pointerenter', () => (ring.hidden = false));
  co.cv.addEventListener('pointerleave', () => (ring.hidden = true));

  $('co-tol').addEventListener('input', (e) => {
    co.tol = Number(e.target.value);
    co.auto();
  });
  $('co-size').addEventListener('input', (e) => (size = Number(e.target.value)));
  $('co-undo').addEventListener('click', () => {
    co.undo();
    sfx.tick();
  });
  $('co-reset').addEventListener('click', () => {
    co.reset();
    sfx.tick();
  });
  $('co-cancel').addEventListener('click', () => ui.closeModal());
  $('co-ok').addEventListener('click', () => {
    const sprite = mode === 'whole' ? wholeSticker(img) : co.toSticker();
    if (!sprite) {
      ui.toast('没抠出主体，用画笔圈出要保留的部分');
      return;
    }
    ui.closeModal();
    onSticker(sprite);
  });
  show();
}
