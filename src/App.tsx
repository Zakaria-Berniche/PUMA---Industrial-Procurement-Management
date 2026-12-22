/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import React, { Suspense } from 'react';
import { Layout } from './components/layout/Layout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { useStore } from './store/useStore';
import { ShieldAlert } from 'lucide-react';
import { PermissionAction } from './types';
import { PageSkeleton } from './components/ui/Skeleton';

// Lazy loaded pages
const Dashboard = React.lazy(() => import('./pages/Dashboard').then((module) => ({ default: module.Dashboard })));
const Kanban = React.lazy(() => import('./pages/Kanban').then((module) => ({ default: module.Kanban })));
const Tasks = React.lazy(() => import('./pages/Tasks').then((module) => ({ default: module.Tasks })));
const CalendarView = React.lazy(() => import('./pages/Calendar').then((module) => ({ default: module.CalendarView })));
const Settings = React.lazy(() => import('./pages/Settings').then((module) => ({ default: module.Settings })));
const WorkflowSettingsPage = React.lazy(() =>
  import('./pages/WorkflowSettingsPage').then((module) => ({ default: module.WorkflowSettingsPage }))
);
const Profile = React.lazy(() => import('./pages/Profile').then((module) => ({ default: module.Profile })));
const Login = React.lazy(() => import('./pages/Login').then((module) => ({ default: module.Login })));
const Analysis = React.lazy(() => import('./pages/Analysis'));

// Loading Fallback Component
const PageLoader = () => <PageSkeleton />;

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function ModuleRoute({
  children,
  moduleName,
  requiredPermission
}: {
  children: React.ReactNode;
  moduleName: PermissionAction;
  requiredPermission?: PermissionAction;
}) {
  const { isAuthenticated, currentUser, hasPermission } = useStore();

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const allowed =
    hasPermission(currentUser, moduleName) &&
    (!requiredPermission || hasPermission(currentUser, requiredPermission));

  if (!allowed) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-12 text-center h-full min-h-[60vh] animate-in fade-in">
        <div className="w-20 h-20 bg-red-500/10 rounded-full flex items-center justify-center mb-6 border-2 border-red-500/20 shadow-[0_0_30px_rgba(239,68,68,0.15)]">
          <ShieldAlert className="w-10 h-10 text-red-500" />
        </div>
        <h3 className="text-3xl font-bold text-slate-50 mb-3">Accès Refusé</h3>
        <p className="text-slate-400 max-w-md text-lg">
          Vous n'avez pas les permissions nécessaires pour accéder à ce module. Veuillez contacter votre administrateur
          si vous pensez qu'il s'agit d'une erreur.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}

import { Toast } from './components/ui/Toast';
import { GlobalSearch } from './components/GlobalSearch';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { SpotlightTour } from './components/tutorial/SpotlightTour';
import { HelpCenterModal } from './components/tutorial/HelpCenterModal';
import { api, getAccessToken, refreshAccessToken } from './lib/api';
import { resolveInputGovernanceConfig } from './lib/textNormalization';
import {
  resolveBudgetMatchClient,
  resolveBusinessRulesClient,
  resolveComexConfigClient,
  resolveSupplierGovernanceClient
} from './lib/businessLogic';

export default function App() {
  const toast = useStore((state) => state.toast);
  const dismissToast = useStore((state) => state.dismissToast);
  const isAuthenticated = useStore((state) => state.isAuthenticated);

  React.useEffect(() => {
    let eventSource: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let disposed = false;

    // C13: Connect SSE using a single-use 30-second ticket (never expose JWT in URL)
    const setupSSE = async () => {
      if (disposed || !useStore.getState().isAuthenticated) return;
      if (!getAccessToken()) return;

      try {
        const { ticket } = await api.post<{ ticket: string }>('/stream/ticket', {});
        if (disposed || !ticket) return;

        eventSource?.close();
        eventSource = new EventSource(`/api/stream?ticket=${encodeURIComponent(ticket)}`);

        eventSource.onmessage = (event) => {
          try {
            const { event: eventType, data } = JSON.parse(event.data);
            const state = useStore.getState();

            switch (eventType) {
              case 'TASKS_UPDATED':
                useStore.setState({
                  objectives: state.objectives.map((obj) => (obj.id === data.id ? data : obj))
                });
                if (data.status === 'Terminé' && state.currentUser?.id === data.managerId) {
                  state.showToast({ message: `Tâche terminée : ${data.title}`, type: 'success' });
                }
                break;
              case 'TASKS_CREATED':
                if (!state.objectives.find((o) => o.id === data.id)) {
                  useStore.setState({
                    objectives: [data, ...state.objectives]
                  });
                  if (state.currentUser?.id === data.assigneeId) {
                    state.showToast({ message: `Nouvelle tâche assignée : ${data.title}`, type: 'info' });
                  }
                }
                break;
              case 'TASKS_DELETED':
                useStore.setState({
                  objectives: state.objectives.filter((obj) => obj.id !== data.id)
                });
                break;
              case 'NOTIFICATIONS_CREATED':
                if (!state.notifications.find((n) => n.id === data.id)) {
                  useStore.setState({
                    notifications: [data, ...state.notifications]
                  });
                  state.showToast({ message: data.message, type: 'success' });
                }
                break;
              case 'SITES_CREATED':
                if (!state.sites.find((s) => s.id === data.id)) {
                  useStore.setState({ sites: [...state.sites, data] });
                }
                break;
              case 'SITES_UPDATED':
                useStore.setState({
                  sites: state.sites.map((s) => (s.id === data.id ? data : s))
                });
                break;
              case 'SITES_ARCHIVED':
                if (state.currentUser?.role === 'Admin') {
                  useStore.setState({
                    sites: state.sites.map((s) => (s.id === data.id ? data : s))
                  });
                } else {
                  useStore.setState({
                    sites: state.sites.filter((s) => s.id !== data.id)
                  });
                }
                break;
              case 'USERS_UPDATED':
                useStore.setState({
                  users: state.users.map((u) => (u.id === data.id ? { ...u, ...data } : u)),
                  currentUser: state.currentUser?.id === data.id ? { ...state.currentUser, ...data } : state.currentUser
                });
                break;
              case 'RBAC_UPDATED':
                state.loadRbacPolicy(state.currentUser?.role === 'Admin');
                break;
              case 'WORKFLOW_TEMPLATES_CREATED':
                if (!state.workflowTemplates.find((t) => t.id === data.id)) {
                  useStore.setState({ workflowTemplates: [...state.workflowTemplates, data] });
                }
                break;
              case 'WORKFLOW_TEMPLATES_UPDATED':
                useStore.setState({
                  workflowTemplates: state.workflowTemplates.map((t) => (t.id === data.id ? data : t))
                });
                break;
              case 'WORKFLOW_TEMPLATES_DELETED':
                useStore.setState({
                  workflowTemplates: state.workflowTemplates.filter((t) => t.id !== data.id)
                });
                break;
              case 'TASK_CONFIGURATIONS_CREATED':
                if (!state.taskConfigurations.find((c) => c.id === data.id)) {
                  useStore.setState({ taskConfigurations: [...state.taskConfigurations, data] });
                }
                break;
              case 'TASK_CONFIGURATIONS_UPDATED':
                useStore.setState({
                  taskConfigurations: state.taskConfigurations.map((c) => (c.id === data.id ? data : c))
                });
                break;
              case 'TASK_CONFIGURATIONS_DELETED':
                useStore.setState({
                  taskConfigurations: state.taskConfigurations.filter((c) => c.id !== data.id)
                });
                break;
              case 'SETTINGS_UPDATED':
                if (data?.id === 'company_info' && data.data) {
                  useStore.setState({ companyInfo: data.data });
                } else if (data?.id === 'global_rules' && data.data) {
                  useStore.setState({ globalRules: data.data });
                } else if (data?.id === 'report_config' && data.data) {
                  useStore.setState({ reportConfig: data.data });
                } else if (data?.id === 'analysis_settings' && data.data) {
                  useStore.setState({ analysisSettings: data.data });
                } else if (data?.id === 'input_governance' && data.data) {
                  useStore.setState({ inputGovernance: resolveInputGovernanceConfig(data.data) });
                } else if (data?.id === 'business_rules_config' && data.data) {
                  useStore.setState({ businessRulesConfig: resolveBusinessRulesClient(data.data) });
                } else if (data?.id === 'supplier_governance_config' && data.data) {
                  useStore.setState({ supplierGovernanceConfig: resolveSupplierGovernanceClient(data.data) });
                } else if (data?.id === 'comex_config' && data.data) {
                  useStore.setState({ comexConfig: resolveComexConfigClient(data.data) });
                } else if (data?.id === 'budget_match_config' && data.data) {
                  useStore.setState({ budgetMatchConfig: resolveBudgetMatchClient(data.data) });
                }
                break;
              case 'ERP_CONFIG_UPDATED':
                if (data) useStore.setState({ erpStatus: { ...state.erpStatus, ...data } });
                break;
              case 'SUPPLIERS_CREATED':
                if (!state.suppliers.find((s) => s.id === data.id)) {
                  useStore.setState({ suppliers: [...state.suppliers, data] });
                }
                break;
              case 'SUPPLIERS_UPDATED':
                useStore.setState({ suppliers: state.suppliers.map((s) => (s.id === data.id ? data : s)) });
                break;
              case 'SUPPLIERS_DELETED':
                useStore.setState({ suppliers: state.suppliers.filter((s) => s.id !== data.id) });
                break;
              case 'BUDGETS_CREATED':
                if (!state.budgets.find((b) => b.id === data.id)) {
                  useStore.setState({ budgets: [...state.budgets, data] });
                }
                break;
              case 'BUDGETS_UPDATED':
                useStore.setState({ budgets: state.budgets.map((b) => (b.id === data.id ? data : b)) });
                break;
              case 'BUDGETS_DELETED':
                useStore.setState({ budgets: state.budgets.filter((b) => b.id !== data.id) });
                break;
              case 'CONTRACTS_CREATED':
                if (!state.frameworkContracts.find((c) => c.id === data.id)) {
                  useStore.setState({ frameworkContracts: [...state.frameworkContracts, data] });
                }
                break;
              case 'CONTRACTS_UPDATED':
                useStore.setState({
                  frameworkContracts: state.frameworkContracts.map((c) => (c.id === data.id ? data : c))
                });
                break;
              case 'CONTRACTS_DELETED':
                useStore.setState({
                  frameworkContracts: state.frameworkContracts.filter((c) => c.id !== data.id)
                });
                break;
              case 'NEED_REQUESTS_CREATED':
                if (!state.needRequests.find((nr) => nr.id === data.id)) {
                  useStore.setState({ needRequests: [data, ...state.needRequests] });
                }
                break;
              case 'NEED_REQUESTS_UPDATED':
                useStore.setState({
                  needRequests: state.needRequests.map((nr) => (nr.id === data.id ? data : nr))
                });
                break;
              case 'NEED_REQUESTS_DELETED':
                useStore.setState({
                  needRequests: state.needRequests.filter((nr) => nr.id !== data.id)
                });
                break;
              case 'DELEGATIONS_CREATED':
                if (!state.delegations.find((d) => d.id === data.id)) {
                  useStore.setState({ delegations: [...state.delegations, data] });
                }
                break;
              case 'DELEGATIONS_UPDATED':
                useStore.setState({
                  delegations: state.delegations.map((d) => (d.id === data.id ? data : d))
                });
                break;
              case 'DELEGATIONS_DELETED':
                useStore.setState({
                  delegations: state.delegations.filter((d) => d.id !== data.id)
                });
                break;
            }
          } catch (err) {
            console.error('Failed to parse SSE message', err);
          }
        };

        eventSource.onerror = () => {
          eventSource?.close();
          if (!disposed && useStore.getState().isAuthenticated) {
            reconnectTimer = window.setTimeout(() => {
              setupSSE();
            }, 5000);
          }
        };
      } catch {
        // Ticket request failed (e.g., offline or logged out)
      }
    };

    // Rehydrate in-memory access token via HttpOnly refresh cookie on app boot
    const validateSessionAndInit = async () => {
      const state = useStore.getState();
      await state.fetchAuthMode();

      if (!state.isAuthenticated) return;

      if (!getAccessToken()) {
        const refreshed = await refreshAccessToken();
        if (!refreshed?.token) {
          await state.logout();
          return;
        }
        useStore.setState({
          currentUser: refreshed.user as typeof state.currentUser,
          ...(refreshed.permissions ? { effectivePermissions: refreshed.permissions as typeof state.effectivePermissions } : {}),
          ...(refreshed.scope ? { effectiveScope: refreshed.scope as typeof state.effectiveScope } : {}),
          ...(refreshed.authMode ? { authMode: refreshed.authMode } : {})
        });
      }

      try {
        const freshUser = await api.get<typeof state.currentUser>('/me');
        useStore.setState({ currentUser: freshUser });
        await useStore.getState().initializeStore();
        await setupSSE();
      } catch {
        // Auth failure already handled by api.ts redirect/logout
      }
    };

    validateSessionAndInit();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      eventSource?.close();
    };
  }, [isAuthenticated]);

  return (
    <ErrorBoundary>
      <Router>
        <Suspense
          fallback={
            <div className="liquid-canvas flex h-dvh w-screen items-center justify-center p-8">
              <div className="w-full max-w-4xl">
                <PageSkeleton />
              </div>
            </div>
          }
        >
          {toast && (
            <Toast
              key={toast.id}
              message={toast.message}
              type={toast.type}
              undoLabel={toast.undoLabel}
              onUndo={toast.onUndo}
              durationMs={toast.durationMs}
              onClose={dismissToast}
            />
          )}
          <GlobalSearch />
          <ForcePasswordChangeModal />
          <SpotlightTour />
          <HelpCenterModal />
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route
                index
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.dashboard">
                      <Dashboard />
                    </ModuleRoute>
                  </Suspense>
                }
              />
              <Route
                path="kanban"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.kanban">
                      <Kanban />
                    </ModuleRoute>
                  </Suspense>
                }
              />
              <Route
                path="tasks"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.tasks">
                      <Tasks />
                    </ModuleRoute>
                  </Suspense>
                }
              />
              <Route
                path="calendar"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.calendar">
                      <CalendarView />
                    </ModuleRoute>
                  </Suspense>
                }
              />
              <Route
                path="analysis"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.analysis">
                      <Analysis />
                    </ModuleRoute>
                  </Suspense>
                }
              />

              <Route
                path="workflow-settings"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.workflow_settings" requiredPermission="workflow_settings.view">
                      <WorkflowSettingsPage />
                    </ModuleRoute>
                  </Suspense>
                }
              />
              <Route
                path="settings"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <ModuleRoute moduleName="modules.admin">
                      <Settings />
                    </ModuleRoute>
                  </Suspense>
                }
              />
              <Route
                path="profile"
                element={
                  <Suspense fallback={<PageLoader />}>
                    <Profile />
                  </Suspense>
                }
              />
            </Route>
          </Routes>
        </Suspense>
      </Router>
    </ErrorBoundary>
  );
}
