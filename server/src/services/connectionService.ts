import type { PrismaClient } from "@prisma/client";
import { prisma } from "../db.js";

/** Beyond this depth we report "4+" instead of an exact degree (spec §2.1). */
export const MAX_DEGREE_SEARCH_DEPTH = 4;

/**
 * Degree of connection between two users via BFS over accepted connections.
 * Returns 1 for direct connections, 2 for one mutual, etc.; null when no path
 * exists within MAX_DEGREE_SEARCH_DEPTH ("4+" territory or disconnected).
 */
export async function degreeOfConnection(
  fromId: string,
  toId: string,
  client: PrismaClient = prisma,
): Promise<number | null> {
  if (fromId === toId) return 0;

  const edges = await client.connection.findMany({
    where: { status: "accepted" },
    select: { userAId: true, userBId: true },
  });
  const adjacency = new Map<string, string[]>();
  for (const { userAId, userBId } of edges) {
    (adjacency.get(userAId) ?? adjacency.set(userAId, []).get(userAId)!).push(userBId);
    (adjacency.get(userBId) ?? adjacency.set(userBId, []).get(userBId)!).push(userAId);
  }

  const visited = new Set([fromId]);
  let frontier = [fromId];
  for (let depth = 1; depth <= MAX_DEGREE_SEARCH_DEPTH; depth++) {
    const next: string[] = [];
    for (const node of frontier) {
      for (const neighbor of adjacency.get(node) ?? []) {
        if (neighbor === toId) return depth;
        if (!visited.has(neighbor)) {
          visited.add(neighbor);
          next.push(neighbor);
        }
      }
    }
    if (next.length === 0) break;
    frontier = next;
  }
  return null;
}
