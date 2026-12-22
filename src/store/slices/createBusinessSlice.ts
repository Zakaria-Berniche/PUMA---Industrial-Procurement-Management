import { StateCreator } from 'zustand';
import type {
  BudgetEnvelope,
  BudgetMatchConfig,
  BusinessRulesConfig,
  ComexConfig,
  ErpConnectorPublicConfig,
  ErpSyncLog,
  FrameworkContract,
  InterimDelegation,
  NeedRequest,
  Objective,
  Supplier,
  SupplierGovernanceConfig
} from '../../types';
import { api } from '../../lib/api';
import {
  DEFAULT_BUDGET_MATCH_CLIENT,
  DEFAULT_BUSINESS_RULES_CLIENT,
  DEFAULT_COMEX_CONFIG_CLIENT,
  DEFAULT_SUPPLIER_GOVERNANCE_CLIENT,
  resolveBudgetMatchClient,
  resolveBusinessRulesClient,
  resolveComexConfigClient,
  resolveSupplierGovernanceClient
} from '../../lib/businessLogic';

export interface ErpStatusSummary {
  enabled: boolean;
  provider: 'odoo' | 'webhook' | 'csv';
  autoPushOnBcStep: boolean;
  lastSyncAt?: string;
  lastSyncStatus?: 'ok' | 'error' | 'never';
}

export interface BusinessSlice {
  businessRulesConfig: BusinessRulesConfig;
  supplierGovernanceConfig: SupplierGovernanceConfig;
  comexConfig: ComexConfig;
  budgetMatchConfig: BudgetMatchConfig;
  erpStatus: ErpStatusSummary;

  suppliers: Supplier[];
  budgets: BudgetEnvelope[];
  frameworkContracts: FrameworkContract[];
  needRequests: NeedRequest[];
  delegations: InterimDelegation[];

  updateBusinessRulesConfig: (cfg: BusinessRulesConfig) => Promise<{ ok: boolean; error?: string }>;
  updateSupplierGovernanceConfig: (cfg: SupplierGovernanceConfig) => Promise<{ ok: boolean; error?: string }>;
  updateComexConfig: (cfg: ComexConfig) => Promise<{ ok: boolean; error?: string }>;
  updateBudgetMatchConfig: (cfg: BudgetMatchConfig) => Promise<{ ok: boolean; error?: string }>;

  addSupplier: (supplier: Supplier) => Promise<{ ok: boolean; error?: string }>;
  updateSupplier: (supplier: Supplier) => Promise<{ ok: boolean; error?: string }>;
  deleteSupplier: (id: string) => Promise<{ ok: boolean; error?: string }>;

  addBudget: (budget: BudgetEnvelope) => Promise<{ ok: boolean; error?: string }>;
  updateBudget: (budget: BudgetEnvelope) => Promise<{ ok: boolean; error?: string }>;
  deleteBudget: (id: string) => Promise<{ ok: boolean; error?: string }>;

  addFrameworkContract: (contract: FrameworkContract) => Promise<{ ok: boolean; error?: string }>;
  updateFrameworkContract: (contract: FrameworkContract) => Promise<{ ok: boolean; error?: string }>;
  deleteFrameworkContract: (id: string) => Promise<{ ok: boolean; error?: string }>;

  addDelegation: (delegation: InterimDelegation) => Promise<{ ok: boolean; error?: string }>;
  updateDelegation: (delegation: InterimDelegation) => Promise<{ ok: boolean; error?: string }>;
  deleteDelegation: (id: string) => Promise<{ ok: boolean; error?: string }>;

  addNeedRequest: (
    request: Omit<NeedRequest, 'id' | 'reference' | 'requesterId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => Promise<{ ok: boolean; item?: NeedRequest; error?: string }>;
  updateNeedRequest: (id: string, patch: Partial<NeedRequest>) => Promise<{ ok: boolean; error?: string }>;
  deleteNeedRequest: (id: string) => Promise<{ ok: boolean; error?: string }>;

  pushObjectiveToErp: (taskId: string) => Promise<{ ok: boolean; message?: string; externalRef?: string }>;
  runBusinessScheduler: (forceDigest?: boolean) => Promise<{ ok: boolean; summary?: Record<string, number>; error?: string }>;
  fetchAdminErpConfig: () => Promise<{ config: ErpConnectorPublicConfig; logs: ErpSyncLog[] } | null>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createBusinessSlice: StateCreator<BusinessSlice & any, [], [], BusinessSlice> = (set, get) => ({
  businessRulesConfig: { ...DEFAULT_BUSINESS_RULES_CLIENT },
  supplierGovernanceConfig: { ...DEFAULT_SUPPLIER_GOVERNANCE_CLIENT },
  comexConfig: { ...DEFAULT_COMEX_CONFIG_CLIENT },
  budgetMatchConfig: { ...DEFAULT_BUDGET_MATCH_CLIENT },
  erpStatus: { enabled: false, provider: 'odoo', autoPushOnBcStep: false, lastSyncStatus: 'never' },

  suppliers: [],
  budgets: [],
  frameworkContracts: [],
  needRequests: [],
  delegations: [],

  updateBusinessRulesConfig: async (cfg) => {
    const prev = get().businessRulesConfig;
    const resolved = resolveBusinessRulesClient(cfg);
    set({ businessRulesConfig: resolved });
    try {
      const saved = await api.put<BusinessRulesConfig>('/settings/business_rules_config', resolved);
      set({ businessRulesConfig: resolveBusinessRulesClient(saved) });
      return { ok: true };
    } catch (err) {
      set({ businessRulesConfig: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur sauvegarde gouvernance DoA & SLA' };
    }
  },

  updateSupplierGovernanceConfig: async (cfg) => {
    const prev = get().supplierGovernanceConfig;
    const resolved = resolveSupplierGovernanceClient(cfg);
    set({ supplierGovernanceConfig: resolved });
    try {
      const saved = await api.put<SupplierGovernanceConfig>('/settings/supplier_governance_config', resolved);
      set({ supplierGovernanceConfig: resolveSupplierGovernanceClient(saved) });
      return { ok: true };
    } catch (err) {
      set({ supplierGovernanceConfig: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur sauvegarde règles fournisseurs' };
    }
  },

  updateComexConfig: async (cfg) => {
    const prev = get().comexConfig;
    const resolved = resolveComexConfigClient(cfg);
    set({ comexConfig: resolved });
    try {
      const saved = await api.put<ComexConfig>('/settings/comex_config', resolved);
      set({ comexConfig: resolveComexConfigClient(saved) });
      return { ok: true };
    } catch (err) {
      set({ comexConfig: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur sauvegarde configuration COMEX' };
    }
  },

  updateBudgetMatchConfig: async (cfg) => {
    const prev = get().budgetMatchConfig;
    const resolved = resolveBudgetMatchClient(cfg);
    set({ budgetMatchConfig: resolved });
    try {
      const saved = await api.put<BudgetMatchConfig>('/settings/budget_match_config', resolved);
      set({ budgetMatchConfig: resolveBudgetMatchClient(saved) });
      return { ok: true };
    } catch (err) {
      set({ budgetMatchConfig: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur sauvegarde règles budgets & 3-Way Match' };
    }
  },

  addSupplier: async (supplier) => {
    const prev = get().suppliers;
    set({ suppliers: [...prev, supplier] });
    try {
      const saved = await api.post<Supplier>('/suppliers', supplier);
      set((s: BusinessSlice) => ({
        suppliers: s.suppliers.map((item) => (item.id === supplier.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ suppliers: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur ajout fournisseur' };
    }
  },

  updateSupplier: async (supplier) => {
    const prev = get().suppliers;
    set({ suppliers: prev.map((s: Supplier) => (s.id === supplier.id ? supplier : s)) });
    try {
      const saved = await api.put<Supplier>(`/suppliers/${supplier.id}`, supplier);
      set((s: BusinessSlice) => ({
        suppliers: s.suppliers.map((item) => (item.id === saved.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ suppliers: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour fournisseur' };
    }
  },

  deleteSupplier: async (id) => {
    const prev = get().suppliers;
    set({ suppliers: prev.filter((s: Supplier) => s.id !== id) });
    try {
      await api.delete(`/suppliers/${id}`);
      return { ok: true };
    } catch (err) {
      set({ suppliers: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur suppression fournisseur' };
    }
  },

  addBudget: async (budget) => {
    const prev = get().budgets;
    set({ budgets: [...prev, budget] });
    try {
      const saved = await api.post<BudgetEnvelope>('/budgets', budget);
      set((s: BusinessSlice) => ({
        budgets: s.budgets.map((item) => (item.id === budget.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ budgets: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur création enveloppe budgétaire' };
    }
  },

  updateBudget: async (budget) => {
    const prev = get().budgets;
    set({ budgets: prev.map((b: BudgetEnvelope) => (b.id === budget.id ? budget : b)) });
    try {
      const saved = await api.put<BudgetEnvelope>(`/budgets/${budget.id}`, budget);
      set((s: BusinessSlice) => ({
        budgets: s.budgets.map((item) => (item.id === saved.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ budgets: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour enveloppe budgétaire' };
    }
  },

  deleteBudget: async (id) => {
    const prev = get().budgets;
    set({ budgets: prev.filter((b: BudgetEnvelope) => b.id !== id) });
    try {
      await api.delete(`/budgets/${id}`);
      return { ok: true };
    } catch (err) {
      set({ budgets: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur suppression enveloppe budgétaire' };
    }
  },

  addFrameworkContract: async (contract) => {
    const prev = get().frameworkContracts;
    set({ frameworkContracts: [...prev, contract] });
    try {
      const saved = await api.post<FrameworkContract>('/framework_contracts', contract);
      set((s: BusinessSlice) => ({
        frameworkContracts: s.frameworkContracts.map((item) => (item.id === contract.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ frameworkContracts: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur création contrat-cadre' };
    }
  },

  updateFrameworkContract: async (contract) => {
    const prev = get().frameworkContracts;
    set({ frameworkContracts: prev.map((c: FrameworkContract) => (c.id === contract.id ? contract : c)) });
    try {
      const saved = await api.put<FrameworkContract>(`/framework_contracts/${contract.id}`, contract);
      set((s: BusinessSlice) => ({
        frameworkContracts: s.frameworkContracts.map((item) => (item.id === saved.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ frameworkContracts: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour contrat-cadre' };
    }
  },

  deleteFrameworkContract: async (id) => {
    const prev = get().frameworkContracts;
    set({ frameworkContracts: prev.filter((c: FrameworkContract) => c.id !== id) });
    try {
      await api.delete(`/framework_contracts/${id}`);
      return { ok: true };
    } catch (err) {
      set({ frameworkContracts: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur suppression contrat-cadre' };
    }
  },

  addDelegation: async (delegation) => {
    const prev = get().delegations;
    set({ delegations: [...prev, delegation] });
    try {
      const saved = await api.post<InterimDelegation>('/delegations', delegation);
      set((s: BusinessSlice) => ({
        delegations: s.delegations.map((item) => (item.id === delegation.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ delegations: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur création délégation intérim' };
    }
  },

  updateDelegation: async (delegation) => {
    const prev = get().delegations;
    set({ delegations: prev.map((d: InterimDelegation) => (d.id === delegation.id ? delegation : d)) });
    try {
      const saved = await api.put<InterimDelegation>(`/delegations/${delegation.id}`, delegation);
      set((s: BusinessSlice) => ({
        delegations: s.delegations.map((item) => (item.id === saved.id ? saved : item))
      }));
      return { ok: true };
    } catch (err) {
      set({ delegations: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour délégation intérim' };
    }
  },

  deleteDelegation: async (id) => {
    const prev = get().delegations;
    set({ delegations: prev.filter((d: InterimDelegation) => d.id !== id) });
    try {
      await api.delete(`/delegations/${id}`);
      return { ok: true };
    } catch (err) {
      set({ delegations: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur suppression délégation intérim' };
    }
  },

  addNeedRequest: async (request) => {
    try {
      const created = await api.post<NeedRequest>('/need_requests', request);
      set((s: BusinessSlice) => ({
        needRequests: [created, ...s.needRequests.filter((nr) => nr.id !== created.id)]
      }));
      return { ok: true, item: created };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur soumission demande de besoin' };
    }
  },

  updateNeedRequest: async (id, patch) => {
    const prev = get().needRequests;
    set({ needRequests: prev.map((nr: NeedRequest) => (nr.id === id ? { ...nr, ...patch } : nr)) });
    try {
      const saved = await api.put<NeedRequest>(`/need_requests/${id}`, patch);
      set((s: BusinessSlice) => ({
        needRequests: s.needRequests.map((nr) => (nr.id === saved.id ? saved : nr))
      }));
      return { ok: true };
    } catch (err) {
      set({ needRequests: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour demande' };
    }
  },

  deleteNeedRequest: async (id) => {
    const prev = get().needRequests;
    set({ needRequests: prev.filter((nr: NeedRequest) => nr.id !== id) });
    try {
      await api.delete(`/need_requests/${id}`);
      return { ok: true };
    } catch (err) {
      set({ needRequests: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur suppression demande' };
    }
  },

  pushObjectiveToErp: async (taskId) => {
    try {
      const res = await api.post<{ ok: boolean; externalRef: string; message: string; task?: Objective }>(
        `/erp/push/${taskId}`,
        {}
      );
      if (res.task) {
        set((s: { objectives: Objective[] }) => ({
          objectives: s.objectives.map((o) => (o.id === res.task!.id ? res.task! : o))
        }));
      }
      return { ok: res.ok, message: res.message, externalRef: res.externalRef };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : 'Erreur synchronisation ERP' };
    }
  },

  runBusinessScheduler: async (forceDigest = false) => {
    try {
      const res = await api.post<{ ok: boolean; summary: Record<string, number> }>('/business/scheduler/run', {
        forceDigest
      });
      return { ok: res.ok, summary: res.summary };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur exécution Smart Watcher' };
    }
  },

  fetchAdminErpConfig: async () => {
    try {
      return await api.get<{ config: ErpConnectorPublicConfig; logs: ErpSyncLog[] }>('/admin/config/erp');
    } catch {
      return null;
    }
  }
});
