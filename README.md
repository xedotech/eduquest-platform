# EduQuest Platform

**EduQuest Platform** is a full-stack gamified learning application that transforms study materials—lecture notes, documents, and web resources—into interactive quests, quizzes, and level-based progression.

## Features

- **Interactive Quest Generation**: Convert text, uploaded files, or URLs into structured multi-level quests with quizzes and comprehension challenges.
- **Gamified Progression**: Track XP, levels, and in-game coin rewards with animated dashboards and leaderboard support.
- **Liquid Glass UI**: Responsive React 19 interface built with Tailwind CSS, Radix UI primitives, and Framer Motion.
- **Dual Backend Architecture**:
  - **Flask API (`backend/`)**: SQLAlchemy user management, Firebase Admin token verification, strict CORS, and security headers.
  - **Cloudflare Workers Edge API (`workers/eduquest-api/`)**: Serverless API routes backed by Supabase PostgREST and Auth JWT verification.

## Project Structure

```text
eduquest-platform/
├── backend/                  # Python Flask API & security test suite
│   ├── src/
│   │   ├── config/           # Fail-closed Firebase Admin SDK initialization
│   │   ├── models/           # SQLAlchemy models
│   │   ├── routes/           # Authenticated auth & user management blueprints
│   │   └── main.py           # App factory, CORS allowlist, security headers
│   ├── tests/                # Pytest security & authorization tests
│   ├── .env.example
│   └── requirements.txt
├── workers/
│   └── eduquest-api/         # Cloudflare Workers API (itty-router + Supabase REST)
│       ├── src/
│       │   ├── middleware/   # Origin allowlist CORS helper
│       │   ├── routes/       # Auth, content, quests, and user stats/rewards
│       │   └── utils/        # Parameter-safe Supabase REST client
│       ├── .dev.vars.example
│       └── wrangler.toml
├── frontend/                 # React 19 + Vite PWA client
│   ├── src/
│   │   ├── components/       # Auth forms, dashboard, quest creator, UI primitives
│   │   ├── config/           # Env-driven Supabase & Firebase configuration
│   │   ├── contexts/         # AuthContext & ThemeContext
│   │   └── pages/            # Route pages
│   ├── .env.example
│   └── package.json
├── ARCHITECTURE.md           # Original system architecture specification
├── ARCHITECTURE_REVISED.md   # Free-tier Cloudflare + Supabase architecture spec
├── SECURITY.md               # Security controls, reporting, & rotation notice
└── LICENSE                   # MIT License
```

## Getting Started

### Prerequisites

- **Python 3.11+** (or [`uv`](https://docs.astral.sh/uv/))
- **Node.js 20+** and `npm`
- **Cloudflare Wrangler** (optional, for local Workers development)

### 1. Backend (Flask API)

```bash
cd backend
cp .env.example .env
# Edit .env and set a strong FLASK_SECRET_KEY (32+ chars in production)

python -m venv .venv
# Activate the virtualenv, then:
pip install -r requirements.txt
python src/main.py
```

Run the backend security test suite from the repository root:

```bash
uv run --with flask --with flask-cors --with flask-sqlalchemy --with firebase-admin --with python-dotenv --with pytest pytest backend/tests/test_security.py -v
```

### 2. Cloudflare Workers API (`workers/eduquest-api`)

```bash
cd workers/eduquest-api
cp .dev.vars.example .dev.vars
# Populate SUPABASE_URL, SUPABASE_ANON_KEY, and ALLOWED_ORIGIN in .dev.vars

npm install
npx wrangler dev
```

For production deployments, store secrets via Wrangler rather than `wrangler.toml`:

```bash
npx wrangler secret put SUPABASE_URL
npx wrangler secret put SUPABASE_ANON_KEY
```

### 3. Frontend (React 19 + Vite)

```bash
cd frontend
cp .env.example .env
# Populate VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and VITE_API_URL

npm install
npm run dev
```

To build for production:

```bash
npm run build
```

## Security

EduQuest enforces fail-closed authentication, origin-allowlisted CORS (no wildcard `*`), strict input validation, ownership checks on user and quest mutations, and environment-only secret management. See [SECURITY.md](SECURITY.md) for details and credential rotation guidance.

## License

This project is licensed under the MIT License — see [LICENSE](LICENSE) for details.
