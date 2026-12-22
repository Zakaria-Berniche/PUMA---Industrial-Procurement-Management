import { addDays, addWeeks, addMonths, addYears, isAfter } from 'date-fns';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AuthSlice, createAuthSlice } from './slices/createAuthSlice';
import { DataSlice, createDataSlice, CompanyInfo } from './slices/createDataSlice';
import { ObjectiveSlice, createTaskSlice } from './slices/createTaskSlice';
import { NotificationSlice, createNotificationSlice } from './slices/createNotificationSlice';
import { PermissionsSlice, createPermissionsSlice } from './slices/createPermissionsSlice';
import { AnalysisSlice, createAnalysisSlice, AnalysisSettings } from './slices/createAnalysisSlice';
import { UISlice, createUISlice } from './slices/createUISlice';
import { BusinessSlice, createBusinessSlice, type ErpStatusSummary } from './slices/createBusinessSlice';
import {
  User,
  Site,
  Objective,
  WorkflowTemplate,
  TaskConfiguration,
  Notification,
  GlobalRules,
  ReportConfig,
  ComparisonMatrix,
  InputGovernanceConfig,
  BusinessRulesConfig,
  SupplierGovernanceConfig,
  ComexConfig,
  BudgetMatchConfig,
  Supplier,
  BudgetEnvelope,
  FrameworkContract,
  NeedRequest,
  InterimDelegation
} from '../types';
import { api } from '../lib/api';
import { resolveInputGovernanceConfig } from '../lib/textNormalization';
import {
  resolveBudgetMatchClient,
  resolveBusinessRulesClient,
  resolveComexConfigClient,
  resolveSupplierGovernanceClient
} from '../lib/businessLogic';

type AppState = AuthSlice &
  DataSlice &
  ObjectiveSlice &
  NotificationSlice &
  PermissionsSlice &
  AnalysisSlice &
  UISlice &
  BusinessSlice & {
    initializeStore: () => Promise<void>;
  };

export function mergePersistedState(persistedState: unknown, currentState: AppState): AppState {
  const persisted = (persistedState && typeof persistedState === 'object' ? persistedState : {}) as Partial<AppState>;
  const persistedTasksFilters =
    persisted.tasksFilters && typeof persisted.tasksFilters === 'object' ? persisted.tasksFilters : {};
  const persistedKanbanFilters =
    persisted.kanbanFilters && typeof persisted.kanbanFilters === 'object' ? persisted.kanbanFilters : {};
  return {
    ...currentState,
    ...persisted,
    tasksFilters: {
      ...currentState.tasksFilters,
      ...persistedTasksFilters
    },
    kanbanFilters: {
      ...currentState.kanbanFilters,
      ...persistedKanbanFilters
    },
    dashboardPeriod:
      persisted.dashboardPeriod === '7d' ||
      persisted.dashboardPeriod === '30d' ||
      persisted.dashboardPeriod === '90d' ||
      persisted.dashboardPeriod === '365d' ||
      persisted.dashboardPeriod === 'all'
        ? persisted.dashboardPeriod
        : currentState.dashboardPeriod,
    dashboardWidgetOrder: Array.isArray(persisted.dashboardWidgetOrder)
      ? persisted.dashboardWidgetOrder
      : currentState.dashboardWidgetOrder,
    seenTours: Array.isArray(persisted.seenTours)
      ? persisted.seenTours.filter((item): item is string => typeof item === 'string')
      : currentState.seenTours,
    seenDrawerVersions:
      persisted.seenDrawerVersions && typeof persisted.seenDrawerVersions === 'object'
        ? (persisted.seenDrawerVersions as Record<string, string>)
        : currentState.seenDrawerVersions,
    sidebarCollapsed:
      typeof persisted.sidebarCollapsed === 'boolean'
        ? persisted.sidebarCollapsed
        : currentState.sidebarCollapsed,
    objectives: Array.isArray(persisted.objectives) ? persisted.objectives : [],
    users: Array.isArray(persisted.users) ? persisted.users : [],
    sites: Array.isArray(persisted.sites) ? persisted.sites : [],
    workflowTemplates: Array.isArray(persisted.workflowTemplates) ? persisted.workflowTemplates : [],
    taskConfigurations: Array.isArray(persisted.taskConfigurations) ? persisted.taskConfigurations : [],
    notifications: Array.isArray(persisted.notifications) ? persisted.notifications : []
  };
}

const MAX_PERSISTED_DATA_URL_LENGTH = 1_000_000;

function stripOversizedInlineImage(val: string | null | undefined): string | null | undefined {
  if (typeof val === 'string' && val.startsWith('data:image/') && val.length > MAX_PERSISTED_DATA_URL_LENGTH) {
    return '';
  }
  return val;
}

export const useStore = create<AppState>()(
  persist(
    (...a) => ({
      ...createAuthSlice(...a),
      ...createDataSlice(...a),
      ...createTaskSlice(...a),
      ...createNotificationSlice(...a),
      ...createPermissionsSlice(...a),
      ...createAnalysisSlice(...a),
      ...createUISlice(...a),
      ...createBusinessSlice(...a),
      initializeStore: async () => {
        const shouldShowSkeleton = (a[1]().objectives || []).length === 0;
        if (shouldShowSkeleton) {
          a[0]({ isInitialDataLoading: true } as Partial<AppState>);
        }
        try {
          const currentUser = a[1]().currentUser;
          const isAdmin = currentUser?.role === 'Admin';
          const sitesEndpoint = isAdmin ? '/sites?includeArchived=true' : '/sites';

          await a[1]().loadRbacPolicy(isAdmin);

          const [
            users,
            sites,
            objectives,
            workflowTemplates,
            taskConfigs,
            notifications,
            settings,
            globalRules,
            reportConfig,
            matrices,
            analysisSettings,
            inputGovernance,
            businessRulesConfig,
            supplierGovernanceConfig,
            comexConfig,
            budgetMatchConfig,
            erpStatus,
            suppliers,
            budgets,
            frameworkContracts,
            needRequests,
            delegations
          ] = await Promise.all([
            api.get<User[]>('/users').catch(() => []),
            api.get<Site[]>(sitesEndpoint).catch(() => []),
            api.get<Objective[]>('/tasks').catch(() => []),
            api.get<WorkflowTemplate[]>('/workflow_templates').catch(() => []),
            api.get<TaskConfiguration[]>('/task_configurations').catch(() => []),
            api.get<Notification[]>('/notifications').catch(() => []),
            api.get<CompanyInfo>('/settings/company_info').catch(() => null),
            api.get<GlobalRules>('/settings/global_rules').catch(() => null),
            api.get<ReportConfig>('/settings/report_config').catch(() => null),
            api.get<ComparisonMatrix[]>('/comparison_matrices').catch(() => []),
            api.get<AnalysisSettings>('/settings/analysis_settings').catch(() => null),
            api.get<InputGovernanceConfig>('/settings/input_governance').catch(() => null),
            api.get<BusinessRulesConfig>('/settings/business_rules_config').catch(() => null),
            api.get<SupplierGovernanceConfig>('/settings/supplier_governance_config').catch(() => null),
            api.get<ComexConfig>('/settings/comex_config').catch(() => null),
            api.get<BudgetMatchConfig>('/settings/budget_match_config').catch(() => null),
            api.get<ErpStatusSummary>('/erp/status').catch(() => null),
            api.get<Supplier[]>('/suppliers').catch(() => []),
            api.get<BudgetEnvelope[]>('/budgets').catch(() => []),
            api.get<FrameworkContract[]>('/framework_contracts').catch(() => []),
            api.get<NeedRequest[]>('/need_requests').catch(() => []),
            api.get<InterimDelegation[]>('/delegations').catch(() => [])
          ]);

          a[0]({
            users: users || [],
            sites: sites || [],
            objectives: objectives || [],
            workflowTemplates: workflowTemplates || [],
            taskConfigurations: taskConfigs || [],
            notifications: notifications || [],
            companyInfo: settings || a[1]().companyInfo,
            globalRules: globalRules || a[1]().globalRules,
            reportConfig: reportConfig || a[1]().reportConfig,
            comparisonMatrices: matrices || [],
            analysisSettings: analysisSettings || a[1]().analysisSettings,
            inputGovernance: inputGovernance
              ? resolveInputGovernanceConfig(inputGovernance)
              : a[1]().inputGovernance,
            businessRulesConfig: businessRulesConfig
              ? resolveBusinessRulesClient(businessRulesConfig)
              : a[1]().businessRulesConfig,
            supplierGovernanceConfig: supplierGovernanceConfig
              ? resolveSupplierGovernanceClient(supplierGovernanceConfig)
              : a[1]().supplierGovernanceConfig,
            comexConfig: comexConfig ? resolveComexConfigClient(comexConfig) : a[1]().comexConfig,
            budgetMatchConfig: budgetMatchConfig
              ? resolveBudgetMatchClient(budgetMatchConfig)
              : a[1]().budgetMatchConfig,
            erpStatus: erpStatus || a[1]().erpStatus,
            suppliers: suppliers || [],
            budgets: budgets || [],
            frameworkContracts: frameworkContracts || [],
            needRequests: needRequests || [],
            delegations: delegations || [],
            ...(currentUser?.dashboardWidgetOrder
              ? { dashboardWidgetOrder: currentUser.dashboardWidgetOrder }
              : {})
          } as Partial<AppState>);

          const updatedObjectives = checkSLACompliance(objectives || []);
          const { tasks: finalObjectives, created } = handleRecurringObjectives(updatedObjectives);

          if (JSON.stringify(finalObjectives) !== JSON.stringify(objectives) || created.length > 0) {
            a[0]({ objectives: finalObjectives } as Partial<AppState>);
            for (const newObj of created) {
              await api.post('/tasks', newObj).catch(console.error);
            }
          }
        } catch (error) {
          console.error('Failed to fetch initial data from backend', error);
        } finally {
          a[0]({ isInitialDataLoading: false } as Partial<AppState>);
        }
      }
    }),
    {
      name: 'puma-task-storage',
      merge: mergePersistedState,
      partialize: (state) => ({
        companyInfo: {
          ...state.companyInfo,
          logo:
            typeof state.companyInfo.logo === 'string' &&
            state.companyInfo.logo.startsWith('data:image/') &&
            state.companyInfo.logo.length > MAX_PERSISTED_DATA_URL_LENGTH
              ? '/logo.png'
              : state.companyInfo.logo
        },
        currentUser: state.currentUser
          ? {
              ...state.currentUser,
              avatar: stripOversizedInlineImage(state.currentUser.avatar) || ''
            }
          : null,
        isAuthenticated: state.isAuthenticated,
        tasksFilters: state.tasksFilters,
        kanbanFilters: state.kanbanFilters,
        dashboardPeriod: state.dashboardPeriod,
        dashboardWidgetOrder: state.dashboardWidgetOrder,
        seenTours: state.seenTours,
        seenDrawerVersions: state.seenDrawerVersions,
        sidebarCollapsed: state.sidebarCollapsed
      })
    }
  )
);

function checkSLACompliance(objectives: Objective[]): Objective[] {
  const now = new Date();
  let modified = false;

  const updated = objectives.map((obj) => {
    if (obj.status === 'Terminé' || obj.status === 'Annulé') return obj;
    let hasViolation = false;

    const updatedBlocks = (obj.blocks || []).map((block) => {
      if (block.status === 'Active' || block.status === 'Partial') {
        // Suspend SLA check if any task in this block is paused waiting for a third party (Banque / Douane / Fournisseur)
        const isPausedForThirdParty = (block.tasks || []).some((t) => t.status === 'En attente tiers');
        if (isPausedForThirdParty) return block;

        const startedAt = block.startedAt ? new Date(block.startedAt) : new Date(obj.createdAt);
        const totalPausedMs = (block.tasks || []).reduce((acc, t) => acc + (t.slaPausedTotalMs || 0), 0);
        const hoursDiff = (now.getTime() - startedAt.getTime() - totalPausedMs) / (1000 * 60 * 60);

        if (block.slaHours && hoursDiff > block.slaHours) {
          hasViolation = true;
        }
      }
      return block;
    });

    if (hasViolation && obj.healthStatus !== 'Critique') {
      modified = true;
      return { ...obj, blocks: updatedBlocks, healthStatus: 'Critique' as const, status: 'En retard' as const };
    }

    return obj;
  });

  return modified ? updated : objectives;
}

function handleRecurringObjectives(objectives: Objective[]): { tasks: Objective[]; created: Objective[] } {
  const now = new Date();
  const created: Objective[] = [];
  const updated = objectives.map((obj) => {
    if (!obj.recurrence || !obj.recurrence.isActive) return obj;

    const nextDate = new Date(obj.recurrence.nextGenerationDate);

    if (isAfter(now, nextDate)) {
      const newId = `obj_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      const newObjective: Objective = {
        ...obj,
        id: newId,
        status: 'Nouveau',
        healthStatus: 'Stable',
        createdAt: now.toISOString(),
        startDate: now.toISOString(),
        dueDate: addDays(now, 7).toISOString(),
        recurrence: undefined,
        auditLog: [],
        comments: [],
        attachments: []
      };

      created.push(newObjective);

      let nextGenDate: Date;
      const interval = obj.recurrence.interval || 1;

      switch (obj.recurrence.frequency) {
        case 'Quotidien':
          nextGenDate = addDays(nextDate, interval);
          break;
        case 'Hebdomadaire':
          nextGenDate = addWeeks(nextDate, interval);
          break;
        case 'Mensuel':
          nextGenDate = addMonths(nextDate, interval);
          break;
        case 'Annuel':
          nextGenDate = addYears(nextDate, interval);
          break;
        default:
          nextGenDate = addMonths(nextDate, 1);
      }

      return {
        ...obj,
        recurrence: {
          ...obj.recurrence,
          lastGeneratedDate: now.toISOString(),
          nextGenerationDate: nextGenDate.toISOString()
        }
      };
    }

    return obj;
  });

  return { tasks: [...updated, ...created], created };
}
