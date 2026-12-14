import { useId, type ReactNode } from 'react';
import { Dialog } from '../../ui/overlays';
import { Button } from '../../ui/primitives';
import './relay-window.css';

export default function RelaySurface({title,description,children,onClose,standalone=false,closeLabel='Close'}:{
  title:string; description?:string; children:ReactNode; onClose:()=>void; standalone?:boolean; closeLabel?:string;
}) {
  const id=useId();
  if(!standalone)return <Dialog wide open title={title} description={description} onClose={onClose}>{children}</Dialog>;
  return <section className="tc-relay-window" aria-labelledby={id}>
    <header className="tc-relay-window-head">
      <div><p className="tb-kicker">Trycord Activities</p><h1 id={id}>{title}</h1></div>
      <Button tone="quiet" onClick={onClose}>{closeLabel}</Button>
    </header>
    {description ? <p className="tb-muted">{description}</p> : null}
    {children}
  </section>;
}
