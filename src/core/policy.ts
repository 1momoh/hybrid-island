import type { InferenceMode } from 'firebase/ai';
import { ON_DEVICE_BUDGET } from './tokens';
import type { Action } from './prompts';
import type { NanoAvailability } from './nano';

export const DEFAULT_SENSITIVE_DOMAINS = [
  'mail.google.com', 'outlook.live.com', 'outlook.office.com', 'outlook.office365.com',
  'mail.yahoo.com', 'mail.proton.me', 'mail.icloud.com', 'fastmail.com',
  '*bank*', 'paypal.com', 'chase.com', 'wellsfargo.com', 'bankofamerica.com',
  'capitalone.com', 'stripe.com', 'venmo.com', '*creditunion*',
  '*health*', '*mychart*', 'irs.gov', 'ssa.gov', 'medicare.gov', 'benefits.gov', 'va.gov',
];

export interface SitePolicy {
  hostname: string;
  sourceHostname?: string;
  userLocks?: readonly string[];
  userUnlocks?: readonly string[];
  sensitivePatterns?: readonly string[];
}

export function matchesDomain(hostname: string, pattern: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const normalized = pattern.trim().toLowerCase().replace(/\.$/, '');
  if (!/^(?=.*[a-z0-9])[a-z0-9.*-]{1,253}$/.test(normalized)) return false;
  if (!normalized.includes('*')) return host === normalized || host.endsWith('.' + normalized);
  const matches = (glob: string) => {
    const segments = glob.split(/\*+/);
    const prefix = segments.shift() ?? '';
    const suffix = segments.pop() ?? '';
    if (!host.startsWith(prefix) || !host.endsWith(suffix) || prefix.length + suffix.length > host.length) return false;
    let cursor = prefix.length;
    for (const segment of segments) {
      const index = host.indexOf(segment, cursor);
      if (index < 0 || index + segment.length > host.length - suffix.length) return false;
      cursor = index + segment.length;
    }
    return true;
  };
  return matches(normalized) || (normalized.startsWith('*.') && matchesDomain(host, normalized.slice(2)));
}

export function isSiteLocked({ hostname, sourceHostname, userLocks = [], userUnlocks = [], sensitivePatterns = [] }: SitePolicy): boolean {
  if (sourceHostname && sourceHostname !== hostname && isSiteLocked({ hostname: sourceHostname, userLocks, userUnlocks, sensitivePatterns })) return true;
  const exact = (pattern: string) => pattern.trim().toLowerCase().replace(/\.$/, '') === hostname.toLowerCase().replace(/\.$/, '');
  if (userLocks.some(exact)) return true;
  if (userUnlocks.some(exact)) return false;
  if (userLocks.some(pattern => matchesDomain(hostname, pattern))) return true;
  if (userUnlocks.some(pattern => matchesDomain(hostname, pattern))) return false;
  return [...DEFAULT_SENSITIVE_DOMAINS, ...sensitivePatterns].some(pattern => matchesDomain(hostname, pattern));
}

export interface Route {
  mode: InferenceMode;
  locked: boolean;
  strategy: 'single' | 'map-reduce';
  reason: string;
  allowed: boolean;
  refusal?: string;
}

export const LOCKED_REFUSAL = "Locked to this device and Gemini Nano isn't available here — nothing was sent.";

export function decideRoute(input: SitePolicy & { action: Action; estTokens: number; nanoAvailability: NanoAvailability }): Route {
  const locked = isSiteLocked(input);
  const long = input.estTokens > ON_DEVICE_BUDGET;
  if (input.action === 'factcheck') return {
    mode: 'only_in_cloud' as InferenceMode, locked, strategy: 'single',
    reason: 'fresh facts need Google Search', allowed: !locked,
    ...(locked ? { refusal: "Locked site: fresh-facts lookup needs the cloud, so I didn't send anything." } : {}),
  };
  if (locked) {
    const strategy = long && input.action === 'summarize' ? 'map-reduce' : 'single';
    const base = { mode: 'only_on_device', locked, strategy } as const;
    if (input.nanoAvailability === 'unavailable') {
      return { ...base, reason: 'locked site · Nano unavailable', allowed: false, refusal: LOCKED_REFUSAL };
    }
    if (long && strategy === 'single') {
      return { ...base, reason: 'locked site · over the device budget', allowed: false, refusal: 'This input is too long for Nano. Select a shorter passage or summarize the page locally.' };
    }
    const download = input.nanoAvailability === 'available' ? '' : ' · model download required';
    return { ...base, reason: 'locked site' + (strategy === 'map-reduce' ? ' · local sections' : '') + download, allowed: true };
  }
  return {
    mode: long ? 'prefer_in_cloud' : 'prefer_on_device',
    reason: long ? `long page (~${input.estTokens} tokens) → cloud`
      : input.nanoAvailability === 'available' ? 'private · instant · works offline' : 'device preferred · Nano not ready',
    locked, strategy: 'single', allowed: true,
  };
}
