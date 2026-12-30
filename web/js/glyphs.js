// Mengubah huruf apa pun menjadi benda 3D padat.
// Huruf digambar di kanvas, tepinya dilacak (marching squares), lalu diberi ketebalan.
import * as THREE from 'three';
import { area, inside, simplify, traceLoops } from './trace.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export const FONT = '"Dela Gothic One", system-ui, sans-serif';
export const EM = 3, DEPTH = 0.95;
const PX = 150, PAD = 8, K = EM / PX;
// Aksara yang hurufnya saling menyambung harus dibuat per kata.
const JOINED = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0e7f\u1780-\u17ff]/;

const cache = new Map();
const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const font = () => { pen.font = `${PX}px ${FONT}`; };

function solid(text) {
  if (cache.has(text)) return cache.get(text);
  font();
  const m = pen.measureText(text);
  const left = Math.max(0, m.actualBoundingBoxLeft) + PAD, up = Math.max(PX * 0.2, m.actualBoundingBoxAscent) + PAD;
  const w = Math.ceil(left + Math.max(m.width, m.actualBoundingBoxRight) + PAD), h = Math.ceil(up + Math.max(0, m.actualBoundingBoxDescent) + PAD);
  pen.canvas.width = w; pen.canvas.height = h;
  font();
  pen.fillText(text, left, up);
  const data = pen.getImageData(0, 0, w, h).data;
  const loops = traceLoops((x, y) => data[(y * w + x) * 4 + 3], w, h).map(p => simplify(p, 0.3)).filter(p => p.length > 2 && Math.abs(area(p)) > 12);
  const big = loops.reduce((a, p) => Math.abs(area(p)) > Math.abs(a) ? area(p) : a, 0);
  const outer = loops.filter(p => area(p) * big > 0).map(p => ({ p, holes: [] })).sort((a, b) => Math.abs(area(a.p)) - Math.abs(area(b.p)));
  for (const p of loops) if (area(p) * big < 0) outer.find(o => inside(p[0], o.p))?.holes.push(p);
  const pt = ([x, y]) => new THREE.Vector2((x - left - m.width / 2) * K, (up - y) * K);
  const shapes = outer.map(o => {
    const s = new THREE.Shape(o.p.map(pt));
    s.holes = o.holes.map(q => new THREE.Path(q.map(pt)));
    return s;
  });
  let geo = null;
  if (shapes.length) {
    geo = new THREE.ExtrudeGeometry(shapes, { depth: DEPTH - 0.2, bevelThickness: 0.1, bevelSize: 0.075, bevelOffset: -0.075, bevelSegments: 3, curveSegments: 1 });
    geo.translate(0, 0, -DEPTH / 2);
    const groups = geo.groups;
    geo.deleteAttribute('uv');
    geo = toCreasedNormals(geo, 0.75);
    if (!geo.groups.length) for (const g of groups) geo.addGroup(g.start, g.count, g.materialIndex);
  }
  const out = { geo, w: m.width * K };
  cache.set(text, out);
  return out;
}

export function clearGlyphs() { for (const g of cache.values()) g.geo?.dispose(); cache.clear(); }

// Membuat huruf saat browser senggang, supaya pergantian baris tidak tersentak.
let queue = 0;
export function warmGlyphs(words) {
  const turn = ++queue, todo = [...new Set(words)], later = self.requestIdleCallback || (f => setTimeout(f, 30));
  const step = () => { if (turn === queue && todo.length) { wordPieces(todo.shift()); later(step); } };
  later(step);
}

// Satu kata: daftar huruf beserta posisi mendatarnya, berpusat di nol.
export function wordPieces(text) {
  font();
  const parts = JOINED.test(text) ? [text]
    : Intl.Segmenter ? [...new Intl.Segmenter().segment(text)].map(s => s.segment) : [...text];
  const total = pen.measureText(text).width;
  let prefix = '';
  const letters = parts.map(p => {
    prefix += p;
    const end = pen.measureText(prefix).width, w = pen.measureText(p).width;
    return { ...solid(p), x: (end - w / 2 - total / 2) * K };
  }).filter(l => l.geo);
  return { letters, w: total * K };
}
