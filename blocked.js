// ─── URL Parameters ───
const params = new URLSearchParams(window.location.search);
const domain = params.get('domain') || 'this site';
const scheduleName = params.get('schedule') || 'your schedule';

let settings = {};
let pendingAction = null;
let scheduleInfo = { days: [], startTime: '', endTime: '' };

// ─── Inject Icons ───
function injectIcon(elementId, iconName, size) {
  const el = document.getElementById(elementId);
  if (el) el.innerHTML = icon(iconName, size);
}

function setupIcons() {
  injectIcon('icon-shield', 'shield-check', 24);
  injectIcon('icon-shield-2', 'shield-check', 24);
  injectIcon('icon-lock', 'lock', 14);
  injectIcon('icon-arrow-left', 'arrow-left', 16);
  injectIcon('icon-arrow-left-2', 'arrow-left', 16);
  injectIcon('icon-arrow-left-cd', 'arrow-left', 16);
  injectIcon('icon-arrow-right', 'arrow-right', 16);
  injectIcon('icon-clock', 'clock', 14);
  injectIcon('icon-clock-cd', 'clock', 24);
}

// ─── Populate Static Content ───
function populateContent() {
  document.getElementById('domain-name').textContent = domain;
  document.getElementById('schedule-name-main').textContent = scheduleName;
  document.getElementById('schedule-label').textContent = scheduleName;
}

// ─── Load Schedule Info (days + times) ───
async function loadScheduleInfo() {
  try {
    const data = await getData();
    const schedule = (data.schedules || []).find(s => s.name === scheduleName);
    if (schedule) {
      scheduleInfo = { days: schedule.days || [], startTime: schedule.startTime || '', endTime: schedule.endTime || '' };
    }
  } catch { /* ignore */ }
  updateScheduleDaysDisplay();
}

function formatDaysLabel(days) {
  const names = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  if (!days || days.length === 0 || days.length === 7) return 'EVERY DAY';
  // Check for Mon-Fri
  const sorted = [...days].sort();
  if (sorted.length === 5 && sorted.join(',') === '1,2,3,4,5') return 'MON-FRI';
  // Check for Sat-Sun
  if (sorted.length === 2 && sorted.join(',') === '0,6') return 'SAT-SUN';
  return sorted.map(d => names[d]).join(', ');
}

function formatTimeLabel(time) {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${String(m).padStart(2, '0')}${suffix}`;
}

function updateScheduleDaysDisplay() {
  const el = document.getElementById('schedule-days');
  const parts = [];
  if (scheduleInfo.days !== undefined) parts.push(formatDaysLabel(scheduleInfo.days));
  if (scheduleInfo.startTime && scheduleInfo.endTime) {
    parts.push(`${formatTimeLabel(scheduleInfo.startTime)}-${formatTimeLabel(scheduleInfo.endTime)}`);
  }
  el.textContent = parts.join(' · ');
}

// ─── State Management ───
function showState(stateId) {
  document.querySelectorAll('.bl-state').forEach(el => {
    el.style.display = 'none';
  });
  document.getElementById(stateId).style.display = 'block';
}

// ─── Schedule Active Check (local, no messaging) ───
function isScheduleActiveLocal(schedule) {
  if (!schedule.enabled) return false;
  const now = new Date();
  const dayIndex = now.getDay();
  if (schedule.days && schedule.days.length > 0 && !schedule.days.includes(dayIndex)) return false;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [startH, startM] = schedule.startTime.split(':').map(Number);
  const [endH, endM] = schedule.endTime.split(':').map(Number);
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;
  if (startMinutes <= endMinutes) return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

function domainMatchesLocal(urlHostname, blockedDomain) {
  const host = urlHostname.toLowerCase();
  const d = blockedDomain.toLowerCase().replace(/^www\./, '');
  if (host === d || host === 'www.' + d) return true;
  return host.endsWith('.' + d);
}

// ─── Find End Time ───
async function findEndTime() {
  const result = await chrome.storage.local.get('focusBlock');
  const data = result.focusBlock;
  if (!data) return null;
  const now = new Date();

  if (data.focusSession && data.focusSession.endTime > now.getTime()) {
    return new Date(data.focusSession.endTime);
  }

  for (const schedule of data.schedules || []) {
    if (!isScheduleActiveLocal(schedule)) continue;
    const adHocSites = (schedule.adHocSites || []).map(s => s.toLowerCase().replace(/^www\./, ''));
    const listSites = (schedule.listIds || []).flatMap(listId => {
      const list = (data.lists || []).find(l => l.id === listId);
      return list ? list.sites.map(s => s.toLowerCase().replace(/^www\./, '')) : [];
    });
    const allSites = [...adHocSites, ...listSites];
    if (!schedule.blackout && !allSites.some(s => domainMatchesLocal(domain, s))) continue;

    const [endH, endM] = schedule.endTime.split(':').map(Number);
    const endDate = new Date(now);
    endDate.setHours(endH, endM, 0, 0);
    const [startH, startM] = schedule.startTime.split(':').map(Number);
    if ((endH * 60 + endM) <= (startH * 60 + startM) && now.getHours() * 60 + now.getMinutes() >= startH * 60 + startM) {
      endDate.setDate(endDate.getDate() + 1);
    }
    if (endDate > now) return endDate;
  }
  return null;
}

// ─── Countdown Formatting ───
function formatCountdownHMS(ms) {
  if (ms <= 0) return '00:00:00';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map(n => String(n).padStart(2, '0')).join(':');
}

let endTime = null;

async function initCountdown() {
  endTime = await findEndTime();
  updateCountdown();
}

function updateCountdown() {
  const el = document.getElementById('countdown');
  if (!endTime) {
    el.textContent = '--:--:--';
    return;
  }
  const remaining = endTime.getTime() - Date.now();
  if (remaining <= 0) {
    el.textContent = '00:00:00';
    setTimeout(() => { window.location.href = 'https://' + domain; }, 1500);
    return;
  }
  el.textContent = formatCountdownHMS(remaining);
  setTimeout(updateCountdown, 1000);
}

// ─── Format Cooldown MM:SS ───
function formatCooldownMMSS(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

// ─── Settings ───
async function loadSettings() {
  return new Promise(resolve => {
    chrome.runtime.sendMessage({ type: 'getSettings' }, (resp) => {
      settings = (resp && resp.settings) || {};
      resolve();
    });
  });
}

// ─── Override Count ───
async function loadOverrideCount() {
  try {
    const data = await getData();
    const usage = data.usage || { escapeCounts: {}, snoozeCounts: {} };
    const now = new Date();
    // Count overrides in the current week (Mon-Sun)
    const dayOfWeek = now.getDay(); // 0=Sun
    const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monday = new Date(now);
    monday.setDate(now.getDate() - mondayOffset);
    monday.setHours(0, 0, 0, 0);

    let count = 0;
    const allEscapes = { ...usage.escapeCounts, ...usage.snoozeCounts };
    for (const key of Object.keys(allEscapes)) {
      const dateStr = key.split('|')[1];
      if (!dateStr) continue;
      const d = new Date(dateStr + 'T00:00:00');
      if (d >= monday && d <= now) {
        count += allEscapes[key];
      }
    }
    return count;
  } catch {
    return 0;
  }
}

async function showOverrideCallout() {
  const count = await loadOverrideCount();
  const callout = document.getElementById('override-callout');
  const text = document.getElementById('override-callout-text');
  if (count > 0) {
    text.innerHTML = `You've overridden <strong>${count} time${count !== 1 ? 's' : ''}</strong> this week. Each override makes the next one easier to justify.`;
    callout.style.display = 'block';
  } else {
    callout.style.display = 'none';
  }
}

// ─── Friction / Passphrase / Cooldown Logic ───

function requirePassphrase(action) {
  if (settings.frictionLevel === 'none' || (!settings.passphrase && settings.frictionLevel !== 'wait')) {
    executeAction(action);
    return;
  }
  if (settings.frictionLevel === 'wait') {
    startWaitCooldown(action);
    return;
  }
  // passphrase mode
  pendingAction = action;
  showState('state-passphrase');
  document.getElementById('passphrase-reference').textContent = `"${settings.passphrase}"`;
  document.getElementById('passphrase-input').value = '';
  document.getElementById('passphrase-bar').style.width = '0%';
  document.getElementById('passphrase-pct').textContent = '0% MATCHED';
  document.getElementById('passphrase-hint').textContent = 'KEEP TYPING...';
  document.getElementById('btn-continue-passphrase').disabled = true;
  document.getElementById('passphrase-input').focus();
}

function startWaitCooldown(action) {
  showState('state-cooldown');
  const cooldownSec = 5;
  let remaining = cooldownSec;
  const timerEl = document.getElementById('cooldown-timer');
  const barEl = document.getElementById('cooldown-bar');
  const confirmBtn = document.getElementById('btn-confirm-end');
  const btnSecondsEl = document.getElementById('cooldown-btn-seconds');
  const descEl = document.getElementById('cooldown-description');

  descEl.textContent = 'Take a moment to reconsider before continuing.';
  timerEl.textContent = formatCooldownMMSS(remaining);
  barEl.style.width = '0%';
  confirmBtn.disabled = true;
  btnSecondsEl.textContent = remaining;

  const interval = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(interval);
      timerEl.textContent = '00:00';
      barEl.style.width = '100%';
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = 'CONFIRM';
      confirmBtn.onclick = () => { executeAction(action); };
    } else {
      timerEl.textContent = formatCooldownMMSS(remaining);
      barEl.style.width = `${((cooldownSec - remaining) / cooldownSec) * 100}%`;
      btnSecondsEl.textContent = remaining;
    }
  }, 1000);

  document.getElementById('btn-cancel-cooldown').onclick = () => {
    clearInterval(interval);
    showState('state-escape');
    // Reset confirm button for next use
    confirmBtn.innerHTML = 'CONFIRM IN <span id="cooldown-btn-seconds">30</span>S';
  };
}

function executeAction(action) {
  if (action === 'snooze') {
    chrome.runtime.sendMessage({ type: 'snooze', domain }, (resp) => {
      if (resp && resp.success) {
        window.location.href = 'https://' + domain;
      }
    });
  } else if (action === 'allow') {
    chrome.runtime.sendMessage({ type: 'allowPermanently', domain }, (resp) => {
      if (resp && resp.success) {
        window.location.href = 'https://' + domain;
      }
    });
  } else if (action === 'endEarly') {
    startEndEarlyCooldown();
  }
}

// ─── End Early Cooldown ───
function startEndEarlyCooldown() {
  showState('state-cooldown');
  const cooldownSec = settings.cooldownSeconds || 30;
  let remaining = cooldownSec;
  const timerEl = document.getElementById('cooldown-timer');
  const barEl = document.getElementById('cooldown-bar');
  const confirmBtn = document.getElementById('btn-confirm-end');
  const btnSecondsEl = document.getElementById('cooldown-btn-seconds');
  const descEl = document.getElementById('cooldown-description');

  descEl.textContent = `This will end the "${scheduleName}" block until its next scheduled window. You'll have unrestricted access to ${domain}.`;
  timerEl.textContent = formatCooldownMMSS(remaining);
  barEl.style.width = '0%';
  confirmBtn.disabled = true;
  confirmBtn.innerHTML = `CONFIRM IN <span id="cooldown-btn-seconds">${remaining}</span>S`;

  const interval = setInterval(() => {
    remaining--;
    if (remaining <= 0) {
      clearInterval(interval);
      timerEl.textContent = '00:00';
      barEl.style.width = '100%';
      confirmBtn.disabled = false;
      confirmBtn.innerHTML = 'CONFIRM';
      confirmBtn.onclick = () => {
        chrome.runtime.sendMessage({ type: 'endBlockEarly', domain }, (resp) => {
          if (resp && resp.success) {
            window.location.href = 'https://' + domain;
          }
        });
      };
    } else {
      timerEl.textContent = formatCooldownMMSS(remaining);
      barEl.style.width = `${((cooldownSec - remaining) / cooldownSec) * 100}%`;
      const secSpan = confirmBtn.querySelector('#cooldown-btn-seconds') || confirmBtn.querySelector('span');
      if (secSpan) secSpan.textContent = remaining;
    }
  }, 1000);

  document.getElementById('btn-cancel-cooldown').onclick = () => {
    clearInterval(interval);
    showState('state-escape');
    confirmBtn.innerHTML = 'CONFIRM IN <span id="cooldown-btn-seconds">30</span>S';
  };
}

// ─── Passphrase Input ───
const passphraseInput = document.getElementById('passphrase-input');

passphraseInput.addEventListener('paste', (e) => e.preventDefault());

passphraseInput.addEventListener('input', () => {
  if (!settings.passphrase) return;
  const typed = passphraseInput.value;
  const target = settings.passphrase;
  const progress = Math.min(typed.length / target.length, 1);
  const pct = Math.round(progress * 100);

  document.getElementById('passphrase-bar').style.width = `${pct}%`;
  document.getElementById('passphrase-pct').textContent = `${pct}% MATCHED`;

  if (pct >= 100) {
    document.getElementById('passphrase-hint').textContent = typed === target ? 'MATCH!' : 'NOT QUITE...';
  } else {
    document.getElementById('passphrase-hint').textContent = 'KEEP TYPING...';
  }

  const continueBtn = document.getElementById('btn-continue-passphrase');
  if (typed === target) {
    continueBtn.disabled = false;
  } else {
    continueBtn.disabled = true;
  }
});

document.getElementById('btn-continue-passphrase').addEventListener('click', () => {
  if (pendingAction) {
    executeAction(pendingAction);
    pendingAction = null;
  }
});

document.getElementById('btn-cancel-challenge').addEventListener('click', () => {
  showState('state-escape');
  pendingAction = null;
});

// ─── Event Listeners ───

// "Need to get in?" link
document.getElementById('btn-show-escape').addEventListener('click', () => {
  showState('state-escape');
  showOverrideCallout();
});

// "Keep me blocked" button
document.getElementById('btn-keep-blocked').addEventListener('click', () => {
  showState('state-blocked');
});

// Escape action rows
document.getElementById('btn-snooze').addEventListener('click', () => requirePassphrase('snooze'));
document.getElementById('btn-allow').addEventListener('click', () => requirePassphrase('allow'));
document.getElementById('btn-end-early').addEventListener('click', () => requirePassphrase('endEarly'));

// Go back
document.getElementById('go-back').addEventListener('click', () => {
  if (window.history.length > 1) {
    window.history.back();
  } else {
    chrome.tabs.getCurrent(tab => {
      if (tab) chrome.tabs.update(tab.id, { url: 'chrome://newtab' });
    });
  }
});

// ─── Init ───
async function init() {
  setupIcons();
  populateContent();
  await loadSettings();
  await loadScheduleInfo();
  showState('state-blocked');
  initCountdown();
}

init();
