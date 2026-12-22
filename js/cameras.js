let hlsLibrary;

function loadHls() {
  if (window.Hls) return Promise.resolve(window.Hls);
  hlsLibrary ??= new Promise((resolve, reject) => {
    // 固定版本並驗證 CDN 檔案，兩個播放器共用同一次載入。
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.7.5/dist/hls.min.js';
    script.integrity = 'sha384-OYXwUsBNRex9vwWB4Qxhv5BJQXmysScivKT6Q/AC3xiCOcczxtUcVMrTZ4DbM7M2';
    script.crossOrigin = 'anonymous';
    script.onload = () => window.Hls ? resolve(window.Hls) : reject(new Error('HLS player unavailable'));
    script.onerror = () => {
      script.remove();
      reject(new Error('HLS player unavailable'));
    };
    document.head.append(script);
  }).catch(error => {
    hlsLibrary = undefined;
    throw error;
  });
  return hlsLibrary;
}

function mountCamera(card) {
  const video = card.querySelector('video');
  const overlay = card.querySelector('.camera-overlay');
  const status = overlay.querySelector('[role="status"]');
  const button = overlay.querySelector('button');
  let player, timer, playback;
  let started = false;

  function fail(message) {
    if (!playback) return;
    playback = null;
    clearTimeout(timer);
    player?.destroy();
    player = undefined;
    if (video.hasAttribute('src')) {
      video.removeAttribute('src');
      video.load();
    }
    video.controls = false;
    overlay.hidden = false;
    status.textContent = message;
    button.textContent = '重新播放';
    button.hidden = false;
  }

  function play() {
    const attempt = playback;
    if (!attempt) return;
    video.play().catch(() => {
      if (playback !== attempt) return;
      status.textContent = '';
      button.textContent = '播放即時影像';
      button.hidden = false;
    });
  }

  async function start() {
    if (playback) return;
    started = true;
    const attempt = Symbol();
    playback = attempt;
    status.textContent = '連線中…';
    button.hidden = true;
    timer = setTimeout(() => fail('影像連線逾時'), 20_000);
    video.preload = 'auto';
    const source = video.dataset.stream;
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = source;
      play();
      return;
    }
    try {
      const Hls = await loadHls();
      if (playback !== attempt) return;
      if (!Hls.isSupported()) return fail('此瀏覽器無法播放串流，可開啟來源畫面');
      player = new Hls({ maxBufferLength: 12, backBufferLength: 8 });
      player.on(Hls.Events.ERROR, (_, error) => {
        if (error.fatal && playback === attempt) fail('即時影像暫時無法播放');
      });
      player.loadSource(source);
      player.attachMedia(video);
    } catch {
      if (playback === attempt) fail('播放器載入失敗');
    }
  }

  video.addEventListener('canplay', () => {
    if (!playback || video.controls) return;
    clearTimeout(timer);
    video.controls = true;
    if (video.paused) play();
  });
  video.addEventListener('playing', () => { overlay.hidden = true; });
  video.addEventListener('error', () => fail('即時影像暫時無法播放'));
  button.hidden = false;
  button.onclick = () => playback ? play() : start();
  return () => { if (!started) start(); };
}

const cameras = new Map([...document.querySelectorAll('.traffic-camera')].map(card => [card, mountCamera(card)]));
if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      cameras.get(target)();
    }
  }, { threshold: 0.15 });
  for (const card of cameras.keys()) observer.observe(card);
}
