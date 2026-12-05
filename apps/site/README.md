# Aura — 3D website (`@aura/site`)

The public marketing website for Aura, built with **Next.js 15**, **React 19**,
**TypeScript** and **React Three Fiber**. Its chatbot is connected to the Aura
platform, so visitors talk to the real AI agent, and the team can reply from
the dashboard.

## Run it

```bash
# from the repository root, with the API running (npm run dev:api)
cp apps/site/.env.example apps/site/.env.local   # defaults match the local demo
npm run dev:site                                 # http://localhost:3000
```

| Command (from root) | What it does |
| --- | --- |
| `npm run dev -w @aura/site` | Dev server with hot reload |
| `npm run build -w @aura/site` | Static site in `apps/site/out/` |
| `npm run build:preview -w @aura/site` | Static build with relative paths (sub-folder hosting) |
| `npm run start -w @aura/site` | Serves `out/` on port 3000 |

## Configuration (`.env.local`)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_AURA_API_URL` | Aura API base URL |
| `NEXT_PUBLIC_AURA_WIDGET_KEY` | Web chat channel key (Dashboard → Channels → Website chat) |
| `NEXT_PUBLIC_DASHBOARD_URL` | Target of "Log in" and "Start free" |
| `NEXT_PUBLIC_DEMO_BUSINESS_NAME` | Name shown in the chat header |

These are built into the browser bundle, so never put secret keys here.

## How the chatbot works

```
visitor ──► useChat (src/lib/chat/useChat.ts)
              │ POST /public/webchat/:key/sessions   start, visitor id kept in localStorage
              │ POST /public/webchat/:key/messages   AI reply (knowledge base + tools)
              │ GET  /public/webchat/:key/messages   polls every 3 s after a handover
              ▼
           Aura API ──► same AI agent, inbox, tasks and handover as every channel
```

- The floating "Ask us anything" widget and the "Talk to it yourself" section
  are separate conversations (two storage slots).
- After a handover, replies typed in the dashboard inbox appear in the site
  chat with a "Team" label.
- If the API can't be reached, the chat switches to scripted offline replies
  (`src/lib/chat/fallback.ts`) and says so in its header.
- Each reply makes the 3D core pulse (`scrollState.pulse`).

## How the 3D works

| File | Role |
| --- | --- |
| `components/scene/Scene.tsx` | Fixed `<Canvas>` behind the page: lights, fog, stars, bloom, vignette |
| `components/scene/SceneRig.tsx` | Moves the core and camera per section as you scroll (keyframes) and leans toward the mouse |
| `components/scene/AICore.tsx` | Distorted glowing sphere + wireframe shell; breathes and pulses on replies |
| `components/scene/ChannelOrbits.tsx` | One ring per channel with a labelled node; labels hide over the headline |
| `components/scene/DataStream.tsx` | Blue particles flowing in (incoming) and coral flowing out (outgoing) |
| `components/ScrollTracker.tsx` | Writes scroll progress, mouse and reduced-motion into `lib/scrollState.ts` |

The scene reads a plain mutable object (`scrollState`) inside `useFrame`
instead of React state, so scrolling never re-renders the page. Phones get
fewer particles, the pixel ratio is capped, and `prefers-reduced-motion`
stops all animation.

All page text lives in `src/lib/site.ts`.
