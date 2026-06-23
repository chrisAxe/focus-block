import { useState, useEffect } from 'preact/hooks';
import { Icon } from '../../../components/Icon.jsx';
import { useCountdown, formatHMS } from '../../../hooks/useCountdown.js';
import { getData } from '../../../lib/storage.js';

export function BlockedState({ domain, scheduleName, onEscape }) {
  const [endTime, setEndTime] = useState(null);
  const [scheduleInfo, setScheduleInfo] = useState(null);
  const remaining = useCountdown(endTime);

  useEffect(() => {
    findEndTime(domain, scheduleName).then(setEndTime);
    loadScheduleInfo(scheduleName).then(setScheduleInfo);
  }, [domain, scheduleName]);

  useEffect(() => {
    if (endTime && remaining <= 0) {
      setTimeout(() => { window.location.href = 'https://' + domain; }, 1500);
    }
  }, [remaining, endTime, domain]);

  const daysLabel = scheduleInfo ? formatDaysLabel(scheduleInfo.days) : '';
  const timeLabel = scheduleInfo ? `${formatTimeLabel(scheduleInfo.startTime)}-${formatTimeLabel(scheduleInfo.endTime)}` : '';

  return (
    <div class="max-w-md mx-auto px-6 py-16 text-center">
      <div class="flex justify-center mb-4 text-ink"><Icon name="shield-check" size={24} /></div>
      <div class="text-xl font-semibold text-ink mb-1">{domain}</div>
      <div class="mono-cap mb-1">{scheduleName}</div>
      {scheduleInfo && <div class="mono-cap mb-6">{daysLabel} &middot; {timeLabel}</div>}
      <div class="font-mono text-4xl font-semibold text-ink mb-8">{formatHMS(remaining)}</div>
      <button class="mono-cap hover:text-ink cursor-pointer bg-transparent border-none p-0 mb-4" onClick={onEscape}>
        Need to get in? <Icon name="chevron-right" size={12} />
      </button>
      <div>
        <button class="btn btn-ink" onClick={() => {
          if (window.history.length > 1) window.history.back();
          else chrome.tabs.getCurrent(tab => { if (tab) chrome.tabs.update(tab.id, { url: 'chrome://newtab' }); });
        }}>
          <Icon name="arrow-left" size={16} /> Keep me blocked
        </button>
      </div>
    </div>
  );
}

async function findEndTime(domain, scheduleName) {
  const result = await chrome.storage.local.get('focusBlock');
  const data = result.focusBlock;
  if (!data) return null;
  const now = new Date();
  if (data.focusSession && data.focusSession.endTime > now.getTime()) return data.focusSession.endTime;
  for (const schedule of data.schedules || []) {
    if (!schedule.enabled) continue;
    const curMin = now.getHours() * 60 + now.getMinutes();
    const [sH, sM] = schedule.startTime.split(':').map(Number);
    const [eH, eM] = schedule.endTime.split(':').map(Number);
    const startMin = sH * 60 + sM;
    const endMin = eH * 60 + eM;
    const inWindow = startMin <= endMin ? (curMin >= startMin && curMin < endMin) : (curMin >= startMin || curMin < endMin);
    if (!inWindow) continue;
    if (schedule.days && schedule.days.length > 0 && !schedule.days.includes(now.getDay())) continue;
    const endDate = new Date(now);
    endDate.setHours(eH, eM, 0, 0);
    if (endMin <= startMin && curMin >= startMin) endDate.setDate(endDate.getDate() + 1);
    if (endDate > now) return endDate.getTime();
  }
  return null;
}

async function loadScheduleInfo(scheduleName) {
  const result = await chrome.storage.local.get('focusBlock');
  const data = result.focusBlock;
  if (!data) return null;
  const schedule = (data.schedules || []).find(s => s.name === scheduleName);
  if (!schedule) return null;
  return { days: schedule.days || [], startTime: schedule.startTime || '', endTime: schedule.endTime || '' };
}

function formatDaysLabel(days) {
  const names = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  if (!days || days.length === 0 || days.length === 7) return 'EVERY DAY';
  const sorted = [...days].sort();
  if (sorted.length === 5 && sorted.join(',') === '1,2,3,4,5') return 'MON-FRI';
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
