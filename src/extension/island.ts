import { createHybridEngine, friendlyError } from '../ai/hybrid';
import { acceptsChannel, isCapture } from '../core/channel';
import type { Capture, PillState } from '../core/channel';
import { ledgerTotals } from '../core/ledger';
import { checkNanoAvailability } from '../core/nano';
import { isSiteLocked } from '../core/policy';
import { ACTIONS, ACTION_LABELS, TONES, actionText } from '../core/prompts';
import type { Action, ImageInput, PageContext, Tone } from '../core/prompts';
import { extensionLedger, readSettings } from './settings';
import { renderText, renderGrounding } from './render';
import { byId, copyText, formatLatency, routeDetail, routeLabel } from './ui';

const panel = byId('island-panel');
const actionGrid = byId('actions');
const toneGroup = byId('tone-chips');
const lock = byId<HTMLButtonElement>('site-lock');
const runButton = byId<HTMLButtonElement>('run');
const question = byId<HTMLInputElement>('question');
const result = byId('result');
const output = byId('output');
const engineData = byId('engine-data');
const reason = byId('reason');
const errorBox = byId('error');
const copyButton = byId<HTMLButtonElement>('copy');
const working = byId('working');
let engine: ReturnType<typeof createHybridEngine>;
let context: PageContext | undefined;
let image: ImageInput | undefined;
let action: Action = 'summarize';
let tone: Tone = 'Clearer';
let port: MessagePort | undefined;
let busy = false;
let locked = false;
let answer = '';
let controller: AbortController | undefined;
let activityTimer = 0;
let captureId = 0;
let resolveCapture: ((data: Capture) => void) | undefined;
let queuedAction: Capture | undefined;
let settings: Awaited<ReturnType<typeof readSettings>>;

function renderControls() {
  const selectionNeeded = action === 'explain' || action === 'rewrite' || action === 'replies' || action === 'factcheck';
  for (const button of actionGrid.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.action === action));
    button.disabled = busy;
  }
  for (const button of toneGroup.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.textContent === tone));
    button.disabled = busy;
  }
  toneGroup.hidden = action !== 'rewrite';
  question.hidden = byId('question-label').hidden = action !== 'ask';
  question.disabled = busy;
  byId('stop').hidden = !busy;
  lock.disabled = !context || busy;
  lock.setAttribute('aria-pressed', String(locked));
  lock.textContent = locked ? 'Locked' : 'Lock site';
  lock.title = locked ? 'Unlock this site for cloud fallback' : 'Lock this site to this device';
  byId('site-policy').textContent = locked ? 'Locked to this laptop'
    : engine?.setupNotice ? 'Local only until cloud is configured' : 'This laptop first, with cloud fallback';
  byId('input-detail').textContent = !context ? 'Waiting for page context…' : selectionNeeded
    ? context.selection ? `${context.selection.length.toLocaleString()} characters selected` : 'Select text on the page to use this action.'
    : action === 'image' ? image ? 'Image ready to describe' : 'Right-click an image and choose Describe with Hybrid Island.'
    : context.text ? `${context.text.length.toLocaleString()} page characters available` : 'No readable page text was found.';
  runButton.textContent = ACTION_LABELS[action];
  runButton.disabled = busy || !context || (selectionNeeded ? !context.selection : action === 'image' ? !image : !context.text);
}

function addChoice(parent: HTMLElement, text: string, onClick: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', event => { if (event.isTrusted) onClick(); });
  parent.append(button);
  return button;
}

for (const item of ACTIONS) {
  const shorthand: Record<Action, string> = { summarize: 'Summarize', explain: 'Explain', rewrite: 'Rewrite', replies: 'Quick replies', ask: 'Ask page', image: 'Image', factcheck: 'Check facts' };
  addChoice(actionGrid, shorthand[item], () => {
    action = item;
    errorBox.hidden = true;
    renderControls();
    if (action === 'ask') question.focus();
  }).dataset.action = item;
}
for (const item of TONES) addChoice(toneGroup, item, () => { tone = item; renderControls(); });

function pill(state: PillState, text: string) {
  port?.postMessage({ type: 'state', state, text, locked });
}
function refreshPolicy() {
  if (!context) return;
  locked = isSiteLocked({ ...settings, hostname: context.hostname, sourceHostname: context.sourceHostname, sensitivePatterns: engine.sensitivePatterns });
  port?.postMessage({ type: 'lock', locked });
  renderControls();
}
function setError(message: string) {
  errorBox.textContent = message;
  errorBox.hidden = false;
  const refused = locked && /nothing was sent|didn't send anything/.test(message);
  pill(refused ? 'locked' : 'error', refused ? 'Locked request refused' : 'Hybrid Island error');
}

async function refreshLedger() {
  const totals = ledgerTotals(await extensionLedger.read());
  const data = document.createElement('span');
  data.className = 'data';
  data.textContent = `${totals.sent.toLocaleString()} characters sent`;
  byId('ledger').replaceChildren('Privacy Ledger', data);
}

function captureCurrent() {
  return new Promise<PageContext | undefined>(resolve => {
    const id = ++captureId;
    const timeout = window.setTimeout(() => { resolveCapture = undefined; resolve(undefined); }, 2_000);
    resolveCapture = data => {
      if (data.captureId !== id) return;
      window.clearTimeout(timeout);
      resolveCapture = undefined;
      resolve(data.context);
    };
    port?.postMessage({ type: 'capture/request', id });
  });
}

async function run(selectedAction: Action, explicitContext?: PageContext) {
  if (!context || busy) return;
  const selectedImage = selectedAction === 'image' ? image : undefined;
  busy = true;
  controller = new AbortController();
  errorBox.hidden = true;
  copyButton.hidden = true;
  result.hidden = true;
  reason.hidden = engineData.hidden = true;
  output.replaceChildren();
  working.textContent = 'Checking route…';
  pill('thinking', 'Checking route…');
  renderControls();
  try {
    const source = explicitContext ?? await captureCurrent();
    if (!source) throw new Error('Could not read the current page. Close the island and try again.');
    settings = await readSettings();
    refreshPolicy();
    const response = await engine.run({
      ...settings, hostname: source.hostname, sourceHostname: source.sourceHostname, action: selectedAction, signal: controller.signal,
      text: actionText(selectedAction, source),
      image: selectedImage, question: question.value, tone,
    }, {
      onRoute: route => {
        locked = route.locked;
        working.textContent = routeDetail(route.reason);
        const cloud = route.mode === 'only_in_cloud' || route.mode === 'prefer_in_cloud';
        const started = performance.now();
        window.clearInterval(activityTimer);
        const activity = () => pill('thinking', cloud ? `Cloud  ${((performance.now() - started) / 1000).toFixed(1)} s` : 'Nano thinking…');
        activity();
        activityTimer = window.setInterval(activity, 200);
        reason.textContent = routeDetail(route.reason);
        reason.hidden = false;
      },
      onDownload: progress => {
        working.textContent = `Downloading Gemini Nano ${Math.round(progress * 100)}%`;
        pill('thinking', working.textContent);
      },
      onText: text => {
        result.hidden = false;
        byId('engine').dataset.engine = 'working';
        byId('engine-label').textContent = 'Writing…';
        output.textContent = text;
      },
      onEntry: async entry => {
        try { await extensionLedger.record(entry); }
        catch {
          errorBox.textContent = 'This answer could not be saved to the Privacy Ledger.';
          errorBox.hidden = false;
        }
      },
    });
    const { entry, replies } = response;
    answer = response.text;
    result.hidden = false;
    const local = entry.actualSource === 'on_device';
    const state = local ? 'on-device' : 'cloud';
    const latency = formatLatency(entry.latencyMs);
    byId('engine').dataset.engine = state;
    byId('engine-label').textContent = routeLabel(local, entry.reason);
    const count = entry.charsSentToCloud.toLocaleString();
    engineData.textContent = `${latency}  ${count} characters sent`;
    engineData.hidden = false;
    reason.textContent = routeDetail(entry.reason);
    reason.hidden = false;
    if (replies) {
      output.replaceChildren();
      for (const [index, draft] of replies.entries()) {
        const card = document.createElement('div');
        card.className = 'draft';
        const header = document.createElement('div');
        header.className = 'draft-header';
        const label = document.createElement('strong');
        label.textContent = `Draft ${index + 1}`;
        header.append(label);
        const button = addChoice(header, 'Copy', () => { void copyText(button, draft); });
        button.className = 'compact';
        button.setAttribute('aria-label', `Copy draft ${index + 1}`);
        const paragraph = document.createElement('p');
        paragraph.textContent = draft;
        card.append(header, paragraph);
        output.append(card);
      }
    } else {
      renderText(output, answer);
      renderGrounding(output, response.grounding, response.caveat);
      copyButton.hidden = false;
    }
    window.clearInterval(activityTimer);
    pill(state, `${local ? 'This laptop' : 'Cloud'}  ${latency}  ${count} characters sent`);
    void refreshLedger().catch(() => undefined);
  } catch (error) {
    window.clearInterval(activityTimer);
    result.hidden = true;
    setError(friendlyError(error));
  } finally {
    window.clearInterval(activityTimer);
    controller = undefined;
    if (selectedAction === 'image') image = undefined;
    busy = false;
    working.textContent = '';
    renderControls();
    if (queuedAction) {
      const queued = queuedAction;
      queuedAction = undefined;
      void handleMenuAction(queued);
    }
  }
}

byId('action-form').addEventListener('submit', event => {
  event.preventDefault();
  if (event.isTrusted) void run(action);
});
copyButton.addEventListener('click', () => { void copyText(copyButton, answer); });
lock.addEventListener('click', async event => {
  if (!event.isTrusted || !context || busy) return;
  const host = context.hostname;
  try {
    const latest = await readSettings();
    const lockSite = !locked;
    const userLocks = latest.userLocks.filter(value => value !== host);
    const userUnlocks = latest.userUnlocks.filter(value => value !== host);
    (lockSite ? userLocks : userUnlocks).push(host);
    await chrome.storage.sync.set({ userLocks, userUnlocks });
    settings = { ...latest, userLocks, userUnlocks };
    refreshPolicy();
    pill(locked ? 'locked' : 'idle', locked ? 'Locked to this laptop' : 'Hybrid Island');
  } catch (error) { setError(friendlyError(error)); }
});
byId('stop').addEventListener('click', () => { queuedAction = undefined; controller?.abort(); });
byId('hide-site').addEventListener('click', () => port?.postMessage({ type: 'hide-site' }));
byId('close').addEventListener('click', () => port?.postMessage({ type: 'close' }));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') port?.postMessage({ type: 'close' });
  if (event.key === 'Tab') {
    const items = [...document.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled),iframe')]
      .filter(item => !item.closest('[hidden]') && !item.hidden);
    const first = items[0], last = items.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
});
byId('ledger').addEventListener('click', () => { void chrome.runtime.openOptionsPage(); });
byId('nano-setup').addEventListener('click', () => { void chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') }); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync') void readSettings().then(value => { settings = value; if (engine) refreshPolicy(); });
  if (area === 'local' && changes.privacyLedger) void refreshLedger().catch(() => undefined);
});

async function handleMenuAction(data: Capture) {
  if (data.error) {
    setError(data.error);
    return;
  }
  const requested = data.automatic;
  if (!requested) return;
  image = data.image;
  action = requested;
  renderControls();
  const status = await checkNanoAvailability(requested === 'image');
  if ((locked || engine.setupNotice) && (status === 'downloadable' || status === 'downloading') && !navigator.userActivation.isActive) {
    working.textContent = 'Click the action below to start Nano.';
    pill(locked ? 'locked' : 'idle', 'Click to start Nano');
  } else await run(requested, data.context);
}

async function connect() {
  const id = location.hash.slice(1);
  const session = await chrome.runtime.sendMessage({ type: 'channel/read', id });
  if (!session?.nonce || !session.origin || window.parent === window) {
    setError('Open the island from a web page to get started.');
    return;
  }
  const connectPort = (event: MessageEvent) => {
    if (!acceptsChannel(event, window.parent, session.origin, session.nonce)) return;
    window.removeEventListener('message', connectPort);
    port = event.ports[0];
    port.onmessage = async ({ data }: MessageEvent<unknown>) => {
      if (data && typeof data === 'object' && 'type' in data && data.type === 'focus') {
        byId('close').focus();
        return;
      }
      if (!isCapture(data, session.origin)) return;
      const first = !context;
      if (context && context.url !== data.context.url) {
        queuedAction = undefined;
        controller?.abort();
        image = undefined;
        answer = '';
        result.hidden = true;
        errorBox.hidden = true;
        question.value = '';
      }
      if (!data.loadingImage && !data.captureId) image = data.image;
      context = data.context;
      byId('host').classList.add('data');
      byId('host').textContent = context.hostname;
      byId('host').title = context.title;
      refreshPolicy();
      if (first && !data.loadingImage && !data.automatic) pill(locked ? 'locked' : 'idle', locked ? 'Locked to this laptop' : 'Hybrid Island');
      if (data.captureId) resolveCapture?.(data);
      if (data.automatic || data.error) {
        if (busy) queuedAction = data;
        else await handleMenuAction(data);
      }
    };
    byId('close').focus();
    new ResizeObserver(() => port?.postMessage({ type: 'resize', height: Math.ceil(panel.getBoundingClientRect().height) })).observe(panel);
  };
  window.addEventListener('message', connectPort);
  window.parent.postMessage({ type: 'hybrid-island/ready' }, session.origin);
}

void (async () => {
  const [saved, local] = await Promise.all([readSettings(), chrome.storage.local.get('appCheckDebugToken')]);
  settings = saved;
  action = settings.defaultAction;
  engine = createHybridEngine({ kind: 'extension', debugToken: typeof local.appCheckDebugToken === 'string' ? local.appCheckDebugToken : undefined });
  await engine.ready;
  const policy = (document as Document & { featurePolicy?: { allowsFeature(name: string): boolean } }).featurePolicy;
  if (policy && !policy.allowsFeature('language-model')) {
    byId('setup').textContent = 'This page blocks embedded Nano. Open Nano setup to check the model in the extension, then try a regular HTML page. Locked actions still refuse cloud.';
    byId('setup').hidden = false;
  } else byId('setup').textContent = engine.setupNotice;
  byId('setup').hidden = !byId('setup').textContent;
  renderControls();
  void refreshLedger().catch(() => undefined);
  await connect();
})().catch(error => setError(friendlyError(error)));
