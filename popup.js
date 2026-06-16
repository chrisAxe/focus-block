// ─── Header setup ───

document.getElementById('header-left').innerHTML =
  icon('shield-check', 18) + '<span>Focus Block</span>';

document.getElementById('open-settings').innerHTML = icon('settings', 16);
document.getElementById('open-settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

// ─── State ───

let _focusSessionCache = null;
let _blockedDomainCount = 0;

// ─── Status ───

async function updateStatus() {
  const [schedules, lists, allowlist, focusSession] = await Promise.all([
    getSchedules(), getLists(), getAllowlist(), getFocusSession()
  ]);

  _focusSessionCache = focusSession;

  const result = getActiveBlockedDomains(schedules, lists, allowlist, focusSession);
  const container = document.getElementById('current-status');

  if (result.blackout) {
    container.innerHTML = `
      <div class="status-card status-card--active">
        <span class="status-dot status-dot--blue"></span>
        <span class="status-text">Session active &middot; <strong>${esc(result.scheduleName)}</strong></span>
      </div>`;
  } else if (result.domains && result.domains.length > 0) {
    _blockedDomainCount = result.domains.length;
    const activeSchedules = schedules.filter(s => isScheduleActive(s));
    const names = activeSchedules.map(s => s.name).join(', ');
    container.innerHTML = `
      <div class="status-card status-card--active">
        <span class="status-dot status-dot--blue"></span>
        <span class="status-text">Session active${names ? ' &middot; <strong>' + esc(names) + '</strong>' : ''}</span>
      </div>`;
  } else {
    _blockedDomainCount = 0;
    const armedCount = schedules.filter(s => s.enabled).length;
    container.innerHTML = `
      <div class="status-card">
        <span class="status-dot status-dot--gray"></span>
        <span class="status-text">No active block &middot; ${armedCount} schedule${armedCount !== 1 ? 's' : ''} armed</span>
      </div>`;
  }

  // Focus session display toggle
  const focusActiveSection = document.getElementById('focus-active-section');
  const focusStartSection = document.getElementById('focus-start-section');

  if (focusSession && focusSession.endTime > Date.now()) {
    focusActiveSection.style.display = 'block';
    focusStartSection.style.display = 'none';
    updateFocusTimer(focusSession.endTime, focusSession);
  } else {
    focusActiveSection.style.display = 'none';
    focusStartSection.style.display = 'block';
  }
}

function updateFocusTimer(endTime, session) {
  const remaining = endTime - Date.now();
  if (remaining <= 0) {
    document.getElementById('focus-timer').textContent = '00:00';
    setTimeout(updateStatus, 1000);
    return;
  }

  const minutes = Math.floor(remaining / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  document.getElementById('focus-timer').textContent =
    `${minutes}:${seconds.toString().padStart(2, '0')}`;

  // Progress bar
  if (session) {
    const totalDuration = session.endTime - (session.startTime || (session.endTime - remaining));
    const elapsed = totalDuration - remaining;
    const pct = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
    document.getElementById('focus-bar-fill').style.width = pct + '%';

    // Total time label
    const totalMin = Math.floor(totalDuration / 60000);
    const totalH = Math.floor(totalMin / 60);
    const totalM = totalMin % 60;
    document.getElementById('focus-total-time').textContent =
      totalH > 0 ? `${totalH}:${totalM.toString().padStart(2, '0')}` : `0:${totalM.toString().padStart(2, '0')}`;

    // Blocking count
    const count = session.domains ? session.domains.length : 0;
    const blockingLabel = session.blackout ? 'BLACKOUT MODE' : `BLOCKING ${count} SITE${count !== 1 ? 'S' : ''}`;
    document.getElementById('focus-blocking-count').textContent = blockingLabel;
  }

  setTimeout(() => updateFocusTimer(endTime, session || _focusSessionCache), 1000);
}

// ─── Focus Now ───

document.querySelectorAll('.focus-duration-box').forEach(btn => {
  btn.addEventListener('click', async () => {
    const minutes = Number(btn.dataset.minutes);
    const blackout = document.getElementById('focus-blackout').checked;

    // Collect all currently blocked domains from schedules
    const [schedules, lists] = await Promise.all([getSchedules(), getLists()]);
    const domains = new Set();
    for (const schedule of schedules) {
      if (!schedule.enabled) continue;
      const effective = getEffectiveBlocklist(schedule, lists);
      for (const d of effective) domains.add(d);
    }

    chrome.runtime.sendMessage({
      type: 'startFocus',
      duration: minutes,
      blackout,
      domains: [...domains]
    }, () => {
      updateStatus();
    });
  });
});

document.getElementById('end-focus').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'endFocus' }, () => {
    updateStatus();
  });
});

// ─── Quick Block (current tab) ───

async function updateCurrentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const container = document.getElementById('current-site-info');

  if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
    container.innerHTML = '<span class="popup-no-site">No blockable site on this tab</span>';
    return;
  }

  let hostname;
  try {
    hostname = new URL(tab.url).hostname.replace(/^www\./, '');
  } catch {
    container.innerHTML = '<span class="popup-no-site">No blockable site on this tab</span>';
    return;
  }

  const firstLetter = hostname.charAt(0).toLowerCase();

  const [schedules, lists, allowlist] = await Promise.all([
    getSchedules(), getLists(), getAllowlist()
  ]);

  const isAllowed = allowlist.some(d => domainMatches(hostname, d));
  const isBlocked = !isAllowed && schedules.some(s => {
    if (!isScheduleActive(s)) return false;
    const effective = getEffectiveBlocklist(s, lists);
    return effective.some(d => domainMatches(hostname, d));
  });

  if (isAllowed) {
    container.innerHTML = `
      <div class="quick-block-row">
        <div class="quick-block-favicon">${esc(firstLetter)}</div>
        <div class="quick-block-info">
          <div class="quick-block-domain">${esc(hostname)}</div>
          <div class="quick-block-meta">CURRENT TAB</div>
        </div>
        <span class="quick-block-status">On your allowlist</span>
      </div>`;
  } else if (isBlocked) {
    container.innerHTML = `
      <div class="quick-block-row">
        <div class="quick-block-favicon">${esc(firstLetter)}</div>
        <div class="quick-block-info">
          <div class="quick-block-domain">${esc(hostname)}</div>
          <div class="quick-block-meta">CURRENT TAB</div>
        </div>
        <span class="quick-block-status">Currently blocked</span>
      </div>`;
  } else {
    container.innerHTML = `
      <div class="quick-block-row">
        <div class="quick-block-favicon">${esc(firstLetter)}</div>
        <div class="quick-block-info">
          <div class="quick-block-domain">${esc(hostname)}</div>
          <div class="quick-block-meta">CURRENT TAB</div>
        </div>
        <div class="quick-block-action">
          <button class="fb-btn fb-btn--ink" id="quick-block-btn">BLOCK SITE</button>
        </div>
      </div>`;

    document.getElementById('quick-block-btn').addEventListener('click', async () => {
      // I6 fix: use a dedicated always-on "Quick blocks" schedule
      const allSchedules = await getSchedules();
      let targetSchedule = allSchedules.find(s => s.name === 'Quick blocks');
      if (!targetSchedule) {
        targetSchedule = {
          name: 'Quick blocks',
          days: [0, 1, 2, 3, 4, 5, 6],
          startTime: '00:00',
          endTime: '23:59',
          blackout: false,
          adHocSites: [],
          listIds: [],
          enabled: true
        };
      }

      if (!targetSchedule.adHocSites) targetSchedule.adHocSites = [];
      if (!targetSchedule.adHocSites.includes(hostname)) {
        targetSchedule.adHocSites.push(hostname);
        await saveSchedule(targetSchedule);
        chrome.runtime.sendMessage({ type: 'refreshRules' });
        updateCurrentSite();
        updateStatus();
      }
    });
  }
}

function esc(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// Init
updateStatus();
updateCurrentSite();
