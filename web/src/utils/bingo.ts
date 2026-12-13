export const BINGO_CELL_COUNT = 25

export type CardThemeId = 'indigo' | 'festive' | 'emerald' | 'dark'

export interface CardTheme {
  id: CardThemeId
  label: string
  swatchClass: string
  cardBg: string
  cardBorder: string
  titleText: string
  cellBg: string
  cellBorder: string
  cellText: string
  markedBg: string
  markedBorder: string
  markedX: string
  winningRing: string
  // Colori esadecimali per export PNG su Canvas
  canvas: {
    bg: string
    cardBg: string
    border: string
    title: string
    cellBg: string
    cellBorder: string
    cellText: string
    accent: string
  }
}

export const CARD_THEMES: CardTheme[] = [
  {
    id: 'indigo',
    label: 'Classico',
    swatchClass: 'bg-indigo-600',
    cardBg: 'bg-slate-100/90',
    cardBorder: 'border-slate-200',
    titleText: 'text-slate-900',
    cellBg: 'bg-white',
    cellBorder: 'border-slate-200',
    cellText: 'text-slate-800',
    markedBg: 'bg-indigo-50',
    markedBorder: 'border-indigo-500',
    markedX: 'text-indigo-600/85',
    winningRing: 'ring-2 ring-amber-400',
    canvas: {
      bg: '#f8fafc',
      cardBg: '#f1f5f9',
      border: '#cbd5e1',
      title: '#0f172a',
      cellBg: '#ffffff',
      cellBorder: '#cbd5e1',
      cellText: '#1e293b',
      accent: '#4f46e5',
    },
  },
  {
    id: 'festive',
    label: 'Natale',
    swatchClass: 'bg-rose-600',
    cardBg: 'bg-rose-50/90',
    cardBorder: 'border-rose-200',
    titleText: 'text-rose-900',
    cellBg: 'bg-white',
    cellBorder: 'border-rose-200',
    cellText: 'text-slate-800',
    markedBg: 'bg-emerald-50',
    markedBorder: 'border-emerald-600',
    markedX: 'text-rose-600/90',
    winningRing: 'ring-2 ring-amber-400',
    canvas: {
      bg: '#fff1f2',
      cardBg: '#ffe4e6',
      border: '#fecdd3',
      title: '#881337',
      cellBg: '#ffffff',
      cellBorder: '#fda4af',
      cellText: '#1e293b',
      accent: '#e11d48',
    },
  },
  {
    id: 'emerald',
    label: 'Smeraldo',
    swatchClass: 'bg-emerald-600',
    cardBg: 'bg-emerald-50/80',
    cardBorder: 'border-emerald-200',
    titleText: 'text-emerald-950',
    cellBg: 'bg-white',
    cellBorder: 'border-emerald-200',
    cellText: 'text-slate-800',
    markedBg: 'bg-emerald-100/80',
    markedBorder: 'border-emerald-600',
    markedX: 'text-emerald-700/90',
    winningRing: 'ring-2 ring-amber-400',
    canvas: {
      bg: '#ecfdf5',
      cardBg: '#d1fae5',
      border: '#a7f3d0',
      title: '#022c22',
      cellBg: '#ffffff',
      cellBorder: '#6ee7b7',
      cellText: '#1e293b',
      accent: '#059669',
    },
  },
  {
    id: 'dark',
    label: 'Notte',
    swatchClass: 'bg-slate-900',
    cardBg: 'bg-slate-900',
    cardBorder: 'border-slate-700',
    titleText: 'text-amber-300',
    cellBg: 'bg-slate-800',
    cellBorder: 'border-slate-700',
    cellText: 'text-slate-100',
    markedBg: 'bg-amber-500/15',
    markedBorder: 'border-amber-400',
    markedX: 'text-amber-400',
    winningRing: 'ring-2 ring-emerald-400',
    canvas: {
      bg: '#020617',
      cardBg: '#0f172a',
      border: '#334155',
      title: '#fcd34d',
      cellBg: '#1e293b',
      cellBorder: '#334155',
      cellText: '#f1f5f9',
      accent: '#fbbf24',
    },
  },
]

export function isValidThemeId(value: unknown): value is CardThemeId {
  return (
    typeof value === 'string' && CARD_THEMES.some((item) => item.id === value)
  )
}

export function getCardTheme(id: CardThemeId | string | undefined): CardTheme {
  return CARD_THEMES.find((t) => t.id === id) ?? CARD_THEMES[0]
}

/**
 * Restituisce una nuova lista mescolata casualmente (Fisher-Yates).
 */
export function shuffleItems<T>(items: readonly T[]): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

/**
 * Estrae le voci da un testo multi-riga (una voce per riga, ignorando righe vuote).
 */
export function parseBulkItems(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
}

/**
 * Restituisce i valori duplicati (confronto case-insensitive).
 */
export function findDuplicates(items: readonly string[]): string[] {
  const seen = new Set<string>()
  const duplicates = new Set<string>()

  for (const item of items) {
    const normalized = item.trim().toLowerCase()
    if (!normalized) continue
    if (seen.has(normalized)) {
      duplicates.add(item.trim())
    } else {
      seen.add(normalized)
    }
  }

  return Array.from(duplicates)
}

const WINNING_LINES: readonly number[][] = [
  // Righe
  [0, 1, 2, 3, 4],
  [5, 6, 7, 8, 9],
  [10, 11, 12, 13, 14],
  [15, 16, 17, 18, 19],
  [20, 21, 22, 23, 24],
  // Colonne
  [0, 5, 10, 15, 20],
  [1, 6, 11, 16, 21],
  [2, 7, 12, 17, 22],
  [3, 8, 13, 18, 23],
  [4, 9, 14, 19, 24],
  // Diagonali
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
]

export interface BingoEvaluation {
  lineCount: number
  isFullCard: boolean
  winningIndices: Set<number>
}

/**
 * Valuta le linee completate (righe, colonne, diagonali) e il Bingo completo.
 */
export function evaluateBingo(marked: readonly boolean[]): BingoEvaluation {
  const winningIndices = new Set<number>()
  let lineCount = 0

  for (const line of WINNING_LINES) {
    if (line.every((idx) => Boolean(marked[idx]))) {
      lineCount += 1
      for (const idx of line) {
        winningIndices.add(idx)
      }
    }
  }

  const isFullCard =
    marked.length === BINGO_CELL_COUNT && marked.every(Boolean)

  return { lineCount, isFullCard, winningIndices }
}
