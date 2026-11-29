import { MAX_SELECTION_CHARS } from '../core/prompts';
import type { ImageInput, PageContext } from '../core/prompts';
import type { Capture, PillState } from '../core/channel';
import { fetchImage, IMAGE_ERROR, normalizeImage } from './image';
import { readSettings } from './settings';
import { isSiteLocked } from '../core/policy';

import { extractContext as capturePage } from './capture';

function initialize() {
  if (!(document instanceof HTMLDocument) || document.contentType !== 'text/html' || !document.documentElement) return;
  if (document.querySelector('[data-hybrid-island]')) return;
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
    :host { color-scheme: dark; }
    .dock { position: relative; pointer-events: auto; width: 156px; height: 36px; max-width: calc(100vw - 16px); border-radius: 22px;
      overflow: hidden; background: #09090c; border: 1px solid #ffffff24; box-shadow: 0 12px 48px #0005;
      transition: width .52s cubic-bezier(.22,1.18,.36,1), height .52s cubic-bezier(.22,1.1,.36,1), border-radius .52s cubic-bezier(.22,1.18,.36,1); }
    .dock[data-open="true"] { width: min(440px, calc(100vw - 16px)); border-radius: 28px; }
    button { display: flex; justify-content: center; align-items: center; gap: 8px; width: 100%; height: 36px; padding: 0 12px;
      border: 0; color: #f5f7f5; background: transparent; cursor: grab; white-space: nowrap;
      font: 600 11px/1 system-ui, sans-serif; letter-spacing: .01em; }
    button:focus-visible { outline: 2px solid #a6f4ca; outline-offset: -4px; border-radius: 22px; }
    .dock[data-open="true"] > button { visibility: hidden; pointer-events: none; }
    .title { overflow: hidden; text-overflow: ellipsis; }
    .dot { flex: 0 0 6px; height: 6px; border-radius: 50%; background: var(--signal, #a5a5b1); box-shadow: 0 0 7px var(--signal, transparent); }
    [data-state="on-device"] { --signal: #79efad; }
    [data-state="cloud"] { --signal: #88baff; }
    [data-state="locked"] { --signal: #ffc47c; }
    [data-state="thinking"] { --signal: #79efad; }
    [data-state="thinking"][data-engine="cloud"] { --signal: #88baff; }
  [data-state="thinking"] .dot { animation: pulse 1.1s ease-in-out infinite alternate; }
    [data-state="error"] { --signal: #ff8d95; }
    .lock { color: #ffc47c; }
    iframe { position: absolute; inset: 0; display: block; width: min(440px, calc(100vw - 16px)); height: 100%; border: 0;
      color-scheme: dark; opacity: 1; background: #09090c; transition: opacity .18s .08s; }
    iframe[data-open="false"] { opacity: 0; visibility: hidden; pointer-events: none; }
    .hidden { display: none; }
    @keyframes pulse { to { opacity: .3; transform: scale(.75); } }
    @media (prefers-reduced-motion: reduce) { .dock, iframe { transition: none; } .dot { animation: none !important; } }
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
  let menuSelection: string | undefined;
  let pending: Capture | undefined;
  let imageJob = '';
  let selectionTimer = 0;
  let desiredHeight = 360;
  let sourceHostname: string | undefined;
  let hiddenHere = false;
  let settledTimer = 0;
  let embeddingBlocked = false;
  function sizeShell() {
    dock.dataset.open = String(open);
    dock.style.width = open ? 'min(440px, calc(100vw - 16px))' : `${Math.min(380, Math.max(156, label.textContent!.length * 6.2 + 54))}px`;
    dock.style.height = open ? `${Math.min(desiredHeight, window.innerHeight - 24)}px` : '36px';
  }
  function setState(state: PillState, text: string) {
    pill.dataset.state = state;
    pill.dataset.engine = text.startsWith('Cloud') ? 'cloud' : 'on-device';
    label.textContent = text;
    sizeShell();
    window.clearTimeout(settledTimer);
    if (state === 'on-device' || state === 'cloud') settledTimer = window.setTimeout(() => {
      label.textContent = lock.hidden ? 'Hybrid Island' : 'Locked · device only';
      sizeShell();
    }, 3200);
  }
  const states: PillState[] = ['idle', 'thinking', 'on-device', 'cloud', 'locked', 'error'];

  function updateVisibility() {
    dock.classList.toggle('hidden', Boolean(document.fullscreenElement) || ((!visible || hiddenHere) && !open));
  }
  async function refreshPreferences() {
    const settings = await readSettings();
    visible = settings.showIsland;
    const local = await chrome.storage.local.get(['hiddenIslandSites', 'islandOffset', 'hybridRemotePolicy']);
    hiddenHere = Array.isArray(local.hiddenIslandSites) && local.hiddenIslandSites.includes(location.hostname);
    if (typeof local.islandOffset === 'number') host.style.setProperty('left', `${Math.min(innerWidth - 90, Math.max(90, innerWidth / 2 + local.islandOffset))}px`, 'important');
    const cachedPolicy = local.hybridRemotePolicy as { sensitivePatterns?: unknown } | undefined;
    const cachedPatterns = Array.isArray(cachedPolicy?.sensitivePatterns) ? cachedPolicy.sensitivePatterns.filter((value): value is string => typeof value === 'string') : [];
    if (!port) {
      const locked = isSiteLocked({ ...settings, hostname: location.hostname, sensitivePatterns: cachedPatterns });
      lock.hidden = !locked;
      if (!pill.dataset.state || ['locked', 'idle'].includes(pill.dataset.state)) {
        pill.dataset.state = locked ? 'locked' : 'idle';
        label.textContent = locked ? 'Locked · device only' : 'Hybrid Island';
      }
    }
    sizeShell();
    updateVisibility();
  }
  void refreshPreferences().catch(() => undefined);
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'sync') void refreshPreferences().catch(() => undefined);
  });
  document.addEventListener('fullscreenchange', updateVisibility);

  function extractContext(selection?: string): PageContext {
    return { ...capturePage(selection ?? menuSelection ?? (document.getSelection()?.toString() || lastSelection)), sourceHostname };
  }

  function send(capture: Capture) {
    if (port) port.postMessage(capture);
    else if (capture.automatic || capture.error || capture.loadingImage) pending = capture;
  }

  function onPanelMessage(event: MessageEvent) {
    const message = event.data;
    if (!message || typeof message !== 'object') return;
    if (message.type === 'resize' && frame && Number.isFinite(message.height)) {
      desiredHeight = Math.min(850, Math.max(220, message.height));
      sizeShell();
    }
    if (message.type === 'state' && states.includes(message.state) && typeof message.text === 'string') {
      setState(message.state, message.text.slice(0, 100));
      lock.hidden = !message.locked;
    }
    if (message.type === 'lock') lock.hidden = !message.locked;
    if (message.type === 'capture/request' && Number.isSafeInteger(message.id)) {
      send({ context: extractContext(), captureId: message.id });
    }
    if (message.type === 'hide-site') {
      void chrome.storage.local.get('hiddenIslandSites').then(saved => chrome.storage.local.set({ hiddenIslandSites: [...new Set([...(Array.isArray(saved.hiddenIslandSites) ? saved.hiddenIslandSites : []), location.hostname])] }));
      hiddenHere = true;
      void setOpen(false);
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
    panel.allow = `language-model 'self' ${extensionOrigin}; clipboard-write 'self' ${extensionOrigin}`;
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
      if (!pending && !imageJob) port.postMessage({ context: extractContext() } satisfies Capture);
      else if (!pending) port.postMessage({ context: extractContext(), loadingImage: true } satisfies Capture);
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
      embeddingBlocked = true;
      imageJob = '';
      label.textContent = 'Page policy blocked island · open Nano setup';
      pill.title = 'COEP or page policy may block the embedded island. Open the extension welcome page to check Nano; try a regular HTML page.';
      void setOpen(false);
    }, 7_000);
    dock.append(panel);
  }

  async function setOpen(next: boolean) {
    open = next;
    sizeShell();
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
    if (next && port && !pending) { port.postMessage({ type: 'focus' }); port.postMessage({ context: extractContext() } satisfies Capture); }
  }

  let dragged = false;
  pill.addEventListener('pointerdown', event => {
    const start = event.clientX;
    const origin = host.getBoundingClientRect().left + host.getBoundingClientRect().width / 2;
    dragged = false;
    pill.setPointerCapture(event.pointerId);
    const move = (e: PointerEvent) => {
      if (Math.abs(e.clientX - start) < 5 && !dragged) return;
      dragged = true;
      host.style.setProperty('left', `${Math.min(innerWidth - 90, Math.max(90, origin + e.clientX - start))}px`, 'important');
    };
    const end = () => {
      pill.removeEventListener('pointermove', move);
      if (dragged) void chrome.storage.local.set({ islandOffset: parseFloat(host.style.left) - innerWidth / 2 });
    };
    pill.addEventListener('pointermove', move);
    pill.addEventListener('pointerup', end, { once: true });
  });
  pill.addEventListener('click', event => { if (!event.isTrusted) return;
    if (dragged && event.detail !== 0) { dragged = false; return; }
    dragged = false;
    if (embeddingBlocked) void chrome.runtime.sendMessage({ type: 'island/setup' });
    else void setOpen(!open); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && open) void setOpen(false); });
  let previousUrl = location.href;
  function navigationChanged() {
    if (location.href === previousUrl) return;
    previousUrl = location.href;
    lastSelection = '';
    menuSelection = undefined;
    sourceHostname = undefined;
    imageJob = '';
    pending = undefined;
    if (port) send({ context: extractContext() });
  }
  window.addEventListener('popstate', navigationChanged);
  window.addEventListener('hashchange', navigationChanged);
  // Also catches history.pushState/replaceState in the page's isolated world.
  window.setInterval(navigationChanged, 500);
  window.addEventListener('resize', sizeShell);
  document.addEventListener('pointerdown', event => {
    if (event.isTrusted && event.target !== host) { lastSelection = ''; menuSelection = undefined; sourceHostname = undefined; }
  }, { capture: true });
  document.addEventListener('selectionchange', () => {
    const selection = document.getSelection()?.toString();
    if (selection) { lastSelection = selection.slice(0, MAX_SELECTION_CHARS); menuSelection = undefined; sourceHostname = undefined; }
    if (!open || !port) return;
    window.clearTimeout(selectionTimer);
    selectionTimer = window.setTimeout(() => send({ context: extractContext() }), 160);
  });

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id || sender.tab || !message) return;
    if (message.type === 'island/toggle') void setOpen(!open);
    if (message.type === 'island/explain') {
      sourceHostname = message.sourceHostname;
      menuSelection = typeof message.selection === 'string' ? message.selection.slice(0, MAX_SELECTION_CHARS) : '';
      void setOpen(true);
      send({ context: extractContext(message.selection), automatic: 'explain' });
    }
    if (message.type === 'island/image-start') {
      imageJob = message.job;
      sourceHostname = message.sourceHostname;
      menuSelection = typeof message.selection === 'string' ? message.selection.slice(0, MAX_SELECTION_CHARS) : '';
      void setOpen(true);
      pill.dataset.state = 'thinking';
      label.textContent = 'Reading image…';
      sizeShell();
      send({ context: extractContext(), loadingImage: true });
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

}
initialize();
