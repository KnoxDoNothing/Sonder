import { useCallback, useEffect, useState } from 'react';

type IOSOrientation = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };

/**
 * Phone roll from the motion sensor, for the "keep the phone level" hint. iOS asks permission, and only from a tap, so
 * `enable()` must be called from a button. The reading is used only when the phone is held roughly upright.
 */
export function useDeviceRoll() {
  const [roll, setRoll] = useState<number | null>(null);
  const [state, setState] = useState<'off' | 'on' | 'denied' | 'unsupported'>('off');

  const enable = useCallback(async () => {
    if (typeof DeviceOrientationEvent === 'undefined') return setState('unsupported');
    const ctor = DeviceOrientationEvent as IOSOrientation;
    try {
      if (typeof ctor.requestPermission === 'function') {
        const r = await ctor.requestPermission();
        if (r !== 'granted') return setState('denied');
      }
      setState('on');
    } catch {
      setState('denied');
    }
  }, []);

  const disable = useCallback(() => { setState('off'); setRoll(null); }, []);

  useEffect(() => {
    if (state !== 'on') return;
    const on = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      // Upright phone (beta near 90°): gamma is the horizon tilt. Flat or upside-down: the reading is meaningless.
      setRoll(e.beta > 60 && e.beta < 120 ? e.gamma : null);
    };
    window.addEventListener('deviceorientation', on);
    return () => window.removeEventListener('deviceorientation', on);
  }, [state]);

  return { roll, state, enable, disable };
}
