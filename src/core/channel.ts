import { MAX_IMAGE_BASE64, MAX_PAGE_CHARS, MAX_SELECTION_CHARS } from './prompts';
import type { ImageInput, PageContext } from './prompts';

export type Capture = { context: PageContext; automatic?: 'explain' | 'image'; image?: ImageInput; error?: string; captureId?: number; loadingImage?: boolean };
export type PillState = 'idle' | 'thinking' | 'on-device' | 'cloud' | 'locked' | 'error';

export function acceptsChannel(
  event: Pick<MessageEvent, 'source' | 'origin' | 'data' | 'ports'>,
  parent: MessageEventSource, parentOrigin: string, nonce: string,
): boolean {
  return Boolean(nonce && event.source === parent && event.origin === parentOrigin && event.ports.length === 1
    && event.data?.type === 'hybrid-island/connect' && event.data.nonce === nonce);
}

export function isCapture(value: unknown, parentOrigin: string): value is Capture {
  if (!value || typeof value !== 'object') return false;
  const { context, automatic, image, error, captureId, loadingImage } = value as Capture;
  if (!context || typeof context.url !== 'string' || typeof context.hostname !== 'string' ||
      typeof context.title !== 'string' || context.title.length > 500 ||
      typeof context.text !== 'string' || context.text.length > MAX_PAGE_CHARS ||
      typeof context.selection !== 'string' || context.selection.length > MAX_SELECTION_CHARS) return false;
  if (context.sourceHostname !== undefined && (typeof context.sourceHostname !== 'string' || !/^[a-z0-9.-]{1,253}$/i.test(context.sourceHostname))) return false;
  try {
    const url = new URL(context.url);
    if (url.origin !== parentOrigin || url.hostname !== context.hostname) return false;
  } catch { return false; }
  if (automatic !== undefined && automatic !== 'explain' && automatic !== 'image') return false;
  if (loadingImage !== undefined && typeof loadingImage !== 'boolean') return false;
  if (captureId !== undefined && (!Number.isSafeInteger(captureId) || captureId < 1)) return false;
  if (error !== undefined && (typeof error !== 'string' || error.length > 500)) return false;
  return image === undefined || (image && (image.mimeType === 'image/jpeg' || image.mimeType === 'image/png')
    && typeof image.data === 'string' && image.data.length > 0 && image.data.length <= MAX_IMAGE_BASE64
    && /^[\w+/]+={0,2}$/.test(image.data));
}
