// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CommunityTemplateMarket } from '../../src/features/community/CommunityTemplateMarket';
import { communityTemplatesApi, type TemplateDocument } from '../../src/platform/communityTemplatesApi';
import { navigate } from '../../src/platform/router';

vi.mock('../../src/platform/places', () => ({ loadPlaces: vi.fn() }));
vi.mock('../../src/platform/router', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/platform/router')>(), navigate: vi.fn(),
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('keeps build and import actions unavailable to signed-out visitors', () => {
  vi.spyOn(communityTemplatesApi, 'list').mockResolvedValue({ page: 1, items: [], hasMore: false });
  render(<CommunityTemplateMarket signedIn={false} />);
  expect(screen.queryByRole('button', { name: 'Build a layout' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Import template JSON' })).toBeNull();
});

it('preserves stable channel assignments across category reordering, then creates only from an explicitly confirmed review', async () => {
  vi.spyOn(communityTemplatesApi, 'list').mockResolvedValue({ page: 1, items: [], hasMore: false });
  const preview = vi.spyOn(communityTemplatesApi, 'previewImport').mockImplementation(async raw => ({
    document: JSON.parse(raw) as TemplateDocument, fingerprint: 'fixture-preview',
  }));
  const create = vi.spyOn(communityTemplatesApi, 'importFile').mockResolvedValue({ serverId: 'private-test' });
  const publish = vi.spyOn(communityTemplatesApi, 'publish');
  render(<CommunityTemplateMarket signedIn />);
  fireEvent.click(screen.getByRole('button', { name: 'Build a layout' }));
  const d = within(screen.getByRole('dialog'));
  fireEvent.change(d.getByLabelText('New community name'), { target: { value: 'Design Lab' } });
  for (const [index, title] of ['Planning', 'Release'].entries()) {
    fireEvent.click(d.getByRole('button', { name: 'Add category' }));
    fireEvent.change(d.getAllByLabelText('Category name')[index]!, { target: { value: title } });
  }
  const planning = within(d.getByRole('region', { name: 'Planning' }));
  fireEvent.click(planning.getByRole('button', { name: 'Add channel' }));
  fireEvent.change(planning.getByLabelText('Channel name'), { target: { value: 'Review' } });
  fireEvent.change(planning.getByLabelText('Channel type'), { target: { value: 'voice' } });
  // Release moves ahead of Planning without stealing Review's assignment.
  fireEvent.click(d.getByRole('button', { name: 'Move category Release up' }));
  fireEvent.click(d.getByRole('button', { name: 'Review layout' }));
  await d.findByRole('region', { name: 'Validated layout' });
  expect(create).not.toHaveBeenCalled();
  expect(d.getByRole<HTMLButtonElement>('button', { name: 'Create private community' }).disabled).toBe(true);
  const first = preview.mock.calls[0]![0];
  expect(JSON.parse(first).layout).toEqual({ categories: [{name:'Release'}, {name:'Planning'}],
    channels: [{name:'general',type:'text',category:null}, {name:'Review',type:'voice',category:1}] });

  fireEvent.click(d.getByRole('button', { name: 'Back to editing' }));
  const planningAgain = within(d.getByRole('region', { name: 'Planning' }));
  const releaseOption = within(planningAgain.getByLabelText('Channel category')).getByRole<HTMLOptionElement>('option', { name: 'Release' });
  fireEvent.change(planningAgain.getByLabelText('Channel category'), { target: { value: releaseOption.value } });
  fireEvent.click(d.getByRole('button', { name: 'Review layout' }));
  await d.findByRole('region', { name: 'Validated layout' });
  const revised = preview.mock.calls[1]![0];
  expect(JSON.parse(revised).layout.channels[1].category).toBe(0);
  expect(create).not.toHaveBeenCalled();
  fireEvent.click(d.getByRole('checkbox', { name: 'Create a separate private, unlisted community.' }));
  fireEvent.click(d.getByRole('button', { name: 'Create private community' }));
  await waitFor(() => expect(navigate).toHaveBeenCalled());
  expect(create).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith({raw: revised, fingerprint: 'fixture-preview', name:'Design Lab'});
  expect(publish).not.toHaveBeenCalled();
});
