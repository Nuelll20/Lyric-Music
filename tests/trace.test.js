import test from 'node:test';
import assert from 'node:assert/strict';
import { area, inside, simplify, traceLoops } from '../web/js/trace.js';

// Cincin persegi 20x20 dengan lubang 8x8, seperti huruf O.
const ring = (x, y) => (x >= 5 && x < 25 && y >= 5 && y < 25 && !(x >= 11 && x < 19 && y >= 11 && y < 19) ? 255 : 0);

test('huruf berlubang menghasilkan garis luar dan lubang yang berlawanan arah', () => {
  const loops = traceLoops(ring, 30, 30).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
  assert.equal(loops.length, 2);
  assert.ok(area(loops[0]) * area(loops[1]) < 0);
  assert.ok(Math.abs(Math.abs(area(loops[0])) - 400) < 5);
  assert.ok(inside(loops[1][0], loops[0]));
});
test('penyederhanaan mempertahankan luas dengan titik lebih sedikit', () => {
  const [loop] = traceLoops((x, y) => (Math.hypot(x - 40, y - 40) < 30 ? 255 : 0), 80, 80);
  const short = simplify(loop, 0.5);
  assert.ok(short.length < loop.length / 2);
  assert.ok(Math.abs(area(short) / area(loop) - 1) < 0.03);
});
