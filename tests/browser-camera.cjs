// Optional Chromium integration test. No physical devices. Give the fake
// camera permission so accidental fallback can't pass as a denied request.
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

async function testClip(page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    const stream = canvas.captureStream(25);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' });
    const parts = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    const done = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start();
    for (let i = 0; i < 32; i++) {
      ctx.fillStyle = i < 16 ? '#0033dd' : '#ee3300';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await new Promise((resolve) => setTimeout(resolve, 42));
    }
    recorder.stop();
    await done;
    stream.getTracks().forEach((track) => track.stop());
    return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()));
  });
  return { name: 'camera-test.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) };
}

async function main() {
  const root = process.env.SPECTER_CAMERA_ROOT || path.resolve(__dirname, '..');
  const context = await chromium.launchPersistentContext('', {
    headless: false,
    args: ['--headless=new', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      `--disable-extensions-except=${root}`, `--load-extension=${root}`]
  });
  const server = http.createServer((req, res) => res.end(
    '<!doctype html><video muted autoplay></video><button onclick="document.body.requestFullscreen()">Enter</button>'
  ));
  const errors = [];
  context.on('weberror', (event) => errors.push(event.error().message));
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    // Keep callers open ahead of the target in the tab list during approval.
    const others = await Promise.all(Array.from({ length: 5 }, () => context.newPage()));
    await Promise.all(others.map((tab) => tab.goto(origin + '/other')));
    const page = await context.newPage();
    await page.goto(origin);
    const nativeDevice = () => page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      const [track] = stream.getVideoTracks();
      track.stop();
      return track.label;
    });
    assert.match(await nativeDevice(), /fake_device/i);
    const dashboard = await context.newPage();
    await dashboard.goto(new URL('options/options.html#camera', worker.url()).href);
    const clip = await testClip(dashboard);
    const upload = (file) => dashboard.setInputFiles('#cameraFile', file);
    const grant = async () => {
      await dashboard.fill('#cameraSite', origin);
      await dashboard.click('#cameraAllow');
      await dashboard.waitForSelector('#cameraSites button');
    };
    const start = async () => {
      await page.bringToFront();
      const tracks = await page.evaluate(async () => {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        const video = document.querySelector('video');
        video.srcObject = stream;
        await video.play();
        return stream.getTracks().map((track) => track.kind);
      });
      assert.deepEqual(tracks, ['video']);
    };
    const ended = () => page.waitForFunction(() => !document.querySelector('video').srcObject.active);
    const denied = async () => {
      assert.equal(await page.evaluate(() => navigator.mediaDevices.getUserMedia({ video: true })
        .then(() => 'unexpected device', (error) => error.name)), 'NotAllowedError');
    };
    const color = (index) => page.waitForFunction((channel) => {
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(document.querySelector('video'), 0, 0);
      return ctx.getImageData(110, 110, 1, 1).data[channel] > 175;
    }, index, { timeout: 5000 });
    await upload(clip);
    await dashboard.waitForSelector('#cameraPreview');
    await dashboard.click('#cameraPlay');
    await dashboard.waitForFunction(() => document.querySelector('#cameraPlay').textContent === 'Pause preview');
    await dashboard.click('#cameraPlay');
    await dashboard.fill('#cameraSite', 'https://example.org/room');
    await dashboard.click('#cameraAllow');
    await dashboard.waitForSelector('#cameraStatus[data-error="true"]');
    assert.equal(await dashboard.locator('#cameraSites button').count(), 0);
    await grant();
    const firstTrack = await page.evaluate(async () => {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      const [track] = stream.getVideoTracks();
      const result = [track.label, track.getSettings().width];
      track.stop();
      return result;
    });
    assert.doesNotMatch(firstTrack[0], /fake_device/i);
    assert.equal(firstTrack[1], 320);
    await Promise.all(others.map((tab) => tab.close()));
    await dashboard.reload();
    await dashboard.waitForSelector('#cameraSites button');
    for (const [width, colorScheme] of [[390, 'light'], [720, 'dark'], [1100, 'light']]) {
      await dashboard.setViewportSize({ width, height: 960 });
      await dashboard.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await dashboard.focus('#cameraSite');
      await dashboard.keyboard.press('Tab');
      assert.ok(await dashboard.locator('#cameraAllow').evaluate((button) => button.matches(':focus-visible')));
      assert.ok(await dashboard.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.SPECTER_CAPTURE) {
        await dashboard.screenshot({ path: path.resolve('.codex-qa/revision-review', `camera-${width}.png`), fullPage: true });
      }
    }
    await upload({ ...clip, buffer: Buffer.from('invalid video') });
    await dashboard.waitForSelector('#cameraStatus[data-error="true"]');
    assert.equal(await dashboard.locator('#cameraSites strong').innerText(), origin);
    await start();
    await color(2);
    await color(0);
    await color(2);
    const setFullscreen = (simulateFullscreen, pauseInFullscreen) => dashboard.evaluate(async (payload) => {
      const reply = await chrome.runtime.sendMessage({ type: 'specter:update-settings', payload });
      if (!reply.ok) throw new Error(reply.error);
    }, { simulateFullscreen, pauseInFullscreen });
    await setFullscreen(false, true);
    await page.click('button');
    await page.waitForFunction(() => document.body.matches(':fullscreen') &&
      document.querySelector('.specter-overlay-chip')?.dataset.state === 'visible');
    assert.ok(await page.evaluate(() => document.querySelector('video').srcObject.active));
    await page.evaluate(() => document.exitFullscreen());
    await setFullscreen(true, false);
    assert.ok(await page.evaluate(() => document.querySelector('video').srcObject.active));
    await dashboard.uncheck('#cameraLoop');
    await ended();
    await dashboard.check('#cameraLoop');
    for (let i = 0; i < 2; i++) {
      await start();
      await dashboard.click('#generalGlobal');
      await ended();
      await denied();
      await dashboard.click('#generalGlobal');
      await dashboard.waitForSelector('#generalGlobal[aria-checked="true"]');
    }
    await start();
    await dashboard.click('#cameraSites button');
    await ended();
    await denied();
    await grant();
    await start();
    await upload({ ...clip, name: 'replacement.webm' });
    await ended();
    await dashboard.waitForFunction(() => document.querySelector('#cameraName').textContent === 'replacement.webm');
    assert.equal(await dashboard.locator('#cameraSites button').count(), 0);
    await dashboard.click('#cameraDelete');
    await dashboard.waitForSelector('#cameraEmpty');
    await dashboard.reload();
    await dashboard.waitForFunction(() => document.querySelector('#cameraStatus').textContent === 'No sites have access.');
    assert.equal(await dashboard.locator('#cameraPreview').isVisible(), false);
    await page.reload();
    assert.match(await nativeDevice(), /fake_device/i);
    assert.deepEqual(errors, []);
    console.log('PASS: fake-device control, first request, preview, persistence, invalid input, looping, fullscreen, toggles, revocation, replacement, removal');
  } finally {
    await context.close();
    server.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
