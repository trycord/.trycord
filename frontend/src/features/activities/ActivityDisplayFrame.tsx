import type { ReactNode } from 'react';
import { useActivityFullscreen } from './useActivityFullscreen';
import './activity-display-frame.css';

export default function ActivityDisplayFrame({ title, children }: { title: string; children: ReactNode }) {
  const fullscreen = useActivityFullscreen();
  return <section className="tc-activity-display" ref={fullscreen.view} data-display={fullscreen.display}
    aria-label={title + ' game window'}>
    <header className="tc-activity-display-toolbar">
      <span>{title}</span>
      <button ref={fullscreen.control} type="button" onClick={() => void fullscreen.toggle()}>
        {fullscreen.display === 'embedded' ? 'Fullscreen' : fullscreen.display === 'expanded' ? 'Exit expanded view' : 'Exit fullscreen'}
      </button>
    </header>
    <div className="tc-activity-display-content">{children}</div>
  </section>;
}
