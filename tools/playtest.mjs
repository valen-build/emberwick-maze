// Plays the real game in headless Chrome with real key and mouse events: title, floor intro, a few
// dozen moves, the pick, the flare, the full map and a click-to-walk, saving a screenshot after each
// stage and printing every page error. A smoke test of the live loop, not a screenshot for entry.
//
//   node tools/playtest.mjs [--out /tmp/emberwick-play] [--seed 7]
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
const outDir = opt('--out', '/tmp/emberwick-play');
const seed = opt('--seed', '7');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const gameDir = join(root, 'game');
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = normalize(join(gameDir, path.endsWith('/') ? `${path}index.html` : path));
  if (!file.startsWith(gameDir)) return res.writeHead(403).end();
  let body;
  try {
    body = readFileSync(file);
  } catch {
    return res.writeHead(404).end();
  }
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const port = server.address().port;
const profile = join('/tmp', `emberwick-play-${process.pid}`);
const chrome = spawn('/usr/bin/google-chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,800', '--mute-audio', '--no-first-run', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) ok(m[1]);
  });
});
const targets = await (await fetch(`${wsUrl.replace(/^ws:\/\/([^/]+).*/, 'http://$1')}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((ok) => ws.addEventListener('open', ok));
let nextId = 1;
const pending = new Map();
let errors = 0;
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  } else if (msg.method === 'Runtime.exceptionThrown') {
    errors += 1;
    console.error('page error:', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  }
});
const send = (method, params = {}) => new Promise((ok) => {
  const id = nextId++;
  pending.set(id, ok);
  ws.send(JSON.stringify({ id, method, params }));
});
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13 }, ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 }, ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 }, e: { key: 'e', code: 'KeyE', keyCode: 69 },
  f: { key: 'f', code: 'KeyF', keyCode: 70 }, m: { key: 'm', code: 'KeyM', keyCode: 77 }, c: { key: 'c', code: 'KeyC', keyCode: 67 },
};
async function press(name, holdMs = 30) {
  const k = KEYS[name];
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode });
  await sleep(holdMs);
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code, windowsVirtualKeyCode: k.keyCode });
  await sleep(40);
}
async function click(x, y, button = 'left') {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
  await sleep(60);
}
async function snap(name) {
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  writeFileSync(join(outDir, name), Buffer.from(r.result.data, 'base64'));
  console.log('saved', name);
}
async function status() {
  const r = await send('Runtime.evaluate', { expression: "document.getElementById('status').textContent", returnByValue: true });
  return r.result?.result?.value;
}

mkdirSync(outDir, { recursive: true });
await send('Runtime.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?seed=${seed}` });
await sleep(1200);
await snap('01-title.jpg');
await press('Enter');
await sleep(400);
await snap('02-intro.jpg');
console.log('status:', await status());
const moves = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];
for (let k = 0; k < 24; k += 1) await press(moves[k % 4], 160 + (k % 3) * 120);
await sleep(300);
await snap('03-play.jpg');
await press('e');
await press('f');
await sleep(250);
await snap('04-tools.jpg');
console.log('status:', await status());
await press('m');
await sleep(250);
await snap('05-map.jpg');
await press('m');
await click(640 + 3 * 42, 406);
await sleep(900);
await click(640, 406, 'right');
await sleep(200);
await snap('06-after-click.jpg');
console.log('status:', await status());
console.log(errors === 0 ? 'no page errors' : `${errors} page errors`);
ws.close();
chrome.kill();
server.close();
setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500);
