import { useId, useState, type ComponentProps } from 'react';
import { Button, TextField } from '../ui/primitives';
import './auth-password-field.css';

export function AuthPasswordField({ label, ...props }: Omit<ComponentProps<typeof TextField>, 'type' | 'id'>) {
  const id = useId();
  const [shown, setShown] = useState(false);
  return <div className="tc-password-field">
    <TextField {...props} id={id} label={label} type={shown ? 'text' : 'password'}
      autoCapitalize="off" autoCorrect="off" spellCheck={false} />
    <Button className="tc-password-toggle" tone="quiet" aria-controls={id}
      aria-label={(shown ? 'Hide ' : 'Show ') + label.toLowerCase()}
      disabled={props.disabled} onClick={() => setShown(value => !value)}>
      {shown ? 'Hide' : 'Show'}
    </Button>
  </div>;
}
