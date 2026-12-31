// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type SessionUser } from '../../src/platform/api';
import { session } from '../../src/platform/session';
import { localInviteCode } from '../../src/features/messages/CommunityInviteCard';
import { MessageEmbeds } from '../../src/features/messages/Embeds';
const calls = vi.hoisted(() => ({ preview: vi.fn(), accept: vi.fn(), navigate: vi.fn(), loadPlaces: vi.fn(), mediaUrl: vi.fn() }));
vi.mock('../../src/platform/legacy', async original => ({ ...await original<typeof import('../../src/platform/legacy')>(), mediaUrl: calls.mediaUrl }));
vi.mock('../../src/platform/pagesApi', async original => ({ ...await original<typeof import('../../src/platform/pagesApi')>(), PagesApi: { invitePreview: calls.preview, acceptInvite: calls.accept } }));
vi.mock('../../src/platform/places', async original => ({ ...await original<typeof import('../../src/platform/places')>(), loadPlaces: calls.loadPlaces }));
vi.mock('../../src/platform/router', async original => ({ ...await original<typeof import('../../src/platform/router')>(), navigate: calls.navigate }));
const code = 'ABC-123';
const url = window.location.origin + '/invite/' + code;
const message = { id:'msg',content:url,embeds:[{kind:'invite' as const,status:'ok',url}] };
const answer = { invite:{code,state:'valid'}, server:{id:'s',name:'Example community',description:'Original culture',member_count:43,online_count:16,created_at:'2026-12-01',icon_url:'/api/servers/media/sv-icon',banner_url:'https://tracker.test/banner.png'} };
function signIn() { session.set({status:'signed-in',user:{id:'viewer'} as SessionUser,error:null}); }
afterEach(() => { cleanup(); session.set({status:'signed-out',user:null,error:null}); vi.resetAllMocks(); });

describe('community invite previews', () => {
  it('only accepts local, exact-origin links with well-formed codes', () => {
    expect(localInviteCode(url)).toBe(code);
    for (const wrong of ['https://other.example/invite/ABC-123',url+'?x=1',url+'/nested',window.location.origin+'/invite/a']) expect(localInviteCode(wrong)).toBeNull();
  });
  it('fetches once signed in, shows actual counts, only loads local identity and joins on click', async () => {
    signIn(); calls.preview.mockResolvedValue(answer); calls.mediaUrl.mockResolvedValue('blob:local-icon'); calls.accept.mockResolvedValue({serverId:'s'});
    render(<MessageEmbeds message={message} />);
    await screen.findByText('Example community'); expect(screen.getByText('43 members')).toBeTruthy(); expect(screen.getByText('16 online')).toBeTruthy();
    await waitFor(() => expect(calls.mediaUrl).toHaveBeenCalledWith('/api/servers/media/sv-icon'));
    expect(calls.mediaUrl).not.toHaveBeenCalledWith('https://tracker.test/banner.png');
    expect(calls.accept).not.toHaveBeenCalled(); fireEvent.click(screen.getByRole('button',{name:'Join community'}));
    await waitFor(() => expect(calls.navigate).toHaveBeenCalledWith('/server/s'));
    expect(calls.accept).toHaveBeenCalledOnce();
  });
  it('does not fetch when signed out, suppressed, encrypted, or edited away', () => {
    let view=render(<MessageEmbeds message={message}/>); expect(calls.preview).not.toHaveBeenCalled(); view.unmount(); signIn();
    for (const modified of [{...message,embeds:[]},{...message,encrypted:true},{...message,content:'gone'}]) { view=render(<MessageEmbeds message={modified}/>); expect(calls.preview).not.toHaveBeenCalled(); view.unmount(); }
  });
  it('does not render a closed invite and handles revocation at click time', async () => {
    signIn(); calls.preview.mockResolvedValueOnce({invite:{code,state:'expired'},server:answer.server});
    const view=render(<MessageEmbeds message={message}/>); await screen.findByText('Invite expired'); expect(screen.queryByText('Example community')).toBeNull(); view.unmount();
    calls.preview.mockResolvedValueOnce(answer); calls.mediaUrl.mockResolvedValue(null); calls.accept.mockRejectedValue(new ApiError('INVITE_REVOKED','revoked',400));
    render(<MessageEmbeds message={message}/>); fireEvent.click(await screen.findByRole('button',{name:'Join community'})); await screen.findByText('Invite revoked'); expect(screen.queryByText('Example community')).toBeNull(); expect(calls.navigate).not.toHaveBeenCalled();
  });
  it('clears private details on sign out', async () => {
    signIn(); calls.preview.mockResolvedValue(answer); calls.mediaUrl.mockResolvedValue(null);
    render(<MessageEmbeds message={message}/>); await screen.findByText('Example community');
    act(()=>session.set({status:'signed-out',user:null,error:null})); expect(screen.queryByText('Example community')).toBeNull();
  });
});
