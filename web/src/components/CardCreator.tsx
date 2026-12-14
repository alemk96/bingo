import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fillBulkTextWithHolidayPhrases,
  fillEmptySlotsWithHolidayPhrases,
} from '../data/holidayPhrases'
import { type AppLanguage } from '../i18n'
import {
  BINGO_CELL_COUNT,
  CARD_THEMES,
  findDuplicates,
  getCardTheme,
  parseBulkItems,
  shuffleItems,
  type CardThemeId,
} from '../utils/bingo'
import { downloadCardAsPng } from '../utils/exportCard'

type InputMode = 'bulk' | 'fields'

interface CardCreatorProps {
  title: string
  themeId: CardThemeId
  gridItems: string[] | null
  editingCardId: string | null
  initialSlots: string[] | null
  onTitleChange: (title: string) => void
  onThemeChange: (themeId: CardThemeId) => void
  onGenerateGrid: (items: string[]) => void
  onSaveCard: (slots: string[]) => Promise<boolean>
  onCancelEdit: () => void
  onStartPlaying: () => void
}

const EMPTY_FIELDS = () => Array.from({ length: BINGO_CELL_COUNT }, () => '')

export function CardCreator({
  title,
  themeId,
  gridItems,
  editingCardId,
  initialSlots,
  onTitleChange,
  onThemeChange,
  onGenerateGrid,
  onSaveCard,
  onCancelEdit,
  onStartPlaying,
}: CardCreatorProps) {
  const { t, i18n } = useTranslation()
  const lang: AppLanguage = i18n.language.startsWith('en') ? 'en' : 'it'

  const [mode, setMode] = useState<InputMode>('bulk')
  const [bulkText, setBulkText] = useState('')
  const [fields, setFields] = useState<string[]>(EMPTY_FIELDS)
  const [saving, setSaving] = useState(false)
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null)

  useEffect(() => {
    if (!initialSlots) return
    const padded = Array.from(
      { length: BINGO_CELL_COUNT },
      (_, i) => initialSlots[i] ?? '',
    )
    setFields(padded)
    const nonEmpty = padded.map((s) => s.trim()).filter(Boolean)
    setBulkText(nonEmpty.join('\n'))
    setSaveFeedback(null)
  }, [initialSlots, editingCardId])

  const theme = useMemo(() => getCardTheme(themeId), [themeId])

  const currentSlots = useMemo(() => {
    if (mode === 'bulk') {
      const lines = parseBulkItems(bulkText)
      return Array.from({ length: BINGO_CELL_COUNT }, (_, i) => lines[i] ?? '')
    }
    return fields.map((f) => f.trim())
  }, [mode, bulkText, fields])

  const parsedItems = useMemo(
    () => currentSlots.filter((s) => s.length > 0),
    [currentSlots],
  )

  const rawBulkCount = useMemo(
    () => (mode === 'bulk' ? parseBulkItems(bulkText).length : parsedItems.length),
    [mode, bulkText, parsedItems],
  )

  const duplicates = useMemo(() => findDuplicates(parsedItems), [parsedItems])
  const count = rawBulkCount
  const isExactCount = count === BINGO_CELL_COUNT
  const canSave = count <= BINGO_CELL_COUNT && !saving

  const handleModeChange = (nextMode: InputMode) => {
    if (nextMode === mode) return
    if (nextMode === 'fields') {
      const lines = parseBulkItems(bulkText)
      const nextFields = Array.from(
        { length: BINGO_CELL_COUNT },
        (_, i) => lines[i] ?? '',
      )
      setFields(nextFields)
    } else {
      const nonEmpty = fields.map((f) => f.trim()).filter(Boolean)
      setBulkText(nonEmpty.join('\n'))
    }
    setMode(nextMode)
  }

  const handleFieldChange = (index: number, value: string) => {
    setFields((prev) => {
      const next = [...prev]
      next[index] = value
      return next
    })
  }

  const handleClear = () => {
    setBulkText('')
    setFields(EMPTY_FIELDS())
    setSaveFeedback(null)
  }

  const handleFillEmpty = () => {
    if (count >= BINGO_CELL_COUNT) return
    if (mode === 'bulk') {
      setBulkText((prev) => fillBulkTextWithHolidayPhrases(prev, lang))
    } else {
      setFields((prev) => fillEmptySlotsWithHolidayPhrases(prev, lang))
    }
  }

  const handleGenerate = () => {
    if (!isExactCount) return
    onGenerateGrid(shuffleItems(parsedItems))
  }

  const handleReshuffle = () => {
    if (gridItems && gridItems.length === BINGO_CELL_COUNT) {
      onGenerateGrid(shuffleItems(gridItems))
    } else if (isExactCount) {
      onGenerateGrid(shuffleItems(parsedItems))
    }
  }

  const handleSave = async (slotsToSave: string[]) => {
    if (!canSave) return
    setSaving(true)
    setSaveFeedback(null)
    const ok = await onSaveCard(slotsToSave)
    setSaving(false)
    setSaveFeedback(ok ? t('creator.saveSuccess') : t('creator.saveError'))
  }

  const saveLabel = saving
    ? t('creator.saving')
    : editingCardId
      ? t('creator.updateCard')
      : isExactCount
        ? t('creator.saveToProfile')
        : t('creator.saveDraft')

  return (
    <div className="flex flex-col gap-5">
      {editingCardId && (
        <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs font-medium text-indigo-900 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
          <span>{t('creator.editingBanner')}</span>
          <button
            type="button"
            onClick={() => {
              handleClear()
              onCancelEdit()
            }}
            className="shrink-0 rounded-lg bg-white px-2.5 py-1 font-semibold text-indigo-700 shadow-2xs hover:bg-indigo-50 dark:bg-slate-800 dark:text-indigo-300"
          >
            {t('creator.cancelEdit')}
          </button>
        </div>
      )}

      <div className="no-print grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="bingo-title"
            className="block text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            {t('creator.titleLabel')}
          </label>
          <input
            id="bingo-title"
            type="text"
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder={t('creator.titlePlaceholder')}
            maxLength={60}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>

        <div>
          <span className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            {t('creator.themeLabel')}
          </span>
          <div className="mt-1.5 grid grid-cols-4 gap-2">
            {CARD_THEMES.map((item) => {
              const selected = item.id === themeId
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onThemeChange(item.id)}
                  aria-pressed={selected}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-medium transition ${
                    selected
                      ? 'border-indigo-600 bg-indigo-50/70 text-indigo-900 ring-1 ring-indigo-600 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-400'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span
                    className={`h-3.5 w-3.5 rounded-full ${item.swatchClass}`}
                  />
                  <span>{t(`cardThemes.${item.id}`)}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={t('creator.inputModeAria')}
          className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'bulk'}
            onClick={() => handleModeChange('bulk')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'bulk'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {t('creator.bulkTab')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'fields'}
            onClick={() => handleModeChange('fields')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === 'fields'
                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {t('creator.fieldsTab')}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              isExactCount
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : count > BINGO_CELL_COUNT
                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            {count} / {BINGO_CELL_COUNT}
          </span>
          <button
            type="button"
            onClick={handleFillEmpty}
            disabled={count >= BINGO_CELL_COUNT}
            className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
          >
            {t('creator.fillEmpty')}
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {t('creator.clear')}
          </button>
        </div>
      </div>

      <div className="no-print">
        {mode === 'bulk' ? (
          <div>
            <label
              htmlFor="bulk-items"
              className="block text-xs text-slate-500 dark:text-slate-400"
            >
              {t('creator.bulkHint')}
            </label>
            <textarea
              id="bulk-items"
              rows={8}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={t('creator.bulkPlaceholder')}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {fields.map((value, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <span className="w-6 shrink-0 text-right text-xs font-medium text-slate-400">
                  {idx + 1}.
                </span>
                <input
                  type="text"
                  value={value}
                  onChange={(e) => handleFieldChange(idx, e.target.value)}
                  placeholder={t('creator.cellPlaceholder', { num: idx + 1 })}
                  aria-label={t('creator.cellPlaceholder', { num: idx + 1 })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      {count > 0 && count < BINGO_CELL_COUNT && (
        <p className="no-print rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {t('creator.incompleteNotice', { count })}
        </p>
      )}

      {count > BINGO_CELL_COUNT && (
        <p className="no-print rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
          {t('creator.tooManyItems', {
            count,
            extra: count - BINGO_CELL_COUNT,
            target: BINGO_CELL_COUNT,
          })}
        </p>
      )}

      {duplicates.length > 0 && (
        <p className="no-print rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800">
          {t('creator.duplicatesWarning', { list: duplicates.join(', ') })}
        </p>
      )}

      <div className="no-print flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={handleGenerate}
          disabled={!isExactCount}
          className="inline-flex flex-1 items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
        >
          {t('creator.generateBtn')}
        </button>

        <button
          type="button"
          disabled={!canSave}
          onClick={() =>
            handleSave(
              gridItems && isExactCount ? gridItems : currentSlots,
            )
          }
          className="inline-flex items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
        >
          {saveLabel}
        </button>

        {gridItems && isExactCount && (
          <>
            <button
              type="button"
              onClick={handleReshuffle}
              className="inline-flex items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {t('creator.reshuffleBtn')}
            </button>
            <button
              type="button"
              onClick={onStartPlaying}
              className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-emerald-700"
            >
              {t('creator.playNowBtn')}
            </button>
          </>
        )}
      </div>

      {saveFeedback && (
        <p className="no-print text-center text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {saveFeedback}
        </p>
      )}

      {gridItems && isExactCount && (
        <div className="flex flex-col gap-3">
          <div
            className={`print-card-container rounded-2xl border p-3 sm:p-4 ${theme.cardBorder} ${theme.cardBg}`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2
                className={`truncate text-sm font-bold uppercase tracking-wide ${theme.titleText}`}
              >
                {title.trim() || 'Bingo'}
              </h2>
              <span className="no-print shrink-0 text-xs opacity-65">
                {t('creator.previewTitle')}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {gridItems.map((item, idx) => (
                <div
                  key={`${idx}-${item}`}
                  className={`flex aspect-square items-center justify-center overflow-hidden rounded-lg border p-1 text-center shadow-2xs sm:rounded-xl sm:p-2 ${theme.cellBorder} ${theme.cellBg}`}
                >
                  <span
                    className={`line-clamp-4 break-words text-[10px] leading-tight font-medium sm:text-xs ${theme.cellText}`}
                  >
                    {item}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="no-print flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => downloadCardAsPng(title, gridItems, theme)}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {t('creator.downloadPng')}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {t('creator.printPdf')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
