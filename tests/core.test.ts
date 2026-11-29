import { afterEach, describe, expect, it, vi } from 'vitest';
import { acceptsChannel, isCapture } from '../src/core/channel';
import { appendEntry, ledgerTotals, makeEntry } from '../src/core/ledger';
import { checkNanoAvailability, warmUp } from '../src/core/nano';
import { buildPrompt, cleanText } from '../src/core/prompts';
import { chunkText, estimateTokens } from '../src/core/tokens';

describe('input budget', () => {
  it('rounds up at four characters per estimated token', () => {
    expect([estimateTokens(''), estimateTokens('1234'), estimateTokens('12345')]).toEqual([0, 1, 2]);
  });
  it('prefers a paragraph boundary in the second half', () => {
    expect(chunkText('123456789012\n\nAnother paragraph.', 5)).toEqual(['123456789012', 'Another paragraph.']);
  });
  it('splits at a sentence when no suitable paragraph exists', () => {
    expect(chunkText('One sentence. Next sentence.', 5)).toEqual(['One sentence.', 'Next sentence.']);
  });
  it('keeps uninterrupted text under the limit without losing characters', () => {
    const text = 'x'.repeat(43);
    const chunks = chunkText(text, 3);
    expect(chunks.map(chunk => chunk.length)).toEqual([12, 12, 12, 7]);
    expect(chunks.join('')).toBe(text);
  });
  it('does not split an emoji surrogate pair', () => {
    expect(chunkText('abc🌱de', 1)).toEqual(['abc', '🌱de']);
  });
  it('rejects invalid budgets', () => {
    expect(() => chunkText('hello', 0)).toThrow(RangeError);
  });
});

describe('prompt builders', () => {
  it('cleans whitespace and retains paragraph boundaries', () => {
    expect(cleanText('  A\t   b \r\n\r\n\r\n B  ')).toBe('A b\n\nB');
  });
  it('asks for a TL;DR and three key points', () => {
    expect(buildPrompt('summarize', { text: 'source' })).toMatch(/TL;DR.*exactly 3 key points/);
  });
  it('scopes explanations to the selected passage', () => {
    const prompt = buildPrompt('explain', { text: 'deductible' });
    expect(prompt).toContain('plain language');
    expect(prompt).toContain('deductible');
  });
  it('sets the requested rewrite tone and isolates the text', () => {
    const prompt = buildPrompt('rewrite', { text: 'Meeting', tone: 'Formal' });
    expect(prompt).toContain('formal style');
    expect(prompt).toContain('Source:\nMeeting');
  });
  it('includes a question, evidence, and an insufficient-evidence instruction', () => {
    const prompt = buildPrompt('ask', { text: 'Page facts', question: 'What happened?' });
    expect(prompt).toContain('Question: What happened?');
    expect(prompt).toContain('does not supply the answer');
    expect(prompt).toContain('Page facts');
  });
  it('requests exactly three distinct drafts', () => {
    expect(buildPrompt('replies', { text: 'Can you help?' })).toContain('3 distinct');
  });
  it('does not include page text in image requests', () => {
    expect(buildPrompt('image', { text: 'secret page text' })).not.toContain('secret page text');
  });
});

describe('Privacy Ledger', () => {
  const base = {
    action: 'summarize', host: 'example.com', plannedMode: 'prefer_on_device', latencyMs: 42, chars: 218, reason: 'device preferred',
  } as const;
  it('records zero outbound characters for on-device responses', () => {
    expect(makeEntry({ ...base, actualSource: 'on_device' }, 11)).toMatchObject({ ts: 11, charsSentToCloud: 0, charsKeptOnDevice: 218 });
  });
  it('counts actual cloud responses regardless of planned preference', () => {
    const cloud = makeEntry({ ...base, actualSource: 'in_cloud' });
    const local = makeEntry({ ...base, actualSource: 'on_device', chars: 42 });
    expect(ledgerTotals([cloud, local])).toEqual({ onDevice: 1, cloud: 1, kept: 42, sent: 218 });
  });
  it('starts with zero totals', () => {
    expect(ledgerTotals([])).toEqual({ onDevice: 0, cloud: 0, kept: 0, sent: 0 });
  });
  it('keeps the newest 50 without mutating the input history', () => {
    const entry = makeEntry({ ...base, actualSource: 'on_device' }, 11);
    const old = Array.from({ length: 50 }, (_, ts) => ({ ...entry, ts: ts + 100 }));
    const updated = appendEntry(old, entry);
    expect(updated).toHaveLength(50);
    expect(updated[0]).toEqual(entry);
    expect(updated.at(-1)?.ts).toBe(148);
    expect(old.at(-1)?.ts).toBe(149);
  });
});

describe('iframe trust boundary', () => {
  const source = {} as MessageEventSource;
  const parentOrigin = 'https://example.org';
  const nonce = 'fixture-nonce';
  const event = { source, origin: parentOrigin, data: { type: 'hybrid-island/connect', nonce }, ports: [{} as MessagePort] };
  it('rejects hostile page postMessage without the registered nonce', () => {
    expect(acceptsChannel({ ...event, data: { ...event.data, nonce: 'guess' } }, source, parentOrigin, nonce)).toBe(false);
    expect(acceptsChannel({ ...event, origin: 'https://evil.example' }, source, parentOrigin, nonce)).toBe(false);
    expect(acceptsChannel({ ...event, source: {} as MessageEventSource }, source, parentOrigin, nonce)).toBe(false);
    expect(acceptsChannel({ ...event, ports: [] }, source, parentOrigin, nonce)).toBe(false);
  });
  it('accepts the authentic parent with a transferred port', () => {
    expect(acceptsChannel(event, source, parentOrigin, nonce)).toBe(true);
  });
  it('rejects hostname and URL spoofing before policy evaluation', () => {
    const context = { url: parentOrigin + '/page', hostname: 'example.org', title: 'A page', text: 'one', selection: 'two' };
    expect(isCapture({ context }, parentOrigin)).toBe(true);
    expect(isCapture({ context: { ...context, hostname: 'mail.google.com' } }, parentOrigin)).toBe(false);
    expect(isCapture({ context: { ...context, url: 'https://bad.example' } }, parentOrigin)).toBe(false);
  });
  it('accepts bounded JPEG/PNG data and rejects other image formats', () => {
    const context = { url: parentOrigin, hostname: 'example.org', title: 'A page', text: 'one', selection: '' };
    expect(isCapture({ context, image: { mimeType: 'image/jpeg', data: 'YWJj' } }, parentOrigin)).toBe(true);
    expect(isCapture({ context, image: { mimeType: 'image/svg+xml', data: 'YWJj' } }, parentOrigin)).toBe(false);
  });
});

describe('Nano detection', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('returns unavailable when the Prompt API is missing or errors', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    expect(await checkNanoAvailability()).toBe('unavailable');
    vi.stubGlobal('LanguageModel', { availability: vi.fn().mockRejectedValue(new Error('disabled')) });
    expect(await checkNanoAvailability()).toBe('unavailable');
  });
  it('checks text availability without requiring image capability', async () => {
    const availability = vi.fn().mockResolvedValue('available');
    vi.stubGlobal('LanguageModel', { availability });
    expect(await checkNanoAvailability()).toBe('available');
    expect(availability.mock.calls[0][0].expectedInputs).toEqual([{ type: 'text', languages: ['en'] }]);
  });
  it('passes image capability through to availability', async () => {
    const availability = vi.fn().mockResolvedValue('downloadable');
    vi.stubGlobal('LanguageModel', { availability });
    expect(await checkNanoAvailability(true)).toBe('downloadable');
    expect(availability.mock.calls[0][0].expectedInputs).toContainEqual({ type: 'image' });
  });
  it('reports download progress and releases the warm-up session', async () => {
    const destroy = vi.fn();
    const progress = vi.fn();
    vi.stubGlobal('LanguageModel', {
      create: async ({ monitor }: { monitor: (m: { addEventListener: (type: string, fn: (event: { loaded: number }) => void) => void }) => void }) => {
        monitor({ addEventListener: (_type, callback) => callback({ loaded: 0.37 }) });
        return { destroy };
      },
    });
    await warmUp(progress);
    expect(progress).toHaveBeenCalledWith(0.37);
    expect(destroy).toHaveBeenCalledOnce();
  });
});
