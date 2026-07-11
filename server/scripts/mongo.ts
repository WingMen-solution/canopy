// Starts the project-local MongoDB (.mongo/dist) as a single-node replica set
// and initiates it on first run. A replica set is required because the points
// ledger and switch state machine rely on multi-document transactions.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { MongoClient } from "mongodb";

const repoRoot = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "../..");
const mongod = path.join(repoRoot, ".mongo/dist/bin/mongod");
const dbPath = path.join(repoRoot, ".mongo/data");
mkdirSync(dbPath, { recursive: true });

const child = spawn(
  mongod,
  ["--dbpath", dbPath, "--replSet", "rs0", "--port", "27017", "--bind_ip", "127.0.0.1", "--quiet"],
  { stdio: ["ignore", "inherit", "inherit"] },
);
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => child.kill(sig));
}

async function ensureReplicaSet() {
  const client = new MongoClient("mongodb://127.0.0.1:27017", {
    directConnection: true,
    serverSelectionTimeoutMS: 2000,
  });
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      await client.connect();
      const admin = client.db("admin");
      const hello = await admin.command({ hello: 1 });
      if (!hello.setName) {
        await admin.command({
          replSetInitiate: {
            _id: "rs0",
            members: [{ _id: 0, host: "127.0.0.1:27017" }],
          },
        });
        console.log("Replica set rs0 initiated.");
      }
      await client.close();
      console.log("MongoDB ready on mongodb://127.0.0.1:27017 (replica set rs0).");
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  console.error("Could not reach mongod to initiate the replica set.");
}

ensureReplicaSet();
