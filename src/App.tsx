import React, { Component, lazy, Suspense, useEffect, useState } from 'react';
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
import { buildAnalyticsSnapshot } from './shared/analyticsEngine';

// Lazy-load heavy & secondary workspace views so initial bundle stays lean and fast
const UploadAndLedgerView = lazy(() =>
  import('./components/UploadAndLedgerView').then((m) => ({ default: m.UploadAndLedgerView }))
);
const BusinessIntelligenceView = lazy(() =>
  import('./components/BusinessAndFinancialViews').then((m) => ({ default: m.BusinessIntelligenceView }))
);
const SalesIntelligenceView = lazy(() =>
  import('./components/BusinessAndFinancialViews').then((m) => ({ default: m.SalesIntelligenceView }))
);
const FinancialIntelligenceView = lazy(() =>
  import('./components/BusinessAndFinancialViews').then((m) => ({ default: m.FinancialIntelligenceView }))
);
const GstTaxView = lazy(() =>
  import('./components/GstTaxView').then((m) => ({ default: m.GstTaxView }))
);
const ProductIntelligenceView = lazy(() =>
  import('./components/ProductAndInventoryViews').then((m) => ({ default: m.ProductIntelligenceView }))
);
const InventoryIntelligenceView = lazy(() =>
  import('./components/ProductAndInventoryViews').then((m) => ({ default: m.InventoryIntelligenceView }))
);
const CustomerIntelligenceView = lazy(() =>
  import('./components/CustomerAndMarketingViews').then((m) => ({ default: m.CustomerIntelligenceView }))
);
const MarketingIntelligenceView = lazy(() =>
  import('./components/CustomerAndMarketingViews').then((m) => ({ default: m.MarketingIntelligenceView }))
);
const RiskMonitoringView = lazy(() =>
  import('./components/RisksGrowthSimulatorViews').then((m) => ({ default: m.RiskMonitoringView }))
);
const GrowthOpportunitiesView = lazy(() =>
  import('./components/RisksGrowthSimulatorViews').then((m) => ({ default: m.GrowthOpportunitiesView }))
);
const WhatIfSimulatorView = lazy(() =>
  import('./components/RisksGrowthSimulatorViews').then((m) => ({ default: m.WhatIfSimulatorView }))
);
const ReportsView = lazy(() =>
  import('./components/ReportsAndActionsViews').then((m) => ({ default: m.ReportsView }))
);
const ActionTrackerView = lazy(() =>
  import('./components/ReportsAndActionsViews').then((m) => ({ default: m.ActionTrackerView }))
);
const AiAssistantView = lazy(() =>
  import('./components/AiAssistantView').then((m) => ({ default: m.AiAssistantView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class WorkspaceErrorBoundary extends Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(err: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: err instanceof Error ? err.message : 'An unexpected workspace error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 p-6 space-y-3 text-center">
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Something went wrong
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
            >
              Recover Workspace
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function defaultSectionForRole(role: Role): NavSectionId {
  if (role === 'employee') return 'inventory';
  return 'overview';
}

function WorkspaceApp() {
  const [isDark, setIsDark] = useState(false);
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [dataset, setDataset] = useState<BusinessDataset | null>(null);
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot | null>(null);
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const robotsMeta = document.querySelector('meta[name="robots"]');
    if (robotsMeta) {
      robotsMeta.setAttribute('content', user ? 'noindex, nofollow' : 'index, follow');
    }
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = `${window.location.origin}/`;

    if (!user) {
      document.title = 'PIZPREDICT AI — Business Intelligence & Predictive Analytics';
      return;
    }
    const navMatch = MAIN_NAV_ITEMS.find((i) => i.id === activeSection);
    document.title = navMatch
      ? `${navMatch.label} — PIZPREDICT AI`
      : 'Workspace — PIZPREDICT AI';
  }, [user, activeSection]);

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
    if (!payload || !payload.user) {
      throw new Error('Unable to open workspace right now. Please try again.');
    }
    setActionError(null);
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
    setActionError(null);
    setAuthToken(null);
    setUser(null);
    setDataset(null);
    setSnapshot(null);
    setActiveSection('overview');
  };

  const handleLoadSample = async () => {
    setActionError(null);
    try {
      const res = await apiRequest<{ dataset: BusinessDataset; snapshot: AnalyticsSnapshot }>(
        '/api/workspace/load-sample',
        { method: 'POST' }
      );
      setDataset(res.dataset);
      setSnapshot(res.snapshot);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to load sample dataset.');
    }
  };

  const handleChangeCurrency = async (currency: CurrencyCode) => {
    if (!dataset) return;
    setActionError(null);
    try {
      const res = await apiRequest<{ business: BusinessProfile; snapshot: AnalyticsSnapshot }>(
        '/api/workspace/settings',
        {
          method: 'PATCH',
          body: JSON.stringify({ currency }),
        }
      );
      setDataset({ ...dataset, business: res.business });
      setSnapshot(res.snapshot);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update currency.');
    }
  };

  if (booting) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-600 dark:text-slate-400"
      >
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
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center text-sm text-slate-600 dark:text-slate-400"
      >
        Loading business intelligence engine...
      </div>
    );
  }

  const updateAll = (nextDs: BusinessDataset, nextSnap?: AnalyticsSnapshot) => {
    setActionError(null);
    setDataset(nextDs);
    setSnapshot(nextSnap || buildAnalyticsSnapshot(nextDs));
  };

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
      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-700 dark:text-rose-300 underline font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      <Suspense
        fallback={
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500 dark:text-slate-400"
          >
            Loading module...
          </div>
        }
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
      </Suspense>
    </LayoutShell>
  );
}

export default function App() {
  return (
    <WorkspaceErrorBoundary>
      <WorkspaceApp />
    </WorkspaceErrorBoundary>
  );
}
