// Core point-decay math. Pure functions, no DB — unit tested in isolation.

export const MIN_PROPAGATION_POINTS = 1;
export const MAX_PROPAGATION_DEPTH = 10;

export interface Credit {
  userId: string;
  points: number;
  depthFromSource: number;
}

/**
 * Given the points earned by the acting user and their ancestor chain
 * (ordered parent-first: [parent, grandparent, ...]), return the credits
 * each ancestor receives.
 *
 * Rules (spec §2.3):
 * - each level up receives floor(previous / 2), integer math only
 * - stop once the amount would fall below MIN_PROPAGATION_POINTS
 * - never propagate beyond MAX_PROPAGATION_DEPTH levels
 */
export function computePropagation(
  basePoints: number,
  ancestorChain: string[],
  opts: { minPoints?: number; maxDepth?: number } = {},
): Credit[] {
  const minPoints = opts.minPoints ?? MIN_PROPAGATION_POINTS;
  const maxDepth = opts.maxDepth ?? MAX_PROPAGATION_DEPTH;

  const credits: Credit[] = [];
  let amount = basePoints;
  for (let depth = 1; depth <= ancestorChain.length && depth <= maxDepth; depth++) {
    amount = Math.floor(amount / 2);
    if (amount < minPoints) break;
    credits.push({ userId: ancestorChain[depth - 1], points: amount, depthFromSource: depth });
  }
  return credits;
}

/**
 * Cycle check for a parent switch (spec §2.4). parentOf maps childId -> parentId
 * (or null/undefined for roots). Returns true if making `newParentId` the parent
 * of `childId` would create a cycle, i.e. the child already appears in the new
 * parent's ancestor chain (or is the new parent itself).
 */
export function wouldCreateCycle(
  childId: string,
  newParentId: string,
  parentOf: (id: string) => string | null | undefined,
): boolean {
  let cursor: string | null | undefined = newParentId;
  const seen = new Set<string>();
  while (cursor) {
    if (cursor === childId) return true;
    if (seen.has(cursor)) return true; // pre-existing corruption; refuse to make it worse
    seen.add(cursor);
    cursor = parentOf(cursor);
  }
  return false;
}
