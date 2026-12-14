import { expect, it } from 'vitest';
import { attachmentShare } from '../../src/features/messages/AttachmentShare';

it('cancellation remains effective after an upload finishes', () => {
  const share = attachmentShare();
  expect(share.cancel()).toBe(true);
  expect(share.beginPost()).toBe(false);
  expect(share.cancelled).toBe(true);
});

it('does not claim to cancel or retry an in-flight message POST', () => {
  const share = attachmentShare();
  expect(share.beginPost()).toBe(true);
  expect(share.cancel()).toBe(false);
  expect(share.beginPost()).toBe(false);
});
