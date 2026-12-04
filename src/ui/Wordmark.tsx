import { Image } from 'react-native';

import { currentScheme } from '@/theme/tokens';

const ASSETS = {
  wordmark: { dark: require('../../assets/brand/wordmark.png'), light: require('../../assets/brand/wordmark-dark.png') },
  lockup: { dark: require('../../assets/brand/lockup.png'), light: require('../../assets/brand/lockup-dark.png') },
  wave: { dark: require('../../assets/brand/wave.png'), light: require('../../assets/brand/wave-dark.png') },
};

// Aspect ratios of the trimmed brand assets (tools/brand/build_assets.py).
const RATIO = { wordmark: 1381 / 267, lockup: 1774 / 247, wave: 1024 / 456 } as const;

/** The real NŌVA logo: ivory on the dark theme, brand black on the light theme. */
export function Wordmark({ height = 16, variant = 'wordmark' }: { height?: number; variant?: keyof typeof RATIO }) {
  return (
    <Image
      source={ASSETS[variant][currentScheme()]}
      style={{ height, width: height * RATIO[variant] }}
      resizeMode="contain"
      accessible
      accessibilityRole="header"
      accessibilityLabel="NŌVA"
    />
  );
}
