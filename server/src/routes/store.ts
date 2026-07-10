import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { redeemItem } from "../services/pointsService.js";

export const storeRouter = Router();
storeRouter.use(requireAuth);

storeRouter.get("/items", async (_req, res) => {
  const items = await prisma.storeItem.findMany({
    where: { active: true },
    orderBy: { pointCost: "asc" },
  });
  res.json(items);
});

storeRouter.post("/redeem", async (req, res) => {
  const { userId } = req as AuthedRequest;
  try {
    const redemption = await redeemItem({ userId, storeItemId: String(req.body.itemId ?? "") });
    res.status(201).json(redemption);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

storeRouter.get("/redemptions", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const rows = await prisma.redemption.findMany({
    where: { userId },
    include: { item: true },
    orderBy: { createdAt: "desc" },
  });
  res.json(rows);
});
