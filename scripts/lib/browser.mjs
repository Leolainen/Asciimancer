// Minimal headless-Chromium driver over the DevTools protocol (no dependencies).
// Needs `chromium` (or CHROME=/path/to/chrome) and Node ≥ 22 (built-in WebSocket).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  for (const c of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    for (const dir of (process.env.PATH ?? '').split(':')) if (existsSync(join(dir, c))) return join(dir, c);
  }
  throw new Error('No Chromium/Chrome found. Install chromium or set CHROME=/path/to/chrome.');
}

/**
 * Launches Chromium and returns a page driver. `downloads`: folder for downloaded files.
 * Always call `close()` (use try/finally).
 */
export async function launch({ width = 1440, height = 900, downloads } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'dmg-chrome-'));
  const chrome = spawn(
    findChrome(),
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--remote-debugging-port=0',
      `--user-data-dir=${profile}`,
      `--window-size=${width},${height}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  const portFile = join(profile, 'DevToolsActivePort');
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    await sleep(100);
    if (existsSync(portFile)) port = Number(readFileSync(portFile, 'utf8').split('\n')[0]);
  }
  if (!port) throw new Error('Chromium did not start.');
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try {
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    } catch {}
    if (!target) await sleep(100);
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => ((ws.onopen = r), (ws.onerror = j)));

  let id = 0;
  const pending = new Map();
  const errors = [];
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description ?? 'exception');
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const i = ++id;
      pending.set(i, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: i, method, params }));
    });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (downloads) {
    mkdirSync(downloads, { recursive: true });
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  }

  const page = {
    send,
    /** Page errors collected so far (uncaught exceptions, console.error). */
    errors,
    /** Evaluates an expression in the page (awaits promises); throws on page exceptions. */
    async eval(expr) {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(`In page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      return r.result.value;
    },
    async goto(url, settle = 1500) {
      await send('Page.navigate', { url });
      await page.waitFor('document.readyState === "complete"');
      await sleep(settle);
    },
    async reload(settle = 1500) {
      await send('Page.reload');
      await sleep(300);
      await page.waitFor('document.readyState === "complete"');
      await sleep(settle);
    },
    /** Polls until `expr` is truthy; returns its value or throws after `ms`. */
    async waitFor(expr, ms = 15000) {
      const t = Date.now();
      for (;;) {
        const v = await page.eval(`(() => { try { return ${expr}; } catch { return undefined; } })()`).catch(() => undefined);
        if (v) return v;
        if (Date.now() - t > ms) throw new Error(`Timed out waiting for: ${expr}`);
        await sleep(150);
      }
    },
    mouse: (type, x, y, buttons = 0, modifiers = 0) =>
      send('Input.dispatchMouseEvent', {
        type,
        x,
        y,
        modifiers,
        button: type === 'mouseMoved' && !buttons ? 'none' : 'left',
        buttons,
        clickCount: 1,
      }),
    async clickAt(x, y, modifiers = 0) {
      await page.mouse('mouseMoved', x, y);
      await page.mouse('mousePressed', x, y, 1, modifiers);
      await page.mouse('mouseReleased', x, y, 0, modifiers);
      await sleep(150);
    },
    async drag(from, to, steps = 8) {
      await page.mouse('mouseMoved', from.x, from.y);
      await page.mouse('mousePressed', from.x, from.y, 1);
      for (let i = 1; i <= steps; i++) {
        await page.mouse('mouseMoved', from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps, 1);
      }
      await page.mouse('mouseReleased', to.x, to.y);
      await sleep(150);
    },
    /** One-finger touch drag (a tap when `from` equals `to`). */
    async touchDrag(from, to, steps = 8) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      const pt = (i) => [{ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps, id: 1 }];
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
      if (from.x !== to.x || from.y !== to.y) {
        for (let i = 1; i <= steps; i++) await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(i) });
      }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await sleep(300);
    },
    /** Two-finger pinch around `center`, finger distance going from `from` to `to` px (horizontal). */
    async pinch(center, from, to, steps = 8) {
      await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      const pts = (d) => [
        { x: center.x - d / 2, y: center.y, id: 1 },
        { x: center.x + d / 2, y: center.y, id: 2 },
      ];
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
      for (let i = 1; i <= steps; i++) {
        await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + ((to - from) * i) / steps) });
      }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await sleep(300);
    },
    /** Clicks an element by CSS selector (DOM click, no coordinates). */
    async click(sel) {
      const ok = await page.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`);
      if (!ok) throw new Error(`No element: ${sel}`);
      await sleep(150);
    },
    /** Sets an input/textarea/select value and fires input + change. */
    async fill(sel, value) {
      const ok = await page.eval(`(() => {
        const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false;
        if (e.type === 'checkbox' || e.type === 'radio') e.checked = ${JSON.stringify(value)};
        else e.value = ${JSON.stringify(value)};
        e.dispatchEvent(new Event('input', { bubbles: true }));
        e.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      })()`);
      if (!ok) throw new Error(`No element: ${sel}`);
      await sleep(150);
    },
    async key(key, { code, vk, modifiers = 0 } = {}) {
      const base = { key, code: code ?? key, windowsVirtualKeyCode: vk ?? key.toUpperCase().charCodeAt(0), modifiers };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...base });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      await sleep(150);
    },
    async setFiles(sel, files) {
      const { root } = await send('DOM.getDocument', {});
      const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      if (!nodeId) throw new Error(`No element: ${sel}`);
      await send('DOM.setFileInputFiles', { nodeId, files });
      await sleep(300);
    },
    async screenshot(path, clip) {
      const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
      writeFileSync(path, Buffer.from(r.data, 'base64'));
      return path;
    },
    async resize(w, h) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    },
    async close() {
      try {
        ws.close();
      } catch {}
      chrome.kill();
      await sleep(100);
      rmSync(profile, { recursive: true, force: true });
    },
  };
  return page;
}
