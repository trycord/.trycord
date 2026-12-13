import { useEffect, useState } from 'react';
import { Api } from '../../platform/api';

export interface MentionQuery { start: number; end: number; text: string }
export interface MentionChoice { id: string; username: string; display: string }

export function mentionAt(value: string, start: number, end = start): MentionQuery | null {
  if (start !== end) return null;
  const before = value.slice(0, start);
  const match = /(?:^|[\s([{>])(@([A-Za-z0-9_.]{0,32}))$/.exec(before);
  if (!match || (before.match(/`/g)?.length || 0) % 2 !== 0) return null;
  const suffix = value.slice(start).match(/^[A-Za-z0-9_.]*/)?.[0] || '';
  return { start: start - match[1]!.length, end: end + suffix.length, text: match[2]! };
}

export function insertMention(value: string, query: MentionQuery, handle: string) {
  const after = value.slice(query.end);
  const name = '@' + handle;
  const gap = !after || !/^\s|^[,;!?:)\]}]/.test(after) ? ' ' : '';
  return { value: value.slice(0, query.start) + name + gap + after, caret: query.start + name.length + gap.length };
}

export function useMentionChoices(serverId: string | undefined, query: string | undefined, viewerId: string | undefined) {
  const [results, setResults] = useState<{ serverId: string; choices: MentionChoice[] } | null>(null);
  const wantsRoster = !!query && !!serverId && results?.serverId !== serverId;
  useEffect(() => {
    if (!serverId || !wantsRoster) return;
    const controller = new AbortController();
    // Load the authorized roster, never the text the user is typing. Filtering
    // stays local even in an encrypted channel or before encryption is known.
    void Api.serverMembers(serverId, { limit: 150, signal: controller.signal }).then(page => {
      if (controller.signal.aborted) return;
      const choices = page.items.flatMap(row => {
        const username = row.username || '';
        if (!/^[A-Za-z0-9_.]{2,32}$/.test(username) || /^(everyone|here)$/i.test(username)) return [];
        return [{ id: row.id, username, display: row.nickname || row.displayName || row.display_name || username }];
      });
      setResults({ serverId, choices });
    }).catch(() => {
      if (!controller.signal.aborted) setResults({ serverId, choices: [] });
    });
    return () => controller.abort();
  }, [serverId, wantsRoster]);
  if (!query || !results || results.serverId !== serverId) return [];
  const needle = query.toLowerCase();
  return results.choices.filter(row => row.id !== viewerId &&
    (row.username.toLowerCase().includes(needle) || row.display.toLowerCase().includes(needle)))
    .sort((a, b) => Number(b.username.toLowerCase().startsWith(needle)) - Number(a.username.toLowerCase().startsWith(needle)))
    .slice(0, 7);
}
