// Lensa: cahaya meluber, kabur gerak, aberasi warna, vinyet, dan butiran film.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}';
const make = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: VERT, fragmentShader,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) });
const target = (options = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

// Kabur Gauss yang membaca dua titik sekaligus lewat penyaringan linear:
// hasilnya sama, tetapi pembacaan teksturnya sekitar separuh.
function blur(radius) {
  const g = i => Math.exp(-0.5 * i * i / (radius * radius)), taps = [];
  let total = g(0);
  for (let i = 1; i < radius; i += 2) {
    const a = g(i), b = i + 1 < radius ? g(i + 1) : 0;
    taps.push([(i * a + (i + 1) * b) / (a + b), a + b]);
    total += 2 * (a + b);
  }
  const f = n => n.toFixed(6);
  return make({ map: null, uStep: new THREE.Vector2() }, `uniform sampler2D map;uniform vec2 uStep;varying vec2 v;void main(){
    vec3 c=texture2D(map,v).rgb*${f(1 / total)};
    ${taps.map(([o, w]) => `c+=(texture2D(map,v+uStep*${f(o)}).rgb+texture2D(map,v-uStep*${f(o)}).rgb)*${f(w / total)};`).join('\n    ')}
    gl_FragColor=vec4(c,1.);}`);
}

const RADII = [6, 10, 14, 18, 22], SHARE = [0.52, 0.56, 0.6, 0.64, 0.68];

export class Lens {
  constructor(renderer, scene, camera) {
    Object.assign(this, { renderer, scene, camera });
    this.quad = new FullScreenQuad();
    // Hanya gambar utama yang memakai MSAA; langkah lensa tidak membutuhkannya.
    this.view = target({ samples: 4, depthBuffer: true });
    this.bright = target();
    this.levels = RADII.map(r => ({ a: target(), b: target(), mat: blur(r) }));
    this.pick = make({ map: null, uLimit: 1 }, `uniform sampler2D map;uniform float uLimit;varying vec2 v;void main(){
      vec3 c=texture2D(map,v).rgb;gl_FragColor=vec4(c*smoothstep(uLimit,uLimit+.01,dot(c,vec3(.2126,.7152,.0722))),1.);}`);
    this.sum = make(Object.fromEntries(RADII.map((_, i) => ['m' + i, null])),
      `${RADII.map((_, i) => `uniform sampler2D m${i};`).join('')}varying vec2 v;void main(){
      gl_FragColor=vec4(${SHARE.map((s, i) => `texture2D(m${i},v).rgb*${s.toFixed(2)}`).join('+')},1.);}`);
    this.halo = target();
    this.last = make({ map: null, uHalo: null, uGlow: 0, uRush: 0, uSplit: 0, uTime: 0, uDark: 0.3 },
      `uniform sampler2D map,uHalo;uniform float uGlow,uRush,uSplit,uTime,uDark;varying vec2 v;
      float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
      vec3 at(vec2 p,vec2 s){
        return vec3(texture2D(map,p+s).r,texture2D(map,p).g,texture2D(map,p-s).b)+texture2D(uHalo,p).rgb*uGlow;}
      void main(){
        vec2 d=v-.5;float r=dot(d,d);vec2 s=d*uSplit*r;vec3 c;
        // Kabur gerak delapan pembacaan hanya dihitung saat kamera melesat.
        if(uRush<.002)c=at(v,s);
        else{
          c=vec3(0.);float j=h(gl_FragCoord.xy);
          for(int i=0;i<8;i++)c+=at(.5+d*(1.-uRush*(float(i)+j)/8.*(.25+r*1.5)),s);
          c/=8.;
        }
        c*=1.-uDark*smoothstep(.12,.62,r);
        gl_FragColor=sRGBTransferOETF(vec4(c,1.));
        gl_FragColor.rgb+=(h(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.028;
      }`);
  }

  setSamples(n) { if (this.view.samples !== n) { this.view.samples = n; this.view.dispose(); } }

  // Ukuran dalam titik layar sebenarnya.
  resize(w, h) {
    this.view.setSize(w, h);
    let x = Math.round(w / 2), y = Math.round(h / 2);
    this.bright.setSize(x, y); this.halo.setSize(x, y);
    for (const l of this.levels) {
      l.a.setSize(x, y); l.b.setSize(x, y);
      x = Math.max(1, Math.round(x / 2)); y = Math.max(1, Math.round(y / 2));
    }
  }

  pass(material, into) {
    this.quad.material = material;
    this.renderer.setRenderTarget(into);
    this.quad.render(this.renderer);
  }

  render(t, { rush, hit, mood }) {
    const { renderer } = this, u = this.last.uniforms;
    renderer.setRenderTarget(this.view);
    renderer.render(this.scene, this.camera);

    this.pick.uniforms.map.value = this.view.texture;
    this.pick.uniforms.uLimit.value = 0.92 + mood * 0.2;
    this.pass(this.pick, this.bright);
    let from = this.bright.texture;
    this.levels.forEach((l, i) => {
      const m = l.mat.uniforms;
      m.map.value = from; m.uStep.value.set(1 / l.a.width, 0); this.pass(l.mat, l.a);
      m.map.value = l.a.texture; m.uStep.value.set(0, 1 / l.a.height); this.pass(l.mat, l.b);
      from = l.b.texture; this.sum.uniforms['m' + i].value = from;
    });
    this.pass(this.sum, this.halo);

    u.map.value = this.view.texture; u.uHalo.value = this.halo.texture; u.uGlow.value = (0.2 + hit * 0.16) * (1 - mood * 0.7);
    u.uTime.value = t; u.uRush.value = rush; u.uSplit.value = 0.012 + hit * 0.035 + rush * 0.1; u.uDark.value = 0.42 - mood * 0.24;
    this.pass(this.last, null);
  }
}
