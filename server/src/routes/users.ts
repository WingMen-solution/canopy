import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { degreeOfConnection, MAX_DEGREE_SEARCH_DEPTH } from "../services/connectionService.js";
import { publicUser } from "./auth.js";

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get("/me", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  // Token can outlive the account (e.g. DB reset) — treat as logged out.
  if (!user) return res.status(401).json({ error: "Account not found" });
  const rel = await prisma.parentRelationship.findUnique({
    where: { childId: userId },
    include: { parent: { select: { id: true, name: true, avatarUrl: true } } },
  });
  const children = await prisma.parentRelationship.findMany({
    where: { parentId: userId },
    include: { child: { select: { id: true, name: true, avatarUrl: true } } },
  });
  res.json({
    ...publicUser(user),
    parent: rel?.parent ?? null,
    children: children.map((c) => c.child),
  });
});

/** Edit own profile: display name + emoji avatar. */
usersRouter.patch("/me", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const data: { name?: string; avatarUrl?: string | null } = {};
  if (typeof req.body.name === "string") {
    const name = req.body.name.trim();
    if (!name || name.length > 80) return res.status(400).json({ error: "Name must be 1-80 chars" });
    data.name = name;
  }
  if (typeof req.body.avatarEmoji === "string") {
    const emoji = req.body.avatarEmoji.trim();
    if (emoji.length > 8) return res.status(400).json({ error: "Invalid avatar" });
    data.avatarUrl = emoji ? `emoji:${emoji}` : null;
  }
  const user = await prisma.user.update({ where: { id: userId }, data });
  res.json(publicUser(user));
});

/** Badge counts for the tab bar: things waiting on ME to act. */
usersRouter.get("/me/badges", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const [connections, releases, accepts] = await Promise.all([
    prisma.connection.count({ where: { userBId: userId, status: "pending" } }),
    prisma.switchRequest.count({ where: { currentParentId: userId, status: "pending_release" } }),
    prisma.switchRequest.count({ where: { newParentId: userId, status: "pending_accept" } }),
  ]);
  res.json({ connections, switches: releases + accepts });
});

usersRouter.get("/search", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const q = String(req.query.q ?? "").trim();
  if (!q) return res.json([]);
  const users = await prisma.user.findMany({
    where: { name: { contains: q }, id: { not: userId } },
    select: { id: true, name: true, avatarUrl: true },
    take: 20,
  });
  res.json(users);
});

usersRouter.get("/:id", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const target = await prisma.user.findUnique({
    where: { id: req.params.id },
    select: { id: true, name: true, avatarUrl: true, createdAt: true },
  });
  if (!target) return res.status(404).json({ error: "User not found" });

  const degree = await degreeOfConnection(userId, target.id);
  const connection = await prisma.connection.findFirst({
    where: {
      OR: [
        { userAId: userId, userBId: target.id },
        { userAId: target.id, userBId: userId },
      ],
    },
  });
  res.json({
    ...target,
    degree,
    degreeLabel: degree === null ? `${MAX_DEGREE_SEARCH_DEPTH}+` : String(degree),
    connectionStatus: connection?.status ?? null,
    connectionRequestedByMe: connection?.userAId === userId,
  });
});

/** Reward-tree view: the caller's descendants a few levels down, with earned-from totals. */
usersRouter.get("/me/tree", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const MAX_TREE_DEPTH = 3;

  type TreeNode = {
    id: string;
    name: string;
    avatarUrl: string | null;
    pointsFlowedToMe: number;
    children: TreeNode[];
  };

  async function buildLevel(parentIds: string[], depth: number): Promise<Map<string, TreeNode[]>> {
    if (depth > MAX_TREE_DEPTH || parentIds.length === 0) return new Map();
    const rels = await prisma.parentRelationship.findMany({
      where: { parentId: { in: parentIds } },
      include: { child: { select: { id: true, name: true, avatarUrl: true } } },
    });
    const childIds = rels.map((r) => r.child.id);
    const flows = await prisma.pointTransaction.groupBy({
      by: ["sourceUserId"],
      where: { userId, sourceUserId: { in: childIds } },
      _sum: { pointsEarned: true },
    });
    const flowBySource = new Map(flows.map((f) => [f.sourceUserId, f._sum.pointsEarned ?? 0]));

    const nested = await buildLevel(childIds, depth + 1);
    const byParent = new Map<string, TreeNode[]>();
    for (const rel of rels) {
      const node: TreeNode = {
        id: rel.child.id,
        name: rel.child.name,
        avatarUrl: rel.child.avatarUrl,
        pointsFlowedToMe: flowBySource.get(rel.child.id) ?? 0,
        children: nested.get(rel.child.id) ?? [],
      };
      const list = byParent.get(rel.parentId!) ?? [];
      list.push(node);
      byParent.set(rel.parentId!, list);
    }
    return byParent;
  }

  const levels = await buildLevel([userId], 1);
  res.json({ children: levels.get(userId) ?? [] });
});
