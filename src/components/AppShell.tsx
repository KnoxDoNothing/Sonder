import { NavLink, Outlet, useLocation } from 'react-router-dom';

const tabs = [
  { to: '/', label: 'Home', end: true, d: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z' },
  { to: '/guide', label: '拍攝攻略', d: 'M4 5a2 2 0 0 1 2-2h12v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h12' },
  { to: '/camera', label: 'AI Camera', d: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z' },
  { to: '/gallery', label: '我的美照', d: 'M4 4h16v16H4zM4 15l5-5 4 4 3-3 4 4' },
  { to: '/profile', label: '我的偏好', d: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0' },
];

export function AppShell() {
  const immersive = useLocation().pathname === '/camera';
  return (
    <div className="min-h-full">
      <main><Outlet /></main>
      {immersive ? null : <nav aria-label="主要導覽" className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-cocoa/10 bg-cream/95 backdrop-blur">
        <ul className="mx-auto flex max-w-md">
          {tabs.map((t) => (
            <li key={t.to} className="flex-1">
              <NavLink to={t.to} end={t.end} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[11px] ${isActive ? 'text-cocoa' : 'text-stone'}`}>
                {({ isActive }) => (
                  <>
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={isActive ? '#9c7b43' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={t.d} /></svg>
                    <span className={isActive ? 'font-semibold' : ''}>{t.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>}
    </div>
  );
}
