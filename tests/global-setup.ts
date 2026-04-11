/**
 * Playwright global setup — runs once before all tests.
 *
 * On Replit the Playwright headless-shell binary is not installable via
 * `npx playwright install --with-deps` (sandbox restriction).  Instead we
 * point Playwright at the Chromium binary that was installed into the Nix
 * store via the package management system.
 *
 * This setup creates a symlink at the exact path Playwright 1.59 expects so
 * that no code change to the Playwright internals is required.
 */

import fs from 'fs';
import path from 'path';

function findNixChromium(): string | undefined {
  const store = '/nix/store';
  try {
    const entries = fs.readdirSync(store);
    for (const entry of entries) {
      if (/^[a-z0-9]+-chromium-\d/.test(entry) && !entry.includes('ungoogled')) {
        const bin = path.join(store, entry, 'bin', 'chromium');
        if (fs.existsSync(bin)) return bin;
      }
    }
  } catch {
    // Not running in a Nix environment
  }
  return undefined;
}

export default async function globalSetup() {
  // Allow callers to override via env var (useful in local dev / CI).
  const customBin = process.env.CHROMIUM_PATH ?? findNixChromium();
  if (!customBin) return;

  // Playwright 1.59 looks for the headless shell at a hard-coded path inside
  // the workspace cache.  Create a symlink there to our system Chromium.
  const shellDir = path.join(
    process.cwd(),
    '.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64',
  );
  const shellBin = path.join(shellDir, 'chrome-headless-shell');

  // Only (re-)create the symlink when it is missing or broken.
  let needsLink = true;
  try {
    const target = fs.readlinkSync(shellBin);
    needsLink = target !== customBin || !fs.existsSync(shellBin);
  } catch {
    // lstatSync / readlinkSync threw → file doesn't exist or isn't a symlink
  }

  if (needsLink) {
    fs.mkdirSync(shellDir, { recursive: true });
    try { fs.unlinkSync(shellBin); } catch { /* ok if missing */ }
    fs.symlinkSync(customBin, shellBin);
    console.log(`[global-setup] Linked Playwright headless-shell → ${customBin}`);
  }
}
