import type { TemplateLayout } from '../../platform/communityTemplatesApi';

export const captions = { text: 'Text', forum: 'Forum', voice: 'Voice', stage: 'Stage' };

export function LayoutPreview({ layout }: { layout: TemplateLayout }) {
  const part = (category: number | null) => layout.channels.filter(channel => channel.category === category);
  const rows = [{ name: 'Uncategorised', channels: part(null) },
    ...layout.categories.map((row, index) => ({ name: row.name, channels: part(index) }))];
  return <div className="tb-stack">
    {rows.filter((row, index) => index > 0 || row.channels.length).map((row, index) => <section key={index} className="tp-result-body">
      <strong>{row.name}</strong>
      <ul className="tp-result-list">
        {row.channels.map((channel, index) => <li className="tp-result" key={index}>
          <span>{channel.name}</span><span className="tp-meta">{captions[channel.type]}</span>
        </li>)}
      </ul>
    </section>)}
  </div>;
}
