import { appendEntry, LEDGER_KEY } from '../core/ledger';
import { fetchImage, normalizeImage } from './image';
import { extensionLedger } from './settings';

chrome.runtime.onInstalled.addListener(({ reason }) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'explain', title: 'Explain with Hybrid Island', contexts: ['selection'] });
    chrome.contextMenus.create({ id: 'image', title: 'Describe with Hybrid Island', contexts: ['image'] });
  });
  if (reason === 'install') void chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') });
});

async function sendToTab(id: number | undefined, message: object) {
  if (id === undefined) return;
  try {
    await chrome.tabs.sendMessage(id, message, { frameId: 0 });
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId: id, frameIds: [0] }, files: ['content.js'] });
      await chrome.tabs.sendMessage(id, message, { frameId: 0 });
    } catch {
      await chrome.action.setBadgeText({ tabId: id, text: '!' });
      await chrome.action.setTitle({ tabId: id, title: 'Hybrid Island needs an HTML web page. Chrome restricts this document; open a regular HTTP(S) page.' });
    }
  }
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'toggle-island') return;
  const active = tab ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  await sendToTab(active?.id, { type: 'island/toggle' });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  let sourceHostname: string | undefined;
  try { sourceHostname = new URL(info.frameUrl ?? info.pageUrl ?? tab?.url ?? '').hostname; } catch { return; }
  if (info.menuItemId === 'explain') {
    await sendToTab(tab?.id, { type: 'island/explain', selection: info.selectionText ?? '', sourceHostname });
  } else if (info.menuItemId === 'image' && info.srcUrl) {
    const job = crypto.randomUUID();
    await sendToTab(tab?.id, { type: 'island/image-start', job, sourceHostname });
    const url = info.srcUrl;
    try {
      const image = await normalizeImage(await fetchImage(url, 'omit'));
      await sendToTab(tab?.id, { type: 'island/image', job, image });
    } catch {
      await sendToTab(tab?.id, { type: 'island/image', job, url });
    }
  }
});

let channelQueue: Promise<unknown> = Promise.resolve();
let ledgerQueue: Promise<unknown> = Promise.resolve();
const keys = /^[0-9a-f-]{36}$/;
const ownPage = (sender: chrome.runtime.MessageSender, page: string) =>
  sender.url?.split('#', 1)[0] === chrome.runtime.getURL(page);

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message.type !== 'string') return;
  const tabId = sender.tab?.id;
  let work: Promise<unknown>;
  if (message.type === 'channel/register' && tabId !== undefined && sender.frameId === 0 &&
      /^https?:/.test(sender.url ?? '') && keys.test(message.id) && keys.test(message.nonce)) {
    work = chrome.storage.session.set({ [`channel-${tabId}`]: {
      id: message.id, nonce: message.nonce, origin: sender.origin, ts: Date.now(),
    } }).then(() => ({ ok: true }));
  } else if (message.type === 'channel/read' && tabId !== undefined && ownPage(sender, 'island.html') &&
      sender.frameId !== 0 && keys.test(message.id)) {
    const key = `channel-${tabId}`;
    work = channelQueue.catch(() => undefined).then(async () => {
      const stored = await chrome.storage.session.get(key);
      const session = stored[key] as { id: string; nonce: string; origin: string; ts: number } | undefined;
      if (!session || session.id !== message.id || Date.now() - session.ts > 30_000) return undefined;
      await chrome.storage.session.remove(key);
      return { nonce: session.nonce, origin: session.origin };
    });
    channelQueue = work;
  } else if (message.type === 'island/setup' && tabId !== undefined && sender.frameId === 0) {
    work = chrome.tabs.create({ url: chrome.runtime.getURL('onboarding.html') }).then(() => ({ ok: true }));
  } else if ((message.type === 'ledger/record' && ownPage(sender, 'island.html')) ||
             (message.type === 'ledger/clear' && ownPage(sender, 'options.html'))) {
    work = ledgerQueue.catch(() => undefined).then(async () => {
      if (message.type === 'ledger/clear') await chrome.storage.local.remove(LEDGER_KEY);
      else {
        const entries = await extensionLedger.read();
        await chrome.storage.local.set({ [LEDGER_KEY]: appendEntry(entries, message.entry) });
      }
      return { ok: true };
    });
    ledgerQueue = work;
  } else return;
  void work.then(value => reply(value ?? null), () => reply(null));
  return true;
});

chrome.tabs.onRemoved.addListener(id => {
  void chrome.storage.session.remove(`channel-${id}`);
});

chrome.action.onClicked.addListener(tab => { void sendToTab(tab.id, { type: 'island/toggle' }); });
