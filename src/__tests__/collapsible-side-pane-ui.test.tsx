import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { useStore } from '../store/useStore';
import { NewTaskModal } from '../components/NewTaskModal';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import type { Objective, Site, User, WorkflowTemplate } from '../types';

vi.mock('../lib/api', () => ({
  api: {
    get: vi.fn().mockResolvedValue({}),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({})
  }
}));

const TEST_USER: User = {
  id: 'u-pane-1',
  name: 'Nadia Mansouri',
  email: 'nadia@puma.dz',
  role: 'Admin',
  department: 'Achat',
  position: 'Responsable Achats',
  siteId: 's-pane-1'
};

const TEST_SITE: Site = {
  id: 's-pane-1',
  name: 'Usine Oran',
  location: { lat: 35.69, lng: -0.63 },
  type: 'Usine',
  managerId: 'u-pane-1'
};

const TEST_TEMPLATE: WorkflowTemplate = {
  id: 'tpl-pane-1',
  code: 'LOC-STD-01',
  name: 'Achat Standard Local',
  scope: 'ACHATS LOCAUX',
  type: 'Achat Standard',
  description: 'Modèle de test',
  estimatedTotalSlaHours: 48,
  steps: [
    {
      id: 'st-1',
      title: 'Collecte 3 devis',
      type: 'Analyse',
      category: 'Collecte',
      slaHours: 24,
      isMandatory: true,
      isValidationRequired: false,
      serviceRole: 'Acheteur',
      order: 0,
      microSteps: ['Demander proformas']
    },
    {
      id: 'st-2',
      title: 'Validation bon de commande',
      type: 'Validation',
      category: 'Approbation',
      slaHours: 24,
      isMandatory: true,
      isValidationRequired: true,
      serviceRole: 'Directeur Achats',
      order: 1,
      microSteps: ['Signer le BC']
    }
  ]
};

const TEST_OBJECTIVE: Objective = {
  id: 'obj-pane-1',
  title: 'Acquisition compresseur industriel',
  description: 'Remplacement compresseur principal atelier B',
  type: 'Achat Standard',
  siteId: 's-pane-1',
  department: 'Achat',
  assigneeId: 'u-pane-1',
  managerId: 'u-pane-1',
  priority: 'Normale',
  status: 'En cours',
  healthStatus: 'Stable',
  riskScore: 10,
  riskLevel: 'Faible',
  complexityScore: 'Simple',
  workflowTemplateId: 'tpl-pane-1',
  startDate: '2026-04-01T08:00:00.000Z',
  dueDate: '2026-04-12T17:00:00.000Z',
  createdAt: '2026-04-01T08:00:00.000Z',
  supplierName: 'Atlas Pneumatique',
  quoteAmount: 450000,
  currency: 'DZD',
  blocks: [
    {
      id: 'blk-1',
      title: 'APPROVISIONNEMENT',
      type: 'Analyse',
      status: 'Active',
      order: 0,
      tasks: [
        {
          id: 'step-pane-1',
          title: 'Collecte 3 devis',
          type: 'Analyse',
          status: 'En traitement',
          isValidationRequired: false,
          isMandatory: true,
          slaHours: 24,
          microSteps: [],
          order: 0
        }
      ]
    }
  ],
  workflow: [],
  customFields: {},
  comments: [
    {
      id: 'cmt-1',
      taskId: 'obj-pane-1',
      userId: 'u-pane-1',
      content: 'Devis réceptionné',
      createdAt: '2026-04-02T09:30:00.000Z'
    }
  ],
  auditLog: [],
  attachments: [
    {
      id: 'att-1',
      name: 'DEVIS_ATLAS_01.pdf',
      url: '#',
      type: 'PDF',
      uploadedBy: 'Nadia Mansouri',
      uploadedAt: '2026-04-02T09:35:00.000Z',
      size: 120_000,
      docType: 'DEVIS'
    }
  ],
  dependencies: []
};

describe('Collapsible right panes (NewTaskModal & OperationDetailsModal)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      isAuthenticated: true,
      isInitialDataLoading: false,
      currentUser: TEST_USER,
      users: [TEST_USER],
      sites: [TEST_SITE],
      workflowTemplates: [TEST_TEMPLATE],
      objectives: [TEST_OBJECTIVE],
      seenDrawerVersions: {},
      toast: null,
      helpModalOpen: false,
      activeTourPage: null
    });
  });

  it('NewTaskModal uses full screen width and starts with "Étapes prévues" collapsed on the right rail', () => {
    const onClose = vi.fn();
    const { getByTestId, getByRole, queryByRole, unmount } = render(
      <MemoryRouter>
        <NewTaskModal isOpen onClose={onClose} />
      </MemoryRouter>
    );

    const dialog = getByRole('dialog', { name: /Nouvelle opération/i });
    const modalPanel = dialog.firstElementChild as HTMLElement;
    expect(modalPanel.className).toContain('w-screen');
    expect(modalPanel.className).toContain('max-w-[100vw]');

    // Right pane is collapsed by default
    const pane = getByTestId('new-task-steps-pane-panel');
    expect(pane).toHaveAttribute('data-pane-open', 'false');
    expect(pane).toHaveAttribute('aria-hidden', 'true');
    expect(pane).toHaveAttribute('inert');
    expect(queryByRole('button', { name: /Personnaliser/i })).toBeNull();

    // Opening via header toggle reveals steps preview and Customize button
    fireEvent.click(getByTestId('new-task-steps-header-toggle'));
    expect(pane).toHaveAttribute('data-pane-open', 'true');
    expect(pane).toHaveAttribute('aria-hidden', 'false');
    expect(pane).not.toHaveAttribute('inert');
    expect(getByRole('button', { name: /Personnaliser/i })).toBeInTheDocument();

    // Closing via pane collapse button returns cleanly to collapsed rail
    fireEvent.click(getByTestId('new-task-steps-pane-close-btn'));
    expect(pane).toHaveAttribute('data-pane-open', 'false');
    expect(onClose).not.toHaveBeenCalled();

    unmount();
  });

  it('OperationDetailsModal starts with "Informations" collapsed and opens targeted drawers via the 4 direct-access rail icons', () => {
    const onClose = vi.fn();
    const { getByTestId, queryByTestId, unmount } = render(
      <MemoryRouter>
        <OperationDetailsModal taskId="obj-pane-1" isOpen onClose={onClose} />
      </MemoryRouter>
    );

    // Starts collapsed with all 4 direct-access icons on the right rail
    const infoPane = getByTestId('operation-info-pane-panel');
    expect(infoPane).toHaveAttribute('data-pane-open', 'false');
    expect(queryByTestId('operation-metadata-smart-drawer')).toBeNull();
    expect(getByTestId('operation-info-rail-metadata')).toBeInTheDocument();
    expect(getByTestId('operation-info-rail-automation')).toBeInTheDocument();
    expect(getByTestId('operation-info-rail-journal')).toBeInTheDocument();
    expect(getByTestId('operation-info-rail-attachments')).toBeInTheDocument();

    // Clicking the Documents direct-access icon opens the pane AND unfolds the Documents SmartDrawer immediately
    fireEvent.click(getByTestId('operation-info-rail-attachments'));
    expect(infoPane).toHaveAttribute('data-pane-open', 'true');
    const attachmentsDrawer = getByTestId('operation-attachments-smart-drawer');
    const attachmentsTrigger = within(attachmentsDrawer).getByRole('button', { name: /Documents/i });
    expect(attachmentsTrigger).toHaveAttribute('aria-expanded', 'true');
    const attachmentsBody = within(attachmentsDrawer).getByRole('region');
    expect(within(attachmentsBody).getByText('DEVIS_ATLAS_01.pdf')).toBeInTheDocument();

    // Clicking collapse button folds it back; toolbar toggle can re-open it cleanly
    fireEvent.click(getByTestId('operation-info-pane-close-btn'));
    expect(infoPane).toHaveAttribute('data-pane-open', 'false');

    fireEvent.click(getByTestId('operation-info-toolbar-toggle'));
    expect(infoPane).toHaveAttribute('data-pane-open', 'true');

    // On narrower overlay viewport (< 1280px), Escape collapses the overlay pane first without closing the modal
    Object.defineProperty(window, 'innerWidth', { value: 1024, configurable: true });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(infoPane).toHaveAttribute('data-pane-open', 'false');
    expect(onClose).not.toHaveBeenCalled();

    // Second Escape closes the modal cleanly
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    unmount();
  });
});
