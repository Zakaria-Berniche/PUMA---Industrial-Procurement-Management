import React from 'react';
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore, mergePersistedState } from '../store/useStore';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Header } from '../components/layout/Header';
import { SpotlightTour } from '../components/tutorial/SpotlightTour';
import { Dashboard } from '../pages/Dashboard';
import { Tasks } from '../pages/Tasks';
import { Kanban } from '../pages/Kanban';
import { CalendarView } from '../pages/Calendar';
import Analysis from '../pages/Analysis';
import { Settings } from '../pages/Settings';
import type { Objective, Site, User } from '../types';

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({})
  },
  getAccessToken: () => 'test-token',
  refreshAccessToken: vi.fn().mockResolvedValue(null)
}));

beforeAll(() => {
  if (typeof window.ResizeObserver === 'undefined') {
    class ResizeObserverMock {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    window.ResizeObserver = ResizeObserverMock as unknown as typeof ResizeObserver;
  }
  if (typeof window.matchMedia === 'undefined') {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));
  }
  if (typeof Element.prototype.scrollIntoView === 'undefined') {
    Element.prototype.scrollIntoView = vi.fn();
  }
});

const MOCK_ADMIN: User = {
  id: 'u-admin',
  name: 'Administrateur PUMA',
  email: 'admin@grupopuma-dz.com',
  role: 'Admin',
  siteId: 's-1',
  department: 'Direction Industrielle',
  avatar: '',
  isActive: true
};

const MOCK_SITES: Site[] = [
  { id: 's-1', name: 'Usine Oran', location: { lat: 35.69, lng: -0.63 }, type: 'Usine', managerId: 'u-admin' },
  { id: 's-2', name: 'Usine Alger', location: { lat: 36.75, lng: 3.05 }, type: 'Usine', managerId: 'u-admin' }
];

const MOCK_OBJECTIVES: Objective[] = [
  {
    id: 'obj-1',
    title: 'Contrôle qualité ligne #1',
    description: 'Inspection hebdomadaire',
    department: 'Production',
    type: 'Audit Sécurité',
    status: 'En cours',
    priority: 'Haute',
    healthStatus: 'Stable',
    riskScore: 20,
    riskLevel: 'Faible',
    complexityScore: 'Simple',
    siteId: 's-1',
    assigneeId: 'u-admin',
    managerId: 'u-admin',
    createdAt: new Date().toISOString(),
    startDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 86400_000 * 3).toISOString(),
    tags: ['Qualité'],
    customFields: {},
    dependencies: [],
    workflow: [],
    blocks: [],
    comments: [],
    attachments: [],
    auditLog: []
  },
  {
    id: 'obj-2',
    title: 'Opération critique retardée',
    description: 'Cas limite de robustesse',
    department: 'Maintenance',
    type: 'Maintenance Préventive',
    status: 'En validation',
    priority: 'Urgent',
    healthStatus: 'Critique',
    riskScore: 85,
    riskLevel: 'Critique',
    complexityScore: 'Critique',
    siteId: 's-2',
    assigneeId: 'u-admin',
    managerId: 'u-admin',
    createdAt: new Date().toISOString(),
    startDate: new Date().toISOString(),
    dueDate: new Date(Date.now() - 86400_000).toISOString(),
    tags: ['Maintenance'],
    customFields: {},
    dependencies: [],
    workflow: [],
    blocks: [],
    comments: [],
    attachments: [],
    auditLog: []
  }
];

function seedAuthenticatedStore() {
  useStore.setState({
    isAuthenticated: true,
    currentUser: MOCK_ADMIN,
    users: [MOCK_ADMIN],
    sites: MOCK_SITES,
    objectives: MOCK_OBJECTIVES,
    seenTours: [],
    activeTourPage: null,
    toast: null
  });
}

describe('Store hydration & 6-module UI smoke tests', () => {
  it('auto-repairs corrupted persisted localStorage (seenTours: {}, legacy kanbanFilters, invalid period)', () => {
    const current = useStore.getState();
    const corrupted = {
      seenTours: {},
      kanbanFilters: { siteFilter: 's-1' },
      tasksFilters: { statusFilter: 'En cours' },
      dashboardPeriod: 'invalid-period',
      dashboardWidgetOrder: 'not-an-array',
      objectives: null
    };

    const merged = mergePersistedState(corrupted, current);

    expect(Array.isArray(merged.seenTours)).toBe(true);
    expect(merged.seenTours.includes('dashboard')).toBe(false);
    expect(merged.kanbanFilters).toEqual({
      siteFilter: 's-1',
      assigneeFilter: 'all',
      priorityFilter: 'all',
      tagFilter: 'all',
      hideEmptyColumns: false
    });
    expect(merged.tasksFilters).toEqual({
      statusFilter: 'En cours',
      siteFilter: 'all',
      priorityFilter: 'all'
    });
    expect(merged.dashboardPeriod).toBe('30d');
    expect(Array.isArray(merged.dashboardWidgetOrder)).toBe(true);
    expect(Array.isArray(merged.objectives)).toBe(true);
  });

  it('renders Header and SpotlightTour cleanly without ErrorBoundary', () => {
    seedAuthenticatedStore();
    const { queryByText } = render(
      <ErrorBoundary>
        <MemoryRouter initialEntries={['/']}>
          <Header />
          <SpotlightTour />
        </MemoryRouter>
      </ErrorBoundary>
    );
    expect(queryByText(/Une erreur inattendue est survenue/i)).toBeNull();
  });

  it('renders all 6 core modules without crashing into ErrorBoundary', () => {
    seedAuthenticatedStore();
    const pages: Array<{ path: string; element: React.ReactElement }> = [
      { path: '/', element: <Dashboard /> },
      { path: '/tasks', element: <Tasks /> },
      { path: '/kanban', element: <Kanban /> },
      { path: '/calendar', element: <CalendarView /> },
      { path: '/analysis', element: <Analysis /> },
      { path: '/settings', element: <Settings /> }
    ];

    for (const { path, element } of pages) {
      const { queryByText, unmount } = render(
        <ErrorBoundary>
          <MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>
        </ErrorBoundary>
      );
      expect(queryByText(/Une erreur inattendue est survenue/i), `ErrorBoundary triggered on ${path}`).toBeNull();
      unmount();
    }
  });
});
