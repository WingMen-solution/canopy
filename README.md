# NetNode — Connection Network + Points Rewards PWA

A mobile-first, installable PWA combining a LinkedIn-style **connection graph**
(degree-of-separation lookup) with a strict one-parent-per-user **reward tree**
where points decay by half at each level up. Points are a closed-loop virtual
currency — no cash value. Full product spec: [network-app-spec.md](network-app-spec.md).

## Stack

- **web/** — React 19 + Vite + TypeScript + Tailwind v4, `vite-plugin-pwa` (manifest + service worker)
- **server/** — Express + TypeScript, Prisma ORM (mongodb connector), JWT auth
- **DB** — MongoDB 8.0, vendored into the gitignored `.mongo/` directory and run
  as a **single-node replica set** (`rs0`) — required because the points ledger
  and switch state machine use multi-document transactions.
  `server/scripts/mongo.ts` starts mongod and auto-initiates the replica set.
  IDs are cuid strings in `_id`, so the schema stays storage-agnostic.

## Run it

First time only — fetch the MongoDB binary (no system install needed):

```bash
mkdir -p .mongo && curl -fsSL https://fastdl.mongodb.org/osx/mongodb-macos-arm64-8.0.12.tgz \
  | tar xz -C .mongo && mv .mongo/mongodb-macos-* .mongo/dist
```

Then:

```bash
npm install
npm run db:start --workspace=server              # MongoDB replica set on :27017
cd server && npm run db:push && npm run db:seed && cd ..
npm run dev:server                               # API on :3001
npm run dev:web                                  # PWA on :5173 (proxies /api)
```

Tests (28: decay math, cycle detection, switch handshake, forward-only points,
double-spend races, stock limits):

```bash
npm test
```

## Deploying to Vercel

The repo is Vercel-ready: the PWA deploys as static files and the whole
Express API runs as one serverless function.

- `server/src/app.ts` — the Express app (shared)
- `server/src/index.ts` — local entrypoint (`listen` + hourly sweep timer)
- `api/index.ts` — Vercel entrypoint; `vercel.json` rewrites `/api/*` to it
- `api/cron/sweep.ts` — stale-switch sweep, run by Vercel Cron (daily 03:00 UTC)

Steps:

1. Create a free MongoDB Atlas cluster (M0) — Vercel doesn't host databases,
   and Atlas is a replica set out of the box, which the transactions require.
2. Import the repo at vercel.com (or `npx vercel`). Build settings come from
   `vercel.json`; no framework preset needed.
3. Set project env vars: `DATABASE_URL` (Atlas connection string with a db
   name, e.g. `...mongodb.net/netnode?retryWrites=true&w=majority`),
   `JWT_SECRET` (long random string), and optionally `CRON_SECRET` to lock the
   cron endpoint.
4. Seed once against Atlas:
   `cd server && DATABASE_URL="<atlas-url>" npx prisma db push && DATABASE_URL="<atlas-url>" npm run db:seed`

Local development is unchanged (local MongoDB, `npm run dev:server` +
`npm run dev:web`) — the Vercel files are thin adapters around the same app.

## Where the important logic lives

| Concern | File |
| --- | --- |
| Point decay + cycle detection (pure) | `server/src/core/points.ts` |
| Award/propagate + atomic redemption | `server/src/services/pointsService.ts` |
| Parent-switch state machine | `server/src/services/switchService.ts` |
| BFS degree of connection | `server/src/services/connectionService.ts` |
| Business toggles (auto-release, timeout) | `server/src/config.ts` |
| Point values + store catalog seed | `server/prisma/seed.ts` |

Key invariants:

- `point_transactions` is an **append-only ledger** and the source of truth;
  `users.pointsBalance` is a cache (`reconcileBalance` recomputes it).
- Propagation: floor-halving per level, stops below 1 point or 10 levels
  (`MIN_PROPAGATION_POINTS`, `MAX_PROPAGATION_DEPTH`).
- Parent switches commit only after **release** (current parent) + **accept**
  (new parent); cycle-checked at initiate and again at commit; points are
  forward-only across a switch; every step is audited in `parent_history`.
- Redemptions debit via conditional update inside a transaction — concurrent
  double-spends lose.

## Open items (spec §7 — need product decisions)

- Real point values per action (placeholders live in the seed)
- Production MongoDB: point `DATABASE_URL` at a managed replica set (e.g. Atlas)
  — transactions require one; a standalone mongod will not work
- Auto-approve release after 14 days is ON (`SWITCH_AUTO_RELEASE_ENABLED`) — confirm
- Limited-stock items show "sold out" (no waitlist)
- Admin/moderation tooling deferred (point values are DB rows, editable via SQL for now)
