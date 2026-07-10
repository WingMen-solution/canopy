import { describe, expect, it } from "vitest";
import { computePropagation, wouldCreateCycle } from "./points.js";

describe("computePropagation (decay math, spec §2.3)", () => {
  const chain = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p10", "p11"];

  it("halves at each level with floor rounding", () => {
    const credits = computePropagation(100, chain);
    expect(credits.map((c) => c.points)).toEqual([50, 25, 12, 6, 3, 1]);
    expect(credits.map((c) => c.depthFromSource)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(credits.map((c) => c.userId)).toEqual(["p1", "p2", "p3", "p4", "p5", "p6"]);
  });

  it("stops when the halved amount rounds below 1 point", () => {
    // 10 -> 5 -> 2 -> 1 -> 0 (stop)
    expect(computePropagation(10, chain).map((c) => c.points)).toEqual([5, 2, 1]);
  });

  it("awards nothing upward for a 1-point action", () => {
    expect(computePropagation(1, chain)).toEqual([]);
  });

  it("handles 0-point actions", () => {
    expect(computePropagation(0, chain)).toEqual([]);
  });

  it("stops at the end of a short ancestor chain", () => {
    const credits = computePropagation(100, ["p1", "p2"]);
    expect(credits.map((c) => c.points)).toEqual([50, 25]);
  });

  it("never exceeds MAX_PROPAGATION_DEPTH even for huge values", () => {
    const credits = computePropagation(2 ** 30, chain);
    expect(credits.length).toBe(10);
    expect(credits.at(-1)?.depthFromSource).toBe(10);
  });

  it("respects custom min/max config", () => {
    expect(computePropagation(100, chain, { minPoints: 10 }).map((c) => c.points)).toEqual([50, 25, 12]);
    expect(computePropagation(100, chain, { maxDepth: 2 }).map((c) => c.points)).toEqual([50, 25]);
  });

  it("uses integer math throughout (no fractional credits)", () => {
    for (const base of [1, 3, 7, 99, 12345]) {
      for (const credit of computePropagation(base, chain)) {
        expect(Number.isInteger(credit.points)).toBe(true);
        expect(credit.points).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

describe("wouldCreateCycle (spec §2.4)", () => {
  // Tree: a -> b -> c (a is root); d is a separate root
  const parents: Record<string, string | null> = { a: null, b: "a", c: "b", d: null };
  const lookup = (id: string) => parents[id] ?? null;

  it("rejects making your own descendant your parent", () => {
    expect(wouldCreateCycle("a", "c", lookup)).toBe(true); // a would report to its grandchild
    expect(wouldCreateCycle("b", "c", lookup)).toBe(true);
  });

  it("rejects self-parenting", () => {
    expect(wouldCreateCycle("a", "a", lookup)).toBe(true);
  });

  it("allows switching to an unrelated root", () => {
    expect(wouldCreateCycle("c", "d", lookup)).toBe(false);
  });

  it("allows moving up within the same chain (c switches to a)", () => {
    expect(wouldCreateCycle("c", "a", lookup)).toBe(false);
  });

  it("terminates on pre-corrupted cyclic data instead of looping forever", () => {
    const corrupt: Record<string, string | null> = { x: "y", y: "x" };
    expect(wouldCreateCycle("z", "x", (id) => corrupt[id] ?? null)).toBe(true);
  });
});
