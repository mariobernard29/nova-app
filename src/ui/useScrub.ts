import { type ComponentRef, useRef } from 'react';
import { type GestureResponderEvent, Platform, type View } from 'react-native';

const SLOP = 6;
const WEB = Platform.OS === 'web';

/**
 * Horizontal scrubbing over a chart inside a vertical scroll view. The finger is followed from the first touch;
 * once it moves sideways the chart takes the gesture (the page stops scrolling), and a vertical move scrolls as usual.
 * Spread the result on the plot's View.
 */
export function useScrub(
  onMove: (x: number) => void,
  onEnd?: () => void,
  { fromStart = true, enabled = true }: { fromStart?: boolean; enabled?: boolean } = {},
) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const start = useRef({ x: 0, y: 0 });
  /** Plot's left edge in the window: `locationX` is relative to whichever child was touched, so it can't be used. */
  const origin = useRef(0);
  if (!enabled) return {};

  const at = (e: GestureResponderEvent) => onMove(WEB ? e.nativeEvent.locationX : e.nativeEvent.pageX - origin.current);
  const sideways = (e: GestureResponderEvent) => {
    const dx = Math.abs(e.nativeEvent.pageX - start.current.x);
    return dx > SLOP && dx > Math.abs(e.nativeEvent.pageY - start.current.y);
  };
  return {
    ref,
    // A mouse has no scroll gesture to compete with, so on web the press itself starts the scrub.
    onStartShouldSetResponder: () => WEB && fromStart,
    onTouchStart: (e: GestureResponderEvent) => {
      if (WEB) return;
      const { pageX, pageY } = e.nativeEvent;
      start.current = { x: pageX, y: pageY };
      ref.current?.measureInWindow((x) => {
        origin.current = x;
        if (fromStart) onMove(pageX - x);
      });
    },
    onTouchEnd: onEnd,
    onTouchCancel: onEnd,
    onMoveShouldSetResponderCapture: (e: GestureResponderEvent) => !WEB && sideways(e),
    // Returning true keeps the native scroll view from stealing the gesture.
    onResponderGrant: (e: GestureResponderEvent) => {
      at(e);
      return true;
    },
    onResponderMove: at,
    onResponderTerminationRequest: () => false,
    onResponderRelease: onEnd,
    onResponderTerminate: onEnd,
  };
}
