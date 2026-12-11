// A frame of old cast concrete around the page: a grey, weathered slab with a deep
// window cut through it. The water shows through the window. It is redrawn whenever the window
// changes size, and it tells the page where the window is (--ot, --or, --ob, --ol).

const canvas = document.createElement('canvas');
canvas.id = 'frame';
canvas.setAttribute('aria-hidden', 'true');
document.body.append(canvas);
const ctx = canvas.getContext('2d');

// ---------- the stone itself: a small tile of sandy concrete, made once ----------
function rand(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TILE = 512;
const stone = (() => {
  const r = rand(7);
  // wrapping value noise, nx by ny cells over the tile
  const layer = (nx, ny) => {
    const v = Float32Array.from({length: nx * ny}, r);
    return (x, y) => {
      const fx = x / TILE * nx, fy = y / TILE * ny;
      const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const at = (i, j) => v[((j % ny) * nx) + (i % nx)];
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
      return a + (b - a) * sy;
    };
  };
  const broad = [layer(4, 4), layer(8, 8), layer(16, 16)];
  const fine = [layer(64, 64), layer(128, 128)];
  const grain = [layer(6, 96), layer(12, 192)];  // streaks left by the wooden boards it was cast in
  const tint = layer(5, 5), wash = layer(3, 24);  // old water stains, darker and warmer
  const tile = document.createElement('canvas');
  tile.width = tile.height = TILE;
  const g = tile.getContext('2d');
  const img = g.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = broad[0](x, y) * 0.5 + broad[1](x, y) * 0.3 + broad[2](x, y) * 0.2;
    const f = fine[0](x, y) * 0.6 + fine[1](x, y) * 0.4;
    const s = grain[0](x, y) * 0.6 + grain[1](x, y) * 0.4;
    let k = 0.75 + (n - 0.5) * 0.58 + (f - 0.5) * 0.2 + (s - 0.5) * 0.12;
    if (r() < 0.022) k *= 0.45 + r() * 0.25;      // air pits, opened up by the years
    else if (r() < 0.006) k *= 1.15;             // bright grains of sand
    const stain = Math.max(0, wash(x, y) * 0.6 + tint(x, y) * 0.4 - 0.45) * 1.6;
    k *= 1 - stain * 0.3;
    const i = (y * TILE + x) * 4;
    img.data[i] = Math.min(255, (150 + stain * 6) * k);
    img.data[i + 1] = Math.min(255, (146 - stain * 2) * k);
    img.data[i + 2] = Math.min(255, (138 - stain * 14) * k);
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return tile;
})();
const pattern = ctx.createPattern(stone, 'repeat');

// ---------- shape ----------
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function shape(w, h) {
  const s = Math.min(w, h);
  const lean = 0;                                   // straight sides
  const top = Math.round(clamp(h * 0.075, 34, 118));
  const bottom = Math.round(clamp(h * 0.062, 28, 96));
  const side = clamp(w * 0.034 + 8, 18, 92);       // width of the side posts, across the face
  const depth = clamp(s * 0.024 + 4, 8, 42);       // how deep the window is cut
  const outer = y => lean * (1 - y / h);           // left edge of the slab at height y
  const front = {
    tl: [outer(top) + side, top], tr: [w - outer(top) - side, top],
    bl: [outer(h - bottom) + side, h - bottom], br: [w - outer(h - bottom) - side, h - bottom],
  };
  const left = front.tl[0] + depth;
  const back = {left, right: w - left, top: top + depth * 0.9, bottom: h - bottom - depth * 0.6};
  return {w, h, s, lean, top, bottom, side, depth, front, back};
}

// ---------- drawing ----------
const poly = (points) => {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
};

function draw(f) {
  const {w, h, s, lean, front: F, back: K} = f;
  const r = rand(11);
  ctx.clearRect(0, 0, w, h);

  const slab = [[lean, 0], [w - lean, 0], [w, h], [0, h]];
  const hole = [F.tl, F.tr, F.br, F.bl];
  const backHole = [[K.left, K.top], [K.right, K.top], [K.right, K.bottom], [K.left, K.bottom]];
  const facePath = () => { poly(slab); hole.slice().reverse().forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };

  // shadow the slab throws into the window, onto the water
  ctx.save();
  poly(backHole); ctx.clip();
  ctx.beginPath(); ctx.rect(-w, -h, w * 3, h * 3); ctx.rect(K.left, K.top, K.right - K.left, K.bottom - K.top);
  ctx.shadowColor = 'rgba(8, 4, 0, .75)'; ctx.shadowBlur = s * 0.05; ctx.shadowOffsetY = s * 0.012;
  ctx.fillStyle = '#000'; ctx.fill('evenodd');
  ctx.restore();

  // the window's four inner faces: the underside in shade, the sill catching light
  const reveals = [
    {pts: [F.tl, F.tr, [K.right, K.top], [K.left, K.top]], shade: 'rgba(22, 20, 17, .5)', deep: 'rgba(16, 14, 12, .35)', from: [0, F.tl[1]], to: [0, K.top]},
    {pts: [F.tl, [K.left, K.top], [K.left, K.bottom], F.bl], shade: 'rgba(235, 232, 225, .05)', deep: 'rgba(24, 21, 18, .3)', from: [F.bl[0], 0], to: [K.left, 0]},
    {pts: [F.tr, F.br, [K.right, K.bottom], [K.right, K.top]], shade: 'rgba(24, 21, 18, .28)', deep: 'rgba(18, 16, 14, .4)', from: [F.br[0], 0], to: [K.right, 0]},
    {pts: [F.bl, [K.left, K.bottom], [K.right, K.bottom], F.br], shade: 'rgba(235, 232, 225, .14)', deep: 'rgba(30, 27, 24, .2)', from: [0, F.bl[1]], to: [0, K.bottom]},
  ];
  for (const v of reveals) {
    poly(v.pts);
    ctx.fillStyle = pattern; ctx.fill();
    ctx.fillStyle = v.shade; ctx.fill();
    const g = ctx.createLinearGradient(...v.from, ...v.to);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, v.deep);
    ctx.fillStyle = g; ctx.fill();
  }

  // the front face
  facePath();
  ctx.fillStyle = pattern; ctx.fill('evenodd');
  const light = ctx.createLinearGradient(0, 0, w, h);
  light.addColorStop(0, 'rgba(235, 232, 225, .08)');
  light.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
  light.addColorStop(1, 'rgba(24, 21, 18, .16)');
  ctx.fillStyle = light; ctx.fill('evenodd');
  const damp = ctx.createLinearGradient(0, h, 0, h - (h - F.bl[1]) * 1.6);   // grime rising from the floor
  damp.addColorStop(0, 'rgba(38, 34, 28, .38)'); damp.addColorStop(1, 'rgba(38, 34, 28, 0)');
  ctx.fillStyle = damp; ctx.fill('evenodd');

  // seams between the boards of the mould, across the face and down the side faces of the window
  ctx.save();
  facePath(); ctx.clip('evenodd');
  const board = clamp(s * 0.05, 16, 46);
  for (let y = board * (0.4 + r() * 0.6); y < h; y += board * (0.8 + r() * 0.4)) {
    const a = 0.05 + r() * 0.16;
    ctx.fillStyle = `rgba(40, 36, 30, ${a})`; ctx.fillRect(0, Math.round(y), w, 1);
    ctx.fillStyle = `rgba(235, 232, 225, ${a * 0.45})`; ctx.fillRect(0, Math.round(y) + 1, w, 1);
  }
  // the joint where the lintel was poured on the posts
  ctx.fillStyle = 'rgba(40, 36, 30, .45)'; ctx.fillRect(0, F.tl[1] - 1, w, 1.5);
  ctx.restore();

  // holes left by the ties that held the mould together
  const tieR = clamp(s * 0.0042, 1.6, 3.6);
  const tie = (x, y) => {
    ctx.beginPath(); ctx.arc(x, y + tieR * 0.35, tieR * 1.05, 0, Math.PI * 2); ctx.fillStyle = 'rgba(235, 232, 225, .22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, tieR, 0, Math.PI * 2); ctx.fillStyle = 'rgba(30, 26, 22, .85)'; ctx.fill();
    // rust bleeding down from the old steel tie
    const run = tieR * (2 + r() * 9), rust = ctx.createLinearGradient(0, y, 0, y + run);
    rust.addColorStop(0, `rgba(118, 66, 30, ${0.1 + r() * 0.22})`); rust.addColorStop(1, 'rgba(118, 66, 30, 0)');
    ctx.fillStyle = rust; ctx.beginPath(); ctx.ellipse(x, y + run / 2, tieR * (0.4 + r() * 0.5), run / 2, 0, 0, Math.PI * 2); ctx.fill();
  };
  const across = Math.max(2, Math.round(w / 300));
  for (const y of [F.tl[1] * 0.3, F.tl[1] * 0.78, h - (h - F.bl[1]) * 0.7, h - (h - F.bl[1]) * 0.25]) {
    for (let i = 0; i <= across; i++) {
      const x0 = lean * (1 - y / h) + f.side * 0.5, x1 = w - x0;
      tie(x0 + (x1 - x0) * (i / across), y);
    }
  }
  const down = Math.max(2, Math.round((F.bl[1] - F.tl[1]) / 220));
  for (let i = 1; i < down; i++) {
    const y = F.tl[1] + (F.bl[1] - F.tl[1]) * (i / down);
    const x = lean * (1 - y / h) + f.side * 0.5;
    tie(x, y); tie(w - x, y);
  }

  // worn, crumbling corners
  const chip = (cx, cy, dx, dy) => {
    const reach = s * 0.06;
    for (let i = 0; i < 140; i++) {
      const d = Math.pow(r(), 1.8) * reach;
      const a = r() * Math.PI / 2;
      const x = cx + Math.cos(a) * d * dx, y = cy + Math.sin(a) * d * dy;
      const size = (1 - d / reach) * clamp(s * 0.004, 1, 3.5) * (0.4 + r());
      ctx.fillStyle = r() < 0.55 ? `rgba(40, 36, 30, ${0.12 + r() * 0.2})` : `rgba(235, 232, 225, ${0.1 + r() * 0.18})`;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const t = k / 5 * Math.PI * 2, q = size * (0.6 + r() * 0.6);
        k ? ctx.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q) : ctx.moveTo(x + Math.cos(t) * q, y + Math.sin(t) * q);
      }
      ctx.fill();
    }
  };
  ctx.save(); facePath(); ctx.clip('evenodd');
  // rain stains running down from every ledge
  for (const [x0, x1, y0] of [[0, w, 0], [F.bl[0], F.br[0], F.bl[1]]]) {
    for (let x = x0; x < x1; x += 3 + r() * 14) {
      const len = (y0 ? h - y0 : F.tl[1]) * (0.3 + r() * 0.9), wide = 1 + r() * clamp(s * 0.012, 2, 9);
      const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
      g.addColorStop(0, `rgba(36, 32, 26, ${0.05 + r() * 0.12})`); g.addColorStop(1, 'rgba(36, 32, 26, 0)');
      ctx.fillStyle = g; ctx.fillRect(x, y0, wide, len);
    }
  }
  for (const x of [F.tl[0], F.tr[0]]) {        // and down the posts below the corners of the window
    for (let k = 0; k < 6; k++) {
      const xx = x + (r() - 0.5) * f.side * 1.4, len = (F.bl[1] - F.tl[1]) * (0.2 + r() * 0.6);
      const g = ctx.createLinearGradient(0, F.tl[1], 0, F.tl[1] + len);
      g.addColorStop(0, `rgba(36, 32, 26, ${0.06 + r() * 0.1})`); g.addColorStop(1, 'rgba(36, 32, 26, 0)');
      ctx.fillStyle = g; ctx.fillRect(xx, F.tl[1], 1 + r() * 5, len);
    }
  }
  // hairline cracks
  const crack = (x, y, dx, dy, len) => {
    ctx.beginPath(); ctx.moveTo(x, y);
    for (let t = 0; t < len; t += 4 + r() * 6) {
      x += dx * 6 + (r() - 0.5) * 6; y += dy * 6 + (r() - 0.5) * 6; ctx.lineTo(x, y);
      if (r() < 0.06) crack(x, y, dx + (r() - 0.5), dy + (r() - 0.5), len * 0.3);
    }
    ctx.strokeStyle = 'rgba(24, 21, 18, .7)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.translate(0, 1); ctx.strokeStyle = 'rgba(235, 230, 220, .12)'; ctx.stroke(); ctx.translate(0, -1);
  };
  crack(F.tl[0], F.tl[1], -0.7, -0.7, s * 0.09);
  crack(F.tr[0], F.tl[1], 0.6, -0.8, s * 0.07);
  crack(F.bl[0], F.bl[1], -0.6, 0.8, s * 0.06);
  crack(F.br[0], F.br[1], 0.7, 0.7, s * 0.08);
  crack(w * (0.3 + r() * 0.4), 0, (r() - 0.5) * 0.4, 1, F.tl[1] * 0.8);
  for (let k = 0, n = (w + h) / 400; k < n; k++) crack(r() * w, r() < 0.5 ? 0 : h, (r() - 0.5) * 0.6, r() < 0.5 ? 1 : -1, s * (0.03 + r() * 0.06));
  crack(0, F.tl[1] + r() * (F.bl[1] - F.tl[1]), 1, (r() - 0.5) * 0.5, f.side * 0.8);
  crack(w, F.tl[1] + r() * (F.bl[1] - F.tl[1]), -1, (r() - 0.5) * 0.5, f.side * 0.8);
  // decades of grime: dark blotches, black-green lichen, white salt bloom
  const blot = (x, y, rad, col) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  const spots = Math.round((w + h) / 18);
  for (let k = 0; k < spots; k++) {
    const x = r() * w, y = r() * h;
    if (x > K.left && x < K.right && y > K.top && y < K.bottom) continue;
    const roll = r();
    if (roll < 0.55) blot(x, y, s * (0.02 + r() * 0.08), `rgba(34, 31, 26, ${0.08 + r() * 0.14})`);
    else if (roll < 0.8) for (let j = 0, n = 3 + r() * 8; j < n; j++) blot(x + (r() - 0.5) * s * 0.04, y + (r() - 0.5) * s * 0.04, s * (0.003 + r() * 0.012), `rgba(38, 44, 30, ${0.2 + r() * 0.3})`);
    else blot(x, y, s * (0.015 + r() * 0.04), `rgba(228, 226, 218, ${0.05 + r() * 0.1})`);
  }
  // pieces broken right out of it, showing the stones inside
  const spall = (cx, cy, rad) => {
    const n = 14 + Math.floor(r() * 8), pts = [], squash = 0.55 + r() * 0.4, turn = r() * Math.PI;
    let q = rad * (0.8 + r() * 0.2);
    for (let k = 0; k < n; k++) {
      const t = k / n * Math.PI * 2;
      q = clamp(q + (r() - 0.5) * rad * 0.22, rad * 0.6, rad * 1.05);   // a ragged but rounded outline
      const x = Math.cos(t) * q, y = Math.sin(t) * q * squash;
      pts.push([cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn)]);
    }
    ctx.save();
    poly(pts); ctx.clip();
    ctx.fillStyle = pattern; ctx.fillRect(cx - rad * 2, cy - rad * 2, rad * 4, rad * 4);
    ctx.fillStyle = `rgba(40, 37, 33, ${0.28 + r() * 0.14})`; ctx.fillRect(cx - rad * 2, cy - rad * 2, rad * 4, rad * 4);
    for (let k = 0, m = rad * rad / 3; k < m; k++) {          // gravel
      const v = 95 + r() * 70, warm = r() * 10;
      ctx.fillStyle = `rgba(${v + warm}, ${v + warm * 0.6}, ${v - warm * 0.2}, ${0.18 + r() * 0.25})`;
      ctx.beginPath(); ctx.ellipse(cx + (r() - 0.5) * rad * 2.2, cy + (r() - 0.5) * rad * 2.2, 0.5 + Math.pow(r(), 3) * rad * 0.16, 0.4 + Math.pow(r(), 3) * rad * 0.11, r() * 3, 0, Math.PI * 2); ctx.fill();
    }
    // the broken lip throws a shadow in from the top left (light comes from there)
    ctx.translate(rad * 0.1, rad * 0.12); ctx.lineWidth = clamp(rad * 0.22, 1.5, 6); ctx.strokeStyle = 'rgba(18, 16, 13, .32)'; poly(pts); ctx.stroke();
    ctx.restore();
    ctx.save(); ctx.translate(0.6, 0.8); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(225, 222, 214, .14)'; poly(pts); ctx.stroke(); ctx.restore();
    const rust = pts.reduce((m, p) => Math.max(m, p[1]), cy);   // stain washed down from it
    const g = ctx.createLinearGradient(0, rust, 0, rust + rad * 3);
    g.addColorStop(0, 'rgba(70, 50, 34, .22)'); g.addColorStop(1, 'rgba(70, 50, 34, 0)');
    ctx.fillStyle = g; ctx.fillRect(cx - rad * 0.4, rust, rad * 0.8, rad * 3);
  };
  const edges = [[...F.tl, ...F.tr], [...F.bl, ...F.br], [...F.tl, ...F.bl], [...F.tr, ...F.br], [0, 0, w, 0], [0, h, w, h], [0, 0, 0, h], [w, 0, w, h]];
  for (const [ax, ay, bx, by] of edges) {
    for (let k = 0, n = Math.hypot(bx - ax, by - ay) / 140; k < n; k++) {
      if (r() < 0.35) continue;
      const t = r(); spall(ax + (bx - ax) * t, ay + (by - ay) * t, s * (0.008 + Math.pow(r(), 2) * 0.03));
    }
  }
  for (const [x, y] of [F.tl, F.tr, F.bl, F.br, [0, 0], [w, 0], [0, h], [w, h]]) spall(x, y, s * (0.02 + r() * 0.025));
  for (let k = 0, n = (w + h) / 260; k < n; k++) {             // and a few out in the open face
    const x = r() * w, y = r() * h;
    if (x > F.bl[0] - 4 && x < F.br[0] + 4 && y > F.tl[1] - 4 && y < F.bl[1] + 4) continue;
    spall(x, y, s * (0.005 + r() * 0.014));
  }
  // broken bits all along the edges
  const nick = (x, y) => spall(x, y, clamp(s * 0.005, 2, 6) * (0.5 + r() * 1.2));
  const along = (ax, ay, bx, by) => { const n = Math.hypot(bx - ax, by - ay) / 18; for (let k = 0; k < n * 1.6; k++) if (r() < 0.75) { const t = r(); nick(ax + (bx - ax) * t, ay + (by - ay) * t); } };
  along(...F.tl, ...F.tr); along(...F.bl, ...F.br); along(...F.tl, ...F.bl); along(...F.tr, ...F.br);
  along(0, 0, w, 0); along(0, h, w, h); along(0, 0, 0, h); along(w, 0, w, h);
  chip(lean + 2, 2, 1, 1); chip(w - lean - 2, 2, -1, 1); chip(2, h - 2, 1, -1); chip(w - 2, h - 2, -1, -1);
  ctx.restore();

  // the window's inner faces have weathered too
  ctx.save();
  ctx.beginPath();
  hole.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath();
  ctx.rect(K.left, K.top, K.right - K.left, K.bottom - K.top);
  ctx.clip('evenodd');
  const D = f.depth;
  const inner = [   // each face: from its front edge to its back edge
    [F.tl, F.tr, [K.left, K.top], [K.right, K.top]],
    [F.bl, F.br, [K.left, K.bottom], [K.right, K.bottom]],
    [F.tl, F.bl, [K.left, K.top], [K.left, K.bottom]],
    [F.tr, F.br, [K.right, K.top], [K.right, K.bottom]],
  ];
  for (const [a, b, c, d] of inner) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const at = (t, u) => [a[0] + (b[0] - a[0]) * t + ((c[0] + (d[0] - c[0]) * t) - (a[0] + (b[0] - a[0]) * t)) * u,
                          a[1] + (b[1] - a[1]) * t + ((c[1] + (d[1] - c[1]) * t) - (a[1] + (b[1] - a[1]) * t)) * u];
    for (let k = 0, n = len / 40; k < n; k++) {             // grime and lichen
      const [x, y] = at(r(), r());
      r() < 0.7 ? blot(x, y, D * (0.4 + r() * 1.4), `rgba(30, 27, 23, ${0.1 + r() * 0.18})`)
                : blot(x, y, D * (0.1 + r() * 0.25), `rgba(38, 44, 30, ${0.2 + r() * 0.3})`);
    }
    for (let k = 0, n = len / 26; k < n; k++) {             // its front edge, knocked about
      if (r() < 0.3) continue;
      const [x, y] = at(r(), r() * 0.25);
      spall(x, y, D * (0.15 + Math.pow(r(), 2) * 0.55));
    }
    for (let k = 0, n = len / 60; k < n; k++) {             // pieces gone from the middle of the face
      const [x, y] = at(r(), 0.3 + r() * 0.5);
      spall(x, y, D * (0.12 + r() * 0.3));
    }
    for (let k = 0, n = len / 30; k < n; k++) {             // and where it meets the back
      const [x, y] = at(r(), 0.85 + r() * 0.15);
      nick(x, y);
    }
    for (let k = 0, n = len / 300; k < n; k++) {            // hairline cracks running in from the front
      const [x, y] = at(r(), 0);
      const [x2, y2] = at(0.5, 1), [x1, y1] = at(0.5, 0), dl = Math.hypot(x2 - x1, y2 - y1) || 1;
      crack(x, y, (x2 - x1) / dl + (r() - 0.5) * 0.6, (y2 - y1) / dl + (r() - 0.5) * 0.6, D * (0.6 + r() * 0.8));
    }
  }
  for (const p of [F.tl, F.tr, F.bl, F.br]) spall(p[0], p[1], D * (0.5 + r() * 0.5));   // the window's corners
  ctx.restore();

  // crisp edges: light along the front of the window, dark where it meets the back
  ctx.lineWidth = 1;
  poly(hole); ctx.strokeStyle = 'rgba(235, 232, 225, .1)'; ctx.stroke();
  poly(backHole); ctx.strokeStyle = 'rgba(14, 12, 10, .55)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(lean, 0); ctx.lineTo(0, h); ctx.moveTo(w - lean, 0); ctx.lineTo(w, h);
  ctx.strokeStyle = 'rgba(16, 14, 12, .6)'; ctx.stroke();
  downlights(f);
}

// ---------- lighting: the concrete sits in near darkness, washed here and there by downlights ----------
const lightCanvas = document.createElement('canvas');
const lc = lightCanvas.getContext('2d');
function downlights(f) {
  const {w, h, top, bottom, front: F} = f;
  lightCanvas.width = canvas.width; lightCanvas.height = canvas.height;
  lc.setTransform(ctx.getTransform());
  lc.globalCompositeOperation = 'source-over';
  lc.fillStyle = 'rgb(41, 41, 41)';                 // darkness: 16% of the concrete's own light
  lc.fillRect(0, 0, w, h);
  lc.globalCompositeOperation = 'lighter';
  // a downlight just above the edge at x: a hot spot at the top, fading down in a soft, narrow cone
  const cone = (x, y, length, width, strength) => {
    lc.save();
    lc.translate(x, y);
    lc.scale(width / length, 1);
    // centred a little above the edge, so the lit patch ends in the rounded scallop a real downlight throws
    const g = lc.createRadialGradient(0, -length * 0.15, length * 0.05, 0, -length * 0.15, length);
    const c = (a) => `rgba(255, 226, 184, ${(a * strength).toFixed(3)})`;
    g.addColorStop(0, c(1)); g.addColorStop(0.3, c(0.75)); g.addColorStop(0.6, c(0.4));
    g.addColorStop(0.82, c(0.12)); g.addColorStop(1, c(0));
    lc.fillStyle = g;
    lc.fillRect(-length, -length * 0.2, length * 2, length * 1.4);
    lc.restore();
  };
  // the side posts: one long wash down each
  const post = F.tl[0];
  cone(post * 0.5, 0, h * 0.62, post * 1.1, 1);
  cone(w - post * 0.5, 0, h * 0.62, post * 1.1, 1);
  // the top beam: a row of short scallops between them
  const n = Math.max(3, Math.round(w / 300));
  for (let i = 0; i < n; i++) {
    const x = post + (w - 2 * post) * (i + 0.5) / n;
    cone(x, 0, top * 1.9, top * 0.85, 0.8);
  }
  // the sill: a few faint pools from lights above it (none in the corner where the figure stands)
  const m = Math.max(2, Math.round(w / 420));
  for (let i = 0; i < m; i++) {
    const x = post + (w * 0.72 - post) * (i + 0.5) / m;
    cone(x, F.bl[1], bottom * 1.6, bottom * 0.9, 0.55);
  }
  // keep the light only on the concrete, then shade the concrete by it
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.globalCompositeOperation = 'destination-in';
  lc.drawImage(canvas, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(lightCanvas, 0, 0);
  ctx.restore();
}

function layout() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const f = shape(w, h);
  draw(f);
  const root = document.documentElement.style;
  root.setProperty('--ot', f.back.top + 'px');
  root.setProperty('--ob', (h - f.back.bottom) + 'px');
  root.setProperty('--ol', f.back.left + 'px');
  root.setProperty('--or', (w - f.back.right) + 'px');
}
addEventListener('resize', layout);
layout();
