# Krikbuzz Live

A mobile-first, live cricket match centre built with Node.js, SQLite, WebSockets, and plain HTML/CSS/JavaScript.

## Requirements

- Node.js 24 or newer
- npm
- Optional: Redis for multi-instance WebSocket fan-out
- Optional: an OpenAI-compatible LLM and Web Push VAPID keys for AI and push features

## Run on Windows

Open Command Prompt in this folder:

```cmd
npm install
npm test
npm start
```

Open [http://localhost:3000](http://localhost:3000). Keep the command window open while using the app. Press `Ctrl+C` to stop the server.

Run the 50-client WebSocket check while the server is running:

```cmd
npm run loadtest
```

To choose a different endpoint or number of clients:

```cmd
set BASE_URL=http://localhost:3000
set CLIENTS=50
npm run loadtest
```

## Configuration

Copy `.env.example` to `.env` and set values as needed. Start with:

```cmd
copy .env.example .env
node --env-file=.env server.js
```

Set a long, random `SECRET` that is the same on every server instance. The example file contains no usable API keys. Never commit `.env` or paste provider secrets into source code. If `SECRET` is unset, a random temporary key is generated at startup and existing login tokens will stop working after a restart.

The account whose email matches `ADMIN_EMAIL` receives the admin role at signup. All other accounts are fans. The server enforces the admin-only simulation endpoint.

### Optional AI

Set `LLM_URL`, `LLM_KEY`, and `LLM_MODEL` for an OpenAI-compatible chat-completions endpoint. Commentary prompts contain only the recorded delivery data and run asynchronously after the ball has been persisted and broadcast. The app always creates immediate data-based fallback commentary if no provider is configured or available.

Ask the match uses code to calculate every numeric answer from stored balls. The model can only classify a question into a supported topic; it never writes the answer or supplies numbers. Unsupported questions are refused. Chat moderation uses the configured model plus a local blocklist fallback. Without an LLM key, AI classification/moderation is not available, but the safe local behaviors remain active.

### Optional Redis scaling

Set `REDIS_URL` on both instances to the same Redis service. Redis Pub/Sub fans out ball, commentary, chat, and leaderboard events between WebSocket hubs. A renewable Redis lease elects one simulator instance; admin simulation requests are routed to that leader.

All instances must use the same `SECRET` and the same persistent database. SQLite is suitable for a shared local disk on one host, not separate hosts. For multiple machines, replace SQLite with a shared database such as PostgreSQL before deploying; Redis alone does not replicate account or match storage.

### Optional wicket push notifications

Generate VAPID keys with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in `.env`. Never commit the private key. The user must sign in and grant notification permission. Push requires HTTPS in production; localhost is accepted by browsers for development.

## API and realtime contract

- `GET /api/health`
- `POST /api/auth/signup` and `POST /api/auth/login`
- `GET /api/matches`
- `GET /api/matches/demo/balls?since=<seq>`
- `GET /api/matches/demo/scorecard` (current innings plus recent balls, used by the dashboard)
- `GET /api/matches/demo/leaderboard`
- `GET` and `POST /api/matches/demo/predictions`
- `GET` and `POST /api/matches/demo/chat`
- `POST /api/matches/demo/ask`
- Admin-only `POST /api/matches/demo/simulate`
- `WS /ws?matchId=demo&since=<seq>`

The server stores every delivery with an increasing sequence number. On reconnect, the socket replays every stored ball after `since` in order and subscribes the client before another JavaScript event can interleave. Every legal delivery increments the legal-ball count; wides add a run without advancing the over. Run rate uses legal balls only.

Prediction windows open for the next unstarted over. A database uniqueness constraint enforces one prediction per fan per over. The exact bucket earns 10 points, an adjacent bucket earns 3, and the remaining bucket earns 0.

Chat is limited to five messages per user per 10 seconds. Abusive messages are rejected with HTTP 422. Unsupported match questions are refused rather than answered with invented statistics.

## PWA and accessibility

The app has a stadium-themed responsive layout, scorecards, live ball feed, four/six/wicket animations, reduced-motion support, keyboard focus states, and screen-reader status updates. Its service worker caches the app shell and the latest full scorecard response for offline viewing. Wicket notifications are opt-in.

## Tests and operational notes

`npm test` runs pure scoring unit tests and API/WebSocket contract tests. `npm run loadtest` connects 50 clients and reports whether all receive the same live ball within a 1-second fan-out spread on the local server.

At very high scale, one Node process and local SQLite are the first bottlenecks. Redis shares WebSocket events and elects the simulator, but production multi-host deployments should also use a shared database and monitor Redis, database, WebSocket backpressure, and provider limits.
