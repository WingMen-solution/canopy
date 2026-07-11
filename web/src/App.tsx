import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api, type Badges } from "./api";
import { AuthProvider, useAuth } from "./auth";
import { TabIcons, ToastProvider } from "./components";
import { AuthScreen } from "./screens/AuthScreen";
import { FeedScreen } from "./screens/FeedScreen";
import { NetworkScreen } from "./screens/NetworkScreen";
import { TreeScreen } from "./screens/TreeScreen";
import { SwitchesScreen } from "./screens/SwitchesScreen";
import { StoreScreen } from "./screens/StoreScreen";
import { LedgerScreen } from "./screens/LedgerScreen";
import { ProfileScreen } from "./screens/ProfileScreen";

const NAV = [
  { to: "/", label: "Feed", icon: "feed" },
  { to: "/network", label: "Network", icon: "network" },
  { to: "/tree", label: "Tree", icon: "tree" },
  { to: "/store", label: "Store", icon: "store" },
  { to: "/profile", label: "Profile", icon: "profile" },
];

function useBadges(loggedIn: boolean): Badges {
  const [badges, setBadges] = useState<Badges>({ connections: 0, switches: 0 });
  useEffect(() => {
    if (!loggedIn) return;
    const load = () => api<Badges>("/users/me/badges").then(setBadges).catch(() => {});
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [loggedIn]);
  return badges;
}

function BadgeDot({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}

/** iOS Safari never prompts to install; show a one-time hint. */
function IosInstallHint() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as { standalone?: boolean }).standalone === true;
    if (isIos && !standalone && !localStorage.getItem("canopy_install_hint")) setVisible(true);
  }, []);
  if (!visible) return null;
  return (
    <div className="fixed inset-x-3 bottom-20 z-40 flex items-center gap-3 rounded-2xl border border-slate-700 bg-slate-800 p-3 text-xs text-slate-300 shadow-xl">
      <span className="text-lg">📲</span>
      <p className="flex-1">
        Install Canopy: tap <span className="font-semibold">Share</span> then{" "}
        <span className="font-semibold">Add to Home Screen</span>
      </p>
      <button
        className="font-bold text-slate-400"
        onClick={() => {
          localStorage.setItem("canopy_install_hint", "1");
          setVisible(false);
        }}
      >
        ✕
      </button>
    </div>
  );
}

function Shell() {
  const { me, loading } = useAuth();
  const { pathname } = useLocation();
  const badges = useBadges(!!me);
  // Switches and Ledger are Profile sub-pages; keep the Profile tab lit there.
  const profileSection = ["/profile", "/switches", "/ledger"].includes(pathname);

  if (loading) {
    return <div className="flex min-h-dvh items-center justify-center text-slate-400">Loading…</div>;
  }
  if (!me) return <AuthScreen />;

  const badgeFor = (icon: string) =>
    icon === "network" ? badges.connections : icon === "profile" ? badges.switches : 0;

  return (
    <div className="mx-auto max-w-md">
      <main key={pathname} className="screen-in px-4 pb-24 pt-6">
        <Routes>
          <Route path="/" element={<FeedScreen />} />
          <Route path="/network" element={<NetworkScreen />} />
          <Route path="/tree" element={<TreeScreen />} />
          <Route path="/switches" element={<SwitchesScreen />} />
          <Route path="/store" element={<StoreScreen />} />
          <Route path="/ledger" element={<LedgerScreen />} />
          <Route path="/profile" element={<ProfileScreen />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>

      <IosInstallHint />

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800 bg-slate-900/90 backdrop-blur-lg">
        <div className="mx-auto flex max-w-md justify-around pb-[env(safe-area-inset-bottom)]">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-2 text-[10px] font-medium transition-colors ${
                  isActive || (item.to === "/profile" && profileSection)
                    ? "text-emerald-400"
                    : "text-slate-500"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className="relative">
                    {TabIcons[item.icon](isActive || (item.to === "/profile" && profileSection))}
                    <BadgeDot count={badgeFor(item.icon)} />
                  </span>
                  {item.label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Shell />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
