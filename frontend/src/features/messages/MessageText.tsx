import { Fragment, type ReactNode } from 'react';
import { EmojiText } from '../community/CommunityEmoji';
import { LinkedText } from './Embeds';

// A deliberately small text grammar. No HTML, images, user-supplied link
// destinations, or generated markup enter the DOM. URLs are still handled
// by the same validated link component as ordinary messages.
const FORMAT = /(```[^\n]*\n[\s\S]+?```|`[^`\n]+`|\*\*[^*\n]+?\*\*|~~[^~\n]+?~~|(?<!\S)\*[^*\n]+?\*(?!\w))/g;

function plain(text: string) { return <EmojiText text={text} />; }

export function MessageText({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(FORMAT)) {
    const [raw] = match;
    const at = match.index;
    if (at > end) nodes.push(<LinkedText renderPlain={plain} key={'text' + end} text={text.slice(end, at)} />);
    if (raw.startsWith('```')) {
      const firstLine = raw.indexOf('\n');
      nodes.push(<code key={at} className="tb-message-code-block">{raw.slice(firstLine + 1, -3).replace(/\n$/, '')}</code>);
    } else if (raw.startsWith('`')) {
      nodes.push(<code className="tb-message-code" key={at}>{raw.slice(1, -1)}</code>);
    } else if (raw.startsWith('**')) {
      nodes.push(<strong key={at}><LinkedText renderPlain={plain} text={raw.slice(2, -2)} /></strong>);
    } else if (raw.startsWith('~~')) {
      nodes.push(<del key={at}><LinkedText renderPlain={plain} text={raw.slice(2, -2)} /></del>);
    } else {
      nodes.push(<em key={at}><LinkedText renderPlain={plain} text={raw.slice(1, -1)} /></em>);
    }
    end = at + raw.length;
  }
  if (end < text.length) nodes.push(<LinkedText renderPlain={plain} key={'text' + end} text={text.slice(end)} />);
  return <Fragment>{nodes}</Fragment>;
}
