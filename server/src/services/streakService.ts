import type { PrismaClient } from "@prisma/client";
import { prisma } from "../db.js";
import { awardPoints } from "./pointsService.js";

export const STREAK_BASE_POINTS = 5;
export const STREAK_MAX_BONUS = 5; // day 6+ earns base + 5

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Current streak from check-in transaction dates: consecutive days ending
 * today or yesterday (yesterday keeps the streak alive until today's check-in).
 */
export function computeStreak(checkinDates: Date[], now = new Date()): number {
  const days = new Set(checkinDates.map(dayKey));
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1); // not checked in yet today
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function getStreak(userId: string, client: PrismaClient = prisma): Promise<number> {
  const action = await client.pointAction.findUnique({ where: { actionKey: "streak" } });
  if (!action) return 0;
  const txs = await client.pointTransaction.findMany({
    where: { userId, actionId: action.id, depthFromSource: 0 },
    select: { createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 400,
  });
  return computeStreak(txs.map((t) => t.createdAt));
}

/**
 * Daily check-in: base points + growing bonus for consecutive days.
 * The action's dailyLimit=1 enforces one award per day inside the award
 * transaction, so double-taps can't double-earn.
 */
export async function checkin(userId: string, client: PrismaClient = prisma) {
  const before = await getStreak(userId, client);
  const points = STREAK_BASE_POINTS + Math.min(before, STREAK_MAX_BONUS);
  const result = await awardPoints({ userId, actionKey: "streak", pointsOverride: points, client });
  if ("capped" in result && result.capped) return { alreadyToday: true, streak: before };
  return { alreadyToday: false, streak: before + 1, points };
}
