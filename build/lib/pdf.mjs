import fs from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { abs, ensureDir } from './util.mjs';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium',
  '/snap/bin/chromium',
].filter(Boolean);

export function findChrome() {
  for (const candidate of CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  for (const name of ['google-chrome-stable', 'google-chrome', 'chromium-browser', 'chromium']) {
    const which = spawnSync('which', [name], { encoding: 'utf8' });
    if (which.status === 0 && which.stdout.trim()) return which.stdout.trim();
  }
  return null;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Renders an HTML file to PDF with headless Chrome.
 *
 * Chrome writes the PDF within a second or two but does not reliably exit
 * afterwards (macOS in particular keeps the process alive), so instead of
 * waiting for the exit code we wait for the output file to stop growing and
 * then terminate the browser ourselves.
 */
export async function printToPdf({ chrome, htmlFile, pdfFile, timeoutMs = 90_000 }) {
  const out = abs(pdfFile);
  ensureDir(out);
  fs.rmSync(out, { force: true });

  const profileDir = abs('build/.tmp/chrome-profile');
  fs.mkdirSync(profileDir, { recursive: true });

  const child = spawn(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--disable-dev-shm-usage',
      '--hide-scrollbars',
      '--no-pdf-header-footer',
      `--user-data-dir=${profileDir}`,
      `--print-to-pdf=${out}`,
      `file://${abs(htmlFile)}`,
    ],
    { stdio: 'ignore' },
  );

  let exited = false;
  child.on('exit', () => {
    exited = true;
  });

  const deadline = Date.now() + timeoutMs;
  let lastSize = -1;
  let stableMs = 0;

  while (Date.now() < deadline) {
    await sleep(250);
    if (fs.existsSync(out)) {
      const { size } = fs.statSync(out);
      if (size > 0 && size === lastSize) {
        stableMs += 250;
        if (stableMs >= 750) break;
      } else {
        stableMs = 0;
        lastSize = size;
      }
    } else if (exited) {
      break;
    }
  }

  if (!exited) child.kill('SIGKILL');

  if (!fs.existsSync(out) || fs.statSync(out).size === 0) {
    throw new Error(`Chrome did not produce ${pdfFile} (rendered from ${htmlFile})`);
  }
  return out;
}
