import { Link, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BarChart } from '../../components/BarChart';
import { Logo } from '../../components/Logo';
import { FadeIn, PressableScale, Pulse, useAnimatedTo, useCountUp } from '../../components/motion';
import { buildEntries, LogItem } from '../../components/LogItem';
import { Avatar, Button, Card, Icon, Screen, SectionTitle, Stat, StatGrid } from '../../components/ui';
import { VehicleSwitcher } from '../../components/VehicleSwitcher';
import { fmtEconomy, fmtVolume, pricePerUnit, useActiveStats } from '../../lib/display';
import { daysBetween, fmtClock, fmtDate, fmtLongDate, fmtMoney, fmtNum, lastMonths, monthLabel, todayISO, toISODate } from '../../lib/format';
import { vehicleLogs, type VehicleStats } from '../../lib/stats';
import { useStore } from '../../lib/store';
import { colors, copyright } from '../../lib/theme';
import { categoryInfo, fuelLabel, VOLUME_LABEL } from '../../lib/units';

export default function Dashboard() {
  const { data, settings, activeVehicle: v } = useStore();
  const st = useActiveStats();

  const recent = useMemo(() => {
    if (!v) return [];
    const l = vehicleLogs(data, v.id);
    return buildEntries(l.fuel, l.services, l.oils).slice(0, 5);
  }, [data, v]);

  if (!v || !st) {
    return (
      <Screen>
        <FadeIn>
          <LinearGradient
            colors={['#0F172A', '#134E4A', '#0F766E']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 26, padding: 24, alignItems: 'center', marginTop: 8, overflow: 'hidden' }}
          >
            <View pointerEvents="none" style={{ position: 'absolute', left: -50, top: -50, width: 180, height: 180, borderRadius: 90, borderWidth: 26, borderColor: 'rgba(255,255,255,0.05)' }} />
            <View style={{ marginTop: 8 }}>
              <Logo size={92} />
            </View>
            <Text style={{ color: '#fff', fontSize: 26, fontWeight: '800', marginTop: 18 }}>Welcome to Fuel Burn</Text>
            <Text style={{ color: '#CCFBF1', textAlign: 'center', marginTop: 8, lineHeight: 20 }}>
              Your smart logbook for fuel, mileage, servicing and engine oil.
            </Text>
          </LinearGradient>
        </FadeIn>

        <View style={{ gap: 10, marginTop: 16, marginBottom: 16 }}>
          {[
            { icon: 'gas-station', color: colors.fuel, bg: colors.fuelSoft, title: 'Log every fill-up', text: 'Full or partial tank, total auto-calculated' },
            { icon: 'speedometer', color: colors.success, bg: colors.successSoft, title: 'Know your real mileage', text: 'km/L, cost per km and monthly reports' },
            { icon: 'oil', color: colors.oil, bg: colors.oilSoft, title: 'Never miss an oil change', text: 'Reminders for engine oil and servicing' },
          ].map((f, i) => (
            <FadeIn key={f.title} delay={200 + i * 120} distance={20}>
              <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 0 }}>
                <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: f.bg, alignItems: 'center', justifyContent: 'center' }}>
                  <Icon name={f.icon} size={24} color={f.color} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: colors.text }}>{f.title}</Text>
                  <Text style={{ color: colors.sub, fontSize: 12, marginTop: 2 }}>{f.text}</Text>
                </View>
              </Card>
            </FadeIn>
          ))}
        </View>

        <FadeIn delay={600}>
          <Button title="Add your first vehicle" icon="plus" onPress={() => router.push('/vehicle')} />
        </FadeIn>
        <Text style={{ textAlign: 'center', color: colors.faint, fontSize: 12, marginTop: 16 }}>{copyright()}</Text>
      </Screen>
    );
  }

  const unit = v.odometerUnit;
  const thisMonth = toISODate(new Date()).slice(0, 7);
  const tm = st.months.find((m) => m.key === thisMonth);
  const months6 = lastMonths(6).map((k) => {
    const m = st.months.find((x) => x.key === k);
    return { label: monthLabel(k, true).split(' ')[0], value: m?.fuelCost ?? 0, display: m ? fmtNum(m.fuelCost) : '' };
  });
  const price = pricePerUnit(settings, st.avgPricePerLitre);

  const profile = data.profile;
  const licenseDays = profile.licenseExpiry ? daysBetween(todayISO(), profile.licenseExpiry) : null;

  // ---- things that need attention, shown at the top ----
  const alerts: AlertItem[] = [];
  if (st.oil && st.oil.remaining <= 0) {
    alerts.push({
      key: 'oil',
      icon: 'oil',
      color: colors.danger,
      bg: colors.dangerSoft,
      text: `Engine oil change due${st.oil.remaining < 0 ? ` · ${fmtNum(-st.oil.remaining)} ${unit} over` : ''}`,
      onPress: () => router.push({ pathname: '/oil', params: { odometer: String(st.currentOdometer ?? '') } }),
    });
  } else if (st.oil && st.oil.remaining <= st.oil.last.intervalKm * 0.1) {
    alerts.push({
      key: 'oil',
      icon: 'oil',
      color: colors.oil,
      bg: colors.oilSoft,
      text: `Engine oil change soon · ${fmtNum(st.oil.remaining)} ${unit} left`,
      onPress: () => router.push({ pathname: '/oil', params: { odometer: String(st.currentOdometer ?? '') } }),
    });
  }
  const serviceDue = !!st.service && ((st.service.remaining != null && st.service.remaining <= 0) || (st.service.daysLeft != null && st.service.daysLeft <= 0));
  if (serviceDue) {
    alerts.push({ key: 'service', icon: 'wrench', color: colors.danger, bg: colors.dangerSoft, text: 'Service is due now', onPress: () => router.push('/service') });
  }
  if (licenseDays != null && licenseDays <= 30) {
    alerts.push({
      key: 'licence',
      icon: 'card-account-details-outline',
      color: colors.danger,
      bg: colors.dangerSoft,
      text:
        licenseDays < 0
          ? `Driving licence expired ${-licenseDays} days ago`
          : licenseDays === 0
            ? 'Driving licence expires today'
            : `Driving licence expires in ${licenseDays} days (${fmtDate(profile.licenseExpiry)})`,
      onPress: () => router.push('/profile'),
    });
  }

  return (
    <Screen>
      <Header name={profile.name} photo={profile.photo} />

      {alerts.map((a, i) => (
        <FadeIn key={a.key} delay={80 + i * 60} distance={8}>
          <PressableScale scaleTo={0.98} onPress={a.onPress}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: a.bg, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8, borderWidth: 1, borderColor: a.color }}>
              <Pulse>
                <Icon name={a.icon} color={a.color} />
              </Pulse>
              <Text style={{ flex: 1, color: a.color, fontWeight: '700' }}>{a.text}</Text>
              <Icon name="chevron-right" size={20} color={a.color} />
            </View>
          </PressableScale>
        </FadeIn>
      ))}

      <VehicleSwitcher />

      {/* Hero */}
      <FadeIn>
        <LinearGradient
          colors={['#0F172A', '#134E4A', '#0F766E']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 22, padding: 16, marginBottom: 12, overflow: 'hidden' }}
        >
          {/* decorative rings */}
          <View pointerEvents="none" style={{ position: 'absolute', right: -60, top: -60, width: 200, height: 200, borderRadius: 100, borderWidth: 28, borderColor: 'rgba(255,255,255,0.05)' }} />
          <View pointerEvents="none" style={{ position: 'absolute', right: 30, bottom: -90, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(94,234,212,0.08)' }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={categoryInfo(v.category).icon} size={24} color="#5EEAD4" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '800' }} numberOfLines={1}>
                {v.name}
              </Text>
              <Text style={{ color: '#94A3B8', fontSize: 12 }} numberOfLines={1}>
                {[categoryInfo(v.category).label, [v.make, v.model].filter(Boolean).join(' '), v.engineCC ? `${v.engineCC} cc` : '', fuelLabel(v.fuelType)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Pressable
              onPress={() => router.push({ pathname: '/vehicle', params: { id: v.id } })}
              hitSlop={10}
              style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="pencil-outline" size={17} color="#CBD5E1" />
            </Pressable>
          </View>

          <Text style={{ color: '#99F6E4', fontSize: 11, marginTop: 16, letterSpacing: 2, fontWeight: '800' }}>ODOMETER</Text>
          <Text style={{ color: '#fff', fontSize: 36, fontWeight: '900', letterSpacing: 1 }}>
            <CountUpText value={st.currentOdometer} /> <Text style={{ fontSize: 16, color: '#99F6E4', fontWeight: '700' }}>{unit}</Text>
          </Text>
          {st.lastFuel ? (
            <Text style={{ color: '#94A3B8', fontSize: 12, marginTop: 2 }}>
              Last fill-up {fmtDate(st.lastFuel.date)}
              {st.estimatedRange ? ` · full tank ≈ ${fmtNum(st.estimatedRange)} ${unit}` : ''}
            </Text>
          ) : null}

          <View style={{ flexDirection: 'row', marginTop: 14, gap: 8 }}>
            <HeroStat icon="speedometer" label="Avg mileage" value={fmtEconomy(settings, v, st.avgRate)} />
            <HeroStat icon="cash" label={`Fuel / ${unit}`} value={fmtMoney(settings, st.fuelCostPerDistance, 2)} />
            <HeroStat icon="wallet" label="Total spent" value={fmtMoney(settings, st.totalCost, 0)} />
          </View>
        </LinearGradient>
      </FadeIn>

      {/* Quick actions */}
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <QuickAction icon="gas-station" label="Add Fuel" gradient={['#3B82F6', '#1D4ED8']} href="/fuel" delay={120} />
        <QuickAction icon="wrench" label="Service" gradient={['#8B5CF6', '#6D28D9']} href="/service" delay={190} />
        <QuickAction icon="oil" label="Oil Change" gradient={['#F59E0B', '#B45309']} href="/oil" delay={260} />
      </View>

      {/* Engine oil: tap to edit the last change (e.g. its km), or log the first one */}
      <FadeIn delay={320}>
        <OilCard unit={unit} oil={st.oil} />
      </FadeIn>

      {/* Service due */}
      {st.service ? (
        <FadeIn delay={380}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <IconBubble icon="calendar-clock" color={colors.service} bg={colors.serviceSoft} />
              <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text, flex: 1 }}>Next Service</Text>
              {serviceDue ? <StatusChip text="Due now" color={colors.danger} bg={colors.dangerSoft} pulse /> : null}
            </View>
            <View style={{ gap: 4, marginTop: 10 }}>
              {st.service.nextOdometer != null ? (
                <Text style={{ color: colors.sub }}>
                  At <Text style={{ color: colors.text, fontWeight: '700' }}>{fmtNum(st.service.nextOdometer)} {unit}</Text>
                  {st.service.remaining != null ? ` · ${fmtNum(st.service.remaining)} ${unit} left` : ''}
                </Text>
              ) : null}
              {st.service.nextDate ? (
                <Text style={{ color: colors.sub }}>
                  On <Text style={{ color: colors.text, fontWeight: '700' }}>{fmtDate(st.service.nextDate)}</Text>
                  {st.service.daysLeft != null ? ` · ${st.service.daysLeft} days` : ''}
                </Text>
              ) : null}
            </View>
          </Card>
        </FadeIn>
      ) : null}

      <FadeIn delay={440}>
        <SectionTitle>This month</SectionTitle>
        <StatGrid>
          <Stat icon="gas-station-outline" label="Fuel spent" value={fmtMoney(settings, tm?.fuelCost ?? 0, 0)} sub={fmtVolume(settings, tm?.litres ?? 0)} color={colors.fuel} />
          <Stat icon="map-marker-path" label="Distance driven" value={`${fmtNum(tm?.distance ?? 0)} ${unit}`} sub={fillUps(tm?.fills ?? 0)} />
        </StatGrid>
      </FadeIn>

      <FadeIn delay={500}>
        <SectionTitle>Summary</SectionTitle>
        <StatGrid>
          <Stat icon="speedometer" label="Last mileage" value={fmtEconomy(settings, v, st.lastRate)} sub={`Best ${fmtEconomy(settings, v, st.bestRate)}`} color={colors.success} />
          <Stat
            icon="cash"
            label={`Avg price / ${VOLUME_LABEL[settings.volumeUnit]}`}
            value={fmtMoney(settings, price, 2)}
            sub={`Running cost ${fmtMoney(settings, st.runningCostPerDistance, 2)}/${unit}`}
            color={colors.oil}
          />
          <Stat icon="water" label="Total fuel" value={fmtVolume(settings, st.totalLitres, 0)} sub={fillUps(st.fills)} color={colors.fuel} />
          <Stat
            icon="road-variant"
            label="Distance tracked"
            value={`${fmtNum(st.totalDistance)} ${unit}`}
            sub={st.avgDailyDistance ? `~${fmtNum(st.avgDailyDistance, 1)} ${unit}/day` : undefined}
          />
        </StatGrid>
      </FadeIn>

      <FadeIn delay={560}>
        <SectionTitle>Spending</SectionTitle>
        <SpendingCard
          total={st.totalCost}
          parts={[
            { label: 'Fuel', value: st.totalFuelCost, color: colors.fuel },
            { label: 'Service', value: st.serviceCost, color: colors.service },
            { label: 'Engine oil', value: st.oilCost, color: colors.oil },
          ]}
        />
      </FadeIn>

      <FadeIn delay={620}>
        <SectionTitle>Fuel cost · last 6 months</SectionTitle>
        <Card>
          <BarChart data={months6} color={colors.fuel} />
        </Card>
      </FadeIn>

      <FadeIn delay={680}>
        <SectionTitle
          right={
            <Link href="/history" style={{ color: colors.primary, fontWeight: '700' }}>
              See all
            </Link>
          }
        >
          Recent activity
        </SectionTitle>
        <Card style={{ paddingVertical: 4 }}>
          {recent.length ? (
            recent.map((e, i) => <LogItem key={e.log.id} entry={e} settings={settings} vehicle={v} index={i} />)
          ) : (
            <Text style={{ color: colors.sub, paddingVertical: 12 }}>No entries yet. Add your first fuel fill-up above.</Text>
          )}
        </Card>
      </FadeIn>

      <Text style={{ textAlign: 'center', color: colors.faint, fontSize: 12, marginTop: 8 }}>{copyright()}</Text>
    </Screen>
  );
}

interface AlertItem {
  key: string;
  icon: string;
  color: string;
  bg: string;
  text: string;
  onPress: () => void;
}

/** the current time, refreshed every `ms` (kept in small components so only they re-render) */
function useNow(ms: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

function greeting(h: number): { text: string; icon: string; color: string } {
  if (h < 5) return { text: 'Good night', icon: 'weather-night', color: '#818CF8' };
  if (h < 12) return { text: 'Good morning', icon: 'weather-sunset-up', color: '#F59E0B' };
  if (h < 17) return { text: 'Good afternoon', icon: 'white-balance-sunny', color: '#F59E0B' };
  return { text: 'Good evening', icon: 'weather-night', color: '#818CF8' };
}

const fillUps = (n: number) => `${n} fill-up${n === 1 ? '' : 's'}`;

/** Name prefixes that are not what people are called: "Md Hasibul Hasan" -> "Hasibul". */
const NAME_PREFIX = /^(md|mohammad|mohammed|muhammad|mohd|mst|mr|mrs|ms|dr)\.?$/i;

function greetingName(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return words.find((w) => !NAME_PREFIX.test(w)) ?? words[0] ?? '';
}

/** Greeting, name, photo and a live date + clock. */
function Header({ name, photo }: { name: string; photo: string | null }) {
  const hour = useNow(60_000).getHours();
  const g = greeting(hour);
  const firstName = greetingName(name);
  return (
    <FadeIn distance={8}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name={g.icon} size={16} color={g.color} />
            <Text style={{ color: colors.sub, fontSize: 13, fontWeight: '600' }}>{g.text}</Text>
          </View>
          <Text style={{ color: colors.text, fontSize: 24, fontWeight: '900', marginTop: 2 }} numberOfLines={1}>
            {firstName ? `${firstName} 👋` : 'Welcome 👋'}
          </Text>
        </View>
        <PressableScale scaleTo={0.92} onPress={() => router.push('/profile')}>
          <View style={{ padding: 2, borderRadius: 26, borderWidth: 2, borderColor: colors.primary }}>
            <Avatar name={name} photo={photo} size={44} />
          </View>
        </PressableScale>
      </View>
      <DateClock />
    </FadeIn>
  );
}

/** "Wednesday, 16 Dec 2026 | 10:04:28 AM", ticking every second */
function DateClock() {
  const now = useNow(1000);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: colors.card,
        borderRadius: 16,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.border,
        paddingVertical: 10,
        paddingHorizontal: 12,
        marginBottom: 12,
      }}
    >
      <IconBubble icon="calendar-today" color={colors.primary} bg={colors.primarySoft} size={30} />
      <View style={{ flex: 1, marginLeft: 8 }}>
        <Text style={{ color: colors.faint, fontSize: 10, fontWeight: '700', letterSpacing: 1 }}>TODAY</Text>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13 }} numberOfLines={1}>
          {fmtLongDate(now)}
        </Text>
      </View>
      <View style={{ width: StyleSheet.hairlineWidth, alignSelf: 'stretch', backgroundColor: colors.border, marginHorizontal: 10 }} />
      <IconBubble icon="clock-outline" color={colors.fuel} bg={colors.fuelSoft} size={30} />
      <View style={{ marginLeft: 8 }}>
        <Text style={{ color: colors.faint, fontSize: 10, fontWeight: '700', letterSpacing: 1 }}>TIME</Text>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 13, fontVariant: ['tabular-nums'] }}>{fmtClock(now)}</Text>
      </View>
    </View>
  );
}

function IconBubble({ icon, color, bg, size = 34 }: { icon: string; color: string; bg: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.55} color={color} />
    </View>
  );
}

function StatusChip({ text, color, bg, pulse }: { text: string; color: string; bg: string; pulse?: boolean }) {
  const chip = (
    <View style={{ backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={{ color, fontWeight: '800', fontSize: 12 }}>{text}</Text>
    </View>
  );
  return pulse ? <Pulse>{chip}</Pulse> : chip;
}

/** Progress bar with a gradient fill that grows in. */
function GradientBar({ value, colors: grad }: { value: number; colors: [string, string] }) {
  const anim = useAnimatedTo(Math.max(0, Math.min(1, value)), { delay: 250 });
  return (
    <View style={{ height: 12, backgroundColor: colors.track, borderRadius: 6, overflow: 'hidden' }}>
      <Animated.View style={{ width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), height: '100%' }}>
        <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1, borderRadius: 6 }} />
      </Animated.View>
    </View>
  );
}

function OilCard({ unit, oil }: { unit: string; oil: VehicleStats['oil'] }) {
  if (!oil) {
    return (
      <PressableScale scaleTo={0.98} onPress={() => router.push('/oil')}>
        <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconBubble icon="oil" color={colors.oil} bg={colors.oilSoft} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text }}>Engine Oil</Text>
            <Text style={{ color: colors.sub, fontSize: 12, marginTop: 2 }}>No oil change logged yet. Tap to log one and get reminders.</Text>
          </View>
          <Icon name="chevron-right" size={20} color={colors.faint} />
        </Card>
      </PressableScale>
    );
  }
  const due = oil.remaining <= 0;
  const soon = !due && oil.remaining <= oil.last.intervalKm * 0.1;
  const tone = due ? colors.danger : soon ? colors.oil : colors.success;
  const grad: [string, string] = due ? ['#F87171', '#DC2626'] : soon ? ['#FBBF24', '#D97706'] : ['#4ADE80', '#16A34A'];
  return (
    <PressableScale scaleTo={0.98} onPress={() => router.push({ pathname: '/oil', params: { id: oil.last.id } })}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconBubble icon="oil" color={colors.oil} bg={colors.oilSoft} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: 15, color: colors.text }}>Engine Oil</Text>
            <Text style={{ color: colors.sub, fontSize: 12 }} numberOfLines={1}>
              {[oil.last.oilName, oil.last.grade].filter(Boolean).join(' ') || `Changed ${fmtDate(oil.last.date)}`}
            </Text>
          </View>
          <StatusChip
            text={due ? 'Change due!' : `${fmtNum(oil.remaining)} ${unit} left`}
            color={tone}
            bg={due ? colors.dangerSoft : soon ? colors.oilSoft : colors.successSoft}
            pulse={due}
          />
        </View>
        <View style={{ marginTop: 12 }}>
          <GradientBar value={oil.progress} colors={grad} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 }}>
          <Text style={{ color: colors.sub, fontSize: 12 }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{fmtNum(oil.used)}</Text> / {fmtNum(oil.last.intervalKm)} {unit} used
          </Text>
          <Text style={{ color: colors.sub, fontSize: 12 }}>
            Next at <Text style={{ color: colors.text, fontWeight: '800' }}>{fmtNum(oil.nextAt)} {unit}</Text>
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 }}>
          <Icon name="pencil-outline" size={13} color={colors.faint} />
          <Text style={{ color: colors.faint, fontSize: 11, flex: 1 }}>
            Changed {fmtDate(oil.last.date)} at {fmtNum(oil.last.odometer)} {unit} · tap to edit the km
          </Text>
        </View>
      </Card>
    </PressableScale>
  );
}

/** One bar split by category, with a legend. */
function SpendingCard({ total, parts }: { total: number; parts: { label: string; value: number; color: string }[] }) {
  const { settings } = useStore();
  const anim = useAnimatedTo(1, { delay: 300 });
  return (
    <Card>
      <Text style={{ color: colors.sub, fontSize: 12 }}>Total spent</Text>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: '900', marginBottom: 10 }}>{fmtMoney(settings, total, 0)}</Text>
      <Animated.View
        style={{
          flexDirection: 'row',
          height: 14,
          borderRadius: 7,
          overflow: 'hidden',
          backgroundColor: colors.track,
          width: anim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
        }}
      >
        {total > 0
          ? parts.filter((p) => p.value > 0).map((p) => <View key={p.label} style={{ flex: p.value, backgroundColor: p.color }} />)
          : null}
      </Animated.View>
      <View style={{ marginTop: 12, gap: 8 }}>
        {parts.map((p) => (
          <View key={p.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: p.color }} />
            <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{p.label}</Text>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{fmtMoney(settings, p.value, 0)}</Text>
            <Text style={{ color: colors.sub, width: 44, textAlign: 'right' }}>{fmtNum(total > 0 ? (p.value / total) * 100 : 0)}%</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

function CountUpText({ value }: { value: number | null }) {
  const n = useCountUp(value, 1100);
  return <>{n != null ? fmtNum(n) : '—'}</>;
}

function HeroStat({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.09)', borderRadius: 12, padding: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Icon name={icon} size={12} color="#99F6E4" />
        <Text style={{ color: '#CBD5E1', fontSize: 11, flexShrink: 1 }} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text style={{ color: '#fff', fontWeight: '800', marginTop: 4 }} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

function QuickAction({
  icon,
  label,
  gradient,
  href,
  delay,
}: {
  icon: string;
  label: string;
  gradient: [string, string];
  href: '/fuel' | '/service' | '/oil';
  delay: number;
}) {
  return (
    <FadeIn delay={delay} distance={24} style={{ flex: 1 }}>
      <PressableScale onPress={() => router.push(href)} scaleTo={0.92}>
        <LinearGradient
          colors={gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ borderRadius: 16, paddingVertical: 10, alignItems: 'center', gap: 5 }}
        >
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.2)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={icon} size={20} color="#fff" />
          </View>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{label}</Text>
        </LinearGradient>
      </PressableScale>
    </FadeIn>
  );
}
