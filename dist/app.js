import {createScene} from './scene.js?v=8';
import {startAmbience, approachSound, leaveSound, unlockSound, muted, setMuted} from './sound.js?v=1';

const input = document.querySelector('#prompt');
const reply = document.querySelector('#reply');
const form = input.form;
const cursor = document.querySelector('#cursor');
const measure = document.querySelector('#measure');
const sinking = document.querySelector('#sinking');
const progress = document.querySelector('#progress');

let busy = false;
let loading = true;
function setBusy(active) {
  busy = active;
  reply.setAttribute('aria-busy', String(active));
  document.documentElement.classList.toggle('busy', active);
}

// ---------- the water and the creature ----------
function showProgress(share) {
  const percent = Math.round(share * 100);
  progress.style.setProperty('--loaded', share);
  progress.setAttribute('aria-valuenow', percent);
  progress.lastChild.textContent = percent + '%';
  progress.classList.toggle('full', percent >= 100);
}
const water = createScene(document.querySelector('#water'), showProgress);
water.ready.then(() => doneLoading(), error => doneLoading('The water is too dark to see anything. ' + (error?.message || '')));

function doneLoading(error) {
  if (!loading) return;
  loading = false;
  document.documentElement.classList.remove('loading');
  if (error) showAnswer(error, 6000);
  positionCursor();
  focusPrompt();
}

// ---------- sound ----------
for (const event of ['keydown', 'pointerdown']) document.addEventListener(event, () => { unlockSound(); startAmbience(); });
const soundButton = document.querySelector('#sound');
function showSound() {
  soundButton.setAttribute('aria-pressed', String(!muted));
  soundButton.title = muted ? 'Sound off' : 'Sound on';
}
soundButton.addEventListener('click', () => {
  setMuted(!muted);
  showSound();
  if (!matchMedia('(pointer: coarse)').matches) focusPrompt();
});
showSound();

// ---------- the prompt, with its own block cursor ----------
function positionCursor() {
  measure.textContent = input.value.slice(0, input.selectionEnd);
  const x = measure.offsetWidth - input.scrollLeft;
  cursor.hidden = input.selectionStart !== input.selectionEnd || x < 0;
  cursor.style.left = Math.min(x, input.clientWidth - cursor.offsetWidth) + 'px';
}
for (const event of ['input', 'select', 'selectionchange', 'scroll', 'focus', 'keyup', 'click']) input.addEventListener(event, positionCursor);
new ResizeObserver(positionCursor).observe(form);

function isPageBackground(target) {
  return target === document.body || target === document.documentElement || target?.id === 'water';
}
function focusPrompt() {
  input.focus({preventScroll: true});
}
document.addEventListener('click', event => {
  if (isPageBackground(event.target) || event.target === form) focusPrompt();
});
document.addEventListener('keydown', event => {
  if (!(isPageBackground(event.target) || event.target === reply) || event.defaultPrevented) return;
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key.length === 1 || event.key === 'Dead' || event.key === 'Process') focusPrompt();
});

// The sent question sinks from where it was typed and dissolves.
function sink(text) {
  const box = input.getBoundingClientRect();
  sinking.textContent = text;
  sinking.style.left = box.left + 'px';
  sinking.style.top = box.top + 'px';
  sinking.style.font = getComputedStyle(input).font;
  sinking.classList.remove('go');
  void sinking.offsetWidth;
  sinking.classList.add('go');
}

// ---------- the answer ----------
const graphemes = 'Segmenter' in Intl ? new Intl.Segmenter(undefined, {granularity: 'word'}) : null;
function splitWords(text) {
  return graphemes ? Array.from(graphemes.segment(text), part => part.segment) : text.split(/(\s+)/);
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// Long enough to read it twice, not so long that the creature seems stuck.
function readingTime(text) {
  return Math.min(16000, Math.max(5000, 2600 + text.length * 70));
}

let skip = null;
let shownAt = 0;
async function showAnswer(text, hold = readingTime(text)) {
  const mine = ++shownAt;
  skip?.();
  reply.classList.remove('fading');
  // Word by word, as if surfacing from the murk.
  reply.replaceChildren(...splitWords(text).map(part => {
    const span = document.createElement('span');
    span.textContent = part;
    return span;
  }));
  reply.classList.add('shown');
  const spans = [...reply.children];
  for (const span of spans) {
    if (mine !== shownAt) return;
    span.classList.add('in');
    if (span.textContent.trim()) await wait(90);
  }
  // A click or a key press lets it go sooner.
  await Promise.race([wait(hold), new Promise(resolve => { skip = resolve; })]);
  skip = null;
  if (mine !== shownAt) return;
  reply.classList.remove('shown');
  reply.classList.add('fading');
}
document.addEventListener('pointerdown', () => skip?.());
document.addEventListener('keydown', event => { if (event.key === 'Escape' || event.key === 'Enter') skip?.(); });

// ---------- where answers come from ----------
// Navigator's own reply server (server/) answers in the creature's voice.
// Until it is deployed, or whenever it cannot be reached, NeoLink's reply
// server stands in (NeoLink's voice). Both allow pages on laozhuca.github.io.
// When neither answers, a small model is loaded into the browser.
const servers = [
  'https://navigator-oracle-14883962202.us-central1.run.app',
  'https://neolink-oracle-14883962202.us-central1.run.app'
];

async function healthy(server) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 4000);
  try {
    return (await fetch(server + '/health', {cache: 'no-store', signal: stop.signal})).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// The first server that answers, or null. Checking also wakes it from sleep.
async function findServer() {
  const answers = await Promise.all(servers.map(healthy));
  return servers[answers.indexOf(true)] ?? null;
}

async function askServer(server, text) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 20000);
  try {
    const response = await fetch(server + '/reply', {method: 'POST', body: text, signal: stop.signal});
    const data = await response.json();
    if (response.ok && data.answer) return data.answer;
    if (response.status === 429) return 'The water is too stirred. Wait a little, then ask again.';
    if (response.status === 413) return 'Too many thoughts at once. Ask with fewer words.';
  } catch {
  } finally {
    clearTimeout(timer);
  }
  return null;
}

let worker, pending;
function startWorker() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  worker = new Worker(new URL('./model.js?v=1' + (apple ? '&cpu&small' : ''), import.meta.url), {type: 'module'});
  worker.onmessage = ({data}) => {
    if (data.ready || typeof data.progress === 'number') return;
    pending?.(data.error ? 'The thought was lost in the silt. Ask again.' : data.answer);
    pending = null;
  };
  worker.onerror = () => {
    worker.terminate();
    worker = undefined;
    pending?.('The thought was lost in the silt. Ask again.');
    pending = null;
  };
}
function askBrowser(text) {
  if (!worker) startWorker();
  return new Promise(resolve => {
    pending = resolve;
    worker.postMessage([{role: 'user', content: text}]);
  });
}

// Wake the servers (they sleep when idle); where none answers, warm up the
// browser model in the background instead.
const serverCheck = findServer();
serverCheck.then(server => {
  if (server) return;
  navigator.storage?.persist?.().catch(() => {});
  try {
    startWorker();
    worker.postMessage({load: true});
  } catch {}
});

async function getAnswer(text) {
  const server = await serverCheck;
  if (server) {
    const answer = await askServer(server, text);
    if (answer) return answer;
  }
  return askBrowser(text);
}

// ---------- asking ----------
form.addEventListener('submit', async event => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text || loading || busy) return;
  setBusy(true);
  if (matchMedia('(pointer: coarse)').matches) input.blur();
  sink(text);
  input.value = '';
  positionCursor();
  reply.classList.remove('shown', 'fading');
  reply.textContent = '';

  // It swims up while the answer forms, and once it reaches the front of the
  // screen it carries on, curving slowly off sideways. The answer appears as
  // it arrives and stays to be read after it has gone.
  approachSound();
  const answer = getAnswer(text).catch(() => 'The thought was lost in the silt. Ask again.');
  await Promise.race([water.summon(), wait(14000)]);
  water.release();
  leaveSound();
  const words = await answer;
  setBusy(false);
  showAnswer(words);
  if (document.hasFocus() && isPageBackground(document.activeElement)) focusPrompt();
});

// test hooks
window.__navigator = {water, showAnswer};
