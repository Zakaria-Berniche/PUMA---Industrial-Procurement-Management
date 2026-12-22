import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { NewTaskModal } from '../components/NewTaskModal';
import { GlobalSearch } from '../components/GlobalSearch';
import { Tasks } from '../pages/Tasks';
import { Settings } from '../pages/Settings';
import { DEFAULT_INPUT_GOVERNANCE } from '../lib/textNormalization';
import type { Objective, Site, User } from '../types';

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockImplementation((_url: string, body: unknown) => Promise.resolve(body)),
    put: vi.fn().mockImplementation((_url: string, body: unknown) => Promise.resolve(body)),
    delete: vi.fn().mockResolvedValue({})
  },
  getAccessToken: () => 'test-token',
  refreshAccessToken: vi.fn().mockResolvedValue(null)
}));

const MOCK_ADMIN: User = {
  id: 'u-admin-gov',
  name: 'Administrateur PUMA',
  email: 'admin@grupopuma-dz.com',
  role: 'Admin',
  siteId: 's-1',
  department: 'Achat',
  isActive: true
};

const MOCK_SITES: Site[] = [
  { id: 's-1', name: 'Usine Oran', location: { lat: 35.69, lng: -0.63 }, type: 'Usine', managerId: 'u-admin-gov' }
];

const MOCK_OBJECTIVES: Objective[] = [
  {
    id: 'obj-net-1',
    title: 'Opération réseau — Ligne 2',
    description: 'Déploiement switch industriel cœur usine',
    department: 'IT / DSI',
    type: 'Maintenance Préventive',
    status: 'En cours',
    priority: 'Haute',
    healthStatus: 'Stable',
    riskScore: 10,
    riskLevel: 'Faible',
    complexityScore: 'Simple',
    siteId: 's-1',
    assigneeId: 'u-admin-gov',
    managerId: 'u-admin-gov',
    createdAt: new Date().toISOString(),
    startDate: new Date().toISOString(),
    dueDate: new Date(Date.now() + 86_400_000 * 4).toISOString(),
    tags: ['Réseau'],
    customFields: {},
    dependencies: [],
    workflow: [],
    blocks: [],
    comments: [],
    attachments: [],
    auditLog: []
  }
];

describe('Input Governance & Normalization UI Integration', () => {
  beforeEach(() => {
    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: MOCK_OBJECTIVES,
      inputGovernance: { ...DEFAULT_INPUT_GOVERNANCE },
      searchQuery: '',
      toast: null,
      helpModalOpen: false,
      activeTourPage: null
    });
  });

  it('applies soft onBlur normalization (never mutating while typing), displays counters, notice & non-blocking duplicate warning', async () => {
    vi.useFakeTimers();
    try {
      const { getByLabelText, getByTestId, queryByTestId, unmount } = render(
        <MemoryRouter>
          <NewTaskModal isOpen onClose={vi.fn()} />
        </MemoryRouter>
      );

      const titleInput = getByLabelText(/Titre de l’opération/i) as HTMLInputElement;
      const descInput = getByLabelText(/Description détaillée/i) as HTMLTextAreaElement;

      // 1. Typing screaming text with trailing period & forbidden chars MUST NOT jump/modify while typing
      fireEvent.change(titleInput, { target: { value: 'OPÉRATION *RÉSEAU* LIGNE 2 🚀.' } });
      expect(titleInput.value).toBe('OPÉRATION *RÉSEAU* LIGNE 2 🚀.');
      expect(queryByTestId('title-normalization-notice')).toBeNull();

      // 2. On blur: soft normalization cleans chars, converts scream case, removes trailing period & shows notice
      fireEvent.blur(titleInput);
      expect(titleInput.value).toBe('Opération réseau ligne 2');
      expect(getByTestId('title-normalization-notice')).toHaveTextContent('Casse ajustée automatiquement');
      expect(getByTestId('title-char-counter')).toHaveTextContent('24 / 120');

      // 3. Debounced non-blocking duplicate warning detects "Opération réseau — Ligne 2"
      act(() => {
        vi.advanceTimersByTime(300);
      });
      const dupWarning = getByTestId('duplicate-title-warning');
      expect(dupWarning).toHaveTextContent(/Opération réseau — Ligne 2/i);
      expect(dupWarning).toHaveTextContent(/non bloquant/i);

      // 4. Description onBlur formats Sentence Case, French punctuation & preserves acronyms
      fireEvent.change(descInput, { target: { value: "vérifier l'API et le SLA! \nobjectif: test complet." } });
      expect(descInput.value).toBe("vérifier l'API et le SLA! \nobjectif: test complet.");
      fireEvent.blur(descInput);
      expect(descInput.value).toBe("Vérifier l'API et le SLA\u00A0!\nObjectif\u00A0: test complet.");
      expect(getByTestId('description-char-counter')).toHaveTextContent(/\/ 3\s000/);

      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('matches accented operations when searching without accents in Tasks and GlobalSearch', () => {
    // 1. Tasks cockpit search: "operation reseau" matches "Opération réseau — Ligne 2"
    useStore.setState({ searchQuery: 'operation reseau' });
    const tasksView = render(
      <MemoryRouter initialEntries={['/tasks']}>
        <Tasks />
      </MemoryRouter>
    );
    expect(tasksView.getByText('Opération réseau — Ligne 2')).toBeInTheDocument();
    tasksView.unmount();

    // 2. GlobalSearch (Ctrl+K) accentless matching
    useStore.setState({ searchQuery: '' });
    const searchView = render(
      <MemoryRouter initialEntries={['/']}>
        <GlobalSearch />
      </MemoryRouter>
    );
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const spotlightInput = searchView.getByLabelText(/Rechercher dans PUMA/i);
    fireEvent.change(spotlightInput, { target: { value: 'operation reseau' } });
    expect(searchView.getByText('Opération réseau — Ligne 2')).toBeInTheDocument();
    searchView.unmount();
  });

  it('renders the Admin Normalisation des saisies settings section with live simulator', () => {
    const { getByTestId, getByLabelText, unmount } = render(
      <MemoryRouter initialEntries={['/settings?section=input-governance']}>
        <Settings />
      </MemoryRouter>
    );

    expect(getByTestId('input-governance-settings')).toBeInTheDocument();
    const simOutput = getByTestId('sim-title-output');
    expect(simOutput).toHaveTextContent('Maintenance préventive ligne 2');
    expect(simOutput).toHaveTextContent('maintenance preventive ligne 2');

    // Changing Title Case mode updates simulator preview immediately
    const caseSelect = getByLabelText(/Style de casse/i);
    fireEvent.change(caseSelect, { target: { value: 'title' } });
    expect(getByTestId('sim-title-output')).toHaveTextContent('Maintenance Préventive Ligne 2');

    unmount();
  });
});
