import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import {
  Sliders,
  Workflow,
  BarChart3,
  Search,
  Shield,
  Eye,
  PlusCircle,
  Pencil,
  Trash2,
  Settings as SettingsIcon,
  Scale,
  Building2,
  Anchor,
  Wallet
} from 'lucide-react';
import { OperationalUnitsSettings } from '../components/settings/OperationalUnitsSettings';
import { WorkflowSettings } from '../components/settings/WorkflowSettings';
import { AnalysisSettingsComponent } from '../components/settings/AnalysisSettings';
import { GovernanceDoaSettings } from '../components/settings/GovernanceDoaSettings';
import { SuppliersSettings } from '../components/settings/SuppliersSettings';
import { ComexSettings } from '../components/settings/ComexSettings';
import { BudgetsContractsSettings } from '../components/settings/BudgetsContractsSettings';
import { matchesNormalizedSearch } from '../lib/textNormalization';

export type WorkflowSettingsSectionId =
  | 'operational-units'
  | 'workflows'
  | 'analysis'
  | 'governance-doa'
  | 'suppliers'
  | 'comex-config'
  | 'budgets-contracts';

interface BusinessSettingNavItem {
  id: WorkflowSettingsSectionId;
  label: string;
  description: string;
  icon: React.ElementType;
  keywords: string[];
}

const BUSINESS_SETTING_ITEMS: BusinessSettingNavItem[] = [
  {
    id: 'operational-units',
    label: 'Unités opérationnelles',
    description: 'Découpage, catégories, SLA & micro-étapes',
    icon: Sliders,
    keywords: ['unite', 'tache', 'backbone', 'micro-etape', 'photo', 'note', 'sla', 'categorie', 'domaine']
  },
  {
    id: 'workflows',
    label: 'Modèles de workflows',
    description: 'Séquences, règles & clonage métier',
    icon: Workflow,
    keywords: ['workflow', 'procedure', 'etape', 'builder', 'modele', 'dupliquer', 'cloner', 'comex', 'achats']
  },
  {
    id: 'analysis',
    label: 'Critères d’analyses',
    description: 'Métriques, pondérations & seuils',
    icon: BarChart3,
    keywords: ['analyse', 'comparaison', 'poids', 'coefficient', 'critere', 'matrice', 'recommandation', 'scoring']
  },
  {
    id: 'governance-doa',
    label: 'DoA, 3 Devis, SLA & Intérim',
    description: 'Paliers, jours ouvrés, escalades',
    icon: Scale,
    keywords: ['doa', 'delegation', 'pouvoir', 'seuil', '3 devis', 'derogation', 'sla', 'ouvre', 'ferie', 'escalade', 'digest', 'interim', 'absence']
  },
  {
    id: 'suppliers',
    label: 'Fournisseurs & KYC',
    description: 'Référentiel agréé, fiscal & scoring',
    icon: Building2,
    keywords: ['fournisseur', 'kyc', 'nif', 'nis', 'rc', 'cnas', 'scoring', 'homologation', 'otd']
  },
  {
    id: 'comex-config',
    label: 'Configuration COMEX',
    description: 'Liasse, surestaries, landed cost',
    icon: Anchor,
    keywords: ['comex', 'import', 'export', 'liasse', 'surestaries', 'demurrage', 'd10', 'apurement', 'douane', 'banque', 'devise', 'port']
  },
  {
    id: 'budgets-contracts',
    label: 'Budgets, Contrats & 3-Way',
    description: 'Enveloppes, accords-cadres, portail',
    icon: Wallet,
    keywords: ['budget', 'opex', 'capex', 'contrat', 'cadre', '3-way', 'match', 'facture', 'retenue', 'garantie', 'demande', 'besoin']
  }
];

function resolveValidSection(raw: string | null): WorkflowSettingsSectionId {
  if (
    raw === 'operational-units' ||
    raw === 'workflows' ||
    raw === 'analysis' ||
    raw === 'governance-doa' ||
    raw === 'suppliers' ||
    raw === 'comex-config' ||
    raw === 'budgets-contracts'
  ) {
    return raw;
  }
  return 'operational-units';
}

export function WorkflowSettingsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    currentUser,
    hasPermission,
    taskConfigurations,
    workflowTemplates,
    analysisSettings,
    businessRulesConfig,
    suppliers,
    comexConfig,
    budgets,
    frameworkContracts
  } = useStore();

  const activeTab = resolveValidSection(searchParams.get('section'));
  const [settingsSearch, setSettingsSearch] = useState('');

  const canAccessModule =
    hasPermission(currentUser, 'modules.workflow_settings') &&
    hasPermission(currentUser, 'workflow_settings.view');
  const canCreate = hasPermission(currentUser, 'workflow_settings.create');
  const canEdit = hasPermission(currentUser, 'workflow_settings.edit');
  const canDelete = hasPermission(currentUser, 'workflow_settings.delete');
  const canAccessAppSettings = hasPermission(currentUser, 'modules.admin');

  useEffect(() => {
    if (!searchParams.get('section')) {
      setSearchParams({ section: activeTab }, { replace: true });
    }
  }, [activeTab, searchParams, setSearchParams]);

  const setActiveTab = (next: WorkflowSettingsSectionId) => {
    setSearchParams({ section: next }, { replace: true });
  };

  const counts: Record<WorkflowSettingsSectionId, number> = {
    'operational-units': (taskConfigurations || []).length,
    workflows: (workflowTemplates || []).length,
    analysis: (analysisSettings?.defaultCriteria || []).length,
    'governance-doa': (businessRulesConfig?.doaTiers || []).length,
    suppliers: (suppliers || []).length,
    'comex-config': (comexConfig?.documentTypes || []).length,
    'budgets-contracts': (budgets || []).length + (frameworkContracts || []).length
  };

  const filteredItems = useMemo(() => {
    const q = settingsSearch.trim();
    if (!q) return BUSINESS_SETTING_ITEMS;
    return BUSINESS_SETTING_ITEMS.filter((item) =>
      matchesNormalizedSearch(`${item.label} ${item.description} ${item.keywords.join(' ')}`, q)
    );
  }, [settingsSearch]);

  if (!canAccessModule) {
    return (
      <div className="flex h-full flex-col items-center justify-center space-y-4 text-center animate-in fade-in">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/12 text-red-500">
          <Shield className="h-8 w-8" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-semibold text-slate-50">Accès restreint</h2>
        <p className="max-w-md text-sm text-slate-400">
          Vous ne disposez pas des droits de lecture sur le module « Réglages des Fonctionnalités & Workflows ».
          Contactez votre administrateur pour ajuster votre profil RBAC.
        </p>
      </div>
    );
  }

  const isReadOnly = !canCreate && !canEdit && !canDelete;

  return (
    <div
      data-testid="workflow-settings-cockpit"
      className="flex h-full min-h-0 w-full flex-col gap-3 overflow-hidden animate-in fade-in duration-200"
    >
      {/* Compact 1-line Cockpit Header */}
      <div className="liquid-glass flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/14 text-emerald-600">
            <Workflow className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-[var(--foreground)] sm:text-lg">
                Réglages des Fonctionnalités & Workflows
              </h1>
              <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                Configuration Métier
              </span>
              {isReadOnly && (
                <span className="rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
                  Lecture seule
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-400">
              Unités opérationnelles, modèles de workflows industriels et grilles de critères d’analyses
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div
            className="hidden items-center gap-1 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[10px] font-medium xl:flex"
            title="Permissions effectives sur ce module"
          >
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <Eye className="h-3 w-3" aria-hidden="true" /> Lecture
            </span>
            <span className="text-slate-400/50">·</span>
            <span className={`inline-flex items-center gap-1 ${canCreate ? 'text-emerald-700' : 'text-slate-400 opacity-50'}`}>
              <PlusCircle className="h-3 w-3" aria-hidden="true" /> Création
            </span>
            <span className="text-slate-400/50">·</span>
            <span className={`inline-flex items-center gap-1 ${canEdit ? 'text-emerald-700' : 'text-slate-400 opacity-50'}`}>
              <Pencil className="h-3 w-3" aria-hidden="true" /> Modification
            </span>
            <span className="text-slate-400/50">·</span>
            <span className={`inline-flex items-center gap-1 ${canDelete ? 'text-emerald-700' : 'text-slate-400 opacity-50'}`}>
              <Trash2 className="h-3 w-3" aria-hidden="true" /> Suppression
            </span>
          </div>

          {canAccessAppSettings && (
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
              title="Accéder aux Réglages de l’Application (Admin)"
            >
              <SettingsIcon className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              <span className="hidden sm:inline">Réglages Application</span>
            </button>
          )}
        </div>
      </div>

      {/* 2-Zone Cockpit (240px Compact Left Nav + 100% Full-Width Independent Scroll Right Panel) */}
      <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden">
        <nav
          data-tour="workflow-settings-nav"
          aria-label="Sections des réglages métier"
          className="liquid-glass flex w-[240px] shrink-0 flex-col overflow-hidden rounded-2xl"
        >
          <div className="border-b border-[var(--surface-hairline)] p-2.5">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={settingsSearch}
                onChange={(e) => setSettingsSearch(e.target.value)}
                placeholder="Filtrer les sections…"
                aria-label="Rechercher dans les réglages métier"
                className="liquid-input h-8 w-full rounded-xl pl-8 pr-2.5 text-xs placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 custom-scrollbar">
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Processus & Méthodologie
            </p>
            {filteredItems.length === 0 ? (
              <p className="px-2.5 py-6 text-center text-xs text-slate-400">
                Aucune section pour « {settingsSearch} ».
              </p>
            ) : (
              filteredItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const count = counts[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex min-h-[46px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                      isActive
                        ? 'bg-emerald-500/14 text-emerald-700 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.24)]'
                        : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-semibold">{item.label}</span>
                        <span className="block truncate text-[10px] font-normal text-slate-400 opacity-85">
                          {item.description}
                        </span>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        isActive
                          ? 'bg-emerald-500/18 text-emerald-700'
                          : 'bg-[var(--surface-subtle)] text-slate-400'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="shrink-0 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)]/60 p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Gouvernance RBAC</p>
            <p className="mt-1 text-[11px] leading-snug text-slate-400">
              Module métier autonome, isolé de l’administration système.
            </p>
          </div>
        </nav>

        <section
          data-tour="workflow-settings-content"
          aria-label="Contenu de la section métier active"
          className="min-w-0 flex-1 overflow-y-auto pr-1 pb-4 custom-scrollbar"
        >
          <div className="w-full">
            {activeTab === 'operational-units' && (
              <OperationalUnitsSettings canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
            )}
            {activeTab === 'workflows' && (
              <WorkflowSettings
                canCreate={canCreate}
                canEdit={canEdit}
                canDelete={canDelete}
                onOpenOperationalUnits={() => setActiveTab('operational-units')}
              />
            )}
            {activeTab === 'analysis' && (
              <AnalysisSettingsComponent canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
            )}
            {activeTab === 'governance-doa' && (
              <GovernanceDoaSettings canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
            )}
            {activeTab === 'suppliers' && (
              <SuppliersSettings canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
            )}
            {activeTab === 'comex-config' && (
              <ComexSettings canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
            )}
            {activeTab === 'budgets-contracts' && (
              <BudgetsContractsSettings canCreate={canCreate} canEdit={canEdit} canDelete={canDelete} />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
