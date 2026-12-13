// The rebuild's first design-system layer: the pieces every ported screen
// shares. Small on purpose - each one is the accessible element it looks
// like, with the states (disabled, invalid, busy) built in rather than
// re-decided per screen.

import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

import { Icon } from './Icon';

type ButtonTone = 'primary' | 'quiet' | 'danger';

export function Button({
  tone = 'primary', className = '', type = 'button', ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: ButtonTone }) {
  return (
    <button
      type={type}
      className={'ui-button ui-button--' + tone + (className ? ' ' + className : '')}
      {...rest}
    />
  );
}

export function ContextAction({ icon, label, ...rest }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  icon: string;
  label: string;
}) {
  return <Button {...rest} className="tb-context-action" tone="quiet" title={label} aria-label={label}>
    <Icon name={icon} size={16} /><span className="tb-context-label">{label}</span>
  </Button>;
}

export function TextField({
  label, hint, error, id, ...rest
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  hint?: string;
  error?: string | null;
}) {
  const inputId = id ?? 'field-' + label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const noteId = inputId + '-note';
  return (
    <div className="ui-field">
      <label className="ui-field-label" htmlFor={inputId}>{label}</label>
      <input
        {...rest}
        id={inputId}
        className={'ui-input' + (rest.className ? ' ' + rest.className : '')}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? noteId : undefined}
      />
      {error
        ? <p className="ui-field-note ui-field-note--bad" id={noteId} role="alert">{error}</p>
        : hint ? <p className="ui-field-note" id={noteId}>{hint}</p> : null}
    </div>
  );
}

export function Switch({ checked, onChange, label, disabled }: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={'ui-switch' + (checked ? ' is-on' : '')}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="ui-switch-knob" aria-hidden="true" />
    </button>
  );
}

export function Card({ title, children, footer }: {
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <section className="ui-card">
      {title ? <h2 className="ui-card-title">{title}</h2> : null}
      <div className="ui-card-body">{children}</div>
      {footer ? <div className="ui-card-footer">{footer}</div> : null}
    </section>
  );
}

export function Notice({ tone = 'info', children }: {
  tone?: 'info' | 'good' | 'bad';
  children: ReactNode;
}) {
  return <p className={'ui-notice ui-notice--' + tone} role={tone === 'bad' ? 'alert' : 'status'}>{children}</p>;
}

export function Spinner({ label = 'Working' }: { label?: string }) {
  return <span className="ui-spinner" role="status" aria-label={label} />;
}
