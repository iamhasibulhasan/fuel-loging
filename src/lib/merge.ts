import type { AppData, Profile } from './types';

/** true when there are no vehicles and no records (a fresh install) */
export function isEmptyData(d: AppData): boolean {
  return !d.vehicles.length && !d.fuel.length && !d.services.length && !d.oils.length;
}

/** everything in `local`, plus the items of `backup` whose id isn't already there */
function union<T extends { id: string }>(local: T[], backup: T[]): T[] {
  const ids = new Set(local.map((x) => x.id));
  return [...local, ...backup.filter((x) => !ids.has(x.id))];
}

/** each profile field from this phone if filled in, otherwise from the backup */
function mergeProfile(local: Profile, backup: Profile): Profile {
  const out = { ...local };
  for (const key of Object.keys(backup) as (keyof Profile)[]) {
    const mine = local[key];
    if (mine === '' || mine == null) (out as Record<keyof Profile, unknown>)[key] = backup[key];
  }
  return out;
}

/**
 * Combines a Google Drive backup with what is already on this phone, so that
 * nothing is lost. Records are matched by id; where both have the same record,
 * this phone's copy wins. Settings come from the backup only when this phone
 * has no data yet.
 */
export function mergeData(local: AppData, backup: AppData): AppData {
  const vehicles = union(local.vehicles, backup.vehicles);
  const settings = { ...(isEmptyData(local) ? backup.settings : local.settings) };
  if (!vehicles.some((v) => v.id === settings.activeVehicleId)) settings.activeVehicleId = vehicles[0]?.id ?? null;
  return {
    version: 1,
    profile: mergeProfile(local.profile, backup.profile),
    vehicles,
    fuel: union(local.fuel, backup.fuel),
    services: union(local.services, backup.services),
    oils: union(local.oils, backup.oils),
    settings,
  };
}
