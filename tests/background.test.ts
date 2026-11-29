import { beforeEach, describe, expect, it, vi } from 'vitest';

let handlers: Record<string, Function>;
let storage: Record<string, unknown>;
let api: any;
const listener = (name: string) => ({ addListener: (fn: Function) => { handlers[name] = fn; } });
beforeEach(async () => {
  vi.resetModules();
  handlers = {};
  storage = {};
  api = {
    runtime: { id: 'fixture', getURL: (page: string) => 'chrome-extension://fixture/' + page, onInstalled: listener('installed'), onMessage: listener('message') },
    contextMenus: { onClicked: listener('menu') },
    commands: { onCommand: listener('command') },
    action: { onClicked: listener('action'), setBadgeText: vi.fn(), setTitle: vi.fn() },
    scripting: { executeScript: vi.fn().mockResolvedValue([]) },
    tabs: { sendMessage: vi.fn().mockResolvedValue({ ok: true }), query: vi.fn().mockResolvedValue([{ id: 7 }]), onRemoved: listener('removed'), create: vi.fn().mockResolvedValue({}) },
    storage: { session: {
      get: vi.fn(async (key: string) => ({ [key]: storage[key] })),
      set: vi.fn(async (value: object) => Object.assign(storage, value)),
      remove: vi.fn(async (key: string) => { delete storage[key]; }),
    } },
  };
  vi.stubGlobal('chrome', api);
  await import('../src/extension/background');
});
function message(data: unknown, sender: object) {
  return new Promise(resolve => { handlers.message(data, { id: 'fixture', ...sender }, resolve); });
}
describe('worker entry points and channel registration', () => {
  it.each(['action', 'command', 'menu'])('injects into already-open tabs when the %s entry point has no receiver', async entry => {
    api.tabs.sendMessage.mockRejectedValueOnce(new Error('No receiver'));
    if (entry === 'action') { handlers.action({ id: 7 }); await vi.waitFor(() => expect(api.tabs.sendMessage).toHaveBeenCalledTimes(2)); }
    if (entry === 'command') await handlers.command('toggle-island', { id: 7 });
    if (entry === 'menu') await handlers.menu({ menuItemId: 'explain', selectionText: 'Selected.', frameUrl: 'https://stripe.com/frame' }, { id: 7, url: 'https://example.org' });
    expect(api.scripting.executeScript).toHaveBeenCalledExactlyOnceWith({ target: { tabId: 7, frameIds: [0] }, files: ['content.js'] });
    if (entry === 'menu') expect(api.tabs.sendMessage.mock.calls.at(-1)[1]).toMatchObject({ sourceHostname: 'stripe.com', selection: 'Selected.' });
  });
  it('consumes a nonce exactly once even with concurrent reads', async () => {
    const id = '11111111-1111-1111-1111-111111111111';
    const nonce = '22222222-2222-2222-2222-222222222222';
    await message({ type: 'channel/register', id, nonce }, { tab: { id: 7 }, frameId: 0, url: 'https://example.org', origin: 'https://example.org' });
    const sender = { tab: { id: 7 }, frameId: 3, url: api.runtime.getURL('island.html') + '#' + id };
    const values = await Promise.all([message({ type: 'channel/read', id }, sender), message({ type: 'channel/read', id }, sender)]);
    expect(values).toEqual([{ nonce, origin: 'https://example.org' }, null]);
  });
  it('shows a restricted-document explanation when injection is not supported', async () => {
    api.tabs.sendMessage.mockRejectedValue(new Error('No receiver'));
    api.scripting.executeScript.mockRejectedValue(new Error('Restricted URL'));
    await handlers.command('toggle-island', { id: 7 });
    expect(api.action.setBadgeText).toHaveBeenCalledWith({ tabId: 7, text: '!' });
    expect(api.action.setTitle.mock.calls[0][0].title).toContain('HTML');
  });
});
