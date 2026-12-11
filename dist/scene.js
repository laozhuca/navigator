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
import {makeUniforms, prepareCreature, NECK_TWIST, MODEL_YAW} from './creature.js?v=4';

// Water, light and creature exactly as in the swim test.
const MURK = 0.46;      // fog density: thicker than the swim test, as asked
// Where it stops: 4.2 away, the closest it ever comes to the camera in the swim
// test, so the water looks as murky as it does there.
const CLOSE = new THREE.Vector3(0, -0.25, -4.2);

// Small screens (iPhone, iPad, or a screen under 1400 points across) get a lighter creature:
// its pictures at half the size (creature-small.glb, about a third of the download) and its
// brain left at the model's own triangles instead of four times as many.
const SMALL = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  || Math.max(screen.width, screen.height) < 1400;
const MODEL = SMALL ? './creature-small.glb' : './creature.glb';
const MODEL_BYTES = SMALL ? 3981952 : 13075324;   // the file, unpacked

export function createScene(canvas, onProgress = () => {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
  // The murk is soft and blurry anyway, so on iPhone and iPad it is drawn at lower
  // resolution, leaving the veiled figures time to play smoothly: on iPhone at normal
  // resolution (half the screen's own), on iPad at a quarter of the screen's own.
  const ipad = /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const apple = ipad || /iPhone|iPod/.test(navigator.userAgent);
  renderer.setPixelRatio(ipad ? devicePixelRatio / 4 : apple ? 1 : Math.min(devicePixelRatio, 2));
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
  // (far fewer on iPhone and iPad, as are the silt clouds below, to spare their battery and keep them smooth)
  const N = apple ? 100 : 5000, pp = new Float32Array(N * 3);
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
  const specks = new THREE.Points(pg, new THREE.PointsMaterial({vertexColors: true, fog: false, size: 0.02, map: soft, alphaTest: 0.01, transparent: true, opacity: 0.9, depthWrite: false,
    // they add light: a speck faded to nothing vanishes instead of showing as a dark blot
    blending: THREE.AdditiveBlending}));
  scene.add(specks);
  const clouds = [];
  // As in the swim test: the clouds drift slowly round the place where the creature is seen.
  // Each cloud is drawn over every pixel it covers, so many large ones cost far more
  // than anything else in the water: only a few, a little smaller and a little denser.
  for (let i = 0, n = apple ? 3 : 6; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: soft, color: i % 3 ? 0x5a4127 : 0x6e5434, transparent: true, opacity: 0.28 + Math.random() * 0.3, depthWrite: false}));
    s.scale.setScalar(1.5 + Math.random() * 2.5);
    s.userData = {a: Math.random() * Math.PI * 2, r: 0.5 + Math.random() * 4.5, y: (Math.random() - 0.5) * 3, w: 0.01 + Math.random() * 0.03, ph: Math.random() * 6};
    scene.add(s); clouds.push(s);
  }

  // ---------- frozen water ----------
  // While the creature hides, nothing in the murk changes but the specks: the murk is drawn once
  // (fog, glow and all) and kept as a picture, and only the specks are drawn over it each frame,
  // still glinting (the glow round a glint is too small to miss). The whole water is drawn again
  // as soon as the creature is summoned.
  const speckScene = new THREE.Scene();
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const stillScene = new THREE.Scene();
  const stillQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: {picture: {value: null}}, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    // the picture is already the finished image: copied as it is
    fragmentShader: 'uniform sampler2D picture; varying vec2 vUv; void main() { gl_FragColor = texture2D(picture, vUv); }'}));
  stillScene.add(stillQuad);
  let picture = null, frozen = false;
  const bufferSize = new THREE.Vector2();
  function freeze() {
    // the murk without its specks, drawn the usual way and copied off the screen
    specks.visible = false;
    composer.render();
    specks.visible = true;
    renderer.getDrawingBufferSize(bufferSize);
    if (!picture || picture.image.width !== bufferSize.x || picture.image.height !== bufferSize.y) {
      picture?.dispose();
      picture = new THREE.FramebufferTexture(bufferSize.x, bufferSize.y);
      stillQuad.material.uniforms.picture.value = picture;
    }
    renderer.copyFramebufferToTexture(picture);
    speckScene.add(specks);   // (taken out of the water while it is frozen)
    frozen = true;
  }
  function thaw() {
    scene.add(specks);
    frozen = false;
  }
  function drawFrozen() {
    renderer.render(stillScene, flat);
    renderer.autoClear = false;
    renderer.render(speckScene, camera);
    renderer.autoClear = true;
  }

  // ---------- creature ----------
  const uniforms = makeUniforms();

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
    new GLTFLoader().load(new URL(MODEL, import.meta.url).href, gltf => {
      prepareCreature(gltf.scene, uniforms, {fine: !SMALL, lite: apple});   // iPhone and iPad: the simpler skin
      gltf.scene.traverse(o => { if (o.isMesh) meshes.push(o); });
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
  // its meshes: not drawn at all while it is out of sight (its eye lights stay,
  // so the lighting, and with it the shaders, never change when it comes back)
  const meshes = [];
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

  let t = 0, last = performance.now(), cloudT = 0;
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    t += dt;
    if (!frozen) cloudT += dt;   // the silt stands still while the water is frozen, and carries on from there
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
      const a = u.a + cloudT * u.w;
      s.position.set(CLOSE.x + Math.cos(a) * u.r, CLOSE.y + u.y + Math.sin(cloudT * 0.15 + u.ph) * 0.3, CLOSE.z + Math.sin(a) * u.r);
    }

    const seen = !unseen();
    for (const m of meshes) m.visible = seen;
    // hiding and out of sight (and loaded): the water may be frozen; anything else draws it all
    const still = state === 'hiding' && !seen && meshes.length > 0;
    if (still && !frozen) freeze();
    else if (!still && frozen) thaw();
    if (frozen) drawFrozen(); else composer.render();
    requestAnimationFrame(frame);
  }

  function resize() {
    if (frozen) thaw();   // a new size: the frozen picture is taken again
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    // small screens: the glow worked out at half the water's own resolution
    if (SMALL) bloom.setSize(w * renderer.getPixelRatio() / 2, h * renderer.getPixelRatio() / 2);
    else bloom.setSize(w, h);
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
