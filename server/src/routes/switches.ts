import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";
import {
  acceptChild,
  initiateSwitch,
  rejectSwitch,
  releaseChild,
} from "../services/switchService.js";

export const switchesRouter = Router();
switchesRouter.use(requireAuth);

const userSel = { select: { id: true, name: true, avatarUrl: true } };

/** All requests where I'm a party (child, current parent, or new parent). */
switchesRouter.get("/", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const requests = await prisma.switchRequest.findMany({
    where: {
      OR: [{ childId: userId }, { currentParentId: userId }, { newParentId: userId }],
    },
    include: { child: userSel, currentParent: userSel, newParent: userSel },
    orderBy: { createdAt: "desc" },
  });
  res.json(
    requests.map((r) => ({
      ...r,
      myRole: r.childId === userId ? "child" : r.currentParentId === userId ? "current_parent" : "new_parent",
    })),
  );
});

/** Audit history for switches I'm involved in. */
switchesRouter.get("/history", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const events = await prisma.parentHistory.findMany({
    where: { OR: [{ childId: userId }, { oldParentId: userId }, { newParentId: userId }] },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const ids = [...new Set(events.flatMap((e) => [e.childId, e.oldParentId, e.newParentId, e.actorId]))].filter(
    (id): id is string => !!id,
  );
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, ...userSel });
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  res.json(
    events.map((e) => ({
      ...e,
      childName: nameOf.get(e.childId) ?? "?",
      oldParentName: e.oldParentId ? nameOf.get(e.oldParentId) ?? "?" : null,
      newParentName: e.newParentId ? nameOf.get(e.newParentId) ?? "?" : null,
      actorName: nameOf.get(e.actorId) ?? "?",
    })),
  );
});

switchesRouter.post("/", async (req, res) => {
  const { userId } = req as AuthedRequest;
  try {
    const request = await initiateSwitch({
      actorId: userId,
      childId: String(req.body.childId ?? userId),
      newParentId: String(req.body.newParentId ?? ""),
    });
    res.status(201).json(request);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

for (const [action, handler] of [
  ["release", releaseChild],
  ["accept", acceptChild],
  ["reject", rejectSwitch],
] as const) {
  switchesRouter.post(`/:id/${action}`, async (req, res) => {
    const { userId } = req as AuthedRequest;
    try {
      res.json(await handler({ actorId: userId, requestId: req.params.id }));
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });
}
