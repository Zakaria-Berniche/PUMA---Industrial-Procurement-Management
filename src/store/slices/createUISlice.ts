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
  setTasksFilters: (filters: Partial<TasksFilters>) => void;
  setKanbanFilters: (filters: Partial<KanbanFilters>) => void;
  resetTasksFilters: () => void;
  togglePrivacyMode: () => void;
  setMobileMenuOpen: (open: boolean) => void;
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

  setTasksFilters: (filters) =>
    set((state) => ({
      tasksFilters: { ...state.tasksFilters, ...filters }
    })),

  setKanbanFilters: (filters) =>
    set((state) => ({
      kanbanFilters: { ...state.kanbanFilters, ...filters }
    })),

  resetTasksFilters: () =>
    set({ tasksFilters: defaultTasksFilters }),

  togglePrivacyMode: () =>
    set((state) => ({ privacyMode: !state.privacyMode })),

  setMobileMenuOpen: (open) =>
    set({ mobileMenuOpen: open })
});
