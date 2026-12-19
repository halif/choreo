import React from 'react';
import { LayoutDashboard, Server, FileText, FolderKanban, TrendingUp, Activity, Users } from 'lucide-react';
import { useTranslation } from '../context/LanguageContext';

export type TabType = 'overview' | 'nodes' | 'reports' | 'performance' | 'health' | 'groups' | 'users';

interface NavigationProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  nodeCount: number;
  failedCount: number;
  reportCount: number;
  groupCount: number;
  isAdmin?: boolean;
}

export const Navigation: React.FC<NavigationProps> = ({
  activeTab,
  onTabChange,
  nodeCount,
  failedCount,
  reportCount,
  groupCount,
  isAdmin = false
}) => {
  const { t } = useTranslation();

  const tabs = [
    {
      id: 'overview' as TabType,
      label: t.navOverview,
      icon: LayoutDashboard,
      badge: failedCount > 0 ? `${failedCount} ${t.failed.toLowerCase()}` : undefined,
      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40'
    },
    {
      id: 'nodes' as TabType,
      label: t.navNodes,
      icon: Server,
      badge: String(nodeCount),
      badgeColor: 'bg-slate-800 text-slate-300 border-slate-700'
    },
    {
      id: 'reports' as TabType,
      label: t.navReports,
      icon: FileText,
      badge: String(reportCount),
      badgeColor: 'bg-slate-800 text-slate-300 border-slate-700'
    },
    {
      id: 'performance' as TabType,
      label: t.navPerformance,
      icon: TrendingUp,
      badge: 'Metrics',
      badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/30'
    },
    {
      id: 'health' as TabType,
      label: t.navHealth,
      icon: Activity,
      badge: 'JVM / Master',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
    },
    {
      id: 'groups' as TabType,
      label: t.navGroups,
      icon: FolderKanban,
      badge: String(groupCount),
      badgeColor: 'bg-slate-800 text-slate-300 border-slate-700'
    },
    ...(isAdmin
      ? [
          {
            id: 'users' as TabType,
            label: t.navUsers,
            icon: Users,
            badge: 'RBAC',
            badgeColor: 'bg-amber-500/15 text-amber-300 border-amber-500/30'
          }
        ]
      : [])
  ];

  return (
    <nav className="border-b border-slate-800 bg-slate-900/60 px-4 sm:px-6">
      <div className="max-w-7xl mx-auto flex items-center space-x-1 sm:space-x-2 overflow-x-auto py-2 scrollbar-none">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`tab-${tab.id}`}
              onClick={() => onTabChange(tab.id)}
              className={`flex items-center gap-2 px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-medium transition cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-slate-800 text-white shadow-sm border border-slate-700'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40 border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-amber-400' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
              {tab.badge && (
                <span
                  className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${tab.badgeColor}`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

