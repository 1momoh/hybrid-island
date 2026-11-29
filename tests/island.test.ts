// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
const run = vi.hoisted(() => vi.fn());
vi.mock('../src/ai/hybrid', () => ({
  createHybridEngine: () => ({ run, ready: Promise.resolve(), setupNotice: 'Cloud setup required.', sensitivePatterns: [] }),
  friendlyError: (e: Error) => e.message,
}));
let port: { postMessage: ReturnType<typeof vi.fn>; onmessage: (event: { data: unknown }) => Promise<void> };
let availability: ReturnType<typeof vi.fn>;
const source = { hostname: 'example.org', url: 'https://example.org/page', title: 'Public page', text: 'NEVER SEND FULL PAGE', selection: 'Only the selection.' };
beforeEach(async () => {
  vi.resetModules();
  run.mockReset();
  document.body.innerHTML = (await readFile('src/extension/island.html', 'utf8')).split('<body class="island">')[1].split('</body>')[0];
  availability = vi.fn().mockResolvedValue('available');
  vi.stubGlobal('LanguageModel', { availability });
  Object.defineProperty(navigator, 'userActivation', { configurable: true, value: { isActive: false, hasBeenActive: true } });
  const realWindow = window;
  const parent = { postMessage: vi.fn() };
  vi.stubGlobal('window', new Proxy(realWindow, { get(target, key) {
    if (key === 'parent') return parent;
    const value = Reflect.get(target, key);
    return typeof value === 'function' && !/^[A-Z]/.test(String(key)) ? value.bind(target) : value;
  } }));
  vi.stubGlobal('chrome', {
    runtime: { sendMessage: vi.fn(async data => data.type === 'channel/read' ? { nonce: 'nonce', origin: 'https://example.org' } : { ok: true }), openOptionsPage: vi.fn() },
    storage: { sync: { get: vi.fn(async defaults => defaults) }, local: { get: vi.fn().mockResolvedValue({}) }, onChanged: { addListener: vi.fn() } },
  });
  port = { postMessage: vi.fn(), onmessage: undefined as never };
  await import('../src/extension/island');
  await vi.waitFor(() => expect(parent.postMessage).toHaveBeenCalled());
  realWindow.dispatchEvent(new MessageEvent('message', { source: parent as never, origin: 'https://example.org', data: { type: 'hybrid-island/connect', nonce: 'nonce' }, ports: [port as never] }));
});
afterEach(() => { vi.unstubAllGlobals(); document.body.replaceChildren(); });
describe('island activation and stale state', () => {
  it('uses transient activation and resets a pending image pill instead of getting stuck', async () => {
    availability.mockResolvedValue('downloadable');
    await port.onmessage({ data: { context: { ...source, hostname: 'mail.google.com', url: 'https://mail.google.com' }, automatic: 'image', image: { mimeType: 'image/png', data: 'YWJj' } } });
    // Use the authenticated parent identity for a locked site via a user lock below instead.
    await port.onmessage({ data: { context: source, automatic: 'image', image: { mimeType: 'image/png', data: 'YWJj' } } });
    expect(run).not.toHaveBeenCalled();
    expect(port.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'state', state: 'idle', text: 'Click to start Nano' }));
    expect(document.getElementById('working')?.textContent).toContain('Click');
  });
  it('does not overwrite image fetching activity on first context', async () => {
    port.postMessage.mockClear();
    await port.onmessage({ data: { context: source, loadingImage: true } });
    expect(port.postMessage.mock.calls.some(([value]) => value.type === 'state')).toBe(false);
  });
  it('copies explanation results, sends only selection, and clears results on navigation', async () => {
    run.mockResolvedValue({ text: '**Plain answer**', entry: { actualSource: 'on_device', latencyMs: 412, charsSentToCloud: 0, reason: 'private · instant · works offline' } });
    await port.onmessage({ data: { context: source, automatic: 'explain' } });
    expect(run.mock.calls[0][0].text).toBe('Only the selection.');
    expect(document.getElementById('copy')?.hidden).toBe(false);
    expect(document.querySelector('#output strong')?.textContent).toBe('Plain answer');
    expect(port.postMessage).toHaveBeenCalledWith(expect.objectContaining({ text: 'This laptop  412 ms  0 characters sent' }));
    await port.onmessage({ data: { context: { ...source, url: 'https://example.org/next' } } });
    expect(document.getElementById('result')?.hidden).toBe(true);
  });
});
