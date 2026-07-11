import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { MongoClient } from "mongodb";

const TEST_DB_NAME = "netnode_test";
const TEST_DB_URL = `mongodb://127.0.0.1:27017/${TEST_DB_NAME}?replicaSet=rs0&directConnection=true`;

/**
 * Fresh PrismaClient on a dedicated, throwaway test database. netnode_test
 * belongs to the test suite alone (never the dev db "netnode"), so we reset
 * by dropping it and pushing the schema (unique indexes) onto the clean db.
 * Requires the local replica set to be running (npm run db:start).
 */
export async function createTestDb(): Promise<PrismaClient> {
  const raw = new MongoClient("mongodb://127.0.0.1:27017", { directConnection: true });
  await raw.connect();
  await raw.db(TEST_DB_NAME).dropDatabase();
  await raw.close();

  execSync("npx prisma db push --skip-generate", {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    env: { ...process.env, DATABASE_URL: TEST_DB_URL },
    stdio: "pipe",
  });
  return new PrismaClient({ datasourceUrl: TEST_DB_URL });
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
