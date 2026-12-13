import { ApiError } from '../../platform/api';
import type { EmberNoticeData } from '../../ui/EmberNotice';

type Operation = 'message' | 'attachment' | 'edit' | 'reply';

export function writeNotice(operation: Operation, failure: unknown, posted: boolean, postStarted: boolean): EmberNoticeData {
  const title = operation === 'edit' ? 'Edit not saved' : operation === 'reply' ? 'Reply not sent'
    : operation === 'attachment' ? 'Attachment not shared' : 'Message not sent';
  if (posted) return {
    title: operation === 'edit' ? 'Edit saved, but not refreshed here' : 'Sent, but not refreshed here',
    detail: 'The instance accepted it. Reopen this conversation to refresh the view.',
    tone: 'info',
  };

  const apiError = failure instanceof ApiError ? failure : null;
  const ambiguous = postStarted && (!apiError || apiError.status === 0 || apiError.status >= 500);
  if (ambiguous) return {
    title: operation === 'edit' ? 'Edit not confirmed' : 'Delivery not confirmed',
    detail: 'The instance did not confirm the change. Check the conversation before trying again.',
    tone: 'warning',
  };

  let detail = operation === 'attachment'
    ? 'The file was not shared. Check the file and select it again to retry.'
    : 'Your text is still here. Try again when you’re ready.';
  switch (apiError?.status) {
    case 0: detail = 'Trycord cannot reach the instance. Check your connection.'; break;
    case 400: {
      if (apiError.code === 'VALIDATION_ERROR') {
        const limit = /^(?:message must be (\d{1,6}) characters or fewer|message too long \(max (\d{1,6}) characters\))$/i.exec(apiError.message);
        detail = limit ? `This instance allows at most ${limit[1] || limit[2]} characters. Shorten your text and try again.`
          : 'The instance could not accept this content. Check it and try again.';
      } else if (apiError.code === 'BLOCKED_TERM') {
        detail = 'This community’s rules blocked the message. Edit your draft before trying again.';
      }
      break;
    }
    case 401: detail = 'Your session has ended. Sign in again before trying to send.'; break;
    case 403: detail = 'The instance declined this action. Check your conversation permissions and account status.'; break;
    case 404: detail = 'This conversation or message is no longer available to you.'; break;
    case 413: detail = operation === 'attachment' ? 'The file exceeds this instance’s upload limit.' : 'The content exceeds this instance’s size limit.'; break;
    case 415: detail = 'This instance does not allow that file type.'; break;
    case 429: {
      const wait = apiError.details as { waitSeconds?: unknown } | null;
      const after = Number(apiError.retryAfter || wait?.waitSeconds);
      detail = Number.isFinite(after) && after > 0
        ? `The instance is limiting requests. Wait at least ${Math.ceil(after)} seconds before trying again.`
        : 'The instance is limiting requests. Wait a moment before trying again.';
      break;
    }
  }
  return { title, detail, tone: 'warning' };
}

export function trackChatWrite(operation: Operation) {
  let postStarted = false;
  let posted = false;
  return {
    async post<T>(go: () => Promise<T>): Promise<T> {
      postStarted = true;
      const result = await go();
      posted = true;
      return result;
    },
    notice: (failure: unknown) => writeNotice(operation, failure, posted, postStarted),
    get confirmed() { return posted; },
  };
}
