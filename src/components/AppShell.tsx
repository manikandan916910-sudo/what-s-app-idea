import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  Link2,
  MessagesSquare,
  Inbox,
  Send,
  CalendarClock,
  History,
  Menu,
  X,
  LogOut,
  MessageSquareText,
} from 'lucide-react';
import type { AuthenticatedUser, NavSection } from '../types/was';

const ADMIN_AVATAR_URL = '/src/assets/images/admin_avatar_profile_1797686539238.jpg';

interface AppShellProps {
  user: AuthenticatedUser;
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  onLogout: () => void;
  pendingCount: number;
  pageTitle: string;
  pageSubtitle: string;
  headerAction?: ReactNode;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'connections', label: 'Connections', icon: Link2 },
  { id: 'chats', label: 'Source Chats', icon: MessagesSquare },
  { id: 'review', label: 'Message Review', icon: Inbox },
  { id: 'destination', label: 'Destination', icon: Send },
  { id: 'schedule', label: 'Schedule', icon: CalendarClock },
  { id: 'history', label: 'History', icon: History },
];

export function AppShell({
  user,
  activeSection,
  onNavigate,
  onLogout,
  pendingCount,
  pageTitle,
  pageSubtitle,
  headerAction,
  children,
}: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const handleSelect = (section: NavSection) => {
    onNavigate(section);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0B1221] text-slate-200 flex flex-col transition-transform duration-200 ease-out lg:translate-x-0 lg:static lg:shrink-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <button
            type="button"
            onClick={() => handleSelect('dashboard')}
            className="flex items-center gap-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md"
          >
            <div className="w-8 h-8 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
              <MessageSquareText className="w-4.5 h-4.5" aria-hidden="true" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight text-white whitespace-nowrap">
              WAS
            </span>
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 py-5 px-3 space-y-1 overflow-y-auto sidebar-scroll" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
                  active
                    ? 'bg-slate-800/90 text-white'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/45'
                }`}
              >
                <span className="flex items-center gap-3 whitespace-nowrap">
                  <Icon
                    className={`w-4.5 h-4.5 shrink-0 ${active ? 'text-[#22C55E]' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {item.id === 'review' && pendingCount > 0 && (
                  <span className="font-mono text-xs font-medium text-amber-300 tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/80 space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            {!avatarFailed ? (
              <img
                src={ADMIN_AVATAR_URL}
                alt={user.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-9 h-9 rounded-full object-cover shrink-0 border border-slate-700"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-slate-800 text-slate-200 flex items-center justify-center text-xs font-semibold shrink-0">
                {user.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">{user.name}</p>
              <p className="text-xs text-slate-400 truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800/70 border border-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold text-slate-900 truncate leading-tight">
                {pageTitle}
              </h1>
              <p className="hidden sm:block text-xs text-slate-500 truncate">{pageSubtitle}</p>
            </div>
          </div>
          {headerAction && <div className="shrink-0 flex items-center gap-2">{headerAction}</div>}
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
