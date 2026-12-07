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
  | 'info'
  | 'alarm'
  | 'bell'
  | 'bed'
  | 'home'
  | 'sync'
  | 'close'
  | 'plus'
  | 'trash'
  | 'battery'
  | 'health'
  | 'vibrate'
  | 'phone'
  | 'drop'
  | 'walk'
  | 'food'
  | 'scan'
  | 'search';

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
  alarm: ['M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16z', 'M12 9v4l2.5 1.5', 'M4 4l3 2.5', 'M20 4l-3 2.5'],
  bell: ['M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16z', 'M10 20.5a2 2 0 0 0 4 0'],
  bed: ['M3 18V7', 'M3 14h18v4', 'M21 14v-2a3 3 0 0 0-3-3h-7v5', 'M7 11.5a1.5 1.5 0 1 0 0-.01'],
  home: ['M4 11l8-7 8 7', 'M6 9.5V20h12V9.5', 'M10 20v-5h4v5'],
  sync: ['M20 12a8 8 0 0 1-14.3 4.9', 'M4 12A8 8 0 0 1 18.3 7.1', 'M18.5 3v4.3h-4.3', 'M5.5 21v-4.3h4.3'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  plus: ['M12 5v14', 'M5 12h14'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6.5 7l1 13h9l1-13'],
  battery: ['M3 8h15a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z', 'M21 10.5v3'],
  health: ['M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z', 'M8 11.5h2.2l1.2-2 1.6 4 1.2-2H16'],
  walk: [
    'M13.5 6a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5z',
    'M9.5 21l2.5-6',
    'M12 15l-0.8-5 3.3-1.5 2 4 2.5 1.2',
    'M11.2 10L8 11.8 7 15',
    'M12 15l2.8 2.2 0.7 3.8',
  ],
  vibrate: ['M8 4h8v16H8z', 'M4 8v8', 'M20 8v8', 'M2 10v4', 'M22 10v4'],
  phone: ['M7 3h10v18H7z', 'M11 18h2'],
  drop: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'],
  food: ['M7 3v8', 'M4.5 3v5a2.5 2.5 0 0 0 5 0V3', 'M7 11v10', 'M17 21V3c-2.2 0-4 2.5-4 6v4h4'],
  scan: [
    'M4 8V5a1 1 0 0 1 1-1h3',
    'M16 4h3a1 1 0 0 1 1 1v3',
    'M20 16v3a1 1 0 0 1-1 1h-3',
    'M8 20H5a1 1 0 0 1-1-1v-3',
    'M8 8v8',
    'M11 8v8',
    'M14 8v8',
    'M16.5 8v8',
  ],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-4-4'],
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
