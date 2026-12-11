import { useEffect, useRef, type ReactNode } from 'react';

export interface DialogAction {
  label: string;
  onClick: () => void;
  kind?: 'primary' | 'danger' | 'plain';
  disabled?: boolean;
}

/** Accessible modal: Escape closes, focus moves into it and returns to the opener, background taps close it. */
export function Dialog({ title, children, actions, onClose, busy = false }: { title: string; children: ReactNode; actions: DialogAction[]; onClose: () => void; busy?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [onClose, busy]);

  const cls = (k: DialogAction['kind']) =>
    k === 'primary'
      ? 'bg-cocoa text-cream'
      : k === 'danger'
        ? 'bg-[#8a3b2e] text-cream'
        : 'border border-cocoa/20 bg-white/60 text-cocoa';

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-cocoa/45" onClick={() => !busy && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="safe-bottom mx-auto max-h-[90%] w-full max-w-md overflow-y-auto rounded-t-3xl bg-cream p-6 outline-none"
      >
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <div className="mt-3 text-sm leading-relaxed text-cocoa-soft">{children}</div>
        <div className="mt-6 space-y-3">
          {actions.map((a) => (
            <button key={a.label} type="button" disabled={a.disabled || busy} onClick={a.onClick} className={`block w-full rounded-full px-6 py-3.5 text-center text-base font-semibold disabled:opacity-40 ${cls(a.kind)}`}>
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
