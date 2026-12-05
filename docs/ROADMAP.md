# Delivery plan — four phases

Each phase ends with something that can be demoed and discussed.

## Phase 1 — Foundation (this repository) ✅

**Goal:** one AI agent answering on all four channels, with a unified inbox.

- Multi-tenant backend: organizations, users, roles, JWT auth.
- PostgreSQL schema for tenants, agents, channels, contacts, conversations,
  messages, calls, knowledge (pgvector), tasks, webhook log, usage.
- AI orchestrator (OpenAI Responses API) with tools: knowledge search,
  booking requests, callbacks, contact capture, handover.
- Channels: SMS + WhatsApp (Twilio), web chat (own widget), phone inbound and
  outbound (Vapi), human-voice style guide per channel.
- Omnichannel memory: one contact across phone/SMS/WhatsApp; earlier
  conversation summaries given to the AI.
- Human handover: AI → team, take over, hand back, live transfer on calls.
- Dashboard: overview, unified inbox (live), calls, tasks, knowledge,
  agent settings, channels with setup instructions, AI playground.
- Simulated providers for keyless local development.
- 18 end-to-end tests on a real PostgreSQL database.

## Phase 2 — Production hardening

**Goal:** safe to run for paying customers.

- Redis + BullMQ: queue inbound messages and AI replies with retries and
  dead-letter handling; Redis pub/sub for live events; Redis rate limits.
- PostgreSQL row-level security as a second tenant-isolation layer.
- Twilio subaccounts per tenant; search and buy numbers from the dashboard;
  automatic Vapi import and webhook configuration.
- WhatsApp templates and 24-hour window handling.
- Knowledge ingestion from URLs and files (PDF, DOCX), re-indexing jobs.
- Observability: structured logs, OpenTelemetry traces, error tracking,
  per-tenant AI cost dashboards; prompt and tool-call audit log.
- Automated evaluation set for AI answers (accuracy, tone, handover).

## Phase 3 — Product depth

**Goal:** the AI completes tasks end to end instead of creating requests.

- Calendar integrations (Google, Microsoft 365, Cal.com): check availability
  and book directly via tool calls.
- CRM and helpdesk sync (HubSpot, Salesforce, Zendesk).
- Outbound campaigns: scheduled reminder/follow-up calls and SMS with
  consent tracking, opt-out handling and Do Not Call checks.
- Team features: invitations, assignment rules, SLAs, canned replies,
  internal notes, notifications (email, Slack, mobile push).
- Multilingual agents (language detection, per-language voices).
- Analytics: topics, sentiment, CSAT, AI containment by intent.

## Phase 4 — SaaS business

**Goal:** self-serve signup to paid subscription.

- Stripe billing on `usage_records`: plans, included minutes/messages,
  metered overage, invoices.
- Onboarding wizard: business details → knowledge import → number → test call.
- White-label widget (colours, logo, position) and custom domains.
- Compliance: call-recording notices, data retention and deletion, data
  export, privacy policies per region (e.g. Australian Privacy Principles,
  GDPR), security review and penetration test.
- Load testing and regional deployments for low voice latency.
