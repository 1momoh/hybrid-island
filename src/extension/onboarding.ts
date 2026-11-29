import { checkNanoAvailability, warmUp } from '../core/nano';
import { byId } from './ui';

const heading = byId('nano-heading');
const detail = byId('nano-description');
const dot = byId('nano-dot');
const download = byId<HTMLButtonElement>('download');
const recheck = byId<HTMLButtonElement>('recheck');
const progress = byId<HTMLProgressElement>('download-progress');

async function check() {
  const status = await checkNanoAvailability();
  heading.textContent = {
    available: 'Gemini Nano is ready', downloadable: 'Gemini Nano can download',
    downloading: 'Gemini Nano is downloading', unavailable: 'Gemini Nano is unavailable here',
  }[status];
  detail.textContent = {
    available: 'Open a website to try an on-device action.',
    downloadable: 'Chrome will manage the model download on this device.',
    downloading: 'Follow the download here or in Chrome’s on-device internals.',
    unavailable: 'Check Chrome’s setup and hardware requirements below, then try again.',
  }[status];
  dot.dataset.engine = status === 'available' ? 'on-device' : status === 'unavailable' ? 'error' : 'locked';
  download.disabled = status === 'unavailable' || status === 'available';
}

download.addEventListener('click', async () => {
  download.disabled = recheck.disabled = true;
  progress.removeAttribute('value');
  progress.hidden = false;
  heading.textContent = 'Downloading Gemini Nano…';
  try {
    await warmUp(fraction => {
      progress.value = fraction;
      heading.textContent = `Downloading Gemini Nano ${Math.round(fraction * 100)}%`;
    });
    await check();
  } catch {
    heading.textContent = 'Chrome could not start the download';
    detail.textContent = 'Check the flags and available disk space, restart Chrome, then recheck.';
    dot.dataset.engine = 'error';
  } finally {
    recheck.disabled = false;
    progress.hidden = true;
  }
});
recheck.addEventListener('click', () => { void check(); });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.title = 'Copy address';
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy ?? '');
      const label = button.textContent;
      button.textContent = label + ' ✓ Copied';
      window.setTimeout(() => { button.textContent = label; }, 1500);
    } catch { button.title = 'Select and copy this address'; }
  });
}
void check();
