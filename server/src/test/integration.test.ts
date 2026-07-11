import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient, User } from "@prisma/client";
import { createTestDb, makeAction, makeUser } from "./helpers.js";
import { awardPoints, redeemItem, reconcileBalance } from "../services/pointsService.js";
import {
  acceptChild,
  initiateSwitch,
  rejectSwitch,
  releaseChild,
  sweepStaleRequests,
} from "../services/switchService.js";

let db: PrismaClient;

beforeAll(async () => {
  db = await createTestDb("core");
});

afterAll(async () => {
  await db.$disconnect();
});

describe("point propagation through the reward tree", () => {
  let root: User, mid: User, leaf: User;

  beforeAll(async () => {
    root = await makeUser(db, "Root");
    mid = await makeUser(db, "Mid", root.id);
    leaf = await makeUser(db, "Leaf", mid.id);
    await makeAction(db, "content_created", 100);
  });

  it("credits the actor and halves up the chain", async () => {
    await awardPoints({ userId: leaf.id, actionKey: "content_created", client: db });

    const [leafU, midU, rootU] = await Promise.all(
      [leaf.id, mid.id, root.id].map((id) => db.user.findUniqueOrThrow({ where: { id } })),
    );
    expect(leafU.pointsBalance).toBe(100);
    expect(midU.pointsBalance).toBe(50);
    expect(rootU.pointsBalance).toBe(25);
  });

  it("writes ledger rows linked to the originating transaction", async () => {
    const txs = await db.pointTransaction.findMany({ orderBy: { depthFromSource: "asc" } });
    expect(txs).toHaveLength(3);
    expect(txs[0].depthFromSource).toBe(0);
    expect(txs[1].relatedTxId).toBe(txs[0].id);
    expect(txs[2].relatedTxId).toBe(txs[0].id);
    expect(txs.every((t) => t.sourceUserId === leaf.id)).toBe(true);
  });

  it("cached balance matches ledger reconciliation", async () => {
    expect(await reconcileBalance(mid.id, db)).toBe(50);
  });
});

describe("parent-switch handshake (spec §2.4)", () => {
  let oldParent: User, newParent: User, child: User;

  beforeAll(async () => {
    oldParent = await makeUser(db, "OldParent");
    newParent = await makeUser(db, "NewParent");
    child = await makeUser(db, "Child", oldParent.id);
    await makeAction(db, "invite_signup", 40);
  });

  it("walks initiate -> release -> accept and reparents only at commit", async () => {
    const request = await initiateSwitch(
      { actorId: child.id, childId: child.id, newParentId: newParent.id },
      db,
    );
    expect(request.status).toBe("pending_release");

    // Old relationship still active while pending (spec: fully active for points)
    await awardPoints({ userId: child.id, actionKey: "invite_signup", client: db });
    const oldAfterPending = await db.user.findUniqueOrThrow({ where: { id: oldParent.id } });
    expect(oldAfterPending.pointsBalance).toBe(20);

    const released = await releaseChild({ actorId: oldParent.id, requestId: request.id }, db);
    expect(released.status).toBe("pending_accept");

    // Still not reparented until accept
    let rel = await db.parentRelationship.findUniqueOrThrow({ where: { childId: child.id } });
    expect(rel.parentId).toBe(oldParent.id);

    const committed = await acceptChild({ actorId: newParent.id, requestId: request.id }, db);
    expect(committed.status).toBe("committed");
    rel = await db.parentRelationship.findUniqueOrThrow({ where: { childId: child.id } });
    expect(rel.parentId).toBe(newParent.id);
  });

  it("keeps points forward-only across the switch", async () => {
    // Earn again after the committed switch: new parent gets the cut, old parent's total is frozen
    await awardPoints({ userId: child.id, actionKey: "invite_signup", client: db });

    const oldU = await db.user.findUniqueOrThrow({ where: { id: oldParent.id } });
    const newU = await db.user.findUniqueOrThrow({ where: { id: newParent.id } });
    expect(oldU.pointsBalance).toBe(20); // unchanged — nothing moved retroactively
    expect(newU.pointsBalance).toBe(20); // earns from the new relationship only
  });

  it("wrote a complete audit trail", async () => {
    const events = await db.parentHistory.findMany({
      where: { childId: child.id },
      orderBy: { createdAt: "asc" },
    });
    expect(events.map((e) => e.eventType)).toEqual(["initiated", "released", "accepted", "committed"]);
  });

  it("enforces actor roles at every step", async () => {
    const stranger = await makeUser(db, "Stranger");
    const other = await makeUser(db, "OtherParent");
    const request = await initiateSwitch(
      { actorId: child.id, childId: child.id, newParentId: other.id },
      db,
    );
    await expect(releaseChild({ actorId: stranger.id, requestId: request.id }, db)).rejects.toThrow(
      /current parent/,
    );
    await releaseChild({ actorId: newParent.id, requestId: request.id }, db);
    await expect(acceptChild({ actorId: stranger.id, requestId: request.id }, db)).rejects.toThrow(
      /new parent/,
    );
    await rejectSwitch({ actorId: child.id, requestId: request.id }, db);
    const final = await db.switchRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(final.status).toBe("rejected");
  });

  it("rejects a switch that would create a cycle", async () => {
    // child is now under newParent; try to make newParent report to child's descendant
    const grandchild = await makeUser(db, "Grandchild", child.id);
    await expect(
      initiateSwitch({ actorId: newParent.id, childId: newParent.id, newParentId: grandchild.id }, db),
    ).rejects.toThrow(/cycle/);
  });

  it("blocks duplicate pending requests for the same child", async () => {
    const parentX = await makeUser(db, "ParentX");
    const parentY = await makeUser(db, "ParentY");
    const kid = await makeUser(db, "Kid", parentX.id);
    await initiateSwitch({ actorId: kid.id, childId: kid.id, newParentId: parentY.id }, db);
    await expect(
      initiateSwitch({ actorId: kid.id, childId: kid.id, newParentId: parentY.id }, db),
    ).rejects.toThrow(/already pending/);
  });

  it("skips the release step for a root child", async () => {
    const rootKid = await makeUser(db, "RootKid");
    const adopter = await makeUser(db, "Adopter");
    const request = await initiateSwitch(
      { actorId: rootKid.id, childId: rootKid.id, newParentId: adopter.id },
      db,
    );
    expect(request.status).toBe("pending_accept");
  });

  it("auto-releases stale pending_release requests when the toggle is on", async () => {
    const parentA = await makeUser(db, "SleepyParent");
    const parentB = await makeUser(db, "EagerParent");
    const kid = await makeUser(db, "WaitingKid", parentA.id);
    const request = await initiateSwitch(
      { actorId: kid.id, childId: kid.id, newParentId: parentB.id },
      db,
    );

    // Nothing happens before the timeout
    await sweepStaleRequests({ autoRelease: true, timeoutDays: 14 }, db);
    let current = await db.switchRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(current.status).toBe("pending_release");

    // 15 "days" later
    const future = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    await sweepStaleRequests({ autoRelease: true, timeoutDays: 14, now: future }, db);
    current = await db.switchRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(current.status).toBe("pending_accept");
  });

  it("expires stale requests when auto-release is off", async () => {
    const parentA = await makeUser(db, "SleepyParent2");
    const parentB = await makeUser(db, "EagerParent2");
    const kid = await makeUser(db, "WaitingKid2", parentA.id);
    const request = await initiateSwitch(
      { actorId: kid.id, childId: kid.id, newParentId: parentB.id },
      db,
    );
    const future = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
    await sweepStaleRequests({ autoRelease: false, timeoutDays: 14, now: future }, db);
    const current = await db.switchRequest.findUniqueOrThrow({ where: { id: request.id } });
    expect(current.status).toBe("expired");
  });
});

describe("store redemption (spec §2.6)", () => {
  it("debits atomically and blocks overspending", async () => {
    const buyer = await makeUser(db, "Buyer");
    await db.user.update({ where: { id: buyer.id }, data: { pointsBalance: 100 } });
    await db.pointTransaction.create({
      data: { userId: buyer.id, pointsEarned: 100, sourceUserId: buyer.id },
    });
    const item = await db.storeItem.create({
      data: { name: "Gold Sticker", description: "shiny", pointCost: 60, itemType: "sticker" },
    });

    await redeemItem({ userId: buyer.id, storeItemId: item.id, client: db });
    const afterFirst = await db.user.findUniqueOrThrow({ where: { id: buyer.id } });
    expect(afterFirst.pointsBalance).toBe(40);

    // Second purchase exceeds the remaining balance
    await expect(redeemItem({ userId: buyer.id, storeItemId: item.id, client: db })).rejects.toThrow(
      /Insufficient/,
    );
    expect(await reconcileBalance(buyer.id, db)).toBe(40);
  });

  it("prevents double-spend under concurrent redemptions", async () => {
    const buyer = await makeUser(db, "Racer");
    await db.user.update({ where: { id: buyer.id }, data: { pointsBalance: 60 } });
    const item = await db.storeItem.create({
      data: { name: "Shout-out", description: "featured", pointCost: 60, itemType: "shoutout" },
    });

    const results = await Promise.allSettled([
      redeemItem({ userId: buyer.id, storeItemId: item.id, client: db }),
      redeemItem({ userId: buyer.id, storeItemId: item.id, client: db }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    expect(fulfilled.length).toBe(1); // exactly one wins
    const after = await db.user.findUniqueOrThrow({ where: { id: buyer.id } });
    expect(after.pointsBalance).toBe(0);
  });

  it("enforces limited stock", async () => {
    const rich = await makeUser(db, "Rich");
    await db.user.update({ where: { id: rich.id }, data: { pointsBalance: 1000 } });
    const item = await db.storeItem.create({
      data: { name: "Limited Badge", description: "rare", pointCost: 10, itemType: "sticker", stock: 1 },
    });

    await redeemItem({ userId: rich.id, storeItemId: item.id, client: db });
    await expect(redeemItem({ userId: rich.id, storeItemId: item.id, client: db })).rejects.toThrow(
      /Sold out/,
    );
  });
});
