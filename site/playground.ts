import { createHybridEngine, friendlyError } from '../src/ai/hybrid';
import { appendEntry, ledgerTotals } from '../src/core/ledger';
import type { LedgerEntry } from '../src/core/ledger';
import type { Action } from '../src/core/prompts';
import { renderText, renderGrounding } from '../src/extension/render';
import { estimateTokens } from '../src/core/tokens';
import { byId, copyText, formatLatency, routeDetail, routeLabel } from '../src/extension/ui';

const input = byId<HTMLTextAreaElement>('play-input');
const lockSwitch = byId<HTMLInputElement>('play-lock');
const output = byId('play-output');
const engineLabel = byId('play-engine');
const badge = byId('play-badge');
const note = byId('play-note');
const reason = byId('play-reason');
const data = byId('play-data');
const ledger = byId('play-ledger');
const controls = [...document.querySelectorAll<HTMLButtonElement>('button[data-action]')];
let history: LedgerEntry[] = [];
let engine: ReturnType<typeof createHybridEngine> | undefined;

const cloudSetup = 'Cloud answers need one more setup step from the builder. You can use Gemini Nano on this laptop if it’s on.';

try {
  engine = createHybridEngine({ kind: 'web' });
  note.textContent = engine.setupNotice ? cloudSetup : '';
} catch (error) {
  note.textContent = friendlyError(error);
  for (const button of controls) button.disabled = true;
}

function meter() { byId('play-meter').textContent = `~${estimateTokens(input.value).toLocaleString()} tokens / ${input.value.length.toLocaleString()} chars`; }
input.addEventListener('input', meter);
const shortSample = input.value;
byId('preset-short').addEventListener('click', () => { input.value = shortSample; meter(); });
byId('preset-long').addEventListener('click', () => { input.value = 'A community library shares books and hosts free events. '.repeat(460).slice(0, 24800); meter(); });
meter();
for (const button of controls) {
  button.addEventListener('click', async () => {
    if (!engine) return;
    const action = button.dataset.action as Action;
    const selectedSentence = input.value.slice(input.selectionStart, input.selectionEnd);
    if (action === 'factcheck' && !selectedSentence.trim()) { note.textContent = 'Select a sentence in the source field first.'; return; }
    for (const control of controls) control.disabled = true;
    byId<HTMLButtonElement>('preset-short').disabled = byId<HTMLButtonElement>('preset-long').disabled = true;
    lockSwitch.disabled = input.disabled = true;
    badge.dataset.engine = 'working';
    engineLabel.textContent = 'Checking route…';
    badge.hidden = false;
    data.hidden = true;
    output.textContent = '';
    output.classList.remove('failed');
    output.classList.add('loading');
    reason.hidden = true;
    const hostname = location.hostname || 'playground.local';
    try {
      const result = await engine.run({
        hostname, action, text: action === 'factcheck' ? selectedSentence : input.value, tone: 'Shorter',
        userLocks: lockSwitch.checked ? [hostname] : [],
      }, {
        onRoute: route => { engineLabel.textContent = 'Working'; reason.textContent = routeDetail(route.reason); reason.hidden = false; },
        onText: text => { output.textContent = text; },
        onDownload: fraction => { engineLabel.textContent = `Downloading Gemini Nano ${Math.round(fraction * 100)}%`; },
        onEntry: async entry => {
          history = appendEntry(history, entry);
          const totals = ledgerTotals(history);
          ledger.textContent = `${totals.sent.toLocaleString()} characters sent in this tab`;
        },
      });
      const local = result.entry.actualSource === 'on_device';
      badge.dataset.engine = local ? 'local' : 'cloud';
      engineLabel.textContent = routeLabel(local, result.entry.reason);
      data.textContent = `${formatLatency(result.entry.latencyMs)}  ${result.entry.charsSentToCloud.toLocaleString()} characters sent`;
      data.hidden = false;
      reason.textContent = routeDetail(result.entry.reason);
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
      } else { renderText(output, result.text); renderGrounding(output, result.grounding, result.caveat); }
    } catch (error) {
      const detail = friendlyError(error);
      const message = engine.setupNotice && detail.includes(engine.setupNotice)
        ? detail.replace(engine.setupNotice, cloudSetup)
        : /app.?check|cloud setup|configured cloud/i.test(detail) ? cloudSetup + (detail.includes('Nothing was sent.') ? ' Nothing was sent.' : '') : detail;
      badge.dataset.engine = 'error';
      engineLabel.textContent = message.includes('nothing was sent') ? 'Locked request refused' : 'Could not run';
      output.classList.add('failed');
      output.textContent = message;
      reason.hidden = true;
    } finally {
      output.classList.remove('loading');
      for (const control of controls) control.disabled = false;
      lockSwitch.disabled = input.disabled = false;
      byId<HTMLButtonElement>('preset-short').disabled = byId<HTMLButtonElement>('preset-long').disabled = false;
    }
  });
}
