const appRoot = new URL('../', import.meta.url);
const snapshotCache = `taiwanglance-snapshots:${appRoot.pathname}:v1`;

export async function readDashboardData(name, localPreview) {
  const file = `${name}.json`;
  const paths = localPreview ? [`data/local/${file}`, `data/${file}`] : [`data/${file}`];
  const urls = paths.map(path => new URL(path, appRoot));
  const cache = await globalThis.caches?.open(snapshotCache).catch(() => undefined);
  let failure;
  if (navigator.onLine) {
    for (const url of urls) {
      try {
        const response = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(12_000) });
        if (!response.ok) throw new Error(`無法讀取 ${file}（${response.status}）`);
        const data = await response.json();
        const timestamp = Date.parse(data?.fetchedAt);
        if (!Number.isFinite(timestamp)) throw new Error(`${file} 缺少資料時間`);
        if (cache) {
          try {
            const previous = await cache.match(url.href);
            const previousTime = Number(previous?.headers.get('X-Snapshot-Time') ?? -Infinity);
            if (timestamp > previousTime) await cache.put(url.href, new Response(JSON.stringify(data), {
              headers: { 'Content-Type': 'application/json', 'X-Snapshot-Time': String(timestamp) },
            }));
          } catch { /* 瀏覽器儲存空間受限時仍顯示本次網路資料。 */ }
        }
        return { data, fromSnapshot: false };
      } catch (error) {
        failure = error;
      }
    }
  }
  if (cache) {
    for (const url of urls) {
      try {
        const saved = await cache.match(url.href);
        if (saved) return { data: await saved.json(), fromSnapshot: true };
      } catch { /* 仍可嘗試其他快照來源。 */ }
    }
  }
  throw failure ?? new Error(`尚未下載 ${file} 的離線資料`);
}

export function setupPwa() {
  const install = document.getElementById('installApp');
  const help = document.getElementById('installHelp');
  const instructions = document.getElementById('installInstructions');
  const display = matchMedia('(display-mode: standalone)');
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const appleDesktop = !appleMobile && navigator.platform.startsWith('Mac') && navigator.vendor === 'Apple Computer, Inc.';
  const appleHelp = appleMobile ? '在 Safari 開啟分享選單，選擇「加入主畫面」，再開啟「以網頁 App 開啟」。'
    : appleDesktop ? '在 Safari 的分享選單選擇「加入 Dock」。' : '';
  let nativePrompt;
  let installed = false;

  function showInstall() {
    install.hidden = installed || display.matches || navigator.standalone || !(nativePrompt || appleHelp);
  }
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    nativePrompt = event;
    showInstall();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    nativePrompt = undefined;
    showInstall();
  });
  display.addEventListener('change', showInstall);
  install.onclick = async () => {
    if (nativePrompt) {
      const prompt = nativePrompt;
      nativePrompt = undefined;
      install.disabled = true;
      try {
        await prompt.prompt();
        installed ||= (await prompt.userChoice).outcome === 'accepted';
      } catch {
        /* 瀏覽器可能已在另一個分頁處理安裝。 */
      } finally {
        install.disabled = false;
        showInstall();
      }
    } else if (appleHelp) {
      instructions.textContent = appleHelp;
      help.showModal();
    }
  };
  showInstall();

  const serviceWorker = navigator.serviceWorker;
  if (!serviceWorker) return;
  const update = document.getElementById('applyAppUpdate');
  let registration;
  let controller = serviceWorker.controller;
  let readyToReload = false;
  let reloadRequested = false;
  function showUpdate() {
    update.hidden = !readyToReload && !(controller && registration?.waiting);
  }
  serviceWorker.addEventListener('controllerchange', () => {
    readyToReload = Boolean(controller);
    controller = serviceWorker.controller;
    if (reloadRequested && readyToReload) location.reload();
    else showUpdate();
  });
  update.onclick = () => {
    if (registration?.waiting) {
      reloadRequested = true;
      update.disabled = true;
      registration.waiting.postMessage({ type: 'ACTIVATE_UPDATE' });
    } else if (readyToReload) {
      location.reload();
    }
  };
  serviceWorker.register(new URL('sw.js', appRoot), { updateViaCache: 'none' }).then(result => {
    registration = result;
    showUpdate();
    const watchWorker = () => registration.installing?.addEventListener('statechange', showUpdate);
    watchWorker();
    registration.addEventListener('updatefound', watchWorker);
  }).catch(() => {});
}
