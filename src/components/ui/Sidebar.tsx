import { NavLink } from 'react-router-dom';
import { navItems } from '../../navigation';
import { useI18n } from '../../contexts/I18nContext';
import { useData } from '../../contexts/DataContext';
import { motion } from 'framer-motion';
import { PILL_SPRING } from '../../design/motion';
import { cx } from '../../ui';

// Боковое меню на широких экранах: свёрнутое — только иконки
export default function Sidebar({ open }: { open: boolean }) {
  const { t } = useI18n();
  // Неоткрытые капсулы — точка на «Профиле»
  const { loot } = useData();

  return (
    <>
      {/* Прослойка, чтобы контент не уходил под фиксированное меню */}
      <div className={cx('hidden md:block shrink-0 transition-[width] duration-300', open ? 'w-50' : 'w-20')} />

      <aside
        className={cx(
          'hidden md:flex flex-col fixed top-16 left-0 h-[calc(100dvh-64px)] z-40 transition-[width] duration-300',
          open ? 'w-45' : 'w-18',
        )}
      >
        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map(({ to, labelKey, icon: Icon }) => {
            const label = t.nav[labelKey];
            return (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                title={open ? undefined : label}
                className={({ isActive }) =>
                  cx(
                    'relative flex items-center gap-3.5 rounded-2xl px-3 py-2.5 text-sm transition-colors',
                    isActive ? 'font-semibold text-accent-ink' : 'font-medium text-muted hover:bg-inset hover:text-fg',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                {/* Подсветка переезжает к новой вкладке, а не перескакивает */}
                {isActive && <motion.span layoutId="sidebar-pill" transition={PILL_SPRING} aria-hidden className="absolute inset-0 rounded-2xl bg-accent-soft" />}
                <span className="relative shrink-0">
                  <Icon size={22} />
                  {to === '/profile' && loot.capsules > 0 && (
                    <span aria-hidden className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-bg bg-accent" />
                  )}
                </span>
                {/* Подпись плавно исчезает, когда меню свёрнуто */}
                <span
                  className={cx(
                    'relative whitespace-nowrap overflow-hidden transition-all duration-300',
                    open ? 'opacity-100 w-auto' : 'opacity-0 w-0',
                  )}
                >
                  {label}
                </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
