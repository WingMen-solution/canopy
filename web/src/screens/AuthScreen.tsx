import { useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { Button, ErrorMsg } from "../components";

export function AuthScreen() {
  const { login } = useAuth();
  // Invite links (/join?invite=CODE) land here logged-out: prefill + jump to signup
  const inviteFromUrl = new URLSearchParams(window.location.search).get("invite") ?? "";
  const [mode, setMode] = useState<"login" | "signup">(inviteFromUrl ? "signup" : "login");
  const [form, setForm] = useState({ name: "", email: "", password: "", inviteCode: inviteFromUrl });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body =
        mode === "login"
          ? { email: form.email, password: form.password }
          : { ...form, inviteCode: form.inviteCode || undefined };
      const res = await api<{ token: string }>(`/auth/${mode}`, { method: "POST", body });
      await login(res.token);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const input =
    "w-full rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none";

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-10">
      <div className="mb-8 text-center">
        <div className="mb-2 text-4xl">🌳</div>
        <h1 className="text-2xl font-bold">Canopy</h1>
        <p className="mt-1 text-sm text-slate-400">Grow your network. Earn together.</p>
      </div>

      <form onSubmit={submit} className="space-y-3">
        {mode === "signup" && (
          <input
            className={input}
            placeholder="Your name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
        )}
        <input
          className={input}
          type="email"
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          required
        />
        <input
          className={input}
          type="password"
          placeholder="Password (min 8 characters)"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
          minLength={mode === "signup" ? 8 : undefined}
        />
        {mode === "signup" && (
          <>
            {inviteFromUrl && form.inviteCode === inviteFromUrl && (
              <p className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 text-sm text-emerald-300">
                🌳 You've been invited — you'll join your inviter's tree.
              </p>
            )}
            <input
              className={input}
              placeholder="Invite code (optional)"
              value={form.inviteCode}
              onChange={(e) => setForm({ ...form, inviteCode: e.target.value })}
            />
          </>
        )}
        <ErrorMsg error={error} />
        <Button type="submit" className="w-full py-3" disabled={busy}>
          {busy ? "…" : mode === "login" ? "Log in" : "Create account"}
        </Button>
      </form>

      <button
        className="mt-4 text-center text-sm text-slate-400 hover:text-slate-200"
        onClick={() => setMode(mode === "login" ? "signup" : "login")}
      >
        {mode === "login" ? "No account? Sign up" : "Have an account? Log in"}
      </button>
    </div>
  );
}
