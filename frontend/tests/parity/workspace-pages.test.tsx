// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../src/platform/legacy', () => ({
  createIcon: () => document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
  syncLegacyAccount: vi.fn(),
}));

import { workspaceRoute, visibleInWorkspace, safeWorkspaceLink, type Poll, type Space } from '../../src/platform/workspaceApi';
import { DocumentContent } from '../../src/screens/WorkspaceDocuments';
import { localEventInstant } from '../../src/screens/WorkspaceEvents';
import { pollIsOpen } from '../../src/screens/WorkspacePolls';

afterEach(cleanup);
describe('workspace resources', () => {
  it('uses the existing singular item routes and encodes the ids', () => {
    expect(workspaceRoute('s/1', 'documents', 'a?b')).toBe('/server/s%2F1/workspace/document/a%3Fb');
    expect(workspaceRoute('s1', 'events')).toBe('/server/s1/workspace/events');
    expect(workspaceRoute('s1', 'spaces', 'space1')).toBe('/server/s1/workspace/space/space1');
  });
  it('shows only resources in visible spaces, or ones outside a space', () => {
    const spaces: Space[] = [{ id: 'public', name: 'Visible', items: [] }];
    expect(visibleInWorkspace({ spaceId: 'private' }, spaces)).toBe(false);
    expect(visibleInWorkspace({ spaceId: 'public' }, spaces)).toBe(true);
    expect(visibleInWorkspace({ spaceId: null }, spaces)).toBe(true);
  });
  it('allows supported safe links but rejects unsupported or misleading URLs', () => {
    expect(safeWorkspaceLink('/help')).toBe('/help');
    expect(safeWorkspaceLink('https://example.test/docs')).toBe('https://example.test/docs');
    expect(safeWorkspaceLink('mailto:user@example.test')).toBe('mailto:user@example.test');
    expect(safeWorkspaceLink('//example.test/')).toBe(null);
    expect(safeWorkspaceLink('data:text/plain,example')).toBe(null);
    expect(safeWorkspaceLink('https://user@example.test/')).toBe(null);
  });
  it('renders documents as text and does not request image content on open', () => {
    render(<DocumentContent blocks={[
      { type: 'heading', level: 2, text: 'Plan' }, { type: 'paragraph', text: '<em>plain text</em>' },
      { type: 'image', src: 'https://example.test/notes.png', alt: 'Notes' },
      { type: 'link', href: 'data:text/plain,example', text: 'Unavailable link' },
      { type: 'table', headers: ['Subject'], rows: [['Notes']] },
    ]} />);
    expect(screen.getByRole('heading', { name: 'Plan' })).toBeTruthy();
    expect(screen.getByText('<em>plain text</em>')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open image: Notes' }).getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.queryByRole('link', { name: 'Unavailable link' })).toBeNull();
    expect(screen.getByRole('table')).toBeTruthy();
  });
  it('does not silently normalize an invalid local calendar date', () => {
    expect(() => localEventInstant('2026-02-31T12:31')).toThrow();
    expect(() => localEventInstant('')).toThrow();
    expect(localEventInstant('2026-11-07T12:00')).toBe(new Date('2026-11-07T12:00').toISOString());
  });
  it('respects opening and closing times and the recorded closed status', () => {
    const base: Poll = {
      id: 'p', question: 'Choose', scoring: 'ranked', status: 'open', createdBy: 'u',
      isAnonymous: true, eligibility: 'members', allowsMultiple: false, maxChoices: 1,
      opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-02-01T00:00:00Z',
    };
    expect(pollIsOpen(base, Date.parse('2026-11-01T00:00:00Z'))).toBe(false);
    expect(pollIsOpen(base, Date.parse('2027-01-02T00:00:00Z'))).toBe(true);
    expect(pollIsOpen(base, Date.parse('2027-02-01T00:00:00Z'))).toBe(false);
    expect(pollIsOpen({ ...base, status: 'closed' }, Date.parse('2027-01-02T00:00:00Z'))).toBe(false);
  });
});
