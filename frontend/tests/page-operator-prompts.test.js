import test from 'node:test';
import assert from 'node:assert/strict';
import { pageOperatorPrompts } from '../js/features/pageOperatorPrompts.js';

test('policy publication flags remaining placeholders without deleting prose', () => {
  const blocks = [
    { type: 'paragraph', text: 'Write to OPERATOR: your contact address.' },
    { type: 'note', text: '[b]Legal review required before publication.[/b] Setup instructions.' },
    { type: 'list', items: ['Support', 'OPERATOR: retention period'] },
    { type: 'code', text: 'OPERATOR: Example label in code' },
    { type: 'paragraph', text: 'The operator is Ember Test Cooperative.' },
    { type: 'paragraph', text: 'Operator: Example Real Name' },
  ];
  const original = JSON.stringify(blocks);
  assert.deepEqual(pageOperatorPrompts(blocks), [1, 2, 3]);
  assert.equal(JSON.stringify(blocks), original);
});
