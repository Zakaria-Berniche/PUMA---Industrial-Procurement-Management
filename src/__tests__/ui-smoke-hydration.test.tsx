import React from 'react';
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore, mergePersistedState } from '../store/useStore';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Header } from '../components/layout/Header';
import { Layout } from '../components/layout/Layout';
import { Sidebar } from '../components/layout/Sidebar';
import { SpotlightTour } from '../components/tutorial/SpotlightTour';
import { NewTaskModal } from '../components/NewTaskModal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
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
import { TemplateLibraryDrawer } from '../components/TemplateLibraryDrawer';
import { PerformanceDashboard } from '../components/PerformanceDashboard';
import { PerformanceInsights } from '../components/admin/PerformanceInsights';
import type jsPDF from 'jspdf';
import { Dashboard } from '../pages/Dashboard';
import { Tasks } from '../pages/Tasks';
import { Kanban } from '../pages/Kanban';
import { CalendarView } from '../pages/Calendar';
import Analysis from '../pages/Analysis';
import { Settings } from '../pages/Settings';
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

    // 2. Fullscreen Workflow Builder Modal ("Nouvelle opération industrielle")
    const { getByText, unmount: unmountBuilder } = render(
      <MemoryRouter>
        <NewTaskModal isOpen onClose={vi.fn()} />
      </MemoryRouter>
    );
    expect(getByText('Nouvelle opération industrielle')).toBeInTheDocument();
    expect(getByText('Pipeline de workflow')).toBeInTheDocument();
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

    // TemplateLibraryDrawer filters by scope and clones selected template
    const onSelectTemplate = vi.fn();
    const { getByRole, getByText, queryByText, unmount } = render(
      <TemplateLibraryDrawer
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

    fireEvent.click(getByRole('button', { name: /^COMEX \(1\)$/ }));
    expect(queryByText('LOC-STD-01')).toBeNull();
    expect(getByText('Ouverture de Domiciliation Bancaire')).toBeInTheDocument();
    fireEvent.click(getByRole('button', { name: /Cloner ce modèle/i }));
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

    // 4. Dashboard cockpit displays procurement strip, opens CriticalDeadlinesDrawer & guards irreversible closure
    useStore.setState({
      currentUser: MOCK_ADMIN,
      objectives: [blockedOp, overdueOp]
    });
    const {
      getByRole: getDashRole,
      getByText: getDashText,
      getAllByRole: getDashAllByRole,
      unmount: unmountDash
    } = render(
      <MemoryRouter>
        <Dashboard />
      </MemoryRouter>
    );
    expect(getDashText(/En attente tiers/i)).toBeInTheDocument();
    expect(getDashText(/Volume engagé actif/i)).toBeInTheDocument();
    expect(getDashAllByRole('button', { name: /^Ouvrir$/i }).length).toBeGreaterThanOrEqual(1);

    // Open Quick Deadlines Drawer from KPI #3, switch to "SLA dépassé" tab, and click Clôturer -> ConfirmDialog
    fireEvent.click(getDashText(/Échéances critiques \(< 48h\)/i));
    fireEvent.click(getDashRole('tab', { name: /SLA dépassé/i }));
    fireEvent.click(getDashRole('button', { name: /Clôturer/i }));
    expect(getDashText(/Clôturer définitivement cette opération/i)).toBeInTheDocument();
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

    // 1. Zone A: 4 periods + inline Type & Status filters + strictly 1 "+ Nouveau dossier" CTA
    expect(getByRole('button', { name: 'Semaine' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Mois' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Trimestre' })).toBeInTheDocument();
    expect(getByRole('button', { name: 'Année' })).toBeInTheDocument();
    expect(getByLabelText(/Filtrer par type de dossier/i)).toBeInTheDocument();
    expect(getByLabelText(/Filtrer par statut/i)).toBeInTheDocument();
    expect(getByRole('button', { name: /Nouveau dossier/i })).toBeInTheDocument();

    // 2. Zone B: all 5 KPI cards present
    expect(getByText('Dossiers actifs')).toBeInTheDocument();
    expect(getByText('En retard (SLA dépassé)')).toBeInTheDocument();
    expect(getByText('Échéances critiques (< 48h)')).toBeInTheDocument();
    expect(getByText('Délai moyen de cycle')).toBeInTheDocument();
    expect(getByText('Taux de conformité')).toBeInTheDocument();

    // 3. Positive empty state when 0 overdue dossiers
    expect(getAllByText('Tous les dossiers sont dans les temps SLA').length).toBeGreaterThanOrEqual(1);

    // Clicking KPI #2 filters Zone C to overdue -> shows clean positive empty state
    fireEvent.click(getByText('En retard (SLA dépassé)'));
    expect(getByText('Tous les dossiers sont dans les temps SLA')).toBeInTheDocument();
    // Toggle off
    fireEvent.click(getByText('En retard (SLA dépassé)'));

    // 4. Activity column renders real audit feed
    expect(getByText('Dernières activités')).toBeInTheDocument();
    expect(getByText('Dossier créé')).toBeInTheDocument();

    // 5. Clicking KPI #3 opens full-height CriticalDeadlinesDrawer; Help button remains portaled above drawers (z-[115])
    fireEvent.click(getByText('Échéances critiques (< 48h)'));
    expect(getByText(/Traitement rapide — Échéances critiques/i)).toBeInTheDocument();

    const helpBtn = getByLabelText(/Aide et didacticiels interactifs/i);
    expect(helpBtn.parentElement?.className).toContain('z-[115]');

    // Drawer header reserves right-edge clearance so Close (X) never overlaps floating Help button
    const drawerDialog = getByRole('dialog');
    expect(drawerDialog.innerHTML).toContain('pr-28');

    // 6. Quick action "Escalader Urgent" triggers Undo Toast (6.5s) and preserves forward-only status
    fireEvent.click(getByRole('button', { name: /Escalader Urgent/i }));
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

    // 7. Layout locks desktop viewport overflow on "/" (100vh cockpit) while keeping standard scroll on other routes
    const { container: dashLayoutContainer, unmount: unmountDashLayout } = render(
      <MemoryRouter initialEntries={['/']}>
        <Layout />
      </MemoryRouter>
    );
    const dashMain = dashLayoutContainer.querySelector('#main-content');
    expect(dashMain?.className).toContain('lg:overflow-hidden');
    expect(dashMain?.className).toContain('overflow-x-hidden');
    unmountDashLayout();

    const { container: tasksLayoutContainer, unmount: unmountTasksLayout } = render(
      <MemoryRouter initialEntries={['/tasks']}>
        <Layout />
      </MemoryRouter>
    );
    const tasksMain = tasksLayoutContainer.querySelector('#main-content');
    expect(tasksMain?.className).not.toContain('lg:overflow-hidden');
    unmountTasksLayout();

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
});
