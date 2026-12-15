// Automatic Google Drive backup for people signed in with Google.
//
// - After every change (10 s after the last edit, or right away when the app is
//   closed) the whole logbook is saved as one file in the user's own Drive.
// - The first time an account is used on a phone, its Drive backup is combined
//   with what is already on the phone. Until that has happened nothing is
//   uploaded, so an empty new phone can never overwrite a good backup.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import { askDrivePermission, dropGoogleToken, googleDriveToken } from './auth';
import { backupJson, readBackup } from './backup';
import { DriveError, downloadBackup, findBackup, uploadBackup, type DriveFile } from './drive';
import { fmtDateTime } from './format';
import { isEmptyData } from './merge';
import type { AppData } from './types';

const LINK_KEY = 'fuellog:drive:link';
const DIRTY_KEY = 'fuellog:drive:dirty';
const DEBOUNCE_MS = 10_000;

/** which Google account this phone's data has been combined with, and its backup file */
interface Link {
  uid: string;
  fileId: string | null;
  lastBackupAt: string | null;
}

export type BackupState = 'idle' | 'checking' | 'saving' | 'error';

export interface BackupStatus {
  state: BackupState;
  lastBackupAt: string | null;
  error: string | null;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class BackupEngine {
  private status: BackupStatus = { state: 'idle', lastBackupAt: null, error: null };
  private listeners = new Set<() => void>();
  private loading: Promise<void> | null = null;
  private link: Link | null = null;
  private dirty = false;
  private busy = false;
  private again = false;
  private waitingForMerge = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private uid: string | null = null;
  private data: AppData | null = null;
  private merge: ((backup: AppData) => void) | null = null;

  // ---- for React ----

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getStatus = () => this.status;

  private update(patch: Partial<BackupStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  setMerge(fn: (backup: AppData) => void) {
    this.merge = fn;
  }

  /** called with the store's data whenever it changes */
  setData(d: AppData) {
    const prev = this.data;
    this.data = d;
    if (!prev) {
      // saved data just finished loading; the first value isn't a change
      if (this.uid) void this.flush();
      return;
    }
    if (prev === d) return;
    this.waitingForMerge = false;
    this.setDirty(true);
    this.schedule();
  }

  /** the Firebase uid when signed in with Google, otherwise null */
  setUser(uid: string | null) {
    if (uid === this.uid) return;
    this.uid = uid;
    this.clearTimer();
    this.update({ state: 'idle', error: null, lastBackupAt: null });
    if (uid) void this.flush();
  }

  onAppState(state: string) {
    if (state === 'background' || state === 'active') void this.flush();
  }

  backUpNow() {
    return this.flush({ force: true, interactive: true });
  }

  // ---- internals ----

  private load() {
    this.loading ??= Promise.all([AsyncStorage.getItem(LINK_KEY), AsyncStorage.getItem(DIRTY_KEY)])
      .then(([link, dirty]) => {
        this.link = link ? (JSON.parse(link) as Link) : null;
        this.dirty = this.dirty || dirty === '1';
      })
      .catch((e) => console.warn('Could not read backup state', e));
    return this.loading;
  }

  private saveLink(link: Link) {
    this.link = link;
    AsyncStorage.setItem(LINK_KEY, JSON.stringify(link)).catch(() => {});
    this.update({ lastBackupAt: link.lastBackupAt });
  }

  private setDirty(v: boolean) {
    this.dirty = v;
    AsyncStorage.setItem(DIRTY_KEY, v ? '1' : '0').catch(() => {});
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule() {
    this.clearTimer();
    if (this.uid) this.timer = setTimeout(() => void this.flush(), DEBOUNCE_MS);
  }

  /** runs a Drive call, refreshing an expired token and (if allowed) asking for the Drive permission */
  private async drive<T>(interactive: boolean, fn: (token: string) => Promise<T>): Promise<T> {
    const token = await googleDriveToken();
    try {
      return await fn(token);
    } catch (e) {
      if (!(e instanceof DriveError) || !e.isAuth) throw e;
      await dropGoogleToken(token);
      if (e.needsPermission) {
        if (!interactive) throw new Error('Fuel Burn needs permission to save backups in your Google Drive. Tap “Back up now” to allow it.');
        if (!(await askDrivePermission())) throw new Error('Google Drive permission was not given, so nothing was backed up.');
      }
      return fn(await googleDriveToken());
    }
  }

  /** first use of this account on this phone: bring in its Drive backup */
  private async connect(uid: string, interactive: boolean) {
    this.update({ state: 'checking', error: null });
    const file = await this.drive(interactive, findBackup);
    if (file) {
      const raw = await this.drive(interactive, (t) => downloadBackup(t, file.id));
      // keep this phone's profile picture if it has one; otherwise use the backup's
      const backup = await readBackup(raw, !this.data?.profile.photo);
      if (this.uid !== uid) return;
      this.waitingForMerge = true;
      this.merge?.(backup);
      if (!isEmptyData(backup)) {
        Alert.alert('Backup restored', `Your Fuel Burn data from Google Drive (saved ${fmtDateTime(file.modifiedTime)}) is on this phone now.`);
      }
    }
    this.saveLink({ uid, fileId: file?.id ?? null, lastBackupAt: file?.modifiedTime ?? null });
    this.setDirty(true); // save the combined data back to Drive
  }

  private async flush({ force = false, interactive = false } = {}): Promise<void> {
    await this.load();
    const uid = this.uid;
    if (!uid || !this.data) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.clearTimer();
    this.busy = true;
    let ok = false;
    try {
      if (this.link?.uid !== uid) {
        await this.connect(uid, interactive);
        if (this.uid !== uid) return;
      }
      this.update({ lastBackupAt: this.link?.lastBackupAt ?? null });
      // after a restore, wait until the combined data reaches setData(); it schedules the upload
      if (this.waitingForMerge || (!this.dirty && !force)) {
        ok = true;
        this.update({ state: 'idle', error: null });
        return;
      }

      this.update({ state: 'saving', error: null });
      const snapshot = this.data;
      const content = await backupJson(snapshot);
      let file: DriveFile;
      try {
        file = await this.drive(interactive, (t) => uploadBackup(t, content, this.link?.fileId ?? null));
      } catch (e) {
        if (!(e instanceof DriveError && e.status === 404)) throw e;
        file = await this.drive(interactive, (t) => uploadBackup(t, content, null)); // the file was removed from Drive
      }
      if (this.uid !== uid) return;
      this.saveLink({ uid, fileId: file.id, lastBackupAt: file.modifiedTime || new Date().toISOString() });
      if (this.data === snapshot) this.setDirty(false);
      ok = true;
      this.update({ state: 'idle', error: null });
    } catch (e) {
      if (this.uid === uid) this.update({ state: 'error', error: message(e) });
    } finally {
      this.busy = false;
      // more changes arrived while saving; failures wait for the next change or app switch
      if (this.again || (ok && this.dirty && !this.waitingForMerge)) this.schedule();
      this.again = false;
    }
  }
}

export const engine = new BackupEngine();
