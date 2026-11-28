// Логотип «Перестановка»: две цветные плитки и два пустых места; с animated плитки меняются местами, как навыки в обмене.
// Тот же знак лежит файлом public/logo.svg (значок вкладки). Название одним цветом, Inter Tight.
export function LogoMark({ className = 'h-8 w-8', animated = false }: { className?: string; animated?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={`shrink-0 ${className}`} aria-hidden="true">
      <rect x="55.5" y="13.5" width="31" height="31" rx="9.5" fill="none" stroke="#FF6B4A" strokeWidth="3" />
      <rect x="13.5" y="55.5" width="31" height="31" rx="9.5" fill="none" stroke="#FF6B4A" strokeWidth="3" />
      <rect className={animated ? 'logo-swap-a' : undefined} x="12" y="12" width="34" height="34" rx="11" fill="#3D7BFF" />
      <rect className={animated ? 'logo-swap-b' : undefined} x="54" y="54" width="34" height="34" rx="11" fill="#2EE6A6" />
    </svg>
  )
}

export default function Logo({ className = 'h-8 w-8', animated = false, withName = true, nameClassName = 'text-navy' }: { className?: string; animated?: boolean; withName?: boolean; nameClassName?: string }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark className={className} animated={animated} />
      {withName && <span className={`font-display text-xl font-extrabold tracking-tight ${nameClassName}`}>SkillSwap</span>}
    </span>
  )
}
