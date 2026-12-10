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

const MURK = 0.38;      // fog density while the creature hides
const REVEAL = 0.22;    // ... and while it is close to the glass
const CLOSE = new THREE.Vector3(0, -0.25, -2.7);   // where it stops in front of the camera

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

  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 60);
  camera.position.set(0, 0, 0);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.35, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  scene.add(new THREE.HemisphereLight(0x9a7f58, 0x1c1309, 0.8));
  const sun = new THREE.DirectionalLight(0xd8b07a, 1.0);
  sun.position.set(1, 6, 2);
  scene.add(sun);
  // a dim lamp by the camera, so the creature is lit when it comes close
  const lamp = new THREE.PointLight(0xe0b78a, 0, 6, 1.6);
  lamp.position.set(0.6, 0.8, 0.5);
  scene.add(lamp);

  // ---------- silt ----------
  const soft = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const N = 4000, pp = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { pp[i * 3] = (Math.random() - .5) * 12; pp[i * 3 + 1] = (Math.random() - .5) * 7; pp[i * 3 + 2] = -Math.random() * 12 + 1; }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3));
  const specks = new THREE.Points(pg, new THREE.PointsMaterial({color: 0x9c7c50, size: 0.018, map: soft, alphaTest: 0.01, transparent: true, opacity: 0.8, depthWrite: false}));
  scene.add(specks);
  const clouds = [];
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: soft, color: i % 3 ? 0x5a4127 : 0x6e5434, transparent: true, opacity: 0.14 + Math.random() * 0.16, depthWrite: false}));
    s.scale.setScalar(1.5 + Math.random() * 3);
    s.userData = {x: (Math.random() - .5) * 10, y: (Math.random() - .5) * 4, z: -1.5 - Math.random() * 9, ph: Math.random() * 6, w: 0.05 + Math.random() * 0.1};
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
        .replace('#include <common>', '#include <common>\nuniform float uBlink; uniform float uGlow; varying float vEye;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float lum = dot(diffuseColor.rgb, vec3(0.333));
          float notRed = 1.0 - smoothstep(0.02, 0.12, diffuseColor.r - diffuseColor.b);
          float eyeGlow = vEye * (1.0 - smoothstep(0.10, 0.32, lum)) * notRed * (1.0 - uBlink);
          totalEmissiveRadiance += vec3(0.08, 0.45, 1.0) * eyeGlow * uGlow;`);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uTime; uniform float uStrokeT; uniform float uStroke;
          uniform float uHeadYaw; uniform float uHeadPitch; uniform float uBlink; uniform float uSniff;
          varying float vEye;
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
        .replace('#include <beginnormal_vertex>', `vec3 swP = position; vec3 objectNormal = normal; swim(swP, objectNormal);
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
        const m = o.material;
        m.roughnessMap = null; m.metalnessMap = null;
        m.roughness = 0.95; m.metalness = 0;
        if ('specularIntensity' in m) m.specularIntensity = 0.15;
        patchMaterial(m);
      });
      for (let i = 0; i < 2; i++) {
        const l = new THREE.PointLight(0x2f8cff, 0, 0.6, 2);
        gltf.scene.add(l); eyeLights.push(l);
      }
      gltf.scene.rotation.y = MODEL_YAW;
      gltf.scene.scale.set(1, 1.5, 1);
      body.add(gltf.scene);
      // compile the shaders now rather than on the first frame it is seen
      renderer.compile(scene, camera);
      resolve();
    }, event => { if (event.total) onProgress(event.loaded / event.total); }, reject);
  });

  // ---------- behaviour ----------
  // hiding: wanders slowly through the far murk, out of sight
  // coming: swims to CLOSE; facing: turns to look at the camera, then waits
  // leaving: swims away into the murk, then hides again
  let state = 'hiding';
  let arrive = null, gone = null;
  const pos = rig.position;
  const vel = new THREE.Vector3();
  const goal = new THREE.Vector3();
  const look = new THREE.Quaternion(), m4 = new THREE.Matrix4(), tmp = new THREE.Vector3();
  function wanderPoint() {
    // somewhere far ahead in the murk, never between the camera and the creature's path
    return goal.set((Math.random() - .5) * 10, (Math.random() - .5) * 2.4, -9 - Math.random() * 5);
  }
  pos.set(4, -0.5, -11);
  wanderPoint();

  function summon() {
    // Out in the murk it cannot be seen, so a far-off creature starts its
    // approach from just past the edge of sight: it always takes a few seconds.
    const far = pos.distanceTo(camera.position);
    if (far > 8.5) {
      pos.multiplyScalar(8 / far);
      vel.copy(pos).multiplyScalar(-0.15);
    }
    state = 'coming';
    goal.copy(CLOSE);
    return new Promise(resolve => { arrive = resolve; });
  }
  function release() {
    state = 'leaving';
    // leave toward a side, deeper in
    goal.set((Math.random() < .5 ? -1 : 1) * (3 + Math.random() * 3), -0.6 + Math.random(), -12);
    return new Promise(resolve => { gone = resolve; });
  }

  let t = 0, last = performance.now(), fog = MURK;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    uniforms.uTime.value = t;

    // steering: accelerate toward the goal, slowing down to arrive
    const cruise = state === 'hiding' ? 0.35 : state === 'coming' ? 1.9 : state === 'leaving' ? 1.4 : 0;
    tmp.copy(goal).sub(pos);
    const dist = tmp.length();
    const want = tmp.normalize().multiplyScalar(cruise * Math.min(1, dist / 1.6));
    vel.lerp(want, Math.min(1, dt * 1.2));
    pos.addScaledVector(vel, dt);
    const speed = vel.length();

    if (state === 'hiding' && dist < 1) wanderPoint();
    if (state === 'coming' && dist < 0.3 && speed < 0.35) state = 'facing';
    if (state === 'leaving' && (dist < 1.5 || pos.distanceTo(camera.position) > 8.5)) {
      state = 'hiding'; wanderPoint();
      gone?.(); gone = null;
    }

    // heading: along the swim direction; once close, turn to face the camera
    if (state === 'facing' || (state === 'coming' && dist < 0.9)) {
      m4.lookAt(camera.position, pos, up);  // +Z of the rig toward the camera
    } else if (speed > 0.02) {
      m4.lookAt(tmp.copy(pos).add(vel), pos, up);
    }
    look.setFromRotationMatrix(m4);
    // a creature this heavy turns slowly
    rig.quaternion.slerp(look, Math.min(1, dt * (state === 'facing' ? 1.6 : state === 'leaving' ? 1.5 : 0.9)));
    if (state === 'facing' && arrive && rig.quaternion.angleTo(look) < 0.08) { arrive(); arrive = null; }

    // paddle faster when swimming hard, gently when hovering
    const rate = 1.6 + speed * 2.6;
    uniforms.uStrokeT.value += dt * rate;
    uniforms.uStroke.value = THREE.MathUtils.lerp(uniforms.uStroke.value, state === 'facing' ? 0.45 : 1, dt * 2);

    body.position.y = Math.sin(t * 1.6) * 0.05;
    body.rotation.x = Math.sin(t * 1.6 + 0.8) * 0.05;
    body.rotation.z = Math.sin(t * 1.05) * 0.04;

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

    // the water clears a little while it is near, so you see it for a moment
    const near = THREE.MathUtils.clamp(1 - (pos.distanceTo(camera.position) - 2.7) / 3.5, 0, 1);
    fog = THREE.MathUtils.lerp(fog, MURK - (MURK - REVEAL) * near, dt * 2);
    scene.fog.density = fog;
    lamp.intensity = 1.6 * near;

    // the camera drifts a little, like something held in water
    if (!reduced) {
      camera.position.x = Math.sin(t * 0.21) * 0.06;
      camera.position.y = Math.sin(t * 0.17 + 1) * 0.05;
      camera.rotation.z = Math.sin(t * 0.13) * 0.01;
    }

    specks.position.y = Math.sin(t * 0.2) * 0.1;
    specks.rotation.y = Math.sin(t * 0.03) * 0.05;
    for (const s of clouds) {
      const u = s.userData;
      s.position.set(u.x + Math.sin(t * u.w + u.ph) * 1.2, u.y + Math.sin(t * 0.15 + u.ph) * 0.3, u.z);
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
    // on narrow screens pull back so the creature still fits
    camera.fov = w / h < 0.8 ? 66 : 50;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  requestAnimationFrame(frame);

  return {ready, summon, release, get state() { return state; }};
}
