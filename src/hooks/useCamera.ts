import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraController, type Facing } from '@/services/camera/controller';
import { CameraError, CameraSupersededError, type CameraErrorKind } from '@/services/camera/errors';

export type CameraStatus = 'idle' | 'starting' | 'live' | 'paused' | 'error';

/**
 * Camera lifecycle for a <video> element:
 *  - releases the stream on unmount, when the page is hidden (iOS background / tab switch), and on switch;
 *  - resumes automatically when the page becomes visible again, if the user had it running;
 *  - surfaces OS-initiated track endings as "paused".
 */
export function useCamera(initialFacing: Facing = 'environment') {
  const videoRef = useRef<HTMLVideoElement>(null);
  const ctrlRef = useRef<CameraController | null>(null);
  const wantRef = useRef(false);
  const facingRef = useRef<Facing>(initialFacing);
  const [status, setStatus] = useState<CameraStatus>('idle');
  const [error, setError] = useState<CameraErrorKind | null>(null);
  const [facing, setFacingState] = useState<Facing>(initialFacing);
  const [videoSize, setVideoSize] = useState<{ w: number; h: number } | null>(null);

  const detach = useCallback(() => {
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.srcObject = null;
    }
  }, []);

  const getCtrl = useCallback(() => {
    if (!ctrlRef.current) {
      ctrlRef.current = new CameraController(typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined, () => {
        detach();
        setStatus('paused');
      });
    }
    return ctrlRef.current;
  }, [detach]);

  const start = useCallback(
    async (f: Facing = facingRef.current) => {
      wantRef.current = true;
      setError(null);
      setStatus('starting');
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        wantRef.current = false;
        setError('insecure');
        setStatus('error');
        return;
      }
      const ctrl = getCtrl();
      try {
        const stream = await ctrl.start(f);
        const v = videoRef.current;
        if (!v) {
          ctrl.stop();
          return;
        }
        v.srcObject = stream;
        v.muted = true;
        v.playsInline = true;
        try {
          await v.play();
        } catch (e) {
          // play() is aborted when srcObject is replaced by a newer start(); that is not a failure.
          if (ctrl.active !== stream) return;
          throw e;
        }
        facingRef.current = f;
        setFacingState(f);
        setVideoSize({ w: v.videoWidth, h: v.videoHeight });
        setStatus('live');
      } catch (e) {
        if (e instanceof CameraSupersededError) return;
        wantRef.current = false;
        detach();
        setError(e instanceof CameraError ? e.kind : 'unknown');
        setStatus('error');
      }
    },
    [detach, getCtrl],
  );

  const stop = useCallback(() => {
    wantRef.current = false;
    ctrlRef.current?.stop();
    detach();
    setStatus('idle');
  }, [detach]);

  const switchFacing = useCallback(() => start(facingRef.current === 'environment' ? 'user' : 'environment'), [start]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        if (wantRef.current) {
          ctrlRef.current?.stop();
          detach();
          setStatus('paused');
        }
      } else if (wantRef.current) {
        void start(facingRef.current);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [detach, start]);

  // Always release the camera when leaving the page.
  useEffect(() => {
    const v = videoRef.current;
    return () => {
      wantRef.current = false;
      ctrlRef.current?.stop();
      if (v) {
        v.pause();
        v.srcObject = null;
      }
    };
  }, []);

  return { videoRef, status, error, facing, videoSize, start, stop, switchFacing };
}
