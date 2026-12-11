import { useCallback, useEffect, useRef, useState } from 'react';
import { clampXform, distance, zoomAt, type Xform } from './zoom';

/** Full-screen viewer: pinch or double-tap to zoom, drag to pan. Buttons exist for people who cannot pinch. */
export function ImageViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [t, setT] = useState<Xform>({ scale: 1, x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; t: Xform } | null>(null);
  const lastTap = useRef(0);

  const box = () => {
    const r = boxRef.current?.getBoundingClientRect();
    return { w: r?.width ?? 1, h: r?.height ?? 1, cx: (r?.left ?? 0) + (r?.width ?? 0) / 2, cy: (r?.top ?? 0) + (r?.height ?? 0) / 2 };
  };
  const rel = useCallback((p: { x: number; y: number }) => { const b = box(); return { x: p.x - b.cx, y: p.y - b.cy }; }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const zoomBy = (f: number) => setT((cur) => zoomAt(cur, f, { x: 0, y: 0 }, box()));

  const down = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { dist: distance(a, b), t };
    }
  };
  const move = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, cur);
    if (pointers.current.size === 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const f = distance(a, b) / Math.max(1, gesture.current.dist);
      const mid = rel({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      setT(zoomAt(gesture.current.t, f, mid, box()));
    } else if (pointers.current.size === 1) {
      setT((c) => (c.scale > 1 ? clampXform({ ...c, x: c.x + cur.x - prev.x, y: c.y + cur.y - prev.y }, box()) : c));
    }
  };
  const up = (e: React.PointerEvent) => {
    const wasSingle = pointers.current.size === 1;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    if (wasSingle) {
      const now = Date.now();
      if (now - lastTap.current < 300) setT((c) => (c.scale > 1 ? { scale: 1, x: 0, y: 0 } : zoomAt(c, 2.5, rel({ x: e.clientX, y: e.clientY }), box())));
      lastTap.current = now;
    }
  };

  const btn = 'grid h-11 min-w-11 place-items-center rounded-full bg-white/15 px-3 text-sm text-white backdrop-blur';
  return (
    <div role="dialog" aria-modal="true" aria-label="放大檢視" data-testid="image-viewer" className="fixed inset-0 z-[60] flex flex-col bg-black">
      <div className="safe-top flex items-center justify-between px-3 py-2">
        <button type="button" aria-label="關閉放大檢視" className={btn} onClick={onClose}>✕</button>
        <div className="flex gap-2">
          <button type="button" aria-label="縮小" className={btn} onClick={() => zoomBy(1 / 1.5)}>−</button>
          <button type="button" aria-label="放大" className={btn} onClick={() => zoomBy(1.5)}>＋</button>
          <button type="button" aria-label="重設大小" className={btn} onClick={() => setT({ scale: 1, x: 0, y: 0 })}>重設</button>
        </div>
      </div>
      <div ref={boxRef} className="relative min-h-0 flex-1 touch-none select-none overflow-hidden" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <img
          src={src}
          alt={alt}
          draggable={false}
          data-testid="viewer-image"
          data-scale={t.scale.toFixed(2)}
          className="absolute inset-0 h-full w-full object-contain"
          style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.scale})`, transformOrigin: 'center' }}
        />
      </div>
      <p className="safe-bottom px-4 pb-3 pt-1 text-center text-xs text-white/70">兩指縮放、點兩下放大、拖曳移動</p>
    </div>
  );
}
