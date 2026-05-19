# Visual Queue Manager

A digital queue management system for hospital outpatient departments. Patients join via phone, track their position live, and get AI-powered wait time estimates. Staff manage flow from a single panel. Admins get real-time dashboards with Gemini-powered insights.

Built to solve a real problem — opaque hospital queues where patients take a paper token and have no idea how long they'll wait.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  FRONTEND  (React + TypeScript + Tailwind + Vite)           │
│                                                             │
│  Patient Join    Patient Status    Staff Panel    Admin      │
│  /queue/:id      /status/:id      /staff/:id    /admin      │
│                   ⟳ 5s poll                      ⟳ 10s poll │
└────────────────────────┬────────────────────────────────────┘
                         │ REST API
┌────────────────────────┴────────────────────────────────────┐
│  BACKEND  (FastAPI + SQLAlchemy + Python 3.12)              │
│                                                             │
│  /api/queue/*       /api/counters/*       /api/admin/*      │
│  join, status       call, serve, done     CRUD, stats       │
│                                                             │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────────┐    │
│  │Wait Predictor│ │ Queue Engine │ │   AI Insights    │    │
│  │Gemini → Algo │ │Token lifecycle│ │  On-demand Gemini│    │
│  └──────┬───────┘ └──────┬───────┘ └────────┬─────────┘    │
└─────────┼────────────────┼──────────────────┼───────────────┘
          │                │                  │
┌─────────┴────────────────┴──────────────────┴───────────────┐
│  SQLite (WAL)              Gemini 2.5 Flash (Free Tier)     │
│  Venue | ServiceType       Prediction + Insights            │
│  Counter | Token           10 RPM / 250 RPD                 │
│  ServingLog                In-memory prediction cache (30s) │
└─────────────────────────────────────────────────────────────┘
```

## Tech Stack

| Layer    | Tech                                         |
|----------|----------------------------------------------|
| Frontend | React 19, TypeScript, Tailwind CSS, Vite      |
| Backend  | FastAPI, Python 3.12, SQLAlchemy, Pydantic    |
| Database | SQLite with WAL mode                          |
| AI       | Google Gemini 2.5 Flash (free tier)            |
| Infra    | Docker, Docker Compose                        |

## Data Model

Five tables, all scoped to a venue:

- **Venue** — top-level entity (one hospital = one venue)
- **ServiceType** — what the patient needs (General, Lab, Pharmacy)
- **Counter** — a physical window/desk. Service-type agnostic — any counter can serve any type
- **Token** — the patient's queue entry. Lifecycle: `WAITING → CALLED → SERVING → COMPLETED`
- **ServingLog** — written on completion. Feeds the wait predictor and analytics

## Wait Time Prediction

**Primary: Gemini LLM** — packages the full queue context (patient position, counter states, recent serving logs, queue depth, time of day) into a structured prompt. Gemini returns a JSON response with `estimated_minutes`, `confidence`, and `reasoning`. Responses are cached in-memory by `(service_type, position_bucket, counter_state_hash)` with a 30s TTL to reduce API calls.

**Fallback: Algorithmic** — activates on Gemini timeout (3s cap), rate limits (429), or invalid responses. Uses rolling average of recent service times × peak-hour factor × momentum factor. Deterministic, no network call.

The patient-facing API response is identical regardless of which path ran.

## Pages

| Page | Route | Audience | Description |
|------|-------|----------|-------------|
| Patient Join | `/queue/:venueId` | Patient | Select service type, join queue, get token |
| Patient Status | `/status/:tokenId` | Patient | Live position, ETA, counter assignment. Polls every 5s |
| Staff Panel | `/staff/:venueId` | Staff | Call next, start serving, complete, no-show |
| Admin Dashboard | `/admin` | Admin | Real-time stats, CRUD, counter management, AI insights. Polls every 10s |

## API Routes

```
# Patient-facing
POST   /api/queue/{venueId}/join          Join the queue
GET    /api/queue/token/{tokenId}         Get token status + ETA
PATCH  /api/queue/token/{tokenId}/cancel  Cancel token
GET    /api/queue/{venueId}/status        Full queue status

# Staff actions
POST   /api/counters/{counterId}/call-next       Call next patient
POST   /api/counters/{counterId}/start-serving    Begin service
POST   /api/counters/{counterId}/complete         Complete service
POST   /api/counters/{counterId}/no-show          Mark no-show

# Admin
POST   /api/admin/venues                          Create venue
GET    /api/admin/venues                          List venues
POST   /api/admin/venues/{venueId}/service-types  Create service type
GET    /api/admin/venues/{venueId}/service-types  List service types
POST   /api/counters/{venueId}                    Create counter
PATCH  /api/counters/{counterId}                  Update counter status
GET    /api/admin/venues/{venueId}/dashboard      Dashboard stats
GET    /api/admin/venues/{venueId}/logs           Serving log history
GET    /api/admin/venues/{venueId}/insights       AI-powered insights
POST   /api/admin/venues/{venueId}/reset          Reset queue (end of day)
DELETE /api/admin/reset-all                       Delete all data (dev only)

# Health
GET    /health                                    Health check
```

## Getting Started

### Prerequisites

- Docker and Docker Compose
- A Gemini API key ([get one free](https://aistudio.google.com/apikey))

### Setup

1. **Clone the repo**

```bash
git clone https://github.com/your-username/visual-queue-manager.git
cd visual-queue-manager
```

2. **Create the backend environment file**

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

```env
GEMINI_API_KEY=your-gemini-api-key-here
GEMINI_MODEL=gemini-2.5-flash
CORS_ORIGINS=["http://localhost:5173"]
```

3. **Start the containers**

```bash
docker compose up -d
```

4. **Access the app**

| Service   | URL                     |
|-----------|-------------------------|
| Frontend  | http://localhost:5173    |
| Backend   | http://localhost:8000    |
| API Docs  | http://localhost:8000/docs |

5. **First-time setup** — go to `/admin`, create a venue, add service types, add counters, activate them. Then open `/queue/{venueId}` on your phone to test the patient flow.

### Running Without Docker

**Backend:**

```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**Frontend:**

```bash
cd frontend
npm install
npm run dev
```

## Project Structure

```
visual-queue-manager/
├── docker-compose.yml
├── backend/
│   ├── Dockerfile
│   ├── requirements.txt
│   ├── .env
│   └── app/
│       ├── main.py              # FastAPI app, CORS, lifespan
│       ├── database.py          # SQLAlchemy engine + session
│       ├── models.py            # Venue, ServiceType, Counter, Token, ServingLog
│       ├── schemas.py           # Pydantic request/response models
│       ├── core/
│       │   └── config.py        # Settings (env-based)
│       ├── routers/
│       │   ├── queue.py         # Patient-facing endpoints
│       │   ├── counter.py       # Staff operations
│       │   └── admin.py         # Dashboard, CRUD, insights
│       └── services/
│           ├── wait_predictor.py    # Algorithmic predictor (fallback)
│           ├── gemini_predictor.py  # LLM-based predictor (primary)
│           └── ai_insights.py      # Admin AI insights
└── frontend/
    ├── Dockerfile
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── App.tsx
        ├── types/
        │   ├── index.ts         # TypeScript interfaces
        │   └── api.ts           # Axios API client
        └── pages/
            ├── PatientJoin.tsx
            ├── PatientStatus.tsx
            ├── StaffPanel.tsx
            └── AdminDashboard.tsx
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `GEMINI_API_KEY` | *(required)* | Google AI Studio API key |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model to use |
| `CORS_ORIGINS` | `["http://localhost:5173"]` | Allowed CORS origins |
| `DATABASE_URL` | `sqlite:///./queue_manager.db` | SQLAlchemy database URL |
| `DEFAULT_SERVICE_TIME_MINUTES` | `5.0` | Fallback when no serving history |
| `GEMINI_PREDICTION_ENABLED` | `true` | Toggle LLM prediction on/off |
| `GEMINI_PREDICTION_TIMEOUT` | `3.0` | Max seconds to wait for Gemini |
| `GEMINI_PREDICTION_CACHE_TTL` | `30` | Prediction cache duration in seconds |

## Token Lifecycle

```
Patient joins queue
       │
       ▼
   ┌────────┐    Staff calls    ┌────────┐    Staff starts    ┌─────────┐    Staff completes    ┌───────────┐
   │WAITING │ ──────────────▶  │ CALLED │ ──────────────▶   │ SERVING │ ──────────────────▶  │ COMPLETED │
   └────────┘                  └────────┘                   └─────────┘                      └───────────┘
       │                            │                                                              │
       ▼                            ▼                                                              ▼
   CANCELLED                    NO_SHOW                                                     ServingLog
   (by patient)               (by staff)                                                    created
```

## Known Limitations (MVP)

- **No authentication** — staff and admin panels are unprotected. JWT + RBAC is the first post-MVP task.
- **Polling, not WebSockets** — 5–10s update intervals. Fine for a waiting room; would need SSE for a TV display board.
- **SQLite** — single-writer. Sufficient for one hospital (~500 patients/day). Switch to Postgres for concurrent heavy writes.
- **Gemini free tier** — 10 RPM shared between predictions and insights. Prediction cache mitigates this, but heavy usage can hit rate limits.
- **No SMS/WhatsApp notifications** — requires a paid provider (Twilio).
- **No priority queue** — emergency/elderly patients can't jump the line yet.
- **No multi-step journeys** — consult → lab → pharmacy would need a Journey entity wrapping multiple tokens.
- **Single venue deployment** — data model supports multi-venue, infra doesn't yet.
