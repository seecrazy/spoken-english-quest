import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { chromium } from 'playwright';

const executablePath = process.env.EQG_CHROME;
const browser = await chromium.launch(executablePath ? { executablePath } : {}).catch((error) => {
  throw new Error('Install the pinned Chromium with `npx playwright install chromium` or set EQG_CHROME.', { cause: error });
});
await browser.close();
execFileSync(process.execPath, ['tools/build.mjs', 'web-mobile'], { stdio: 'inherit' });

const preview = spawn('python3', ['tools/serve-preview.py', '--port', '0'], { stdio: ['ignore', 'pipe', 'ignore'] });
const output = createInterface({ input: preview.stdout });
try {
  const [line] = await Promise.race([once(output, 'line'), once(preview, 'exit')]);
  const url = typeof line === 'string' && line.match(/http:\/\/127\.0\.0\.1:\d+\//)?.[0];
  if (!url) throw new Error('The preview server could not start for the fresh web build.');
  execFileSync(process.execPath, ['--test', 'tests/browser/*.test.mjs'], {
    stdio: 'inherit', env: { ...process.env, EQG_PREVIEW_URL: url },
  });
} finally {
  output.close();
  preview.kill();
}
