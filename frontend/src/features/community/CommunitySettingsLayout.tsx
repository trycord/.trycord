import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { Link } from '../../ui/Link';
import { PagesApi, communityRoute } from '../../platform/pagesApi';
import type { ServerSummary } from '../../platform/api';
import { mediaUrl } from '../../platform/legacy';
import { places } from '../../platform/places';
import { useStore } from '../../platform/useStore';
import { LoadState, useRead } from '../../screens/PageDirectory';
import { WinterCommunityGlass } from './WinterCommunityGlass';
import { hasGrant } from './RoleEditor';
import './community-settings.css';

const groups = [
  { title: 'Community', pages: [
    { key: 'overview', name: 'Community profile', icon: 'settings' },
    { key: 'branding', name: 'Icon & banner', icon: 'image', grants: ['MANAGE_SERVER'] },
    { key: 'emojis', name: 'Custom emojis', icon: 'smile', grants: ['MANAGE_SERVER'] },
    { key: 'onboarding', name: 'Getting started', icon: 'book', grants: ['MANAGE_SERVER'] },
  ] },
  { title: 'People & structure', pages: [
    { key: 'members', name: 'Members', icon: 'users' },
    { key: 'roles', name: 'Roles', icon: 'shield' },
    { key: 'channels', name: 'Channels', icon: 'hash' },
    { key: 'categories', name: 'Categories', icon: 'folder' },
    { key: 'invites', name: 'Invites', icon: 'link', grants: ['MANAGE_INVITES'] },
  ] },
  { title: 'Resources', pages: [
    { key: 'memory', name: 'Community memory', icon: 'bookmark' },
  ] },
  { title: 'Safety', pages: [
    { key: 'blocked-terms', name: 'Blocked terms', icon: 'shield', grants: ['MANAGE_SERVER'] },
  ] },
] as const;

export function communitySettingsHref(server: string, page = 'overview') {
  return communityRoute(server) + '/settings' + (page === 'overview' ? '' : '/' + page);
}

export function CommunitySettingsLayout({ serverId, selected, children }: {
  serverId: string; selected: string; children: ReactNode;
}) {
  const section = useRead((signal) => PagesApi.community(serverId, signal), [serverId]);
  const placeState = useStore(places);
  const known = placeState.servers.find(item => item.id === (section.data?.id || serverId));
  const home = communityRoute(serverId);
  const title = groups.flatMap(({ pages }) => [...pages]).find(page => page.key === selected)?.name || 'Community settings';
  const editor = useRef<HTMLElement>(null);
  const previous = useRef(selected);
  useEffect(() => {
    if (previous.current === selected) return;
    previous.current = selected;
    editor.current?.focus();
  }, [selected]);
  const navigation = (close?: () => void) => <nav aria-label="Community settings sections" className="tc-settings-navigation">
    {groups.map(group => {
      const pages = group.pages.filter(page => !('grants' in page) || page.grants.some(grant => hasGrant(section.data, grant)));
      return pages.length ? <div className="tc-settings-nav-group" key={group.title}>
        <h2>{group.title}</h2>
        {pages.map(page => <Link key={page.key} to={communitySettingsHref(serverId, page.key)} onClick={event => {
          if (event.button === 0 && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
            close?.();
            if (page.key === selected) editor.current?.focus();
          }
        }}
          aria-current={page.key === selected ? 'page' : undefined}>
          <Icon name={page.icon} size={15} />{page.name}
        </Link>)}
      </div> : null;
    })}
  </nav>;
  const [disclosure, setDisclosure] = useState(false);
  return <div className="tc-server-settings">
    <button className="tc-settings-skip ui-button" type="button" onClick={() => editor.current?.focus()}>Skip to settings editor</button>
    <aside className="tc-settings-sidebar">
      <Link to={home} className="tc-settings-back"><Icon name="chevron-left" size={16} /> Back to community</Link>
      <div className="tc-settings-sidebar-title">
        <p>Community settings</p><strong>{known?.name || section.data?.name || 'Trycord'}</strong>
      </div>
      {section.error ? <LoadState error={section.error} retry={section.retry} /> : null}
      <div className="tc-settings-desktop-navigation">{navigation()}</div>
      <details className="tc-settings-mobile-navigation" open={disclosure}
        onToggle={event => setDisclosure(event.currentTarget.open)}>
        <summary><span><small>Settings sections</small><strong>{title}</strong></span><Icon name="chevron-down" size={16} /></summary>
        {navigation(() => setDisclosure(false))}
      </details>
    </aside>
    <main ref={editor} tabIndex={-1} className="tc-settings-main" aria-label={title + ' settings editor'}>{children}</main>
  </div>;
}

export interface CommunityPreviewDraft { name: string; description: string; isPublic?: boolean; discoverable?: boolean; winterDecorations2026?: boolean }

function useMedia(address?: string | null) {
  const [load, setLoad] = useState<{ source: string; url: string } | null>(null);
  useEffect(() => {
    if (!address) return;
    let active = true;
    void mediaUrl(address).then(url => {
      if (active && url) setLoad({ source: address, url });
    }).catch(() => {});
    return () => { active = false; };
  }, [address]);
  return load?.source === address ? load?.url || undefined : undefined;
}

export function CommunityProfilePreview({ community, draft, editable }: {
  community: ServerSummary; draft: CommunityPreviewDraft; editable?: boolean;
}) {
  const banner = useMedia(community.banner_url);
  const icon = useMedia(community.icon_url);
  const name = draft.name.trim() || 'Unnamed community';
  return <aside className="tc-settings-preview" aria-label="Live community preview">
    <div className="tc-settings-preview-title"><Icon name="eye" size={16} /><strong>Community preview</strong></div>
    <article className="tc-preview-card">
      <div className="tc-preview-cover">{banner ? <img src={banner} alt="" /> : null}<WinterCommunityGlass enabled={draft.winterDecorations2026 ?? community.winter_decorations_2026} preview={editable} /></div>
      <div className="tc-preview-body">
        <span className="tc-preview-mark" aria-hidden="true">{icon ? <img src={icon} alt="" /> : [...name][0]?.toUpperCase()}</span>
        <h2>{name}</h2>
        {draft.description.trim() ? <p>{draft.description.trim()}</p> : <p className="tc-preview-empty">No description yet.</p>}
        <div className="tc-preview-metadata">
          {typeof draft.isPublic === 'boolean' ? <span>{draft.isPublic ? 'Public community' : 'Private community'}</span> : null}
          {draft.isPublic && draft.discoverable ? <span>Listed in Discover</span> : null}
          {typeof community.member_count === 'number' ? <span>{community.member_count} {community.member_count === 1 ? 'member' : 'members'}</span> : null}
        </div>
      </div>
    </article>
    {editable ? <p className="tc-preview-explainer">Preview updates as you edit. Changes only take effect when saved.</p> : null}
  </aside>;
}
