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
  Search,
  X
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
  shortLabel: string;
  description: string;
  icon: React.ElementType;
  group: 'general' | 'organisation' | 'integrations' | 'securite';
  wideLayout?: boolean;
  keywords: string[];
}

const SETTING_ITEMS: SettingNavItem[] = [
  {
    id: 'general',
    label: 'Général & Règles SLA',
    shortLabel: 'Général & SLA',
    description: 'Identité, logo, devise, départements, délais SLA, horaires calendrier, Undo et zone de danger',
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
    label: 'Rapports PDF',
    shortLabel: 'Rapports PDF',
    description: 'Ouverture nouvel onglet, format/orientation, couleurs, typographie et sections incluses',
    icon: FileText,
    group: 'general',
    keywords: ['pdf', 'rapport', 'onglet', 'telechargement', 'couleur', 'police', 'format', 'a4', 'pied de page', 'en-tete']
  },
  {
    id: 'analysis',
    label: 'Critères d’analyses',
    shortLabel: 'Analyses',
    description: 'Critères pondérés par défaut, sens de performance, fenêtre N vs N-1 et seuil de recommandation',
    icon: BarChart3,
    group: 'general',
    wideLayout: true,
    keywords: ['analyse', 'comparaison', 'poids', 'coefficient', 'critere', 'matrice', 'recommandation']
  },
  {
    id: 'users',
    label: 'Utilisateurs & Rôles',
    shortLabel: 'Utilisateurs',
    description: 'Comptes locaux, rôles, périmètres multi-sites, modules autorisés et désactivation',
    icon: Users,
    group: 'organisation',
    keywords: ['utilisateur', 'compte', 'role', 'mot de passe', 'module', 'acces', 'desactiver']
  },
  {
    id: 'sites',
    label: 'Sites & Infrastructures',
    shortLabel: 'Sites',
    description: 'Usines, dépôts, carrières, showrooms, coordonnées GPS, responsables et archivage',
    icon: Building2,
    group: 'organisation',
    keywords: ['site', 'usine', 'depot', 'carriere', 'showroom', 'archiver', 'restaurer']
  },
  {
    id: 'workflows',
    label: 'Modèles de workflows',
    shortLabel: 'Workflows',
    description: 'Concepteur visuel de séquences, duplication de standards et bibliothèques d’étapes',
    icon: Workflow,
    group: 'organisation',
    wideLayout: true,
    keywords: ['workflow', 'procedure', 'etape', 'builder', 'modele', 'dupliquer']
  },
  {
    id: 'operational-units',
    label: 'Unités opérationnelles',
    shortLabel: 'Unités',
    description: 'Catalogue d’étapes Backbone, SLA unitaires, exigences note/photo et micro-étapes',
    icon: Sliders,
    group: 'organisation',
    wideLayout: true,
    keywords: ['unite', 'tache', 'backbone', 'micro-etape', 'photo', 'note']
  },
  {
    id: 'notifications',
    label: 'Notifications',
    shortLabel: 'Notifications',
    description: 'Canaux temps réel / e-mail et choix détaillé de chaque événement déclencheur',
    icon: Bell,
    group: 'organisation',
    keywords: ['notification', 'alerte', 'push', 'email', 'retard', 'commentaire']
  },
  {
    id: 'ldap',
    label: 'Annuaire AD / LDAP',
    shortLabel: 'AD / LDAP',
    description: 'Connecteur Active Directory LDAPS/StartTLS, mapping groupes/attributs, synchro et break-glass',
    icon: Server,
    group: 'integrations',
    keywords: ['ldap', 'active directory', 'ad', 'ldaps', 'starttls', 'bind', 'break-glass', 'synchro']
  },
  {
    id: 'smtp',
    label: 'Relais SMTP central',
    shortLabel: 'SMTP',
    description: 'Serveur relais mail d’entreprise, chiffrement TLS, quotas horaires, tests et journal d’envoi',
    icon: Mail,
    group: 'integrations',
    keywords: ['smtp', 'mail', 'email', 'relais', 'port', 'tls', 'test']
  },
  {
    id: 'permissions',
    label: 'Sécurité RBAC & Audit',
    shortLabel: 'RBAC & Audit',
    description: 'Matrice de permissions serveur, restrictions de périmètre (scopes) et journal d’audit exportable',
    icon: Shield,
    group: 'securite',
    wideLayout: true,
    keywords: ['rbac', 'permission', 'droit', 'audit', 'log', 'export', 'csv', 'json', 'securite']
  }
];

const GROUPS: Array<{ id: SettingNavItem['group'] | 'all'; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'general', label: 'Général & PDF' },
  { id: 'organisation', label: 'Organisation & Flux' },
  { id: 'integrations', label: 'Intégrations' },
  { id: 'securite', label: 'Sécurité & Audit' }
];

export function Settings() {
  const { currentUser } = useStore();
  const [activeTab, setActiveTab] = useState('general');
  const [activeGroup, setActiveGroup] = useState<SettingNavItem['group'] | 'all'>('all');
  const [settingsSearch, setSettingsSearch] = useState('');

  const visibleItems = useMemo(() => {
    const q = settingsSearch.trim().toLowerCase();
    return SETTING_ITEMS.filter((item) => {
      const matchGroup = q ? true : activeGroup === 'all' || item.group === activeGroup;
      if (!matchGroup) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.keywords.some((kw) => kw.toLowerCase().includes(q))
      );
    });
  }, [settingsSearch, activeGroup]);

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

  const activeItem = SETTING_ITEMS.find((i) => i.id === activeTab) || SETTING_ITEMS[0];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-in fade-in duration-200">
      {/* Header + Dedicated Internal Search */}
      <div className="flex shrink-0 flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Réglages</h1>
          <p className="mt-1 text-sm text-slate-400">
            Administration complète — identité, règles SLA, exports PDF, workflows, annuaire AD/LDAP, SMTP et RBAC
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={settingsSearch}
            onChange={(e) => setSettingsSearch(e.target.value)}
            placeholder="Trouver un paramètre (SLA, PDF, LDAP, RBAC…)"
            aria-label="Rechercher dans les réglages"
            className="liquid-input h-10 w-full rounded-xl pl-10 pr-9 text-xs placeholder:text-slate-400"
          />
          {settingsSearch && (
            <button
              type="button"
              onClick={() => setSettingsSearch('')}
              aria-label="Effacer la recherche"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-100"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Category Filter + Clean Horizontal Tabs (Zero secondary sidebar) */}
      <div
        data-tour="settings-nav"
        className="liquid-glass shrink-0 space-y-2.5 rounded-2xl p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-hairline)] pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Catégories de réglages">
            {GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setActiveGroup(g.id);
                  if (g.id !== 'all') {
                    const firstInGroup = SETTING_ITEMS.find((i) => i.group === g.id);
                    if (firstInGroup && activeItem.group !== g.id) {
                      setActiveTab(firstInGroup.id);
                    }
                  }
                }}
                className={`min-h-[32px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                  activeGroup === g.id
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-100'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums">
            {visibleItems.length} section{visibleItems.length > 1 ? 's' : ''} paramétrable{visibleItems.length > 1 ? 's' : ''}
          </span>
        </div>

        {visibleItems.length === 0 ? (
          <div className="flex items-center justify-between px-2 py-1 text-xs text-slate-400">
            <span>Aucun paramètre ne correspond à « {settingsSearch} ».</span>
            <button
              type="button"
              onClick={() => {
                setSettingsSearch('');
                setActiveGroup('all');
              }}
              className="cursor-pointer font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
            >
              Tout afficher
            </button>
          </div>
        ) : (
          <nav
            aria-label="Sections des réglages"
            className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar"
          >
            {visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  title={item.description}
                  className={`flex min-h-[38px] shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-1.5 text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs ring-1 ring-emerald-500/25 dark:text-emerald-300'
                      : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>
        )}
      </div>

      {/* Main Content Area: Centered 720px reading column for forms, full-width for matrices */}
      <div data-tour="settings-content" className="min-h-0 flex-1 overflow-y-auto pb-24 pr-1 custom-scrollbar">
        <div className={activeItem.wideLayout ? 'w-full' : 'mx-auto w-full max-w-[760px]'}>
          <div className="mb-4 flex items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-slate-200">{activeItem.label}</span>
            <span>·</span>
            <span>{activeItem.description}</span>
          </div>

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
  );
}
