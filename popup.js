document.getElementById('header-left').innerHTML =
  icon('shield-check', 18) + '<span>Focus Block</span>';

document.getElementById('open-settings').innerHTML = icon('settings', 16);
document.getElementById('open-settings').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

let _focusSessionCache = null;

async function updateStatus() {
  const [schedules, lists, allowlist, focusSession] = await Promise.all([
    getSchedules(), getLists(), getAllowlist(), getFocusSession()
  ]);

  _focusSessionCache = focusSession;
  const result = getActiveBlockedDomains(schedules, lists, allowlist, focusSession);
  const container = document.getElementById('current-status');

  if (result.blackout) {
    container.innerHTML = `
      <div class="border border-rule border-l-2 border-l-accent p-3 flex items-center gap-2.5 bg-card">
        <span class="w-2 h-2 rounded-pill bg-accent shrink-0"></span>
        <span class="font-mono text-[13px] text-ink-2">Session active &middot; <strong class="font-semibold text-ink">${esc(result.scheduleName)}</strong></span>
      </div>`;
  } else if (result.domains && result.domains.length > 0) {
    const activeSchedules = schedules.filter(s => isScheduleActive(s));
    const names = activeSchedules.map(s => s.name).join(', ');
    container.innerHTML = `
      <div class="border border-rule border-l-2 border-l-accent p-3 flex items-center gap-2.5 bg-card">
        <span class="w-2 h-2 rounded-pill bg-accent shrink-0"></span>
        <span class="font-mono text-[13px] text-ink-2">Session active${names ? ' &middot; <strong class="font-semibold text-ink">' + esc(names) + '</strong>' : ''}</span>
      </div>`;
  } else {
    const armedCount = schedules.filter(s => s.enabled).length;
    container.innerHTML = `
      <div class="border border-rule p-3 flex items-center gap-2.5 bg-card">
        <span class="w-2 h-2 rounded-pill bg-ink-4 shrink-0"></span>
        <span class="font-mono text-[13px] text-ink-2">No active block &middot; ${armedCount} schedule${armedCount !== 1 ? 's' : ''} armed</span>
      </div>`;
  }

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

  if (session) {
    const totalDuration = session.endTime - (session.startTime || (session.endTime - remaining));
    const elapsed = totalDuration - remaining;
    const pct = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
    document.getElementById('focus-bar-fill').style.width = pct + '%';

    const totalMin = Math.floor(totalDuration / 60000);
    const totalH = Math.floor(totalMin / 60);
    const totalM = totalMin % 60;
    document.getElementById('focus-total-time').textContent =
      totalH > 0 ? `${totalH}:${totalM.toString().padStart(2, '0')}` : `0:${totalM.toString().padStart(2, '0')}`;

    const count = session.domains ? session.domains.length : 0;
    const blockingLabel = session.blackout ? 'BLACKOUT MODE' : `BLOCKING ${count} SITE${count !== 1 ? 'S' : ''}`;
    document.getElementById('focus-blocking-count').textContent = blockingLabel;
  }

  setTimeout(() => updateFocusTimer(endTime, session || _focusSessionCache), 1000);
}

document.querySelectorAll('[data-minutes]').forEach(btn => {
  btn.addEventListener('click', async () => {
    const minutes = Number(btn.dataset.minutes);
    const blackout = document.getElementById('focus-blackout').checked;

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

async function updateCurrentSite() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const container = document.getElementById('current-site-info');

  if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
    container.innerHTML = '<span class="text-[13px] text-ink-3">No blockable site on this tab</span>';
    return;
  }

  let hostname;
  try {
    hostname = new URL(tab.url).hostname.replace(/^www\./, '');
  } catch {
    container.innerHTML = '<span class="text-[13px] text-ink-3">No blockable site on this tab</span>';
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

  const faviconHtml = `<div class="w-7 h-7 border border-rule flex items-center justify-center font-mono text-xs text-ink-3 bg-elev shrink-0">${esc(firstLetter)}</div>`;
  const infoHtml = `
    <div class="flex-1 min-w-0">
      <div class="text-sm font-semibold text-ink truncate">${esc(hostname)}</div>
      <div class="mono-cap mt-px">CURRENT TAB</div>
    </div>`;

  if (isAllowed) {
    container.innerHTML = `
      <div class="flex items-center gap-2.5">
        ${faviconHtml}${infoHtml}
        <span class="text-[13px] text-ink-3">On your allowlist</span>
      </div>`;
  } else if (isBlocked) {
    container.innerHTML = `
      <div class="flex items-center gap-2.5">
        ${faviconHtml}${infoHtml}
        <span class="text-[13px] text-ink-3">Currently blocked</span>
      </div>`;
  } else {
    container.innerHTML = `
      <div class="flex items-center gap-2.5">
        ${faviconHtml}${infoHtml}
        <button class="btn btn-ink shrink-0" id="quick-block-btn">BLOCK SITE</button>
      </div>`;

    document.getElementById('quick-block-btn').addEventListener('click', async () => {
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

updateStatus();
updateCurrentSite();
