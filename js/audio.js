"use strict";

class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.volume = 1;
    this.bgmGain = null;
    this.bgmTimer = null;
    this.bgmNext = 0;
    this.bgmStep = 0;
  }

  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.42 * this.volume;
    this.master.connect(this.ctx.destination);
    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0.0;
    this.bgmGain.connect(this.master);
    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  resume() {
    this.ensure();
    if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.42 * this.volume;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.42 * v;
  }

  dash() {
    this.noise(0.16, 0.2, "bandpass", 900);
    this.osc("sine", 300, 700, 0.14, 0.08);
  }

  grenadeThrow() {
    this.noise(0.2, 0.18, "bandpass", 500);
    this.osc("square", 240, 480, 0.12, 0.08);
  }

  headshot() {
    this.noise(0.06, 0.3, "highpass", 2200);
    this.osc("square", 2100, 900, 0.07, 0.12);
  }

  scheduleBgmNote(t) {
    if (!this.ctx || !this.bgmGain) return;
    const bass = [55, 55, 65.41, 55, 49, 55, 65.41, 73.42];
    const f = bass[this.bgmStep % bass.length];
    this.bgmStep++;
    const o = this.ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = f;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    o.connect(g).connect(this.bgmGain);
    o.start(t);
    o.stop(t + 0.5);
  }

  startBgm() {
    this.ensure();
    if (!this.ctx || !this.bgmGain || this.bgmTimer) return;
    this.bgmGain.gain.setTargetAtTime(0.06, this.ctx.currentTime, 1.5);
    this.bgmNext = this.ctx.currentTime + 0.2;
    this.bgmStep = 0;
    this.bgmTimer = setInterval(() => {
      while (this.bgmNext < this.ctx.currentTime + 0.4) {
        this.scheduleBgmNote(this.bgmNext);
        this.bgmNext += 0.5;
      }
    }, 180);
  }

  stopBgm() {
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.ctx && this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    }
  }

  osc(type, f0, f1, dur, vol, when = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noise(dur, vol, filterType, freq, when = 0) {
    if (!this.ctx || !this.noiseBuf || this.muted) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  shoot() {
    this.gun("pistol");
  }

  /* 每把枪独立的合成音色：用噪声频段 + 音头 + 低频体感区分 */
  gun(kind) {
    switch (kind) {
      case "pistol":
        this.noise(0.06, 0.42, "highpass", 2100);
        this.osc("square", 1700, 260, 0.05, 0.11);
        this.osc("sine", 220, 80, 0.05, 0.12);
        break;
      case "smg":
        this.noise(0.045, 0.3, "highpass", 1300);
        this.osc("square", 1100 + Math.random() * 250, 220, 0.04, 0.08);
        break;
      case "gatling":
        this.noise(0.035, 0.28, "highpass", 1100);
        this.osc("square", 900 + Math.random() * 200, 190, 0.035, 0.07);
        break;
      case "shotgun":
        this.shotgun();
        break;
      case "rifle":
        this.noise(0.07, 0.5, "highpass", 3200);
        this.osc("sawtooth", 2600, 200, 0.06, 0.12);
        this.osc("sine", 170, 60, 0.07, 0.16);
        break;
      case "rocket":
        this.noise(0.22, 0.32, "bandpass", 460);
        this.osc("sine", 130, 48, 0.22, 0.2);
        this.osc("square", 320, 90, 0.08, 0.1, 0.08);
        break;
      case "laser":
        this.osc("sawtooth", 1500, 300, 0.06, 0.1);
        this.noise(0.04, 0.2, "highpass", 2400);
        break;
      default:
        this.shoot();
    }
  }

  shotgun() {
    this.noise(0.24, 0.6, "lowpass", 1000);
    this.osc("square", 420, 110, 0.18, 0.16);
    this.osc("sine", 110, 50, 0.14, 0.22);
  }

  altFire(kind) {
    switch (kind) {
      case "pistol":
        this.gun("pistol"); this.gun("pistol"); break;
      case "smg":
        for (let i = 0; i < 4; i++) this.gun("smg"); break;
      case "shotgun":
        this.noise(0.4, 0.7, "lowpass", 700);
        this.osc("sine", 90, 34, 0.3, 0.3);
        break;
      case "rifle":
        this.noise(0.16, 0.6, "highpass", 3000);
        this.osc("sawtooth", 3200, 140, 0.12, 0.16);
        this.osc("sine", 140, 40, 0.14, 0.24);
        break;
      case "rocket":
        this.noise(0.3, 0.34, "bandpass", 500);
        this.osc("sine", 170, 60, 0.26, 0.2);
        break;
      default:
        this.gun(kind);
    }
  }

  perfectDodge() {
    this.noise(0.2, 0.35, "bandpass", 2600);
    this.osc("sine", 700, 1500, 0.18, 0.18);
    this.osc("sine", 1400, 2200, 0.14, 0.12, 0.08);
  }

  ultReady() {
    this.osc("triangle", 660, 660, 0.09, 0.2);
    this.osc("triangle", 880, 880, 0.1, 0.2, 0.1);
    this.osc("triangle", 1320, 1320, 0.16, 0.22, 0.2);
  }

  ultimate(kind) {
    switch (kind) {
      case "shockwave":
        this.noise(0.7, 0.7, "lowpass", 1400);
        this.osc("sine", 160, 28, 0.6, 0.35);
        break;
      case "overdrive":
        this.osc("sawtooth", 220, 660, 0.4, 0.24);
        this.osc("square", 880, 1760, 0.3, 0.14, 0.12);
        break;
      case "airstrike":
        this.noise(0.5, 0.5, "lowpass", 500);
        this.osc("sawtooth", 120, 40, 0.5, 0.3);
        break;
      case "elementstorm":
        this.osc("sine", 520, 1040, 0.4, 0.22);
        this.osc("sine", 780, 1560, 0.4, 0.2, 0.12);
        this.noise(0.3, 0.3, "bandpass", 1600);
        break;
      case "bastion":
        this.noise(0.3, 0.4, "lowpass", 300);
        this.osc("triangle", 110, 55, 0.5, 0.3);
        break;
      default:
        this.ultReady();
    }
  }

  spit() {
    this.noise(0.14, 0.22, "bandpass", 620);
    this.osc("sine", 190, 80, 0.14, 0.1);
  }

  weaponSwitch() {
    this.osc("square", 480, 900, 0.06, 0.1);
  }

  hitZombie() {
    this.noise(0.08, 0.24, "lowpass", 500);
    this.osc("triangle", 210, 90, 0.08, 0.16);
  }

  zombieDie() {
    this.osc("sawtooth", 150, 36, 0.35, 0.2);
    this.noise(0.22, 0.28, "lowpass", 700);
  }

  playerHurt() {
    this.osc("sawtooth", 180, 65, 0.28, 0.3);
    this.noise(0.18, 0.3, "lowpass", 400);
  }

  explode() {
    this.noise(0.7, 0.85, "lowpass", 900);
    this.osc("sine", 110, 26, 0.5, 0.4);
  }

  reload() {
    this.osc("square", 900, 620, 0.035, 0.1, 0);
    this.osc("square", 720, 500, 0.035, 0.1, 0.1);
    this.osc("square", 1150, 760, 0.05, 0.12, 0.22);
  }

  pickup() {
    this.osc("sine", 520, 780, 0.11, 0.2);
    this.osc("sine", 780, 1160, 0.12, 0.16, 0.1);
  }

  waveStart() {
    this.osc("sawtooth", 180, 180, 0.28, 0.18);
    this.osc("sawtooth", 240, 240, 0.32, 0.14, 0.16);
  }

  gameOver() {
    this.osc("sawtooth", 200, 46, 1.3, 0.24);
    this.noise(0.9, 0.2, "lowpass", 300);
  }

  click() {
    this.osc("sine", 700, 500, 0.05, 0.14);
  }

  /* ============ 新增音效 ============ */
  crit() {
    this.noise(0.05, 0.4, "highpass", 3000);
    this.osc("square", 2600, 1300, 0.06, 0.14);
  }

  levelup() {
    this.osc("sine", 520, 620, 0.1, 0.22);
    this.osc("sine", 780, 920, 0.12, 0.2, 0.09);
    this.osc("sine", 1040, 1240, 0.16, 0.18, 0.18);
  }

  upgradePick(quality) {
    if (quality === "epic") {
      this.osc("sawtooth", 220, 880, 0.28, 0.2);
      this.osc("square", 880, 1760, 0.22, 0.12, 0.06);
      this.osc("sine", 1320, 2640, 0.3, 0.14, 0.12);
    } else if (quality === "rare") {
      this.osc("triangle", 660, 1320, 0.22, 0.16);
      this.osc("sine", 990, 1980, 0.24, 0.12, 0.08);
    } else {
      this.pickup();
    }
  }

  coin() {
    this.osc("square", 1200, 1200, 0.04, 0.12);
    this.osc("square", 1800, 1800, 0.06, 0.1, 0.04);
  }

  heal() {
    this.osc("sine", 400, 760, 0.16, 0.2);
  }

  chest() {
    this.osc("triangle", 660, 660, 0.08, 0.2);
    this.osc("triangle", 990, 990, 0.08, 0.2, 0.1);
    this.osc("triangle", 1320, 1320, 0.14, 0.22, 0.2);
  }

  evolve() {
    this.osc("sawtooth", 220, 220, 0.22, 0.24);
    this.osc("sawtooth", 330, 330, 0.22, 0.24, 0.18);
    this.osc("sawtooth", 440, 440, 0.3, 0.24, 0.36);
    this.osc("sine", 880, 1760, 0.4, 0.2, 0.36);
  }

  bossIntro() {
    this.osc("sawtooth", 90, 90, 0.4, 0.26);
    this.osc("sawtooth", 120, 120, 0.4, 0.24, 0.3);
    this.osc("sawtooth", 180, 180, 0.6, 0.24, 0.6);
  }

  bossDie() {
    this.osc("sawtooth", 240, 30, 1.0, 0.3);
    this.noise(0.9, 0.5, "lowpass", 600);
  }

  zap() {
    this.osc("square", 2000, 400, 0.06, 0.12);
    this.noise(0.04, 0.2, "highpass", 2600);
  }

  burn() {
    this.noise(0.1, 0.16, "bandpass", 700);
  }

  freeze() {
    this.osc("sine", 1600, 2400, 0.14, 0.14);
    this.noise(0.1, 0.12, "highpass", 3000);
  }

  poison() {
    this.osc("sine", 220, 140, 0.16, 0.14);
  }

  victory() {
    const notes = [523, 659, 784, 1046, 784, 1046, 1318];
    notes.forEach((f, i) => this.osc("triangle", f, f, 0.22, 0.22, i * 0.14));
  }

  buy() {
    this.osc("square", 900, 1400, 0.08, 0.16);
    this.osc("square", 1400, 1800, 0.1, 0.14, 0.08);
  }

  unlock() {
    this.osc("triangle", 660, 660, 0.1, 0.2);
    this.osc("triangle", 880, 880, 0.1, 0.2, 0.12);
    this.osc("triangle", 1100, 1100, 0.16, 0.22, 0.24);
  }
}
