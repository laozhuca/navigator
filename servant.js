// Two small veiled figures stand outside the tank, in front of the frame's lower corners (the left one
// mirrored, so both face inward), far smaller than the creature. Each clip carries its own cut-out:
// colour above, coverage below (white = her); a tiny WebGL pass joins the two.
// Their idle clips all start and end on the same still, front-facing pose, so one can follow another at
// random without a jump. A clip is fetched only when a figure is about to play it, but always whole, and she
// only switches to it once it is fully in memory with its first frame decoded (until then she repeats the one
// she has), so she never stalls mid-clip. Only the clips in use or next up are kept in memory, plus the two
// spoken lines, so a click is answered at once.
// They also keep the sound: click either one and she says "silence" (sound off) or "you may speak" (sound on).
//
// On iPhone and iPad they are not drawn by the page at all: the clips come ready cut out and lit (HEVC
// video with transparency, in servant/hevc/) and Safari plays them itself, so they keep a steady 30 frames
// a second however busy the water behind them is. The page first checks that the transparency really
// works there; if it does not, they are drawn as everywhere else.
import {muted, setMuted} from './sound.js?v=6';

const CLIPS = 23;            // servant/s01.mp4 .. s22.mp4 (head turns, glances, veil)
// (s00, meant to be a calm blinking clip, is left out: it never moves, so she seemed stuck while it played)
const FIRST = 1;             // the clip both start on
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// iPhone and iPad keep to five clips (a mix of still and lively ones), all held in memory once fetched
const POOL = apple ? [1, 3, 9, 13, 18] : Array.from({length: CLIPS - 1}, (_, i) => i + 1);
let native = false;          // set once see-through video is known to work here
let reelUrl = null;          // see-through only: the five clips joined into one looping video (servant/hevc/reel.mp4)
const REEL_CLIP = 5;         // seconds each clip takes in the reel; each starts on the neutral pose
const name = (i) => `s${String(i).padStart(2, '0')}`;
const hevcUrl = (n) => `./servant/hevc/${n}.mp4?v=3`;
const clipUrl = (i) => native ? hevcUrl(name(i)) : `./servant/${name(i)}.mp4?v=3`;
const voiceUrl = (k) => native ? hevcUrl(k) : `./servant/${k}.mp4?v=3`;
const voices = {silence: null, speak: null};
async function fetchUrl(url) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url);
      if (r.ok) return URL.createObjectURL(await r.blob());
    } catch (e) { await new Promise((ok) => setTimeout(ok, 2000)); }
  }
  return null;
}
// clips held in memory: clip number -> object URL (a promise while it downloads)
const cache = new Map();
const MAX_CLIPS = 5;          // two figures, each playing one and holding the next, and one spare
const figures = [];
function getClip(i) {
  if (!cache.has(i)) {
    const p = fetchUrl(clipUrl(i)).then((url) => { if (!url) cache.delete(i); else cache.set(i, url); trim(); return url; });
    cache.set(i, p);
  }
  return Promise.resolve(cache.get(i));
}
// let go of clips no figure is playing or about to play, oldest first
function trim() {
  const held = new Set(figures.flatMap((f) => f.holds()));
  for (const [i, url] of cache) {
    if (cache.size <= MAX_CLIPS) break;
    if (held.has(i) || typeof url !== 'string') continue;
    cache.delete(i); URL.revokeObjectURL(url);
  }
}
// the spoken lines are small and wanted at once when clicked: fetch them as soon as the page has loaded
const fetchVoices = async () => { for (const k of ['silence', 'speak']) voices[k] = voices[k] || await fetchUrl(voiceUrl(k)); };

// the neutral pose every clip starts and ends on, shown while the page is in the background:
// stacked colour and cut-out like the clips, or for see-through video a picture already cut out and lit
const stillImage = new Image();

const playing = new Set();    // clips either figure is showing now, so they don't mirror each other
function pick(current) {
  // any clip at random, but never the same one twice running, nor the one the other figure is showing
  const have = POOL.filter((i) => i !== current && !playing.has(i));
  return have[Math.floor(Math.random() * have.length)];
}
const makeVideo = () => {
  const v = document.createElement('video');
  Object.assign(v, {muted: true, playsInline: true, preload: 'auto'});
  v.setAttribute('muted', ''); v.setAttribute('playsinline', '');
  return v;
};

// Does see-through video work here? Its first clip is decoded and a frame drawn at a quarter size:
// the corner must come out clear and her body solid (where the transparency is dropped, the corner is black).
async function seeThrough() {
  if (!apple || !makeVideo().canPlayType('video/mp4; codecs="hvc1"')) return false;
  const url = await fetchUrl(hevcUrl('reel'));
  if (!url) return false;
  const v = makeVideo();
  const ok = await new Promise((resolve) => {
    const give = setTimeout(() => resolve(false), 6000);
    const done = (r) => { clearTimeout(give); resolve(r); };
    v.addEventListener('loadeddata', () => {
      v.play().then(() => v.pause()).catch(() => {}).finally(() => {
        try {
          const c = document.createElement('canvas');
          c.width = 116; c.height = 122;
          const g = c.getContext('2d', {willReadFrequently: true});
          g.drawImage(v, 0, 0, c.width, c.height);
          const corner = g.getImageData(0, 0, 8, 8).data, body = g.getImageData(56, 92, 6, 6).data;
          let clear = 0, solid = 0;
          for (let i = 3; i < corner.length; i += 4) clear = Math.max(clear, corner[i]);
          for (let i = 3; i < body.length; i += 4) solid = Math.max(solid, body[i]);
          done(clear < 24 && solid > 200);
        } catch (e) { done(false); }
      });
    }, {once: true});
    v.addEventListener('error', () => done(false), {once: true});
    v.src = url; v.load();
  });
  v.removeAttribute('src'); v.load();
  if (ok) reelUrl = url; else URL.revokeObjectURL(url);
  return ok;
}

// The figure is a little wider than she is (15% spare on each side); x and y here are in her own frame, 0..1.
const SPAN_X = 1.3, PAD_X = 0.15;
// Between clips she often stands still in her neutral pose for a while before moving again:
// 7 times in 10, for 2 to 7 seconds
const holdFor = () => (Math.random() < 0.7 ? 2000 + Math.random() * 5000 : 0);
const FADE = 300;             // ms a blend between two clips (or into her resting pose) takes
let speaking = false;

// ---------- two ways of putting her on the page ----------
// Both are told the same few things: `cut` (the player in view changed: show it, no blend), `blend`
// (blend from what is shown into the player in view, from its first frame), `rest` (blend into the
// still pose) and `wake` (leave the still pose: the next clip is then blended in).

// Drawn: one canvas; a WebGL pass joins colour and cut-out, lights her, and blends between clips.
function drawnScreen(el, mirrored, current) {
  const gl = el.getContext('webgl', {premultipliedAlpha: true, alpha: true});
  if (!gl) return null;
  const shader = (type, text) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); return s; };
  const program = gl.createProgram();
  gl.attachShader(program, shader(gl.VERTEX_SHADER,
    'attribute vec2 p; varying vec2 uv; void main() { uv = vec2(p.x * .5 + .5, .5 - p.y * .5); gl_Position = vec4(p, 0., 1.); }'));
  gl.attachShader(program, shader(gl.FRAGMENT_SHADER, `precision mediump float;
    varying vec2 uv; uniform sampler2D clip, previous; uniform float mirror, fade;
    vec4 shade(sampler2D t, vec2 f) {
      float inside = step(0., f.x) * step(f.x, 1.);
      float a = inside * smoothstep(.06, .94, texture2D(t, vec2(f.x, .5 + f.y * .499)).g);
      vec3 c = texture2D(t, vec2(clamp(f.x, 0., 1.), f.y * .5)).rgb;
      c *= vec3(1., .96, .9);   // the same warm light as the room
      // she stands almost in darkness, in one big, soft, dim pool of light over her body
      // (the same light is baked into the see-through clips in servant/hevc/)
      vec2 b = (f - vec2(.52, .74)) / vec2(.42, .36);
      float body = exp(-1.2 * dot(b, b));
      c *= .1 + .38 * body;
      return vec4(c * a, a);
    }
    void main() {
      vec2 f = vec2(mix(uv.x, 1. - uv.x, mirror) * ${SPAN_X.toFixed(2)} - ${PAD_X.toFixed(2)}, uv.y);
      // when she breaks off one clip for another, the two blend for a moment instead of jumping
      gl_FragColor = fade < 1. ? mix(shade(previous, f), shade(clip, f), fade) : shade(clip, f);
    }`));
  gl.linkProgram(program);
  gl.useProgram(program);
  gl.uniform1f(gl.getUniformLocation(program, 'mirror'), mirrored ? 1 : 0);
  gl.uniform1i(gl.getUniformLocation(program, 'clip'), 0);
  gl.uniform1i(gl.getUniformLocation(program, 'previous'), 1);
  const fadeAt = gl.getUniformLocation(program, 'fade');
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const texture = () => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array(3));
    return t;
  };
  // video frames go into frontTex (alternating between two); prevTex is what a blend starts from
  const texA = texture(), texB = texture(), stillTex = texture();
  let frontTex = texA, prevTex = texB;
  let still = false, stillReady = false, needsDraw = false, started = false;
  const loadStill = () => {
    gl.bindTexture(gl.TEXTURE_2D, stillTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, stillImage);
    stillReady = true;
  };
  if (stillImage.complete && stillImage.naturalWidth) loadStill(); else stillImage.addEventListener('load', loadStill, {once: true});
  let fadeStart = -1;
  const keep = () => { prevTex = frontTex; frontTex = frontTex === texA ? texB : texA; };   // hold what is shown, to blend from

  let shownClip = null, shownTime = -1;
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2), box = el.getBoundingClientRect();
    el.width = Math.max(1, Math.round(box.width * dpr));
    el.height = Math.max(1, Math.round(box.height * dpr));
    gl.viewport(0, 0, el.width, el.height);
    shownClip = null; needsDraw = true;   // resizing clears the canvas: draw the current frame again
  };
  new ResizeObserver(size).observe(el);

  // one steady loop; a frame is uploaded only when the playing clip has moved on, or while blending
  const draw = () => {
    const video = current();
    const fading = fadeStart !== -1;
    const moved = !still && video.readyState >= 2 && (video !== shownClip || video.currentTime !== shownTime);
    if (still ? fading || needsDraw : video.readyState >= 2 && (fading || moved || needsDraw)) {
      needsDraw = false;
      if (fadeStart === -2) fadeStart = performance.now();   // the blend starts with the new clip's first frame
      const fade = fading ? Math.min(1, (performance.now() - fadeStart) / FADE) : 1;
      if (fade >= 1) fadeStart = -1;
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, prevTex);
      gl.activeTexture(gl.TEXTURE0);
      if (still) gl.bindTexture(gl.TEXTURE_2D, stillTex);
      else {
        shownClip = video; shownTime = video.currentTime;
        gl.bindTexture(gl.TEXTURE_2D, frontTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video);
      }
      gl.uniform1f(fadeAt, fade);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      el.classList.add('shown');
    }
    requestAnimationFrame(draw);
  };
  let woke = false;
  return {
    adopt() {},
    cut() { if (!started) { started = true; size(); draw(); } },
    blend() { if (woke) woke = false; else keep(); fadeStart = -2; },
    rest() { if (!stillReady) return false; keep(); still = true; fadeStart = performance.now(); return true; },
    wake() { still = false; prevTex = stillTex; woke = true; },   // the blend that follows starts from the still
  };
}

// Played natively: a box holding her players (and the still picture), one above another; the one in
// view is on top, and a blend is the new one fading in over the old. Players no longer used are let go.
function nativeScreen(el, mirrored, current, inUse) {
  if (mirrored) el.style.transform = 'scaleX(-1)';
  // (no CSS filter here: on iPad a filter over the videos made Safari repaint every frame the slow way, and she
  // could freeze on screen while her video played on; the clips come already at her final brightness)
  const place = (m) => {
    Object.assign(m.style, {position: 'absolute', top: '0', height: '100%', left: `${PAD_X / SPAN_X * 100}%`, width: `${100 / SPAN_X}%`, opacity: '0'});
    el.append(m);
  };
  const still = stillImage.cloneNode();
  place(still);
  let top = null, layer = 0;
  function show(m, fade) {
    if (m === top) return;
    const prev = top;
    top = m;
    m.style.zIndex = String(++layer);
    m.style.transition = 'none';
    m.style.opacity = fade && prev ? '0' : '1';
    if (fade && prev) { void m.offsetWidth; m.style.transition = `opacity ${FADE}ms linear`; m.style.opacity = '1'; }
    setTimeout(() => {
      if (top !== m) return;
      for (const c of [...el.children]) {
        if (c === m) continue;
        c.style.opacity = '0';
        if (c !== still && !inUse().includes(c)) { c.removeAttribute('src'); c.load(); c.remove(); }
      }
    }, fade && prev ? FADE + 50 : 0);
    el.classList.add('shown');
  }
  return {
    adopt: place,
    cut() { show(current(), false); },
    blend() { show(current(), true); },
    rest() { if (!still.complete || !still.naturalWidth) return false; show(still, true); return true; },
    wake() {},
  };
}

function figure(id, mirrored, startAt) {
  const el = document.createElement(native ? 'div' : 'canvas');
  el.id = id; el.className = 'servant';
  el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  let current = FIRST;
  let video, next, voice;
  const screen = native ? nativeScreen(el, mirrored, () => video, () => [video, next, voice])
    : drawnScreen(el, mirrored, () => video);
  if (!screen) return;
  const mine = () => { const v = makeVideo(); screen.adopt(v); return v; };
  video = mine(); next = mine(); voice = mine();
  let resting = false;
  let holdNext = 0, holding = 0;   // ms to hold still once this clip ends; the timer while she holds

  let nextClip = -1, nextReady = false;
  // fetch the next clip whole, load it into the waiting player and decode its first frame, so the switch is instant
  async function prepareNext() {
    nextClip = pick(current); nextReady = false;
    const v = next, clip = nextClip;
    const url = await getClip(clip);
    if (v !== next || clip !== nextClip) return;   // superseded while it downloaded
    if (!url) { nextClip = -1; return; }            // could not fetch it: she repeats hers and tries again next time
    v.src = url; v.load();
    v.addEventListener('loadeddata', () => {
      if (v !== next || clip !== nextClip) return;
      // Safari decodes nothing until a video has played: play for an instant, then hold the first frame
      v.play().then(() => { v.pause(); v.currentTime = 0; }).catch(() => {}).finally(() => { if (v === next) nextReady = true; });
    }, {once: true});
  }

  const self = {el, mirrored, hit, say, holds: () => [current, nextClip]};
  figures.push(self);

  // is the point (in page pixels) on her? a cone from the top of her hood down to her shoulders
  function hit(x, y) {
    const r = el.getBoundingClientRect();
    let fx = ((x - r.left) / r.width) * SPAN_X - PAD_X, fy = (y - r.top) / r.height;
    if (mirrored) fx = 1 - fx;
    if (fy < 0.03 || fy > 1) return false;
    return Math.abs(fx - 0.54) < 0.14 + 0.36 * fy;
  }

  getClip(FIRST).then(() => {
    video.src = cache.get(FIRST) || clipUrl(FIRST);
    prepareNext();
    video.addEventListener('loadeddata', () => { video.currentTime = startAt; screen.cut(); play(); handover(video); }, {once: true});
  });

  // when a clip ends, the prepared one takes over at once; if none is ready yet, the same clip plays again
  // (`blend`: blend into it rather than cut to it, as when she wakes from resting)
  const onEnded = (e, blend = false) => {
    if (e.target !== video) return;
    if (video !== voice && !blend && !e.held && holdNext > 0 && !resting) {   // stand still a while first
      const ms = holdNext; holdNext = 0;
      video.pause();
      holding = setTimeout(() => { holding = 0; onEnded({target: video, held: true}); }, ms);
      return;
    }
    holdNext = holdFor();
    if (video === voice) {                   // she has finished speaking: back to her idle clips
      voice.muted = true; voice.pause();
      if (self.afterSpeech) { self.afterSpeech(); self.afterSpeech = null; }
      speaking = false;
      video = nextReady ? next : makeIdle();
      if (video === next) { current = nextClip; playing.add(current); next = mine(); next.addEventListener('ended', onEnded); }
      video.currentTime = 0; play();
      if (blend) screen.blend(); else screen.cut();
      handover(video);
      prepareNext();
      return;
    }
    if (nextReady) {
      const done = video;
      video = next; playing.delete(current); current = nextClip; playing.add(current);
      video.currentTime = 0;
      next = done;
    } else video.currentTime = 0;
    play();
    if (blend) screen.blend(); else screen.cut();
    handover(video);
    prepareNext();
  };
  // Waiting for a clip's 'ended' before starting the next left her still for about three frames at every
  // change. Every clip ends on the pose the next begins with, so the next takes over one frame early,
  // as soon as this one shows its second-to-last frame: its own first frame, that same pose, is already
  // decoded and waiting. ('ended' is still there for browsers without frame callbacks.)
  const FRAME = 1 / 24;
  let watch = 0;                                       // only the latest watch counts
  function handover(v, id = ++watch) {
    if (!v.requestVideoFrameCallback) return;
    v.requestVideoFrameCallback((now, frame) => {
      if (id !== watch || v !== video || resting) return;   // no longer hers to watch
      // (not when she is to hold still after this clip: then it plays to its very last frame, the neutral pose)
      if (v !== voice && !holdNext && nextReady && v.duration && frame.mediaTime >= v.duration - 2.5 * FRAME) { onEnded({target: v}); return; }
      handover(v, id);
    });
  }
  // a fresh idle player on the clip she was last showing (used if nothing else is ready after she speaks)
  function makeIdle() {
    const v = mine();
    const url = cache.get(current);
    v.src = typeof url === 'string' ? url : clipUrl(current);
    v.addEventListener('ended', onEnded);
    return v;
  }
  video.addEventListener('ended', onEnded);
  next.addEventListener('ended', onEnded);
  voice.addEventListener('ended', onEnded);

  // she speaks one of her lines: blend from wherever she is into the spoken clip, with its sound on;
  // `after` runs once she has said it (at `doneAt` seconds into the clip, or when the clip ends)
  function say(line, after, doneAt = Infinity) {
    const url = voices[line];
    if (!url) return false;
    speaking = true;
    self.afterSpeech = after;
    const old = video;
    voice.src = url;
    voice.muted = false;
    voice.currentTime = 0;
    const watch = () => {
      if (voice.currentTime < doneAt || !self.afterSpeech) return;
      voice.removeEventListener('timeupdate', watch);
      self.afterSpeech(); self.afterSpeech = null;
    };
    voice.addEventListener('timeupdate', watch);
    video = voice;
    stopHolding();
    old.pause();
    if (old !== next) { playing.delete(current); }
    play();
    screen.blend();
    return true;
  }

  // watchdog: if playback ever stalls, nudge it; if it stays stuck, move on to the next clip
  let lastTime = -1, stuckFor = 0;
  setInterval(() => {
    if (resting || holding || document.hidden || !video.src) return;
    if (!video.paused && video.currentTime !== lastTime) { lastTime = video.currentTime; stuckFor = 0; return; }
    stuckFor++;
    if (video.paused) { play(); return; }      // refused to start (e.g. Low Power Mode): just keep asking
    if (stuckFor === 2) play();
    if (stuckFor >= 4) { stuckFor = 0; onEnded({target: video}); }   // playing but frozen: move on
  }, 500);

  // iPhones in Low Power Mode refuse to start a video on their own: start it on the first touch
  function play() { if (!resting && !holding) video.play().catch(() => {}); }
  const stopHolding = () => { clearTimeout(holding); holding = 0; };
  for (const event of ['pointerdown', 'touchend', 'keydown']) addEventListener(event, play, {once: true, passive: true});

  // While the page is in the background the browser slows it down and she would freeze mid-gesture:
  // instead she settles into her neutral pose, and when the page is back she carries on from it.
  function rest() {
    stopHolding();
    if (resting) return;
    if (video === voice) onEnded({target: voice});   // a line cut short still does what it was for
    if (!screen.rest()) return;
    resting = true;
    video.pause();
  }
  function wake() {
    if (!resting) return;
    resting = false;
    screen.wake();
    onEnded({target: video}, true);   // a new clip from its start, which is the same neutral pose
  }
  const check = () => (document.hidden || !document.hasFocus() ? rest() : (wake(), play()));
  addEventListener('blur', check);
  addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
}

// ---------- see-through video (iPhone, iPad): one looping video per figure ----------
// Safari stopped drawing her for seconds at a time when a second see-through video was loaded and started
// behind the one in view, to have the next clip ready (her video's time ran on, but no new frames reached the
// screen). So here each figure plays one video, the reel: the five clips joined, looping, with nothing
// loading behind it. Only her spoken line is a second video, and the reel pauses while she says it.
function reelFigure(id, mirrored, startAt) {
  const el = document.createElement('div');
  el.id = id; el.className = 'servant';
  el.setAttribute('aria-hidden', 'true');
  if (mirrored) el.style.transform = 'scaleX(-1)';
  document.body.append(el);
  const place = (m, z, shown) => {
    Object.assign(m.style, {position: 'absolute', top: '0', height: '100%', left: `${PAD_X / SPAN_X * 100}%`, width: `${100 / SPAN_X}%`,
      zIndex: String(z), opacity: shown ? '1' : '0', transition: `opacity ${FADE}ms linear`});
    el.append(m);
  };
  const reel = makeVideo(), voice = makeVideo(), still = stillImage.cloneNode();
  reel.loop = true;
  place(reel, 1, true); place(still, 2, false); place(voice, 3, false);
  const show = (m, on) => { m.style.opacity = on ? '1' : '0'; };
  let resting = false, holding = 0;
  const play = () => { if (!resting && !speaking && !holding) reel.play().catch(() => {}); };
  const stopHolding = () => { clearTimeout(holding); holding = 0; };
  // as each clip in the reel begins (on the neutral pose), she may stand still there a while
  let clipNow = -1;
  const watchClips = () => reel.requestVideoFrameCallback((now, frame) => {
    const k = Math.floor((frame.mediaTime + 0.01) / REEL_CLIP);
    if (k !== clipNow && clipNow !== -1 && !resting && !speaking && !holding && !reel.paused) {
      const ms = holdFor();
      if (ms) {
        reel.pause();
        reel.currentTime = k * REEL_CLIP % (reel.duration || 25);   // exactly on the pose
        holding = setTimeout(() => { holding = 0; play(); }, ms);
      }
    }
    clipNow = k;
    watchClips();
  });
  if (reel.requestVideoFrameCallback) watchClips();
  // the start of her next clip: the neutral pose, where she can pick up after speaking or resting
  const nextStart = () => (Math.floor(reel.currentTime / REEL_CLIP) + 1) * REEL_CLIP % (reel.duration || 25);
  // carry on from the start of her next clip, then `then` (once the reel is there, so nothing blinks)
  function resume(then) {
    reel.addEventListener('seeked', () => { play(); then(); }, {once: true});
    reel.currentTime = nextStart();
  }
  reel.addEventListener('loadeddata', () => {
    reel.currentTime = startAt;
    play();
    el.classList.add('shown');
  }, {once: true});
  reel.src = reelUrl;

  let finish = null;   // what is left to do when the current line is over
  function say(line, after, doneAt = Infinity) {
    const url = voices[line];
    if (!url) return false;
    speaking = true;
    stopHolding();
    let said = false;
    const spoken = () => { if (!said) { said = true; after(); } };
    const tick = () => { if (voice.currentTime >= doneAt) spoken(); };
    finish = () => {
      finish = null;
      voice.removeEventListener('timeupdate', tick);
      spoken();
      speaking = false;
      voice.muted = true;
      resume(() => { show(voice, false); setTimeout(() => voice.pause(), FADE); });
    };
    voice.addEventListener('timeupdate', tick);
    voice.addEventListener('ended', () => finish && finish(), {once: true});
    voice.src = url; voice.muted = false; voice.currentTime = 0;
    voice.play().catch(() => {});
    show(voice, true);
    setTimeout(() => { if (speaking) reel.pause(); }, FADE);
    return true;
  }

  // While the page is in the background she settles into her neutral pose, and carries on from it after.
  function rest() {
    if (resting) return;
    stopHolding();
    if (finish) finish();             // a line cut short still does what it was for
    if (!still.complete || !still.naturalWidth) return;
    resting = true;
    show(still, true);
    setTimeout(() => { if (resting) reel.pause(); }, FADE);
  }
  function wake() {
    if (!resting) return;
    resting = false;
    resume(() => show(still, false));
  }
  const check = () => (document.hidden || !document.hasFocus() ? rest() : (wake(), play()));
  addEventListener('blur', check);
  addEventListener('focus', check);
  document.addEventListener('visibilitychange', check);
  // iPhones in Low Power Mode refuse to start a video on their own: start it on the first touch, and keep asking
  for (const event of ['pointerdown', 'touchend', 'keydown']) addEventListener(event, play, {once: true, passive: true});
  setInterval(() => { if (reel.paused && reel.src) play(); }, 1000);

  function hit(x, y) {
    const r = el.getBoundingClientRect();
    let fx = ((x - r.left) / r.width) * SPAN_X - PAD_X, fy = (y - r.top) / r.height;
    if (mirrored) fx = 1 - fx;
    if (fy < 0.03 || fy > 1) return false;
    return Math.abs(fx - 0.54) < 0.14 + 0.36 * fy;
  }
  figures.push({el, mirrored, hit, say, holds: () => []});
}

// ---------- start: see-through video where it works, else drawn ----------
(async () => {
  native = await seeThrough();
  document.documentElement.dataset.figures = native ? 'video' : 'drawn';
  stillImage.src = native ? './servant/hevc/still.png?v=2' : './servant/still.jpg?v=1';
  if (native) {
    reelFigure('servant', false, 0);
    reelFigure('servant-left', true, 2 * REEL_CLIP + 2.5);   // two clips and a half ahead, out of step with the other
  } else {
    figure('servant', false, 0);
    figure('servant-left', true, 2.5);   // starts half-way through the first clip, out of step with the other
  }
  if (document.readyState === 'complete') setTimeout(fetchVoices, 1500);
  else addEventListener('load', () => setTimeout(fetchVoices, 1500), {once: true});
})();

// ---------- clicking a figure toggles the sound ----------
// The figures sit under the page's text layer, so the page listens for clicks and checks whether one landed on her.
const over = (e) => !e.target.closest('form, button, a, input, textarea') && figures.find((f) => f.hit(e.clientX, e.clientY));
// (listening first, in the capture phase, and marking the click as handled, so the page does not also treat
// it as a tap on the water and put the cursor in the prompt, which on iPhone and iPad opens the keyboard)
addEventListener('click', (e) => {
  const f = over(e);
  if (!f) return;
  e.preventDefault();
  if (speaking) return;
  if (!muted) {
    f.say('silence', () => setMuted(true), 2.9);       // the room falls quiet once she has said it
  } else {
    f.say('speak', () => setMuted(false));             // the sound comes back once she has said it
  }
}, true);
addEventListener('pointermove', (e) => {
  document.documentElement.style.cursor = e.pointerType === 'mouse' && over(e) ? 'pointer' : '';
}, {passive: true});
