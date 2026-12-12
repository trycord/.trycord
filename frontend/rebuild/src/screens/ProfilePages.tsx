import { useEffect, useState, type FormEvent } from 'react';
import { Api } from '../platform/api';
import { mediaUrl, syncLegacyAccount } from '../platform/legacy';
import { PagesApi, type ProfileRow } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { session } from '../platform/session';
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
      <p className="tp-description">{user.bio || 'No bio yet.'}</p>
      {user.createdAt ? <p className="tp-meta">Joined <DateLabel value={user.createdAt} /></p> : null}
    </Card> : null}
    {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
  </Page>;
}

function EditProfile({ initial, refresh }: { initial: ProfileRow; refresh: () => void }) {
  const [name, setName] = useState(initial.displayName || initial.username);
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
    <Card title="Profile details">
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
    </Card>
    <Card title="Profile images">
      <p className="tp-meta">Image changes apply immediately. Save any profile text before replacing an image.</p>
      <ProfilePhoto src={initial.bannerUrl} kind="banner" name={name} />
      <ProfilePhoto src={initial.avatarUrl} kind="avatar" name={name} />
      {fileActions('avatar', initial.avatarUrl)}
      {fileActions('banner', initial.bannerUrl)}
    </Card>
    {feedback ? <Notice tone={feedback.good ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
  </div>;
}

export function ProfileSettings() {
  const result = useRead((signal) => PagesApi.me(signal), []);
  return <Page group="Settings" title="Profile" summary="Change your name, status, bio and profile images."
    actions={result.data ? <PageLink to={'/users/' + encodeURIComponent(result.data.id)}>View profile</PageLink> : null}>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {result.data ? <EditProfile initial={result.data} refresh={result.retry} /> : null}
  </Page>;
}
