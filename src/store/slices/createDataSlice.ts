import { StateCreator } from 'zustand';
import {
  User,
  Site,
  WorkflowTemplate,
  TaskConfiguration,
  FunctionalBlock,
  GlobalRules,
  ReportConfig,
  InputGovernanceConfig
} from '../../types';
import { api } from '../../lib/api';
import { DEFAULT_INPUT_GOVERNANCE, resolveInputGovernanceConfig } from '../../lib/textNormalization';

export interface CompanyInfo {
  name: string;
  sector: string;
  logo: string | null;
}

export interface SelfProfilePatch {
  phone?: string;
  position?: string;
  avatar?: string;
  notificationPreferences?: User['notificationPreferences'];
  dashboardWidgetOrder?: string[];
}

export interface DataSlice {
  users: User[];
  sites: Site[];
  workflowTemplates: WorkflowTemplate[];
  taskConfigurations: TaskConfiguration[];
  functionalBlocks: FunctionalBlock[];
  globalRules: GlobalRules;
  reportConfig: ReportConfig;
  companyInfo: CompanyInfo;
  inputGovernance: InputGovernanceConfig;
  searchQuery: string;
  isLearningMode: boolean;
  dashboardWidgetOrder: string[];

  setSearchQuery: (query: string) => void;
  toggleLearningMode: () => void;
  setDashboardWidgetOrder: (order: string[]) => Promise<void>;

  addUser: (user: User & { password: string }) => Promise<{ ok: boolean; error?: string }>;
  updateUser: (user: User) => Promise<{ ok: boolean; error?: string }>;
  updateSelfProfile: (patch: SelfProfilePatch) => Promise<{ ok: boolean; error?: string }>;
  resetUserPassword: (userId: string, newPassword: string) => Promise<{ ok: boolean; error?: string }>;
  deleteUser: (userId: string) => Promise<{ ok: boolean; error?: string }>;

  addSite: (site: Site) => Promise<void>;
  updateSite: (site: Site) => Promise<void>;
  deleteSite: (siteId: string) => Promise<void>;
  restoreSite: (siteId: string) => Promise<void>;

  addWorkflowTemplate: (template: WorkflowTemplate) => Promise<{ ok: boolean; error?: string }>;
  updateWorkflowTemplate: (template: WorkflowTemplate) => Promise<{ ok: boolean; error?: string }>;
  deleteWorkflowTemplate: (templateId: string) => Promise<{ ok: boolean; error?: string }>;

  addTaskConfiguration: (config: TaskConfiguration) => Promise<{ ok: boolean; error?: string }>;
  updateTaskConfiguration: (config: TaskConfiguration) => Promise<{ ok: boolean; error?: string }>;
  deleteTaskConfiguration: (configId: string) => Promise<{ ok: boolean; error?: string }>;

  updateGlobalRules: (rules: GlobalRules) => Promise<void>;
  updateReportConfig: (config: ReportConfig) => Promise<void>;
  updateCompanyInfo: (info: CompanyInfo) => Promise<{ ok: boolean; error?: string }>;
  updateInputGovernance: (config: InputGovernanceConfig) => Promise<{ ok: boolean; error?: string }>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const createDataSlice: StateCreator<DataSlice & any, [], [], DataSlice> = (set, get) => ({
  users: [],
  sites: [],
  workflowTemplates: [],
  taskConfigurations: [],
  functionalBlocks: [
    {
      id: 'fb_analyse',
      name: 'Analyse besoin',
      description: 'Analyse de la demande et spécifications',
      icon: 'Search',
      type: 'Analyse',
      suggestedSlaHours: 24,
      defaultTasks: [
        { title: 'Définir spécifications techniques', isMandatory: true, slaHours: 8 },
        { title: 'Vérifier budget disponible', isMandatory: true, slaHours: 4 },
        { title: 'Valider éligibilité fournisseur', isMandatory: false, slaHours: 12 }
      ]
    },
    {
      id: 'fb_consultation',
      name: 'Consultation fournisseurs',
      description: "Demande de devis et appels d'offres",
      icon: 'Send',
      type: 'Consultation',
      suggestedSlaHours: 72,
      defaultTasks: [
        { title: 'Identifier fournisseurs potentiels', isMandatory: true, slaHours: 8 },
        { title: 'Envoyer demandes de prix (RFQ)', isMandatory: true, slaHours: 4 },
        { title: 'Relancer fournisseurs', isMandatory: false, slaHours: 48 },
        { title: 'Recevoir offres', isMandatory: true, slaHours: 12 }
      ]
    },
    {
      id: 'fb_analyse_offres',
      name: 'Analyse offres',
      description: 'Comparaison technique et commerciale',
      icon: 'BarChart2',
      type: 'Analyse',
      suggestedSlaHours: 48,
      defaultTasks: [
        { title: 'Tableau comparatif des offres', isMandatory: true, slaHours: 12 },
        { title: 'Vérification conformité technique', isMandatory: true, slaHours: 24 }
      ]
    },
    {
      id: 'fb_nego',
      name: 'Négociation',
      description: 'Discussion commerciale et conditions',
      icon: 'MessageSquare',
      type: 'Négociation',
      suggestedSlaHours: 48,
      defaultTasks: [
        { title: 'Négociation prix et délais', isMandatory: true, slaHours: 24 },
        { title: 'Définition conditions de paiement', isMandatory: true, slaHours: 8 }
      ]
    },
    {
      id: 'fb_validation',
      name: 'Validation',
      description: 'Approbation hiérarchique et budgétaire',
      icon: 'CheckCircle',
      type: 'Validation',
      suggestedSlaHours: 24,
      defaultTasks: [
        { title: 'Validation direction département', isMandatory: true, slaHours: 12, isValidationRequired: true },
        { title: 'Validation contrôle de gestion', isMandatory: true, slaHours: 12, isValidationRequired: true }
      ]
    },
    {
      id: 'fb_commande',
      name: 'Commande',
      description: 'Création et suivi bon de commande',
      icon: 'FileText',
      type: 'Administratif',
      suggestedSlaHours: 12,
      defaultTasks: [
        { title: 'Émission Bon de Commande (BC)', isMandatory: true, slaHours: 4 },
        { title: 'Confirmation commande fournisseur', isMandatory: true, slaHours: 8 }
      ]
    },
    {
      id: 'fb_livraison',
      name: 'Livraison',
      description: 'Suivi logistique et transport',
      icon: 'Truck',
      type: 'Logistique',
      suggestedSlaHours: 168,
      defaultTasks: [
        { title: 'Suivi expédition', isMandatory: true, slaHours: 24 },
        { title: 'Contrôle documents douaniers', isMandatory: false, slaHours: 48 }
      ]
    },
    {
      id: 'fb_reception',
      name: 'Réception',
      description: 'Contrôle physique et conformité',
      icon: 'Package',
      type: 'Contrôle',
      suggestedSlaHours: 24,
      defaultTasks: [
        { title: 'Contrôle quantitatif', isMandatory: true, slaHours: 4 },
        { title: 'Contrôle qualitatif / PV', isMandatory: true, slaHours: 12 }
      ]
    },
    {
      id: 'fb_douane',
      name: 'Douane & Documents',
      description: 'Gestion des formalités import/export',
      icon: 'ShieldCheck',
      type: 'Logistique',
      suggestedSlaHours: 72,
      defaultTasks: [
        { title: 'Vérification documents douaniers', isMandatory: true, slaHours: 24 },
        { title: 'Paiement taxes et droits', isMandatory: true, slaHours: 12 }
      ]
    },
    {
      id: 'fb_dsi',
      name: 'Validation IT / DSI',
      description: 'Conformité technique et sécurité IT',
      icon: 'ShieldAlert',
      type: 'Validation',
      suggestedSlaHours: 48,
      defaultTasks: [
        { title: 'Analyse compatibilité infra', isMandatory: true, slaHours: 24 },
        { title: 'Approbation sécurité DSI', isMandatory: true, slaHours: 24, isValidationRequired: true }
      ]
    },
    {
      id: 'fb_maintenance',
      name: 'Intervention Technique',
      description: 'Montage, réparation ou maintenance',
      icon: 'Settings',
      type: 'Contrôle',
      suggestedSlaHours: 48,
      defaultTasks: [
        { title: 'Installation équipement', isMandatory: true, slaHours: 24 },
        { title: 'Test de remise en service', isMandatory: true, slaHours: 8 }
      ]
    },
    {
      id: 'fb_contrat',
      name: 'Signature Contrat',
      description: 'Formalisation juridique et signature',
      icon: 'PenTool',
      type: 'Administratif',
      suggestedSlaHours: 120,
      defaultTasks: [
        { title: 'Revue juridique contrat', isMandatory: true, slaHours: 48 },
        { title: 'Signature parties prenantes', isMandatory: true, slaHours: 72, isValidationRequired: true }
      ]
    },
    {
      id: 'fb_finance',
      name: 'Finance & Paiement',
      description: 'Domiciliation bancaire, LC/RemDoc, 3-Way Match et règlement',
      icon: 'FileText',
      type: 'Finance',
      suggestedSlaHours: 24,
      defaultTasks: [
        { title: 'Ouverture de Domiciliation Bancaire', isMandatory: true, slaHours: 24 },
        { title: 'Contrôle Facture (3-Way Match) & Paiement', isMandatory: true, slaHours: 48 }
      ]
    },
    {
      id: 'fb_stock',
      name: 'Vérification Stock',
      description: 'Disponibilité en magasin interne',
      icon: 'Database',
      type: 'Contrôle',
      suggestedSlaHours: 8,
      defaultTasks: [
        { title: 'Inventaire physique rapide', isMandatory: true, slaHours: 4 },
        { title: 'Vérification ERP stock', isMandatory: true, slaHours: 2 }
      ]
    }
  ],
  globalRules: {
    id: 'global_rules',
    validationThresholdDZD: 500000,
    slaMatrix: {
      Analyse: 24,
      Consultation: 48,
      Validation: 24,
      Négociation: 24,
      Finance: 24,
      Administratif: 24,
      Logistique: 168,
      Contrôle: 24,
      Autre: 24
    },
    urgentModeSlaHours: 4,
    defaultCurrency: 'DZD',
    departments: ['Achat', 'COMEX', 'Production', 'Maintenance', 'Logistique', 'Qualité', 'HSE', 'Commercial', 'Direction', 'Comptabilité / Finance', 'IT / DSI'],
    undoDurationSec: 6.5,
    slaHealthyThresholdPct: 80,
    riskWarningThreshold: 40,
    riskCriticalThreshold: 70,
    workdayStartHour: 8,
    workdayEndHour: 19,
    autoEscalateOverdue: true,
    requireBlockingComment: true
  },
  reportConfig: {
    id: 'report_config',
    primaryColor: '#10B981',
    secondaryColor: '#0F172A',
    fontFamily: 'helvetica',
    showHeader: true,
    showFooter: true,
    footerText: '',
    openMode: 'new_tab',
    pageSize: 'a4',
    orientation: 'portrait',
    comexOrientation: 'landscape',
    includeProcurementDetails: true,
    includeFinancials: true,
    includeWorkflowTable: true,
    includeAttachments: true,
    includeRiskAnalysis: true,
    includeAuditTrail: false
  },
  companyInfo: {
    name: 'PUMA',
    sector: 'Plateforme de gestion des tâches et tickets pour les services Achat et COMEX.',
    logo: '/logo.png'
  },
  inputGovernance: { ...DEFAULT_INPUT_GOVERNANCE },
  searchQuery: '',
  isLearningMode: false,
  dashboardWidgetOrder: ['healthRate', 'inProgress', 'critical', 'completed'],

  setSearchQuery: (query) => set({ searchQuery: query }),
  toggleLearningMode: () => set((state) => ({ isLearningMode: !state.isLearningMode })),

  setDashboardWidgetOrder: async (order) => {
    set({ dashboardWidgetOrder: order });
    await api.put('/me/profile', { dashboardWidgetOrder: order }).catch(console.error);
  },

  addUser: async (user) => {
    try {
      const created = await api.post<User>('/users', user);
      set((state) => ({ users: [...state.users, created] }));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur création utilisateur' };
    }
  },

  updateUser: async (user) => {
    try {
      const updated = await api.put<User>(`/users/${user.id}`, user);
      set((state) => ({
        users: state.users.map((u: User) => (u.id === updated.id ? updated : u)),
        currentUser: state.currentUser?.id === updated.id ? updated : state.currentUser
      }));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour utilisateur' };
    }
  },

  updateSelfProfile: async (patch) => {
    try {
      const updated = await api.put<User>('/me/profile', patch);
      set((state) => ({
        currentUser: updated,
        users: state.users.map((u: User) => (u.id === updated.id ? updated : u))
      }));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur mise à jour profil' };
    }
  },

  resetUserPassword: async (userId, newPassword) => {
    try {
      await api.post(`/users/${userId}/reset-password`, { newPassword });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur réinitialisation mot de passe' };
    }
  },

  deleteUser: async (userId) => {
    try {
      await api.delete(`/users/${userId}`);
      set((state) => ({
        users: state.users.map((u: User) => (u.id === userId ? { ...u, isActive: false } : u))
      }));
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur désactivation utilisateur' };
    }
  },

  addSite: async (site) => {
    const created = await api.post<Site>('/sites', site);
    set((state) => ({ sites: [...state.sites, created] }));
  },

  updateSite: async (site) => {
    const updated = await api.put<Site>(`/sites/${site.id}`, site);
    set((state) => ({
      sites: state.sites.map((s: Site) => (s.id === updated.id ? updated : s))
    }));
  },

  deleteSite: async (siteId) => {
    const archived = await api.delete<Site>(`/sites/${siteId}`);
    set((state) => ({
      sites: state.sites.map((s: Site) => (s.id === siteId ? { ...s, ...archived, isArchived: true } : s))
    }));
  },

  restoreSite: async (siteId) => {
    const restored = await api.post<Site>(`/sites/${siteId}/restore`, {});
    set((state) => ({
      sites: state.sites.map((s: Site) => (s.id === siteId ? { ...s, ...restored, isArchived: false } : s))
    }));
  },

  addWorkflowTemplate: async (template) => {
    const prev = get().workflowTemplates;
    set({ workflowTemplates: [...prev, template] });
    try {
      await api.post('/workflow_templates', template);
      return { ok: true };
    } catch (err) {
      set({ workflowTemplates: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur lors de la création du modèle' };
    }
  },

  updateWorkflowTemplate: async (template) => {
    const prev = get().workflowTemplates;
    set({
      workflowTemplates: prev.map((t: WorkflowTemplate) => (t.id === template.id ? template : t))
    });
    try {
      await api.put(`/workflow_templates/${template.id}`, template);
      return { ok: true };
    } catch (err) {
      set({ workflowTemplates: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur lors de la mise à jour du modèle' };
    }
  },

  deleteWorkflowTemplate: async (templateId) => {
    const prev = get().workflowTemplates;
    set({
      workflowTemplates: prev.filter((t: WorkflowTemplate) => t.id !== templateId)
    });
    try {
      await api.delete(`/workflow_templates/${templateId}`);
      return { ok: true };
    } catch (err) {
      set({ workflowTemplates: prev });
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur lors de la suppression du modèle' };
    }
  },

  addTaskConfiguration: async (config) => {
    const prev = get().taskConfigurations;
    set({ taskConfigurations: [...prev, config] });
    try {
      await api.post('/task_configurations', config);
      return { ok: true };
    } catch (err) {
      set({ taskConfigurations: prev });
      return { ok: false, error: err instanceof Error ? err.message : "Erreur lors de l'ajout de l'unité" };
    }
  },

  updateTaskConfiguration: async (config) => {
    const prev = get().taskConfigurations;
    set({
      taskConfigurations: prev.map((c: TaskConfiguration) => (c.id === config.id ? config : c))
    });
    try {
      await api.put(`/task_configurations/${config.id}`, config);
      return { ok: true };
    } catch (err) {
      set({ taskConfigurations: prev });
      return { ok: false, error: err instanceof Error ? err.message : "Erreur lors de la mise à jour de l'unité" };
    }
  },

  deleteTaskConfiguration: async (configId) => {
    const prev = get().taskConfigurations;
    set({
      taskConfigurations: prev.filter((c: TaskConfiguration) => c.id !== configId)
    });
    try {
      await api.delete(`/task_configurations/${configId}`);
      return { ok: true };
    } catch (err) {
      set({ taskConfigurations: prev });
      return { ok: false, error: err instanceof Error ? err.message : "Erreur lors de la suppression de l'unité" };
    }
  },

  updateGlobalRules: async (rules) => {
    set({ globalRules: rules });
    await api.put('/settings/global_rules', rules).catch(console.error);
  },

  updateReportConfig: async (config) => {
    set({ reportConfig: config });
    await api.put('/settings/report_config', config).catch(console.error);
  },

  updateCompanyInfo: async (info) => {
    const prev = get().companyInfo;
    set({ companyInfo: info });
    try {
      const saved = await api.put<CompanyInfo>('/settings/company_info', info);
      if (saved && typeof saved === 'object' && 'name' in saved) {
        set({ companyInfo: saved });
      }
      return { ok: true };
    } catch (err) {
      set({ companyInfo: prev });
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Erreur lors de l'enregistrement de l'organisation"
      };
    }
  },

  updateInputGovernance: async (config) => {
    const prev = get().inputGovernance;
    const resolved = resolveInputGovernanceConfig(config);
    set({ inputGovernance: resolved });
    try {
      const saved = await api.put<InputGovernanceConfig>('/settings/input_governance', resolved);
      if (saved && saved.id === 'input_governance') {
        set({ inputGovernance: resolveInputGovernanceConfig(saved) });
      }
      return { ok: true };
    } catch (err) {
      set({ inputGovernance: prev });
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde des règles de saisie'
      };
    }
  }
});
