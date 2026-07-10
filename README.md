# NetNode — Connection Network + Points Rewards PWA

A mobile-first, installable PWA combining a LinkedIn-style **connection graph**
(degree-of-separation lookup) with a strict one-parent-per-user **reward tree**
where points decay by half at each level up. Points are a closed-loop virtual
currency — no cash value. Full product spec: [network-app-spec.md](network-app-spec.md).

## Stack

- **web/** — React 19 + Vite + TypeScript + Tailwind v4, `vite-plugin-pwa` (manifest + service worker)
- **server/** — Express + TypeScript, Prisma ORM, JWT auth
- **DB** — SQLite for local dev (no Postgres on this machine). To move to
  PostgreSQL: change `provider` in `server/prisma/schema.prisma` to
  `postgresql`, set `DATABASE_URL`, delete `server/prisma/migrations/`, and run
  `npx prisma migrate dev`. No model changes needed.

## Run it

```bash
npm install
cd server && npx prisma migrate dev && npm run db:seed && cd ..
npm run dev:server   # API on :3001
npm run dev:web      # PWA on :5173 (proxies /api)
```

Tests (28: decay math, cycle detection, switch handshake, forward-only points,
double-spend races, stock limits):

```bash
npm test
```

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
- Auto-approve release after 14 days is ON (`SWITCH_AUTO_RELEASE_ENABLED`) — confirm
- Limited-stock items show "sold out" (no waitlist)
- Admin/moderation tooling deferred (point values are DB rows, editable via SQL for now)
