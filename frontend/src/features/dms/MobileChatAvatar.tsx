import { lazy, Suspense, useEffect, useState } from 'react';
import { mediaUrl } from '../../platform/legacy';
import { session } from '../../platform/session';
import { useStore } from '../../platform/useStore';
import { Dialog } from '../../ui/overlays';
import '../profiles/profile-sheet.css';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { watchMobileDmWidth } from './mobileInbox';

const Profile = lazy(() => import('../../screens/ProfilePages').then(module => ({ default: module.Profile })));

export function MobileChatAvatar({ title, avatar, peer, group }: {
  title: string; avatar?: string | null; peer?: string; group?: boolean;
}) {
  const viewerId = useStore(session).user?.id;
  const [profileOpen, setProfileOpen] = useState(false);
  useEffect(() => { setProfileOpen(false); }, [peer]);
  useEffect(() => {
    if (!profileOpen) return;
    const narrow = window.matchMedia?.('(max-width: 900px)');
    if (narrow) return watchMobileDmWidth(narrow, matches => { if (!matches) setProfileOpen(false); });
  }, [profileOpen]);
  const [image, setImage] = useState<{ source: string; url: string } | null>(null);
  useEffect(() => {
    if (!avatar) return;
    let live = true;
    const narrow = window.matchMedia?.('(max-width: 900px)');
    if (!narrow) return;
    function read(matches: boolean) {
      if (!matches || !avatar) return;
      const source = avatar;
      void mediaUrl(source).then(url => {
        if (live && url) setImage({ source, url });
      }).catch(() => {});
    }
    read(narrow.matches);
    const stop = watchMobileDmWidth(narrow, read);
    return () => { live = false; stop(); };
  }, [avatar]);

  const face = <span className="tb-dm-chat-face" aria-hidden="true">
    {group ? <Icon name="users" size={18} /> : title.slice(0, 1).toUpperCase()}
    {image && image.source === avatar ? <img alt="" src={image.url} width="34" height="34"
      onError={() => setImage(null)} /> : null}
  </span>;
  const close = () => setProfileOpen(false);
  return peer ? <>
    <Link to={'/users/' + encodeURIComponent(peer)} className="tb-dm-chat-person"
      aria-label={'View ' + title + '’s profile'} aria-haspopup="dialog" onClick={event => {
        if (!viewerId || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey
          || !window.matchMedia?.('(max-width: 900px)').matches) return;
        event.preventDefault();
        setProfileOpen(true);
      }}>{face}</Link>
    {profileOpen && viewerId ? <Dialog open mobileProfile title="Member profile" onClose={close}>
      <Suspense fallback={<p role="status">Opening profile…</p>}>
        <Profile key={peer} userId={peer} viewerId={viewerId} onClose={close} />
      </Suspense>
    </Dialog> : null}
  </> : <span className="tb-dm-chat-person">{face}</span>;
}
