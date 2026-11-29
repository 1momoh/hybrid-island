export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing UI element: ${id}`);
  return element as T;
}

export function formatLatency(ms: number) {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export async function copyText(button: HTMLButtonElement, text: string) {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Copy failed';
  }
  window.setTimeout(() => { button.textContent = 'Copy'; }, 1800);
}

export function routeDetail(reason: string) {
  return reason.replaceAll(' · ', '. ').replace(' → cloud', ' uses the cloud first');
}

export function routeLabel(local: boolean, reason: string) {
  if (local) return 'Gemini Nano, on this laptop';
  if (reason.startsWith('long page')) return 'Gemini in the cloud, page too long';
  if (reason === 'fresh facts need Google Search') return 'Fresh facts need Google Search. Only this sentence was sent.';
  return 'Gemini in the cloud';
}
