import { NavLink } from 'react-router';
import { cn } from '@/lib/cn';

const TABS = [
  { to: '/app/settings', label: 'Preferences', end: true },
  { to: '/app/settings/categories', label: 'Categories', end: false },
];

/** Sub-navigation between settings pages. */
export function SettingsTabs() {
  return (
    <nav aria-label="Settings sections" className="mb-2 flex gap-1 border-b border-line">
      {TABS.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end={tab.end}
          className={({ isActive }) =>
            cn(
              '-mb-px border-b-2 px-3 py-2 text-[13px] font-medium outline-none transition-colors focus-visible:outline-2 focus-visible:outline-brand',
              isActive
                ? 'border-brand text-brand'
                : 'border-transparent text-ink-muted hover:text-ink',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
