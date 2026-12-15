// Google Drive REST calls for the backup file. It lives in the app's hidden
// "appDataFolder": only Fuel Burn can see it, and it uses the user's own Drive space.

const FILE_NAME = 'fuelburn-backup.json';
const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export interface DriveFile {
  id: string;
  modifiedTime: string;
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
  /** the token expired (401) or lacks the Drive permission */
  get isAuth() {
    return this.status === 401 || this.needsPermission;
  }
  /** Google answers 403 "insufficient authentication scopes" when Drive access wasn't allowed */
  get needsPermission() {
    return this.status === 403 && /scope/i.test(this.message);
  }
}

async function call(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  } catch {
    throw new DriveError('No internet connection. The backup will be retried later.', 0);
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.json())?.error?.message ?? '';
    } catch {
      // the error body wasn't JSON
    }
    throw new DriveError(`Google Drive error ${res.status}${detail ? `: ${detail}` : ''}`, res.status);
  }
  return res;
}

/** The newest backup file in the app folder, or null if there is none. */
export async function findBackup(token: string): Promise<DriveFile | null> {
  const q = encodeURIComponent(`name = '${FILE_NAME}' and trashed = false`);
  const res = await call(`${API}?spaces=appDataFolder&q=${q}&orderBy=modifiedTime desc&pageSize=1&fields=files(id,modifiedTime)`, token);
  const files = ((await res.json()) as { files?: DriveFile[] }).files ?? [];
  return files[0] ?? null;
}

export async function downloadBackup(token: string, id: string): Promise<unknown> {
  const res = await call(`${API}/${id}?alt=media`, token);
  return res.json();
}

/** Replaces the backup file's content, or creates the file when `id` is null. */
export async function uploadBackup(token: string, content: string, id: string | null): Promise<DriveFile> {
  if (id) {
    const res = await call(`${UPLOAD}/${id}?uploadType=media&fields=id,modifiedTime`, token, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: content,
    });
    return res.json();
  }
  const boundary = `fuelburn${Date.now()}`;
  const metadata = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
    `--${boundary}\r\nContent-Type: application/json\r\n\r\n${content}\r\n` +
    `--${boundary}--`;
  const res = await call(`${UPLOAD}?uploadType=multipart&fields=id,modifiedTime`, token, {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  return res.json();
}
