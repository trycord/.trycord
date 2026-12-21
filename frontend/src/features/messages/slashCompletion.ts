import { useEffect, useState } from 'react';
import { Api, type ChannelSlashCommand } from '../../platform/api';
import { backendUrl } from '../../platform/config';

export function slashPrefix(draft: string, selection: [number, number] | null): string | null {
  if (!selection || selection[0] !== draft.length || selection[1] !== draft.length) return null;
  if (!/^\/[a-z\d][a-z\d_-]{0,31}$/i.test(draft) && draft !== '/') return null;
  return draft.slice(1).toLowerCase();
}

export function slashInsertion(command: ChannelSlashCommand): string {
  const required = command.options.find(option => option.required);
  return '/' + command.name + ' ' + (required ? required.name + '=' : '');
}

export function useSlashChoices(channelId: string | undefined, viewerId: string | undefined, prefix: string | null) {
  const scope = channelId && viewerId ? JSON.stringify([backendUrl(), channelId, viewerId]) : null;
  const enabled = prefix !== null && scope !== null;
  const [catalog, setCatalog] = useState<{ scope: string; commands: ChannelSlashCommand[] } | null>(null);
  useEffect(() => {
    setCatalog(null);
    if (!enabled || !scope || !channelId) return;
    const controller = new AbortController();
    Api.channelSlashCommands(channelId, controller.signal).then(result => {
      if (!controller.signal.aborted && Array.isArray(result?.commands)) {
        setCatalog({ scope, commands: result.commands });
      }
    }).catch(() => { /* An older backend or a denied catalog leaves typing unchanged. */ });
    return () => controller.abort();
  }, [scope, channelId, enabled]);
  if (prefix === null || !catalog || catalog.scope !== scope) return [];
  return catalog.commands.filter(command => command.name.startsWith(prefix)).slice(0, 8);
}
