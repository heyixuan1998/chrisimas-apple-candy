// 背景音乐：循环播放圣诞歌曲，进入网页就默认打开。
// 页面一打开就先尝试自动播；浏览器不让无操作出声时，第一次点击 / 触摸 / 按键就立刻开始播。
// （ensure 可以反复调用，播起来后就不再重复启动。）
import bgmUrl from '../assets/music/bgm.mp3';

const MAX = 0.6; // 滑杆拉满时音乐的实际音量，不盖过操作音效
const DEFAULT_VOL = 0.5; // 进入网页的默认音量（滑杆停在 50 格，和音效默认一致）

class Music {
  constructor() {
    this.audio = null;
    this.vol = DEFAULT_VOL; // 0..1，滑杆的位置
    this.muted = false; // 默认打开，不静音
    this.started = false;
    this.onStart = null; // 真正播起来时通知界面（音符图标摆动）
  }

  // 创建播放器并开始循环播放；被浏览器拦住时等下一次用户操作再试
  ensure() {
    if (!this.audio) {
      this.audio = new Audio(bgmUrl);
      this.audio.loop = true;
      this.audio.preload = 'auto';
      this.apply();
    }
    if (this.started) return;
    this.started = true;
    const p = this.audio.play();
    if (p && p.then) {
      p.then(() => {
        if (this.onStart) this.onStart();
      }).catch(() => {
        this.started = false;
      });
    } else if (this.onStart) {
      this.onStart();
    }
  }

  apply() {
    if (!this.audio) return;
    this.audio.volume = this.vol * MAX;
    this.audio.muted = this.muted;
  }

  setVol(v) {
    this.vol = Math.min(1, Math.max(0, v));
    this.apply();
  }

  setMuted(m) {
    this.muted = !!m;
    this.apply();
  }
}

export const music = new Music();
