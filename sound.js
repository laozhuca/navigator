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

export function unlockSound() {
  if (!context) {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    context = new Context();
    master = context.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(context.destination);
  }
  if (context.state === 'suspended') context.resume();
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
