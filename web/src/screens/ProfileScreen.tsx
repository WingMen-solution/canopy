import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type UserLite } from "../api";
import { useAuth } from "../auth";
import { Avatar, Button, Card, ErrorMsg, PointsBadge, ScreenTitle } from "../components";

export function ProfileScreen() {
  const { me, refresh, logout } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [switchTarget, setSwitchTarget] = useState("");
  const [searchResults, setSearchResults] = useState<UserLite[]>([]);
  const [copied, setCopied] = useState(false);

  if (!me) return null;

  async function checkin() {
    setError(null);
    setNotice(null);
    try {
      await api("/points/checkin", { method: "POST" });
      setNotice("Checked in! +5 points");
      await refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function searchParent(q: string) {
    setSwitchTarget(q);
    if (q.trim().length < 2) return setSearchResults([]);
    setSearchResults(await api<UserLite[]>(`/users/search?q=${encodeURIComponent(q)}`));
  }

  async function requestSwitch(newParent: UserLite) {
    setError(null);
    setNotice(null);
    try {
      await api("/switches", { method: "POST", body: { newParentId: newParent.id } });
      setNotice(`Switch request to ${newParent.name} sent — see the Switches tab.`);
      setSwitchTarget("");
      setSearchResults([]);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  function copyInvite() {
    navigator.clipboard?.writeText(me!.inviteCode).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <div>
      <ScreenTitle>Profile</ScreenTitle>

      <Card className="mb-4 text-center">
        <div className="flex flex-col items-center gap-2">
          <Avatar user={me} size={64} />
          <p className="text-lg font-bold">{me.name}</p>
          <p className="text-sm text-slate-400">{me.email}</p>
          <PointsBadge points={me.pointsBalance} />
        </div>
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={checkin}>Daily check-in +5</Button>
          <Button variant="ghost" onClick={logout}>
            Log out
          </Button>
        </div>
        <div className="mt-3 space-y-2">
          <ErrorMsg error={error} />
          {notice && (
            <p className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-sm text-emerald-300">
              {notice}
            </p>
          )}
        </div>
      </Card>

      <Card className="mb-4 divide-y divide-slate-700/60 p-0">
        <Link to="/ledger" className="flex items-center justify-between px-4 py-3 text-sm font-semibold hover:bg-slate-700/40">
          <span>✦ Points ledger</span>
          <span className="text-slate-500">›</span>
        </Link>
        <Link to="/switches" className="flex items-center justify-between px-4 py-3 text-sm font-semibold hover:bg-slate-700/40">
          <span>⇄ Switch requests</span>
          <span className="text-slate-500">›</span>
        </Link>
      </Card>

      <Card className="mb-4">
        <h2 className="mb-1 text-sm font-semibold text-slate-300">Your invite code</h2>
        <p className="mb-2 text-xs text-slate-500">
          New members who sign up with this code join your reward tree — you earn half of every point
          they earn.
        </p>
        <div className="flex items-center gap-2">
          <code className="flex-1 truncate rounded-lg bg-slate-900 px-3 py-2 text-xs text-emerald-300">
            {me.inviteCode}
          </code>
          <Button variant="ghost" onClick={copyInvite}>
            {copied ? "Copied!" : "Copy"}
          </Button>
        </div>
      </Card>

      <Card className="mb-4">
        <h2 className="mb-2 text-sm font-semibold text-slate-300">Reward parent</h2>
        {me.parent ? (
          <div className="flex items-center gap-3">
            <Avatar user={me.parent} size={36} />
            <p className="text-sm font-semibold">{me.parent.name}</p>
          </div>
        ) : (
          <p className="text-sm text-slate-400">No parent — you're a root node.</p>
        )}
        <div className="mt-3">
          <input
            className="w-full rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            placeholder={me.parent ? "Request a parent switch — search a name…" : "Search a user to become your parent…"}
            value={switchTarget}
            onChange={(e) => searchParent(e.target.value)}
          />
          {searchResults.map((u) => (
            <button
              key={u.id}
              className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-700/50"
              onClick={() => requestSwitch(u)}
            >
              <Avatar user={u} size={28} /> {u.name}
            </button>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="mb-2 text-sm font-semibold text-slate-300">
          Direct children ({me.children.length})
        </h2>
        {me.children.length === 0 && (
          <p className="text-sm text-slate-400">No children yet — share your invite code.</p>
        )}
        <div className="space-y-2">
          {me.children.map((c) => (
            <div key={c.id} className="flex items-center gap-3">
              <Avatar user={c} size={32} />
              <p className="text-sm">{c.name}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
