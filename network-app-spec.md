# Project: Connection Network + Points Rewards Platform (PWA)

## 1. Project Overview

Build a **Progressive Web App (PWA)** — installable on both **Android and iOS** via "Add to Home Screen" — for a social networking platform with two connected but distinct systems:

1. **Connection Graph** — tracks how people are connected (degree of separation, e.g., 1st/2nd/3rd connections), similar to LinkedIn.
2. **Reward Tree** — a strict one-parent-per-user tree where a "parent" earns decaying points (half of each level below) whenever their "children" (and descendants) take point-earning actions. No real money is involved — only in-app points redeemable for digital goods (stickers, shout-outs, premium features, premium content).

This is explicitly **not an MLM / financial product** — no money, no cash-out, no monetary value assigned to points. Points are a closed-loop virtual currency.

Build this as a **mobile-first responsive PWA** (works great on iOS Safari and Android Chrome, installable as a home-screen app) rather than native apps — this is the "first" version. Native wrapping (Capacitor/React Native) may come later, so keep business logic decoupled from UI where practical.

---

## 2. Core Concepts & Rules (already decided — implement exactly as specified)

### 2.1 Connection Graph
- Users can connect with other users (mutual, request/accept model — like LinkedIn's connection requests).
- The connection graph is a **general undirected graph**, separate from the reward tree.
- Feature: show "degree of connection" between the current user and any other user (1st = direct connection, 2nd = connected through one mutual, 3rd = through two, etc.) — implement via BFS shortest path on the connection graph, capped at a reasonable depth (e.g., stop at 4th+ and just show "4+" beyond that for performance).

### 2.2 Reward Tree (Parent/Child)
- Each user has **exactly one parent** at any point in time (who "introduced"/sponsors them for reward purposes). This is separate from the connection graph.
- A user can introduce/invite multiple other users as their children — fan-out is unlimited.
- **No parent at signup is mandatory** unless invited via a specific parent's invite link/code — if a user signs up organically with no invite code, they have no parent (root node).

### 2.3 Point Flow / Decay Logic
- When a user performs a point-earning action (defined in section 2.5), they earn `N` points outright.
- Their parent earns `N / 2`.
- The parent's parent earns `N / 4`.
- Continue halving up the tree.
- **Decay floor**: stop propagating once the fractional amount would round to less than 1 point (or define a hard cutoff, e.g., max 10 levels up — implement both as configurable constants, default to "stop below 1 point").
- All point calculations should use integer math with clear, documented rounding rules (e.g., round down / floor at each level) to avoid floating point drift. Store a config constant `MIN_PROPAGATION_POINTS = 1` and `MAX_PROPAGATION_DEPTH = 10`.

### 2.4 Parent Switching (Mutual Consent Handshake)
This is the most important custom business logic — implement carefully as a **state machine**:

- A parent-switch is only allowed via mutual, explicit 3-way agreement:
  1. **Initiate**: Child (or prospective new parent) sends a "switch request" naming: current parent, child, new parent.
  2. **Release**: Current parent must explicitly approve releasing the child. (Optional safeguard: if current parent doesn't respond within a configurable timeout, e.g. 14 days, auto-approve release — implement as a toggleable setting.)
  3. **Accept**: New parent must explicitly accept taking on the child.
  4. Only when **both** release and accept are confirmed does the switch commit.
- **Cycle prevention**: before committing, walk up the new parent's chain to confirm the child does not appear anywhere in it (which would create a loop). Reject the switch if a cycle would form.
- **Forward-only points**: points already earned/propagated under the old parent relationship are never retroactively moved. Only future point-earning actions (after the switch commits) flow to the new parent chain.
- **Audit trail**: log every switch request with timestamps for requested/released/accepted/rejected/expired, and by whom. Make this visible to both parties (and viewable in a "history" screen).
- Pending switch state should be clearly shown to all 3 parties (child, old parent, new parent) with actionable buttons (Approve / Reject).
- While a switch is pending, the OLD parent relationship remains fully active for point purposes.

### 2.5 Point-Earning Actions (define initial set, make extensible)
Design a `PointAction` system/table so new action types can be added without schema changes. Initial set to implement:
- Creating a piece of content (video/product/post) — fixed point value
- Content getting engagement (views/likes) past a threshold — fixed point value per threshold crossed
- Successfully inviting a new user who completes signup — fixed point value
- Daily/weekly active-use streaks — fixed point value
(Exact point values should be configurable via an admin-editable config table, not hardcoded.)

### 2.6 Points Redemption (Digital Goods Only)
- Points can be spent (never converted to cash) on:
  - Stickers / cosmetic profile items
  - "Shout-outs" (e.g., featured/pinned visibility for a post or profile, for a limited time)
  - Premium features (e.g., advanced analytics on your network, extra customization)
  - Premium content (unlockable exclusive content)
- Build a simple internal "store" with a catalog table (item, point cost, type, stock/availability if limited, active/inactive).
- All redemptions should debit points atomically (use DB transactions) to prevent double-spending race conditions.

---

## 3. Data Model (starting point — refine as needed)

```
users
  id, name, email, password_hash, avatar_url, created_at, points_balance

connections
  id, user_a_id, user_b_id, status (pending/accepted/blocked), created_at

parent_relationships   -- current active parent, one row per user max
  id, child_id (unique), parent_id (nullable for root), established_at

parent_history          -- append-only audit log
  id, child_id, old_parent_id, new_parent_id, event_type (initiated/released/accepted/rejected/expired/committed), actor_id, created_at

switch_requests
  id, child_id, current_parent_id, new_parent_id, status (pending_release/pending_accept/committed/rejected/expired), created_at, resolved_at

point_actions            -- config table of action types + point values
  id, action_key, label, point_value, active

point_transactions       -- append-only ledger, every credit
  id, user_id, action_id, points_earned, source_user_id (who triggered it), depth_from_source, related_action_id, created_at

point_balances (or derived from ledger sum — decide: real-time sum vs cached balance + reconciliation job)

store_items
  id, name, description, point_cost, item_type (sticker/shoutout/feature/content), stock (nullable = unlimited), active

redemptions
  id, user_id, store_item_id, points_spent, created_at, status
```

Use an **append-only ledger** (`point_transactions`) as the source of truth for points, not just a mutable balance column — this makes auditing, disputes, and debugging vastly easier. Cache `points_balance` on `users` for fast reads, but reconcile it from the ledger.

---

## 4. Tech Stack Recommendation (adjust if you have preferences, otherwise use this)

- **Frontend**: React + Vite, TypeScript, Tailwind CSS. Configure as an installable PWA (web manifest + service worker) so it can be added to home screen on both iOS Safari and Android Chrome.
- **Backend**: Node.js + Express (or Fastify), TypeScript.
- **Database**: PostgreSQL (needed for transactional integrity on the points ledger and relational graph queries).
- **ORM**: Prisma (good TypeScript DX, migrations).
- **Auth**: Email/password + JWT sessions to start; leave room for OAuth later.
- **Graph queries**: implement BFS in application code for connection-degree lookups initially (don't over-engineer with a graph DB yet — Postgres recursive CTEs or app-level BFS is fine at this stage).
- **Realtime (optional, phase 2)**: WebSockets or polling for switch-request notifications.

---

## 5. Screens / Pages to Build (MVP scope)

1. **Sign up / Login** (supports invite-code-based signup to auto-set parent)
2. **Home/Feed** — see content from connections
3. **Profile** — own points balance, own parent (with a "request switch" action), list of direct children
4. **Network view** — search a user, show degree of connection, show connect/request button
5. **My Network Tree (visual)** — show your children (direct + a few levels down) and points flowing from them; simple tree/graph visualization
6. **Switch Requests** — pending requests (as child/current parent/new parent), approve/reject actions, history log
7. **Store** — browse redeemable items, redeem with points, see redemption history
8. **Points Ledger** — transaction history (earned + spent), filterable

---

## 6. Build Instructions for Claude Code

- Set up the project scaffold first (frontend + backend + Prisma schema) before writing feature logic.
- Implement the **point propagation logic and parent-switch state machine as isolated, well-tested backend modules/functions** — write unit tests for: decay math at various depths, cycle detection on switch, forward-only point preservation across a switch, and race conditions on redemption (double-spend prevention).
- Implement the **PWA manifest + service worker** early so installability on iOS/Android can be verified throughout development, not bolted on at the end.
- Use database transactions for any operation that touches the points ledger or balance.
- Prioritize correctness of the reward-tree and switch-handshake logic over UI polish in the first pass — these are the parts unique to this product and hardest to retrofit.
- After the MVP works end-to-end (signup with invite → tree forms → actions earn points → propagation happens → switch handshake works → redemption works), iterate on UI/UX and the network visualization.

---

## 7. Open Questions to Resolve Before/During Build (flag these back to the user, don't silently assume)
- Exact point values per action (placeholder config for now, confirm real numbers later)
- Whether the auto-approve-release-after-timeout safeguard is wanted, and what timeout
- Whether store items with limited stock need a queue/waitlist or just "sold out"
- Whether admin/moderation tooling is needed in this MVP or a later phase
