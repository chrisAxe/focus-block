import { useState, useEffect } from 'preact/hooks';
import { getSchedules, getLists, getSettings, saveSchedule, deleteSchedule } from '../../../lib/storage.js';
import { isScheduleActive } from '../../../lib/schedule-engine.js';
import { applyTemplateToStorage } from '../../../lib/templates.js';
import { Icon } from '../../../components/Icon.jsx';
import { DayPills } from '../../../components/DayPills.jsx';
import { ScheduleModal } from './ScheduleModal.jsx';

const EMPTY_TEMPLATE_META = [
  { key: 'work', iconName: 'calendar', title: 'Work Focus', desc: 'Block social, Mon–Fri 9–5.' },
  { key: 'bedtime', iconName: 'moon', title: 'Bedtime', desc: 'Wind down, 10pm–7am.' },
  { key: 'deepwork', iconName: 'braces', title: 'Deep Work', desc: 'Hard block, allowlist only.' }
];

export function SchedulesTab() {
  const [schedules, setSchedules] = useState([]);
  const [lists, setLists] = useState([]);
  const [editingSchedule, setEditingSchedule] = useState(undefined);
  const [templateLoading, setTemplateLoading] = useState(false);

  useEffect(() => {
    refresh();
  }, []);

  async function refresh() {
    const [s, l] = await Promise.all([getSchedules(), getLists()]);
    setSchedules(s);
    setLists(l);
  }

  async function toggleSchedule(schedule, enabled) {
    if (!enabled && isScheduleActive(schedule)) {
      const settings = await getSettings();
      const frictionLevel = settings.frictionLevel || 'passphrase';
      if (frictionLevel === 'passphrase' && settings.passphrase) {
        const typed = prompt('Type your commitment phrase to disable this schedule:');
        if (typed !== settings.passphrase) return;
      } else if (frictionLevel === 'wait') {
        if (!confirm('This schedule is currently active. Disabling it will unblock sites immediately. Continue?')) return;
      }
    }
    const updated = { ...schedule, enabled };
    await saveSchedule(updated);
    chrome.runtime.sendMessage({ type: 'refreshRules' });
    refresh();
  }

  async function remove(id) {
    if (!confirm('Delete this schedule?')) return;
    await deleteSchedule(id);
    chrome.runtime.sendMessage({ type: 'refreshRules' });
    refresh();
  }

  async function applyTemplate(key) {
    setTemplateLoading(true);
    await applyTemplateToStorage(key);
    chrome.runtime.sendMessage({ type: 'refreshRules' });
    await refresh();
    setTemplateLoading(false);
  }

  const activeCount = schedules.filter(s => s.enabled).length;

  return (
    <section>
      <div class="flex justify-between items-start mb-5">
        <div class="flex flex-col gap-1">
          <h2 class="text-[22px] font-medium text-ink">Schedules</h2>
          {schedules.length > 0 && (
            <span class="mono-cap mt-0.5">{activeCount} ACTIVE · ENFORCED LOCALLY</span>
          )}
        </div>
        <button class="btn btn-ink" onClick={() => setEditingSchedule(null)}>+ NEW SCHEDULE</button>
      </div>

      {schedules.length === 0 ? (
        <EmptyState onTemplate={applyTemplate} onNew={() => setEditingSchedule(null)} loading={templateLoading} />
      ) : (
        <div class="flex flex-col gap-3">
          {schedules.map(s => (
            <ScheduleCard
              key={s.id}
              schedule={s}
              lists={lists}
              onToggle={toggleSchedule}
              onEdit={() => setEditingSchedule(s)}
              onDelete={() => remove(s.id)}
            />
          ))}
        </div>
      )}

      {editingSchedule !== undefined && (
        <ScheduleModal
          schedule={editingSchedule}
          onClose={() => setEditingSchedule(undefined)}
          onSaved={() => { setEditingSchedule(undefined); refresh(); }}
        />
      )}
    </section>
  );
}

function EmptyState({ onTemplate, onNew, loading }) {
  return (
    <div class="py-10 px-2">
      <div class="text-center mb-6">
        <p class="mb-3 text-ink-4 flex justify-center"><Icon name="clipboard-list" size={32} /></p>
        <p class="text-[16px] font-semibold mb-2 text-ink">Start with a template</p>
        <p class="text-sm text-ink-3">Pick a ready-made schedule, or build your own from scratch.</p>
      </div>
      <div class="grid grid-cols-3 gap-3 mb-5">
        {EMPTY_TEMPLATE_META.map(t => (
          <button
            key={t.key}
            class="bg-card border border-rule p-4 cursor-pointer text-left flex flex-col transition-colors duration-150 hover:border-ink-3"
            disabled={loading}
            onClick={() => onTemplate(t.key)}
          >
            <div class="w-9 h-9 border border-rule flex items-center justify-center shrink-0 text-ink-2">
              <Icon name={t.iconName} size={20} />
            </div>
            <div class="text-[14px] font-medium text-ink mt-3">{t.title}</div>
            <div class="text-[12px] text-ink-3 leading-snug mt-1">{t.desc}</div>
          </button>
        ))}
      </div>
      <div class="text-center">
        <button class="btn btn-outline" onClick={onNew}>+ BUILD FROM SCRATCH</button>
      </div>
    </div>
  );
}

function ScheduleCard({ schedule: s, lists, onToggle, onEdit, onDelete }) {
  const siteCount = (s.adHocSites || []).length;
  const listNames = (s.listIds || []).map(id => {
    const list = lists.find(l => l.id === id);
    return list ? list.name : '?';
  });

  let detailParts = [`${s.startTime} - ${s.endTime}`];
  if (s.blackout) {
    detailParts.push('BLACKOUT');
  } else {
    const totalSites = siteCount + listNames.reduce((n, name) => {
      const list = lists.find(l => l.name === name);
      return n + (list ? list.sites.length : 0);
    }, 0);
    if (totalSites > 0) detailParts.push(`${totalSites} SITES`);
    if (listNames.length > 0) detailParts.push(listNames.join(' + '));
  }
  const detailStr = detailParts.join(' · ');

  let typeLabel = 'BLOCK';
  let typeChipClass = 'chip-accent';
  if (s.blackout) { typeLabel = 'BLACKOUT'; typeChipClass = 'chip-ink'; }
  else if (s.action === 'redirect') { typeLabel = 'REDIRECT'; typeChipClass = 'chip-muted'; }

  const borderClass = s.enabled ? 'border-l-2 border-l-accent' : 'border-l-2 border-l-rule';
  const nameClass = s.enabled ? 'text-ink' : 'text-ink-3';
  const detailsClass = s.enabled ? 'text-ink-3' : 'text-ink-4';
  const statusLabel = s.enabled ? 'ARMED' : 'PAUSED';

  return (
    <div class={`bg-card border border-rule p-5 flex justify-between items-center gap-4 ${borderClass}`}>
      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2 mb-1.5">
          <span class={`text-[15px] font-semibold ${nameClass}`}>{s.name}</span>
          <span class={`chip ${typeChipClass} h-6 px-2 text-[10px]`}>{typeLabel}</span>
        </div>
        <div class={`mono-cap mb-2.5 ${detailsClass}`}>{detailStr}</div>
        <DayPills days={s.days || []} readOnly />
      </div>
      <div class="flex flex-col items-center gap-1.5 shrink-0 pl-5 border-l border-rule-2">
        <span class="mono-cap">{statusLabel}</span>
        <label class="toggle">
          <input
            type="checkbox"
            checked={s.enabled}
            onChange={e => onToggle(s, e.target.checked)}
          />
          <span class="toggle-slider" />
        </label>
        <div class="flex gap-1 items-center mt-1">
          <button class="icon-btn" onClick={onEdit} title="Edit"><Icon name="pencil" size={14} /></button>
          <button class="icon-btn" onClick={onDelete} title="Delete"><Icon name="trash" size={14} /></button>
        </div>
      </div>
    </div>
  );
}
