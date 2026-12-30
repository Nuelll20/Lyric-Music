import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc } from '../web/js/lrc.js';
import { DEMO, DEMO_LRC } from '../web/js/demo.js';
import { THEMES, actionFor, readTheme } from '../web/js/theme.js';

const song = (gap, ...lines) => parseLrc(lines.map((l, i) => `[00:${String(i * gap).padStart(2, '0')}.00]${l}`).join('\n'));
const CASES = {
  hujan: ['gerimis membasahi jendela kamar', 'payungku tertinggal di beranda', 'mendung belum mau pergi'],
  laut: ['perahu kecil meninggalkan pantai', 'ombaknya memanggil kita', 'the tide is coming in'],
  malam: ['bintang menemani perjalanan', 'bulan menggantung rendah', 'under the midnight moon'],
  cinta: ['rinduku belum juga reda', 'kekasih, dengarkan hatiku', 'sayangku tetap di sini', 'cintamu cukup'],
  alam: ['mentari menyapa daun', 'burung kembali ke hutan', 'morning on the mountain'],
  pesta: ['ayo menari sampai pagi', 'biar api membakar lantai', 'jump and dance'],
};
for (const [name, lines] of Object.entries(CASES)) {
  test(`tema ${name} dikenali`, () => assert.equal(readTheme(song(4, ...lines)).name, name));
}
test('lagu demo bertema kota, dan lirik tanpa kata kunci memakai kota', () => {
  assert.equal(readTheme(parseLrc(DEMO_LRC, DEMO), DEMO.title).name, 'kota');
  assert.equal(readTheme(song(4, 'entah apa yang kau cari', 'aku tidak tahu')).name, 'kota');
});
test('lirik rapat bertenaga lebih tinggi daripada lirik jarang', () => {
  const words = ['satu dua tiga empat lima enam', 'tujuh delapan sembilan sepuluh sebelas'];
  assert.ok(readTheme(song(2, ...words)).energy > readTheme(song(8, ...words)).energy + 0.3);
});
test('isi baris menentukan gerak', () => {
  assert.equal(actionFor('hujan turun jadi ketukan'), 'jatuh');
  assert.equal(actionFor('aku berjalan di antara kata'), 'lorong');
  assert.equal(actionFor('tidak ada petunjuk'), undefined);
});
test('setiap tema punya data lengkap', () => {
  for (const t of Object.values(THEMES)) assert.ok(t.label && t.palettes.length && t.scenery && t.drift && t.shots.length > 2);
});
