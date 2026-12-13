import { useState } from 'react';
import { Icon } from '../ui/Icon';
import { Button, Card, Notice } from '../ui/primitives';
import { Dialog } from '../ui/overlays';
import { communityMediaApi as media, type CommunityEmoji } from '../platform/communityMediaApi';
import { EmojiImage } from '../features/community/CommunityEmoji';
import { hasGrant } from '../features/community/RoleEditor';
import { Api } from '../platform/api';
import { loadPlaces } from '../platform/places';
import { CommunityProfilePreview } from '../features/community/CommunitySettingsLayout';
import { CommunityLinks } from './CommunityPages';
import { LoadState, Page, readable, useRead } from './PageDirectory';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

export function CommunityMedia({ serverId, kind }: { serverId: string; kind: 'emojis' | 'branding' }) {
  const info = useRead(() => Api.server(serverId), [serverId]);
  const mayManage = hasGrant(info.data, 'MANAGE_SERVER');
  const list = useRead(signal => kind === 'emojis' ? media.emojis(serverId, signal) : Promise.resolve([]), [serverId, kind]);
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [remove, setRemove] = useState<CommunityEmoji | 'icon' | 'banner' | null>(null);
  const isEmoji = kind === 'emojis';

  async function run(work: () => Promise<unknown>, done: string) {
    if (!mayManage || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await work();
      setRemove(null);
      setStatus(done);
      if (isEmoji) list.retry();
      else {
        info.retry();
        void loadPlaces(true);
      }
    } catch (failure) { setError(readable(failure)); }
    finally { setBusy(false); }
  }

  return <Page group={isEmoji ? 'Community' : 'Community settings'}
    title={isEmoji ? 'Community emojis' : 'Community branding'}
    summary={isEmoji ? 'Browse this community’s pictures and shortcodes.' : 'Set the icon and banner shown in Trycord.'}>
    <CommunityLinks serverId={serverId} selected={isEmoji ? '/emojis' : '/settings'} showManage={mayManage} />
    <LoadState waiting={info.waiting} error={info.error} retry={info.retry} />
    {error && !remove ? <Notice tone="bad">{error}</Notice> : null}
    {status ? <p role="status" className="tb-muted">{status}</p> : null}
    {isEmoji ? <>
      {mayManage ? <Card title="Upload an emoji"><form className="tb-stack" onSubmit={event => {
        event.preventDefault();
        if (!file) return;
        const chosen = file;
        void run(async () => {
          await media.uploadEmoji(serverId, name.trim().toLowerCase(), chosen);
          setName(''); setFile(null); setFileKey(value => value + 1);
        }, 'Emoji uploaded.');
      }}>
        <label className="ui-field">Emoji name
          <input className="ui-input" value={name} maxLength={30} pattern="[A-Za-z0-9_]{2,30}" required
            onChange={event => setName(event.currentTarget.value)} />
        </label>
        <label className="ui-field">Emoji image
          <input key={fileKey} className="ui-input" type="file" accept={ACCEPT} required disabled={busy}
            onChange={event => setFile(event.currentTarget.files?.[0] || null)} />
        </label>
        <p className="tb-muted">Use 2–30 letters, numbers, or underscores. PNG, JPEG, WebP or GIF, up to 256 KB.</p>
        <Button type="submit" disabled={busy || !file}>Upload emoji</Button>
      </form></Card> : null}
      <Card title="Available emojis">
        <LoadState {...list} empty={list.data?.length === 0 ? 'This community has no custom emojis yet.' : undefined} />
        {list.data?.length ? <ul className="tb-list">
          {list.data.map(emoji => <li key={emoji.id} className="tb-list-row">
            <EmojiImage emoji={emoji} /><code className="tb-list-main">:{emoji.name}:</code>
            {mayManage ? <Button tone="danger" disabled={busy} aria-label={'Remove :' + emoji.name + ':'}
              onClick={() => { setError(''); setRemove(emoji); }}>Remove</Button> : null}
          </li>)}
        </ul> : null}
      </Card>
    </> : info.data ? <div className="tc-settings-profile-grid"><div className="tc-settings-profile-edit">
    {mayManage ? (['icon', 'banner'] as const).map(slot => {
      const current = slot === 'icon' ? info.data?.icon_url : info.data?.banner_url;
      return <Card key={slot} title={slot === 'icon' ? 'Community icon' : 'Community banner'}>
        <div className="tb-stack">
          <label className="ui-field">{current ? 'Replace ' + slot : 'Upload ' + slot}
            <input className="ui-input" type="file" accept={ACCEPT} disabled={busy} onChange={event => {
              const chosen = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (chosen) void run(() => media.uploadBrand(serverId, slot, chosen), 'Community ' + slot + ' updated.');
            }} />
          </label>
          {current ? <Button tone="quiet" disabled={busy} onClick={() => { setError(''); setRemove(slot); }}><Icon name="trash" /> Remove {slot}</Button> : null}
        </div>
      </Card>;
    }) : <Notice>Only community managers can change the icon or banner.</Notice>}
    </div><CommunityProfilePreview community={info.data} draft={{ name: info.data.name, description: info.data.description || '' }} />
    </div> : null}
    {remove ? <Dialog open title={'Remove ' + (typeof remove === 'string' ? 'the community ' + remove : ':' + remove.name + ':') + '?'}
      description={isEmoji ? 'Existing messages keep the shortcode as text.' : 'The community will use its fallback artwork.'}
      onClose={() => { if (!busy) { setRemove(null); setError(''); } }}
      actions={<><Button tone="quiet" disabled={busy} onClick={() => { setRemove(null); setError(''); }}>Cancel</Button>
        <Button tone="danger" disabled={busy} onClick={() => void run(
          () => typeof remove === 'string' ? media.removeBrand(serverId, remove) : media.removeEmoji(serverId, remove.id),
          isEmoji ? 'Emoji removed.' : 'Community artwork removed.',
        )}>Confirm removal</Button></>}>
      {error ? <Notice tone="bad">{error}</Notice> : null}
    </Dialog> : null}
  </Page>;
}
