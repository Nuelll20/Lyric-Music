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

// Membaca lagu dari penghubung lokal (bridge/server.py).
export class BridgeSource {
  constructor(onSong, onState) {
    this.onSong = onSong; this.onState = onState;
    this.playing = false; this.base = 0; this.rate = 1; this.from = performance.now(); this.key = null;
    this.poll();
  }
  time() { return this.playing ? this.base + (performance.now() - this.from) / 1000 * this.rate : this.base; }
  correct(target) {
    const now = this.time(), drift = target - now;
    // Selisih kecil dikejar dengan mengubah laju jam sedikit, supaya gerak tidak tersentak tiap laporan.
    this.base = Math.abs(drift) > 1 || !this.playing ? target : now;
    this.rate = this.base === target || Math.abs(drift) < 0.05 ? 1 : 1 + Math.max(-0.08, Math.min(0.08, drift * 0.3));
    this.from = performance.now();
  }
  async poll() {
    if (this.closed) return;
    try {
      const sent = performance.now();
      const now = await (await fetch('/api/now', { cache: 'no-store' })).json();
      const lag = (performance.now() - sent) / 2000;
      if (this.closed) return;
      if (!now.active) { this.playing = false; this.onState(now.error || 'Putar lagu di Spotify untuk memulai.'); }
      else {
        const key = [now.title, now.artist, now.album].join('|');
        if (key !== this.key) {
          this.key = key; this.playing = now.playing;
          this.base = now.position + lag; this.rate = 1; this.from = performance.now();
          this.song = now;
          this.load(now, key);
        } else {
          this.correct(now.position + (now.playing ? lag : 0));
          this.playing = now.playing;
        }
      }
    } catch { this.playing = false; this.key = null; this.onState('Penghubung lokal terputus. Jalankan lagi mulai.bat.'); }
    setTimeout(() => this.poll(), 800);
  }
  async load(song, key) {
    this.onSong(song, '', 'Mencari lirik…');
    let r;
    try { r = await (await fetch('/api/lyrics?' + new URLSearchParams({ title: song.title, artist: song.artist, album: song.album, duration: song.duration }))).json(); }
    catch { r = { error: 'Lirik gagal diambil.' }; }
    if (key === this.key && !this.closed) this.onSong(song, r.synced || '', r.synced ? '' : r.error || 'Lirik bersinkron waktu belum tersedia untuk lagu ini.');
  }
  close() { this.closed = true; }
}
