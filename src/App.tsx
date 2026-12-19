import React, { useState, useEffect, useCallback } from 'react';
import {
  PuppetNode,
  PuppetReport,
  NodeGroup,
  DashboardMetrics,
  LivePuppetEvent,
  AuthUser
} from './types';
import { api } from './services/api';
import { Header } from './components/Header';
import { Navigation, TabType } from './components/Navigation';
import { OverviewView } from './components/OverviewView';
import { NodesView } from './components/NodesView';
import { ReportsView } from './components/ReportsView';
import { PerformanceView } from './components/PerformanceView';
import { ServerHealthView } from './components/ServerHealthView';
import { GroupsView } from './components/GroupsView';
import { UsersView } from './components/UsersView';
import { NodeDetailModal } from './components/NodeDetailModal';
import { ReportDetailModal } from './components/ReportDetailModal';
import { AddNodeModal } from './components/AddNodeModal';
import { WebhookIntegrationModal } from './components/WebhookIntegrationModal';
import { LoginView } from './components/LoginView';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { Check, AlertCircle, Info, Eye } from 'lucide-react';
import { useTranslation } from './context/LanguageContext';

export default function App() {
  const { language, t } = useTranslation();
  const [authChecking, setAuthChecking] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [currentEnvironment, setCurrentEnvironment] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedGroup, setSelectedGroup] = useState('all');

  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [nodes, setNodes] = useState<PuppetNode[]>([]);
  const [reports, setReports] = useState<PuppetReport[]>([]);
  const [groups, setGroups] = useState<NodeGroup[]>([]);
  const [liveEvents, setLiveEvents] = useState<LivePuppetEvent[]>([]);

  const [selectedNodeCertname, setSelectedNodeCertname] = useState<string | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);

  const [isFleetRunning, setIsFleetRunning] = useState(false);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [showAddNodeModal, setShowAddNodeModal] = useState(false);
  const [showIntegrationModal, setShowIntegrationModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'info' | 'success' | 'warning' } | null>(null);

  const showToast = (text: string, type: 'info' | 'success' | 'warning' = 'info') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // Check authentication status on startup
  useEffect(() => {
    let isMounted = true;
    api.getAuthStatus()
      .then((status) => {
        if (!isMounted) return;
        if (!status.authEnabled) {
          setIsAuthenticated(true);
          setCurrentUser({ username: 'admin', role: 'admin' });
        } else if (status.authenticated && status.user) {
          setIsAuthenticated(true);
          setCurrentUser(status.user);
        } else {
          setIsAuthenticated(false);
          setCurrentUser(null);
        }
      })
      .catch(() => {
        if (isMounted) {
          setIsAuthenticated(false);
          setCurrentUser(null);
        }
      })
      .finally(() => {
        if (isMounted) setAuthChecking(false);
      });

    const onUnauthorized = () => {
      setIsAuthenticated(false);
      setCurrentUser(null);
      setMetrics(null);
    };
    window.addEventListener('choreo-unauthorized', onUnauthorized);

    return () => {
      isMounted = false;
      window.removeEventListener('choreo-unauthorized', onUnauthorized);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await api.logout();
    } finally {
      setIsAuthenticated(false);
      setCurrentUser(null);
      showToast(
        language === 'ru' ? 'Вы вышли из системы Choreo' : 'Successfully logged out of Choreo',
        'info'
      );
    }
  };

  const loadData = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const [m, n, r, g] = await Promise.all([
        api.getMetrics(),
        api.getNodes({ environment: currentEnvironment, group: selectedGroup }),
        api.getReports({ environment: currentEnvironment }),
        api.getGroups()
      ]);
      setMetrics(m);
      setNodes(n);
      setReports(r);
      setGroups(g);
    } catch (err: any) {
      console.error('Error loading Puppet data:', err);
      if (err?.message?.includes('401') || err?.message?.includes('Unauthorized')) {
        setIsAuthenticated(false);
        setCurrentUser(null);
      }
    }
  }, [currentEnvironment, selectedGroup, isAuthenticated]);

  // Initial load when authenticated or when filters change
  useEffect(() => {
    if (isAuthenticated) {
      loadData();
    }
  }, [isAuthenticated, loadData]);

  // SSE Live Event Bus subscription
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubscribe = api.subscribeToEvents((event) => {
      setIsLiveConnected(true);

      if (event.type === 'connected') {
        return;
      }

      setLiveEvents((prev) => [event, ...prev.slice(0, 49)]);

      if (event.type === 'report_received') {
        showToast(event.message, event.status === 'failed' ? 'warning' : 'success');
        loadData();
      } else if (event.type === 'node_run_started') {
        setNodes((prev) =>
          prev.map((n) => (n.certname === event.certname ? { ...n, isAgentRunning: true } : n))
        );
      } else if (event.type === 'node_run_finished') {
        setNodes((prev) =>
          prev.map((n) => (n.certname === event.certname ? { ...n, isAgentRunning: false, status: event.status || n.status } : n))
        );
        loadData();
      } else if (event.type === 'node_updated') {
        loadData();
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, loadData]);

  // Trigger Run on single node
  const handleTriggerRun = async (certname: string, forcedOutcome?: string) => {
    showToast(
      language === 'ru'
        ? `Запуск puppet agent -t на ${certname}...`
        : `Triggering puppet agent -t on ${certname}...`,
      'info'
    );
    setNodes((prev) =>
      prev.map((n) => (n.certname === certname ? { ...n, isAgentRunning: true } : n))
    );
    try {
      await api.triggerNodeRun(certname, forcedOutcome);
      setTimeout(() => {
        setNodes((prev) =>
          prev.map((n) => (n.certname === certname ? { ...n, isAgentRunning: false } : n))
        );
        showToast(
          language === 'ru'
            ? `Прогон puppet agent на ${certname} завершен`
            : `Puppet agent execution completed on ${certname}`,
          'success'
        );
        loadData();
      }, 3000);
    } catch (err: any) {
      setNodes((prev) =>
        prev.map((n) => (n.certname === certname ? { ...n, isAgentRunning: false } : n))
      );
      showToast(err?.message || t.permissionDenied, 'warning');
    }
  };

  // Trigger Run on all nodes
  const handleTriggerFleetRun = async () => {
    setIsFleetRunning(true);
    showToast(
      language === 'ru'
        ? 'Инициализирован запуск Puppet агентов на всем флоте узлов'
        : 'Triggering fleet-wide Puppet agent runs across all nodes',
      'info'
    );
    try {
      await api.triggerFleetRun();
      setTimeout(() => {
        setIsFleetRunning(false);
        showToast(
          language === 'ru'
            ? 'Прогон Puppet агентов на всех узлах успешно завершен'
            : 'Fleet-wide Puppet agent execution completed',
          'success'
        );
        loadData();
      }, 3500);
    } catch (err: any) {
      setIsFleetRunning(false);
      showToast(err.message || 'Error triggering fleet run', 'warning');
    }
  };

  // Trigger run on multiple selected nodes
  const handleBatchRun = (certnames: string[]) => {
    showToast(
      language === 'ru'
        ? `Запуск Puppet на ${certnames.length} выбранных узлах...`
        : `Triggering agent on ${certnames.length} selected nodes...`,
      'info'
    );
    certnames.forEach((c, idx) => {
      setTimeout(() => {
        handleTriggerRun(c);
      }, idx * 400);
    });
  };

  // Delete node
  const handleDeleteNode = async (certname: string) => {
    try {
      await api.deleteNode(certname);
      showToast(
        language === 'ru'
          ? `Узел ${certname} успешно удален из системы`
          : `Node ${certname} deleted successfully`,
        'info'
      );
      if (selectedNodeCertname === certname) {
        setSelectedNodeCertname(null);
      }
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Error deleting node', 'warning');
    }
  };

  // Update node (classes, facts, groups)
  const handleUpdateNode = async (certname: string, data: Partial<PuppetNode>) => {
    try {
      setNodes((prev) =>
        prev.map((n) => (n.certname === certname ? { ...n, ...data } : n))
      );
      await api.updateNode(certname, data);
      showToast(
        language === 'ru'
          ? `Конфигурация узла ${certname} сохранена`
          : `Node ${certname} configuration updated`,
        'success'
      );
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Error updating node', 'warning');
      loadData();
    }
  };

  // Add node
  const handleAddNode = async (data: Partial<PuppetNode>) => {
    try {
      await api.createNode(data);
      showToast(
        language === 'ru'
          ? `Узел ${data.certname} успешно зарегистрирован`
          : `Node ${data.certname} enrolled successfully`,
        'success'
      );
      loadData();
      setActiveTab('nodes');
    } catch (err: any) {
      showToast(err.message || 'Error creating node', 'warning');
    }
  };

  // Create Group
  const handleCreateGroup = async (groupData: Partial<NodeGroup>) => {
    try {
      await api.createGroup(groupData);
      showToast(
        language === 'ru'
          ? `Группа узлов ${groupData.name} создана`
          : `Node group ${groupData.name} created`,
        'success'
      );
      loadData();
    } catch (err: any) {
      showToast(err.message || 'Error creating node group', 'warning');
    }
  };

  const isAdmin = currentUser?.role === 'admin';
  const canExecuteActions = currentUser?.role === 'admin' || currentUser?.role === 'operator';
  const activeNode = nodes.find((n) => n.certname === selectedNodeCertname) || null;
  const activeReport = reports.find((r) => r.id === selectedReportId) || null;
  const failedNodesCount = nodes.filter((n) => n.status === 'failed').length;

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 selection:bg-amber-500 selection:text-slate-950">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-amber-600 flex items-center justify-center shadow-2xl shadow-amber-500/30 text-slate-950 font-black text-2xl animate-pulse mb-5">
          C
        </div>
        <div className="flex items-center gap-2.5 text-slate-400 text-xs sm:text-sm font-mono">
          <div className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>{language === 'ru' ? 'Инициализация Choreo Dashboard...' : 'Choreo Dashboard initializing...'}</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <LoginView
        onLogin={api.login}
        onLoginSuccess={(user) => {
          setIsAuthenticated(true);
          setCurrentUser(user);
          if (user.role !== 'admin' && activeTab === 'users') {
            setActiveTab('overview');
          }
          if (user.mustChangePassword) {
            setShowChangePasswordModal(true);
          }
          loadData();
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-amber-500 selection:text-slate-950">
      {/* Top Header */}
      <Header
        currentEnvironment={currentEnvironment}
        onEnvironmentChange={(env) => setCurrentEnvironment(env)}
        onTriggerFleetRun={handleTriggerFleetRun}
        isFleetRunning={isFleetRunning}
        onOpenAddNode={() => setShowAddNodeModal(true)}
        onOpenIntegration={() => setShowIntegrationModal(true)}
        isLiveConnected={isLiveConnected}
        masterHost={metrics?.masterHost}
        currentUser={currentUser}
        canExecuteActions={canExecuteActions}
        onLogout={handleLogout}
        onOpenChangePassword={() => setShowChangePasswordModal(true)}
      />

      {/* Tabs Navigation */}
      <Navigation
        activeTab={activeTab}
        onTabChange={(tab) => setActiveTab(tab)}
        nodeCount={nodes.length}
        failedCount={failedNodesCount}
        reportCount={reports.length}
        groupCount={groups.length}
        isAdmin={isAdmin}
      />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {/* Read-Only Banner for Viewer Users */}
        {!canExecuteActions && (
          <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3 flex items-center gap-3 text-xs text-slate-300">
            <Eye className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{t.readOnlyNotice}</span>
          </div>
        )}

        {/* Tab 1: Overview */}
        {activeTab === 'overview' && (
          <OverviewView
            metrics={metrics}
            nodes={nodes}
            liveEvents={liveEvents}
            onSelectNode={(certname) => setSelectedNodeCertname(certname)}
            onSelectReport={(reportId) => setSelectedReportId(reportId)}
            onFilterStatus={(status) => {
              setSelectedStatus(status);
              setActiveTab('nodes');
            }}
            onTriggerRun={handleTriggerRun}
            canExecuteActions={canExecuteActions}
          />
        )}

        {/* Tab 2: Nodes */}
        {activeTab === 'nodes' && (
          <NodesView
            nodes={nodes}
            reports={reports}
            selectedStatus={selectedStatus}
            onStatusChange={(status) => setSelectedStatus(status)}
            onSelectNode={(certname) => setSelectedNodeCertname(certname)}
            onSelectReport={(reportId) => setSelectedReportId(reportId)}
            onTriggerRun={handleTriggerRun}
            onDeleteNode={handleDeleteNode}
            onBatchRun={handleBatchRun}
            canExecuteActions={canExecuteActions}
          />
        )}

        {/* Tab 3: Reports */}
        {activeTab === 'reports' && (
          <ReportsView
            reports={reports}
            selectedReportId={selectedReportId}
            onSelectReport={(reportId) => setSelectedReportId(reportId)}
            onSelectNode={(certname) => setSelectedNodeCertname(certname)}
          />
        )}

        {/* Tab 4: Performance Analytics (Run Performance) */}
        {activeTab === 'performance' && (
          <PerformanceView
            nodes={nodes}
            reports={reports}
            onSelectNode={(certname) => setSelectedNodeCertname(certname)}
            onSelectReport={(reportId) => setSelectedReportId(reportId)}
          />
        )}

        {/* Tab 5: Puppet Master & Server Health (JVM & Routes) */}
        {activeTab === 'health' && (
          <ServerHealthView />
        )}

        {/* Tab 6: Groups & Classes */}
        {activeTab === 'groups' && (
          <GroupsView
            groups={groups}
            onSelectGroupFilter={(groupName) => {
              setSelectedGroup(groupName);
              setActiveTab('nodes');
            }}
            onCreateGroup={handleCreateGroup}
            canExecuteActions={canExecuteActions}
          />
        )}

        {/* Tab 7: Users & Access Control (Admin Only) */}
        {activeTab === 'users' && isAdmin && (
          <UsersView
            currentUsername={currentUser?.username || 'admin'}
            onNotify={showToast}
          />
        )}
      </main>

      {/* Node Detail Modal */}
      {activeNode && (
        <NodeDetailModal
          node={activeNode}
          reports={reports}
          onClose={() => setSelectedNodeCertname(null)}
          onTriggerRun={handleTriggerRun}
          onSelectReport={(reportId) => {
            setSelectedNodeCertname(null);
            setSelectedReportId(reportId);
          }}
          onUpdateNode={handleUpdateNode}
          canExecuteActions={canExecuteActions}
        />
      )}

      {/* Report Detail Modal */}
      {activeReport && (
        <ReportDetailModal
          report={activeReport}
          onClose={() => setSelectedReportId(null)}
          onSelectNode={(certname) => {
            setSelectedReportId(null);
            setSelectedNodeCertname(certname);
          }}
        />
      )}

      {/* Add Node Modal */}
      {canExecuteActions && showAddNodeModal && (
        <AddNodeModal
          groups={groups}
          onClose={() => setShowAddNodeModal(false)}
          onAddNode={handleAddNode}
        />
      )}

      {/* Integration & Simulator Webhook Modal */}
      {canExecuteActions && showIntegrationModal && (
        <WebhookIntegrationModal
          onClose={() => setShowIntegrationModal(false)}
          onReportSimulated={() => loadData()}
        />
      )}

      {/* Change Password Modal (Mandatory on first login if default/required, or voluntary from Header) */}
      <ChangePasswordModal
        isOpen={showChangePasswordModal || Boolean(currentUser?.mustChangePassword)}
        isForced={Boolean(currentUser?.mustChangePassword)}
        username={currentUser?.username}
        onClose={() => {
          if (!currentUser?.mustChangePassword) {
            setShowChangePasswordModal(false);
          }
        }}
        onSuccess={() => {
          setCurrentUser((prev) => (prev ? { ...prev, mustChangePassword: false } : null));
          setShowChangePasswordModal(false);
          showToast(t.passwordChangedSuccess, 'success');
        }}
      />

      {/* Global Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 animate-in slide-in-from-bottom-3 duration-200">
          <div className={`flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl border text-xs sm:text-sm font-medium ${
            toastMessage.type === 'warning'
              ? 'bg-rose-950/90 text-rose-200 border-rose-500/50 shadow-rose-950/40'
              : toastMessage.type === 'success'
              ? 'bg-emerald-950/90 text-emerald-200 border-emerald-500/50 shadow-emerald-950/40'
              : 'bg-slate-900/95 text-slate-100 border-slate-700 shadow-slate-950/60'
          }`}>
            {toastMessage.type === 'warning' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : toastMessage.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Info className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}
