// 贴纸素材：用户给的两张拼图用离线脚本抠掉白底、切成一张张带透明底的小图
import x0 from '../assets/stickers/xmas-00.webp';
import x1 from '../assets/stickers/xmas-01.webp';
import x2 from '../assets/stickers/xmas-02.webp';
import x3 from '../assets/stickers/xmas-03.webp';
import x4 from '../assets/stickers/xmas-04.webp';
import x5 from '../assets/stickers/xmas-05.webp';
import x6 from '../assets/stickers/xmas-06.webp';
import x7 from '../assets/stickers/xmas-07.webp';
import x8 from '../assets/stickers/xmas-08.webp';
import x9 from '../assets/stickers/xmas-09.webp';
import x10 from '../assets/stickers/xmas-10.webp';
import x11 from '../assets/stickers/xmas-11.webp';
import x12 from '../assets/stickers/xmas-12.webp';
import x13 from '../assets/stickers/xmas-13.webp';
import x14 from '../assets/stickers/xmas-14.webp';
import x15 from '../assets/stickers/xmas-15.webp';
import x16 from '../assets/stickers/xmas-16.webp';
import x17 from '../assets/stickers/xmas-17.webp';
import x18 from '../assets/stickers/xmas-18.webp';
import x19 from '../assets/stickers/xmas-19.webp';
import g0 from '../assets/stickers/gem-00.webp';
import g1 from '../assets/stickers/gem-01.webp';
import g2 from '../assets/stickers/gem-02.webp';
import g3 from '../assets/stickers/gem-03.webp';
import g4 from '../assets/stickers/gem-04.webp';
import g5 from '../assets/stickers/gem-05.webp';
import g6 from '../assets/stickers/gem-06.webp';
import g7 from '../assets/stickers/gem-07.webp';
import g8 from '../assets/stickers/gem-08.webp';
import g9 from '../assets/stickers/gem-09.webp';
import g10 from '../assets/stickers/gem-10.webp';
import g11 from '../assets/stickers/gem-11.webp';
import g12 from '../assets/stickers/gem-12.webp';
import g13 from '../assets/stickers/gem-13.webp';
import g14 from '../assets/stickers/gem-14.webp';
import g15 from '../assets/stickers/gem-15.webp';
import g16 from '../assets/stickers/gem-16.webp';
import g17 from '../assets/stickers/gem-17.webp';
import g18 from '../assets/stickers/gem-18.webp';
import g19 from '../assets/stickers/gem-19.webp';
import g20 from '../assets/stickers/gem-20.webp';
import g21 from '../assets/stickers/gem-21.webp';
import g22 from '../assets/stickers/gem-22.webp';
import g23 from '../assets/stickers/gem-23.webp';
import g24 from '../assets/stickers/gem-24.webp';
import g25 from '../assets/stickers/gem-25.webp';
import g26 from '../assets/stickers/gem-26.webp';
import g27 from '../assets/stickers/gem-27.webp';
import g28 from '../assets/stickers/gem-28.webp';
import g29 from '../assets/stickers/gem-29.webp';
import g30 from '../assets/stickers/gem-30.webp';
import g31 from '../assets/stickers/gem-31.webp';

export const XMAS_STICKERS = [
  { id: 'x0', name: '蝴蝶结', img: x0 },
  { id: 'x1', name: '圣诞球', img: x1 },
  { id: 'x2', name: '拐杖糖', img: x2 },
  { id: 'x3', name: '小汽车', img: x3 },
  { id: 'x4', name: '圣诞树', img: x4 },
  { id: 'x5', name: '姜饼人', img: x5 },
  { id: 'x6', name: '姜饼女孩', img: x6 },
  { id: 'x7', name: '雪人', img: x7 },
  { id: 'x8', name: '驯鹿', img: x8 },
  { id: 'x9', name: '圣诞老人', img: x9 },
  { id: 'x10', name: '圣诞袜', img: x10 },
  { id: 'x11', name: '花环', img: x11 },
  { id: 'x12', name: '礼物盒', img: x12 },
  { id: 'x13', name: '雪花', img: x13 },
  { id: 'x14', name: '姜饼屋', img: x14 },
  { id: 'x15', name: '手套', img: x15 },
  { id: 'x16', name: '信封', img: x16 },
  { id: 'x17', name: '热可可', img: x17 },
  { id: 'x18', name: '冬青', img: x18 },
  { id: 'x19', name: '铃铛', img: x19 },
];

export const GEM_STICKERS = [
  { id: 'g0', name: '红色水钻', img: g0 },
  { id: 'g1', name: '蓝色水钻', img: g1 },
  { id: 'g2', name: '蓝色水钻', img: g2 },
  { id: 'g3', name: '透明水钻', img: g3 },
  { id: 'g4', name: '绿色水钻', img: g4 },
  { id: 'g5', name: '粉色水钻', img: g5 },
  { id: 'g6', name: '粉色水钻', img: g6 },
  { id: 'g7', name: '绿色水钻', img: g7 },
  { id: 'g8', name: '粉色水钻', img: g8 },
  { id: 'g9', name: '紫色水钻', img: g9 },
  { id: 'g10', name: '紫色水钻', img: g10 },
  { id: 'g11', name: '粉色水钻', img: g11 },
  { id: 'g12', name: '金色水钻', img: g12 },
  { id: 'g13', name: '粉色水钻', img: g13 },
  { id: 'g14', name: '紫色水钻', img: g14 },
  { id: 'g15', name: '粉色水钻', img: g15 },
  { id: 'g16', name: '金色水钻', img: g16 },
  { id: 'g17', name: '绿色水钻', img: g17 },
  { id: 'g18', name: '蓝色水钻', img: g18 },
  { id: 'g19', name: '粉色水钻', img: g19 },
  { id: 'g20', name: '金色水钻', img: g20 },
  { id: 'g21', name: '紫色水钻', img: g21 },
  { id: 'g22', name: '金色水钻', img: g22 },
  { id: 'g23', name: '绿色水钻', img: g23 },
  { id: 'g24', name: '粉色水钻', img: g24 },
  { id: 'g25', name: '绿色水钻', img: g25 },
  { id: 'g26', name: '红色水钻', img: g26 },
  { id: 'g27', name: '绿色水钻', img: g27 },
  { id: 'g28', name: '粉色水钻', img: g28 },
  { id: 'g29', name: '粉色水钻', img: g29 },
  { id: 'g30', name: '透明水钻', img: g30 },
  { id: 'g31', name: '蓝色水钻', img: g31 },
];
