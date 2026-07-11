import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type SwitchReq } from "../api";
import { useAuth } from "../auth";
import { Button, Card, EmptyState, ErrorMsg, ScreenTitle } from "../components";

interface HistoryEvent {
  id: string;
  eventType: string;
  childName: string;
  oldParentName: string | null;
  newParentName: string | null;
  actorName: string;
  createdAt: string;
}

const STATUS_LABEL: Record<string, string> = {
  pending_release: "Waiting for current parent to release",
  pending_accept: "Waiting for new parent to accept",
  committed: "Committed",
  rejected: "Rejected",
  expired: "Expired",
};

export function SwitchesScreen() {
  const { refresh } = useAuth();
  const [requests, setRequests] = useState<SwitchReq[]>([]);
  const [history, setHistory] = useState<HistoryEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"requests" | "history">("requests");

  const load = () =>
    Promise.all([
      api<SwitchReq[]>("/switches").then(setRequests),
      api<HistoryEvent[]>("/switches/history").then(setHistory),
    ]).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  async function act(request: SwitchReq, action: "release" | "accept" | "reject") {
    setError(null);
    try {
      await api(`/switches/${request.id}/${action}`, { method: "POST" });
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const pending = requests.filter((r) => r.status.startsWith("pending"));
  const resolved = requests.filter((r) => !r.status.startsWith("pending"));

  return (
    <div>
      <Link to="/profile" className="mb-2 inline-block text-sm text-slate-400 hover:text-slate-200">
        ‹ Profile
      </Link>
      <ScreenTitle>Switch Requests</ScreenTitle>
      <div className="mb-4 flex gap-2">
        {(["requests", "history"] as const).map((t) => (
          <button
            key={t}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold ${
              tab === t ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`}
            onClick={() => setTab(t)}
          >
            {t === "requests" ? "Requests" : "Audit history"}
          </button>
        ))}
      </div>
      <ErrorMsg error={error} />

      {tab === "requests" && (
        <>
          {pending.length === 0 && <EmptyState>No pending switch requests.</EmptyState>}
          <div className="space-y-3">
            {pending.map((r) => (
              <Card key={r.id}>
                <p className="text-sm">
                  <span className="font-semibold">{r.child.name}</span> switching from{" "}
                  <span className="font-semibold">{r.currentParent?.name ?? "no parent"}</span> to{" "}
                  <span className="font-semibold">{r.newParent.name}</span>
                </p>
                <p className="mt-1 text-xs text-amber-300">{STATUS_LABEL[r.status]}</p>
                <p className="mt-1 text-xs text-slate-500">
                  Your role: {r.myRole.replace("_", " ")} · {new Date(r.createdAt).toLocaleDateString()}
                </p>
                <div className="mt-3 flex gap-2">
                  {r.status === "pending_release" && r.myRole === "current_parent" && (
                    <Button onClick={() => act(r, "release")}>Release child</Button>
                  )}
                  {r.status === "pending_accept" && r.myRole === "new_parent" && (
                    <Button onClick={() => act(r, "accept")}>Accept child</Button>
                  )}
                  <Button variant="danger" onClick={() => act(r, "reject")}>
                    Reject
                  </Button>
                </div>
              </Card>
            ))}
          </div>
          {resolved.length > 0 && (
            <>
              <h2 className="mb-2 mt-6 text-sm font-semibold text-slate-300">Resolved</h2>
              <div className="space-y-2">
                {resolved.map((r) => (
                  <Card key={r.id} className="py-3">
                    <p className="text-sm">
                      {r.child.name}: {r.currentParent?.name ?? "—"} → {r.newParent.name}
                    </p>
                    <p className="text-xs text-slate-500">{STATUS_LABEL[r.status]}</p>
                  </Card>
                ))}
              </div>
            </>
          )}
        </>
      )}

      {tab === "history" && (
        <>
          {history.length === 0 && <EmptyState>No history yet.</EmptyState>}
          <div className="space-y-2">
            {history.map((e) => (
              <Card key={e.id} className="py-3">
                <p className="text-sm">
                  <span className="font-semibold capitalize">{e.eventType}</span> — {e.childName}
                  {e.oldParentName ? ` from ${e.oldParentName}` : ""}
                  {e.newParentName ? ` to ${e.newParentName}` : ""}
                </p>
                <p className="text-xs text-slate-500">
                  by {e.actorName} · {new Date(e.createdAt).toLocaleString()}
                </p>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
