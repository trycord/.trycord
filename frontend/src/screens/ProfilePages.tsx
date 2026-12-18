import { EmberGlow } from '../features/appearance/EmberGlow';
import { PersonalSpaceView } from '../features/profiles/PersonalSpace';
import { ProfileAmbience, ProfileBanner } from '../features/profiles/ProfileAmbience';
import { AdvancedSettings, SettingsPage, SettingsPanel } from '../features/settings/SettingsSurface';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { EarnedProfileBadges, ProfileTags, ProfileTagEditor } from '../features/profiles/ProfileBadges';
import { Music } from '../features/music/Music';
import { ReportDialog } from '../features/reports/ReportDialog';
import { Api } from '../platform/api';
import { mediaUrl, syncLegacyAccount } from '../platform/legacy';
import { PagesApi, type PresenceChoice, type ProfileDecoration, type ProfileRow } from '../platform/pagesApi';
import { navigate } from '../platform/router';
import { session } from '../platform/session';
import { Dialog } from '../ui/overlays';
import { Button, Card, Notice } from '../ui/primitives';
import './people-panels.css';
import '../features/profiles/profile-sheet.css';
import { DateLabel, LoadState, PageLink, readable, useRead } from './PageDirectory';

function ProfilePhoto({ src, kind, name, decoration }: { src?: string | null; kind: 'avatar' | 'banner'; name: string; decoration?: ProfileDecoration }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (src) void mediaUrl(src).then((value) => { if (live) setUrl(value); }).catch(() => {});
    return () => { live = false; };
  }, [src]);
  if (kind === 'banner') return url ? <img className="tp-profile-banner" src={url} alt="" onError={() => setUrl(null)} /> : null;
  return <span className="tp-letter tp-letter--profile" data-profile-frame={decoration || undefined} aria-hidden="true">
    {url ? <img src={url} alt="" onError={() => setUrl(null)} /> : Array.from(name)[0]?.toLocaleUpperCase() || '?'}
  </span>;
}

export function Profile({ userId, viewerId, onClose, onExpand }: { userId: string; viewerId: string; onClose?: () => void; onExpand?: () => void }) {
  const result = useRead((signal) => PagesApi.profile(userId, signal), [userId]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const user = result.data;
  const nameHeading = useRef<HTMLHeadingElement>(null);
  const expandRequested = useRef(false);
  const compact = !!onExpand;
  useEffect(() => {
    if (!compact && expandRequested.current) {
      expandRequested.current = false;
      nameHeading.current?.focus({ preventScroll:true });
    }
  }, [compact]);
  const own = userId === viewerId;
  const hasSpace = !!user?.personalSpace?.widgets.length;
  const shownPresence = user?.presence === 'online' ? 'Available' : user?.presence === 'idle' ? 'Away'
    : user?.presence === 'dnd' ? 'Do not disturb' : user?.presence === 'offline' ? 'Offline'
      : own && user?.presence === 'invisible' ? 'Appear offline' : null;
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const closeBlock = useCallback(() => setBlocking(false), []);
  async function act(run: () => Promise<void>) {
    setFeedback(null); setBusy(true);
    try { await run(); } catch (error) { setFeedback({ ok: false, text: readable(error) }); }
    finally { setBusy(false); }
  }
  return <section className="tb-page p9-profile" data-personal-space={hasSpace || undefined} data-profile-presentation={compact ? "compact" : onClose ? "popup" : "full"} aria-label="Member profile">
    {!user ? <header className="tb-page-head"><div><p className="tb-kicker">People</p>
      <h1 className="tb-title">Profile</h1><p className="tb-lede">Information this member has shared.</p></div></header> : null}
    <LoadState waiting={result.waiting && 'Loading profile…'} error={result.error} retry={result.retry} />
    {user ? <>
      <header className="p9-profile-hero">
        <ProfileBanner className="p9-profile-banner" decoration={user.decoration}>
          <ProfilePhoto src={user.bannerUrl} kind="banner" name={user.displayName || user.username} />
          {!compact && !user.bannerUrl ? <EmberGlow placement="profile" /> : null}
        </ProfileBanner>
        <div className="p9-profile-identity">
          <ProfilePhoto src={user.avatarUrl} kind="avatar" name={user.displayName || user.username} decoration={user.decoration} />
          <div className="p9-profile-name">
            <h1 ref={nameHeading} tabIndex={-1} className="tb-title">{user.displayName || user.username}</h1>
            <p className="tb-muted">@{user.username}{onClose && shownPresence ? <span className="tc-profile-sheet-presence">{shownPresence}</span> : null}</p>
          </div>
          {onClose && user.statusText ? <p className="p9-profile-status">{user.statusText}</p> : null}
          {onClose ? <EarnedProfileBadges values={user.earnedBadges} /> : null}
          <div className="p9-profile-actions">
            {onExpand ? <Button onClick={() => { expandRequested.current = true; onExpand(); }}>Expand profile</Button> : null}
            {onClose ? <PageLink to={'/users/' + encodeURIComponent(user.id)} profileWorkspace>Open full profile</PageLink> : null}
            {own ? <PageLink to="/settings/profile">Edit profile</PageLink> : null}
            {!own && user.relation === 'friend' ? <Button disabled={busy} onClick={() => void act(async () => {
              const dm = await Api.createDm(user.id);
              navigate('/dms/' + encodeURIComponent(dm.id));
              onClose?.();
            })}>Message</Button> : null}
            {!own && user.relation === 'none' ? <Button disabled={busy} onClick={() => void act(async () => {
              const answer = await Api.sendFriendRequest(user.id);
              result.retry();
              setFeedback({ ok: true, text: answer.autoAccepted ? 'Friend added.' : 'Friend request sent.' });
            })}>Add friend</Button> : null}
            {!own && user.relation?.startsWith('pending') ? <PageLink to="/friends">View friend requests</PageLink> : null}
          </div>
        </div>
      </header>
      {feedback ? <Notice tone={feedback.ok ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
      {compact && user.bio ? <p className="p9-compact-bio">{user.bio}</p> : null}
      {!compact ? <>
      <div className={hasSpace ? 'tc-space-profile-content' : 'tc-space-profile-content--legacy'}>
      <section className="p9-profile-about" aria-label="About"><h2>About</h2>
        {!onClose && user.statusText ? <p className="p9-profile-status">{user.statusText}</p> : null}
        <p className="tp-description p9-profile-bio">{user.bio || 'No bio yet.'}</p>
        {!onClose ? <EarnedProfileBadges values={user.earnedBadges} /> : null}
        <ProfileTags values={user.profileTags ?? user.profileBadges} />
        {user.createdAt ? <p className="tp-meta p9-profile-joined">Joined <DateLabel value={user.createdAt} /></p> : null}
      </section>
      <PersonalSpaceView space={user.personalSpace} owner={own} />
      </div>
      {onClose && (typeof user.mutualFriendCount === 'number' && user.mutualFriendCount > 0 || !!user.sharedCommunities?.length)
        ? <Card title="In common">
          <ul className="tc-profile-sheet-connections">
            {typeof user.mutualFriendCount === 'number' && user.mutualFriendCount > 0 ? <li>
              {user.mutualFriendCount} mutual {user.mutualFriendCount === 1 ? 'friend' : 'friends'}
            </li> : null}
            {user.sharedCommunities?.map(community => <li key={community.id}>{community.name}<span>Shared community</span></li>)}
          </ul>
        </Card> : null}
      </> : null}
    </> : null}
    {user && !compact ? <Music key={user.id} scope="profile" owner={user.id} /> : null}
    {user && !own && !compact ? <div role="group" aria-label="Privacy and safety actions" className="tb-form-actions p9-profile-safety">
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
            onClose?.();
          } finally { closeBlock(); }
        })}>Block person</Button>
      </>} />
  </section>;
}

function EditProfile({ initial, refresh }: { initial: ProfileRow; refresh: () => void }) {
  const [name, setName] = useState(initial.displayName || initial.username);
  const [presence, setPresence] = useState<PresenceChoice>(() =>
    initial.presence === 'idle' || initial.presence === 'dnd' || initial.presence === 'invisible' ? initial.presence : 'online');
  const [pendingPresence, setPendingPresence] = useState(false);
  const [decoration, setDecoration] = useState<ProfileDecoration>(initial.decoration ?? null);
  const [savedDecoration, setSavedDecoration] = useState<ProfileDecoration>(initial.decoration ?? null);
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
    {initial.decoration !== undefined ? <SettingsPanel id="profile-decoration" title="Profile decoration">
      <form className="tp-stack" onSubmit={event => {
        event.preventDefault();
        if (busy || decoration === savedDecoration) return;
        void execute(async () => {
          const updated = await PagesApi.updateProfile({ decoration });
          if (updated.decoration !== decoration) throw new Error('This instance did not save the decoration.');
          setSavedDecoration(updated.decoration);
        }, 'Profile decoration saved.');
      }}>
        <p className="tp-meta">Off by default. Decorations follow your existing profile visibility and never start music.</p>
        <label className="tp-field">Decoration
          <select className="ui-input" value={decoration ?? ''} disabled={busy} onChange={event => {
            const value = event.currentTarget.value;
            setDecoration(value === 'ember' || value === 'dusk' ? value : null);
          }}>
            <option value="">Off</option><option value="ember">Ember glow</option><option value="dusk">Dusk light</option>
          </select>
        </label>
        <div className="tc-profile-ambience-preview" aria-hidden="true"><ProfileAmbience decoration={decoration} /></div>
        <div><Button type="submit" disabled={busy || decoration === savedDecoration}>Save decoration</Button></div>
      </form>
    </SettingsPanel> : null}
    <SettingsPanel id="images" title="Profile images">
      <p className="tp-meta">Image changes apply immediately. Save any profile text before replacing an image.</p>
      <ProfilePhoto src={initial.bannerUrl} kind="banner" name={name} />
      <ProfilePhoto src={initial.avatarUrl} kind="avatar" name={name} />
      {fileActions('avatar', initial.avatarUrl)}
      {fileActions('banner', initial.bannerUrl)}
    </SettingsPanel>
    {Array.isArray(initial.earnedBadges) ? <SettingsPanel id="earned-badges" title="Earned badges">
      <p className="tp-meta">Trycord awards these automatically. The anniversary badge appears after one year on this instance. Earned badges follow your profile visibility.</p>
      {initial.earnedBadges.includes('one-year') ? <EarnedProfileBadges values={initial.earnedBadges} /> : <p className="tp-meta">You haven’t earned a badge yet.</p>}
    </SettingsPanel> : null}
    <AdvancedSettings title="Interest tags"><ProfileTagEditor initial={initial.profileTags ?? initial.profileBadges}
      legacy={!Array.isArray(initial.profileTags) && Array.isArray(initial.profileBadges)} /></AdvancedSettings>
    {feedback ? <Notice tone={feedback.good ? 'good' : 'bad'}>{feedback.text}</Notice> : null}
  </div>;
}

export function ProfileSettings() {
  const result = useRead((signal) => PagesApi.me(signal), []);
  return <SettingsPage title="Profile" summary="Choose what people see on your profile: your name, bio, images, interests and presence."
    actions={result.data ? <>
      <PageLink to={'/users/' + encodeURIComponent(result.data.id)} profileWorkspace>View profile</PageLink>
      {result.data.personalSpace ? <PageLink to="/settings/profile/studio">Open Profile Studio</PageLink> : null}
    </> : null}>
    <LoadState waiting={result.waiting} error={result.error} retry={result.retry} />
    {result.data ? <>
      <EditProfile initial={result.data} refresh={result.retry} />
      <AdvancedSettings title="Profile music"><Music key={result.data.id} scope="profile" owner={result.data.id} manage /></AdvancedSettings>
    </> : null}
  </SettingsPage>;
}
