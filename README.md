# Aura : AI voice and omnichannel customer service

Aura gives any business one AI agent that answers **phone calls, SMS,
WhatsApp and website chat** in a natural, human style, takes bookings and
callback requests, and hands over to the business's team when needed. Every
conversation from every channel lands in one live inbox.

**Stack:** React · TypeScript · Tailwind CSS · NestJS · PostgreSQL + pgvector ·
Drizzle ORM · OpenAI · Vapi · Twilio

| Document | What's in it |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, message and call flows, AI layer, security, deployment |
| [docs/DATABASE.md](docs/DATABASE.md) | ER diagram, tables, indexes, status machine, design decisions |
| [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) | Connecting OpenAI, Twilio (SMS/WhatsApp) and Vapi (voice) |
| [docs/ROADMAP.md](docs/ROADMAP.md) | The four delivery phases |

## Repository layout

```
aura-platform/
├── apps/
│   ├── api/        NestJS API (TypeScript, ES modules)
│   │   ├── src/        modules: auth, ai, knowledge, conversations, calls, channels,
│   │   │               agents, webhooks, webchat, analytics, integrations, events, usage
│   │   ├── drizzle/    SQL migrations
│   │   └── test/       end-to-end tests (real PostgreSQL)
│   ├── web/        React + Tailwind dashboard (Vite)
│   └── site/       3D marketing website (Next.js + React Three Fiber) with a live chatbot
├── packages/
│   └── widget/     Embeddable web chat widget → /widget.js
├── docs/
└── docker-compose.yml
```

## Quick start (local)

Requirements: **Node.js 22+**, **PostgreSQL 16 with pgvector** (or Docker).

```bash
# 1. Install
npm install

# 2. Database (pick one)
docker compose up -d db                    # Postgres + pgvector in Docker
# or use your own Postgres 16 with the pgvector extension installed

# 3. Configure the API
cp apps/api/.env.example apps/api/.env     # works as-is in simulated mode

# 4. Create tables and demo data
npm run db:migrate
npm run db:seed                            # demo login: demo@aura.dev / demo-password

# 5. Build the widget once, then run API and dashboard (two terminals)
npm run build -w @aura/widget
npm run dev:api                            # http://localhost:4000
npm run dev:web                            # http://localhost:5173  dashboard
npm run dev:site                           # http://localhost:3000  3D website
```

Open http://localhost:3000 for the 3D website and chat with the demo clinic,
or ask for a person. Then open http://localhost:5173, log in with the demo
account, and reply to that chat from the **Inbox**: your reply appears on the
website within seconds. With no provider keys the AI, SMS/WhatsApp sending and outbound calls
run in **simulated mode**, so everything works offline. Add real keys as
described in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

Full stack in Docker: `cp apps/api/.env.example apps/api/.env && docker compose up --build`,
then open http://localhost:8080.

## Tests

```bash
createdb omni_test   # once
DATABASE_URL=postgres://omni:omni@localhost:5432/omni_test npm run db:migrate -w @aura/api
DATABASE_URL=postgres://omni:omni@localhost:5432/omni_test npm test
```

18 end-to-end tests boot the real app against PostgreSQL and cover: sign-up
and tenant isolation, pgvector knowledge search, web chat with human handover,
SMS and WhatsApp webhooks (one contact across channels, duplicate delivery,
delivery receipts), Vapi assistant requests, tool calls and end-of-call
reports, outbound calls, and analytics.

## API overview

All `/api/*` routes need `Authorization: Bearer <token>` from login.

| Method & path | Purpose |
| --- | --- |
| `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me` | Sign-up (creates tenant, agent, web chat), login, current user |
| `GET /api/conversations?status=&channel=` | Unified inbox |
| `GET /api/conversations/:id` | Thread with messages and calls |
| `POST /api/conversations/:id/messages` | Team reply (takes over from the AI) |
| `POST /api/conversations/:id/status` | `ai_active` / `human_active` / `closed` |
| `GET /api/calls` · `POST /api/calls/outbound` | Call log · start an AI outbound call |
| `GET /api/actions` · `PATCH /api/actions/:id` | Tasks created by the AI |
| `GET/POST/PUT/DELETE /api/knowledge` · `POST /api/knowledge/search` | Knowledge base and search tester |
| `GET /api/agents` · `PATCH /api/agents/:id` | AI agent settings |
| `GET/POST/PATCH/DELETE /api/channels` | Numbers, WhatsApp senders, web widgets |
| `GET /api/analytics/overview?days=30` | Dashboard metrics |
| `GET /api/events?token=` | Live updates (Server-Sent Events) |
| `POST /webhooks/twilio/messages` · `POST /webhooks/twilio/status` | Twilio inbound messages and delivery receipts |
| `POST /webhooks/vapi` | Vapi server events (assistant-request, tool-calls, status, end-of-call-report) |
| `POST /public/webchat/:key/sessions` · `POST|GET /public/webchat/:key/messages` | Web chat widget API |
| `GET /widget.js` · `GET /health` | Widget bundle · health check |

## 3D website (`apps/site`)

A Next.js + React Three Fiber marketing site: a glowing AI core with orbits
for each channel (calls, SMS, WhatsApp, web chat), particles for incoming and
outgoing conversations, scroll-driven camera, bloom, and reduced-motion
support. Its chatbot is a real Aura **web chat channel**: messages go to the
platform API, are answered by the tenant's AI agent from its knowledge base,
and show up in the dashboard inbox, where the team can take over.

Configure it in `apps/site/.env.local` (see `.env.example`): API URL, web chat
key, dashboard URL. `npm run build -w @aura/site` writes a static site to
`apps/site/out/` for any static host (Vercel, Netlify, Cloudflare Pages, S3).
Details: [apps/site/README.md](apps/site/README.md).

## Embedding the chat widget

```html
<script src="https://YOUR-API-DOMAIN/widget.js" data-aura-key="wc_..." async></script>
```

The key is shown on the Channels page. Optional: `data-aura-color="#0a7"`.
