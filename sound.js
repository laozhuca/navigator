// Sounds made on the fly with Web Audio: a low murmur of deep water, a swell
// as something large swims close, and a few bubbles as it leaves.
// Browsers allow sound only after a click, tap or key press: call unlockSound then.
let context, master, ambience;
const key = 'navigator-muted';
export let muted = (() => { try { return localStorage.getItem(key) === '1'; } catch { return false; } })();

export function setMuted(value) {
  muted = value;
  try { value ? localStorage.setItem(key, '1') : localStorage.removeItem(key); } catch {}
  if (master) master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.3);
}

// iPhone mutes Web Audio while the phone is on silent. Asking for the
// 'playback' kind of audio (as a video player does) lets it play: newer
// iOS has navigator.audioSession for that; on older iOS, a silent, looping
// <audio> element started by a tap switches the page to it.
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let silent;
function playThroughSilentSwitch() {
  try {
    if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; }
  } catch {}
  if (!apple) return;
  if (!silent) {
    // a quarter second of silence, as a WAV file made here
    const rate = 8000, n = rate / 4, bytes = new DataView(new ArrayBuffer(44 + n));
    const text = (at, s) => [...s].forEach((c, i) => bytes.setUint8(at + i, c.charCodeAt(0)));
    text(0, 'RIFF'); bytes.setUint32(4, 36 + n, true); text(8, 'WAVEfmt ');
    bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true);
    bytes.setUint32(24, rate, true); bytes.setUint32(28, rate, true); bytes.setUint16(32, 1, true); bytes.setUint16(34, 8, true);
    text(36, 'data'); bytes.setUint32(40, n, true);
    for (let i = 0; i < n; i++) bytes.setUint8(44 + i, 128);
    silent = new Audio(URL.createObjectURL(new Blob([bytes], {type: 'audio/wav'})));
    silent.loop = true;
    silent.setAttribute('playsinline', '');
  }
  if (silent.paused) silent.play().catch(() => {});
}

export function unlockSound() {
  playThroughSilentSwitch();
  if (!context) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    context = new Context();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
  }
  // suspended until a tap, or 'interrupted' by a call or another app
  if (context.state !== 'running' && context.state !== 'closed') context.resume().catch(() => {});
  loadChant();   // fetch the chant as soon as sound is allowed
}

// Brown noise: random steps, each leaning on the last, so the energy sits low.
function noiseBuffer(seconds) {
  const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = last * 3.5;
  }
  return buffer;
}

export function startAmbience() {
  if (!context || ambience) return;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(6);
  source.loop = true;
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 220;
  const gain = context.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(0.35, context.currentTime, 2);
  // the murmur slowly breathes
  const lfo = context.createOscillator();
  const depth = context.createGain();
  lfo.frequency.value = 0.07;
  depth.gain.value = 80;
  lfo.connect(depth).connect(filter.frequency);
  source.connect(filter).connect(gain).connect(master);
  source.start();
  lfo.start();
  ambience = gain;
}

// A slow, heavy swell of water as the creature comes near.
export function approachSound() {
  if (!context) return;
  const now = context.currentTime;
  const source = context.createBufferSource();
  source.buffer = noiseBuffer(5);
  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(120, now);
  filter.frequency.linearRampToValueAtTime(520, now + 3.2);
  filter.frequency.linearRampToValueAtTime(160, now + 4.8);
  const gain = context.createGain();
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(0.9, now + 3.0);
  gain.gain.linearRampToValueAtTime(0, now + 4.8);
  source.connect(filter).connect(gain).connect(master);
  source.start(now);
  // and a deep tone beneath it
  const tone = context.createOscillator();
  const toneGain = context.createGain();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(48, now);
  tone.frequency.linearRampToValueAtTime(41, now + 4.5);
  toneGain.gain.setValueAtTime(0, now);
  toneGain.gain.linearRampToValueAtTime(0.12, now + 2.8);
  toneGain.gain.linearRampToValueAtTime(0, now + 5);
  tone.connect(toneGain).connect(master);
  tone.start(now);
  tone.stop(now + 5.2);
}

// A handful of bubbles rising as it turns away.
export function leaveSound() {
  if (!context) return;
  const now = context.currentTime;
  for (let i = 0; i < 7; i++) {
    const at = now + 0.2 + Math.random() * 1.6;
    const osc = context.createOscillator();
    const gain = context.createGain();
    const base = 260 + Math.random() * 380;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, at);
    osc.frequency.exponentialRampToValueAtTime(base * 2.2, at + 0.09);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.05, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    osc.connect(gain).connect(master);
    osc.start(at);
    osc.stop(at + 0.15);
  }
}

// ---------- the creature's chant ----------
// A bank of short phrases in a deep throat-singing voice, in a language of
// its own (sounds/chant). Each answer gets its own chant: the answer's words
// pick which phrases, how many (longer answers chant longer), a slight shift
// of pitch, and whether it ends with the shout. Phrases heard just before are
// avoided, so it is never quite the same twice.
let bank, chant;
const recent = [];
function loadChant() {
  if (bank || !context) return bank;
  const base = new URL('./sounds/chant/', import.meta.url);
  // versioned, so a browser never pairs this code with an older, cached list
  bank = fetch(new URL('clips.json?v=2', base)).then(r => r.json()).then(list => Promise.all(list.map(async clip => {
    const data = await (await fetch(new URL(clip.file + '.mp3?v=2', base))).arrayBuffer();
    clip.buffer = await new Promise((ok, fail) => context.decodeAudioData(data, ok, fail));
    return clip;
  }))).catch(() => { bank = null; return null; });
  return bank;
}

function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {   // mulberry32
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Works out the chant for an answer without starting it. Returns its notes
// and the moment its singing ends (seconds from its start), start(), and a
// clock (seconds since start, as heard) for drawing in time with it; or null
// when there is no sound to be had.
export async function planChant(text) {
  stopChant();
  if (!context) return null;
  const clips = await loadChant();
  if (!clips) return null;
  const random = seeded(text + '#' + recent.join());
  const lines = clips.filter(c => c.kind === 'line');
  const ends = clips.filter(c => c.kind === 'end');
  const words = text.split(/\s+/).filter(Boolean).length;
  // short answers get one phrase, longer ones two: never much over ten
  // seconds, so the glyphs (formed in time with it) never keep you waiting
  const count = words <= 14 ? 1 : 2;
  const pick = [];
  for (let i = 0; i < count; i++) {
    const fresh = lines.filter(c => !recent.includes(c.file) && !pick.includes(c));
    const pool = fresh.length ? fresh : lines.filter(c => !pick.includes(c));
    const clip = pool[Math.floor(random() * pool.length)];
    pick.push(clip);
    recent.push(clip.file);
  }
  while (recent.length > 8) recent.shift();
  if (count === 1 && random() < 0.6) pick.push(ends[Math.floor(random() * ends.length)]);
  // a little lower or higher each time, never far from its own deep voice
  const rate = 2 ** ([-1, -0.5, 0, 0, 0.5][Math.floor(random() * 5)] / 12);

  // the notes, when the list has them: without, it still chants, out of step
  const timed = pick.every(clip => Array.isArray(clip.notes) && typeof clip.sung === 'number');
  let notes = [], at = 0, end = 0;
  for (const clip of pick) {
    if (timed) {
      for (const n of clip.notes) notes.push(at + n / rate);
      end = at + clip.sung / rate;
    }
    at += clip.next / rate;
  }
  if (!timed) { notes = null; end = null; }
  let t0 = null, p0 = 0;
  const lag = () => context.outputLatency || context.baseLatency || 0;
  return {
    notes, end,
    clock: () => t0 === null ? -1
      : context.state === 'running' ? context.currentTime - t0 - lag() : performance.now() / 1000 - p0,
    start() {
      stopChant();
      const gain = context.createGain();
      const now = context.currentTime + 0.05;
      t0 = now; p0 = performance.now() / 1000 + 0.05;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.8, now + 0.3);
      gain.connect(master);
      const sources = [];
      let when = now;
      for (const clip of pick) {
        const source = context.createBufferSource();
        source.buffer = clip.buffer;
        source.playbackRate.value = rate;
        source.connect(gain);
        source.start(when);
        sources.push(source);
        when += clip.next / rate;
      }
      chant = {gain, sources};
    }
  };
}

// The chant fades away (when a new question is begun).
export function stopChant() {
  if (!chant) return;
  const {gain, sources} = chant;
  chant = null;
  const now = context.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + 1.2);
  for (const source of sources) { try { source.stop(now + 1.3); } catch {} }
  setTimeout(() => gain.disconnect(), 1500);
}
