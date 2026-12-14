import type { RelayAudioBus, useRelayAudio } from './relayAudio';

const layers: readonly [RelayAudioBus, string][] = [
  ['effects', 'Effects'], ['environment', 'Environment'], ['music', 'Music'], ['interface', 'Interface'],
];

function Volume({ title, value, disabled, onChange }: { title: string; value: number; disabled: boolean; onChange: (value: number) => void }) {
  const percent = Math.round(value * 100);
  return <label className="tc-game-setting-toggle">{title}
    <input type="range" min="0" max="100" step="5" aria-label={title} aria-valuetext={percent + '%'}
      disabled={disabled} value={percent} onChange={event => onChange(event.currentTarget.valueAsNumber / 100)} />
    <output aria-hidden="true">{percent}%</output>
  </label>;
}

export default function RelayAudioSettings({ sound }: { sound: ReturnType<typeof useRelayAudio> }) {
  return <>
    <label className="tc-game-setting-toggle"><input type="checkbox" checked={sound.enabled}
      onChange={event => sound.choose(event.currentTarget.checked)} /> Game sounds</label>
    <Volume title="Master volume" value={sound.volume} disabled={!sound.enabled} onChange={sound.adjust} />
    {layers.map(([layer, title]) => <Volume key={layer} title={title} value={sound.mix[layer]} disabled={!sound.enabled}
      onChange={value => sound.adjustMix(layer, value)} />)}
    <button className="tc-game-menu-action" type="button" disabled={!sound.enabled || sound.volume === 0 || sound.mix.effects === 0}
      onClick={() => sound.audio.unlock('confirm')}>Test sound</button>
  </>;
}
