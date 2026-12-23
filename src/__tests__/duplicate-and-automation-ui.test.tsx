import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { NewTaskModal } from '../components/NewTaskModal';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import { api } from '../lib/api';
import type { Objective, Site, User } from '../types';

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue([]),
    post: vi.fn().mockImplementation((url: string, body: unknown) => {
      if (url.endsWith('/duplicate')) {
        const opts = (body || {}) as { title?: string };
        return Promise.resolve({
          ...MOCK_SOURCE_OBJECTIVE,
          id: 'obj_dup_test_999',
          title: opts.title || 'Maintenance mensuelle chaudière (Copie)',
          status: 'Nouveau',
          parentObjectiveId: MOCK_SOURCE_OBJECTIVE.id,
          recurrence: undefined
        });
      }
      if (url.endsWith('/recurrence/trigger')) {
        return Promise.resolve({
          parentTask: {
            ...MOCK_SOURCE_OBJECTIVE,
            recurrence: {
              frequency: 'Mensuel',
              interval: 1,
              dayOfMonth: 1,
              nextGenerationDate: '2027-02-01T06:00:00.000Z',
              generatedCount: 1,
              isActive: true
            }
          },
          generatedTask: {
            ...MOCK_SOURCE_OBJECTIVE,
            id: 'obj_rec_test_1',
            title: 'Maintenance mensuelle chaudière — Janvier 2027',
            status: 'Nouveau',
            recurrenceSourceId: MOCK_SOURCE_OBJECTIVE.id,
            recurrence: undefined
          }
        });
      }
      return Promise.resolve(body);
    }),
    put: vi.fn().mockImplementation((url: string, body: unknown) => {
      if (url.endsWith('/recurrence')) {
        const payload = body as { recurrence: Objective['recurrence'] | null };
        return Promise.resolve({
          ...MOCK_SOURCE_OBJECTIVE,
          recurrence: payload.recurrence ?? undefined
        });
      }
      return Promise.resolve(body);
    }),
    delete: vi.fn().mockResolvedValue({})
  },
  getAccessToken: () => 'test-token',
  refreshAccessToken: vi.fn().mockResolvedValue(null)
}));

const MOCK_ADMIN: User = {
  id: 'u-admin-p11',
  name: 'Admin PUMA',
  email: 'admin@grupopuma-dz.com',
  role: 'Admin',
  siteId: 's-1',
  department: 'Maintenance',
  isActive: true
};

const MOCK_SITES: Site[] = [
  { id: 's-1', name: 'Usine Alger', location: { lat: 36.75, lng: 3.05 }, type: 'Usine', managerId: 'u-admin-p11' }
];

const MOCK_SOURCE_OBJECTIVE: Objective = {
  id: 'obj-src-1',
  title: 'Maintenance mensuelle chaudière',
  description: 'Contrôle complet pression, soupapes et brûleur chaque début de mois',
  siteId: 's-1',
  department: 'Maintenance',
  assigneeId: 'u-admin-p11',
  managerId: 'u-admin-p11',
  priority: 'Haute',
  status: 'En cours',
  type: 'Maintenance Préventive',
  healthStatus: 'Stable',
  riskScore: 10,
  riskLevel: 'Faible',
  complexityScore: 'Simple',
  totalSlaHours: 24,
  startDate: '2026-12-01T08:00:00.000Z',
  dueDate: '2026-12-08T17:00:00.000Z',
  createdAt: '2026-12-01T08:00:00.000Z',
  blocks: [],
  workflow: [],
  tags: ['Chaudière'],
  customFields: { Zone: 'Utilités' },
  comments: [],
  auditLog: [],
  attachments: [],
  dependencies: []
};

describe('Duplication & Automated Periodic Recurrence UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      isAuthenticated: true,
      currentUser: MOCK_ADMIN,
      users: [MOCK_ADMIN],
      sites: MOCK_SITES,
      objectives: [MOCK_SOURCE_OBJECTIVE],
      seenDrawerVersions: {},
      toast: null,
      helpModalOpen: false,
      activeTourPage: null
    });
  });

  it('lets users enable "1er de chaque mois" automation in NewTaskModal with live 3-occurrence preview', async () => {
    const { getByRole, findByTestId, getByTestId, unmount } = render(
      <MemoryRouter>
        <NewTaskModal isOpen onClose={vi.fn()} />
      </MemoryRouter>
    );

    // Open "Répétition automatique" SmartDrawer inside the 1-screen creation modal
    const autoNewDrawer = getByTestId('new-task-automation-drawer');
    fireEvent.click(within(autoNewDrawer).getByRole('button', { name: /Répétition automatique/i }));

    // Enable periodic automation switch
    const toggle = await findByTestId('recurrence-master-toggle');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    // Click "1er de chaque mois" preset and inspect live preview
    fireEvent.click(getByRole('button', { name: /1er de chaque mois/i }));
    const previewBox = getByTestId('recurrence-preview-box');
    expect(within(previewBox).getByText(/Chaque 1er du mois/i)).toBeInTheDocument();
    expect(within(previewBox).getAllByRole('listitem')).toHaveLength(3);

    unmount();
  });

  it('allows duplicating an operation and saving monthly 1st-of-month automation from OperationDetailsModal', async () => {
    const onSelectTask = vi.fn();
    const { getByRole, getByTestId, getByLabelText, unmount } = render(
      <MemoryRouter>
        <OperationDetailsModal
          taskId="obj-src-1"
          isOpen
          onClose={vi.fn()}
          onSelectTask={onSelectTask}
        />
      </MemoryRouter>
    );

    // 1. Open DuplicateOperationModal from sticky header global action
    fireEvent.click(getByRole('button', { name: /^Dupliquer$/i }));
    const dupModal = getByTestId('duplicate-operation-modal');
    expect(dupModal).toBeInTheDocument();

    const titleInput = getByLabelText(/Titre de la nouvelle opération/i) as HTMLInputElement;
    expect(titleInput.value).toBe('Maintenance mensuelle chaudière (Copie)');

    fireEvent.click(within(dupModal).getByRole('button', { name: /Dupliquer l’opération/i }));

    await vi.waitFor(() => {
      expect(api.post).toHaveBeenCalledWith(
        '/tasks/obj-src-1/duplicate',
        expect.objectContaining({ title: 'Maintenance mensuelle chaudière (Copie)' })
      );
      expect(onSelectTask).toHaveBeenCalledWith('obj_dup_test_999');
    });

    // 2. Right "Informations" pane starts collapsed by default; clicking the direct-access Automation rail icon opens both the pane and the drawer
    const infoPane = getByTestId('operation-info-pane-panel');
    expect(infoPane).toHaveAttribute('data-pane-open', 'false');
    fireEvent.click(getByTestId('operation-info-rail-automation'));
    expect(infoPane).toHaveAttribute('data-pane-open', 'true');

    const autoDrawer = getByTestId('operation-automation-smart-drawer');
    expect(autoDrawer.getAttribute('data-smart-drawer-state')).toBe('dormant');

    // Enable automation & save (drawer is already expanded via direct-access rail shortcut)
    fireEvent.click(within(autoDrawer).getByTestId('recurrence-master-toggle'));
    fireEvent.click(within(autoDrawer).getByRole('button', { name: /Enregistrer/i }));

    await vi.waitFor(() => {
      expect(api.put).toHaveBeenCalledWith(
        '/tasks/obj-src-1/recurrence',
        expect.objectContaining({
          recurrence: expect.objectContaining({
            frequency: 'Mensuel',
            interval: 1,
            dayOfMonth: 1,
            isActive: true
          })
        })
      );
    });

    unmount();
  });
});
