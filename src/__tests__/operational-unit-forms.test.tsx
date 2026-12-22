import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import {
  buildFieldDiffAuditEntries,
  buildNormalizedAttachmentName,
  hydrateAndPropagateObjective,
  isAllowedAttachmentFile,
  validateStepFormForCompletion
} from '../lib/operationalUnitEngine';
import { OperationDetailsModal } from '../components/operations/OperationDetailsModal';
import { OperationalUnitsSettings } from '../components/settings/OperationalUnitsSettings';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';
import type { Objective, WorkflowStep } from '../types';

function makeFullWorkflowObjective(overrides: Partial<Objective> = {}): Objective {
  const mkStep = (
    id: string,
    title: string,
    category: string,
    type: WorkflowStep['type'],
    order: number,
    extra: Partial<WorkflowStep> = {}
  ): WorkflowStep => ({
    id,
    templateCode: 'CMX-IMP-07',
    title,
    category,
    type,
    status: order === 0 ? 'En traitement' : 'Non démarré',
    isValidationRequired: category === 'Approbation' || category === 'Finance',
    slaHours: 24,
    startDate: '2026-12-22T08:00:00.000Z',
    dueDate: '2026-12-25T08:00:00.000Z',
    microSteps: [{ id: `ms_${id}_1`, title: `Point contrôle ${category}`, isCompleted: true }],
    stepData: {},
    order,
    ...extra
  });

  const steps: WorkflowStep[] = [
    mkStep('st_demande', 'Expression & Qualification du besoin', 'Demande', 'Analyse', 0),
    mkStep('st_approb', 'Validation Hiérarchique & Budgétaire', 'Approbation', 'Validation', 1),
    mkStep('st_sourcing', 'Consultation (3 devis)', 'Sourcing', 'Consultation', 2),
    mkStep('st_decision', 'Analyse Comparative & Négociation', 'Décision', 'Négociation', 3),
    mkStep('st_contrat', 'Émission du Bon de Commande (BC)', 'Contractualisation', 'Administratif', 4),
    mkStep('st_conf', 'Conformité Réglementaire', 'Conformité', 'Contrôle', 5),
    mkStep('st_log', 'Dédouanement & Réception Usine', 'Logistique', 'Logistique', 6),
    mkStep('st_fin', 'Contrôle Facture (3-Way Match) & Paiement', 'Finance', 'Finance', 7),
    mkStep('st_cloture', 'Coût de Revient & Apurement D10', 'Clôture', 'Administratif', 8)
  ];

  return {
    id: 'obj_full_cycle',
    templateCode: 'CMX-IMP-07',
    workflowTemplateId: 'wt_cmx_imp_07',
    title: 'Importation résine industrielle Lot 2026',
    description: 'Résine époxy haute résistance 25 tonnes',
    siteId: 's_usine_sba',
    department: 'COMEX',
    assigneeId: 'u_admin',
    managerId: 'u_admin',
    priority: 'Haute',
    status: 'En cours',
    type: 'Achat Stratégique',
    healthStatus: 'Stable',
    riskScore: 10,
    riskLevel: 'Faible',
    complexityScore: 'Complexe',
    startDate: '2026-12-22T08:00:00.000Z',
    dueDate: '2027-01-20T08:00:00.000Z',
    createdAt: '2026-12-22T08:00:00.000Z',
    internalReference: 'DA-2026-777',
    initialEstimateAmount: 50000,
    currency: 'EUR',
    blocks: steps.map((s, idx) => ({
      id: `blk_${idx}`,
      title: (s.category || s.type).toUpperCase(),
      type: s.type,
      status: idx === 0 ? 'Active' : 'Locked',
      order: idx,
      tasks: [s]
    })),
    workflow: steps,
    customFields: {},
    comments: [],
    auditLog: [],
    attachments: [],
    dependencies: [],
    ...overrides
  };
}

describe('Formulaires Dynamiques Catégories A–I, Propagation Zéro Double Saisie & Socle Commun', () => {
  beforeEach(() => {
    vi.spyOn(api, 'put').mockResolvedValue({});
    vi.spyOn(api, 'post').mockResolvedValue({});
  });

  it('propagates all 4 zero-double-entry chains and calculates Saving, TTC, Net à Payer & Coût de Revient', () => {
    const obj = makeFullWorkflowObjective();

    // Fill upstream data across Demande, Décision, Contractualisation, Logistique, Finance, Clôture
    obj.blocks[0].tasks[0].stepData = {
      daNumber: 'DA-2026-777',
      requesterSiteId: 's_usine_sba',
      costCenter: 'Production',
      needOrigin: 'CAPEX',
      urgencyLevel: 'Prioritaire',
      specifications: 'Résine époxy grade A — 25 tonnes',
      requestedQty: 25,
      requestedUnit: 'Tonne',
      estimatedBudgetHT: 50000,
      currency: 'EUR',
      desiredNeedDate: '2027-01-15'
    };
    obj.blocks[3].tasks[0].stepData = {
      selectedSupplierName: 'ChemEurope GmbH',
      supplierCountry: 'Allemagne',
      selectedAmountHT: 45000,
      currency: 'EUR',
      promisedDeliveryDays: 20,
      negotiatedPaymentTerms: 'LC à vue'
    };
    obj.blocks[4].tasks[0].stepData = {
      contractDocType: 'Bon de Commande (BC)',
      poOrContractNumber: 'PO-ODOO-2026-901',
      issueDate: '2026-12-23',
      expectedDeliveryDate: '2027-01-12',
      retentionGuaranteePct: 5,
      supplierAckReceived: true,
      supplierAckDate: '2026-12-24'
    };
    obj.blocks[6].tasks[0].stepData = {
      transportMode: 'Maritime (Conteneur)',
      carrierOrForwarder: 'CMA CGM / Transitaire Oran',
      blOrAwbNumber: 'BL-MAR-88412',
      loadingPort: 'Valence',
      arrivalPort: 'Oran',
      etaDate: '2027-01-10',
      actualReceptionDate: '2027-01-13',
      d10Number: 'D10-2027-00412',
      baeDate: '2027-01-12',
      physicalConformity: 'Conforme'
    };
    obj.blocks[7].tasks[0].stepData = {
      domiciliationBank: 'BEA',
      domiciliationNumber: 'DOM-2026-552',
      domiciliationDate: '2026-12-26',
      lcRemdocSwiftRef: 'MT700-BEA-991',
      finalInvoiceNumber: 'INV-CE-2027-01',
      invoiceDate: '2027-01-05',
      tvaAmount: 0,
      stampDutyAmount: 500,
      withholdingTaxAmount: 1000,
      threeWayMatchValidated: true,
      paymentExecutionDate: '2027-01-16'
    };
    obj.blocks[8].tasks[0].stepData = {
      fobValue: 45000,
      freightCost: 3000,
      insuranceCost: 500,
      appliedFxRate: 145,
      customsDutiesDZD: 750000,
      transitFeesDZD: 120000,
      localTransportDZD: 45000,
      bankClearanceDepositDate: '2027-01-19',
      erpAssetQrCode: 'PUMA/002576',
      supplierQualityRating: 5
    };

    const result = hydrateAndPropagateObjective(obj);
    const stepById = (id: string) => result.workflow.find((s) => s.id === id)!.stepData!;

    // Chain 1: Demande -> Approbation -> Sourcing
    expect(stepById('st_approb').requesterSiteId).toBe('s_usine_sba');
    expect(stepById('st_approb').costCenter).toBe('Production');
    expect(stepById('st_approb').requestedQty).toBe(25);
    expect(stepById('st_approb').approvedBudgetHT).toBe(50000);
    expect(stepById('st_sourcing').specifications).toBe('Résine époxy grade A — 25 tonnes');
    expect(stepById('st_sourcing').estimatedBudgetHT).toBe(50000);

    // Chain 2: Décision -> Contractualisation -> Finance + Saving
    expect(stepById('st_decision').computedSaving).toBe(5000);
    expect(stepById('st_contrat').selectedSupplierName).toBe('ChemEurope GmbH');
    expect(stepById('st_contrat').committedAmountHT).toBe(45000);
    expect(stepById('st_fin').selectedSupplierName).toBe('ChemEurope GmbH');
    expect(stepById('st_fin').settlementMode).toBe('LC');
    expect(stepById('st_fin').amountHT).toBe(45000);

    // Chain 3: Contractualisation -> Logistique -> Finance
    expect(stepById('st_log').poOrContractNumber).toBe('PO-ODOO-2026-901');
    expect(stepById('st_log').expectedDeliveryDate).toBe('2027-01-12');
    expect(stepById('st_fin').poOrContractNumber).toBe('PO-ODOO-2026-901');
    expect(stepById('st_fin').retentionGuaranteePct).toBe(5);
    expect(stepById('st_fin').retentionGuaranteeAmount).toBe(2250);
    expect(stepById('st_fin').amountTTC).toBe(45500);
    expect(stepById('st_fin').netPayableAmount).toBe(42250);

    // Chain 4: Logistique -> Clôture + Coût de revient DZD
    expect(stepById('st_cloture').d10Number).toBe('D10-2027-00412');
    expect(stepById('st_cloture').actualReceptionDate).toBe('2027-01-13');
    expect(stepById('st_cloture').physicalConformity).toBe('Conforme');
    expect(stepById('st_cloture').totalLandedCostDZD).toBe(Math.round(48500 * 145) + 750000 + 120000 + 45000);

    // Root Objective sync
    expect(result.supplierName).toBe('ChemEurope GmbH');
    expect(result.quoteAmount).toBe(45000);
    expect(result.supplierRating).toBe(5);
    expect(result.comexData?.d10Number).toBe('D10-2027-00412');
    expect(result.threeWayMatch?.poNumber).toBe('PO-ODOO-2026-901');
  });

  it('enforces conditional business rules, normalized attachments, and field-level audit diffs', () => {
    const obj = makeFullWorkflowObjective();
    const nowMs = new Date('2026-12-22T12:00:00.000Z').getTime();

    // Demande: Critique without justification + past date -> invalid & alert
    const demandeStep = obj.blocks[0].tasks[0];
    demandeStep.stepData = {
      daNumber: 'DA-1',
      requesterSiteId: 's_usine_sba',
      costCenter: 'Maintenance',
      needOrigin: 'Panne / Arrêt ligne',
      urgencyLevel: 'Critique (Fast-Track)',
      specifications: 'Moteur 55kW',
      requestedQty: 1,
      requestedUnit: 'Unité',
      estimatedBudgetHT: 350000,
      currency: 'DZD',
      desiredNeedDate: '2026-12-01'
    };
    const demCheck = validateStepFormForCompletion(demandeStep, obj, [], { nowMs });
    expect(demCheck.valid).toBe(false);
    expect(demCheck.missingFields.some((m) => m.includes("Justification d'urgence"))).toBe(true);
    expect(demCheck.alerts.some((a) => a.includes('antérieure à la date du jour'))).toBe(true);

    // Sourcing: < 3 offers without waiver -> visual alert
    const srcStep = obj.blocks[2].tasks[0];
    srcStep.stepData = {
      consultationType: 'Consultation restreinte (3 devis)',
      rfqSentDate: '2026-12-22',
      offerDeadlineDate: '2026-12-23',
      consultedSuppliers: [{ id: '1', name: 'F1', contact: 'a@b.dz', status: 'A répondu' }],
      offersReceivedCount: 1
    };
    const srcCheck = validateStepFormForCompletion(srcStep, obj, [], { nowMs });
    expect(srcCheck.alerts.some((a) => a.includes('1/3 offres reçues'))).toBe(true);
    expect(srcCheck.warnings.some((w) => w.includes('Rappel J-1'))).toBe(true);

    // Conformité: invalid HS code + J-30 expiry alert
    const confStep = obj.blocks[5].tasks[0];
    confStep.stepData = {
      hsCode: '123',
      incoterm: 'FOB',
      goodsOriginCountry: 'Espagne',
      preAuthRequired: true,
      legalExpiryDate: '2027-01-05'
    };
    const confCheck = validateStepFormForCompletion(confStep, obj, [], { nowMs });
    expect(confCheck.valid).toBe(false);
    expect(confCheck.missingFields.some((m) => m.includes('Code HS'))).toBe(true);
    expect(confCheck.missingFields.some((m) => m.includes('N° Licence'))).toBe(true);
    expect(confCheck.alerts.some((a) => a.includes('Alerte J-30'))).toBe(true);

    // Normalized attachment naming & format allowlist
    expect(isAllowedAttachmentFile('devis_final.pdf')).toBe(true);
    expect(isAllowedAttachmentFile('tableau.xlsx')).toBe(true);
    expect(isAllowedAttachmentFile('photo.png')).toBe(true);
    expect(isAllowedAttachmentFile('script.exe')).toBe(false);
    const normName = buildNormalizedAttachmentName('Facture Proforma #1.pdf', 'PROFORMA', 'DA-2026-777', 'Sourcing');
    expect(normName).toMatch(/^DA-2026-777_SOURCING_PROFORMA_\d{8}_facture-proforma-1\.pdf$/);

    // Field-level audit diffs
    const updated = { ...obj, supplierName: 'Nouveau Fournisseur SA' };
    const diffs = buildFieldDiffAuditEntries(obj, updated, { id: 'u_admin', name: 'Admin PUMA' });
    expect(diffs.some((d) => d.action === 'MODIFICATION_CHAMP' && d.newValue === 'Nouveau Fournisseur SA')).toBe(true);
  });

  it('renders OperationalUnitForm inside XL modal, timestamps checked micro-steps, and filters OperationalUnitsSettings to 9 categories', async () => {
    const obj = makeFullWorkflowObjective();
    obj.blocks[0].tasks[0].microSteps = [
      { id: 'ms_t_1', title: 'Vérifier stock ERP', isCompleted: false }
    ];

    useStore.setState({
      currentUser: {
        id: 'u_admin',
        name: 'Admin PUMA',
        email: 'admin@grupopuma-dz.com',
        role: 'Admin',
        department: 'Achat'
      },
      users: [
        {
          id: 'u_admin',
          name: 'Admin PUMA',
          email: 'admin@grupopuma-dz.com',
          role: 'Admin',
          department: 'Achat'
        }
      ],
      sites: [
        {
          id: 's_usine_sba',
          name: 'Usine Sidi Bel Abbès',
          type: 'Usine',
          location: { lat: 35.19, lng: -0.63 },
          managerId: 'u_admin'
        }
      ],
      objectives: [obj],
      taskConfigurations: [
        {
          id: 'tc_legacy_archived',
          title: 'Ancienne unité archivée',
          category: 'Demande',
          type: 'Analyse',
          defaultSlaHours: 4,
          defaultMicroSteps: [],
          isArchived: true,
          legacy: true
        },
        {
          id: 'tc_fin_active',
          title: 'Contrôle Facture (3-Way Match) & Paiement',
          category: 'Finance',
          type: 'Finance',
          defaultSlaHours: 48,
          requireNote: true,
          defaultMicroSteps: ['Rapprochement 3 voies', 'Planifier règlement'],
          isArchived: false
        }
      ],
      isInitialDataLoading: false
    });

    const { getByTestId, unmount } = render(
      <MemoryRouter>
        <OperationDetailsModal taskId={obj.id} isOpen onClose={() => {}} />
      </MemoryRouter>
    );

    const backdrop = getByTestId('operation-xl-modal-backdrop');
    const modal = within(backdrop);

    // Template code displayed in XL header
    expect(modal.getAllByText('CMX-IMP-07').length).toBeGreaterThanOrEqual(1);

    // Dynamic Category A (Demande) form is auto-rendered for active Demande step
    expect(modal.getByTestId('operational-unit-form-demande')).toBeInTheDocument();

    // Clicking micro-step stamps completedAt and completedBy
    fireEvent.click(modal.getByRole('button', { name: /Vérifier stock ERP/i }));
    await vi.waitFor(() => {
      const updatedObj = useStore.getState().objectives.find((o) => o.id === obj.id);
      const ms = updatedObj?.blocks[0].tasks[0].microSteps[0];
      expect(ms?.isCompleted).toBe(true);
      expect(ms?.completedAt).toBeTruthy();
      expect(ms?.completedBy).toBe('Admin PUMA');
    });

    unmount();

    // OperationalUnitsSettings hides archived legacy units and exposes Finance type + 9 canonical categories
    const settingsRender = render(
      <MemoryRouter>
        <OperationalUnitsSettings canCreate canEdit canDelete />
      </MemoryRouter>
    );
    expect(settingsRender.queryByText('Ancienne unité archivée')).toBeNull();
    expect(settingsRender.getByText('Contrôle Facture (3-Way Match) & Paiement')).toBeInTheDocument();
    const typeFilter = settingsRender.getByLabelText('Filtrer par type métier') as HTMLSelectElement;
    expect(Array.from(typeFilter.options).some((o) => o.value === 'Finance')).toBe(true);
    const catFilter = settingsRender.getByLabelText('Filtrer par catégorie') as HTMLSelectElement;
    // "Toutes catégories" + 9 canonical categories = 10 options
    expect(catFilter.options.length).toBe(10);
    settingsRender.unmount();
  });
});
