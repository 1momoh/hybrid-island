import type { LanguageModelCreateOptions } from 'firebase/ai';

export type NanoAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable';
const model = () => (globalThis as typeof globalThis & {
  LanguageModel?: {
    availability(options: LanguageModelCreateOptions): Promise<string>;
    create(options: LanguageModelCreateOptions): Promise<{ destroy(): void }>;
  };
}).LanguageModel;

export function deviceOptions(image = false): LanguageModelCreateOptions {
  return {
    expectedInputs: [{ type: 'text', languages: ['en'] }, ...(image ? [{ type: 'image' as const }] : [])],
    expectedOutputs: [{ type: 'text', languages: ['en'] }],
  };
}

export async function checkNanoAvailability(image = false): Promise<NanoAvailability> {
  try {
    const status = await model()?.availability(deviceOptions(image));
    if (status === 'available' || status === 'downloadable' || status === 'downloading') return status;
  } catch {
    return 'unavailable';
  }
  return 'unavailable';
}

export async function warmUp(onProgress: (fraction: number) => void, image = false): Promise<void> {
  const api = model();
  if (!api) throw new Error('The Chrome Prompt API is unavailable.');
  const session = await api.create({
    ...deviceOptions(image),
    monitor(monitor) {
      monitor.addEventListener('downloadprogress', event => onProgress(event.loaded));
    },
  });
  session.destroy();
}
