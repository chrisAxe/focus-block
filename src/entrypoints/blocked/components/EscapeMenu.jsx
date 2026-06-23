import { useState, useEffect } from 'preact/hooks';
import { Icon } from '../../../components/Icon.jsx';
import { getData } from '../../../lib/storage.js';

export function EscapeMenu({ domain, scheduleName, onAction, onBack }) {
  const [overrideCount, setOverrideCount] = useState(0);

  useEffect(() => { loadOverrideCount().then(setOverrideCount); }, []);

  return (
    <div class="max-w-md mx-auto px-6 py-16">
      <div class="flex justify-center mb-4 text-ink"><Icon name="shield-check" size={24} /></div>
      <div class="text-center text-xl font-semibold text-ink mb-1">{domain}</div>
      <div class="text-center mono-cap mb-6">{scheduleName}</div>
      {overrideCount > 0 && (
        <div class="callout mb-4">
          You've overridden <strong>{overrideCount} time{overrideCount !== 1 ? 's' : ''}</strong> this week. Each override makes the next one easier to justify.
        </div>
      )}
      <div class="flex flex-col gap-2 mb-6">
        <button class="btn btn-outline w-full justify-between" onClick={() => onAction('snooze')}>
          Snooze for 5 minutes <Icon name="clock" size={14} />
        </button>
        <button class="btn btn-outline w-full justify-between" onClick={() => onAction('allow')}>
          Allow permanently <Icon name="check" size={14} />
        </button>
        <button class="btn btn-warn w-full justify-between" onClick={() => onAction('endEarly')}>
          End block early <Icon name="arrow-right" size={14} />
        </button>
      </div>
      <div class="text-center">
        <button class="btn btn-ink" onClick={onBack}>
          <Icon name="arrow-left" size={16} /> Keep me blocked
        </button>
      </div>
    </div>
  );
}

async function loadOverrideCount() {
  try {
    const data = await getData();
    const usage = data.usage || { escapeCounts: {}, snoozeCounts: {} };
    const now = new Date();
    const dayOfWeek = now.getDay();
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
      if (d >= monday && d <= now) count += allEscapes[key];
    }
    return count;
  } catch { return 0; }
}
