// Local development entrypoint. On Vercel the app is served by api/index.ts
// and the sweep runs via Vercel Cron (api/cron/sweep.ts) instead of a timer.
import { app } from "./app.js";
import { sweepStaleRequests } from "./services/switchService.js";

// Express 4 doesn't route async rejections to error middleware; keep one
// escaped rejection from killing the API.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

// Hourly sweep for stale switch requests (spec §2.4 timeout safeguard).
setInterval(() => {
  sweepStaleRequests().catch((err) => console.error("sweep failed:", err));
}, 60 * 60 * 1000);

const port = Number(process.env.PORT ?? 3001);
app.listen(port, () => console.log(`NetNode API listening on :${port}`));
