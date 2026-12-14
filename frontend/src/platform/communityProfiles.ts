import type { ProfileDecoration } from './pagesApi';
import { request } from './api';

export interface CommunityProfile {
  userId: string;
  serverId: string;
  username: string;
  nickname: string | null;
  bio: string | null;
  global: { displayName: string; bio: string | null; avatarUrl: string | null; bannerUrl: string | null; statusText: string | null; profileTags?: string[]; profileBadges?: string[]; earnedBadges?: string[]; decoration?: ProfileDecoration } | null;
}
export interface CommunityProfileDraft { nickname: string | null; bio: string | null }
const path = (server: string, user: string) => '/api/servers/' + encodeURIComponent(server)
  + '/members/' + encodeURIComponent(user) + '/profile';

export const CommunityProfilesApi = {
  read: (server: string, user: string, signal?: AbortSignal) =>
    request<CommunityProfile>('GET', path(server, user), { signal }),
  save: (server: string, user: string, body: CommunityProfileDraft) =>
    request<CommunityProfile>('PUT', path(server, user), { body }),
};
