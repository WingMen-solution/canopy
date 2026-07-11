import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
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
      className={`rounded-xl px-4 py-2 text-sm font-semibold transition-all active:scale-95 disabled:cursor-not-allowed ${styles} ${className}`}
      {...props}
    />
  );
}

export function Avatar({ user, size = 40 }: { user: UserLite; size?: number }) {
  if (user.avatarUrl?.startsWith("emoji:")) {
    return (
      <div
        className="flex items-center justify-center rounded-full bg-slate-700 shrink-0"
        style={{ width: size, height: size, fontSize: size * 0.55 }}
      >
        {user.avatarUrl.slice(6)}
      </div>
    );
  }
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

export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="py-8 text-center">
      <p className="text-sm text-slate-400">{children}</p>
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}

export function ScreenTitle({ children }: { children: ReactNode }) {
  return <h1 className="mb-4 text-xl font-bold">{children}</h1>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

export function SkeletonCard() {
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-3">
        <Skeleton className="h-9 w-9 rounded-full" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      </div>
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-2/3" />
    </Card>
  );
}

/** "2h ago" style relative timestamps. */
export function timeAgo(iso: string): string {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

// ---------- Toasts ----------

interface Toast {
  id: number;
  message: string;
  kind: "success" | "error" | "points";
}

const ToastContext = createContext<(message: string, kind?: Toast["kind"]) => void>(() => {});

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const push = useCallback((message: string, kind: Toast["kind"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts, { id, message, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 2600);
  }, []);

  const kindStyles = {
    success: "bg-emerald-500 text-slate-950",
    error: "bg-rose-500 text-white",
    points: "bg-amber-400 text-slate-950",
  };

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-4"
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast-in rounded-full px-4 py-2 text-sm font-semibold shadow-lg ${kindStyles[toast.kind]}`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// ---------- Tab-bar icons (SVG, not emoji — native look) ----------

function Svg({ d, filled }: { d: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={filled ? 0 : 1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

export const TabIcons: Record<string, (active: boolean) => ReactNode> = {
  feed: (a) => (
    <Svg filled={a} d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />
  ),
  network: (a) => (
    <Svg
      filled={a}
      d="M12 2a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 12 2zM5 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm14 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm-8.6-5.2-3.2 4m8.4-4 3.2 4M8 18h8"
    />
  ),
  tree: (a) => (
    <Svg
      filled={a}
      d="M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM6 15a3 3 0 1 1 0 6 3 3 0 0 1 0-6zm12 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 9v3m0 0-4.5 3.5M12 12l4.5 3.5"
    />
  ),
  store: (a) => (
    <Svg filled={a} d="M6 7V6a6 6 0 1 1 12 0v1h3l-1 14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1L3 7h3zm2 0h8V6a4 4 0 1 0-8 0v1z" />
  ),
  profile: (a) => (
    <Svg filled={a} d="M12 3a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM4 21a8 8 0 0 1 16 0z" />
  ),
};
