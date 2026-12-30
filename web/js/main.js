import { parseLrc, sceneAt } from './lrc.js';
import { THEMES, readTheme } from './theme.js';
import { DemoSource, FileSource, BridgeSource } from './sources.js';

const $ = id => document.getElementById(id);
const store = {
  get: k => { try { return localStorage.getItem('pl-' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('pl-' + k, v); } catch { /* penyimpanan dimatikan */ } },
};
let stage, source, scenes = [], offset = 0, captions = store.get('caps') === '1', dragging = false, slowNote = '', guess, seed = 0;

const say = text => { if ($('notice').textContent !== text) $('notice').textContent = text; };
const hash = s => [...s].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7);

function showSong(song, lrc, note = '') {
  $('title').textContent = song.title; $('artist').textContent = song.artist || '';
  scenes = parseLrc(lrc, song);
  if (!scenes.length) scenes = parseLrc('', { ...song, title: song.title || 'Panggung Lirik' });
  stage.setSong(scenes);
  guess = readTheme(scenes, song.title);
  seed = song.title === 'Kota dari Suara' ? 0 : hash(song.title + song.artist);
  $('theme').value = store.get('theme:' + song.title) || 'otomatis';
  applyTheme();
  stage.loadFont();
  offset = Number(store.get('offset:' + song.title)) || 0;
  showOffset(); say(note || slowNote);
}

function applyTheme() {
  const pick = $('theme').value, name = THEMES[pick] ? pick : guess.name;
  stage.setTheme(name, guess.energy, seed);
  $('auto').textContent = 'Tema otomatis: ' + THEMES[guess.name].label;
}

function use(next) {
  source?.close(); source = next;
  $('sound').hidden = !next.setSound;
  $('play').hidden = $('seek').hidden = !next.seek;
  if (next.lrc !== undefined) showSong(next.song, next.lrc);
}

function showOffset() { $('offset').textContent = offset.toFixed(1).replace('.', ',') + ' dtk'; }
function nudge(d) {
  offset = Math.round((offset + d) * 10) / 10;
  if (source.song) store.set('offset:' + source.song.title, offset);
  showOffset();
}
function setCaptions(on) { captions = on; $('caps').setAttribute('aria-pressed', on); store.set('caps', on ? '1' : '0'); }

async function openFiles(files) {
  const lrc = files.find(f => /\.lrc$/i.test(f.name)), audio = files.find(f => f.type.startsWith('audio/'));
  if (!lrc || !audio) return say('Pilih dua berkas sekaligus: satu .lrc dan satu audio.');
  use(new FileSource(lrc.name.replace(/\.lrc$/i, ''), await lrc.text(), audio));
}

// Bilah kontrol muncul saat kursor bergerak dan hilang saat kursor diam.
// Waktunya lebih panjang kalau kontrol sedang dipakai: kursor di atas bilah, menu terbuka, atau fokus keyboard.
let hide, spot = '';
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(hide);
  const from = performance.now(), check = () => {
    const limit = document.activeElement?.tagName === 'SELECT' ? 15000 : document.querySelector('#bar:hover, #bar :focus-visible') ? 6000 : 2500;
    const left = limit - (performance.now() - from);
    if (left > 20) { hide = setTimeout(check, left); return; }
    document.activeElement?.blur();
    document.body.classList.add('idle');
  };
  hide = setTimeout(check, 2500);
}
function onMove(e) {
  // Browser kadang mengirim gerakan palsu di titik yang sama saat halaman berubah.
  const at = e.screenX + ',' + e.screenY;
  if (at !== spot) { spot = at; wake(); }
}

let last = performance.now(), shownTint = '', moved = 0, count = 0, since = last;
function meter(now) {
  count++;
  if (now - since < 1000) return;
  const fps = Math.round(count * 1000 / (now - since)), c = $('stage');
  count = 0; since = now;
  if (!$('meter').hidden) $('meter').textContent = `${fps} FPS, ${c.width} × ${c.height}, ${stage.gpu}`;
}

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  stage.pace(now - last); last = now;
  if (!source) return;
  const t = Math.max(0, source.time() - offset);
  stage.render(t);
  // Halaman hanya disentuh kalau ada yang berubah, karena tiap sentuhan membuat browser menata ulang.
  const tint = '#' + stage.colors.ground.getHexString() + '#' + stage.colors.ink.getHexString();
  if (tint !== shownTint) {
    shownTint = tint;
    document.documentElement.style.setProperty('--bg', tint.slice(0, 7));
    document.documentElement.style.setProperty('--ink', tint.slice(7));
  }
  meter(now);
  const line = scenes[sceneAt(scenes, t)];
  const mute = !captions || !line?.text;
  if ($('caption').hidden !== mute) $('caption').hidden = mute;
  if ($('caption').textContent !== (line?.text || '')) $('caption').textContent = line?.text || '';
  if (!dragging && source.song?.duration && now - moved > 250 && !document.body.classList.contains('idle') && (moved = now)) $('seek').value = source.time() / source.song.duration * 1000;
  const label = source.playing ? 'Jeda' : 'Putar';
  if ($('play').textContent !== label) $('play').textContent = label;
}

$('play').onclick = () => source.toggle?.();
$('sound').onclick = () => {
  source.setSound(!source.sound);
  $('sound').textContent = source.sound ? 'Matikan musik' : 'Nyalakan musik';
};
$('caps').onclick = () => setCaptions(!captions);
$('colour').onclick = () => stage.setPalette(stage.palette + 1);
$('theme').insertAdjacentHTML('beforeend', Object.entries(THEMES).map(([k, t]) => `<option value="${k}">${t.label}</option>`).join(''));
$('theme').onchange = () => {
  if (source.song) store.set('theme:' + source.song.title, $('theme').value);
  applyTheme();
};
$('quality').value = store.get('quality') || 'otomatis';
$('quality').onchange = () => { store.set('quality', $('quality').value); stage.setQuality($('quality').value); };
$('fps').onclick = () => { $('meter').hidden = !$('meter').hidden; $('fps').setAttribute('aria-pressed', !$('meter').hidden); };
$('open').onclick = () => $('files').click();
$('files').onchange = e => { openFiles([...e.target.files]); e.target.value = ''; };
$('earlier').onclick = () => nudge(-0.1);
$('later').onclick = () => nudge(0.1);
$('full').hidden = !document.fullscreenEnabled;
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
$('seek').oninput = () => { dragging = true; source.seek?.($('seek').value / 1000 * (source.song.duration || 0)); };
$('seek').onchange = () => { dragging = false; };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); openFiles([...e.dataTransfer.files]); });
addEventListener('keydown', e => {
  wake();
  if (/^(BUTTON|INPUT|SELECT)$/.test(e.target.tagName)) return;
  if (e.key === ' ') { e.preventDefault(); source?.toggle?.(); }
  if (e.key === 'f' && document.fullscreenEnabled) $('full').click();
  if (e.key === 't') setCaptions(!captions);
  if (e.key === 'p') $('colour').click();
  if (e.key === '[') nudge(-0.1);
  if (e.key === ']') nudge(0.1);
});
addEventListener('pointermove', onMove);
for (const ev of ['pointerdown', 'change', 'input']) addEventListener(ev, wake);
// Setelah memilih, menu dilepas supaya bilah bisa hilang lagi.
for (const id of ['theme', 'quality']) $(id).addEventListener('change', () => $(id).blur());

try {
  const { Stage } = await import('./stage.js');
  stage = new Stage($('stage'));
  addEventListener('resize', () => stage.resize());
  setCaptions(captions);
  if ($('quality').value !== 'otomatis') stage.setQuality($('quality').value);
  if (/swiftshader|basic render|llvmpipe/i.test(stage.gpu)) slowNote = 'Akselerasi grafis browser sedang mati, jadi gambar akan patah-patah. Aktifkan di Settings, System.';
  if (['127.0.0.1', '[::1]'].includes(location.hostname) && !location.search.includes('demo')) {
    showSong({ title: 'Panggung Lirik', artist: '' }, '', 'Menghubungkan ke pemutar musik…');
    use(new BridgeSource(showSong, say));
  } else use(new DemoSource());
  window.panggung = { stage, get source() { return source; } };
  frame(); wake();
} catch (e) {
  console.error(e);
  say('Tampilan 3D tidak bisa dibuka. Periksa koneksi internet dan pastikan WebGL aktif di browser.');
}
