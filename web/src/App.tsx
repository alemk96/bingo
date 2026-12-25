import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AuthView, type AuthUser } from './components/AuthView'
import { BingoBoard } from './components/BingoBoard'
import { CardCreator } from './components/CardCreator'
import { LanguageToggle } from './components/LanguageToggle'
import { LobbyPanel } from './components/LobbyPanel'
import {
  SavedCardsPanel,
  type SavedCardItem,
} from './components/SavedCardsPanel'
import { ThemeToggle } from './components/ThemeToggle'
import {
  BINGO_CELL_COUNT,
  isValidThemeId,
  type CardThemeId,
} from './utils/bingo'

type Tab = 'create' | 'play' | 'cards' | 'lobby'

interface SavedGameState {
  title: string
  themeId: CardThemeId
  gridItems: string[] | null
  marked: boolean[]
  activeCardId: string | null
}

const STORAGE_KEY = 'bingo-web:local-game:v1'
const EMPTY_MARKED = () => Array.from({ length: BINGO_CELL_COUNT }, () => false)

function loadSavedGame(): SavedGameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        title: 'Bingo',
        themeId: 'indigo',
        gridItems: null,
        marked: EMPTY_MARKED(),
        activeCardId: null,
      }
    }
    const parsed = JSON.parse(raw) as Partial<SavedGameState>
    const hasValidGrid =
      Array.isArray(parsed.gridItems) &&
      parsed.gridItems.length === BINGO_CELL_COUNT &&
      parsed.gridItems.every((item) => typeof item === 'string')

    const hasValidMarked =
      Array.isArray(parsed.marked) &&
      parsed.marked.length === BINGO_CELL_COUNT &&
      parsed.marked.every((cell) => typeof cell === 'boolean')

    return {
      title: typeof parsed.title === 'string' ? parsed.title : 'Bingo',
      themeId: isValidThemeId(parsed.themeId) ? parsed.themeId : 'indigo',
      gridItems: hasValidGrid ? (parsed.gridItems as string[]) : null,
      marked: hasValidMarked ? (parsed.marked as boolean[]) : EMPTY_MARKED(),
      activeCardId:
        typeof parsed.activeCardId === 'string' ? parsed.activeCardId : null,
    }
  } catch {
    return {
      title: 'Bingo',
      themeId: 'indigo',
      gridItems: null,
      marked: EMPTY_MARKED(),
      activeCardId: null,
    }
  }
}

const TAB_IDS: Tab[] = ['create', 'play', 'cards', 'lobby']

function getInitialLobbyCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search)
    return (params.get('lobby') ?? '').trim().toUpperCase()
  } catch {
    return ''
  }
}

function App() {
  const { t } = useTranslation()
  const [user, setUser] = useState<AuthUser | null>(null)
  const [authLoading, setAuthLoading] = useState(true)

  const [initialLobbyCode] = useState<string>(() =>
    getInitialLobbyCodeFromUrl(),
  )
  const [initialState] = useState<SavedGameState>(() => loadSavedGame())
  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (initialLobbyCode) return 'lobby'
    return initialState.gridItems ? 'play' : 'create'
  })
  const [cardTitle, setCardTitle] = useState(initialState.title)
  const [themeId, setThemeId] = useState<CardThemeId>(initialState.themeId)
  const [gridItems, setGridItems] = useState<string[] | null>(
    initialState.gridItems,
  )
  const [marked, setMarked] = useState<boolean[]>(initialState.marked)
  const [activeCardId, setActiveCardId] = useState<string | null>(
    initialState.activeCardId,
  )
  const [editingCardId, setEditingCardId] = useState<string | null>(null)
  const [draftSlots, setDraftSlots] = useState<string[] | null>(null)

  useEffect(() => {
    let cancelled = false
    async function checkSession() {
      try {
        const res = await fetch('/api/auth/me', { credentials: 'include' })
        if (res.ok) {
          const data = (await res.json()) as AuthUser
          if (!cancelled) setUser(data)
        }
      } catch {
        // Unauthenticated or server offline
      } finally {
        if (!cancelled) setAuthLoading(false)
      }
    }
    checkSession()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    try {
      const payload: SavedGameState = {
        title: cardTitle,
        themeId,
        gridItems,
        marked,
        activeCardId,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignore storage errors
    }
  }, [cardTitle, themeId, gridItems, marked, activeCardId])

  // Sincronizzazione real-time delle schede salvate tra PC e smartphone sullo stesso profilo
  useEffect(() => {
    if (!user) return

    let disposed = false
    let reconnectTimer: number | undefined
    let ws: WebSocket | null = null

    const connect = () => {
      if (disposed) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      ws = new WebSocket(`${protocol}//${window.location.host}/api/cards/ws`)

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === 'card_updated' && msg.card) {
            const updated = msg.card as SavedCardItem
            if (activeCardId === updated.id || editingCardId === updated.id) {
              setCardTitle(updated.title)
              if (isValidThemeId(updated.theme_id)) {
                setThemeId(updated.theme_id)
              }
              setMarked(updated.marked_cells)
              if (updated.is_complete) {
                setGridItems(updated.grid_items)
              }
              if (editingCardId === updated.id) {
                setDraftSlots(updated.grid_items)
              }
            }
          }
        } catch {
          // Ignore malformed messages
        }
      }

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = window.setTimeout(connect, 2000)
        }
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
      ws?.close()
    }
  }, [user, activeCardId, editingCardId])

  const syncMarkedToServer = async (
    cardId: string | null,
    nextMarked: boolean[],
  ) => {
    if (!cardId) return
    try {
      await fetch(`/api/cards/${encodeURIComponent(cardId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ marked_cells: nextMarked }),
      })
    } catch {
      // Ignore temporary network errors
    }
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      })
    } catch {
      // Ignore network errors
    } finally {
      setUser(null)
    }
  }

  const handleGenerateGrid = (items: string[]) => {
    setGridItems(items)
    setMarked(EMPTY_MARKED())
    if (!editingCardId) {
      setActiveCardId(null)
    }
  }

  const handleSaveCard = async (slots: string[]): Promise<boolean> => {
    try {
      const targetId = editingCardId
      const url = targetId
        ? `/api/cards/${encodeURIComponent(targetId)}`
        : '/api/cards'
      const method = targetId ? 'PATCH' : 'POST'
      const body = targetId
        ? {
            title: cardTitle.trim() || 'Bingo',
            theme_id: themeId,
            grid_items: slots,
          }
        : {
            title: cardTitle.trim() || 'Bingo',
            theme_id: themeId,
            grid_items: slots,
            marked_cells: activeCardId ? EMPTY_MARKED() : marked,
          }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      if (!res.ok) return false
      const saved = (await res.json()) as SavedCardItem
      setEditingCardId(saved.id)
      setActiveCardId(saved.id)
      return true
    } catch {
      return false
    }
  }

  const handlePlaySavedCard = (
    card: SavedCardItem,
    safeTheme: CardThemeId,
  ) => {
    if (!card.is_complete) return
    setActiveCardId(card.id)
    setEditingCardId(null)
    setCardTitle(card.title)
    setThemeId(safeTheme)
    setGridItems(card.grid_items)
    setMarked(card.marked_cells)
    setActiveTab('play')
  }

  const handleEditSavedCard = (
    card: SavedCardItem,
    safeTheme: CardThemeId,
  ) => {
    setEditingCardId(card.id)
    setActiveCardId(card.id)
    setCardTitle(card.title)
    setThemeId(safeTheme)
    setDraftSlots(card.grid_items)
    setGridItems(card.is_complete ? card.grid_items : null)
    setMarked(card.marked_cells)
    setActiveTab('create')
  }

  const handleCancelEdit = () => {
    setEditingCardId(null)
    setDraftSlots(null)
    setActiveCardId(null)
    setGridItems(null)
    setMarked(EMPTY_MARKED())
  }

  const handleToggleCell = (index: number) => {
    setMarked((prev) => {
      const next = [...prev]
      next[index] = !next[index]
      void syncMarkedToServer(activeCardId, next)
      return next
    })
  }

  const handleResetMarks = () => {
    const empty = EMPTY_MARKED()
    setMarked(empty)
    void syncMarkedToServer(activeCardId, empty)
  }

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white shadow-xs">
              B
            </span>
            <span className="text-base font-semibold tracking-tight">
              {t('app.title')}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {user && (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="hidden text-xs font-medium text-slate-600 dark:text-slate-300 sm:inline">
                  {user.first_name} {user.last_name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:px-2.5 sm:text-xs"
                >
                  {t('app.logout')}
                </button>
              </div>
            )}
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      {authLoading ? (
        <main className="mx-auto flex w-full max-w-3xl flex-1 items-center justify-center px-4 py-10">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {t('app.checkingSession')}
          </p>
        </main>
      ) : !user ? (
        <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-4 py-6">
          <AuthView
            pendingLobbyCode={initialLobbyCode || undefined}
            onAuthenticated={(loggedUser) => {
              setUser(loggedUser)
              if (initialLobbyCode) {
                setActiveTab('lobby')
              }
            }}
          />
        </main>
      ) : (
        <>
          <div className="no-print mx-auto hidden w-full max-w-3xl px-4 pt-5 sm:block">
            <nav
              aria-label="Main sections"
              className="grid grid-cols-4 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
            >
              {TAB_IDS.map((tabId) => {
                const isActive = tabId === activeTab
                return (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setActiveTab(tabId)}
                    className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                      isActive
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {t(`tabs.${tabId}.label`)}
                  </button>
                )
              })}
            </nav>
          </div>

          <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-5 pb-24 sm:pb-8">
            <section className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 print:border-none print:bg-white print:p-0 print:shadow-none">
              <div className="no-print">
                <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                  {t(`tabs.${activeTab}.label`)}
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {t(`tabs.${activeTab}.description`)}
                </p>
              </div>

              <div className="mt-5 flex-1 print:mt-0">
                {activeTab === 'create' && (
                  <CardCreator
                    title={cardTitle}
                    themeId={themeId}
                    gridItems={gridItems}
                    editingCardId={editingCardId}
                    initialSlots={draftSlots}
                    onTitleChange={setCardTitle}
                    onThemeChange={setThemeId}
                    onGenerateGrid={handleGenerateGrid}
                    onSaveCard={handleSaveCard}
                    onCancelEdit={handleCancelEdit}
                    onStartPlaying={() => setActiveTab('play')}
                  />
                )}

                {activeTab === 'play' && (
                  <BingoBoard
                    title={cardTitle}
                    themeId={themeId}
                    gridItems={gridItems}
                    marked={marked}
                    onToggleCell={handleToggleCell}
                    onResetMarks={handleResetMarks}
                    onGoToCreate={() => setActiveTab('create')}
                  />
                )}

                {activeTab === 'cards' && (
                  <SavedCardsPanel
                    activeCardId={activeCardId}
                    onPlayCard={handlePlaySavedCard}
                    onEditCard={handleEditSavedCard}
                    onGoToCreate={() => setActiveTab('create')}
                  />
                )}

                {activeTab === 'lobby' && (
                  <LobbyPanel
                    defaultTitle={cardTitle}
                    defaultNickname={`${user.first_name} ${user.last_name}`}
                    themeId={themeId}
                    currentGridItems={gridItems}
                    initialJoinCode={initialLobbyCode}
                  />
                )}
              </div>
            </section>
          </main>

          <nav
            aria-label="Mobile navigation"
            className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:hidden"
          >
            <div className="grid grid-cols-4">
              {TAB_IDS.map((tabId) => {
                const isActive = tabId === activeTab
                return (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setActiveTab(tabId)}
                    className={`flex min-h-14 items-center justify-center px-1 text-[11px] font-semibold transition ${
                      isActive
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-500 active:text-slate-800 dark:text-slate-400 dark:active:text-slate-200'
                    }`}
                  >
                    {t(`tabs.${tabId}.label`)}
                  </button>
                )
              })}
            </div>
          </nav>
        </>
      )}
    </div>
  )
}

export default App
