import { useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Bot,
  CheckSquare,
  FlaskConical,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  PhoneCall,
  Plug,
  Rocket,
  X,
} from "lucide-react";
import { api, tokenStore, type ConversationListItem, type Me } from "../lib/api";
import { useLiveUpdates } from "../lib/live";
import { cx } from "./ui";

const NAV = [
  { to: "/start", label: "Get started", icon: Rocket },
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/inbox", label: "Inbox", icon: Inbox },
  { to: "/calls", label: "Calls", icon: PhoneCall },
  { to: "/tasks", label: "Tasks", icon: CheckSquare },
  { to: "/knowledge", label: "Knowledge", icon: BookOpen },
  { to: "/agent", label: "AI agent", icon: Bot },
  { to: "/channels", label: "Channels", icon: Plug },
  { to: "/playground", label: "Test your AI", icon: FlaskConical },
];

export function Layout() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const live = useLiveUpdates();
  const me = useQuery({ queryKey: ["me"], queryFn: () => api<Me>("/api/auth/me") });
  const waiting = useQuery({
    queryKey: ["conversations", "handover-count"],
    queryFn: () => api<ConversationListItem[]>("/api/conversations?status=handover"),
  });
  const needHuman = waiting.data?.length ?? 0;

  const logout = () => {
    tokenStore.clear();
    navigate("/login");
  };

  const nav = (
    <nav className="grid gap-1" aria-label="Main">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cx(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition",
              isActive ? "bg-white/10 text-white" : "text-white/65 hover:bg-white/5 hover:text-white",
            )
          }
        >
          <Icon size={18} />
          <span className="flex-1">{label}</span>
          {to === "/inbox" && needHuman > 0 && (
            <span className="rounded-full bg-coral px-2 py-0.5 text-xs font-bold text-ink" title="Waiting for a human">
              {needHuman}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex h-full">
      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-ink p-4 text-white transition-transform lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="mb-8 flex items-center gap-2.5 px-2 pt-1">
          <span className="h-6 w-6 rounded-full bg-[radial-gradient(circle_at_35%_35%,#ffd2b8,#ff6a3d_45%,#e8461b)] shadow-[0_0_18px_rgba(255,106,61,.6)]" />
          <span className="text-xl font-extrabold">Aura</span>
          <button className="ml-auto rounded p-1 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>
        {nav}
        <div className="mt-auto grid gap-3 border-t border-white/10 pt-4">
          <div className="px-2">
            <p className="truncate text-sm font-semibold">{me.data?.organization.name ?? "…"}</p>
            <p className="truncate text-xs text-white/55">{me.data?.user.email}</p>
            <p className="mt-2 flex items-center gap-1.5 text-xs text-white/55">
              <span className={cx("h-2 w-2 rounded-full", live ? "bg-emerald-400" : "bg-white/30")} />
              {live ? "Live updates on" : "Connecting…"}
            </p>
          </div>
          <button onClick={logout} className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm text-white/65 hover:bg-white/5 hover:text-white">
            <LogOut size={16} /> Log out
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-ink/40 lg:hidden" onClick={() => setOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b border-line bg-white px-4 py-3 lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-ink/5" aria-label="Open menu">
            <Menu size={20} />
          </button>
          <span className="font-bold">Aura</span>
        </div>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
