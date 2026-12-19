import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiFetch, setAuthToken, setOnUnauthorized } from './lib/api';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ConnectionsPage } from './pages/ConnectionsPage';
import { SourceChatsPage } from './pages/SourceChatsPage';
import { MessageReviewPage } from './pages/MessageReviewPage';
import { DestinationPage } from './pages/DestinationPage';
import { SchedulePage } from './pages/SchedulePage';
import { HistoryPage } from './pages/HistoryPage';
import type {
  AuthStatusResponse,
  AuthenticatedUser,
  ConnectionInfo,
  DashboardResponse,
  DestinationConfig,
  IncomingMessage,
  NavSection,
  ScheduleConfig,
  SourceChat,
} from './types/was';

const PAGE_COPY: Record<NavSection, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Overview',
    subtitle: 'Connected source chats, review queue, schedule status, and recent activity',
  },
  connections: {
    title: 'WhatsApp Connections',
    subtitle: 'Connect and verify your official Meta WhatsApp Business Cloud API account',
  },
  chats: {
    title: 'Source Chat Management',
    subtitle: 'Select and enable multiple eligible business conversations for incoming monitoring',
  },
  review: {
    title: 'Message Review',
    subtitle: 'Manually approve or reject incoming messages with automatic duplicate protection',
  },
  destination: {
    title: 'Destination Group',
    subtitle: 'Configure one officially supported Meta destination for all approved messages',
  },
  schedule: {
    title: 'Common Schedule Settings',
    subtitle: 'Set one shared sending time applied to every approved queued message',
  },
  history: {
    title: 'Message History',
    subtitle: 'Review approval decisions, scheduled slots, delivery status, and error details',
  },
};

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [bootError, setBootError] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [connection, setConnection] = useState<ConnectionInfo | null>(null);
  const [chats, setChats] = useState<SourceChat[]>([]);
  const [messages, setMessages] = useState<IncomingMessage[]>([]);
  const [destination, setDestination] = useState<DestinationConfig | null>(null);
  const [schedule, setSchedule] = useState<ScheduleConfig | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const loadAuthStatus = useCallback(async () => {
    try {
      const status = await apiFetch<AuthStatusResponse>('/api/auth/status');
      setAuthStatus(status);
      setBootError(null);
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach WAS backend server.');
    }
  }, []);

  useEffect(() => {
    setOnUnauthorized(() => {
      setUser(null);
      setDashboard(null);
    });
    void loadAuthStatus();
    return () => setOnUnauthorized(null);
  }, [loadAuthStatus]);

  const refreshWorkspace = useCallback(async () => {
    setLoadingData(true);
    try {
      const [dashRes, connRes, chatsRes, msgsRes, destRes, schedRes] = await Promise.all([
        apiFetch<DashboardResponse>('/api/dashboard'),
        apiFetch<ConnectionInfo>('/api/connection'),
        apiFetch<{ chats: SourceChat[] }>('/api/chats'),
        apiFetch<{ messages: IncomingMessage[] }>('/api/messages'),
        apiFetch<{ destination: DestinationConfig }>('/api/destination'),
        apiFetch<{ schedule: ScheduleConfig }>('/api/schedule'),
      ]);
      setDashboard(dashRes);
      setConnection(connRes);
      setChats(chatsRes.chats);
      setMessages(msgsRes.messages);
      setDestination(destRes.destination);
      setSchedule(schedRes.schedule);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void refreshWorkspace();
    }
  }, [user, refreshWorkspace]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local session regardless of network outcome
    }
    setAuthToken(null);
    setUser(null);
    setDashboard(null);
    setActiveSection('dashboard');
    await loadAuthStatus();
  };

  if (bootError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="surface-card p-6 max-w-md w-full text-center space-y-3">
          <h1 className="text-lg font-semibold text-slate-900">Unable to connect to server</h1>
          <p className="text-sm text-slate-600">{bootError}</p>
          <button
            type="button"
            onClick={() => void loadAuthStatus()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0F172A] rounded-lg hover:bg-[#1E2D48]"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Loading WAS – WhatsApp Smart Scheduler...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        authStatus={authStatus}
        onAuthenticated={(authenticatedUser) => setUser(authenticatedUser)}
        onRefreshStatus={loadAuthStatus}
      />
    );
  }

  const pendingCount = messages.filter((m) => m.approvalStatus === 'pending').length;
  const queuedMessages = messages.filter(
    (m) => m.approvalStatus === 'approved' && m.deliveryStatus === 'queued'
  );
  const copy = PAGE_COPY[activeSection];

  return (
    <AppShell
      user={user}
      activeSection={activeSection}
      onNavigate={setActiveSection}
      onLogout={handleLogout}
      pendingCount={pendingCount}
      pageTitle={copy.title}
      pageSubtitle={copy.subtitle}
      headerAction={
        <button
          type="button"
          onClick={() => void refreshWorkspace()}
          disabled={loadingData}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      }
    >
      {activeSection === 'dashboard' && (
        <DashboardPage data={dashboard} loading={loadingData} onNavigate={setActiveSection} />
      )}
      {activeSection === 'connections' && (
        <ConnectionsPage connection={connection} onUpdated={refreshWorkspace} />
      )}
      {activeSection === 'chats' && <SourceChatsPage chats={chats} onRefresh={refreshWorkspace} />}
      {activeSection === 'review' && (
        <MessageReviewPage
          messages={messages}
          chats={chats}
          schedule={schedule}
          onRefresh={refreshWorkspace}
        />
      )}
      {activeSection === 'destination' && (
        <DestinationPage
          destination={destination}
          connection={connection}
          onRefresh={refreshWorkspace}
        />
      )}
      {activeSection === 'schedule' && (
        <SchedulePage
          schedule={schedule}
          queuedMessages={queuedMessages}
          connection={connection}
          onRefresh={refreshWorkspace}
        />
      )}
      {activeSection === 'history' && (
        <HistoryPage history={messages} schedule={schedule} onRefresh={refreshWorkspace} />
      )}
    </AppShell>
  );
}
