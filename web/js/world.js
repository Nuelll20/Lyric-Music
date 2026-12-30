// Dunia di sekitar lirik: matahari, kota, pita cahaya, lantai air, dan serpihan.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

const rnd = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const mod = (a, n) => ((a % n) + n) % n;
export { rnd };
// Derau acak disimpan di tekstur: satu pembacaan menggantikan empat hitungan sinus per titik.
function noiseTexture() {
  const t = new THREE.DataTexture(Uint8Array.from({ length: 256 * 256 }, (_, i) => rnd(i * 0.731 + 3) * 256), 256, 256, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
const NOISE = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
uniform sampler2D uNoise;
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(uNoise,(i+f+.5)/256.).r;}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s;}
float soft(vec2 p){return .5*noise(p)+.25*noise(p*2.03+7.1)+.09;}`;
export const HITS = 6, TOWERS = 190, SHARDS = 240, BURST = 132;

const petal = (path, depth = 0.12) => { const s = new THREE.Shape(); path(s); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 5 }).center(); };
const block = (o, d, time, j, wave, wz, w = 1, h = 1) => { o.position.set(d.x, 0, wz); o.scale.set(d.w * w, d.h * h * (1 + 0.1 * Math.sin(time * 1.4 + j) + wave * 0.5), d.w * w); };

// Bentuk di kiri dan kanan lintasan untuk tiap tema.
const SCENERY = {
  gedung: { shape: () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), place: (o, d, j, t, wave, wz) => block(o, d, t, j, wave, wz) },
  gunung: { shape: () => new THREE.ConeGeometry(1, 1, 5).toNonIndexed().translate(0, 0.5, 0), place: (o, d, j, t, wave, wz) => { block(o, d, 0, 0, wave * 0.4, wz, 1.9, 0.8); o.position.x *= 1.15; o.rotation.y = j; } },
  karang: { shape: () => new THREE.IcosahedronGeometry(1, 0), place: (o, d, j, t, wave, wz) => { const s = j % 3 ? 0 : 1; o.position.set(d.x, Math.sin(t * 0.8 + j) * 0.4, wz); o.scale.set(d.w * s, (1 + d.h * 0.16 + wave * 2) * s, d.w * 0.8 * s); o.rotation.y = j; } },
  bukit: { shape: () => new THREE.SphereGeometry(1, 20, 12), place: (o, d, j, t, wave, wz) => { o.position.set(d.x * 1.15, 0, wz); o.scale.set(d.w * 1.8, 3 + d.h * 0.4 + wave * 3 + Math.sin(t + j) * 0.3, d.w * 1.8); } },
  planet: { shape: () => new THREE.SphereGeometry(1, 28, 18), place: (o, d, j, t, wave, wz) => { const s = j % 4 ? 0 : 1; o.position.set(d.x, 4 + d.h * 0.9 + Math.sin(t * 0.5 + j) * 1.2, wz); o.scale.setScalar(d.w * 0.55 * s * (1 + wave * 0.35)); } },
};
// Partikel: fall positif naik, negatif turun.
const DRIFT = {
  serpih: { shape: () => new THREE.TetrahedronGeometry(1), fall: 0.8, sway: 3, spin: 1, size: 1 },
  hujan: { shape: () => new THREE.BoxGeometry(0.16, 9, 0.16), fall: -34, sway: 0, spin: 0, size: 1.1, glow: 0.5, white: 0.6 },
  gelembung: { shape: () => new THREE.IcosahedronGeometry(1, 2), fall: 1.6, sway: 1.5, spin: 0, size: 1.1 },
  bintang: { shape: () => petal(s => { for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? 0.45 : 1.15; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); } }), fall: -0.5, sway: 2, spin: 0.8, size: 1, glow: 0.8 },
  hati: { shape: () => petal(s => { s.moveTo(0, -1); s.bezierCurveTo(-1.6, 0.1, -0.9, 1.2, 0, 0.5); s.bezierCurveTo(0.9, 1.2, 1.6, 0.1, 0, -1); }, 0.25), fall: 1.3, sway: 3, spin: 0.45, size: 1.5, glow: 0.35 },
  daun: { shape: () => petal(s => { s.moveTo(0, -1.3); s.quadraticCurveTo(0.95, 0, 0, 1.3); s.quadraticCurveTo(-0.95, 0, 0, -1.3); }, 0.03), fall: -1.8, sway: 5, spin: 1.1, size: 1.4 },
  bara: { shape: () => new THREE.OctahedronGeometry(1), fall: 7, sway: 2.5, spin: 2, size: 0.75, glow: 1.6 },
};

export class World {
  constructor(scene, calm) {
    this.calm = calm;
    const color = () => ({ value: new THREE.Color() });
    this.u = { uGround: color(), uInk: color(), uSun: color(), uTime: { value: 0 }, uHit: { value: 0 }, uMood: { value: 0 }, uCloud: { value: 0 }, uStars: { value: 0 }, uRain: { value: 0 }, uSwell: { value: 0 }, uWin: { value: 1 }, uGlow: { value: 1 }, uNoise: { value: noiseTexture() },
      uCam: { value: new THREE.Vector3() }, uRipple: { value: [...Array(HITS)].map(() => new THREE.Vector3(0, 0, 99)) } };
    const shader = o => new THREE.ShaderMaterial({ ...o, uniforms: { ...this.u, ...o.uniforms } });

    this.sky = new THREE.Mesh(new THREE.SphereGeometry(480, 32, 20), shader({ side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
      fragmentShader: `varying vec3 d;uniform vec3 uGround,uSun,uInk;uniform float uTime,uHit,uMood,uCloud,uStars,uGlow;${NOISE}
      void main(){
        vec3 n=normalize(d); float up=max(n.y,0.);
        float glow=pow(max(dot(n,normalize(vec3(0.,.09,-1.))),0.),5.);
        vec2 q=n.xz/(up+.25);
        float cloud=smoothstep(.42,.85,fbm(q*1.3+vec2(uTime*.025,0.)+soft(q*2.-uTime*.02)));
        vec3 c=mix(uGround,uGround*mix(.35,.86,uMood),smoothstep(0.,.8,up));
        c=mix(c,uSun,glow*(.3+uHit*.1)*mix(uGlow,1.,uMood)+cloud*(.1*uGlow+.25*uCloud)*smoothstep(0.,.25,up));
        if(uCloud>0.)c*=1.-uCloud*.4*(1.-uMood)*smoothstep(.35,.8,soft(q*.9-uTime*.03));
        if(uStars>0.){vec2 g=vec2(atan(n.x,-n.z)*26.,n.y*30.),id=floor(g);float h=hash(id);
        float star=step(.8,h)*smoothstep(.09+.1*fract(h*57.),0.,length(fract(g)-.5+(vec2(hash(id+3.),hash(id+9.))-.5)*.6));
        c=mix(c,uInk*1.3,star*uStars*(.6+.4*sin(uTime*(1.+h*4.)+h*90.))*step(0.,n.y));}
        gl_FragColor=vec4(c,1.);}` }));
    // Langit digambar setelah benda padat, jadi bagian yang tertutup tidak ikut dihitung.
    this.sky.renderOrder = 10;

    this.sun = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), shader({ transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 p;void main(){p=position.xy/62.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 p;uniform vec3 uGround,uSun,uInk;uniform float uTime,uHit,uMood;${NOISE}
      void main(){
        float r=length(p),a=atan(p.y,p.x),px=fwidth(r);
        float edge=1.+.012*sin(a*9.+uTime*1.3)+uHit*.035;
        float disc=1.-smoothstep(edge-px,edge+px,r);
        float z=sqrt(max(0.,1.-r*r));
        vec2 s=p/(z+.55);
        if(r>2.05)discard;
        float f=r<1.1?fbm(s*2.4+vec2(uTime*.07,-uTime*.05)+1.6*soft(s*3.-uTime*.06)):0.;
        vec3 hot=mix(uSun,vec3(1.,.96,.86),.5);
        vec3 c=mix(mix(uSun*.62,mix(uGround,uSun,.6),uMood),hot,smoothstep(.25,.8,f))*mix(.72+.4*z,.9+.15*z,uMood)*(1.+uHit*.3);
        float rays=r<.96?0.:pow(fbm(vec2(a*3.2,r*.7-uTime*.22)),2.)*2.2;
        float corona=exp(-(r-1.)*3.4)*(.24+rays*.5)*(1.-disc)*smoothstep(2.05,1.5,r);
        gl_FragColor=vec4(mix(uSun*1.15,c,disc),clamp(disc+corona,0.,1.));}` }));
    this.sun.renderOrder = -2;

    const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
    this.towers = new THREE.InstancedMesh(box, shader({
      vertexShader: `varying vec3 w,n;varying vec3 o;varying float vd;
      void main(){vec4 q=modelMatrix*instanceMatrix*vec4(position,1.);w=q.xyz;n=normal;o=(modelMatrix*instanceMatrix*vec4(0.,1.,0.,1.)).xyz;
      vec4 e=viewMatrix*q;vd=-e.z;gl_Position=projectionMatrix*e;}`,
      fragmentShader: `varying vec3 w,n,o;varying float vd;uniform vec3 uGround,uSun,uInk;uniform float uTime,uHit,uMood,uWin;${NOISE}
      void main(){
        float side=mix(.85+.45*n.y+.2*n.x,abs(n.x)>.5?.9:abs(n.y)>.5?1.35:.6,uWin);
        vec3 body=mix(uGround*mix(.62,.8,uMood),uSun,.12+.14*smoothstep(0.,40.,w.y))*side;
        vec2 g=(abs(n.x)>.5?w.zy:w.xy)*vec2(.62,.5); g.y+=floor(o.x);
        vec2 id=floor(g),f=fract(g);
        float h=hash(id+floor(o.x*3.));
        float level=smoothstep(o.y*(.45+.55*uHit),0.,w.y);
        float on=step(.72-.34*level,h)*step(abs(f.x-.5),.26)*step(abs(f.y-.5),.3)*step(abs(n.y),.5);
        on*=uWin;on*=.55+.45*sin(uTime*(1.+h*3.)+h*40.);
        vec3 glow=mix(mix(uSun,uInk,.35)*1.25,uInk,uMood*.85);
        vec3 c=mix(body,glow,on*mix(.85,.45,uMood));
        c=mix(c,glow,smoothstep(.35,0.,o.y-w.y)*.7*uWin*step(abs(n.y),.5));
        gl_FragColor=vec4(mix(c,mix(uGround,uSun,.1),smoothstep(35.,150.,vd)),1.);}` }), TOWERS);
    this.land = SCENERY.gedung; this.drift = DRIFT.serpih;
    this.towers.frustumCulled = false;
    this.data = [...Array(TOWERS)].map((_, i) => ({ x: (i % 2 ? 1 : -1) * (36 + rnd(i) * 70), z: i * 1.55, w: 3.5 + rnd(i + 200) * 6, h: 5 + rnd(i + 400) ** 2 * 46 }));

    // Pita cahaya berpilin mengelilingi lintasan kamera.
    const strip = new THREE.PlaneGeometry(1, 1, 260, 1);
    this.ribbons = new THREE.InstancedMesh(strip, shader({ side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `uniform vec3 uCam;uniform float uTime,uHit;varying float s,e,z,k;
      void main(){float i=float(gl_InstanceID);k=i;s=uv.x;e=uv.y*2.-1.;
        z=uCam.z+30.-s*190.;
        float a=z*(.038+.004*i)+i*1.2566+uTime*.12;
        float r=21.+3.*sin(z*.07+i*2.)+uHit*1.2;
        float w=(.16+.3*mod(i,2.))*(1.+.6*sin(z*.05+uTime+i));
        vec3 p=vec3(cos(a)*(r+e*w*.4),7.+sin(a)*r*.78,z+e*w);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
      fragmentShader: `varying float s,e,z,k;uniform vec3 uSun,uInk;uniform float uTime,uHit,uMood;
      void main(){
        float run=fract(z*.013+uTime*(.22+.05*k)+k*.37);
        float head=pow(run,7.);
        float a=(.16+head*1.1+uHit*.12)*(1.-abs(e)*.55)*smoothstep(0.,.12,s)*smoothstep(1.,.55,s);
        gl_FragColor=vec4(mix(mix(uSun*1.2,uInk,.3+head*.5),uInk,uMood)*(1.+head*.7*(1.-uMood)),clamp(a,0.,1.));}` }), 5);
    for (let i = 0; i < 5; i++) this.ribbons.setMatrixAt(i, new THREE.Matrix4());
    this.ribbons.frustumCulled = false;
    this.ribbons.renderOrder = 6;

    // Lantai air: pantulan sungguhan yang beriak saat kata dinyanyikan.
    this.water = new Reflector(new THREE.PlaneGeometry(900, 900), { textureWidth: 768, textureHeight: 512, multisample: 0, clipBias: 0.003,
      shader: { name: 'Air', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
        vertexShader: `uniform mat4 textureMatrix;varying vec4 q;varying vec3 w;varying float vd;
        void main(){q=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;vec4 e=modelViewMatrix*vec4(position,1.);vd=-e.z;gl_Position=projectionMatrix*e;}`,
        fragmentShader: `uniform sampler2D tDiffuse;uniform vec3 uGround,uSun,uInk,uCam,uRipple[${HITS}];uniform float uTime,uMood,uRain,uSwell;varying vec4 q;varying vec3 w;varying float vd;${NOISE}
        void main(){
          vec2 g=vec2(noise(w.xz*vec2(.35,.9)+uTime*.5)-.5,noise(w.zx*vec2(.8,.4)-uTime*.45)-.5)*.5;
          float crest=0.;
          if(uSwell>0.){g+=uSwell*.55*vec2(sin(w.z*.32+uTime*1.1+sin(w.x*.11)*2.),cos(w.x*.24+w.z*.18-uTime*.9));
          crest+=uSwell*.35*smoothstep(.72,1.,noise(w.xz*vec2(.12,.5)+vec2(0.,uTime*.55)))*smoothstep(90.,10.,vd);}
          if(uRain>0.&&vd<70.)for(int k=0;k<2;k++){
            vec2 a=w.xz*(k==0?.55:.8)+float(k)*17.,c0=floor(a);float h=hash(c0),life=fract(uTime*(.9+h*.6)+h*7.);
            float rr=length(fract(a)-.5-(vec2(hash(c0+4.),hash(c0+8.))-.5)*.4),ring=smoothstep(.05,0.,abs(rr-life*.4))*(1.-life);
            crest+=uRain*ring*.8*smoothstep(70.,8.,vd);
          }
          for(int i=0;i<${HITS};i++){
            vec2 d=w.xz-uRipple[i].xy;float r=length(d)+.001,t=uRipple[i].z,b=r-t*13.;
            float v=exp(-b*b*.11)*exp(-t*1.5);
            g+=d/r*sin(b*1.9)*v*1.5;crest+=smoothstep(.55,1.,cos(b*1.9))*v;
          }
          float near=1.-smoothstep(20.,140.,vd);
          vec2 uv=q.xy/q.w+g*vec2(.03,.075)*(.25+near);
          vec3 m=texture2D(tDiffuse,uv).rgb;
          m=.5*m+.25*texture2D(tDiffuse,uv+vec2(0.,.007)).rgb+.25*texture2D(tDiffuse,uv-vec2(0.,.007)).rgb;
          float graze=pow(1.-clamp(normalize(uCam-w).y,0.,1.),2.2);
          vec3 deep=uGround*mix(.42,.8,uMood);
          vec3 c=mix(deep,m,mix(.2,mix(.72,.55,uMood),graze));
          c+=mix(uSun,vec3(1.),.25)*crest*mix(.55,.3,uMood);
          gl_FragColor=vec4(c,1.);}` } });
    Object.assign(this.water.material.uniforms, this.u);
    this.water.renderOrder = 5;
    this.water.rotation.x = -Math.PI / 2;

    const shardMat = (extra = {}) => new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.35, flatShading: true, side: THREE.DoubleSide, ...extra });
    this.shards = new THREE.InstancedMesh(DRIFT.serpih.shape(), shardMat(), SHARDS);
    this.burst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1), shardMat({ emissiveIntensity: 0.7 }), BURST);
    this.shards.frustumCulled = this.burst.frustumCulled = false;

    scene.add(this.sky, this.sun, this.towers, this.water, this.ribbons, this.shards, this.burst);
    this.o = new THREE.Object3D();
  }

  setTheme(theme) {
    const u = this.u;
    this.land = SCENERY[theme.scenery]; this.drift = DRIFT[theme.drift];
    u.uCloud.value = theme.cloud || 0; u.uGlow.value = theme.glow ?? 1; u.uStars.value = theme.stars || 0; u.uSwell.value = this.calm ? 0 : theme.swell || 0;
    u.uRain.value = theme.drift === 'hujan' && !this.calm ? 1 : 0; u.uWin.value = theme.scenery === 'gedung' ? 1 : 0;
    this.towers.geometry.dispose(); this.towers.geometry = this.land.shape();
    this.shards.geometry.dispose(); this.shards.geometry = this.drift.shape();
  }

  // hits: kata-kata terakhir yang dinyanyikan, { at: Vector3, age, seed, power }
  update(t, cam, colors, mood, hit, hits, energy) {
    const u = this.u, time = this.calm ? 0 : t, { x, z } = cam.position, o = this.o;
    u.uGround.value.copy(colors.ground); u.uInk.value.copy(colors.ink); u.uSun.value.copy(colors.sun);
    u.uTime.value = time; u.uHit.value = hit; u.uMood.value = mood; u.uCam.value.copy(cam.position);
    u.uRipple.value.forEach((v, i) => { const h = hits[i]; h && !this.calm ? v.set(h.at.x, h.at.z, h.age) : v.set(0, 0, 99); });
    this.sky.position.set(x, 0, z);
    this.sun.position.set(x * 0.8, 26, z - 330);
    this.water.position.set(x, 0, z);

    o.rotation.set(0, 0, 0);
    this.data.forEach((d, j) => {
      const dz = mod(d.z + z, 290), wz = z + 30 - dz;
      // Denyut merambat menjauh dari kata yang sedang dinyanyikan.
      let wave = 0;
      if (!this.calm) for (const h of hits) {
        const b = Math.hypot(d.x - h.at.x, wz - h.at.z) - h.age * 85;
        wave += Math.exp(-b * b * 0.004) * Math.exp(-h.age * 1.6);
      }
      this.land.place(o, d, j, time, wave, wz);
      o.updateMatrix(); this.towers.setMatrixAt(j, o.matrix);
    });
    this.towers.instanceMatrix.needsUpdate = true;

    const wrap = (v, c, n) => c + mod(v - c, n) - n / 2;
    for (let j = 0; j < SHARDS; j++) {
      const a = rnd(j), b = rnd(j + 500), c = rnd(j + 900), sp = 0.4 + c;
      // Tiap jenis partikel punya arah, ayunan, dan putaran sendiri.
      const q = this.drift, fast = time * q.fall * (0.7 + c * 0.6) * (1 + mood * 0.5);
      o.position.set(wrap(a * 60 + Math.sin(time * 0.6 * sp + j) * q.sway, x, 60), mod(b * 26 + fast, 26), wrap(c * 90 + time * 1.5, z - 22, 90));
      const near = Math.min(1, Math.max(0, (cam.position.distanceTo(o.position) - 6) / 8));
      o.scale.setScalar((0.05 + a * a * 0.3) * q.size * near * (1 + mood * 0.5) * Math.min(1, (26 - o.position.y) / 4) * (1 + hit * energy * 0.6));
      if (q.spin) o.rotation.set(time * sp * q.spin + j, time * sp * 1.3 * q.spin, Math.sin(time * sp + j) * 0.8);
      else o.rotation.set(0, 0, 0.06);
      o.updateMatrix(); this.shards.setMatrixAt(j, o.matrix);
    }
    this.shards.instanceMatrix.needsUpdate = true;

    const per = BURST / HITS;
    for (let j = 0; j < BURST; j++) {
      const h = hits[(j / per) | 0];
      if (!h || this.calm || h.age > 1.6) { o.scale.setScalar(0); }
      else {
        const s = h.seed * 50 + j, a = rnd(s) * 6.283, v = (5 + rnd(s + 1) * 12) * h.power, g = h.age, drag = (1 - Math.exp(-g * 2.6)) / 2.6;
        o.position.set(h.at.x + Math.cos(a) * v * drag * 1.5, Math.abs(h.at.y + (3 + rnd(s + 2) * 13) * h.power * drag - 7 * g * g), h.at.z + Math.sin(a) * v * drag + 1);
        o.scale.setScalar((0.06 + rnd(s + 3) ** 3 * 0.32) * Math.max(0, 1 - g / 1.6) * Math.min(1, g * 25));
        o.rotation.set(g * 9 * rnd(s + 4), g * 7, a);
      }
      o.updateMatrix(); this.burst.setMatrixAt(j, o.matrix);
    }
    this.burst.instanceMatrix.needsUpdate = true;
    this.shards.material.emissive.copy(colors.sun).lerp(colors.ink, this.drift.white || 0); this.shards.material.emissiveIntensity = (this.drift.glow || 0) * (1 - mood * 0.7);
    this.shards.material.color.copy(colors.sun).lerp(colors.ink, 0.35 + mood * 0.35);
    this.burst.material.color.copy(colors.sun).lerp(colors.ink, 0.2 + mood * 0.5);
    this.burst.material.emissive.copy(colors.sun).multiplyScalar(1 - mood * 0.8);
    for (const m of [this.shards.material, this.burst.material]) m.envMapIntensity = 1 - mood * 0.8;
  }
}
