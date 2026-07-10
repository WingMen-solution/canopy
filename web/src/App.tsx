import { BrowserRouter, NavLink, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth";
import { AuthScreen } from "./screens/AuthScreen";
import { FeedScreen } from "./screens/FeedScreen";
import { NetworkScreen } from "./screens/NetworkScreen";
import { TreeScreen } from "./screens/TreeScreen";
import { SwitchesScreen } from "./screens/SwitchesScreen";
import { StoreScreen } from "./screens/StoreScreen";
import { LedgerScreen } from "./screens/LedgerScreen";
import { ProfileScreen } from "./screens/ProfileScreen";

const NAV = [
  { to: "/", label: "Feed", icon: "🏠" },
  { to: "/network", label: "Network", icon: "🔗" },
  { to: "/tree", label: "Tree", icon: "🌳" },
  { to: "/store", label: "Store", icon: "🛍️" },
  { to: "/profile", label: "Profile", icon: "👤" },
];

function Shell() {
  const { me, loading } = useAuth();

  if (loading) {
    return <div className="flex min-h-dvh items-center justify-center text-slate-400">Loading…</div>;
  }
  if (!me) return <AuthScreen />;

  return (
    <div className="mx-auto max-w-md">
      <main className="px-4 pb-24 pt-6">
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

      <nav className="fixed inset-x-0 bottom-0 border-t border-slate-800 bg-slate-900/95 backdrop-blur">
        <div className="mx-auto flex max-w-md justify-around pb-[env(safe-area-inset-bottom)]">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 px-3 py-2 text-[11px] ${
                  isActive ? "text-emerald-400" : "text-slate-400"
                }`
              }
            >
              <span className="text-lg leading-none">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>

      {/* Secondary screens reachable from profile/nav links */}
      <div className="fixed right-3 top-3 flex gap-2">
        <NavLink
          to="/switches"
          className={({ isActive }) =>
            `rounded-full px-3 py-1.5 text-xs font-semibold ${
              isActive ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`
          }
        >
          ⇄ Switches
        </NavLink>
        <NavLink
          to="/ledger"
          className={({ isActive }) =>
            `rounded-full px-3 py-1.5 text-xs font-semibold ${
              isActive ? "bg-emerald-500 text-slate-950" : "bg-slate-800 text-slate-300"
            }`
          }
        >
          ✦ Ledger
        </NavLink>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Shell />
      </AuthProvider>
    </BrowserRouter>
  );
}
