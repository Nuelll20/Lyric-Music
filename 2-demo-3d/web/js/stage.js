import * as THREE from 'three';
import { sceneAt } from './lrc.js';

// ground/ink dipakai di bait, ground2/ink2 di reff.
export const PALETTES = [
  { ground: '#4c0f2c', ink: '#ffe6d6', sun: '#ff6a3d', ground2: '#ff7a4a', ink2: '#3d0a22', sun2: '#ffd2a8' },
  { ground: '#05363d', ink: '#eafff4', sun: '#12a08c', ground2: '#ffd043', ink2: '#05363d', sun2: '#fff3bf' },
  { ground: '#1431a6', ink: '#ffffff', sun: '#4f7dff', ground2: '#ff9dbd', ink2: '#14206b', sun2: '#ffe0ea' },
  { ground: '#5b2410', ink: '#fff0cf', sun: '#d9742b', ground2: '#9fd8e6', ink2: '#46190a', sun2: '#e6f8fb' },
];

const FONT = '"Dela Gothic One", system-ui, sans-serif';
const EM = 3, LAYERS = 30, STEP = 46, FOV = 45;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const out = x => 1 - (1 - clamp(x)) ** 4;
const lerp = (a, b, k) => a + (b - a) * k;

const vert = `
varying vec2 vUv; varying float vLayer; varying float vDepth;
void main(){
  vUv=uv; vLayer=-instanceMatrix[3].z;
  vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);
  vDepth=-p.z; gl_Position=projectionMatrix*p;
}`;
const frag = `
uniform sampler2D map; uniform vec3 uInk,uGround,uSide; uniform float uLit,uDeep;
varying vec2 vUv; varying float vLayer; varying float vDepth;
void main(){
  float a=texture2D(map,vUv).a;
  a=clamp((a-.5)/max(fwidth(a),.001)+.5,0.,1.);
  if(a<.02) discard;
  vec3 face=mix(mix(uGround,uInk,.3),uInk,uLit);
  vec3 side=mix(uSide,uGround,clamp(vLayer/uDeep,0.,1.)*.55);
  vec3 c=vLayer<.001?face:side;
  gl_FragColor=vec4(mix(c,uGround,smoothstep(30.,95.,vDepth)),a);
  #include <colorspace_fragment>
}`;

// Pengarah kamera: memilih bentuk adegan dari panjang baris.
function chooseShot(s, i, previous, calm) {
  if (s.kind === 'jeda') return 'terbang';
  if (calm) return 'monumen';
  if (s.kind === 'judul') return 'monumen';
  const n = s.words.length;
  const pool = s.chorus ? ['jatuh', 'monumen', 'lantai']
    : n <= 7 ? ['lorong', 'monumen', 'panorama', 'tangga', 'lantai']
    : ['monumen', 'lantai', 'jatuh'];
  const options = pool.filter(x => x !== previous);
  return options[(i * 7 + n * 3) % options.length];
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0, 30, 130);
    this.scene.background = new THREE.Color();
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 700);
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.shared = { uInk: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uSide: { value: new THREE.Color() } };
    this.live = new Map();
    this.scenes = [];
    this.buildWorld();
    this.setPalette(0);
    this.resize();
  }

  buildWorld() {
    this.sun = new THREE.Mesh(new THREE.CircleGeometry(62, 96), new THREE.MeshBasicMaterial({ fog: false, depthWrite: false }));
    this.sun.renderOrder = -2;
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8 }));
    this.floor.renderOrder = 5;

    // Kota di kiri dan kanan lintasan. Tiap sisi kotak punya gelap-terang sendiri.
    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    const tone = [0.75, 0.75, 1, 1, 1.25, 1.25, 0.8, 0.8, 1, 1, 1, 1];
    box.setAttribute('color', new THREE.BufferAttribute(new Float32Array(
      [...Array(24)].flatMap((_, i) => Array(3).fill(tone[(i / 2) | 0]))), 3));
    this.towers = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ vertexColors: true }), 150);
    this.towers.frustumCulled = false;
    const rnd = n => { const x = Math.sin(n * 127.1) * 43758.5; return x - Math.floor(x); };
    this.towerData = [...Array(150)].map((_, i) => ({
      x: (i % 2 ? 1 : -1) * (32 + rnd(i) * 55), z: i * 1.8, w: 3 + rnd(i + 200) * 6, h: 4 + rnd(i + 400) ** 2 * 34 }));

    const n = 350, at = new Float32Array(n * 3);
    this.seed = Float32Array.from({ length: n * 3 }, (_, i) => rnd(i + 900));
    this.dust = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)),
      new THREE.PointsMaterial({ size: 0.13, transparent: true, opacity: 0.6, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.scene.add(this.sun, this.towers, this.floor, this.dust);
  }

  setPalette(i) {
    this.palette = ((i % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.col = Object.fromEntries(Object.entries(PALETTES[this.palette]).map(([k, v]) => [k, new THREE.Color(v)]));
  }

  setSong(scenes) {
    for (const i of [...this.live.keys()]) this.drop(i);
    this.scenes = scenes;
    let previous = '';
    this.shots = scenes.map((s, i) => (previous = chooseShot(s, i, previous, this.calm)));
  }

  // Huruf harus dimuat dulu, kalau tidak kanvas memakai huruf cadangan.
  async loadFont() {
    const text = [...new Set(this.scenes.map(s => s.text).join('') + 'Aa')].join('');
    try { await document.fonts.load(`100px ${FONT}`, text); } catch { /* pakai huruf cadangan */ }
    const scenes = this.scenes;
    this.setSong(scenes);
  }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const i of [...this.live.keys()]) this.drop(i);
  }

  // Satu kata = tumpukan lembar bergambar teks. Cara ini memberi ketebalan
  // pada aksara apa pun, tanpa berkas huruf 3D khusus.
  makeWord(text) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    let px = 170;
    g.font = `${px}px ${FONT}`;
    const wide = g.measureText(text).width;
    if (wide > 2000) px *= 2000 / wide;
    g.font = `${px}px ${FONT}`;
    const m = g.measureText(text), pad = 10;
    const up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
    c.width = Math.ceil(m.width + pad * 2);
    c.height = Math.ceil(px * 1.3);
    g.font = `${px}px ${FONT}`;
    g.fillStyle = '#fff';
    g.fillText(text, pad, px);
    const map = new THREE.CanvasTexture(c);
    map.anisotropy = 8;
    const k = EM / 170;
    const geo = new THREE.PlaneGeometry(c.width * k, c.height * k);
    // Titik nol: tengah secara mendatar, garis dasar huruf secara tegak.
    geo.translate(0, (px - c.height / 2) * k, 0);
    const deep = 1.1;
    const mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, side: THREE.DoubleSide, alphaToCoverage: true,
      // Alfa hanya untuk menghaluskan tepi; alfa kanvas tetap 1 supaya tidak ada pinggiran terang.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { map: { value: map }, uLit: { value: 0 }, uDeep: { value: deep }, ...this.shared } });
    const mesh = new THREE.InstancedMesh(geo, mat, LAYERS), mx = new THREE.Matrix4();
    for (let i = 0; i < LAYERS; i++) mesh.setMatrixAt(i, mx.makeTranslation(0, 0, -i * deep / (LAYERS - 1)));
    mesh.frustumCulled = false;
    const mirror = new THREE.InstancedMesh(geo, mat, LAYERS);
    mirror.instanceMatrix = mesh.instanceMatrix;
    mirror.frustumCulled = false;
    return { mesh, mirror, mat, w: m.width * k, up: up * k, down: down * k };
  }

  build(i) {
    const s = this.scenes[i], shot = this.shots[i];
    const root = new THREE.Group(), glass = new THREE.Group();
    glass.scale.y = -1;
    root.add(glass);
    root.position.set(Math.sin(i * 1.7) * 5, 0, -i * STEP);
    root.rotation.y = this.calm ? 0 : Math.sin(i * 2.3) * 0.22;
    root.updateMatrixWorld();
    const words = s.words.map(w => ({ ...this.makeWord(w.text), t: w.t }));
    const wide = this.camera.aspect > 1;
    const limit = wide ? 23 : 10;
    for (const w of words) {
      w.k = Math.min(1, limit / w.w);
      root.add(w.mesh);
      if (shot !== 'lantai') glass.add(w.mirror);
    }
    const st = { root, words, shot, s };
    this.arrange(st, limit);
    this.scene.add(root);
    this.live.set(i, st);
    return st;
  }

  drop(i) {
    const st = this.live.get(i);
    this.scene.remove(st.root);
    for (const w of st.words) {
      w.mat.uniforms.map.value.dispose(); w.mat.dispose(); w.mesh.geometry.dispose(); w.mesh.dispose();
    }
    this.live.delete(i);
  }

  fit(w, h) {
    const tan = Math.tan(FOV * Math.PI / 360);
    return Math.max(h / 2 / tan, w / 2 / (tan * this.camera.aspect)) * 1.22 + 1.5;
  }

  arrange(st, limit) {
    const { words, shot, s } = st;
    if (!words.length) return;
    const widest = Math.max(...words.map(w => w.w * w.k));
    st.near = Math.max(11, this.fit(widest, EM * 1.6));
    if (shot === 'lorong') {
      words.forEach((w, i) => { w.at = V((i % 2 ? 1 : -1) * Math.min(1.2, widest * 0.08), 1 + (i % 3) * 0.5, -i * 12); });
    } else if (shot === 'panorama') {
      let a = 0;
      const r = st.near;
      for (const w of words) {
        const half = (w.w * w.k / 2 + 0.7) / r;
        a += half; w.angle = a; a += half;
        w.at = V(Math.sin(w.angle) * r, 1.2, -Math.cos(w.angle) * r);
      }
    } else if (shot === 'tangga') {
      let x = 0;
      words.forEach((w, i) => {
        const half = w.w * w.k / 2;
        x += half; w.at = V(x, 0.3 + i * 2.3, -i * 2.2); x += half + 0.6;
      });
    } else {
      // Susunan berbaris, dipakai monumen, jatuh, dan lantai.
      const rows = [[]];
      let run = 0;
      for (const w of words) {
        const ww = w.w * w.k + 0.9;
        if (run + ww > limit + 0.9 && rows.at(-1).length) { rows.push([]); run = 0; }
        rows.at(-1).push(w); run += ww;
      }
      const rtl = /[\u0590-\u08ff]/.test(s.text), lead = EM * 1.28;
      let max = 0;
      rows.forEach((row, r) => {
        const total = row.reduce((n, w) => n + w.w * w.k + 0.9, -0.9);
        max = Math.max(max, total);
        let x = -total / 2;
        for (const w of rtl ? [...row].reverse() : row) {
          x += w.w * w.k / 2; w.at = V(x, (rows.length - 1 - r) * lead + 0.75, 0); x += w.w * w.k / 2 + 0.9;
        }
      });
      st.w = max; st.h = rows.length * lead;
      st.far = this.fit(st.w, st.h + 1.5);
    }
  }

  // Posisi pecahan di antara kata, untuk kamera yang mengikuti kata aktif.
  track(st, t) {
    let f = 0;
    for (let i = 1; i < st.words.length; i++) f += ease((t - st.words[i].t + 0.22) / 0.4);
    return f;
  }

  poseWords(st, t, leave) {
    const f = this.track(st, t);
    st.words.forEach((w, i) => {
      const m = w.mesh, since = t - w.t, lit = this.calm ? (since >= 0 ? 1 : 0) : out(since / 0.3);
      const pop = this.calm ? 0 : Math.exp(-Math.max(0, since) * 5) * (since >= 0 ? 1 : 0);
      m.position.copy(w.at);
      m.rotation.set(0, 0, 0);
      if (st.shot === 'lantai') {
        m.rotation.x = -Math.PI / 2;
        m.position.set(w.at.x, 0.15 + lit * 1.05, -w.at.y + st.h / 2);
      } else if (st.shot === 'monumen') {
        if (!this.calm) m.position.y -= (1 - out(since / 0.5 + 0.45)) * 2.2;
        m.position.z += lit * 0.7;
      } else if (st.shot === 'jatuh') {
        const land = clamp((since + 0.28) / 0.28);
        m.position.y += (1 - land * land) * 24;
        m.position.y += Math.abs(Math.sin(clamp(since / 0.35) * Math.PI)) * 0.5 * (since > 0 ? 1 : 0);
        m.rotation.z = (1 - land) * (i % 2 ? 0.5 : -0.5);
      } else if (st.shot === 'lorong') {
        const past = clamp(f - i);
        m.position.x += (i % 2 ? 1 : -1) * past * 17;
        m.rotation.y = (i % 2 ? -1 : 1) * past * 1.1;
      } else if (st.shot === 'panorama') {
        m.rotation.y = -w.angle;
      } else if (st.shot === 'tangga') {
        m.position.y -= (1 - out(since / 0.4 + 0.5)) * 1.5;
      }
      m.position.y -= leave * 14;
      m.scale.setScalar(w.k * (1 + pop * 0.12));
      w.mirror.position.copy(m.position); w.mirror.rotation.copy(m.rotation); w.mirror.scale.copy(m.scale);
      w.mirror.visible = m.position.y > -0.5;
      w.mat.uniforms.uLit.value = lit;
    });
  }

  shotAt(i, t) {
    const st = this.live.get(i), s = this.scenes[i];
    const end = this.scenes[i + 1]?.t ?? s.t + 8;
    const p = this.calm ? 0.5 : clamp((t - s.t) / Math.max(1, end - s.t));
    const side = i % 2 ? 1 : -1;
    let pos, look, roll = 0;
    if (st.shot === 'terbang') {
      const k = p * 2 - 1;
      pos = V(k * side * 9, 15 - p * 9, 24 - p * 16); look = V(0, 6, -40); roll = k * side * 0.05;
    } else if (st.shot === 'lantai') {
      const d = st.far * (1.08 - p * 0.14);
      pos = V(side * (0.5 - p) * 7, d * 0.93, d * 0.38); look = V(0, 0, 0.4); roll = side * (0.5 - p) * 0.14;
    } else if (st.shot === 'monumen' || st.shot === 'jatuh') {
      const a = side * lerp(-0.42, 0.3, p) * (this.calm ? 0 : 1), d = st.far * (1.1 - p * 0.13);
      pos = V(Math.sin(a) * d, 1.3 + st.h * 0.12, Math.cos(a) * d); look = V(0, st.h * 0.5, 0);
    } else {
      const f = this.track(st, t), k = Math.floor(f), a = st.words[k], b = st.words[Math.min(k + 1, st.words.length - 1)];
      const c = a.at.clone().lerp(b.at, f - k);
      if (st.shot === 'panorama') {
        const g = lerp(a.angle, b.angle, f - k);
        pos = V(0, 2.4, 0); look = V(Math.sin(g) * 10, 2.4, -Math.cos(g) * 10); roll = side * (p - 0.5) * 0.1;
      } else if (st.shot === 'lorong') {
        pos = V(c.x * 0.4, 2.4, c.z + st.near * (1.05 - p * 0.1)); look = V(c.x * 0.7, c.y + 1, c.z); roll = Math.sin(f * 1.4) * 0.06;
      } else {
        pos = V(c.x - 4, c.y + 0.4, c.z + st.near * 1.12); look = V(c.x, c.y + 1.2, c.z); roll = -0.07;
      }
    }
    pos.applyMatrix4(st.root.matrixWorld); look.applyMatrix4(st.root.matrixWorld);
    return { pos, look, roll };
  }

  // Seluruh gambar hanya bergantung pada waktu lagu t, jadi loncat ke detik
  // mana pun selalu menghasilkan gambar yang sama.
  render(t) {
    const { scenes } = this;
    if (!scenes.length) return;
    let i = sceneAt(scenes, t + 0.45);
    const s = scenes[i], before = scenes[i - 1];
    const room = before ? Math.min(0.95, (s.t - before.t) * 0.5) : 1;
    const k = !before ? 1 : this.calm ? 1 : ease((t - (s.t - 0.45)) / room);
    const keep = new Set([i]);
    if (k < 1) keep.add(i - 1);
    for (const j of [...this.live.keys()]) if (!keep.has(j) && j !== i + 1) this.drop(j);
    for (const j of keep) if (!this.live.has(j)) this.build(j);
    // Adegan berikut dibangun lebih awal supaya perpindahan tidak tersendat.
    if (scenes[i + 1] && !this.live.has(i + 1) && k >= 1) this.build(i + 1);
    for (const [j, st] of this.live) {
      st.root.visible = keep.has(j);
      if (st.root.visible) this.poseWords(st, t, j === i ? 0 : ease(k * 1.5));
    }

    const c = this.shotAt(i, t);
    if (k < 1) {
      const a = this.shotAt(i - 1, t);
      c.pos.lerpVectors(a.pos, c.pos, k); c.look.lerpVectors(a.look, c.look, k);
      c.pos.y += Math.sin(k * Math.PI) * 3;
      c.roll = lerp(a.roll, c.roll, k);
    }
    const cam = this.camera;
    cam.position.copy(c.pos); cam.up.set(0, 1, 0); cam.lookAt(c.look); cam.rotateZ(c.roll);

    const mood = lerp(before?.chorus ? 1 : 0, s.chorus ? 1 : 0, k), q = this.col;
    const ground = this.scene.background.lerpColors(q.ground, q.ground2, mood);
    const ink = this.shared.uInk.value.lerpColors(q.ink, q.ink2, mood);
    const sun = this.sun.material.color.lerpColors(q.sun, q.sun2, mood);
    this.shared.uGround.value.copy(ground);
    // Di reff latarnya terang, jadi sisi huruf dibuat gelap supaya bentuknya terbaca.
    this.shared.uSide.value.copy(ground).lerp(sun, 0.75 * (1 - mood)).lerp(ink, 0.55 * mood).multiplyScalar(lerp(0.75, 1, mood));
    sun.lerp(ground, 0.45);
    this.scene.fog.color.copy(ground);
    this.floor.material.color.copy(ground).multiplyScalar(0.8);
    this.towers.material.color.copy(ground).lerp(sun, 0.3).multiplyScalar(0.8);
    this.dust.material.color.copy(ink);

    const { x, y, z } = cam.position;
    this.floor.position.set(x, 0, z);
    this.sun.position.set(x * 0.8, 22, z - 330);
    const mx = new THREE.Matrix4();
    this.towerData.forEach((d, j) => {
      const dz = ((d.z + z) % 270 + 270) % 270;
      const wave = this.calm ? 1 : 1 + 0.16 * Math.sin(t * 1.6 + d.x * 0.3 + j);
      mx.makeScale(d.w, d.h * wave, d.w).setPosition(d.x, 0, z + 30 - dz);
      this.towers.setMatrixAt(j, mx);
    });
    this.towers.instanceMatrix.needsUpdate = true;
    const p = this.dust.geometry.attributes.position, S = this.seed, drift = this.calm ? 0 : t;
    const wrap = (v, c, n) => c + ((v - c) % n + n * 1.5) % n - n / 2;
    for (let j = 0; j < p.count; j++) {
      p.setXYZ(j, wrap(S[j * 3] * 50 + drift * 0.4, x, 50), S[j * 3 + 1] * 18, wrap(S[j * 3 + 2] * 60, z, 60));
    }
    p.needsUpdate = true;
    this.renderer.render(this.scene, cam);
    this.mood = mood;
  }
}
