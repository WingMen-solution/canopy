import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type LedgerTx } from "../api";
import { useAuth } from "../auth";
import { Card, EmptyState, PointsBadge } from "../components";

const FILTERS = ["all", "earned", "spent"] as const;
type Filter = (typeof FILTERS)[number];

export function LedgerScreen() {
  const { me } = useAuth();
  const [filter, setFilter] = useState<Filter>("all");
  const [txs, setTxs] = useState<LedgerTx[]>([]);

  useEffect(() => {
    api<LedgerTx[]>(`/points/ledger?filter=${filter}`).then(setTxs).catch(() => {});
  }, [filter]);

  function describe(tx: LedgerTx) {
    if (tx.pointsEarned < 0) return "Store redemption";
    const action = tx.action?.label ?? "Points";
    if (tx.depthFromSource === 0) return action;
    return `${action} by ${tx.source?.name ?? "someone"} (level ${tx.depthFromSource} below you)`;
  }

  return (
    <div>
      <Link to="/profile" className="mb-2 inline-block text-sm text-slate-400 hover:text-slate-200">
        ‹ Profile
      </Link>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Points Ledger</h1>
        {me && <PointsBadge points={me.pointsBalance} />}
      </div>

      <div className="mb-4 flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${
              filter === f ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      {txs.length === 0 && <EmptyState>No transactions yet.</EmptyState>}
      <div className="space-y-2">
        {txs.map((tx) => (
          <Card key={tx.id} className="flex items-center justify-between py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{describe(tx)}</p>
              <p className="text-xs text-slate-500">{new Date(tx.createdAt).toLocaleString()}</p>
            </div>
            <p
              className={`ml-3 text-sm font-bold ${
                tx.pointsEarned >= 0 ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {tx.pointsEarned >= 0 ? "+" : ""}
              {tx.pointsEarned}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}
