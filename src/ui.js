// 界面小工具：底部面板、引导气泡、步骤条、提示、弹窗、色轮。
import { makeCanvas } from './core/util.js';

const $ = (s, r = document) => r.querySelector(s);

export const ui = {
  panel: $('#panel'),
  guideEl: $('#guide'),
  steps: $('#side'),
  toastEl: $('#toast'),
  modal: $('#modal'),

  setPanel(html) {
    this.panel.innerHTML = html;
    this.panel.scrollTop = 0;
  },

  on(sel, evt, fn) {
    const el = $(sel, this.panel);
    if (el) el.addEventListener(evt, fn);
    return el;
  },

  all(sel) {
    return [...this.panel.querySelectorAll(sel)];
  },

  guide(text) {
    this.guideEl.textContent = text || '';
  },

  toast(text, ms = 1700) {
    const t = this.toastEl;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this._tt);
    this._tt = setTimeout(() => t.classList.remove('show'), ms);
  },

  // 右侧栏的步骤按钮：list: [{ id, name }]，按顺序标记 已完成 / 进行中
  setSteps(list, activeId) {
    const ai = list.findIndex((s) => s.id === activeId);
    this.steps.innerHTML = list
      .map((s, i) => {
        const mark = i < ai ? '<i>✓</i>' : i > ai ? '<i>›</i>' : '';
        return `<button type="button" class="${i === ai ? 'on' : i < ai ? 'done' : ''}" disabled><svg><use href="#i-${s.id}"/></svg><span>${s.name}</span>${mark}</button>`;
      })
      .join('');
  },

  // 分段滑块：options = [{ v, name }]，cur 当前项；prev 给定时，滑块先停在上一项再滑过来（面板重画后用）
  seg(options, cur, prev) {
    const at = (v) => Math.max(0, options.findIndex((o) => o.v === v));
    const i = at(cur);
    const from = prev == null ? i : at(prev);
    return (
      `<div class="seg${options.length > 3 ? ' four' : ''}" style="--n:${options.length};--i:${from}"${from === i ? '' : ` data-to="${i}"`}><i class="thumb"></i>` +
      options.map((o, k) => `<button type="button" data-v="${o.v}" class="${k === i ? 'on' : ''}">${o.name}</button>`).join('') +
      `</div>`
    );
  },

  // 绑定面板里的分段滑块：点哪项，滑块滑到哪项，并回调 onPick(v)
  bindSeg(onPick) {
    this.all('.seg').forEach((seg) => {
      const btns = [...seg.querySelectorAll('button')];
      if (seg.dataset.to) {
        const to = seg.dataset.to;
        requestAnimationFrame(() => requestAnimationFrame(() => seg.style.setProperty('--i', to)));
      }
      btns.forEach((b, k) =>
        b.addEventListener('click', () => {
          seg.style.setProperty('--i', k);
          btns.forEach((x) => x.classList.toggle('on', x === b));
          onPick(b.dataset.v);
        }),
      );
    });
  },

  openModal(html) {
    this.modal.innerHTML = `<div class="sheet">${html}</div>`;
    this.modal.hidden = false;
  },

  closeModal() {
    this.modal.hidden = true;
    this.modal.innerHTML = '';
  },
};

function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

// 色轮：角度 = 色相，半径 = 饱和度，深浅由滑块控制。hsl = { h: 0..360, s: 0..1, l: 0..1 }
// 每次变化都会回调 onPick(hsl)。
export class ColorWheel {
  constructor(canvas, hsl, onPick) {
    this.cv = canvas;
    this.n = canvas.width;
    this.R = this.n / 2 - 8;
    this.hsl = { ...hsl };
    this.onPick = onPick;
    this.base = makeCanvas(this.n, this.n);
    this.paint();
    this.draw();
    const pick = (e) => {
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width - 0.5) * this.n;
      const y = ((e.clientY - r.top) / r.height - 0.5) * this.n;
      const d = Math.hypot(x, y);
      if (d > this.R + 8) return;
      this.hsl.h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
      this.hsl.s = Math.min(1, Math.max(0.08, d / this.R));
      this.draw();
      this.onPick(this.hsl);
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      this.dragging = true;
      pick(e);
    });
    canvas.addEventListener('pointermove', (e) => this.dragging && pick(e));
    const end = () => (this.dragging = false);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  setLightness(l) {
    this.hsl.l = l;
    this.paint();
    this.draw();
    this.onPick(this.hsl);
  }

  // 按当前深浅重画色轮：所见即所得
  paint() {
    const n = this.n;
    const g = this.base.getContext('2d');
    const img = g.createImageData(n, n);
    const d = img.data;
    const { l } = this.hsl;
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const dx = x + 0.5 - n / 2;
        const dy = y + 0.5 - n / 2;
        const r = Math.hypot(dx, dy);
        if (r > this.R + 1) continue;
        const [cr, cg, cb] = hslToRgb(((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360, Math.min(1, r / this.R), l);
        const i = (y * n + x) * 4;
        d[i] = cr;
        d[i + 1] = cg;
        d[i + 2] = cb;
        d[i + 3] = 255 * Math.min(1, this.R + 0.5 - r);
      }
    }
    g.putImageData(img, 0, 0);
  }

  draw() {
    const g = this.cv.getContext('2d');
    g.clearRect(0, 0, this.n, this.n);
    g.drawImage(this.base, 0, 0);
    const a = (this.hsl.h * Math.PI) / 180;
    const x = this.n / 2 + Math.cos(a) * this.hsl.s * this.R;
    const y = this.n / 2 + Math.sin(a) * this.hsl.s * this.R;
    g.lineWidth = 6;
    g.strokeStyle = 'rgba(43,42,38,0.55)';
    g.beginPath();
    g.arc(x, y, 13, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3.5;
    g.strokeStyle = '#fffdf7';
    g.beginPath();
    g.arc(x, y, 13, 0, Math.PI * 2);
    g.stroke();
  }
}
