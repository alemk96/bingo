import { useMemo } from 'react'
import {
  BINGO_CELL_COUNT,
  evaluateBingo,
  getCardTheme,
  type CardThemeId,
} from '../utils/bingo'
import { downloadCardAsPng } from '../utils/exportCard'

interface BingoBoardProps {
  title: string
  themeId: CardThemeId
  gridItems: string[] | null
  marked: boolean[]
  onToggleCell: (index: number) => void
  onResetMarks: () => void
  onGoToCreate: () => void
  exitLabel?: string
}

export function BingoBoard({
  title,
  themeId,
  gridItems,
  marked,
  onToggleCell,
  onResetMarks,
  onGoToCreate,
  exitLabel = 'Nuova scheda',
}: BingoBoardProps) {
  const theme = useMemo(() => getCardTheme(themeId), [themeId])
  const evaluation = useMemo(() => evaluateBingo(marked), [marked])

  if (!gridItems || gridItems.length !== BINGO_CELL_COUNT) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center dark:border-slate-700 dark:bg-slate-800/40">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
          Nessuna scheda attiva al momento.
        </p>
        <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
          Crea prima una scheda da 25 caselle per iniziare a giocare e segnare
          le voci con la X.
        </p>
        <button
          type="button"
          onClick={onGoToCreate}
          className="mt-4 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700"
        >
          Vai a Crea Scheda
        </button>
      </div>
    )
  }

  const markedCount = marked.filter(Boolean).length

  return (
    <div className="flex flex-col gap-4">
      {/* Banner vittoria automatico */}
      {(evaluation.isFullCard || evaluation.lineCount > 0) && (
        <div
          role="status"
          className={`no-print rounded-2xl border px-4 py-3 text-center shadow-xs ${
            evaluation.isFullCard
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-emerald-300 bg-emerald-50 text-emerald-950'
          }`}
        >
          <p className="text-sm font-bold">
            {evaluation.isFullCard
              ? 'BINGO! Hai completato tutta la scheda!'
              : `CINQUINA! Hai completato ${evaluation.lineCount} ${
                  evaluation.lineCount === 1 ? 'linea' : 'linee'
                }!`}
          </p>
        </div>
      )}

      {/* Intestazione partita */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tocca una casella per segnare o rimuovere la X
          </p>
        </div>

        <span className="shrink-0 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
          {markedCount} / {BINGO_CELL_COUNT} segnate
        </span>
      </div>

      {/* Griglia 5x5 interattiva mobile-first */}
      <div
        className={`print-card-container rounded-2xl border p-2.5 sm:p-3.5 ${theme.cardBorder} ${theme.cardBg}`}
      >
        <h2
          className={`mb-2.5 truncate text-center text-base font-bold uppercase tracking-wide ${theme.titleText}`}
        >
          {title.trim() || 'Bingo'}
        </h2>

        <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
          {gridItems.map((item, idx) => {
            const isMarked = Boolean(marked[idx])
            const isWinningCell = evaluation.winningIndices.has(idx)

            return (
              <button
                key={`${idx}-${item}`}
                type="button"
                aria-pressed={isMarked}
                onClick={() => onToggleCell(idx)}
                className={`relative flex aspect-square select-none items-center justify-center overflow-hidden rounded-lg border p-1 text-center transition active:scale-95 sm:rounded-xl sm:p-2 ${
                  isMarked
                    ? `${theme.markedBorder} ${theme.markedBg} shadow-inner`
                    : `${theme.cellBorder} ${theme.cellBg} shadow-2xs`
                } ${isWinningCell ? theme.winningRing : ''}`}
              >
                <span
                  className={`line-clamp-4 break-words text-[10px] leading-tight font-medium sm:text-xs ${theme.cellText} ${
                    isMarked ? 'opacity-40' : ''
                  }`}
                >
                  {item}
                </span>

                {isMarked && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className={`h-3/4 w-3/4 ${theme.markedX}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.75}
                      strokeLinecap="round"
                    >
                      <path d="M5 5L19 19M19 5L5 19" />
                    </svg>
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Controlli partita & Export */}
      <div className="no-print grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => downloadCardAsPng(title, gridItems, theme, marked)}
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
        >
          Scarica PNG
        </button>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 sm:text-sm"
        >
          Stampa / PDF
        </button>
        <button
          type="button"
          onClick={onResetMarks}
          disabled={markedCount === 0}
          className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
        >
          Azzera X
        </button>
        <button
          type="button"
          onClick={onGoToCreate}
          className="inline-flex items-center justify-center rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 sm:text-sm"
        >
          {exitLabel}
        </button>
      </div>
    </div>
  )
}
