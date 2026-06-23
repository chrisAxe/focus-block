import { useState, useEffect } from 'preact/hooks';
import { Icon } from '../../components/Icon.jsx';
import { saveSettings } from '../../lib/storage.js';
import { TEMPLATES, applyTemplateToStorage, loadPresets } from '../../lib/templates.js';

const TEMPLATE_CARDS = [
  { key: 'work', icon: 'calendar', title: 'Work Focus', desc: 'Block social media during work hours, Mon–Fri 9–5.' },
  { key: 'bedtime', icon: 'moon', title: 'Bedtime', desc: 'Wind down by blocking social + streaming, 10pm–7am.' },
  { key: 'deepwork', icon: 'braces', title: 'Deep Work', desc: 'Block everything except your allowed sites.' },
  { key: 'custom', icon: 'plus', title: 'Start from scratch', desc: 'Set up your own schedule in settings.' },
];

export function App() {
  const [step, setStep] = useState(1);
  const [selected, setSelected] = useState(null);
  const [siteCount, setSiteCount] = useState(0);
  const [phraseWasSaved, setPhraseWasSaved] = useState(false);

  useEffect(() => { loadPresets(); }, []);

  async function applyTemplate() {
    if (!selected) return;
    if (selected === 'custom') {
      await saveSettings({ onboardingComplete: true });
      chrome.runtime.openOptionsPage();
      return;
    }
    const { siteCount: count } = await applyTemplateToStorage(selected);
    setSiteCount(count);
    chrome.runtime.sendMessage({ type: 'refreshRules' });
    await saveSettings({ onboardingComplete: true });
    setStep(2);
  }

  async function savePhrase() {
    const input = document.getElementById('ob-phrase-input');
    const phrase = input.value.trim();
    if (phrase) {
      await saveSettings({ passphrase: phrase, frictionLevel: 'passphrase' });
      setPhraseWasSaved(true);
    }
    setStep(3);
  }

  if (step === 1) {
    return (
      <div class="max-w-xl mx-auto px-6 py-16">
        <div class="flex items-center gap-2 mb-1">
          <Icon name="shield-check" size={24} />
          <span class="text-xl font-semibold text-ink">Focus Block</span>
        </div>
        <p class="text-ink-3 text-sm mb-8">Choose a template to get started, or build your own.</p>
        <div class="grid grid-cols-2 gap-3 mb-6">
          {TEMPLATE_CARDS.map(t => (
            <button
              key={t.key}
              onClick={() => setSelected(t.key)}
              class={selected === t.key
                ? 'border-2 border-accent bg-accent-faint p-[19px] cursor-pointer text-left flex flex-col transition-colors duration-150'
                : 'bg-card border border-rule p-5 cursor-pointer text-left flex flex-col transition-colors duration-150 hover:border-ink-3'
              }
            >
              <div class={`w-9 h-9 border ${selected === t.key ? 'border-accent-soft' : 'border-rule'} flex items-center justify-center shrink-0 text-ink-2`}>
                <Icon name={t.icon} size={20} />
              </div>
              <div class="text-[14px] font-medium text-ink mt-3">{t.title}</div>
              <div class="text-[12px] text-ink-3 leading-snug mt-1">{t.desc}</div>
            </button>
          ))}
        </div>
        <div class="flex justify-between items-center">
          <button class="mono-cap hover:text-ink cursor-pointer bg-transparent border-none p-0"
            onClick={async () => { await saveSettings({ onboardingComplete: true }); chrome.runtime.openOptionsPage(); }}>
            Start from scratch
          </button>
          <button class="btn btn-ink" disabled={!selected} onClick={applyTemplate}>
            Continue <Icon name="arrow-right" size={14} />
          </button>
        </div>
      </div>
    );
  }

  if (step === 2) {
    return (
      <div class="max-w-xl mx-auto px-6 py-16">
        <div class="flex items-center gap-2 mb-1">
          <Icon name="shield-check" size={24} />
          <span class="text-xl font-semibold text-ink">Set a commitment phrase</span>
        </div>
        <p class="text-ink-3 text-sm mb-6">
          Write a short phrase that reminds you why you're blocking these sites. You'll type it to override a block.
        </p>
        <input id="ob-phrase-input" class="field mb-4" type="text" placeholder="e.g. I choose focus over impulse" />
        <div class="flex justify-between items-center">
          <button class="mono-cap hover:text-ink cursor-pointer bg-transparent border-none p-0"
            onClick={() => { setPhraseWasSaved(false); setStep(3); }}>
            Skip for now
          </button>
          <button class="btn btn-ink" onClick={savePhrase}>
            Save <Icon name="arrow-right" size={14} />
          </button>
        </div>
      </div>
    );
  }

  const templateLabel = TEMPLATES[selected] ? TEMPLATES[selected].label : 'Custom';
  return (
    <div class="max-w-xl mx-auto px-6 py-16 text-center">
      <div class="flex justify-center mb-4 text-accent">
        <Icon name="check" size={24} />
      </div>
      <div class="text-xl font-semibold text-ink mb-2">You're all set</div>
      <p class="text-ink-3 text-sm mb-6">
        Your <strong>{templateLabel}</strong> schedule is armed{phraseWasSaved ? ' and a commitment phrase is in place' : ''}.
        Focus Block runs quietly in your toolbar.
      </p>
      <div class="flex justify-center gap-8 mb-8">
        <div><div class="font-mono text-lg font-semibold text-accent">1</div><div class="mono-cap">Schedule</div></div>
        <div><div class="font-mono text-lg font-semibold text-accent">{siteCount}</div><div class="mono-cap">Sites</div></div>
        <div><div class="font-mono text-lg font-semibold text-accent">{phraseWasSaved ? 'On' : 'Off'}</div><div class="mono-cap">Phrase</div></div>
      </div>
      <button class="btn btn-ink" onClick={() => chrome.runtime.openOptionsPage()}>
        Open settings <Icon name="arrow-right" size={14} />
      </button>
    </div>
  );
}
