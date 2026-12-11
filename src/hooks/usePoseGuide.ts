import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ShotType } from '@/types/content';
import type { TargetImage } from '@/features/target/types';
import { CommandSmoother, evaluate, framingFromTarget, phoneTiltCommand, presetFraming, type Framing, type LiveCommand } from '@/services/pose/commands';
import { measure } from '@/services/pose/geometry';
import { PoseModelError } from '@/services/pose/model';

export type PoseGuideStatus = 'off' | 'loading' | 'ready' | 'unavailable';
export type PoseUnavailable = 'model-missing' | 'model-invalid' | 'runtime-failed';

const FRAME_MS = 200; // ~5 detections per second: enough for guidance, gentle on the battery

interface Options {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** The camera is live and the user wants on-device checks. Everything stops when false. */
  enabled: boolean;
  shotType: ShotType;
  mirrored: boolean;
  /** The target photo, measured once with the same pose model to get the expected composition. */
  target: TargetImage | null;
  /** Phone roll in degrees from the device sensor (optional). */
  rollDeg: number | null;
}

/**
 * Runs MediaPipe Pose on the live video, entirely on the device (nothing is uploaded), and turns what it sees into at most
 * two simple commands. The pose library is loaded only when this hook is enabled.
 */
export function usePoseGuide({ videoRef, enabled, shotType, mirrored, target, rollDeg }: Options) {
  const [status, setStatus] = useState<PoseGuideStatus>('off');
  const [reason, setReason] = useState<PoseUnavailable | null>(null);
  const [commands, setCommands] = useState<LiveCommand[]>([]);
  const [framingSource, setFramingSource] = useState<Framing['source']>('preset');
  const framingRef = useRef<Framing>(presetFraming(shotType));
  const live = useRef({ shotType, mirrored, rollDeg });
  useEffect(() => {
    live.current = { shotType, mirrored, rollDeg };
  });

  useEffect(() => {
    if (!enabled) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reflects the external engine lifecycle
      setStatus('off');
      setCommands([]);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let engine: Awaited<ReturnType<typeof import('@/services/pose/landmarker').createVideoEngine>> | null = null;
    const smoother = new CommandSmoother();
    let lastIds = '';
    setStatus('loading');
    setReason(null);

    (async () => {
      try {
        const lib = await import('@/services/pose/landmarker');
        // 1) Measure the target photo with the same model, so "expected composition" comes from the picture itself.
        framingRef.current = presetFraming(live.current.shotType);
        if (target) {
          try {
            const bmp = await createImageBitmap(new Blob([target.bytes], { type: target.mime }));
            const lms = await lib.analyzeStill(bmp);
            const aspect = bmp.width / bmp.height;
            bmp.close();
            if (lms) framingRef.current = framingFromTarget(measure(lms, { shotType: live.current.shotType, mirrored: false, aspect }), live.current.shotType);
          } catch (e) {
            if (e instanceof PoseModelError) throw e;
            /* an unreadable target just means "use the preset" */
          }
        }
        if (cancelled) return;
        setFramingSource(framingRef.current.source);

        // 2) Live loop.
        engine = await lib.createVideoEngine();
        if (cancelled) { engine.close(); return; }
        setStatus('ready');

        const tick = () => {
          if (cancelled) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2 && !v.paused && v.videoWidth > 0 && !document.hidden) {
            try {
              const lms = engine!.detect(v, performance.now());
              const cur = live.current;
              const m = lms ? measure(lms, { shotType: cur.shotType, mirrored: cur.mirrored, aspect: v.videoWidth / v.videoHeight }) : null;
              const frame = evaluate(m, framingRef.current, cur.shotType);
              const tilt = phoneTiltCommand(cur.rollDeg);
              const shown = smoother.push(tilt && !frame.some((c) => c.id === 'no-person') ? [...frame, tilt] : frame);
              const idsNow = shown.map((c) => c.id).join('|');
              if (idsNow !== lastIds) { lastIds = idsNow; setCommands(shown); }
            } catch {
              /* a single failed frame is skipped */
            }
          }
          timer = setTimeout(tick, FRAME_MS);
        };
        tick();
      } catch (e) {
        if (cancelled) return;
        setReason(e instanceof PoseModelError ? e.kind : 'runtime-failed');
        setStatus('unavailable');
      }
    })();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      engine?.close();
      setCommands([]);
    };
  }, [enabled, target, videoRef]);

  return { status, reason, commands, framingSource };
}
