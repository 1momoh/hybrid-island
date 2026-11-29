import { ACTIONS } from '../core/prompts';
import type { Action } from '../core/prompts';
import { LEDGER_KEY } from '../core/ledger';
import type { LedgerEntry, LedgerStorage } from '../core/ledger';

export const DEFAULT_SETTINGS = {
  userLocks: [] as string[],
  userUnlocks: [] as string[],
  defaultAction: 'summarize' as Action,
  showIsland: true,
};

export function domainList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((part): part is string => typeof part === 'string')
    .map(part => part.trim().toLowerCase().replace(/\.$/, ''))
    .filter(part => /^(?=.*[a-z0-9])[a-z0-9.*-]{1,253}$/.test(part)))];
}

export async function readSettings() {
  const saved = await chrome.storage.sync.get(DEFAULT_SETTINGS);
  return {
    userLocks: domainList(saved.userLocks),
    userUnlocks: domainList(saved.userUnlocks),
    defaultAction: ACTIONS.find(action => action === saved.defaultAction) ?? DEFAULT_SETTINGS.defaultAction,
    showIsland: saved.showIsland !== false,
  };
}

export const extensionLedger: LedgerStorage = {
  async read() {
    const local = await chrome.storage.local.get(LEDGER_KEY);
    return Array.isArray(local[LEDGER_KEY]) ? local[LEDGER_KEY] as LedgerEntry[] : [];
  },
  async record(entry) {
    const result = await chrome.runtime.sendMessage({ type: 'ledger/record', entry });
    if (!result?.ok) throw new Error('Could not save the Privacy Ledger.');
  },
  async clear() {
    const result = await chrome.runtime.sendMessage({ type: 'ledger/clear' });
    if (!result?.ok) throw new Error('Could not clear the Privacy Ledger.');
  },
};
