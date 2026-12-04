/** Minimal line icons (24×24, 1.75 stroke) drawn with react-native-svg — no icon font dependency. */
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { color } from '@/theme/tokens';

export type IconName =
  | 'today'
  | 'trends'
  | 'activity'
  | 'journal'
  | 'moon'
  | 'heart'
  | 'bolt'
  | 'pulse'
  | 'chevron'
  | 'settings'
  | 'back'
  | 'band'
  | 'person'
  | 'sun'
  | 'ring'
  | 'shield'
  | 'info';

const PATHS: Record<IconName, string[]> = {
  today: ['M12 3a9 9 0 1 0 9 9', 'M12 7v5l3 2'],
  trends: ['M3 17l5-5 4 3 8-8', 'M15 7h5v5'],
  activity: ['M13 3L6 14h5l-1 7 7-11h-5l1-7z'],
  journal: ['M6 3h10a2 2 0 0 1 2 2v16l-4-2-4 2-4-2V5a2 2 0 0 1 2-2z', 'M9 8h6', 'M9 12h6'],
  moon: ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z'],
  heart: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z'],
  bolt: ['M13 3L6 14h5l-1 7 7-11h-5l1-7z'],
  pulse: ['M3 12h4l2-5 4 10 2-5h6'],
  chevron: ['M9 6l6 6-6 6'],
  back: ['M15 6l-6 6 6 6'],
  settings: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
  band: ['M8 3h8l1 4H7l1-4z', 'M8 21h8l1-4H7l1 4z', 'M6 7h12v10H6z'],
  person: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21a8 8 0 0 1 16 0'],
  sun: [
    'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M12 2v2',
    'M12 20v2',
    'M4.9 4.9l1.4 1.4',
    'M17.7 17.7l1.4 1.4',
    'M2 12h2',
    'M20 12h2',
    'M4.9 19.1l1.4-1.4',
    'M17.7 6.3l1.4-1.4',
  ],
  ring: ['M7 18.5A8 8 0 1 1 17 18.5'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z'],
  info: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 11v6', 'M12 7.5v.5'],
};

export function Icon({
  name,
  size = 22,
  tint = color.text.primary,
  fill,
}: {
  name: IconName;
  size?: number;
  tint?: string;
  fill?: string;
}) {
  return (
    // Decorative: hidden from screen readers (on the View, since react-native-web forwards Svg props to the DOM).
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        {PATHS[name].map((d, i) => (
          <Path
            key={i}
            d={d}
            stroke={tint}
            strokeWidth={1.75}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={fill ?? 'none'}
          />
        ))}
      </Svg>
    </View>
  );
}
