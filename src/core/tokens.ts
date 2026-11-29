export const ON_DEVICE_BUDGET = 5_000;
export const CHUNK_BUDGET = 3_500;

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function chunkText(text: string, maxTokens: number): string[] {
  const limit = Math.floor(maxTokens) * 4;
  if (!Number.isSafeInteger(limit) || limit < 4) throw new RangeError('Invalid chunk budget');
  const chunks: string[] = [];
  for (let start = 0; start < text.length;) {
    const window = text.slice(start, start + limit);
    let end = window.length;
    if (start + end < text.length) {
      const paragraph = window.lastIndexOf('\n\n');
      const sentence = [...window.matchAll(/[.!?](?=\s)/g)].at(-1)?.index ?? -1;
      const minimum = Math.floor(limit / 2);
      if (paragraph >= minimum) end = paragraph + 2;
      else if (sentence >= minimum) end = sentence + 1;
      else {
        const space = window.lastIndexOf(' ');
        if (space >= minimum) end = space + 1;
        else if (/[\uD800-\uDBFF]/.test(window[end - 1])) end--;
      }
    }
    const chunk = window.slice(0, end).trim();
    if (chunk) chunks.push(chunk);
    start += end;
  }
  return chunks;
}
