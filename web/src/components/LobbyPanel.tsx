import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BINGO_CELL_COUNT,
  parseBulkItems,
  type CardThemeId,
} from '../utils/bingo'
import { BingoBoard } from './BingoBoard'

export interface LobbyInfo {
  id: string
  code: string
  title: string
  status: string
  shared_items_count: number
  player_count: number
  is_host: boolean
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
  themeId: CardThemeId
  currentGridItems: string[] | null
  initialJoinCode: string
}

export function LobbyPanel({
  defaultTitle,
  themeId,
  currentGridItems,
  initialJoinCode,
}: LobbyPanelProps) {
  const hasCurrentCard =
    Array.isArray(currentGridItems) &&
    currentGridItems.length === BINGO_CELL_COUNT

  const [lobbyTitle, setLobbyTitle] = useState(defaultTitle || 'Bingo')
  const [useCurrentCard, setUseCurrentCard] = useState(hasCurrentCard)
  const [customText, setCustomText] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [createdLobby, setCreatedLobby] = useState<LobbyInfo | null>(null)
  const [copiedFeedback, setCopiedFeedback] = useState<string | null>(null)

  const [joinCode, setJoinCode] = useState(initialJoinCode)
  const [searching, setSearching] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const [foundLobby, setFoundLobby] = useState<LobbyInfo | null>(null)

  // Stato form ingresso (voci condivise vs set personalizzato)
  const [nickname, setNickname] = useState('')
  const [useSharedItems, setUseSharedItems] = useState(true)
  const [personalText, setPersonalText] = useState(() =>
    hasCurrentCard && currentGridItems ? currentGridItems.join('\n') : '',
  )
  const [joining, setJoining] = useState(false)

  // Stato partita multiplayer attiva
  const [activeLobby, setActiveLobby] = useState<LobbyInfo | null>(null)
  const [myPlayer, setMyPlayer] = useState<PlayerPublic | null>(null)
  const [gridItems, setGridItems] = useState<string[] | null>(null)
  const [marked, setMarked] = useState<boolean[]>([])
  const [players, setPlayers] = useState<PlayerPublic[]>([])
  const [wsConnected, setWsConnected] = useState(false)
  const [bingoAlert, setBingoAlert] = useState<BingoNotification | null>(null)
  const [activityNotice, setActivityNotice] = useState<string | null>(null)

  const wsRef = useRef<WebSocket | null>(null)

  const itemsForLobby = useMemo(() => {
    if (useCurrentCard && hasCurrentCard && currentGridItems) {
      return currentGridItems
    }
    return parseBulkItems(customText)
  }, [useCurrentCard, hasCurrentCard, currentGridItems, customText])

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

  // Ripristino automatico se si apre da link ?lobby=CODE
  useEffect(() => {
    if (!initialJoinCode) return
    let cancelled = false

    async function restoreOrLookup() {
      try {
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

        const res = await fetch(
          `/api/lobbies/${encodeURIComponent(initialJoinCode)}`,
          { credentials: 'include' },
        )
        if (res.ok) {
          const lobby = (await res.json()) as LobbyInfo
          if (!cancelled) setFoundLobby(lobby)
        }
      } catch {
        // Ignora errori di rete iniziali
      }
    }

    restoreOrLookup()
    return () => {
      cancelled = true
    }
  }, [initialJoinCode])

  // Connessione WebSocket quando si è dentro una lobby
  useEffect(() => {
    if (!activeLobby || !myPlayer) return

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${protocol}//${window.location.host}/api/lobbies/${encodeURIComponent(
      activeLobby.code,
    )}/ws`
    const ws = new WebSocket(wsUrl)
    wsRef.current = ws

    ws.onopen = () => setWsConnected(true)
    ws.onclose = () => setWsConnected(false)
    ws.onerror = () => setWsConnected(false)

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)
        if (msg.type === 'players_update' && Array.isArray(msg.players)) {
          setPlayers(msg.players as PlayerPublic[])
        } else if (msg.type === 'bingo_achieved') {
          setBingoAlert({
            playerId: String(msg.player_id ?? ''),
            nickname: String(msg.nickname ?? 'Un giocatore'),
            isFullCard: Boolean(msg.is_full_card),
          })
        } else if (msg.type === 'lobby_event') {
          const who = String(msg.nickname ?? 'Un giocatore')
          const text =
            msg.action === 'left'
              ? `${who} ha lasciato la lobby.`
              : `${who} è entrato nella lobby.`
          setActivityNotice(text)
        } else if (msg.type === 'lobby_closed') {
          const reason = String(
            msg.reason ?? 'La lobby è stata chiusa.',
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
        // Ignora messaggi malformati
      }
    }

    return () => {
      ws.close()
      wsRef.current = null
      setWsConnected(false)
    }
  }, [activeLobby, myPlayer])

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedFeedback(`${label} copiato!`)
      setTimeout(() => setCopiedFeedback(null), 2000)
    } catch {
      setCopiedFeedback('Copia non supportata dal browser')
    }
  }

  const handleNativeShare = async (lobby: LobbyInfo) => {
    if (!navigator.share) return
    try {
      await navigator.share({
        title: `Lobby Bingo: ${lobby.title}`,
        text: `Entra nella mia lobby Bingo! Codice: ${lobby.code}`,
        url: `${window.location.origin}/?lobby=${encodeURIComponent(lobby.code)}`,
      })
    } catch {
      // Utente ha annullato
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
        throw new Error(data.detail || 'Errore nella creazione della lobby.')
      }
      const lobby = data as LobbyInfo
      setCreatedLobby(lobby)
      setFoundLobby(lobby)
      setJoinCode(lobby.code)
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Errore di connessione al server.',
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

      const res = await fetch(`/api/lobbies/${encodeURIComponent(code)}`, {
        credentials: 'include',
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.detail || 'Lobby non trovata.')
      }
      setFoundLobby(data as LobbyInfo)
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : 'Errore di connessione al server.',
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
        throw new Error(data.detail || 'Impossibile entrare nella lobby.')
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
        err instanceof Error ? err.message : 'Errore di connessione al server.',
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
    }
  }

  const handleResetMarks = () => {
    setMarked(Array.from({ length: BINGO_CELL_COUNT }, () => false))
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reset_marks' }))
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
        // Ignora errori di rete in uscita
      }
    }
  }

  // Vista partita attiva in Lobby
  if (activeLobby && myPlayer && gridItems) {
    return (
      <div className="flex flex-col gap-4">
        {/* Notifica realtime Bingo */}
        {bingoAlert && (
          <div
            role="alert"
            className="no-print flex items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-xs"
          >
            <p className="text-sm font-bold">
              {bingoAlert.isFullCard
                ? `BINGO TOTALE! ${bingoAlert.nickname} ha completato tutta la scheda!`
                : `BINGO! ${bingoAlert.nickname} ha completato una linea!`}
            </p>
            <button
              type="button"
              onClick={() => setBingoAlert(null)}
              className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              Chiudi
            </button>
          </div>
        )}

        {/* Info stanza + link rapido */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                wsConnected ? 'bg-emerald-500' : 'bg-amber-400'
              }`}
              title={wsConnected ? 'Connesso in tempo reale' : 'Connessione...'}
            />
            <span className="text-xs font-semibold text-slate-700">
              Stanza: <span className="font-mono">{activeLobby.code}</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleCopy(shareUrl, 'Link')}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Copia link
            </button>
            {typeof navigator !== 'undefined' && 'share' in navigator && (
              <button
                type="button"
                onClick={() => handleNativeShare(activeLobby)}
                className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                Invita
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

        {/* Lista giocatori in tempo reale */}
        <div className="no-print rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Giocatori ({players.length})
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

        {/* Scheda interattiva */}
        <BingoBoard
          title={activeLobby.title}
          themeId={themeId}
          gridItems={gridItems}
          marked={marked}
          onToggleCell={handleToggleCell}
          onResetMarks={handleResetMarks}
          onGoToCreate={handleLeaveLobby}
          exitLabel="Esci dalla lobby"
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Sezione Crea Lobby */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Crea una nuova Lobby
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Genera un codice stanza e un link da condividere con gli amici.
        </p>

        <div className="mt-4 flex flex-col gap-3">
          <div>
            <label
              htmlFor="lobby-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Nome della partita
            </label>
            <input
              id="lobby-title"
              type="text"
              value={lobbyTitle}
              onChange={(e) => setLobbyTitle(e.target.value)}
              placeholder="Es. Tombola di Natale"
              maxLength={80}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {hasCurrentCard && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={useCurrentCard}
                onChange={(e) => setUseCurrentCard(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>
                Usa le 25 caselle della scheda attiva ({itemsForLobby.length}/
                {BINGO_CELL_COUNT})
              </span>
            </label>
          )}

          {(!hasCurrentCard || !useCurrentCard) && (
            <div>
              <div className="flex items-center justify-between text-xs">
                <label
                  htmlFor="lobby-items"
                  className="font-medium text-slate-700 dark:text-slate-300"
                >
                  25 caselle condivise (una per riga)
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
                placeholder={'Voce 1\nVoce 2\n...'}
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
            {creating ? 'Creazione in corso...' : 'Crea Lobby e genera link'}
          </button>
        </div>

        {createdLobby && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-white p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                Lobby pronta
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
                onClick={() => handleCopy(createdLobby.code, 'Codice')}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Copia codice
              </button>
              <button
                type="button"
                onClick={() => handleCopy(shareUrl, 'Link')}
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Copia link
              </button>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <button
                  type="button"
                  onClick={() => handleNativeShare(createdLobby)}
                  className="flex-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Condividi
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

      {/* Sezione Entra in una Lobby */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:p-5">
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Entra in una Lobby
        </h2>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
          Inserisci il codice stanza ricevuto da un amico.
        </p>

        <form onSubmit={handleLookupLobby} className="mt-3 flex gap-2">
          <input
            type="text"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="Es. BNG-7K2M"
            maxLength={16}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono uppercase text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={!joinCode.trim() || searching}
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400 dark:bg-indigo-600 dark:hover:bg-indigo-700 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
          >
            {searching ? '...' : 'Cerca'}
          </button>
        </form>

        {joinError && (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
            {joinError}
          </p>
        )}

        {foundLobby && (
          <form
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
                Il tuo nickname
              </label>
              <input
                id="join-nickname"
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Es. Marco"
                maxLength={40}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {/* Scelta voci condivise vs set personalizzato */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-slate-700">
                Quali caselle vuoi usare?
              </span>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800">
                <input
                  type="radio"
                  name="items-mode"
                  checked={useSharedItems}
                  onChange={() => setUseSharedItems(true)}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span>
                  Usa le stesse voci della lobby (mescolate per te)
                </span>
              </label>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-800">
                <input
                  type="radio"
                  name="items-mode"
                  checked={!useSharedItems}
                  onChange={() => setUseSharedItems(false)}
                  className="text-indigo-600 focus:ring-indigo-500"
                />
                <span>Inserisci un tuo set personalizzato (25 voci)</span>
              </label>
            </div>

            {!useSharedItems && (
              <div>
                <div className="flex items-center justify-between text-xs">
                  <label
                    htmlFor="personal-items"
                    className="font-medium text-slate-700"
                  >
                    Le tue 25 caselle (una per riga)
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
                  placeholder={'Voce 1\nVoce 2\n...'}
                  className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={!canJoin}
              className="mt-1 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
            >
              {joining ? 'Accesso...' : 'Entra nella partita'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
