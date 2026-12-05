# Connecting OpenAI, Twilio and Vapi

Every integration is optional for local development: without keys, Aura runs
in **simulated mode** (AI replies, message sends and outbound calls are
simulated and logged). Add keys one at a time.

Webhooks need a public HTTPS URL. Locally, run a tunnel such as
`ngrok http 4000` and set `PUBLIC_API_URL` to the tunnel URL.

## 1. OpenAI (text replies, summaries, knowledge search)

1. Create an API key at platform.openai.com.
2. In `apps/api/.env`:
   ```env
   OPENAI_API_KEY=sk-...
   OPENAI_MODEL=gpt-6.2-sol            # fast, lower cost; use gpt-6.2-astra for the hardest cases
   OPENAI_EMBEDDING_MODEL=text-embedding-3-small
   ```
3. Restart the API, then **re-save each knowledge document** so it is
   re-embedded with real embeddings (simulated embeddings are not compatible).

Each agent can override the model in the database (`agents.model`).

## 2. Twilio (SMS and WhatsApp)

1. Buy a number in Twilio Console (SMS-capable). For WhatsApp, use the
   WhatsApp Sandbox for testing or register a WhatsApp sender for production.
2. In `apps/api/.env`:
   ```env
   TWILIO_ACCOUNT_SID=AC...
   TWILIO_AUTH_TOKEN=...
   ```
3. In the dashboard, **Channels → Add channel → SMS** (or WhatsApp) with the
   number in E.164 format (`+61480001111`).
4. In Twilio, set the number's / sender's **incoming message webhook** to
   `PUBLIC_API_URL/webhooks/twilio/messages` (HTTP POST). The channel card shows
   the exact URL with a Copy button.
5. Text the number. The reply arrives within a few seconds and the
   conversation appears live in the inbox.

Security: requests are checked with Twilio's `X-Twilio-Signature`, always in
production (`NODE_ENV=production`), and locally when
`TWILIO_VALIDATE_SIGNATURES=true`. The signature is computed over the exact
public URL, so `PUBLIC_API_URL` must match what Twilio calls.

WhatsApp rule: free-form replies are allowed only within 24 hours of the
customer's last message. Messages outside the window need approved templates
(roadmap phase 2).

## 3. Vapi (voice calls)

1. Create a Vapi account and an API key (Dashboard → API Keys).
2. Create a **custom credential** for your server URL (Bearer token, or
   header `X-Vapi-Secret`) with a long random secret.
3. In `apps/api/.env`:
   ```env
   VAPI_API_KEY=...
   VAPI_WEBHOOK_SECRET=<the secret from step 2>
   VAPI_CREDENTIAL_ID=<the credential id>
   VAPI_MODEL=gpt-4.1   # an OpenAI model offered in Vapi's model list
   ```
4. **Import your Twilio number into Vapi** (Phone Numbers → Import Twilio).
   Leave its assistant **empty** and set its **Server URL** to
   `PUBLIC_API_URL/webhooks/vapi` with the credential from step 2.
5. In the dashboard, **Channels → Add channel → Phone**, enter the number and
   paste Vapi's **phone number id**.
6. Call the number. Vapi asks Aura for an assistant (`assistant-request`),
   speaks the agent's greeting in the chosen voice, calls Aura's tools during
   the call, and sends an `end-of-call-report` that appears in Calls and Inbox.

### Voices

The agent's voice is `voiceProvider` + `voiceId` (Agent page). The dashboard
lists a few Vapi voices; any provider and voice id Vapi supports can be stored
(for example ElevenLabs voices). Check the current list in your Vapi
dashboard. For a human feel: choose a conversational voice, keep the greeting
short, and let the channel style guide in `ai/prompt.ts` keep replies brief.

### Live transfer

Set **Transfer calls to** on the Agent page. The assistant then gets Vapi's
`transferCall` tool and puts the caller through to that number when a human
is needed. Without it, the AI creates a handover task instead.

### Outbound calls

Calls page → **New outbound call** (or `POST /api/calls/outbound`). The AI
calls the number from your phone channel with the purpose you give it. Use it
for service calls (reminders, follow-ups); marketing calls are regulated in
most countries.
