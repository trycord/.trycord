import { describe, expect, it } from 'vitest';
import { topicLabel } from '../../src/features/community/ForumTopics';

describe('forum topic previews', () => {
  it('does not expose stored or shaped envelope bodies', () => {
    const envelope = JSON.stringify({ e2ee: 1, envelopes: [{ ciphertext: 'private' }] });
    expect(topicLabel({ id: 'm', content: envelope })).toBe('Encrypted topic');
    expect(topicLabel({ id: 'm', encrypted: true, content: 'private' })).toBe('Encrypted topic');
    expect(topicLabel({ id: 'm', content: '\u0000' + envelope })).toContain('e2ee');
  });

  it('cleans up plain notes without interpreting markup', () => {
    expect(topicLabel({ id: 'm', content: '  Lane \n <b>new</b>  ' })).toBe('Lane <b>new</b>');
    expect(topicLabel({ id: 'm', content: '  ' })).toBe('Topic with an attachment');
    expect(topicLabel({ id: 'm', content: 'x'.repeat(160) }).endsWith('…')).toBe(true);
  });
});
