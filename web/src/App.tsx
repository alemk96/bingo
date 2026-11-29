import { useEffect, useState } from 'react'
import { BingoBoard } from './components/BingoBoard'
import { CardCreator } from './components/CardCreator'
import { LobbyPanel } from './components/LobbyPanel'
import { ThemeToggle } from './components/ThemeToggle'
import {
  BINGO_CELL_COUNT,
  CARD_THEMES,
  type CardThemeId,
} from './utils/bingo'

type Tab = 'create' | 'play' | 'lobby'

interface SavedGameState {
  title: string
  themeId: CardThemeId
  gridItems: string[] | null
  marked: boolean[]
}

const STORAGE_KEY = 'bingo-web:local-game:v1'
const EMPTY_MARKED = () => Array.from({ length: BINGO_CELL_COUNT }, () => false)

function isValidThemeId(value: unknown): value is CardThemeId {
  return (
    typeof value === 'string' && CARD_THEMES.some((item) => item.id === value)
  )
}

function loadSavedGame(): SavedGameState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return {
        title: 'Bingo',
        themeId: 'indigo',
        gridItems: null,
        marked: EMPTY_MARKED(),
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
    }
  } catch {
    return {
      title: 'Bingo',
      themeId: 'indigo',
      gridItems: null,
      marked: EMPTY_MARKED(),
    }
  }
}

const TABS: { id: Tab; label: string; description: string }[] = [
  {
    id: 'create',
    label: 'Crea Scheda',
    description: 'Inserisci 25 caselle e genera la griglia 5×5 casuale.',
  },
  {
    id: 'play',
    label: 'Gioca',
    description: 'Segna con una X le caselle che escono durante la partita.',
  },
  {
    id: 'lobby',
    label: 'Lobby',
    description: 'Crea o entra in una stanza multiplayer con amici.',
  },
]

function getInitialLobbyCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search)
    return (params.get('lobby') ?? '').trim().toUpperCase()
  } catch {
    return ''
  }
}

function App() {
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

  useEffect(() => {
    try {
      const payload: SavedGameState = {
        title: cardTitle,
        themeId,
        gridItems,
        marked,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
    } catch {
      // Ignora errori di quota o modalità privata
    }
  }, [cardTitle, themeId, gridItems, marked])

  const handleGenerateGrid = (items: string[]) => {
    setGridItems(items)
    setMarked(EMPTY_MARKED())
  }

  const handleToggleCell = (index: number) => {
    setMarked((prev) => {
      const next = [...prev]
      next[index] = !next[index]
      return next
    })
  }

  const handleResetMarks = () => {
    setMarked(EMPTY_MARKED())
  }

  const currentTab = TABS.find((tab) => tab.id === activeTab) ?? TABS[0]

  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      {/* Header mobile-first */}
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-2 px-4">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white shadow-xs">
              B
            </span>
            <span className="text-base font-semibold tracking-tight">
              Bingo dei parenti
            </span>
          </div>

          <ThemeToggle />
        </div>
      </header>

      {/* Navigazione desktop / tablet */}
      <div className="no-print mx-auto hidden w-full max-w-3xl px-4 pt-5 sm:block">
        <nav
          aria-label="Sezioni principali"
          className="grid grid-cols-3 gap-1 rounded-xl bg-slate-200/70 p-1 dark:bg-slate-800/80"
        >
          {TABS.map((tab) => {
            const isActive = tab.id === activeTab
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition ${isActive
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
              >
                {tab.label}
              </button>
            )
          })}
        </nav>
      </div>

      {/* Contenuto principale */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-5 pb-24 sm:pb-8">
        <section className="flex flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 print:border-none print:bg-white print:p-0 print:shadow-none">
          <div className="no-print">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {currentTab.label}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              {currentTab.description}
            </p>
          </div>

          <div className="mt-5 flex-1 print:mt-0">
            {activeTab === 'create' && (
              <CardCreator
                title={cardTitle}
                themeId={themeId}
                gridItems={gridItems}
                onTitleChange={setCardTitle}
                onThemeChange={setThemeId}
                onGenerateGrid={handleGenerateGrid}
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

            {activeTab === 'lobby' && (
              <LobbyPanel
                defaultTitle={cardTitle}
                themeId={themeId}
                currentGridItems={gridItems}
                initialJoinCode={initialLobbyCode}
              />
            )}
          </div>
        </section>
      </main>

      {/* Bottom bar per smartphone */}
      <nav
        aria-label="Navigazione mobile"
        className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95 sm:hidden"
      >
        <div className="grid grid-cols-3">
          {TABS.map((tab) => {
            const isActive = tab.id === activeTab
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex min-h-14 items-center justify-center px-2 text-xs font-semibold transition ${isActive
                    ? 'text-indigo-600 dark:text-indigo-400'
                    : 'text-slate-500 active:text-slate-800 dark:text-slate-400 dark:active:text-slate-200'
                  }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

export default App
