import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.js";
import { signToken } from "../auth.js";
import { awardPoints } from "../services/pointsService.js";

export const authRouter = Router();

const signupSchema = z.object({
  name: z.string().min(1).max(80),
  email: z.string().email(),
  password: z.string().min(8),
  inviteCode: z.string().optional(),
});

authRouter.post("/signup", async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0].message });
  const { name, email, password, inviteCode } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return res.status(409).json({ error: "Email already registered" });

  let parent = null;
  if (inviteCode) {
    parent = await prisma.user.findUnique({ where: { inviteCode } });
    if (!parent) return res.status(400).json({ error: "Invalid invite code" });
  }

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { name, email, passwordHash: await bcrypt.hash(password, 10) },
    });
    await tx.parentRelationship.create({
      data: { childId: created.id, parentId: parent?.id ?? null },
    });
    if (parent) {
      await tx.parentHistory.create({
        data: {
          childId: created.id,
          oldParentId: null,
          newParentId: parent.id,
          eventType: "committed",
          actorId: created.id,
        },
      });
    }
    return created;
  });

  // Inviter earns points for a completed signup (spec §2.5); best-effort —
  // signup itself must not fail if the action config is missing.
  if (parent) {
    try {
      await awardPoints({ userId: parent.id, actionKey: "invite_signup" });
    } catch (err) {
      console.warn("invite_signup award skipped:", (err as Error).message);
    }
  }

  res.status(201).json({ token: signToken(user.id), user: publicUser(user) });
});

const loginSchema = z.object({ email: z.string().email(), password: z.string() });

authRouter.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid credentials" });

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    return res.status(401).json({ error: "Invalid credentials" });
  }
  res.json({ token: signToken(user.id), user: publicUser(user) });
});

export function publicUser(user: {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  inviteCode: string;
  pointsBalance: number;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    inviteCode: user.inviteCode,
    pointsBalance: user.pointsBalance,
  };
}
