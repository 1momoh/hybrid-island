import { cleanText, MAX_PAGE_CHARS, MAX_SELECTION_CHARS } from '../core/prompts';
import type { ImageInput, PageContext } from '../core/prompts';
import type { Capture, PillState } from '../core/channel';
import { fetchImage, IMAGE_ERROR, normalizeImage } from './image';
import { readSettings } from './settings';
import { isSiteLocked } from '../core/policy';

const extensionOrigin = chrome.runtime.getURL('').replace(/\/$/, '');
const host = document.createElement('div');
host.setAttribute('data-hybrid-island', '');
host.style.setProperty('all', 'initial', 'important');
for (const [property, value] of Object.entries({
  position: 'fixed', top: '8px', left: '50%', transform: 'translateX(-50%)',
  'z-index': '2147483647', 'pointer-events': 'none', width: 'max-content', 'max-width': '100vw',
})) host.style.setProperty(property, value, 'important');
const shadow = host.attachShadow({ mode: 'closed' });
const stylesheet = new CSSStyleSheet();
stylesheet.replaceSync(`
  :host { color-scheme: dark light; }
  .dock { display: grid; justify-items: center; width: max-content; max-width: 100vw; }
  button {
    display: flex; align-items: center; gap: 8px; pointer-events: auto; cursor: pointer;
    max-width: calc(100vw - 24px); min-height: 34px; padding: 0 13px;
    border: 1px solid #ffffff26; border-radius: 999px; color: #f3f5f5;
    background: #0b0b0feb; backdrop-filter: blur(20px); box-shadow: 0 4px 20px #0006, 0 0 14px var(--halo, transparent);
    font: 600 11px/1 system-ui, -apple-system, sans-serif; letter-spacing: .015em;
    transition: transform .35s cubic-bezier(.2,1.55,.45,1), box-shadow .25s;
  }
  button:hover { transform: scale(1.05); }
  button:focus-visible { outline: 2px solid #a6f4ca; outline-offset: 2px; }
  .title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .dot { flex: 0 0 6px; height: 6px; border-radius: 50%; background: var(--signal, #a5a5b1); box-shadow: 0 0 7px var(--signal, transparent); }
  [data-state="on-device"] { --signal: #79efad; --halo: #64eaa43b; }
  [data-state="cloud"] { --signal: #88baff; --halo: #83baff45; }
  [data-state="locked"], [data-state="thinking"] { --signal: #ffc47c; --halo: #ffc47c32; }
  [data-state="error"] { --signal: #ff8d95; --halo: #ff8d9532; }
  .lock { font-size: 11px; color: #ffc47c; }
  iframe { display: block; pointer-events: auto; width: min(420px, calc(100vw - 16px)); height: 330px; max-height: calc(100vh - 54px);
    margin-top: 7px; border: 0; border-radius: 24px; color-scheme: dark; box-shadow: 0 16px 64px #0007;
    opacity: 1; transform: scale(1); transform-origin: top; background: #0b0b0f;
    transition: height .36s cubic-bezier(.2,1.2,.35,1), opacity .22s, transform .37s cubic-bezier(.2,1.35,.35,1), visibility .22s;
  }
  iframe[data-open="false"] { height: 0 !important; opacity: 0; transform: scale(.67,.38); visibility: hidden; pointer-events: none; }
  .hidden { display: none; }
  @media (prefers-reduced-motion: reduce) { iframe, button { transition: none; } }
  @media (prefers-color-scheme: light) { button { border-color: #ffffff52; } }
`);
shadow.adoptedStyleSheets = [stylesheet];

const dock = document.createElement('div');
dock.className = 'dock';
const pill = document.createElement('button');
pill.type = 'button';
pill.setAttribute('aria-expanded', 'false');
pill.title = 'Toggle Hybrid Island (Alt+I)';
const dot = document.createElement('span');
dot.className = 'dot';
dot.setAttribute('aria-hidden', 'true');
const label = document.createElement('span');
label.className = 'title';
label.textContent = 'Hybrid Island';
const lock = document.createElement('span');
lock.className = 'lock';
lock.textContent = '🔒︎';
lock.title = 'Locked to this device';
lock.setAttribute('aria-label', 'Locked to this device');
lock.hidden = true;
pill.append(dot, label, lock);
dock.append(pill);
shadow.append(dock);
document.documentElement.append(host);

let frame: HTMLIFrameElement | undefined;
let opening: Promise<void> | undefined;
let port: MessagePort | undefined;
let open = false;
let visible = true;
let lastSelection = '';
let pending: Capture | undefined;
let imageJob = '';
let selectionTimer = 0;
const states: PillState[] = ['idle', 'thinking', 'on-device', 'cloud', 'locked', 'error'];

function updateVisibility() {
  dock.classList.toggle('hidden', Boolean(document.fullscreenElement) || (!visible && !open));
}
async function refreshPreferences() {
  const settings = await readSettings();
  visible = settings.showIsland;
  if (!port) {
    const locked = isSiteLocked({ ...settings, hostname: location.hostname });
    lock.hidden = !locked;
    if (!pill.dataset.state || ['locked', 'idle'].includes(pill.dataset.state)) {
      pill.dataset.state = locked ? 'locked' : 'idle';
      label.textContent = locked ? 'Locked · device only' : 'Hybrid Island';
    }
  }
  updateVisibility();
}
void refreshPreferences().catch(() => undefined);
chrome.storage.onChanged.addListener((_changes, area) => {
  if (area === 'sync') void refreshPreferences().catch(() => undefined);
});
document.addEventListener('fullscreenchange', updateVisibility);

function extractContext(selection?: string): PageContext {
  const root = document.querySelector('main, [role="main"]') ?? document.querySelector('article') ?? document.body;
  const ignored = 'script,style,nav,footer,header,aside,noscript,template,iframe,button,input,textarea,select,form,[role="navigation"],[hidden],[aria-hidden="true"],[contenteditable="true"]';
  const block = /^(ARTICLE|ASIDE|BLOCKQUOTE|DIV|DL|DT|DD|H[1-6]|LI|MAIN|P|PRE|SECTION|TABLE|TD|TR)$/;
  const sections: string[] = [];
  let size = 0;
  if (root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node instanceof Element && node.matches(ignored)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    for (let node = walker.nextNode(); node && size < MAX_PAGE_CHARS; node = walker.nextNode()) {
      const part = node.nodeType === Node.TEXT_NODE ? node.textContent ?? ''
        : node.nodeName === 'BR' ? '\n' : block.test(node.nodeName) ? '\n\n' : '';
      if (!part) continue;
      const excerpt = part.slice(0, MAX_PAGE_CHARS - size);
      sections.push(excerpt);
      size += excerpt.length;
    }
  }
  return {
    title: document.title.slice(0, 500), url: location.href, hostname: location.hostname,
    text: cleanText(sections.join('')),
    selection: cleanText((selection ?? (document.getSelection()?.toString() || lastSelection)).slice(0, MAX_SELECTION_CHARS)),
  };
}

function send(capture: Capture) {
  if (port) port.postMessage(capture);
  else if (capture.automatic || capture.error) pending = capture;
}

function onPanelMessage(event: MessageEvent) {
  const message = event.data;
  if (!message || typeof message !== 'object') return;
  if (message.type === 'resize' && frame && Number.isFinite(message.height)) {
    frame.style.height = `${Math.min(850, Math.max(220, message.height))}px`;
  }
  if (message.type === 'state' && states.includes(message.state) && typeof message.text === 'string') {
    pill.dataset.state = message.state;
    label.textContent = message.text.slice(0, 100);
    lock.hidden = !message.locked;
  }
  if (message.type === 'lock') lock.hidden = !message.locked;
  if (message.type === 'capture/request' && Number.isSafeInteger(message.id)) {
    send({ context: extractContext(), captureId: message.id });
  }
  if (message.type === 'close') { void setOpen(false); pill.focus(); }
}

async function mountPanel() {
  const id = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  const registration = await chrome.runtime.sendMessage({ type: 'channel/register', id, nonce });
  if (!registration?.ok) throw new Error('Could not connect');
  const panel = document.createElement('iframe');
  panel.title = 'Hybrid Island controls';
  panel.src = chrome.runtime.getURL('island.html') + '#' + id;
  panel.allow = 'language-model *; clipboard-write *';
  panel.dataset.open = String(open);
  panel.inert = !open;
  frame = panel;

  let timeout = 0;
  const ready = (event: MessageEvent) => {
    if (event.source !== panel.contentWindow || event.origin !== extensionOrigin || event.data?.type !== 'hybrid-island/ready') return;
    window.removeEventListener('message', ready);
    window.clearTimeout(timeout);
    const channel = new MessageChannel();
    port = channel.port1;
    port.onmessage = onPanelMessage;
    panel.contentWindow?.postMessage({ type: 'hybrid-island/connect', nonce }, extensionOrigin, [channel.port2]);
    port.postMessage({ context: extractContext() } satisfies Capture);
    if (pending) port.postMessage(pending);
    pending = undefined;
  };
  window.addEventListener('message', ready);
  timeout = window.setTimeout(() => {
    window.removeEventListener('message', ready);
    panel.remove();
    frame = undefined;
    pending = undefined;
    pill.dataset.state = 'error';
    label.textContent = 'Island unavailable on this page';
    void setOpen(false);
  }, 7_000);
  dock.append(panel);
}

async function setOpen(next: boolean) {
  open = next;
  pill.setAttribute('aria-expanded', String(open));
  updateVisibility();
  if (next && !frame) {
    opening ??= mountPanel().catch(() => {
      pending = undefined;
      pill.dataset.state = 'error';
      label.textContent = 'Could not open the island';
      void setOpen(false);
    }).finally(() => { opening = undefined; });
    await opening;
  }
  if (frame) {
    frame.dataset.open = String(open);
    frame.inert = !open;
  }
  if (next && port) port.postMessage({ context: extractContext() } satisfies Capture);
}

pill.addEventListener('click', event => { if (event.isTrusted) void setOpen(!open); });
document.addEventListener('pointerdown', event => {
  if (event.isTrusted && event.target !== host) lastSelection = '';
}, { capture: true });
document.addEventListener('selectionchange', () => {
  const selection = document.getSelection()?.toString();
  if (selection) lastSelection = selection.slice(0, MAX_SELECTION_CHARS);
  if (!open || !port) return;
  window.clearTimeout(selectionTimer);
  selectionTimer = window.setTimeout(() => send({ context: extractContext() }), 160);
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || sender.tab || !message) return;
  if (message.type === 'island/toggle') void setOpen(!open);
  if (message.type === 'island/explain') {
    void setOpen(true);
    send({ context: extractContext(message.selection), automatic: 'explain' });
  }
  if (message.type === 'island/image-start') {
    imageJob = message.job;
    void setOpen(true);
    pill.dataset.state = 'thinking';
    label.textContent = 'Reading image…';
  }
  if (message.type === 'island/image' && imageJob === message.job) {
    void (async () => {
      try {
        const image: ImageInput = message.image ?? await normalizeImage(await fetchImage(message.url, 'same-origin'));
        if (imageJob === message.job) send({ context: extractContext(), automatic: 'image', image });
      } catch {
        if (imageJob === message.job) send({ context: extractContext(), error: IMAGE_ERROR });
      }
    })();
  }
  reply({ ok: true });
});
