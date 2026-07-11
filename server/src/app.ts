// The Express app, separate from any listener so it runs both as a local
// server (src/index.ts) and as a Vercel serverless function (api/index.ts).
import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { connectionsRouter } from "./routes/connections.js";
import { switchesRouter } from "./routes/switches.js";
import { postsRouter } from "./routes/posts.js";
import { pointsRouter } from "./routes/points.js";
import { storeRouter } from "./routes/store.js";

export const app = express();
app.use(cors());

// Vercel's Node helper pre-parses JSON bodies; only run express.json when
// the body hasn't been parsed yet (i.e. locally).
const jsonParser = express.json();
app.use((req, res, next) => {
  if (req.body !== undefined) return next();
  jsonParser(req, res, next);
});

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/connections", connectionsRouter);
app.use("/api/switches", switchesRouter);
app.use("/api/posts", postsRouter);
app.use("/api/points", pointsRouter);
app.use("/api/store", storeRouter);
