import { useState } from 'react';
import { type ChannelRow } from '../../platform/api';
import { PagesApi, type CategoryRow } from '../../platform/pagesApi';
import { Dialog } from '../../ui/overlays';
import { Button, Notice } from '../../ui/primitives';
import { ChannelForm } from './ChannelForm';
import { OverrideFields } from './OverrideEditor';
import mentionIcon from '../../../assets/trycord-assets/icons/ui/at-sign.svg?inline';

export function SidebarChannelEditor({ serverId, channel, categories, close, saved }: {
  serverId: string; channel: ChannelRow; categories: CategoryRow[];
  close: () => void; saved: () => void;
}) {
  const [section, setSection] = useState<'overview' | 'permissions'>('overview');
  const [busy, setBusy] = useState(false);
  const [row, setRow] = useState(channel);
  const [status, setStatus] = useState('');
  return <Dialog open title={'Edit Channel: ' + row.name} onClose={() => { if (!busy) close(); }}>
    <div className="tp-stack">
      <nav className="tp-actions" aria-label="Channel settings">
        <Button tone={section === 'overview' ? 'primary' : 'quiet'} disabled={busy}
          aria-pressed={section === 'overview'} onClick={() => setSection('overview')}>Overview</Button>
        <Button tone={section === 'permissions' ? 'primary' : 'quiet'} disabled={busy}
          aria-pressed={section === 'permissions'} onClick={() => setSection('permissions')}>
          <span aria-hidden="true" style={{ width: 16, height: 16, background: 'currentColor',
            mask: 'url("' + mentionIcon + '") center / contain no-repeat' }} /> Permissions
        </Button>
      </nav>
      {status ? <Notice tone="good">{status}</Notice> : null}
      <div hidden={section !== 'overview'}>
        <ChannelForm entry={row} categories={categories} cancel={close}
          submit={async (entry) => {
            setBusy(true); setStatus('');
            try {
              await PagesApi.saveChannel(serverId, row.id, entry);
              setRow({ ...row, name: entry.name, topic: entry.topic, category_id: entry.categoryId,
                type: entry.type ?? row.type, slow_mode: entry.slowMode });
              saved();
              setStatus('Channel changes saved.');
            } finally { setBusy(false); }
          }} />
      </div>
      {section === 'permissions' ? <OverrideFields server={serverId} kind="channels"
        item={row} busy={busy} setBusy={setBusy} /> : null}
    </div>
  </Dialog>;
}
