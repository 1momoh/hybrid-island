import { build } from 'esbuild';
import { releaseLinks } from './release-links.mjs';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateRawSync, deflateSync, crc32 } from 'node:zlib';

const extension = 'dist/extension';
const site = 'site-dist';
for (const dir of [extension, site]) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
}
const fonts = [
  ['@fontsource-variable/newsreader', 'newsreader-latin-opsz-normal.woff2'],
  ['@fontsource/jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff2'],
  ['@fontsource/jetbrains-mono', 'jetbrains-mono-latin-500-normal.woff2'],
];
for (const dir of [extension, site]) {
  await mkdir(join(dir, 'fonts'));
  await Promise.all([
    ...fonts.map(([pkg, file]) => cp(join('node_modules', pkg, 'files', file), join(dir, 'fonts', file))),
    cp('node_modules/@fontsource-variable/newsreader/LICENSE', join(dir, 'fonts', 'newsreader-OFL.txt')),
    cp('node_modules/@fontsource/jetbrains-mono/LICENSE', join(dir, 'fonts', 'jetbrains-mono-OFL.txt')),
  ]);
}
const browser = { platform: 'browser', target: 'chrome139', bundle: true, minify: true, legalComments: 'linked' };
await Promise.all([
  build({ ...browser, entryPoints: ['src/extension/content.ts'], outfile: join(extension, 'content.js'), format: 'iife' }),
  build({ ...browser, entryPoints: ['background', 'island', 'options', 'onboarding'].map(file => `src/extension/${file}.ts`), outdir: extension, format: 'esm' }),
  build({ ...browser, entryPoints: ['site/playground.ts', 'site/replay.ts'], outdir: site, format: 'esm' }),
  ...['manifest.json', 'extension.css', 'island.html', 'onboarding.html', 'options.html'].map(file => cp(join('src/extension', file), join(extension, file))),
  ...['index.html', '404.html', 'site.css', 'favicon.svg', 'social.svg'].map(file => cp(join('site', file), join(site, file))),
  cp('LICENSE', join(extension, 'LICENSE')),
  cp('LICENSE', join(site, 'LICENSE.txt')),
]);

// Placeholder release URLs never ship as broken anchors.
await writeFile(join(site, 'index.html'), releaseLinks(await readFile(join(site, 'index.html'), 'utf8')));

function pngChunk(kind, data) {
  const name = Buffer.from(kind);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(data.length);
  name.copy(header, 4);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([header, data, checksum]);
}

function pixel(x, y) {
  if (Math.hypot(x - 39, y - 50) < 5.8) return [255, 176, 0, 255];
  const radius = Math.hypot(Math.max(0, Math.abs(x - 50) - 20), y - 50);
  if (radius < 14) return [0, 0, 0, 255];
  return [0, 0, 0, 0];
}

function png(size) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6], 8);
  const stride = size * 4 + 1;
  const pixels = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const samples = [];
      for (const dy of [0.25, 0.75]) for (const dx of [0.25, 0.75]) {
        samples.push(pixel(100 * (x + dx) / size, 100 * (y + dy) / size));
      }
      for (let channel = 0; channel < 4; channel++) {
        pixels[y * stride + 1 + x * 4 + channel] = Math.round(samples.reduce((sum, rgba) => sum + rgba[channel], 0) / samples.length);
      }
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header), pngChunk('IDAT', deflateSync(pixels)), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir(join(extension, 'icons'));
for (const size of [16, 32, 48, 128]) await writeFile(join(extension, 'icons', `${size}.png`), png(size));

async function zip(dir) {
  const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
  const records = [];
  const catalog = [];
  let offset = 0;
  for (const file of files) {
    const path = join(file.parentPath, file.name);
    const name = Buffer.from(path.slice(dir.length + 1).replaceAll('\\', '/'));
    const data = await readFile(path);
    const compressed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4, 30);
    central.writeUInt32LE(offset, 42);
    catalog.push(central, name);
    records.push(local, name, compressed);
    offset += local.length + name.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(catalog);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...records, centralDirectory, end]);
}

await writeFile(join(site, 'hybrid-island-extension.zip'), await zip(extension));
console.log('Built dist/extension, site-dist, and the extension ZIP.');
