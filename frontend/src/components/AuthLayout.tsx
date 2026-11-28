import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import LanguageSwitcher from './LanguageSwitcher'
import Logo from './Logo'
import './AuthLayout.css'

interface Props {
  title: string
  subtitle?: string
  children: ReactNode
}

type Pair = { a: string; b: string; na: string; nb: string }
const COLORS = ['#3D7BFF', '#FF6B4A', '#2EE6A6', '#FFD23F', '#FF4FA3']
const SUBJECTS = ['it', 'design', 'languages', 'creative'] as const
const cap = (s: string) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s)

// Общая рамка для входа, регистрации и писем: слева форма, справа тёмная витрина в стиле главной
// (свет цвета пары, бегущие навыки, карточка подбора; пары меняются раз в 3 секунды).
export default function AuthLayout({ title, subtitle, children }: Props) {
  const { t } = useTranslation()
  const pairs = t('landing.pairs', { returnObjects: true }) as Pair[]
  const words = useMemo(() => SUBJECTS.flatMap((s) => t(`landing.subjects.${s}.items`, { returnObjects: true }) as string[]), [t])
  const [idx, setIdx] = useState(0)
  const [fading, setFading] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let tm = 0
    const iv = window.setInterval(() => {
      setFading(true)
      tm = window.setTimeout(() => {
        setIdx((i) => (i + 1) % pairs.length)
        setFading(false)
      }, 350)
    }, 3000)
    return () => { window.clearInterval(iv); window.clearTimeout(tm) }
  }, [pairs.length])

  const p = pairs[idx] ?? pairs[0]
  const fade = `ap-fade${fading ? ' out' : ''}`
  const lane = (list: string[]) => [...list, ...list].map((w, i) => <span key={i}>{w}</span>)

  return (
    <div className="grid min-h-screen bg-brand-50 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <section className="relative flex min-h-screen flex-col px-4 pb-6 pt-5 sm:px-10 lg:px-14">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-72 lg:hidden"
          style={{ background: `radial-gradient(60% 100% at 80% 0%, color-mix(in oklab, ${COLORS[idx % COLORS.length]} 22%, transparent), transparent 70%)` }}
          aria-hidden="true"
        />
        <div className="relative flex items-center justify-between gap-3">
          <Link to="/" className="shrink-0">
            <Logo className="h-[30px] w-[30px]" />
          </Link>
          <LanguageSwitcher />
        </div>
        <div className="relative flex flex-1 py-8">
          <div className="m-auto w-full max-w-[420px]">
            <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink sm:text-[40px]">{title}</h1>
            {subtitle && <p className="mb-7 mt-2 text-[15px] text-ink-soft">{subtitle}</p>}
            <div className={subtitle ? '' : 'mt-7'}>{children}</div>
          </div>
        </div>
        <p className="relative text-center text-xs text-ink-soft">{t('authPromo.footer')}</p>
      </section>

      <aside className="ap-vis m-3.5 hidden self-start lg:sticky lg:top-3.5 lg:flex lg:h-[calc(100vh-28px)] lg:min-h-[560px]" style={{ '--ap-c': COLORS[idx % COLORS.length] } as CSSProperties} aria-hidden="true">
        <div className="ap-lanes">
          <div className="ap-lane">{lane(words.slice(0, 12))}</div>
          <div className="ap-lane r">{lane(words.slice(12, 24))}</div>
          <div className="ap-lane">{lane(words.slice(6, 18))}</div>
        </div>
        <div className="ap-card">
          <div className="hd"><span>{t('authPromo.panelLabel')}</span><span className="ok"><i />{t('authPromo.panelMatched')}</span></div>
          <div className="ap-p">
            <span className="ap-av">{p.na[0]}</span>
            <div><small>{p.na} {t('authPromo.panelTeaches')}</small><strong className={fade}>{cap(p.a)}</strong></div>
          </div>
          <div className="ap-p">
            <span className="ap-av b">{p.nb[0]}</span>
            <div><small>{p.nb} {t('authPromo.panelTeaches')}</small><strong className={fade}>{cap(p.b)}</strong></div>
          </div>
          <div className="ap-ft">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            {t('authPromo.panelLesson')}
          </div>
        </div>
        <div>
          <p className="ap-big">
            <span>{t('landing.hero2.know')} <b className={fade}>{p.a}</b></span>
            <span>{t('landing.hero2.want')} <span className={fade}>{p.b}</span></span>
          </p>
          <p className="ap-text">{t('authPromo.panelText')}</p>
        </div>
      </aside>
    </div>
  )
}
