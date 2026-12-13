# Bingo Web — Full Documentation

A **mobile-first**, **real-time multiplayer** web application to create, save, share, and play custom 5×5 Bingo cards.

---

## 1. Key Features

- **Mandatory Authentication (Login & Registration):**
  - User registration with **first name**, **last name**, **email**, and **password** (Argon2 hashing via `pwdlib`).
  - The entire application (REST APIs and WebSockets) is protected by centralized middleware using signed `HttpOnly` cookies.
- **5×5 Card Creation:**
  - All cells start **empty** by default, with two input modes (**Paste list** or **25 fields**).
  - **Fill empty cells** button that populates only unfilled slots from a curated pool of **100 funny/cringe holiday phrases** (Christmas Eve, Christmas, family dinners) without duplicates.
  - Fisher-Yates random shuffling and **Shuffle order** button.
  - 4 card color themes (*Classic*, *Christmas*, *Emerald*, *Night*).
- **Interactive Play, Export & Mobile-First UI:**
  - Tap/click cells to toggle **`X`** marks, with automatic **Line (Cinquina)** and **Full Card (Bingo)** detection and winning cell highlights.
  - High-resolution **PNG** export (HTML5 Canvas) and **Print / PDF** layout (`@media print`).
  - UI theme switcher (**System / Light / Dark**) and **Language switcher (`IT` / `EN`)** in the header via `i18next`.
- **Database Persistence & Sharing:**
  - **My Cards** section with persistent database storage and automatic `X` mark syncing.
  - Share cards with one or more users via **user search autocomplete** (first name, last name, or email) and a **Shared with me** section (each recipient plays with independent `X` marks).
- **Real-Time Multiplayer (Lobbies & WebSockets):**
  - Create lobbies with a room code (`BNG-XXXX`) and direct shareable link (`/?lobby=CODE`).
  - When joining a lobby, each player chooses whether to use **the lobby's shared items** (shuffled) or a **custom set of 25 items**.
  - Real-time WebSocket updates for player joins/leaves, cell progress, and **Bingo** notifications.
  - Automatic lobby closure and deletion when the host leaves or when no players remain inside.

---

## 2. Repository Structure

```text
bingo/
├── .github/workflows/
│   └── docker-publish.yml   # CI/CD pipeline to build & push images to GHCR
├── .vscode/
│   └── tasks.json           # IDE tasks to launch the development environment
├── backend/
│   ├── app/
│   │   ├── routers/         # auth.py, cards.py, users.py, lobbies.py (REST + WS)
│   │   ├── config.py        # Environment / .env settings
│   │   ├── db.py            # SQLAlchemy engine (SQLite dev / PostgreSQL prod)
│   │   ├── main.py          # FastAPI app and middleware registration
│   │   ├── middleware.py    # SessionMiddleware (Auth), RateLimit, Security, Logging
│   │   ├── models.py        # User, SavedCard, CardShare, Lobby, Player
│   │   ├── schemas.py       # Pydantic validation schemas
│   │   └── ws.py            # WebSocket ConnectionManager & evaluate_bingo
│   ├── Dockerfile
│   └── pyproject.toml
├── web/
│   ├── public/favicon.svg   # Two-dice SVG favicon
│   ├── src/
│   │   ├── components/      # AuthView, CardCreator, BingoBoard, SavedCardsPanel, UserAutocomplete, LobbyPanel, ThemeToggle, LanguageToggle
│   │   ├── data/            # holidayPhrases.ts (100 IT + 100 EN holiday phrases)
│   │   ├── i18n/            # i18next configuration & IT/EN translation resources
│   │   ├── utils/           # bingo.ts, exportCard.ts
│   │   └── App.tsx
│   ├── Dockerfile
│   ├── nginx.conf           # Internal Nginx (SPA + /api/ and WebSocket proxy)
│   └── vite.config.ts
├── legacy/                  # Original Python CLI version (main.py, questions.txt)
├── docker-compose.dev.yml   # Redis + PostgreSQL for local development
└── docker-compose.yml       # Production stack with GHCR images behind Nginx + Cloudflare Tunnel
```

---

## 3. Backend Architecture & Database

### Middleware-First
The FastAPI backend centralizes cross-cutting concerns in `middleware.py`:
1. **`SessionMiddleware`:** reads/signs the `HttpOnly` cookie (`{ sid, uid }`) using `itsdangerous`, attaches `request.state.session_id` and `request.state.user_id`, and returns `401 Unauthorized` for all protected `/api/*` routes (excluding `/api/health` and `/api/auth/*`).
2. **`RateLimitMiddleware`:** in-memory sliding-window rate limiter per IP.
3. **`SecurityHeadersMiddleware` & `CORSMiddleware`:** standard security headers (`nosniff`, `DENY`, `Referrer-Policy`) and configurable CORS.
4. **`LoggingAndErrorMiddleware`:** uniform request logging and centralized `500` error handling.

### Data Model
- `users`: `id`, `first_name`, `last_name`, `email`, `password_hash`, `created_at`
- `saved_cards`: `id`, `owner_id`, `title`, `theme_id`, `grid_items`, `marked_cells`, `created_at`, `updated_at`
- `card_shares`: `id`, `card_id`, `shared_by_id`, `shared_with_id`, `marked_cells`, `created_at`
- `lobbies`: `id`, `code`, `title`, `shared_items`, `status`, `host_session_id`, `created_at`, `expires_at`
- `players`: `id`, `lobby_id`, `session_id`, `nickname`, `use_shared_items`, `grid_items`, `marked_cells`, `has_bingo`, `joined_at`

---

## 4. Local Development Setup

### Option 1 — IDE Task (Recommended)
Open the task runner (`Terminal -> Run Task...`) and run **`Dev: Avvia Ambiente Completo`**, which starts in order:
1. **Redis + PostgreSQL** Docker containers (`docker-compose.dev.yml`)
2. **FastAPI** backend (`http://0.0.0.0:8000`)
3. **Vite** frontend (`http://0.0.0.0:5173`)

### Option 2 — Manual Terminal Setup
1. *(Optional, to use Postgres + Redis instead of SQLite)*:
   ```bash
   docker compose -f docker-compose.dev.yml up -d --wait
   ```
   *(By default the backend uses SQLite `backend/bingo_dev.db`. To connect to dev Postgres, create `backend/.env` with `POSTGRES_HOST=localhost`, `POSTGRES_USER=bingo`, `POSTGRES_PASSWORD=bingo`, `POSTGRES_DB=bingo`.)*
2. **Backend:**
   ```bash
   cd backend
   uv run uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
   ```
3. **Frontend:**
   ```bash
   cd web
   npm run dev
   ```

### Testing on Mobile (LAN / Wi-Fi)
Vite is configured with `host: true` and proxies `/api` (HTTP + WebSocket) to the backend: with both PC and phone on the same Wi-Fi, open `http://<PC-LOCAL-IP>:5173` on your phone browser.

---

## 5. Production Deployment (Docker + GHCR + Nginx + Cloudflare Tunnel)

### CI/CD Pipeline
Every `push` to `main` triggers, building and pushing to GitHub Container Registry:
- `ghcr.io/alemk96/bingo-backend:latest`
- `ghcr.io/alemk96/bingo-web:latest`

### Environment Variables (`.env` next to `docker-compose.yml`)
```env
POSTGRES_USER=bingo
POSTGRES_PASSWORD=your_secure_password
POSTGRES_DB=bingo

SESSION_SECRET=long_random_secret_at_least_32_chars
CORS_ORIGINS=["https://bingo.yourdomain.com"]

APP_PORT=8080
RATE_LIMIT_PER_MINUTE=120
LOBBY_TTL_HOURS=48

GITHUB_REPOSITORY=alemk96/bingo
IMAGE_TAG=latest
```

### Start & Update on Server
```bash
docker compose pull && docker compose up -d
```
The `web` container binds to `127.0.0.1:${APP_PORT:-8080}` and internally handles both the SPA and `/api/` + WebSocket proxying to `backend:8000`. Your external Nginx (or `cloudflared` directly) should forward traffic to `http://127.0.0.1:8080` with `Upgrade` and `Connection` headers enabled for WebSockets.

---

## 6. Legacy Version (Python CLI)

The original CLI version is archived in `legacy/main.py` and can still be run from that directory using `uv run main.py`.
