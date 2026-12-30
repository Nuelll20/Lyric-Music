// Mengubah teks LRC menjadi daftar baris dan kata yang punya waktu.
const STAMP = /\[(\d+):(\d{1,2}(?:[.:]\d+)?)\]/g;
const WORD_STAMP = /<(\d+):(\d{1,2}(?:[.:]\d+)?)>/g;
const NO_SPACES = /[\u0e00-\u0e7f\u3040-\u30ff\u3400-\u9fff]/;
const seconds = (m, s) => Number(m) * 60 + Number(s.replace(':', '.'));

function splitWords(text) {
  const parts = text.trim().split(/\s+/).filter(Boolean);
  if (!NO_SPACES.test(text) || !Intl.Segmenter) return parts;
  // Jepang, Mandarin, dan Thai tidak memisahkan kata dengan spasi.
  const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
  return parts.flatMap(p => {
    const out = [];
    for (const s of seg.segment(p)) {
      if (s.isWordLike || !out.length) out.push(s.segment);
      else out[out.length - 1] += s.segment;
    }
    return out;
  });
}

// Kata dengan waktu asli, dari format <mm:ss.xx>kata.
function timedWords(raw) {
  const marks = [...raw.matchAll(WORD_STAMP)];
  return marks.flatMap((m, i) => {
    const text = raw.slice(m.index + m[0].length, marks[i + 1]?.index).trim();
    return text ? [{ text, t: seconds(m[1], m[2]) }] : [];
  });
}

const key = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function parseLrc(source, { title = '', duration = 0 } = {}) {
  const rows = [];
  let shift = 0;
  for (const line of source.split(/\r?\n/)) {
    const off = line.match(/^\[offset:\s*([+-]?\d+)\]/i);
    if (off) { shift = Number(off[1]) / 1000; continue; }
    const stamps = [...line.matchAll(STAMP)];
    if (!stamps.length) continue;
    const raw = line.replace(STAMP, '').trim();
    const base = seconds(stamps[0][1], stamps[0][2]);
    for (const s of stamps) {
      const t = seconds(s[1], s[2]);
      rows.push({ t, text: raw.replace(WORD_STAMP, '').replace(/\s+/g, ' ').trim(),
        words: timedWords(raw).map(w => ({ ...w, t: w.t + (t - base) })) });
    }
  }
  // Offset LRC positif berarti lirik muncul lebih cepat.
  for (const r of rows) {
    r.t = Math.max(0, r.t - shift);
    for (const w of r.words) w.t = Math.max(0, w.t - shift);
  }
  rows.sort((a, b) => a.t - b.t);

  const count = new Map();
  for (const r of rows) count.set(key(r.text), (count.get(key(r.text)) || 0) + 1);

  const scenes = [];
  rows.forEach((r, i) => {
    const next = rows[i + 1]?.t ?? Math.max(duration, r.t + 5);
    const gap = Math.max(0.3, next - r.t);
    if (!r.text) {
      if (gap > 3) scenes.push({ kind: 'jeda', t: r.t, words: [], text: '' });
      return;
    }
    if (!r.words.length) {
      // LRC biasa hanya punya waktu per baris, jadi waktu kata di sini perkiraan.
      const list = splitWords(r.text);
      const weight = w => [...w].length + 2;
      const total = list.reduce((n, w) => n + weight(w), 0);
      const span = Math.min(gap * 0.85, Math.max(0.8, total * 0.13));
      let at = r.t;
      r.words = list.map(text => {
        const w = { text, t: at };
        at += span * weight(text) / total;
        return w;
      });
    }
    const k = key(r.text);
    scenes.push({ kind: 'lirik', t: r.t, text: r.text, words: r.words,
      chorus: count.get(k) > 1 && k.split(' ').length > 1 });
    const done = r.words.at(-1).t + 2;
    if (rows[i + 1]?.text && next - done > 5) scenes.push({ kind: 'jeda', t: done, words: [], text: '' });
  });

  // Judul lagu menjadi adegan pembuka kalau ada waktu sebelum baris pertama.
  if (title && (!scenes.length || scenes[0].t > 1.5)) {
    const words = splitWords(title).map((text, i) => ({ text, t: 0.2 + i * 0.25 }));
    scenes.unshift({ kind: 'judul', t: 0, text: title, words });
  }
  return scenes;
}

// Indeks adegan pada waktu t (pencarian biner).
export function sceneAt(scenes, t) {
  let lo = 0, hi = scenes.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (scenes[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  return lo;
}
