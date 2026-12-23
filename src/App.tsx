import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bug,
  Compass,
  Cpu,
  Database,
  FileTerminal,
  FolderLock,
  Globe,
  History,
  LayoutDashboard,
  ListChecks,
  Menu,
  MessageSquare,
  Mic,
  Network,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch, setSessionToken } from './lib/api.ts';
import type { ModuleId, OverviewPayload, ProviderRuntimeSecrets } from './types/machina.ts';
import { CommandCenter } from './components/CommandCenter.tsx';
import { ConversationView } from './components/ConversationView.tsx';
import { AgentsView } from './components/AgentsView.tsx';
import { MemoryView } from './components/MemoryView.tsx';
import { VoiceView } from './components/VoiceView.tsx';
import { ModelsView } from './components/ModelsView.tsx';
import { HandsView } from './components/HandsView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { ResearchView } from './components/ResearchView.tsx';
import { SecurityView } from './components/SecurityView.tsx';
import { MonitoringView } from './components/MonitoringView.tsx';
import { LogsDiagnosticsView } from './components/LogsDiagnosticsView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { FounderAuthModal } from './components/FounderAuthModal.tsx';
import { OracleView, type OracleTab } from './components/OracleView.tsx';
import { EvolutionView, type EvolutionTab } from './components/EvolutionView.tsx';

type NavGroup = 'Core Command' | 'ORACLE Intelligence' | 'Autonomous Systems' | 'Operations & Governance';

interface NavItem {
  id: ModuleId;
  label: string;
  icon: typeof LayoutDashboard;
  group: NavGroup;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'command', label: 'Command Center', icon: LayoutDashboard, group: 'Core Command' },
  { id: 'conversation', label: 'AI Conversation', icon: MessageSquare, group: 'Core Command' },
  { id: 'memory', label: 'Institutional Memory', icon: Database, group: 'Core Command' },
  { id: 'voice', label: 'Voice Center', icon: Mic, group: 'Core Command' },

  { id: 'world', label: 'World Intelligence', icon: Globe, group: 'ORACLE Intelligence' },
  { id: 'oracle', label: 'Oracle Forecast Center', icon: Compass, group: 'ORACLE Intelligence' },
  { id: 'events', label: 'Global Event Monitor', icon: Activity, group: 'ORACLE Intelligence' },
  { id: 'pred_history', label: 'Prediction History', icon: History, group: 'ORACLE Intelligence' },
  { id: 'pred_accuracy', label: 'Prediction Accuracy', icon: BarChart3, group: 'ORACLE Intelligence' },
  { id: 'research', label: 'Research Center', icon: BookOpen, group: 'ORACLE Intelligence' },

  { id: 'audit', label: 'Self-Audit Center', icon: ShieldCheck, group: 'Autonomous Systems' },
  { id: 'bugs', label: 'Bug Detection', icon: Bug, group: 'Autonomous Systems' },
  { id: 'repairs', label: 'Autonomous Repair Center', icon: Wrench, group: 'Autonomous Systems' },
  { id: 'improvement', label: 'Self-Improvement Center', icon: Sparkles, group: 'Autonomous Systems' },
  { id: 'agents', label: 'Agent Activity', icon: Network, group: 'Autonomous Systems' },

  { id: 'models', label: 'Models & Providers', icon: Cpu, group: 'Operations & Governance' },
  { id: 'hands', label: 'System Hands', icon: FolderLock, group: 'Operations & Governance' },
  { id: 'tasks', label: 'Task Manager', icon: ListChecks, group: 'Operations & Governance' },
  { id: 'docs', label: 'Documentation Vault', icon: BookOpen, group: 'Operations & Governance' },
  { id: 'monitoring', label: 'System Health', icon: Activity, group: 'Operations & Governance' },
  { id: 'security', label: 'Security Monitor', icon: Shield, group: 'Operations & Governance' },
  { id: 'approvals', label: 'Founder Approval Center', icon: ShieldAlert, group: 'Operations & Governance' },
  { id: 'logs', label: 'Logs & Diagnostics', icon: FileTerminal, group: 'Operations & Governance' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'Operations & Governance' },
];

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('command');
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  // Session-only custom provider keys/sensitive headers held strictly in JS memory
  const [runtimeSecrets, setRuntimeSecrets] = useState<Record<string, ProviderRuntimeSecrets>>({});

  const updateRuntimeSecrets = useCallback((providerId: string, secrets: ProviderRuntimeSecrets | null) => {
    setRuntimeSecrets((prev) => {
      if (!secrets) {
        const next = { ...prev };
        delete next[providerId];
        return next;
      }
      return { ...prev, [providerId]: secrets };
    });
  }, []);

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiFetch<OverviewPayload>('/api/overview');
      setOverview(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setSessionToken(null);
    loadOverview();
  };

  const navigate = (mod: ModuleId) => {
    setActiveModule(mod);
    setDrawerOpen(false);
  };

  const activeNav = NAV_ITEMS.find((n) => n.id === activeModule) ?? NAV_ITEMS[0];
  const groups: NavGroup[] = [
    'Core Command',
    'ORACLE Intelligence',
    'Autonomous Systems',
    'Operations & Governance',
  ];

  const renderModule = () => {
    switch (activeModule) {
      case 'command':
        return (
          <CommandCenter
            overview={overview}
            loading={loading}
            onNavigate={navigate}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        );
      case 'conversation':
        return overview ? (
          <ConversationView
            activeModel={overview.activeModel}
            settings={overview.settings}
            providers={overview.providers}
            runtimeSecrets={runtimeSecrets}
            emergencyStop={overview.emergencyStop}
            onRefreshOverview={loadOverview}
          />
        ) : null;
      case 'agents':
        return <AgentsView emergencyStop={Boolean(overview?.emergencyStop)} onRefreshOverview={loadOverview} />;
      case 'memory':
        return (
          <MemoryView
            authenticated={Boolean(overview?.auth.authenticated)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onRefreshOverview={loadOverview}
          />
        );
      case 'voice':
        return overview ? (
          <VoiceView
            settings={overview.settings}
            providers={overview.providers}
            runtimeSecrets={runtimeSecrets}
            emergencyStop={overview.emergencyStop}
            onSettingsUpdated={loadOverview}
          />
        ) : null;
      case 'models':
        return overview ? (
          <ModelsView
            settings={overview.settings}
            runtimeSecrets={runtimeSecrets}
            onUpdateRuntimeSecrets={updateRuntimeSecrets}
            onRefreshOverview={loadOverview}
          />
        ) : null;
      case 'world':
      case 'oracle':
      case 'events':
      case 'pred_history':
      case 'pred_accuracy':
        return (
          <OracleView
            activeTab={activeModule as OracleTab}
            emergencyStop={Boolean(overview?.emergencyStop)}
            onSelectTab={(tab) => navigate(tab)}
            onRefreshOverview={loadOverview}
          />
        );
      case 'audit':
      case 'bugs':
      case 'repairs':
      case 'improvement':
        return (
          <EvolutionView
            activeTab={activeModule as EvolutionTab}
            emergencyStop={Boolean(overview?.emergencyStop)}
            onSelectTab={(tab) => navigate(tab)}
            onRefreshOverview={loadOverview}
          />
        );
      case 'hands':
        return <HandsView initialDir="" onRefreshOverview={loadOverview} />;
      case 'docs':
        return <HandsView initialDir="docs" onRefreshOverview={loadOverview} />;
      case 'tasks':
        return <TasksView onRefreshOverview={loadOverview} />;
      case 'research':
        return <ResearchView emergencyStop={Boolean(overview?.emergencyStop)} onRefreshOverview={loadOverview} />;
      case 'security':
      case 'approvals':
        return overview ? (
          <SecurityView
            auth={overview.auth}
            emergencyStop={overview.emergencyStop}
            onOpenAuth={() => setAuthModalOpen(true)}
            onLogout={handleLogout}
            onRefreshOverview={loadOverview}
          />
        ) : null;
      case 'monitoring':
        return <MonitoringView />;
      case 'logs':
        return <LogsDiagnosticsView />;
      case 'settings':
        return overview ? (
          <SettingsView
            settings={overview.settings}
            authenticated={overview.auth.authenticated}
            onOpenAuth={() => setAuthModalOpen(true)}
            onRefreshOverview={loadOverview}
          />
        ) : null;
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#EAE7E0] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-[#23262E] bg-[#0B0C0F] sticky top-0 h-screen">
        <div className="px-6 py-5 border-b border-[#23262E] flex items-center gap-3">
          <img
            src="/assets/aistudio/image_0936d4cb.png"
            alt="CAPODECINA MACHINA logo"
            className="w-10 h-10 object-contain shrink-0"
          />
          <button
            onClick={() => navigate('command')}
            className="text-left min-w-0 cursor-pointer"
          >
            <div className="font-display-serif text-sm font-semibold tracking-wider text-[#F2EEE4] truncate">
              CAPODECINA
            </div>
            <div className="text-[11px] tracking-[0.18em] text-[#C5A059] truncate">MACHINA</div>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {groups.map((grp) => (
            <div key={grp} className="space-y-0.5">
              <div className="px-3 pb-1 text-[11px] font-medium text-[#6B6D75]">{grp}</div>
              {NAV_ITEMS.filter((i) => i.group === grp).map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                const showApprovals =
                  (item.id === 'approvals' || item.id === 'security') && (overview?.pendingApprovals ?? 0) > 0;
                const showIncidents =
                  item.id === 'audit' && (overview?.oracleSummary?.openIncidents ?? 0) > 0;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#171920] text-[#C5A059] font-medium'
                        : 'text-[#9B9DA6] hover:text-[#EAE7E0] hover:bg-[#121318]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5 truncate">
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {showApprovals && (
                      <span className="font-mono text-[11px] tabular-nums text-[#C5A059]">
                        {overview?.pendingApprovals}
                      </span>
                    )}
                    {showIncidents && (
                      <span className="font-mono text-[11px] tabular-nums text-amber-400">
                        {overview?.oracleSummary?.openIncidents}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="px-5 py-4 border-t border-[#23262E] text-[11px] text-[#8C8E96] space-y-1">
          <div className="text-[#EAE7E0] font-medium">{overview?.settings.founderName || 'LA NOX'}</div>
          <div>ATLIERS · Project Owner</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/75" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-72 max-w-[82vw] bg-[#0B0C0F] border-r border-[#23262E] flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-[#23262E] flex items-center justify-between">
              <span className="font-display-serif text-sm tracking-wider text-[#F2EEE4]">CAPODECINA MACHINA</span>
              <button onClick={() => setDrawerOpen(false)} className="text-[#8C8E96] cursor-pointer" aria-label="Close navigation">
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-4">
              {groups.map((grp) => (
                <div key={grp} className="space-y-1">
                  <div className="px-3 text-[11px] text-[#6B6D75]">{grp}</div>
                  {NAV_ITEMS.filter((i) => i.group === grp).map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-xs cursor-pointer ${
                          activeModule === item.id ? 'bg-[#171920] text-[#C5A059]' : 'text-[#9B9DA6]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 px-6 border-b border-[#23262E] bg-[#09090B]/95 backdrop-blur-sm flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden text-[#9B9DA6] hover:text-[#EAE7E0] cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-[#8C8E96] truncate">
              <span>ATLIERS</span>
              <span className="mx-2 text-[#3A3F4B]">/</span>
              <span className="text-[#EAE7E0] font-medium">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {overview?.emergencyStop && (
              <button
                onClick={() => navigate('security')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-400 hover:text-red-300 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Stop Engaged
              </button>
            )}
            <button
              onClick={() => (overview?.auth.authenticated ? navigate('security') : setAuthModalOpen(true))}
              className="px-3.5 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {overview?.auth.authenticated
                ? 'Founder Verified'
                : overview?.auth.isClaimed
                  ? 'Founder Sign In'
                  : 'Claim Passcode'}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1380px] mx-auto px-6 py-8">{renderModule()}</main>
      </div>

      {authModalOpen && overview && (
        <FounderAuthModal
          auth={overview.auth}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={loadOverview}
        />
      )}
    </div>
  );
}
