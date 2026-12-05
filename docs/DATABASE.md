# Aura — Database Design

PostgreSQL 16 with the **pgvector** extension. The schema is defined in
TypeScript with Drizzle ORM (`apps/api/src/db/schema.ts`) and versioned as plain
SQL migrations in `apps/api/drizzle/`.

## 1. Entity relationship diagram

```mermaid
erDiagram
    organizations ||--o{ memberships : has
    users ||--o{ memberships : has
    organizations ||--o{ agents : configures
    organizations ||--o{ channels : owns
    agents |o--o{ channels : "answers on"
    organizations ||--o{ contacts : has
    contacts ||--o{ conversations : "takes part in"
    channels ||--o{ conversations : "carries"
    agents |o--o{ conversations : "handles"
    users |o--o{ conversations : "assigned to"
    conversations ||--o{ messages : contains
    conversations ||--o{ calls : "may be"
    conversations |o--o{ action_items : creates
    contacts |o--o{ action_items : "about"
    organizations ||--o{ knowledge_documents : owns
    knowledge_documents ||--o{ knowledge_chunks : "split into"
    organizations ||--o{ usage_records : accrues

    organizations {
        uuid id PK
        text name
        text slug UK
        text timezone
        text plan
    }
    users {
        uuid id PK
        text email UK
        text password_hash
        text name
    }
    memberships {
        uuid id PK
        uuid user_id FK
        uuid org_id FK
        member_role role "owner | admin | agent"
    }
    agents {
        uuid id PK
        uuid org_id FK
        text name
        text instructions
        text greeting
        text language
        text voice_provider
        text voice_id
        text model "nullable override"
        text transfer_phone
        text handover_rules
        jsonb business_hours
        bool is_default
    }
    channels {
        uuid id PK
        uuid org_id FK
        uuid agent_id FK
        channel_type type "phone | sms | whatsapp | webchat"
        text address "E.164 or widget key"
        channel_provider provider "twilio | vapi | internal"
        text external_id "Vapi phoneNumberId"
        bool enabled
    }
    contacts {
        uuid id PK
        uuid org_id FK
        text name
        text phone "E.164, unique per org"
        text email
        text webchat_visitor_id "unique per org"
        jsonb metadata
    }
    conversations {
        uuid id PK
        uuid org_id FK
        uuid contact_id FK
        uuid channel_id FK
        uuid agent_id FK
        conversation_status status
        uuid assigned_user_id FK
        text summary
        text handover_reason
        text external_id "Vapi call / chat session"
        timestamptz last_message_at
    }
    messages {
        uuid id PK
        uuid org_id FK
        uuid conversation_id FK
        message_direction direction
        message_author author "contact | ai | human | system"
        text body
        message_status status
        text external_id "Twilio MessageSid"
    }
    calls {
        uuid id PK
        uuid org_id FK
        uuid conversation_id FK
        text vapi_call_id UK
        call_direction direction
        text status
        int duration_seconds
        text recording_url
        text summary
        text transcript
        numeric cost_usd
    }
    knowledge_documents {
        uuid id PK
        uuid org_id FK
        text title
        text content
        doc_status status
        int chunk_count
    }
    knowledge_chunks {
        uuid id PK
        uuid org_id FK
        uuid document_id FK
        int position
        text content
        vector embedding "1536 dims, HNSW cosine"
    }
    action_items {
        uuid id PK
        uuid org_id FK
        uuid conversation_id FK
        uuid contact_id FK
        action_type type
        action_status status
        jsonb payload
    }
    webhook_events {
        uuid id PK
        text provider
        text event_type
        text external_id "unique with provider"
        jsonb payload
        timestamptz processed_at
        text error
    }
    usage_records {
        uuid id PK
        uuid org_id FK
        usage_kind kind
        int quantity
        numeric cost_usd
    }
```

## 2. Tables

| Table | Purpose | Notes |
| --- | --- | --- |
| `organizations` | One row per customer (tenant) of the SaaS | `timezone` drives "local time" in prompts |
| `users` | People who log in to the dashboard | Email unique; bcrypt hash |
| `memberships` | User ↔ organization with a role | A user can belong to several organizations |
| `agents` | AI agent definition: persona, greeting, voice, rules, hours | One default per org; channels can point at different agents |
| `channels` | A phone number, SMS number, WhatsApp sender or web widget | `(type, address)` is globally unique so inbound traffic maps to exactly one tenant |
| `contacts` | End customers of the tenant | Phone shared across phone/SMS/WhatsApp = one person |
| `conversations` | One thread on one channel | Reused for 24 h on text channels; one per call on voice |
| `messages` | Every turn, from customer, AI, human or system | Calls store their spoken turns here too, so the inbox is truly unified |
| `calls` | Voice-specific data | Recording, duration, cost, end reason, transcript |
| `knowledge_documents` | Source documents written or uploaded by the tenant | Status tracks indexing |
| `knowledge_chunks` | Embedded passages for semantic search | `vector(1536)`, HNSW index |
| `action_items` | Work the AI creates for humans | Booking requests, callbacks, handovers |
| `webhook_events` | Log of provider webhooks | Unique `(provider, external_id)` makes processing idempotent |
| `usage_records` | Metered usage for billing | AI tokens, voice seconds, SMS, WhatsApp |

### Enums

| Enum | Values |
| --- | --- |
| `member_role` | owner, admin, agent |
| `channel_type` | phone, sms, whatsapp, webchat |
| `channel_provider` | twilio, vapi, internal |
| `conversation_status` | ai_active, handover, human_active, closed |
| `message_direction` | inbound, outbound |
| `message_author` | contact, ai, human, system |
| `message_status` | received, queued, sent, delivered, read, failed |
| `call_direction` | inbound, outbound |
| `doc_source` / `doc_status` | text, url, file / processing, ready, failed |
| `action_type` / `action_status` | booking_request, callback, handover, follow_up / open, done, cancelled |
| `usage_kind` | ai_tokens, voice_seconds, sms_messages, whatsapp_messages |

## 3. Conversation status machine

```mermaid
stateDiagram-v2
    [*] --> ai_active: first inbound message / call
    ai_active --> handover: AI calls handover_to_human
    handover --> human_active: team member replies or takes over
    ai_active --> human_active: team member takes over
    human_active --> ai_active: "Hand back to AI"
    handover --> ai_active: "Hand back to AI"
    ai_active --> closed: closed, or call ended
    human_active --> closed
    handover --> closed
    closed --> ai_active: reopened / new message after 24 h opens a new conversation
```

The AI only replies in `ai_active`.

## 4. Indexes and why

| Index | Serves |
| --- | --- |
| `channels (type, address)` unique | Webhook → tenant lookup on every inbound message |
| `channels (external_id)` | Vapi `phoneNumberId` lookup on every call |
| `contacts (org_id, phone)` unique | Upsert of the caller/texter; one contact per number per tenant |
| `contacts (org_id, webchat_visitor_id)` unique | Web chat visitor lookup |
| `conversations (org_id, last_message_at)` | Inbox list, newest first |
| `conversations (contact_id)` | Omnichannel memory (earlier summaries) |
| `conversations (external_id)` | Vapi call / chat session lookup |
| `messages (conversation_id, created_at)` | Loading a thread; AI history window |
| `messages (external_id)` | Twilio delivery receipts |
| `calls (vapi_call_id)` unique | Matching Vapi events to the call |
| `knowledge_chunks` HNSW `vector_cosine_ops` | Approximate nearest-neighbour search |
| `webhook_events (provider, external_id)` unique | Idempotency |
| `usage_records (org_id, occurred_at)` | Billing periods |
| `action_items (org_id, status)` | Open tasks |

## 5. Design decisions

- **UUID primary keys** (`gen_random_uuid()`): safe to expose in URLs, no
  enumeration, easy to merge data across regions later.
- **`org_id` on every tenant table**, even where it could be derived through a
  join (for example `messages`). It keeps tenant filters cheap and makes
  PostgreSQL row-level security straightforward to add (phase 2).
- **Calls are conversations too.** A call has a `conversations` row plus a
  `calls` row for voice-only fields. Spoken turns are stored as `messages`, so
  analytics, search and the inbox treat all channels the same.
- **JSONB only for open-ended data** (business hours, tool payloads, provider
  metadata). Anything queried or joined on is a real column.
- **Money as `numeric(10,4)`**, never floating point.
- **Timestamps are `timestamptz`**; display converts to the tenant's timezone.
- **Cascading deletes** from `organizations` remove a tenant's data cleanly;
  `set null` where history should survive (a deleted agent or user).

## 6. Migrations

```bash
# after editing src/db/schema.ts
npm run db:generate -w @aura/api   # writes a new SQL file in apps/api/drizzle/
npm run db:migrate  -w @aura/api   # applies pending migrations
```

`0000_enable_pgvector.sql` enables the extension; `0001_initial_schema.sql`
creates everything else. Review generated SQL before committing it.
