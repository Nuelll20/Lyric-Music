// Tiap sumber punya bentuk sama: song, lrc, playing, time(), dan bila bisa: toggle(), seek().
import { DEMO, DEMO_LRC, DemoSynth } from './demo.js';

export class DemoSource {
  constructor() {
    this.song = DEMO; this.lrc = DEMO_LRC; this.playing = true;
    this.base = 0; this.from = performance.now(); this.synth = new DemoSynth(); this.sound = false;
  }
  time() {
    const t = this.playing ? this.base + (performance.now() - this.from) / 1000 : this.base;
    if (t < DEMO.duration) return t;
    this.seek(0);
    return 0;
  }
  seek(t) {
    this.base = t; this.from = performance.now();
    if (this.sound && this.playing) this.synth.start(t); else this.synth.stop();
  }
  toggle() { const t = this.time(); this.playing = !this.playing; this.seek(t); }
  setSound(on) { this.sound = on; this.seek(this.time()); }
  close() { this.synth.stop(); }
}

export class FileSource {
  constructor(name, lrc, audio) {
    const tag = k => lrc.match(new RegExp(`^\\[${k}:(.*)\\]`, 'im'))?.[1].trim();
    this.song = { title: tag('ti') || name, artist: tag('ar') || '', duration: 0 };
    this.lrc = lrc;
    this.el = new Audio(URL.createObjectURL(audio));
    this.el.addEventListener('loadedmetadata', () => { this.song.duration = this.el.duration; });
    this.el.play().catch(() => {});
  }
  get playing() { return !this.el.paused; }
  time() { return this.el.currentTime; }
  seek(t) { this.el.currentTime = t; }
  toggle() { this.el.paused ? this.el.play().catch(() => {}) : this.el.pause(); }
  close() { this.el.pause(); URL.revokeObjectURL(this.el.src); }
}
