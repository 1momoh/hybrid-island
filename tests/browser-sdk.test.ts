import { build } from 'esbuild';
import { Window } from 'happy-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { createHybridEngine } from '../src/ai/hybrid';

let browser: Window;
let engine: ReturnType<typeof createHybridEngine>;
const network = vi.fn(() => { throw new Error('Unexpected network request'); });
const prompt = vi.fn().mockResolvedValue('{"replies":["I can help.","I am unavailable.","Can I confirm tomorrow?"]}');
const promptStreaming = vi.fn(() => new ReadableStream({
  start(controller) {
    controller.enqueue('Hello ');
    controller.enqueue('from Nano');
    controller.close();
  },
}));

beforeAll(async () => {
  const { outputFiles } = await build({
    entryPoints: ['src/ai/hybrid.ts'], bundle: true, write: false,
    platform: 'browser', format: 'iife', globalName: 'Hybrid',
  });
  browser = new Window({ url: 'https://example.org', settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  Object.assign(browser, {
    fetch: network, TransformStream, ReadableStream, TextDecoderStream,
    LanguageModel: {
      availability: vi.fn(async (options: { expectedInputs: { type: string }[] }) => options.expectedInputs.some(input => input.type === 'image') ? 'unavailable' : 'available'),
      create: vi.fn().mockResolvedValue({ prompt, promptStreaming, destroy: vi.fn() }),
    },
  });
  // Evaluate only the repository's browser bundle in a fresh test window.
  const exports = browser.eval(outputFiles[0].text + '\nHybrid') as { createHybridEngine: typeof createHybridEngine };
  engine = exports.createHybridEngine({ kind: 'extension' });
});
afterAll(async () => { await browser?.happyDOM.close(); });

describe('real browser Firebase SDK with a stubbed Chrome Prompt API', () => {
  it('streams a placeholder-config device-only request without a network call', async () => {
    const onText = vi.fn();
    const result = await engine.run({ hostname: 'mail.google.com', action: 'summarize', text: 'A private source' }, { onText });
    expect(result.text).toBe('Hello from Nano');
    expect(result.entry).toMatchObject({ actualSource: 'on_device', charsSentToCloud: 0 });
    expect(onText.mock.calls.flat()).toEqual(['Hello ', 'Hello from Nano']);
    expect(promptStreaming.mock.calls[0]).toEqual([
      expect.arrayContaining([expect.objectContaining({ role: 'user' })]), undefined,
    ]);
    expect(network).not.toHaveBeenCalled();
  });
  it('keeps an unlocked placeholder-config request local and explains the override', async () => {
    const result = await engine.run({ hostname: 'example.org', action: 'rewrite', text: 'Sample.' });
    expect(result.entry).toMatchObject({
      plannedMode: 'only_on_device', actualSource: 'on_device',
      reason: 'cloud setup required · device only · private · instant · works offline',
    });
    expect(network).not.toHaveBeenCalled();
  });
  it('delivers JSON Schema unchanged to the native Nano prompt path', async () => {
    const result = await engine.run({ hostname: 'mail.google.com', action: 'replies', text: 'Can you cover Friday?' });
    expect(result.replies).toHaveLength(3);
    expect(prompt.mock.calls[0][1]).toMatchObject({
      responseConstraint: { type: 'object', properties: { replies: { type: 'array', minItems: 3, maxItems: 3 } } },
    });
    expect(network).not.toHaveBeenCalled();
  });
});


it('configured builds stay network-silent before actions and on locked device-only runs', async () => {
  const { outputFiles } = await build({
    entryPoints: ['src/ai/hybrid.ts'], bundle: true, write: false,
    platform: 'browser', format: 'iife', globalName: 'ConfiguredHybrid',
    plugins: [{ name: 'public-config-fixture', setup(builder) {
      builder.onLoad({ filter: /firebase\.config\.ts$/ }, () => ({ contents: `
        export const firebaseConfig = { apiKey: 'fixture-public-key', projectId: 'fixture-project', appId: 'fixture-app' };
        export const recaptchaSiteKeyPlaceholder = 'placeholder';
        export const recaptchaSiteKey = recaptchaSiteKeyPlaceholder;
        export const isFirebaseConfigured = () => true;
      `, loader: 'ts' }));
    } }],
  });
  const configuredWindow = new Window({ url: 'https://mail.google.com', settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true } });
  const fetch = vi.fn(() => { throw new Error('Unexpected network'); });
  const destroy = vi.fn();
  Object.assign(configuredWindow, { fetch, TransformStream, ReadableStream, TextDecoderStream,
    LanguageModel: { availability: vi.fn(async (options: { expectedInputs: { type: string }[] }) => options.expectedInputs.some(input => input.type === 'image') ? 'unavailable' : 'available'), create: vi.fn().mockResolvedValue({ prompt, promptStreaming, destroy }) },
  });
  try {
    const api = configuredWindow.eval(outputFiles[0].text + '\nConfiguredHybrid') as { createHybridEngine: typeof createHybridEngine };
    const instance = api.createHybridEngine({ kind: 'extension', debugToken: ['fixture', 'debug'].join('-') });
    await instance.ready;
    expect(fetch).not.toHaveBeenCalled();
    const result = await instance.run({ hostname: 'mail.google.com', action: 'summarize', text: 'Private source.' });
    expect(result.entry).toMatchObject({ actualSource: 'on_device', charsSentToCloud: 0 });
    expect(fetch).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalled();
  } finally { await configuredWindow.happyDOM.close(); }
});
