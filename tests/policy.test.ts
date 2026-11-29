import { describe, expect, it } from 'vitest';
import { InferenceMode } from 'firebase/ai';
import { decideRoute, LOCKED_REFUSAL, matchesDomain } from '../src/core/policy';
import type { Action } from '../src/core/prompts';

const defaults = { action: 'summarize', estTokens: 100, nanoAvailability: 'available' } as const;
const route = (hostname: string, overrides: Partial<Parameters<typeof decideRoute>[0]> = {}) =>
  decideRoute({ ...defaults, hostname, ...overrides });

describe('privacy policy', () => {
  it.each(['mail.google.com', 'outlook.office.com', 'portal.banking.example', 'patient.health.example', 'pay.paypal.com', 'mychart.example', 'irs.gov'])(
    'hard-locks sensitive hostname %s', host => {
      expect(route(host)).toMatchObject({ locked: true, mode: InferenceMode.ONLY_ON_DEVICE, allowed: true });
    },
  );
  it('does not match domain suffix tricks', () => {
    expect(route('attacker-mail.google.com')).toMatchObject({ locked: false });
    expect(route('mail.google.com.example')).toMatchObject({ locked: false });
  });
  it('matches verified host boundaries and treats punctuation literally', () => {
    expect(matchesDomain('SUB.EXAMPLE.COM.', '*.example.com')).toBe(true);
    expect(matchesDomain('example.com', '*.example.com')).toBe(true);
    expect(matchesDomain('sub.exampleXcom', '*.example.com')).toBe(false);
    expect(matchesDomain('example.com', '*')).toBe(false);
  });
  it('lets the user hard-lock a regular site', () => {
    expect(route('example.org', { userLocks: ['example.org'] }).mode).toBe(InferenceMode.ONLY_ON_DEVICE);
  });
  it('lets the user explicitly unlock a default sensitive host', () => {
    expect(route('mail.google.com', { userUnlocks: ['mail.google.com'] }).mode).toBe(InferenceMode.PREFER_ON_DEVICE);
  });
  it('applies explicit host overrides before broader user patterns', () => {
    expect(route('sub.example.org', { userLocks: ['*.example.org'], userUnlocks: ['sub.example.org'] }).locked).toBe(false);
  });
  it('honors the lock when the same host appears on both lists', () => {
    expect(route('example.org', { userLocks: ['example.org'], userUnlocks: ['example.org'] }).locked).toBe(true);
  });
  it('merges Remote Config patterns with defaults', () => {
    expect(route('wiki.work.example', { sensitivePatterns: ['*.work.example'] }).locked).toBe(true);
    expect(route('mail.google.com', { sensitivePatterns: ['*.work.example'] }).locked).toBe(true);
  });
  it('refuses locked sites when Nano is unavailable without cloud fallback', () => {
    expect(route('mail.google.com', { nanoAvailability: 'unavailable' })).toMatchObject({
      allowed: false, refusal: LOCKED_REFUSAL, mode: InferenceMode.ONLY_ON_DEVICE,
    });
  });
  it.each(['downloadable', 'downloading'] as const)('keeps locked sites device-only while Nano is %s', nanoAvailability => {
    expect(route('mail.google.com', { nanoAvailability })).toMatchObject({
      allowed: true, mode: InferenceMode.ONLY_ON_DEVICE, reason: expect.stringContaining('download'),
    });
  });
  it('uses cloud preference above the on-device budget only', () => {
    expect(route('example.com', { estTokens: 5_000 }).mode).toBe(InferenceMode.PREFER_ON_DEVICE);
    expect(route('example.com', { estTokens: 5_001 })).toMatchObject({
      mode: InferenceMode.PREFER_IN_CLOUD, strategy: 'single', reason: 'long page (~5001 tokens) → cloud',
    });
  });
  it('routes locked long summaries through device-only map-reduce', () => {
    expect(route('mail.google.com', { estTokens: 12_000 })).toMatchObject({
      mode: InferenceMode.ONLY_ON_DEVICE, strategy: 'map-reduce', allowed: true,
    });
  });
  it.each(['explain', 'rewrite', 'replies', 'ask'] satisfies Action[])('refuses oversized locked %s inputs', action => {
    expect(route('mail.google.com', { action, estTokens: 12_000 })).toMatchObject({
      mode: InferenceMode.ONLY_ON_DEVICE, allowed: false, strategy: 'single',
    });
  });
});


describe('fresh facts routing', () => {
  it('requires cloud regardless of Nano readiness or input size on unlocked sites', () => {
    expect(decideRoute({ hostname: 'example.org', action: 'factcheck', estTokens: 20, nanoAvailability: 'available' })).toMatchObject({ mode: 'only_in_cloud', allowed: true, reason: 'fresh facts need Google Search' });
  });
  it('refuses locked sites and sensitive subframes for fresh facts', () => {
    for (const host of [{ hostname: 'mail.google.com' }, { hostname: 'example.org', sourceHostname: 'stripe.com' }]) {
      expect(decideRoute({ ...host, action: 'factcheck', estTokens: 20, nanoAvailability: 'available' })).toMatchObject({ allowed: false, refusal: "Locked site: fresh-facts lookup needs the cloud, so I didn't send anything." });
    }
  });
});
