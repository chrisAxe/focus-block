/* ── Presets ── */

const PRESETS = {
  social: null,
  news: null,
  streaming: null
};

async function loadPresets() {
  for (const key of Object.keys(PRESETS)) {
    try {
      const url = chrome.runtime.getURL(`presets/${key}.json`);
      const resp = await fetch(url);
      PRESETS[key] = await resp.json();
    } catch { /* preset not found */ }
  }
}

/* ── Templates ── */

const TEMPLATES = {
  work: {
    schedule: {
      name: 'Work focus',
      days: [1, 2, 3, 4, 5],
      startTime: '09:00',
      endTime: '17:00',
      blackout: false,
      adHocSites: [],
      listIds: [],
      enabled: true
    },
    presetKeys: ['social'],
    label: 'Work Focus'
  },
  bedtime: {
    schedule: {
      name: 'Bedtime',
      days: [0, 1, 2, 3, 4, 5, 6],
      startTime: '22:00',
      endTime: '07:00',
      blackout: false,
      adHocSites: [],
      listIds: [],
      enabled: true
    },
    presetKeys: ['social', 'streaming'],
    label: 'Bedtime'
  },
  deepwork: {
    schedule: {
      name: 'Deep work',
      days: [0, 1, 2, 3, 4, 5, 6],
      startTime: '00:00',
      endTime: '23:59',
      blackout: true,
      adHocSites: [],
      listIds: [],
      enabled: false
    },
    presetKeys: [],
    label: 'Deep Work'
  }
};

/* ── State ── */

let currentStep = 1;
let selectedTemplate = null;
let createdSiteCount = 0;
let phraseWasSaved = false;

/* ── Inject icons via icons.js ── */

function injectIcons() {
  document.getElementById('hero-icon').innerHTML = icon('shield-check', 24);
  document.getElementById('tpl-icon-work').innerHTML = icon('calendar', 24);
  document.getElementById('tpl-icon-bedtime').innerHTML = icon('moon', 24);
  document.getElementById('tpl-icon-deepwork').innerHTML = icon('braces', 24);
  document.getElementById('tpl-icon-custom').innerHTML = icon('plus', 24);
  document.getElementById('continue-arrow').innerHTML = icon('arrow-right', 14);
  document.getElementById('save-arrow').innerHTML = icon('arrow-right', 14);
  document.getElementById('options-arrow').innerHTML = icon('arrow-right', 14);
  document.getElementById('confirm-check-icon').innerHTML = icon('check', 24);
}

/* ── Step navigation ── */

function showStep(step) {
  currentStep = step;
  document.getElementById('step-1').style.display = step === 1 ? 'block' : 'none';
  document.getElementById('step-2').style.display = step === 2 ? 'block' : 'none';
  document.getElementById('step-3').style.display = step === 3 ? 'block' : 'none';
}

/* ── Template selection ── */

/* Tailwind classes for template card states */
const CARD_BASE = 'ob-template-card bg-card border border-rule p-5 cursor-pointer text-left flex flex-col transition-colors duration-150 hover:border-ink-3';
const CARD_SELECTED = 'ob-template-card border-2 border-accent bg-accent-faint p-[19px] cursor-pointer text-left flex flex-col transition-colors duration-150';
const ICON_FRAME_BASE = 'w-9 h-9 border border-rule flex items-center justify-center shrink-0';
const ICON_FRAME_SELECTED = 'w-9 h-9 border border-accent-soft flex items-center justify-center shrink-0';

function selectTemplate(key) {
  selectedTemplate = key;

  document.querySelectorAll('.ob-template-card').forEach(card => {
    const iconFrame = card.querySelector('.shrink-0');
    if (card.dataset.template === key) {
      card.className = CARD_SELECTED;
      if (iconFrame) iconFrame.className = ICON_FRAME_SELECTED;
    } else {
      card.className = CARD_BASE;
      if (iconFrame) iconFrame.className = ICON_FRAME_BASE;
    }
  });

  document.getElementById('continue-btn').disabled = false;
}

/* ── Apply template (creates schedule + lists in storage) ── */

async function applyTemplate(templateKey) {
  if (templateKey === 'custom') {
    await markOnboardingComplete();
    chrome.runtime.openOptionsPage();
    return;
  }

  const template = TEMPLATES[templateKey];
  if (!template) return;

  // Create preset lists and attach them to the schedule
  const listIds = [];
  let siteCount = 0;
  for (const presetKey of template.presetKeys) {
    const preset = PRESETS[presetKey];
    if (preset) {
      const list = await saveList({
        name: preset.name,
        sites: [...preset.sites],
        origin: 'frozen'
      });
      listIds.push(list.id);
      siteCount += preset.sites.length;
    }
  }

  createdSiteCount = siteCount;

  const schedule = { ...template.schedule, listIds };
  await saveSchedule(schedule);
  chrome.runtime.sendMessage({ type: 'refreshRules' });
  await markOnboardingComplete();

  // Move to step 2 (commitment phrase)
  showStep(2);
}

async function markOnboardingComplete() {
  await saveSettings({ onboardingComplete: true });
}

/* ── Update confirmation content ── */

function updateConfirmation() {
  const template = TEMPLATES[selectedTemplate];
  const label = template ? template.label : 'Custom';
  const hasPhrase = phraseWasSaved;

  const confirmText = document.getElementById('confirm-text');
  const phraseClause = hasPhrase
    ? ' and a commitment phrase is in place'
    : '';
  confirmText.innerHTML = `Your <strong>${label}</strong> schedule is armed${phraseClause}. Focus Block runs quietly in your toolbar.`;

  // Update stats
  document.getElementById('stat-schedules').textContent = '1';
  document.getElementById('stat-sites').textContent = String(createdSiteCount);
  document.getElementById('stat-phrase').textContent = hasPhrase ? 'On' : 'Off';
}

/* ── Event listeners ── */

// Template card selection
document.querySelectorAll('.ob-template-card').forEach(card => {
  card.addEventListener('click', () => {
    selectTemplate(card.dataset.template);
  });
});

// Continue button (step 1 -> apply template)
document.getElementById('continue-btn').addEventListener('click', () => {
  if (!selectedTemplate) return;
  applyTemplate(selectedTemplate);
});

// Start from scratch (step 1 -> options page)
document.getElementById('start-scratch-btn').addEventListener('click', async () => {
  await markOnboardingComplete();
  chrome.runtime.openOptionsPage();
});

// Save phrase (step 2 -> step 3)
document.getElementById('save-phrase-btn').addEventListener('click', async () => {
  const phrase = document.getElementById('passphrase-input').value.trim();
  if (phrase) {
    await saveSettings({ passphrase: phrase, frictionLevel: 'passphrase' });
    phraseWasSaved = true;
  }
  updateConfirmation();
  showStep(3);
});

// Skip phrase (step 2 -> step 3)
document.getElementById('skip-phrase-btn').addEventListener('click', () => {
  phraseWasSaved = false;
  updateConfirmation();
  showStep(3);
});

// Open options (step 3 -> options page)
document.getElementById('open-options-btn').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

/* ── Init ── */

injectIcons();
loadPresets();
