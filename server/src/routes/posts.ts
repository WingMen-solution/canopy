import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { awardPoints } from "../services/pointsService.js";

export const postsRouter = Router();
postsRouter.use(requireAuth);

/** Engagement milestone: author earns a bonus each time likes cross a multiple of this. */
const ENGAGEMENT_THRESHOLD = 10;

/** Feed: my posts + posts from accepted connections. */
postsRouter.get("/feed", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const edges = await prisma.connection.findMany({
    where: { status: "accepted", OR: [{ userAId: userId }, { userBId: userId }] },
  });
  const friendIds = edges.map((e) => (e.userAId === userId ? e.userBId : e.userAId));
  const posts = await prisma.post.findMany({
    where: { authorId: { in: [userId, ...friendIds] } },
    include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  res.json(posts);
});

/** Create content — earns content_created points (spec §2.5). */
postsRouter.post("/", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const body = String(req.body.body ?? "").trim();
  if (!body || body.length > 2000) return res.status(400).json({ error: "Post body required (max 2000 chars)" });

  const post = await prisma.post.create({
    data: { authorId: userId, body },
    include: { author: { select: { id: true, name: true, avatarUrl: true } } },
  });
  try {
    await awardPoints({ userId, actionKey: "content_created" });
  } catch (err) {
    console.warn("content_created award skipped:", (err as Error).message);
  }
  res.status(201).json(post);
});

/** Like a post; author earns a bonus at every ENGAGEMENT_THRESHOLD-th like. */
postsRouter.post("/:id/like", async (req, res) => {
  const post = await prisma.post.update({
    where: { id: req.params.id },
    data: { likes: { increment: 1 } },
  }).catch(() => null);
  if (!post) return res.status(404).json({ error: "Post not found" });

  if (post.likes % ENGAGEMENT_THRESHOLD === 0) {
    try {
      await awardPoints({ userId: post.authorId, actionKey: "engagement_threshold" });
    } catch (err) {
      console.warn("engagement_threshold award skipped:", (err as Error).message);
    }
  }
  res.json(post);
});
