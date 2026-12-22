// 通用小工具：数学、缓动、补间动画、画布
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const TAU = Math.PI * 2;

export const ease = {
  linear: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inQuad: (t) => t * t,
  outBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};

// 可复现的随机数（纹理、贴纸等需要每次一致的场合）
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// ---------- 补间 ----------
const active = new Set();

// tween(时长, (进度0..1, 原始进度0..1) => void, 缓动) → Promise
export function tween(dur, fn, e = ease.inOut) {
  return new Promise((resolve) => {
    if (dur <= 0) {
      fn(1, 1);
      resolve();
      return;
    }
    active.add({ t: 0, dur, fn, e, resolve });
  });
}

export const wait = (dur) => tween(dur, () => {}, ease.linear);

export function updateTweens(dt) {
  for (const tw of [...active]) {
    tw.t += dt;
    const k = clamp(tw.t / tw.dur);
    tw.fn(tw.e(k), k);
    if (k >= 1) {
      active.delete(tw);
      tw.resolve();
    }
  }
}
