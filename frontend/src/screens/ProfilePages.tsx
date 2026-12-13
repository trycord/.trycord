import { SettingsPage, SettingsPanel } from '../features/settings/SettingsSurface';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ProfileBadges, ProfileBadgeEditor } from '../features/profiles/ProfileBadges';
import { Music } from '../features/music/Music';
import { ReportDialog } from '../features/reports/ReportDialog';
import { Api } from '../platform/api';
import { mediaUrl, syncLegacyAccount } from '../platform/legacy';
import { PagesApi, type PresenceChoice, type ProfileRow } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { session } from '../platform/session';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import { DateLabel, LoadState, Page, PageLink, readable, useRead } from './PageDirectory';

function ProfilePhoto({ src, kind, name }: { src?: string | null; kind: 'avatar' | 'banner'; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (src) void mediaUrl(src).then((value) => { if (live) setUrl(value); }).catch(() => {});
    return () => { live = false; };
  }, [src]);
  if (kind === 'banner') return url ? <img className="tp-profile-banner" src={url} alt="" /> : null;
  return <span className="tp-letter tp-letter--profile" aria-hidden="true">
    {url ? <img src={url} alt="" /> : name.slice(0, 1)}
  </span>;
}

export function Profile({ userId, viewerId }: { userId: string; viewerId: string }) {
  const result = useRead((signal) => PagesApi.profile(userId, signal), [userId]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const user = result.data;
  const own = userId === viewerId;
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const closeBlock = useCallback(() => setBlocking(false), []);
  async function act(run: () => Promise<void>) {
    setFeedback(null); setBusy(true);
    try { await run(); } catch (error) { setFeedback({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  return <Page group={own ? 'Your account' : 'People'} title={user?.displayName || user?.username || 'Profile'}
    summary={user ? '@' + user.username : 'Information this member has shared.'}
    actions={own ? <PageLink to="/settings/profile">Edit profile</PageLink> : null}>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {user ? <Card title="About" footer={!own && user.relation === 'friend'
      ? <Button disabled={busy} onClick={() => void act(async () => {
        const dm = await Api.createDm(user.id);
        navigate('/dms/' + encodeURIComponent(dm.id));
      })}>Message</Button>
      : !own && user.relation === 'none' ? <Button disabled={busy} onClick={() => void act(async () => {
        const answer = await Api.sendFriendRequest(user.id);
        result.retry();
        setFeedback({ ok: true, text: answer.autoAccepted ? 'Friend added.' : 'Friend request sent.' });
      })}>Add friend</Button>
      : !own && user.relation?.startsWith('pending') ? <PageLink to="/friends">View friend requests</PageLink> : undefined}>
      <ProfilePhoto src={user.bannerUrl} kind="banner" name={user.displayName || user.username} />
      <div className="tp-card-title">
        <ProfilePhoto src={user.avatarUrl} kind="avatar" name={user.displayName || user.username} />
        <div><h2>{user.displayName || user.username}</h2>
          {user.statusText ? <p>{user.statusText}</p> : null}</div>
      </div>
      <ProfileBadges values={user.profileBadges} />
      <p className="tp-description">{user.bio || 'No bio yet.'}</p>
      {user.createdAt ? <p className="tp-meta">Joined <DateLabel value={user.createdAt} /></p> : null}
    </Card> : null}
    {user ? <Music key={user.id} scope="profile" owner={user.id} /> : null}
    {user && !own ? <div className="tb-form-actions">
      <Button tone="quiet" onClick={() => setBlocking(true)} disabled={busy}>Block this person</Button>
      <Button tone="quiet" onClick={() => setReporting(true)} disabled={busy}>Report this person</Button>
    </div> : null}
    {user && !own && reporting ? <ReportDialog target={{ targetType: 'user', targetId: user.id }}
      title={'Report ' + (user.displayName || user.username)} close={() => setReporting(false)} /> : null}
    <Dialog open={blocking} title="Block this person?"
      description="This removes the friendship and pending friend requests, and limits contact. You can unblock them in Privacy settings."
      onClose={closeBlock} actions={<>
        <Button tone="quiet" onClick={closeBlock}>Back</Button>
        <Button tone="danger" disabled={busy || !user} onClick={() => void act(async () => {
          if (!user) return;
          try {
            await Api.blockUser(user.id);
            navigate('/settings/privacy');
          } finally { closeBlock(); }
        })}>Block person</Button>
      </>} />
    {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
  </Page>;
}

function EditProfile({ initial, refresh }: { initial: ProfileRow; refresh: () => void }) {
  const [name, setName] = useState(initial.displayName || initial.username);
  const [presence, setPresence] = useState<PresenceChoice>(() =>
    initial.presence === 'idle' || initial.presence === 'dnd' || initial.presence === 'invisible' ? initial.presence : 'online');
  const [pendingPresence, setPendingPresence] = useState(false);
  const [bio, setBio] = useState(initial.bio || '');
  const [status, setStatus] = useState(initial.statusText || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ good: boolean; text: string } | null>(null);
  async function execute(action: () => Promise<void>, success: string) {
    setFeedback(null); setBusy(true);
    try { await action(); setFeedback({ good: true, text: success }); }
    catch (error) { setFeedback({ good: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    void execute(async () => {
      const updated = await PagesApi.updateProfile({ displayName: name.trim(), bio: bio.trim(), statusText: status.trim() });
      setName(updated.displayName); setBio(updated.bio || ''); setStatus(updated.statusText || '');
      const previous = session.get();
      if (previous.user?.id === updated.id) {
        const user = { ...previous.user, ...updated };
        syncLegacyAccount(user);
        session.set({ ...previous, user });
      }
    }, 'Profile saved.');
  }
  const fileActions = (kind: 'avatar' | 'banner', present?: string | null) => <div className="tp-form-row">
    <label className="tp-field">{kind === 'avatar' ? 'Avatar image' : 'Banner image'}
      <input className="ui-input" type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void execute(async () => { await PagesApi.profilePhoto(kind, file); refresh(); }, 'Image updated.');
        }} />
    </label>
    {present ? <Button tone="quiet" disabled={busy} onClick={() => void execute(async () => {
      await PagesApi.profilePhoto(kind, null); refresh();
    }, 'Image removed.')}>Remove {kind}</Button> : null}
  </div>;
  return <div className="tp-stack">
    <SettingsPanel id="profile" title="Profile details">
      <form className="tp-stack" onSubmit={save}>
        <label className="tp-field">Display name
          <input className="ui-input" value={name} onChange={(event) => setName(event.currentTarget.value)}
            required maxLength={32} />
        </label>
        <label className="tp-field">Status
          <input className="ui-input" value={status} onChange={(event) => setStatus(event.currentTarget.value)} maxLength={64} />
        </label>
        <label className="tp-field">Bio
          <textarea className="ui-input" rows={4} value={bio} onChange={(event) => setBio(event.currentTarget.value)} maxLength={200} />
        </label>
        <div><Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save profile'}</Button></div>
      </form>
    </SettingsPanel>
    <ProfileBadgeEditor initial={initial.profileBadges} />
    <SettingsPanel id="presence" title="Presence">
      <form className="tp-stack" onSubmit={(event) => {
        event.preventDefault();
        if (pendingPresence || busy) return;
        setPendingPresence(true);
        void execute(async () => {
          const updated = await PagesApi.setPresence(presence);
          setPresence(updated.status);
        }, 'Presence saved.').finally(() => setPendingPresence(false));
      }}>
        <label className="tp-field">Show me as
          <select className="ui-input" aria-label="Show me as" value={presence}
            onChange={(event) => setPresence(event.target.value as PresenceChoice)} disabled={pendingPresence}>
            <option value="online">Available</option><option value="idle">Away</option>
            <option value="dnd">Do not disturb</option><option value="invisible">Appear offline</option>
          </select>
        </label>
        <p className="tp-meta">Your presence privacy still determines who can see this status.</p>
        <div><Button type="submit" disabled={busy}>{pendingPresence ? 'Saving…' : 'Save presence'}</Button></div>
      </form>
    </SettingsPanel>
    <SettingsPanel id="images" title="Profile images">
      <p className="tp-meta">Image changes apply immediately. Save any profile text before replacing an image.</p>
      <ProfilePhoto src={initial.bannerUrl} kind="banner" name={name} />
      <ProfilePhoto src={initial.avatarUrl} kind="avatar" name={name} />
      {fileActions('avatar', initial.avatarUrl)}
      {fileActions('banner', initial.bannerUrl)}
    </SettingsPanel>
    {feedback ? <Notice tone={feedback.good ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
  </div>;
}

export function ProfileSettings() {
  const result = useRead((signal) => PagesApi.me(signal), []);
  return <SettingsPage title="Profile" summary="Choose what people see on your profile: your name, bio, images, interests and presence."
    actions={result.data ? <PageLink to={'/users/' + encodeURIComponent(result.data.id)}>View profile</PageLink> : null}>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {result.data ? <>
      <EditProfile initial={result.data} refresh={result.retry} />
      <Music key={result.data.id} scope="profile" owner={result.data.id} manage />
    </> : null}
  </SettingsPage>;
}
