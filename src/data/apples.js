// 四种苹果：名字、选项栏缩略图（用户给的图）、建模参数。
// shape：sy 整体高矮、waist 底部收多少（1 = 不收）、rw 整体胖瘦、lobes 底部五棱的明显程度
import fujiImg from '../assets/apples/fuji.jpg';
import snakeImg from '../assets/apples/snake.jpg';
import goldenImg from '../assets/apples/golden.jpg';
import greenImg from '../assets/apples/green.jpg';

export const APPLES = [
  { id: 'fuji', name: '红富士', img: fujiImg, shape: { sy: 1, waist: 1, rw: 1, lobes: 0.012 } },
  { id: 'snake', name: '蛇果', img: snakeImg, shape: { sy: 1.17, waist: 0.7, rw: 0.97, lobes: 0.032 } },
  { id: 'golden', name: '黄苹果', img: goldenImg, shape: { sy: 1.05, waist: 0.88, rw: 1, lobes: 0.014 } },
  { id: 'green', name: '青苹果', img: greenImg, shape: { sy: 0.96, waist: 0.95, rw: 1.03, lobes: 0.01 } },
];
