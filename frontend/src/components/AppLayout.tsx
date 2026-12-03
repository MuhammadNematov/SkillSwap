import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { getExchangeRequests, getExchanges } from '../api/exchanges'
import { useAuth } from '../hooks/useAuth'
import { useNotificationsHub, useUnreadCount } from '../hooks/useNotifications'
import Avatar from './Avatar'
import Icon, { type IconName } from './Icon'
import LanguageSwitcher from './LanguageSwitcher'
import Logo from './Logo'

interface NavItem {
  to: string
  key: string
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
        `flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${
          isActive ? 'bg-ink/[0.06] text-ink' : 'text-ink-soft hover:bg-ink/[0.04] hover:text-ink'
        }`
      }
    >
      <Icon name={item.icon} />
      <span className="flex-1">{t(`nav.${item.key}`)}</span>
      {!!item.badge && (
        <span className="grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-brand-600 px-1.5 text-[11px] font-bold text-white">
          {item.badge > 9 ? '9+' : item.badge}
        </span>
      )}
    </NavLink>
  )
}

// Оболочка личного кабинета: боковое меню на фоне страницы, стеклянная верхняя панель. На телефоне меню выезжает.
export default function AppLayout() {
  const { t } = useTranslation()
  const { user, logout } = useAuth()
  useNotificationsHub()
  const unread = useUnreadCount()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')

  // Бейджи в меню: ждущие ответа заявки и непрочитанные сообщения (те же запросы, что на страницах: кэш общий)
  const incoming = useQuery({ queryKey: ['requests', 'in'], queryFn: () => getExchangeRequests('in') })
  const exchanges = useQuery({ queryKey: ['exchanges'], queryFn: getExchanges })
  const pending = (incoming.data ?? []).filter((r) => r.status === 'Pending').length
  const unreadMessages = (exchanges.data ?? []).reduce((sum, e) => sum + (e.unreadMessages ?? 0), 0)

  const menu: NavItem[] = [
    { to: '/app', key: 'home', icon: 'home', end: true },
    { to: '/app/matches', key: 'matches', icon: 'search' },
    { to: '/app/exchanges', key: 'exchanges', icon: 'swap', badge: pending },
    { to: '/app/messages', key: 'messages', icon: 'message', badge: unreadMessages },
    { to: '/app/calendar', key: 'calendar', icon: 'calendar' },
  ]
  const activity: NavItem[] = [
    { to: '/app/notifications', key: 'notifications', icon: 'bell', badge: unread },
    { to: '/app/reviews', key: 'reviews', icon: 'star' },
    { to: '/app/cases', key: 'cases', icon: 'scale' },
    { to: '/app/profile', key: 'profile', icon: 'user' },
    { to: '/app/settings', key: 'settings', icon: 'settings' },
  ]

  // После перехода по ссылке закрываем меню на телефоне
  useEffect(() => setMenuOpen(false), [location.pathname])

  // «Сообщения» — мессенджер: один блок от верхней панели до низа экрана, без отступов и отдельной карточки
  const fullBleed = /^\/app\/messages(\/|$)/.test(location.pathname)

  function onSearch(e: FormEvent) {
    e.preventDefault()
    const q = query.trim()
    navigate(q ? `/app/matches?q=${encodeURIComponent(q)}` : '/app/matches')
  }

  // Группы меню разделены линией; названия групп только для экранных чтецов
  const label = 'sr-only'

  return (
    <div className="min-h-screen lg:flex">
      {menuOpen && <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMenuOpen(false)} />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-ink-line bg-brand-50 transition-transform lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          menuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-[76px] items-center justify-between px-6">
          <Link to="/app">
            <Logo className="h-8 w-8" />
          </Link>
          <button className="lg:hidden" aria-label={t('shell.close')} onClick={() => setMenuOpen(false)}>
            <Icon name="x" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-2" aria-label={t('shell.menu')}>
          <p className={label}>{t('shell.sectionMenu')}</p>
          {menu.map((item) => (
            <SideLink key={item.to} item={item} />
          ))}
          <div className="!my-3 border-t border-ink-line" aria-hidden="true" />
          <p className={label}>{t('shell.sectionActivity')}</p>
          {activity.map((item) => (
            <SideLink key={item.to} item={item} />
          ))}
        </nav>

        <div className="flex items-center gap-3 border-t border-ink-line p-3">
          <Avatar name={user?.name ?? ''} src={user?.avatarUrl} className="h-11 w-11" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{user?.name}</p>
            <p className="truncate text-xs text-ink-soft">{user?.email}</p>
          </div>
          <button
            className="grid h-9 w-9 place-items-center rounded-full text-ink-soft hover:bg-ink/[0.06] hover:text-ink"
            aria-label={t('common.logout')}
            title={t('common.logout')}
            onClick={logout}
          >
            <Icon name="logout" />
          </button>
        </div>
      </aside>

      <div className={`min-w-0 flex-1 ${fullBleed ? 'flex h-dvh flex-col' : ''}`}>
        <header className="sticky top-0 z-30 flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-ink-line bg-brand-50/90 px-4 py-3.5 backdrop-blur-xl sm:px-8">
          <button
            className="grid h-11 w-11 place-items-center rounded-full border border-ink-line bg-ink/[0.04] text-ink lg:hidden"
            aria-label={t('shell.menu')}
            onClick={() => setMenuOpen(true)}
          >
            <Icon name="menu" />
          </button>
          <Link to="/app" className="lg:hidden" aria-label={t('common.appName')}>
            <Logo className="h-8 w-8" withName={false} />
          </Link>


          <form onSubmit={onSearch} className="relative min-w-[200px] max-w-[520px] flex-1">
            <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-faint">
              <Icon name="search" className="h-[18px] w-[18px]" />
            </span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('shell.searchPlaceholder')}
              aria-label={t('shell.searchPlaceholder')}
              className="input h-11 rounded-full pl-11"
            />
          </form>

          <div className="ml-auto flex items-center gap-2">
            <LanguageSwitcher />
            <Link to="/app/calendar" className="btn-primary hidden h-11 sm:inline-flex">
              <Icon name="calendar" className="h-4 w-4" />
              {t('shell.scheduleSession')}
            </Link>
            <Link
              to="/app/messages"
              aria-label={t('nav.messages')}
              className="relative grid h-11 w-11 place-items-center rounded-full border border-ink-line bg-ink/[0.04] text-ink hover:border-ink-faint"
            >
              <Icon name="message" />
              {unreadMessages > 0 && (
                <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-brand-50 bg-[#FF6B4A] px-1 text-[10px] font-bold text-[#0A0C18]">
                  {unreadMessages > 9 ? '9+' : unreadMessages}
                </span>
              )}
            </Link>
            <Link
              to="/app/notifications"
              aria-label={t('nav.notifications')}
              className="relative grid h-11 w-11 place-items-center rounded-full border border-ink-line bg-ink/[0.04] text-ink hover:border-ink-faint"
            >
              <Icon name="bell" />
              {unread > 0 && (
                <span className="absolute -right-1 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full border-2 border-brand-50 bg-[#FF6B4A] px-1 text-[10px] font-bold text-[#0A0C18]">
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>
            <Link to="/app/profile" aria-label={t('nav.profile')}>
              <Avatar name={user?.name ?? ''} src={user?.avatarUrl} className="h-11 w-11" />
            </Link>
          </div>
        </header>

        <main className={fullBleed ? 'min-h-0 w-full flex-1' : 'mx-auto w-full max-w-[1200px] p-4 sm:p-8'}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
