// Lagu demo asli (lirik dan musik dibuat untuk proyek ini), 96 ketukan per menit.
export const DEMO = { title: 'Kota dari Suara', artist: 'Lagu demo Panggung Lirik', duration: 90 };
export const DEMO_LRC = `
[00:05.00]Malam ini jalanan bernyanyi
[00:10.00]lampu menyala satu per satu
[00:15.00]namamu kutulis setinggi menara
[00:20.00]biar langit ikut membaca
[00:25.00]Nyanyikan, nyalakan
[00:27.50]kota dari suara
[00:30.00]semua yang hilang
[00:32.50]pulang lewat nada
[00:35.00]Nyanyikan, nyalakan
[00:37.50]kota dari suara
[00:40.00]
[00:47.50]Hujan turun jadi ketukan
[00:52.50]langkahmu jadi irama
[00:57.50]aku berjalan di antara kata
[01:02.50]sampai kau terdengar nyata
[01:07.50]Nyanyikan, nyalakan
[01:10.00]kota dari suara
[01:12.50]semua yang hilang
[01:15.00]pulang lewat nada
[01:17.50]Nyanyikan, nyalakan
[01:20.00]kota dari suara
[01:25.00]`;

const EIGHTH = 60 / 96 / 2;
const CHORDS = [[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 60, 64], [55, 59, 62, 69]];
const hz = n => 440 * 2 ** ((n - 69) / 12);

// Synth kecil yang menjadwalkan nada sedikit di depan posisi lagu.
export class DemoSynth {
  start(position) {
    this.ctx ??= new AudioContext();
    this.ctx.resume();
    this.stop();
    this.bus = this.ctx.createGain();
    this.bus.gain.value = 0.5;
    this.bus.connect(this.ctx.destination);
    this.zero = this.ctx.currentTime + 0.05 - position;
    this.step = Math.ceil(position / EIGHTH);
    this.timer = setInterval(() => this.fill(), 60);
    this.fill();
  }
  stop() {
    clearInterval(this.timer);
    this.bus?.disconnect();
    this.bus = null;
  }
  note(type, freq, at, len, gain, slideTo) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + len * 0.6);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g).connect(this.bus); o.start(at); o.stop(at + len);
  }
  fill() {
    while (this.zero + this.step * EIGHTH < this.ctx.currentTime + 0.25) {
      const n = this.step++, song = n * EIGHTH, at = Math.max(this.ctx.currentTime, this.zero + song);
      if (song >= DEMO.duration) return;
      const chord = CHORDS[Math.floor(n / 8) % 4], beat = n % 8;
      const big = (song >= 25 && song < 40) || (song >= 67.5 && song < 85);
      if (beat === 0) for (const p of chord) this.note('triangle', hz(p), at, 2.6, 0.09);
      this.note('sine', hz(chord[n % 4] + 12 + (big && n % 2 ? 12 : 0)), at, 0.5, big ? 0.13 : 0.07);
      if (song >= 5 && beat % 2 === 0) this.note('sine', 150, at, 0.24, beat % 4 && !big ? 0 : 0.5, 45);
      if (song >= 15 && beat % 4 !== 3) this.note(big ? 'sawtooth' : 'triangle', hz(chord[0] - 24), at, 0.28, big ? 0.1 : 0.22);
      if (big && beat % 4 === 2) this.note('square', 1900, at, 0.05, 0.05, 700);
    }
  }
}
