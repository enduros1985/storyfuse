# StoryFuse 95

A fast, funny, anonymous multiplayer story-writing party game styled as a late-90s **Windows 95 desktop** (`StoryFuse.exe`).

- **Live Web App:** https://storyfuse-419452471201.us-east1.run.app
- **No sign-in required** — host a room in one click and share the 6-character code or direct `?room=CODE` invite link.
- **Optional Discord username auto-fill** — automatically populates usernames for players logged into Discord (both via Discord Activity iframe SDK and optional web OAuth2).

## Features

- **Up to 6 players** per room (plus spectators who can vote!)
- **Fill empty seats with AI bots** — click **`+ Add bot`** in any live lobby (or play **Vs AI bots** solo) with 5 witty retro bots (`VEX-88`, `GLITCH.EXE`, `TAPE-04`, `COMET-K`, `CLIPPY-99`)
- **25 random witty opening prompts** across `SCI-FI`, `NOIR`, `WEIRD`, `COZY`, and `HORROR` (fresh starter every game)
- **Fast party pacing:**
  - **20s writing timer** (max 140 chars, end with `.`, `!`, or `?`) — miss the buzzer: **-1 pt**
  - **30s voting timer** (anonymous, no self-voting) — skip voting: **-1 pt**
  - **60s results timer** — automatically pushes to the next round (or host can click early)
  - Floating bottom-right Windows 95 clock widget stays visible while typing and voting
- **`tiebreaker.exe` roulette:** Strictly one winning sentence advances per round; ties spin an animated roulette dialog
- **Always-visible `chat.exe`:** Open-chaos room chat synced in real time over SSE (with occasional bot banter)
- **True server-side anonymity:** Author names/IDs are withheld by `server.js` until the final reveal
- **Host `nickname.exe` prompt:** Clean Windows 95 nickname dialog when hosting a room

## Local Development

```bash
npm install
npm run build
npm start
```

Server runs at `http://localhost:8080`. For Vite hot-reload during UI edits, run `npm run dev`.

## Enabling Discord Username Auto-Population (Optional)

Zero-login guest play works out of the box. To automatically populate Discord usernames for players who are logged into Discord, set these environment variables on your server (see `.env.example`):

```text
DISCORD_CLIENT_ID=<your-discord-app-id>
DISCORD_CLIENT_SECRET=<your-discord-client-secret>
DISCORD_REDIRECT_URI=<public-url>/auth/discord/callback
SESSION_SECRET=<random-32-char-secret>
```

- **Web OAuth2:** Players see an optional **Use Discord name** button in the top bar that populates their Discord display name (`identify` scope) into rooms, invites, and chat.
- **Discord Activity:** When launched inside a Discord Activity iframe (`frame_id` + `instance_id`), the client automatically initializes `@discord/embedded-app-sdk`, exchanges the code via `POST /api/token`, and fills in their Discord username.

## Project Structure

- `server.js` — Express server serving `dist/`, real-time SSE multiplayer rooms, server-side bot engine, chat, and optional Discord OAuth2 / Activity token exchange
- `src/App.tsx` — StoryFuse 95 UI (Home, Live Rooms, Vs AI Bots, Host `nickname.exe` dialog)
- `src/game.ts` — Pure game rules, constants (`MAX_PLAYERS = 6`, `TURN_SECONDS = 20`, `VOTE_SECONDS = 30`, `RESULTS_SECONDS = 60`), tie-breaker, scoring
- `src/aiBot.ts` — Built-in witty AI bots for Vs AI Bots mode
- `src/prompts.ts` — 25 witty starter prompts + `pickFreshPrompt()`
- `src/liveRooms.ts` — Client API & SSE helper for live rooms and chat
- `src/discordUser.ts` — Optional Discord Activity SDK + OAuth2 profile auto-fill helper
- `src/components/ChatBox.tsx` — Always-visible Windows 95 `chat.exe` panel
- `src/components/DialTimer.tsx` — Floating bottom-right countdown clock
- `src/components/TieBreakerModal.tsx` — `tiebreaker.exe` roulette animation
- `src/components/SignalBackdrop.tsx` — Windows 95 teal desktop & icons
- `src/sound.ts` — Zero-dependency late-90s Web Audio chimes
