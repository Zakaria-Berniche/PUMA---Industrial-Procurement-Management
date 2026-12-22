import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store/useStore';
import {
  Settings2,
  Users,
  Building2,
  Shield,
  Bell,
  FileText,
  Server,
  Mail,
  Search,
  Workflow,
  Type,
  Database
} from 'lucide-react';
import { CompanySettings } from '../components/settings/CompanySettings';
import { InputGovernanceSettings } from '../components/settings/InputGovernanceSettings';
import { UsersSettings } from '../components/settings/UsersSettings';
import { SitesSettings } from '../components/settings/SitesSettings';
import { NotificationsSettings } from '../components/settings/NotificationsSettings';
import { PermissionsSettings } from '../components/settings/PermissionsSettings';
import { ReportSettings } from '../components/settings/ReportSettings';
import { LdapSettings } from '../components/settings/LdapSettings';
import { SmtpSettings } from '../components/settings/SmtpSettings';
import { ErpConnectorSettings } from '../components/settings/ErpConnectorSettings';
import { matchesNormalizedSearch } from '../lib/textNormalization';

export type AppSettingsSectionId =
  | 'general'
  | 'input-governance'
  | 'reports'
  | 'users'
  | 'sites'
  | 'notifications'
  | 'ldap'
  | 'smtp'
  | 'erp-connector'
  | 'permissions';

interface SettingNavItem {
  id: AppSettingsSectionId;
  label: string;
  icon: React.ElementType;
  group: 'socle' | 'organisation' | 'infrastructure' | 'gouvernance';
  keywords: string[];
}

const BUSINESS_LEGACY_SECTIONS = new Set(['operational-units', 'workflows', 'analysis']);

const SETTING_ITEMS: SettingNavItem[] = [
  {
    id: 'general',
    label: 'Général & Règles SLA',
    icon: Settings2,
    group: 'socle',
    keywords: [
      'entreprise',
      'logo',
      'nom',
      'secteur',
      'devise',
      'departement',
      'service',
      'sla',
      'seuil',
      'direction',
      'urgence',
      'risque',
      'calendrier',
      'horaire',
      'undo',
      'danger',
      'reinitialiser'
    ]
  },
  {
    id: 'input-governance',
    label: 'Normalisation des saisies',
    icon: Type,
    group: 'socle',
    keywords: [
      'saisie',
      'normalisation',
      'gouvernance',
      'casse',
      'titre',
      'description',
      'majuscule',
      'scream',
      'doublon',
      'longueur',
      'caractere',
      'emoji',
      'ponctuation',
      'acronyme',
      'index',
      'recherche'
    ]
  },
  {
    id: 'reports',
    label: 'Apparence & Rapports PDF',
    icon: FileText,
    group: 'socle',
    keywords: ['pdf', 'rapport', 'onglet', 'telechargement', 'couleur', 'police', 'format', 'a4', 'pied de page', 'en-tete', 'charte']
  },
  {
    id: 'users',
    label: 'Utilisateurs & Rôles',
    icon: Users,
    group: 'organisation',
    keywords: ['utilisateur', 'compte', 'role', 'mot de passe', 'module', 'acces', 'desactiver']
  },
  {
    id: 'sites',
    label: 'Sites & Infrastructures',
    icon: Building2,
    group: 'organisation',
    keywords: ['site', 'usine', 'depot', 'carriere', 'showroom', 'archiver', 'restaurer', 'topologie']
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
    group: 'organisation',
    keywords: ['notification', 'alerte', 'push', 'email', 'retard', 'commentaire', 'canaux']
  },
  {
    id: 'ldap',
    label: 'Annuaire AD / LDAP',
    icon: Server,
    group: 'infrastructure',
    keywords: ['ldap', 'active directory', 'ad', 'ldaps', 'starttls', 'bind', 'break-glass', 'synchro']
  },
  {
    id: 'smtp',
    label: 'Relais SMTP central',
    icon: Mail,
    group: 'infrastructure',
    keywords: ['smtp', 'mail', 'email', 'relais', 'port', 'tls', 'test']
  },
  {
    id: 'erp-connector',
    label: 'Connecteur ERP (Odoo)',
    icon: Database,
    group: 'infrastructure',
    keywords: ['erp', 'odoo', 'jsonrpc', 'webhook', 'csv', 'synchronisation', 'bc', 'facture', 'stock']
  },
  {
    id: 'permissions',
    label: 'Sécurité RBAC & Audit',
    icon: Shield,
    group: 'gouvernance',
    keywords: ['rbac', 'permission', 'droit', 'audit', 'log', 'export', 'csv', 'json', 'securite', 'workflow']
  }
];

const GROUPS: Array<{ id: SettingNavItem['group']; label: string }> = [
  { id: 'socle', label: 'Socle & Identité' },
  { id: 'organisation', label: 'Comptes, Sites & Alertes' },
  { id: 'infrastructure', label: 'Connecteurs Techniques' },
  { id: 'gouvernance', label: 'Sécurité & Audit' }
];

function resolveAppSection(raw: string | null): AppSettingsSectionId {
  const valid = SETTING_ITEMS.some((i) => i.id === raw);
  return valid ? (raw as AppSettingsSectionId) : 'general';
}

export function Settings() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentUser, hasPermission, users, sites, authMode, reportConfig, inputGovernance, erpStatus } = useStore();

  const rawSection = searchParams.get('section');
  const activeTab = resolveAppSection(rawSection);
  const [settingsSearch, setSettingsSearch] = useState('');

  const canAccessBusinessSettings =
    hasPermission(currentUser, 'modules.workflow_settings') &&
    hasPermission(currentUser, 'workflow_settings.view');

  // Seamless redirect if an old bookmark targets a business section moved to Module B
  useEffect(() => {
    if (rawSection && BUSINESS_LEGACY_SECTIONS.has(rawSection)) {
      navigate(`/workflow-settings?section=${encodeURIComponent(rawSection)}`, { replace: true });
      return;
    }
    if (!rawSection) {
      setSearchParams({ section: activeTab }, { replace: true });
    }
  }, [rawSection, activeTab, navigate, setSearchParams]);

  const setActiveTab = (next: AppSettingsSectionId) => {
    setSearchParams({ section: next }, { replace: true });
  };

  const filteredItems = useMemo(() => {
    const q = settingsSearch.trim();
    if (!q) return SETTING_ITEMS;
    return SETTING_ITEMS.filter((item) =>
      matchesNormalizedSearch(`${item.label} ${item.keywords.join(' ')}`, q)
    );
  }, [settingsSearch]);

  const activeSitesCount = useMemo(() => (sites || []).filter((s) => !s.isArchived).length, [sites]);
  const activeUsersCount = useMemo(() => (users || []).filter((u) => u.isActive !== false).length, [users]);

  const getBadgeForItem = (id: AppSettingsSectionId): { text: string; tone?: 'emerald' | 'neutral' } | null => {
    if (id === 'input-governance') {
      return {
        text: inputGovernance?.enabled !== false ? 'Actif' : 'Off',
        tone: inputGovernance?.enabled !== false ? 'emerald' : 'neutral'
      };
    }
    if (id === 'users') return { text: String(activeUsersCount), tone: 'neutral' };
    if (id === 'sites') return { text: String(activeSitesCount), tone: 'neutral' };
    if (id === 'reports') return { text: (reportConfig?.pageSize || 'a4').toUpperCase(), tone: 'neutral' };
    if (id === 'ldap') return { text: authMode === 'ldap' ? 'AD' : 'Local', tone: authMode === 'ldap' ? 'emerald' : 'neutral' };
    if (id === 'erp-connector') return { text: erpStatus?.enabled ? erpStatus.provider.toUpperCase() : 'Off', tone: erpStatus?.enabled ? 'emerald' : 'neutral' };
    return null;
  };

  if (currentUser?.role !== 'Admin') {
    return (
      <div className="flex h-full flex-col items-center justify-center space-y-4 text-center animate-in fade-in">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/12 text-red-500">
          <Shield className="h-8 w-8" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-semibold text-slate-50">Accès restreint</h2>
        <p className="max-w-md text-sm text-slate-400">
          Le module « Réglages de l’Application » est réservé exclusivement aux administrateurs système.
        </p>
      </div>
    );
  }

  return (
    <div
      data-testid="app-settings-cockpit"
      className="flex h-full min-h-0 w-full flex-col gap-3 overflow-hidden animate-in fade-in duration-200"
    >
      {/* Compact 1-line Cockpit Header */}
      <div className="liquid-glass flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/14 text-blue-600">
            <Settings2 className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-[var(--foreground)] sm:text-lg">
                Réglages de l’Application
              </h1>
              <span className="rounded-full bg-blue-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                Administration Système
              </span>
            </div>
            <p className="truncate text-xs text-slate-400">
              Socle plateforme, SLA globaux, exports PDF, utilisateurs, sites, AD/LDAP, SMTP et gouvernance RBAC
            </p>
          </div>
        </div>

        {canAccessBusinessSettings && (
          <button
            type="button"
            onClick={() => navigate('/workflow-settings')}
            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-3 text-xs font-medium text-slate-300 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
            title="Ouvrir le module autonome Réglages des Fonctionnalités & Workflows"
          >
            <Workflow className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            <span className="hidden sm:inline">Fonctionnalités & Workflows</span>
          </button>
        )}
      </div>

      {/* 2-Zone Cockpit (240px Compact Left Nav + 100% Full-Width Independent Scroll Right Panel) */}
      <div className="flex min-h-0 flex-1 gap-3.5 overflow-hidden">
        <nav
          data-tour="settings-nav"
          aria-label="Sections des réglages de l’application"
          className="liquid-glass flex w-[240px] shrink-0 flex-col overflow-hidden rounded-2xl"
        >
          {/* Dedicated Internal Settings Search */}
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
                placeholder="Trouver un paramètre…"
                aria-label="Rechercher dans les réglages de l’application"
                className="liquid-input h-8 w-full rounded-xl pl-8 pr-2.5 text-xs placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-2.5 custom-scrollbar">
            {filteredItems.length === 0 ? (
              <p className="px-2.5 py-6 text-center text-xs text-slate-400">
                Aucun paramètre trouvé pour « {settingsSearch} ».
              </p>
            ) : (
              GROUPS.map((group) => {
                const items = filteredItems.filter((i) => i.group === group.id);
                if (items.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-1">
                    <p className="px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </p>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      const badge = getBadgeForItem(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveTab(item.id)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                            isActive
                              ? 'bg-emerald-500/14 text-emerald-700 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.24)]'
                              : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                isActive ? 'text-emerald-600' : 'text-slate-400'
                              }`}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {badge && (
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                                badge.tone === 'emerald' || isActive
                                  ? 'bg-emerald-500/16 text-emerald-700'
                                  : 'bg-[var(--surface-subtle)] text-slate-400'
                              }`}
                            >
                              {badge.text}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        </nav>

        {/* Independent Full-Width Content Panel (100% available width) */}
        <section
          data-tour="settings-content"
          aria-label="Panneau de configuration actif"
          className="min-w-0 flex-1 overflow-y-auto pr-1 pb-4 custom-scrollbar"
        >
          <div className="w-full">
            {activeTab === 'general' && <CompanySettings />}
            {activeTab === 'input-governance' && <InputGovernanceSettings />}
            {activeTab === 'reports' && <ReportSettings />}
            {activeTab === 'users' && <UsersSettings />}
            {activeTab === 'sites' && <SitesSettings />}
            {activeTab === 'notifications' && <NotificationsSettings />}
            {activeTab === 'ldap' && <LdapSettings />}
            {activeTab === 'smtp' && <SmtpSettings />}
            {activeTab === 'erp-connector' && <ErpConnectorSettings />}
            {activeTab === 'permissions' && <PermissionsSettings />}
          </div>
        </section>
      </div>
    </div>
  );
}
