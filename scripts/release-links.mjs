export function releaseLinks(html, env = process.env) {
  for (const key of ['VIDEO_URL', 'HOSTED_URL']) {
    const value = env[`HI_${key}`];
    let valid = false;
    try { valid = Boolean(value && /^https?:$/.test(new URL(value).protocol) && !/placeholder|replace/i.test(value)); } catch { /* Hide invalid links. */ }
    const href = valid ? `href="${value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')}"` : '';
    html = html.replace(new RegExp(`<a data-config-link="${key}"[^>]*>[\\s\\S]*?</a>`, 'g'), match =>
      valid ? match.replace(/ href="[^"]*"| hidden(?=>)/, () => ` ${href}`) : '');
  }
  return html;
}
