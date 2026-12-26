# Krikbuzz Live

A mobile-first, live cricket match centre built with Node.js, SQLite, WebSockets, and plain HTML/CSS/JavaScript.

Live site: https://krikbuzz-live-axyd.onrender.com

## Test logins

- Admin: admin@demo.com / cricket123
- Fan: fan@demo.com / cricket123

These accounts are created automatically when the server starts. You can also sign up with any email.

## Requirements

- Node.js 24 or newer
- npm
- Optional: Redis for multi-instance WebSocket fan-out
- Optional: an OpenAI-compatible LLM and Web Push VAPID keys for AI and push features

## Setup and run (Windows)

Open Command Prompt in this folder:

```cmd
npm install
npm test
npm start
```

Open http://localhost:3000. Keep the command window open while using the app. Press `Ctrl+C` to stop the server.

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

## Configuration (.env.example)

Copy `.env.example` to `.env` and set values as needed:

```cmd
copy .env.example .env
node --env-file=.env server.js
```

Set a long, random `SECRET`. The example file contains no usable API keys. Never commit `.env` or paste provider secrets into source code. If `SECRET` is unset, a random temporary key is generated at startup and existing login tokens stop working after a restart.

The account whose email matches `ADMIN_EMAIL` receives the admin role. All other accounts are fans. The server enforces the admin-only simulation endpoint.

## Feature status

Done and tested: sign up and login with fan and admin roles, live ball feed with sequence numbers, WebSocket fan-out and missed-ball replay, over predictions with a leaderboard, chat with a rate limit and moderation, AI commentary and "Ask the match" (with local fallbacks), innings summary, responsive mobile UI, offline scorecard.

Implemented but off by default and not tested on the live site: Redis scaling (needs `REDIS_URL`) and wicket push notifications (needs VAPID keys).

Not done: a real LLM key on the live site, and a shared database such as Postgres.

## AI usage log

I used Claude and GitHub Copilot to design and write most of the code and this documentation. I ran the app, the tests and the 50-client load test myself, and fixed problems as I found them.

## Optional AI

Set `LLM_URL`, `LLM_KEY`, and `LLM_MODEL` for an OpenAI-compatible chat-completions endpoint. Commentary prompts contain only the recorded delivery data and run asynchronously after the ball has been saved and sent. The app always creates immediate data-based fallback commentary if no provider is configured or available.

"Ask the match" uses code to calculate every number from stored balls. The model can only choose a supported topic; it never writes the answer or supplies numbers. Unsupported questions are refused. Chat moderation uses the configured model plus a local blocklist. Without an LLM key, the local safe behaviours stay active.

## Optional Redis scaling

Set `REDIS_URL` on every instance to the same Redis service. Redis pub/sub shares ball, commentary, chat and leaderboard events between WebSocket hubs. A renewable Redis lease picks one simulator instance, and admin simulation requests go to that leader.

All instances must use the same `SECRET` and the same persistent database. SQLite suits one host with a local disk, not separate hosts. For multiple machines, move to a shared database such as PostgreSQL first.

## Optional wicket push notifications

Generate VAPID keys with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` in `.env`. Never commit the private key. The fan must sign in and allow notifications. Push needs HTTPS in production.

## API and realtime contract

- `GET /api/health`
- `POST /api/auth/signup` and `POST /api/auth/login`
- `GET /api/matches`
- `GET /api/matches/demo/balls?since=<seq>`
- `GET /api/matches/demo/scorecard`
- `GET /api/matches/demo/leaderboard`
- `GET` and `POST /api/matches/demo/predictions`
- `GET` and `POST /api/matches/demo/chat`
- `POST /api/matches/demo/ask`
- Admin-only `POST /api/matches/demo/simulate`
- `WS /ws?matchId=demo&since=<seq>`

The server stores every delivery with an increasing sequence number. On reconnect, the socket replays every stored ball after `since`, in order, and subscribes the client in the same synchronous step. Every legal delivery counts towards the over; wides add a run without advancing the over. Run rate uses legal balls