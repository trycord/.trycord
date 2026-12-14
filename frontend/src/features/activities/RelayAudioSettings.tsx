import type { useRelayAudio } from './relayAudio';

export default function RelayAudioSettings({sound}:{sound:ReturnType<typeof useRelayAudio>}){
  return <>
    <label className="tc-game-setting-toggle"><input type="checkbox" checked={sound.enabled}
      onChange={event=>sound.choose(event.currentTarget.checked)}/> Game sounds</label>
    <label className="tc-game-setting-toggle">Volume <input type="range" min="0" max="100" step="5"
      disabled={!sound.enabled} value={Math.round(sound.volume*100)} onChange={event=>sound.adjust(Number(event.currentTarget.value)/100)}/>
      <output>{Math.round(sound.volume*100)}%</output></label>
    <button className="tc-game-menu-action" type="button" disabled={!sound.enabled||sound.volume===0}
      onClick={()=>sound.audio.unlock('confirm')}>Test sound</button>
  </>;
}
