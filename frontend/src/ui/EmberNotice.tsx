import type { ReactNode } from 'react';
import { Icon } from './Icon';
import './ember-notice.css';

export interface EmberNoticeData {
  title: string;
  detail: string;
  tone?: 'warning' | 'info';
}

// Ember is application chrome, not an account, message, or chat participant.
// Keep the dismiss control out of the announcement's spoken content.
export function EmberNotice({ title, children, tone = 'info', label = 'Ember · System notice', onDismiss }: {
  title: string;
  children: ReactNode;
  tone?: 'warning' | 'info';
  label?: string;
  onDismiss?: () => void;
}) {
  return <div className={'tb-ember-notice tb-ember-notice--' + tone}>
    <span className="tb-ember-notice-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor"
        strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" focusable="false">
        <path d="M12 2.8c1 4.3 6.5 6.1 6.5 11.5a6.5 6.5 0 0 1-13 0c0-2.7 1.7-5 3.9-6.7.1 2.1 1 3.1 2 3.6 1.9-2.8 1.3-5.8.6-8.4Z" />
        <path d="M10 17c0 1.2.9 2.2 2 2.2s2-1 2-2.2c0-1.6-2-3-2-3s-2 1.4-2 3Z" />
      </svg>
    </span>
    <div className="tb-ember-notice-copy" role={tone === 'warning' ? 'alert' : 'status'} aria-atomic="true">
      <span className="tb-ember-notice-label">{label}</span>
      <strong>{title}</strong>
      <div className="tb-ember-notice-detail">{children}</div>
    </div>
    {onDismiss ? <button type="button" className="tb-ember-notice-dismiss" aria-label="Dismiss Ember notice"
      onClick={onDismiss}><Icon name="x" size={16} /></button> : null}
  </div>;
}
