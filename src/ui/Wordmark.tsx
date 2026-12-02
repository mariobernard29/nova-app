import { Image } from 'react-native';

const WORDMARK = require('../../assets/brand/wordmark.png');
const LOCKUP = require('../../assets/brand/lockup.png');
const WAVE = require('../../assets/brand/wave.png');

// Aspect ratios of the trimmed brand assets (tools/brand/build_assets.py).
const RATIO = { wordmark: 1381 / 267, lockup: 1774 / 247, wave: 1024 / 456 } as const;

/** The real NŌVA logo (ivory). `variant`: wordmark only, wave + wordmark lockup, or the wave mark. */
export function Wordmark({ height = 16, variant = 'wordmark' }: { height?: number; variant?: keyof typeof RATIO }) {
  const src = variant === 'lockup' ? LOCKUP : variant === 'wave' ? WAVE : WORDMARK;
  return (
    <Image
      source={src}
      style={{ height, width: height * RATIO[variant] }}
      resizeMode="contain"
      accessible
      accessibilityRole="header"
      accessibilityLabel="NŌVA"
    />
  );
}
