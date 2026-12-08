import { useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from './utils/api';
import {
  AnalyticsSnapshot,
  BusinessDataset,
  BusinessProfile,
  CurrencyCode,
  NavSectionId,
  Role,
  UserAccount,
} from './shared/types';
import { AuthView, MustChangePasswordView } from './components/AuthView';
import { LayoutShell, MAIN_NAV_ITEMS } from './components/LayoutShell';
import { OverviewView } from './components/OverviewView';
import { UploadAndLedgerView } from './components/UploadAndLedgerView';
import {
  BusinessIntelligenceView,
  FinancialIntelligenceView,
  SalesIntelligenceView,
} from './components/BusinessAndFinancialViews';
import { GstTaxView } from './components/GstTaxView';
import { InventoryIntelligenceView, ProductIntelligenceView } from './components/ProductAndInventoryViews';
import { CustomerIntelligenceView, MarketingIntelligenceView } from './components/CustomerAndMarketingViews';
import {
  GrowthOpportunitiesView,
  RiskMonitoringView,
  WhatIfSimulatorView,
} from './components/RisksGrowthSimulatorViews';
import { ActionTrackerView, ReportsView } from './components/ReportsAndActionsViews';
import { AiAssistantView } from './components/AiAssistantView';
import { SettingsView } from './components/SettingsView';
import { buildAnalyticsSnapshot } from './shared/analyticsEngine';

function defaultSectionForRole(role: Role): NavSectionId {
  if (role === 'employee') return 'inventory';
  return 'overview';
}

export default function App() {
  const [isDark, setIsDark] = useState(false);
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [dataset, setDataset] = useState<BusinessDataset | null>(null);
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  const loadWorkspace = async (roleOverride?: Role) => {
    const res = await apiRequest<{
      user: UserAccount;
      dataset: BusinessDataset;
      snapshot: AnalyticsSnapshot;
    }>('/api/workspace/bootstrap');
    setUser(res.user);
    setDataset(res.dataset);
    setSnapshot(res.snapshot);
    const targetRole = roleOverride || res.user.role;
    const allowed = MAIN_NAV_ITEMS.filter((i) => i.roles.includes(targetRole)).map((i) => i.id);
    setActiveSection((prev) => (allowed.includes(prev) ? prev : defaultSectionForRole(targetRole)));
  };

  const applyWorkspace = (
    nextUser: UserAccount,
    nextDataset: BusinessDataset,
    nextSnapshot: AnalyticsSnapshot
  ) => {
    setUser(nextUser);
    setDataset(nextDataset);
    setSnapshot(nextSnapshot);
    const allowed = MAIN_NAV_ITEMS.filter((i) => i.roles.includes(nextUser.role)).map((i) => i.id);
    setActiveSection((prev) => (allowed.includes(prev) ? prev : defaultSectionForRole(nextUser.role)));
  };

  useEffect(() => {
    // Support ?autostart=1 for immediate entry or restore existing session in 1 request
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      apiRequest<{
        token: string;
        user: UserAccount;
        business: BusinessProfile;
        dataset?: BusinessDataset;
        snapshot?: AnalyticsSnapshot;
      }>('/api/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role: 'owner' }),
      })
        .then((res) => {
          setAuthToken(res.token);
          if (res.dataset && res.snapshot) {
            applyWorkspace(res.user, res.dataset, res.snapshot);
            return undefined;
          }
          return loadWorkspace(res.user.role);
        })
        .catch(() => {})
        .finally(() => setBooting(false));
      return;
    }

    apiRequest<{
      authenticated: boolean;
      user: UserAccount | null;
      dataset?: BusinessDataset;
      snapshot?: AnalyticsSnapshot;
    }>('/api/auth/session?includeWorkspace=1')
      .then((session) => {
        if (session.authenticated && session.user) {
          if (session.dataset && session.snapshot && !session.user.mustChangePassword) {
            applyWorkspace(session.user, session.dataset, session.snapshot);
            return undefined;
          }
          setUser(session.user);
          if (!session.user.mustChangePassword) {
            return loadWorkspace(session.user.role);
          }
        } else {
          setAuthToken(null);
          setUser(null);
        }
        return undefined;
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setBooting(false));
  }, []);

  const handleAuthenticated = async (payload: {
    token: string;
    user: UserAccount;
    dataset?: BusinessDataset;
    snapshot?: AnalyticsSnapshot;
  }) => {
    setAuthToken(payload.token);
    if (payload.dataset && payload.snapshot && !payload.user.mustChangePassword) {
      applyWorkspace(payload.user, payload.dataset, payload.snapshot);
      return;
    }
    setUser(payload.user);
    if (!payload.user.mustChangePassword) {
      await loadWorkspace(payload.user.role);
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setDataset(null);
    setSnapshot(null);
    setActiveSection('overview');
  };

  const handleLoadSample = async () => {
    const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
      '/api/workspace/load-sample',
      { method: 'POST' }
    );
    setDataset(res.dataset);
    setSnapshot(res.snapshot);
  };

  const handleChangeCurrency = async (currency: CurrencyCode) => {
    if (!dataset) return;
    const res = await apiRequest<{ business: BusinessProfile; snapshot: AnalyticsSnapshot }>(
      '/api/workspace/settings',
      {
        method: 'PATCH',
        body: JSON.stringify({ currency }),
      }
    );
    setDataset({ ...dataset, business: res.business });
    setSnapshot(res.snapshot);
  };

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        Initializing PIZPREDICT AI workspace...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        onAuthenticated={handleAuthenticated}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    );
  }

  if (user.mustChangePassword) {
    return (
      <MustChangePasswordView
        user={user}
        onUpdated={async (updatedUser) => {
          setUser(updatedUser);
          await loadWorkspace(updatedUser.role);
        }}
        onLogout={handleLogout}
      />
    );
  }

  if (!dataset || !snapshot) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-500">
        Loading business intelligence engine...
      </div>
    );
  }

  const updateAll = (nextDs: BusinessDataset, nextSnap?: AnalyticsSnapshot) => {
    setDataset(nextDs);
    setSnapshot(nextSnap || buildAnalyticsSnapshot(nextDs));
  };

  // Double-check role permission before rendering view
  const allowedIds = MAIN_NAV_ITEMS.filter((i) => i.roles.includes(user.role)).map((i) => i.id);
  const currentView: NavSectionId = allowedIds.includes(activeSection)
    ? activeSection
    : defaultSectionForRole(user.role);

  return (
    <LayoutShell
      user={user}
      business={dataset.business}
      activeSection={currentView}
      onSelectSection={setActiveSection}
      isDark={isDark}
      onToggleTheme={() => setIsDark((d) => !d)}
      onChangeCurrency={handleChangeCurrency}
      onLogout={handleLogout}
    >
      {currentView === 'overview' && (
        <OverviewView
          role={user.role}
          dataset={dataset}
          snapshot={snapshot}
          onNavigate={setActiveSection}
          onLoadSample={user.role === 'owner' ? handleLoadSample : undefined}
        />
      )}
      {currentView === 'upload' && user.role === 'owner' && (
        <UploadAndLedgerView
          dataset={dataset}
          snapshot={snapshot}
          onDataUpdated={updateAll}
          onNavigate={setActiveSection}
        />
      )}
      {currentView === 'business-intelligence' && user.role === 'owner' && (
        <BusinessIntelligenceView dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'sales' && (
        <SalesIntelligenceView dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'gst' && user.role === 'owner' && (
        <GstTaxView dataset={dataset} snapshot={snapshot} onDataUpdated={updateAll} />
      )}
      {currentView === 'financial' && user.role === 'owner' && (
        <FinancialIntelligenceView dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'products' && (
        <ProductIntelligenceView role={user.role} dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'inventory' && (
        <InventoryIntelligenceView
          role={user.role}
          dataset={dataset}
          snapshot={snapshot}
          onDataUpdated={updateAll}
        />
      )}
      {currentView === 'customers' && (
        <CustomerIntelligenceView dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'marketing' && (
        <MarketingIntelligenceView
          role={user.role}
          dataset={dataset}
          snapshot={snapshot}
          onDataUpdated={updateAll}
        />
      )}
      {currentView === 'risks' && user.role === 'owner' && (
        <RiskMonitoringView snapshot={snapshot} />
      )}
      {currentView === 'growth' && user.role === 'owner' && (
        <GrowthOpportunitiesView snapshot={snapshot} />
      )}
      {currentView === 'simulator' && user.role === 'owner' && (
        <WhatIfSimulatorView dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'assistant' && <AiAssistantView role={user.role} />}
      {currentView === 'reports' && user.role === 'owner' && (
        <ReportsView dataset={dataset} snapshot={snapshot} />
      )}
      {currentView === 'actions' && user.role === 'owner' && (
        <ActionTrackerView
          dataset={dataset}
          snapshot={snapshot}
          onDataUpdated={(nextDs) => updateAll(nextDs)}
        />
      )}
      {currentView === 'settings' && user.role === 'owner' && (
        <SettingsView
          user={user}
          dataset={dataset}
          onBusinessUpdated={(biz) => updateAll({ ...dataset, business: biz })}
        />
      )}
    </LayoutShell>
  );
}
