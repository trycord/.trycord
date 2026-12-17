import { useEffect, useState } from 'react';
import { mediaUrl } from '../../platform/legacy';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';

export function ChatAvatar({ title, avatar, peer, group }: {
  title: string; avatar?: string | null; peer?: string; group?: boolean;
}) {
  const [image, setImage] = useState<{ source: string; url: string } | null>(null);
  useEffect(() => {
    if (!avatar) return;
    let live = true;
    void mediaUrl(avatar).then(url => {
      if (live && url) setImage({ source: avatar, url });
    }).catch(() => {});
    return () => { live = false; };
  }, [avatar]);

  const face = <span className="tb-dm-chat-face" aria-hidden="true">
    {group ? <Icon name="users" size={18} /> : title.slice(0, 1).toUpperCase()}
    {image && image.source === avatar ? <img alt="" src={image.url} width="34" height="34"
      onError={() => setImage(null)} /> : null}
  </span>;
  return peer ? <Link to={'/users/' + encodeURIComponent(peer)} className="tb-dm-chat-person"
    aria-label={'View ' + title + '’s profile'}>{face}</Link>
    : <span className="tb-dm-chat-person">{face}</span>;
}
