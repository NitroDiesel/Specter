/* Specter content script
 * Connects to main-world hooks, relays configs, and manages fullscreen pauses.
 */
(function SpecterContent() {
  if (/^(?:moz|chrome)-extension:$/.test(window.location?.protocol || '')) return;
  if (window.__specterContentLoaded) return;
  window.__specterContentLoaded = true;

  const api = typeof browser !== 'undefined' ? browser : chrome;
  const BRIDGE_REQUEST_EVENT = 'specter:bridge-request';
  const BRIDGE_READY_EVENT = 'specter:bridge-ready';
  const TELEMETRY_PAYLOAD_LIMIT = 8192;
  const state = {
    config: null,
    context: null,
    channels: null,
    bridgeRetryTimer: null,
    bridgeRetryDelay: 25,
    ready: false,
    overlay: null,
    fullscreen: false,
    reloadTimer: null,
    reloadGuard: false,
    expiryTimer: null,
    applied: false,
    configOperation: 0,
    lastUrl: window.location.href,
    telemetryListener: null
  };

  function reloadStorageKey() {
    const tabId = state.context?.tabId;
    return tabId ? `__specterReloaded_${tabId}` : null;
  }

  function manageReload() {
    if (window !== window.top) return;
    const key = reloadStorageKey();
    if (!key) return;
    const enabled = state.config.spoofingEnabled && state.context.autoReloadOnActivation;
    if (!enabled) {
      if (!state.reloadGuard && !state.context.autoReloadOnActivation) return;
      clearTimeout(state.reloadTimer);
      state.reloadTimer = null;
      state.reloadGuard = false;
      try { sessionStorage.removeItem(key); } catch { /* Storage disabled. */ }
      return;
    }
    state.reloadGuard = true;
    if (state.reloadTimer) return;
    try {
      if (sessionStorage.getItem(key) === '1') return;
      sessionStorage.setItem(key, '1');
      // Never reload unless the guard can survive a navigation.
      if (sessionStorage.getItem(key) !== '1') return;
    } catch { return; }
    state.reloadTimer = setTimeout(() => {
      state.reloadTimer = null;
      window.location.reload();
    }, 150);
  }

  const callbackRuntime = typeof chrome !== 'undefined' && chrome.runtime?.sendMessage
    ? chrome.runtime
    : null;

  function unwrapResponse(response) {
    if (!response || typeof response.ok !== 'boolean') return response;
    if (!response.ok) throw new Error(response.error || 'Specter request failed');
    return response.result;
  }

  function sendMessage(payload) {
    if (!callbackRuntime) {
      return api.runtime.sendMessage(payload).then(unwrapResponse);
    }
    return new Promise((resolve, reject) => {
      try {
        const pending = callbackRuntime.sendMessage(payload, (response) => {
          const err = callbackRuntime.lastError;
          if (err) {
            reject(err);
            return;
          }
          try {
            resolve(unwrapResponse(response));
          } catch (error) {
            reject(error);
          }
        });
        // Gecko exposes a callback-compatible chrome namespace but may also
        // return a Promise. Observe that Promise so a frame teardown cannot
        // surface an otherwise-unhandled RuntimeMessage rejection.
        if (pending && typeof pending.catch === 'function') {
          pending.catch(() => { });
        }
      } catch (error) {
        reject(error);
      }
    });
  }

  function dispatchConfig() {
    if (!state.config || !state.channels?.config) return;
    clearTimeout(state.expiryTimer);
    const expiresAt = state.context?.allowEntry?.expiresAt;
    if (expiresAt) {
      // A document timer can wake a suspended worker. Each frame refreshes
      // its own policy even when the top document stays open for hours.
      state.expiryTimer = setTimeout(() => requestInitialConfig(true), Math.min(2147483647, Math.max(1, expiresAt - Date.now())));
    }
    state.applied = false;
    window.dispatchEvent(new CustomEvent(state.channels.config, {
      detail: JSON.stringify(state.config)
    }));
    manageReload();
  }

  function setBridgeChannels(channels) {
    if (!channels || typeof channels.config !== 'string' || typeof channels.telemetry !== 'string') {
      return false;
    }
    if (!channels.config.startsWith('specter:config:') || !channels.telemetry.startsWith('specter:telemetry:')) {
      return false;
    }
    if (state.telemetryListener && state.channels?.telemetry) {
      window.removeEventListener(state.channels.telemetry, state.telemetryListener);
    }
    state.channels = channels;
    window.addEventListener(channels.config + ':applied', () => { state.applied = true; });
    window.addEventListener(channels.config + ':camera-query', async (event) => {
      const id = event.detail;
      if (typeof id !== 'string' || !/^[a-z0-9-]{1,64}$/i.test(id)) return;
      let mode = 'blocked';
      try {
        const result = await sendMessage({ type: 'specter:camera-policy' });
        if (result === null || typeof result === 'string') mode = result;
      } catch { /* Fail closed if the worker is unreachable. */ }
      window.dispatchEvent(new CustomEvent(channels.config + ':camera-' + id, {
        detail: mode === null ? 'native' : mode
      }));
    });
    state.telemetryListener = (event) => {
      // Pages can discover the channel through the public handshake; drop oversized payloads.
      if (typeof event?.detail !== 'string' || event.detail.length > TELEMETRY_PAYLOAD_LIMIT) return;
      let payload;
      try {
        payload = JSON.parse(event?.detail || '');
      } catch (error) {
        return;
      }
      const subtype = payload?.subtype;
      if (!['metrics', 'spoof-log'].includes(subtype)) return;
      sendMessage({
        type: 'specter:page-event',
        subtype,
        detail: payload.detail || {}
      }).catch(() => { });
    };
    window.addEventListener(state.channels.telemetry, state.telemetryListener);
    return true;
  }

  function connectMainWorldBridge() {
    const handleBridgeReady = (event) => {
      try {
        if (!setBridgeChannels(JSON.parse(event?.detail || ''))) return;
        document.removeEventListener(BRIDGE_READY_EVENT, handleBridgeReady);
        if (state.bridgeRetryTimer) {
          clearTimeout(state.bridgeRetryTimer);
          state.bridgeRetryTimer = null;
        }
        dispatchConfig();
      } catch (error) {
        // Ignore malformed bridge handshakes.
      }
    };
    const requestBridge = () => {
      if (state.channels) return;
      try {
        document.dispatchEvent(new CustomEvent(BRIDGE_REQUEST_EVENT));
      } catch (error) {
        // A frame can be destroyed while a Firefox-family browser initializes it.
        return;
      }
      if (!state.channels) {
        state.bridgeRetryTimer = setTimeout(requestBridge, state.bridgeRetryDelay);
        state.bridgeRetryDelay = Math.min(state.bridgeRetryDelay * 2, 1000);
      }
    };
    document.addEventListener(BRIDGE_READY_EVENT, handleBridgeReady);
    requestBridge();
  }

  function requestInitialConfig(expiry = false) {
    const operation = ++state.configOperation;
    const fullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    sendMessage({ type: 'specter:content-ready', fullscreen, expiry: expiry === true }).then((payload) => {
      if (operation !== state.configOperation) return;
      if (!payload || !payload.config) return;
      if (!state.channels && payload.channels) {
        setBridgeChannels(payload.channels);
      }
      state.config = payload.config;
      state.context = payload.context || null;
      dispatchConfig();
      state.ready = true;
      updateOverlay();
    }).catch(() => {
      // Config request failed - main-world script will default to spoofing enabled
    });
  }

  function startInitialConfig() {
    // Gecko can create and discard provisional subframe documents while their
    // runtime actor is still starting. Main-world protection is already active
    // at document_start, so wait for a stable embedded document before asking
    // the background for its live configuration.
    if (window.top !== window && document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', requestInitialConfig, { once: true });
      return;
    }
    requestInitialConfig();
  }

  function handleBackgroundMessage(message) {
    if (!message || message.type !== 'specter:apply-config') return;
    state.configOperation += 1;
    if (message.config) {
      state.config = message.config;
    }
    if (message.context) {
      state.context = message.context;
    }
    dispatchConfig();
    updateOverlay();
  }

  function createOverlay() {
    if (state.overlay || !document.documentElement) return;
    const chip = document.createElement('div');
    chip.className = 'specter-overlay-chip';
    chip.textContent = 'Specter paused in fullscreen';
    document.documentElement.appendChild(chip);
    state.overlay = chip;
  }

  function updateOverlay() {
    createOverlay();
    if (!state.overlay) return;
    const shouldShow = Boolean(state.fullscreen && state.context?.pausedReason === 'fullscreen');
    state.overlay.setAttribute('aria-hidden', shouldShow ? 'false' : 'true');
    state.overlay.dataset.state = shouldShow ? 'visible' : 'hidden';
  }

  function handleFullscreenChange() {
    const currentlyFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (state.fullscreen === currentlyFullscreen) return;
    state.fullscreen = currentlyFullscreen;
    updateOverlay();
    sendMessage({
      type: 'specter:page-event',
      subtype: 'fullscreen',
      detail: { paused: currentlyFullscreen }
    }).catch(() => { });
  }

  function initFullscreenListeners() {
    document.addEventListener('fullscreenchange', handleFullscreenChange, true);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange, true);
  }

  /* SPA navigation detection - monitors URL changes without page reload */
  function initSPANavigationDetection() {
    const checkUrlChange = () => {
      const currentUrl = window.location.href;
      if (currentUrl !== state.lastUrl) {
        state.lastUrl = currentUrl;
        // Re-request config on SPA navigation
        requestInitialConfig();
      }
    };

    // Monitor popstate (browser back/forward)
    window.addEventListener('popstate', checkUrlChange);

    // Intercept pushState and replaceState
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function (...args) {
      originalPushState.apply(this, args);
      setTimeout(checkUrlChange, 0);
    };

    history.replaceState = function (...args) {
      originalReplaceState.apply(this, args);
      setTimeout(checkUrlChange, 0);
    };
  }

  connectMainWorldBridge();
  initFullscreenListeners();
  initSPANavigationDetection();
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      handleFullscreenChange();
      requestInitialConfig();
    }
  });
  startInitialConfig();

  const frameToken = Math.random().toString(36).slice(2);
  window.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.repeat || event.key !== 'Escape' || !state.config?.simulateFullscreen) return;
    if (window === window.top && !window.length) return;
    sendMessage({ type: 'specter:escape', source: frameToken, time: Date.now() }).catch(() => {});
  }, true);

  api.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === 'specter:exit-simulation') {
      if (state.channels && message.source !== frameToken) {
        window.dispatchEvent(new CustomEvent(state.channels.config + ':escape', { detail: String(message.time) }));
      }
      return;
    }
    if (message?.type === 'specter:apply-config') handleBackgroundMessage(message);
    else if (message?.type !== 'specter:status') return;
    if (window === window.top) {
      respond?.({ applied: state.applied, url: window.location.href, enabled: state.config?.spoofingEnabled });
    }
  });
}());
