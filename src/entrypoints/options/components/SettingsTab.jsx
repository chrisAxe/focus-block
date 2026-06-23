import { useState, useEffect } from 'preact/hooks';
import { getSettings, saveSettings, exportData, importData, applySyncedConfig } from '../../../lib/storage.js';

export function SettingsTab() {
  const [settings, setSettings] = useState(null);
  const [verifyPhrase, setVerifyPhrase] = useState('');
  const [newPhrase, setNewPhrase] = useState('');
  const [incognitoAllowed, setIncognitoAllowed] = useState(null);

  useEffect(() => {
    loadSettings();
    checkIncognito();
  }, []);

  async function loadSettings() {
    const s = await getSettings();
    setSettings(s);
  }

  async function checkIncognito() {
    try {
      const allowed = await new Promise(resolve => {
        if (chrome.extension && chrome.extension.isAllowedIncognitoAccess) {
          chrome.extension.isAllowedIncognitoAccess(resolve);
        } else {
          resolve(null);
        }
      });
      setIncognitoAllowed(allowed);
    } catch {
      setIncognitoAllowed(null);
    }
  }

  async function savePhrase() {
    if (!newPhrase.trim()) return;
    if (settings.passphrase) {
      if (verifyPhrase !== settings.passphrase) {
        alert("Current phrase doesn't match. Type your existing phrase to change it.");
        return;
      }
    }
    await saveSettings({ passphrase: newPhrase.trim() });
    setVerifyPhrase('');
    setNewPhrase('');
    loadSettings();
  }

  async function handleFrictionChange(e) {
    await saveSettings({ frictionLevel: e.target.value });
    loadSettings();
  }

  async function handleCooldownChange(e) {
    await saveSettings({ cooldownSeconds: parseInt(e.target.value) || 30 });
  }

  async function handleSyncToggle(e) {
    const enabled = e.target.checked;
    if (!enabled) {
      await saveSettings({ syncEnabled: false });
      loadSettings();
      return;
    }
    let remote = null;
    try {
      remote = (await chrome.storage.sync.get('focusBlockSync')).focusBlockSync;
    } catch { /* sync unavailable */ }

    if (remote && (remote.schedules || []).length > 0) {
      const useRemote = confirm(
        'Found synced settings from another Chrome profile.\n\n' +
        'OK — use the synced settings here (replaces this profile\'s schedules, lists, and allowed sites)\n' +
        'Cancel — keep this profile\'s settings and overwrite the synced copy'
      );
      if (useRemote) {
        await applySyncedConfig(remote, true);
      }
    }
    await saveSettings({ syncEnabled: true });
    chrome.runtime.sendMessage({ type: 'refreshRules' });
    loadSettings();
  }

  async function handleFloatingTimer(e) {
    const enable = e.target.checked;
    if (enable) {
      let granted = false;
      try {
        granted = await chrome.permissions.request({ origins: ['<all_urls>'] });
      } catch { granted = false; }
      if (!granted) {
        e.target.checked = false;
        return;
      }
    } else {
      try { await chrome.permissions.remove({ origins: ['<all_urls>'] }); } catch { /* ignore */ }
    }
    await new Promise(resolve => {
      chrome.runtime.sendMessage({ type: 'setFloatingTimer', enabled: enable }, () => {
        void chrome.runtime.lastError;
        resolve();
      });
    });
    loadSettings();
  }

  async function handleExport() {
    const json = await exportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `focus-block-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importData(text);
      chrome.runtime.sendMessage({ type: 'refreshRules' });
      alert('Settings imported successfully.');
      loadSettings();
    } catch (err) {
      alert('Import failed: ' + err.message);
    }
    e.target.value = '';
  }

  function openExtSettings() {
    try {
      chrome.tabs.create({ url: 'chrome://extensions/?id=' + chrome.runtime.id });
    } catch { /* not available outside the extension */ }
  }

  if (!settings) return null;

  return (
    <section>
      <div class="flex justify-between items-start mb-5">
        <div class="flex flex-col gap-1">
          <h2 class="text-[22px] font-medium text-ink">Settings</h2>
          <span class="mono-cap mt-0.5">PREFERENCES · LOCAL STORAGE</span>
        </div>
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Commitment phrase</h3>
        <p class="text-sm text-ink-3 mb-4 leading-relaxed">Your reason for focusing. You'll type it to override a block — a moment to remember why you set it.</p>
        {settings.passphrase && (
          <p class="text-sm text-ink-3 mb-2">Current phrase: <strong>{settings.passphrase}</strong></p>
        )}
        {settings.passphrase && (
          <div>
            <label class="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ink-3 mb-1.5">TYPE YOUR CURRENT PHRASE FIRST</label>
            <input
              type="text"
              value={verifyPhrase}
              onInput={e => setVerifyPhrase(e.target.value)}
              class="field"
              autocomplete="off"
              style="margin-bottom:8px"
            />
          </div>
        )}
        <label class="block font-mono text-[10.5px] font-medium uppercase tracking-[0.07em] text-ink-3 mb-1.5">
          {settings.passphrase ? 'NEW PHRASE' : 'SET YOUR PHRASE'}
        </label>
        <div class="flex gap-2 mb-3">
          <input
            type="text"
            value={newPhrase}
            onInput={e => setNewPhrase(e.target.value)}
            class="field flex-1"
            placeholder="e.g. I'm building something important"
            autocomplete="off"
          />
          <button class="btn btn-ink" onClick={savePhrase}>SAVE</button>
        </div>
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Friction level</h3>
        <p class="text-sm text-ink-3 mb-4 leading-relaxed">How much resistance before you can override a block.</p>
        <select class="field w-auto" value={settings.frictionLevel || 'passphrase'} onChange={handleFrictionChange}>
          <option value="none">None — instant override</option>
          <option value="wait">Short wait — 5 second pause</option>
          <option value="passphrase">Passphrase — type your commitment phrase</option>
        </select>
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Cooldown</h3>
        <p class="text-sm text-ink-3 mb-4 leading-relaxed">Seconds to wait before confirming "end block early." Gives you time to reconsider.</p>
        <input
          type="number"
          class="field w-[100px]"
          min="0"
          max="120"
          value={settings.cooldownSeconds || 30}
          onChange={handleCooldownChange}
        />
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Chrome sync</h3>
        <p class="text-sm text-ink-3 mb-4 leading-relaxed">Sync schedules, lists, and settings across your Chrome profiles. Usage data stays local.</p>
        <div class="mb-3">
          <label class="text-sm flex items-center gap-2 cursor-pointer text-ink-2">
            <input type="checkbox" checked={settings.syncEnabled || false} onChange={handleSyncToggle} />
            Enable Chrome sync
          </label>
        </div>
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Floating on-page timer</h3>
        <p class="text-sm text-ink-3 mb-4 leading-relaxed">Show a small countdown on the pages you visit while a block or Focus session is running. This is the only feature that asks for permission to display on websites — Focus Block still never sends your data anywhere.</p>
        <div class="mb-3">
          <label class="text-sm flex items-center gap-2 cursor-pointer text-ink-2">
            <input type="checkbox" checked={settings.floatingTimer || false} onChange={handleFloatingTimer} />
            Show floating timer on web pages
          </label>
        </div>
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Incognito windows</h3>
        <p class="text-sm text-ink-3 mb-3 leading-relaxed">Chrome doesn't let extensions run in incognito unless you allow it. Until you do, opening an incognito window is an easy way to slip past your blocks.</p>
        {incognitoAllowed === true && (
          <div class="callout" style="border-left-color: var(--color-ok); background: var(--color-ok-soft)">
            <strong>Active in incognito.</strong> Your blocks apply in incognito windows too.
          </div>
        )}
        {incognitoAllowed === false && (
          <div>
            <div class="callout" style="border-left-color: var(--color-warn); background: var(--color-warn-soft)">
              <strong>Not active in incognito.</strong> Incognito windows are currently unblocked.
            </div>
            <div class="mt-3">
              <p class="text-sm text-ink-3 mb-2 leading-relaxed">To close that gap, open Focus Block's details page and turn on <strong>"Allow in Incognito."</strong></p>
              <button class="btn btn-outline" onClick={openExtSettings}>OPEN EXTENSION SETTINGS</button>
            </div>
          </div>
        )}
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">Data</h3>
        <div class="flex gap-2 flex-wrap">
          <button class="btn btn-outline" onClick={handleExport}>EXPORT SETTINGS</button>
          <button class="btn btn-outline" onClick={() => document.getElementById('options-import-file').click()}>IMPORT SETTINGS</button>
          <input type="file" id="options-import-file" accept=".json" style="display:none" onChange={handleImport} />
        </div>
      </div>

      <div class="mb-6">
        <h3 class="text-[15px] font-semibold mb-2">About</h3>
        <p class="text-sm text-ink-3 leading-relaxed">Focus Block v1.0 — Free, fully local, zero data collection. Your browsing data never leaves your device.</p>
      </div>
    </section>
  );
}
