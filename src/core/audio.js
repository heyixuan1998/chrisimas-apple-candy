// 音效：全部用 WebAudio 现场合成，不依赖任何音频文件。
// 只有"做"的反馈，没有任何"做得多好"的提示音。
class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.vol = 0.5; // 0..1，音效音量（滑杆），默认和原来的固定音量一样响
    this.boilNode = null;
  }

  // 浏览器要求首次用户手势后才能出声
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.vol;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuf = this.ctx.createBuffer(1, len, len);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setVol(v) {
    this.vol = Math.min(1, Math.max(0, v));
    if (this.master) this.master.gain.value = this.muted ? 0 : this.vol;
  }

  setMuted(m) {
    this.muted = !!m;
    if (this.master) this.master.gain.value = this.muted ? 0 : this.vol;
  }

  tone(freq, dur = 0.15, { type = 'sine', vol = 0.2, to = 0, delay = 0, attack = 0.006 } = {}) {
    const c = this.ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(this.master);
    o.start(t0);
    o.stop(t0 + dur + 0.03);
  }

  noise(dur = 0.1, { vol = 0.2, hp = 0, lp = 20000, delay = 0 } = {}) {
    const c = this.ensure();
    if (!c) return;
    const t0 = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = s;
    if (hp) {
      const f = c.createBiquadFilter();
      f.type = 'highpass';
      f.frequency.value = hp;
      node.connect(f);
      node = f;
    }
    if (lp < 20000) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(this.master);
    s.start(t0, Math.random() * 0.5);
    s.stop(t0 + dur + 0.03);
  }

  pop() { this.tone(520, 0.09, { to: 880, vol: 0.16 }); }
  tick() { this.noise(0.03, { vol: 0.07, hp: 2500 }); }
  drip() {
    this.tone(900, 0.12, { to: 380, vol: 0.13 });
    this.noise(0.08, { vol: 0.05, hp: 3000, delay: 0.1 });
  }
  thud() { this.tone(140, 0.12, { to: 60, vol: 0.28, type: 'triangle' }); }
  chop() {
    this.noise(0.09, { vol: 0.32, hp: 900, lp: 7000 });
    this.tone(150, 0.1, { to: 70, vol: 0.22, type: 'triangle' });
  }
  crunch() {
    for (let i = 0; i < 5; i++) {
      this.noise(0.05, { vol: 0.12, hp: 2500 + Math.random() * 2500, delay: 0.02 + i * 0.035 + Math.random() * 0.02 });
    }
  }
  ding() {
    this.tone(1318.5, 0.6, { vol: 0.12 });
    this.tone(1975.5, 0.7, { vol: 0.07, delay: 0.06 });
  }
  sparkle() {
    [1568, 2093, 2637].forEach((f, i) => this.tone(f, 0.25, { vol: 0.05, delay: i * 0.06 }));
  }
  squeeze() { this.noise(0.12, { vol: 0.035, lp: 900 }); }
  sprinkle() { this.noise(0.04, { vol: 0.05, hp: 4000 }); }
  clink() { this.tone(2100 + Math.random() * 500, 0.12, { vol: 0.06, type: 'triangle' }); }
  blub() { this.tone(180 + Math.random() * 160, 0.07, { to: 420, vol: 0.025 }); }
  peel() { this.noise(0.07, { vol: 0.08, hp: 1800, lp: 9000 }); }

  // 熬糖时持续的咕嘟底噪
  boil(on) {
    const c = this.ensure();
    if (!c) return;
    if (on && !this.boilNode) {
      const s = c.createBufferSource();
      s.buffer = this.noiseBuf;
      s.loop = true;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 420;
      f.Q.value = 0.8;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.03, c.currentTime + 0.6);
      s.connect(f).connect(g).connect(this.master);
      s.start();
      this.boilNode = { s, g };
    } else if (!on && this.boilNode) {
      const { s, g } = this.boilNode;
      g.gain.cancelScheduledValues(c.currentTime);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.4);
      s.stop(c.currentTime + 0.45);
      this.boilNode = null;
    }
  }
}

export const sfx = new Sfx();
