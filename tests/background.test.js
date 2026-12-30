const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createHarness(storage = {}, options = {}) {
  let messageListener;
  const consoleErrors = [];
  const sentTabMessages = [];
  let unregisterCalls = 0;
  const testConsole = Object.create(console);
  testConsole.error = (...args) => {
    consoleErrors.push(args);
  };
  const event = () => ({ addListener() {} });
  const chrome = {
    storage: {
      local: {
        async get(key) {
          if (typeof key === 'string') return { [key]: storage[key] };
          return { ...storage };
        },
        set(values, callback) {
          Object.assign(storage, values);
          callback?.();
          return Promise.resolve();
        },
        async remove(key) {
          delete storage[key];
        }
      },
      ...(options.session ? {
        session: {
          async get(key) {
            return { [key]: options.session[key] };
          },
          async set(values) {
            Object.assign(options.session, values);
          }
        }
      } : {})
    },
    runtime: {
      lastError: null,
      getManifest: () => ({ version: '1.0.0' }),
      getURL: (path) => 'chrome-extension://test/' + path,
      onInstalled: event(),
      onStartup: event(),
      onSuspend: event(),
      onMessage: {
        addListener(listener) {
          messageListener = listener;
        }
      },
      sendMessage(_message, callback) {
        callback?.();
        return Promise.resolve();
      }
    },
    tabs: {
      onRemoved: event(),
      onUpdated: event(),
      onActivated: event(),
      query: async () => options.tabs || [],
      get: async () => null,
      sendMessage(tabId, message, sendOptions, callback) {
        sentTabMessages.push({ tabId, message, options: sendOptions });
        // Chrome reports a listener that does not reply as a closed message port.
        chrome.runtime.lastError = options.tabMessageError || null;
        callback?.();
        chrome.runtime.lastError = null;
        return Promise.resolve();
      }
    },
    action: {
      setBadgeText() {},
      setBadgeBackgroundColor() {}
    },
    commands: { onCommand: event() },
    scripting: {
      getRegisteredContentScripts: async () => options.registeredScripts || [],
      unregisterContentScripts: async () => {
        unregisterCalls += 1;
        if (options.unregisterError) throw options.unregisterError;
      },
      executeScript: async ({ target }) => [{
        frameId: target.frameIds[0],
        result: {
          config: 'specter:config:test-channel',
          telemetry: 'specter:telemetry:test-channel'
        }
      }]
    }
  };
  const sandbox = {
    chrome,
    console: testConsole,
    URL,
    Intl,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Promise,
    setTimeout,
    clearTimeout,
    structuredClone
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const source = fs.readFileSync(path.join(__dirname, '..', 'background.js'), 'utf8');
  vm.runInContext(`${source}\n;globalThis.__specterTest = {
    matchesAllowlist,
    buildTabContext,
    saveSettings,
    ensureSettings,
    updateSettings,
    addAllowlistEntry,
    removeAllowlistEntry,
    handleExport,
    handleImport,
    sanitizeLoggedUrl,
    tabState,
    unregisterLegacyMainWorld,
    queueSettingsSave,
    flushQueuedSettings,
    flushTabStatePersist,
    toggleGlobal,
    toggleTabOverride,
    pushConfigToTab,
    tabConfigForContent,
    tabStateReady
  };`, sandbox, { filename: 'background.js' });
  return {
    api: sandbox.__specterTest,
    chrome,
    storage,
    consoleErrors,
    getUnregisterCalls: () => unregisterCalls,
    sentTabMessages,
    getMessageListener: () => messageListener
  };
}

test('legacy script cleanup ignores Chrome nonexistent-ID errors and only runs once', async () => {
  const harness = createHarness({}, {
    registeredScripts: [{ id: 'specter-main-world' }],
    unregisterError: new Error("Nonexistent script ID 'specter-main-world'")
  });

  await Promise.all([
    harness.api.unregisterLegacyMainWorld(),
    harness.api.unregisterLegacyMainWorld()
  ]);

  assert.equal(harness.getUnregisterCalls(), 1);
  assert.deepEqual(harness.consoleErrors, []);
});

test('explicit save supersedes a pending activity snapshot', async () => {
  const { api, storage } = createHarness();
  const original = await api.ensureSettings();
  api.queueSettingsSave(structuredClone(original));
  await api.saveSettings({ ...original, globalEnabled: false });
  api.flushQueuedSettings();
  assert.equal(storage.settings.globalEnabled, false);
});

test('invalid imports cannot partially mutate current settings', async () => {
  const { api } = createHarness();
  const before = await api.handleExport('json');
  for (const payload of [
    [], { unrelated: true }, { globalEnabled: false, allowlist: [null] },
    { globalEnabled: false, theme: { seed: '#1234' } },
    { globalEnabled: false, logs: [{ ts: 1e100, category: 'invalid' }] },
    { globalEnabled: false, heatmap: { 'example.com': null } },
    { font: 'unknown' }, { fakeActivity: { min: 'fast' } }
  ]) {
    await assert.rejects(api.handleImport(JSON.stringify(payload)));
    const after = JSON.parse(await api.handleExport('json'));
    const expected = JSON.parse(before);
    delete after.exportedAt;
    delete expected.exportedAt;
    assert.deepEqual(after, expected);
  }
});

test('new site exceptions reject malformed patterns and pause durations', async () => {
  const { api } = createHarness();
  for (const pattern of [null, {}, '', 'a b.com']) await assert.rejects(api.addAllowlistEntry(pattern, 'domain', null));
  await assert.rejects(api.addAllowlistEntry('example.com', 'domain', -1));
  assert.equal((await api.ensureSettings()).allowlist.length, 0);
});

test('legacy script cleanup skips unregister when the script is absent', async () => {
  const harness = createHarness();
  await harness.api.unregisterLegacyMainWorld();
  assert.equal(harness.getUnregisterCalls(), 0);
  assert.deepEqual(harness.consoleErrors, []);
});

test('allowlist matches wildcard roots, subdomains, and normalized origins', () => {
  const { api } = createHarness();
  const wildcard = [{ pattern: '*.example.com', scope: 'domain' }];
  assert.ok(api.matchesAllowlist('https://example.com/path', wildcard));
  assert.ok(api.matchesAllowlist('https://docs.example.com/path', wildcard));
  assert.equal(api.matchesAllowlist('https://example.net/path', wildcard), null);

  const origin = [{ pattern: 'https://example.com/saved/path', scope: 'origin' }];
  assert.ok(api.matchesAllowlist('https://example.com/another/path?secret=1', origin));
  assert.equal(api.matchesAllowlist('http://example.com/another/path', origin), null);
});

test('pausing and resuming a site immediately updates open tabs', async () => {
  const harness = createHarness({}, {
    tabs: [{ id: 12, url: 'https://example.com/test' }]
  });
  await new Promise((resolve) => setImmediate(resolve));
  harness.sentTabMessages.length = 0;

  const entry = await harness.api.addAllowlistEntry('example.com', 'domain');
  assert.ok(harness.sentTabMessages.length >= 1);
  assert.equal(harness.sentTabMessages.at(-1).message.config.spoofingEnabled, false);

  harness.sentTabMessages.length = 0;
  await harness.api.removeAllowlistEntry(entry.id);
  assert.ok(harness.sentTabMessages.length >= 1);
  assert.equal(harness.sentTabMessages.at(-1).message.config.spoofingEnabled, true);
});

test('global disable, exceptions, and pauses take precedence over force-on', async () => {
  const { api } = createHarness();
  const settings = await api.ensureSettings();
  settings.globalEnabled = false;
  await api.saveSettings(settings);
  api.tabState.set(7, { override: 'force-on' });
  assert.equal((await api.buildTabContext(7, 'https://example.com')).spoofingEnabled, false);

  settings.globalEnabled = true;
  settings.allowlist = [{ pattern: 'example.com', scope: 'domain' }];
  await api.saveSettings(settings);
  assert.equal((await api.buildTabContext(7, 'https://example.com')).spoofingEnabled, false);

  settings.allowlist = [];
  await api.saveSettings(settings);
  api.tabState.set(7, { override: 'force-on', pausedReason: 'fullscreen' });
  assert.equal((await api.buildTabContext(7, 'https://example.com')).spoofingEnabled, false);
});

test('disabling fullscreen pause clears existing fullscreen state', async () => {
  const { api } = createHarness();
  api.tabState.set(9, { pausedReason: 'fullscreen', url: 'https://example.com' });
  await api.updateSettings({ pauseInFullscreen: false });
  assert.equal(api.tabState.get(9).pausedReason, null);
});

test('settings export and import include fullscreen pause', async () => {
  const { api } = createHarness();
  await api.updateSettings({ pauseInFullscreen: false });
  const exported = JSON.parse(await api.handleExport('json'));
  assert.equal(exported.pauseInFullscreen, false);
  await api.handleImport(JSON.stringify({ pauseInFullscreen: true }));
  assert.equal((await api.ensureSettings()).pauseInFullscreen, true);
});

test('fullscreen simulation defaults on, round-trips and follows global, site and tab controls', async () => {
  const { api } = createHarness({ settings: { lastSchema: 3, holdFullscreen: false } });
  const url = 'https://example.com/watch';
  const enabled = async () => (await api.tabConfigForContent(9, url)).config.simulateFullscreen;
  assert.equal(await enabled(), true);
  const optedOut = createHarness({ settings: { lastSchema: 4, simulateFullscreen: false } });
  assert.equal((await optedOut.api.ensureSettings()).simulateFullscreen, false);
  assert.equal((await api.ensureSettings()).holdFullscreen, false);
  await api.updateSettings({ simulateFullscreen: true });
  const exported = await api.handleExport('json');
  assert.equal(await enabled(), true);
  await api.updateSettings({ simulateFullscreen: false });
  await api.handleImport(exported);
  assert.equal(await enabled(), true);
  await assert.rejects(api.handleImport('{"simulateFullscreen":"false"}'), /must be true or false/);
  await api.toggleGlobal(false);
  assert.equal(await enabled(), false);
  await api.toggleGlobal(true);
  api.tabState.set(9, { override: 'force-off', url });
  assert.equal(await enabled(), false);
  api.tabState.set(9, { override: 'force-on', url });
  assert.equal(await enabled(), true);
  await api.addAllowlistEntry('example.com', 'domain');
  assert.equal(await enabled(), false);
});

test('fullscreen hold and clipboard stay on during a fullscreen pause', async () => {
  const { api } = createHarness();
  const settings = await api.ensureSettings();
  assert.equal(settings.pauseInFullscreen, false);
  assert.equal(settings.simulateFullscreen, true);
  assert.equal(settings.holdFullscreen, true);
  assert.equal(settings.allowClipboard, true);

  settings.pauseInFullscreen = true;
  await api.saveSettings(settings);
  api.tabState.set(4, { pausedReason: 'fullscreen', url: 'https://example.com/watch' });
  const paused = await api.buildTabContext(4, 'https://example.com/watch');
  assert.equal(paused.spoofingEnabled, false);
  assert.equal(paused.holdFullscreen, true);
  assert.equal(paused.allowClipboard, true);
  const { config } = await api.tabConfigForContent(4, 'https://example.com/watch');
  assert.equal(config.holdFullscreen, true);
  assert.equal(config.allowClipboard, true);
  assert.equal(config.spoofingEnabled, false);

  settings.globalEnabled = false;
  await api.saveSettings(settings);
  const disabled = await api.buildTabContext(4, 'https://example.com/watch');
  assert.equal(disabled.holdFullscreen, false);
  assert.equal(disabled.allowClipboard, false);

  settings.globalEnabled = true;
  await api.saveSettings(settings);
  api.tabState.set(4, { override: 'force-off', pausedReason: null, url: 'https://example.com/watch' });
  const forcedOff = await api.buildTabContext(4, 'https://example.com/watch');
  assert.equal(forcedOff.holdFullscreen, false);
  assert.equal(forcedOff.allowClipboard, false);

  const roundTrip = JSON.parse(await api.handleExport('json'));
  assert.equal(roundTrip.holdFullscreen, true);
  assert.equal(roundTrip.allowClipboard, true);
  await api.handleImport(JSON.stringify({ holdFullscreen: false, allowClipboard: false }));
  const imported = await api.ensureSettings();
  assert.equal(imported.holdFullscreen, false);
  assert.equal(imported.allowClipboard, false);
});

test('dark appearance persists through extension storage', async () => {
  const storage = {};
  const first = createHarness(storage);
  await first.api.updateSettings({ theme: { mode: 'dark' }, font: 'ubuntu' });

  const second = createHarness(storage);
  const restored = await second.api.ensureSettings();
  assert.equal(restored.theme.mode, 'dark');
  assert.equal(restored.font, 'ubuntu');
});

test('activity logging strips paths, queries, and fragments', () => {
  const { api } = createHarness();
  assert.equal(
    api.sanitizeLoggedUrl('https://example.com/private/path?token=secret#details'),
    'https://example.com'
  );
});

test('content-ready response includes config for the statically injected bridge', async () => {
  const harness = createHarness();
  const listener = harness.getMessageListener();
  const response = await new Promise((resolve, reject) => {
    const keepChannel = listener(
      { type: 'specter:content-ready' },
      { tab: { id: 3, url: 'https://example.com/path' }, frameId: 0 },
      resolve
    );
    if (!keepChannel) reject(new Error('Message channel closed before async response'));
  });
  assert.equal(response.ok, true);
  assert.equal(response.result.config.spoofingEnabled, true);
  assert.equal(response.result.channels, undefined);
});

function sendRuntimeMessage(harness, message, sender) {
  return new Promise((resolve, reject) => {
    const keepChannel = harness.getMessageListener()(message, sender, resolve);
    if (!keepChannel) reject(new Error('Message channel closed before async response'));
  });
}

test('navigation clears a stale native fullscreen pause only for a windowed top document', async () => {
  const harness = createHarness();
  const tab = { id: 3, url: 'https://example.com/new' };
  await harness.api.updateSettings({ pauseInFullscreen: true });
  harness.api.tabState.set(3, { pausedReason: 'fullscreen', override: 'force-on' });
  const ready = async (frameId, fullscreen) => (await sendRuntimeMessage(harness,
    { type: 'specter:content-ready', fullscreen }, { tab, frameId })).result.config;
  assert.equal((await ready(7, false)).pausedReason, 'fullscreen');
  assert.equal((await ready(0, true)).pausedReason, 'fullscreen');
  assert.equal((await ready(0, false)).simulateFullscreen, true);
  assert.equal(harness.api.tabState.get(3).override, 'force-on');
  assert.equal(harness.sentTabMessages.at(-1).message.config.pausedReason, null);
});

test('camera grants match an exact top origin and never travel in settings backups', async () => {
  const origin = 'https://call.example.org';
  const url = origin + '/room';
  const harness = createHarness({ specterCamera: { id: 'private-clip', sites: [origin], loop: true } });
  const { api } = harness;
  const camera = async (site) => (await api.tabConfigForContent(3, site)).config.camera;
  assert.equal(await camera(url), 'chrome-extension://test/options/camera-source.html');
  for (const site of ['https://other.example.org', origin + '.example.net', origin + ':8080', 'http://call.example.org']) {
    assert.equal(await camera(site), null);
  }
  const exported = await api.handleExport('json');
  assert.doesNotMatch(exported, /specterCamera|private-clip|call\.example/);
  await api.handleImport(JSON.stringify({ globalEnabled: true, specterCamera: { sites: ['https://other.example.org'] } }));
  assert.equal(await camera('https://other.example.org'), null);
  const sender = { tab: { id: 3, url }, url: await camera(url) };
  const check = async (from, site = origin) => (await sendRuntimeMessage(harness,
    { type: 'specter:camera-access', origin: site }, from)).result;
  assert.equal(await check(sender), true);
  api.tabState.set(3, { pausedReason: 'fullscreen', url });
  assert.equal(await check(sender), true, 'fullscreen pause affects only visibility and focus');
  api.tabState.delete(3);
  assert.equal(await check({ ...sender, url }), false);
  assert.equal(await check(sender, 'https://other.example.org'), false);
  await api.toggleGlobal(false);
  assert.equal(await camera(url), 'blocked');
  assert.equal(await check(sender), false);
  await api.toggleGlobal(true);
  await api.toggleTabOverride(3, 'explicit', false);
  assert.equal(await check(sender), false);
  await api.toggleTabOverride(3, 'clear');
  await api.addAllowlistEntry(origin, 'origin');
  assert.equal(await check(sender), false);
});

test('page-forged metrics are ignored while activity logging is off', async () => {
  const harness = createHarness();
  await harness.api.ensureSettings();
  const sender = { tab: { id: 3, url: 'https://example.com/' }, frameId: 0 };
  await sendRuntimeMessage(harness, {
    type: 'specter:page-event',
    subtype: 'metrics',
    detail: { padding: 'x'.repeat(100000) }
  }, sender);
  await sendRuntimeMessage(harness, {
    type: 'specter:page-event', subtype: 'spoof-log', detail: { category: 'focus-sync' }
  }, sender);
  harness.api.flushQueuedSettings();
  assert.equal(harness.storage.settings.apiEvents.length, 0);
  assert.equal(harness.storage.settings.logs.length, 0);
  assert.deepEqual(Object.keys(harness.storage.settings.heatmap), []);
  assert.doesNotMatch(await harness.api.handleExport('json'), /example\.com/);
});

test('a superseded tab retry cannot undo a disable or overwrite the badge', async () => {
  const harness = createHarness();
  const { api, chrome } = harness;
  const tab = { id: 7, url: 'https://example.com/' };
  await api.ensureSettings();
  api.tabState.set(tab.id, tab);
  const delivered = [];
  const badges = [];
  chrome.action.setBadgeText = ({ text }) => badges.push(text);
  let first;
  const missing = new Promise((resolve) => { first = resolve; });
  chrome.tabs.sendMessage = (_id, message, _options, callback) => {
    if (first) {
      chrome.runtime.lastError = new Error('Receiving end does not exist');
      callback();
      chrome.runtime.lastError = null;
      first();
      first = null;
    } else {
      delivered.push(message.config.spoofingEnabled);
      callback({ applied: true });
    }
  };
  const old = api.pushConfigToTab(tab.id);
  await missing;
  await api.toggleTabOverride(tab.id, 'explicit', false);
  await old;
  assert.deepEqual(delivered, [false]);
  assert.deepEqual(badges, ['OFF']);
});

test('an import wins when a fullscreen event is awaiting tab delivery', async () => {
  const { api, chrome, ...harness } = createHarness();
  const tab = { id: 7, url: 'https://example.org/' };
  await api.updateSettings({ pauseInFullscreen: true, activityLogging: true });
  api.tabState.set(tab.id, tab);
  let finish;
  const pending = new Promise((resolve) => {
    chrome.tabs.sendMessage = (_id, _message, _options, callback) => {
      finish = callback;
      resolve();
    };
  });
  const event = sendRuntimeMessage(harness, {
    type: 'specter:page-event', subtype: 'fullscreen', detail: { paused: true }
  }, { tab });
  await pending;
  await api.handleImport(JSON.stringify({ globalEnabled: false, allowlist: [{ pattern: 'example.org' }] }));
  finish({ applied: true });
  await event;
  api.flushQueuedSettings();
  const restored = await createHarness(harness.storage).api.ensureSettings();
  assert.equal(restored.globalEnabled, false);
  assert.equal(restored.allowlist[0].pattern, 'example.org');
});

test('the popup needs a current top-document acknowledgement before reporting protection', async () => {
  const harness = createHarness();
  const tab = { id: 2, url: 'https://example.org/' };
  await harness.api.ensureSettings();
  harness.chrome.tabs.query = async () => [tab];
  const dashboard = async () => (await sendRuntimeMessage(harness, { type: 'specter:get-dashboard' }, {})).result;
  assert.equal((await dashboard()).pageUnavailable, true);
  let url = tab.url + 'previous';
  harness.chrome.tabs.sendMessage = (_id, message, options, callback) => {
    assert.equal(message.type, 'specter:status');
    assert.equal(options.frameId, 0);
    callback({ applied: true, enabled: true, url });
  };
  assert.equal((await dashboard()).tab, null);
  url = tab.url;
  assert.equal((await dashboard()).tab.spoofingEnabled, true);
});

test('camera decisions use current storage while open tabs acknowledge approval', async () => {
  const harness = createHarness();
  const origin = 'https://room.example';
  const tab = { id: 12, url: origin + '/call' };
  await harness.api.ensureSettings();
  harness.chrome.tabs.query = async () => [tab];
  const policy = async () => (await sendRuntimeMessage(harness, { type: 'specter:camera-policy' }, { tab })).result;
  assert.equal(await policy(), null);
  let finish;
  const pending = new Promise((resolve) => {
    harness.chrome.tabs.sendMessage = (_id, _message, _options, callback) => {
      finish = callback;
      resolve();
    };
  });
  const save = sendRuntimeMessage(harness, {
    type: 'specter:save-camera', camera: { id: 'video', sites: [origin], loop: true }
  }, { url: harness.chrome.runtime.getURL('options/options.html#camera') });
  await pending;
  assert.equal(await policy(), harness.chrome.runtime.getURL('options/camera-source.html'));
  finish({ applied: true });
  assert.equal((await save).result, true);
});

test('logged page telemetry is truncated and counted from metrics entries', async () => {
  const harness = createHarness();
  await harness.api.updateSettings({ activityLogging: true });
  const sender = { tab: { id: 3, url: 'https://example.com/' }, frameId: 0 };
  await sendRuntimeMessage(harness, {
    type: 'specter:page-event',
    subtype: 'metrics',
    detail: { padding: 'x'.repeat(100000) }
  }, sender);
  await sendRuntimeMessage(harness, {
    type: 'specter:page-event',
    subtype: 'spoof-log',
    detail: { category: 'c'.repeat(500), data: { padding: 'x'.repeat(100000) } }
  }, sender);
  await sendRuntimeMessage(harness, {
    type: 'specter:page-event',
    subtype: 'spoof-log',
    detail: { category: 'metrics', data: { blockedListeners: 2, blockedHandlers: 1, syntheticBursts: 1e12 } }
  }, sender);
  harness.api.flushQueuedSettings();
  const { apiEvents, logs, heatmap } = harness.storage.settings;
  assert.equal(JSON.stringify(apiEvents.at(-1).detail), JSON.stringify({ truncated: true, size: 100014 }));
  assert.equal(logs.at(-2).category.length, 64);
  assert.equal(logs.at(-2).data.truncated, true);
  assert.equal(heatmap['example.com'].blockedEvents, 3);
  assert.equal(heatmap['example.com'].fakeBursts, 10000);
  assert.ok(JSON.stringify(harness.storage.settings).length < 10000);
});

test('config pushes reach every frame once, even when listeners do not reply', async () => {
  const harness = createHarness({}, {
    tabMessageError: new Error('The message port closed before a response was received.')
  });
  harness.api.tabState.set(5, { url: 'https://example.com/' });
  await harness.api.pushConfigToTab(5);
  const pushes = harness.sentTabMessages.filter((entry) => entry.tabId === 5);
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].options?.frameId, undefined);
  assert.deepEqual(harness.consoleErrors, []);
});

test('a restarted worker restores per-tab overrides from session storage', async () => {
  const session = {};
  const first = createHarness({}, { session });
  await first.api.tabStateReady;
  await first.api.toggleTabOverride(9, 'explicit', false);
  first.api.flushTabStatePersist();
  await first.api.tabStateReady;
  await new Promise((resolve) => setTimeout(resolve, 0));

  const storage = { 'specter:tabState': { 4: { override: 'force-off' } } };
  const restarted = createHarness(storage, {
    session,
    tabs: [{ id: 9, url: 'https://example.com/' }]
  });
  const context = await restarted.api.buildTabContext(9, 'https://example.com/');
  assert.equal(context.override, 'force-off');
  assert.equal(context.spoofingEnabled, false);
  assert.equal(restarted.api.tabState.has(4), false);
  assert.equal(Object.hasOwn(storage, 'specter:tabState'), false);
});

test('popup tab toggles target the named tab rather than the sender tab', async () => {
  const harness = createHarness();
  harness.api.tabState.set(12, { url: 'https://example.com/' });
  await sendRuntimeMessage(harness, {
    type: 'specter:toggle-tab',
    tabId: 12,
    mode: 'explicit',
    enabled: false
  }, { tab: { id: 99, url: 'chrome-extension://specter/popup/popup.html' } });
  assert.equal(harness.api.tabState.get(12).override, 'force-off');
  assert.equal(harness.api.tabState.has(99), false);
});

test('schema 2 defaults migrate to the new interface defaults while custom choices stay', async () => {
  const untouched = createHarness({ settings: { lastSchema: 2, theme: { mode: 'auto', seed: '#007C91' }, font: 'ubuntu' } });
  const migrated = await untouched.api.ensureSettings();
  assert.equal(migrated.theme.seed, '#1b4ed8');
  assert.equal(migrated.font, 'system');
  assert.equal(migrated.lastSchema, 4);

  const custom = createHarness({ settings: { lastSchema: 2, theme: { mode: 'dark', seed: '#ff0066' }, font: 'mono' } });
  const kept = await custom.api.ensureSettings();
  assert.equal(kept.theme.seed, '#ff0066');
  assert.equal(kept.theme.mode, 'dark');
  assert.equal(kept.font, 'mono');

  const current = createHarness({ settings: { lastSchema: 3, theme: { seed: '#007c91' }, font: 'ubuntu' } });
  const chosen = await current.api.ensureSettings();
  assert.equal(chosen.theme.seed, '#007c91');
  assert.equal(chosen.font, 'ubuntu');
});

test('installed fonts are stored as validated family names and fall back safely', async () => {
  const harness = createHarness();
  const saved = await harness.api.updateSettings({ font: 'custom', fontFamily: '  JetBrains Mono ' });
  assert.equal(saved.font, 'custom');
  assert.equal(saved.fontFamily, 'JetBrains Mono');

  for (const fontFamily of ['Inter", serif', 'A;color:red', 'x}{', '']) {
    await assert.rejects(harness.api.updateSettings({ font: 'custom', fontFamily }), /font/i, fontFamily);
  }
  assert.equal((await harness.api.ensureSettings()).fontFamily, 'JetBrains Mono');

  const exported = JSON.parse(await harness.api.handleExport('json'));
  assert.equal(exported.fontFamily, 'JetBrains Mono');
  await assert.rejects(harness.api.handleImport(JSON.stringify({ font: 'custom', fontFamily: 'Bad"Name' })), /font/i);

  const stale = createHarness({ settings: { lastSchema: 3, font: 'custom', fontFamily: 'bad;value' } });
  const repaired = await stale.api.ensureSettings();
  assert.equal(repaired.font, 'system');
  assert.equal(repaired.fontFamily, '');
});
