// Text that disintegrates into gold dust, and forms again out of it.
//
// When text goes, an exact copy of it is drawn here and the page's text is
// hidden. The copy erodes cell by cell along a ragged, noisy front; every
// cell that comes loose becomes a grain of dust or a tumbling flake, which
// a turbulent current carries upwards and off to one side while it darkens
// from gold to ash. When text comes, the same happens in reverse: dust
// blows in on the current and fuses into solid letters, and then the page's
// own text takes over.
//
//   gather(elements)            the elements' text forms out of dust (a promise)
//   scatter(elements)           the elements' text disintegrates
//   scatterAt(text, x, middle)  the same for text drawn at a place (deleted letters)

import {drawGlyph} from './glyphs.js?v=3';

const canvas = document.createElement('canvas');
canvas.id = 'sand';
canvas.setAttribute('aria-hidden', 'true');
document.body.append(canvas);
const ctx = canvas.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)');

// Small screens (iPhone, iPad, or under 1400 points across) work the glyphs' glow out at a
// quarter size, not half (it is soft anyway); the glyphs themselves stay sharp.
const SMALL = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  || Math.max(screen.width, screen.height) < 1400;
const GS = SMALL ? 4 : 2;   // how much smaller the glow is worked out
let dpr = 1, width = 0, height = 0, running = false, last = 0;
function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);   // glyphs and the gold answer stay sharp everywhere
  width = innerWidth;
  height = innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
}
addEventListener('resize', () => {
  resize();
  // gold text held here follows the page's text to where it now sits
  for (const job of jobs) {
    if (!job.hold || !job.shownOnce || job.cancelled) continue;
    const copy = copyGroup(job.elements, job.elements.map(e => textBox(e)), false, true);
    if (copy) { job.copy = copy; job.build = copy.img; job.bg = copy.g; }
  }
});
resize();

// ---------- colours: gold, darkening to ash ----------
const GOLD = [[255, 244, 208], [251, 230, 166], [244, 210, 126], [232, 189, 94], [255, 251, 234]];
const ASH = [64, 50, 38];
const SHADES = 10;
const palette = GOLD.map(g => Array.from({length: SHADES}, (_, k) => {
  const t = Math.pow(k / (SHADES - 1), 0.8);
  return `rgb(${g.map((c, i) => Math.round(c + (ASH[i] - c) * t)).join(',')})`;
}));

// ---------- smooth noise, for a ragged eroding edge ----------
function hash(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function ragged(x, y, seed) {
  return 0.6 * noise(x / 34, y / 34, seed) + 0.3 * noise(x / 12, y / 12, seed + 7) + 0.1 * noise(x / 5, y / 5, seed + 13);
}


// ---------- worn gold ----------
// Turns white text shapes (a canvas in device pixels) into old, worn
// letters: chips knocked out of the edges and fine pitting, in the text's
// own flat colour, with a warm glow.
function tinted(mask, paint) {
  const c = document.createElement('canvas');
  c.width = mask.width; c.height = mask.height;
  const g = c.getContext('2d');
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = paint;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}
function gild(mask, size, color) {
  const W = mask.width, H = mask.height, u = size * dpr;   // u: one em in device pixels
  const mg = mask.getContext('2d', {willReadFrequently: true});
  // chips: irregular bites out of the edges
  const data = mg.getImageData(0, 0, W, H).data;
  const edge = [];
  for (let y = 1; y < H - 1; y += 2) {
    for (let x = 1; x < W - 1; x += 2) {
      const i = (y * W + x) * 4 + 3;
      if (data[i] > 128 && (data[i - 4] < 128 || data[i + 4] < 128 || data[i - W * 4] < 128 || data[i + W * 4] < 128)) edge.push(x, y);
    }
  }
  mg.globalCompositeOperation = 'destination-out';
  const chips = Math.min(900, (edge.length / 2) * 0.035);
  for (let n = 0; n < chips; n++) {
    const k = ((Math.random() * edge.length / 2) | 0) * 2;
    const cx = edge[k], cy = edge[k + 1], r = u * (0.012 + Math.random() * 0.035);
    const sides = 3 + ((Math.random() * 3) | 0), turn = Math.random() * 6.28;
    mg.beginPath();
    for (let j = 0; j < sides; j++) {
      const a = turn + (j / sides) * 6.28, rr = r * (0.5 + Math.random() * 0.7);
      j ? mg.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : mg.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    mg.fill();
  }
  // fine pitting across the face
  const pits = (W * H) / (u * u) * 9;
  for (let n = 0; n < pits; n++) {
    const r = u * (0.004 + Math.random() * 0.01);
    mg.beginPath();
    mg.arc(Math.random() * W, Math.random() * H, r, 0, 6.28);
    mg.fill();
  }
  mg.globalCompositeOperation = 'source-over';

  // the face: flat, in the text's own colour
  const out = tinted(mask, color);
  const og = out.getContext('2d');
  const face = document.createElement('canvas');
  face.width = W; face.height = H;
  face.getContext('2d').drawImage(out, 0, 0);

  // a warm glow around it all: a tight bright halo and a wide soft one
  og.globalCompositeOperation = 'destination-over';
  const halo = tinted(mask, '#ffcf6a');
  og.shadowColor = 'rgba(255, 205, 110, .85)';
  og.shadowBlur = u * 0.22;
  og.drawImage(halo, 0, 0);
  og.shadowColor = 'rgba(240, 165, 60, .6)';
  og.shadowBlur = u * 0.6;
  og.drawImage(halo, 0, 0);
  out.face = face; out.u = u;
  return out;
}

// The same warm glow as gild's, around whatever faces are drawn on `from`:
// text still forming (or turning from glyphs into letters) glows around
// exactly what is there, never cut off at the edge of a letter's share.
// The flare of what has just formed: a hot, bright glow added on top, which
// fades by half every 0.3 seconds. Drawn over the gold, so the new glyph
// itself burns white-hot for a moment too.
function flareOf(job, out) {
  const fg = job.fresh.getContext('2d');
  const dt = Math.max(0, job.age - job.flareAge);
  job.flareAge = job.age;
  fg.globalCompositeOperation = 'destination-in';
  fg.fillStyle = `rgba(0, 0, 0, ${Math.pow(0.5, dt / 0.3)})`;
  fg.fillRect(0, 0, job.fresh.width, job.fresh.height);
  fg.globalCompositeOperation = 'source-over';
  const lg = job.flare.getContext('2d');
  lg.clearRect(0, 0, job.flare.width, job.flare.height);
  lg.shadowColor = 'rgba(255, 240, 200, 1)';
  lg.shadowBlur = job.u * 0.14 * 2 / GS;
  lg.drawImage(job.fresh, 0, 0);
  lg.drawImage(job.fresh, 0, 0);
  lg.shadowColor = 'rgba(255, 205, 120, 1)';
  lg.shadowBlur = job.u * 0.45 * 2 / GS;
  lg.drawImage(job.fresh, 0, 0);
  lg.shadowColor = 'transparent';
  out.save();
  out.globalCompositeOperation = 'lighter';
  out.drawImage(job.flare, job.copy.x * dpr, job.copy.y * dpr, job.build.width, job.build.height);
  out.restore();
}

// Worked out at half size, or a quarter on small screens (it is soft anyway).
function glowAround(to, from, u) {
  const g = to.getContext('2d');
  const k = to.width / from.width;
  g.clearRect(0, 0, to.width, to.height);
  g.shadowColor = 'rgba(255, 205, 110, .85)';
  g.shadowBlur = u * 0.22 * k;
  g.drawImage(from, 0, 0, to.width, to.height);
  g.shadowColor = 'rgba(240, 165, 60, .6)';
  g.shadowBlur = u * 0.6 * k;
  g.drawImage(from, 0, 0, to.width, to.height);
  g.shadowColor = 'transparent';
}

// ---------- an exact copy of the text, cut into cells ----------
const measurer = document.createElement('canvas').getContext('2d');
function fontOf(style) {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}
function spacing(style) {
  return style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
}

// The text drawn as the page draws it (colour and glow), with its line box
// starting at (left, top), or with `middle` its line centred on that height.
function copyOf(text, left, top, style, middle = false) {
  if (!text.trim()) return null;
  const size = parseFloat(style.fontSize) || 20;
  measurer.font = fontOf(style);
  if ('letterSpacing' in measurer) measurer.letterSpacing = spacing(style);
  const m = measurer.measureText(text);
  const ascent = m.fontBoundingBoxAscent ?? size * 0.9;
  const descent = m.fontBoundingBoxDescent ?? size * 0.3;
  if (middle) top -= (ascent + descent) / 2;
  const pad = Math.ceil(size * 0.8);
  const w = Math.ceil(m.width + pad * 2), h = Math.ceil(ascent + descent + pad * 2);
  const img = document.createElement('canvas');
  img.width = Math.ceil(w * dpr);
  img.height = Math.ceil(h * dpr);
  const g = img.getContext('2d', {willReadFrequently: true});
  g.scale(dpr, dpr);
  g.font = fontOf(style);
  if ('letterSpacing' in g) g.letterSpacing = spacing(style);
  g.fillStyle = style.color;
  g.shadowColor = 'rgba(255, 200, 100, .8)';
  g.shadowBlur = size * 0.5;
  g.fillText(text, pad, pad + ascent);
  g.shadowBlur = size * 0.18;
  g.fillText(text, pad, pad + ascent);
  g.setTransform(1, 0, 0, 1, 0, 0);
  return {img, g, x: left - pad, y: top - pad, w, h};
}

// ---------- work in slices ----------
// The long jobs below are generators that pause (yield) every so often.
// Run whole, or a few milliseconds a frame so the water never stutters.
function whole(steps) {
  let r;
  while (!(r = steps.next()).done);
  return r.value;
}
const nextTurn = () => new Promise(resolve => setTimeout(resolve, 0));
async function sliced(steps, budget = 6) {
  let r, since = performance.now();
  while (!(r = steps.next()).done) {
    if (performance.now() - since > budget) { await nextTurn(); since = performance.now(); }
  }
  return r.value;
}

// Cells of about 1.6 page pixels, each with when it moves and how solid it is.
function cellsOf(copy, timing) { return whole(cellSteps(copy, timing)); }
function* cellSteps(copy, timing) {
  const c = Math.max(1, Math.round(1.6 * dpr));
  const {img, g} = copy;
  const data = g.getImageData(0, 0, img.width, img.height).data;
  const cells = [];
  for (let y = 0; y < img.height; y += c) {
    for (let x = 0; x < img.width; x += c) {
      const px = Math.min(img.width - 1, x + (c >> 1)), py = Math.min(img.height - 1, y + (c >> 1));
      const a = Math.max(data[(py * img.width + px) * 4 + 3], data[(y * img.width + x) * 4 + 3]);
      if (a < 6) continue;
      const pageX = copy.x + (x + c / 2) / dpr, pageY = copy.y + (y + c / 2) / dpr;
      cells.push({x, y, c, a, pageX, pageY, t: timing(pageX, pageY)});
    }
    yield;
  }
  yield;
  cells.sort((p, q) => p.t - q.t);
  return cells;
}

// ---------- jobs (a copy being eroded or built) and grains ----------
const jobs = [];
const grains = [];
const MAX = 30000;
const BUDGET = 9000;   // most grains one piece of text gives, to keep tablets smooth

function start() {
  if (running) return;
  running = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

// One gust per call: which way the current blows, and how hard it lifts.
function gust(rise = 1) {
  return {dir: Math.random() < 0.5 ? -1 : 1, rise, seed: (Math.random() * 1e6) | 0};
}

function addGrain(gr) {
  if (grains.length < MAX) grains.push(gr);
}

// A loose grain or flake, on the current.
function loose(x, y, wind, solid) {
  const flake = Math.random() < 0.1 && solid > 120;
  return {
    mode: 1, x, y, age: 0,
    vx: wind.dir * (8 + Math.random() * 30), vy: -(4 + Math.random() * 16) * wind.rise,
    push: wind.dir * (70 + Math.random() * 110), lift: (16 + Math.random() * 40) * wind.rise,
    swirl: 18 + Math.random() * 40, phase: Math.random() * 6.28,
    life: 1.6 + Math.random() * 1.8,
    size: flake ? 2.2 + Math.random() * 2 : 0.6 + Math.random() * 1.1,
    spin: flake ? (Math.random() - 0.5) * 14 : 0, angle: Math.random() * 6.28, flake,
    gold: (Math.random() * GOLD.length) | 0, alpha: Math.min(1, solid / 200) * (0.65 + Math.random() * 0.35),
  };
}

// ---------- text going: it disintegrates ----------
// `sweep`: seconds for the erosion to cross the whole group, downwind edge first.
export function scatter(elements, {sweep = 0.9, rise = 1} = {}) {
  elements = [...elements].filter(e => e.textContent.trim());
  if (!elements.length) return;
  const boxes = elements.map(e => textBox(e));
  if (still.matches) { for (const e of elements) hide(e); return; }
  const wind = gust(rise);
  const left = Math.min(...boxes.map(b => b.left)), right = Math.max(...boxes.map(b => b.right));
  const timing = erosion(left, right, sweep, wind);
  // text being built or held here erodes from exactly what is drawn
  const taken = new Set();
  for (const job of jobs) {
    if (job.mode !== 'in' || job.cancelled || !job.elements || !job.elements.some(e => elements.includes(e))) continue;
    job.cancelled = true;
    job.cancel();
    if (job.gilded) {
      const copy = {img: job.build, g: job.bg, x: job.copy.x, y: job.copy.y, w: job.copy.w, h: job.copy.h};
      erode(copy, timing, wind);
      for (const e of job.elements) taken.add(e);
    }
  }
  elements.forEach((element, i) => {
    if (taken.has(element)) { hide(element); return; }
    if (element.style.opacity === '0') return;   // not showing
    const b = boxes[i];
    if (!b.width) return;
    const copy = copyOf(element.textContent, b.left, b.top, getComputedStyle(element));
    if (copy) erode(copy, timing, wind);
    hide(element);
  });
  start();
}

export function scatterAt(text, left, middle, style) {
  if (still.matches) return;
  const copy = copyOf(text, left, middle, style, true);
  if (!copy) return;
  const wind = gust(1.2);
  erode(copy, erosion(copy.x, copy.x + copy.w, 0.25, wind), wind);
  start();
}

function erosion(left, right, sweep, wind) {
  const span = Math.max(1, right - left);
  return (x, y) => {
    const u = wind.dir > 0 ? (right - x) / span : (x - left) / span;   // downwind edge tends to go first
    // word-sized patches go in a random order, so only a loose drift remains
    const patch = noise(x / 95, y / 55, wind.seed + 29);
    return sweep * (0.3 * u + 0.9 * patch) + 0.45 * ragged(x, y, wind.seed) + Math.random() * 0.05;
  };
}

function erode(copy, timing, wind) {
  const cells = cellsOf(copy, timing);
  const solid = cells.filter(c => c.a > 50).length;
  jobs.push({mode: 'out', copy, cells, next: 0, age: 0, wind, share: Math.min(0.85, BUDGET / Math.max(1, solid))});
}

// ---------- text coming: it forms out of dust ----------
// Exactly the fade-out run backwards. The text's disintegration is worked
// out in full first (when each cell comes loose, and the whole flight of
// its grain on the current), then played in reverse: faint ash far
// downwind brightens to gold as it flies back, and each cell reappears the
// moment its grain lands. Played a little faster than the fade-out.
// Resolves once the page's own text has taken over.
const PATH = 24;      // samples along each grain's flight
const SPEED = 1.25;   // how much faster than the fade-out
// The work of getting it ready is done a few milliseconds a frame (the water
// keeps moving smoothly meanwhile); `onStart` is called as it starts to form.
// Resolves once it has fully formed, or at once if it is gone before that.
export function gather(elements, options = {}) {
  return sliced(gatherSteps(elements, options));
}
function* gatherSteps(elements, {sweep = 0.9, rise = 1, glyphs = false, gilded = false, beats = null, onStart = () => {}} = {}) {
  elements = (elements instanceof Element ? [elements] : [...elements]).filter(e => e.textContent.trim());
  const show = () => { for (const e of elements) { e.style.transition = 'none'; e.style.opacity = '1'; } };
  for (const e of elements) hide(e);
  if (!elements.length) { onStart(); return Promise.resolve(); }
  const boxes = elements.map(e => textBox(e));
  // Gilded text stays drawn here in gold while it is shown (the page's own
  // text stays invisible underneath, for screen readers), until it goes.
  const latin = copyGroup(elements, boxes, false, gilded);
  if (!latin) { show(); onStart(); return Promise.resolve(); }
  if (still.matches) {
    if (gilded) {
      jobs.push({mode: 'in', hold: true, elements, copy: latin, latin, build: latin.img, bg: latin.g, cells: [], next: 0, age: 0,
        gilded, cancel() {}, done() {}, shownOnce: true});
      start();
    } else show();
    onStart();
    return Promise.resolve();
  }
  yield;
  // in the Navigator's script first, when asked and there are letters
  const glyph = glyphs ? copyGroup(elements, boxes, true, gilded) : null;
  yield;
  const copy = glyph && glyph.letters.length ? glyph : latin;
  const wind = gust(rise);
  const left = Math.min(...boxes.map(b => b.left)), right = Math.max(...boxes.map(b => b.right));
  // the disintegration, as scatter would run it
  const cells = yield* cellSteps(copy, erosion(left, right, sweep, wind));
  const solid = cells.filter(c => c.a > 50).length;
  const share = Math.min(0.85, BUDGET / Math.max(1, solid));
  const flights = [];
  let end = 0;
  for (const cell of cells) {
    end = Math.max(end, cell.t);
    if (cell.a <= 50 || Math.random() >= share) continue;
    const g = loose(cell.pageX, cell.pageY, wind, cell.a);
    const path = new Float32Array(PATH * 2);
    const steps = PATH - 1, dt = g.life / steps;
    for (let i = 0; i <= steps; i++) {
      path[i * 2] = g.x; path[i * 2 + 1] = g.y;
      step(g, dt);
    }
    g.path = path;
    flights.push([cell, g]);
    end = Math.max(end, cell.t + g.life);
    if (!(flights.length & 127)) yield;
  }
  // ...and backwards: what happened at time t now happens at end - t
  for (const cell of cells) cell.t = (end - cell.t) / SPEED;
  // In time with a chant: each note of it lands one or more glyphs
  if (beats && copy !== latin) yield* beatSteps(copy, cells, beats.notes);
  yield;
  cells.sort((p, q) => p.t - q.t);
  const morph = copy === latin ? null : yield* morphSteps(copy, latin, cells, wind, beats?.end);
  yield;
  // gone already (a new question came while it was being got ready)
  if (!elements.every(e => e.isConnected)) return Promise.resolve();
  const build = document.createElement('canvas');
  build.width = copy.img.width;
  build.height = copy.img.height;
  // gold text is built as bare faces, its glow worked out from them
  const faces = gilded && copy.img.face && latin.img.face;
  const glow = faces ? document.createElement('canvas') : null;
  if (glow) { glow.width = Math.ceil(build.width / GS); glow.height = Math.ceil(build.height / GS); }
  // what has just formed, fading: it flares brighter as it first appears
  const fresh = glow ? document.createElement('canvas') : null, flare = glow ? document.createElement('canvas') : null;
  if (fresh) { fresh.width = flare.width = glow.width; fresh.height = flare.height = glow.height; }
  return new Promise(resolve => {
    const job = {mode: 'in', hold: gilded, gilded, elements, copy, latin, build, bg: build.getContext('2d'), cells, next: 0, age: 0, wind,
      morph, m: 0, clock: beats?.clock,
      src: faces ? copy.img.face : copy.img, latinSrc: faces ? latin.img.face : latin.img, glow, glowAt: -1, u: copy.img.u, fresh, flare, freshUntil: -1, flareAge: 0,
      share: Math.min(0.5, BUDGET / Math.max(1, cells.length)),
      done: () => { if (!gilded) show(); resolve(); }, cancel: resolve};
    for (const [cell, g] of flights) {
      g.mode = 2; g.job = job; g.clock = 0;
      g.until = cell.t;                         // lands as its cell reappears
      g.from = cell.t - g.life / SPEED;         // the far end of its flight
      addGrain(g);
    }
    jobs.push(job);
    start();
    onStart();
  });
}

// All the elements' text drawn into one copy, where each sits on the page.
// With `glyphs`, letters are drawn in the Navigator's script instead, and
// the copy also lists each letter's box (for turning glyphs into letters).
function copyGroup(elements, boxes, glyphs = false, gilded = false) {
  const styles = elements.map(e => getComputedStyle(e));
  const size = Math.max(...styles.map(st => parseFloat(st.fontSize) || 20));
  const pad = Math.ceil(size * 0.8);
  const x0 = Math.min(...boxes.map(b => b.left)) - pad, y0 = Math.min(...boxes.map(b => b.top)) - pad;
  const w = Math.ceil(Math.max(...boxes.map(b => b.right)) - x0 + pad), h = Math.ceil(Math.max(...boxes.map(b => b.bottom)) - y0 + pad);
  if (w < 1 || h < 1) return null;
  const img = document.createElement('canvas');
  img.width = Math.ceil(w * dpr);
  img.height = Math.ceil(h * dpr);
  let g = img.getContext('2d', {willReadFrequently: true});
  g.scale(dpr, dpr);
  const letters = [];
  elements.forEach((e, i) => {
    const st = styles[i], b = boxes[i];
    const text = st.textTransform === 'uppercase' ? e.textContent.toUpperCase() : e.textContent;
    if (!b.width) return;
    const fs = parseFloat(st.fontSize) || 20;
    g.font = fontOf(st);
    if ('letterSpacing' in g) g.letterSpacing = spacing(st);
    const ascent = g.measureText(text).fontBoundingBoxAscent ?? fs * 0.9;
    const baseline = b.top - y0 + ascent;
    g.fillStyle = gilded ? '#fff' : st.color;
    g.strokeStyle = gilded ? '#fff' : st.color;
    g.shadowColor = gilded ? 'transparent' : 'rgba(240, 190, 90, .5)';
    g.shadowBlur = gilded ? 0 : fs * 0.3;
    if (!glyphs) { g.fillText(text, b.left - x0, baseline); return; }
    const cap = g.measureText('H').actualBoundingBoxAscent || fs * 0.7;
    const small = g.measureText('x').actualBoundingBoxAscent || fs * 0.55;
    const chars = [...text];
    let prefix = '';
    chars.forEach((ch, k) => {
      const from = g.measureText(prefix).width;
      prefix += ch;
      const to = g.measureText(prefix).width;
      const cx = b.left - x0 + from, advance = to - from;
      if (/[a-z]/i.test(ch)) {
        const height = ch === ch.toUpperCase() ? cap : small;
        const width = Math.max(advance * 0.74, height * 0.55);
        drawGlyph(g, ch, cx + (advance - width) / 2, baseline, width, height, fs * (gilded ? 0.11 : 0.075));
        letters.push({x0: x0 + cx - (k === 0 ? pad : 0), x1: x0 + cx + advance + (k === chars.length - 1 ? pad : 0),
          y0: b.top - pad, y1: b.bottom + pad});
      } else {
        g.fillText(ch, cx, baseline);
      }
    });
  });
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (gilded) {
    const gold = gild(img, size, styles[0].color);
    return {img: gold, g: gold.getContext('2d', {willReadFrequently: true}), x: x0, y: y0, w, h, letters};
  }
  return {img, g, x: x0, y: y0, w, h, letters};
}

// Glyphs turning into letters: each letter, a random while after it has
// formed, swaps cell by cell (along a ragged front) from its glyph to the
// English letter, shedding a little dust.
function letterOf(glyph) {
  return glyph.which || (glyph.which = letterGrid(glyph));
}
// Which letter a page spot belongs to, found through a coarse grid of the
// letters' boxes rather than by trying every letter.
function letterGrid(glyph) {
  const S = 24, grid = new Map();
  glyph.letters.forEach((L, i) => {
    for (let gx = Math.floor(L.x0 / S); gx <= Math.floor(L.x1 / S); gx++) {
      for (let gy = Math.floor(L.y0 / S); gy <= Math.floor(L.y1 / S); gy++) {
        const k = gx * 65536 + gy;
        (grid.get(k) || grid.set(k, []).get(k)).push(i);
      }
    }
  });
  return (px, py) => {
    const near = grid.get(Math.floor(px / S) * 65536 + Math.floor(py / S));
    if (!near) return -1;
    let best = -1, d0 = Infinity;
    for (const i of near) {
      const L = glyph.letters[i];
      if (px < L.x0 || px >= L.x1 || py < L.y0 || py >= L.y1) continue;
      const d = Math.abs(py - (L.y0 + L.y1) / 2);
      if (d < d0) { d0 = d; best = i; }
    }
    return best;
  };
}
// Retime a glyph build to a chant's notes (seconds): glyphs, in the order
// the dust would bring them, are shared out over the notes, so each note
// lands at least one; each glyph forms quickly on the attack of its note.
// With fewer glyphs than notes, the biggest glyphs form in parts.
function* beatSteps(glyph, cells, notes) {
  if (!notes?.length) return;
  const which = letterOf(glyph);
  const centre = glyph.letters.map(L => [(L.x0 + L.x1) / 2, (L.y0 + L.y1) / 2]);
  let units = glyph.letters.map(() => []);
  for (const cell of cells) {
    let i = which(cell.pageX, cell.pageY);
    if (i < 0) {   // glow around a letter: goes with the nearest one
      let near = Infinity;
      centre.forEach(([x, y], j) => { const d = (x - cell.pageX) ** 2 + (y - cell.pageY) ** 2; if (d < near) { near = d; i = j; } });
    }
    units[i].push(cell);
    if (!(cells.length & 511)) yield;
  }
  yield;
  units = units.filter(u => u.length);
  for (const u of units) u.sort((p, q) => p.t - q.t);
  while (units.length < notes.length) {
    let big = 0;
    units.forEach((u, i) => { if (u.length > units[big].length) big = i; });
    if (units[big].length < 16) break;
    const u = units[big];
    units.splice(big, 1, u.slice(0, u.length >> 1), u.slice(u.length >> 1));
  }
  const when = u => u[u.length >> 1].t;   // the dust's own order, word patches and all
  units.sort((p, q) => when(p) - when(q));
  const step = units.length >= notes.length ? notes.length / units.length : 1;
  units.forEach((u, k) => {
    const note = notes[Math.min(notes.length - 1, Math.floor(k * step))];
    u.forEach((cell, r) => { cell.t = note + 0.2 * r / u.length + Math.random() * 0.03; });
  });
}

function* morphSteps(glyph, latin, cells, wind, after) {
  const {img} = glyph;
  const ga = glyph.g.getImageData(0, 0, img.width, img.height).data;
  const la = latin.g.getImageData(0, 0, img.width, img.height).data;
  const c = Math.max(1, Math.round(1.6 * dpr));
  // when each letter has fully formed
  const formed = glyph.letters.map(() => 0);
  const which = letterOf(glyph);
  for (const cell of cells) {
    const i = which(cell.pageX, cell.pageY);
    if (i >= 0) formed[i] = Math.max(formed[i], cell.t);
  }
  yield;
  // after a chant, only once it has ended; otherwise soon after each glyph forms
  const at = formed.map(f => after != null ? Math.max(f, after) + 0.2 + Math.random() * 1.4 : f + 0.15 + Math.random() * 2.2);
  const events = [];
  for (let y = 0; y < img.height; y += c) {
    for (let x = 0; x < img.width; x += c) {
      const px = Math.min(img.width - 1, x + (c >> 1)), py = Math.min(img.height - 1, y + (c >> 1));
      const p = (py * img.width + px) * 4 + 3;
      if (ga[p] < 6 && la[p] < 6) continue;
      const pageX = glyph.x + (x + c / 2) / dpr, pageY = glyph.y + (y + c / 2) / dpr;
      const i = which(pageX, pageY);
      if (i < 0) continue;
      events.push({x, y, c, a: ga[p], pageX, pageY, t: at[i] + 0.35 * ragged(pageX * 3, pageY * 3, wind.seed + 41)});
    }
    yield;
  }
  yield;
  events.sort((p, q) => p.t - q.t);
  return events;
}

// One step of a loose grain on the current.
function step(g, dt) {
  g.age += dt;
  g.vx += (g.push + Math.sin(g.y * 0.03 + g.age * 2.3 + g.phase) * g.swirl * 3) * dt;
  g.vy += (-g.lift + Math.cos(g.x * 0.025 + g.age * 1.7 + g.phase) * g.swirl * 2) * dt;
  g.vx *= 1 - 0.6 * dt;
  g.vy *= 1 - 0.6 * dt;
  g.x += g.vx * dt;
  g.y += g.vy * dt;
  g.angle += g.spin * dt;
}

// ---------- each frame ----------
function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 1;   // the copies are drawn whole, not at the last grain's alpha

  // copies: erode or build, then draw
  let kept = 0;
  for (const job of jobs) {
    job.age = job.clock ? job.clock() : job.age + dt;   // a chant's clock, when in time with one
    const {copy, cells} = job;
    if (job.mode === 'out') {
      while (job.next < cells.length && cells[job.next].t <= job.age) {
        const cell = cells[job.next++];
        copy.g.clearRect(cell.x, cell.y, cell.c, cell.c);
        if (cell.a > 50 && Math.random() < job.share) addGrain(loose(cell.pageX, cell.pageY, job.wind, cell.a));
      }
      if (job.next < cells.length) {
        ctx.drawImage(copy.img, copy.x * dpr, copy.y * dpr);
        jobs[kept++] = job;
      }
    } else {
      if (job.cancelled || !job.elements.every(e => e.isConnected)) { if (!job.cancelled) job.cancel(); job.cancelled = true; continue; }
      if (job.hold && job.shownOnce) { ctx.drawImage(job.build, job.copy.x * dpr, job.copy.y * dpr); jobs[kept++] = job; continue; }
      let changed = false;
      while (job.next < cells.length && cells[job.next].t <= job.age) {
        const cell = cells[job.next++];
        job.bg.drawImage(job.src || copy.img, cell.x, cell.y, cell.c, cell.c, cell.x, cell.y, cell.c, cell.c);
        if (job.fresh) {
          job.fresh.getContext('2d').drawImage(job.src, cell.x, cell.y, cell.c, cell.c, cell.x / GS, cell.y / GS, cell.c / GS, cell.c / GS);
          job.freshUntil = job.age + 1.6;
        }
        changed = true;
      }
      // then, glyph by glyph, into English letters
      if (job.morph) {
        while (job.m < job.morph.length && job.morph[job.m].t <= job.age) {
          const e = job.morph[job.m++];
          job.bg.clearRect(e.x, e.y, e.c, e.c);
          job.bg.drawImage(job.latinSrc || job.latin.img, e.x, e.y, e.c, e.c, e.x, e.y, e.c, e.c);
          changed = true;
          if (e.a > 50 && Math.random() < job.share) addGrain(loose(e.pageX, e.pageY, job.wind, e.a * 0.8));
        }
      }
      const finished = job.next >= cells.length && (!job.morph || job.m >= job.morph.length);
      if (finished && job.shownOnce && !job.hold) continue;
      if (job.glow) {
        // the glow follows the faces, at most 20 times a second (and once more at the end)
        if (changed) job.glowDirty = true;
        if (job.glowDirty && (job.age - job.glowAt > 0.05 || finished)) {
          glowAround(job.glow, job.build, job.u);
          job.glowAt = job.age; job.glowDirty = false;
        }
        if (finished && job.hold) {   // held from now on: glow and faces as one picture
          const whole = document.createElement('canvas');
          whole.width = job.build.width; whole.height = job.build.height;
          const g = whole.getContext('2d');
          g.drawImage(job.glow, 0, 0, whole.width, whole.height);
          g.drawImage(job.build, 0, 0);
          job.build = whole; job.bg = g; job.glow = null;
        } else {
          ctx.drawImage(job.glow, copy.x * dpr, copy.y * dpr, job.build.width, job.build.height);
        }
      }
      ctx.drawImage(job.build, copy.x * dpr, copy.y * dpr);
      if (job.fresh && job.age < job.freshUntil) flareOf(job, ctx);
      // once complete, hand over to the page's own text, one frame later
      if (finished && !job.shownOnce) { job.done(); job.shownOnce = true; }
      jobs[kept++] = job;
    }
  }
  jobs.length = kept;

  // grains
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  let alive = 0;
  for (const g of grains) {
    if (g.mode === 1) {
      if (g.age + dt > g.life) continue;
      step(g, dt);
      const k = g.age / g.life;
      const fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
      draw(g, Math.min(SHADES - 1, (k * 1.5 * SHADES) | 0), fade * g.alpha);
    } else {
      g.clock = g.job.clock ? g.job.clock() : g.clock + dt;
      if (g.clock >= g.until || g.job.cancelled) continue;
      if (g.clock < g.from) { grains[alive++] = g; continue; }
      // how far into its flight it would be, in the fade-out
      const flown = Math.min(g.life, (g.until - g.clock) * SPEED);
      const f = (flown / g.life) * (PATH - 1), i = Math.min(PATH - 2, f | 0), r = f - i;
      g.x = g.path[i * 2] + (g.path[i * 2 + 2] - g.path[i * 2]) * r;
      g.y = g.path[i * 2 + 1] + (g.path[i * 2 + 3] - g.path[i * 2 + 1]) * r;
      g.angle = g.spin * flown;
      const k = flown / g.life;
      const fade = k < 0.45 ? 1 : 1 - (k - 0.45) / 0.55;
      draw(g, Math.min(SHADES - 1, (k * 1.5 * SHADES) | 0), fade * g.alpha);
    }
    grains[alive++] = g;
  }
  grains.length = alive;

  if (jobs.length || grains.length) requestAnimationFrame(frame);
  else {
    running = false;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function draw(g, shade, alpha) {
  if (alpha <= 0.01) return;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = palette[g.gold][shade];
  if (g.flake) {
    // a small tumbling flake: a thin quad seen edge-on as it turns
    const w = g.size, h = g.size * (0.25 + 0.75 * Math.abs(Math.cos(g.angle)));
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle * 0.6);
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  } else {
    ctx.fillRect(g.x - g.size / 2, g.y - g.size / 2, g.size, g.size);
  }
}

// ---------- the page's text ----------
// Where the element's text itself sits: an element can be wider than its
// text (the loading figure spans the screen, centred), so measure the text.
const range = document.createRange();
function textBox(element) {
  range.selectNodeContents(element);
  return range.getBoundingClientRect();
}
function hide(element) {
  element.style.transition = 'none';
  element.style.opacity = '0';
}

export const ready = Promise.all([
  document.fonts?.load?.('600 30px Cinzel'),
]).catch(() => {});
