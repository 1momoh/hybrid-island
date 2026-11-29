import { createHybridEngine, friendlyError } from '../src/ai/hybrid';
import { appendEntry, ledgerTotals } from '../src/core/ledger';
import type { LedgerEntry } from '../src/core/ledger';
import type { Action } from '../src/core/prompts';
import { byId, copyText, formatLatency } from '../src/extension/ui';

const input = byId<HTMLTextAreaElement>('play-input');
const lockSwitch = byId<HTMLInputElement>('play-lock');
const output = byId('play-output');
const engineLabel = byId('play-engine');
const badge = byId('play-badge');
const note = byId('play-note');
const reason = byId('play-reason');
const ledger = byId('play-ledger');
const controls = [...document.querySelectorAll<HTMLButtonElement>('button[data-action]')];
let history: LedgerEntry[] = [];
let engine: ReturnType<typeof createHybridEngine> | undefined;

try {
  engine = createHybridEngine({ kind: 'web' });
  note.textContent = engine.setupNotice;
} catch (error) {
  note.textContent = friendlyError(error);
  for (const button of controls) button.disabled = true;
}

for (const button of controls) {
  button.addEventListener('click', async () => {
    if (!engine) return;
    const action = button.dataset.action as Action;
    for (const control of controls) control.disabled = true;
    lockSwitch.disabled = input.disabled = true;
    badge.dataset.engine = 'working';
    engineLabel.textContent = 'Checking route…';
    output.textContent = '';
    reason.hidden = true;
    const hostname = location.hostname || 'playground.local';
    try {
      const result = await engine.run({
        hostname, action, text: input.value, tone: 'Shorter',
        userLocks: lockSwitch.checked ? [hostname] : [],
      }, {
        onRoute: route => { engineLabel.textContent = 'Working'; reason.textContent = route.reason; reason.hidden = false; },
        onText: text => { output.textContent = text; },
        onDownload: fraction => { engineLabel.textContent = `Downloading Gemini Nano ${Math.round(fraction * 100)}%`; },
        onEntry: async entry => {
          history = appendEntry(history, entry);
          const totals = ledgerTotals(history);
          ledger.textContent = `Privacy Ledger · ${totals.sent.toLocaleString()} characters sent in this tab`;
        },
      });
      const local = result.entry.actualSource === 'on_device';
      badge.dataset.engine = local ? 'local' : 'cloud';
      engineLabel.textContent = `${local ? 'On-device' : 'Cloud'} · ${formatLatency(result.entry.latencyMs)}`;
      reason.textContent = `${result.entry.reason} · ${result.entry.charsSentToCloud.toLocaleString()} characters sent`;
      reason.hidden = false;
      if (result.replies) {
        output.replaceChildren();
        for (const [index, text] of result.replies.entries()) {
          const draft = document.createElement('div');
          draft.className = 'play-draft';
          const content = document.createElement('p');
          content.textContent = text;
          const copy = document.createElement('button');
          copy.type = 'button';
          copy.textContent = 'Copy';
          copy.setAttribute('aria-label', `Copy draft ${index + 1}`);
          copy.addEventListener('click', () => { void copyText(copy, text); });
          draft.append(content, copy);
          output.append(draft);
        }
      } else output.textContent = result.text;
    } catch (error) {
      const message = friendlyError(error);
      badge.dataset.engine = 'error';
      engineLabel.textContent = message.includes('nothing was sent') ? 'Locked · request refused' : 'Could not run';
      output.textContent = message;
      reason.hidden = true;
    } finally {
      for (const control of controls) control.disabled = false;
      lockSwitch.disabled = input.disabled = false;
    }
  });
}
