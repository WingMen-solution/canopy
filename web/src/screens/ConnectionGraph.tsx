import { useEffect, useMemo, useRef, useState } from "react";
import { api, type UserLite } from "../api";
import { EmptyState } from "../components";

interface GraphNode {
  id: string;
  name: string;
  degree: number; // 0 = you
}
interface GraphData {
  nodes: GraphNode[];
  links: { source: string; target: string }[];
}

// Degree palette, validated for the dark surface (#0f172a) with the dataviz
// checks: warm accent for "you", then cooler = farther. Every node also
// carries a visible name label, so identity never rides on color alone.
const DEGREE_COLOR = ["#d97706", "#059669", "#0891b2", "#6d28d9"];
const DEGREE_LABEL = ["You", "1st°", "2nd°", "3rd°"];

const SIZE = 400;

/**
 * Simple Fruchterman-Reingold-style force layout, run to convergence up
 * front (the graph is capped at 60 nodes, so this is instant).
 */
function layout(data: GraphData): Map<string, { x: number; y: number }> {
  const pos = new Map<string, { x: number; y: number }>();
  data.nodes.forEach((node, i) => {
    // Start on a ring per degree so the sim converges to concentric-ish rings
    const angle = (i / data.nodes.length) * Math.PI * 2;
    const radius = 40 + node.degree * 70;
    pos.set(node.id, {
      x: SIZE / 2 + radius * Math.cos(angle),
      y: SIZE / 2 + radius * Math.sin(angle),
    });
  });

  const k = SIZE / Math.sqrt(data.nodes.length + 1);
  for (let iter = 0; iter < 250; iter++) {
    const temp = 12 * (1 - iter / 250);
    const disp = new Map(data.nodes.map((n) => [n.id, { x: 0, y: 0 }]));

    // Repulsion between every pair
    for (let i = 0; i < data.nodes.length; i++) {
      for (let j = i + 1; j < data.nodes.length; j++) {
        const a = pos.get(data.nodes[i].id)!;
        const b = pos.get(data.nodes[j].id)!;
        let dx = a.x - b.x, dy = a.y - b.y;
        const d = Math.max(Math.hypot(dx, dy), 0.5);
        const force = (k * k) / d / d;
        dx *= force; dy *= force;
        const da = disp.get(data.nodes[i].id)!, db = disp.get(data.nodes[j].id)!;
        da.x += dx; da.y += dy; db.x -= dx; db.y -= dy;
      }
    }
    // Attraction along links
    for (const link of data.links) {
      const a = pos.get(link.source), b = pos.get(link.target);
      if (!a || !b) continue;
      let dx = a.x - b.x, dy = a.y - b.y;
      const d = Math.max(Math.hypot(dx, dy), 0.5);
      const force = (d * d) / k / d;
      dx *= force; dy *= force;
      const da = disp.get(link.source)!, db = disp.get(link.target)!;
      da.x -= dx; da.y -= dy; db.x += dx; db.y += dy;
    }
    // Apply with cooling + gentle centering
    for (const node of data.nodes) {
      const p = pos.get(node.id)!;
      const d = disp.get(node.id)!;
      const len = Math.max(Math.hypot(d.x, d.y), 0.01);
      p.x += (d.x / len) * Math.min(len, temp) + (SIZE / 2 - p.x) * 0.01;
      p.y += (d.y / len) * Math.min(len, temp) + (SIZE / 2 - p.y) * 0.01;
      p.x = Math.min(SIZE - 24, Math.max(24, p.x));
      p.y = Math.min(SIZE - 28, Math.max(28, p.y));
    }
  }
  return pos;
}

export function ConnectionGraph({ onSelect }: { onSelect: (user: UserLite) => void }) {
  const [data, setData] = useState<GraphData | null>(null);
  const [dragOverride, setDragOverride] = useState<Map<string, { x: number; y: number }>>(new Map());
  const dragState = useRef<{ id: string; moved: boolean } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    api<GraphData>("/connections/graph").then(setData).catch(() => setData({ nodes: [], links: [] }));
  }, []);

  const basePositions = useMemo(() => (data ? layout(data) : null), [data]);
  const positions = useMemo(() => {
    if (!basePositions) return null;
    const merged = new Map(basePositions);
    for (const [id, p] of dragOverride) merged.set(id, p);
    return merged;
  }, [basePositions, dragOverride]);

  function svgPoint(e: React.PointerEvent): { x: number; y: number } {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * SIZE,
      y: ((e.clientY - rect.top) / rect.height) * SIZE,
    };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!dragState.current) return;
    const { id } = dragState.current;
    dragState.current.moved = true;
    const p = svgPoint(e);
    setDragOverride((prev) => new Map(prev).set(id, p));
  }

  if (!data || !positions) return <EmptyState>Mapping your network…</EmptyState>;
  if (data.nodes.length <= 1) {
    return <EmptyState>No connections to map yet — connect with people first.</EmptyState>;
  }

  const maxDegree = Math.max(...data.nodes.map((n) => n.degree));

  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1">
        {DEGREE_LABEL.slice(0, maxDegree + 1).map((label, degree) => (
          <span key={label} className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: DEGREE_COLOR[degree] }} />
            {label}
          </span>
        ))}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="w-full touch-none rounded-2xl border border-slate-700/60 bg-slate-800/40"
        onPointerMove={onPointerMove}
        onPointerUp={() => (dragState.current = null)}
        onPointerLeave={() => (dragState.current = null)}
      >
        {data.links.map((link, i) => {
          const a = positions.get(link.source), b = positions.get(link.target);
          if (!a || !b) return null;
          return (
            <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#475569" strokeWidth="1.5" opacity="0.6" />
          );
        })}
        {data.nodes.map((node) => {
          const p = positions.get(node.id)!;
          const isMe = node.degree === 0;
          return (
            <g
              key={node.id}
              transform={`translate(${p.x},${p.y})`}
              className={isMe ? undefined : "cursor-pointer"}
              onPointerDown={() => {
                dragState.current = { id: node.id, moved: false };
              }}
              onPointerUp={() => {
                const wasDrag = dragState.current?.moved;
                dragState.current = null;
                if (!wasDrag && !isMe) onSelect({ id: node.id, name: node.name, avatarUrl: null });
              }}
            >
              {/* oversized invisible hit target for touch */}
              <circle r="20" fill="transparent" />
              <circle
                r={isMe ? 13 : 9}
                fill={DEGREE_COLOR[Math.min(node.degree, 3)]}
                stroke="#0f172a"
                strokeWidth="2"
              />
              <text
                y={isMe ? 26 : 22}
                textAnchor="middle"
                fill="#cbd5e1"
                fontSize="10"
                fontWeight={isMe ? 700 : 400}
              >
                {node.name.length > 12 ? `${node.name.slice(0, 11)}…` : node.name}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="mt-2 text-center text-xs text-slate-500">
        Tap a node to view that person. Shows up to 3 degrees out.
      </p>
    </div>
  );
}
