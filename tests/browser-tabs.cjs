// Optional headed test with selenium-webdriver and an extension-capable
// Chromium. Set CHROMIUM_BINARY and CHROMEDRIVER to use local binaries.
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { Builder, By } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

(async () => {
  const root = path.resolve(process.env.SPECTER_ROOT || path.join(__dirname, '..'));
  const server = http.createServer((_req, response) => response.end(
    '<!doctype html><input id="one"><input id="two">'
  ));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let driver;
  try {
    // Use WebDriver so background tabs lose both focus and visibility.
    const options = new chrome.Options().addArguments(
      '--disable-extensions-except=' + root, '--load-extension=' + root
    );
    if (process.env.CHROMIUM_BINARY) options.setChromeBinaryPath(process.env.CHROMIUM_BINARY);
    const builder = new Builder().forBrowser('chrome').setChromeOptions(options);
    if (process.env.CHROMEDRIVER) builder.setChromeService(new chrome.ServiceBuilder(process.env.CHROMEDRIVER));
    driver = await builder.build();
    const run = (script, ...args) => driver.executeScript(script, ...args);
    const dashboard = await driver.getWindowHandle();
    const worker = await driver.wait(async () => {
      const { targetInfos } = await driver.sendAndGetDevToolsCommand('Target.getTargets', {});
      return targetInfos.find(({ url }) => /^chrome-extension:\/\/[^/]+\/background\.js$/.test(url));
    }, 5000, 'Specter service worker did not start');
    await driver.get(new URL('options/options.html', worker.url).href);
    await driver.switchTo().newWindow('tab');
    const target = await driver.getWindowHandle();
    await driver.get('http://127.0.0.1:' + server.address().port);
    await run(() => {
      window.seen = [];
      document.addEventListener('visibilitychange', () => seen.push(document.visibilityState));
      window.addEventListener('blur', () => seen.push('window-blur'));
      for (const type of ['blur', 'focusout', 'focus', 'focusin']) {
        document.addEventListener(type, (event) => seen.push(event.type), true);
      }
    });
    for (const enabled of [true, false, true, false, true]) {
      await driver.switchTo().window(dashboard);
      const response = await driver.executeAsyncScript((enabled, done) => {
        chrome.runtime.sendMessage({ type: 'specter:toggle-global', enabled }, done);
      }, enabled);
      assert.equal(response.ok, true);
      await driver.wait(() => run((expected) =>
        document.getElementById('generalGlobal').getAttribute('aria-checked') === expected, String(enabled)), 3000);
      await driver.switchTo().window(target);
      await driver.wait(() => run('return document.hasFocus()'), 3000);
      await driver.findElement(By.id('one')).click();
      await run('seen.length = 0');
      await driver.switchTo().window(dashboard);
      // Allow the compositor to hide the original tab before bringing it back.
      await driver.sleep(350);
      await driver.switchTo().window(target);
      await driver.wait(() => run('return document.hasFocus()'), 3000);
      const observed = await run('return seen.splice(0)');
      if (enabled) assert.deepEqual(observed, []);
      else for (const signal of ['hidden', 'visible']) assert.ok(observed.includes(signal), observed.join(', '));
      await driver.findElement(By.id('two')).click();
      const form = await run('return seen.splice(0)');
      for (const signal of ['blur', 'focusout', 'focus', 'focusin']) assert.ok(form.includes(signal), form.join(', '));
      console.log('PASS: real tab change and form events, protection', enabled, observed);
    }
    await driver.switchTo().window(dashboard);
    const { settings } = await driver.executeAsyncScript((done) => chrome.storage.local.get('settings', done));
    assert.equal(settings.activityLogging, false);
    assert.deepEqual(settings.heatmap, {});
    assert.deepEqual(settings.logs, []);
  } finally {
    await driver?.quit();
    server.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
