import { describe, it, expect } from 'vitest';
import { releaseLinks } from '../scripts/release-links.mjs';
const html = '<footer><a data-config-link="VIDEO_URL" href="VIDEO_URL_PLACEHOLDER">Demo</a><a data-config-link="HOSTED_URL" href="https://hybrid-island-REPLACE.web.app">Hosted</a></footer>';
describe('release footer links', () => {
  it('removes missing, placeholder, non-HTTP and invalid links', () => {
    for (const value of [undefined, '', 'VIDEO_URL_PLACEHOLDER', 'https://hybrid-island-REPLACE.web.app', 'javascript:alert(1)', 'not a URL']) {
      expect(releaseLinks(html, { HI_VIDEO_URL: value, HI_HOSTED_URL: value })).toBe('<footer></footer>');
    }
  });
  it('substitutes concrete env links and escapes attribute delimiters', () => {
    const page = releaseLinks(html, { HI_VIDEO_URL: 'https://example.org/watch?v=1&lang=en', HI_HOSTED_URL: 'https://example.org/"<test>' });
    expect(page).toContain('href="https://example.org/watch?v=1&amp;lang=en"');
    expect(page).toContain('href="https://example.org/&quot;&lt;test>"');
    expect(page).not.toContain('PLACEHOLDER');
    expect(page).not.toContain('REPLACE');
  });
});
