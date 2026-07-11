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

/**
 * Local connection graph for the node-link view: BFS from me over accepted
 * connections up to `MAX_GRAPH_DEPTH`, plus every edge between included users.
 */
connectionsRouter.get("/graph", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const MAX_GRAPH_DEPTH = 3;
  const MAX_GRAPH_NODES = 60;

  const edges = await prisma.connection.findMany({
    where: { status: "accepted" },
    select: { userAId: true, userBId: true },
  });
  const adjacency = new Map<string, string[]>();
  for (const { userAId, userBId } of edges) {
    (adjacency.get(userAId) ?? adjacency.set(userAId, []).get(userAId)!).push(userBId);
    (adjacency.get(userBId) ?? adjacency.set(userBId, []).get(userBId)!).push(userAId);
  }

  const degreeOf = new Map<string, number>([[userId, 0]]);
  let frontier = [userId];
  for (let depth = 1; depth <= MAX_GRAPH_DEPTH && degreeOf.size < MAX_GRAPH_NODES; depth++) {
    const next: string[] = [];
    for (const node of frontier) {
      for (const neighbor of adjacency.get(node) ?? []) {
        if (!degreeOf.has(neighbor) && degreeOf.size < MAX_GRAPH_NODES) {
          degreeOf.set(neighbor, depth);
          next.push(neighbor);
        }
      }
    }
    frontier = next;
  }

  const users = await prisma.user.findMany({
    where: { id: { in: [...degreeOf.keys()] } },
    select: { id: true, name: true },
  });
  res.json({
    nodes: users.map((u) => ({ ...u, degree: degreeOf.get(u.id)! })),
    links: edges
      .filter((e) => degreeOf.has(e.userAId) && degreeOf.has(e.userBId))
      .map((e) => ({ source: e.userAId, target: e.userBId })),
  });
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
