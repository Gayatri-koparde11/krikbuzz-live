# Architecture: Krikbuzz Live

## Diagram

```
 Browser (mobile-first page)
   |  HTTPS REST: auth, predictions, chat, ask, leaderboard, balls
   |  WebSocket /ws?matchId=demo&since=<seq>
   v
 Node.js server (server.js)
   |-- Auth: scrypt passwords, signed tokens, roles checked on the server
   |-- Ball simulator: one ball every 2.5 s, loops forever (match id "demo")
   |-- WebSocket hub: sends each ball to every connected fan
   |-- Predictions: lock, scoring, leaderboard
   |-- Chat: rate limit, moderation
   |-- AI helper: commentary, moderation, question topic, innings summary
   v
 SQLite database (users, balls, preds, chat)
   AI provider (any OpenAI-compatible API), called with a 4 s timeout
```

## Data model

| Table | Columns | Notes |
|---|---|---|
| users | id, email (unique), name, hash, role | role is `fan` or `admin` |
| balls | seq (primary key), data (JSON) | seq increases by 1 and never repeats |
| preds | uid, innings, over, bucket, points | unique on (uid, innings, over), so no double predictions |
| chat | id, name, text | last 30 messages are sent to new fans |

A ball's JSON holds innings, over, ball, batter, bowler, runs, extra, wicket, commentary and the running score. Overs and run rate count legal balls only (wides do not count).

## How the key requirements work

- **Reconnect:** the client sends the last `seq` it saw. The server sends every ball after it, in order, and then adds the client to the live list in the same synchronous step, so no ball can slip in between.
- **Realtime:** each ball is sent once to every open socket as soon as it is saved. A local test with 50 clients showed every ball reaching all 50 within a few milliseconds.
- **Predictions:** only the next unstarted over is open. When it starts, the server refuses new predictions. After the over, the server gives 10 points for the right bucket and 3 for an adjacent one.
- **Roles:** `simulate` checks the role in the database on every call.
- **Commentary:** the ball is saved and sent first. The AI line is written afterwards from the ball data only, then sent as a second message, so a slow AI never blocks the feed.
- **Ask the match:** the AI may only choose a topic (top scorer, run rate and so on). The numbers come from code reading the stored balls. Anything else is refused.
- **Moderation:** a word filter plus an AI check. Abuse gets HTTP 422.

## Trade-offs and what breaks first at 100,000 fans

1. **One server process** sends every ball to every socket, so its CPU and network break first. Fix: run many hub instances, connect them with Redis pub/sub, and put them behind a load balancer.
2. **SQLite is a local file.** Fix: move to Postgres, and keep the latest balls in memory or Redis for fast replay.# Architecture: Krikbuzz Live

## Diagram

```
 Browser (mobile-first page, service worker)
   |  HTTPS REST: auth, predictions, chat, ask, leaderboard, balls, scorecard
   |  WebSocket /ws?matchId=demo&since=<seq>
   v
 Node.js server (server.js)
   |-- Auth: scrypt passwords, signed tokens, roles checked on the server
   |-- Ball simulator: one ball every 2.5 s, loops forever (match id "demo")
   |-- WebSocket hub: sends each ball to every connected fan
   |-- Predictions: lock, scoring, leaderboard
   |-- Chat: rate limit, moderation
   |-- AI helper: commentary, moderation, question topic, innings summary
   |-- Optional: Redis pub/sub and simulator lease, web push for wickets
   v
 SQLite database (users, balls, predictions, chat)
 AI provider (any OpenAI-compatible API), called with a timeout
```

## Data model

| Table | Columns | Notes |
|---|---|---|
| users | id, email (unique), name, hash, role | role is fan or admin |
| balls | seq (primary key), data (JSON) | seq increases by 1 and never repeats |
| predictions | user, innings, over, bucket, points | unique per user and over, so no double predictions |
| chat | id, name, text | recent messages are sent to new fans |

A ball's JSON holds innings, over, ball, batter, bowler, runs, extra, wicket, commentary and the running score. Overs and run rate count legal balls only (wides do not count).

## How the key requirements work

- **Reconnect:** the client sends the last seq it saw. The server sends every ball after it, in order, and then adds the client to the live list in the same synchronous step, so no ball can slip in between.
- **Realtime:** each ball is saved first, then sent once to every open socket. A local test with 50 clients checks that every ball reaches all of them within 1 second.
- **Predictions:** only the next unstarted over is open. When it starts, new predictions are refused. After the over, the server gives 10 points for the right bucket and 3 for an adjacent one.
- **Roles:** the simulate endpoint checks the user's role on the server every time.
- **Commentary:** the ball is saved and sent first. The AI line is written afterwards from the ball data only, so a slow AI never blocks the live feed.
- **Ask the match:** the AI may only choose a topic. The numbers come from code reading the stored balls. Anything else is refused.
- **Moderation:** a word filter plus an AI check. Abuse gets HTTP 422. Chat is limited to 5 messages per 10 seconds.

## Optional features (off by default)

- **Redis:** with REDIS_URL set, Redis pub/sub shares events between several hub instances, and a renewable lease picks one simulator instance.
- **Wicket push notifications:** need VAPID keys and a signed-in fan who allowed notifications.
- **Offline scorecard:** the service worker caches the app and the latest scorecard.

These were tested locally only, not on the live deployment.

## Trade-offs and what breaks first at 100,000 fans

1. **One Node process** sends every ball to every socket, so CPU and network break first. Fix: many hub instances behind a load balancer, sharing events through Redis.
2. **SQLite is a local file**, so separate machines cannot share it. Fix: move to PostgreSQL, and keep recent balls in memory or Redis for fast replay.
3. **AI calls:** one call per ball would hit provider limits. Fix: queue, batch or cache them. The feed already works without them.
4. **Slow clients** can cause WebSocket backpressure. Fix: drop or batch updates for them.
5. **The simulator** must run on only one instance, or balls would be doubled. This is why the Redis lease exists.
3. **Rate limits are in memory** and are per instance. Fix: store them in Redis.
4. **AI calls:** one call per ball would hit provider limits at scale. Fix: batch or cache commentary, and use a queue.
5. **One simulator** must run on only one instance, otherwise balls would be doubled.

## Not built

Redis scaling, wicket push notifications, and a full offline mode.
