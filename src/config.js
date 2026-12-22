// 场景尺寸与摆位（1 单位 = 10 cm）。所有道具的"工位"集中在这里，方便整体调整。
export const APPLE = { R: 0.33, yBottom: -0.292, yTop: 0.29, shell: 1.014 }; // shell：糖壳比果肉外沿厚多少倍

export const POT = { r: 0.72, wall: 0.03, h: 1.1, base: 0.07, syrupR: 0.685, syrupH: 0.7, stoveH: 0.44 };

// 上半截往外撇的透明杯：肩线（yS）以下细长，以上逐渐变宽到杯口；yStep 以下收两道台阶，每道往里收 step
export const CUP = { h: 0.98, r0: 0.3, rS: 0.348, yS: 0.62, r1: 0.4, wall: 0.012, bottom: 0.03, step: 0.012, yStep: 0.152 };
export const cupOuterR = (y) =>
  y < CUP.yS ? CUP.r0 + ((CUP.rS - CUP.r0) * y) / CUP.yS : CUP.rS + ((CUP.r1 - CUP.rS) * (y - CUP.yS)) / (CUP.h - CUP.yS);
// 杯内壁在高度 y 处的半径，和 props/cup.js 的内壁轮廓一致。台阶区按最窄的那一侧算：
// 装杯落位靠它核对杯壁，宁可保守一点，也别让小块穿出去
export const cupInnerR = (y) => {
  const { h, r0, rS, yS, r1, wall, step, yStep } = CUP;
  if (y < yStep) return r0 - wall - step * 2;
  if (y < yS) return r0 - wall + ((rS - r0) * (y - yStep)) / (yS - yStep);
  if (y < h - 0.014) return rS - wall + ((r1 - rS) * (y - yS)) / (h - 0.014 - yS);
  return r1 - wall;
};

// 杯身可装饰区域（贴纸 / 马克笔层）：底部两道台阶以上到杯口以下
export const DECAL = { y0: 0.16, y1: 0.94, lift: 0.004, w: 1536, h: 768 };

export const POS = {
  pot: [0.4, 0, 0],
  board: [1.0, 0, 2.2], // 苹果木垫板 / 切菜板：在锅的前方，离锅近一些，拖苹果进锅不用走太远
  boardH: 0.06,
  cup: [2.55, 0, 1.0], // 杯子在锅的右侧
};

// 糖浆液面高度（世界坐标）
export const SYRUP_TOP = POT.stoveH + POT.base + POT.syrupH;

export const COLORS = {
  cream: '#f7f1e5',
  pine: '#1f4d3a',
  gold: '#c9a96e',
  red: '#b3262b',
  candy: '#c4121f',
};
