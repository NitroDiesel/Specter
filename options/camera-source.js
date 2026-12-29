(() => {
  if (window === top || parent !== top) return;
  const { extension, key, settings, clip, draw } = SpecterCamera;
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  const canvas = document.createElement('canvas');
  let port, origin, fileId, timer, url;
  let stopped = false;
  let waiting = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    video.pause();
    if (url) URL.revokeObjectURL(url);
    port?.postMessage(null);
    port?.close();
  }

  async function frame() {
    if (stopped || waiting || video.readyState < 2) return;
    waiting = true;
    try {
      draw(canvas, video);
      const bitmap = await createImageBitmap(canvas);
      if (stopped) bitmap.close();
      else port.postMessage(bitmap, [bitmap]);
    } catch { stop(); }
  }

  async function connect(event) {
    if (!event.isTrusted || event.source !== parent || !event.ports[0] || port) return;
    if (stopped) return event.ports[0].postMessage(null);
    origin = event.origin;
    port = event.ports[0];
    port.onmessage = ({ data }) => {
      if (data === 'next') waiting = false;
      else stop();
    };
    // Validate both the browser-provided parent origin and the tab's live
    // policy. A page can embed this public HTML directly without our hooks.
    const config = await settings();
    if (!config.id || !config.sites.includes(origin)) return stop();
    fileId = config.id;
    const access = await extension.runtime.sendMessage({ type: 'specter:camera-access', origin });
    if (stopped || !access?.ok || access.result !== true) return stop();
    const record = await clip('get');
    if (stopped || !record || fileId !== record.id) return stop();
    video.loop = config.loop;
    video.src = url = URL.createObjectURL(record.file);
    video.onended = video.onerror = stop;
    await video.play();
    if (!stopped) timer = setInterval(frame, 1000 / 24);
  }

  extension.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes[key] || !fileId) return;
    const next = changes[key].newValue;
    if (!next?.id || next.id !== fileId || !next.sites.includes(origin)) stop();
    else video.loop = next.loop;
  });
  extension.runtime.onMessage.addListener((message) => {
    if (message.type === 'specter:apply-config' && message.config?.camera !== location.href) stop();
  });
  window.addEventListener('pagehide', stop);
  window.addEventListener('message', (event) => connect(event).catch(stop));
})();
