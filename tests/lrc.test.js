import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLrc, sceneAt } from '../web/js/lrc.js';

test('waktu baris, stempel ganda, dan offset', () => {
  const s = parseLrc('[offset:500]\n[00:10.50][01:00.50]halo dunia\n[00:20.00]baris lain');
  assert.deepEqual(s.filter(x => x.kind === 'lirik').map(x => x.t), [10, 19.5, 60]);
  assert.equal(s.find(x => x.text === 'halo dunia').chorus, true);
  assert.equal(s.find(x => x.text === 'baris lain').chorus, false);
});
test('waktu per kata asli dipakai', () => {
  const [s] = parseLrc('[00:01.00]<00:01.00>satu <00:01.80>dua');
  assert.deepEqual(s.words, [{ text: 'satu', t: 1 }, { text: 'dua', t: 1.8 }]);
});
test('perkiraan waktu kata naik dan tetap di dalam baris', () => {
  const [s] = parseLrc('[00:01.00]satu dua tiga empat\n[00:03.00]akhir');
  s.words.reduce((a, w) => { assert.ok(w.t > a); return w.t; }, 0.9);
  assert.ok(s.words.at(-1).t < 3);
});
test('jeda panjang menjadi adegan tersendiri dan adegan urut', () => {
  const s = parseLrc('[00:05.00]a b\n[00:30.00]c d', { title: 'Judul' });
  assert.deepEqual(s.map(x => x.kind), ['judul', 'lirik', 'jeda', 'lirik']);
  assert.ok(s.every((x, i) => !i || x.t >= s[i - 1].t));
  assert.equal(sceneAt(s, 6), 1);
  assert.equal(sceneAt(s, 999), 3);
});
test('bahasa Jepang dipecah menjadi kata', () => {
  assert.ok(parseLrc('[00:01.00]夜の街が歌う')[0].words.length > 1);
});
