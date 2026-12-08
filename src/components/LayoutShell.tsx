import React, { useState } from 'react';
import {
  LayoutDashboard,
  Upload,
  Activity,
  TrendingUp,
  Receipt,
  Wallet,
  Package,
  Boxes,
  Users,
  Megaphone,
  AlertTriangle,
  Sparkles,
  SlidersHorizontal,
  MessageSquare,
  FileBarChart,
  CheckSquare,
  Settings,
  Menu,
  X,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { BusinessProfile, CurrencyCode, NavSectionId, Role, UserAccount } from '../shared/types';

export type NavGroupId = 'start' | 'money' | 'shop' | 'plan' | 'reports';

export interface NavItemConfig {
  id: NavSectionId;
  label: string;
  group: NavGroupId;
  icon: React.FC<{ className?: string }>;
  roles: Role[];
}

const NAV_GROUP_LABELS: Record<NavGroupId, string> = {
  start: 'Start Here',
  money: 'Money & Tax',
  shop: 'Shop & Stock',
  plan: 'Plan & Grow',
  reports: 'Reports & Tools',
};

// Exact 17-item navigation order divided into intuitive sections for owners
export const MAIN_NAV_ITEMS: NavItemConfig[] = [
  { id: 'overview', label: 'Overview', group: 'start', icon: LayoutDashboard, roles: ['owner', 'manager'] },
  { id: 'upload', label: 'Upload Data', group: 'start', icon: Upload, roles: ['owner'] },
  { id: 'business-intelligence', label: 'Business Intelligence', group: 'money', icon: Activity, roles: ['owner'] },
  { id: 'sales', label: 'Sales Intelligence', group: 'money', icon: TrendingUp, roles: ['owner', 'manager'] },
  { id: 'gst', label: 'GST & Taxation', group: 'money', icon: Receipt, roles: ['owner'] },
  { id: 'financial', label: 'Financial Intelligence', group: 'money', icon: Wallet, roles: ['owner'] },
  { id: 'products', label: 'Product Intelligence', group: 'shop', icon: Package, roles: ['owner', 'manager'] },
  { id: 'inventory', label: 'Inventory Intelligence', group: 'shop', icon: Boxes, roles: ['owner', 'manager', 'employee'] },
  { id: 'customers', label: 'Customer Intelligence', group: 'shop', icon: Users, roles: ['owner', 'manager'] },
  { id: 'marketing', label: 'Marketing Intelligence', group: 'shop', icon: Megaphone, roles: ['owner', 'manager'] },
  { id: 'risks', label: 'Risk Monitoring', group: 'plan', icon: AlertTriangle, roles: ['owner'] },
  { id: 'growth', label: 'Growth Opportunities', group: 'plan', icon: Sparkles, roles: ['owner'] },
  { id: 'simulator', label: 'What-If Simulator', group: 'plan', icon: SlidersHorizontal, roles: ['owner'] },
  { id: 'assistant', label: 'AI Business Assistant', group: 'reports', icon: MessageSquare, roles: ['owner', 'manager', 'employee'] },
  { id: 'reports', label: 'Reports', group: 'reports', icon: FileBarChart, roles: ['owner'] },
  { id: 'actions', label: 'Action Tracker', group: 'reports', icon: CheckSquare, roles: ['owner'] },
  { id: 'settings', label: 'Settings', group: 'reports', icon: Settings, roles: ['owner'] },
];

interface LayoutShellProps {
  user: UserAccount;
  business: BusinessProfile;
  activeSection: NavSectionId;
  onSelectSection: (id: NavSectionId) => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onChangeCurrency: (curr: CurrencyCode) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

export const LayoutShell: React.FC<LayoutShellProps> = ({
  user,
  business,
  activeSection,
  onSelectSection,
  isDark,
  onToggleTheme,
  onChangeCurrency,
  onLogout,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const permittedItems = MAIN_NAV_ITEMS.filter((item) => item.roles.includes(user.role));
  const activeItem = permittedItems.find((i) => i.id === activeSection) || permittedItems[0];

  const groupedSections: Array<{ group: NavGroupId; label: string; items: NavItemConfig[] }> = [];
  for (const item of permittedItems) {
    const existingGroup = groupedSections.find((g) => g.group === item.group);
    if (existingGroup) {
      existingGroup.items.push(item);
    } else {
      groupedSections.push({
        group: item.group,
        label: NAV_GROUP_LABELS[item.group],
        items: [item],
      });
    }
  }

  const renderNavList = () => (
    <nav aria-label="Primary Sidebar Navigation" className="flex-1 overflow-y-auto px-3 py-2.5 space-y-3">
      {groupedSections.map((group, groupIdx) => (
        <div
          key={group.group}
          className={groupIdx > 0 ? 'pt-2.5 border-t border-slate-100 dark:border-slate-800/80' : ''}
        >
          <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {group.label}
          </div>
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeSection;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => {
                    onSelectSection(item.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[13px] font-medium transition-colors text-left whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 sticky top-0 h-screen">
        <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="text-base font-bold tracking-tight font-display text-slate-900 dark:text-slate-50">
            PIZPREDICT AI
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
            {business.name} {business.isDemo ? '· Sample Data' : ''}
          </div>
        </div>
        {renderNavList()}
        <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="px-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{user.fullName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
              Role: {user.role}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Switch Role</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full flex flex-col border-r border-slate-200 dark:border-slate-800 z-10">
            <div className="px-4 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-base font-bold font-display">PIZPREDICT AI</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavList()}
            <div className="p-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onLogout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Switch Role</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{business.name}</span>
                <span aria-hidden="true">/</span>
                <span className="text-slate-900 dark:text-slate-100 font-medium truncate">
                  {activeItem?.label}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {user.role === 'owner' && (
              <label className="sr-only" htmlFor="header-currency">
                Currency
              </label>
            )}
            {user.role === 'owner' && (
              <select
                id="header-currency"
                aria-label="Currency"
                value={business.currency}
                onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono font-medium"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
              </select>
            )}
            <button
              type="button"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              onClick={onToggleTheme}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 max-w-[1400px] w-full mx-auto space-y-6">
          {children}
        </main>
      </div>
    </div>
  );
};
