import { Button } from '../../ui/primitives';
import { EmberNotice } from '../../ui/EmberNotice';
import './history-placeholder.css';

const groups = [
  ['78%', '43%'],
  ['91%'],
  ['54%', '68%', '36%'],
  ['71%', '48%'],
];

export function HistoryPlaceholder({ label, error, onRetry }: { label: string; error: string | null; onRetry: () => void }) {
  if (error) return <EmberNotice title="Messages couldn’t load" tone="warning">
    {error} <Button tone="quiet" onClick={onRetry}>Retry history</Button>
  </EmberNotice>;

  return <div className="tb-history-placeholder">
    <span className="tb-history-reading" role="status">{label}</span>
    <div className="tb-history-shapes" aria-hidden="true">
      {groups.map((lines, index) => <div className="tb-history-shape" key={index}>
        <span className="tb-history-avatar-shape" />
        <div className="tb-history-body-shape">
          <div className="tb-history-header-shape"><i /><i /></div>
          {lines.map(width => <i key={width} style={{ width }} />)}
        </div>
      </div>)}
    </div>
  </div>;
}
