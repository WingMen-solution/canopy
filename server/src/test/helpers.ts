import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const TEST_DB_URL = "file:./test.db";

/**
 * Fresh PrismaClient on a dedicated, throwaway test database. The test.db
 * file belongs to the test suite alone (gitignored, never the dev db), so we
 * reset by deleting it and pushing the schema onto a clean file.
 */
export function createTestDb(): PrismaClient {
  const serverDir = fileURLToPath(new URL("../..", import.meta.url));
  for (const suffix of ["", "-journal"]) {
    rmSync(`${serverDir}prisma/test.db${suffix}`, { force: true });
  }
  execSync("npx prisma db push --skip-generate", {
    cwd: serverDir,
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    stdio: "pipe",
  });
  return new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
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
