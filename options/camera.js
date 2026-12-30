(() => {
  const { key, extension, clip, settings, draw } = SpecterCamera;
  const el = (name) => document.getElementById('camera' + name);
  let preview;
  let previewId;
  let animation;
  let revision = 0;

  function status(message, error = false) {
    el('Status').textContent = message;
    el('Status').dataset.error = String(error);
  }

  function decode(file) {
    return new Promise((resolve, reject) => {
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      const url = URL.createObjectURL(file);
      const finish = (ok) => {
        clearTimeout(timer);
        video.onerror = video.onloadeddata = null;
        if (ok && video.videoWidth && video.videoHeight) resolve(video);
        else {
          URL.revokeObjectURL(url);
          reject(new Error('Cannot play this video. Try a WebM or MP4 supported by this browser.'));
        }
      };
      const timer = setTimeout(() => finish(false), 15000);
      video.onerror = () => finish(false);
      video.onloadeddata = () => finish(true);
      video.src = url;
    });
  }

  function pause() {
    cancelAnimationFrame(animation);
    preview?.pause();
    el('Play').textContent = 'Play preview';
  }

  function paint() {
    if (!preview || preview.paused) return pause();
    draw(el('Preview'), preview);
    animation = requestAnimationFrame(paint);
  }

  async function render() {
    const operation = ++revision;
    const config = await settings();
    if (operation !== revision) return;
    if (config.id !== previewId) {
      pause();
      if (preview) URL.revokeObjectURL(preview.src);
      preview = null;
      previewId = null;
      el('Preview').hidden = el('Play').hidden = el('Allow').disabled = true;
      el('Empty').hidden = false;
      el('Delete').hidden = !config.id;
      el('Name').textContent = 'Local video';
      if (config.id) {
        const record = await clip('get');
        if (record?.id !== config.id) throw new Error('Video unavailable. Import the file again.');
        const video = await decode(record.file);
        if (operation !== revision) return URL.revokeObjectURL(video.src);
        preview = video;
        previewId = config.id;
        draw(el('Preview'), preview);
        el('Name').textContent = record.file.name;
      }
    }
    el('Choose').textContent = preview ? 'Replace video' : 'Import video';
    el('Preview').hidden = el('Play').hidden = !preview;
    el('Empty').hidden = Boolean(preview);
    el('Delete').hidden = !config.id;
    el('Loop').checked = config.loop;
    if (preview) preview.loop = config.loop;
    el('Allow').disabled = !preview;
    el('Sites').replaceChildren();
    for (const origin of config.sites) {
      const row = document.createElement('div');
      row.className = 'settings-row';
      const label = document.createElement('strong');
      label.textContent = origin;
      const remove = document.createElement('button');
      remove.className = 'button';
      remove.textContent = 'Revoke';
      remove.setAttribute('aria-label', 'Revoke access for ' + origin);
      remove.onclick = () => change(async (current) => {
        current.sites = current.sites.filter((site) => site !== origin);
        return 'Access revoked. Reload the site to restore normal camera requests.';
      });
      row.append(label, remove);
      el('Sites').append(row);
    }
    if (!config.sites.length) status('No sites have access.');
    else status('Sharing enabled for ' + config.sites.length + (config.sites.length === 1 ? ' site.' : ' sites.'));
  }

  const report = (error) => status(error.message || 'Unable to update the camera.', true);
  async function change(update) {
    const panel = document.querySelector('[data-section-panel="camera"]');
    if (panel.inert) return;
    panel.inert = true;
    try {
      await navigator.locks.request('specter-camera', async () => {
        const config = await settings();
        const message = await update(config);
        const response = await extension.runtime.sendMessage({ type: 'specter:save-camera', camera: config });
        if (!response?.ok) throw new Error(response?.error || 'Could not save camera settings.');
        await render();
        if (!response.result) status('Saved. Reload any open approved pages before requesting video.', true);
        else if (message) status(message);
      });
    } catch (error) {
      await render().catch(report);
      report(error);
    } finally { panel.inert = false; }
  }

  el('Choose').onclick = () => el('File').click();
  el('File').onchange = () => {
    const [file] = el('File').files;
    el('File').value = '';
    if (!file) return;
    change(async (config) => {
      status('Checking video…');
      const video = await decode(file);
      URL.revokeObjectURL(video.src);
      const id = crypto.randomUUID();
      await clip('put', { id, file });
      Object.assign(config, { id, sites: [] });
    });
  };
  el('Delete').onclick = () => change(async (config) => {
    await clip('delete');
    delete config.id;
    config.sites = [];
  });
  el('Loop').onchange = () => change(async (config) => { config.loop = el('Loop').checked; });
  el('Play').onclick = async () => {
    if (!preview?.paused) return pause();
    try {
      await preview.play();
      el('Play').textContent = 'Pause preview';
      paint();
    } catch (error) { report(error); }
  };
  el('Grant').onsubmit = (event) => {
    event.preventDefault();
    change(async (config) => {
      if (!previewId || previewId !== config.id) throw new Error('Check the current video before sharing.');
      const site = new URL(el('Site').value);
      const local = site.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(site.hostname);
      if ((!local && site.protocol !== 'https:') || site.username || site.password ||
          site.pathname !== '/' || site.search || site.hash || site.hostname.includes('*')) {
        throw new Error('Enter an exact site such as https://example.com without a path or wildcard.');
      }
      if (!config.sites.includes(site.origin)) config.sites.push(site.origin);
      el('Site').value = '';
    });
  };
  extension.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[key] && !document.querySelector('[data-section-panel="camera"]').inert) {
      render().catch(report);
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  new MutationObserver(() => {
    if (!el('Preview').getClientRects().length) pause();
  }).observe(document.querySelector('[data-section-panel="camera"]'), { attributes: true, attributeFilter: ['class'] });
  render().catch(report);
})();
