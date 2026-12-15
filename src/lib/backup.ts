import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { fmtDate, todayISO } from './format';
import { photoBase64, restorePhoto } from './photo';
import { validateData } from './store';
import type { AppData } from './types';
import { categoryInfo, fuelLabel, VOLUME_LABEL, VOLUME_NAME } from './units';
import { buildXlsx, type Cell } from './xlsx';

async function shareFile(name: string, content: string | Uint8Array, mimeType: string) {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  await file.write(content);
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device');
  await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: name });
}

/** All app data as one JSON text, with the profile picture embedded as base64. Used for backup files and Google Drive. */
export async function backupJson(data: AppData, pretty = false): Promise<string> {
  // the profile picture is a separate file, so embed it in the backup as base64
  const profilePhotoBase64 = await photoBase64(data.profile.photo);
  return JSON.stringify({ ...data, profilePhotoBase64 }, null, pretty ? 2 : undefined);
}

/** Reads backup JSON (already parsed). The embedded profile picture is saved only when `restorePhotoFile` is true. */
export async function readBackup(raw: unknown, restorePhotoFile = true): Promise<AppData> {
  const data = validateData(raw);
  const b64 = (raw as { profilePhotoBase64?: unknown }).profilePhotoBase64;
  if (restorePhotoFile && typeof b64 === 'string' && b64) {
    data.profile.photo = await restorePhoto(b64);
  } else if (!restorePhotoFile || (data.profile.photo && !new File(Paths.document, data.profile.photo).exists)) {
    data.profile.photo = null;
  }
  return data;
}

export async function exportBackup(data: AppData) {
  await shareFile(`fuelburn-backup-${todayISO()}.json`, await backupJson(data, true), 'application/json');
}

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function exportCsv(data: AppData) {
  const name = (id: string) => data.vehicles.find((v) => v.id === id)?.name ?? '';
  const rows: unknown[][] = [
    ['Type', 'Vehicle', 'Date', 'Odometer', 'Details', 'Volume', 'Volume unit', 'Unit price', 'Amount', 'Notes'],
  ];
  for (const f of data.fuel)
    rows.push(['Fuel', name(f.vehicleId), f.date, f.odometer, f.fullTank ? 'Full tank' : 'Partial', f.volume, VOLUME_LABEL[f.volumeUnit], f.unitPrice, f.total, f.notes]);
  for (const s of data.services)
    rows.push(['Service', name(s.vehicleId), s.date, s.odometer, s.items.join('; ') + (s.garage ? ` @ ${s.garage}` : ''), '', '', '', s.total, s.notes]);
  for (const o of data.oils)
    rows.push(['Engine oil', name(o.vehicleId), o.date, o.odometer, `${o.oilName} ${o.grade} (use ${o.intervalKm})`.trim(), o.quantity ?? '', 'L', '', o.price, o.notes]);
  rows.sort((a, b) => (a === rows[0] ? -1 : b === rows[0] ? 1 : String(a[2]).localeCompare(String(b[2]))));
  const csv = rows.map((r) => r.map(csvCell).join(',')).join('\n');
  await shareFile(`fuelburn-${todayISO()}.csv`, csv, 'text/csv');
}

/** Everything in one Excel file: a sheet each for fuel, service, engine oil, vehicles and the profile. */
export async function exportExcel(data: AppData) {
  const vehicle = (id: string) => data.vehicles.find((v) => v.id === id);
  const vName = (id: string) => vehicle(id)?.name ?? '';
  const odoUnit = (id: string) => vehicle(id)?.odometerUnit ?? data.settings.distanceUnit;
  const cur = data.settings.currencyCode;
  const byDate = <T extends { date: string; odometer: number; vehicleId: string }>(list: T[]) =>
    [...list].sort((a, b) => vName(a.vehicleId).localeCompare(vName(b.vehicleId)) || a.date.localeCompare(b.date) || a.odometer - b.odometer);
  const date = (d: string | null): Cell => ({ date: d });

  const fuel: Cell[][] = [
    ['Vehicle', 'Date', 'Odometer', 'Odometer unit', 'Fill', 'Volume', 'Volume unit', `Price per unit (${cur})`, `Total (${cur})`, 'Fuel type', 'Station', 'Notes'],
    ...byDate(data.fuel).map((f) => [
      vName(f.vehicleId), date(f.date), f.odometer, odoUnit(f.vehicleId), f.fullTank ? 'Full tank' : 'Partial',
      f.volume, VOLUME_NAME[f.volumeUnit], f.unitPrice, f.total, fuelLabel(f.fuelType), f.station, f.notes,
    ]),
  ];

  const services: Cell[][] = [
    ['Vehicle', 'Date', 'Odometer', 'Odometer unit', 'Work done', 'Garage', `Parts (${cur})`, `Labour (${cur})`, `Total (${cur})`, 'Next service at (odometer)', 'Next service date', 'Notes'],
    ...byDate(data.services).map((s) => [
      vName(s.vehicleId), date(s.date), s.odometer, odoUnit(s.vehicleId), s.items.join(', '), s.garage,
      s.partsCost, s.laborCost, s.total, s.nextOdometer, date(s.nextDate), s.notes,
    ]),
  ];

  const oils: Cell[][] = [
    ['Vehicle', 'Date', 'Odometer', 'Odometer unit', 'Oil', 'Grade', 'Quantity (L)', 'Use for (distance)', 'Next change at (odometer)', `Price (${cur})`, 'Filter changed', 'Notes'],
    ...byDate(data.oils).map((o) => [
      vName(o.vehicleId), date(o.date), o.odometer, odoUnit(o.vehicleId), o.oilName, o.grade, o.quantity,
      o.intervalKm, o.odometer + o.intervalKm, o.price, o.filterChanged, o.notes,
    ]),
  ];

  const vehicles: Cell[][] = [
    ['Name', 'Type', 'Make', 'Model', 'Year', 'Registration no.', 'Fuel', 'Engine (cc)', 'Power', 'Power unit', 'Odometer unit', 'Starting odometer', 'Tank size (L)', 'Notes', 'Added on'],
    ...data.vehicles.map((v) => [
      v.name, categoryInfo(v.category).label, v.make, v.model, v.year, v.regNumber, fuelLabel(v.fuelType), v.engineCC,
      v.power, v.powerUnit, v.odometerUnit, v.initialOdometer, v.tankCapacity, v.notes, date(v.createdAt?.slice(0, 10) ?? null),
    ]),
  ];

  const p = data.profile;
  const st = data.settings;
  const profile: Cell[][] = [
    ['Field', 'Value'],
    ['Name', p.name],
    ['Phone', p.phone],
    ['Email', p.email],
    ['Occupation', p.occupation],
    ['Address', p.address],
    ['City', p.city],
    ['Driving licence no.', p.licenseNo],
    ['Licence expiry', date(p.licenseExpiry)],
    ['Blood group', p.bloodGroup],
    ['Emergency contact', p.emergencyName],
    ['Emergency phone', p.emergencyPhone],
    ['Currency', `${st.currencyCode} (${st.currencySymbol})`],
    ['Distance unit', st.distanceUnit],
    ['Fuel volume unit', VOLUME_NAME[st.volumeUnit]],
    ['Exported on', fmtDate(todayISO())],
  ];

  const bytes = buildXlsx([
    { name: 'Fuel', rows: fuel },
    { name: 'Service', rows: services },
    { name: 'Engine oil', rows: oils },
    { name: 'Vehicles', rows: vehicles },
    { name: 'Profile', rows: profile },
  ]);
  await shareFile(`fuelburn-${todayISO()}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

/** Returns null if the user cancelled. */
export async function pickBackup(): Promise<AppData | null> {
  const res = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (res.canceled) return null;
  return readBackup(JSON.parse(await res.result.text()));
}
