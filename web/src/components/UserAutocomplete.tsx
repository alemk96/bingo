import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

export interface UserSuggestion {
  id: string
  first_name: string
  last_name: string
  email: string
}

interface UserAutocompleteProps {
  selectedUsers: UserSuggestion[]
  onChange: (users: UserSuggestion[]) => void
}

export function UserAutocomplete({
  selectedUsers,
  onChange,
}: UserAutocompleteProps) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<UserSuggestion[]>([])
  const [loading, setLoading] = useState(false)

  const selectedIds = new Set(selectedUsers.map((u) => u.id))

  useEffect(() => {
    const term = query.trim()
    if (!term) {
      setResults([])
      return
    }

    const timer = setTimeout(async () => {
      setLoading(true)
      try {
        const res = await fetch(
          `/api/users/search?q=${encodeURIComponent(term)}`,
          { credentials: 'include' },
        )
        if (res.ok) {
          const data = (await res.json()) as UserSuggestion[]
          setResults(data.filter((u) => !selectedIds.has(u.id)))
        }
      } catch {
        setResults([])
      } finally {
        setLoading(false)
      }
    }, 250)

    return () => clearTimeout(timer)
  }, [query, selectedUsers])

  const handleSelect = (user: UserSuggestion) => {
    if (selectedIds.has(user.id)) return
    onChange([...selectedUsers, user])
    setQuery('')
    setResults([])
  }

  const handleRemove = (id: string) => {
    onChange(selectedUsers.filter((u) => u.id !== id))
  }

  return (
    <div className="flex flex-col gap-2">
      {selectedUsers.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedUsers.map((u) => (
            <span
              key={u.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-900 dark:border-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200"
            >
              <span>
                {u.first_name} {u.last_name}
              </span>
              <button
                type="button"
                onClick={() => handleRemove(u.id)}
                aria-label={t('autocomplete.removeUser', { name: u.first_name })}
                className="rounded-full px-1 text-indigo-600 hover:bg-indigo-200/60 dark:text-indigo-300 dark:hover:bg-indigo-800"
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('autocomplete.placeholder')}
          className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        />

        {query.trim().length > 0 && (
          <div className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-800">
            {loading ? (
              <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                {t('autocomplete.searching')}
              </p>
            ) : results.length === 0 ? (
              <p className="px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
                {t('autocomplete.noResults')}
              </p>
            ) : (
              results.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleSelect(u)}
                  className="flex w-full flex-col border-b border-slate-100 px-3 py-2 text-left last:border-b-0 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/60"
                >
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {u.first_name} {u.last_name}
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {u.email}
                  </span>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
