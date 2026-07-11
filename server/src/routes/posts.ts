import { Router } from "express";
import { prisma } from "../db.js";
import { requireAuth, type AuthedRequest } from "../auth.js";
import { awardPoints } from "../services/pointsService.js";

export const postsRouter = Router();
postsRouter.use(requireAuth);

/** Engagement milestone: author earns a bonus each time likes cross a multiple of this. */
const ENGAGEMENT_THRESHOLD = 10;

const authorSel = { select: { id: true, name: true, avatarUrl: true } };

/** Feed: my posts + posts from accepted connections; shouted-out posts pinned first. */
postsRouter.get("/feed", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const edges = await prisma.connection.findMany({
    where: { status: "accepted", OR: [{ userAId: userId }, { userBId: userId }] },
  });
  const friendIds = edges.map((e) => (e.userAId === userId ? e.userBId : e.userAId));
  const posts = await prisma.post.findMany({
    where: { authorId: { in: [userId, ...friendIds] } },
    include: {
      author: authorSel,
      _count: { select: { comments: true } },
      likeRows: { where: { userId }, select: { id: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const now = Date.now();
  const shaped = posts.map((p) => ({
    id: p.id,
    body: p.body,
    likes: p.likes,
    createdAt: p.createdAt,
    author: p.author,
    likedByMe: p.likeRows.length > 0,
    commentCount: p._count.comments,
    featured: !!p.featuredUntil && p.featuredUntil.getTime() > now,
  }));
  shaped.sort((a, b) => Number(b.featured) - Number(a.featured));
  res.json(shaped);
});

/** Create content — earns content_created points (spec §2.5, daily-capped). */
postsRouter.post("/", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const body = String(req.body.body ?? "").trim();
  if (!body || body.length > 2000) return res.status(400).json({ error: "Post body required (max 2000 chars)" });

  const post = await prisma.post.create({
    data: { authorId: userId, body },
    include: { author: authorSel },
  });
  let earned = 0;
  try {
    const result = await awardPoints({ userId, actionKey: "content_created" });
    if (result.directTx) earned = result.directTx.pointsEarned;
  } catch (err) {
    console.warn("content_created award skipped:", (err as Error).message);
  }
  res.status(201).json({ ...post, earned });
});

/**
 * Toggle a like. One like per user per post (unique index), so points can't
 * be farmed by re-tapping. Author earns a bonus each time the like count
 * crosses a multiple of ENGAGEMENT_THRESHOLD (daily-capped).
 */
postsRouter.post("/:id/like", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const post = await prisma.post.findUnique({ where: { id: req.params.id } });
  if (!post) return res.status(404).json({ error: "Post not found" });

  const existing = await prisma.like.findUnique({
    where: { postId_userId: { postId: post.id, userId } },
  });

  let updated;
  if (existing) {
    [, updated] = await prisma.$transaction([
      prisma.like.delete({ where: { id: existing.id } }),
      prisma.post.update({ where: { id: post.id }, data: { likes: { decrement: 1 } } }),
    ]);
  } else {
    [, updated] = await prisma.$transaction([
      prisma.like.create({ data: { postId: post.id, userId } }),
      prisma.post.update({ where: { id: post.id }, data: { likes: { increment: 1 } } }),
    ]);
    if (updated.likes > 0 && updated.likes % ENGAGEMENT_THRESHOLD === 0) {
      try {
        await awardPoints({ userId: post.authorId, actionKey: "engagement_threshold" });
      } catch (err) {
        console.warn("engagement_threshold award skipped:", (err as Error).message);
      }
    }
  }
  res.json({ id: updated.id, likes: updated.likes, likedByMe: !existing });
});

postsRouter.get("/:id/comments", async (req, res) => {
  const comments = await prisma.comment.findMany({
    where: { postId: req.params.id },
    include: { author: authorSel },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  res.json(comments);
});

postsRouter.post("/:id/comments", async (req, res) => {
  const { userId } = req as AuthedRequest;
  const body = String(req.body.body ?? "").trim();
  if (!body || body.length > 500) return res.status(400).json({ error: "Comment required (max 500 chars)" });
  const post = await prisma.post.findUnique({ where: { id: req.params.id } });
  if (!post) return res.status(404).json({ error: "Post not found" });

  const comment = await prisma.comment.create({
    data: { postId: post.id, authorId: userId, body },
    include: { author: authorSel },
  });
  res.status(201).json(comment);
});
