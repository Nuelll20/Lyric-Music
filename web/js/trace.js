// Melacak tepi gambar huruf menjadi garis tertutup (marching squares).
// Mengembalikan daftar garis tertutup; bagian isi selalu di sisi yang sama.
export function traceLoops(at, w, h, iso = 127) {
  const next = new Map(), pos = new Map();
  const mix = (a, b) => (iso - a) / (b - a);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1);
    const code = (a > iso) | (b > iso) << 1 | (c > iso) << 2 | (d > iso) << 3;
    if (!code || code === 15) continue;
    const edge = side => {
      const id = side === 0 ? `h${x},${y}` : side === 1 ? `v${x + 1},${y}` : side === 2 ? `h${x},${y + 1}` : `v${x},${y}`;
      if (!pos.has(id)) pos.set(id, side === 0 ? [x + mix(a, b), y] : side === 1 ? [x + 1, y + mix(b, c)]
        : side === 2 ? [x + mix(d, c), y + 1] : [x, y + mix(a, d)]);
      return id;
    };
    const link = (p, q) => next.set(edge(p), edge(q));
    // 0 atas, 1 kanan, 2 bawah, 3 kiri
    [, () => link(3, 0), () => link(0, 1), () => link(3, 1), () => link(1, 2), () => { link(3, 0); link(1, 2); },
      () => link(0, 2), () => link(3, 2), () => link(2, 3), () => link(2, 0), () => { link(0, 1); link(2, 3); },
      () => link(2, 1), () => link(1, 3), () => link(1, 0), () => link(0, 3)][code]();
  }
  const loops = [];
  while (next.size) {
    const loop = [];
    let id = next.keys().next().value;
    while (next.has(id)) { loop.push(pos.get(id)); const n = next.get(id); next.delete(id); id = n; }
    if (loop.length > 5) loops.push(loop);
  }
  return loops;
}

// Membuang titik yang tidak mengubah bentuk (Douglas-Peucker).
export function simplify(points, tolerance) {
  const keep = (a, b) => {
    const [ax, ay] = points[a], [bx, by] = points[b % points.length], len = Math.hypot(bx - ax, by - ay) || 1e-6;
    let far = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = points[i];
      const closed = len < 1e-3;
      const d = closed ? Math.hypot(x - ax, y - ay) : Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / len;
      if (d > far) { far = d; at = i; }
    }
    return far > tolerance ? [...keep(a, at), ...keep(at, b)] : [points[a]];
  };
  const half = points.length >> 1;
  return [...keep(0, half), ...keep(half, points.length)];
}

export const area = p => p.reduce((n, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return n + x * v - u * y; }, 0) / 2;
export function inside([x, y], poly) {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = poly[i], [c, d] = poly[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) hit = !hit;
  }
  return hit;
}
