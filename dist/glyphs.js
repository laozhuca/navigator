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

