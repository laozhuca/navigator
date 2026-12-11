// A plain, well-lit stage for the creature alone: no water, fog or glow, so its skin and the
// swelling of its vessels can be seen as they are. URL options: ?t=0.3 (hold the heartbeat at that
// moment), &gain=3 (exaggerate the swelling), &view=side, &zoom=1.5, &ui=0.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {makeUniforms, prepareCreature, MODEL_YAW} from './creature.js?v=2';

const q = new URLSearchParams(location.search);
const canvas = document.querySelector('#view');
const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6e6e6e);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);

// studio light: soft sky, a warm key from above left, a cool fill, a rim from behind
const hemi = new THREE.HemisphereLight(0xdcd6cc, 0x3a3530, 0.9);
const key = new THREE.DirectionalLight(0xfff1df, 2.2); key.position.set(-3, 5, 4);
const fill = new THREE.DirectionalLight(0xc8d8ff, 0.6); fill.position.set(4, 1, 3);
const rim = new THREE.DirectionalLight(0xffffff, 1.0); rim.position.set(0, 3, -5);
scene.add(hemi, key, fill, rim);
const lights = [[hemi, 0.9], [key, 2.2], [fill, 0.6], [rim, 1.0]];

const uniforms = makeUniforms();
uniforms.uStroke.value = 0;   // holding still: no paddling
const holder = new THREE.Group();
scene.add(holder);

const ui = {t: document.querySelector('#t'), gain: document.querySelector('#gain'), light: document.querySelector('#light'), play: document.querySelector('#play'), status: document.querySelector('#status')};
if (q.get('ui') === '0') document.querySelector('#ui').hidden = true;
let playing = !q.has('t'), t = +(q.get('t') || 0);
ui.t.value = t % 1.25;
ui.gain.value = q.get('gain') || 1;
const show = () => { for (const k of ['t', 'gain', 'light']) ui[k].nextElementSibling.textContent = (+ui[k].value).toFixed(2); };
ui.t.oninput = () => { playing = false; ui.play.textContent = 'play'; t = +ui.t.value; show(); };
ui.gain.oninput = ui.light.oninput = show;
ui.play.onclick = () => { playing = !playing; ui.play.textContent = playing ? 'pause' : 'play'; };
ui.play.textContent = playing ? 'pause' : 'play';
show();

// orbit by hand
const views = {front: [0, 0.1], side: [Math.PI / 2, 0.1], back: [Math.PI, 0.1], top: [0, 1.2]};
let [yaw, pitch] = views[q.get('view')] || views.front, dist = 6.5 / (+q.get('zoom') || 1);
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { [yaw, pitch] = views[b.dataset.view]; });
let drag = null;
canvas.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY}; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  yaw -= (e.clientX - drag.x) * 0.008; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.008));
  drag = {x: e.clientX, y: e.clientY};
});
canvas.addEventListener('pointerup', () => { drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); dist = Math.max(1.2, Math.min(15, dist * Math.exp(e.deltaY * 0.001))); }, {passive: false});

new GLTFLoader().load('./creature.glb', gltf => {
  const t0 = performance.now();
  prepareCreature(gltf.scene, uniforms);
  let tris = 0;
  gltf.scene.traverse(o => { if (o.isMesh) tris += o.geometry.index.count / 3; });
  gltf.scene.rotation.y = MODEL_YAW;
  gltf.scene.scale.set(2.25, 3.375, 2.25);
  holder.add(gltf.scene);
  ui.status.textContent = `${Math.round(tris / 1000)}k triangles, prepared in ${Math.round(performance.now() - t0)} ms`;
  window.__pg.ready = true;
}, null, e => { ui.status.textContent = 'could not load the model: ' + e.message; });

let lookY = 0.3;
window.__pg = {uniforms, ready: false, set(o) {
  if ('t' in o) { playing = false; t = o.t; } if ('gain' in o) ui.gain.value = o.gain; if ('view' in o) [yaw, pitch] = views[o.view]; if ('zoom' in o) dist = 6.5 / o.zoom;
  // for testing the swim: paddle strength and stroke phase, and where the camera looks
  if ('stroke' in o) uniforms.uStroke.value = o.stroke; if ('strokeT' in o) uniforms.uStrokeT.value = o.strokeT;
  if ('yaw' in o) yaw = o.yaw; if ('pitch' in o) pitch = o.pitch; if ('look' in o) lookY = o.look;
}};

let last = performance.now();
renderer.setAnimationLoop(now => {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (playing) { t += (now - last) / 1000; ui.t.value = t % 1.25; show(); }
  last = now;
  uniforms.uTime.value = t;
  uniforms.uSwellGain.value = +ui.gain.value;
  for (const [l, k] of lights) l.intensity = k * +ui.light.value;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(dist);
  camera.position.y += lookY;
  camera.lookAt(0, lookY, 0);
  renderer.render(scene, camera);
});
