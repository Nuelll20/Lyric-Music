// Koreografi: susunan kata, gerak tiap huruf, dan gerak kamera untuk setiap jenis adegan.
import * as THREE from 'three';
import { EM } from './glyphs.js';
import { rnd } from './world.js';
import { actionFor } from './theme.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const lerp = (a, b, k) => a + (b - a) * k;
const out = x => 1 - (1 - clamp(x)) ** 4;
const back = x => { x = clamp(x) - 1; return 1 + 2.7 * x ** 3 + 1.7 * x * x; };
const ROWS = ['monumen', 'jatuh', 'ombak', 'rakit'];

export function chooseShot(s, i, previous, calm, theme) {
  if (s.kind === 'jeda') return 'terbang';
  if (calm) return 'monumen';
  if (s.kind === 'judul') return 'rakit';
  const n = s.words.length;
  const pool = s.chorus ? ['jatuh', 'pilar', 'rakit', 'ombak']
    : n <= 7 ? ['lorong', 'monumen', 'panorama', 'rakit', 'tangga', 'ombak'] : ['monumen', 'ombak', 'rakit', 'jatuh'];
  // Isi baris didahulukan, lalu adegan yang cocok dengan tema lagu.
  const wanted = actionFor(s.text);
  if (wanted && wanted !== previous && (n <= 7 || ROWS.includes(wanted))) return wanted;
  const fits = pool.filter(x => x !== previous && theme.shots.includes(x));
  const options = fits.length ? fits : pool.filter(x => x !== previous);
  return options[(i * 7 + n * 3) % options.length];
}

export function fit(w, h, aspect, fov) {
  const tan = Math.tan(fov * Math.PI / 360);
  return Math.max(h / 2 / tan, w / 2 / (tan * aspect)) * 1.25 + 2;
}

export function arrange(st, aspect, fov) {
  const { words, shot, s } = st;
  if (!words.length) return;
  const limit = aspect > 1 ? 23 : 10.5;
  for (const w of words) w.k = Math.min(1, limit / w.w);
  const width = w => w.w * w.k, widest = Math.max(...words.map(width));
  st.near = Math.max(11, fit(widest, EM * 1.6, aspect, fov));
  if (shot === 'lorong') {
    words.forEach((w, i) => { w.at = V((i % 2 ? 1 : -1) * Math.min(1.2, widest * 0.08), 1.4 + (i % 3) * 0.5, -i * 15); });
  } else if (shot === 'panorama') {
    let a = 0;
    for (const w of words) {
      const half = (width(w) / 2 + 0.7) / st.near;
      a += half; w.angle = a; a += half;
      w.at = V(Math.sin(w.angle) * st.near, 1.4, -Math.cos(w.angle) * st.near);
    }
  } else if (shot === 'tangga') {
    let x = 0;
    words.forEach((w, i) => { x += width(w) / 2; w.at = V(x, 0.6 + i * 2.6, -i * 2.4); x += width(w) / 2 + 0.6; });
  } else if (shot === 'pilar') {
    // Kata bertumpuk di keempat sisi menara yang berputar.
    st.radius = Math.max(3, widest / 2 + 0.6);
    words.forEach((w, i) => { w.angle = i * Math.PI / 2; w.at = V(0, 1.2 + i * 2.9, 0); });
    st.near = st.radius + fit(widest, EM * 2.4, aspect, fov);
  } else {
    const rows = [[]];
    let run = 0;
    for (const w of words) {
      const ww = width(w) + 0.9;
      if (run + ww > limit + 0.9 && rows.at(-1).length) { rows.push([]); run = 0; }
      rows.at(-1).push(w); run += ww;
    }
    const rtl = /[\u0590-\u08ff]/.test(s.text), lead = EM * 1.3;
    st.w = 0;
    rows.forEach((row, r) => {
      const total = row.reduce((n, w) => n + width(w) + 0.9, -0.9);
      st.w = Math.max(st.w, total);
      let x = -total / 2;
      for (const w of rtl ? [...row].reverse() : row) {
        x += width(w) / 2; w.at = V(x, (rows.length - 1 - r) * lead + 1, 0); x += width(w) / 2 + 0.9;
      }
    });
    st.h = rows.length * lead;
    st.far = fit(st.w, st.h + 2.5, aspect, fov);
  }
}

// Posisi pecahan di antara kata, untuk kamera yang mengikuti kata aktif.
function track(st, t) {
  let f = 0;
  for (let i = 1; i < st.words.length; i++) f += ease((t - st.words[i].t + 0.24) / 0.42);
  return f;
}

export function poseWords(st, t, leave, calm, energy) {
  const f = track(st, t), { shot } = st;
  st.words.forEach((w, i) => {
    const g = w.group, since = t - w.t;
    g.position.copy(w.at); g.rotation.set(0, 0, 0); g.scale.setScalar(w.k);
    w.lit = calm ? +(since >= 0) : out(since / 0.22);
    w.flash = calm || since < 0 ? 0 : Math.exp(-since * 3.2);
    if (shot === 'lorong') {
      const past = clamp(f - i), dir = i % 2 ? 1 : -1;
      g.position.x += dir * past * 19; g.rotation.y = -dir * past * 1.2; g.rotation.z = dir * past * 0.35;
    } else if (shot === 'panorama') g.rotation.y = -w.angle;
    else if (shot === 'pilar') {
      // Menara yang berputar, bukan kamera, supaya kamera tidak menabrak gedung.
      const a = w.angle - f * Math.PI / 2; g.position.set(Math.sin(a) * st.radius, w.at.y, Math.cos(a) * st.radius); g.rotation.y = a;
    } else if (shot === 'ombak') {
      g.rotation.x = -Math.PI / 2 + 0.12; g.position.set(w.at.x, 1.3, -w.at.y + st.h / 2);
    }

    w.letters.forEach((l, n) => {
      const m = l.mesh, r = q => rnd(st.i * 31 + i * 17 + n * 5 + q) * 2 - 1;
      const s = since - n * 0.028;
      m.position.set(l.x, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1);
      if (calm) { m.position.y -= leave * 14; return; }
      const live = t * lerp(1, 2.6, energy) + n * 0.55 + i;
      if (shot === 'monumen') {
        // Muncul dari dalam air sambil berputar tegak.
        const a = back((s + 0.22) / 0.55);
        m.position.y = (a - 1) * (w.at.y + 4.5) + Math.sin(live) * 0.07 * a; m.rotation.x = (1 - a) * -1.5; m.rotation.y = (1 - a) * r(1);
      } else if (shot === 'jatuh') {
        const a = clamp((s + 0.26) / 0.26), hop = s > 0 ? Math.abs(Math.sin(s * 8.5)) * Math.exp(-s * 4.5) : 0;
        m.position.y = (1 - a * a) * 26 + hop * 1.5; m.position.z = (1 - a) * r(1) * 6;
        m.rotation.set((1 - a) * r(2) * 3, (1 - a) * r(3) * 3, (1 - a) * r(4) * 2 + hop * r(5) * 0.25);
        const squash = s > 0 ? Math.exp(-s * 9) * 0.35 : 0; m.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
      } else if (shot === 'rakit') {
        // Huruf berhamburan di udara lalu terbang ke tempatnya.
        const a = out((s + 0.55) / 0.75), b = 1 - a, spin = b * 4;
        m.position.set(l.x + (r(1) * 17 + Math.sin(t + n) * 1.5) * b, (Math.abs(r(2)) * 9 + Math.sin(t * 1.3 + n) * 1.2) * b, (r(3) * 14 - 3) * b);
        m.rotation.set(r(4) * spin, r(5) * spin + Math.sin(live * 0.6) * 0.1, r(6) * spin);
      } else if (shot === 'lorong') {
        const a = back((s + 0.4) / 0.6);
        m.rotation.y = (1 - a) * 3.1; m.position.z = (1 - a) * -6; m.position.y = Math.sin(live) * 0.1;
        m.position.x = l.x * (1 + clamp(f - i) * 0.9);
      } else if (shot === 'panorama') {
        const a = back((s + 0.25) / 0.5);
        m.rotation.x = (1 - a) * 2.4; m.position.y = (1 - a) * 5 + Math.sin(live) * 0.13;
      } else if (shot === 'tangga') {
        const a = back((s + 0.3) / 0.5);
        m.position.y = (1 - a) * -7 + Math.sin(live) * 0.08; m.position.z = (1 - a) * 5; m.rotation.z = (1 - a) * r(1) * 1.6;
      } else if (shot === 'pilar') {
        const a = out((s + 0.35) / 0.55);
        m.position.z = (1 - a) * 16; m.rotation.y = (1 - a) * r(1) * 4; m.position.y = (1 - a) * r(2) * 5;
      } else if (shot === 'ombak') {
        // Huruf terapung; kata yang dinyanyikan terangkat oleh ombak.
        const up = s > 0 ? Math.sin(Math.min(s * 5, Math.PI)) * 2.6 : 0;
        m.position.z = Math.sin(live + l.x * 0.35) * 0.4 + up; m.rotation.x = Math.cos(live) * 0.12 + up * 0.12; m.rotation.y = Math.sin(live * 0.8) * 0.12;
      }
      // Kepergian: huruf tersapu ke samping dan ke atas.
      if (leave > 0) {
        const b = leave * leave;
        m.position.x += b * (Math.sign(l.x + w.at.x + r(7) * 0.1) * 16 + r(7) * 8); m.position.y += b * (8 + r(8) * 9); m.position.z += b * r(9) * 14;
        m.rotation.x += b * r(7) * 5; m.rotation.y += b * r(8) * 5; m.scale.multiplyScalar(1 - b);
      }
    });
  });
}

export function cameraFor(st, t, end, fov, calm, energy) {
  const { shot, s, i } = st, side = i % 2 ? 1 : -1;
  // Lagu tenang memakai ayunan kamera yang lebih sempit.
  const whole = calm ? 0.5 : clamp((t - s.t) / Math.max(1, end - s.t)), p = shot === 'terbang' ? whole : 0.5 + (whole - 0.5) * lerp(0.65, 1.1, energy);
  let pos, look, roll = 0;
  if (shot === 'terbang') {
    const a = p * Math.PI * 2 * side;
    pos = V(Math.sin(a) * 13, 5 + Math.sin(p * Math.PI) * 13, 26 - p * 24); look = V(Math.sin(a + 0.7) * 5, 9, -45); roll = Math.cos(a) * 0.16 * side;
  } else if (shot === 'ombak') {
    const d = st.far * (1.12 - p * 0.16), a = side * lerp(-0.32, 0.3, p);
    pos = V(Math.sin(a) * d * 0.55, d * 0.86, Math.cos(a) * d * 0.58); look = V(0, 0, 0.3); roll = a * 0.35;
  } else if (ROWS.includes(shot)) {
    const a = calm ? 0 : side * lerp(-0.62, 0.42, ease(p * 0.9 + 0.05)), d = st.far * (1.12 - p * 0.17);
    pos = V(Math.sin(a) * d, lerp(1.4, 2.6 + st.h * 0.25, p), Math.cos(a) * d); look = V(0, st.h * 0.5 + 0.3, 0); roll = a * -0.08;
  } else {
    const f = track(st, t), k = Math.floor(f), a = st.words[k], b = st.words[Math.min(k + 1, st.words.length - 1)], u = f - k;
    const c = a.at.clone().lerp(b.at, u);
    if (shot === 'panorama') {
      const g = lerp(a.angle, b.angle, u);
      pos = V(Math.sin(g) * -2, 2.2, Math.cos(g) * 2); look = V(Math.sin(g) * 10, 2.7, -Math.cos(g) * 10); roll = side * lerp(-0.09, 0.09, p) + Math.sin(u * Math.PI) * 0.12;
    } else if (shot === 'pilar') {
      const g = lerp(-0.22, 0.22, p);
      pos = V(Math.sin(g) * st.near, c.y + 1.2 + Math.sin(u * Math.PI) * 2, Math.cos(g) * st.near); look = V(0, c.y + 1.2, 0); roll = Math.sin(u * Math.PI) * 0.14;
    } else if (shot === 'lorong') {
      pos = V(c.x * 0.4 + Math.sin(f * 2) * 1.5, 2.3 + Math.sin(f * 1.3) * 0.7, c.z + st.near * (1.06 - p * 0.1)); look = V(c.x * 0.7, c.y + 1, c.z); roll = Math.sin(f * 1.9) * 0.13;
    } else {
      pos = V(c.x - 5, c.y + 0.2, c.z + st.near * 1.12); look = V(c.x, c.y + 1.2, c.z); roll = -0.09;
    }
  }
  pos.y = Math.max(0.9, pos.y);
  return { pos: pos.applyMatrix4(st.root.matrixWorld), look: look.applyMatrix4(st.root.matrixWorld), roll };
}
