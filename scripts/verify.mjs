import { spawnSync } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

let passed = 0;
let total = 0;

async function check(label, run) {
  total++;
  try {
    if (!(await run())) throw new Error('condition failed');
    console.log(`PASS ${label}`);
    passed++;
  } catch (error) {
    console.log(`FAIL ${label} (${error.message})`);
  }
}

const read = path => readFile(path, 'utf8');
const json = async path => JSON.parse(await read(path));

for (const [name, args] of [
  ['TypeScript', ['tsc', '--noEmit']],
  ['Vitest', ['vitest', 'run']],
  ['Build', ['node', 'scripts/build.mjs']],
]) {
  await check(name, () => {
    const [command, ...rest] = args;
    const executable = command === 'node' ? process.execPath : `./node_modules/.bin/${command}${process.platform === 'win32' ? '.cmd' : ''}`;
    return spawnSync(executable, rest, { stdio: 'inherit', shell: process.platform === 'win32' }).status === 0;
  });
}

const extension = 'dist/extension';
await check('MV3 manifest and extension CSP', async () => {
  const manifest = await json(join(extension, 'manifest.json'));
  const csp = manifest.content_security_policy?.extension_pages ?? "script-src 'self'; object-src 'self'";
  return manifest.manifest_version === 3 && !manifest.host_permissions?.length &&
    !/unsafe-eval|unsafe-inline|https?:|\*/i.test(csp) &&
    manifest.background.service_worker === 'background.js' &&
    manifest.web_accessible_resources.some(group => group.resources.includes('island.html'));
});
await check('Bundled Firebase AI Logic and hybrid modes', async () => {
  const bundle = await read(join(extension, 'island.js'));
  return ['prefer_on_device', 'only_on_device', 'prefer_in_cloud', 'only_in_cloud', 'inferenceSource', 'firebasevertexai.googleapis.com']
    .every(marker => bundle.includes(marker));
});
await check('App Check initialized without remote extension scripts', async () => {
  const adapter = await read('src/ai/hybrid.ts');
  const html = await Promise.all(['island', 'onboarding', 'options'].map(name => read(join(extension, name + '.html'))));
  return /initializeAppCheck\(getApp\(\)/.test(adapter) && /new CustomProvider\(/.test(adapter) &&
    /FIREBASE_APPCHECK_DEBUG_TOKEN/.test(adapter) &&
    html.every(page => [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
      .every(match => /src="[a-z-]+\.js"/.test(match[0]) && !match[1].trim()));
});
await check('Apache-2.0 license', async () => {
  const license = await read('LICENSE');
  const clauses = [
    '1. Definitions.', '2. Grant of Copyright License.', '3. Grant of Patent License.',
    '4. Redistribution.', '5. Submission of Contributions.', '6. Trademarks.',
    '7. Disclaimer of Warranty.', '8. Limitation of Liability.',
    '9. Accepting Warranty or Additional Liability.', 'APPENDIX: How to apply the Apache License',
  ];
  return (await json('package.json')).license === 'Apache-2.0' &&
    /Apache License\s+Version 2\.0, January 2004/.test(license) &&
    clauses.every(clause => license.includes(clause)) && license.length > 11_000;
});
await check('Source and docs contain no committed credentials', async () => {
  const excluded = new Set(['node_modules', '.git', '.work', 'dist', 'site-dist', '.firebase', '.env']);
  async function scan(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (excluded.has(entry.name) || /\.local\./.test(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory() && !(await scan(path))) return false;
      if (!entry.isFile() || !/\.(ts|mjs|html|md|json|yaml|yml)$|\.env\.example$/.test(path)) continue;
      const contents = await read(path);
      if (path !== 'src/config/firebase.config.ts' && /AIza[\w-]{35}/.test(contents)) return false;
      if (/(?:FIREBASE_APPCHECK_DEBUG_TOKEN|appCheckDebugToken|debugToken)["']?\s*[:=]\s*["'][^"']{16,}["']/i.test(contents)) return false;
    }
    return true;
  }
  return scan('.');
});
await check('Judge entry point', async () => (await read('README.md')).includes('Judges: start here'));
await check('Hosting files and install ZIP', async () => {
  const archive = await readFile('site-dist/hybrid-island-extension.zip');
  return (await json('firebase.json')).hosting.public === 'site-dist' &&
    (await stat('site-dist/index.html')).size > 0 &&
    archive.readUInt32LE(0) === 0x04034b50 &&
    archive.readUInt32LE(archive.length - 22) === 0x06054b50 &&
    ['manifest.json', 'island.html', 'icons/128.png'].every(file => archive.includes(file));
});

await check('Release links contain no placeholder anchors', async () => {
  const page = await read('site-dist/index.html');
  return !/href=["'][^"']*(?:PLACEHOLDER|REPLACE)/i.test(page);
});
await check('Pinned Firebase privacy guard', async () => (await json('package.json')).dependencies.firebase === '13.4.0');

console.log(`Verify: ${passed}/${total} checks passed`);
if (passed !== total) process.exitCode = 1;
