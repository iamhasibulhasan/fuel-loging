import { createContext, useContext, useEffect, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useAuth } from './auth';
import { engine, type BackupStatus } from './backupEngine';
import { useStore } from './store';

interface CloudBackup extends BackupStatus {
  /** signed in with Google, so backups are on */
  enabled: boolean;
  backUpNow: () => Promise<void>;
}

const Ctx = createContext<CloudBackup | null>(null);

export function CloudBackupProvider({ children }: { children: ReactNode }) {
  const { status, account } = useAuth();
  const { data, ready, mergeBackup } = useStore();
  const uid = status === 'user' && account?.provider === 'google' ? account.uid : null;

  useEffect(() => engine.setMerge(mergeBackup), [mergeBackup]);
  useEffect(() => {
    if (ready) engine.setData(data);
  }, [ready, data]);
  useEffect(() => engine.setUser(uid), [uid]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => engine.onAppState(s));
    return () => sub.remove();
  }, []);

  const st = useSyncExternalStore(engine.subscribe, engine.getStatus);
  const value: CloudBackup = { ...st, enabled: uid != null, backUpNow: () => engine.backUpNow() };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCloudBackup(): CloudBackup {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCloudBackup must be used inside CloudBackupProvider');
  return c;
}
