import type { ButtonHTMLAttributes, ReactNode } from "react";
import type { UserLite } from "./api";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-2xl bg-slate-800/70 border border-slate-700/60 p-4 ${className}`}>
      {children}
    </div>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "ghost" | "danger" }) {
  const styles = {
    primary: "bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:bg-slate-600 disabled:text-slate-400",
    ghost: "bg-slate-700/60 text-slate-100 hover:bg-slate-600/60",
    danger: "bg-rose-500/90 text-white hover:bg-rose-400",
  }[variant];
  return (
    <button
      className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${styles} ${className}`}
      {...props}
    />
  );
}

export function Avatar({ user, size = 40 }: { user: UserLite; size?: number }) {
  const initials = user.name
    .split(/\s+/)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div
      className="flex items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-cyan-600 font-bold text-slate-950 shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials}
    </div>
  );
}

export function PointsBadge({ points }: { points: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2.5 py-0.5 text-sm font-semibold text-amber-300">
      ✦ {points.toLocaleString()}
    </span>
  );
}

export function ErrorMsg({ error }: { error: string | null }) {
  if (!error) return null;
  return <p className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-sm text-rose-300">{error}</p>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="py-8 text-center text-sm text-slate-400">{children}</p>;
}

export function ScreenTitle({ children }: { children: ReactNode }) {
  return <h1 className="mb-4 text-xl font-bold">{children}</h1>;
}
