import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";

export const connectionsRouter = Router();
connectionsRouter.use(requireAuth);

/** My connections + incoming/outgoing pending requests. */
connectionsRouter.get("/", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const rows = await prisma.connection.findMany({
    where: { OR: [{ userAId: userId }, { userBId: userId }] },
    include: {
      userA: { select: { id: true, name: true, avatarUrl: true } },
      userB: { select: { id: true, name: true, avatarUrl: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  res.json(
    rows.map((c) => ({
      id: c.id,
      status: c.status,
      requestedByMe: c.userAId === userId,
      other: c.userAId === userId ? c.userB : c.userA,
      createdAt: c.createdAt,
    })),
  );
});

/** Send a connection request. */
connectionsRouter.post("/request", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const targetId = String(req.body.userId ?? "");
  if (!targetId || targetId === userId) return res.status(400).json({ error: "Invalid target" });

  const target = await prisma.user.findUnique({ where: { id: targetId } });
  if (!target) return res.status(404).json({ error: "User not found" });

  const existing = await prisma.connection.findFirst({
    where: {
      OR: [
        { userAId: userId, userBId: targetId },
        { userAId: targetId, userBId: userId },
      ],
    },
  });
  if (existing) return res.status(409).json({ error: `Connection already ${existing.status}` });

  const connection = await prisma.connection.create({
    data: { userAId: userId, userBId: targetId },
  });
  res.status(201).json(connection);
});

/** Accept or block an incoming request (recipient only). */
connectionsRouter.post("/:id/respond", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const action = String(req.body.action ?? ""); // accept | block
  if (!["accept", "block"].includes(action)) return res.status(400).json({ error: "Invalid action" });

  const connection = await prisma.connection.findUnique({ where: { id: req.params.id } });
  if (!connection) return res.status(404).json({ error: "Not found" });
  if (connection.userBId !== userId) return res.status(403).json({ error: "Not the recipient" });
  if (connection.status !== "pending") return res.status(409).json({ error: "Already resolved" });

  const updated = await prisma.connection.update({
    where: { id: connection.id },
    data: { status: action === "accept" ? "accepted" : "blocked" },
  });
  res.json(updated);
});
