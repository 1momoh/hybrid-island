import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initializeApp } from 'firebase/app';
import { initializeAppCheck, getToken } from 'firebase/app-check';
import { fetchAndActivate, getString } from 'firebase/remote-config';
import { InferenceMode, getGenerativeModel } from 'firebase/ai';
import { createHybridEngine, friendlyError, parseReplies, GROUNDING_QUOTA_REASON, GROUNDING_QUOTA_CAVEAT } from '../src/ai/hybrid';

const model = vi.hoisted(() => ({
  initializeDeviceModel: vi.fn(),
  generateContent: vi.fn(),
  generateContentStream: vi.fn(),
  chromeAdapter: { mode: 'only_on_device' },
}));
vi.mock('firebase/ai', async importOriginal => ({
  ...await importOriginal<typeof import('firebase/ai')>(),
  getAI: vi.fn(),
  getGenerativeModel: vi.fn(() => model),
}));
vi.mock('firebase/app', () => ({ initializeApp: vi.fn() }));
vi.mock('firebase/app-check', () => ({
  initializeAppCheck: vi.fn(), CustomProvider: class {}, getToken: vi.fn().mockResolvedValue({ token: 'fixture' }),
}));
vi.mock('firebase/remote-config', () => ({
  isSupported: vi.fn().mockResolvedValue(true),
  getRemoteConfig: vi.fn(() => ({ settings: {} })),
  ensureInitialized: vi.fn().mockResolvedValue(undefined),
  fetchAndActivate: vi.fn().mockResolvedValue(true),
  getString: vi.fn((_remote, key) => key === 'sensitive_domains' ? '[]' : 'gemini-3.5-flash-lite'),
}));
vi.mock('../src/config/firebase.config', () => ({
  firebaseConfig: {}, isFirebaseConfigured: () => true, recaptchaSiteKey: '', recaptchaSiteKeyPlaceholder: '',
}));

const request = { hostname: 'example.com', action: 'summarize', text: 'A useful source paragraph.' } as const;
const engine = () => createHybridEngine({ kind: 'extension', debugToken: ['test', 'token'].join('-') });
function streamed(source: 'on_device' | 'in_cloud') {
  return {
    stream: (async function* () { yield { text: () => 'Short ' }; yield { text: () => 'answer.' }; })(),
    response: Promise.resolve({ text: () => 'Short answer.', inferenceSource: source }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchAndActivate).mockResolvedValue(true);
  vi.mocked(getString).mockImplementation((_remote, key) => key === 'sensitive_domains' ? '[]' : 'gemini-3.5-flash-lite');
  model.chromeAdapter = { mode: 'only_on_device' };
  vi.stubGlobal('LanguageModel', { availability: vi.fn().mockResolvedValue('available') });
});
afterEach(() => vi.unstubAllGlobals());

describe('Firebase hybrid adapter', () => {
  it('passes the router mode and records actual streamed inferenceSource with zero characters sent', async () => {
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    const record = vi.fn();
    const onText = vi.fn();
    const result = await engine().run(request, { onEntry: record, onText });
    expect(getGenerativeModel).toHaveBeenCalledWith(undefined, expect.objectContaining({ mode: InferenceMode.PREFER_ON_DEVICE }));
    expect(onText.mock.calls.flat()).toEqual(['Short ', 'Short answer.']);
    expect(result.text).toBe('Short answer.');
    expect(record).toHaveBeenCalledWith(expect.objectContaining({
      plannedMode: InferenceMode.PREFER_ON_DEVICE, actualSource: 'on_device', charsSentToCloud: 0, charsKeptOnDevice: expect.any(Number),
    }));
  });
  it('records cloud fallback based on the final response', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    model.generateContentStream.mockResolvedValue(streamed('in_cloud'));
    const { entry } = await engine().run(request);
    expect(entry.actualSource).toBe('in_cloud');
    expect(entry.charsSentToCloud).toBeGreaterThan(request.text.length);
    expect(entry.reason).toContain('cloud fallback');
  });
  it('passes cloud preference for an oversized unlocked page', async () => {
    model.generateContentStream.mockResolvedValue(streamed('in_cloud'));
    expect((await engine().run({ ...request, text: 'x'.repeat(24_000) })).entry.plannedMode).toBe(InferenceMode.PREFER_IN_CLOUD);
    expect(getGenerativeModel).toHaveBeenCalledWith(undefined, expect.objectContaining({ mode: InferenceMode.PREFER_IN_CLOUD }));
  });
  it('never constructs a model or writes the ledger for a locked refusal', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    const onEntry = vi.fn();
    await expect(engine().run({ ...request, hostname: 'mail.google.com' }, { onEntry })).rejects.toThrow('nothing was sent');
    expect(getGenerativeModel).not.toHaveBeenCalled();
    expect(onEntry).not.toHaveBeenCalled();
  });
  it('fails closed when the browser SDK has no Chrome adapter', async () => {
    Reflect.deleteProperty(model, 'chromeAdapter');
    await expect(engine().run({ ...request, hostname: 'mail.google.com' })).rejects.toThrow('nothing was sent');
    expect(model.generateContentStream).not.toHaveBeenCalled();
  });
  it('maps each locked section and streams the reduction through the same device-only model', async () => {
    model.generateContent.mockResolvedValue({ response: { inferenceSource: 'on_device', text: () => 'section notes' } });
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    const { entry } = await engine().run({ ...request, hostname: 'mail.google.com', text: 'x'.repeat(34_000) });
    expect(getGenerativeModel).toHaveBeenCalledExactlyOnceWith(undefined, expect.objectContaining({ mode: InferenceMode.ONLY_ON_DEVICE }));
    expect(model.generateContent).toHaveBeenCalledTimes(3);
    expect(model.generateContentStream.mock.calls[0][0]).toContain('section notes\n\nsection notes');
    expect(entry).toMatchObject({ plannedMode: 'only_on_device', charsSentToCloud: 0, charsKeptOnDevice: 34_000 });
  });
  it('configures exactly three reply drafts on both engines', async () => {
    model.generateContent.mockResolvedValue({
      response: { text: () => '{"replies":["Yes","No","Maybe"]}', inferenceSource: 'on_device' },
    });
    expect((await engine().run({ ...request, action: 'replies' })).replies).toEqual(['Yes', 'No', 'Maybe']);
    const [, params] = vi.mocked(getGenerativeModel).mock.calls[0];
    expect(params).toMatchObject({
      inCloudParams: { generationConfig: { responseMimeType: 'application/json', responseSchema: { properties: { replies: { minItems: 3, maxItems: 3 } } } } },
      onDeviceParams: { promptOptions: { responseConstraint: { properties: { replies: { minItems: 3, maxItems: 3 } } } } },
    });
  });
  it('sends an image as typed inline data and tracks its base64 length as input', async () => {
    model.generateContent.mockResolvedValue({ response: { text: () => 'A green island.', inferenceSource: 'in_cloud' } });
    const image = { mimeType: 'image/png', data: 'YWJj' } as const;
    const { entry } = await engine().run({ ...request, action: 'image', image });
    const [parts] = model.generateContent.mock.calls[0];
    expect(parts[1]).toEqual({ type: 'inlineData', inlineData: image });
    expect(entry.charsSentToCloud).toBe(parts[0].text.length + image.data.length);
  });
  it('rejects incomplete and malformed structured replies', () => {
    expect(() => parseReplies('{"replies":["one","two"]}')).toThrow('three reply drafts');
    expect(() => parseReplies('not json')).toThrow('three reply drafts');
  });
  it.each([['429 RESOURCE_EXHAUSTED', 'quota'], ['403 permission-denied', 'App Check'], ['network error', 'connection']])(
    'maps %s to a usable error', (raw, expected) => expect(friendlyError(new Error(raw))).toContain(expected),
  );
});


describe('second-pass privacy regressions', () => {
  it('does not initialize Firebase or fetch Remote Config before an action, including locked capture', async () => {
    const instance = engine();
    await instance.ready;
    expect(initializeApp).not.toHaveBeenCalled();
    expect(fetchAndActivate).not.toHaveBeenCalled();
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    await instance.run({ ...request, hostname: 'mail.google.com' });
    expect(fetchAndActivate).not.toHaveBeenCalled();
    expect(initializeAppCheck).not.toHaveBeenCalled();
  });
  it('waits for remote policy and applies its lock before constructing a model', async () => {
    let finish!: (value: boolean) => void;
    vi.mocked(fetchAndActivate).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    vi.mocked(getString).mockImplementation((_remote, key) => key === 'sensitive_domains' ? '["example.com"]' : 'gemini-3.5-flash-lite');
    const onRoute = vi.fn();
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    const pending = engine().run(request, { onRoute });
    await vi.waitFor(() => expect(fetchAndActivate).toHaveBeenCalled());
    expect(getGenerativeModel).not.toHaveBeenCalled();
    finish(true);
    await pending;
    expect(onRoute).toHaveBeenCalledWith(expect.objectContaining({ locked: true, mode: 'only_on_device' }));
    expect(initializeAppCheck).not.toHaveBeenCalled();
  });
  it('fails closed to local when remote policy cannot be verified', async () => {
    vi.mocked(fetchAndActivate).mockRejectedValue(new Error('offline'));
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    expect((await engine().run(request)).entry.plannedMode).toBe('only_on_device');
    expect(initializeAppCheck).not.toHaveBeenCalled();
  });
  it('does not pre-fetch App Check before cloud-first SDK fallback', async () => {
    vi.mocked(getToken).mockRejectedValue(new Error('offline'));
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    const result = await engine().run({ ...request, text: 'x'.repeat(24000) });
    expect(result.entry.plannedMode).toBe('prefer_in_cloud');
    expect(result.entry.reason).toContain('cloud failed, Nano fallback');
    expect(getToken).not.toHaveBeenCalled();
  });
  it('locks a sensitive subframe even on an unlocked parent', async () => {
    vi.stubGlobal('LanguageModel', undefined);
    await expect(engine().run({ ...request, sourceHostname: 'stripe.com' })).rejects.toThrow('nothing was sent');
    expect(fetchAndActivate).not.toHaveBeenCalled();
    expect(getGenerativeModel).not.toHaveBeenCalled();
  });
  it.each(['', '   '])('never records empty output %j', async text => {
    model.generateContentStream.mockResolvedValue({ stream: (async function* () {})(), response: Promise.resolve({ text: () => text, inferenceSource: 'on_device' }) });
    const onEntry = vi.fn();
    await expect(engine().run(request, { onEntry })).rejects.toThrow('empty answer');
    expect(onEntry).not.toHaveBeenCalled();
  });
  it('validates structured output before writing any ledger entry', async () => {
    model.generateContent.mockResolvedValue({ response: { text: () => '{"replies":[]}', inferenceSource: 'on_device' } });
    const onEntry = vi.fn();
    await expect(engine().run({ ...request, action: 'replies' }, { onEntry })).rejects.toThrow('three reply drafts');
    expect(onEntry).not.toHaveBeenCalled();
  });
  it('releases the pinned SDK native session after each run', async () => {
    const destroy = vi.fn();
    Reflect.set(model.chromeAdapter, 'oldSession', { destroy });
    model.generateContentStream.mockResolvedValue(streamed('on_device'));
    await engine().run(request);
    expect(destroy).toHaveBeenCalledOnce();
    expect(Reflect.get(model.chromeAdapter, 'oldSession')).toBeUndefined();
  });
  it('stops between map chunks and records no partial result', async () => {
    const controller = new AbortController();
    const onEntry = vi.fn();
    model.generateContent.mockImplementationOnce(async () => {
      controller.abort();
      return { response: { inferenceSource: 'on_device', text: () => 'notes' } };
    });
    await expect(engine().run({ ...request, hostname: 'mail.google.com', text: 'x'.repeat(34000), signal: controller.signal }, { onEntry })).rejects.toThrow();
    expect(model.generateContent).toHaveBeenCalledOnce();
    expect(model.generateContentStream).not.toHaveBeenCalled();
    expect(onEntry).not.toHaveBeenCalled();
  });
  it('refuses fresh-facts lookup on a locked site without initializing Firebase', async () => {
    const onEntry = vi.fn();
    await expect(engine().run({ ...request, hostname: 'mail.google.com', action: 'factcheck' }, { onEntry })).rejects.toThrow("Locked site: fresh-facts lookup needs the cloud, so I didn't send anything.");
    expect(initializeApp).not.toHaveBeenCalled();
    expect(fetchAndActivate).not.toHaveBeenCalled();
    expect(initializeAppCheck).not.toHaveBeenCalled();
    expect(getGenerativeModel).not.toHaveBeenCalled();
    expect(model.generateContentStream).not.toHaveBeenCalled();
    expect(model.generateContent).not.toHaveBeenCalled();
    expect(onEntry).not.toHaveBeenCalled();
  });
  it('uses ONLY_IN_CLOUD and Google Search with only the selected sentence and counts its length', async () => {
    const text = 'The library opened in 2024.';
    const grounding = { groundingChunks: [{ web: { uri: 'https://example.org/source', title: 'Library' } }], searchEntryPoint: { renderedContent: '<div>Google Search</div>' } };
    const response = streamed('in_cloud');
    response.response = Promise.resolve({ text: () => 'Supported.', inferenceSource: 'in_cloud', candidates: [{ groundingMetadata: grounding }] } as never);
    model.generateContentStream.mockResolvedValue(response);
    const result = await engine().run({ ...request, action: 'factcheck', text, question: 'NEVER SEND QUESTION' });
    expect(getGenerativeModel).toHaveBeenCalledWith(undefined, expect.objectContaining({ mode: 'only_in_cloud', inCloudParams: expect.objectContaining({ tools: [{ googleSearch: {} }] }) }));
    const [parts] = model.generateContentStream.mock.calls[0];
    expect(parts).toHaveLength(1);
    expect(parts[0].text).toContain(text);
    expect(parts[0].text).not.toContain('NEVER SEND QUESTION');
    expect(result.entry.charsSentToCloud).toBe(text.length);
    expect(result.grounding).toEqual(grounding);
    expect(result.entry.grounded).toBe(true);
    expect(result.caveat).toBeUndefined();
  });
});


it('rejects multi-sentence fact checks before inference', async () => {
  await expect(engine().run({ ...request, action: 'factcheck', text: 'First sentence. Second sentence.' })).rejects.toThrow('Select one sentence');
  expect(getGenerativeModel).not.toHaveBeenCalled();
});
it('rejects ungrounded fact checks before recording a successful result', async () => {
  model.generateContentStream.mockResolvedValue(streamed('in_cloud'));
  const onEntry = vi.fn();
  await expect(engine().run({ ...request, action: 'factcheck' }, { onEntry })).rejects.toThrow('no usable source links');
  expect(onEntry).not.toHaveBeenCalled();
});


describe('grounding quota fallback', () => {
  it.each([new Error('HTTP 429 You exceeded your current quota'), { code: 'RESOURCE_EXHAUSTED' }, { status: 429 }, new Error('Grounding quota unavailable')])('retries quota failures once without tools and records an honest caveat (%j)', async error => {
    const text = 'The library opened in 2024.';
    model.generateContentStream.mockRejectedValueOnce(error).mockResolvedValueOnce(streamed('in_cloud'));
    const onEntry = vi.fn();
    const onRoute = vi.fn();
    const result = await engine().run({ ...request, action: 'factcheck', text, question: 'NEVER SEND QUESTION' }, { onEntry, onRoute });
    expect(model.generateContentStream).toHaveBeenCalledTimes(2);
    const params = vi.mocked(getGenerativeModel).mock.calls;
    expect(params).toHaveLength(2);
    expect(params[0][1]).toMatchObject({ mode: 'only_in_cloud', inCloudParams: { tools: [{ googleSearch: {} }] } });
    expect(params[1][1]).toEqual({ mode: 'only_in_cloud', inCloudParams: { model: 'gemini-3.5-flash-lite', generationConfig: { maxOutputTokens: 600 } } });
    const prompt = model.generateContentStream.mock.calls[1][0];
    expect(prompt).toContain('Source:\n' + text);
    expect(prompt).not.toContain('NEVER SEND QUESTION');
    expect(prompt).toContain('do not claim live verification');
    expect(result.entry).toMatchObject({ grounded: false, reason: GROUNDING_QUOTA_REASON, actualSource: 'in_cloud', plannedMode: 'only_in_cloud', charsSentToCloud: text.length });
    expect(result.caveat).toBe(GROUNDING_QUOTA_CAVEAT);
    expect(result.grounding).toBeUndefined();
    expect(onEntry).toHaveBeenCalledExactlyOnceWith(result.entry);
    expect(onRoute).toHaveBeenLastCalledWith(expect.objectContaining({ reason: GROUNDING_QUOTA_REASON }));
  });
  it('does not retry non-quota errors', async () => {
    model.generateContentStream.mockRejectedValueOnce(new Error('403 permission denied'));
    const onEntry = vi.fn();
    await expect(engine().run({ ...request, action: 'factcheck' }, { onEntry })).rejects.toThrow('403');
    expect(model.generateContentStream).toHaveBeenCalledOnce();
    expect(getGenerativeModel).toHaveBeenCalledOnce();
    expect(onEntry).not.toHaveBeenCalled();
  });
  it('does not retry a failed ungrounded retry', async () => {
    model.generateContentStream.mockRejectedValue(new Error('429 quota'));
    const onEntry = vi.fn();
    await expect(engine().run({ ...request, action: 'factcheck' }, { onEntry })).rejects.toThrow('429');
    expect(model.generateContentStream).toHaveBeenCalledTimes(2);
    expect(onEntry).not.toHaveBeenCalled();
  });
});
