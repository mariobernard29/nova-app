/** Large hh:mm picker with steppers (hours ±1, minutes ±step) and day chips. Works the same on web. */
import { Pressable, View } from 'react-native';

import { DAY_SHORT, type Clock } from '@/features/alarms/plan';
import { color, space } from '@/theme/tokens';

import { glass } from './glass';
import { Icon } from './icons';
import { haptic, Text } from './primitives';

function Stepper({
  value,
  onChange,
  max,
  step,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  max: number;
  step: number;
  label: string;
}) {
  const bump = (d: number) => {
    haptic.selection();
    onChange((((value + d * step) % max) + max) % max);
  };
  const btn = (d: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${d > 0 ? 'Más' : 'Menos'} ${label}`}
      hitSlop={8}
      onPress={() => bump(d)}
      style={({ pressed }) => ({
        width: 64,
        height: 36,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? glass.fillStrong : 'transparent',
      })}>
      <View style={{ transform: [{ rotate: d > 0 ? '-90deg' : '90deg' }] }}>
        <Icon name="chevron" size={20} tint={color.text.secondary} />
      </View>
    </Pressable>
  );
  return (
    <View
      style={{ alignItems: 'center' }}
      accessible
      accessibilityLabel={`${label}: ${value}`}
      accessibilityRole="adjustable"
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => bump(e.nativeEvent.actionName === 'increment' ? 1 : -1)}>
      {btn(1)}
      <Text style={{ fontSize: 56, lineHeight: 64, fontWeight: '700', color: color.text.primary, fontVariant: ['tabular-nums'] }}>
        {String(value).padStart(2, '0')}
      </Text>
      {btn(-1)}
    </View>
  );
}

export function TimePicker({
  value,
  onChange,
  minuteStep = 5,
}: {
  value: Clock;
  onChange: (c: Clock) => void;
  minuteStep?: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space[2] }}>
      <Stepper label="horas" value={value.hour} max={24} step={1} onChange={(hour) => onChange({ ...value, hour })} />
      <Text style={{ fontSize: 48, fontWeight: '700', color: color.text.tertiary, marginTop: -6 }}>:</Text>
      <Stepper
        label="minutos"
        value={value.minute}
        max={60}
        step={minuteStep}
        onChange={(minute) => onChange({ ...value, minute: minute - (minute % minuteStep) })}
      />
    </View>
  );
}

export function DayChips({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      {DAY_SHORT.map((label, d) => {
        const on = days.includes(d);
        return (
          <Pressable
            key={d}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][d]}
            onPress={() => {
              haptic.selection();
              onChange(on ? days.filter((x) => x !== d) : [...days, d].sort());
            }}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? color.text.primary : glass.fillStrong,
              borderWidth: 1,
              borderColor: on ? color.text.primary : glass.rim,
            }}>
            <Text style={{ fontWeight: '700', color: on ? color.bg.base : color.text.secondary }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
