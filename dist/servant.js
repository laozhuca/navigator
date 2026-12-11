// A small veiled figure stands outside the tank, in front of the frame's lower right corner,
// far smaller than the creature. Her clip carries its own cut-out: colour above, coverage below (white = her);
// a tiny WebGL pass joins the two.
// She has a set of short clips that all start and end on the same still, front-facing pose,
// so one can follow another at random without a jump. The next clip is always loaded ahead.

const canvas = document.createElement('canvas');
canvas.id = 'servant';
canvas.setAttribute('aria-hidden', 'true');
document.body.append(canvas);

const CLIPS = 23;            // servant/s00.mp4 (blinks only, calm) .. s22.mp4 (head turns, glances, veil)
const clipUrl = (i) => `./servant/s${String(i).padStart(2, '0')}.mp4?v=1`;
let last = -1;
function pick() {
  // the calm blinking clip comes up about a third of the time; never the same clip twice running
  let i;
  do { i = Math.random() < 0.33 ? 0 : 1 + Math.floor(Math.random() * (CLIPS - 1)); } while (i === last);
  return (last = i);
}
const makeVideo = () => {
  const v = document.createElement('video');
  Object.assign(v, {muted: true, playsInline: true, preload: 'auto'});
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  return v;
};
let video = makeVideo(), next = makeVideo();
video.src = clipUrl(pick());
video.autoplay = true;
next.src = clipUrl(pick());

const gl = canvas.getContext('webgl', {premultipliedAlpha: true, alpha: true});
if (gl) {
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER,
    'attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }'));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `precision mediump float;
    varying vec2 uv; uniform sampler2D clip;
    void main() {
      vec3 c = texture2D(clip, vec2(uv.x, uv.y * .5)).rgb;
      float a = texture2D(clip, vec2(uv.x, .5 + uv.y * .5)).g;
      a = smoothstep(.06, .94, a);
      c *= vec3(1., .96, .9);   // the same warm light as the room
      gl_FragColor = vec4(c * a, a);
    }`));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2), box = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(box.width * dpr));
    canvas.height = Math.max(1, Math.round(box.height * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
    shownClip = null;   // resizing clears the canvas: draw the current frame again
  };
  new ResizeObserver(size).observe(canvas);

  // one steady loop; a frame is uploaded only when the playing clip has moved on
  let shownClip = null, shownTime = -1;
  const draw = () => {
    if (video.readyState >= 2 && (video !== shownClip || video.currentTime !== shownTime)) {
      shownClip = video; shownTime = video.currentTime;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.classList.add('shown');
    }
    requestAnimationFrame(draw);
  };
  video.addEventListener('loadeddata', () => { size(); draw(); }, {once: true});

  // when a clip ends, the one already loaded takes over and another is loaded behind it
  const onEnded = () => {
    const done = video;
    video = next;
    video.play().catch(() => {});
    next = done;
    next.src = clipUrl(pick());
    next.load();
  };
  video.addEventListener('ended', onEnded);
  next.addEventListener('ended', onEnded);

  // iPhones in Low Power Mode refuse to start a video on their own: start it on the first touch
  const play = () => video.play().catch(() => {});
  play();
  for (const event of ['pointerdown', 'touchend', 'keydown']) addEventListener(event, play, {once: true, passive: true});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) play(); });
}
