// Takes the game's screenshots in a real desktop Chrome: serves game/ locally, opens each scene in
// shots.json (game/index.html?shot=NAME&seed=N) at 1280x800, waits for window.__shotReady, and
// saves a JPEG under screenshots/, lowering the quality until it fits the 256 KiB cap. It also
// prints any error the page throws, so a broken scene is never captured silently.
//
//   node tools/take-shots.mjs [--chrome /usr/bin/google-chrome] [--only cover] [--shots list.json] [--out dir]
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const k = args.indexOf(name);
  return k >= 0 ? args[k + 1] : fallback;
};
const chromePath = opt('--chrome', '/usr/bin/google-chrome');
const only = opt('--only', null);
const outDir = opt('--out', join(root, 'screenshots'));
const MAX_BYTES = 262144;
const shots = JSON.parse(readFileSync(opt('--shots', join(root, 'shots.json')), 'utf8')).filter((s) => !only || s.query.includes(`shot=${only}`));

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const gameDir = join(root, 'game');
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = normalize(join(gameDir, path.endsWith('/') ? `${path}index.html` : path));
  if (!file.startsWith(gameDir)) return res.writeHead(403).end();
  try {
    const body = readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;

const profile = join('/tmp', `emberwick-shots-${process.pid}`);
const chrome = spawn(chromePath, [
  '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,800',
  '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, fail) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) ok(m[1]);
  });
  setTimeout(() => fail(new Error('chrome did not start')), 15000);
});
const httpBase = wsUrl.replace(/^ws:\/\/([^/]+).*/, 'http://$1');
const targets = await (await fetch(`${httpBase}/json/list`)).json();
const page = targets.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener('open', ok));
let nextId = 1;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    console.error('page error:', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    console.error('console.error:', msg.params.args.map((a) => a.value ?? a.description).join(' '));
  }
});
const send = (method, params = {}) => new Promise((ok) => {
  const id = nextId++;
  pending.set(id, ok);
  ws.send(JSON.stringify({ id, method, params }));
});

await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
mkdirSync(outDir, { recursive: true });
for (const shot of shots) {
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html${shot.query}` });
  let ready = false;
  for (let k = 0; k < 200 && !ready; k += 1) {
    await new Promise((ok) => setTimeout(ok, 50));
    const r = await send('Runtime.evaluate', { expression: 'window.__shotReady === true', returnByValue: true });
    ready = r.result?.result?.value === true;
  }
  if (!ready) {
    console.error(`${shot.name}: scene never became ready`);
    process.exitCode = 1;
    continue;
  }
  let quality = 90;
  let bytes;
  for (;;) {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality, clip: { x: 0, y: 0, width: 1280, height: 800, scale: 1 } });
    bytes = Buffer.from(r.result.data, 'base64');
    if (bytes.length <= MAX_BYTES - 2048 || quality <= 40) break;
    quality -= 5;
  }
  writeFileSync(join(outDir, shot.name), bytes);
  console.log(`${shot.name}: ${bytes.length} bytes at quality ${quality}`);
}
ws.close();
chrome.kill();
server.close();
setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500);
