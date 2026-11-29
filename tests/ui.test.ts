// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractContext } from '../src/extension/capture';
import { renderGrounding, renderText } from '../src/extension/render';
import { actionText } from '../src/core/prompts';
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { Window } from 'happy-dom';

afterEach(() => { document.body.replaceChildren(); });
describe('capture and answer presentation', () => {
  it('ignores hidden text and controls, reads form containers, and falls back from hidden or empty main', () => {
    document.body.innerHTML = '<main style="display:none">Hidden main</main><form><p>Visible portal text</p><div style="visibility:hidden">Private hidden tab</div><textarea>Never read a control</textarea></form>';
    expect(extractContext().text).toBe('Visible portal text');
  });
  it('scopes fresh facts to selection even when a full page and title are available', () => {
    const context = { text: 'NEVER SEND PAGE', selection: 'Only this sentence.', title: 'NEVER SEND TITLE', url: 'https://example.com', hostname: 'example.com' };
    expect(actionText('factcheck', context)).toBe('Only this sentence.');
    expect(actionText('factcheck', { ...context, selection: '' })).toBe('');
    expect(actionText('summarize', context)).toBe('NEVER SEND PAGE');
  });
  it('renders bold and bullets without interpreting source HTML', () => {
    const target = document.createElement('div');
    renderText(target, '**Verdict**\n- <img src=x onerror=alert(1)>\n- Next point');
    expect(target.querySelector('strong')?.textContent).toBe('Verdict');
    expect(target.querySelectorAll('li')).toHaveLength(2);
    expect(target.querySelector('img')).toBeNull();
  });
  it('shows the ungrounded caveat as a visible line without sources', () => {
    const target = document.createElement('div');
    renderText(target, 'Model answer.');
    renderGrounding(target, undefined, 'I answered from model knowledge; live search was unavailable.');
    expect(target.querySelector('.grounding-caveat')?.textContent).toContain('live search was unavailable');
    expect(target.querySelector('.grounding-caveat')?.hasAttribute('hidden')).toBe(false);
    expect(target.querySelector('a,iframe')).toBeNull();
  });
  it('shows source links and preserves search attribution in a sandbox that cannot run scripts', () => {
    const target = document.createElement('div');
    renderGrounding(target, { groundingChunks: [{ web: { uri: 'javascript:alert(1)', title: 'Bad' } }, { web: { uri: 'https://example.org/source', title: 'Source' } }], searchEntryPoint: { renderedContent: '<style>p{color:blue}</style><p>Google Search</p><script src="https://evil.example/x.js"></script>' } });
    expect(target.querySelectorAll('a')).toHaveLength(1);
    expect(target.querySelector('a')?.rel).toBe('noopener noreferrer');
    const frame = target.querySelector('iframe')!;
    expect(frame.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(frame.srcdoc).toContain("default-src 'none'");
    expect(frame.srcdoc).toContain('Google Search');
  });
});

describe('morphing shell with browser messaging', () => {
  it('uses one shell, authenticated resize, collapsed activity, completion settling, Esc, and duplicate-injection guard', async () => {
    const result = await build({ entryPoints: ['src/extension/content.ts'], bundle: true, write: false, format: 'iife', platform: 'browser' });
    const browser = new Window({ url: 'https://example.org/article', settings: { enableJavaScriptEvaluation: true, suppressInsecureJavaScriptEnvironmentWarning: true, disableIframePageLoading: true } });
    const listeners: Function[] = [];
    let shadow: ShadowRoot;
    const attach = browser.Element.prototype.attachShadow;
    browser.Element.prototype.attachShadow = function(init) { const root = attach.call(this, init); shadow = root as unknown as ShadowRoot; return root; };
    const local = { get: vi.fn().mockResolvedValue({}), set: vi.fn().mockResolvedValue(undefined) };
    const port = { postMessage: vi.fn(), onmessage: undefined as undefined | ((e: { data: unknown }) => void) };
    Object.assign(browser, {
      chrome: { runtime: { id: 'fixture', getURL: (p: string) => 'chrome-extension://fixture/' + p, sendMessage: vi.fn().mockResolvedValue({ ok: true }), onMessage: { addListener: (fn: Function) => listeners.push(fn) } }, storage: { sync: { get: vi.fn().mockImplementation(async defaults => defaults) }, local, onChanged: { addListener: vi.fn() } } },
      MessageChannel: class { port1 = port; port2 = {}; },
    });
    try {
      browser.eval(result.outputFiles[0].text);
      browser.eval(result.outputFiles[0].text);
      expect(browser.document.querySelectorAll('[data-hybrid-island]')).toHaveLength(1);
      listeners[0]({ type: 'island/toggle' }, { id: 'fixture' }, () => {});
      await vi.waitFor(() => expect(shadow!.querySelector('iframe')).not.toBeNull());
      const frame = shadow!.querySelector('iframe')!;
      const dock = shadow!.querySelector('.dock') as HTMLElement;
      expect(dock.dataset.open).toBe('false');
      expect(frame.inert).toBe(true);
      expect(frame.parentElement).toBe(dock);
      expect(frame.allow).not.toContain('*');
      browser.dispatchEvent(new browser.MessageEvent('message', { source: frame.contentWindow as never, origin: 'chrome-extension://fixture', data: { type: 'hybrid-island/ready' } }));
      expect(port.onmessage).toBeTypeOf('function');
      port.onmessage!({ data: { type: 'resize', height: 512 } });
      expect(dock.dataset.open).toBe('true');
      expect(frame.inert).toBe(false);
      expect(port.postMessage).toHaveBeenCalledWith({ type: 'focus' });
      expect(dock.style.getPropertyValue('--panel-height')).toBe('min(512px, 100%)');
      port.onmessage!({ data: { type: 'state', state: 'thinking', text: 'Nano thinking…', locked: false } });
      browser.document.dispatchEvent(new browser.KeyboardEvent('keydown', { key: 'Escape' }));
      expect(dock.dataset.open).toBe('false');
      expect(frame.inert).toBe(true);
      expect(dock.style.getPropertyValue('--panel-height')).toBe('min(512px, 100%)');
      expect([...shadow!.adoptedStyleSheets[0].cssRules].some(rule => rule.cssText.includes('transition: clip-path'))).toBe(true);
      expect(shadow!.querySelector('.title')?.textContent).toBe('Nano thinking…');
      port.onmessage!({ data: { type: 'state', state: 'on-device', text: 'This laptop  412 ms  0 characters sent', locked: false } });
      expect(parseFloat((shadow!.host as HTMLElement).style.getPropertyValue('--pill-width'))).toBeGreaterThan(156);
      expect(shadow!.adoptedStyleSheets[0].cssRules.length).toBeGreaterThan(10);
      port.onmessage!({ data: { type: 'hide-site' } });
      await vi.waitFor(() => expect(local.set).toHaveBeenCalledWith({ hiddenIslandSites: ['example.org'] }));
    } finally { await browser.happyDOM.close(); }
  });
  it('does not mount on non-HTML documents', async () => {
    const source = await readFile('src/extension/content.ts', 'utf8');
    expect(source).toContain("document.contentType !== 'text/html'");
  });
});
