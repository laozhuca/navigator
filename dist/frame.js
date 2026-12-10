// A frame of cast stone around the page: a slab that widens towards the floor, with a deep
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
  const tile = document.createElement('canvas');
  tile.width = tile.height = TILE;
  const g = tile.getContext('2d');
  const img = g.createImageData(TILE, TILE);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const n = broad[0](x, y) * 0.5 + broad[1](x, y) * 0.3 + broad[2](x, y) * 0.2;
    const f = fine[0](x, y) * 0.6 + fine[1](x, y) * 0.4;
    const s = grain[0](x, y) * 0.6 + grain[1](x, y) * 0.4;
    let k = 0.84 + (n - 0.5) * 0.42 + (f - 0.5) * 0.14 + (s - 0.5) * 0.14;
    if (r() < 0.006) k *= 0.62 + r() * 0.2;      // small air pits
    else if (r() < 0.004) k *= 1.12;             // bright grains of sand
    const i = (y * TILE + x) * 4;
    img.data[i] = Math.min(255, 176 * k);
    img.data[i + 1] = Math.min(255, 136 * k);
    img.data[i + 2] = Math.min(255, 94 * k);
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
  const lean = clamp(w * 0.045, 12, 110);          // how far the top corners stand in from the bottom ones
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

  // beyond the slab's slanted sides, the dark of the room
  ctx.fillStyle = '#140d07';
  poly([[0, 0], [lean + 1, 0], [0, h]]); ctx.fill();
  poly([[w, 0], [w - lean - 1, 0], [w, h]]); ctx.fill();

  // shadow the slab throws into the window, onto the water
  ctx.save();
  poly(backHole); ctx.clip();
  ctx.beginPath(); ctx.rect(-w, -h, w * 3, h * 3); ctx.rect(K.left, K.top, K.right - K.left, K.bottom - K.top);
  ctx.shadowColor = 'rgba(8, 4, 0, .75)'; ctx.shadowBlur = s * 0.05; ctx.shadowOffsetY = s * 0.012;
  ctx.fillStyle = '#000'; ctx.fill('evenodd');
  ctx.restore();

  // the window's four inner faces: the underside in shade, the sill catching light
  const reveals = [
    {pts: [F.tl, F.tr, [K.right, K.top], [K.left, K.top]], shade: 'rgba(28, 16, 6, .5)', deep: 'rgba(20, 10, 2, .35)', from: [0, F.tl[1]], to: [0, K.top]},
    {pts: [F.tl, [K.left, K.top], [K.left, K.bottom], F.bl], shade: 'rgba(255, 228, 185, .05)', deep: 'rgba(30, 18, 6, .3)', from: [F.bl[0], 0], to: [K.left, 0]},
    {pts: [F.tr, F.br, [K.right, K.bottom], [K.right, K.top]], shade: 'rgba(30, 18, 6, .28)', deep: 'rgba(22, 12, 4, .4)', from: [F.br[0], 0], to: [K.right, 0]},
    {pts: [F.bl, [K.left, K.bottom], [K.right, K.bottom], F.br], shade: 'rgba(255, 232, 190, .14)', deep: 'rgba(40, 24, 8, .2)', from: [0, F.bl[1]], to: [0, K.bottom]},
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
  light.addColorStop(0, 'rgba(255, 236, 200, .08)');
  light.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
  light.addColorStop(1, 'rgba(30, 18, 6, .16)');
  ctx.fillStyle = light; ctx.fill('evenodd');
  const edge = ctx.createLinearGradient(0, 0, lean + f.side * 1.6, 0);   // the left post turns slightly away
  edge.addColorStop(0, 'rgba(30, 18, 6, .28)'); edge.addColorStop(1, 'rgba(30, 18, 6, 0)');
  ctx.fillStyle = edge; ctx.fill('evenodd');

  // seams between the boards of the mould, across the face and down the side faces of the window
  ctx.save();
  facePath(); ctx.clip('evenodd');
  const board = clamp(s * 0.05, 16, 46);
  for (let y = board * (0.4 + r() * 0.6); y < h; y += board * (0.8 + r() * 0.4)) {
    const a = 0.05 + r() * 0.16;
    ctx.fillStyle = `rgba(52, 34, 18, ${a})`; ctx.fillRect(0, Math.round(y), w, 1);
    ctx.fillStyle = `rgba(255, 236, 200, ${a * 0.45})`; ctx.fillRect(0, Math.round(y) + 1, w, 1);
  }
  // the joint where the lintel was poured on the posts
  ctx.fillStyle = 'rgba(48, 30, 14, .45)'; ctx.fillRect(0, F.tl[1] - 1, w, 1.5);
  ctx.restore();

  // holes left by the ties that held the mould together
  const tieR = clamp(s * 0.0042, 1.6, 3.6);
  const tie = (x, y) => {
    ctx.beginPath(); ctx.arc(x, y + tieR * 0.35, tieR * 1.05, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255, 236, 200, .22)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, tieR, 0, Math.PI * 2); ctx.fillStyle = 'rgba(40, 24, 10, .8)'; ctx.fill();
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
      ctx.fillStyle = r() < 0.55 ? `rgba(60, 38, 18, ${0.12 + r() * 0.2})` : `rgba(255, 236, 200, ${0.1 + r() * 0.18})`;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const t = k / 5 * Math.PI * 2, q = size * (0.6 + r() * 0.6);
        k ? ctx.lineTo(x + Math.cos(t) * q, y + Math.sin(t) * q) : ctx.moveTo(x + Math.cos(t) * q, y + Math.sin(t) * q);
      }
      ctx.fill();
    }
  };
  ctx.save(); facePath(); ctx.clip('evenodd');
  chip(lean + 2, 2, 1, 1); chip(w - lean - 2, 2, -1, 1); chip(2, h - 2, 1, -1); chip(w - 2, h - 2, -1, -1);
  ctx.restore();

  // crisp edges: light along the front of the window, dark where it meets the back
  ctx.lineWidth = 1;
  poly(hole); ctx.strokeStyle = 'rgba(255, 238, 205, .3)'; ctx.stroke();
  poly(backHole); ctx.strokeStyle = 'rgba(16, 9, 3, .55)'; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(lean, 0); ctx.lineTo(0, h); ctx.moveTo(w - lean, 0); ctx.lineTo(w, h);
  ctx.strokeStyle = 'rgba(20, 12, 4, .6)'; ctx.stroke();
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
