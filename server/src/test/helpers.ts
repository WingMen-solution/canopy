import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { MongoClient } from "mongodb";

/**
 * Fresh PrismaClient on a dedicated, throwaway test database (canopy_test_*
 * namespaces belong to the test suite alone — never the dev db "canopy").
 * Each test file passes its own suffix so parallel suites don't collide.
 * Reset = drop + push schema (unique indexes) onto the clean db.
 * Requires the local replica set to be running (npm run db:start).
 */
export async function createTestDb(suite: string): Promise<PrismaClient> {
  const dbName = `canopy_test_${suite}`;
  const url = `mongodb://127.0.0.1:27017/${dbName}?replicaSet=rs0&directConnection=true`;

  const raw = new MongoClient("mongodb://127.0.0.1:27017", { directConnection: true });
  await raw.connect();
  await raw.db(dbName).dropDatabase();
  await raw.close();

  execSync("npx prisma db push --skip-generate", {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
  return new PrismaClient({ datasourceUrl: url });
}

let userSeq = 0;

/** Create a user, optionally attached to a parent in the reward tree. */
export async function makeUser(db: PrismaClient, name: string, parentId?: string) {
  const user = await db.user.create({
    data: {
      name,
      email: `${name.toLowerCase()}-${userSeq++}@test.dev`,
      passwordHash: "x",
    },
  });
  await db.parentRelationship.create({
    data: { childId: user.id, parentId: parentId ?? null },
  });
  return user;
}

export async function makeAction(db: PrismaClient, actionKey: string, pointValue: number) {
  return db.pointAction.create({
    data: { actionKey, label: actionKey, pointValue },
  });
}
