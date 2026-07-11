import { useEffect, useState } from "react";
import { api, type StoreItem } from "../api";
import { useAuth } from "../auth";
import { Button, Card, EmptyState, ErrorMsg, PointsBadge, timeAgo, useToast } from "../components";

interface RedemptionRow {
  id: string;
  pointsSpent: number;
  createdAt: string;
  item: { name: string; itemType: string };
}

const TYPE_ICON: Record<string, string> = {
  sticker: "🏷️",
  shoutout: "📣",
  feature: "⚡",
  content: "🎁",
};

export function StoreScreen() {
  const { me, refresh } = useAuth();
  const [items, setItems] = useState<StoreItem[]>([]);
  const [redemptions, setRedemptions] = useState<RedemptionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const toast = useToast();

  const load = () =>
    Promise.all([
      api<StoreItem[]>("/store/items").then(setItems),
      api<RedemptionRow[]>("/store/redemptions").then(setRedemptions),
    ]).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  async function redeem(item: StoreItem) {
    setError(null);
    setBusyId(item.id);
    try {
      await api("/store/redeem", { method: "POST", body: { itemId: item.id } });
      toast(
        item.itemType === "shoutout" ? "📣 Your latest post is featured for 24h!" : `${item.name} is yours!`,
      );
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-bold">Store</h1>
        {me && <PointsBadge points={me.pointsBalance} />}
      </div>
      <ErrorMsg error={error} />

      <div className="space-y-3">
        {items.map((item) => {
          const soldOut = item.stock !== null && item.stock <= 0;
          const affordable = (me?.pointsBalance ?? 0) >= item.pointCost;
          return (
            <Card key={item.id} className="flex items-center gap-3">
              <span className="text-2xl">{TYPE_ICON[item.itemType] ?? "🎁"}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{item.name}</p>
                <p className="truncate text-xs text-slate-400">{item.description}</p>
                {item.stock !== null && (
                  <p className="text-xs text-slate-500">{soldOut ? "Sold out" : `${item.stock} left`}</p>
                )}
              </div>
              <Button
                disabled={soldOut || !affordable || busyId === item.id}
                onClick={() => redeem(item)}
              >
                ✦ {item.pointCost}
              </Button>
            </Card>
          );
        })}
      </div>

      <h2 className="mb-2 mt-6 text-sm font-semibold text-slate-300">Your redemptions</h2>
      {redemptions.length === 0 && <EmptyState>Nothing redeemed yet.</EmptyState>}
      <div className="space-y-2">
        {redemptions.map((r) => (
          <Card key={r.id} className="flex items-center justify-between py-3">
            <p className="text-sm">
              {TYPE_ICON[r.item.itemType] ?? "🎁"} {r.item.name}
            </p>
            <p className="text-xs text-slate-400">
              −{r.pointsSpent} ✦ · {timeAgo(r.createdAt)}
            </p>
          </Card>
        ))}
      </div>
    </div>
  );
}
