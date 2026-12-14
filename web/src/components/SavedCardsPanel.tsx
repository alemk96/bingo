import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type CardThemeId, isValidThemeId } from '../utils/bingo'
import { UserAutocomplete, type UserSuggestion } from './UserAutocomplete'

export interface SavedCardItem {
  id: string
  title: string
  theme_id: string
  grid_items: string[]
  marked_cells: boolean[]
  is_complete: boolean
  is_owner: boolean
  can_edit: boolean
  owner_name: string
  shared_with_count: number
  created_at: string
  updated_at: string
}

interface CardsResponse {
  owned: SavedCardItem[]
  shared_with_me: SavedCardItem[]
}

interface SavedCardsPanelProps {
  activeCardId: string | null
  onPlayCard: (card: SavedCardItem, themeId: CardThemeId) => void
  onEditCard: (card: SavedCardItem, themeId: CardThemeId) => void
  onGoToCreate: () => void
}

export function SavedCardsPanel({
  activeCardId,
  onPlayCard,
  onEditCard,
  onGoToCreate,
}: SavedCardsPanelProps) {
  const { t } = useTranslation()
  const [owned, setOwned] = useState<SavedCardItem[]>([])
  const [sharedWithMe, setSharedWithMe] = useState<SavedCardItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [sharingCardId, setSharingCardId] = useState<string | null>(null)
  const [selectedUsers, setSelectedUsers] = useState<UserSuggestion[]>([])
  const [canEditShare, setCanEditShare] = useState(false)
  const [sharing, setSharing] = useState(false)
  const [shareMessage, setShareMessage] = useState<string | null>(null)

  const loadCards = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/cards', { credentials: 'include' })
      if (!res.ok) {
        throw new Error(t('cards.loadError'))
      }
      const data = (await res.json()) as CardsResponse
      setOwned(data.owned)
      setSharedWithMe(data.shared_with_me)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('cards.networkError'))
    } finally {
      setLoading(false)
    }
  }, [t])

  useEffect(() => {
    loadCards()
  }, [loadCards])

  const handleDelete = async (cardId: string) => {
    try {
      const res = await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (res.ok) {
        setOwned((prev) => prev.filter((c) => c.id !== cardId))
      }
    } catch {
      // Ignore network error
    }
  }

  const handleShareSubmit = async (cardId: string) => {
    if (selectedUsers.length === 0) return
    setSharing(true)
    setShareMessage(null)
    try {
      const res = await fetch(
        `/api/cards/${encodeURIComponent(cardId)}/share`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            user_ids: selectedUsers.map((u) => u.id),
            can_edit: canEditShare,
          }),
        },
      )
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || t('cards.shareError'))
      }
      setOwned((prev) =>
        prev.map((c) =>
          c.id === cardId
            ? { ...c, shared_with_count: data.shared_with_count }
            : c,
        ),
      )
      setSelectedUsers([])
      setCanEditShare(false)
      setSharingCardId(null)
      setShareMessage(t('cards.shareSuccess'))
      setTimeout(() => setShareMessage(null), 3000)
    } catch (err) {
      setShareMessage(
        err instanceof Error ? err.message : t('cards.shareError'),
      )
    } finally {
      setSharing(false)
    }
  }

  if (loading) {
    return (
      <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
        {t('cards.loading')}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {error && (
        <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </p>
      )}

      {shareMessage && (
        <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          {shareMessage}
        </p>
      )}

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            {t('cards.myCardsTitle', { count: owned.length })}
          </h2>
          <button
            type="button"
            onClick={loadCards}
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            {t('cards.refresh')}
          </button>
        </div>

        {owned.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center dark:border-slate-700 dark:bg-slate-800/40">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t('cards.emptyOwned')}
            </p>
            <button
              type="button"
              onClick={onGoToCreate}
              className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {t('cards.createOne')}
            </button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {owned.map((card) => {
              const filledCount = card.grid_items.filter((s) =>
                Boolean(s.trim()),
              ).length
              const markedCount = card.marked_cells.filter(Boolean).length
              const isSharing = sharingCardId === card.id
              const safeTheme: CardThemeId = isValidThemeId(card.theme_id)
                ? card.theme_id
                : 'indigo'

              return (
                <div
                  key={card.id}
                  className={`rounded-2xl border p-4 transition ${
                    activeCardId === card.id
                      ? 'border-indigo-400 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/30'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-800/50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {card.title}
                        </h3>
                        {!card.is_complete && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                            {t('cards.draftBadge', { count: filledCount })}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {t('cards.markedSummary', {
                          count: markedCount,
                          shared: card.shared_with_count,
                          unit: t('cards.user', {
                            count: card.shared_with_count,
                          }),
                        })}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={!card.is_complete}
                        title={
                          card.is_complete
                            ? undefined
                            : t('cards.incompletePlayHint')
                        }
                        onClick={() => onPlayCard(card, safeTheme)}
                        className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {t('cards.play')}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditCard(card, safeTheme)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {t('cards.edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSharingCardId(isSharing ? null : card.id)
                          setSelectedUsers([])
                          setCanEditShare(false)
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {t('cards.share')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(card.id)}
                        className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                      >
                        {t('cards.delete')}
                      </button>
                    </div>
                  </div>

                  {isSharing && (
                    <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-700">
                      <p className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {t('cards.sharePrompt')}
                      </p>
                      <UserAutocomplete
                        selectedUsers={selectedUsers}
                        onChange={setSelectedUsers}
                      />

                      <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={canEditShare}
                          onChange={(e) => setCanEditShare(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>{t('cards.allowEditLabel')}</span>
                      </label>

                      <div className="mt-2.5 flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSharingCardId(null)}
                          className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          {t('cards.cancel')}
                        </button>
                        <button
                          type="button"
                          disabled={selectedUsers.length === 0 || sharing}
                          onClick={() => handleShareSubmit(card.id)}
                          className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {sharing
                            ? t('cards.sending')
                            : t('cards.confirmShare')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          {t('cards.sharedWithMeTitle', { count: sharedWithMe.length })}
        </h2>

        {sharedWithMe.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
            {t('cards.emptyShared')}
          </p>
        ) : (
          <div className="flex flex-col gap-3">
            {sharedWithMe.map((card) => {
              const filledCount = card.grid_items.filter((s) =>
                Boolean(s.trim()),
              ).length
              const markedCount = card.marked_cells.filter(Boolean).length
              const safeTheme: CardThemeId = isValidThemeId(card.theme_id)
                ? card.theme_id
                : 'indigo'

              return (
                <div
                  key={card.id}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border p-4 ${
                    activeCardId === card.id
                      ? 'border-indigo-400 bg-indigo-50/40 dark:border-indigo-500 dark:bg-indigo-950/30'
                      : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {card.title}
                      </h3>
                      {!card.is_complete && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          {t('cards.draftBadge', { count: filledCount })}
                        </span>
                      )}
                      {card.can_edit && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {t('cards.canEditBadge')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t('cards.fromOwner')}{' '}
                      <strong>{card.owner_name}</strong> · {markedCount}/25
                    </p>
                  </div>

                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={!card.is_complete}
                      title={
                        card.is_complete
                          ? undefined
                          : t('cards.incompletePlayHint')
                      }
                      onClick={() => onPlayCard(card, safeTheme)}
                      className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      {t('cards.play')}
                    </button>
                    {card.can_edit && (
                      <button
                        type="button"
                        onClick={() => onEditCard(card, safeTheme)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {t('cards.edit')}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
