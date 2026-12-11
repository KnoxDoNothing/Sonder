import { describe, expect, it, vi } from 'vitest';
import { CameraController, constraintsFor, type MediaDevicesLike } from './controller';
import { CameraError, CameraSupersededError, classifyCameraError } from './errors';

class FakeTrack extends EventTarget {
  stopped = false;
  stop() { this.stopped = true; }
}
class FakeStream {
  tracks = [new FakeTrack()];
  getTracks() { return this.tracks; }
  getVideoTracks() { return this.tracks; }
}
const asStream = (s: FakeStream) => s as unknown as MediaStream;
const domErr = (name: string) => Object.assign(new Error(name), { name });

function deferredDevices() {
  const pending: { resolve: (s: MediaStream) => void; reject: (e: unknown) => void; constraints: MediaStreamConstraints }[] = [];
  const devices: MediaDevicesLike = {
    getUserMedia: (constraints) => new Promise((resolve, reject) => pending.push({ resolve, reject, constraints })),
  };
  return { devices, pending };
}

describe('CameraController', () => {
  it('stops the previous stream before requesting a new one (camera switch)', async () => {
    const first = new FakeStream();
    const second = new FakeStream();
    const order: string[] = [];
    const queue = [first, second];
    const devices: MediaDevicesLike = {
      getUserMedia: async () => {
        order.push(`request(firstStopped=${first.tracks[0].stopped})`);
        return asStream(queue.shift()!);
      },
    };
    const c = new CameraController(devices);
    await c.start('environment');
    await c.start('user');
    expect(order).toEqual(['request(firstStopped=false)', 'request(firstStopped=true)']);
    expect(first.tracks[0].stopped).toBe(true);
    expect(second.tracks[0].stopped).toBe(false);
    expect(c.active).toBe(asStream(second));
  });

  it('stop() releases every track and clears the active stream', async () => {
    const s = new FakeStream();
    const c = new CameraController({ getUserMedia: async () => asStream(s) });
    await c.start('environment');
    c.stop();
    expect(s.tracks[0].stopped).toBe(true);
    expect(c.active).toBeNull();
  });

  it('a start() that resolves after stop() releases the late stream (no leaked camera)', async () => {
    const { devices, pending } = deferredDevices();
    const c = new CameraController(devices);
    const p = c.start('environment');
    c.stop(); // e.g. user left the page while the permission prompt was open
    const late = new FakeStream();
    pending[0].resolve(asStream(late));
    await expect(p).rejects.toBeInstanceOf(CameraSupersededError);
    expect(late.tracks[0].stopped).toBe(true);
    expect(c.active).toBeNull();
  });

  it('when two starts overlap, only the newest stream survives', async () => {
    const { devices, pending } = deferredDevices();
    const c = new CameraController(devices);
    const p1 = c.start('environment');
    const p2 = c.start('user');
    const s1 = new FakeStream();
    const s2 = new FakeStream();
    pending[1].resolve(asStream(s2));
    pending[0].resolve(asStream(s1)); // older request finishes last
    await expect(p1).rejects.toBeInstanceOf(CameraSupersededError);
    await expect(p2).resolves.toBe(asStream(s2));
    expect(s1.tracks[0].stopped).toBe(true);
    expect(s2.tracks[0].stopped).toBe(false);
    expect(c.active).toBe(asStream(s2));
  });

  it('a superseded rejection is not reported as a camera error', async () => {
    const { devices, pending } = deferredDevices();
    const c = new CameraController(devices);
    const p = c.start('environment');
    c.stop();
    pending[0].reject(domErr('NotAllowedError'));
    await expect(p).rejects.toBeInstanceOf(CameraSupersededError);
  });

  it('notifies when the OS ends the track and releases the stream', async () => {
    const s = new FakeStream();
    const onEnded = vi.fn();
    const c = new CameraController({ getUserMedia: async () => asStream(s) }, onEnded);
    await c.start('environment');
    s.tracks[0].dispatchEvent(new Event('ended'));
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(c.active).toBeNull();
  });

  it('does not fire onEnded for a track we stopped ourselves', async () => {
    const s = new FakeStream();
    const onEnded = vi.fn();
    const c = new CameraController({ getUserMedia: async () => asStream(s) }, onEnded);
    await c.start('environment');
    c.stop();
    s.tracks[0].dispatchEvent(new Event('ended'));
    expect(onEnded).not.toHaveBeenCalled();
  });

  it('retries once with bare constraints on OverconstrainedError', async () => {
    const s = new FakeStream();
    const calls: MediaStreamConstraints[] = [];
    const c = new CameraController({
      getUserMedia: async (con) => {
        calls.push(con);
        if (calls.length === 1) throw domErr('OverconstrainedError');
        return asStream(s);
      },
    });
    await expect(c.start('user')).resolves.toBe(asStream(s));
    expect(calls).toHaveLength(2);
    expect(calls[1]).toEqual({ video: true, audio: false });
  });

  it('maps permission failure to a CameraError of kind "denied"', async () => {
    const c = new CameraController({ getUserMedia: async () => { throw domErr('NotAllowedError'); } });
    await expect(c.start('environment')).rejects.toMatchObject({ name: 'CameraError', kind: 'denied' });
  });

  it('reports "unsupported" when mediaDevices is missing', async () => {
    const c = new CameraController(undefined);
    await expect(c.start('environment')).rejects.toBeInstanceOf(CameraError);
    await expect(c.start('environment')).rejects.toMatchObject({ kind: 'unsupported' });
  });

  it('requests video only, never audio, preferring the requested facing mode', () => {
    const con = constraintsFor('environment');
    expect(con.audio).toBe(false);
    expect((con.video as MediaTrackConstraints).facingMode).toEqual({ ideal: 'environment' });
  });
});

describe('classifyCameraError', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['PermissionDeniedError', 'denied'],
    ['NotFoundError', 'no-camera'],
    ['NotReadableError', 'in-use'],
    ['AbortError', 'in-use'],
    ['SecurityError', 'insecure'],
    ['SomethingElse', 'unknown'],
  ])('%s -> %s', (name, kind) => {
    expect(classifyCameraError(domErr(name))).toBe(kind);
  });
  it('handles non-error values', () => {
    expect(classifyCameraError(null)).toBe('unknown');
    expect(classifyCameraError('x')).toBe('unknown');
  });
});
