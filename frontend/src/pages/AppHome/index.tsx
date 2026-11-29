import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { USE_MOCKS } from '../../api/config'
import { getDashboard } from '../../api/dashboard'
import Avatar from '../../components/Avatar'
import Icon from '../../components/Icon'
import DevSeedLesson from '../../components/DevSeedLesson'
import Spinner from '../../components/Spinner'
import { useAuth } from '../../hooks/useAuth'
import { useNow } from '../../hooks/useNow'
import { formatDateTime, formatTime, isJoinWindowOpen, isSameDay } from '../../utils/dates'
import { isLocalDevHost } from '../../utils/devTools'

const greetingKey = () => {
  const h = new Date().getHours()
  return h < 5 ? 'evening' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'
}

function Tile({ value, label, to, accent }: { value: string | number; label: string; to: string; accent?: boolean }) {
  return (
    <Link to={to} className="group flex flex-col gap-1.5 rounded-3xl border border-ink-line bg-surface px-5 py-4 transition hover:-translate-y-0.5 hover:border-ink-faint">
      <span className={`font-display text-[32px] font-extrabold leading-none tracking-tight tabular-nums ${accent ? 'text-brand-600' : 'text-ink'}`}>{value}</span>
      <span className="text-[13px] text-ink-soft">{label}</span>
    </Link>
  )
}

// Главная страница личного кабинета: ближайший урок крупно со светом, дела, цифры и подборка
export default function AppHome() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const now = useNow()
  const lang = i18n.resolvedLanguage ?? 'ru'
  const { data, isLoading } = useQuery({ queryKey: ['dashboard'], queryFn: getDashboard })

  if (isLoading || !data) return <Spinner />

  const lesson = data.nextLesson
  const start = lesson ? new Date(lesson.startsAt) : null
  const mins = start ? Math.ceil((start.getTime() - now.getTime()) / 60000) : 0
  const big = !start
    ? ''
    : mins <= 0
      ? t('dashboard.lessonNow')
      : mins < 60
        ? t('dashboard.inMinutes', { count: mins })
        : mins < 24 * 60
          ? t('dashboard.inHours', { count: Math.round(mins / 60) })
          : formatDateTime(lesson!.startsAt, lang)
  const when = start ? (isSameDay(start, now) ? t('dashboard.today', { time: formatTime(lesson!.startsAt, lang) }) : formatDateTime(lesson!.startsAt, lang)) : ''
  const canJoin = !!lesson && (USE_MOCKS || isJoinWindowOpen(lesson.startsAt))

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight tracking-tight text-ink sm:text-[34px]">
          {t(`shell.greeting_${greetingKey()}`)} {user?.name?.split(' ')[0]}
        </h1>
        <p className="mt-1.5 text-[15px] text-ink-soft">{t('dashboard.summary', { lessons: data.upcomingLessons, messages: data.unreadMessages })}</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="glowcard flex min-h-[270px] flex-col justify-between gap-6 p-6 sm:p-7" data-testid="home-hero" aria-labelledby="next-lesson">
          <h2 id="next-lesson" className="text-sm font-semibold text-ink-soft">{t('dashboard.nextLesson')}</h2>
          {lesson ? (
            <>
              <div>
                <p className="font-display text-[40px] font-extrabold leading-[0.95] tracking-tight text-ink sm:text-[56px]">{big}</p>
                <p className="mt-3 text-[15px] text-ink-soft">{when}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3.5">
                  <Avatar name={lesson.partnerName} src={lesson.partnerAvatarUrl} className="h-14 w-14 text-xl" />
                  <div className="min-w-0">
                    <p className="truncate text-[17px] font-bold text-ink">{lesson.partnerName}</p>
                    <p className="truncate text-sm text-ink-soft">{lesson.title}</p>
                  </div>
                </div>
                <div className="flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
                  {canJoin ? (
                    <Link to={`/app/call/${lesson.id}`} className="btn-primary min-h-[50px] px-6">
                      <Icon name="video" className="h-4 w-4" />
                      {t('dashboard.join')}
                    </Link>
                  ) : (
                    <button className="btn-primary min-h-[50px] px-6" disabled title={t('dashboard.joinHint')}>
                      <Icon name="video" className="h-4 w-4" />
                      {t('dashboard.join')}
                    </button>
                  )}
                  <Link to="/app/calendar" className="btn-secondary min-h-[50px]">{t('nav.calendar')}</Link>
                </div>
              </div>
              {!canJoin && <p className="-mt-3 text-xs text-ink-soft">{t('dashboard.joinHint')}</p>}
            </>
          ) : (
            <>
              <div>
                <p className="font-display text-[30px] font-extrabold leading-tight tracking-tight text-ink sm:text-[40px]">{t('dashboard.noLesson')}</p>
                <p className="mt-3 max-w-md text-[15px] text-ink-soft">{t('dashboard.noLessonText')}</p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Link to="/app/matches" className="btn-primary min-h-[50px] px-6">{t('dashboard.heroMatches')}</Link>
                <Link to="/app/calendar" className="btn-secondary min-h-[50px] px-6">{t('dashboard.heroSchedule')}</Link>
              </div>
            </>
          )}
        </section>

        <section className="card" aria-labelledby="todo">
          <h2 id="todo" className="text-lg font-bold text-ink">{t('dashboard.actionsTitle')}</h2>
          {data.actions.length > 0 ? (
            <ul className="mt-3 divide-y divide-ink-line">
              {data.actions.map((a, i) => (
                <li key={i} className="flex items-center justify-between gap-3 py-3">
                  <span className="flex min-w-0 items-center gap-2.5 text-sm text-ink">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-[#FFD23F]" aria-hidden="true" />
                    {t(`dashboard.action.${a.type}`)}
                  </span>
                  <Link
                    to={a.requestId ? '/app/exchanges?tab=incoming' : a.type === 'WriteReview' ? '/app/reviews' : `/app/exchanges/${a.exchangeId}`}
                    className="btn-secondary min-h-[36px] shrink-0 px-4 py-1.5 text-[13px]"
                  >
                    {t('dashboard.actionOpen')}
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-ink-soft">{t('dashboard.actionsEmpty')}</p>
          )}
        </section>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile value={data.activeExchanges} label={t('dashboard.activeExchanges')} to="/app/exchanges" />
        <Tile value={data.upcomingLessons} label={t('dashboard.upcomingLessons')} to="/app/calendar" />
        <Tile value={data.rating == null ? '—' : data.rating.toFixed(1)} label={t('dashboard.rating')} to="/app/reviews" />
        <Tile value={data.unreadMessages} label={t('dashboard.unread')} to="/app/messages" accent={data.unreadMessages > 0} />
      </div>

      <section className="card" aria-labelledby="rec">
        <div className="flex items-center justify-between gap-3">
          <h2 id="rec" className="text-lg font-bold text-ink">{t('dashboard.recommended')}</h2>
          <Link to="/app/matches" className="text-sm font-semibold text-ink-soft hover:text-ink">{t('dashboard.all')}</Link>
        </div>
        <ul className="mt-3 grid gap-x-8 md:grid-cols-2">
          {data.recommended.map((p) => (
            <li key={p.id} className="flex items-center gap-3 border-t border-ink-line py-3 first:border-t-0 md:[&:nth-child(2)]:border-t-0">
              <Avatar name={p.name} src={p.avatarUrl} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2">
                  <span className="min-w-0 break-words text-sm font-semibold text-ink sm:truncate sm:text-[15px]">{p.name}</span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-ink-soft">
                    <Icon name="star" className="h-3.5 w-3.5 text-[#E0A800]" />
                    {p.rating.toFixed(1)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-ink-soft">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${p.online ? 'bg-emerald-500' : 'bg-ink-faint/60'}`} />
                  <span className="min-w-0 truncate">{p.skills.join(', ')}</span>
                </div>
              </div>
              <Link to={`/app/users/${p.id}`} className="btn-secondary min-h-[36px] shrink-0 px-4 py-1.5 text-[13px]">
                {t('dashboard.profile')}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {import.meta.env.DEV && !USE_MOCKS && isLocalDevHost(window.location.hostname) && <DevSeedLesson />}
    </div>
  )
}
