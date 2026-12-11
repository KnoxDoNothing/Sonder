import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useGoBack } from '@/hooks/useGoBack';

export function PageHeader({ title, back = true, right }: { title: string; back?: boolean; right?: ReactNode }) {
  const goBack = useGoBack();
  return (
    <header className="safe-top sticky top-0 z-20 bg-cream/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-md items-center gap-2 px-4">
        {back ? (
          <button type="button" aria-label="返回" onClick={goBack} className="-ml-2 grid h-10 w-10 place-items-center rounded-full active:bg-cream-deep">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>
        ) : null}
        <h1 className="flex-1 truncate font-display text-xl font-semibold">{title}</h1>
        {right}
      </div>
    </header>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-md px-4 pb-28 pt-2">{children}</div>;
}

export function Chip({ active, onClick, children }: { active?: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm transition-colors ${active ? 'border-cocoa bg-cocoa text-cream' : 'border-cocoa/15 bg-white/60 text-cocoa-soft'}`}
    >
      {children}
    </button>
  );
}

export function PrimaryButton({ children, to, onClick, disabled }: { children: ReactNode; to?: string; onClick?: () => void; disabled?: boolean }) {
  const cls = `block w-full rounded-full bg-cocoa px-6 py-4 text-center text-base font-semibold text-cream shadow-[0_6px_20px_-8px_rgba(62,47,39,0.6)] active:scale-[0.99] ${disabled ? 'pointer-events-none opacity-40' : ''}`;
  if (to && !disabled) return <Link to={to} className={cls}>{children}</Link>;
  return <button type="button" onClick={onClick} disabled={disabled} className={cls}>{children}</button>;
}

export function SecondaryButton({ children, to, onClick }: { children: ReactNode; to?: string; onClick?: () => void }) {
  const cls = 'block w-full rounded-full border border-cocoa/20 bg-white/50 px-6 py-3.5 text-center text-base text-cocoa active:bg-cream-deep';
  if (to) return <Link to={to} className={cls}>{children}</Link>;
  return <button type="button" onClick={onClick} className={cls}>{children}</button>;
}

/** Honest placeholder for features that are scheduled for a later phase. */
export function PhasePending({ title, phase, what, instead }: { title: string; phase: number; what: string[]; instead?: { to: string; label: string } }) {
  return (
    <>
      <PageHeader title={title} />
      <Page>
        <div className="frame mt-4 rounded-3xl bg-white/60 p-6">
          <p className="font-display text-lg font-semibold">這個功能還沒完成</p>
          <p className="mt-2 text-sm leading-relaxed text-cocoa-soft">預計在第 {phase} 階段實作。目前沒有任何假資料或假分析，所以這一頁暫時是空的。</p>
          <ul className="mt-4 space-y-2 text-sm text-cocoa-soft">
            {what.map((w) => (
              <li key={w} className="flex gap-2"><span aria-hidden className="mt-2 h-1 w-1 shrink-0 rounded-full bg-gold" />{w}</li>
            ))}
          </ul>
          <div className="frame-b h-2" />
        </div>
        {instead ? <div className="mt-5"><SecondaryButton to={instead.to}>{instead.label}</SecondaryButton></div> : null}
      </Page>
    </>
  );
}
