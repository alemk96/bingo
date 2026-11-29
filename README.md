# Bingo Card Generator — Piano di Ristrutturazione Web

> **Stato del progetto:** Pianificazione e analisi architetturale per la migrazione da script Python CLI a Web Application (Mobile-First + Multiplayer).

---

## 1. Obiettivo della Ristrutturazione

Trasformare l'attuale generatore CLI in Python (`main.py` + `Pillow`) in un'**applicazione web interattiva, mobile-first e multiplayer**, che permetta agli utenti di:

1. **Creare schede Bingo personalizzate** inserendo **25 caselle**, distribuite casualmente nella griglia 5×5.
2. **Scaricare la scheda** generata (PNG o PDF/stampa).
3. **Giocare online** (in solitaria o in **multiplayer tramite Lobby**), segnando con una **`X`** le caselle che escono.
4. **Usare l'app comodamente da smartphone** (layout responsive, tap facile sulle caselle, condivisione rapida).

---

## 2. Analisi dei Requisiti Funzionali

### 2.1 Mobile-First & Usabilità
- **Griglia 5×5 adattiva:** su smartphone le 25 caselle devono restare leggibili e facili da toccare (testo auto-adattato o troncato con espansione al tap lungo, nessun scroll orizzontale).
- **Input comodo da mobile:** oltre ai 25 campi singoli, prevedere un'area di testo unica (incolla lista da WhatsApp/Note) per evitare di dover toccare 25 input diversi su schermo piccolo.
- **Condivisione rapida:** pulsante per copiare il link della lobby o il codice stanza con un tap (Web Share API su mobile).

### 2.2 Inserimento delle 25 Caselle e Randomizzazione
- **Input flessibile:** 25 campi dedicati oppure textarea (una voce per riga) con contatore `0 / 25`.
- **Validazione:** esattamente 25 voci non vuote; avviso in caso di duplicati.
- **Distribuzione randomica:** shuffle (Fisher-Yates) nella griglia 5×5 con pulsante **"Mescola / Rigenera"** prima dell'inizio partita.

### 2.3 Download della Scheda
- **Immagine (PNG):** generazione lato client ad alta risoluzione (HTML5 Canvas / `html-to-image`).
- **Stampa / PDF:** layout `@media print` ottimizzato.
- **Personalizzazione:** titolo della scheda e tema colore.

### 2.4 Gioco Online & Multiplayer (Lobby)
- **Modalità Singolo:** gioco locale con salvataggio in `localStorage`.
- **Modalità Lobby Multiplayer:**
  - **Creazione e Accesso:** l'host crea una stanza e ottiene un **link diretto** e un **codice stanza** (es. `XMAS-42`).
  - **Scelta delle voci per ogni giocatore:** chi entra nella lobby può scegliere se:
    1. **Usare le stesse voci della lobby** (il set da 25 dell'host, mescolato in ordine casuale diverso per ciascun giocatore);
    2. **Inserire un proprio set di 25 voci** personalizzate, pur giocando nella stessa stanza.
  - **Marcatura con `X`:** click/tap per segnare o togliere la `X` sulle caselle.
  - **Notifiche in tempo reale:** quando un giocatore completa una riga/colonna/diagonale (o fa **Bingo**), tutti i partecipanti nella lobby ricevono una **notifica in tempo reale** (banner/toast + eventuale suono).

---

## 3. Architettura Scelta (Confermata)

- **Frontend:** React + Vite + Tailwind CSS (mobile-first), deployabile come sito statico (es. Cloudflare Pages).
- **Backend & Realtime:** **FastAPI + WebSocket** (Python), per gestire la creazione delle lobby, la sincronizzazione dei giocatori e le notifiche in tempo reale quando qualcuno fa Bingo.
- **Database:** **SQLite** in sviluppo/debug locale, **PostgreSQL** in produzione (astratti tramite ORM/SQLAlchemy o SQLModel per rendere il cambio trasparente).
- **Deploy / Infrastruttura (opzioni in valutazione):**
  - **Self-hosted in Docker (`docker-compose`):** container FastAPI + container PostgreSQL su server personale, esponibile in sicurezza tramite **Cloudflare Tunnel**.
  - **Cloudflare Workers & DB Edge (alternativa serverless):**
    - **Cloudflare D1** (SQLite serverless distribuita, ottima coerenza con lo sviluppo locale SQLite) oppure **Cloudflare Hyperdrive** per accelerare le connessioni verso un PostgreSQL esterno/Docker.
    - **Durable Objects** per gestire lo stato WebSocket delle singole lobby a bassa latenza.
    - *Nota:* questa strada sfrutta al massimo l'ecosistema Cloudflare senza gestire server, ma sposta il backend su Workers (TypeScript/JS oppure Python Workers ancora limitati rispetto a FastAPI standard).

### 3.1 Strategia Backend: Middleware-First
Per mantenere gli endpoint puliti e centralizzare sicurezza, sessioni e controlli trasversali, il backend FastAPI adotterà un'architettura basata su **Middleware** (affiancati da dependency injection solo dove serve il contesto specifico della singola rotta):

1. **Session & Auth Middleware:**
   - Verifica automatica della sessione del giocatore su ogni richiesta HTTP (tramite **cookie `HttpOnly` firmato** o header/token **JWT** di sessione anonima/nickname).
   - Se l'utente entra per la prima volta, può essere inizializzata una sessione leggera senza registrazione obbligatoria, associata all'ID giocatore salvato a DB.
   - Validazione del token anche durante l'**handshake WebSocket** prima di accettare la connessione nella stanza.
2. **CORS & Security Headers Middleware:**
   - Configurazione centralizzata delle origini consentite (es. dominio Cloudflare Pages in produzione, `localhost` in debug) e header di sicurezza base.
3. **Logging & Error Handling Middleware:**
   - Tracciamento uniforme di latenza, codici stato ed eccezioni non gestite, senza duplicare `try/except` nei singoli controller.
4. **Rate Limiting Middleware (anti-abuso):**
   - Protezione su creazione lobby, join e invio eventi per evitare spam su DB e WebSocket.

### 3.2 Modello Dati & Eventi WebSocket (Bozza)
- **Tabelle principali:**
  - `lobbies`: `id`, `code` (univoco, es. `XMAS-42`), `title`, `shared_items` (JSON/array 25 voci), `status` (`waiting` | `playing` | `finished`), `created_at`, `expires_at`.
  - `players`: `id`, `lobby_id` (FK), `session_token_hash`, `nickname`, `use_shared_items` (bool), `grid_items` (JSON 25 voci), `marked_cells` (JSON/bitmask 25 bool), `has_bingo` (bool), `joined_at`.
- **Eventi WebSocket principali:**
  - `player_joined` / `player_left`: aggiornamento lista partecipanti in lobby.
  - `cell_toggled`: aggiornamento stato locale/progressi del giocatore.
  - `bingo_achieved`: notifica broadcast a tutta la lobby quando un giocatore completa il Bingo (con nome giocatore e timestamp).

---

## 4. Valutazione Database: Debug (Locale) vs Produzione

I dati da salvare sono leggeri e temporanei/semi-persistenti:
- **Lobby:** `id`, `codice_stanza`, `stato` (in attesa / in corso / finita), `voci_condivise[25]`, `created_at`.
- **Giocatori nella Lobby:** `id`, `lobby_id`, `nickname`, `usa_voci_condivise` (bool), `griglia[25]`, `celle_segnate[25]`, `ha_fatto_bingo` (bool).

### Ambiente di Debug / Sviluppo Locale
| Scelta | Pro | Contro | Quando usarla |
| :--- | :--- | :--- | :--- |
| **SQLite** (file locale) | Zero configurazione, già incluso in Python, veloce per testare query e modelli | Non adatto a più istanze simultanee in produzione | **Consigliato** se si usa backend FastAPI |
| **In-Memory** (dict Python / Redis locale) | Velocissimo per testare WebSocket e logiche di stanza | I dati spariscono al riavvio del server | Utile per prototipazione rapida |
| **Supabase CLI / Emulator** | Replica esatta dell'ambiente cloud | Richiede Docker in locale | Se si sceglie Supabase in produzione |

### Ambiente di Produzione
| Scelta | Pro | Contro | Quando usarla |
| :--- | :--- | :--- | :--- |
| **PostgreSQL** (es. Supabase, Neon, Railway) | Affidabile, gratuito nei tier iniziali, perfetto per relazioni Lobby ↔ Giocatori | Richiede migrazioni schema | **Consigliato** per produzione stabile |
| **Supabase (Postgres + Realtime)** | DB + WebSocket/Realtime già pronti out-of-the-box, niente server da gestire | Legato all'ecosistema Supabase | **Miglior compromesso** per velocità di sviluppo |
| **Redis** (es. Upstash) | Latenza bassissima, TTL automatico per far scadere le lobby vecchie | Meno comodo per query complesse | Ottimo come cache o per stanze effimere |

> **Raccomandazione pratica:**
> - **Sviluppo / Debug:** **SQLite** in locale (con SQLAlchemy/SQLModel) se sviluppiamo un backend FastAPI, oppure **Supabase locale/free tier**.
> - **Produzione:** **PostgreSQL** (su Supabase o Neon), aggiungendo eventualmente una scadenza (TTL/cleanup) per eliminare le lobby inattive dopo 24-48 ore.

---

## 5. Struttura Proposta del Repository

```text
bingo/
├── legacy/                  # Vecchio script Python CLI (main.py, questions.txt, ecc.)
├── backend/                 # API + WebSocket per Lobby e notifiche (es. FastAPI)
├── web/                     # Frontend Web Mobile-First (React + Vite + Tailwind)
└── README.md                # Documentazione e piano del progetto
```

---

## 6. Roadmap di Sviluppo (Fasi)

### Fase 1 — MVP Mobile-First (Modalità Singolo)
- [x] Setup frontend `web/` con layout mobile-first.
- [x] Inserimento 25 caselle (form + incolla lista) e griglia 5×5 randomica.
- [x] Gioco locale con marcatura `X` e salvataggio in `localStorage`.

### Fase 2 — Export & Rifinitura
- [x] Download scheda in **PNG** e stampa/**PDF**.
- [x] Temi colore e rilevamento automatico Cinquina/Bingo.

### Fase 3 — Multiplayer (Lobby & Notifiche)
- [x] Setup backend + DB (**SQLite** in debug, **PostgreSQL** in produzione).
- [x] Creazione lobby con link e codice stanza.
- [x] Scelta all'ingresso: **stesse voci della lobby** oppure **set personalizzato**.
- [x] Notifiche in tempo reale a tutti i partecipanti quando qualcuno fa Bingo.
