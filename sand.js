// Gold sand for the text: words gather out of drifting grains, and when they
// go they crumble back into sand that the water carries off.
//
//   gather(element)        grains fly in and settle into the element's text
//   scatter(elements)      the elements crumble, left to right, into grains
//   gatherAt / scatterAt   the same for text drawn at a given place (the input)

const canvas = document.createElement('canvas');
canvas.id = 'sand';
canvas.setAttribute('aria-hidden', 'true');
document.body.append(canvas);
const ctx = canvas.getContext('2d');
const still = matchMedia('(prefers-reduced-motion: reduce)');

const GOLD = ['#f6dc8c', '#e8c068', '#d6a64a', '#b9852f', '#fff0b8'];
const grains = [];
const MAX = 14000;
let dpr = 1, width = 0, height = 0, running = false, last = 0;

function resize() {
  dpr = Math.min(devicePixelRatio || 1, 2);
  width = innerWidth;
  height = innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
}
addEventListener('resize', resize);
resize();

// ---------- reading the shape of text ----------
const paper = document.createElement('canvas');
const pen = paper.getContext('2d', {willReadFrequently: true});

function fontOf(style) {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
}

// Points (in page pixels) inside the glyphs of `text`, drawn with `style`
// with its line box starting at (left, top), or, given `middle`, with the
// line centred on that height (as text sits in an input).
function shape(text, left, top, style, middle = false) {
  if (!text.trim()) return [];
  const size = parseFloat(style.fontSize) || 20;
  pen.font = fontOf(style);
  if ('letterSpacing' in pen) pen.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  const m = pen.measureText(text);
  const ascent = m.fontBoundingBoxAscent ?? size * 0.9;
  const descent = m.fontBoundingBoxDescent ?? size * 0.3;
  if (middle) top -= (ascent + descent) / 2;
  const pad = 4;
  const w = Math.ceil(m.width + pad * 2 + size * 0.2), h = Math.ceil(ascent + descent + pad * 2);
  if (w < 1 || h < 1) return [];
  paper.width = w;
  paper.height = h;
  pen.font = fontOf(style);
  if ('letterSpacing' in pen) pen.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
  pen.fillStyle = '#fff';
  pen.textBaseline = 'alphabetic';
  pen.fillText(text, pad, pad + ascent);
  const data = pen.getImageData(0, 0, w, h).data;
  const step = Math.max(1.5, size / 15);
  const points = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const jx = x + Math.random() * step, jy = y + Math.random() * step;
      const i = ((jy | 0) * w + (jx | 0)) * 4 + 3;
      if (data[i] > 110) points.push([left - pad + jx, top - pad + jy]);
    }
  }
  return points;
}

function shapeOf(element) {
  const box = element.getBoundingClientRect();
  if (!box.width) return [];
  return shape(element.textContent, box.left, box.top, getComputedStyle(element));
}

// ---------- grains ----------
function grain(x, y) {
  return {x, y, sx: x, sy: y, tx: x, ty: y, vx: 0, vy: 0, age: 0, delay: 0, life: 1, mode: 0,
    size: 0.7 + Math.random() * 1.1, color: GOLD[(Math.random() * GOLD.length) | 0], alpha: 0.6 + Math.random() * 0.4};
}

function add(list) {
  const room = MAX - grains.length;
  if (room <= 0) return;
  if (list.length > room) list.length = room;
  grains.push(...list);
  if (!running) {
    running = true;
    last = performance.now();
    requestAnimationFrame(frame);
  }
}

// Grains blow in from the murk to the left and below, and settle into the text.
function gatherPoints(points, duration) {
  if (still.matches) return;
  add(points.map(([x, y]) => {
    const g = grain(x, y);
    const reach = 40 + Math.random() * 110;
    const a = Math.PI * (0.55 + Math.random() * 0.75);   // from the left, a little below
    g.sx = x + Math.cos(a) * reach;
    g.sy = y - Math.sin(a) * reach * 0.6 + 30 * Math.random();
    g.x = g.sx;
    g.y = g.sy;
    g.mode = 0;
    g.delay = Math.random() * duration * 0.35;
    g.life = duration * (0.6 + Math.random() * 0.4);
    return g;
  }));
}

// Grains come loose and drift away on a slow current, sinking as they go.
// `sweep` spreads the crumbling across the width, left to right.
function scatterPoints(points, {from = 0, sweep = 0, span = 1, sink = 1} = {}) {
  if (still.matches) return;
  add(points.map(([x, y]) => {
    const g = grain(x, y);
    g.mode = 1;
    g.delay = from + sweep * ((x - span[0]) / Math.max(1, span[1] - span[0])) + Math.random() * 0.12;
    g.vx = 14 + Math.random() * 46;
    g.vy = -18 + Math.random() * 22;
    g.sink = (20 + Math.random() * 40) * sink;
    g.life = 1.6 + Math.random() * 1.6;
    return g;
  }));
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  let alive = 0;
  for (const g of grains) {
    g.age += dt;
    const t = g.age - g.delay;
    if (t > g.life) continue;
    grains[alive++] = g;
    let fade;
    if (g.mode === 0) {
      if (t < 0) continue;
      const k = Math.min(1, t / (g.life * 0.75));
      const e = 1 - Math.pow(1 - k, 3);
      const swirl = Math.sin(k * Math.PI) * 10;
      g.x = g.sx + (g.tx - g.sx) * e + swirl * Math.sin(g.sy);
      g.y = g.sy + (g.ty - g.sy) * e + swirl * Math.cos(g.sx);
      fade = k < 0.15 ? k / 0.15 : k < 1 ? 1 : 1 - (t - g.life * 0.75) / (g.life * 0.25);
    } else {
      if (t < 0) { draw(g, 1); continue; }
      g.vy += g.sink * dt;
      g.vx *= 1 - 0.25 * dt;
      g.x += (g.vx + Math.sin(g.age * 3 + g.ty) * 12) * dt;
      g.y += g.vy * dt;
      fade = 1 - t / g.life;
    }
    draw(g, fade);
  }
  grains.length = alive;
  if (alive) requestAnimationFrame(frame);
  else {
    running = false;
    ctx.clearRect(0, 0, width, height);
  }
}

function draw(g, fade) {
  ctx.globalAlpha = Math.max(0, fade) * g.alpha;
  ctx.fillStyle = g.color;
  ctx.fillRect(g.x - g.size / 2, g.y - g.size / 2, g.size, g.size);
}

// ---------- the text side ----------
export function gather(element, duration = 1.1) {
  gatherPoints(shapeOf(element), duration);
}

// Crumble the elements, sweeping left to right over `sweep` seconds; each
// element is hidden at the moment its sand comes loose.
export function scatter(elements, {sweep = 0.9, sink = 1} = {}) {
  elements = [...elements].filter(e => e.textContent.trim());
  if (!elements.length) return;
  const boxes = elements.map(e => e.getBoundingClientRect());
  const span = [Math.min(...boxes.map(b => b.left)), Math.max(...boxes.map(b => b.right))];
  elements.forEach((element, i) => {
    const points = shapeOf(element);
    const from = still.matches ? 0 : sweep * ((boxes[i].left - span[0]) / Math.max(1, span[1] - span[0]));
    scatterPoints(points, {sweep, span, sink});
    element.style.transition = 'opacity .35s ease';
    setTimeout(() => { element.style.opacity = '0'; }, from * 1000);
  });
}

// Text drawn in an input: `middle` is the height of the input's centre line.
export function gatherAt(text, left, middle, style, duration = 0.5) {
  gatherPoints(shape(text, left, middle, style, true), duration);
}
export function scatterAt(text, left, middle, style) {
  const points = shape(text, left, middle, style, true);
  if (!points.length) return;
  const xs = points.map(p => p[0]);
  scatterPoints(points, {sweep: 0.2, span: [Math.min(...xs), Math.max(...xs)], sink: 1.4});
}

export const ready = document.fonts?.load?.('600 30px Cinzel').catch(() => {}) ?? Promise.resolve();
