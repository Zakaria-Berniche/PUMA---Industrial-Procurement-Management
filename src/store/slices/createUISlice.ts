import { StateCreator } from 'zustand';

export interface TasksFilters {
  statusFilter: string;
  siteFilter: string;
  priorityFilter: string;
}

export interface KanbanFilters {
  siteFilter: string;
}

export interface UISlice {
  tasksFilters: TasksFilters;
  kanbanFilters: KanbanFilters;
  privacyMode: boolean;
  mobileMenuOpen: boolean;
  activeTourPage: string | null;
  activeTourStepIndex: number;
  helpDrawerOpen: boolean;
  seenTours: string[];
  setTasksFilters: (filters: Partial<TasksFilters>) => void;
  setKanbanFilters: (filters: Partial<KanbanFilters>) => void;
  resetTasksFilters: () => void;
  togglePrivacyMode: () => void;
  setMobileMenuOpen: (open: boolean) => void;
  startTour: (pageKey: string) => void;
  nextTourStep: (totalSteps: number) => void;
  prevTourStep: () => void;
  closeTour: (markSeen?: boolean) => void;
  markTourSeen: (pageKey: string) => void;
  resetAllTours: () => void;
  setHelpDrawerOpen: (open: boolean) => void;
}

const defaultTasksFilters: TasksFilters = {
  statusFilter: 'all',
  siteFilter: 'all',
  priorityFilter: 'all'
};

const defaultKanbanFilters: KanbanFilters = {
  siteFilter: 'all'
};

export const createUISlice: StateCreator<UISlice> = (set) => ({
  tasksFilters: defaultTasksFilters,
  kanbanFilters: defaultKanbanFilters,
  privacyMode: false,
  mobileMenuOpen: false,
  activeTourPage: null,
  activeTourStepIndex: 0,
  helpDrawerOpen: false,
  seenTours: [],

  setTasksFilters: (filters) =>
    set((state) => ({
      tasksFilters: { ...state.tasksFilters, ...filters }
    })),

  setKanbanFilters: (filters) =>
    set((state) => ({
      kanbanFilters: { ...state.kanbanFilters, ...filters }
    })),

  resetTasksFilters: () => set({ tasksFilters: defaultTasksFilters }),

  togglePrivacyMode: () => set((state) => ({ privacyMode: !state.privacyMode })),

  setMobileMenuOpen: (open) => set({ mobileMenuOpen: open }),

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
      const updatedSeen =
        markSeen && page && !state.seenTours.includes(page)
          ? [...state.seenTours, page]
          : state.seenTours;
      return {
        activeTourPage: null,
        activeTourStepIndex: 0,
        seenTours: updatedSeen
      };
    }),

  markTourSeen: (pageKey) =>
    set((state) => ({
      seenTours: state.seenTours.includes(pageKey) ? state.seenTours : [...state.seenTours, pageKey]
    })),

  resetAllTours: () => set({ seenTours: [] }),

  setHelpDrawerOpen: (open) => set({ helpDrawerOpen: open })
});
