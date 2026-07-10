import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { awardPoints } from "../services/pointsService.js";

export const pointsRouter = Router();
pointsRouter.use(requireAuth);

/** Ledger: my transaction history, filterable by direction (earned/spent). */
pointsRouter.get("/ledger", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const filter = String(req.query.filter ?? "all"); // all | earned | spent
  const where = {
    userId,
    ...(filter === "earned" ? { pointsEarned: { gt: 0 } } : {}),
    ...(filter === "spent" ? { pointsEarned: { lt: 0 } } : {}),
  };
  const txs = await prisma.pointTransaction.findMany({
    where,
    include: {
      action: { select: { label: true, actionKey: true } },
      source: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  res.json(txs);
});

/** Daily check-in streak action (spec §2.5). One award per calendar day. */
pointsRouter.post("/checkin", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const action = await prisma.pointAction.findUnique({ where: { actionKey: "streak" } });
  if (!action) return res.status(500).json({ error: "Streak action not configured" });

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const already = await prisma.pointTransaction.findFirst({
    where: { userId, actionId: action.id, depthFromSource: 0, createdAt: { gte: startOfDay } },
  });
  if (already) return res.status(409).json({ error: "Already checked in today" });

  const result = await awardPoints({ userId, actionKey: "streak" });
  res.json(result.directTx);
});
