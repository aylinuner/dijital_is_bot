// DOM-only Anzera playback helper. Stops for questions; never changes LMS records.
(() => {
  window.anzeraRunner?.stop();
  const state = { status: 'running', steps: 0, title: '', lastAction: 0 };
  const seen = new WeakSet();
  const visible = e => e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  let lastVideo = '', lastSeek = 0;
  const timer = setInterval(() => {
    try {
      const d = window.frames[4].document;
      state.title = d.body.innerText.trim().split('\n')[0];
      if (/^SIRA SENDE|^Soru\s*\d/i.test(state.title) || [...d.querySelectorAll('input[type=radio],input[type=checkbox]')].some(visible)) {
        state.status = 'question'; clearInterval(timer); return;
      }
      if (Date.now() - state.lastAction < 2600) return;
      const v = [...d.querySelectorAll('video')].find(visible);
      if (v && !v.ended) {
        if (v.paused) v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
        if (lastVideo !== v.currentSrc) { lastVideo = v.currentSrc; lastSeek = Date.now(); }
        if (Date.now() - lastSeek > 5000 && !v.seeking && Number.isFinite(v.duration)) {
          let end = v.currentTime;
          for (let i = 0; i < v.buffered.length; i++) for (let j = 0; j < v.seekable.length; j++) {
            const start = Math.max(v.buffered.start(i), v.seekable.start(j));
            const stop = Math.min(v.buffered.end(i), v.seekable.end(j), v.duration - 0.8);
            if (v.currentTime >= start && v.currentTime <= stop) end = Math.max(end, stop);
          }
          if (end > v.currentTime + 3) { v.currentTime = end; lastSeek = Date.now(); }
        }
        return;
      }
      const next = d.querySelector('.player-next-button.next-active');
      if (visible(next) && !next.disabled) { next.click(); state.steps++; state.lastAction = Date.now(); return; }
      const link = [...d.querySelectorAll('.player-link-active')].find(e => visible(e) && e.innerText.trim() !== state.title && !seen.has(e));
      if (link) { seen.add(link); link.click(); state.steps++; state.lastAction = Date.now(); }
    } catch (e) { state.status = String(e); clearInterval(timer); }
  }, 1000);
  window.anzeraRunner = { status: () => ({ ...state }), stop: () => { clearInterval(timer); state.status = 'stopped'; } };
  return JSON.stringify(state);
})();
