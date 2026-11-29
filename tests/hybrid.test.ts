import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InferenceMode, getGenerativeModel } from 'firebase/ai';
import { createHybridEngine, friendlyError, parseReplies } from '../src/ai/hybrid';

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
vi.mock('firebase/remote-config', () => ({ isSupported: vi.fn().mockResolvedValue(false) }));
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
