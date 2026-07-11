import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, type Me, type UserLite } from "../api";
import { useAuth } from "../auth";
import { Avatar, Button, Card, PointsBadge, ScreenTitle, useToast } from "../components";

const AVATAR_EMOJI = ["🦊", "🐼", "🦁", "🐸", "🦉", "🐯", "🦋", "🐢", "🌸", "⚡", "🌙", "🔥"];

interface RedemptionRow {
  id: string;
  item: { name: string; itemType: string };
}

function EditSheet({ me, onClose }: { me: Me; onClose: () => void }) {
  const { refresh } = useAuth();
  const [name, setName] = useState(me.name);
  const [emoji, setEmoji] = useState(me.avatarUrl?.startsWith("emoji:") ? me.avatarUrl.slice(6) : "");
  const toast = useToast();

  async function save() {
    try {
      await api("/users/me", { method: "PATCH", body: { name, avatarEmoji: emoji } });
      await refresh();
      toast("Profile updated");
      onClose();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60" onClick={onClose}>
      <div
        className="toast-in w-full rounded-t-3xl border-t border-slate-700 bg-slate-800 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-slate-600" />
        <h2 className="mb-3 text-base font-bold">Edit profile</h2>
        <input
          className="mb-3 w-full rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2.5 text-sm focus:border-emerald-500 focus:outline-none"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Display name"
        />
        <p className="mb-2 text-xs font-semibold text-slate-400">Avatar</p>
        <div className="mb-4 flex flex-wrap gap-2">
          <button
            className={`flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold ${
              emoji === "" ? "ring-2 ring-emerald-400" : ""
            } bg-gradient-to-br from-emerald-500 to-cyan-600 text-slate-950`}
            onClick={() => setEmoji("")}
          >
            Aa
          </button>
          {AVATAR_EMOJI.map((e) => (
            <button
              key={e}
              className={`flex h-10 w-10 items-center justify-center rounded-full bg-slate-700 text-xl ${
                emoji === e ? "ring-2 ring-emerald-400" : ""
              }`}
              onClick={() => setEmoji(e)}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={save}>
            Save
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ProfileScreen() {
  const { me, refresh, logout } = useAuth();
  const [switchTarget, setSwitchTarget] = useState("");
  const [searchResults, setSearchResults] = useState<UserLite[]>([]);
  const [streak, setStreak] = useState(0);
  const [stickers, setStickers] = useState<RedemptionRow[]>([]);
  const [editing, setEditing] = useState(false);
  const toast = useToast();

  useEffect(() => {
    api<{ streak: number }>("/points/streak").then((r) => setStreak(r.streak)).catch(() => {});
    api<RedemptionRow[]>("/store/redemptions")
      .then((rows) => setStickers(rows.filter((r) => r.item.itemType === "sticker")))
      .catch(() => {});
  }, []);

  if (!me) return null;

  async function checkin() {
    try {
      const result = await api<{ streak: number; points: number }>("/points/checkin", { method: "POST" });
      setStreak(result.streak);
      toast(`+${result.points} ✦ · day ${result.streak} streak`, "points");
      await refresh();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  async function searchParent(q: string) {
    setSwitchTarget(q);
    if (q.trim().length < 2) return setSearchResults([]);
    setSearchResults(await api<UserLite[]>(`/users/search?q=${encodeURIComponent(q)}`));
  }

  async function requestSwitch(newParent: UserLite) {
    try {
      await api("/switches", { method: "POST", body: { newParentId: newParent.id } });
      toast(`Switch request sent to ${newParent.name}`);
      setSwitchTarget("");
      setSearchResults([]);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  async function shareInvite() {
    const url = `${window.location.origin}/join?invite=${me!.inviteCode}`;
    const text = `Join me on Canopy — sign up with my invite link:`;
    if (navigator.share) {
      await navigator.share({ title: "Canopy", text, url }).catch(() => {});
    } else {
      await navigator.clipboard?.writeText(url);
      toast("Invite link copied");
    }
  }

  return (
    <div>
      <ScreenTitle>Profile</ScreenTitle>

      <Card className="mb-4 text-center">
        <div className="flex flex-col items-center gap-2">
          <button onClick={() => setEditing(true)}>
            <Avatar user={me} size={64} />
          </button>
          <p className="text-lg font-bold">{me.name}</p>
          <p className="text-sm text-slate-400">{me.email}</p>
          <div className="flex items-center gap-2">
            <PointsBadge points={me.pointsBalance} />
            {streak > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-400/15 px-2.5 py-0.5 text-sm font-semibold text-orange-300">
                🔥 {streak} day{streak > 1 ? "s" : ""}
              </span>
            )}
          </div>
        </div>
        {stickers.length > 0 && (
          <div className="mt-3 flex justify-center gap-1 text-lg">
            {stickers.slice(0, 8).map((s) => (
              <span key={s.id} title={s.item.name}>
                {s.item.name.includes("Rocket") ? "🚀" : "⭐"}
              </span>
            ))}
          </div>
        )}
        <div className="mt-4 flex justify-center gap-2">
          <Button onClick={checkin}>Check in 🔥</Button>
          <Button variant="ghost" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button variant="ghost" onClick={logout}>
            Log out
          </Button>
        </div>
      </Card>

      <Card className="mb-4 divide-y divide-slate-700/60 p-0">
        <Link to="/ledger" className="flex items-center justify-between px-4 py-3 text-sm font-semibold active:bg-slate-700/40">
          <span>✦ Points ledger</span>
          <span className="text-slate-500">›</span>
        </Link>
        <Link to="/switches" className="flex items-center justify-between px-4 py-3 text-sm font-semibold active:bg-slate-700/40">
          <span>⇄ Switch requests</span>
          <span className="text-slate-500">›</span>
        </Link>
      </Card>

      <Card className="mb-4">
        <h2 className="mb-1 text-sm font-semibold text-slate-300">Invite friends</h2>
        <p className="mb-3 text-xs text-slate-500">
          People who join with your link land in your reward tree — you earn half of every point they
          earn, forever.
        </p>
        <Button className="w-full" onClick={shareInvite}>
          Share invite link
        </Button>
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
              className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm active:bg-slate-700/50"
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
          <p className="text-sm text-slate-400">No children yet — share your invite link above.</p>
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

      {editing && <EditSheet me={me} onClose={() => setEditing(false)} />}
    </div>
  );
}
