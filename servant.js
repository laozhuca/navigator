// A small veiled figure keeps watch in the lower right of the window, far smaller than the
// creature. Her clip carries its own cut-out: colour above, coverage below (white = her);
// a tiny WebGL pass joins the two and hazes her into the murky water.

const canvas = document.createElement('canvas');
canvas.id = 'servant';
canvas.setAttribute('aria-hidden', 'true');
document.body.append(canvas);

const video = document.createElement('video');
Object.assign(video, {muted: true, loop: true, playsInline: true, autoplay: true, preload: 'auto'});
video.setAttribute('muted', '');
video.setAttribute('playsinline', '');
video.src = './servant/idle.mp4?v=1';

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
      // seen through murky water: dimmer, browner, softest at the bottom where the sill hides her
      c = mix(c * vec3(.92, .84, .7), vec3(.18, .12, .06), .22);
      a *= smoothstep(1., .9, uv.y) * .96;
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
  };
  new ResizeObserver(size).observe(canvas);

  const draw = () => {
    if (video.readyState >= 2) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      canvas.classList.add('shown');
    }
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw); else requestAnimationFrame(draw);
  };
  video.addEventListener('loadeddata', () => { size(); draw(); }, {once: true});

  // iPhones in Low Power Mode refuse to start a video on their own: start it on the first touch
  const play = () => video.play().catch(() => {});
  play();
  for (const event of ['pointerdown', 'touchend', 'keydown']) addEventListener(event, play, {once: true, passive: true});
  document.addEventListener('visibilitychange', () => { if (!document.hidden) play(); });
}
