import type { ReactNode } from 'react';
import './aether-game-stage.css';

/**
 * Game-owned presentation surface. HUD and modal layers never take layout space
 * from the renderer. Games own their screens, state, art, and naming.
 */
export function AetherGameStage({ title, className, scene, hud, screen, onEscape }: {
  title: string; className?: string; scene?: ReactNode; hud?: ReactNode; screen?: ReactNode; onEscape?: () => void;
}) {
  const blocked = screen != null;
  return <section className={['tc-aether-stage', className].filter(Boolean).join(' ')}
    aria-label={title} data-screen={blocked ? 'menu' : 'play'} onKeyDown={event=>{
      if(event.key==='Escape'&&onEscape&&!event.defaultPrevented&&!event.nativeEvent.isComposing){
        event.preventDefault();event.stopPropagation();onEscape();
      }
    }}>
    <div className="tc-aether-stage-scene" data-aether-layer="scene" inert={blocked}>{scene}</div>
    {hud != null ? <div className="tc-aether-stage-hud" data-aether-layer="hud" inert={blocked}>{hud}</div> : null}
    {blocked ? <div className="tc-aether-stage-screen" data-aether-layer="screen">{screen}</div> : null}
  </section>;
}

export function AetherGameBoot({title}:{title:string}) {
  return <AetherGameStage title={title+' startup'} screen={
    <div className="tc-aether-boot" role="status"><strong>{title}</strong><span>Opening game…</span></div>
  } />;
}
