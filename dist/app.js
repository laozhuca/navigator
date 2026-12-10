import {createScene} from './scene.js?v=8';
import * as sand from './sand.js?v=1';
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
let progressShown = false;
function showProgress(share) {
  if (!progressShown && document.documentElement.classList.contains('loading')) {
    progressShown = true;
    requestAnimationFrame(() => sand.gather(progress.lastChild, 0.9));
  }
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
  sand.scatter([progress.lastChild], {sweep: 0.3});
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

// Typed letters gather out of a puff of sand; deleted ones crumble away.
function letterBox(start, end) {
  const box = input.getBoundingClientRect();
  measure.textContent = input.value.slice(0, start);
  const left = box.left + measure.offsetWidth - input.scrollLeft;
  return {text: input.value.slice(start, end), left, middle: box.top + box.height / 2};
}
input.addEventListener('beforeinput', event => {
  if (!event.inputType.startsWith('delete')) return;
  let start = input.selectionStart, end = input.selectionEnd;
  if (start === end) {
    if (event.inputType === 'deleteContentBackward') start = Math.max(0, start - 1);
    else if (event.inputType === 'deleteContentForward') end = Math.min(input.value.length, end + 1);
    else return;
  }
  if (end - start > 60) return;
  const {text, left, middle} = letterBox(start, end);
  sand.scatterAt(text, left, middle, getComputedStyle(input));
});
input.addEventListener('input', event => {
  if (!event.inputType?.startsWith('insert') || !event.data || event.data.length > 60) return;
  const end = input.selectionStart;
  const {text, left, middle} = letterBox(end - event.data.length, end);
  sand.gatherAt(text, left, middle, getComputedStyle(input));
});

// The sent question crumbles into sand where it was typed, and sinks.
function sink(text) {
  const box = input.getBoundingClientRect();
  const style = getComputedStyle(input);
  sinking.replaceChildren(...splitWords(text).map(part => {
    const span = document.createElement('span');
    span.textContent = part;
    return span;
  }));
  sinking.style.left = box.left - input.scrollLeft + 'px';
  sinking.style.top = box.top + (box.height - sinking.offsetHeight) / 2 + 'px';
  sinking.style.fontSize = style.fontSize;
  sand.scatter(sinking.children, {sweep: 0.7, sink: 1.8});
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
  await sand.ready;
  // whatever is still on screen crumbles away first
  sand.scatter([...reply.children].filter(span => span.classList.contains('in') && span.style.opacity !== '0'), {sweep: 0.4});
  // Word by word, each gathering out of the sand.
  reply.replaceChildren(...splitWords(text).map(part => {
    const span = document.createElement('span');
    span.textContent = part;
    return span;
  }));
  reply.classList.add('shown');
  const spans = [...reply.children];
  for (const span of spans) {
    if (mine !== shownAt) return;
    if (span.textContent.trim()) {
      sand.gather(span, 1.1);
      setTimeout(() => span.classList.add('in'), 550);
      await wait(110);
    } else span.classList.add('in');
  }
  // A click or a key press lets it go sooner.
  await Promise.race([wait(hold), new Promise(resolve => { skip = resolve; })]);
  skip = null;
  if (mine !== shownAt) return;
  sand.scatter(reply.children, {sweep: 1.2});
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
  // a previous answer still showing crumbles away
  shownAt++;
  skip?.();
  sand.scatter([...reply.children].filter(span => span.classList.contains('in') && span.style.opacity !== '0'), {sweep: 0.5});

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
