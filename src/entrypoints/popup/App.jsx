import { useState, useEffect } from 'preact/hooks';
import { Icon } from '../../components/Icon.jsx';
import { useStorage } from '../../hooks/useStorage.js';
import { useCountdown, formatMS } from '../../hooks/useCountdown.js';
import { sendMessage } from '../../hooks/useMessage.js';
import { getActiveBlockedDomains, isScheduleActive } from '../../lib/schedule-engine.js';
import { domainMatches, getEffectiveBlocklist } from '../../lib/matching.js';
import { saveSchedule } from '../../lib/storage.js';

export function App() {
  const data = useStorage(d => d);
  if (!data) return null;

  const { schedules, lists, allowlist, focusSession, settings } = data;
  const result = getActiveBlockedDomains(schedules, lists, allowlist, focusSession);
  const focusActive = focusSession && focusSession.endTime > Date.now();

  return (
    <div class="w-[360px] bg-bg font-sans">
      <Header />
      <div class="px-4 pb-4 flex flex-col gap-3">
        <StatusBar result={result} schedules={schedules} />
        {focusActive
          ? <FocusTimer session={focusSession} />
          : <FocusStart schedules={schedules} lists={lists} />
        }
        <CurrentSite schedules={schedules} lists={lists} allowlist={allowlist} />
      </div>
    </div>
  );
}

function Header() {
  return (
    <div class="flex items-center justify-between px-4 py-3 border-b border-rule">
      <div class="flex items-center gap-1.5 text-ink font-semibold text-sm">
        <Icon name="shield-check" size={18} />
        <span>Focus Block</span>
      </div>
      <button class="icon-btn" onClick={() => chrome.runtime.openOptionsPage()}>
        <Icon name="settings" size={16} />
      </button>
    </div>
  );
}

function StatusBar({ result, schedules }) {
  if (result.blackout) {
    return (
      <div class="border border-rule border-l-2 border-l-accent p-3 flex items-center gap-2.5 bg-card">
        <span class="w-2 h-2 rounded-pill bg-accent shrink-0" />
        <span class="font-mono text-[13px] text-ink-2">
          Session active &middot; <strong class="font-semibold text-ink">{result.scheduleName}</strong>
        </span>
      </div>
    );
  }
  if (result.domains && result.domains.length > 0) {
    const activeNames = schedules.filter(s => isScheduleActive(s)).map(s => s.name).join(', ');
    return (
      <div class="border border-rule border-l-2 border-l-accent p-3 flex items-center gap-2.5 bg-card">
        <span class="w-2 h-2 rounded-pill bg-accent shrink-0" />
        <span class="font-mono text-[13px] text-ink-2">
          Session active{activeNames ? <> &middot; <strong class="font-semibold text-ink">{activeNames}</strong></> : ''}
        </span>
      </div>
    );
  }
  const armedCount = schedules.filter(s => s.enabled).length;
  return (
    <div class="border border-rule p-3 flex items-center gap-2.5 bg-card">
      <span class="w-2 h-2 rounded-pill bg-ink-4 shrink-0" />
      <span class="font-mono text-[13px] text-ink-2">
        No active block &middot; {armedCount} schedule{armedCount !== 1 ? 's' : ''} armed
      </span>
    </div>
  );
}

function FocusTimer({ session }) {
  const remaining = useCountdown(session.endTime);
  const totalDuration = session.endTime - (session.startTime || (session.endTime - remaining));
  const elapsed = totalDuration - remaining;
  const pct = Math.min(100, Math.max(0, (elapsed / totalDuration) * 100));
  const totalMin = Math.floor(totalDuration / 60000);
  const totalH = Math.floor(totalMin / 60);
  const totalM = totalMin % 60;
  const totalStr = totalH > 0 ? `${totalH}:${totalM.toString().padStart(2, '0')}` : `0:${totalM.toString().padStart(2, '0')}`;
  const count = session.domains ? session.domains.length : 0;
  const blockingLabel = session.blackout ? 'BLACKOUT MODE' : `BLOCKING ${count} SITE${count !== 1 ? 'S' : ''}`;

  return (
    <div class="bg-card border border-rule p-4">
      <div class="flex justify-between items-center mb-2">
        <span class="font-mono text-2xl font-semibold text-ink">{formatMS(remaining)}</span>
        <span class="mono-cap">{totalStr}</span>
      </div>
      <div class="h-1 bg-rule-2 mb-2">
        <div class="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
      </div>
      <div class="flex justify-between items-center">
        <span class="mono-cap">{blockingLabel}</span>
        <button class="btn btn-outline h-8 px-3 text-[10px]"
          onClick={() => sendMessage('endFocus')}>End early</button>
      </div>
    </div>
  );
}

function FocusStart({ schedules, lists }) {
  const [blackout, setBlackout] = useState(false);

  async function startFocus(minutes) {
    const domains = new Set();
    for (const schedule of schedules) {
      if (!schedule.enabled) continue;
      const effective = getEffectiveBlocklist(schedule, lists);
      for (const d of effective) domains.add(d);
    }
    await sendMessage('startFocus', { duration: minutes, blackout, domains: [...domains] });
  }

  return (
    <div class="bg-card border border-rule p-4">
      <div class="mono-cap mb-3">Focus now</div>
      <div class="flex gap-2 mb-3">
        {[25, 60, 120].map(m => (
          <button key={m} class="btn btn-ink flex-1" onClick={() => startFocus(m)}>
            {m < 60 ? `${m}m` : `${m / 60}h`}
          </button>
        ))}
      </div>
      <label class="flex items-center gap-2 cursor-pointer">
        <input type="checkbox" checked={blackout} onChange={e => setBlackout(e.target.checked)}
          class="hidden" id="focus-blackout" />
        <span class={`fb-check ${blackout ? '' : ''}`} />
        <span class="text-[13px] text-ink-2">Block everything (blackout)</span>
      </label>
    </div>
  );
}

function CurrentSite({ schedules, lists, allowlist }) {
  const [tab, setTab] = useState(null);

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => setTab(t));
  }, []);

  if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
    return <span class="text-[13px] text-ink-3">No blockable site on this tab</span>;
  }

  let hostname;
  try { hostname = new URL(tab.url).hostname.replace(/^www\./, ''); } catch { return null; }
  const firstLetter = hostname.charAt(0).toLowerCase();
  const isAllowed = allowlist.some(d => domainMatches(hostname, d));
  const isBlocked = !isAllowed && schedules.some(s => {
    if (!isScheduleActive(s)) return false;
    return getEffectiveBlocklist(s, lists).some(d => domainMatches(hostname, d));
  });

  async function quickBlock() {
    let target = schedules.find(s => s.name === 'Quick blocks');
    if (!target) {
      target = { name: 'Quick blocks', days: [0,1,2,3,4,5,6], startTime: '00:00', endTime: '23:59', blackout: false, adHocSites: [], listIds: [], enabled: true };
    }
    if (!target.adHocSites) target.adHocSites = [];
    if (!target.adHocSites.includes(hostname)) {
      target.adHocSites.push(hostname);
      await saveSchedule(target);
      sendMessage('refreshRules');
    }
  }

  const favicon = (
    <div class="w-7 h-7 border border-rule flex items-center justify-center font-mono text-xs text-ink-3 bg-elev shrink-0">
      {firstLetter}
    </div>
  );
  const info = (
    <div class="flex-1 min-w-0">
      <div class="text-sm font-semibold text-ink truncate">{hostname}</div>
      <div class="mono-cap mt-px">CURRENT TAB</div>
    </div>
  );

  return (
    <div class="flex items-center gap-2.5">
      {favicon}{info}
      {isAllowed && <span class="text-[13px] text-ink-3">On your allowlist</span>}
      {isBlocked && <span class="text-[13px] text-ink-3">Currently blocked</span>}
      {!isAllowed && !isBlocked && (
        <button class="btn btn-ink shrink-0" onClick={quickBlock}>BLOCK SITE</button>
      )}
    </div>
  );
}
