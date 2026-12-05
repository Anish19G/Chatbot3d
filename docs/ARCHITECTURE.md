# Aura — System Architecture

Aura is a multi-tenant SaaS that gives any business one AI agent that answers
**phone calls, SMS, WhatsApp and website chat**, in a natural human voice and
tone, and hands over to the business's team when needed. Everything lands in
one unified inbox.

| Item | Choice |
| --- | --- |
| Frontend | React 19, TypeScript, Tailwind CSS 4, Vite, React Router, TanStack Query |
| Backend | NestJS 12 (TypeScript, ES modules) |
| Database | PostgreSQL 16 + pgvector, Drizzle ORM, SQL migrations |
| AI (text) | OpenAI Responses API with function calling (`gpt-6.2-sol` by default) |
| AI (knowledge) | OpenAI embeddings (`text-embedding-3-small`) + pgvector cosine search |
| Voice | Vapi (real-time speech-to-text → LLM → text-to-speech, interruptions, transfers) |
| Telephony & messaging | Twilio (phone numbers, SMS, WhatsApp) |
| Web chat | Own embeddable widget (`/widget.js`, 6 KB, Shadow DOM) |
| Marketing site | Next.js 15 + React Three Fiber 3D site; its chatbot is a live web chat channel |

---

## 1. Context

```mermaid
flowchart LR
    subgraph Customers
      C1[Caller]:::p
      C2[SMS / WhatsApp user]:::p
      C3[Website visitor]:::p
    end
    subgraph Providers
      TW[Twilio<br/>numbers, SMS, WhatsApp]
      VA[Vapi<br/>live voice AI]
      OA[OpenAI<br/>LLM + embeddings]
    end
    subgraph Aura
      API[Aura API<br/>NestJS]
      DB[(PostgreSQL<br/>+ pgvector)]
      WEB[Dashboard<br/>React]
      WID[Chat widget]
      SITE[3D website<br/>Next.js]
    end
    Staff[Business team]:::p

    C1 -- call --> TW -- media --> VA
    VA -- webhooks: assistant-request,<br/>tool-calls, end-of-call-report --> API
    C2 -- message --> TW -- webhook --> API
    API -- send reply --> TW
    C3 --> WID -- REST --> API
    C3 --> SITE -- web chat REST --> API
    API -- responses, embeddings --> OA
    VA -- LLM calls --> OA
    API <--> DB
    Staff --> WEB -- REST + SSE --> API
    classDef p fill:#fff0ea,stroke:#ff6a3d
```

**Division of responsibility**

- **Vapi** owns the real-time audio loop. Voice AI needs sub-second turn-taking,
  barge-in (the caller interrupting), endpointing and natural voices. Building
  that is a product in itself, so we buy it.
- **Aura API** owns everything about *the business*: who the tenant is, what
  the agent knows (knowledge base), what it may do (tools), conversation
  history across channels, handover, analytics and billing data. Vapi asks
  Aura what to say and do; Aura never hard-codes behaviour in Vapi.
- **Twilio** is the carrier layer: phone numbers, SMS and WhatsApp delivery,
  delivery receipts. Phone numbers are imported into Vapi for voice.
- **OpenAI** generates text replies, summaries and embeddings.

---

## 2. Backend modules

```
apps/api/src
├── main.ts                 Bootstrap: body parsers, validation, CORS, /widget.js
├── app.module.ts           Wires all modules together + /health
├── core.module.ts          Global: config, DB, events, usage, Twilio, Vapi, LLM provider
├── config/env.ts           Typed, validated environment (simulated mode when keys are absent)
├── db/                     Drizzle schema, migrations runner, seed script
├── auth/                   Register/login, JWT guard, @Public, @Roles, @CurrentUser
├── ai/
│   ├── llm.types.ts        Provider interface (start / continue / complete / embed)
│   ├── openai.provider.ts  OpenAI Responses API implementation
│   ├── simulated.provider.ts  Deterministic offline provider (dev, demos, tests)
│   ├── prompt.ts           Instruction builder: persona + channel style + rules + context
│   ├── tools.ts            Tool schemas shared by text and voice
│   ├── tools.service.ts    Executes tools (knowledge search, bookings, handover…)
│   └── orchestrator.service.ts  The reply loop for text channels
├── knowledge/              Document CRUD, chunking, embeddings, vector search
├── conversations/          Omnichannel pipeline, inbox API, tasks API, SSE stream
├── calls/                  Vapi inbound/outbound calls and end-of-call processing
├── channels/               Numbers / WhatsApp senders / widgets per tenant
├── agents/                 AI agent settings
├── webhooks/               Twilio + Vapi webhook endpoints (auth, idempotency)
├── webchat/                Public API used by the website widget
├── analytics/              Dashboard metrics
├── integrations/           Twilio and Vapi clients
├── events/                 In-process pub/sub → Server-Sent Events
└── usage/                  Billable usage records
```

Dependencies only point "down" (no cycles):

```
webhooks, webchat ──► calls ──► conversations ──► ai (orchestrator → tools → knowledge) ──► core (db, providers)
```

---

## 3. How a message flows (SMS / WhatsApp / web chat)

```mermaid
sequenceDiagram
    autonumber
    participant U as Customer
    participant T as Twilio
    participant W as Webhooks
    participant P as Conversations pipeline
    participant O as Orchestrator
    participant L as OpenAI
    participant D as Postgres

    U->>T: "Can I book Thursday 10am?"
    T->>W: POST /webhooks/twilio/messages (signed)
    W->>W: verify X-Twilio-Signature
    W->>D: insert webhook_events (dedupe by MessageSid)
    W-->>T: 200 empty TwiML (fast ack)
    W->>P: handleInbound (async)
    P->>D: find channel by number → tenant + agent
    P->>D: upsert contact (by phone) → open/reuse conversation → save message
    alt conversation is AI-handled
        P->>O: reply(conversationId)
        O->>D: load agent, recent messages, earlier summaries (any channel)
        O->>L: responses.create(instructions, history, tools)
        L-->>O: function_call create_booking_request
        O->>D: insert action_items (booking request)
        O->>L: function_call_output + previous_response_id
        L-->>O: "Thanks Priya, I've sent that to the team…"
        P->>D: save AI message
        P->>T: messages.create (status callback)
    else a human has taken over
        P-->>P: AI stays silent; dashboard shows the message live
    end
    P-->>Staff: SSE "message.created"
```

Key design decisions:

- **Acknowledge fast, process async.** Twilio times out at 15 s; LLM calls can
  take several. We return empty TwiML immediately and send the reply through
  the REST API.
- **Idempotent webhooks.** Providers retry. `webhook_events` has a unique key
  on `(provider, external_id)`, so a retried message is processed once.
- **One contact across channels.** Phone, SMS and WhatsApp share the E.164
  number, so the same person is one contact. The AI receives summaries of
  their earlier conversations from *any* channel ("omnichannel memory").
- **Human first when present.** When a conversation is `handover` or
  `human_active`, the AI does not reply.

---

## 4. How a phone call flows (Vapi)

```mermaid
sequenceDiagram
    autonumber
    participant C as Caller
    participant V as Vapi
    participant A as Aura API
    participant D as Postgres

    C->>V: dials the business number (imported Twilio number)
    V->>A: assistant-request {call}
    A->>D: channel by Vapi phoneNumberId → tenant, agent; upsert contact; create conversation + call
    A-->>V: { assistant: prompt, voice, transcriber, tools, server url }  (≤ 7.5 s)
    V->>C: speaks greeting in the chosen human voice
    loop conversation
        C->>V: speech
        V->>V: STT → LLM → TTS (interruptions, turn-taking)
        opt the LLM calls a tool
            V->>A: tool-calls [search_knowledge …]
            A->>D: run tool
            A-->>V: { results: [{ toolCallId, result }] }
        end
    end
    opt handover
        V->>C: transfers the call to the business (transferCall tool)
    end
    V->>A: end-of-call-report {transcript, messages, summary, recording, cost}
    A->>D: store turns as messages, summary, recording, duration, usage
```

- **Dynamic assistants.** The phone number in Vapi has *no* fixed assistant.
  Each call triggers `assistant-request`, and we build the assistant from the
  tenant's current agent settings and the caller's history. Settings changes
  apply to the next call with no sync job.
- **Same tools as text.** Bookings made on a call and on WhatsApp land in the
  same `action_items` table.
- **Outbound calls** (`POST /api/calls/outbound`) send the same transient
  assistant to Vapi's `POST /call`, with the call's purpose added to the prompt.

---

## 5. The AI layer

### 5.1 Prompt structure

`ai/prompt.ts` assembles the instructions for every reply:

1. **Identity**: agent name and business.
2. **Business instructions** written by the customer in the dashboard.
3. **Channel style guide**: spoken style for phone (short sentences,
   contractions, numbers read back, no lists or URLs), 320 characters for SMS,
   conversational for WhatsApp, concise for web chat.
4. **Platform rules** (not editable by tenants): answer business facts only
   from the knowledge base, honest AI disclosure when asked, bookings are
   requests not confirmations, never collect card/ID numbers, no medical/legal
   advice, emergency guidance, prompt-injection resistance.
5. **Context**: local time in the tenant's timezone, opening hours, what we
   know about the customer, summaries of earlier conversations, and the
   purpose of an outbound call.

### 5.2 Tools

| Tool | Effect |
| --- | --- |
| `search_knowledge(query)` | Top passages from the tenant's knowledge base (pgvector) |
| `create_booking_request(...)` | Creates a booking task for the team |
| `request_callback(...)` | Creates a callback task |
| `save_contact_details(name, email)` | Updates the contact |
| `handover_to_human(reason, urgency)` | Sets status `handover`, creates a task, notifies the dashboard. On calls it becomes a live transfer when the agent has a transfer number |

Schemas use OpenAI strict mode (all fields required, nullable where optional).

### 5.3 Knowledge (RAG)

Documents are split into ~900-character chunks with 150 characters of overlap
on paragraph boundaries, embedded, and stored in `knowledge_chunks.embedding
vector(1536)` with an HNSW cosine index. Search embeds the question and returns
the nearest chunks for that tenant above a similarity threshold. The model is
instructed to answer only from those passages or say it doesn't know.

### 5.4 Provider abstraction and simulated mode

The orchestrator depends on the `LlmProvider` interface, not on OpenAI. Without
`OPENAI_API_KEY` the API uses `SimulatedProvider`, which follows the same
tool-calling path with keyword rules and hashed bag-of-words embeddings. The
same applies to Twilio (sends are logged) and Vapi (outbound calls get a fake
id). The whole product can be run, demoed and tested with zero accounts.

---

## 6. Multi-tenancy and security

| Concern | Approach |
| --- | --- |
| Tenant isolation | Every business table has `org_id`; every query filters by the `orgId` in the caller's JWT. Inbound traffic is mapped to a tenant only through a unique channel address (number or widget key). Tested: another tenant gets 404 / empty search results. |
| Authentication | bcrypt (cost 12) passwords, HS256 JWT (7 days), global guard, `@Public()` opt-out for webhooks and the widget. |
| Authorization | Roles `owner`, `admin`, `agent`; settings, knowledge and outbound calls need `owner`/`admin`. |
| Webhook authenticity | Twilio: `X-Twilio-Signature` HMAC validated against the public URL (always on in production). Vapi: shared secret via `Authorization: Bearer` or `X-Vapi-Secret`, compared in constant time. |
| Input validation | `class-validator` DTOs with whitelist + forbid unknown fields; message length limits. |
| Public widget | Random visitor UUIDs, 20 messages/minute rate limit, text-only rendering (`textContent`) to prevent XSS, Shadow DOM isolation. |
| CORS | `/public/*` and `/widget.js` open to any origin; dashboard API restricted to `CORS_ORIGINS`. |
| Secrets | Provider keys only in server environment, never sent to browsers. |
| Sensitive data | Agents are instructed never to collect card numbers, bank details or ID numbers. |

---

## 7. Realtime dashboard

The API publishes events (`message.created`, `conversation.updated`,
`call.updated`, `action.created`) to an in-process bus. The dashboard opens one
Server-Sent Events connection (`GET /api/events`) and invalidates the matching
TanStack Query caches, so the inbox updates live without polling.

---

## 8. Deployment

```mermaid
flowchart LR
    U[Browser] --> LB[HTTPS load balancer]
    LB -->|/ static| WEB[web: nginx + dashboard]
    LB -->|/api /public /webhooks /widget.js| API1[api #1]
    LB --> API2[api #2]
    API1 & API2 --> PG[(PostgreSQL 16 + pgvector<br/>managed, e.g. Neon / RDS / Supabase)]
    API1 & API2 -.phase 2.-> R[(Redis: queue, pub/sub, rate limits)]
```

- `docker-compose.yml` runs Postgres (pgvector image), the API and the
  dashboard locally.
- The API runs migrations on start (`drizzle/*.sql`), then serves.
- `PUBLIC_API_URL` must be the public HTTPS URL; Twilio and Vapi webhooks
  point at it.

### Scaling notes

The API is stateless except for three in-memory pieces, each with a planned
Redis replacement in phase 2: the SSE event bus (→ Redis pub/sub), web chat
rate limiting (→ Redis counters) and async webhook processing (→ BullMQ queue
with retries). Postgres handles the vector search; at very large knowledge
volumes, partition `knowledge_chunks` by `org_id`.

---

## 9. Compliance considerations (by market)

These shape product rules; they are not legal advice.

- **AI disclosure.** The agent never claims to be human and says it is an AI
  assistant when asked.
- **Call recording.** Recording laws differ by country and US state (some
  require all-party consent). Tenants should enable a recording notice in the
  greeting where required.
- **Outbound calls and SMS.** Marketing calls and messages are regulated, e.g.
  Australia's Do Not Call Register and Spam Act, and the US TCPA. Outbound in
  Aura is designed for service calls (reminders, follow-ups); campaigns in
  phase 3 must add consent tracking and opt-out handling.
- **WhatsApp 24-hour window.** Free-form replies are only allowed within 24
  hours of the customer's last message; later outreach needs approved
  templates (phase 2).
- **Privacy.** Contacts, transcripts and recordings are personal information.
  Phase 4 adds retention policies, data export and deletion per tenant.
