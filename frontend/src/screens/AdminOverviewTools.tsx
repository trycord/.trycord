import { useState } from 'react';
import { platformAdminApi as api } from '../platform/platformAdminApi';
import { LoadState, useRead } from './PageDirectory';

const labels = {
  queue: 'Moderation queues',
  reports: 'Reports by status',
  appeals: 'Appeals by status',
  audit: 'Recent audit activity',
};
export type OverviewSection = keyof typeof labels;
const choices = Object.keys(labels) as OverviewSection[];
const preferenceKey = (userId: string) => 'trycord.admin.overview.v1.' + userId;
function loadPreference(userId: string): OverviewSection[] {
  try {
    const saved = localStorage.getItem(preferenceKey(userId));
    const legacy = !saved && localStorage.getItem('trycord.workspace.' + userId);
    const selection = saved ? JSON.parse(saved) : legacy ? JSON.parse(legacy).overviewWidgets : null;
    return Array.isArray(selection) ? choices.filter(key => selection.includes(key)) : choices;
  } catch { return choices; }
}

export function useOverviewSections(userId: string) {
  const [shown, setShown] = useState(() => loadPreference(userId));
  function update(key: OverviewSection, value: boolean) {
    const next = choices.filter(option => option === key ? value : shown.includes(option));
    setShown(next);
    try { localStorage.setItem(preferenceKey(userId), JSON.stringify(next)); } catch { /* temporary preference */ }
  }
  return { shown, update };
}

export function OverviewSections({ available, shown, update }: {
  available: OverviewSection[]; shown: OverviewSection[]; update: (key: OverviewSection, value: boolean) => void;
}) {
  if (!available.length) return null;
  return <details className="ta-overview-options">
    <summary>Show or hide overview sections</summary>
    <fieldset><legend>Show on this device</legend>
      {available.map(key => <label key={key}><input type="checkbox" role="switch" className="ui-switch-input" checked={shown.includes(key)}
        onChange={event => update(key, event.target.checked)} />{labels[key]}</label>)}
    </fieldset>
  </details>;
}

export function StatusBreakdown({ section }: { section: 'reports' | 'appeals' }) {
  const [open, setOpen] = useState(false);
  return <details className="ta-status-breakdown" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{labels[section]}</summary>
    {open ? <RecentStatus section={section} /> : null}
  </details>;
}

function RecentStatus({ section }: { section: 'reports' | 'appeals' }) {
  const limit = 100;
  const result = useRead(signal => api.list(section, { limit }, signal), [section]);
  const counts = new Map<string, number>();
  for (const record of result.data ?? []) {
    const state = typeof record.status === 'string' && record.status ? record.status.replaceAll('_', ' ').toLowerCase() : 'Not reported';
    const label = state.charAt(0).toUpperCase() + state.slice(1);
    counts.set(label, 1 + (counts.get(label) ?? 0));
  }
  return <>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry}
      empty={result.data?.length === 0 ? 'No records yet.' : undefined} />
    {counts.size > 0 ? <><p className="tp-meta">{result.data?.length === limit
      ? 'Latest 100 records only; this is not a total.' : 'From the current queue response.'}</p>
      <dl>{Array.from(counts.entries()).sort(([a], [b]) => a.localeCompare(b))
        .map(([state, count]) => <div key={state}><dt>{state}</dt><dd>{count}</dd></div>)}</dl></> : null}
  </>;
}
