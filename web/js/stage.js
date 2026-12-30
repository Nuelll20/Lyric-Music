// Panggung: menyatukan huruf, dunia, koreografi, dan lensa.
import * as THREE from 'three';
import { sceneAt } from './lrc.js';
import { EM, FONT, clearGlyphs, warmGlyphs, wordPieces } from './glyphs.js';
import { HITS, World } from './world.js';
import { THEMES } from './theme.js';
import { arrange, cameraFor, chooseShot, clamp, ease, lerp, poseWords } from './shots.js';
import { Lens } from './post.js';

// ground/ink dipakai di bait, ground2/ink2 di reff.
export const PALETTES = [
  { ground: '#4c0f2c', ink: '#ffe6d6', sun: '#ff6a3d', ground2: '#ff7a4a', ink2: '#3d0a22', sun2: '#ffd2a8' },
  { ground: '#05363d', ink: '#eafff4', sun: '#14b89f', ground2: '#ffd043', ink2: '#05363d', sun2: '#fff3bf' },
  { ground: '#1431a6', ink: '#ffffff', sun: '#4f7dff', ground2: '#ff9dbd', ink2: '#14206b', sun2: '#ffe0ea' },
  { ground: '#5b2410', ink: '#fff0cf', sun: '#e8842f', ground2: '#9fd8e6', ink2: '#46190a', sun2: '#e6f8fb' },
  { ground: '#16283a', ink: '#e3f1ff', sun: '#6f9fc4', ground2: '#a9c6d8', ink2: '#10243a', sun2: '#eef8ff' },
  { ground: '#1b1547', ink: '#fff6d8', sun: '#f0d48a', ground2: '#f3dc9a', ink2: '#1b1547', sun2: '#fffbe8' },
  { ground: '#7a1238', ink: '#fff0f2', sun: '#ff5c86', ground2: '#ffb3c4', ink2: '#6b0d30', sun2: '#fff0ea' },
  { ground: '#0f3d2a', ink: '#f6ffe0', sun: '#f2b632', ground2: '#f7d768', ink2: '#143d22', sun2: '#fff6c9' },
  { ground: '#5a0b0b', ink: '#fff1d6', sun: '#ff7a1a', ground2: '#ffb01f', ink2: '#4a0808', sun2: '#ffe9a8' },
];
const STEP = 64, FOV = 48, LEAD = 0.5;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0, 45, 170);
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 900);
    this.colors = { ground: new THREE.Color(), ink: new THREE.Color(), sun: new THREE.Color() };
    this.world = new World(this.scene, this.calm);
    this.key = new THREE.DirectionalLight('#fff', 1.6);
    this.rim = new THREE.DirectionalLight('#fff', 3);
    this.sweep = new THREE.PointLight('#fff', 900, 60, 2);
    this.scene.add(this.key, this.key.target, this.rim, this.rim.target, this.sweep);
    this.scene.environment = this.studio();
    this.lens = new Lens(this.renderer, this.scene, this.camera);
    this.live = new Map(); this.scenes = []; this.quality = 'otomatis';
    this.setTheme('kota', 0.4);
    this.resize();
  }

  // Ruang studio dengan panel lampu, supaya permukaan huruf punya kilau yang bergeser.
  studio() {
    const room = new THREE.Scene(), panel = (w, h, x, y, z, light) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color().setScalar(light), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
    };
    room.background = new THREE.Color().setScalar(0.32);
    panel(9, 3, 0, 8, 4, 5); panel(2, 9, -9, 2, 3, 4); panel(2, 9, 9, 1, -2, 3); panel(12, 1, 0, -4, 9, 1.4);
    const pm = new THREE.PMREMGenerator(this.renderer), tex = pm.fromScene(room, 0.03).texture;
    pm.dispose();
    return tex;
  }

  // Tema mengatur dunia, warna, pilihan adegan, dan seberapa kuat kamera bergerak.
  setTheme(name, energy, seed = 0) {
    this.theme = THEMES[name];
    this.energy = clamp(energy - (this.theme.mild || 0));
    this.setPalette(this.theme.palettes[seed % this.theme.palettes.length]);
    this.world.setTheme(this.theme);
    this.setSong(this.scenes);
  }

  setPalette(i) {
    this.palette = ((i % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.col = Object.fromEntries(Object.entries(PALETTES[this.palette]).map(([k, v]) => [k, new THREE.Color(v)]));
  }

  setSong(scenes) {
    this.clear();
    this.scenes = scenes;
    let previous = '';
    this.shots = scenes.map((s, i) => (previous = chooseShot(s, i, previous, this.calm, this.theme)));
    this.hitList = scenes.flatMap((s, i) => s.words.map((w, n) => ({ t: w.t, i, n })));
  }

  // Huruf harus dimuat dulu, kalau tidak bentuknya memakai huruf cadangan.
  async loadFont() {
    const text = [...new Set(this.scenes.map(s => s.text).join('') + 'Aa')].join('');
    try { await document.fonts.load(`100px ${FONT}`, text); } catch { /* pakai huruf cadangan */ }
    this.clear();
    clearGlyphs();
    warmGlyphs(this.scenes.flatMap(s => s.words.map(w => w.text)));
  }

  clear() { for (const i of [...this.live.keys()]) this.drop(i); }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    // Otomatis dibatasi sekitar 2,6 juta titik; lebih dari itu bedanya sulit terlihat di layar bergerak.
    const full = Math.min(devicePixelRatio, 2);
    this.ratio = this.quality === 'maksimal' ? full : this.quality === 'hemat' ? Math.min(full, 0.75) : Math.min(full, Math.sqrt(2.6e6 / (w * h)));
    this.frames = -60; this.spent = 0; this.before = null; this.settled = this.quality !== 'otomatis';
    this.lens.setSamples(4);
    this.applyRatio(w, h);
    const aspect = w / h;
    if (aspect !== this.camera.aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); this.clear(); }
  }

  applyRatio(w = this.canvas.clientWidth, h = this.canvas.clientHeight) {
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.lens.resize(this.renderer.domElement.width, this.renderer.domElement.height);
  }

  setQuality(q) { this.quality = q; this.resize(); }

  // Mode otomatis menurunkan resolusi hanya kalau itu memang menaikkan FPS.
  // Kalau FPS dibatasi hal lain, misalnya mode hemat daya, resolusi dikembalikan.
  pace(ms) {
    if (this.settled || ms > 250 || ++this.frames <= 0) return;
    this.spent += ms;
    if (this.frames < 50) return;
    const average = this.spent / this.frames;
    this.frames = this.spent = 0;
    if (this.before && average > this.before.average * 0.93) { this.ratio = this.before.ratio; this.lens.setSamples(this.before.samples); this.settled = true; }
    else if (average > 19 && this.ratio > 0.62) {
      const samples = this.lens.view.samples;
      this.before = { average, ratio: this.ratio, samples };
      // Langkah pertama meringankan penghalus tepi, baru kemudian resolusi.
      this.lens.setSamples(2); this.ratio = Math.max(0.6, this.ratio * 0.86);
    }
    else { this.before = null; return; }
    this.applyRatio();
  }

  get gpu() {
    const g = this.renderer.getContext(), info = g.getExtension('WEBGL_debug_renderer_info');
    return info ? g.getParameter(info.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  }

  build(i) {
    const s = this.scenes[i], root = new THREE.Group();
    root.position.set(Math.sin(i * 1.7) * 6, 0, -i * STEP);
    root.rotation.y = this.calm ? 0 : Math.sin(i * 2.3) * 0.24;
    const words = s.words.map(w => {
      const { letters, w: width } = wordPieces(w.text), group = new THREE.Group();
      const face = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.05, envMapIntensity: 0.75 });
      const side = new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.45, envMapIntensity: 1.1 });
      for (const l of letters) { l.mesh = new THREE.Mesh(l.geo, [face, side]); group.add(l.mesh); }
      root.add(group);
      return { letters, w: width, t: w.t, group, face, side };
    });
    const st = { i, s, root, words, shot: this.shots[i] };
    arrange(st, this.camera.aspect, FOV);
    root.updateMatrixWorld();
    root.visible = false;
    this.scene.add(root);
    this.live.set(i, st);
  }

  drop(i) {
    const st = this.live.get(i);
    this.scene.remove(st.root);
    for (const w of st.words) { w.face.dispose(); w.side.dispose(); }
    this.live.delete(i);
  }

  // Kata-kata yang baru dinyanyikan; menjadi sumber riak, serpihan, dan denyut kota.
  hits(t) {
    let n = this.hitList.length;
    while (n && this.hitList[n - 1].t > t) n--;
    return this.hitList.slice(Math.max(0, n - HITS), n).reverse().flatMap(h => {
      const st = this.live.get(h.i);
      if (!st?.root.visible) return [];
      const w = st.words[h.n], at = w.group.getWorldPosition(new THREE.Vector3());
      return [{ at, age: t - h.t, seed: h.i * 13 + h.n, power: st.shot === 'jatuh' ? 1.25 : 0.7 }];
    });
  }

  // Seluruh gambar hanya bergantung pada waktu lagu t, jadi loncat ke detik
  // mana pun selalu menghasilkan gambar yang sama.
  render(t) {
    const { scenes, calm, energy, camera: cam } = this;
    if (!scenes.length) return;
    const i = sceneAt(scenes, t + LEAD), s = scenes[i], before = scenes[i - 1];
    const room = before ? Math.min(lerp(1.5, 0.8, energy), (s.t - before.t) * 0.55) : 1;
    const raw = !before || calm ? 1 : clamp((t - s.t + LEAD) / room), k = ease(raw);
    const keep = new Set(k < 1 ? [i, i - 1] : [i]);
    for (const j of [...this.live.keys()]) if (!keep.has(j) && j !== i + 1) this.drop(j);
    for (const j of keep) if (!this.live.has(j)) this.build(j);
    // Adegan berikut dibangun lebih awal supaya perpindahan tidak tersendat.
    if (scenes[i + 1] && !this.live.has(i + 1) && k >= 1) this.build(i + 1);

    const mood = lerp(before?.chorus ? 1 : 0, s.chorus ? 1 : 0, k), q = this.col, c = this.colors;
    c.ground.lerpColors(q.ground, q.ground2, mood); c.ink.lerpColors(q.ink, q.ink2, mood); c.sun.lerpColors(q.sun, q.sun2, mood);
    for (const [j, st] of this.live) {
      st.root.visible = keep.has(j);
      if (!st.root.visible) continue;
      poseWords(st, t, j === i ? 0 : clamp(raw * 1.5), calm, energy);
      for (const w of st.words) {
        w.face.color.copy(c.ground).lerp(c.ink, lerp(0.34, 1, w.lit));
        w.face.emissive.copy(c.sun).lerp(c.ground, mood); w.face.emissiveIntensity = w.flash * lerp(0.4, 0.5, mood);
        w.face.envMapIntensity = lerp(0.5, 0.22, mood); w.side.envMapIntensity = lerp(0.9, 0.35, mood);
        w.side.color.copy(c.sun).lerp(c.ground, 0.15 + (1 - w.lit) * 0.45).lerp(c.ink, mood * 0.72);
        w.side.emissive.copy(c.sun); w.side.emissiveIntensity = (0.1 + w.flash * 0.9) * (1 - mood);
      }
      st.root.updateMatrixWorld();
    }

    const endOf = j => scenes[j + 1]?.t ?? scenes[j].t + 8;
    const view = cameraFor(this.live.get(i), t, endOf(i), FOV, calm, energy);
    let rush = 0;
    if (k < 1) {
      const a = cameraFor(this.live.get(i - 1), t, endOf(i - 1), FOV, calm, energy);
      rush = Math.sin(raw * Math.PI) ** 2 * lerp(0.4, 1.15, energy);
      view.pos.lerpVectors(a.pos, view.pos, k); view.look.lerpVectors(a.look, view.look, k);
      view.pos.y += rush * 5;
      view.roll = lerp(a.roll, view.roll, k) + rush * (i % 2 ? 0.22 : -0.22);
    }
    const hits = this.hits(t), hit = calm ? 0 : Math.min(1, hits.reduce((n, h) => n + Math.exp(-h.age * 5), 0));
    if (!calm) {
      const shake = this.shots[i] === 'jatuh' && hits[0] ? Math.exp(-hits[0].age * 9) * lerp(0.15, 0.4, energy) : 0;
      view.pos.x += Math.sin(t * 0.9) * 0.18 + Math.sin(t * 71) * shake; view.pos.y += Math.sin(t * 1.15) * (0.12 + (this.theme.swell || 0) * 0.35) + Math.sin(t * 83) * shake;
      view.roll += Math.sin(t * 0.7) * (0.008 + (this.theme.swell || 0) * 0.02);
    }
    view.pos.y = Math.max(0.8, view.pos.y);
    cam.position.copy(view.pos); cam.up.set(0, 1, 0); cam.lookAt(view.look); cam.rotateZ(view.roll);
    cam.fov = FOV + rush * 20 - hit * 1.4; cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    this.scene.fog.color.copy(c.ground);
    this.key.target.position.copy(view.look); this.key.position.copy(view.pos).add(new THREE.Vector3(-9, 16, 4));
    this.key.color.set('#fff').lerp(c.ground, mood * 0.75);
    this.key.intensity = lerp(1.05, 1.3, mood);
    this.rim.target.position.copy(view.look); this.rim.position.copy(view.look).add(new THREE.Vector3(5, 7, -20)); this.rim.color.copy(c.sun);
    this.sweep.position.copy(view.look).lerp(view.pos, 0.4); this.sweep.position.x += calm ? -4 : Math.sin(t * 1.25) * 15; this.sweep.position.y += 4;
    this.sweep.color.copy(c.sun).lerp(new THREE.Color('#fff'), 0.4); this.sweep.intensity = lerp(110, 60, mood);

    this.world.update(t, cam, c, mood, hit, hits, energy);
    this.lens.render(calm ? 0 : t, { rush: rush * 0.32, hit, mood });
  }
}
