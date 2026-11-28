/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Цвет логотипа: почти чёрный на светлом фоне, почти белый на тёмном
        navy: 'rgb(var(--navy) / <alpha-value>)',
        // Акцент «лазурь» (раньше фиолетовый): ссылки, активные пункты, фокус
        brand: {
          50: 'rgb(var(--brand-50) / <alpha-value>)',
          100: 'rgb(var(--brand-100) / <alpha-value>)',
          200: 'rgb(var(--brand-200) / <alpha-value>)',
          300: 'rgb(var(--brand-300) / <alpha-value>)',
          400: 'rgb(var(--brand-400) / <alpha-value>)',
          500: 'rgb(var(--brand-500) / <alpha-value>)',
          600: 'rgb(var(--brand-600) / <alpha-value>)',
          700: 'rgb(var(--brand-700) / <alpha-value>)',
          800: 'rgb(var(--brand-800) / <alpha-value>)',
          900: '#0A0C18',
        },
        surface: 'rgb(var(--surface) / <alpha-value>)',
        gold: { DEFAULT: '#C9A24B', light: '#F0D58A', dark: '#8A6A1E' },
        ink: {
          DEFAULT: 'rgb(var(--ink) / <alpha-value>)',
          soft: 'rgb(var(--ink-soft) / <alpha-value>)',
          faint: 'rgb(var(--ink-faint) / <alpha-value>)',
          line: 'rgb(var(--ink-line) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['"Inter Tight"', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['"Playfair Display"', 'Georgia', 'Cambria', 'Times New Roman', 'serif'],
      },
      // Мягкие скругления: поля 14px, плитки 16–20px, карточки 24px, кнопки капсулой (rounded-full)
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1rem',
        '3xl': '1.25rem',
        xl2: '1.5rem',
      },
      boxShadow: {
        card: '0 10px 30px rgba(10, 12, 24, 0.08)',
        glass: 'none',
      },
    },
  },
  plugins: [],
}
