import type { InferenceMode, InferenceSource } from 'firebase/ai';
import type { Action } from './prompts';

export interface LedgerEntry {
  ts: number;
  action: Action;
  host: string;
  plannedMode: InferenceMode;
  actualSource: InferenceSource;
  latencyMs: number;
  charsSentToCloud: number;
  charsKeptOnDevice: number;
  reason: string;
  grounded?: boolean;
}

export const LEDGER_LIMIT = 50;
export const LEDGER_KEY = 'privacyLedger';

export function makeEntry(input: Omit<LedgerEntry, 'ts' | 'charsSentToCloud' | 'charsKeptOnDevice'> & { chars: number }, ts = Date.now()): LedgerEntry {
  const { chars, ...entry } = input;
  return {
    ts, ...entry,
    charsSentToCloud: entry.actualSource === 'in_cloud' ? chars : 0,
    charsKeptOnDevice: entry.actualSource === 'on_device' ? chars : 0,
  };
}

export function appendEntry(entries: readonly LedgerEntry[], entry: LedgerEntry): LedgerEntry[] {
  return [entry, ...entries].slice(0, LEDGER_LIMIT);
}

export function ledgerTotals(entries: readonly LedgerEntry[]) {
  return entries.reduce((totals, entry) => {
    totals.onDevice += Number(entry.actualSource === 'on_device');
    totals.cloud += Number(entry.actualSource === 'in_cloud');
    totals.kept += entry.charsKeptOnDevice;
    totals.sent += entry.charsSentToCloud;
    return totals;
  }, { onDevice: 0, cloud: 0, kept: 0, sent: 0 });
}

export interface LedgerStorage {
  read(): Promise<LedgerEntry[]>;
  record(entry: LedgerEntry): Promise<void>;
  clear(): Promise<void>;
}
