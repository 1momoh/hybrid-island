import { MAX_IMAGE_BASE64 } from '../core/prompts';
import type { ImageInput } from '../core/prompts';

const MAX_BYTES = 20_000_000;
const MAX_DIMENSION = 1_280;
export const IMAGE_ERROR = 'Image security (CORS) or its format blocked reading this image. Open it in a new tab, then right-click it again.';

export async function fetchImage(url: string, credentials: RequestCredentials): Promise<Blob> {
  if (url.length > MAX_BYTES * 1.4 || !['https:', 'http:', 'blob:', 'data:'].includes(new URL(url).protocol)) {
    throw new Error(IMAGE_ERROR);
  }
  const response = await fetch(url, {
    credentials, referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok || !response.body) throw new Error(IMAGE_ERROR);
  const reader = response.body.getReader();
  const segments: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) throw new Error(IMAGE_ERROR);
      segments.push(new Uint8Array(value));
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  return new Blob(segments, { type: response.headers.get('Content-Type') ?? '' });
}

export async function normalizeImage(blob: Blob): Promise<ImageInput> {
  const bitmap = await createImageBitmap(blob);
  try {
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error(IMAGE_ERROR);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const normalized = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    if (normalized.type !== 'image/jpeg' || normalized.size * 4 / 3 > MAX_IMAGE_BASE64) throw new Error(IMAGE_ERROR);
    const bytes = new Uint8Array(await normalized.arrayBuffer());    let binary = '';    for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return { mimeType: 'image/jpeg', data: btoa(binary) };
  } finally {
    bitmap.close();
  }
}
