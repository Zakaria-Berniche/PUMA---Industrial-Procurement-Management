import React, { useMemo, useState } from 'react';
import { useStore } from '../store/useStore';
import {
  Settings2,
  Users,
  Building2,
  Workflow,
  Shield,
  Bell,
  FileText,
  BarChart3,
  Server,
  Mail,
  Sliders,
  Search
} from 'lucide-react';
import { CompanySettings } from '../components/settings/CompanySettings';
import { UsersSettings } from '../components/settings/UsersSettings';
import { SitesSettings } from '../components/settings/SitesSettings';
import { WorkflowSettings } from '../components/settings/WorkflowSettings';
import { NotificationsSettings } from '../components/settings/NotificationsSettings';
import { PermissionsSettings } from '../components/settings/PermissionsSettings';
import { OperationalUnitsSettings } from '../components/settings/OperationalUnitsSettings';
import { ReportSettings } from '../components/settings/ReportSettings';
import { AnalysisSettingsComponent } from '../components/settings/AnalysisSettings';
import { LdapSettings } from '../components/settings/LdapSettings';
import { SmtpSettings } from '../components/settings/SmtpSettings';

interface SettingNavItem {
  id: string;
  label: string;
  icon: React.ElementType;
  group: 'general' | 'organisation' | 'integrations' | 'securite';
  wideLayout?: boolean;
  keywords: string[];
}

const SETTING_ITEMS: SettingNavItem[] = [
  {
    id: 'general',
    label: 'Général & Règles SLA',
    icon: Settings2,
    group: 'general',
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
    id: 'reports',
    label: 'Apparence & Rapports PDF',
    icon: FileText,
    group: 'general',
    keywords: ['pdf', 'rapport', 'onglet', 'telechargement', 'couleur', 'police', 'format', 'a4', 'pied de page', 'en-tete']
  },
  {
    id: 'analysis',
    label: 'Critères d’analyses',
    icon: BarChart3,
    group: 'general',
    wideLayout: true,
    keywords: ['analyse', 'comparaison', 'poids', 'coefficient', 'critere', 'matrice', 'recommandation']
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
    keywords: ['site', 'usine', 'depot', 'carriere', 'showroom', 'archiver', 'restaurer']
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
    group: 'organisation',
    keywords: ['notification', 'alerte', 'push', 'email', 'retard', 'commentaire']
  },
  {
    id: 'workflows',
    label: 'Modèles de workflows',
    icon: Workflow,
    group: 'organisation',
    wideLayout: true,
    keywords: ['workflow', 'procedure', 'etape', 'builder', 'modele', 'dupliquer']
  },
  {
    id: 'operational-units',
    label: 'Unités opérationnelles',
    icon: Sliders,
    group: 'organisation',
    wideLayout: true,
    keywords: ['unite', 'tache', 'backbone', 'micro-etape', 'photo', 'note']
  },
  {
    id: 'ldap',
    label: 'Annuaire AD / LDAP',
    icon: Server,
    group: 'integrations',
    keywords: ['ldap', 'active directory', 'ad', 'ldaps', 'starttls', 'bind', 'break-glass', 'synchro']
  },
  {
    id: 'smtp',
    label: 'Relais SMTP central',
    icon: Mail,
    group: 'integrations',
    keywords: ['smtp', 'mail', 'email', 'relais', 'port', 'tls', 'test']
  },
  {
    id: 'permissions',
    label: 'Sécurité RBAC & Audit',
    icon: Shield,
    group: 'securite',
    wideLayout: true,
    keywords: ['rbac', 'permission', 'droit', 'audit', 'log', 'export', 'csv', 'json', 'securite']
  }
];

const GROUPS: Array<{ id: SettingNavItem['group']; label: string }> = [
  { id: 'general', label: 'Général & Apparence' },
  { id: 'organisation', label: 'Organisation & Flux' },
  { id: 'integrations', label: 'Intégrations' },
  { id: 'securite', label: 'Sécurité & Audit' }
];

export function Settings() {
  const { currentUser } = useStore();
  const [activeTab, setActiveTab] = useState('general');
  const [settingsSearch, setSettingsSearch] = useState('');

  const filteredItems = useMemo(() => {
    const q = settingsSearch.trim().toLowerCase();
    if (!q) return SETTING_ITEMS;
    return SETTING_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.keywords.some((kw) => kw.toLowerCase().includes(q))
    );
  }, [settingsSearch]);

  if (currentUser?.role !== 'Admin') {
    return (
      <div className="flex h-full flex-col items-center justify-center space-y-4 text-center animate-in fade-in">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-red-500/12 text-red-500">
          <Shield className="h-8 w-8" aria-hidden="true" />
        </div>
        <h2 className="text-2xl font-semibold text-slate-50">Accès restreint</h2>
        <p className="max-w-md text-sm text-slate-400">
          Cette section est réservée aux administrateurs de la plateforme.
        </p>
      </div>
    );
  }

  const activeItem = SETTING_ITEMS.find((i) => i.id === activeTab);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-in fade-in duration-200">
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Réglages</h1>
          <p className="mt-1 text-sm text-slate-400">
            Administration centralisée, règles SLA, exports PDF, connecteurs AD/SMTP et gouvernance RBAC
          </p>
        </div>

        {/* Mobile category selector */}
        <select
          aria-label="Choisir une section de réglages"
          value={activeTab}
          onChange={(e) => setActiveTab(e.target.value)}
          className="liquid-input h-11 w-full rounded-xl px-3.5 text-sm font-medium lg:hidden"
        >
          {GROUPS.map((g) => (
            <optgroup key={g.id} label={g.label}>
              {SETTING_ITEMS.filter((i) => i.group === g.id).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {/* 2-Pane Cockpit: Internal Searchable Nav + Centered Comfortable Reading Column */}
      <div className="flex min-h-0 flex-1 gap-5">
        <nav
          data-tour="settings-nav"
          aria-label="Sections des réglages"
          className="liquid-glass hidden w-68 shrink-0 flex-col overflow-hidden rounded-2xl lg:flex"
        >
          {/* Dedicated Internal Settings Search */}
          <div className="border-b border-[var(--surface-hairline)] p-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={settingsSearch}
                onChange={(e) => setSettingsSearch(e.target.value)}
                placeholder="Trouver un paramètre…"
                aria-label="Rechercher dans les réglages"
                className="liquid-input h-9 w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-3 custom-scrollbar">
            {filteredItems.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-slate-400">
                Aucun paramètre trouvé pour « {settingsSearch} ».
              </p>
            ) : (
              GROUPS.map((group) => {
                const items = filteredItems.filter((i) => i.group === group.id);
                if (items.length === 0) return null;
                return (
                  <div key={group.id} className="space-y-1">
                    <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </p>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveTab(item.id)}
                          className={`flex min-h-[40px] w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-emerald-500/14 text-emerald-700 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.22)] dark:text-emerald-300'
                              : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        </nav>

        {/* Independent Content Panel (Centered comfortable max-w-[780px] for form sections) */}
        <div data-tour="settings-content" className="min-w-0 flex-1 overflow-y-auto pr-1 pb-24 custom-scrollbar">
          <div className={activeItem?.wideLayout ? 'w-full' : 'mx-auto w-full max-w-[780px]'}>
            {activeTab === 'general' && <CompanySettings />}
            {activeTab === 'reports' && <ReportSettings />}
            {activeTab === 'analysis' && <AnalysisSettingsComponent />}
            {activeTab === 'users' && <UsersSettings />}
            {activeTab === 'sites' && <SitesSettings />}
            {activeTab === 'workflows' && <WorkflowSettings />}
            {activeTab === 'notifications' && <NotificationsSettings />}
            {activeTab === 'permissions' && <PermissionsSettings />}
            {activeTab === 'operational-units' && <OperationalUnitsSettings />}
            {activeTab === 'ldap' && <LdapSettings />}
            {activeTab === 'smtp' && <SmtpSettings />}
          </div>
        </div>
      </div>
    </div>
  );
}
