import React, { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Calculator,
  ClipboardCheck,
  Layers,
  PackageCheck,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { apiRequest, setAuthToken } from '../utils/api';
import { BusinessProfile, Role, UserAccount } from '../shared/types';

interface AuthSuccessPayload {
  token: string;
  user: UserAccount;
  business: BusinessProfile;
  dataset?: import('../shared/types').BusinessDataset;
  snapshot?: import('../shared/types').AnalyticsSnapshot;
}

interface AuthViewProps {
  onAuthenticated: (payload: AuthSuccessPayload) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

interface RoleCardConfig {
  role: Role;
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  buttonLabel: string;
  featured?: boolean;
  icon: React.FC<{ className?: string }>;
  accentClass: string;
  iconBgClass: string;
}

const ROLE_CARDS: RoleCardConfig[] = [
  {
    role: 'owner',
    title: 'Owner',
    subtitle: 'Full Business Control',
    description: 'Complete access to monthly revenue entry, profit & GST analysis, growth ideas, and forecasts.',
    highlights: ['Upload Data & Monthly Sales', 'Profit, Tax & Risk Alerts', 'What-If Simulator & Reports'],
    buttonLabel: 'Enter as Owner',
    featured: true,
    icon: Briefcase,
    accentClass: 'border-blue-500/80 dark:border-blue-500/70 ring-1 ring-blue-500/15',
    iconBgClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400',
  },
  {
    role: 'manager',
    title: 'Manager',
    subtitle: 'Store & Sales Operations',
    description: 'Monitor store revenue, top-selling products, customer trends, campaigns, and inventory health.',
    highlights: ['Overview & Sales Trends', 'Product & Customer Insights', 'Inventory & Marketing'],
    buttonLabel: 'Enter as Manager',
    icon: ClipboardCheck,
    accentClass: 'border-slate-200 dark:border-slate-800 hover:border-emerald-400/70 dark:hover:border-emerald-500/50',
    iconBgClass: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
  },
  {
    role: 'employee',
    title: 'Employee',
    subtitle: 'Stock & Floor Tasks',
    description: 'Quickly check live stock levels, update item counts, and ask the business assistant for floor help.',
    highlights: ['Live Inventory Levels', 'Update Stock Quantities', 'Business Assistant Help'],
    buttonLabel: 'Enter as Employee',
    icon: PackageCheck,
    accentClass: 'border-slate-200 dark:border-slate-800 hover:border-amber-400/70 dark:hover:border-amber-500/50',
    iconBgClass: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
  },
];

export const AuthView: React.FC<AuthViewProps> = ({ onAuthenticated, isDark, onToggleTheme }) => {
  const [loadingRole, setLoadingRole] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleOpenWorkspace = async (role: Role) => {
    setError(null);
    setLoadingRole(role);
    try {
      const res = await apiRequest<AuthSuccessPayload>('/api/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setAuthToken(res.token);
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open workspace.');
    } finally {
      setLoadingRole(null);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100/80 dark:from-slate-950 dark:via-slate-950 dark:to-slate-900 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="border-b border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-xs px-6 py-4 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center font-bold text-sm tracking-tight">
            P
          </div>
          <div>
            <span className="text-base font-bold tracking-tight font-display whitespace-nowrap block leading-none">
              PIZPREDICT AI
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Smart Retail Analytics
            </span>
          </div>
        </div>
        <button
          type="button"
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={onToggleTheme}
          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
        >
          {isDark ? 'Light Mode' : 'Dark Mode'}
        </button>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-10 sm:py-14 flex flex-col justify-center space-y-10">
        {/* Hero */}
        <section className="text-center max-w-2xl mx-auto space-y-4">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12] text-balance">
            Clear numbers and smart decisions for your shop.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Enter monthly sales or upload a sheet to calculate quantities, track profit & GST, spot risks early, and preview next-month revenue.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-left">
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3.5 flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 shrink-0">
                <Calculator className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold">Auto Quantities</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Computed from sales & price.
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3.5 flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold">Profit & GST Ready</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Spot cost leaks early.
                </div>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3.5 flex items-start gap-2.5">
              <div className="p-2 rounded-lg bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold">Sales Forecast</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Low, average & high outlook.
                </div>
              </div>
            </div>
          </div>
        </section>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="max-w-xl mx-auto w-full rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Creative Role Selector */}
        <section aria-labelledby="workspace-role-heading" className="space-y-4">
          <div className="text-center">
            <h2
              id="workspace-role-heading"
              className="text-sm font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Choose Your Workspace</span>
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {ROLE_CARDS.map((card) => {
              const Icon = card.icon;
              const isBusy = loadingRole === card.role;
              return (
                <div
                  key={card.role}
                  className={`rounded-2xl border bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-5 transition-all shadow-xs hover:shadow-md ${card.accentClass}`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.iconBgClass}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {card.subtitle}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-xl font-bold text-slate-900 dark:text-slate-50">{card.title}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                        {card.description}
                      </p>
                    </div>

                    <ul className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
                      {card.highlights.map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500/70 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <button
                    type="button"
                    disabled={loadingRole !== null}
                    onClick={() => handleOpenWorkspace(card.role)}
                    className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
                      card.featured
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{isBusy ? 'Opening Workspace...' : card.buttonLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/80 dark:border-slate-800 px-6 py-4 text-center text-xs text-slate-600 dark:text-slate-400">
        PIZPREDICT AI · Minimum Data Input → Maximum Business Intelligence → Better Business Decisions
      </footer>
    </div>
  );
};

export const MustChangePasswordView: React.FC<{
  user: UserAccount;
  onUpdated: (user: UserAccount) => void;
  onLogout: () => void;
}> = ({ user, onUpdated, onLogout }) => {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserAccount }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword, confirmPassword }),
      });
      onUpdated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Change Temporary Password</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Signed in as {user.fullName} ({user.role}). You must set a personal password before accessing workspace data.
          </p>
        </div>
        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 p-3 text-xs text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="first-new-pw" className="block text-xs font-medium mb-1">
              New Password (min 8 chars, uppercase, lowercase, number)
            </label>
            <input
              id="first-new-pw"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="first-confirm-pw" className="block text-xs font-medium mb-1">
              Confirm New Password
            </label>
            <input
              id="first-confirm-pw"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium"
            >
              Switch Role
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
            >
              {loading ? 'Updating...' : 'Save Password & Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
