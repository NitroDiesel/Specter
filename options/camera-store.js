// The extension owns the original. Only rendered, silent frames cross into a site.
const SpecterCamera = (() => {
  const key = 'specterCamera';
  const extension = typeof browser === 'undefined' ? chrome : browser;

  async function settings() {
    return (await extension.storage.local.get(key))[key] || { sites: [], loop: true };
  }

  function clip(action, record) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('specter-camera', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('clips');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('clips', action === 'get' ? 'readonly' : 'readwrite');
        const store = tx.objectStore('clips');
        let request;
        try {
          request = action === 'put' ? store.put(record, 'current') : store[action]('current');
        } catch (error) {
          db.close();
          reject(error);
          return;
        }
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
  }

  function draw(canvas, video) {
    const scale = Math.min(1, 1280 / video.videoWidth, 720 / video.videoHeight);
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.drawImage(video, 0, 0, width, height);
    ctx.save();
    const badgeScale = Math.min(width / 160, height / 50, Math.max(0.75, width / 800));
    ctx.scale(badgeScale, badgeScale);
    ctx.font = '600 16px system-ui';
    ctx.fillStyle = 'rgba(0,0,0,.78)';
    ctx.fillRect(10, 10, 138, 30);
    ctx.fillStyle = 'white';
    ctx.fillText('Prerecorded', 22, 31);
    ctx.restore();
  }

  return { key, extension, settings, clip, draw };
})();
