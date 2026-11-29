import { cleanText, MAX_PAGE_CHARS, MAX_SELECTION_CHARS } from '../core/prompts';
import type { PageContext } from '../core/prompts';

export function extractContext(selection = ''): PageContext {
  const ignored = 'script,style,nav,footer,header,aside,noscript,template,iframe,button,input,textarea,select,[role="navigation"],[hidden],[aria-hidden="true"],[contenteditable="true"]';
  const visible = (node: Element) => {
    const css = getComputedStyle(node);
    return !node.matches(ignored) && css.display !== 'none' && css.visibility !== 'hidden' && css.visibility !== 'collapse';
  };
  function read(root: Element | null) {
    if (!root || !visible(root)) return '';
    const parts: string[] = [];
    let size = 0;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: node => node instanceof Element && !visible(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let node = walker.nextNode(); node && size < MAX_PAGE_CHARS; node = walker.nextNode()) {
      const part = node.nodeType === Node.TEXT_NODE ? node.textContent ?? ''
        : node.nodeName === 'BR' ? '\n' : /^(ARTICLE|BLOCKQUOTE|DIV|DL|DT|DD|H[1-6]|LI|MAIN|P|PRE|SECTION|TABLE|TD|TR)$/.test(node.nodeName) ? '\n\n' : '';
      parts.push(part.slice(0, MAX_PAGE_CHARS - size));
      size += part.length;
    }
    return cleanText(parts.join(''));
  }
  let text = '';
  for (const root of document.querySelectorAll('main,[role="main"],article')) {
    text = read(root);
    if (text.length >= 50) break;
  }
  if (text.length < 50) text = read(document.body);
  return { title: document.title.slice(0, 500), url: location.href, hostname: location.hostname,
    text, selection: cleanText(selection.slice(0, MAX_SELECTION_CHARS)) };
}
