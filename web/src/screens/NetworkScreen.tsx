import { useEffect, useState } from "react";
import { api, type UserLite } from "../api";
import { Avatar, Button, Card, EmptyState, ErrorMsg, ScreenTitle } from "../components";
import { ConnectionGraph } from "./ConnectionGraph";

interface UserDetail extends UserLite {
  degreeLabel: string;
  connectionStatus: string | null;
  connectionRequestedByMe: boolean;
}

interface ConnectionRow {
  id: string;
  status: string;
  requestedByMe: boolean;
  other: UserLite;
}

export function NetworkScreen() {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<UserLite[]>([]);
  const [selected, setSelected] = useState<UserDetail | null>(null);
  const [connections, setConnections] = useState<ConnectionRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "graph">("list");

  const loadConnections = () => api<ConnectionRow[]>("/connections").then(setConnections).catch(() => {});
  useEffect(() => {
    loadConnections();
  }, []);

  async function search(text: string) {
    setQ(text);
    setSelected(null);
    if (text.trim().length < 2) return setResults([]);
    setResults(await api<UserLite[]>(`/users/search?q=${encodeURIComponent(text)}`));
  }

  async function open(user: UserLite) {
    setSelected(await api<UserDetail>(`/users/${user.id}`));
  }

  async function connect(user: UserDetail) {
    setError(null);
    try {
      await api("/connections/request", { method: "POST", body: { userId: user.id } });
      await Promise.all([open(user), loadConnections()]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function respond(row: ConnectionRow, action: "accept" | "block") {
    await api(`/connections/${row.id}/respond`, { method: "POST", body: { action } });
    await loadConnections();
  }

  const pendingIncoming = connections.filter((c) => c.status === "pending" && !c.requestedByMe);
  const accepted = connections.filter((c) => c.status === "accepted");

  return (
    <div>
      <ScreenTitle>Network</ScreenTitle>

      <div className="mb-3 flex gap-2">
        {(["list", "graph"] as const).map((v) => (
          <button
            key={v}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold capitalize ${
              view === v ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`}
            onClick={() => setView(v)}
          >
            {v === "list" ? "List" : "Graph"}
          </button>
        ))}
      </div>

      <input
        className="mb-3 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
        placeholder="Search people…"
        value={q}
        onChange={(e) => search(e.target.value)}
      />
      <ErrorMsg error={error} />

      {selected && (
        <Card className="mb-4">
          <div className="flex items-center gap-3">
            <Avatar user={selected} size={48} />
            <div className="flex-1">
              <p className="font-semibold">{selected.name}</p>
              <p className="text-xs text-emerald-400">
                {selected.degreeLabel === "0"
                  ? "That's you"
                  : `${{ "1": "1st", "2": "2nd", "3": "3rd" }[selected.degreeLabel] ?? selected.degreeLabel} degree connection`}
              </p>
            </div>
            {selected.connectionStatus === null && (
              <Button onClick={() => connect(selected)}>Connect</Button>
            )}
            {selected.connectionStatus === "pending" && (
              <span className="text-xs text-slate-400">
                {selected.connectionRequestedByMe ? "Request sent" : "Awaiting your response below"}
              </span>
            )}
            {selected.connectionStatus === "accepted" && (
              <span className="text-xs text-emerald-400">Connected ✓</span>
            )}
          </div>
        </Card>
      )}

      {results.length > 0 && !selected && (
        <Card className="mb-4">
          {results.map((u) => (
            <button
              key={u.id}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left text-sm hover:bg-slate-700/50"
              onClick={() => open(u)}
            >
              <Avatar user={u} size={32} /> {u.name}
            </button>
          ))}
        </Card>
      )}

      {view === "graph" && <ConnectionGraph onSelect={open} />}

      {view === "list" && pendingIncoming.length > 0 && (
        <>
          <h2 className="mb-2 text-sm font-semibold text-slate-300">Incoming requests</h2>
          <div className="mb-4 space-y-2">
            {pendingIncoming.map((row) => (
              <Card key={row.id} className="flex items-center gap-3">
                <Avatar user={row.other} size={36} />
                <p className="flex-1 text-sm font-semibold">{row.other.name}</p>
                <Button onClick={() => respond(row, "accept")}>Accept</Button>
                <Button variant="ghost" onClick={() => respond(row, "block")}>
                  Ignore
                </Button>
              </Card>
            ))}
          </div>
        </>
      )}

      {view === "list" && (
        <>
          <h2 className="mb-2 text-sm font-semibold text-slate-300">Your connections ({accepted.length})</h2>
          {accepted.length === 0 && (
            <EmptyState
              action={
                <Button variant="ghost" onClick={() => document.querySelector<HTMLInputElement>("input")?.focus()}>
                  Find people
                </Button>
              }
            >
              No connections yet.
            </EmptyState>
          )}
          <div className="space-y-2">
            {accepted.map((row) => (
              <Card key={row.id} className="flex items-center gap-3 py-3">
                <Avatar user={row.other} size={36} />
                <p className="text-sm font-semibold">{row.other.name}</p>
              </Card>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
