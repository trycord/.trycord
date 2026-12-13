// One community's channel tree, read once and shared.
//
// The column, the channel page and anything that names a channel all need the
// same tree. Reading it per caller would be several requests and several
// chances to disagree, so it lives here: cached, one request in flight.

import { Api, type ChannelRow, type ChannelTree } from './api';

const cache = new Map<string, ChannelTree>();
const pending = new Map<string, Promise<ChannelTree>>();

export function cachedChannels(serverId: string): ChannelTree | null {
  return cache.get(serverId) || null;
}

export function channelById(serverId: string, channelId: string): ChannelRow | null {
  const tree = cachedChannels(serverId);
  return (tree?.channels || []).find((channel) => String(channel.id) === String(channelId)) || null;
}

export function loadChannels(serverId: string, force = false): Promise<ChannelTree> {
  const known = cache.get(serverId);
  if (!force && known) return Promise.resolve(known);
  const running = pending.get(serverId);
  if (running) return running;
  const run = Api.channels(serverId)
    .then((tree) => {
      cache.set(serverId, tree || {});
      return cache.get(serverId) as ChannelTree;
    })
    .finally(() => { pending.delete(serverId); });
  pending.set(serverId, run);
  return run;
}
