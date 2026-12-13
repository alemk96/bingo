import { useTranslation } from 'react-i18next'
import { setAppLanguage, type AppLanguage } from '../i18n'

const LANGUAGES: { id: AppLanguage; label: string }[] = [
  { id: 'it', label: 'IT' },
  { id: 'en', label: 'EN' },
]

export function LanguageToggle() {
  const { i18n, t } = useTranslation()
  const current: AppLanguage = i18n.language.startsWith('en') ? 'en' : 'it'

  return (
    <div
      role="group"
      aria-label={t('language.ariaLabel')}
      className="inline-flex items-center rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800"
    >
      {LANGUAGES.map((lang) => {
        const active = current === lang.id
        return (
          <button
            key={lang.id}
            type="button"
            onClick={() => setAppLanguage(lang.id)}
            aria-pressed={active}
            className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition sm:text-xs ${
              active
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {lang.label}
          </button>
        )
      })}
    </div>
  )
}
