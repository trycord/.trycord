export const SUPPORT_TICKETS_PATH = '/support/tickets';
const ACTION_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function appealActionId(value: unknown): string {
  return typeof value === 'string' && ACTION_ID.test(value) ? value : '';
}

export function appealTicketPath(value: unknown): string {
  const id = appealActionId(value);
  return SUPPORT_TICKETS_PATH + (id ? '#appeal=' + encodeURIComponent(id) : '');
}

export function actionInAppealFragment(hash: string): string {
  if (!hash.startsWith('#appeal=')) return '';
  return appealActionId(new URLSearchParams(hash.slice(1)).get('appeal'));
}
