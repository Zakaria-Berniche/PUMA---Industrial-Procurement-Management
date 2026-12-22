import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { WorkflowSettingsPage } from '../pages/WorkflowSettingsPage';
import { Settings } from '../pages/Settings';
import { useStore } from '../store/useStore';
import {
  computeBudgetConsumption,
  computeComexLandedCost,
  computeObjectiveSavings,
  computeSupplierMetrics,
  DEFAULT_BUDGET_MATCH_CLIENT,
  DEFAULT_BUSINESS_RULES_CLIENT,
  DEFAULT_COMEX_CONFIG_CLIENT,
  DEFAULT_SUPPLIER_GOVERNANCE_CLIENT,
  evaluateComexDemurrage,
  evaluateThreeQuotesCompliance,
  evaluateThreeWayMatchVariance,
  injectDoaStepsIntoBlocks
} from '../lib/businessLogic';
import type { BudgetEnvelope, Objective, Supplier, User } from '../types';

const ADMIN_USER: User = {
  id: 'u_admin_test',
  name: 'Admin PUMA',
  email: 'admin@grupopuma-dz.com',
  role: 'Admin',
  department: 'IT',
  isActive: true
};

describe('Lots A, B, C — Business Logic & Dedicated Configurable Settings UI', () => {
  beforeEach(() => {
    useStore.setState({
      currentUser: ADMIN_USER,
      isAuthenticated: true,
      effectivePermissions: null,
      users: [ADMIN_USER],
      sites: [{ id: 's1', name: 'Usine Bouira', location: { lat: 36.3, lng: 3.9 }, type: 'Usine', managerId: 'u_admin_test' }],
      objectives: [],
      suppliers: [],
      budgets: [],
      frameworkContracts: [],
      delegations: [],
      needRequests: [],
      businessRulesConfig: { ...DEFAULT_BUSINESS_RULES_CLIENT },
      supplierGovernanceConfig: { ...DEFAULT_SUPPLIER_GOVERNANCE_CLIENT },
      comexConfig: { ...DEFAULT_COMEX_CONFIG_CLIENT },
      budgetMatchConfig: { ...DEFAULT_BUDGET_MATCH_CLIENT }
    });
  });

  it('evaluates DoA tier injection, 3-quotes compliance, savings, supplier scoring, COMEX landed cost & 3-Way Match', () => {
    // 1. DoA injection for 4,000,000 DZD injects Tier 3 DG Approval
    const injected = injectDoaStepsIntoBlocks([], 4_000_000, 'ACHATS LOCAUX', DEFAULT_BUSINESS_RULES_CLIENT);
    expect(injected.flatMap((b) => b.tasks).some((t) => t.title.includes('DoA Palier 3'))).toBe(true);

    // 2. 3-Quotes & Savings
    const mockObj: Objective = {
      id: 'obj_1',
      title: 'Achat compresseur',
      description: 'Test',
      siteId: 's1',
      department: 'Achat',
      assigneeId: 'u_admin_test',
      managerId: 'u_admin_test',
      priority: 'Normale',
      status: 'En cours',
      type: 'Achat Standard',
      healthStatus: 'Stable',
      riskScore: 0,
      riskLevel: 'Faible',
      complexityScore: 'Simple',
      startDate: '2026-01-01',
      dueDate: '2026-01-10',
      createdAt: '2026-01-01',
      blocks: [],
      workflow: [],
      supplierId: 'sup_1',
      supplierName: 'Atlas Ind',
      initialEstimateAmount: 1_000_000,
      quoteAmount: 850_000,
      currency: 'DZD',
      budgetCategory: 'OPEX',
      customFields: {},
      comments: [],
      auditLog: [],
      attachments: [],
      dependencies: []
    };

    const qFail = evaluateThreeQuotesCompliance(mockObj, [], DEFAULT_BUSINESS_RULES_CLIENT, DEFAULT_COMEX_CONFIG_CLIENT);
    expect(qFail.applicable).toBe(true);
    expect(qFail.compliant).toBe(false);

    const qWaived = evaluateThreeQuotesCompliance(
      { ...mockObj, waiver: { enabled: true, reason: 'Fournisseur unique' } },
      [],
      DEFAULT_BUSINESS_RULES_CLIENT,
      DEFAULT_COMEX_CONFIG_CLIENT
    );
    expect(qWaived.compliant).toBe(true);

    const sav = computeObjectiveSavings(mockObj, DEFAULT_COMEX_CONFIG_CLIENT);
    expect(sav.savingsDZD).toBe(150_000);
    expect(sav.savingsPct).toBe(15);

    // 3. Supplier scoring & KYC
    const sup: Supplier = {
      id: 'sup_1',
      name: 'Atlas Ind',
      category: 'Maintenance & Pièces',
      isForeign: false,
      status: 'Agréé',
      siteIds: ['s1'],
      kycDocs: [{ docType: 'CNAS', expiresAt: '2020-01-01', verified: true }],
      manualQualityScore: 90,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01'
    };
    const supMetrics = computeSupplierMetrics(sup, [mockObj], DEFAULT_SUPPLIER_GOVERNANCE_CLIENT, DEFAULT_COMEX_CONFIG_CLIENT);
    expect(supMetrics.score).toBeGreaterThanOrEqual(85);
    expect(supMetrics.expiredKycDocs).toContain('CNAS');

    // 4. COMEX Demurrage & Landed Cost
    const arrival10dAgo = new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10);
    const dem = evaluateComexDemurrage({ portArrivalDate: arrival10dAgo, freePortDays: 7 }, DEFAULT_COMEX_CONFIG_CLIENT);
    expect(dem.level).toBe('critical');
    expect(dem.overdueDays).toBeGreaterThanOrEqual(2);

    const lc = computeComexLandedCost(
      { landedCost: { fobAmount: 10000, freightAmount: 1000, currency: 'EUR', fxRate: 145, customsDutyPct: 15, transitFeesDZD: 100000 } },
      DEFAULT_COMEX_CONFIG_CLIENT
    );
    expect(lc.cifDZD).toBeGreaterThan(1_500_000);
    expect(lc.totalLandedCostDZD).toBeGreaterThan(lc.cifDZD);

    // 5. Budget & 3-Way Match Variance
    const env: BudgetEnvelope = {
      id: 'b1',
      siteId: 's1',
      department: 'Achat',
      fiscalYear: 2026,
      category: 'OPEX',
      allocatedAmountDZD: 1_000_000,
      updatedAt: '2026-01-01'
    };
    const bStats = computeBudgetConsumption(env, [mockObj], DEFAULT_COMEX_CONFIG_CLIENT);
    expect(bStats.committedDZD).toBe(850_000);
    expect(bStats.availableDZD).toBe(150_000);

    const matchAlert = evaluateThreeWayMatchVariance(
      { poAmount: 100_000, invoiceAmount: 108_000, status: 'En attente' },
      DEFAULT_BUDGET_MATCH_CLIENT
    );
    expect(matchAlert.hasPriceAlert).toBe(true);
    expect(matchAlert.computedStatus).toBe('Écart détecté');
  });

  it('exposes all 4 new business settings sections in Module B and ERP Connector in Module A with XL Modals (zero side drawers)', () => {
    const viewB = render(
      <MemoryRouter initialEntries={['/workflow-settings?section=governance-doa']}>
        <WorkflowSettingsPage />
      </MemoryRouter>
    );

    const navB = viewB.getByLabelText(/Sections des réglages métier/i);
    expect(within(navB).getByText('DoA, 3 Devis, SLA & Intérim')).toBeInTheDocument();
    expect(within(navB).getByText('Fournisseurs & KYC')).toBeInTheDocument();
    expect(within(navB).getByText('Configuration COMEX')).toBeInTheDocument();
    expect(within(navB).getByText('Budgets, Contrats & 3-Way')).toBeInTheDocument();

    // Open Interim Delegation Modal and verify XL backdrop scrim & zero slide-over
    fireEvent.click(viewB.getByRole('button', { name: /Nouvelle délégation/i }));
    const delegDialog = viewB.getByRole('dialog');
    expect(delegDialog.className).toContain('liquid-scrim');
    expect(delegDialog.innerHTML).not.toContain('slide-in-from-right');
    fireEvent.keyDown(window, { key: 'Escape' });

    // Switch to Suppliers & KYC and open XL Modal
    fireEvent.click(within(navB).getByText('Fournisseurs & KYC'));
    fireEvent.click(viewB.getByRole('button', { name: /Nouveau fournisseur/i }));
    const supDialog = viewB.getByRole('dialog');
    expect(supDialog.className).toContain('liquid-scrim');
    expect(supDialog.innerHTML).toContain('max-w-7xl');
    fireEvent.keyDown(window, { key: 'Escape' });

    // Switch to COMEX Config & Budgets/Contracts
    fireEvent.click(within(navB).getByText('Configuration COMEX'));
    expect(viewB.getByText(/Liasse Documentaire COMEX/i)).toBeInTheDocument();

    fireEvent.click(within(navB).getByText('Budgets, Contrats & 3-Way'));
    expect(viewB.getByText(/Règles de Contrôle Budgétaire, 3-Way Match & Retenues/i)).toBeInTheDocument();
    viewB.unmount();

    // Module A Admin panel shows ERP Connector under infrastructure
    const viewA = render(
      <MemoryRouter initialEntries={['/settings?section=erp-connector']}>
        <Settings />
      </MemoryRouter>
    );
    const navA = viewA.getByLabelText(/Sections des réglages de l’application/i);
    expect(within(navA).getByText('Connecteur ERP (Odoo)')).toBeInTheDocument();
    viewA.unmount();
  });
});
