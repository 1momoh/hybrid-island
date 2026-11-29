import { ledgerTotals } from '../core/ledger';
import type { LedgerEntry } from '../core/ledger';
import { ACTIONS, ACTION_LABELS } from '../core/prompts';
import { domainList, extensionLedger, readSettings } from './settings';
import { byId, formatLatency, routeLabel, routeDetail } from './ui';

const form = byId<HTMLFormElement>('preferences');
const locks = byId<HTMLTextAreaElement>('locks');
const unlocks = byId<HTMLTextAreaElement>('unlocks');
const visible = byId<HTMLInputElement>('visible');
const action = byId<HTMLSelectElement>('default-action');
const token = byId<HTMLInputElement>('debug-token');
const notice = byId('notice');
const entries = byId('entries');
const ledgerStatus = byId('ledger-status');
let history: LedgerEntry[] = [];

for (const item of ACTIONS) action.add(new Option(ACTION_LABELS[item], item));

function dataSpan(text: string) {
  const span = document.createElement('span');
  span.className = 'data';
  span.textContent = text;
  return span;
}

async function renderLedger() {
  history = await extensionLedger.read();
  const totals = ledgerTotals(history);
  const stats = [
    ['On-device runs', totals.onDevice], ['Cloud runs', totals.cloud],
    ['Characters kept local', totals.kept], ['Characters sent', totals.sent],
  ] as const;
  byId('totals').replaceChildren(...stats.map(([label, value]) => {
    const tile = document.createElement('div');
    const number = document.createElement('strong');
    const caption = document.createElement('span');
    number.textContent = value.toLocaleString();
    caption.textContent = label;
    tile.append(number, caption);
    return tile;
  }));
  entries.replaceChildren();
  for (const entry of history) {
    const row = document.createElement('tr');
    const local = entry.actualSource === 'on_device';
    row.insertCell().append(dataSpan(new Date(entry.ts).toLocaleString()));
    row.insertCell().append(dataSpan(entry.host), document.createElement('br'), ACTION_LABELS[entry.action]);
    const route = row.insertCell();
    route.dataset.engine = local ? 'on-device' : 'cloud';
    const dot = document.createElement('span');
    dot.className = 'status-dot';
    dot.setAttribute('aria-hidden', 'true');
    route.append(dot, ' ', routeLabel(local, entry.reason), document.createElement('br'), dataSpan(formatLatency(entry.latencyMs)));
    row.insertCell().append(dataSpan(entry.charsSentToCloud.toLocaleString()));
    row.insertCell().append(entry.plannedMode, document.createElement('br'), routeDetail(entry.reason));
    entries.append(row);
  }
  if (!history.length) {
    const cell = (entries as HTMLTableSectionElement).insertRow().insertCell();
    cell.colSpan = 5;
    cell.textContent = 'No activity yet. Run an action in the island to record its route.';
  }
  byId<HTMLButtonElement>('clear').disabled = history.length === 0;
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  try {
    const rawLocks = locks.value.split(/\r?\n/).filter(line => line.trim());
    const rawUnlocks = unlocks.value.split(/\r?\n/).filter(line => line.trim());
    if ([...rawLocks, ...rawUnlocks].some(line => domainList([line]).length === 0)) {
      notice.textContent = 'Use hostnames or wildcard patterns without a protocol, path, or spaces.';
      return;
    }
    await chrome.storage.sync.set({
      userLocks: domainList(rawLocks), userUnlocks: domainList(rawUnlocks), defaultAction: action.value, showIsland: visible.checked,
    });
    if (token.value.trim()) await chrome.storage.local.set({ appCheckDebugToken: token.value.trim() });
    else await chrome.storage.local.remove('appCheckDebugToken');
    notice.textContent = 'Preferences saved.';
  } catch { notice.textContent = 'Could not save preferences.'; }
});
byId('export').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({ totals: ledgerTotals(history), entries: history }, null, 2)], { type: 'application/json' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = 'hybrid-island-privacy-ledger.json';
  download.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
byId('clear').addEventListener('click', async () => {
  if (!window.confirm('Clear your Privacy Ledger?')) return;
  try {
    await extensionLedger.clear();
    await renderLedger();
    ledgerStatus.textContent = 'Ledger cleared.';
  } catch { ledgerStatus.textContent = 'Could not clear the ledger.'; }
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.privacyLedger) void renderLedger().catch(() => { ledgerStatus.textContent = 'Could not read the ledger.'; });
});
void (async () => {
  const [settings, local] = await Promise.all([readSettings(), chrome.storage.local.get('appCheckDebugToken')]);
  locks.value = settings.userLocks.join('\n');
  unlocks.value = settings.userUnlocks.join('\n');
  visible.checked = settings.showIsland;
  action.value = settings.defaultAction;
  token.value = typeof local.appCheckDebugToken === 'string' ? local.appCheckDebugToken : '';
  await renderLedger();
})().catch(() => { notice.textContent = 'Could not load preferences.'; });
