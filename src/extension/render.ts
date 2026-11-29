import type { GroundingMetadata } from 'firebase/ai';

export function renderText(target: HTMLElement, text: string) {
  target.replaceChildren();
  let list: HTMLUListElement | undefined;
  for (const line of text.split('\n')) {
    const bullet = /^\s*[-*] +/.test(line);
    if (!bullet) list = undefined;
    if (bullet && !list) { list = document.createElement('ul'); target.append(list); }
    const row = document.createElement(bullet ? 'li' : 'p');
    for (const [i, part] of line.replace(/^\s*[-*] +/, '').split(/\*\*(.*?)\*\*/g).entries()) {
      const node = document.createElement(i % 2 ? 'strong' : 'span');
      node.textContent = part;
      row.append(node);
    }
    (list ?? target).append(row);
  }
}

export function renderGrounding(target: HTMLElement, metadata?: GroundingMetadata, caveat?: string) {
  if (caveat) {
    const line = document.createElement('p');
    line.className = 'grounding-caveat';
    line.textContent = caveat;
    target.append(line);
  }
  if (!metadata) return;
  const sources = document.createElement('div');
  sources.className = 'sources';
  for (const chunk of metadata.groundingChunks ?? []) {
    const web = chunk.web;
    if (!web?.uri) continue;
    let url: URL;
    try { url = new URL(web.uri); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    const link = document.createElement('a');
    link.href = web.uri;
    link.textContent = web.title || url.hostname;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    sources.append(link);
  }
  target.append(sources);
  const content = metadata.searchEntryPoint?.renderedContent;
  if (content) {
    const frame = document.createElement('iframe');
    frame.title = 'Google Search suggestions and attribution';
    frame.className = 'search-attribution';
    frame.setAttribute('sandbox', 'allow-popups allow-popups-to-escape-sandbox');
    frame.referrerPolicy = 'no-referrer';
    // Preserve the supplied HTML/CSS, but deny scripts, network resources, forms and parent access.
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"><base target="_blank">` + content;
    target.append(frame);
  }
}
