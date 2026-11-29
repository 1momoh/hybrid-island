import { byId, copyText } from '../src/extension/ui';

for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.hidden = false;
  button.addEventListener('click', () => { void copyText(button, button.dataset.copy!); });
}

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const replay = byId('replay');
const dock = replay.querySelector<HTMLElement>('.replay-dock')!;
const pill = byId('replay-pill');
const panel = byId('replay-panel');
const answer = byId('replay-answer');
const reading = answer.parentElement!;
const route = byId('replay-route');
const data = byId('replay-data');

// Keep the page below the visible panel while the dock and shell morph together.
function measurePanel() {
  dock.style.setProperty('--panel-height', `${panel.offsetHeight}px`);
}
new ResizeObserver(measurePanel).observe(panel);
const action = byId('replay-action');
const selection = byId('replay-selection');
const bank = byId('bank-page');
const article = byId('article-page');
const rows = byId('replay-rows');
const toggle = byId<HTMLButtonElement>('replay-toggle');
const restart = byId<HTMLButtonElement>('replay-restart');
const advance = byId<HTMLButtonElement>('replay-next');
const bankAddress = byId('replay-address').textContent!;
const articleAddress = 'lagosreview.example/essays/the-power-grid';
const count = (element: HTMLElement) => element.innerText.trim().replace(/\s+/g, ' ').length;
const format = new Intl.NumberFormat('en');
const scenes = [
  {
    time: '09:41:02', address: bankAddress, local: true, action: 'Summarize', chars: count(bank),
    answer: 'Four transactions left ₦162,800 in the account. The largest debit was a ₦32,000 service charge.',
    route: 'Gemini Nano, on this laptop', timing: '412 ms',
  },
  {
    time: '09:41:08', address: articleAddress, local: false, action: 'Summarize', chars: 45_812,
    answer: 'As the grid spread across the lagoon, homes and businesses found ways to live with outages.',
    route: 'Full article exceeds Nano’s limit', timing: '1.3 s',
  },
  {
    time: '09:41:14', address: articleAddress, local: false, action: 'Check facts', chars: selection.textContent!.trim().length,
    answer: 'Accounts date the first public electricity supply in Lagos to 1896. The streets it served need a source.',
    route: 'Google Search, selected sentence only', timing: '',
  },
];

function openPanel(open: boolean) {
  if (open) measurePanel();
  dock.classList.toggle('open', open);
  panel.setAttribute('aria-hidden', String(!open));
  pill.setAttribute('aria-hidden', String(open));
}

function startScene(index: number) {
  const scene = scenes[index];
  bank.hidden = !scene.local;
  article.hidden = scene.local;
  byId('bank-tab').classList.toggle('active', scene.local);
  byId('article-tab').classList.toggle('active', !scene.local);
  byId('replay-address').textContent = scene.address;
  selection.classList.toggle('selected', index === 2);
  byId('replay-lock').toggleAttribute('hidden', !scene.local);
  byId('replay-pill-label').textContent = scene.local ? 'Locked to this laptop' : 'Hybrid Island';
  byId('replay-policy').textContent = scene.local ? 'Locked to this laptop' : 'Cloud allowed';
  action.textContent = scene.action;
  action.classList.remove('pressed');
  answer.textContent = scene.local ? 'Running on Gemini Nano…' : 'Checking with the cloud…';
  reading.classList.add('thinking');
  byId('replay-dot').className = 'dot ' + (scene.local ? 'laptop' : 'cloud');
  byId('replay-route-label').textContent = scene.route;
  data.textContent = [scene.timing, `${format.format(scene.local ? 0 : scene.chars)} characters sent`].filter(Boolean).join(' / ');
  route.hidden = data.hidden = true;
}

function printReceipt(count: number) {
  let kept = 0;
  let sent = 0;
  for (const scene of scenes.slice(0, count)) {
    if (scene.local) kept += scene.chars;
    else sent += scene.chars;
  }
  byId('replay-kept').textContent = `${format.format(kept)} ch`;
  byId('replay-sent').textContent = `${format.format(sent)} ch`;
  while (rows.children.length > count) rows.lastElementChild!.remove();
  for (const scene of scenes.slice(rows.children.length, count)) {
    const row = document.createElement('li');
    const time = document.createElement('time');
    time.textContent = scene.time;
    const host = document.createElement('span');
    host.className = 'host';
    host.title = host.textContent = scene.address.split('/')[0];
    const where = document.createElement('span');
    where.className = 'route';
    const dot = document.createElement('i');
    dot.className = 'dot ' + (scene.local ? 'laptop' : 'cloud');
    dot.setAttribute('aria-hidden', 'true');
    where.append(dot, scene.local ? 'laptop' : 'cloud');
    const chars = document.createElement('span');
    chars.textContent = format.format(scene.chars);
    chars.setAttribute('aria-label', `${chars.textContent} characters ${scene.local ? 'kept on this laptop' : 'sent to the cloud'}`);
    row.className = 'print';
    row.append(time, host, where, chars);
    rows.append(row);
  }
}

function finishScene(index: number) {
  action.classList.remove('pressed');
  route.hidden = data.hidden = false;
  measurePanel();
  printReceipt(index + 1);
}

function reset() {
  openPanel(false);
  startScene(0);
  printReceipt(0);
}

const steps: { at: number; run: () => void }[] = [];
const sceneDuration = 5_800;
for (const [index, scene] of scenes.entries()) {
  const start = index * sceneDuration;
  steps.push(
    { at: start, run: () => { if (index) startScene(index); else reset(); } },
    { at: start + 1_100, run: () => openPanel(true) },
    { at: start + 1_600, run: () => action.classList.add('pressed') },
  );
  const words = scene.answer.split(' ');
  for (const [wordIndex, word] of words.entries()) {
    steps.push({ at: start + 1_780 + wordIndex * 56, run: () => {
      if (wordIndex === 0) {
        reading.classList.remove('thinking');
        answer.textContent = word;
      } else {
        answer.append(' ' + word);
      }
    } });
  }
  steps.push(
    { at: start + 1_860 + words.length * 56, run: () => finishScene(index) },
    { at: start + 4_900, run: () => openPanel(false) },
  );
}

let elapsed = 0;
let last: number | undefined;
let next = 0;
let frame = 0;
let onscreen = false;
let paused = false;
let manualScene = 0;

function tick(now: number) {
  if (last !== undefined) elapsed += now - last;
  last = now;
  if (elapsed >= sceneDuration * scenes.length + 1_600) {
    elapsed = 0;
    next = 0;
  }
  while (next < steps.length && steps[next].at <= elapsed) steps[next++].run();
  frame = requestAnimationFrame(tick);
}

function sync() {
  const running = onscreen && !document.hidden && !paused && !reduced.matches;
  if (running && !frame) {
    replay.getAnimations({ subtree: true }).forEach(animation => animation.play());
    frame = requestAnimationFrame(tick);
  } else if (!running && frame) {
    cancelAnimationFrame(frame);
    frame = 0;
    last = undefined;
    replay.getAnimations({ subtree: true }).forEach(animation => animation.pause());
  }
}

new IntersectionObserver(([entry]) => {
  onscreen = entry.isIntersecting;
  sync();
}, { threshold: .2 }).observe(byId('replay-pill'));
document.addEventListener('visibilitychange', sync);
toggle.addEventListener('click', () => {
  paused = !paused;
  toggle.textContent = paused ? 'Resume' : 'Pause';
  toggle.setAttribute('aria-label', paused ? 'Resume replay' : 'Pause replay');
  sync();
});
restart.addEventListener('click', () => {
  elapsed = 0;
  next = 1;
  last = undefined;
  reset();
  paused = false;
  toggle.textContent = 'Pause';
  toggle.setAttribute('aria-label', 'Pause replay');
  sync();
});

function showManualScene() {
  startScene(manualScene);
  openPanel(true);
  reading.classList.remove('thinking');
  answer.textContent = scenes[manualScene].answer;
  finishScene(manualScene);
}
advance.addEventListener('click', () => {
  manualScene = (manualScene + 1) % scenes.length;
  showManualScene();
});

function motionPreference() {
  toggle.hidden = restart.hidden = reduced.matches;
  advance.hidden = !reduced.matches;
  if (reduced.matches) {
    sync();
    manualScene = 0;
    showManualScene();
  } else {
    elapsed = 0;
    next = 1;
    reset();
    sync();
  }
}
reduced.addEventListener('change', motionPreference);
motionPreference();
