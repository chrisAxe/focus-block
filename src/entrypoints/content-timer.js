/* ──────────────────────────────────────────────
   Focus Block — floating on-page countdown timer
   Injected dynamically (chrome.scripting) ONLY after the user
   enables the timer in Settings and grants host access. Runs in
   the ISOLATED world on top frames. Renders into a Shadow DOM so
   neither the host page's CSS nor ours can leak across.
   ────────────────────────────────────────────── */
import { defineContentScript } from 'wxt/utils/define-content-script';

export default defineContentScript({
  matches: ['<all_urls>'],
  runAt: 'document_idle',
  registration: 'runtime',
  main() {
    // Top frame only; never double-inject.
    if (window.top !== window.self) return;
    if (window.__focusBlockTimer) return;
    window.__focusBlockTimer = true;

    let host = null;
    let shadow = null;
    let timeEl = null;
    let labelEl = null;
    let tickTimer = null;
    let pollTimer = null;
    let endTime = 0;
    let dismissed = false; // dismissed for this page load only

    const CLOCK_SVG =
      '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';

    function build() {
      if (host) return;
      host = document.createElement('div');
      host.id = 'focus-block-timer-host';
      host.style.cssText =
        'all: initial; position: fixed; bottom: 20px; right: 20px; ' +
        'z-index: 2147483647; pointer-events: none;';
      shadow = host.attachShadow({ mode: 'closed' });
      shadow.innerHTML = `
        <style>
          :host { all: initial; }
          .pill {
            pointer-events: auto;
            display: inline-flex;
            align-items: center;
            gap: 9px;
            height: 34px;
            padding: 0 10px 0 12px;
            background: #ffffff;
            border: 1px solid #d8d6cf;
            box-shadow: 0 8px 24px -10px rgba(14,14,16,0.30);
            font-family: 'Geist Mono', ui-monospace, 'SF Mono', Menlo, monospace;
            color: #0e0e10;
            user-select: none;
          }
          .dot { display: inline-flex; align-items: center; color: #1f4cff; }
          .time {
            font-size: 13px;
            font-weight: 500;
            letter-spacing: 0.04em;
            color: #1f4cff;
            font-variant-numeric: tabular-nums;
            min-width: 64px;
          }
          .label {
            font-size: 9.5px;
            text-transform: uppercase;
            letter-spacing: 0.07em;
            color: #7a7b80;
            max-width: 120px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .sep { width: 1px; height: 16px; background: #e8e6df; }
          .close {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 18px; height: 18px;
            border: none; background: transparent;
            color: #b8b7b0; cursor: pointer;
            font-size: 15px; line-height: 1; padding: 0;
          }
          .close:hover { color: #0e0e10; }
          .hidden { display: none; }
        </style>
        <div class="pill" part="pill">
          <span class="dot">${CLOCK_SVG}</span>
          <span class="time" id="t">--:--:--</span>
          <span class="sep"></span>
          <span class="label" id="l"></span>
          <button class="close" id="c" title="Hide for this page" aria-label="Hide">&times;</button>
        </div>`;
      (document.documentElement || document.body).appendChild(host);
      timeEl = shadow.getElementById('t');
      labelEl = shadow.getElementById('l');
      shadow.getElementById('c').addEventListener('click', () => {
        dismissed = true;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        hide();
      });
    }

    function show(label) {
      build();
      if (labelEl) labelEl.textContent = label || 'Focus';
      host.style.display = 'block';
    }

    function hide() {
      if (host) host.style.display = 'none';
      stopTick();
    }

    function fmt(ms) {
      if (ms <= 0) return '00:00:00';
      const s = Math.floor(ms / 1000);
      const h = Math.floor(s / 3600);
      const m = Math.floor((s % 3600) / 60);
      const sec = s % 60;
      return [h, m, sec].map(n => String(n).padStart(2, '0')).join(':');
    }

    function tick() {
      const remaining = endTime - Date.now();
      if (remaining <= 0) {
        if (timeEl) timeEl.textContent = '00:00:00';
        stopTick();
        refresh(); // session likely ended — reconfirm with background
        return;
      }
      if (timeEl) timeEl.textContent = fmt(remaining);
    }

    function startTick() {
      if (tickTimer) return;
      tick();
      tickTimer = setInterval(tick, 1000);
    }

    function stopTick() {
      if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    }

    function refresh() {
      if (dismissed) { hide(); return; }
      try {
        chrome.runtime.sendMessage({ type: 'getTimerState' }, (resp) => {
          if (chrome.runtime.lastError || !resp) { hide(); return; }
          if (resp.active && resp.endTime > Date.now()) {
            endTime = resp.endTime;
            show(resp.label);
            startTick();
          } else {
            hide();
          }
        });
      } catch {
        hide();
      }
    }

    // Background pushes this when a session starts/ends or a window boundary passes.
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'timerStateChanged') refresh();
    });

    // Re-sync periodically in case a push was missed (SW can be terminated).
    pollTimer = setInterval(refresh, 20000);

    refresh();
  }
});
