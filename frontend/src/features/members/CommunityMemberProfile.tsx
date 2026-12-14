import { ProfileBanner } from '../profiles/ProfileAmbience';
import { useEffect, useState, type FormEvent, type CSSProperties } from 'react';
import { EarnedProfileBadges, ProfileTags } from '../profiles/ProfileBadges';
import { Music } from '../music/Music';
import { type ServerMember } from '../../platform/api';
import { CommunityProfilesApi, type CommunityProfile } from '../../platform/communityProfiles';
import { mediaUrl } from '../../platform/legacy';
import { Dialog } from '../../ui/overlays';
import { Button, Notice, TextField } from '../../ui/primitives';
import { Link } from '../../ui/Link';
import './community-member-profile.css';
import '../profiles/profile-sheet.css';

const memberDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function useProfileImage(path?: string | null) {
  const [value, setValue] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let active = true;
    void mediaUrl(path).then(url => { if (active) setValue({ path, url }); }).catch(() => {});
    return () => { active = false; };
  }, [path]);
  return value?.path === path ? value?.url : null;
}

const describe = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.';
export function CommunityMemberProfile({ serverId, member, viewerId, editingAtStart = false, onClose, onSaved, onMessage }: {
  serverId: string; member: ServerMember; viewerId?: string; editingAtStart?: boolean;
  onClose: () => void; onSaved?: () => void; onMessage?: () => Promise<void>;
}) {
  const [profile, setProfile] = useState<CommunityProfile | null>(null);
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(editingAtStart);
  const [nickname, setNickname] = useState('');
  const [bio, setBio] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const own = !!viewerId && viewerId === member.id;
  const banner = useProfileImage(profile?.global?.bannerUrl);
  const avatar = useProfileImage(profile?.global?.avatarUrl);
  const cardName = profile?.nickname || profile?.global?.displayName || profile?.username || 'Community profile';
  const joined = member.joined_at && Number.isFinite(Date.parse(member.joined_at)) ? member.joined_at : null;
  const roles = (member.roles ?? []).filter(role => role.name);

  useEffect(() => {
    const controller = new AbortController();
    CommunityProfilesApi.read(serverId, member.id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setProfile(result);
      setNickname(result.nickname || '');
      setBio(result.bio || '');
    }).catch((failure: unknown) => { if (!controller.signal.aborted) setError(describe(failure)); });
    return () => controller.abort();
  }, [serverId, member.id, retry]);

  function beginEdit() {
    setNickname(profile?.nickname || ''); setBio(profile?.bio || '');
    setError(''); setNotice(''); setEditing(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!profile || !own || busy) return;
    setError(''); setBusy(true);
    try {
      const updated = await CommunityProfilesApi.save(serverId, member.id, {
        nickname: nickname.trim() || null, bio: bio.trim() || null,
      });
      setProfile(updated); setEditing(false); setNotice('Community profile saved.');
      onSaved?.();
    } catch (failure) { setError(describe(failure)); }
    finally { setBusy(false); }
  }

  async function message() {
    if (!onMessage || busy) return;
    setError(''); setBusy(true);
    try { await onMessage(); onClose(); }
    catch (failure) { setError(describe(failure)); }
    finally { setBusy(false); }
  }

  return <Dialog open mobileProfile title={editing && own ? 'Edit community profile' : 'Community profile'} onClose={() => {
    if (!busy) onClose();
  }}>
    {error ? <Notice tone="bad">{error}</Notice> : null}
    {notice ? <Notice tone="good">{notice}</Notice> : null}
    {!profile ? error
      ? <Button tone="quiet" onClick={() => { setError(''); setRetry(value => value + 1); }}>Retry profile</Button>
      : <p className="tb-muted" role="status">Reading community profile…</p>
    : editing && own ? <form className="tb-stack tc-member-profile-edit" onSubmit={(event) => void save(event)}>
      <p className="tb-muted">These fields are only shown in this community. Leave a field blank to remove its override. Your global profile stays unchanged.</p>
      <TextField label="Community nickname" id="tc-community-profile-nickname" value={nickname}
        maxLength={32} disabled={busy} onChange={(event) => setNickname(event.currentTarget.value)}
        hint="Optional. Use 2–32 characters." />
      <div className="ui-field">
        <label className="ui-field-label" htmlFor="tc-community-profile-bio">Community bio</label>
        <textarea id="tc-community-profile-bio" aria-describedby="tc-community-profile-bio-note"
          className="ui-input" rows={4} maxLength={200} disabled={busy}
          value={bio} onChange={(event) => setBio(event.currentTarget.value)} />
        <small className="ui-field-note" id="tc-community-profile-bio-note">{bio.length} / 200 · Plain text</small>
      </div>
      <div className="tc-member-profile-actions">
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save community profile'}</Button>
        <Button tone="quiet" disabled={busy} onClick={() => setEditing(false)}>Cancel edit</Button>
      </div>
    </form> : <div className="tc-member-profile">
      <ProfileBanner className="tc-member-profile-banner" decoration={profile.global?.decoration}>{banner ? <img src={banner} alt="" /> : null}</ProfileBanner>
      <div className="tc-member-profile-content">
        <div className="tc-member-profile-identity">
          <span className="tc-member-profile-avatar" data-profile-frame={profile.global?.decoration || undefined} aria-hidden="true">
            {avatar ? <img src={avatar} alt="" /> : Array.from(cardName)[0]?.toUpperCase()}
          </span>
          <div><h3>{cardName}</h3><span className="tb-muted">@{profile.username}</span></div>
        </div>
        {profile.global?.statusText ? <p className="tc-member-profile-status">{profile.global.statusText}</p> : null}
        {profile.global ? <>
          <EarnedProfileBadges values={profile.global.earnedBadges} />
          <ProfileTags values={profile.global.profileTags ?? profile.global.profileBadges} label="Global interest tags" />
        </> : null}
        <section className="tc-member-profile-about" aria-label="About me">
          <h4>About me</h4>
          {profile.bio || profile.global?.bio ? <>
            <span className="tc-member-profile-scope">{profile.bio ? 'Community bio' : 'Global bio'}</span>
            <p>{profile.bio || profile.global?.bio}</p>
          </> : <p className="tb-muted">No bio shared.</p>}
        </section>
        {joined ? <section className="tc-profile-sheet-only tc-member-profile-about" aria-label="Community membership">
          <h4>Community member since</h4>
          <time dateTime={joined}>{memberDate.format(new Date(joined))}</time>
        </section> : null}
        {roles.length ? <div className="tc-member-profile-roles" aria-label="Community roles" role="group">
          <h4 className="tc-profile-sheet-only">Community roles</h4>
          {roles.map((role, index) =>
            <span key={role.id || index} style={role.color && /^#[0-9a-f]{6}$/i.test(role.color)
              ? { '--tc-profile-role-color': role.color } as CSSProperties : undefined}>{role.name}</span>)}
        </div> : null}
        {profile.global ? <Music key={member.id} scope="profile" owner={member.id} /> : null}
        <div className="tc-member-profile-actions">
          {own ? <>
            <Button onClick={beginEdit}>Edit community profile</Button>
            <Link className="ui-button ui-button--quiet tc-profile-sheet-only" to="/settings/profile" onClick={onClose}>Edit global profile</Link>
          </> : null}
          {!own && onMessage ? <Button disabled={busy} onClick={() => void message()}>{busy ? 'Opening…' : 'Message'}</Button> : null}
          {profile.global ? <Link to={'/users/' + encodeURIComponent(member.id)} onClick={onClose}>View global profile</Link> : null}
        </div>
      </div>
    </div>}
  </Dialog>;
}
