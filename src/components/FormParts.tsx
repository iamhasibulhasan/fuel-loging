import { router } from 'expo-router';
import { Alert, View } from 'react-native';
import { fmtNum } from '../lib/format';
import type { OilReminder } from '../lib/stats';
import { useStore } from '../lib/store';
import { colors } from '../lib/theme';
import { categoryInfo } from '../lib/units';
import { Button, Card, Chips, Empty, Label } from './ui';

export function VehiclePicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data } = useStore();
  if (data.vehicles.length < 2) return null;
  return (
    <View style={{ marginBottom: 14 }}>
      <Label>Vehicle</Label>
      <Chips
        wrap={false}
        options={data.vehicles.map((v) => ({ key: v.id, label: v.name, icon: categoryInfo(v.category).icon }))}
        value={value}
        onChange={onChange}
      />
    </View>
  );
}

export function NoVehicle() {
  return (
    <Card style={{ margin: 16 }}>
      <Empty
        icon="car-off"
        title="No vehicle yet"
        text="Add a vehicle first, then you can log entries for it."
        action={<Button title="Add vehicle" icon="plus" onPress={() => router.replace('/vehicle')} />}
      />
    </Card>
  );
}

export function FormActions({ onSave, onDelete, color = colors.primary }: { onSave: () => void; onDelete?: () => void; color?: string }) {
  return (
    <View style={{ gap: 10, marginTop: 8 }}>
      <Button title="Save" icon="check" onPress={onSave} color={color} />
      {onDelete ? (
        <Button
          title="Delete"
          icon="delete-outline"
          variant="danger"
          onPress={() =>
            Alert.alert('Delete entry?', 'This cannot be undone.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: onDelete },
            ])
          }
        />
      ) : null}
    </View>
  );
}

/** Ask the user to confirm when an odometer reading looks lower than an earlier one. */
export function confirmOdometer(odometer: number, previous: number | null, unit: string, proceed: () => void) {
  if (previous != null && odometer < previous) {
    Alert.alert(
      'Odometer looks low',
      `An earlier entry has ${previous} ${unit}, but you entered ${odometer} ${unit}. Save anyway?`,
      [
        { text: 'Fix it', style: 'cancel' },
        { text: 'Save anyway', onPress: proceed },
      ],
    );
  } else {
    proceed();
  }
}

export const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** After a fill-up: tell the user when the engine oil is due (or nearly), with a shortcut to log the change. */
export function remindOilChange(r: OilReminder | null, unit: string) {
  if (!r) return;
  const current = r.last.odometer + r.used;
  const due = r.level === 'due';
  Alert.alert(
    due ? '🛢️ Time to change engine oil' : '🛢️ Engine oil change soon',
    due
      ? `You've driven ${fmtNum(r.used)} of ${fmtNum(r.last.intervalKm)} ${unit} on this oil.` +
          (r.remaining < 0 ? ` The change was due ${fmtNum(-r.remaining)} ${unit} ago, at ${fmtNum(r.nextAt)} ${unit}.` : ` The change is due now (${fmtNum(r.nextAt)} ${unit}).`)
      : `Only ${fmtNum(r.remaining)} ${unit} left on this oil. Change it at ${fmtNum(r.nextAt)} ${unit}.`,
    [
      { text: 'Later', style: 'cancel' },
      { text: 'Log oil change', onPress: () => router.push({ pathname: '/oil', params: { odometer: String(current) } }) },
    ],
  );
}
