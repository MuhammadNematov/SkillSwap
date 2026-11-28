import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import LanguageSwitcher from './LanguageSwitcher'
import Logo from './Logo'
import AuthFloaters from './AuthFloaters'
import AuthInfo from './AuthInfo'
import PhoneSwapScene from './PhoneSwapScene'

interface Props {
  title: string
  subtitle?: string
  children: ReactNode
}

// Общая рамка для входа, регистрации и писем: слева форма, справа витрина продукта (как в дизайне).
// В правой панели: короткое описание, как это работает, и бесконечно летающие навыки.
export default function AuthLayout({ title, subtitle, children }: Props) {
  const { t } = useTranslation()
  return (
    <div className="flex h-screen gap-5 overflow-hidden bg-brand-50 p-3 sm:p-5">
      <section className="relative flex min-h-0 flex-1 basis-[480px] flex-col overflow-hidden rounded-2xl border border-ink-line bg-surface px-4 py-5 sm:px-12 sm:py-6">
        <div className="flex items-center justify-between">
          <Link to="/" className="shrink-0">
            <Logo className="h-7 w-7 sm:h-8 sm:w-8" />
          </Link>
          <LanguageSwitcher />
        </div>
        <div className="flex min-h-0 flex-1 overflow-y-auto py-4">
          <div className="relative z-10 m-auto w-full max-w-[400px]">
            <h1 className="text-[32px] font-extrabold leading-tight tracking-tight text-ink">{title}</h1>
            {subtitle && <p className="mb-7 mt-2 text-[15px] text-ink-soft">{subtitle}</p>}
            <div className={subtitle ? '' : 'mt-7'}>{children}</div>
          </div>
        </div>
        {/* Краткое описание под формой: только на планшете (768–1279 px) и при высоте от 700 px; на телефоне оно отнимало место у формы, на широком экране есть правая панель */}
        <div className="relative z-10 mx-auto mb-2 hidden w-full max-w-[400px] [@media(min-width:768px)_and_(max-width:1279px)_and_(min-height:700px)]:block">
          <AuthInfo compact />
        </div>
        <p className="relative z-10 text-center text-xs text-ink-soft">{t('authPromo.footer')}</p>
        <AuthFloaters count={10} quiet inset="inset-x-0 bottom-10 top-[76px]" />
      </section>

      <section className="hidden min-h-0 flex-1 basis-[480px] flex-col justify-between overflow-hidden rounded-2xl border border-ink-line bg-brand-100/60 p-10 xl:flex">
        <div className="space-y-5">
          <h2 className="max-w-[440px] text-[38px] font-extrabold leading-[1.1] tracking-tight text-ink">{t('authPromo.title')}</h2>
          <p className="max-w-[420px] text-[15px] leading-relaxed text-ink-soft">{t('authPromo.text')}</p>
          <AuthInfo />
        </div>
        <PhoneSwapScene />
      </section>
    </div>
  )
}
