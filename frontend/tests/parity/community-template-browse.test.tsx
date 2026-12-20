// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommunityTemplateMarket } from '../../src/features/community/CommunityTemplateMarket';
import { ApiError } from '../../src/platform/api';
import { communityTemplatesApi, type ListedTemplate } from '../../src/platform/communityTemplatesApi';

const listing: ListedTemplate = {
  id: 'public-fixture',
  publishedAt: '2026-12-20T11:00:00Z',
  document: {
    format: 'trycord-community-template', version: 1, title: 'Weekend Makers',
    summary: 'Plan an indie project.',
    layout: { categories: [], channels: [{ name: 'general', type: 'text', category: null }] },
  },
};

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('describes the shown page and returns to a usable search after no matches', async () => {
  const list = vi.spyOn(communityTemplatesApi, 'list').mockImplementation(async (q, page) => ({
    page, items: q ? [] : [listing], hasMore: !q && page === 1,
  }));
  render(<CommunityTemplateMarket signedIn={false} />);
  expect(await screen.findByText('Showing 1 template on page 1.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Showing 1 template on page 2.')).toBeTruthy();

  const search = screen.getByRole<HTMLInputElement>('searchbox', { name: 'Find a template' });
  fireEvent.change(search, { target: { value: '  Orchestra  ' } });
  fireEvent.submit(screen.getByRole('search', { name: 'Template search' }));
  expect(await screen.findByText('No matching templates')).toBeTruthy();
  expect(screen.getByText('Orchestra')).toBeTruthy();
  expect(list.mock.calls.at(-1)?.slice(0, 2)).toEqual(['Orchestra', 1]);
  expect(screen.queryByText('Showing 1 template on page 2.')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Show all templates' }));
  expect(await screen.findByText('Showing 1 template on page 1.')).toBeTruthy();
  expect(list.mock.calls.at(-1)?.slice(0, 2)).toEqual(['', 1]);
  expect(search.value).toBe('');
  expect(document.activeElement).toBe(search);
});

it('offers private creation only to signed-in readers when the public catalog is empty', async () => {
  vi.spyOn(communityTemplatesApi, 'list').mockResolvedValue({ page: 1, items: [], hasMore: false });
  const result = render(<CommunityTemplateMarket signedIn={false} />);
  expect(await screen.findByText('No templates published yet')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Build a private layout' })).toBeNull();
  result.rerender(<CommunityTemplateMarket signedIn />);
  expect(screen.getByRole('button', { name: 'Build a private layout' })).toBeTruthy();
});

it('does not misrepresent a disabled or failed marketplace as an empty catalog', async () => {
  const listingCall = vi.spyOn(communityTemplatesApi, 'list').mockRejectedValue(new ApiError('FEATURE_DISABLED', 'Disabled', 403));
  const result = render(<CommunityTemplateMarket signedIn />);
  expect(await screen.findByText('Public templates are disabled on this instance.')).toBeTruthy();
  expect(screen.queryByText('No templates published yet')).toBeNull();
  expect(screen.getByRole('button', { name: 'Build a layout' })).toBeTruthy();
  expect(screen.queryByRole('search')).toBeNull();

  result.unmount();
  listingCall.mockRejectedValue(new ApiError('REQUEST_FAILED', 'Templates are unavailable.'));
  render(<CommunityTemplateMarket signedIn={false} />);
  expect(await screen.findByText('Templates are unavailable.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  expect(screen.queryByText('No templates published yet')).toBeNull();
});
