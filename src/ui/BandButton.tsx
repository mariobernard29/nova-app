/** Round button with the band, whose ring shows the battery; opens the band's page. */
import { router, type Href } from 'expo-router';
import { Image, Pressable } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useDevice } from '@/stores/deviceStore';
import { color, currentScheme, glassTokens } from '@/theme/tokens';

import { haptic } from './primitives';

const BAND_LIGHT = require('../../assets/brand/band-line.png');
const BAND_DARK = require('../../assets/brand/band-line-dark.png');

export function BandButton({ size = 44 }: { size?: number }) {
  const battery = useDevice((d) => d.battery);
  const status = useDevice((d) => d.status);
  const dark = currentScheme() === 'dark';
  const r = size / 2 - 2.5;
  const c = 2 * Math.PI * r;
  const level = battery ? Math.max(0, Math.min(100, battery.level)) / 100 : 0;
  const tint = !battery ? color.text.tertiary : battery.level <= 20 ? color.state.warning : color.state.success;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Tu pulsera${battery ? `, batería ${battery.level} %` : ''}`}
      onPress={() => {
        haptic.selection();
        router.push('/device' as Href);
      }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: glassTokens.fillStrong,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.75 : 1,
      })}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color.border.default} strokeWidth={2} fill="none" />
        {battery && (
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={tint}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${c * level} ${c}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            opacity={status === 'connected' ? 1 : 0.45}
          />
        )}
      </Svg>
      <Image source={dark ? BAND_LIGHT : BAND_DARK} style={{ width: size * 0.42, height: size * 0.56 }} resizeMode="contain" />
    </Pressable>
  );
}
