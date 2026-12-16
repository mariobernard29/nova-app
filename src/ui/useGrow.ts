import { useEffect, useId, useState } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent } from 'react-native';

/** 0 → 1 entrance progress (ease-out) for SVG charts; jumps straight to 1 with Reduce Motion. */
export function useGrow(duration = 800): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    let raf = 0;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) return setT(1);
      const t0 = Date.now();
      const tick = () => {
        const k = Math.min(1, (Date.now() - t0) / duration);
        setT(1 - (1 - k) ** 3);
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [duration]);
  return t;
}

/** Measured width of a chart container. */
export function useWidth(initial = 300) {
  const [w, setW] = useState(initial);
  return [w, (e: LayoutChangeEvent) => setW(Math.max(80, e.nativeEvent.layout.width))] as const;
}

/** Unique, url()-safe id for SVG gradients (ids are global to the page on web). */
export const useSvgId = (prefix: string) => prefix + useId().replace(/[^a-zA-Z0-9]/g, '');
