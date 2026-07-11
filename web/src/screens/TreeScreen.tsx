import { useEffect, useState } from "react";
import { api, type TreeNode } from "../api";
import { useAuth } from "../auth";
import { Avatar, Card, EmptyState, PointsBadge, ScreenTitle } from "../components";

function Branch({ node, depth }: { node: TreeNode; depth: number }) {
  const [open, setOpen] = useState(true);
  const hasKids = node.children.length > 0;
  return (
    <div className={depth > 0 ? "ml-5 border-l border-slate-700 pl-4" : ""}>
      <div className="flex items-center gap-3 py-2">
        <Avatar user={node} size={34} />
        <div className="flex-1 min-w-0">
          <p className="truncate text-sm font-semibold">{node.name}</p>
          <p className="text-xs text-slate-500">
            {depth === 1 ? "direct child" : `level ${depth}`}
            {hasKids && ` · ${node.children.length} below`}
          </p>
        </div>
        <span className="text-xs font-semibold text-amber-300">
          +{node.pointsFlowedToMe.toLocaleString()} to you
        </span>
        {hasKids && (
          <button
            className="px-1 text-slate-500 transition-transform active:scale-90"
            onClick={() => setOpen(!open)}
          >
            {open ? "▾" : "▸"}
          </button>
        )}
      </div>
      {open &&
        node.children.map((child) => <Branch key={child.id} node={child} depth={depth + 1} />)}
    </div>
  );
}

export function TreeScreen() {
  const { me } = useAuth();
  const [tree, setTree] = useState<TreeNode[] | null>(null);

  useEffect(() => {
    api<{ children: TreeNode[] }>("/users/me/tree")
      .then((r) => setTree(r.children))
      .catch(() => setTree([]));
  }, []);

  const totalFlow = (nodes: TreeNode[]): number =>
    nodes.reduce((sum, n) => sum + n.pointsFlowedToMe + totalFlow(n.children), 0);

  return (
    <div>
      <ScreenTitle>My Tree</ScreenTitle>
      {me && (
        <Card className="mb-4 flex items-center gap-3">
          <Avatar user={me} size={44} />
          <div className="flex-1">
            <p className="font-semibold">{me.name}</p>
            <p className="text-xs text-slate-500">you — the root of this view</p>
          </div>
          {tree && <PointsBadge points={totalFlow(tree)} />}
        </Card>
      )}
      <Card>
        {tree === null && <EmptyState>Loading…</EmptyState>}
        {tree?.length === 0 && (
          <EmptyState>No descendants yet. Share your invite code to grow your tree.</EmptyState>
        )}
        {tree?.map((node) => (
          <Branch key={node.id} node={node} depth={1} />
        ))}
      </Card>
      <p className="mt-3 text-center text-xs text-slate-500">
        Shows 3 levels down. Badge = total points their actions have sent you.
      </p>
    </div>
  );
}
