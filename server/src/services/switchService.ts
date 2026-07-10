import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db.js";
import { wouldCreateCycle } from "../core/points.js";
import { SWITCH_AUTO_RELEASE_ENABLED, SWITCH_RELEASE_TIMEOUT_DAYS } from "../config.js";

// Parent-switch state machine (spec §2.4).
//
//   pending_release --release--> pending_accept --accept--> committed
//        |                            |
//        +--------- reject/expire ----+---> rejected | expired
//
// A child with no current parent skips straight to pending_accept.
// The old parent relationship stays active for points until commit.

type Tx = Prisma.TransactionClient;

const PENDING_STATUSES = ["pending_release", "pending_accept"] as const;

async function assertNoCycle(tx: Tx, childId: string, newParentId: string) {
  // Load the full parent map once; trees are shallow but this avoids N queries.
  const rels = await tx.parentRelationship.findMany({ select: { childId: true, parentId: true } });
  const map = new Map(rels.map((r) => [r.childId, r.parentId]));
  if (wouldCreateCycle(childId, newParentId, (id) => map.get(id) ?? null)) {
    throw new Error("Switch rejected: would create a cycle in the reward tree");
  }
}

function audit(
  tx: Tx,
  data: {
    childId: string;
    oldParentId: string | null;
    newParentId: string | null;
    eventType: string;
    actorId: string;
  },
) {
  return tx.parentHistory.create({ data });
}

/**
 * Step 1 — Initiate. Actor must be the child or the prospective new parent.
 */
export async function initiateSwitch(
  params: { actorId: string; childId: string; newParentId: string },
  client: PrismaClient = prisma,
) {
  const { actorId, childId, newParentId } = params;
  if (actorId !== childId && actorId !== newParentId) {
    throw new Error("Only the child or the prospective new parent can initiate a switch");
  }
  if (childId === newParentId) throw new Error("Cannot become your own parent");

  return client.$transaction(async (tx) => {
    const newParent = await tx.user.findUnique({ where: { id: newParentId } });
    if (!newParent) throw new Error("New parent not found");

    const rel = await tx.parentRelationship.findUnique({ where: { childId } });
    const currentParentId = rel?.parentId ?? null;
    if (currentParentId === newParentId) throw new Error("Already the current parent");

    const existing = await tx.switchRequest.findFirst({
      where: { childId, status: { in: [...PENDING_STATUSES] } },
    });
    if (existing) throw new Error("A switch request is already pending for this child");

    await assertNoCycle(tx, childId, newParentId);

    // No current parent -> nothing to release; go straight to the accept step.
    const status = currentParentId ? "pending_release" : "pending_accept";
    const request = await tx.switchRequest.create({
      data: { childId, currentParentId, newParentId, status },
    });
    await audit(tx, {
      childId,
      oldParentId: currentParentId,
      newParentId,
      eventType: "initiated",
      actorId,
    });
    return request;
  });
}

/**
 * Step 2 — Release. Only the current parent may approve releasing the child.
 */
export async function releaseChild(
  params: { actorId: string; requestId: string },
  client: PrismaClient = prisma,
) {
  return client.$transaction(async (tx) => {
    const request = await tx.switchRequest.findUnique({ where: { id: params.requestId } });
    if (!request) throw new Error("Request not found");
    if (request.status !== "pending_release") throw new Error(`Cannot release from status ${request.status}`);
    if (request.currentParentId !== params.actorId) {
      throw new Error("Only the current parent can release");
    }

    const updated = await tx.switchRequest.update({
      where: { id: request.id },
      data: { status: "pending_accept", releasedAt: new Date() },
    });
    await audit(tx, {
      childId: request.childId,
      oldParentId: request.currentParentId,
      newParentId: request.newParentId,
      eventType: "released",
      actorId: params.actorId,
    });
    return updated;
  });
}

/**
 * Step 3 — Accept & commit. Only the new parent may accept. Cycle safety is
 * re-checked at commit time (the tree may have changed since initiation).
 * Points already propagated are untouched — future earns follow the new chain
 * because propagation always reads the live ParentRelationship (forward-only).
 */
export async function acceptChild(
  params: { actorId: string; requestId: string },
  client: PrismaClient = prisma,
) {
  return client.$transaction(async (tx) => {
    const request = await tx.switchRequest.findUnique({ where: { id: params.requestId } });
    if (!request) throw new Error("Request not found");
    if (request.status !== "pending_accept") throw new Error(`Cannot accept from status ${request.status}`);
    if (request.newParentId !== params.actorId) {
      throw new Error("Only the new parent can accept");
    }

    await assertNoCycle(tx, request.childId, request.newParentId);

    await tx.parentRelationship.upsert({
      where: { childId: request.childId },
      update: { parentId: request.newParentId, establishedAt: new Date() },
      create: { childId: request.childId, parentId: request.newParentId },
    });
    const updated = await tx.switchRequest.update({
      where: { id: request.id },
      data: { status: "committed", acceptedAt: new Date(), resolvedAt: new Date() },
    });
    await audit(tx, {
      childId: request.childId,
      oldParentId: request.currentParentId,
      newParentId: request.newParentId,
      eventType: "accepted",
      actorId: params.actorId,
    });
    await audit(tx, {
      childId: request.childId,
      oldParentId: request.currentParentId,
      newParentId: request.newParentId,
      eventType: "committed",
      actorId: params.actorId,
    });
    return updated;
  });
}

/**
 * Reject — any of the three parties can reject while the request is pending.
 */
export async function rejectSwitch(
  params: { actorId: string; requestId: string },
  client: PrismaClient = prisma,
) {
  return client.$transaction(async (tx) => {
    const request = await tx.switchRequest.findUnique({ where: { id: params.requestId } });
    if (!request) throw new Error("Request not found");
    if (!PENDING_STATUSES.includes(request.status as (typeof PENDING_STATUSES)[number])) {
      throw new Error(`Cannot reject from status ${request.status}`);
    }
    const parties = [request.childId, request.currentParentId, request.newParentId];
    if (!parties.includes(params.actorId)) throw new Error("Not a party to this request");

    const updated = await tx.switchRequest.update({
      where: { id: request.id },
      data: { status: "rejected", resolvedAt: new Date() },
    });
    await audit(tx, {
      childId: request.childId,
      oldParentId: request.currentParentId,
      newParentId: request.newParentId,
      eventType: "rejected",
      actorId: params.actorId,
    });
    return updated;
  });
}

/**
 * Timeout sweep (spec §2.4 optional safeguard). For pending_release requests
 * older than the timeout: auto-release when the toggle is on, otherwise expire.
 * Intended to run periodically (interval timer / cron).
 */
export async function sweepStaleRequests(
  opts: {
    autoRelease?: boolean;
    timeoutDays?: number;
    now?: Date;
  } = {},
  client: PrismaClient = prisma,
) {
  const autoRelease = opts.autoRelease ?? SWITCH_AUTO_RELEASE_ENABLED;
  const timeoutDays = opts.timeoutDays ?? SWITCH_RELEASE_TIMEOUT_DAYS;
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - timeoutDays * 24 * 60 * 60 * 1000);

  const stale = await client.switchRequest.findMany({
    where: { status: "pending_release", createdAt: { lt: cutoff } },
  });

  const results = [];
  for (const request of stale) {
    results.push(
      await client.$transaction(async (tx) => {
        if (autoRelease) {
          const updated = await tx.switchRequest.update({
            where: { id: request.id },
            data: { status: "pending_accept", releasedAt: now },
          });
          await audit(tx, {
            childId: request.childId,
            oldParentId: request.currentParentId,
            newParentId: request.newParentId,
            eventType: "released",
            actorId: request.currentParentId ?? request.childId,
          });
          return updated;
        }
        const updated = await tx.switchRequest.update({
          where: { id: request.id },
          data: { status: "expired", resolvedAt: now },
        });
        await audit(tx, {
          childId: request.childId,
          oldParentId: request.currentParentId,
          newParentId: request.newParentId,
          eventType: "expired",
          actorId: request.currentParentId ?? request.childId,
        });
        return updated;
      }),
    );
  }
  return results;
}
