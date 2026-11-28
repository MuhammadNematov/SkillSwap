import { useEffect, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useNotificationsHub, useUnreadCount } from '../../hooks/useNotifications'
import { useAdminCounts, useModCounts } from '../../hooks/useStaffCounts'
import Avatar from '../Avatar'
import Icon, { type IconName } from '../Icon'
import LanguageSwitcher from '../LanguageSwitcher'
import Logo from '../Logo'
import Tag from './Tag'

interface NavItem {
  to: string
  key: string // staffUi.nav.<key>
  icon: IconName
  end?: boolean
  badge?: number
}

function SideLink({ item }: { item: NavItem }) {
  const { t } = useTranslation()
  return (
    <NavLink
      to={item.to}
      end={item.end}
      className={({ isActive }) =>
        `flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${isActive ? 'bg-ink/[0.1] text-ink shadow-[inset_3px_0_0_var(--role)]' : 'text-ink-soft hover:bg-ink/[0.06] hover:text-ink'}`
      }
    >
      <Icon name={item.icon} />
      <span className="flex-1">{t(`staffUi.nav.${item.key}`)}</span>
      {!!item.badge && (
        <span
          className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-[var(--role)] px-1.5 text-[11px] font-bold text-[#0A0C18]"
          aria-label={t('staffUi.newWork', { count: item.badge })}
        >
          {item.badge > 99 ? '99+' : item.badge}
        </span>
      )}
    </NavLink>
  )
}

// Общий каркас кабинетов сотрудников: тёмное (всегда ночное) левое меню с меткой роли и бейджами, на телефоне выезжает по кнопке;
// сверху стеклянная полоса с заголовком раздела. Цвет роли: модератор мятный, админ коралловый, суперадмин жёлтый.
const ROLE_COLOR: Record<string, string> = { Moderator: '#2EE6A6', Admin: '#FF6B4A', SuperAdmin: '#FFD23F' }
export default function StaffLayout() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  useNotificationsHub()
  const unread = useUnreadCount()

  const isMod = user?.role === 'Moderator'
  const base = isMod ? '/moderation' : '/admin'
  const adminCounts = useAdminCounts(!isMod)
  const modCounts = useModCounts(isMod)

  const items: NavItem[] = isMod
    ? [
        { to: '/moderation', key: 'overview', icon: 'dashboard', end: true },
        { to: '/moderation/queue', key: 'queue', icon: 'inbox', badge: modCounts.queue.data },
        { to: '/moderation/mine', key: 'mine', icon: 'folder', badge: modCounts.mine.data },
        { to: '/moderation/appeals', key: 'modAppeals', icon: 'appeal', badge: modCounts.appeals.data },
        { to: '/moderation/notifications', key: 'notifications', icon: 'bell', badge: unread },
      ]
    : [
        { to: '/admin', key: 'overview', icon: 'dashboard', end: true },
        { to: '/admin/cases', key: 'cases', icon: 'scale', badge: adminCounts.openCases.data },
        { to: '/admin/bans', key: 'bans', icon: 'ban', badge: adminCounts.bans.data },
        { to: '/admin/users', key: 'users', icon: 'users' },
        { to: '/admin/suggestions', key: 'suggestions', icon: 'lightbulb', badge: adminCounts.suggestions.data },
        { to: '/admin/skills', key: 'skills', icon: 'star' },
        { to: '/admin/categories', key: 'categories', icon: 'tag' },
        { to: '/admin/staff', key: 'staff', icon: 'shield' },
        { to: '/admin/notifications', key: 'notifications', icon: 'bell', badge: unread },
      ]

  // Заголовок раздела: самый длинный пункт меню, с которого начинается адрес (обращение /cases/:id попадает в «Обращения»)
  const path = location.pathname.replace(/\/$/, '') || base
  const current = items
    .filter((i) => (i.end ? path === i.to : path === i.to || path.startsWith(`${i.to}/`)))
    .sort((a, b) => b.to.length - a.to.length)[0]
  const caseDetail = /\/cases\/[^/]+$/.test(path)
  const title = caseDetail ? t(isMod ? 'staffUi.nav.queue' : 'staffUi.nav.cases') : t(`staffUi.nav.${current?.key ?? 'overview'}`)

  useEffect(() => setMenuOpen(false), [location.pathname])

  const role = user?.role ?? 'Moderator'
  const roleLabel = t(`staffUi.role.${role}`)

  return (
    <div className="min-h-screen lg:flex">
      {menuOpen && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)} />}

      <aside
        style={{ '--role': ROLE_COLOR[role] ?? ROLE_COLOR.Moderator } as CSSProperties}
        className={`dark fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-white/10 bg-[#10162F] text-ink transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex items-center justify-between gap-2 px-5 pb-3 pt-5">
          <Link to={base} className="min-w-0">
            <Logo className="h-8 w-8" nameClassName="text-white" />
          </Link>
          <button className="rounded-full p-1 lg:hidden" aria-label={t('shell.close')} onClick={() => setMenuOpen(false)}>
            <Icon name="x" />
          </button>
        </div>

        <span className="mx-5 mb-3 self-start rounded-full bg-[var(--role)] px-2.5 py-1 text-[11px] font-bold text-[#0A0C18]">{roleLabel}</span>
        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-2" aria-label={t('shell.menu')}>
          {items.map((item) => (
            <SideLink key={item.to} item={item} />
          ))}
        </nav>

        <div className="space-y-3 border-t border-ink-line p-3">
          <div className="sm:hidden">
            <LanguageSwitcher />
          </div>
          <div className="flex items-center gap-3">
            <Avatar name={user?.name ?? ''} src={user?.avatarUrl} className="h-11 w-11" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-ink">{user?.name}</p>
              <p className="truncate text-xs text-ink-soft">{user?.email}</p>
            </div>
            <button className="grid h-9 w-9 place-items-center rounded-full text-ink-soft hover:bg-ink/[0.08] hover:text-ink" aria-label={t('common.logout')} title={t('common.logout')} onClick={logout}>
              <Icon name="logout" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-ink-line bg-brand-50/90 px-4 py-3 backdrop-blur-xl sm:px-8">
          <button className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink-line bg-ink/[0.04] text-ink lg:hidden" aria-label={t('shell.menu')} onClick={() => setMenuOpen(true)}>
            <Icon name="menu" />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-lg font-extrabold tracking-tight text-ink sm:text-[26px]">{title}</h1>
          <Tag tone="brand" className="lg:hidden">{roleLabel}</Tag>
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          <Link
            to={`${base}/notifications`}
            aria-label={t('notifications.title')}
            className="relative grid h-11 w-11 shrink-0 place-items-center rounded-full border border-ink-line bg-ink/[0.04] text-ink hover:border-ink-faint"
          >
            <Icon name="bell" />
            {unread > 0 && (
              <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-brand-50 bg-[#FF6B4A] px-1 text-[10px] font-bold text-[#0A0C18]">
                {unread > 9 ? '9+' : unread}
              </span>
            )}
          </Link>
        </header>

        <main className="mx-auto w-full max-w-[1200px] space-y-5 p-4 sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
