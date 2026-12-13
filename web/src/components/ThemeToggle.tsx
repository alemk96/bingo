import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

export type AppearanceMode = 'system' | 'light' | 'dark'

const APPEARANCE_KEY = 'bingo-web:appearance:v1'

function loadAppearance(): AppearanceMode {
  try {
    const saved = localStorage.getItem(APPEARANCE_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved
    }
  } catch {
    // Ignore storage errors
  }
  return 'system'
}

function applyAppearance(mode: AppearanceMode) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark)
  document.documentElement.classList.toggle('dark', isDark)
}

const OPTIONS: { id: AppearanceMode; key: string }[] = [
  { id: 'system', key: 'theme.system' },
  { id: 'light', key: 'theme.light' },
  { id: 'dark', key: 'theme.dark' },
]

export function ThemeToggle() {
  const { t } = useTranslation()
  const [mode, setMode] = useState<AppearanceMode>(() => loadAppearance())

  useEffect(() => {
    applyAppearance(mode)
    try {
      localStorage.setItem(APPEARANCE_KEY, mode)
    } catch {
      // Ignore storage errors
    }

    if (mode !== 'system') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyAppearance('system')
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [mode])

  return (
    <div
      role="group"
      aria-label={t('theme.ariaLabel')}
      className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800"
    >
      {OPTIONS.map((opt) => {
        const active = mode === opt.id
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => setMode(opt.id)}
            aria-pressed={active}
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition sm:px-2.5 sm:text-xs ${
              active
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {t(opt.key)}
          </button>
        )
      })}
    </div>
  )
}
