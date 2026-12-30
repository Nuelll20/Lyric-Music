// Lensa: cahaya meluber, kabur gerak, aberasi warna, vinyet, dan butiran film.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const LENS = {
  uniforms: { tDiffuse: { value: null }, uRush: { value: 0 }, uSplit: { value: 0 }, uTime: { value: 0 }, uDark: { value: 0.3 } },
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float uRush,uSplit,uTime,uDark;varying vec2 v;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
    vec2 d=v-.5;float r=dot(d,d);vec3 c=vec3(0.);
    float j=h(gl_FragCoord.xy)*step(.001,uRush);
    for(int i=0;i<8;i++){
      float k=1.-uRush*(float(i)+j)/8.*(.25+r*1.5);
      vec2 s=d*uSplit*r;
      c+=vec3(texture2D(tDiffuse,.5+d*k+s).r,texture2D(tDiffuse,.5+d*k).g,texture2D(tDiffuse,.5+d*k-s).b);
    }
    c/=8.;
    c*=1.-uDark*smoothstep(.12,.62,r);
    gl_FragColor=sRGBTransferOETF(vec4(c,1.));
    gl_FragColor.rgb+=(h(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.028;
  }`,
};

export class Lens {
  constructor(renderer, scene, camera) {
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.6, 0.8);
    this.composer.addPass(this.bloom);
    this.pass = new ShaderPass(LENS);
    this.composer.addPass(this.pass);
  }
  resize(w, h, ratio) { this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); }
  render(t, { rush, hit, mood }) {
    const u = this.pass.uniforms;
    u.uTime.value = t; u.uRush.value = rush; u.uSplit.value = 0.012 + hit * 0.035 + rush * 0.1; u.uDark.value = 0.42 - mood * 0.24;
    this.bloom.strength = (0.2 + hit * 0.16) * (1 - mood * 0.7);
    this.bloom.threshold = 0.92 + mood * 0.2;
    this.composer.render();
  }
}
