import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Search, Eye, EyeOff, ChevronRight, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { NotificationsDropdown } from './NotificationsDropdown';
import { HelpMenuButton } from '../tutorial/HelpMenuButton';

const ROUTE_BREADCRUMBS: Array<{ prefix: string; label: string }> = [
  { prefix: '/tasks', label: 'Opérations' },
  { prefix: '/kanban', label: 'Tableau' },
  { prefix: '/calendar', label: 'Calendrier' },
  { prefix: '/analysis', label: 'Analyses' },
  { prefix: '/workflow-settings', label: 'Modèles & Règles' },
  { prefix: '/settings', label: 'Paramètres' },
  { prefix: '/profile', label: 'Mon profil' }
];

const SECTION_BREADCRUMB_LABELS: Record<string, string> = {
  general: 'Général & Règles SLA',
  reports: 'Apparence & Rapports PDF',
  users: 'Utilisateurs & Rôles',
  sites: 'Sites & Infrastructures',
  notifications: 'Notifications',
  ldap: 'Annuaire AD / LDAP',
  smtp: 'Relais SMTP central',
  permissions: 'Sécurité RBAC & Audit',
  'operational-units': 'Unités opérationnelles',
  workflows: 'Modèles de workflows',
  analysis: 'Critères d’analyses'
};

export function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const {
    currentUser,
    companyInfo,
    searchQuery,
    setSearchQuery,
    privacyMode,
    togglePrivacyMode,
    sidebarCollapsed,
    toggleSidebarCollapsed
  } = useStore();
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [syncedQuery, setSyncedQuery] = useState(searchQuery);

  if (syncedQuery !== searchQuery) {
    setSyncedQuery(searchQuery);
    setLocalQuery(searchQuery);
  }

  // 300ms debounce per ergonomic spec
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchQuery !== localQuery) {
        setSearchQuery(localQuery);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [localQuery, setSearchQuery, searchQuery]);

  const currentSection =
    ROUTE_BREADCRUMBS.find((r) => location.pathname.startsWith(r.prefix))?.label || 'Tableau de bord';
  const activeSubSectionKey = new URLSearchParams(location.search).get('section');
  const currentSubSection =
    (location.pathname.startsWith('/settings') || location.pathname.startsWith('/workflow-settings')) &&
    activeSubSectionKey
      ? SECTION_BREADCRUMB_LABELS[activeSubSectionKey] || null
      : null;
  const hasCockpitInlineSearch =
    location.pathname.startsWith('/tasks') ||
    location.pathname.startsWith('/kanban') ||
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/workflow-settings');

  const initials = (currentUser?.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <header className="liquid-chrome sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--surface-hairline)] px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
          aria-label={sidebarCollapsed ? 'Déplier le menu latéral (Ctrl+B)' : 'Réduire le menu latéral (Ctrl+B)'}
          title={sidebarCollapsed ? 'Déplier le menu latéral (Ctrl+B)' : 'Réduire le menu latéral (Ctrl+B)'}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>

        {/* Clear persistent Breadcrumb */}
        <nav aria-label="Fil d'Ariane" className="flex min-w-0 items-center gap-1.5 text-xs text-slate-400">
          <Link to="/" className="shrink-0 font-medium transition-colors hover:text-slate-50">
            {companyInfo.name || 'PUMA'}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
          <span className={currentSubSection ? 'truncate font-medium text-slate-300' : 'truncate font-semibold text-slate-100'}>
            {currentSection}
          </span>
          {currentSubSection && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
              <span className="truncate font-semibold text-slate-100">{currentSubSection}</span>
            </>
          )}
        </nav>

        {!hasCockpitInlineSearch && (
          <>
            <div className="mx-1 h-5 w-px bg-[var(--surface-hairline)]" />

            <div className="relative w-full max-w-md" data-tour="header-search">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={localQuery}
                onChange={(e) => setLocalQuery(e.target.value)}
                placeholder="Rechercher une opération, un site, un responsable…"
                aria-label="Rechercher dans la vue"
                className="h-10 w-full rounded-full border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] pl-10 pr-16 text-sm text-slate-50 placeholder:text-slate-400 transition-all focus:border-emerald-500/45 focus:bg-[var(--surface-glass-strong)] focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
              />
              <button
                type="button"
                onClick={() => window.dispatchEvent(new Event('puma:open-command-palette'))}
                aria-label="Ouvrir la palette de commandes (Ctrl+K)"
                title="Ouvrir la palette de commandes (Ctrl+K)"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer select-none rounded-md border border-[var(--surface-hairline)] bg-[var(--surface-glass)] px-1.5 py-0.5 font-mono text-[10px] text-slate-400 transition-colors hover:border-emerald-500/40 hover:text-slate-100"
              >
                Ctrl K
              </button>
            </div>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          data-tour="header-privacy"
          onClick={togglePrivacyMode}
          aria-pressed={privacyMode}
          aria-label={privacyMode ? 'Afficher les valeurs chiffrées' : 'Masquer les valeurs sensibles'}
          title={privacyMode ? 'Mode confidentialité actif — cliquer pour afficher' : 'Masquer montants et indicateurs sensibles'}
          className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-colors ${
            privacyMode
              ? 'bg-emerald-500/15 text-emerald-700'
              : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
          }`}
        >
          {privacyMode ? (
            <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
          ) : (
            <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
          )}
        </button>

        <NotificationsDropdown />

        <div className="mx-1 h-6 w-px bg-[var(--surface-hairline)]" />

        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--surface-subtle)]"
          title="Ouvrir mon profil"
        >
          <div className="text-right">
            <p className="text-sm font-medium leading-tight text-slate-50">{currentUser?.name}</p>
            <p className="text-[11px] text-slate-400">{currentUser?.department || currentUser?.role}</p>
          </div>
          {currentUser?.avatar ? (
            <img
              src={currentUser.avatar}
              alt={currentUser.name}
              className="h-9 w-9 rounded-full object-cover ring-1 ring-[var(--surface-hairline-strong)]"
            />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-semibold text-emerald-700">
              {initials}
            </div>
          )}
        </button>

        {/* Permanent Prominent Top-Right Help Trigger (Task 3) */}
        <HelpMenuButton />
      </div>
    </header>
  );
}
