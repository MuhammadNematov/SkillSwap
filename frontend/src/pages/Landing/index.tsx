import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { LogoMark } from '../../components/Logo'
import Select, { type SelectOption } from '../../components/Select'
import { LANGUAGES } from '../../i18n'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { homeForRole } from '../../utils/roles'
import './Landing.css'

// Главная до входа: залипающий первый экран (пары навыков сменяются при прокрутке), стеклянная шапка, плитки, шаги, демо подбора.
// Анимации только украшают: весь текст есть в разметке сразу, без JS и при prefers-reduced-motion страница просто статична.

type Pair = { a: string; b: string; na: string; nb: string }
const PAIR_COLORS: [string, string][] = [['#3D7BFF', '#8C6BFF'], ['#FF6B4A', '#FFB23F'], ['#2EE6A6', '#3DC8FF'], ['#FFD23F', '#FF6B4A'], ['#FF4FA3', '#8C6BFF']]
const DEMO_COLORS = ['#3D7BFF', '#FF6B4A', '#2EE6A6', '#FFD23F', '#FF4FA3', '#8C6BFF', '#3DC8FF', '#FFB23F']
const DEMO_RATINGS = ['4,8', '4,9', '4,7', '5,0', '4,6', '4,8', '4,9', '4,7']
const SUBJECTS = ['it', 'math', 'design', 'smm', 'languages', 'business', 'science', 'creative'] as const
const JOURNEY = ['j1', 'j2', 'j3', 'j4', 'j5', 'j6'] as const
const SAFETY = ['k1', 'k2', 'k3', 'k4'] as const
const FAQ = ['q1', 'q2', 'q3', 'q4'] as const
const GLYPHS = ['Aa', 'Ғғ', 'Яя', 'Ҷҷ', 'Ӯӯ']
const cap = (s: string) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s)

const SwapIcon = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 8h14l-3-3M20 16H6l3 3" />
  </svg>
)

const RULE_ICONS = [
  <path key="1" d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zM9 12l2 2 4-4" />,
  <g key="2"><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6 18.4 18.4" /></g>,
  <path key="3" d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12zM9 12h6" />,
  <g key="4"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></g>,
]

// Слова пары лежат стопкой в одной ячейке; положение каждого задаёт прокрутка (scrubWords): текущее стоит на месте,
// соседние уезжают вверх или выплывают снизу, тая и размываясь. Ширина строки равна самому длинному слову, поэтому ничего не прыгает.
function ScrubWords({ words, className }: { words: string[]; className: string }) {
  return (
    <span className={className}>
      {words.map((w, i) => (
        <span key={i} data-wi={i} aria-hidden={i === 0 ? undefined : true} style={i === 0 ? undefined : { opacity: 0 }}>
          {w}
        </span>
      ))}
    </span>
  )
}

// Плавный ход между парами: большую часть пути пара стоит, переход в середине отрезка по smoothstep
function easedPosition(prog: number, count: number) {
  const raw = Math.min(count - 1, Math.max(0, prog * (count - 1)))
  const i = Math.floor(raw)
  const f = raw - i
  const g = f < 0.28 ? 0 : f > 0.72 ? 1 : ((f - 0.28) / 0.44) ** 2 * (3 - 2 * ((f - 0.28) / 0.44))
  return Math.min(count - 1, i + g)
}

export default function Landing() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { isDark, setMode } = useTheme()
  const year = new Date().getFullYear()

  const pairs = t('landing.pairs', { returnObjects: true }) as Pair[]
  const demoSkills = t('landing.demo.skills', { returnObjects: true }) as string[]
  const demoPeople = t('landing.demo.people', { returnObjects: true }) as string[]
  const words = useMemo(() => SUBJECTS.flatMap((s) => t(`landing.subjects.${s}.items`, { returnObjects: true }) as string[]), [t])

  const [idx, setIdx] = useState(0)
  const [open, setOpen] = useState(false)
  const [have, setHave] = useState(0)
  const [want, setWant] = useState(1)

  const rootRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLElement>(null)
  const hdrRef = useRef<HTMLElement>(null)
  const stepsRef = useRef<HTMLOListElement>(null)

  const pair = pairs[idx] ?? pairs[0]
  const [c1, c2] = PAIR_COLORS[idx % PAIR_COLORS.length]
  const langOptions: SelectOption[] = LANGUAGES.map((l) => ({ value: l.code, label: l.label }))

  // Прокрутка: пара в первом экране, стекло шапки, линия шагов, появление блоков
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    root.classList.add('lp-js')

    const countUp = (el: HTMLElement) => {
      const to = Number(el.dataset.count)
      if (reduce || !to) return
      const t0 = performance.now()
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / 1200)
        el.textContent = String(Math.round(to * (1 - (1 - k) ** 3)))
        if (k < 1) requestAnimationFrame(step)
      }
      requestAnimationFrame(step)
    }
    const revealEl = (el: Element) => {
      if (el.classList.contains('in')) return
      el.classList.add('in')
      el.querySelectorAll<HTMLElement>('[data-count]').forEach(countUp)
    }
    const reveal = () => {
      root.querySelectorAll('.lp-rv:not(.in)').forEach((el) => { if (el.getBoundingClientRect().top < window.innerHeight * 0.92) revealEl(el) })
    }
    let obs: IntersectionObserver | null = null
    try {
      obs = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { revealEl(e.target); obs?.unobserve(e.target) } }), { threshold: 0.12 })
      root.querySelectorAll('.lp-rv').forEach((el) => obs?.observe(el))
    } catch {
      obs = null
    }

    let ticking = false
    const onScroll = () => {
      ticking = false
      const hero = heroRef.current
      // Стекло нужно, только когда под шапку заезжает содержимое: на залипающем первом экране шапка прозрачная и сливается с ним
      hdrRef.current?.classList.toggle('on', hero ? hero.getBoundingClientRect().bottom < 80 : window.scrollY > 24)
      if (hero) {
        const total = hero.offsetHeight - window.innerHeight
        const prog = Math.min(1, Math.max(0, -hero.getBoundingClientRect().top / total))
        const pos = reduce ? Math.round(prog * (pairs.length - 1)) : easedPosition(prog, pairs.length)
        setIdx(Math.round(pos))
        hero.querySelectorAll<HTMLElement>('[data-wi]').forEach((el) => {
          const d = Number(el.dataset.wi) - pos
          const a = Math.abs(d)
          el.style.transform = `translate3d(0, ${(d * 70).toFixed(2)}%, 0)`
          el.style.opacity = String(Math.max(0, 1 - a * 1.8))
          el.style.filter = a < 0.02 ? '' : `blur(${Math.min(10, a * 10).toFixed(1)}px)`
          el.setAttribute('aria-hidden', a < 0.5 ? 'false' : 'true')
        })
      }
      const steps = stepsRef.current
      if (steps) {
        const r = steps.getBoundingClientRect()
        const sp = Math.min(1, Math.max(0, (window.innerHeight * 0.75 - r.top) / (r.height + window.innerHeight * 0.3)))
        steps.style.setProperty('--p', `${(sp * 100).toFixed(1)}%`)
        const items = steps.querySelectorAll('li')
        items.forEach((li, k) => li.classList.toggle('lit', sp >= (k + 0.5) / items.length))
      }
      reveal()
    }
    const onScrollEv = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll) } }
    window.addEventListener('scroll', onScrollEv, { passive: true })
    window.addEventListener('resize', onScrollEv)
    onScroll()

    // Плавная прокрутка колесом мыши и тачпадом (на телефоне своя), как на витринах: страница «доплывает» до места
    let target = window.scrollY
    let cur = window.scrollY
    let running = false
    const maxY = () => document.documentElement.scrollHeight - window.innerHeight
    const loop = () => {
      cur += (target - cur) * 0.085
      if (Math.abs(target - cur) < 0.5) { cur = target; running = false }
      window.scrollTo({ top: cur, behavior: 'instant' as ScrollBehavior })
      if (running) requestAnimationFrame(loop)
    }
    const go = (y: number) => {
      target = Math.max(0, Math.min(maxY(), y))
      if (!running) { running = true; cur = window.scrollY; requestAnimationFrame(loop) }
    }
    const scrollableInside = (el: EventTarget | null) => {
      let n = el instanceof Element ? el : null
      while (n && n !== document.body) {
        const st = getComputedStyle(n)
        if (/(auto|scroll)/.test(st.overflowY) && n.scrollHeight > n.clientHeight) return true
        n = n.parentElement
      }
      return false
    }
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.defaultPrevented || scrollableInside(e.target)) return
      e.preventDefault()
      const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY
      go((running ? target : window.scrollY) + d)
    }
    const syncScroll = () => { if (!running) { target = window.scrollY; cur = window.scrollY } }
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]')
      if (!a) return
      const id = a.getAttribute('href')!.slice(1)
      const el = id ? document.getElementById(id) : null
      if (!el) return
      e.preventDefault()
      setOpen(false)
      if (reduce) el.scrollIntoView()
      else go(id === 'top' ? 0 : el.getBoundingClientRect().top + window.scrollY - 84)
    }
    const smooth = !reduce && window.matchMedia('(pointer: fine)').matches
    if (smooth) {
      window.addEventListener('wheel', onWheel, { passive: false })
      window.addEventListener('scroll', syncScroll, { passive: true })
    }
    root.addEventListener('click', onClick)

    return () => {
      obs?.disconnect()
      window.removeEventListener('scroll', onScrollEv)
      window.removeEventListener('resize', onScrollEv)
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('scroll', syncScroll)
      root.removeEventListener('click', onClick)
    }
  }, [pairs.length])

  const pickHave = (i: number) => { setHave(i); if (i === want) setWant(have) }
  const pickWant = (i: number) => { setWant(i); if (i === have) setHave(want) }

  const lane = (list: string[]) => [...list, ...list].map((w, i) => <span key={i}>{w}</span>)
  const themeLabel = isDark ? t('common.themeLight') : t('common.themeDark')

  return (
    <div ref={rootRef} id="top" className="lp" style={{ '--c': c1, '--c2': c2 } as CSSProperties}>
      <header ref={hdrRef} className={`lp-hdr${open ? ' open' : ''}`}>
        <div className="lp-bar">
          <a href="#top" className="flex items-center gap-2.5 no-underline" aria-label={t('landing.toTop')}>
            <LogoMark className="h-[30px] w-[30px]" />
            <span className="lp-logo-name disp text-lg font-bold">SkillSwap</span>
          </a>
          <nav className="lp-nav" aria-label={t('landing.menu')}>
            <a href="#why">{t('landing.nav2.why')}</a>
            <a href="#how">{t('landing.nav2.how')}</a>
            <a href="#skills">{t('landing.nav2.skills')}</a>
            <a href="#faq">{t('landing.nav2.faq')}</a>
            <a href="#top" className="mob" role="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); setMode(isDark ? 'light' : 'dark') }}>{themeLabel}</a>
          </nav>
          <div className="lp-act">
            <button type="button" className="lp-btn lp-btn-g ic lp-theme" onClick={() => setMode(isDark ? 'light' : 'dark')} aria-label={themeLabel} title={themeLabel}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {isDark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></> : <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />}
              </svg>
            </button>
            <div className="lp-lang">
              <Select value={i18n.resolvedLanguage ?? 'ru'} options={langOptions} onChange={(code) => i18n.changeLanguage(code)} ariaLabel={t('common.language')} align="right" className="w-32" />
            </div>
            {user ? (
              <Link to={homeForRole(user.role)} className="lp-btn lp-btn-w">{t('landing.openApp')}</Link>
            ) : (
              <>
                <Link to="/login" className="lp-btn lp-btn-g">{t('auth.login')}</Link>
                <Link to="/register" className="lp-btn lp-btn-w">{t('auth.register')}</Link>
              </>
            )}
            <button type="button" className="lp-btn lp-btn-g ic lp-burger" aria-label={t('landing.menu')} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
            </button>
          </div>
        </div>
      </header>

      <main>
        <section ref={heroRef} className="lp-hero" aria-label={t('landing.badge')}>
          <div className="lp-stage">
            <div className="lp-glow" aria-hidden="true" />
            <div className="lp-grain" aria-hidden="true" />
            <div className="lp-lanes" aria-hidden="true">
              <div className="lp-lane">{lane(words.slice(0, 14))}</div>
              <div className="lp-lane r">{lane(words.slice(14, 28))}</div>
              <div className="lp-lane">{lane(words.slice(28, 42))}</div>
              <div className="lp-lane r">{lane(words.slice(6, 20))}</div>
            </div>
            <div className="lp-wrap lp-hcont">
              <div className="lp-pill" aria-live="polite" title={`${pair.na}: ${pair.a}. ${pair.nb}: ${pair.b}`}>
                <span className="lp-avs" aria-hidden="true">
                  <span className="lp-av">{pair.na[0]}</span>
                  <span className="lp-av b">{pair.nb[0]}</span>
                </span>
                <span className="lp-mt">
                  <b>{cap(pair.a)}</b>
                  <SwapIcon />
                  <span className="sr-only">{t('landing.hero2.swap')}</span>
                  <b>{cap(pair.b)}</b>
                </span>
                <span className="lp-live"><i />{t('landing.hero2.match')}</span>
              </div>
              <h1 className="lp-big">
                <span className="row"><span className="lead">{t('landing.hero2.know')}</span><ScrubWords className="lp-w" words={pairs.map((x) => x.a)} /></span>
                <span className="row"><span className="lead">{t('landing.hero2.want')}</span><ScrubWords className="lp-w b" words={pairs.map((x) => x.b)} /></span>
              </h1>
              <div className="lp-side">
                <p>{t('landing.hero2.text')}</p>
                <div className="lp-go">
                  <div className="lp-cta">
                    <Link to={user ? homeForRole(user.role) : '/register'} className="lp-btn lp-btn-w">{user ? t('landing.openApp') : t('landing.cta.start')}</Link>
                    <a href="#how" className="lp-btn lp-btn-g">{t('landing.hero2.how')}</a>
                  </div>
                  <div className="lp-prog" aria-hidden="true">
                    <span>{String(idx + 1).padStart(2, '0')} / {String(pairs.length).padStart(2, '0')}</span>
                    <span className="bars">{pairs.map((_, k) => <i key={k} className={k === idx ? 'on' : undefined} />)}</span>
                    <span className="hint">{t('landing.hero2.scroll')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-wrap" id="why">
          <h2 className="lp-h2 lp-rv">{t('landing.why.title')}</h2>
          <p className="lp-lede lp-rv">{t('landing.why.lede')}</p>
          <div className="lp-bento">
            <div className="lp-tile lp-t1 lp-rv">
              <svg className="deco lp-ring" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="80" className="trk" /><circle cx="100" cy="100" r="80" className="arc" /></svg>
              <div className="lp-num"><span data-count="45">45</span> {t('landing.tiles.t1.unit')}</div>
              <div><h3>{t('landing.tiles.t1.title')}</h3><p>{t('landing.tiles.t1.text')}</p></div>
            </div>
            <div className="lp-tile lp-t2 lp-rv" style={{ transitionDelay: '80ms' }}>
              <span className="deco lp-cells" aria-hidden="true">
                {Array.from({ length: 60 }, (_, i) => <i key={i} style={{ animationDelay: `${(Math.floor(i / 10) + (i % 10)) * 90}ms` }} />)}
              </span>
              <div className="lp-num">0</div>
              <div><h3>{t('landing.tiles.t2.title')}</h3><p>{t('landing.tiles.t2.text')}</p></div>
            </div>
            <div className="lp-tile lp-t3 lp-rv" style={{ transitionDelay: '160ms' }}>
              <div className="lp-num">1:1</div>
              <span className="lp-pair" aria-hidden="true"><i /><i /></span>
              <div><h3>{t('landing.tiles.t3.title')}</h3><p>{t('landing.tiles.t3.text')}</p></div>
            </div>
            <div className="lp-tile lp-t4 lp-rv" style={{ transitionDelay: '80ms' }}>
              <div className="lp-num"><span data-count="30">30</span>/<span data-count="60">60</span></div>
              <span className="lp-track" aria-hidden="true"><i /></span>
              <div><h3>{t('landing.tiles.t4.title')}</h3><p>{t('landing.tiles.t4.text')}</p></div>
            </div>
            <div className="lp-tile lp-t5 lp-rv" style={{ transitionDelay: '160ms' }}>
              <div className="lp-num"><span data-count="16">16</span>+</div>
              <svg className="lp-shield" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" /><path d="m9 12 2 2 4-4" /></svg>
              <div><h3>{t('landing.tiles.t5.title')}</h3><p>{t('landing.tiles.t5.text')}</p></div>
            </div>
            <div className="lp-tile lp-t6 lp-rv">
              <span className="deco lp-glyphs" aria-hidden="true">{[...GLYPHS, ...GLYPHS].map((g, i) => <span key={i}>{g}</span>)}</span>
              <div><h3>{t('landing.tiles.t6.title')}</h3><p style={{ marginTop: 8 }}>{t('landing.tiles.t6.text')}</p></div>
              <div className="lp-langs">{(t('landing.langs', { returnObjects: true }) as string[]).map((l) => <span key={l}>{l}</span>)}</div>
            </div>
          </div>
        </section>

        <section className="lp-sec lp-wrap" id="how" style={{ paddingTop: 0 }}>
          <h2 className="lp-h2 lp-rv">{t('landing.how2.title')}</h2>
          <p className="lp-lede lp-rv">{t('landing.how2.lede')}</p>
          <ol ref={stepsRef} className="lp-steps">
            {JOURNEY.map((k, i) => (
              <li key={k}>
                <span className="lp-dot" aria-hidden="true">{i + 1}</span>
                <h3>{t(`landing.journey.${k}.title`)}</h3>
                <p>{t(`landing.journey.${k}.text`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-sec lp-wrap" style={{ paddingTop: 0 }} aria-labelledby="lp-demo-h">
          <h2 className="lp-h2 lp-rv" id="lp-demo-h">{t('landing.demo.title')}</h2>
          <p className="lp-lede lp-rv">{t('landing.demo.lede')}</p>
          <div className="lp-demo lp-rv">
            <div className="lp-panel">
              <h3>{t('landing.demo.have')}</h3>
              <div className="lp-chips">
                {demoSkills.map((s, i) => <button key={s} type="button" className="lp-chip" aria-pressed={i === have} onClick={() => pickHave(i)}>{s}</button>)}
              </div>
              <h3>{t('landing.demo.want')}</h3>
              <div className="lp-chips" style={{ marginBottom: 0 }}>
                {demoSkills.map((s, i) => <button key={s} type="button" className="lp-chip" aria-pressed={i === want} onClick={() => pickWant(i)}>{s}</button>)}
              </div>
            </div>
            <div className="lp-res" style={{ '--dc': DEMO_COLORS[want] } as CSSProperties} aria-live="polite">
              <div className="lp-swap">
                <div className="s"><small>{t('landing.demo.youTeach')}</small>{demoSkills[have]}</div>
                <span className="arr" aria-hidden="true"><SwapIcon size={22} /></span>
                <div className="s"><small>{t('landing.demo.theyTeach')}</small>{demoSkills[want]}</div>
              </div>
              <div className="lp-who">
                <span className="lp-av" aria-hidden="true">{demoPeople[want]?.[0]}</span>
                <div className="min-w-0 flex-1">
                  <strong>{demoPeople[want]}</strong>
                  <div className="lp-note">{t('landing.demo.meta', { want: demoSkills[want], have: demoSkills[have], rating: DEMO_RATINGS[want] })}</div>
                </div>
                <Link to={user ? homeForRole(user.role) : '/register'} className="lp-btn lp-btn-w" style={{ minHeight: 42, padding: '0 16px' }}>{t('landing.demo.request')}</Link>
              </div>
              <div className="lp-note">{t('landing.demo.sample')}</div>
            </div>
          </div>
        </section>

        <section className="lp-sec" id="skills" style={{ paddingTop: 0, paddingBottom: 'clamp(40px, 6vw, 72px)' }}>
          <div className="lp-wrap">
            <h2 className="lp-h2 lp-rv">{t('landing.skills2.title')}</h2>
            <p className="lp-lede lp-rv">{t('landing.skills2.lede')}</p>
            <div className="lp-cats">
              {SUBJECTS.map((s, i) => (
                <div key={s} className="lp-cat lp-rv" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
                  <h3>{t(`landing.subjects.${s}.title`)}</h3>
                  <p>{(t(`landing.subjects.${s}.items`, { returnObjects: true }) as string[]).join(', ')}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="lp-marq" aria-hidden="true"><div className="lp-lane">{lane(words.slice(0, 18))}</div></div>
        </section>

        <section className="lp-sec lp-wrap" aria-labelledby="lp-rules-h">
          <h2 className="lp-h2 lp-rv" id="lp-rules-h">{t('landing.rules2')}</h2>
          <div className="lp-rules">
            {SAFETY.map((k, i) => (
              <div key={k} className="lp-rule lp-rv" style={{ transitionDelay: `${i * 80}ms` }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{RULE_ICONS[i]}</svg>
                <h3>{t(`landing.safety.${k}.title`)}</h3>
                <p>{t(`landing.safety.${k}.text`)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="lp-sec lp-wrap" id="faq" style={{ paddingTop: 0 }} aria-labelledby="lp-faq-h">
          <h2 className="lp-h2 lp-rv" id="lp-faq-h">{t('landing.faq.title')}</h2>
          <div className="lp-faq">
            {FAQ.map((q, i) => (
              <details key={q} open={i === 0}>
                <summary>
                  {t(`landing.faq.${q}.q`)}
                  <i aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></i>
                </summary>
                <p>{t(`landing.faq.${q}.a`)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-wrap" style={{ paddingBottom: 24 }}>
          <div className="lp-final lp-rv">
            <h2>{t('landing.final.title')}</h2>
            <p className="lp-lede" style={{ margin: 0 }}>{t('landing.final.text')}</p>
            <div className="lp-cta">
              {user ? (
                <Link to={homeForRole(user.role)} className="lp-btn lp-btn-w">{t('landing.openApp')}</Link>
              ) : (
                <>
                  <Link to="/register" className="lp-btn lp-btn-w">{t('landing.final.create')}</Link>
                  <Link to="/login" className="lp-btn lp-btn-g">{t('landing.final.have')}</Link>
                </>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-wrap lp-foot">
        <a href="#top" className="flex items-center gap-2.5 no-underline" aria-label={t('landing.toTop')}>
          <LogoMark className="h-[30px] w-[30px]" />
          <span className="disp text-lg font-bold text-[var(--ink)]">SkillSwap</span>
        </a>
        <nav aria-label={t('landing.menu')}>
          <a href="#how">{t('landing.nav2.how')}</a>
          <a href="#skills">{t('landing.nav2.skills')}</a>
          <a href="#faq">{t('landing.nav2.faq')}</a>
        </nav>
        <span>© {year} {t('common.appName')}. {t('landing.footLangs')}</span>
      </footer>
    </div>
  )
}
