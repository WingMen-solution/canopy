// Vercel Cron target (see vercel.json): replaces the local setInterval sweep
// for stale switch requests. Vercel sends "Authorization: Bearer $CRON_SECRET"
// when the CRON_SECRET env var is set on the project.
import type { IncomingMessage, ServerResponse } from "node:http";
import { sweepStaleRequests } from "../../server/src/services/switchService.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ error: "Unauthorized" }));
  }
  const swept = await sweepStaleRequests();
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ swept: swept.length }));
}
