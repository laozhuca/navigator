// Two small veiled figures stand outside the tank, in front of the frame's lower corners (the left one
// mirrored, so both face inward), far smaller than the creature. Her clip carries its own cut-out: colour above, coverage below (white = her);
// a tiny WebGL pass joins the two.
// She has a set of short clips that all start and end on the same still, front-facing pose,
// so one can follow another at random without a jump. Every clip is downloaded whole in the background
// (one at a time, so the creature's model still loads first), and she only ever switches to a clip that
// is fully in memory with its first frame decoded; until more arrive she repeats one she has.

const CLIPS = 23;            // servant/s00.mp4 (blinks only, calm) .. s22.mp4 (head turns, glances, veil)
const clipUrl = (i) => `./servant/s${String(i).padStart(2, '0')}.mp4?v=2`;
const blobs = new Array(CLIPS).fill(null);       // object URLs of clips held in memory
const loaded = () => blobs.flatMap((u, i) => (u ? [i] : []));
async function fetchClip(i) {
  for (let attempt = 0; attempt < 3 && !blobs[i]; attempt++) {
    try {
      const r = await fetch(clipUrl(i));
      if (r.ok) blobs[i] = URL.createObjectURL(await r.blob());
    } catch (e) { await new Promise((ok) => setTimeout(ok, 2000)); }
  }
}
// the calm blinking clip first, then the rest in random order, one after another
const order = [0, ...Array.from({length: CLIPS - 1}, (_, k) => k + 1).sort(() => Math.random() - 0.5)];
const firstClip = fetchClip(0);
const fetchRest = async () => { for (const i of order.slice(1)) await fetchClip(i); };
if (document.readyState === 'complete') setTimeout(fetchRest, 1500);
else addEventListener('load', () => setTimeout(fetchRest, 1500), {once: true});

const playing = new Set();    // clips either figure is showing now, so they don't mirror each other
function pick(current) {
  // the calm blinking clip comes up about a third of the time; never the same clip twice running (once there is a choice)
  const have = loaded().filter((i) => i !== current && !playing.has(i));
  if (!have.length) return current;
  const others = have.filter((i) => i !== 0);
  if (have.includes(0) && (Math.random() < 0.33 || !others.length)) return 0;
  return others[Math.floor(Math.random() * others.length)];
}
const makeVideo = () => {
  const v = document.createElement('video');
  Object.assign(v, {muted: true, playsInline: true, preload: 'auto'});
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  return v;
};
function figure(id, mirrored, startAt) {
  const canvas = document.createElement('canvas');
  canvas.id = id; canvas.className = 'servant';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  let current = 0;
  let video = makeVideo(), next = makeVideo();
  let nextClip = -1, nextReady = false;
  // load a clip into the waiting player and decode its first frame, so the switch is instant
  function prepareNext() {
    nextClip = pick(current); nextReady = false;
    const v = next, clip = nextClip;
    v.src = blobs[clip]; v.load();
    v.addEventListener('loadeddata', () => {
      if (v !== next || clip !== nextClip) return;
      // Safari decodes nothing until a video has played: play for an instant, then hold the first frame
      v.play().then(() => { v.pause(); v.currentTime = 0; }).catch(() => {}).finally(() => { if (v === next) nextReady = true; });
    }, {once: true});
  }

  const gl = canvas.getContext('webgl', {premultipliedAlpha: true, alpha: true});
  if (gl) {
    const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl.VERTEX_SHADER,
      'attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }'));
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `precision mediump float;
      varying vec2 uv; uniform sampler2D clip; uniform float mirror;
      // the canvas is wider than she is: 15% spare on each side, room for her shadow
      const vec2 SPAN = vec2(1.3, 1.), PAD = vec2(.15, 0.);
      float coverage(vec2 f) {           // her cut-out at figure coordinates f, nothing outside her frame
        float inside = step(0., f.x) * step(f.x, 1.) * step(0., f.y) * step(f.y, 1.);
        return inside * smoothstep(.06, .94, texture2D(clip, vec2(f.x, .5 + clamp(f.y, 0., 1.) * .499)).g);
      }
      void main() {
        vec2 f = vec2(mix(uv.x, 1. - uv.x, mirror), uv.y) * SPAN - PAD;
        float a = coverage(f);
        vec3 c = texture2D(clip, vec2(clamp(f.x, 0., 1.), clamp(f.y, 0., 1.) * .5)).rgb;
        c *= vec3(1., .96, .9);   // the same warm light as the room
        // she stands almost in darkness; one soft spotlight falls across her eyes
        vec2 d = (f - vec2(.54, .42)) / vec2(.19, .07);
        float spot = exp(-1.4 * dot(d, d));
        // and a bigger, softer, dimmer pool of light over her body
        vec2 b = (f - vec2(.52, .74)) / vec2(.42, .36);
        float body = exp(-1.2 * dot(b, b));
        c *= .1 + 1.15 * spot + .38 * body;
        // her shadow on the wall behind: thrown to the side and well below her head; soft at the edges
        vec2 sf = f - vec2(.09, .12);
        float sh = 0.;
        for (int i = 0; i < 12; i++) {
          float ang = float(i) * 2.39996, rad = .028 * sqrt((float(i) + .5) / 12.);
          sh += coverage(sf + rad * vec2(cos(ang), sin(ang)));
        }
        sh = sh / 12. * .82;
        gl_FragColor = vec4(c * a, a + sh * (1. - a));
      }`));
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.uniform1f(gl.getUniformLocation(program, 'mirror'), mirrored ? 1 : 0);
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
    firstClip.then(() => {
      video.src = blobs[0] || clipUrl(0);
      video.addEventListener('loadeddata', () => { video.currentTime = startAt; size(); draw(); play(); }, {once: true});
    });
  
    // when a clip ends, the prepared one takes over at once; if none is ready yet, the same clip plays again
    const onEnded = (e) => {
      if (e.target !== video) return;
      if (nextReady) {
        const done = video;
        video = next; playing.delete(current); current = nextClip; playing.add(current);
        video.currentTime = 0;
        next = done;
      } else video.currentTime = 0;
      play();
      if (loaded().length) prepareNext();
    };
    video.addEventListener('ended', onEnded);
    next.addEventListener('ended', onEnded);
    // the first other clip to arrive is made ready behind the one playing
    const waitForMore = setInterval(() => { if (!nextReady && loaded().some((i) => i !== current && !playing.has(i))) { prepareNext(); clearInterval(waitForMore); } }, 500);
  
    // watchdog: if playback ever stalls, nudge it; if it stays stuck, move on to the next clip
    let lastTime = -1, stuckFor = 0;
    setInterval(() => {
      if (document.hidden || !video.src) return;
      if (!video.paused && video.currentTime !== lastTime) { lastTime = video.currentTime; stuckFor = 0; return; }
      stuckFor++;
      if (video.paused) { play(); return; }      // refused to start (e.g. Low Power Mode): just keep asking
      if (stuckFor === 2) play();
      if (stuckFor >= 4) { stuckFor = 0; onEnded({target: video}); }   // playing but frozen: move on
    }, 500);
  
    // iPhones in Low Power Mode refuse to start a video on their own: start it on the first touch
    function play() { video.play().catch(() => {}); }
    for (const event of ['pointerdown', 'touchend', 'keydown']) addEventListener(event, play, {once: true, passive: true});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) play(); });
  }
}

figure('servant', false, 0);
figure('servant-left', true, 4);   // starts mid-way through the blinking clip, out of step with the other
