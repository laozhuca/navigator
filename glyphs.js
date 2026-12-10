// The Navigator's script: an original alphabet of 26 angular glyphs, one
// for each English letter, drawn as strokes in a unit box (x 0..1 left to
// right, y 0..1 top to baseline). [x, y, r] with r is a ring; with r 0, a dot.
export const GLYPHS = {
  a: [[[.5, 0], [.5, 1]], [[.5, .3], [.85, .12]], [[.5, .62], [.85, .44]]],
  b: [[[.15, 0], [.85, 0], [.5, 1], [.15, 0]]],
  c: [[.5, .22, .2], [[.5, .42], [.5, 1]]],
  d: [[[.15, 0], [.85, .33], [.15, .66], [.85, 1]]],
  e: [[[.2, 0], [.2, 1]], [[.8, 0], [.8, 1]], [[.2, .8], [.8, .2]]],
  f: [[[.12, .22], [.32, 0], [.5, 0], [.5, 1], [.88, 1]]],
  g: [[[.5, 0], [.88, .5], [.5, 1], [.12, .5], [.5, 0]]],
  h: [[[.5, 0], [.5, .56]], [.5, .78, .21]],
  i: [[[.5, .28], [.5, 1]], [.5, .06, 0]],
  j: [[[.72, 0], [.72, 1], [.28, 1], [.28, .72]]],
  k: [[[.15, 0], [.15, 1]], [[.85, 0], [.15, .5], [.85, 1]]],
  l: [[[.2, 0], [.2, 1], [.82, .68]]],
  m: [[[.12, 1], [.12, 0], [.88, 0], [.88, 1]], [[.5, 0], [.5, .68]]],
  n: [[.5, .25, .19], [.5, .76, .22]],
  o: [[[.12, .4], [.88, .4]], [[.12, .4], [.12, 1]], [[.88, .4], [.88, 1]], [[.5, .4], [.5, 0]]],
  p: [[[.85, 0], [.15, 0], [.15, .5], [.85, .5], [.85, 1], [.15, 1]]],
  q: [[[.15, .25], [.85, 1]], [[.85, .25], [.15, 1]], [[.12, 0], [.88, 0]]],
  r: [[[.3, 1], [.3, 0], [.86, .25], [.3, .5]]],
  s: [[[.12, 0], [.5, .72], [.88, 0]], [.5, .95, 0]],
  t: [[[.5, 0], [.5, 1]], [.18, .5, 0], [.82, .5, 0]],
  u: [[[.15, 0], [.15, 1], [.85, 1], [.85, 0]]],
  v: [[[.12, .5], [.5, 0], [.88, .5]], [[.5, 0], [.5, 1]], [[.3, .75], [.7, .75]]],
  w: [[[.08, .62], [.29, .3], [.5, .62], [.71, .3], [.92, .62]], [[.5, .62], [.5, 1]]],
  x: [[.5, .5, .3], [[.5, 0], [.5, 1]]],
  y: [[[.5, 1], [.5, .45]], [[.5, .45], [.14, .2]], [[.5, .45], [.86, .2]], [.5, .04, 0]],
  z: [[[.12, .22], [.88, .22]], [[.12, .78], [.88, .78]], [[.5, .22], [.5, .78]]],
};

// Draw the glyph for `letter` in the box from (x, baseline - height) to
// (x + width, baseline), with the context's current stroke and fill.
export function drawGlyph(g, letter, x, baseline, width, height, line) {
  const parts = GLYPHS[letter.toLowerCase()];
  if (!parts) return false;
  const X = u => x + u * width, Y = v => baseline - height + v * height;
  g.lineWidth = line;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const part of parts) {
    g.beginPath();
    if (typeof part[0] === 'number') {
      const [u, v, r] = part;
      if (r) { g.arc(X(u), Y(v), r * height, 0, Math.PI * 2); g.stroke(); }
      else { g.arc(X(u), Y(v), line * 0.8, 0, Math.PI * 2); g.fill(); }
    } else {
      part.forEach(([u, v], i) => (i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v))));
      g.stroke();
    }
  }
  return true;
}

// The Navigator's English capitals: an original monoline alphabet of even
// strokes and round arcs, with small stencil gaps where strokes would meet,
// ball ends on some curves, and a dot at the heart of O and Q. Paths in a
// unit box (x 0..1, y 0..1 top to baseline): ['M', x, y], ['L', x, y],
// ['A', cx, cy, rx, ry, from, to, back] with angles in turns (0 = right,
// 0.25 = down), drawn clockwise unless `back`; ['B', x, y] is a ball.
const M = (x, y) => ['M', x, y], L = (x, y) => ['L', x, y], B = (x, y) => ['B', x, y];
const A = (cx, cy, rx, ry, from, to, back = false) => ['A', cx, cy, rx, ry, from, to, back];
export const LETTERS = {
  a: [[M(.1, 1), L(.45, .06)], [M(.55, .06), L(.9, 1)], [M(.3, .68), L(.7, .68)]],
  b: [[M(.14, 0), L(.14, 1)], [M(.3, 0), L(.58, 0), A(.58, .25, .26, .25, -.25, .25), L(.3, .5)],
      [M(.3, .5), L(.6, .5), A(.6, .75, .28, .25, -.25, .25), L(.3, 1)]],
  c: [[A(.55, .5, .42, .5, .12, .88)], B(.55 + .42 * Math.cos(.12 * 6.283), .5 + .5 * Math.sin(.12 * 6.283)),
      B(.55 + .42 * Math.cos(.88 * 6.283), .5 + .5 * Math.sin(.88 * 6.283))],
  d: [[M(.14, 0), L(.14, 1)], [M(.3, 0), L(.42, 0), A(.42, .5, .46, .5, -.25, .25), L(.3, 1)]],
  e: [[M(.14, 0), L(.14, 1)], [M(.3, 0), L(.88, 0)], [M(.3, .5), L(.72, .5)], [M(.3, 1), L(.88, 1)]],
  f: [[M(.14, 0), L(.14, 1)], [M(.3, 0), L(.88, 0)], [M(.3, .5), L(.72, .5)]],
  g: [[A(.52, .5, .42, .5, .05, .88)], [M(.56, .56), L(.94, .56)],
      B(.52 + .42 * Math.cos(.88 * 6.283), .5 + .5 * Math.sin(.88 * 6.283))],
  h: [[M(.14, 0), L(.14, 1)], [M(.86, 0), L(.86, 1)], [M(.3, .5), L(.7, .5)]],
  i: [[M(.5, .16), L(.5, .84)], B(.5, 0), B(.5, 1)],
  j: [[M(.72, 0), L(.72, .66), A(.46, .66, .26, .34, 0, .5)], B(.2, .66)],
  k: [[M(.14, 0), L(.14, 1)], [M(.86, 0), L(.34, .5), L(.86, 1)]],
  l: [[M(.14, 0), L(.14, 1)], [M(.3, 1), L(.86, 1)]],
  m: [[M(.08, 1), L(.08, 0)], [M(.24, 0), L(.5, .58), L(.76, 0)], [M(.92, 0), L(.92, 1)]],
  n: [[M(.14, 1), L(.14, 0)], [M(.3, 0), L(.7, 1)], [M(.86, 1), L(.86, 0)]],
  o: [[A(.5, .5, .44, .5, 0, 1)], B(.5, .5)],
  p: [[M(.14, 0), L(.14, 1)], [M(.3, 0), L(.56, 0), A(.56, .27, .3, .27, -.25, .25), L(.3, .54)]],
  q: [[A(.5, .5, .44, .5, 0, 1)], B(.5, .5), [M(.64, .72), L(.96, 1.02)]],
  r: [[M(.14, 0), L(.14, 1)], [M(.3, 0), L(.56, 0), A(.56, .27, .3, .27, -.25, .25), L(.3, .54)], [M(.52, .54), L(.88, 1)]],
  s: [[A(.5, .26, .36, .26, .25, .9)], [A(.5, .74, .36, .26, .75, 1.4)],
      B(.5 + .36 * Math.cos(.9 * 6.283), .26 + .26 * Math.sin(.9 * 6.283)), B(.5 + .36 * Math.cos(1.4 * 6.283), .74 + .26 * Math.sin(1.4 * 6.283))],
  t: [[M(.08, 0), L(.92, 0)], [M(.5, .16), L(.5, 1)]],
  u: [[M(.14, 0), L(.14, .55), A(.5, .55, .36, .45, .5, 0, true), L(.86, 0)]],
  v: [[M(.08, 0), L(.5, 1), L(.92, 0)]],
  w: [[M(.04, 0), L(.26, 1), L(.5, .36), L(.74, 1), L(.96, 0)]],
  x: [[M(.12, 0), L(.88, 1)], [M(.88, 0), L(.12, 1)]],
  y: [[M(.1, 0), L(.5, .5), L(.9, 0)], [M(.5, .62), L(.5, 1)]],
  z: [[M(.1, 0), L(.9, 0), L(.1, 1), L(.9, 1)]],
};

export function drawLetter(g, letter, x, baseline, width, height, line) {
  const parts = LETTERS[letter.toLowerCase()];
  if (!parts) return false;
  const X = u => x + u * width, Y = v => baseline - height + v * height;
  g.lineWidth = line;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const part of parts) {
    if (part[0] === 'B') {
      g.beginPath();
      g.arc(X(part[1]), Y(part[2]), line * 0.95, 0, Math.PI * 2);
      g.fill();
      continue;
    }
    g.beginPath();
    for (const [op, ...v] of part) {
      if (op === 'M') g.moveTo(X(v[0]), Y(v[1]));
      else if (op === 'L') g.lineTo(X(v[0]), Y(v[1]));
      else g.ellipse(X(v[0]), Y(v[1]), v[2] * width, v[3] * height, 0, v[4] * Math.PI * 2, v[5] * Math.PI * 2, v[6]);
    }
    g.stroke();
  }
  return true;
}
