import { StateCreator } from 'zustand';
import type { ToastType } from '../../components/ui/Toast';

export interface TasksFilters {
  statusFilter: string;
  siteFilter: string;
  priorityFilter: string;
  scopeFilter: string;
  assigneeFilter: string;
  slaFilter: string;
}

export interface KanbanFilters {
  siteFilter: string;
  assigneeFilter: string;
  priorityFilter: string;
  tagFilter: string;
  scopeFilter: string;
  slaFilter: string;
  hideEmptyColumns: boolean;
}

export type DashboardPeriod = '7d' | '30d' | '90d' | '365d' | 'all';

export interface AppToast {
  id: number;
  message: string;
  type: ToastType;
  undoLabel?: string;
  onUndo?: () => void;
  durationMs?: number;
}

export interface UISlice {
  tasksFilters: TasksFilters;
  kanbanFilters: KanbanFilters;
  dashboardPeriod: DashboardPeriod;
  privacyMode: boolean;
  sidebarCollapsed: boolean;
  activeTourPage: string | null;
  activeTourStepIndex: number;
  helpModalOpen: boolean;
  seenTours: string[];
  seenDrawerVersions: Record<string, string>;
  isInitialDataLoading: boolean;
  toast: AppToast | null;
  setTasksFilters: (filters: Partial<TasksFilters>) => void;
  setKanbanFilters: (filters: Partial<KanbanFilters>) => void;
  resetKanbanFilters: () => void;
  resetTasksFilters: () => void;
  setDashboardPeriod: (period: DashboardPeriod) => void;
  togglePrivacyMode: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  startTour: (pageKey: string) => void;
  nextTourStep: (totalSteps: number) => void;
  prevTourStep: () => void;
  closeTour: (markSeen?: boolean) => void;
  markTourSeen: (pageKey: string) => void;
  resetAllTours: () => void;
  setHelpModalOpen: (open: boolean) => void;
  markDrawerSeen: (drawerKey: string, version: string) => void;
  setInitialDataLoading: (loading: boolean) => void;
  showToast: (toast: Omit<AppToast, 'id'>) => void;
  dismissToast: () => void;
}

const defaultTasksFilters: TasksFilters = {
  statusFilter: 'all',
  siteFilter: 'all',
  priorityFilter: 'all',
  scopeFilter: 'all',
  assigneeFilter: 'all',
  slaFilter: 'all'
};

const defaultKanbanFilters: KanbanFilters = {
  siteFilter: 'all',
  assigneeFilter: 'all',
  priorityFilter: 'all',
  tagFilter: 'all',
  scopeFilter: 'all',
  slaFilter: 'all',
  hideEmptyColumns: false
};

export const createUISlice: StateCreator<UISlice> = (set) => ({
  tasksFilters: defaultTasksFilters,
  kanbanFilters: defaultKanbanFilters,
  dashboardPeriod: '30d',
  privacyMode: false,
  sidebarCollapsed: false,
  activeTourPage: null,
  activeTourStepIndex: 0,
  helpModalOpen: false,
  seenTours: [],
  seenDrawerVersions: {},
  isInitialDataLoading: false,
  toast: null,

  setTasksFilters: (filters) =>
    set((state) => ({
      tasksFilters: { ...state.tasksFilters, ...filters }
    })),

  setKanbanFilters: (filters) =>
    set((state) => ({
      kanbanFilters: { ...state.kanbanFilters, ...filters }
    })),

  resetKanbanFilters: () => set({ kanbanFilters: defaultKanbanFilters }),

  resetTasksFilters: () => set({ tasksFilters: defaultTasksFilters }),

  setDashboardPeriod: (period) => set({ dashboardPeriod: period }),

  togglePrivacyMode: () => set((state) => ({ privacyMode: !state.privacyMode })),

  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

  toggleSidebarCollapsed: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),

  startTour: (pageKey) => set({ activeTourPage: pageKey, activeTourStepIndex: 0 }),

  nextTourStep: (totalSteps) =>
    set((state) => ({
      activeTourStepIndex: Math.min(Math.max(0, totalSteps - 1), state.activeTourStepIndex + 1)
    })),

  prevTourStep: () =>
    set((state) => ({
      activeTourStepIndex: Math.max(0, state.activeTourStepIndex - 1)
    })),

  closeTour: (markSeen = true) =>
    set((state) => {
      const page = state.activeTourPage;
      const safeSeen = Array.isArray(state.seenTours) ? state.seenTours : [];
      const updatedSeen =
        markSeen && page && !safeSeen.includes(page)
          ? [...safeSeen, page]
          : safeSeen;
      return {
        activeTourPage: null,
        activeTourStepIndex: 0,
        seenTours: updatedSeen
      };
    }),

  markTourSeen: (pageKey) =>
    set((state) => {
      const safeSeen = Array.isArray(state.seenTours) ? state.seenTours : [];
      return {
        seenTours: safeSeen.includes(pageKey) ? safeSeen : [...safeSeen, pageKey]
      };
    }),

  resetAllTours: () => set({ seenTours: [] }),

  setHelpModalOpen: (open) => set({ helpModalOpen: open }),

  markDrawerSeen: (drawerKey, version) =>
    set((state) => {
      if (!drawerKey || !version) return state;
      if (state.seenDrawerVersions[drawerKey] === version) return state;
      return {
        seenDrawerVersions: {
          ...state.seenDrawerVersions,
          [drawerKey]: version
        }
      };
    }),

  setInitialDataLoading: (loading) => set({ isInitialDataLoading: loading }),

  showToast: (toast) => set({ toast: { ...toast, id: Date.now() } }),

  dismissToast: () => set({ toast: null })
});
