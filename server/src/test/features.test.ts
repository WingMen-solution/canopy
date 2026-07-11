import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient, User } from "@prisma/client";
import { createTestDb, makeAction, makeUser } from "./helpers.js";
import { awardPoints } from "../services/pointsService.js";
import { checkin, computeStreak } from "../services/streakService.js";

let db: PrismaClient;

beforeAll(async () => {
  db = await createTestDb("features");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("daily caps (anti-farming)", () => {
  let user: User;

  beforeAll(async () => {
    user = await makeUser(db, "Capped");
    await db.pointAction.create({
      data: { actionKey: "capped_action", label: "capped", pointValue: 10, dailyLimit: 2 },
    });
  });

  it("awards up to the cap, then stops crediting", async () => {
    for (let i = 0; i < 2; i++) {
      const r = await awardPoints({ userId: user.id, actionKey: "capped_action", client: db });
      expect(r.directTx).not.toBeNull();
    }
    const third = await awardPoints({ userId: user.id, actionKey: "capped_action", client: db });
    expect(third.directTx).toBeNull();
    expect((third as { capped?: boolean }).capped).toBe(true);

    const u = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(u.pointsBalance).toBe(20); // 2 x 10, third blocked
  });

  it("capped attempts propagate nothing upward", async () => {
    const parent = await makeUser(db, "CapParent");
    const kid = await makeUser(db, "CapKid", parent.id);
    await db.pointAction.create({
      data: { actionKey: "capped_one", label: "one", pointValue: 100, dailyLimit: 1 },
    });
    await awardPoints({ userId: kid.id, actionKey: "capped_one", client: db });
    await awardPoints({ userId: kid.id, actionKey: "capped_one", client: db }); // capped
    const p = await db.user.findUniqueOrThrow({ where: { id: parent.id } });
    expect(p.pointsBalance).toBe(50); // one propagation only
  });
});

describe("like dedup", () => {
  it("unique index rejects a duplicate like row", async () => {
    const author = await makeUser(db, "Author");
    const fan = await makeUser(db, "Fan");
    const post = await db.post.create({ data: { authorId: author.id, body: "hi" } });

    await db.like.create({ data: { postId: post.id, userId: fan.id } });
    await expect(db.like.create({ data: { postId: post.id, userId: fan.id } })).rejects.toThrow();
  });
});

describe("streaks", () => {
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d;
  };

  it("computes consecutive days ending today or yesterday", () => {
    expect(computeStreak([day(0), day(-1), day(-2)])).toBe(3);
    expect(computeStreak([day(-1), day(-2)])).toBe(2); // alive until today's check-in
    expect(computeStreak([day(-2), day(-3)])).toBe(0); // broken
    expect(computeStreak([])).toBe(0);
    expect(computeStreak([day(0), day(-1), day(-3)])).toBe(2); // gap stops the count
  });

  it("check-in awards base+bonus and blocks a second check-in today", async () => {
    const user = await makeUser(db, "Streaker");
    await makeAction(db, "streak", 5).then((a) =>
      db.pointAction.update({ where: { id: a.id }, data: { dailyLimit: 1 } }),
    );

    const first = await checkin(user.id, db);
    expect(first).toMatchObject({ alreadyToday: false, streak: 1, points: 5 });

    const again = await checkin(user.id, db);
    expect(again.alreadyToday).toBe(true);
    expect(again.streak).toBe(1);

    const u = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(u.pointsBalance).toBe(5);
  });

  it("bonus grows with an existing streak", async () => {
    const user = await makeUser(db, "Veteran");
    const action = await db.pointAction.findUniqueOrThrow({ where: { actionKey: "streak" } });
    // Backfill 3 consecutive prior days
    for (const offset of [-1, -2, -3]) {
      await db.pointTransaction.create({
        data: {
          userId: user.id,
          actionId: action.id,
          pointsEarned: 5,
          sourceUserId: user.id,
          depthFromSource: 0,
          createdAt: day(offset),
        },
      });
    }
    const result = await checkin(user.id, db);
    expect(result).toMatchObject({ alreadyToday: false, streak: 4, points: 8 }); // 5 + min(3,5)
  });
});
