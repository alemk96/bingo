import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BINGO_CELL_COUNT,
  parseBulkItems,
  type CardThemeId,
} from '../utils/bingo'
import { BingoBoard } from './BingoBoard'
import { type SavedCardItem } from './SavedCardsPanel'

export interface LobbyInfo {
  id: string
  code: string
  title: string
  status: string
  shared_items_count: number
  player_count: number
  is_host: boolean
  is_joined?: boolean
  created_at: string
  expires_at: string
}

export interface PlayerPublic {
  id: string
  nickname: string
  use_shared_items: boolean
  marked_count: number
  has_bingo: boolean
  joined_at: string
}

interface LobbyJoinResponse {
  lobby: LobbyInfo
  player: PlayerPublic
  grid_items: string[]
  marked_cells: boolean[]
  players: PlayerPublic[]
}

interface BingoNotification {
  playerId: string
  nickname: string
  isFullCard: boolean
}

interface LobbyPanelProps {
  defaultTitle: string
  defaultNickname?: string
  themeId: CardThemeId
  currentGridItems: string[] | null
  initialJoinCode: string
}

export function LobbyPanel({
  defaultTitle,
  defaultNickname,
  themeId,
  currentGridItems,
  initialJoinCode,
}: LobbyPanelProps) {
  const { t } = useTranslation()
  const hasCurrentCard =
    Array.isArray(currentGridItems) &&
    currentGridItems.length === BINGO_CELL_COUNT

  const [lobbyTitle, setLobbyTitle] = useState(defaultTitle || 'Bingo')
  const [createSource, setCreateSource] = useState<'active' | 'saved' | 'manual'>(
    hasCurrentCard ? 'active' : 'manual',
  )
  const [savedCards, setSavedCards] = useState<SavedCardItem[]>([])
  const [selectedSavedCardId, setSelectedSavedCardId] = useState('')
  const [customText, setCustomText] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [createdLobby, setCreatedLobby] = useState<LobbyInfo | null>(null)
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null)

  const [joinCode, setJoinCode] = useState(initialJoinCode)
  const [searching, setSearching] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [foundLobby, setFoundLobby] = useState<LobbyInfo | null>(null)

  const [nickname, setNickname] = useState(defaultNickname ?? '')
  const [useSharedItems, setUseSharedItems] = useState(true)
  const [personalText, setPersonalText] = useState(() =>
    hasCurrentCard && currentGridItems ? currentGridItems.join('\n') : '',
  )
  const [joining, setJoining] = useState(false)

  const [activeLobby, setActiveLobby] = useState<LobbyInfo | null>(null)
  const [myPlayer, setMyPlayer] = useState<PlayerPublic | null>(null)
  const [gridItems, setGridItems] = useState<string[] | null>(null)
  const [marked, setMarked] = useState<boolean[]>([])
  const [players, setPlayers] = useState<PlayerPublic[]>([])
  const [wsConnected, setWsConnected] = useState(false)
  const [bingoAlert, setBingoAlert] = useState<BingoNotification | null>(null)
  const [activityNotice, setActivityNotice] = useState<string | null>(null)
  const [activeLobbies, setActiveLobbies] = useState<LobbyInfo[]>([])
  const [loadingActive, setLoadingActive] = useState(false)

  const wsRef = useRef<WebSocket | null>(null)
  const joinFormRef = useRef<HTMLFormElement | null>(null)
  const tRef = useRef(t)
  tRef.current = t

  const loadActiveLobbies = useCallback(async () => {
    setLoadingActive(true)
    try {
      const res = await fetch('/api/lobbies/active', { credentials: 'include' })
      if (res.ok) {
        const data = (await res.json()) as LobbyInfo[]
        setActiveLobbies(data)
      }
    } catch {
      // Ignore network errors
    } finally {
      setLoadingActive(false)
    }
  }, [])

  useEffect(() => {
    if (!activeLobby) {
      void loadActiveLobbies()
    }
  }, [activeLobby, loadActiveLobbies])

  useEffect(() => {
    let cancelled = false
    async function loadCompleteSavedCards() {
      try {
        const res = await fetch('/api/cards', { credentials: 'include' })
        if (!res.ok) return
        const data = (await res.json()) as {
          owned: SavedCardItem[]
          shared_with_me: SavedCardItem[]
        }
        const complete = [...data.owned, ...data.shared_with_me].filter(
          (c) => c.is_complete,
        )
        if (!cancelled) {
          setSavedCards(complete)
          if (complete.length > 0 && !hasCurrentCard) {
            setCreateSource('saved')
            setSelectedSavedCardId(complete[0].id)
          }
        }
      } catch {
        // Ignore network errors
      }
    }
    void loadCompleteSavedCards()
    return () => {
      cancelled = true
    }
  }, [hasCurrentCard])

  const itemsForLobby = useMemo(() => {
    if (createSource === 'active' && hasCurrentCard && currentGridItems) {
      return currentGridItems
    }
    if (createSource === 'saved') {
      const card = savedCards.find((c) => c.id === selectedSavedCardId)
      return card ? card.grid_items : []
    }
    return parseBulkItems(customText)
  }, [
    createSource,
    hasCurrentCard,
    currentGridItems,
    savedCards,
    selectedSavedCardId,
    customText,
  ])

  const personalItems = useMemo(
    () => parseBulkItems(personalText),
    [personalText],
  )

  const canCreate = itemsForLobby.length === BINGO_CELL_COUNT && !creating
  const canJoin =
    nickname.trim().length > 0 &&
    (useSharedItems || personalItems.length === BINGO_CELL_COUNT) &&
    !joining

  const shareUrl = useMemo(() => {
    const code = activeLobby?.code ?? createdLobby?.code
    if (!code) return ''
    return `${window.location.origin}/?lobby=${encodeURIComponent(code)}`
  }, [activeLobby, createdLobby])

  useEffect(() => {
    if (!initialJoinCode) return
    let cancelled = false

    async function restoreOrLookup() {
      try {
        const res = await fetch(
          `/api/lobbies/${encodeURIComponent(initialJoinCode)}`,
          { credentials: 'include' },
        )
        if (!res.ok) return
        const lobby = (await res.json()) as LobbyInfo

        if (lobby.is_joined) {
          const meRes = await fetch(
            `/api/lobbies/${encodeURIComponent(initialJoinCode)}/me`,
            { credentials: 'include' },
          )
          if (meRes.ok) {
            const data = (await meRes.json()) as LobbyJoinResponse
            if (!cancelled) {
              setActiveLobby(data.lobby)
              setMyPlayer(data.player)
              setGridItems(data.grid_items)
              setMarked(data.marked_cells)
              setPlayers(data.players)
            }
            return
          }
        }

        if (!cancelled) setFoundLobby(lobby)
      } catch {
        // Ignore initial network errors
      }
    }

    restoreOrLookup()
    return () => {
      cancelled = true
    }
  }, [initialJoinCode])

  useEffect(() => {
    if (!activeLobby || !myPlayer) return

    let disposed = false
    let reconnectTimer: number | undefined

    const connect = () => {
      if (disposed) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const wsUrl = `${protocol}//${window.location.host}/api/lobbies/${encodeURIComponent(
        activeLobby.code,
      )}/ws`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        if (!disposed) setWsConnected(true)
      }

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null
        if (!disposed) {
          setWsConnected(false)
          reconnectTimer = window.setTimeout(connect, 2000)
        }
      }

      ws.onerror = () => {
        if (!disposed) setWsConnected(false)
      }

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data)
          if (msg.type === 'players_update' && Array.isArray(msg.players)) {
            setPlayers(msg.players as PlayerPublic[])
          } else if (
            msg.type === 'my_card_sync' &&
            Array.isArray(msg.marked_cells)
          ) {
            setMarked(msg.marked_cells as boolean[])
          } else if (msg.type === 'bingo_achieved') {
            setBingoAlert({
              playerId: String(msg.player_id ?? ''),
              nickname: String(msg.nickname ?? 'Player'),
              isFullCard: Boolean(msg.is_full_card),
            })
          } else if (msg.type === 'lobby_event') {
            const who = String(msg.nickname ?? 'Player')
            setActivityNotice(
              msg.action === 'left'
                ? tRef.current('lobby.playerLeft', { name: who })
                : tRef.current('lobby.playerJoined', { name: who }),
            )
          } else if (msg.type === 'lobby_closed') {
            disposed = true
            const reason = String(
              msg.reason ?? tRef.current('lobby.lobbyClosedDefault'),
            )
            ws.close()
            setActiveLobby(null)
            setMyPlayer(null)
            setGridItems(null)
            setMarked([])
            setPlayers([])
            setBingoAlert(null)
            setActivityNotice(null)
            setFoundLobby(null)
            setJoinError(reason)
          }
        } catch {
          // Ignore malformed messages
        }
      }
    }

    connect()

    return () => {
      disposed = true
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
      wsRef.current?.close()
      wsRef.current = null
      setWsConnected(false)
    }
  }, [activeLobby?.code, myPlayer?.id])

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedFeedback(t('lobby.copied', { label }))
      setTimeout(() => setCopiedFeedback(null), 2000)
    } catch {
      setCopiedFeedback(t('lobby.copyUnsupported'))
    }
  }

  const handleNativeShare = async (lobby: LobbyInfo) => {
    if (!navigator.share) return
    try {
      await navigator.share({
        title: `Bingo Lobby: ${lobby.title}`,
        text: `${lobby.code}`,
        url: `${window.location.origin}/?lobby=${encodeURIComponent(lobby.code)}`,
      })
    } catch {
      // User cancelled
    }
  }

  const handleCreateLobby = async () => {
    if (!canCreate) return
    setCreating(true)
    setCreateError(null)
    try {
      const res = await fetch('/api/lobbies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          title: lobbyTitle.trim() || 'Bingo',
          shared_items: itemsForLobby,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || t('lobby.createError'))
      }
      const lobby = data as LobbyInfo
      setCreatedLobby(lobby)
      setFoundLobby(lobby)
      setJoinCode(lobby.code)
      void loadActiveLobbies()
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : t('cards.networkError'),
      )
    } finally {
      setCreating(false)
    }
  }

  const handleLookupLobby = async (e: React.FormEvent) => {
    e.preventDefault()
    const code = joinCode.trim().toUpperCase()
    if (!code) return

    setSearching(true)
    setJoinError(null)
    setFoundLobby(null)
    try {
      const res = await fetch(`/api/lobbies/${encodeURIComponent(code)}`, {
        credentials: 'include',
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || t('lobby.notFoundError'))
      }
      const lobby = data as LobbyInfo

      if (lobby.is_joined) {
        const meRes = await fetch(`/api/lobbies/${encodeURIComponent(code)}/me`, {
          credentials: 'include',
        })
        if (meRes.ok) {
          const sessionData = (await meRes.json()) as LobbyJoinResponse
          setActiveLobby(sessionData.lobby)
          setMyPlayer(sessionData.player)
          setGridItems(sessionData.grid_items)
          setMarked(sessionData.marked_cells)
          setPlayers(sessionData.players)
          return
        }
      }

      setFoundLobby(lobby)
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : t('cards.networkError'),
      )
    } finally {
      setSearching(false)
    }
  }

  const handleJoinLobby = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!foundLobby || !canJoin) return

    setJoining(true)
    setJoinError(null)
    try {
      const res = await fetch(
        `/api/lobbies/${encodeURIComponent(foundLobby.code)}/join`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            nickname: nickname.trim(),
            use_shared_items: useSharedItems,
            custom_items: useSharedItems ? null : personalItems,
          }),
        },
      )
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || t('lobby.joinError'))
      }
      const joined = data as LobbyJoinResponse
      setActiveLobby(joined.lobby)
      setMyPlayer(joined.player)
      setGridItems(joined.grid_items)
      setMarked(joined.marked_cells)
      setPlayers(joined.players)
      setBingoAlert(null)
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : t('cards.networkError'),
      )
    } finally {
      setJoining(false)
    }
  }

  const handleToggleCell = (index: number) => {
    setMarked((prev) => {
      const next = [...prev]
      next[index] = !next[index]
      return next
    })
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'toggle_cell', index }))
    } else if (activeLobby) {
      void fetch(
        `/api/lobbies/${encodeURIComponent(activeLobby.code)}/toggle`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ index }),
        },
      )
    }
  }

  const handleResetMarks = () => {
    setMarked(Array.from({ length: BINGO_CELL_COUNT }, () => false))
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reset_marks' }))
    } else if (activeLobby) {
      void fetch(
        `/api/lobbies/${encodeURIComponent(activeLobby.code)}/reset`,
        {
          method: 'POST',
          credentials: 'include',
        },
      )
    }
  }

  const handleOpenActiveLobby = async (lobby: LobbyInfo) => {
    setJoinError(null)
    if (lobby.is_joined) {
      try {
        const meRes = await fetch(
          `/api/lobbies/${encodeURIComponent(lobby.code)}/me`,
          { credentials: 'include' },
        )
        if (meRes.ok) {
          const sessionData = (await meRes.json()) as LobbyJoinResponse
          setActiveLobby(sessionData.lobby)
          setMyPlayer(sessionData.player)
          setGridItems(sessionData.grid_items)
          setMarked(sessionData.marked_cells)
          setPlayers(sessionData.players)
          return
        }
      } catch {
        // Fallback to join form
      }
    }
    setJoinCode(lobby.code)
    setFoundLobby(lobby)
    window.setTimeout(() => {
      joinFormRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }, 50)
  }

  const handleDeleteLobby = async (code: string) => {
    try {
      const res = await fetch(`/api/lobbies/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (res.ok) {
        setActiveLobbies((prev) => prev.filter((l) => l.code !== code))
        if (foundLobby?.code === code) setFoundLobby(null)
        if (createdLobby?.code === code) setCreatedLobby(null)
        if (activeLobby?.code === code) {
          wsRef.current?.close()
          setActiveLobby(null)
          setMyPlayer(null)
          setGridItems(null)
          setMarked([])
          setPlayers([])
        }
      }
    } catch {
      // Ignore network errors
    }
  }

  const handleLeaveLobby = async () => {
    const code = activeLobby?.code
    wsRef.current?.close()
    setActiveLobby(null)
    setMyPlayer(null)
    setGridItems(null)
    setMarked([])
    setPlayers([])
    setBingoAlert(null)
    setActivityNotice(null)
    setFoundLobby(null)

    if (code) {
      try {
        await fetch(`/api/lobbies/${encodeURIComponent(code)}/leave`, {
          method: 'POST',
          credentials: 'include',
        })
      } catch {
        // Ignore network errors
      }
    }
  }

  if (activeLobby && myPlayer && gridItems) {
    return (
      <div className="flex flex-col gap-4">
        {bingoAlert && (
          <div
            role="alert"
            className="no-print flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-xs"
          >
            <p className="text-sm font-bold">
              {bingoAlert.isFullCard
                ? t('lobby.bingoFullAlert', { name: bingoAlert.nickname })
                : t('lobby.bingoLineAlert', { name: bingoAlert.nickname })}
            </p>
            <button
              type="button"
              onClick={() => setBingoAlert(null)}
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              {t('lobby.close')}
            </button>
          </div>
        )}

        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                wsConnected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
              title={
                wsConnected
                  ? t('lobby.connectedTitle')
                  : t('lobby.connectingTitle')
              }
            />
            <span className="text-xs font-semibold text-slate-700">
              {t('lobby.roomLabel')}{' '}
              <span className="font-mono">{activeLobby.code}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy(shareUrl, t('lobby.linkLabel'))}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              {t('lobby.copyLink')}
            </button>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <button
                type="button"
                onClick={() => handleNativeShare(activeLobby)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                {t('lobby.invite')}
              </button>
            )}
            {activeLobby.is_host && (
              <button
                type="button"
                onClick={() => void handleDeleteLobby(activeLobby.code)}
                className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                {t('lobby.closeForAllBtn')}
              </button>
            )}
          </div>
        </div>

        {copiedFeedback && (
          <p className="no-print text-center text-xs font-medium text-emerald-700">
            {copiedFeedback}
          </p>
        )}

        {activityNotice && (
          <div className="no-print flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
            <span>{activityNotice}</span>
            <button
              type="button"
              onClick={() => setActivityNotice(null)}
              className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400"
            >
              OK
            </button>
          </div>
        )}

        <div className="no-print rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t('lobby.playersTitle', { count: players.length })}
          </p>
          <div className="flex flex-wrap gap-2">
            {players.map((p) => (
              <div
                key={p.id}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                  p.has_bingo
                    ? 'border-amber-300 bg-amber-50 font-semibold text-amber-900'
                    : p.id === myPlayer.id
                      ? 'border-indigo-200 bg-indigo-50 font-medium text-indigo-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700'
                }`}
              >
                <span>{p.nickname}</span>
                <span className="text-[11px] opacity-70">
                  {p.marked_count}/25
                </span>
                {p.has_bingo && (
                  <span className="rounded-full bg-amber-400/30 px-1.5 py-0.5 text-[10px] font-bold">
                    BINGO
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <BingoBoard
          title={activeLobby.title}
          themeId={themeId}
          gridItems={gridItems}
          marked={marked}
          onToggleCell={handleToggleCell}
          onResetMarks={handleResetMarks}
          onGoToCreate={handleLeaveLobby}
          exitLabel={t('board.leaveLobby')}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Sessioni di gioco attive (create da me o in cui sono dentro) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t('lobby.activeSessionsTitle', { count: activeLobbies.length })}
          </h2>
          <button
            type="button"
            onClick={() => void loadActiveLobbies()}
            disabled={loadingActive}
            className="text-xs font-medium text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-400"
          >
            {t('cards.refresh')}
          </button>
        </div>

        {activeLobbies.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
            {t('lobby.activeSessionsEmpty')}
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {activeLobbies.map((lobby) => (
              <div
                key={lobby.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-700 dark:bg-slate-800/50"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {lobby.title}
                    </span>
                    <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                      {lobby.code}
                    </span>
                    {lobby.is_host && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300">
                        {t('lobby.hostBadge')}
                      </span>
                    )}
                    {lobby.is_joined && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {t('lobby.joinedBadge')}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {t('lobby.playersCount', { count: lobby.player_count })} ·{' '}
                    {lobby.status}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(
                        `${window.location.origin}/?lobby=${encodeURIComponent(lobby.code)}`,
                        t('lobby.linkLabel'),
                      )
                    }
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {t('lobby.copyLink')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleOpenActiveLobby(lobby)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    {lobby.is_joined
                      ? t('lobby.rejoinBtn')
                      : t('lobby.enterBtn')}
                  </button>
                  {lobby.is_host && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteLobby(lobby.code)}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      {t('lobby.deleteSessionBtn')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {t('lobby.createTitle')}
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          {t('lobby.createDesc')}
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <div>
            <label
              htmlFor="lobby-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t('lobby.partyName')}
            </label>
            <input
              id="lobby-title"
              type="text"
              value={lobbyTitle}
              onChange={(e) => setLobbyTitle(e.target.value)}
              placeholder={t('lobby.partyPlaceholder')}
              maxLength={80}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-col gap-2">
            {savedCards.length > 0 && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <input
                  type="radio"
                  name="create-lobby-source"
                  checked={createSource === 'saved'}
                  onChange={() => setCreateSource('saved')}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span>{t('lobby.useSavedCard')}</span>
              </label>
            )}

            {createSource === 'saved' && savedCards.length > 0 && (
              <select
                value={selectedSavedCardId}
                onChange={(e) => {
                  const id = e.target.value
                  setSelectedSavedCardId(id)
                  const picked = savedCards.find((c) => c.id === id)
                  if (picked) {
                    setLobbyTitle(picked.title)
                  }
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">{t('lobby.selectSavedCardPlaceholder')}</option>
                {savedCards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                    {!c.is_owner ? ` (${c.owner_name})` : ''}
                  </option>
                ))}
              </select>
            )}

            {hasCurrentCard && (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <input
                  type="radio"
                  name="create-lobby-source"
                  checked={createSource === 'active'}
                  onChange={() => setCreateSource('active')}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  {t('lobby.useActiveCard', {
                    count: BINGO_CELL_COUNT,
                    total: BINGO_CELL_COUNT,
                  })}
                </span>
              </label>
            )}

            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <input
                type="radio"
                name="create-lobby-source"
                checked={createSource === 'manual'}
                onChange={() => setCreateSource('manual')}
                className="text-indigo-600 focus:ring-indigo-500"
              />
              <span>{t('lobby.useManualList')}</span>
            </label>
          </div>

          {createSource === 'manual' && (
            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="lobby-items"
                  className="font-medium text-slate-700 dark:text-slate-300"
                >
                  {t('lobby.sharedItemsLabel')}
                </label>
                <span
                  className={`font-semibold ${
                    itemsForLobby.length === BINGO_CELL_COUNT
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {itemsForLobby.length} / {BINGO_CELL_COUNT}
                </span>
              </div>
              <textarea
                id="lobby-items"
                rows={5}
                value={customText}
                onChange={(e) => setCustomText(e.target.value)}
                placeholder={t('creator.bulkPlaceholder')}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {createError && (
            <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {createError}
            </p>
          )}

          <button
            type="button"
            disabled={!canCreate}
            onClick={handleCreateLobby}
            className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
          >
            {creating ? t('lobby.creating') : t('lobby.createBtn')}
          </button>
        </div>

        {createdLobby && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                {t('lobby.lobbyReady')}
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-800">
                {createdLobby.code}
              </span>
            </div>

            <p className="mt-1 text-sm font-semibold text-slate-900">
              {createdLobby.title}
            </p>
            <p className="mt-1 break-all rounded-lg bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-600">
              {shareUrl}
            </p>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  handleCopy(createdLobby.code, t('lobby.codeLabel'))
                }
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('lobby.copyCode')}
              </button>
              <button
                type="button"
                onClick={() => handleCopy(shareUrl, t('lobby.linkLabel'))}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {t('lobby.copyLink')}
              </button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button
                  type="button"
                  onClick={() => handleNativeShare(createdLobby)}
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  {t('lobby.shareBtn')}
                </button>
              )}
            </div>

            {copiedFeedback && (
              <p className="mt-2 text-center text-xs font-medium text-emerald-700">
                {copiedFeedback}
              </p>
            )}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {t('lobby.joinTitle')}
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          {t('lobby.joinDesc')}
        </p>

        <form onSubmit={handleLookupLobby} className="mt-3 flex gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder={t('lobby.codePlaceholder')}
            maxLength={16}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!joinCode.trim() || searching}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:bg-indigo-600 dark:hover:bg-indigo-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
          >
            {searching ? '...' : t('lobby.searchBtn')}
          </button>
        </form>

        {joinError && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {joinError}
          </p>
        )}

        {foundLobby && (
          <form
            ref={joinFormRef}
            onSubmit={handleJoinLobby}
            className="mt-4 flex flex-col gap-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-900">
                {foundLobby.title}
              </span>
              <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-800">
                {foundLobby.code}
              </span>
            </div>

            <div>
              <label
                htmlFor="join-nickname"
                className="block text-xs font-medium text-slate-700"
              >
                {t('lobby.nicknameLabel')}
              </label>
              <input
                id="join-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder={t('lobby.nicknamePlaceholder')}
                maxLength={40}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-700">
                {t('lobby.itemsChoiceLabel')}
              </span>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800">
                <input
                  type="radio"
                  name="items-mode"
                  checked={useSharedItems}
                  onChange={() => setUseSharedItems(true)}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span>{t('lobby.useSharedChoice')}</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800">
                <input
                  type="radio"
                  name="items-mode"
                  checked={!useSharedItems}
                  onChange={() => setUseSharedItems(false)}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span>{t('lobby.useCustomChoice')}</span>
              </label>
            </div>

            {!useSharedItems && (
              <div className="flex flex-col gap-2">
                {savedCards.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const picked = savedCards.find(
                        (c) => c.id === e.target.value,
                      )
                      if (picked) {
                        setPersonalText(picked.grid_items.join('\n'))
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="">
                      {t('lobby.selectSavedCardPlaceholder')}
                    </option>
                    {savedCards.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                        {!c.is_owner ? ` (${c.owner_name})` : ''}
                      </option>
                    ))}
                  </select>
                )}
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="personal-items"
                    className="font-medium text-slate-700"
                  >
                    {t('lobby.personalItemsLabel')}
                  </label>
                  <span
                    className={`font-semibold ${
                      personalItems.length === BINGO_CELL_COUNT
                        ? 'text-emerald-700'
                        : 'text-slate-500'
                    }`}
                  >
                    {personalItems.length} / {BINGO_CELL_COUNT}
                  </span>
                </div>
                <textarea
                  id="personal-items"
                  rows={5}
                  value={personalText}
                  onChange={(e) => setPersonalText(e.target.value)}
                  placeholder={t('creator.bulkPlaceholder')}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={!canJoin}
              className="mt-1 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              {joining ? t('lobby.joining') : t('lobby.joinBtn')}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
