// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { WorkspaceFieldError, WorkspaceLayout, WorkspaceReadState, useWorkspaceAction } from '../../src/screens/WorkspaceLayout';

afterEach(cleanup);

it('shows known initial loading shapes only, then an empty message or actionable failure', () => {
  const view = render(<WorkspaceReadState waiting="Loading boards…" skeleton="cards" />);
  expect(view.getByRole('status').textContent).toBe('Loading boards…');
  expect(view.container.querySelector('.tw-skeleton')?.getAttribute('aria-hidden')).toBe('true');
  expect(view.container.querySelector('.tw-skeleton a, .tw-skeleton button')).toBeNull();

  view.rerender(<WorkspaceReadState empty="No boards here yet." skeleton="cards" />);
  expect(view.getByText('No boards here yet.')).toBeTruthy();
  expect(view.queryByRole('status')).toBeNull();
  view.rerender(<WorkspaceReadState waiting="Refreshing boards…" skeleton="cards" />);
  expect(view.container.querySelector('.tw-skeleton')).toBeNull();

  const retry = vi.fn();
  view.rerender(<WorkspaceReadState error="Board request timed out." retry={retry} />);
  expect(view.getByRole('alert').textContent).toContain('Board request timed out.');
  fireEvent.click(view.getByRole('button', { name: 'Try again' }));
  expect(retry).toHaveBeenCalledOnce();
});

it('keeps canonical workspace navigation and points the active area at the right community', () => {
  const view = render(<WorkspaceLayout server="release-room" area="polls" title="Team vote" summary="A poll." children={null} />);
  expect(view.getByRole('heading', { name: 'Team vote', level: 1 })).toBeTruthy();
  const navigation = within(view.getByRole('navigation', { name: 'Workspace pages' }));
  expect(navigation.getAllByRole('link')).toHaveLength(8);
  expect(navigation.getByRole('link', { name: 'Polls' }).getAttribute('aria-current')).toBe('page');
  expect(navigation.getByRole('link', { name: 'Polls' }).getAttribute('href')).toContain('/server/release-room/workspace/polls');
  expect(navigation.getByRole('link', { name: 'Community' }).getAttribute('href')).not.toContain('/workspace');
});

it('focuses an action failure and links back to the invalid field without losing the draft', async () => {
  function Form() {
    const action = useWorkspaceAction();
    return <form onSubmit={event => {
      event.preventDefault();
      void action.run(async () => { throw new WorkspaceFieldError('Enter an end time after the start time.', 'ends'); });
    }}>
      {action.feedback}
      <label>Ends <input id="ends" defaultValue="test" aria-invalid={action.invalid === 'ends' || undefined}
        aria-describedby={action.invalid === 'ends' ? 'ends-problem' : undefined} /></label>
      <button>Save event</button>
    </form>;
  }
  const view = render(<Form />);
  fireEvent.submit(view.getByRole('button', { name: 'Save event' }).closest('form')!);
  const summary = await view.findByRole('alert');
  await waitFor(() => expect(document.activeElement).toBe(summary));
  const field = view.getByRole('textbox', { name: 'Ends' }) as HTMLInputElement;
  expect(field.getAttribute('aria-invalid')).toBe('true');
  expect(document.getElementById(field.getAttribute('aria-describedby')!)?.textContent).toContain('after the start');
  fireEvent.click(within(summary).getByRole('link'));
  expect(document.activeElement).toBe(field);
  expect(field.value).toBe('test');
});
