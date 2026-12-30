// Menebak tema lagu dari kata-kata liriknya, dan tenaganya dari kerapatan kata.
// Tebakan ini berdasar kata kunci, jadi kiasan bisa salah dibaca; pengguna bisa memilih sendiri.

export const THEMES = {
  kota: { label: 'Kota', palettes: [0, 3], scenery: 'gedung', drift: 'serpih', shots: ['rakit', 'monumen', 'lorong', 'tangga', 'pilar', 'jatuh', 'ombak', 'panorama'] },
  hujan: { label: 'Hujan', palettes: [4], scenery: 'gedung', drift: 'hujan', cloud: 1, mild: 0.15, shots: ['monumen', 'jatuh', 'lorong', 'ombak', 'panorama'] },
  laut: { label: 'Laut', palettes: [1, 2], scenery: 'karang', drift: 'gelembung', swell: 1, shots: ['ombak', 'monumen', 'panorama', 'rakit'] },
  malam: { label: 'Langit malam', palettes: [5], scenery: 'planet', drift: 'bintang', stars: 1, glow: 0.12, mild: 0.1, shots: ['rakit', 'panorama', 'tangga', 'pilar'] },
  cinta: { label: 'Cinta', palettes: [6], scenery: 'bukit', drift: 'hati', mild: 0.1, shots: ['panorama', 'rakit', 'monumen', 'pilar'] },
  alam: { label: 'Alam', palettes: [7], scenery: 'gunung', drift: 'daun', glow: 0.35, shots: ['tangga', 'rakit', 'monumen', 'panorama', 'lorong'] },
  pesta: { label: 'Pesta dan api', palettes: [8], scenery: 'gedung', drift: 'bara', mild: -0.25, shots: ['jatuh', 'pilar', 'lorong', 'tangga', 'rakit'] },
};

const list = s => s.trim().split(/\s+/);
const WORDS = {
  kota: list('kota jalanan jalan lampu gedung menara trotoar kereta city street streets downtown lights skyline traffic neon town 街 都市 도시'),
  hujan: list('hujan gerimis badai petir mendung awan basah payung tangis menangis air-mata airmata luka sedih sepi rain raining storm thunder cloud clouds tears tear cry crying lonely sorrow umbrella 雨 涙 비 눈물'),
  laut: list('laut lautan ombak samudra pantai pasir berlayar perahu kapal karang tenggelam ocean sea wave waves beach shore sail drown drowning tide island 海 波 바다'),
  malam: list('malam bintang bulan langit galaksi angkasa semesta mimpi bermimpi gelap night tonight star stars moon moonlight sky galaxy universe space dream dreams midnight 夜 星 月 夢 밤 별 달'),
  cinta: list('cinta sayang rindu kasih kekasih hati peluk memeluk cium bibir jatuh-cinta love lover loving heart kiss darling baby sweetheart hug forever 愛 恋 好き 사랑'),
  alam: list('matahari mentari pagi fajar gunung hutan bunga daun pohon sungai angin burung taman embun pelangi sun sunshine sunrise morning mountain mountains forest flower flowers tree river wind bird birds garden rainbow summer spring 花 桜 風 봄 꽃'),
  pesta: list('api membara bakar terbakar pesta dansa menari goyang joget semangat teriak lompat menang juara fire burn burning flame party dance dancing jump shout loud wild crazy power fight champion 踊 火 불 춤'),
};
// Kata cinta muncul di hampir semua lagu, jadi bobotnya lebih kecil.
const WEIGHT = { cinta: 0.6 };

const tokens = s => s.toLowerCase().normalize('NFC').match(/[\p{L}\p{M}'-]+/gu) || [];
// Bentuk dasar sederhana: rinduku, cintanya, berbintang.
function forms(w) {
  const bare = w.replace(/(ku|mu|nya|lah|kah)$/, ''), out = [w, bare];
  for (const x of [w, bare]) { const y = x.replace(/^(ber|ter|me[nm]?|di|ke|se)/, ''); if (y.length > 3) out.push(y); }
  return out;
}
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
function has(set, text, words) {
  let n = 0;
  for (const w of words) if (forms(w).some(f => set.has(f))) n++;
  if (CJK.test(text)) for (const k of set) if (CJK.test(k) && text.includes(k)) n++;
  return n;
}
const SETS = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, new Set(v)]));

export function readTheme(scenes, title = '') {
  const lines = scenes.filter(s => s.kind === 'lirik'), score = {}, seen = new Map();
  for (const l of lines) seen.set(l.text.toLowerCase(), (seen.get(l.text.toLowerCase()) || 0) + 1);
  for (const [name, set] of Object.entries(SETS)) {
    let n = has(set, title, tokens(title)) * 3;
    // Baris reff yang diulang ikut dihitung, tetapi tidak berlipat penuh.
    for (const [text, times] of seen) n += Math.min(2, has(set, text, tokens(text))) * (1 + Math.log(times));
    score[name] = n * (WEIGHT[name] || 1);
  }
  const [best, points] = Object.entries(score).sort((a, b) => b[1] - a[1])[0];

  // Tenaga: median kata per detik di dalam baris.
  const speed = lines.map(l => {
    const next = scenes[scenes.indexOf(l) + 1];
    return l.words.length / Math.max(0.8, Math.min(8, (next?.t ?? l.t + 4) - l.t));
  }).sort((a, b) => a - b);
  const pace = speed.length ? speed[speed.length >> 1] : 1.2;
  const energy = Math.min(1, Math.max(0, (pace - 0.2) / 2.6));
  // Tanpa kata kunci yang cukup, tema mengikuti tenaganya.
  const name = points >= 2 ? best : energy > 0.9 ? 'pesta' : 'kota';
  return { name, energy, score };
}

// Gerak adegan mengikuti isi baris: "jatuh" menjatuhkan huruf, "terbang" menerbangkannya.
const ACTIONS = [
  ['jatuh', list('jatuh runtuh hancur turun tumbang pecah fall falling fell down break broken crash drop')],
  ['ombak', list('laut ombak tenggelam hanyut mengalir berlayar arus ocean sea wave waves drown float floating river')],
  ['rakit', list('terbang angin bintang melayang serpihan debu fly flying wings stars wind dust scattered')],
  ['lorong', list('jalan berjalan lari berlari pergi pulang langkah melangkah kejar walk walking run running road leave go chase')],
  ['tangga', list('naik tinggi setinggi mendaki bangkit puncak rise rising climb higher high up mountain')],
  ['pilar', list('putar berputar menari dansa kelilingi around spin spinning dance dancing turn circle')],
  ['monumen', list('berdiri bangun tumbuh muncul lahir stand standing grow born tower')],
].map(([shot, words]) => [shot, new Set(words)]);

export function actionFor(text) {
  const words = tokens(text);
  return ACTIONS.find(([, set]) => words.some(w => set.has(w) || set.has(w.replace(/(ku|mu|nya|lah)$/, ''))))?.[0];
}
