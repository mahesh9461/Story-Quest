# StoryQuest Arena

**Voice-first learning for anyone.** Search any topic, get a clear visual breakdown, go hands-free with continuous voice mode, then prove what you learned with instant quizzes and XP.

> Live idea: *say “explore black holes” → hear the summary → say “test me” → earn XP.*

---

## Features

| Feature | What it does |
| --- | --- |
| **Smart topic search** | Exa-powered synthesis: TL;DR, key takeaways, sources, related concepts |
| **Concept map** | Interactive graph of related ideas (click to explore further) |
| **Study in depth** | Structured study guide with examples & misconceptions |
| **Career roadmap** | Progressive learning path from foundations → expertise |
| **Hands-free voice** | Continuous listen loop: search, stop/pause, quiz, navigate by voice |
| **Quiz challenge** | Instant MCQs grounded in what you just learned + XP |
| **Dashboard** | Streak, XP, accuracy trends, continue learning |
| **Guest-first auth** | Use without signup; optional Google sign-in keeps progress |

---

## Demo flow (60 seconds)

1. Open the app → **Start hands-free** (or press the voice toggle)
2. Say **“explore angular”** (or type it)
3. While it reads, say **“stop”** to pause
4. Say **“test me”** → answer with **A / B / C / D**
5. Open **Dashboard** to see XP and streak

---

## Tech stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** + **shadcn/ui** + **Motion**
- **MongoDB Atlas** (`mongodb` driver) + **Auth.js** (Google OAuth + guest cookie)
- **Exa AI** (search / quiz / deep-dive / roadmap) → **Gemini** fallback
- **ElevenLabs** TTS + browser Speech Synthesis fallback
- **Web Speech API** STT (Wispr Flow optional)
- **@xyflow/react** (concept maps) + **recharts** (dashboard)

---

## Architecture (short)

```
Browser (voice STT/TTS UI)
   │
   ├─ POST /api/search      → Exa (Gemini fallback)
   ├─ POST /api/quiz        → Exa / Gemini MCQs
   ├─ POST /api/deep-dive   → study guide
   ├─ POST /api/roadmap     → career path
   ├─ POST /api/tts         → ElevenLabs
   └─ Auth.js + MongoDB     → guest / Google identity + XP
```

- **No login wall:** `sqa_guest` cookie identifies anonymous learners
- **Graceful degradation:** missing Mongo / Exa / ElevenLabs still runs with fallbacks
- **Voice pipeline:** transcript helpers in `src/lib/voice/transcript.ts` (unit-tested)

---

## Prerequisites

- **Node.js 20+** (repo includes `.nvmrc` → `22`)
- MongoDB Atlas cluster (optional for local browse of curated topics)
- API keys (see table below)

---

## Setup

```bash
git clone https://github.com/mahesh9461/Story-Quest.git
cd Story-Quest
nvm use        # or install Node 20+
npm install
cp .env.example .env.local
```

Fill `.env.local`:

| Variable | Where to get it |
| --- | --- |
| `MONGODB_URI` / `MONGODB_DB` | [MongoDB Atlas](https://www.mongodb.com/atlas) |
| `AUTH_SECRET` | `npx auth secret` |
| `AUTH_GOOGLE_ID` / `AUTH_GOOGLE_SECRET` | Google Cloud → OAuth Web client |
| `EXA_API_KEY` | [dashboard.exa.ai](https://dashboard.exa.ai) |
| `EXA_API_KEY_FALLBACK` | Optional second Exa key |
| `GEMINI_API_KEY` | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |
| `ELEVENLABS_API_KEY` / `ELEVENLABS_VOICE_ID` | Optional TTS |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` |

Google OAuth redirect URI:

```text
http://localhost:3000/api/auth/callback/google
```

Seed topics (optional):

```bash
npm run db:seed
```

Run:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Dev server (Turbopack) |
| `npm run build` | Production build |
| `npm run start` | Serve production build |
| `npm run lint` | ESLint |
| `npm run test:voice` | Voice transcript unit tests |
| `npm run db:seed` | Seed curated topics + indexes |

---

## Project structure

```text
src/
  app/                 # App Router pages + API routes
  components/
    search/            # Explore UI, concept map, roadmap, deep-dive
    quiz/              # Quiz runner
    voice/             # Hands-free provider, mic, listen, status
    dashboard/         # XP / streak charts
  lib/
    exa.ts             # Exa search / quiz / deep-dive / roadmap
    gemini.ts          # Gemini fallbacks
    voice/transcript.ts# Voice timing, echo filter, topic extract
  auth.ts              # Auth.js config
```

---

## Voice commands (hands-free)

| Say… | Does… |
| --- | --- |
| `explore <topic>` | Search that topic |
| `stop` / `pause` | Pause narration |
| `test me` / `quiz me` | Start a quiz |
| `A` `B` `C` `D` | Answer quiz |
| `study in depth` | Open deep guide |
| `dashboard` / `home` | Navigate |
| `goodbye` | Turn off voice mode |

---

## RAG (quiz grounding)

Quizzes use **retrieval-augmented generation**:

1. **Retrieve** — rank the sources from your last search (`src/lib/rag.ts`)
2. **Augment** — build a passages block (TL;DR + top source chunks)
3. **Generate** — write MCQs from those passages (`POST /api/quiz`, header `x-quiz-rag: 1`)

This keeps questions aligned with what you just read, and avoids a second web crawl when Gemini is available.

---

## Roadmap status

- [x] Landing + theme
- [x] MongoDB + Auth.js (Google + guest)
- [x] Exa search + visual results
- [x] Trending topics + categories
- [x] Voice STT/TTS + hands-free loop
- [x] Quiz + XP
- [x] Dashboard
- [x] Study-in-depth + career roadmap
- [x] Voice reliability (stop/pause, split “explore” + topic)

---

## License

Private coursework / hackathon project unless otherwise noted. See repository settings for visibility.

---

Built for accessible, curiosity-driven learning — keyboard optional.
