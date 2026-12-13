import { ApiError, request } from './api';
import { abortDeadline } from './abortDeadline';
import { backendUrl } from './config';
import { communityRoute } from './pagesApi';
import { readToken } from './token';

export interface WorkspaceFile {
  id: string;
  serverId: string;
  name: string;
  mime: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
}

const files = (server: string) => '/api/servers/' + encodeURIComponent(server) + '/files';
const byId = (server: string, file: string) => files(server) + '/' + encodeURIComponent(file);

export function fileLibraryRoute(server: string, file?: string) {
  return communityRoute(server) + '/workspace/' + (file ? 'file/' + encodeURIComponent(file) : 'files');
}

export function fileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return 'Size not reported';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 102.4) / 10 + ' KB';
  return Math.round(bytes / (1024 * 102.4)) / 10 + ' MB';
}

export function downloadFilename(suggested: string): string {
  const clean = suggested.replace(/[\x00-\x1f\x7f/\\]/g, '_').trim().slice(0, 180);
  return !clean || clean === '.' || clean === '..' ? 'workspace-file' : clean;
}

async function download(server: string, id: string, signal?: AbortSignal): Promise<Blob> {
  const origin = backendUrl().replace(/\/+$/, '');
  const token = readToken(origin);
  if (!token) throw new ApiError('AUTH_REQUIRED', 'Sign in again before downloading this file.', 401);
  // Only the configured instance receives the bearer. Neither the file row's
  // suggested URL nor a redirect can change where the request goes.
  const deadline = abortDeadline(90_000, signal);
  try {
    let response: Response;
    try {
      response = await fetch(origin + byId(server, id) + '/download', {
        headers: { Authorization: 'Bearer ' + token, Accept: '*/*' },
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        signal: deadline.signal,
      });
    } catch {
      throw new ApiError('DOWNLOAD_UNAVAILABLE', 'The file could not be downloaded. Check your connection and try again.', 0);
    }
    if (!response.ok) {
      const json: { error?: { code?: string; message?: string } } | null = await response.json().catch(() => null);
      throw new ApiError(json?.error?.code || 'DOWNLOAD_UNAVAILABLE',
        json?.error?.message || 'The instance did not make this file available.', response.status);
    }
    if (/^(text\/html|application\/json)\b/i.test(response.headers.get('Content-Type') || '')
        && !response.headers.get('Content-Disposition')) {
      // Do not save an SPA or sign-in fallback as a file.
      throw new ApiError('DOWNLOAD_UNAVAILABLE', 'The instance did not return a file to download.', response.status);
    }
    try {
      const blob = await response.blob();
      return blob.slice(0, blob.size, 'application/octet-stream');
    } catch {
      throw new ApiError('DOWNLOAD_UNAVAILABLE', 'The download stopped before the file was ready. Try again.', 0);
    }
  } finally {
    deadline.close();
  }
}

export const WorkspaceFilesApi = {
  list: (server: string, signal?: AbortSignal) =>
    request<WorkspaceFile[]>('GET', files(server), { signal }),
  upload: (server: string, file: File) => {
    const body = new FormData();
    body.append('file', file, file.name);
    return request<WorkspaceFile>('POST', files(server), { body, timeoutMs: 120_000 });
  },
  download,
  remove: (server: string, file: string) => request<{ ok: boolean }>('DELETE', byId(server, file)),
};
