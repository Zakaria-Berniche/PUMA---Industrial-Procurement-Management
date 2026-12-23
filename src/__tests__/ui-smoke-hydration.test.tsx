import React from 'react';
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore, mergePersistedState } from '../store/useStore';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Header } from '../components/layout/Header';
import { Layout } from '../components/layout/Layout';
import { Sidebar } from '../components/layout/Sidebar';
import { SpotlightTour } from '../components/tutorial/SpotlightTour';
import { HelpCenterModal } from '../components/tutorial/HelpCenterModal';
import { GlobalSearch } from '../components/GlobalSearch';
import { PerformanceAnalyticsModal } from '../components/dashboard/PerformanceAnalyticsModal';
import { NewTaskModal } from '../components/NewTaskModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../components/ui/SmartDrawer';
import { presentPdf } from '../lib/pdfUtils';
import {
  canTransitionObjectiveStatus,
  canTransitionStepStatus,
  isObjectiveLaunched,
  isObjectiveLockedTerminal
} from '../lib/workflowStateMachine';
import {
  computeSequentialStepSchedule,
  evaluateObjectiveSla,
  evaluateStepSla,
  resolveObjectiveScope
} from '../lib/slaUtils';
import { TemplateLibraryModal } from '../components/TemplateLibraryModal';
import { PerformanceDashboard } from '../components/PerformanceDashboard';
import { PerformanceInsights } from '../components/admin/PerformanceInsights';
import type jsPDF from 'jspdf';
import { Dashboard } from '../pages/Dashboard';
import { Tasks } from '../pages/Tasks';
import { Kanban } from '../pages/Kanban';
import {
  canDropInKanbanColumn,
  isKanbanTransitionReversible,
  resolveKanbanColumnId
} from '../components/kanban/kanbanHelpers';
import { CalendarView } from '../pages/Calendar';
import { validateCalendarReschedule } from '../components/calendar/calendarHelpers';
import Analysis from '../pages/Analysis';
import { Settings } from '../pages/Settings';
import { WorkflowSettingsPage } from '../pages/WorkflowSettingsPage';
import { Login } from '../pages/Login';
import { Profile } from '../pages/Profile';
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
      scopeFilter: 'all',
      slaFilter: 'all',
      hideEmptyColumns: false
    });
    expect(merged.tasksFilters).toEqual({
      statusFilter: 'En cours',
      siteFilter: 'all',
      priorityFilter: 'all',
      scopeFilter: 'all',
      assigneeFilter: 'all',
      slaFilter: 'all'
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
      { path: '/settings', element: <Settings /> },
      { path: '/workflow-settings', element: <WorkflowSettingsPage /> },
      { path: '/profile', element: <Profile /> }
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

    // Also verify unauthenticated Login showcase renders cleanly
    useStore.setState({ isAuthenticated: false, currentUser: null });
    const { getByText: getLoginText, queryByText: queryLoginErr, unmount: unmountLogin } = render(
      <ErrorBoundary>
        <MemoryRouter initialEntries={['/login']}>
          <Login />
        </MemoryRouter>
      </ErrorBoundary>
    );
    expect(queryLoginErr(/Une erreur inattendue est survenue/i)).toBeNull();
    expect(getLoginText(/Se connecter/i)).toBeInTheDocument();
    unmountLogin();
  });

  it('toggles Collapsible Sidebar, renders Fullscreen Workflow Builder, guards ConfirmDialog, and opens PDF in new tab', () => {
    seedAuthenticatedStore();

    // 1. Collapsible Sidebar toggle lives uniquely in Header (zero duplicate in Sidebar)
    useStore.setState({ sidebarCollapsed: false });
    const { getByLabelText, unmount: unmountHeader } = render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );
    fireEvent.click(getByLabelText(/Réduire le menu latéral/i));
    expect(useStore.getState().sidebarCollapsed).toBe(true);
    unmountHeader();

    const { queryByLabelText: querySidebarLabel, unmount: unmountSidebar } = render(
      <MemoryRouter>
        <Sidebar />
      </MemoryRouter>
    );
    expect(querySidebarLabel(/Réduire la barre latérale/i)).toBeNull();
    expect(querySidebarLabel(/Déplier la barre latérale/i)).toBeNull();
    unmountSidebar();

    // 2. Fullscreen Operation Creation Modal ("Nouvelle opération")
    const { getByText, unmount: unmountBuilder } = render(
      <MemoryRouter>
        <NewTaskModal isOpen onClose={vi.fn()} />
      </MemoryRouter>
    );
    expect(getByText('Nouvelle opération')).toBeInTheDocument();
    expect(getByText('Étapes prévues')).toBeInTheDocument();
    unmountBuilder();

    // 3. Critical ConfirmDialog with confirmTextMatch & checkbox guard
    const onConfirm = vi.fn();
    const { getByPlaceholderText, getByRole, unmount: unmountConfirm } = render(
      <ConfirmDialog
        isOpen
        onClose={vi.fn()}
        onConfirm={onConfirm}
        title="Suppression critique"
        variant="destructive"
        confirmTextMatch="SUPPRIMER"
        requireCheckboxLabel="Je confirme"
        confirmLabel="Confirmer la suppression"
      />
    );
    const submitBtn = getByRole('button', { name: /Confirmer la suppression/i });
    expect(submitBtn).toBeDisabled();
    fireEvent.change(getByPlaceholderText('SUPPRIMER'), { target: { value: 'SUPPRIMER' } });
    expect(submitBtn).toBeDisabled();
    fireEvent.click(getByRole('checkbox'));
    expect(submitBtn).not.toBeDisabled();
    unmountConfirm();

    // 4. presentPdf opens in a new tab (target="_blank") rather than calling doc.save()
    const saveSpy = vi.fn();
    const setPropsSpy = vi.fn();
    const fakeDoc = {
      setProperties: setPropsSpy,
      output: () => new Blob(['%PDF-1.4'], { type: 'application/pdf' }),
      save: saveSpy
    } as unknown as jsPDF;

    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => 'blob:http://localhost:3001/fake-pdf');
    URL.revokeObjectURL = vi.fn();
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    presentPdf(fakeDoc, 'test-report.pdf', 'new_tab');
    expect(setPropsSpy).toHaveBeenCalledWith({ title: 'test-report' });
    expect(saveSpy).not.toHaveBeenCalled();
    expect(clickSpy).toHaveBeenCalledTimes(1);

    clickSpy.mockRestore();
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
  });

  it('enforces forward-only state machine, permanent Help button, zero dark mode, and zero duplicate Kanban CTAs', async () => {
    // 1. Forward-only state machine checks
    expect(canTransitionObjectiveStatus('Nouveau', 'En cours').allowed).toBe(true);
    expect(canTransitionObjectiveStatus('En cours', 'En validation').allowed).toBe(true);
    expect(canTransitionObjectiveStatus('En validation', 'Terminé').allowed).toBe(true);

    expect(canTransitionObjectiveStatus('En cours', 'Nouveau').allowed).toBe(false);
    expect(canTransitionObjectiveStatus('En validation', 'En cours').allowed).toBe(false);
    expect(canTransitionObjectiveStatus('Terminé', 'En validation').allowed).toBe(false);
    expect(canTransitionObjectiveStatus('Annulé', 'En cours').allowed).toBe(false);

    expect(canTransitionStepStatus('En traitement', 'Non démarré').allowed).toBe(false);
    expect(canTransitionStepStatus('Fait', 'En traitement').allowed).toBe(false);
    expect(canTransitionStepStatus('Validé', 'Fait').allowed).toBe(false);
    expect(isObjectiveLaunched('En cours')).toBe(true);
    expect(isObjectiveLaunched('Nouveau')).toBe(false);
    expect(isObjectiveLockedTerminal('Terminé')).toBe(true);

    // 2. Store blocks backward regression and displays error toast
    seedAuthenticatedStore();
    const ok = await useStore.getState().updateObjectiveStatus('obj-1', 'Nouveau');
    expect(ok).toBe(false);
    expect(useStore.getState().objectives.find((o) => o.id === 'obj-1')?.status).toBe('En cours');
    expect(useStore.getState().toast?.type).toBe('error');

    // 3. Permanent visible Help button + zero dark mode toggle in Header
    const { getByLabelText, queryByLabelText, unmount: unmountHeader } = render(
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    );
    expect(getByLabelText(/Aide et didacticiels interactifs/i)).toHaveTextContent('Aide');
    expect(queryByLabelText(/thème|sombre|nuit/i)).toBeNull();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    unmountHeader();

    // 4. Kanban renders strictly ONE primary "Nouvelle opération" CTA and zero column "+ Ajouter dans" duplicates
    const { getAllByRole, queryByText, unmount: unmountKanban } = render(
      <MemoryRouter>
        <Kanban />
      </MemoryRouter>
    );
    const newOpButtons = getAllByRole('button', { name: /Nouvelle opération/i });
    expect(newOpButtons).toHaveLength(1);
    expect(queryByText(/Ajouter dans/i)).toBeNull();
    unmountKanban();
  });

  it('computes sequential SLA deadlines, evaluates green/orange/red/paused badges, and clones templates by scope', () => {
    const startIso = '2026-12-21T08:00:00.000Z';
    const scheduled = computeSequentialStepSchedule(
      [
        {
          id: 'b1',
          title: 'DEMANDE',
          type: 'Analyse',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 's1',
              title: 'Expression du besoin',
              type: 'Analyse',
              status: 'En traitement',
              isValidationRequired: false,
              slaHours: 10,
              microSteps: [],
              order: 0
            },
            {
              id: 's2',
              title: 'Validation',
              type: 'Validation',
              status: 'Non démarré',
              isValidationRequired: true,
              slaHours: 24,
              microSteps: [],
              order: 1
            }
          ]
        }
      ],
      startIso
    );

    expect(scheduled.totalSlaHours).toBe(34);
    const step1 = scheduled.blocks[0].tasks[0];
    const step2 = scheduled.blocks[0].tasks[1];
    expect(step1.dueDate).toBe('2026-12-21T18:00:00.000Z');
    expect(step2.startDate).toBe('2026-12-21T18:00:00.000Z');
    expect(step2.dueDate).toBe('2026-12-22T18:00:00.000Z');

    // SLA indicator thresholds: >25% green, <=25% orange, <0 red, En attente tiers paused
    const baseMs = new Date(startIso).getTime();
    expect(evaluateStepSla(step1, baseMs + 2 * 3_600_000).level).toBe('green'); // 80% remaining
    expect(evaluateStepSla(step1, baseMs + 8 * 3_600_000).level).toBe('orange'); // 20% remaining
    expect(evaluateStepSla(step1, baseMs + 12 * 3_600_000).level).toBe('red'); // overdue
    expect(
      evaluateStepSla(
        {
          ...step1,
          status: 'En attente tiers',
          waitingThirdParty: 'Douane',
          slaPausedAt: new Date(baseMs + 3 * 3_600_000).toISOString()
        },
        baseMs + 50 * 3_600_000
      ).level
    ).toBe('paused');

    // TemplateLibraryModal filters by scope and clones selected template in XL Full-Screen Modal
    const onSelectTemplate = vi.fn();
    const { getByRole, getByText, queryByText, unmount } = render(
      <TemplateLibraryModal
        isOpen
        onClose={vi.fn()}
        onSelectTemplate={onSelectTemplate}
        templates={[
          {
            id: 'wt_loc_std_01',
            code: 'LOC-STD-01',
            scope: 'ACHATS LOCAUX',
            name: 'Achat Local — Standard',
            description: 'Cycle local',
            type: 'Achat Standard',
            estimatedTotalSlaHours: 172,
            steps: [
              {
                id: 'u1',
                title: 'Expression du besoin',
                category: 'Demande',
                serviceRole: 'Achats Locaux',
                type: 'Analyse',
                isValidationRequired: false,
                slaHours: 8,
                order: 0,
                microSteps: ['Vérifier le stock']
              }
            ]
          },
          {
            id: 'wt_cmx_imp_07',
            code: 'CMX-IMP-07',
            scope: 'COMEX',
            name: 'COMEX — Importation Standard',
            description: 'Cycle import',
            type: 'Achat Stratégique',
            estimatedTotalSlaHours: 480,
            steps: [
              {
                id: 'u2',
                title: 'Ouverture de Domiciliation Bancaire',
                category: 'Finance',
                serviceRole: 'COMEX / Banque',
                type: 'Administratif',
                isValidationRequired: true,
                slaHours: 72,
                order: 0,
                microSteps: ['Déposer dossier banque']
              }
            ]
          }
        ]}
      />
    );

    fireEvent.click(getByRole('button', { name: /^Import \(1\)$/ }));
    expect(queryByText('LOC-STD-01')).toBeNull();
    expect(getByText('Ouverture de Domiciliation Bancaire')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: /Utiliser ce modèle/i }));
    expect(onSelectTemplate).toHaveBeenCalledTimes(1);
    expect(onSelectTemplate.mock.calls[0][0].code).toBe('CMX-IMP-07');
    unmount();
  });

  it('displays Bloqué & En retard cards in Kanban, enforces Responsable Local scope in Performance, and computes objective SLA/scope', () => {
    const blockedOp: Objective = {
      ...MOCK_OBJECTIVES[0],
      id: 'obj-blocked',
      title: 'Dossier import bloqué douane',
      department: 'COMEX',
      status: 'Bloqué',
      siteId: 's-1',
      workflowTemplateId: 'wt_cmx_imp_07',
      quoteAmount: 250000,
      currency: 'EUR',
      workflow: [
        {
          id: 'st-pause',
          title: 'Dédouanement D10',
          category: 'Logistique',
          type: 'Logistique',
          status: 'En attente tiers',
          waitingThirdParty: 'Douane',
          slaHours: 96,
          slaPausedAt: new Date(Date.now() - 3_600_000 * 5).toISOString(),
          isValidationRequired: false,
          microSteps: [],
          order: 0
        }
      ],
      blocks: []
    };

    const overdueOp: Objective = {
      ...MOCK_OBJECTIVES[1],
      id: 'obj-overdue',
      title: 'Achat urgent en retard site 2',
      status: 'En retard',
      siteId: 's-2',
      workflowTemplateId: 'wt_loc_urg_03'
    };

    // 1. SLA & scope helpers
    expect(resolveObjectiveScope(blockedOp)).toBe('COMEX');
    expect(resolveObjectiveScope(overdueOp)).toBe('ACHATS LOCAUX');
    expect(resolveObjectiveScope(MOCK_OBJECTIVES[0])).toBe('TRANSVERSAL');

    const pausedSummary = evaluateObjectiveSla(blockedOp, Date.now());
    expect(pausedSummary.level).toBe('paused');
    expect(pausedSummary.waitingThirdParty).toBe('Douane');
    expect(pausedSummary.totalPausedMs).toBeGreaterThan(0);

    // 2. Kanban must visibly display Bloqué & En retard operations (no longer silently dropped)
    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: [blockedOp, overdueOp]
    });

    const { getByText: getKanbanText, unmount: unmountKanban } = render(
      <MemoryRouter>
        <Kanban />
      </MemoryRouter>
    );
    expect(getKanbanText('Dossier import bloqué douane')).toBeInTheDocument();
    expect(getKanbanText('Achat urgent en retard site 2')).toBeInTheDocument();
    unmountKanban();

    // 3. Responsable Local scope isolation in PerformanceDashboard & PerformanceInsights (must NOT leak s-2)
    const localManager: User = {
      ...MOCK_ADMIN,
      id: 'u-local-1',
      name: 'Manager Oran',
      role: 'Responsable Local',
      siteId: 's-1',
      siteIds: ['s-1']
    };
    useStore.setState({
      currentUser: localManager,
      users: [MOCK_ADMIN, localManager],
      sites: MOCK_SITES,
      objectives: [blockedOp, overdueOp]
    });

    const { getByText: getPerfText, queryByText: queryPerfText, unmount: unmountPerf } = render(
      <MemoryRouter>
        <PerformanceDashboard />
        <PerformanceInsights />
      </MemoryRouter>
    );
    expect(getPerfText('Usine Oran')).toBeInTheDocument();
    expect(getPerfText('1/1 stables')).toBeInTheDocument();
    expect(getPerfText('1 site(s)')).toBeInTheDocument();
    expect(queryPerfText('Usine Alger')).toBeNull();
    expect(queryPerfText('1.2x')).toBeNull();
    unmountPerf();

    // 4. Dashboard cockpit displays procurement strip, opens CriticalDeadlinesModal & guards irreversible closure
    useStore.setState({
      currentUser: MOCK_ADMIN,
      objectives: [blockedOp, overdueOp]
    });
    const {
      getByRole: getDashRole,
      getByText: getDashText,
      getAllByText: getDashAllByText,
      getAllByRole: getDashAllByRole,
      unmount: unmountDash
    } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
    expect(getDashAllByText(/En attente externe/i).length).toBeGreaterThanOrEqual(1);
    expect(getDashText(/Montant total engagé/i)).toBeInTheDocument();
    expect(getDashAllByRole('button', { name: /^Ouvrir$/i }).length).toBeGreaterThanOrEqual(1);

    // Open Quick Deadlines XL Modal from KPI #3: critical "En retard" SmartDrawer auto-opens, click Terminer -> ConfirmDialog
    fireEvent.click(getDashText(/Bientôt dues \(< 48h\)/i));
    fireEvent.click(getDashRole('button', { name: /^Terminer$/i }));
    expect(getDashText(/Terminer cette opération \?/i)).toBeInTheDocument();
    unmountDash();
  });

  it('delivers Module 1 Cockpit: 1-line toolbar, 5 interactive KPI anchors, positive SLA empty state, Undo toast & always-on-top Help', async () => {
    const dueIn18h: Objective = {
      ...MOCK_OBJECTIVES[0],
      id: 'obj-soon-48h',
      title: 'Commande vannes critiques 18h',
      status: 'En cours',
      priority: 'Haute',
      healthStatus: 'Attention',
      dueDate: new Date(Date.now() + 18 * 3_600_000).toISOString(),
      totalSlaHours: 48,
      auditLog: [
        {
          id: 'log-1',
          timestamp: new Date(Date.now() - 120_000).toISOString(),
          userId: 'u-admin',
          userName: 'Administrateur PUMA',
          action: 'CRÉATION',
          details: 'Dossier ouvert en production'
        }
      ]
    };

    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: [dueIn18h],
      dashboardPeriod: '30d',
      toast: null,
      searchQuery: ''
    });

    const { getByLabelText, getByRole, getByText, getAllByText, unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <Header />
        <Dashboard />
      </MemoryRouter>
    );

    // 1. Zone A: 4 periods + inline Type & Status filters + strictly 1 "+ Nouvelle opération" CTA
    expect(getByRole('button', { name: 'Semaine' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Mois' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Trimestre' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Année' })).toBeInTheDocument();
    expect(getByLabelText(/Filtrer par type d’opération/i)).toBeInTheDocument();
    expect(getByLabelText(/Filtrer par statut/i)).toBeInTheDocument();
    expect(getByRole('button', { name: /Nouvelle opération/i })).toBeInTheDocument();

    // 2. Zone B: all 5 KPI cards present
    const kpiSection = getByRole('region', { name: /Indicateurs clés de pilotage/i });
    expect(within(kpiSection).getByText('Opérations en cours')).toBeInTheDocument();
    const overdueKpiBtn = within(kpiSection).getByRole('button', { name: /En retard/i });
    expect(overdueKpiBtn).toBeInTheDocument();
    expect(within(kpiSection).getByText('Bientôt dues (< 48h)')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Durée moyenne')).toBeInTheDocument();
    expect(within(kpiSection).getByText('Respect des délais')).toBeInTheDocument();

    // 3. Positive empty state when 0 overdue operations
    expect(getAllByText('Toutes les opérations sont dans les temps').length).toBeGreaterThanOrEqual(1);

    // Clicking KPI #2 filters Zone C to overdue -> shows clean positive empty state
    fireEvent.click(overdueKpiBtn);
    expect(getByText('Toutes les opérations sont dans les temps')).toBeInTheDocument();
    // Toggle off
    fireEvent.click(overdueKpiBtn);

    // 4. Activity column renders real audit feed
    expect(getByText('Dernières activités')).toBeInTheDocument();
    expect(getByText('Opération créée')).toBeInTheDocument();

    // 5. Clicking KPI #3 opens centered XL CriticalDeadlinesModal with darkened blurred scrim & top clearance below Help (z-[115])
    fireEvent.click(getByText('Bientôt dues (< 48h)'));
    expect(getByText(/Opérations urgentes/i)).toBeInTheDocument();

    const helpBtn = getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');

    const deadlinesModal = getByRole('dialog');
    expect(deadlinesModal.className).toContain('liquid-scrim');
    expect(deadlinesModal.className).toContain('backdrop-blur-md');
    expect(deadlinesModal.className).toContain('pt-14');
    expect(deadlinesModal.className).toContain('z-[70]');
    expect(deadlinesModal.innerHTML).not.toContain('slide-in-from-right');

    // 6. Quick action "Passer en Urgent" triggers Undo Toast (6.5s) and preserves forward-only status
    fireEvent.click(getByRole('button', { name: /Passer en Urgent/i }));
    await vi.waitFor(() => {
      expect(useStore.getState().objectives.find((o) => o.id === 'obj-soon-48h')?.priority).toBe('Urgent');
      expect(useStore.getState().toast?.onUndo).toBeTypeOf('function');
    });
    // Undo restores previous priority while status remains untouched ('En cours')
    useStore.getState().toast?.onUndo?.();
    await vi.waitFor(() => {
      const restored = useStore.getState().objectives.find((o) => o.id === 'obj-soon-48h');
      expect(restored?.priority).toBe('Haute');
      expect(restored?.status).toBe('En cours');
    });

    unmount();

    // 7. Layout locks desktop viewport overflow on "/" & "/tasks" and exposes zero mobile-only nav chrome
    const {
      container: dashLayoutContainer,
      queryByLabelText: queryDashLayoutLabel,
      unmount: unmountDashLayout
    } = render(
      <MemoryRouter initialEntries={['/']}>
        <Layout />
      </MemoryRouter>
    );
    const dashMain = dashLayoutContainer.querySelector('#main-content');
    expect(dashMain?.className).toContain('lg:overflow-hidden');
    expect(dashMain?.className).toContain('overflow-x-hidden');
    expect(queryDashLayoutLabel(/Navigation mobile/i)).toBeNull();
    expect(queryDashLayoutLabel(/Ouvrir le menu principal/i)).toBeNull();
    unmountDashLayout();

    const { container: tasksLayoutContainer, unmount: unmountTasksLayout } = render(
      <MemoryRouter initialEntries={['/tasks']}>
        <Layout />
      </MemoryRouter>
    );
    const tasksMain = tasksLayoutContainer.querySelector('#main-content');
    expect(tasksMain?.className).toContain('lg:overflow-hidden');
    expect(tasksMain?.className).toContain('overflow-x-hidden');
    unmountTasksLayout();

    const { container: kanbanLayoutContainer, unmount: unmountKanbanLayout } = render(
      <MemoryRouter initialEntries={['/kanban']}>
        <Layout />
      </MemoryRouter>
    );
    const kanbanMain = kanbanLayoutContainer.querySelector('#main-content');
    expect(kanbanMain?.className).toContain('lg:overflow-hidden');
    expect(kanbanMain?.className).toContain('overflow-x-hidden');
    unmountKanbanLayout();

    const { container: calLayoutContainer, unmount: unmountCalLayout } = render(
      <MemoryRouter initialEntries={['/calendar']}>
        <Layout />
      </MemoryRouter>
    );
    const calMain = calLayoutContainer.querySelector('#main-content');
    expect(calMain?.className).toContain('lg:overflow-hidden');
    expect(calMain?.className).toContain('overflow-x-hidden');
    unmountCalLayout();

    const { container: analysisLayoutContainer, unmount: unmountAnalysisLayout } = render(
      <MemoryRouter initialEntries={['/analysis']}>
        <Layout />
      </MemoryRouter>
    );
    const analysisMain = analysisLayoutContainer.querySelector('#main-content');
    expect(analysisMain?.className).toContain('lg:overflow-hidden');
    expect(analysisMain?.className).toContain('overflow-x-hidden');
    unmountAnalysisLayout();

    const { container: settingsLayoutContainer, unmount: unmountSettingsLayout } = render(
      <MemoryRouter initialEntries={['/settings']}>
        <Layout />
      </MemoryRouter>
    );
    const settingsMain = settingsLayoutContainer.querySelector('#main-content');
    expect(settingsMain?.className).toContain('lg:overflow-hidden');
    expect(settingsMain?.className).toContain('overflow-x-hidden');
    unmountSettingsLayout();

    const { container: wfSettingsLayoutContainer, unmount: unmountWfSettingsLayout } = render(
      <MemoryRouter initialEntries={['/workflow-settings']}>
        <Layout />
      </MemoryRouter>
    );
    const wfSettingsMain = wfSettingsLayoutContainer.querySelector('#main-content');
    expect(wfSettingsMain?.className).toContain('lg:overflow-hidden');
    expect(wfSettingsMain?.className).toContain('overflow-x-hidden');
    unmountWfSettingsLayout();

    const { container: profileLayoutContainer, unmount: unmountProfileLayout } = render(
      <MemoryRouter initialEntries={['/profile']}>
        <Layout />
      </MemoryRouter>
    );
    const profileMain = profileLayoutContainer.querySelector('#main-content');
    expect(profileMain?.className).not.toContain('lg:overflow-hidden');
    unmountProfileLayout();

    // 8. Fluid shimmer skeleton renders cleanly when initial store fetch is in flight
    useStore.setState({ objectives: [], isInitialDataLoading: true });
    const { getByLabelText: getSkelLabel, unmount: unmountSkel } = render(
      <MemoryRouter initialEntries={['/']}>
        <Dashboard />
      </MemoryRouter>
    );
    expect(getSkelLabel(/Chargement du cockpit Tableau de bord/i)).toBeInTheDocument();
    useStore.setState({ isInitialDataLoading: false });
    unmountSkel();
  });

  it('delivers Module 2 Cockpit: 1-line command bar, 5-column dense table, XL Modal (z-[70] < Help z-[115]), mandatory third-party pause reason & strict forward-only locking', async () => {
    const now = Date.now();
    const opComexPaused: Objective = {
      ...MOCK_OBJECTIVES[0],
      id: 'obj-m2-comex',
      title: 'Importation échangeur thermique',
      internalReference: 'CMD-2026-884',
      supplierName: 'Alfa Laval Europe',
      department: 'COMEX',
      type: 'Achat Stratégique',
      workflowTemplateId: 'wt_cmx_imp_07',
      status: 'En cours',
      priority: 'Haute',
      totalSlaHours: 120,
      dueDate: new Date(now + 96 * 3_600_000).toISOString(),
      blocks: [
        {
          id: 'blk-1',
          title: 'DOUANE & LOGISTIQUE',
          type: 'Logistique',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 'st-done',
              title: 'Domiciliation bancaire',
              category: 'Finance',
              type: 'Administratif',
              status: 'Validé',
              isValidationRequired: true,
              slaHours: 24,
              order: 0,
              microSteps: [
                { id: 'ms-locked-1', title: 'Déposer facture proforma', isCompleted: true },
                { id: 'ms-locked-2', title: 'Obtenir visa banque', isCompleted: true }
              ]
            },
            {
              id: 'st-active',
              title: 'Dédouanement port Oran',
              category: 'Logistique',
              type: 'Logistique',
              status: 'En attente tiers',
              waitingThirdParty: 'Douane',
              slaPausedAt: new Date(now - 3 * 3_600_000).toISOString(),
              blockingComment: 'Attente inspection phytosanitaire',
              isValidationRequired: false,
              slaHours: 48,
              order: 1,
              microSteps: [
                { id: 'ms-act-1', title: 'Déposer déclaration D10', isCompleted: true },
                { id: 'ms-act-2', title: 'Obtenir bon à enlever', isCompleted: false }
              ]
            }
          ]
        }
      ],
      workflow: [],
      auditLog: [
        {
          id: 'log-m2-1',
          timestamp: new Date(now - 600_000).toISOString(),
          userId: 'u-admin',
          userName: 'Administrateur PUMA',
          action: 'SLA_PAUSE_TIERS',
          details: 'Pause Douane active'
        }
      ]
    };

    const opLocalActive: Objective = {
      ...MOCK_OBJECTIVES[0],
      id: 'obj-m2-local',
      title: 'Achat filtres hydrauliques',
      internalReference: 'DA-2026-102',
      supplierName: 'HydraTech DZ',
      department: 'Achats Locaux',
      type: 'Achat Standard',
      workflowTemplateId: 'wt_loc_std_01',
      status: 'En cours',
      priority: 'Normale',
      totalSlaHours: 72,
      dueDate: new Date(now + 20 * 3_600_000).toISOString(),
      blocks: [
        {
          id: 'blk-loc-1',
          title: 'SOURCING LOCAL',
          type: 'Consultation',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 'st-loc-1',
              title: 'Collecte 3 devis',
              category: 'Sourcing',
              type: 'Consultation',
              status: 'En traitement',
              isValidationRequired: false,
              slaHours: 24,
              dueDate: new Date(now + 20 * 3_600_000).toISOString(),
              order: 0,
              microSteps: [
                { id: 'ms-loc-1', title: 'Contacter 3 fournisseurs', isCompleted: false },
                { id: 'ms-loc-2', title: 'Vérifier conformité technique', isCompleted: false }
              ]
            },
            {
              id: 'st-loc-2',
              title: 'Émission bon de commande',
              category: 'Contractualisation',
              type: 'Administratif',
              status: 'Non démarré',
              isValidationRequired: false,
              slaHours: 12,
              dueDate: new Date(now + 32 * 3_600_000).toISOString(),
              order: 1,
              microSteps: [{ id: 'ms-loc-3', title: 'Transmettre BC signé', isCompleted: false }]
            }
          ]
        }
      ],
      workflow: []
    };

    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: [opComexPaused, opLocalActive],
      tasksFilters: {
        statusFilter: 'all',
        siteFilter: 'all',
        priorityFilter: 'all',
        scopeFilter: 'all',
        assigneeFilter: 'all',
        slaFilter: 'all'
      },
      searchQuery: '',
      toast: null
    });

    const {
      getByLabelText,
      getByRole,
      getByText,
      getAllByRole,
      queryByLabelText,
      queryByRole,
      getByTestId,
      queryByTestId,
      unmount
    } = render(
      <MemoryRouter initialEntries={['/tasks']}>
        <Header />
        <Tasks />
      </MemoryRouter>
    );

    // 1. Zero duplicate search bar in Header on /tasks; single instant search in Zone A
    expect(queryByLabelText(/Rechercher dans la vue/i)).toBeNull();
    const searchInput = getByLabelText(/Rechercher une opération par titre, référence, fournisseur/i);
    expect(searchInput).toBeInTheDocument();

    // Strictly ONE "+ Nouvelle opération" primary CTA
    expect(getAllByRole('button', { name: /Nouvelle opération/i })).toHaveLength(1);

    // 2. Zone B: strictly 5 essential columns + third-party pause indicator + micro-step counter (3/4 on opComexPaused)
    const tableSection = getByRole('region', { name: /Liste des opérations/i });
    const tableScope = within(tableSection);
    expect(tableScope.getAllByRole('columnheader')).toHaveLength(5);
    expect(tableScope.getByText('Importation échangeur thermique')).toBeInTheDocument();
    expect(tableScope.getByText('En attente Douane')).toBeInTheDocument();
    expect(tableScope.getByText('En pause · attente externe')).toBeInTheDocument();
    expect(tableScope.getByText('3/4')).toBeInTheDocument();

    // 3. Inline filter pills + guided empty state + Reset Undo Toast
    fireEvent.click(getByRole('button', { name: 'Urgent' }));
    expect(tableScope.getByText(/Aucune opération trouvée/i)).toBeInTheDocument();
    fireEvent.click(tableScope.getByRole('button', { name: /Réinitialiser les filtres/i }));
    expect(tableScope.getByText('Importation échangeur thermique')).toBeInTheDocument();
    expect(useStore.getState().toast?.onUndo).toBeTypeOf('function');

    // Search by supplier name filters accurately
    fireEvent.change(searchInput, { target: { value: 'HydraTech' } });
    expect(tableScope.getByText('Achat filtres hydrauliques')).toBeInTheDocument();
    expect(tableScope.queryByText('Importation échangeur thermique')).toBeNull();
    fireEvent.change(searchInput, { target: { value: '' } });

    // 4. Floating contextual Bulk Action Bar with forward-only actions only
    fireEvent.click(tableScope.getByLabelText(/Sélectionner Achat filtres hydrauliques/i));
    expect(getByText(/1 sélectionnée/i)).toBeInTheDocument();
    expect(queryByRole('button', { name: /Retour|Nouveau/i })).toBeNull();
    fireEvent.click(getByLabelText(/Annuler la sélection/i));

    // 5. Clicking a row opens Zone C XL Modal (z-[70] strictly below Help z-[115])
    fireEvent.click(tableScope.getByText('Achat filtres hydrauliques'));
    const backdrop = getByTestId('operation-xl-modal-backdrop');
    expect(backdrop.className).toContain('liquid-scrim');
    expect(backdrop.className).toContain('backdrop-blur-md');
    expect(backdrop.className).toContain('z-[70]');

    const helpBtn = getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');

    const modalScope = within(backdrop);

    // Active step focus card is prominently displayed with inline pause action
    expect(modalScope.getByTestId('active-step-focus-card')).toBeInTheDocument();

    // Mandatory reason required for Third-Party SLA pause
    fireEvent.click(modalScope.getByRole('button', { name: /Mettre en pause/i }));
    const confirmPauseBtn = modalScope.getByRole('button', { name: /Confirmer la pause/i });
    expect(confirmPauseBtn).toBeDisabled();
    fireEvent.change(modalScope.getByLabelText(/Motif de la pause/i), {
      target: { value: 'En attente proforma mise à jour' }
    });
    expect(confirmPauseBtn).not.toBeDisabled();
    fireEvent.click(confirmPauseBtn);
    await vi.waitFor(() => {
      // Appears in the active third-party pause banner (left col) while right info pane remains collapsed by default
      expect(modalScope.getAllByText(/En attente proforma mise à jour/i).length).toBeGreaterThanOrEqual(1);
    });

    // Right Informations pane starts collapsed by default; opening it reveals the 4 SmartDrawers
    const infoPane = modalScope.getByTestId('operation-info-pane-panel');
    expect(infoPane).toHaveAttribute('data-pane-open', 'false');
    fireEvent.click(modalScope.getByTestId('operation-info-pane-open-btn'));
    expect(infoPane).toHaveAttribute('data-pane-open', 'true');
    expect(modalScope.getAllByText(/En attente proforma mise à jour/i).length).toBeGreaterThanOrEqual(2);

    // Journal SmartDrawer starts collapsed (latest valid info only); clicking unfolds composer + history and marks seen
    const journalDrawer = modalScope.getByTestId('operation-journal-smart-drawer');
    expect(journalDrawer.getAttribute('data-smart-drawer-state')).toBe('active');
    fireEvent.click(within(journalDrawer).getByRole('button', { name: /Commentaires & Historique/i }));

    // Adding a note triggers Undo Toast
    fireEvent.change(modalScope.getByLabelText(/Ajouter une note au journal/i), {
      target: { value: 'Relance téléphonique effectuée' }
    });
    fireEvent.click(modalScope.getByLabelText(/Publier la note/i));
    await vi.waitFor(() => {
      expect(modalScope.getAllByText(/Relance téléphonique effectuée/i).length).toBeGreaterThanOrEqual(1);
      expect(useStore.getState().toast?.onUndo).toBeTypeOf('function');
    });

    // Collapse the right info pane back to its rail
    fireEvent.click(modalScope.getByTestId('operation-info-pane-close-btn'));
    expect(infoPane).toHaveAttribute('data-pane-open', 'false');

    // Sticky Footer advances step strictly forward (zero "Retour" button)
    expect(modalScope.queryByText(/^Retour$/i)).toBeNull();
    fireEvent.click(modalScope.getByRole('button', { name: /Terminer cette étape/i }));
    await vi.waitFor(() => {
      const updated = useStore.getState().objectives.find((o) => o.id === 'obj-m2-local');
      expect(updated?.blocks[0].tasks[0].status).toBe('Validé');
    });

    // Validated step moves into compact "Autres étapes" SmartDrawer; expanding it confirms micro-steps are permanently disabled (forward-only lock)
    fireEvent.click(modalScope.getByRole('button', { name: /1\. Collecte 3 devis/i }));
    const lockedMicroStepBtn = modalScope.getByRole('button', { name: /Contacter 3 fournisseurs/i });
    expect(lockedMicroStepBtn).toBeDisabled();

    // Closing via Escape closes XL Modal cleanly without losing list state
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByTestId('operation-xl-modal-backdrop')).toBeNull();
    expect(tableScope.getByText('Achat filtres hydrauliques')).toBeInTheDocument();

    unmount();
  });

  it('enforces State-Driven SmartDrawer Law: dormant/active/critical states, lazy render, single heavy drawer, toolbar & seen persistence', () => {
    useStore.setState({ seenDrawerVersions: {} });

    const renderGroup = () =>
      render(
        <SmartDrawerGroup>
          <SmartDrawerToolbar />
          <SmartDrawer
            id="d-dormant"
            title="Section Dormante"
            hasChange={false}
            lastStep="Aucun événement"
            testId="sd-dormant"
          >
            <div>Contenu dormant masqué</div>
          </SmartDrawer>
          <SmartDrawer
            id="d-active-heavy-1"
            title="Analytique Lourde 1"
            hasChange
            heavy
            lastStep="Dernière mesure valide"
            updatedAt="Il y a 5 min"
            totalItems={4}
            seenKey="test:heavy1"
            changeFingerprint="v1"
            testId="sd-active-1"
          >
            <div>Graphique lourd #1</div>
          </SmartDrawer>
          <SmartDrawer
            id="d-active-heavy-2"
            title="Analytique Lourde 2"
            hasChange
            heavy
            lastStep="Matrice secondaire"
            totalItems={2}
            testId="sd-active-2"
          >
            <div>Graphique lourd #2</div>
          </SmartDrawer>
          <SmartDrawer
            id="d-critical"
            title="Alerte SLA Critique"
            hasAlert
            alertLabel="SLA dépassé"
            lastStep="Retard 6h sur douane"
            testId="sd-critical"
          >
            <div>Action critique immédiate</div>
          </SmartDrawer>
        </SmartDrawerGroup>
      );

    const first = renderGroup();

    // 1. State classification & initial expansion rules
    expect(first.getByTestId('sd-dormant').getAttribute('data-smart-drawer-state')).toBe('dormant');
    expect(first.getByTestId('sd-active-1').getAttribute('data-smart-drawer-state')).toBe('active');
    expect(first.getByTestId('sd-critical').getAttribute('data-smart-drawer-state')).toBe('critical');

    // Dormant & Active start collapsed (lazy children NOT mounted); Critical auto-opens
    expect(first.queryByText('Contenu dormant masqué')).toBeNull();
    expect(first.queryByText('Graphique lourd #1')).toBeNull();
    expect(first.getByText('Action critique immédiate')).toBeInTheDocument();

    // Discreet Active badges present
    expect(first.getByText('Voir tout (4)')).toBeInTheDocument();

    // 2. Single heavy drawer open at a time + seen marking on click
    fireEvent.click(first.getByRole('button', { name: /Analytique Lourde 1/i }));
    expect(first.getByText('Graphique lourd #1')).toBeInTheDocument();
    expect(useStore.getState().seenDrawerVersions['test:heavy1']).toBe('v1');

    fireEvent.click(first.getByRole('button', { name: /Analytique Lourde 2/i }));
    expect(first.getByText('Graphique lourd #2')).toBeInTheDocument();
    expect(first.queryByText('Graphique lourd #1')).toBeNull();

    // 3. Global toolbar actions: Tout replier & Déplier actifs
    fireEvent.click(first.getByRole('button', { name: /Tout replier/i }));
    expect(first.queryByText('Graphique lourd #2')).toBeNull();
    expect(first.queryByText('Action critique immédiate')).toBeNull();

    fireEvent.click(first.getByRole('button', { name: /Déplier actifs/i }));
    expect(first.getByText('Action critique immédiate')).toBeInTheDocument();
    // Only 1 heavy drawer expanded even on "Déplier actifs"
    const heavy1Mounted = Boolean(first.queryByText('Graphique lourd #1'));
    const heavy2Mounted = Boolean(first.queryByText('Graphique lourd #2'));
    expect(Number(heavy1Mounted) + Number(heavy2Mounted)).toBe(1);

    first.unmount();

    // 4. Next visit: previously seen drawer ("test:heavy1" v1) automatically becomes Dormant & compact
    const second = renderGroup();
    expect(second.getByTestId('sd-active-1').getAttribute('data-smart-drawer-state')).toBe('dormant');
    expect(second.queryByText('Graphique lourd #1')).toBeNull();
    second.unmount();
  });

  it('delivers Module 3 Kanban Cockpit: 1-line Zone A, 5 independent-scroll columns, anti-backward DnD rules & XL Modal below Help', () => {
    const now = Date.now();
    const draftOp: Objective = {
      ...MOCK_OBJECTIVES[0],
      id: 'obj-k-draft',
      title: 'Demande pièces détachées ligne B',
      internalReference: 'DA-K-001',
      department: 'Achats Locaux',
      type: 'Achat Standard',
      workflowTemplateId: 'wt_loc_std_01',
      status: 'Nouveau',
      priority: 'Normale',
      dueDate: new Date(now + 96 * 3_600_000).toISOString(),
      blocks: []
    };

    const pausedComexOp: Objective = {
      ...MOCK_OBJECTIVES[0],
      id: 'obj-k-paused',
      title: 'Importation compresseur vis',
      internalReference: 'CMX-K-042',
      department: 'COMEX',
      type: 'Achat Stratégique',
      workflowTemplateId: 'wt_cmx_imp_07',
      status: 'En cours',
      priority: 'Haute',
      dueDate: new Date(now + 120 * 3_600_000).toISOString(),
      blocks: [
        {
          id: 'blk-k-1',
          title: 'DOUANE',
          type: 'Logistique',
          status: 'Active',
          order: 0,
          tasks: [
            {
              id: 'st-k-done',
              title: 'Domiciliation',
              type: 'Administratif',
              status: 'Validé',
              isValidationRequired: false,
              slaHours: 24,
              order: 0,
              microSteps: [
                { id: 'mk1', title: 'Facture proforma', isCompleted: true },
                { id: 'mk2', title: 'Visa banque', isCompleted: true }
              ]
            },
            {
              id: 'st-k-pause',
              title: 'Dédouanement D10',
              type: 'Logistique',
              status: 'En attente tiers',
              waitingThirdParty: 'Douane',
              slaPausedAt: new Date(now - 2 * 3_600_000).toISOString(),
              isValidationRequired: false,
              slaHours: 48,
              order: 1,
              microSteps: [
                { id: 'mk3', title: 'Dépôt D10', isCompleted: true },
                { id: 'mk4', title: 'Mainlevée', isCompleted: false }
              ]
            }
          ]
        }
      ],
      workflow: []
    };

    const overdueActiveOp: Objective = {
      ...MOCK_OBJECTIVES[1],
      id: 'obj-k-overdue',
      title: 'Intervention urgente pompe HP',
      internalReference: 'URG-K-009',
      department: 'Maintenance',
      type: 'Achat Urgent',
      workflowTemplateId: 'wt_loc_urg_03',
      status: 'En retard',
      priority: 'Urgent',
      dueDate: new Date(now - 12 * 3_600_000).toISOString()
    };

    // 1. Pure Kanban state-machine & column mapping guarantees
    expect(resolveKanbanColumnId(draftOp, now)).toBe('Nouveau');
    expect(resolveKanbanColumnId(pausedComexOp, now)).toBe('Bloqué');
    expect(resolveKanbanColumnId(overdueActiveOp, now)).toBe('En cours');

    expect(canDropInKanbanColumn('En cours', 'Nouveau').allowed).toBe(false);
    expect(canDropInKanbanColumn('Bloqué', 'Nouveau').allowed).toBe(false);
    expect(canDropInKanbanColumn('En validation', 'En cours').allowed).toBe(false);
    expect(canDropInKanbanColumn('En validation', 'Bloqué').allowed).toBe(false);
    expect(canDropInKanbanColumn('Terminé', 'En validation').allowed).toBe(false);

    expect(canDropInKanbanColumn('Nouveau', 'En cours').allowed).toBe(true);
    expect(canDropInKanbanColumn('En cours', 'Bloqué').allowed).toBe(true);
    expect(canDropInKanbanColumn('Bloqué', 'En cours').allowed).toBe(true);
    expect(canDropInKanbanColumn('En validation', 'Terminé').allowed).toBe(true);

    // Undo is allowed ONLY on lateral rank-1 transitions (never on irreversible forward locks)
    expect(isKanbanTransitionReversible('En cours', 'Bloqué')).toBe(true);
    expect(isKanbanTransitionReversible('Bloqué', 'En cours')).toBe(true);
    expect(isKanbanTransitionReversible('Nouveau', 'En cours')).toBe(false);
    expect(isKanbanTransitionReversible('En cours', 'En validation')).toBe(false);
    expect(isKanbanTransitionReversible('En validation', 'Terminé')).toBe(false);

    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: [draftOp, pausedComexOp, overdueActiveOp],
      kanbanFilters: {
        siteFilter: 'all',
        assigneeFilter: 'all',
        priorityFilter: 'all',
        tagFilter: 'all',
        scopeFilter: 'all',
        slaFilter: 'all',
        hideEmptyColumns: false
      },
      searchQuery: '',
      toast: null
    });

    const {
      getByLabelText,
      getByRole,
      getAllByRole,
      queryByLabelText,
      getByTestId,
      queryByTestId,
      unmount
    } = render(
      <MemoryRouter initialEntries={['/kanban']}>
        <Header />
        <Kanban />
      </MemoryRouter>
    );

    // 2. Zero duplicate header search on /kanban; single Zone A search + inline pills + 1 "+ Nouvelle opération" CTA
    expect(queryByLabelText(/Rechercher dans la vue/i)).toBeNull();
    const searchInput = getByLabelText(/Rechercher une opération par titre, référence ou responsable/i);
    expect(searchInput).toBeInTheDocument();
    expect(getAllByRole('button', { name: /Nouvelle opération/i })).toHaveLength(1);

    // 3. All 5 balanced columns rendered with sticky headers, independent scroll & proper card routing
    const draftCol = getByTestId('kanban-column-Nouveau');
    const activeCol = getByTestId('kanban-column-En cours');
    const blockedCol = getByTestId('kanban-column-Bloqué');
    const validationCol = getByTestId('kanban-column-En validation');
    const closedCol = getByTestId('kanban-column-Terminé');

    expect(within(draftCol).getByText('Demande pièces détachées ligne B')).toBeInTheDocument();
    expect(within(activeCol).getByText('Intervention urgente pompe HP')).toBeInTheDocument();
    expect(within(blockedCol).getByText('Importation compresseur vis')).toBeInTheDocument();
    expect(within(blockedCol).getByText('3/4')).toBeInTheDocument();
    expect(within(blockedCol).getByText('Douane')).toBeInTheDocument();
    expect(within(blockedCol).getByText('Import')).toBeInTheDocument();
    expect(within(validationCol).getByText('Aucune opération')).toBeInTheDocument();
    expect(within(closedCol).getByText('Aucune opération')).toBeInTheDocument();

    // 4. Inline urgency filter narrows cards cleanly without breaking column alignment
    fireEvent.click(getByRole('button', { name: 'En attente' }));
    expect(within(blockedCol).getByText('Importation compresseur vis')).toBeInTheDocument();
    expect(within(draftCol).queryByText('Demande pièces détachées ligne B')).toBeNull();
    expect(within(draftCol).getByText('Aucune opération')).toBeInTheDocument();

    // 5. Clicking a Kanban card opens Zone C XL Modal (z-[70] < Help z-[115], zero slide-over drawer)
    fireEvent.click(within(blockedCol).getByText('Importation compresseur vis'));
    const backdrop = getByTestId('operation-xl-modal-backdrop');
    expect(backdrop.className).toContain('liquid-scrim');
    expect(backdrop.className).toContain('backdrop-blur-md');
    expect(backdrop.className).toContain('pt-14');
    expect(backdrop.className).toContain('z-[70]');
    expect(backdrop.innerHTML).not.toContain('slide-in-from-right');

    const helpBtn = getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');

    // Closing XL Modal via Escape preserves active Kanban filter ("Bloqué (tiers)")
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByTestId('operation-xl-modal-backdrop')).toBeNull();
    expect(within(blockedCol).getByText('Importation compresseur vis')).toBeInTheDocument();
    expect(within(draftCol).queryByText('Demande pièces détachées ligne B')).toBeNull();

    // Reset restores all cards with Undo Toast
    fireEvent.click(getByLabelText(/Réinitialiser les filtres Kanban/i));
    expect(within(draftCol).getByText('Demande pièces détachées ligne B')).toBeInTheDocument();
    expect(useStore.getState().toast?.onUndo).toBeTypeOf('function');

    unmount();
  });

  it('delivers Module 4 Calendar Cockpit: 1-line Zone A, full-height views, +N autres XL Modal below Help, T shortcut & SLA-coherent traced rescheduling', async () => {
    const now = new Date();
    const nowMs = now.getTime();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 16, 0, 0).toISOString();
    const yesterdayIso = new Date(nowMs - 36 * 3_600_000).toISOString();
    const startThreeDaysAgoIso = new Date(nowMs - 72 * 3_600_000).toISOString();
    const futureDueIso = new Date(nowMs + 72 * 3_600_000).toISOString();

    const makeTodayOp = (id: string, overrides: Partial<Objective>): Objective => ({
      ...MOCK_OBJECTIVES[0],
      id,
      startDate: startThreeDaysAgoIso,
      dueDate: todayIso,
      createdAt: startThreeDaysAgoIso,
      blocks: [],
      workflow: [],
      auditLog: [],
      ...overrides
    });

    const calOps: Objective[] = [
      makeTodayOp('cal-1', {
        title: 'Dédouanement port Oran COMEX',
        department: 'COMEX',
        type: 'Achat Stratégique',
        workflowTemplateId: 'wt_cmx_imp_07',
        status: 'En cours',
        blocks: [
          {
            id: 'cb1',
            title: 'DOUANE',
            type: 'Logistique',
            status: 'Active',
            order: 0,
            tasks: [
              {
                id: 'cs1',
                title: 'Mainlevée D10',
                type: 'Logistique',
                status: 'En attente tiers',
                waitingThirdParty: 'Douane',
                slaPausedAt: new Date(nowMs - 3_600_000).toISOString(),
                dueDate: todayIso,
                slaHours: 48,
                isValidationRequired: false,
                microSteps: [],
                order: 0
              }
            ]
          }
        ]
      }),
      makeTodayOp('cal-2', {
        title: 'Achat vannes critique 48h',
        department: 'Achats Locaux',
        type: 'Achat Standard',
        workflowTemplateId: 'wt_loc_std_01',
        status: 'En cours',
        priority: 'Haute',
        dueDate: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 30, 0).toISOString()
      }),
      makeTodayOp('cal-3', {
        title: 'Maintenance urgente pompe',
        department: 'Maintenance',
        type: 'Achat Urgent',
        workflowTemplateId: 'wt_loc_urg_03',
        status: 'En retard',
        priority: 'Urgent',
        healthStatus: 'Critique'
      }),
      makeTodayOp('cal-4', {
        title: 'Prestation calibration capteurs',
        department: 'Maintenance',
        type: 'Achat Maintenance',
        workflowTemplateId: 'wt_loc_srv_02',
        status: 'Nouveau',
        priority: 'Normale'
      }),
      makeTodayOp('cal-5', {
        title: 'Audit sécurité clôturé',
        department: 'HSE',
        type: 'Audit Sécurité',
        status: 'Terminé',
        priority: 'Faible'
      })
    ];

    // 1. SLA coherence & anti-backward rescheduling unit guarantees
    const lockedCheck = validateCalendarReschedule(calOps[4], new Date(nowMs + 86_400_000 * 5), nowMs);
    expect(lockedCheck.allowed).toBe(false);

    const beforeStartCheck = validateCalendarReschedule(calOps[1], new Date(nowMs - 86_400_000 * 10), nowMs);
    expect(beforeStartCheck.allowed).toBe(false);

    const launchedPastCheck = validateCalendarReschedule(
      { ...calOps[1], dueDate: futureDueIso },
      new Date(yesterdayIso),
      nowMs
    );
    expect(launchedPastCheck.allowed).toBe(false);

    const validForwardCheck = validateCalendarReschedule(calOps[1], new Date(nowMs + 86_400_000 * 4), nowMs);
    expect(validForwardCheck.allowed).toBe(true);
    expect(validForwardCheck.normalizedIso).toBeTruthy();

    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: calOps,
      searchQuery: '',
      toast: null,
      helpModalOpen: false,
      activeTourPage: null
    });

    const {
      getByLabelText,
      getByRole,
      getAllByRole,
      getByTestId,
      queryByTestId,
      getByText,
      unmount
    } = render(
      <MemoryRouter initialEntries={['/calendar']}>
        <Header />
        <CalendarView />
      </MemoryRouter>
    );

    // 2. Zone A: strictly ONE "+ Nouvelle opération" CTA + Mois/Semaine/Agenda + inline Type & SLA filters
    expect(getAllByRole('button', { name: /Nouvelle opération/i })).toHaveLength(1);
    expect(getByRole('button', { name: 'Mois' })).toHaveAttribute('aria-pressed', 'true');
    expect(getByRole('button', { name: 'Semaine' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Agenda' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Import' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Bientôt (< 48h)' })).toBeInTheDocument();

    // 3. Today's cell caps visible pills (2-3) and renders interactive "+N autres" opening CalendarDayModal (XL Modal below Help)
    const todayCell = getByTestId(`calendar-day-${todayKey}`);
    const overflowBtn = within(todayCell).getByRole('button', { name: /\+\d+ autre/i });
    expect(overflowBtn).toBeInTheDocument();

    fireEvent.click(overflowBtn);
    const dayModal = getByTestId('calendar-day-xl-modal');
    expect(dayModal.className).toContain('liquid-scrim');
    expect(dayModal.className).toContain('backdrop-blur-md');
    expect(dayModal.className).toContain('pt-14');
    expect(dayModal.className).toContain('z-[70]');
    expect(dayModal.innerHTML).not.toContain('slide-in-from-right');

    const helpBtn = getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');

    // All 5 operations appear inside Day XL Modal; quick filter narrows cleanly
    const dayModalScope = within(dayModal);
    expect(dayModalScope.getByText('Dédouanement port Oran COMEX')).toBeInTheDocument();
    expect(dayModalScope.getByText('Prestation calibration capteurs')).toBeInTheDocument();
    fireEvent.click(dayModalScope.getByRole('button', { name: 'Import' }));
    expect(dayModalScope.getAllByText('Dédouanement port Oran COMEX').length).toBeGreaterThanOrEqual(1);
    expect(dayModalScope.queryByText('Prestation calibration capteurs')).toBeNull();

    // Close Day XL Modal via Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByTestId('calendar-day-xl-modal')).toBeNull();

    // 4. Filter by Import -> click event directly -> opens OperationDetailsModal XL Modal & preserves filter on Escape
    fireEvent.click(getByRole('button', { name: 'Import' }));
    fireEvent.click(within(todayCell).getByText('Dédouanement port Oran COMEX'));

    const opBackdrop = getByTestId('operation-xl-modal-backdrop');
    expect(opBackdrop.className).toContain('liquid-scrim');
    expect(opBackdrop.className).toContain('z-[70]');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByTestId('operation-xl-modal-backdrop')).toBeNull();
    // Filter context preserved
    expect(getByRole('button', { name: 'Import' })).toHaveAttribute('aria-pressed', 'true');

    // 5. Traced rescheduling logs REPLANIFICATION without regressing launched status
    const ok = await useStore.getState().updateObjective({
      ...calOps[1],
      dueDate: validForwardCheck.normalizedIso!
    });
    expect(ok).toBe(true);
    const updatedOp = useStore.getState().objectives.find((o) => o.id === 'cal-2');
    expect(updatedOp?.status).toBe('En cours');
    expect(updatedOp?.auditLog.some((l) => l.action === 'REPLANIFICATION')).toBe(true);

    // 6. Smooth view transitions: Semaine & Agenda
    fireEvent.click(getByRole('button', { name: 'Semaine' }));
    expect(getByTestId(`calendar-week-col-${todayKey}`)).toBeInTheDocument();

    fireEvent.click(getByRole('button', { name: 'Agenda' }));
    expect(getByText('Échéances sous surveillance')).toBeInTheDocument();

    // 7. Keyboard shortcut 'T' returns to Today from a navigated month
    fireEvent.click(getByRole('button', { name: 'Mois' }));
    const initialHeading = getByRole('heading', { level: 1 }).textContent;
    fireEvent.click(getByLabelText(/Période suivante/i));
    expect(getByRole('heading', { level: 1 }).textContent).not.toBe(initialHeading);

    // 'T' ignored when focus is inside an input
    const headerSearch = getByLabelText(/Rechercher dans la vue/i);
    fireEvent.keyDown(headerSearch, { key: 't' });
    expect(getByRole('heading', { level: 1 }).textContent).not.toBe(initialHeading);

    // 'T' outside inputs jumps immediately back to Today
    fireEvent.keyDown(window, { key: 't' });
    expect(getByRole('heading', { level: 1 }).textContent).toBe(initialHeading);

    unmount();
  });

  it('guards XL Modal height, SmartDrawer expandActive seen marking, popover overflow, PerformanceAnalyticsModal, TemplateLibraryModal, Analysis SmartDrawers, stacked Escape & Login Help', () => {
    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: MOCK_OBJECTIVES,
      seenDrawerVersions: {},
      helpModalOpen: false
    });

    // 1. SmartDrawer: "Déplier actifs" marks unseen active drawers as seen & removes overflow-hidden when open
    const seenTest = render(
      <SmartDrawerGroup>
        <SmartDrawerToolbar />
        <SmartDrawer
          id="seen-via-toolbar"
          title="Section Active Toolbar"
          hasChange
          lastStep="Dernier relevé"
          seenKey="test:toolbar-seen"
          changeFingerprint="fp-42"
          testId="sd-toolbar-seen"
        >
          <div>Contenu déplié via toolbar</div>
        </SmartDrawer>
      </SmartDrawerGroup>
    );
    const drawerNode = seenTest.getByTestId('sd-toolbar-seen');
    expect(drawerNode.className).toContain('overflow-hidden');
    fireEvent.click(seenTest.getByRole('button', { name: /Déplier actifs/i }));
    expect(seenTest.getByText('Contenu déplié via toolbar')).toBeInTheDocument();
    expect(drawerNode.className).not.toContain('overflow-hidden');
    expect(useStore.getState().seenDrawerVersions['test:toolbar-seen']).toBe('fp-42');
    seenTest.unmount();

    // 2. PerformanceAnalyticsModal: heavy analytics drawers start collapsed (not hardcoded open) & enforce single heavy open
    const perfModal = render(
      <MemoryRouter>
        <PerformanceAnalyticsModal
          isOpen
          onClose={vi.fn()}
          isManager
          privacyMode={false}
          procurementSnapshot={{
            pausedCount: 1,
            totalPausedMs: 7_200_000,
            partyBreakdown: { Banque: 1, Douane: 0, Fournisseur: 0 },
            currencies: [{ currency: 'DZD', amount: 250_000 }],
            pricedCount: 1,
            localCount: 2,
            comexCount: 1
          }}
          onExportComexPdf={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(perfModal.getByText(/Banque : 1/i)).toBeInTheDocument();
    expect(perfModal.queryByText(/Classement rentabilité \(IRI\)/i)).toBeNull();
    expect(perfModal.queryByText(/Lead Time par site/i)).toBeNull();

    fireEvent.click(perfModal.getByRole('button', { name: /Analytique Performance & Cycles SLA/i }));
    expect(perfModal.getByText(/Classement rentabilité \(IRI\)/i)).toBeInTheDocument();
    expect(useStore.getState().seenDrawerVersions['perf:sla-charts']).toBe('2:1:1');

    fireEvent.click(perfModal.getByRole('button', { name: /Benchmarking Inter-Sites & Insights/i }));
    expect(perfModal.getByText(/Lead Time par site/i)).toBeInTheDocument();
    expect(perfModal.queryByText(/Classement rentabilité \(IRI\)/i)).toBeNull();
    perfModal.unmount();

    // 3. HelpCenterModal uses definite h-[88vh] on xl modal panel so SmartDrawerGroup flex layout never collapses
    useStore.setState({ helpModalOpen: true });
    const helpOverlay = render(
      <MemoryRouter initialEntries={['/kanban']}>
        <GlobalSearch />
        <HelpCenterModal />
      </MemoryRouter>
    );
    const helpDialog = helpOverlay.getByTestId('help-center-modal');
    expect(helpDialog.innerHTML).toContain('h-[88vh]');

    // 4. Stacked Escape: GlobalSearch (z-[90]) + HelpCenterModal (z-[125]) closes only topmost layer first
    act(() => {
      useStore.setState({ helpModalOpen: false });
    });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(helpOverlay.getByLabelText(/Palette de commandes et recherche PUMA/i)).toBeInTheDocument();
    act(() => {
      useStore.setState({ helpModalOpen: true });
    });
    expect(helpOverlay.getByTestId('help-center-modal')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(useStore.getState().helpModalOpen).toBe(false);
    expect(helpOverlay.getByLabelText(/Palette de commandes et recherche PUMA/i)).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(helpOverlay.queryByLabelText(/Palette de commandes et recherche PUMA/i)).toBeNull();
    helpOverlay.unmount();

    // 5. TemplateLibraryModal lazily hides unit micro-steps inside SmartDrawers until unfolded
    const tplTemplates = useStore.getState().workflowTemplates;
    const firstWithMicro = tplTemplates.find((t) => t.steps.some((s) => (s.microSteps?.length || 0) > 0));
    if (firstWithMicro) {
      const targetStep = firstWithMicro.steps.find((s) => (s.microSteps?.length || 0) > 0)!;
      const firstMicro = targetStep.microSteps![0];
      const tplView = render(
        <TemplateLibraryModal
          isOpen
          onClose={vi.fn()}
          templates={tplTemplates}
          selectedTemplateId={firstWithMicro.id}
          onSelectTemplate={vi.fn()}
        />
      );
      expect(tplView.queryByText(firstMicro)).toBeNull();
      fireEvent.click(tplView.getByRole('button', { name: new RegExp(targetStep.title.slice(0, 18), 'i') }));
      expect(tplView.getByText(firstMicro)).toBeInTheDocument();
      tplView.unmount();
    }

    // 6. Module 5 Analysis Cockpit opens Drill-Down XL Modal with SmartDrawerGroup on dossier detail view
    const analysisView = render(
      <MemoryRouter initialEntries={['/analysis']}>
        <Analysis />
      </MemoryRouter>
    );
    expect(analysisView.getAllByRole('button', { name: /Exporter/i })).toHaveLength(1);
    fireEvent.click(analysisView.getByRole('button', { name: /Dossiers traités \/ clôturés/i }));
    const drillModal = analysisView.getByTestId('analysis-drilldown-xl-modal');
    expect(drillModal.className).toContain('liquid-scrim');
    expect(drillModal.className).toContain('backdrop-blur-md');
    expect(drillModal.className).toContain('z-[70]');
    expect(drillModal.className).toContain('pt-14');
    fireEvent.click(within(drillModal).getByText('Contrôle qualité ligne #1'));
    expect(within(drillModal).getByRole('button', { name: /Retour à la liste d’analyse/i })).toBeInTheDocument();
    expect(within(drillModal).getByRole('button', { name: /Déplier actifs/i })).toBeInTheDocument();
    expect(within(drillModal).getByRole('button', { name: /Tout replier/i })).toBeInTheDocument();
    analysisView.unmount();

    // 7. Login page mounts HelpMenuButton directly at z-[115] with zero blocking z-[120] wrapper
    useStore.setState({ isAuthenticated: false, currentUser: null });
    const loginView = render(
      <MemoryRouter initialEntries={['/login']}>
        <Login />
      </MemoryRouter>
    );
    const loginHelpBtn = loginView.getByLabelText(/Aide et didacticiels interactifs/i);
    expect(loginHelpBtn.parentElement?.className).toContain('z-[115]');
    expect(loginView.container.innerHTML).not.toContain('z-[120]');
    loginView.unmount();
  });

  it('renders Module 5 Analyses as a 100vh cockpit with 5 KPIs, 4 interactive panels, XL Modal drill-down, internal navigation, empty state & Help above Modal', () => {
    const now = new Date();
    const nowMs = now.getTime();
    const twoDaysAgo = new Date(nowMs - 2 * 86_400_000).toISOString();
    const fourDaysAgo = new Date(nowMs - 4 * 86_400_000).toISOString();
    const yesterday = new Date(nowMs - 86_400_000).toISOString();
    const inThreeDays = new Date(nowMs + 3 * 86_400_000).toISOString();

    const analysisOps: Objective[] = [
      {
        ...MOCK_OBJECTIVES[0],
        id: 'ana-comex-1',
        internalReference: 'CMX-2026-041',
        title: 'Importation compresseur port Oran',
        department: 'COMEX',
        type: 'Achat Stratégique',
        workflowTemplateId: 'wt_cmx_mar_01',
        status: 'En retard',
        priority: 'Haute',
        healthStatus: 'Critique',
        totalSlaHours: 72,
        createdAt: fourDaysAgo,
        startDate: fourDaysAgo,
        dueDate: yesterday,
        blocks: [
          {
            id: 'blk-cmx-1',
            title: 'Dédouanement & Transit',
            type: 'Logistique',
            status: 'Active',
            order: 0,
            tasks: [
              {
                id: 'st-douane-1',
                title: 'Validation douane portuaire',
                category: 'Douane/Logistique',
                type: 'Logistique',
                status: 'En attente tiers',
                waitingThirdParty: 'Douane',
                slaPausedAt: twoDaysAgo,
                slaPausedTotalMs: 18 * 3_600_000,
                slaHours: 24,
                isValidationRequired: true,
                startDate: fourDaysAgo,
                dueDate: yesterday,
                microSteps: [
                  { id: 'ms-1', title: 'Dépôt déclaration D10', isCompleted: true },
                  { id: 'ms-2', title: 'Bon à enlever douane', isCompleted: false }
                ],
                order: 0
              }
            ]
          }
        ],
        workflow: []
      },
      {
        ...MOCK_OBJECTIVES[0],
        id: 'ana-local-2',
        internalReference: 'LOC-2026-088',
        title: 'Approvisionnement vannes inox',
        department: 'Achats Locaux',
        type: 'Achat Standard',
        workflowTemplateId: 'wt_loc_std_01',
        status: 'Terminé',
        priority: 'Normale',
        healthStatus: 'Stable',
        totalSlaHours: 48,
        totalTimeSpentMinutes: 1200,
        createdAt: twoDaysAgo,
        startDate: twoDaysAgo,
        dueDate: inThreeDays,
        completedAt: now.toISOString(),
        blocks: [
          {
            id: 'blk-loc-1',
            title: 'Sourcing & Commande',
            type: 'Consultation',
            status: 'Completed',
            order: 0,
            tasks: [
              {
                id: 'st-loc-1',
                title: 'Emission bon de commande',
                category: 'Sourcing',
                type: 'Consultation',
                status: 'Validé',
                slaHours: 16,
                timeSpentMinutes: 600,
                isValidationRequired: false,
                startDate: twoDaysAgo,
                dueDate: inThreeDays,
                completedAt: now.toISOString(),
                microSteps: [{ id: 'ms-l1', title: 'Signature BC', isCompleted: true }],
                order: 0
              }
            ]
          }
        ],
        workflow: []
      },
      {
        ...MOCK_OBJECTIVES[0],
        id: 'ana-fast-3',
        internalReference: 'URG-2026-019',
        title: 'Remplacement capteur pression critique',
        department: 'Maintenance',
        type: 'Achat Urgent',
        workflowTemplateId: 'wt_loc_urg_03',
        status: 'En validation',
        priority: 'Urgent',
        healthStatus: 'Attention',
        totalSlaHours: 24,
        createdAt: twoDaysAgo,
        startDate: twoDaysAgo,
        dueDate: inThreeDays,
        blocks: [
          {
            id: 'blk-urg-1',
            title: 'Validation Express',
            type: 'Validation',
            status: 'Active',
            order: 0,
            tasks: [
              {
                id: 'st-urg-1',
                title: 'Approbation directeur usine',
                category: 'Conformité',
                type: 'Validation',
                status: 'Fait',
                slaHours: 12,
                isValidationRequired: true,
                startDate: twoDaysAgo,
                dueDate: inThreeDays,
                microSteps: [{ id: 'ms-u1', title: 'Visa urgence', isCompleted: false }],
                order: 0
              }
            ]
          }
        ],
        workflow: []
      }
    ];

    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: analysisOps,
      searchQuery: '',
      toast: null,
      helpModalOpen: false,
      activeTourPage: null
    });

    const {
      getByRole,
      getAllByRole,
      getByLabelText,
      getByTestId,
      queryByTestId,
      getByText,
      container,
      unmount
    } = render(
      <MemoryRouter initialEntries={['/analysis']}>
        <Header />
        <Analysis />
      </MemoryRouter>
    );

    // 1. Zone A: Single consolidated Export button + compact period options + inline flow pills + domain selector
    expect(getAllByRole('button', { name: /Exporter/i })).toHaveLength(1);
    expect(getByRole('button', { name: '7j' })).toBeInTheDocument();
    expect(getByRole('button', { name: '30j' })).toHaveAttribute('aria-pressed', 'true');
    expect(getByRole('button', { name: 'Trim.' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Année' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Perso.' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Achat local' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Import' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Urgent' })).toBeInTheDocument();
    expect(getByLabelText(/Filtrer par catégorie ou domaine/i)).toBeInTheDocument();

    // Consolidated Export dropdown shows CSV / Excel / PDF without duplicating primary CTAs
    fireEvent.click(getByRole('button', { name: /Exporter/i }));
    expect(getByRole('menuitem', { name: /Exporter en CSV/i })).toBeInTheDocument();
    expect(getByRole('menuitem', { name: /Exporter en Excel/i })).toBeInTheDocument();
    expect(getByRole('menuitem', { name: /Rapport direction PDF/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });

    // 2. Zone B (5 KPI cards) & Zone C (4 panels visible immediately, zero slide-over drawers)
    expect(getByText('Dossiers traités / clôturés')).toBeInTheDocument();
    expect(getByText('Respect du SLA')).toBeInTheDocument();
    expect(getByText('Temps moyen de cycle')).toBeInTheDocument();
    expect(getByText('Attente tiers cumulée')).toBeInTheDocument();
    expect(getByText('Taux de retard / goulots')).toBeInTheDocument();

    expect(getByText('Respect SLA & Volume dans le temps')).toBeInTheDocument();
    expect(getByText('Répartition par type de flux & délai moyen')).toBeInTheDocument();
    expect(getByText('Blocages & attentes tiers')).toBeInTheDocument();
    expect(getByText('Points critiques & micro-étapes les plus lentes')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('slide-in-from-right');

    // 3. Zone D: Clicking a slow step row opens XL Modal drill-down (backdrop-blur, z-[70] < Help z-[115])
    fireEvent.click(getByText('Validation douane portuaire'));
    const drillModal = getByTestId('analysis-drilldown-xl-modal');
    expect(drillModal.className).toContain('liquid-scrim');
    expect(drillModal.className).toContain('backdrop-blur-md');
    expect(drillModal.className).toContain('z-[70]');
    expect(drillModal.className).toContain('pt-14');
    expect(drillModal.innerHTML).not.toContain('slide-in-from-right');

    const helpBtn = getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');

    const modalScope = within(drillModal);
    expect(modalScope.getByText('CMX-2026-041')).toBeInTheDocument();
    expect(modalScope.getByText('Importation compresseur port Oran')).toBeInTheDocument();
    expect(modalScope.getByRole('button', { name: /Exporter cette sélection/i })).toBeInTheDocument();
    expect(modalScope.getByRole('button', { name: /^Fermer$/i })).toBeInTheDocument();

    // 4. Internal navigation inside same XL Modal to dossier detail & micro-steps + Back button (zero duplicate)
    fireEvent.click(modalScope.getByText('Importation compresseur port Oran'));
    expect(modalScope.getAllByRole('button', { name: /Retour à la liste d’analyse/i })).toHaveLength(1);
    expect(modalScope.getByText('Flux sens unique verrouillé')).toBeInTheDocument();
    expect(modalScope.getByText('Bon à enlever douane')).toBeInTheDocument();

    // Return to analysis list inside same XL Modal
    fireEvent.click(modalScope.getByRole('button', { name: /Retour à la liste d’analyse/i }));
    expect(modalScope.getByText('CMX-2026-041')).toBeInTheDocument();

    // Close via Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(queryByTestId('analysis-drilldown-xl-modal')).toBeNull();

    // 5. Custom empty period displays clean empty states without breaking the grid
    fireEvent.click(getByRole('button', { name: 'Perso.' }));
    const dateInputs = container.querySelectorAll<HTMLInputElement>('input[type="date"]');
    expect(dateInputs.length).toBe(2);
    fireEvent.change(dateInputs[0], { target: { value: '2020-01-01' } });
    fireEvent.change(dateInputs[1], { target: { value: '2020-01-07' } });
    fireEvent.click(getByRole('button', { name: 'Appliquer' }));

    expect(getByText('Aucune donnée sur cette période')).toBeInTheDocument();
    expect(getByText('Aucun point critique détecté sur la période')).toBeInTheDocument();

    unmount();

    // 6. Fluid shimmer skeleton renders cleanly when initial store fetch is in flight
    useStore.setState({ objectives: [], isInitialDataLoading: true });
    const skelView = render(
      <MemoryRouter initialEntries={['/analysis']}>
        <Analysis />
      </MemoryRouter>
    );
    expect(skelView.getByLabelText(/Chargement du cockpit Analyses/i)).toBeInTheDocument();
    useStore.setState({ isInitialDataLoading: false });
    skelView.unmount();
  });

  it('splits Module 6 into Réglages de l’Application (8 sections) and Réglages des Fonctionnalités & Workflows (3 sections) with independent RBAC, 100vh cockpit, and XL Modals', () => {
    const respGlobal: User = {
      id: 'u-rg',
      name: 'Responsable Global Test',
      email: 'rg@grupopuma-dz.com',
      role: 'Responsable Global',
      siteId: 's-1',
      department: 'Achats',
      avatar: '',
      isActive: true
    };
    const respLocal: User = {
      id: 'u-rl',
      name: 'Responsable Local Test',
      email: 'rl@grupopuma-dz.com',
      role: 'Responsable Local',
      siteId: 's-1',
      department: 'Production',
      avatar: '',
      isActive: true
    };
    const collaborator: User = {
      id: 'u-collab',
      name: 'Collaborateur Test',
      email: 'collab@grupopuma-dz.com',
      role: 'Collaborateur',
      siteId: 's-1',
      department: 'Logistique',
      avatar: '',
      isActive: true
    };

    const inUseTemplateId = 'wt-split-in-use';
    const baseState = useStore.getState();

    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      effectivePermissions: null,
      users: [MOCK_ADMIN, respGlobal, respLocal, collaborator],
      sites: MOCK_SITES,
      objectives: [
        {
          ...MOCK_OBJECTIVES[0],
          id: 'obj-uses-tpl',
          workflowTemplateId: inUseTemplateId,
          status: 'En cours'
        }
      ],
      taskConfigurations: [
        {
          id: 'tc-split-1',
          title: 'Validation cahier des charges',
          category: 'Demande',
          type: 'Analyse',
          defaultSlaHours: 24,
          requireNote: true,
          requirePhoto: false,
          defaultMicroSteps: ['Vérifier specs techniques', 'Visa acheteur']
        }
      ],
      workflowTemplates: [
        {
          id: inUseTemplateId,
          code: 'LOC-SPLIT-01',
          name: 'Flux Achats Locaux Split',
          description: 'Procédure test utilisée par un dossier',
          type: 'Achat Standard',
          scope: 'ACHATS LOCAUX',
          version: 1,
          steps: [
            {
              id: 's1',
              title: 'Validation cahier des charges',
              category: 'Demande',
              type: 'Analyse',
              slaHours: 24,
              isValidationRequired: true,
              order: 0,
              microSteps: ['Vérifier specs techniques']
            }
          ]
        }
      ],
      analysisSettings: {
        defaultCriteria: [
          { id: 'c1', label: 'Prix Final', weight: 5, type: 'numeric', unit: 'DZD', betterDirection: 'lower' },
          { id: 'c2', label: 'Délai Livraison', weight: 4, type: 'numeric', unit: 'Jours', betterDirection: 'lower' }
        ],
        defaultCompareWindow: '30d',
        autoRecommendThreshold: 70
      },
      toast: null,
      helpModalOpen: false,
      activeTourPage: null
    });

    // 1. Admin Sidebar displays BOTH independent configuration modules
    const adminNav = render(
      <MemoryRouter initialEntries={['/settings?section=permissions']}>
        <Sidebar />
        <Header />
        <Settings />
      </MemoryRouter>
    );

    expect(adminNav.getByRole('link', { name: /Modèles & Règles/i })).toHaveAttribute('href', '/workflow-settings');
    expect(adminNav.getByRole('link', { name: /Paramètres/i })).toHaveAttribute('href', '/settings');

    // 3-level Breadcrumb in Header (PUMA / Paramètres / Sécurité RBAC & Audit)
    const headerBreadcrumb = adminNav.getByLabelText(/Fil d'Ariane/i);
    expect(within(headerBreadcrumb).getByText('Paramètres')).toBeInTheDocument();
    expect(within(headerBreadcrumb).getByText('Sécurité RBAC & Audit')).toBeInTheDocument();

    // Module A left nav has EXACTLY the 8 technical sections and ZERO business sections
    const appNav = adminNav.getByLabelText(/Sections des réglages de l[’']application/i);
    for (const label of [
      'Général & Règles SLA',
      'Apparence & Rapports PDF',
      'Utilisateurs & Rôles',
      'Sites & Infrastructures',
      'Notifications',
      'Annuaire AD / LDAP',
      'Relais SMTP central',
      'Sécurité RBAC & Audit'
    ]) {
      expect(within(appNav).getByText(label)).toBeInTheDocument();
    }
    expect(within(appNav).queryByText('Unités opérationnelles')).toBeNull();
    expect(within(appNav).queryByText('Modèles de workflows')).toBeNull();
    expect(within(appNav).queryByText('Critères d’analyses')).toBeNull();
    expect(adminNav.container.innerHTML).not.toContain('slide-in-from-right');

    // RBAC matrix includes the independent Module B (workflow_settings) CRUD permissions
    expect(adminNav.getAllByText(/Réglages des Fonctionnalités & Workflows \(Module Métier\)/i).length).toBeGreaterThanOrEqual(2);
    expect(adminNav.getByText(/Lecture — Consulter unités, modèles & critères/i)).toBeInTheDocument();
    expect(adminNav.getByText(/Création — Ajouter unités, modèles & critères/i)).toBeInTheDocument();
    expect(adminNav.getByText(/Modification — Éditer unités, modèles & critères/i)).toBeInTheDocument();
    expect(adminNav.getByText(/Suppression — Supprimer unités, modèles & critères/i)).toBeInTheDocument();

    // Role "Configurer" button opens XL Full-Screen Modal (backdrop-blur, z-[70] < Help z-[115], pt-14)
    fireEvent.click(adminNav.getByLabelText(/Configurer le rôle Responsable Global/i));
    const roleModal = adminNav.getByTestId('role-config-modal');
    expect(roleModal.className).toContain('liquid-scrim');
    expect(roleModal.className).toContain('backdrop-blur-md');
    expect(roleModal.className).toContain('z-[70]');
    expect(roleModal.className).toContain('pt-14');
    expect(roleModal.innerHTML).toContain('max-w-7xl');
    expect(roleModal.innerHTML).not.toContain('slide-in-from-right');
    const helpBtn = adminNav.getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(adminNav.queryByTestId('role-config-modal')).toBeNull();

    // User & Site editors open in XL Full-Screen Modals (zero slide-over drawers)
    fireEvent.click(within(appNav).getByText('Utilisateurs & Rôles'));
    fireEvent.click(adminNav.getByRole('button', { name: /Ajouter un utilisateur/i }));
    const userDialog = adminNav.getByRole('dialog');
    expect(userDialog.className).toContain('liquid-scrim');
    expect(userDialog.className).toContain('backdrop-blur-md');
    expect(userDialog.innerHTML).toContain('max-w-7xl');
    expect(userDialog.innerHTML).toContain('h-[92vh]');
    expect(userDialog.innerHTML).not.toContain('slide-in-from-right');
    fireEvent.keyDown(window, { key: 'Escape' });

    fireEvent.click(within(appNav).getByText('Sites & Infrastructures'));
    fireEvent.click(adminNav.getByRole('button', { name: /Ajouter un site/i }));
    const siteDialog = adminNav.getByRole('dialog');
    expect(siteDialog.className).toContain('liquid-scrim');
    expect(siteDialog.className).toContain('backdrop-blur-md');
    expect(siteDialog.innerHTML).toContain('max-w-7xl');
    expect(siteDialog.innerHTML).toContain('h-[92vh]');
    expect(siteDialog.innerHTML).not.toContain('slide-in-from-right');
    fireEvent.keyDown(window, { key: 'Escape' });
    adminNav.unmount();

    // 2. Module B as Admin: 3 business sections, zero duplicate Operational Units table in Workflows, XL Modals & guards
    const wfAdmin = render(
      <MemoryRouter initialEntries={['/workflow-settings?section=operational-units']}>
        <Header />
        <WorkflowSettingsPage />
      </MemoryRouter>
    );

    const wfNav = wfAdmin.getByLabelText(/Sections des réglages métier/i);
    expect(within(wfNav).getByText('Unités opérationnelles')).toBeInTheDocument();
    expect(within(wfNav).getByText('Modèles de workflows')).toBeInTheDocument();
    expect(within(wfNav).getByText('Critères d’analyses')).toBeInTheDocument();
    expect(within(wfNav).queryByText('Annuaire AD / LDAP')).toBeNull();
    expect(within(wfNav).queryByText('Relais SMTP central')).toBeNull();

    // Operational Unit XL Modal + Unsaved Changes Guard on Escape
    fireEvent.click(wfAdmin.getByRole('button', { name: /Ajouter une unité/i }));
    const unitDialog = wfAdmin.getByRole('dialog');
    expect(unitDialog.className).toContain('liquid-scrim');
    expect(unitDialog.className).toContain('backdrop-blur-md');
    expect(unitDialog.innerHTML).toContain('max-w-7xl');
    expect(unitDialog.innerHTML).toContain('h-[92vh]');
    const unitTitleInput = within(unitDialog).getByPlaceholderText(/Ouverture de Domiciliation Bancaire/i);
    fireEvent.change(unitTitleInput, { target: { value: 'Nouvelle unité non sauvée' } });
    fireEvent.keyDown(window, { key: 'Escape' });
    const confirmDiscardUnitBtn = wfAdmin.getByRole('button', { name: 'Quitter sans enregistrer' });
    expect(confirmDiscardUnitBtn).toBeInTheDocument();
    fireEvent.click(confirmDiscardUnitBtn);
    expect(wfAdmin.queryByPlaceholderText(/Ouverture de Domiciliation Bancaire/i)).toBeNull();

    // Workflow Templates section: no duplicate operational units table + in-use confirmation dialog when editing
    fireEvent.click(within(wfNav).getByText('Modèles de workflows'));
    expect(wfAdmin.getByText(/1 dossier/i)).toBeInTheDocument();
    expect(wfAdmin.queryByText(/Référentiel des Unités Opérationnelles/i)).toBeNull();
    fireEvent.click(wfAdmin.getByTitle(/Éditer le modèle/i));
    const builderDialog = wfAdmin.getByRole('dialog');
    expect(builderDialog.className).toContain('liquid-scrim');
    expect(builderDialog.className).toContain('backdrop-blur-md');
    expect(builderDialog.innerHTML).toContain('max-w-7xl');
    expect(builderDialog.innerHTML).toContain('h-[92vh]');
    expect(builderDialog.innerHTML).not.toContain('slide-in-from-right');
    const wfNameInput = within(builderDialog).getByPlaceholderText(/Achat CAPEX Industriel/i);
    fireEvent.change(wfNameInput, { target: { value: 'Flux Achats Locaux Split v2' } });
    fireEvent.click(within(builderDialog).getByRole('button', { name: /Enregistrer le modèle/i }));
    expect(wfAdmin.getByText(/Modifier le modèle actif/i)).toBeInTheDocument();
    // Stacked Escape closes ConfirmDialog first, then triggers unsaved-changes guard on WorkflowBuilder
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.click(wfAdmin.getByRole('button', { name: 'Quitter sans enregistrer' }));

    // Analysis Criteria XL Modal
    fireEvent.click(within(wfNav).getByText('Critères d’analyses'));
    fireEvent.click(wfAdmin.getByRole('button', { name: /Ajouter un critère/i }));
    const critModal = wfAdmin.getByTestId('analysis-criterion-modal');
    expect(critModal.className).toContain('liquid-scrim');
    expect(critModal.className).toContain('backdrop-blur-md');
    expect(critModal.innerHTML).toContain('max-w-7xl');
    fireEvent.keyDown(window, { key: 'Escape' });
    wfAdmin.unmount();

    // 3. Responsable Global: sees ONLY Module B in Sidebar (not Module A), has Create/Edit but NOT Delete
    useStore.setState({ currentUser: respGlobal, effectivePermissions: null });
    const rgView = render(
      <MemoryRouter initialEntries={['/workflow-settings?section=workflows']}>
        <Sidebar />
        <Header />
        <WorkflowSettingsPage />
      </MemoryRouter>
    );
    expect(rgView.getByRole('link', { name: /Modèles & Règles/i })).toBeInTheDocument();
    expect(rgView.queryByRole('link', { name: /Paramètres/i })).toBeNull();
    expect(rgView.getByRole('button', { name: /Ajouter un modèle/i })).toBeInTheDocument();
    expect(rgView.queryByTitle(/Supprimer le modèle/i)).toBeNull();
    expect(rgView.queryByRole('button', { name: /Réglages Application/i })).toBeNull();
    rgView.unmount();

    // 4. Delegated Read-Only Responsable Local on Module B: sees "Lecture seule" and zero mutation controls
    useStore.setState({
      currentUser: respLocal,
      effectivePermissions: {
        ...baseState.permissions['Responsable Local'],
        'modules.workflow_settings': true,
        'workflow_settings.view': true,
        'workflow_settings.create': false,
        'workflow_settings.edit': false,
        'workflow_settings.delete': false
      }
    });
    const readOnlyView = render(
      <MemoryRouter initialEntries={['/workflow-settings?section=operational-units']}>
        <WorkflowSettingsPage />
      </MemoryRouter>
    );
    expect(readOnlyView.getByText('Lecture seule')).toBeInTheDocument();
    expect(readOnlyView.queryByRole('button', { name: /Ajouter une unité/i })).toBeNull();
    expect(readOnlyView.queryByRole('button', { name: /^Éditer$/i })).toBeNull();
    expect(readOnlyView.queryByTitle(/^Supprimer$/i)).toBeNull();
    readOnlyView.unmount();

    // 5. Collaborateur (default RBAC): sees NEITHER configuration link and gets "Accès restreint" on Module B
    useStore.setState({ currentUser: collaborator, effectivePermissions: null });
    const collabView = render(
      <MemoryRouter initialEntries={['/workflow-settings']}>
        <Sidebar />
        <WorkflowSettingsPage />
      </MemoryRouter>
    );
    expect(collabView.queryByRole('link', { name: /Modèles & Règles/i })).toBeNull();
    expect(collabView.queryByRole('link', { name: /Paramètres/i })).toBeNull();
    expect(collabView.getByText(/Accès restreint/i)).toBeInTheDocument();
    collabView.unmount();

    // 6. HelpCenterModal renders above XL Modals (z-[125]) and surfaces Module B guide to Responsable Global
    useStore.setState({ currentUser: respGlobal, effectivePermissions: null, helpModalOpen: true });
    const helpView = render(
      <MemoryRouter initialEntries={['/workflow-settings']}>
        <HelpCenterModal />
      </MemoryRouter>
    );
    const helpOverlay = helpView.getByTestId('help-center-modal');
    expect(helpOverlay.className).toContain('z-[125]');
    expect(helpView.getAllByText(/Réglages des Fonctionnalités & Workflows/i).length).toBeGreaterThanOrEqual(1);
    useStore.setState({ helpModalOpen: false, currentUser: MOCK_ADMIN, effectivePermissions: null });
    helpView.unmount();
  });

  it('supports 1-screen fast operation creation (title only, optional drawers collapsed, on-demand Personnaliser) and guided tracking', async () => {
    seedAuthenticatedStore();
    const onClose = vi.fn();

    const { getByLabelText, getByRole, getByTestId, getByText, queryByRole, unmount } = render(
      <MemoryRouter>
        <NewTaskModal isOpen onClose={onClose} />
      </MemoryRouter>
    );

    // Essential fields visible immediately on screen 1; optional SmartDrawers start collapsed
    const titleInput = getByLabelText(/Titre de l’opération/i) as HTMLInputElement;
    expect(titleInput).toBeInTheDocument();
    expect(getByLabelText(/Modèle d’opération/i)).toBeInTheDocument();
    expect(getByText('Fournisseur & Budget')).toBeInTheDocument();
    expect(getByText('Validateur, service & copies')).toBeInTheDocument();
    expect(getByText('Répétition automatique')).toBeInTheDocument();
    expect(getByText('Mots-clés & Notes')).toBeInTheDocument();

    // Right "Étapes prévues" pane starts collapsed by default on the right rail
    const stepsPane = getByTestId('new-task-steps-pane-panel');
    expect(stepsPane).toHaveAttribute('data-pane-open', 'false');
    expect(queryByRole('button', { name: /Personnaliser/i })).toBeNull();

    // Clicking the right rail slides open the "Étapes prévues" pane in simple numbered preview mode
    fireEvent.click(getByTestId('new-task-steps-pane-open-btn'));
    expect(stepsPane).toHaveAttribute('data-pane-open', 'true');
    expect(queryByRole('button', { name: /Ajouter un groupe/i })).toBeNull();
    fireEvent.click(getByRole('button', { name: /Personnaliser/i }));
    expect(getByRole('button', { name: /Ajouter un groupe/i })).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: /Terminer l’édition/i }));

    // Collapsing it folds back to the right rail cleanly
    fireEvent.click(getByTestId('new-task-steps-pane-close-btn'));
    expect(stepsPane).toHaveAttribute('data-pane-open', 'false');

    // Creating with title ONLY (empty description) succeeds cleanly
    fireEvent.change(titleInput, { target: { value: 'Achat consommables atelier soudure' } });
    fireEvent.click(getByRole('button', { name: /Créer l’opération/i }));

    await vi.waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(
        useStore.getState().objectives.some((o) => o.title === 'Achat consommables atelier soudure')
      ).toBe(true);
    });

    unmount();
  });
});
