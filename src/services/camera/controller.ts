import { CameraError, CameraSupersededError, classifyCameraError } from './errors';

export type Facing = 'user' | 'environment';

export interface MediaDevicesLike {
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
}

export function constraintsFor(facing: Facing): MediaStreamConstraints {
  return {
    audio: false,
    video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  };
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

/**
 * Owns at most one live MediaStream.
 *  - start() always releases the previous stream BEFORE asking for a new one
 *    (iOS cannot always open two cameras at once).
 *  - A start() that is overtaken by a newer start()/stop() while awaiting
 *    permission releases its late stream and throws CameraSupersededError,
 *    so a slow permission prompt can never leak a running camera.
 */
export class CameraController {
  private stream: MediaStream | null = null;
  private seq = 0;
  private endedHandler: (() => void) | null = null;

  constructor(private devices: MediaDevicesLike | undefined, private onEnded?: () => void) {}

  get active(): MediaStream | null {
    return this.stream;
  }

  async start(facing: Facing): Promise<MediaStream> {
    if (!this.devices?.getUserMedia) throw new CameraError('unsupported');
    const my = ++this.seq;
    this.release();

    let stream: MediaStream;
    try {
      stream = await this.devices.getUserMedia(constraintsFor(facing));
    } catch (err) {
      if (my !== this.seq) throw new CameraSupersededError();
      const kind = classifyCameraError(err);
      // Some devices reject the ideal-resolution request; retry once with bare constraints.
      if ((err as { name?: string })?.name === 'OverconstrainedError') {
        try {
          stream = await this.devices.getUserMedia({ video: true, audio: false });
        } catch (err2) {
          if (my !== this.seq) throw new CameraSupersededError();
          throw new CameraError(classifyCameraError(err2), err2);
        }
      } else {
        throw new CameraError(kind, err);
      }
    }

    if (my !== this.seq) {
      stopStream(stream);
      throw new CameraSupersededError();
    }

    this.stream = stream;
    // The OS can end a track on its own (camera taken by a call, permission revoked).
    this.endedHandler = () => {
      if (this.stream === stream) {
        this.release();
        this.onEnded?.();
      }
    };
    stream.getVideoTracks().forEach((t) => t.addEventListener('ended', this.endedHandler!));
    return stream;
  }

  /** Releases the camera and cancels any start() still waiting. */
  stop(): void {
    this.seq++;
    this.release();
  }

  private release(): void {
    const s = this.stream;
    this.stream = null;
    if (s) {
      if (this.endedHandler) s.getVideoTracks().forEach((t) => t.removeEventListener('ended', this.endedHandler!));
      stopStream(s);
    }
    this.endedHandler = null;
  }
}
