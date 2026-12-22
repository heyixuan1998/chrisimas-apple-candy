// 用户给的桌布图：选项栏缩略图和桌面贴图都用它
import felt from '../assets/cloths/felt.jpg';
import plaid from '../assets/cloths/plaid.jpg';

// tint：布面受光后比贴图亮，按图量出来的亮暗差把贴图压回去，渲染出来才和原图一个颜色
export const CLOTH_IMAGES = [
  { id: 'felt', name: '松绿金星', img: felt, tint: 0.7, sheen: 0.9, sheenColor: '#6fa58a', rough: 0.88, spec: 0.2 },
  { id: 'plaid', name: '墨绿菱格', img: plaid, tint: 0.72, sheen: 0.8, sheenColor: '#6fa58a', rough: 0.88, spec: 0.2 },
];
