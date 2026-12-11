// The murky water and the creature that lives in it.
//
// createScene(canvas) returns {ready, summon, release}:
//   ready    resolves once the creature is loaded (onProgress reports the download)
//   summon() makes it swim out of the murk to just in front of the camera,
//            resolving when it has arrived and turned to look at you
//   release() sends it back into the murk, resolving once it is out of sight
//
// The creature model faces +Z with +Y up. A vertex shader bends it to swim:
// limbs paddle from their hips, the neck turns, the eyes blink, the nose sniffs.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js';

// Water, light and creature exactly as in the swim test.
const MURK = 0.46;      // fog density: thicker than the swim test, as asked
// Where it stops: 4.2 away, the closest it ever comes to the camera in the swim
// test, so the water looks as murky as it does there.
const CLOSE = new THREE.Vector3(0, -0.25, -4.2);

const MODEL_BYTES = 13075324;   // creature.glb, unpacked

export function createScene(canvas, onProgress = () => {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  const murk = new THREE.Color(0x3a2a18);
  scene.background = murk;
  scene.fog = new THREE.FogExp2(murk, MURK);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
  camera.position.set(0, 0, 0);

  // ?plain leaves out the bloom, for testing.
  const plain = new URLSearchParams(location.search).has('plain');
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.35, 0.9);
  if (!plain) composer.addPass(bloom);
  composer.addPass(new OutputPass());
  // The murk is a smooth, dark gradient: stored at 8 bits a channel, red,
  // green and blue step at different places and leave faint coloured
  // patches (very visible on iPad screens). A touch of noise, about one
  // step either way in each channel, blends the steps away unseen.
  composer.addPass(new ShaderPass({
    uniforms: {tDiffuse: {value: null}},
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      float hash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        vec2 q = gl_FragCoord.xy;
        vec3 n = vec3(hash(q) + hash(q + 7.31), hash(q + 3.17) + hash(q + 11.7), hash(q + 5.53) + hash(q + 13.9)) - 1.0;
        gl_FragColor = vec4(c.rgb + n / 255.0, c.a);
      }`
  }));

  scene.add(new THREE.HemisphereLight(0x9a7f58, 0x1c1309, 0.8));
  const sun = new THREE.DirectionalLight(0xd8b07a, 1.0);
  sun.position.set(2, 6, 3);
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8a6a44, 0.5);
  rim.position.set(-3, 1, -4);
  scene.add(rim);

  // ---------- silt ----------
  // A soft round dot for the specks and the silt clouds: white, with alpha
  // falling from 1 at the centre to 0.35 halfway and 0 at the edge. It is
  // built from numbers, not painted on a canvas: Safari dithers canvas
  // gradients, and in the nearly transparent edge that noise turned into
  // strong random colours, seen on iPad as faint coloured patches.
  const soft = (() => {
    const size = 128, data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const d = Math.hypot(x + 0.5 - 64, y + 0.5 - 64) / 64;
        const a = d < 0.5 ? 1 - 1.3 * d : d < 1 ? 0.35 * (1 - d) / 0.5 : 0;
        const i = (y * size + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 255;
        data[i + 3] = Math.round(a * 255);
      }
    }
    const texture = new THREE.DataTexture(data, size, size);
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
  })();
  // same density of specks as the swim test: 5000 in a 16 x 8 x 16 block
  const N = 5000, pp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pp[i * 3] = (Math.random() - .5) * 16; pp[i * 3 + 1] = (Math.random() - .5) * 8; pp[i * 3 + 2] = 4 - Math.random() * 16; }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  // Golden sparkles: each speck glints now and then, on its own beat. The
  // glint goes above 1 so the bloom catches it.
  const pc = new Float32Array(N * 3), glint = new Float32Array(N * 2);
  // They shine through the murk a little: not hidden by the fog, but
  // dimmer the farther away they are.
  const near = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    glint[i * 2] = Math.random() * 100; glint[i * 2 + 1] = 0.4 + Math.random() * 1.4;
    const d = Math.hypot(pp[i * 3], pp[i * 3 + 1], pp[i * 3 + 2]);
    // (and none right against the lens, where one would be a big blur)
    near[i] = THREE.MathUtils.smoothstep(d, 0.8, 2) / (1 + (d / 3.5) ** 2);
  }
  pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  const GOLD = [1.0, 0.78, 0.38];
  function sparkle(t) {
    for (let i = 0; i < N; i++) {
      const w = Math.sin(t * glint[i * 2 + 1] + glint[i * 2]);
      const b = near[i] * (0.6 + (w > 0 ? 3.5 * w ** 16 : 0));
      pc[i * 3] = GOLD[0] * b; pc[i * 3 + 1] = GOLD[1] * b; pc[i * 3 + 2] = GOLD[2] * b;
    }
    pg.attributes.color.needsUpdate = true;
  }
  sparkle(0);
  const specks = new THREE.Points(pg, new THREE.PointsMaterial({vertexColors: true, fog: false, size: 0.02, map: soft, alphaTest: 0.01, transparent: true, opacity: 0.9, depthWrite: false}));
  scene.add(specks);
  const clouds = [];
  // As in the swim test: the clouds drift slowly round the place where the creature is seen.
  for (let i = 0; i < 60; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: soft, color: i % 3 ? 0x5a4127 : 0x6e5434, transparent: true, opacity: 0.16 + Math.random() * 0.18, depthWrite: false}));
    s.scale.setScalar(1.5 + Math.random() * 3);
    s.userData = {a: Math.random() * Math.PI * 2, r: 0.5 + Math.random() * 4.5, y: (Math.random() - 0.5) * 3, w: 0.01 + Math.random() * 0.03, ph: Math.random() * 6};
    scene.add(s); clouds.push(s);
  }

  // ---------- creature shader ----------
  const uniforms = {uTime: {value: 0}, uStrokeT: {value: 0}, uStroke: {value: 1}, uHeadYaw: {value: 0}, uHeadPitch: {value: 0},
    uBlink: {value: 0}, uSniff: {value: 0}, uGlow: {value: 2.2}};
  // Meshy built the head facing ~14° one way and the body ~20° the other.
  // The shader untwists it: torso turns +17°, head -17°.
  const NECK_TWIST = 0.591, MODEL_YAW = 0.05;
  const F = new THREE.Vector3(-0.34, 0, 0.94).normalize();
  const SIDE = new THREE.Vector3(0, 1, 0).cross(F).normalize();
  // Dog-paddle: arms alternate, legs alternate a quarter beat behind. hip, foot, phase, amplitude, radius.
  const LIMBS = [
    {hip: [0.37, -0.40, 0.14], foot: [0.38, -0.65, 0.11], ph: 0.0, amp: 0.70, r: 0.085},
    {hip: [-0.21, -0.42, -0.22], foot: [-0.23, -0.63, -0.27], ph: Math.PI, amp: 0.70, r: 0.085},
    {hip: [0.41, -0.46, -0.33], foot: [0.47, -0.75, -0.46], ph: Math.PI * 1.5, amp: 0.55, r: 0.095},
    {hip: [0.03, -0.49, -0.53], foot: [0.08, -0.75, -0.60], ph: Math.PI * 0.5, amp: 0.55, r: 0.095}
  ];
  const v3 = a => `vec3(${a.map(x => x.toFixed(4)).join(',')})`;

  function patchMaterial(mat) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uBlink; uniform float uGlow; uniform float uTime; varying float vEye; varying vec3 vSkin;
          // skin detail, fixed to the body (its rest shape), so it never swims over the surface
          float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
          float vnoise(vec3 x) {
            vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
                       mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
          }
          float veins(vec3 p) {   // thin branching ridges
            float a = 1.0 - abs(vnoise(p * 9.0) * 2.0 - 1.0), b = 1.0 - abs(vnoise(p * 19.0 + 3.1) * 2.0 - 1.0);
            float c = 1.0 - abs(vnoise(p * 41.0 + 7.7) * 2.0 - 1.0);   // and the finest capillaries
            return pow(a, 14.0) * 0.8 + pow(b, 18.0) * 0.5 + pow(c, 24.0) * 0.35;
          }
          // a slow heartbeat, lub-dub, its wave running up the body into the brain
          float pump(vec3 p) {
            float ph = fract(uTime * 0.8 - dot(p, vec3(0.0, 1.0, 0.35)) * 0.55);
            return exp(-pow((ph - 0.06) / 0.035, 2.0)) + 0.55 * exp(-pow((ph - 0.25) / 0.05, 2.0));
          }
          float skinHeight(vec3 p, float fade) {
            float wrinkle = vnoise(p * vec3(34.0, 90.0, 34.0)) * 0.6 + vnoise(p * 60.0) * 0.4;   // fine creases, running across
            float pores = vnoise(p * 210.0);
            return wrinkle * 0.55 + (1.0 - smoothstep(0.22, 0.5, pores)) * -0.36 * fade + veins(p) * 0.35;
          }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float skinVessel, skinPump;
          {   // vessels seen under the skin: the painted red ones (the most strongly red parts) turn blue-green
            vec3 sc = sqrt(diffuseColor.rgb);
            float redness = (sc.r - max(sc.g, sc.b)) / max(sc.r, 1e-3);
            // they pump: strongest over the brain, each beat swelling them wider, darker and fuller
            skinPump = pump(vSkin) * mix(0.3, 1.0, smoothstep(-0.05, 0.3, vSkin.y));
            float vessel = smoothstep(0.36 - 0.12 * skinPump, 0.62 - 0.12 * skinPump, redness);
            skinVessel = vessel;
            float vl = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
            vec3 blood = vl * vec3(0.5, 0.85, 1.15) * (1.0 - 0.6 * skinPump);
            diffuseColor.rgb = mix(diffuseColor.rgb, blood, vessel * (0.8 + 0.2 * skinPump));   // seen through skin: muted, blue-green
          }
          float skinVein = veins(vSkin) * (1.0 + 1.2 * skinPump);
          float skinMottle = vnoise(vSkin * 7.0) * 0.6 + vnoise(vSkin * 23.0) * 0.4;
          diffuseColor.rgb *= mix(0.86, 1.12, skinMottle);                                  // blotchy, uneven flesh
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.7, 0.8), skinVein * 0.45);   // faint blue-green veins under the skin`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float freq = 210.0, fw = length(fwidth(vSkin)) * freq;
            float fade = 1.0 - smoothstep(0.35, 1.2, fw);           // pores only where they are big enough to see
            float hgt = (skinHeight(vSkin, fade) + skinVessel * (0.35 + 1.5 * skinPump)) * 0.0045;   // vessels stand up from the skin, swelling with each beat
            vec3 pos = -vViewPosition, dpdx = dFdx(pos), dpdy = dFdy(pos);
            float hx = dFdx(hgt), hy = dFdy(hgt);
            vec3 r1 = cross(dpdy, normal), r2 = cross(normal, dpdx);
            float det = dot(dpdx, r1);
            vec3 grad = sign(det) * (hx * r1 + hy * r2);
            normal = normalize(abs(det) * normal - grad);
          }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float lum = dot(diffuseColor.rgb, vec3(0.333));
          float notRed = 1.0 - smoothstep(0.02, 0.12, diffuseColor.r - diffuseColor.b);
          float eyeGlow = vEye * (1.0 - smoothstep(0.10, 0.32, lum)) * notRed * (1.0 - uBlink);
          totalEmissiveRadiance += vec3(0.08, 0.45, 1.0) * eyeGlow * uGlow;
          // light passing through flesh: a warm red glow where the surface turns away from the eye,
          // and deeper red in the folds
          float facing = saturate(dot(normal, normalize(vViewPosition)));
          float rimSSS = pow(1.0 - facing, 2.5);
          totalEmissiveRadiance += diffuseColor.rgb * vec3(0.9, 0.3, 0.22) * (rimSSS * 0.48 + 0.04) * (1.0 - vEye);`);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform float uStrokeT; uniform float uStroke;
          uniform float uHeadYaw; uniform float uHeadPitch; uniform float uBlink; uniform float uSniff;
          varying float vEye; varying vec3 vSkin;
          const vec3 F = ${v3(F.toArray())};
          const vec3 SIDE = ${v3(SIDE.toArray())};
          const vec3 PIVOT = vec3(0.10, -0.25, -0.05);
          const vec3 EYE_R = vec3(0.473, -0.043, 0.578);
          const vec3 EYE_L = vec3(-0.374, -0.040, 0.789);
          const vec3 NOSE = vec3(0.040, -0.170, 0.940);
          const vec3 HSIDE = vec3(0.970, 0.0, -0.242);
          vec3 rotAxis(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
          void limb(inout vec3 p, inout vec3 n, vec3 hip, vec3 foot, float ph, float amp, float rad){
            vec3 seg = foot - hip; float L = length(seg); vec3 dir = seg / L;
            float t = dot(p - hip, dir) / L;
            float d = length(p - (hip + dir * clamp(t, 0.0, 1.0) * L));
            float r = rad * mix(1.0, 2.0, smoothstep(0.55, 0.95, t));
            float mask = (1.0 - smoothstep(r, r * 1.5, d)) * smoothstep(-0.05, 0.25, t);
            if (mask <= 0.0) return;
            float ph2 = uStrokeT + ph;
            float flex = uStroke * 0.45 * max(0.0, cos(ph2)) * mask * smoothstep(0.60, 0.75, t);
            vec3 wrist = hip + seg * 0.70;
            p = wrist + rotAxis(p - wrist, SIDE, flex); n = rotAxis(n, SIDE, flex);
            float ang = -uStroke * amp * sin(ph2) * mask;
            p = hip + rotAxis(p - hip, SIDE, ang); n = rotAxis(n, SIDE, ang);
          }
          float headW(vec3 p){ return smoothstep(-0.02, 0.22, 0.466 * (p.z - 0.35) + 0.885 * (p.y + 0.45)); }
          void blinkEye(inout vec3 p, vec3 p0, vec3 c){
            vec3 d = p0 - c;
            float m = 1.0 - smoothstep(0.6, 1.0, length(d / vec3(0.11, 0.085, 0.11)));
            p.y = c.y + (p.y - c.y) * (1.0 - 0.92 * uBlink * m);
            p += normalize(d + 1e-4) * 0.006 * uBlink * m;
          }
          void sniff(inout vec3 p, vec3 p0){
            float m = (1.0 - smoothstep(0.08, 0.22, length(p0 - NOSE))) * smoothstep(0.60, 0.80, p0.z);
            p.y += 0.018 * uSniff * m;
            p.z += 0.010 * uSniff * m;
            for (int i = 0; i < 2; i++) {
              vec3 nc = NOSE + HSIDE * (i == 0 ? 0.055 : -0.055) + vec3(0.0, -0.02, -0.01);
              vec3 d = p0 - nc; float fm = 1.0 - smoothstep(0.02, 0.06, length(d));
              p += vec3(d.x, d.y, 0.0) * 0.45 * uSniff * fm;
            }
          }
          void swim(inout vec3 p, inout vec3 n){
            vec3 p0 = p;
            vEye = max(1.0 - smoothstep(0.5, 1.0, length((p0 - EYE_R) / vec3(0.09, 0.05, 0.09))),
                       1.0 - smoothstep(0.5, 1.0, length((p0 - EYE_L) / vec3(0.09, 0.05, 0.09))));
            ${LIMBS.map(l => `limb(p, n, ${v3(l.hip)}, ${v3(l.foot)}, ${l.ph.toFixed(4)}, ${l.amp.toFixed(3)}, ${l.r.toFixed(3)});`).join('\n            ')}
            blinkEye(p, p0, EYE_R); blinkEye(p, p0, EYE_L);
            sniff(p, p0);
            float w = headW(p0);
            float yaw = mix(${(NECK_TWIST / 2).toFixed(4)}, ${(-NECK_TWIST / 2).toFixed(4)} + uHeadYaw, w);
            vec3 up = vec3(0.0, 1.0, 0.0);
            p = PIVOT + rotAxis(p - PIVOT, up, yaw); n = rotAxis(n, up, yaw);
            vec3 side = rotAxis(vec3(1.0, 0.0, 0.0), up, yaw);
            p = PIVOT + rotAxis(p - PIVOT, side, uHeadPitch * w); n = rotAxis(n, side, uHeadPitch * w);
            float s = dot(p0.xz, F.xz);
            float rear = smoothstep(-0.1, -0.95, s) * (1.0 - w);
            p += SIDE * sin(uStrokeT * 0.5 - s * 3.0) * 0.045 * rear * rear;
            p.y += sin(uStrokeT * 0.5 - s * 3.0 + 1.3) * 0.02 * rear;
            float head = smoothstep(-0.05, 0.35, p0.y) * w;
            p += (p0 - vec3(0.0, 0.25, 0.25)) * head * 0.02 * sin(uTime * 1.1);
          }`)
        .replace('#include <beginnormal_vertex>', `vec3 swP = position; vec3 objectNormal = normal; vSkin = position; swim(swP, objectNormal);
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`)
        .replace('#include <begin_vertex>', 'vec3 transformed = swP;');
    };
    mat.needsUpdate = true;
  }

  // Each eye carries a small blue light that follows the head.
  const PIVOT = new THREE.Vector3(0.10, -0.25, -0.05);
  const EYES = [new THREE.Vector3(0.473, -0.043, 0.578), new THREE.Vector3(-0.374, -0.040, 0.789)];
  const eyeLights = [];
  const up = new THREE.Vector3(0, 1, 0), eyeSide = new THREE.Vector3(), e = new THREE.Vector3(), out = new THREE.Vector3();
  function placeEyeLights() {
    const yaw = -NECK_TWIST / 2 + uniforms.uHeadYaw.value;
    eyeSide.set(1, 0, 0).applyAxisAngle(up, yaw);
    eyeLights.forEach((l, i) => {
      e.copy(EYES[i]).sub(PIVOT).applyAxisAngle(up, yaw).applyAxisAngle(eyeSide, uniforms.uHeadPitch.value).add(PIVOT);
      e.addScaledVector(out.copy(e).sub(PIVOT).setY(0).normalize(), 0.06);
      l.position.copy(e);
      l.intensity = 0.25 * (1 - uniforms.uBlink.value);
    });
  }

  const rig = new THREE.Group();   // position and heading in the water
  const body = new THREE.Group();  // bob and roll on top
  rig.add(body);
  scene.add(rig);

  const ready = new Promise((resolve, reject) => {
    new GLTFLoader().load(new URL('./creature.glb', import.meta.url).href, gltf => {
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        o.frustumCulled = false;
        // living skin, soft and matt
        const m = o.material.isMeshPhysicalMaterial ? o.material : Object.assign(new THREE.MeshPhysicalMaterial(), {
          map: o.material.map, normalMap: o.material.normalMap, normalScale: o.material.normalScale, color: o.material.color,
          aoMap: o.material.aoMap, side: o.material.side});
        o.material = m;
        m.roughnessMap = null; m.metalnessMap = null;
        m.roughness = 0.95; m.metalness = 0;   // a matt, velvety finish
        m.specularIntensity = 0.15;
        m.clearcoat = 0;
        m.sheen = 0.25; m.sheenRoughness = 1.0; m.sheenColor = new THREE.Color(0xffc8c0);
        patchMaterial(m);
      });
      for (let i = 0; i < 2; i++) {
        const l = new THREE.PointLight(0x2f8cff, 0, 0.9, 2);
        gltf.scene.add(l); eyeLights.push(l);
      }
      gltf.scene.rotation.y = MODEL_YAW;
      gltf.scene.scale.set(2.25, 3.375, 2.25);   // 2.25x the model's size, still 1.5x taller than wide
      body.add(gltf.scene);
      // how far it reaches from its centre, for telling when it is out of sight
      body.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(gltf.scene).getSize(new THREE.Vector3());
      radius = Math.max(size.x, size.y, size.z) / 2;
      // compile the shaders now rather than on the first frame it is seen
      renderer.compile(scene, camera);
      resolve();
    }, event => {
      // the server may send it compressed: then the total is the smaller, packed size
      // while the count is of unpacked bytes, so measure against whichever is larger
      const total = Math.max(event.total || 0, MODEL_BYTES);
      onProgress(Math.min(1, event.loaded / total));
    }, reject);
  });

  // ---------- behaviour ----------
  // hiding: wanders slowly through the far murk, out of sight
  // coming: swims up to CLOSE, in front of the camera, without stopping
  // leaving: swims off sideways across the view (any direction in the screen's
  //          plane), never by turning round and swimming straight back
  //
  // It always swims the way its head points, and its head can only turn
  // slowly, so every change of direction is a slow, wide curve.
  const TURN = 0.18;        // fastest turn, radians per second
  let state = 'hiding';
  let arrive = null, gone = null;
  let nearest = Infinity, summonedAt = 0;
  const pos = rig.position;
  const goal = new THREE.Vector3();
  const look = new THREE.Quaternion(), m4 = new THREE.Matrix4(), tmp = new THREE.Vector3(), fwd = new THREE.Vector3();
  let speed = 0;
  let radius = 1.5;   // its reach from its centre, measured once it has loaded
  function wanderPoint() {
    return goal.set((Math.random() - .5) * 10, (Math.random() - .5) * 2.4, -10 - Math.random() * 5);
  }
  pos.set(4, -0.5, -11);
  wanderPoint();

  let attitude = 0, leftAt = 0, roll = 0, rollVel = 0, rollDir = 0, rollAim = 0;
  const toCamera = new THREE.Vector3();
  function summon() {
    // Out in the murk it cannot be seen, so a far-off creature starts its
    // approach from just past the edge of sight, already heading this way.
    const far = pos.distanceTo(camera.position);
    if (far > 9) {
      pos.multiplyScalar(8.5 / far);
      m4.lookAt(CLOSE, pos, up);
      rig.quaternion.setFromRotationMatrix(m4);
      speed = 0.3;
    }
    state = 'coming';
    goal.copy(CLOSE);
    nearest = Infinity;
    summonedAt = t;
    return new Promise(resolve => { arrive = resolve; });
  }
  function release() {
    state = 'leaving';
    // As it goes it rolls lazily onto one side, its belly or its back,
    // each as likely as the others. Which way it rolls is then kept.
    attitude = [0, Math.PI / 2, -Math.PI / 2, Math.PI][Math.floor(Math.random() * 4)] + (Math.random() - .5) * 0.5;
    leftAt = t;
    rollAim = roll;
    rollDir = 0;
    // a random direction across the screen, and a little deeper
    const a = Math.random() * Math.PI * 2;
    goal.set(CLOSE.x + Math.cos(a) * 15, CLOSE.y + Math.sin(a) * 10.5, CLOSE.z - 1.5 - Math.random() * 1.5);   // far enough for its size to clear the view
    return new Promise(resolve => { gone = resolve; });
  }
  // Whether any of it (a sphere round it, `grow` times its reach, for the
  // swimming limbs) is inside the view, whatever its size.
  const sphere = new THREE.Sphere(), frustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  function inView(grow) {
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(viewProjection);
    return frustum.intersectsSphere(sphere.set(pos, radius * grow));
  }
  function offScreen() {
    return !inView(1.2) || pos.distanceTo(camera.position) - radius > 9;
  }
  // Out of sight: deep in the murk (the fog hides it entirely past ~6),
  // wholly outside the view, or behind the camera. Only then may it hurry.
  function unseen() {
    return pos.distanceTo(camera.position) - radius > 6 || !inView(1.1);
  }

  let t = 0, last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    const hidden = unseen();
    const boost = hidden ? 4 : 1;
    uniforms.uTime.value = t;

    tmp.copy(goal).sub(pos);
    const dist = tmp.length();

    // turn the head toward where it wants to go: slowly, easing in and out
    if (state === 'facing') m4.lookAt(camera.position, pos, up);
    else m4.lookAt(goal, pos, up);
    look.setFromRotationMatrix(m4);
    const angle = rig.quaternion.angleTo(look);
    rig.quaternion.rotateTowards(look, Math.min(TURN * boost, angle * (hidden ? 1 : 0.35)) * dt);

    // swim forward along the head; slower while still turning, slowing to arrive
    const cruise = state === 'hiding' ? 0.15 : state === 'coming' ? 0.77 : state === 'leaving' ? 0.6 : 0;
    fwd.set(0, 0, 1).applyQuaternion(rig.quaternion);
    const aligned = THREE.MathUtils.clamp((fwd.dot(tmp.normalize()) + 0.3) / 1.3, 0, 1);
    // unseen and not coming towards you, it may hurry back to its place
    const hurry = hidden && state !== 'coming' ? 2.5 : 1;
    const want = cruise * aligned * hurry;
    speed = THREE.MathUtils.lerp(speed, want, Math.min(1, dt * 0.6 * hurry));
    pos.addScaledVector(fwd, speed * dt);

    if (state === 'hiding' && dist < 1.2) wanderPoint();
    // it does not stop in front of you: reaching the front, it moves on
    // Turning slowly, it can miss the exact spot and circle it, so it also
    // counts as arrived once it has come near and starts drifting away again,
    // or after 12 seconds whatever happens. It always swims for at least
    // 3 seconds first, so a creature already passing still turns your way.
    if (state === 'coming') {
      nearest = Math.min(nearest, dist);
      const since = t - summonedAt;
      if (since > 12 || (since > 3 && (dist < 1.2 || (nearest < 3 && dist > nearest + 0.3)))) { arrive?.(); arrive = null; }
    }
    if (state === 'leaving' && offScreen()) {
      state = 'hiding';
      pos.set((Math.random() - .5) * 8, -0.5, -12);
      wanderPoint();
      gone?.(); gone = null;
    }

    // paddle faster when swimming hard, gently when hovering
    const rate = 1.3 + speed * 2.2;
    uniforms.uStrokeT.value += dt * rate;
    uniforms.uStroke.value = THREE.MathUtils.lerp(uniforms.uStroke.value, state === 'facing' ? 0.45 : 1, dt * 2);

    body.position.y = Math.sin(t * 1.6) * 0.05;
    body.rotation.x = Math.sin(t * 1.6 + 0.8) * 0.05;
    // Rolling as it leaves: towards the attitude picked on release (belly,
    // back or a side to the camera), measured against where the camera is.
    // The roll is a gentle spring with limited acceleration, and once it has
    // started rolling one way it never turns round and rolls the other way
    // while you can see it. Out of sight it settles back upright, quickly.
    let rollTo = 0;
    const watched = state === 'leaving' && !hidden;
    if (watched) {
      toCamera.copy(camera.position);
      rig.worldToLocal(toCamera);
      const a = Math.atan2(toCamera.x, -toCamera.y) + attitude;
      rollAim += Math.atan2(Math.sin(a - rollAim), Math.cos(a - rollAim));   // keep it continuous
      const ease = THREE.MathUtils.smoothstep(t - leftAt, 0.2, 1.8);
      rollTo = THREE.MathUtils.clamp(rollAim, -2.6, 2.6) * ease;
    }
    // slow and heavy: at most ~30 degrees a second while seen (8x when not)
    const w = 0.55, rollBoost = hidden ? 8 : 1;
    const acc = THREE.MathUtils.clamp(w * w * (rollTo - roll) - 2 * w * rollVel, -0.25 * rollBoost, 0.25 * rollBoost);
    rollVel = THREE.MathUtils.clamp(rollVel + acc * dt, -0.5 * rollBoost, 0.5 * rollBoost);
    if (watched) {
      if (!rollDir && Math.abs(rollTo - roll) > 0.02) rollDir = Math.sign(rollTo - roll);
      if (rollDir * rollVel < 0) rollVel = 0;
    }
    roll += rollVel * dt;
    body.rotation.z = roll + Math.sin(t * 1.05) * 0.04;

    // head: looks around while it swims, studies you while it is close
    const studying = state === 'facing';
    const wanderYaw = 0.30 * Math.sin(t * 0.31) + 0.08 * Math.sin(t * 0.83 + 1.0);
    const yawGoal = studying ? 0.10 * Math.sin(t * 0.6) : wanderYaw;
    uniforms.uHeadYaw.value = THREE.MathUtils.lerp(uniforms.uHeadYaw.value, yawGoal, dt * 1.5);
    uniforms.uHeadPitch.value = 0.07 * Math.sin(t * 0.47 + 0.5);
    {
      const c = t % 5.5;
      uniforms.uBlink.value = c < 0.4 ? THREE.MathUtils.smoothstep(c, 0, 0.4) : c < 0.55 ? 1 : c < 1.15 ? 1 - THREE.MathUtils.smoothstep(c, 0.55, 1.15) : 0;
    }
    {
      const c = (t + 2.0) % (studying ? 2.6 : 4.2);
      const env = c < 1.6 ? Math.sin(Math.PI * c / 1.6) : 0;
      uniforms.uSniff.value = env * (0.5 + 0.5 * Math.sin(t * 19.0));
    }
    placeEyeLights();


    // the camera drifts a little, like something held in water
    if (!reduced) {
      camera.position.x = Math.sin(t * 0.21) * 0.06;
      camera.position.y = Math.sin(t * 0.17 + 1) * 0.05;
      camera.rotation.z = Math.sin(t * 0.13) * 0.01;
    }

    sparkle(t);
    specks.position.y = Math.sin(t * 0.2) * 0.1;
    specks.rotation.y = Math.sin(t * 0.03) * 0.05;
    for (const s of clouds) {
      const u = s.userData;
      const a = u.a + t * u.w;
      s.position.set(CLOSE.x + Math.cos(a) * u.r, CLOSE.y + u.y + Math.sin(t * 0.15 + u.ph) * 0.3, CLOSE.z + Math.sin(a) * u.r);
    }

    composer.render();
    requestAnimationFrame(frame);
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  requestAnimationFrame(frame);

  return {ready, summon, release, get state() { return state; }, get distance() { return pos.distanceTo(camera.position); }, get radius() { return radius; },
    // for tests: its roll, and how squarely its belly faces the camera (1 = straight at it)
    get roll() { return roll; },
    get rollVel() { return rollVel; },
    get hidden() { return unseen(); },
    get bellyFacing() {
      const down = new THREE.Vector3(0, -1, 0).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()));
      return down.dot(toCamera.copy(camera.position).sub(pos).normalize());
    }};
}
