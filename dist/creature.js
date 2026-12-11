// The creature itself, shared by the water scene (scene.js) and the playground (playground.html):
// its skin shader, its swimming vertex shader, and the finer brain mesh whose vessels swell with
// each heartbeat.
import * as THREE from 'three';

// Meshy built the head facing ~14° one way and the body ~20° the other.
// The shader untwists it: torso turns +17°, head -17°.
export const NECK_TWIST = 0.591, MODEL_YAW = 0.05;

export function makeUniforms() {
  return {uTime: {value: 0}, uStrokeT: {value: 0}, uStroke: {value: 1}, uHeadYaw: {value: 0}, uHeadPitch: {value: 0},
  uBlink: {value: 0}, uSniff: {value: 0}, uGlow: {value: 2.2}, uSwellGain: {value: 1}};;
}

// Meshy built the head facing ~14° one way and the body ~20° the other.
// The shader untwists it: torso turns +17°, head -17°.
const F = new THREE.Vector3(-0.34, 0, 0.94).normalize();
const SIDE = new THREE.Vector3(0, 1, 0).cross(F).normalize();
// Dog-paddle: arms alternate, legs alternate a quarter beat behind.
// Only the lower part of each limb hangs free: above it the upper arm or thigh is sculpted against the body.
// So each limb pivots at its elbow or knee, where it leaves the body; `hip` is that point and `foot` the tip,
// both on the centre line of the free part (measured from slices of the mesh). phase, swing (rad), radius.
const LIMBS = [
  {hip: [0.330, -0.44, 0.085], foot: [0.300, -0.66, 0.130], ph: 0.0, amp: 0.50, r: 0.075},
  {hip: [-0.210, -0.47, -0.290], foot: [-0.220, -0.65, -0.230], ph: Math.PI, amp: 0.50, r: 0.075},
  {hip: [0.420, -0.55, -0.350], foot: [0.470, -0.76, -0.460], ph: Math.PI * 1.5, amp: 0.42, r: 0.085},
  {hip: [0.070, -0.56, -0.565], foot: [0.100, -0.76, -0.590], ph: Math.PI * 0.5, amp: 0.42, r: 0.085}
];
const v3 = a => `vec3(${a.map(x => x.toFixed(4)).join(',')})`;

// lite (iPhone and iPad): the skin's colour, vessels and glow are kept, but the fine per-pixel
// bumps (creases, pores, raised vessels) and the faint veins are left out: they are worked out
// for every pixel the creature covers, the most costly part of drawing it up close.
export function patchMaterial(mat, uniforms, {lite = false} = {}) {
  mat.customProgramCacheKey = () => lite ? 'creature-lite' : 'creature';
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uBlink; uniform float uGlow; uniform float uTime; varying float vEye; varying vec3 vSkin; varying float vSwell;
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
          // they pump: strongest over the brain (the swelling itself is in the shape, in the vertex shader)
          skinPump = pump(vSkin) * mix(0.3, 1.0, smoothstep(-0.05, 0.3, vSkin.y));
          float vessel = smoothstep(0.36, 0.62, redness);
          skinVessel = vessel;
          float vl = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          vec3 blood = vl * vec3(0.5, 0.85, 1.15) * (1.0 - 0.2 * skinPump);
          diffuseColor.rgb = mix(diffuseColor.rgb, blood, vessel * 0.85);   // seen through skin: muted, blue-green
        }
        float skinVein = ${lite ? '0.0' : 'veins(vSkin) * (1.0 + 0.5 * skinPump)'};
        float skinMottle = ${lite ? 'vnoise(vSkin * 9.0)' : 'vnoise(vSkin * 7.0) * 0.6 + vnoise(vSkin * 23.0) * 0.4'};
        diffuseColor.rgb *= mix(0.86, 1.12, skinMottle);                                  // blotchy, uneven flesh
        diffuseColor.rgb *= mix(vec3(1.12, 0.93, 0.6), vec3(1.0), skinVessel * 0.85);    // warm flesh: more red and yellow, less pink (vessels keep their blue-green)
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.58, 0.7, 0.8), skinVein * 0.45);   // faint blue-green veins under the skin`)
      .replace('#include <normal_fragment_maps>', lite ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
        {
          float freq = 210.0, fw = length(fwidth(vSkin)) * freq;
          float fade = 1.0 - smoothstep(0.35, 1.2, fw);           // pores only where they are big enough to see
          // fine skin detail, and the vessels standing up from it, swelling with each beat (drawn per pixel, so they stay sharp)
          float hgt = (skinHeight(vSkin, fade) + skinVessel * (0.35 + 0.6 * skinPump)) * 0.0045;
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
        varying float vEye; varying vec3 vSkin; varying float vSwell;
        attribute float aVessel; attribute vec3 aDir;
        uniform float uSwellGain;
        // the heartbeat (as in the skin): lub-dub, its wave running up into the brain
        float beat(vec3 p) {
          float ph = fract(uTime * 0.8 - dot(p, vec3(0.0, 1.0, 0.35)) * 0.55);
          return exp(-pow((ph - 0.06) / 0.035, 2.0)) + 0.55 * exp(-pow((ph - 0.25) / 0.05, 2.0));
        }
        // with each beat the brain throbs and its vessels swell up out of the surface
        float swell(vec3 p) {
          float brain = smoothstep(0.0, 0.3, p.y);
          float b = beat(p);
          return uSwellGain * brain * (aVessel * (0.004 + 0.024 * b) + 0.011 * b);
        }
        const vec3 F = ${v3(F.toArray())};
        const vec3 SIDE = ${v3(SIDE.toArray())};
        const vec3 PIVOT = vec3(0.10, -0.25, -0.05);
        const vec3 EYE_R = vec3(0.473, -0.043, 0.578);
        const vec3 EYE_L = vec3(-0.374, -0.040, 0.789);
        const vec3 NOSE = vec3(0.040, -0.170, 0.940);
        const vec3 HSIDE = vec3(0.970, 0.0, -0.242);
        vec3 rotAxis(vec3 v, vec3 k, float a){ float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
        // the elbow or knee is where the limb leaves the body: the skin there blends softly from still to moving,
        // the whole width of the free limb moves together, and the wrist or ankle curls a little on the way forward
        void limb(inout vec3 p, inout vec3 n, vec3 hip, vec3 foot, float ph, float amp, float rad){
          vec3 seg = foot - hip; float L = length(seg); vec3 dir = seg / L;
          float t = dot(p - hip, dir) / L;
          float d = length(p - (hip + dir * clamp(t, 0.0, 1.0) * L));
          float r = rad * mix(1.25, 2.2, smoothstep(0.5, 0.95, t));                 // wide enough for the fingers
          float mask = (1.0 - smoothstep(r, r * 1.6, d)) * smoothstep(-0.25, 0.3, t);   // a long, soft joint
          if (mask <= 0.0) return;
          float ph2 = uStrokeT + ph;
          vec3 wrist = hip + seg * 0.72;
          float flex = uStroke * 0.3 * max(0.0, cos(ph2)) * mask * smoothstep(0.6, 0.92, t);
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
      .replace('#include <beginnormal_vertex>', `float sw = swell(position); vSwell = sw * 2.6; vec3 swP = position + aDir * sw; vec3 objectNormal = normal; vSkin = position; swim(swP, objectNormal);
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = swP;');
  };
  mat.needsUpdate = true;
}


// The brain gets finer triangles, so its vessels can swell as real ridges. Each triangle whose
// centre lies above minY is cut into four; a neighbour that ends up with a cut point on one of its
// edges is fanned around its centre, so no cracks open between fine and coarse.
function refine(geo, minY, levels) {
  let pos = Array.from(geo.attributes.position.array), nor = Array.from(geo.attributes.normal.array);
  let uv = Array.from(geo.attributes.uv.array), idx = Array.from(geo.index.array);
  const add = (p, n, t) => {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    pos.push(...p); nor.push(n[0] / l, n[1] / l, n[2] / l); uv.push(...t);
    return pos.length / 3 - 1;
  };
  const avg = (ids) => {
    // in a fixed order (by place), so copies of a point on either side of a texture seam come out identical
    ids = [...ids].sort((i, j) => pos[i * 3] - pos[j * 3] || pos[i * 3 + 1] - pos[j * 3 + 1] || pos[i * 3 + 2] - pos[j * 3 + 2]);
    const p = [0, 0, 0], n = [0, 0, 0], t = [0, 0];
    for (const i of ids) {
      for (let k = 0; k < 3; k++) { p[k] += pos[i * 3 + k] / ids.length; n[k] += nor[i * 3 + k]; }
      for (let k = 0; k < 2; k++) t[k] += uv[i * 2 + k] / ids.length;
    }
    return add(p, n, t);
  };
  for (let level = 0; level < levels; level++) {
    const mids = new Map(), out = [], rest = [];
    const key = (a, b) => a < b ? a * 4194304 + b : b * 4194304 + a;
    const mid = (a, b) => { const k = key(a, b); let m = mids.get(k); if (m === undefined) { m = avg([a, b]); mids.set(k, m); } return m; };
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      if ((pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3 < minY) { rest.push(a, b, c); continue; }
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
    }
    for (let i = 0; i < rest.length; i += 3) {
      const a = rest[i], b = rest[i + 1], c = rest[i + 2];
      const ring = [];
      for (const [u, v] of [[a, b], [b, c], [c, a]]) { ring.push(u); const m = mids.get(key(u, v)); if (m !== undefined) ring.push(m); }
      if (ring.length === 3) { out.push(a, b, c); continue; }
      const centre = avg([a, b, c]);
      for (let k = 0; k < ring.length; k++) out.push(centre, ring[k], ring[(k + 1) % ring.length]);
    }
    idx = out;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}


// Where the vessels are, for each vertex: the thin, strongly red lines painted on the skin (broad
// red folds are left out), softened, and averaged over vertices that share a place (texture seams),
// so the surface swells as one piece and never tears.
function bakeVessels(geo, image) {
  const N = 1024, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d', {willReadFrequently: true});
  g.drawImage(image, 0, 0, N, N);
  const px = g.getImageData(0, 0, N, N).data;
  const raw = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const r = px[i * 4] / 255, gg = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255;
    const red = (r - Math.max(gg, b)) / Math.max(r, 1e-3);
    const t = Math.min(1, Math.max(0, (red - 0.34) / 0.26));
    raw[i] = t * t * (3 - 2 * t);
  }
  const blur = (src, rad) => {   // box blur, rows then columns
    const tmp = new Float32Array(N * N), out = new Float32Array(N * N), w = 2 * rad + 1;
    for (let y = 0; y < N; y++) {
      let sum = 0;
      for (let x = -rad; x <= rad; x++) sum += src[y * N + Math.min(N - 1, Math.max(0, x))];
      for (let x = 0; x < N; x++) {
        tmp[y * N + x] = sum / w;
        sum += src[y * N + Math.min(N - 1, x + rad + 1)] - src[y * N + Math.max(0, x - rad)];
      }
    }
    for (let x = 0; x < N; x++) {
      let sum = 0;
      for (let y = -rad; y <= rad; y++) sum += tmp[Math.min(N - 1, Math.max(0, y)) * N + x];
      for (let y = 0; y < N; y++) {
        out[y * N + x] = sum / w;
        sum += tmp[Math.min(N - 1, y + rad + 1) * N + x] - tmp[Math.max(0, y - rad) * N + x];
      }
    }
    return out;
  };
  const wide = blur(raw, 10);
  const thin = raw.map((v, i) => Math.max(0, v - wide[i] * 1.15));
  const soft = blur(blur(thin, 3), 3);   // broad and smooth: the shape swells gently, the fine ridges are drawn per pixel
  const at = (u, v) => {
    const x = Math.min(N - 1.001, Math.max(0, u * N - 0.5)), y = Math.min(N - 1.001, Math.max(0, v * N - 0.5));
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * N + x0;
    return (soft[i] * (1 - fx) + soft[i + 1] * fx) * (1 - fy) + (soft[i + N] * (1 - fx) + soft[i + N + 1] * fx) * fy;
  };
  const pos = geo.attributes.position.array, nor = geo.attributes.normal.array, uv = geo.attributes.uv.array;
  const n = pos.length / 3, vessel = new Float32Array(n), dir = new Float32Array(n * 3);
  const places = new Map(), keyOf = i => `${Math.round(pos[i * 3] * 1e3)},${Math.round(pos[i * 3 + 1] * 1e3)},${Math.round(pos[i * 3 + 2] * 1e3)}`;
  for (let i = 0; i < n; i++) {
    const k = keyOf(i);
    let p = places.get(k);
    if (!p) places.set(k, p = {v: 0, n: 0, d: [0, 0, 0]});
    p.v += Math.min(1, at(uv[i * 2], uv[i * 2 + 1]) * 2.2); p.n++;
    for (let j = 0; j < 3; j++) p.d[j] += nor[i * 3 + j];
  }
  for (let i = 0; i < n; i++) {
    const p = places.get(keyOf(i)), l = Math.hypot(...p.d) || 1;
    vessel[i] = p.v / p.n;
    for (let j = 0; j < 3; j++) dir[i * 3 + j] = p.d[j] / l;
  }
  geo.setAttribute('aVessel', new THREE.BufferAttribute(vessel, 1));
  geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
}

// Turn the loaded model into the living creature: finer brain, vessels found, matt living skin.
export function prepareCreature(root, uniforms, {fine = true, lite = false} = {}) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    if (o.geometry.index && o.geometry.attributes.uv) {
      if (fine) o.geometry = refine(o.geometry, -0.12, 1);   // left coarse on small screens
      if (o.material.map?.image) bakeVessels(o.geometry, o.material.map.image);
    }
    // living skin, soft and matt
    // (lite: a plain standard material, without the physical one's soft sheen)
    const m = !lite && o.material.isMeshPhysicalMaterial ? o.material : Object.assign(new (lite ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial)(), {
      map: o.material.map, normalMap: o.material.normalMap, normalScale: o.material.normalScale, color: o.material.color,
      aoMap: o.material.aoMap, side: o.material.side});
    o.material = m;
    m.roughnessMap = null; m.metalnessMap = null;
    m.roughness = 0.95; m.metalness = 0;   // a matt, velvety finish
    if (lite) m.side = THREE.FrontSide;   // only the faces turned towards the eye: the back of the body is never seen
    if (!lite) {
      m.specularIntensity = 0.15;
      m.clearcoat = 0;
      m.sheen = 0.25; m.sheenRoughness = 1.0; m.sheenColor = new THREE.Color(0xffc8c0);
    }
    patchMaterial(m, uniforms, {lite});
  });
}
