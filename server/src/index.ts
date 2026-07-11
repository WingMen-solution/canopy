import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.js";
import { usersRouter } from "./routes/users.js";
import { connectionsRouter } from "./routes/connections.js";
import { switchesRouter } from "./routes/switches.js";
import { postsRouter } from "./routes/posts.js";
import { pointsRouter } from "./routes/points.js";
import { storeRouter } from "./routes/store.js";
import { sweepStaleRequests } from "./services/switchService.js";

// Express 4 doesn't route async rejections to error middleware; keep one
// escaped rejection from killing the API.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/connections", connectionsRouter);
app.use("/api/switches", switchesRouter);
app.use("/api/posts", postsRouter);
app.use("/api/points", pointsRouter);
app.use("/api/store", storeRouter);

// Hourly sweep for stale switch requests (spec §2.4 timeout safeguard).
setInterval(() => {
  sweepStaleRequests().catch((err) => console.error("sweep failed:", err));
}, 60 * 60 * 1000);

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`NetNode API listening on :${port}`));
