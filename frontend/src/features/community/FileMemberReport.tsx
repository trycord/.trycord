import type { ServerMember } from '../../platform/api';
import { ReportDialog } from '../reports/ReportDialog';
import { memberLabel } from './MemberManagement';

export function FileMemberReport({ server, member, close }: { server: string; member: ServerMember; close: () => void }) {
  return <ReportDialog target={{ serverId: server, targetType: 'user', targetId: member.id }}
    title={'Report ' + memberLabel(member)} close={close} />;
}
