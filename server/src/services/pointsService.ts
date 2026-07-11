import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../db.js";
import { computePropagation, MAX_PROPAGATION_DEPTH } from "../core/points.js";

type Tx = Prisma.TransactionClient | PrismaClient;

/**
 * Walk the reward tree upward from `userId`, returning ancestor ids
 * parent-first, at most MAX_PROPAGATION_DEPTH deep.
 */
export async function getAncestorChain(tx: Tx, userId: string): Promise<string[]> {
  const chain: string[] = [];
  let cursor: string | null = userId;
  while (cursor && chain.length < MAX_PROPAGATION_DEPTH) {
    const rel: { parentId: string | null } | null = await tx.parentRelationship.findUnique({
      where: { childId: cursor },
      select: { parentId: true },
    });
    const parentId: string | null = rel?.parentId ?? null;
    if (!parentId) break;
    if (chain.includes(parentId) || parentId === userId) break; // corrupt-data guard
    chain.push(parentId);
    cursor = parentId;
  }
  return chain;
}

/**
 * Award points for an action: credit the actor, then propagate halved credits
 * up the ancestor chain. Everything runs in one DB transaction — ledger rows
 * and cached balances stay consistent.
 */
export async function awardPoints(params: {
  userId: string;
  actionKey: string;
  /** Override the configured point value (e.g. streak bonus). */
  pointsOverride?: number;
  client?: PrismaClient;
}) {
  const client = params.client ?? prisma;
  return client.$transaction(async (tx) => {
    const action = await tx.pointAction.findUnique({ where: { actionKey: params.actionKey } });
    if (!action || !action.active) throw new Error(`Unknown or inactive action: ${params.actionKey}`);

    // Daily cap (anti-farming): direct earns only, propagated credits don't count.
    if (action.dailyLimit !== null) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const todayCount = await tx.pointTransaction.count({
        where: {
          userId: params.userId,
          actionId: action.id,
          depthFromSource: 0,
          createdAt: { gte: startOfDay },
        },
      });
      if (todayCount >= action.dailyLimit) return { directTx: null, credits: [], capped: true };
    }

    const points = params.pointsOverride ?? action.pointValue;
    const directTx = await tx.pointTransaction.create({
      data: {
        userId: params.userId,
        actionId: action.id,
        pointsEarned: points,
        sourceUserId: params.userId,
        depthFromSource: 0,
      },
    });
    await tx.user.update({
      where: { id: params.userId },
      data: { pointsBalance: { increment: points } },
    });

    const chain = await getAncestorChain(tx, params.userId);
    const credits = computePropagation(points, chain);
    for (const credit of credits) {
      await tx.pointTransaction.create({
        data: {
          userId: credit.userId,
          actionId: action.id,
          pointsEarned: credit.points,
          sourceUserId: params.userId,
          depthFromSource: credit.depthFromSource,
          relatedTxId: directTx.id,
        },
      });
      await tx.user.update({
        where: { id: credit.userId },
        data: { pointsBalance: { increment: credit.points } },
      });
    }

    return { directTx, credits };
  });
}

/**
 * Redeem a store item. Atomic debit: the conditional updateMany only succeeds
 * if the balance still covers the cost inside the transaction, so concurrent
 * redemptions cannot double-spend. Stock is decremented under the same guard.
 */
export async function redeemItem(params: {
  userId: string;
  storeItemId: string;
  client?: PrismaClient;
}) {
  const client = params.client ?? prisma;
  return client.$transaction(async (tx) => {
    const item = await tx.storeItem.findUnique({ where: { id: params.storeItemId } });
    if (!item || !item.active) throw new Error("Item unavailable");

    if (item.stock !== null) {
      const stockHit = await tx.storeItem.updateMany({
        where: { id: item.id, stock: { gt: 0 } },
        data: { stock: { decrement: 1 } },
      });
      if (stockHit.count === 0) throw new Error("Sold out");
    }

    const debit = await tx.user.updateMany({
      where: { id: params.userId, pointsBalance: { gte: item.pointCost } },
      data: { pointsBalance: { decrement: item.pointCost } },
    });
    if (debit.count === 0) throw new Error("Insufficient points");

    await tx.pointTransaction.create({
      data: {
        userId: params.userId,
        pointsEarned: -item.pointCost,
        sourceUserId: params.userId,
        depthFromSource: 0,
      },
    });
    // Shout-outs take effect immediately: feature the buyer's latest post for 24h.
    if (item.itemType === "shoutout") {
      const latest = await tx.post.findFirst({
        where: { authorId: params.userId },
        orderBy: { createdAt: "desc" },
      });
      if (latest) {
        await tx.post.update({
          where: { id: latest.id },
          data: { featuredUntil: new Date(Date.now() + 24 * 60 * 60 * 1000) },
        });
      }
    }

    return tx.redemption.create({
      data: { userId: params.userId, storeItemId: item.id, pointsSpent: item.pointCost },
    });
  });
}

/** Recompute a user's balance from the ledger (reconciliation job / debugging). */
export async function reconcileBalance(userId: string, client: PrismaClient = prisma) {
  const sum = await client.pointTransaction.aggregate({
    where: { userId },
    _sum: { pointsEarned: true },
  });
  const balance = sum._sum.pointsEarned ?? 0;
  await client.user.update({ where: { id: userId }, data: { pointsBalance: balance } });
  return balance;
}
