import React, { useState } from 'react';
import { useStore } from '../store/useStore';
import { Settings2, Users, Building2, Workflow, Shield, Bell, FileText, BarChart3, Server, Mail, Sliders } from 'lucide-react';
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
  group: 'plateforme' | 'organisation' | 'securite';
}

const SETTING_ITEMS: SettingNavItem[] = [
  { id: 'general', label: 'Général & Société', icon: Settings2, group: 'plateforme' },
  { id: 'reports', label: 'Design des rapports', icon: FileText, group: 'plateforme' },
  { id: 'analysis', label: 'Règles d’analyses', icon: BarChart3, group: 'plateforme' },
  { id: 'workflows', label: 'Modèles de workflows', icon: Workflow, group: 'plateforme' },
  { id: 'operational-units', label: 'Unités opérationnelles', icon: Sliders, group: 'plateforme' },
  { id: 'users', label: 'Utilisateurs & comptes', icon: Users, group: 'organisation' },
  { id: 'sites', label: 'Sites & archivage', icon: Building2, group: 'organisation' },
  { id: 'notifications', label: 'Règles de notifications', icon: Bell, group: 'organisation' },
  { id: 'permissions', label: 'RBAC & Journal d’audit', icon: Shield, group: 'securite' },
  { id: 'ldap', label: 'Annuaire AD / LDAP', icon: Server, group: 'securite' },
  { id: 'smtp', label: 'Relais SMTP central', icon: Mail, group: 'securite' }
];

const GROUPS: Array<{ id: SettingNavItem['group']; label: string }> = [
  { id: 'plateforme', label: 'Plateforme' },
  { id: 'organisation', label: 'Organisation' },
  { id: 'securite', label: 'Sécurité & Connecteurs' }
];

export function Settings() {
  const { currentUser } = useStore();
  const [activeTab, setActiveTab] = useState('general');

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

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 animate-in fade-in duration-300">
      <div className="flex shrink-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Paramètres</h1>
          <p className="mt-1 text-sm text-slate-400">Administration centralisée, connecteurs AD/SMTP et sécurité RBAC</p>
        </div>

        {/* Mobile category selector (no horizontal overflow) */}
        <select
          aria-label="Choisir une section de paramètres"
          value={activeTab}
          onChange={(e) => setActiveTab(e.target.value)}
          className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] px-3.5 text-sm font-medium text-slate-100 lg:hidden"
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

      {/* 2-Pane Independent-Scroll Cockpit */}
      <div className="flex min-h-0 flex-1 gap-5">
        {/* Desktop Settings Rail */}
        <nav
          data-tour="settings-nav"
          aria-label="Sections des paramètres"
          className="liquid-glass hidden w-64 shrink-0 flex-col space-y-5 overflow-y-auto rounded-2xl p-3.5 custom-scrollbar lg:flex"
        >
          {GROUPS.map((group) => (
            <div key={group.id} className="space-y-1">
              <p className="px-3 pb-1 text-[11px] font-medium text-slate-400">{group.label}</p>
              {SETTING_ITEMS.filter((i) => i.group === group.id).map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300 shadow-[inset_0_0_0_1px_rgba(16,185,129,0.22)]'
                        : 'text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Independent Content Panel */}
        <div data-tour="settings-content" className="min-w-0 flex-1 overflow-y-auto pr-1 pb-6 custom-scrollbar">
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
