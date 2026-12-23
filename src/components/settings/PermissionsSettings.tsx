import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  Shield,
  Save,
  CheckCircle2,
  History,
  XCircle,
  Search,
  RefreshCw,
  AlertTriangle,
  Download,
  SlidersHorizontal,
  Users
} from 'lucide-react';
import { Role, PermissionAction, SiteScope } from '../../types';
import { api, getAccessToken } from '../../lib/api';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup } from '../ui/SmartDrawer';

const PERMISSION_GROUPS: Record<
  string,
  { label: string; badge?: string; actions: { id: PermissionAction; label: string; hint?: string }[] }
> = {
  workflow_settings: {
    label: 'Réglages des Fonctionnalités & Workflows (Module Métier)',
    badge: 'Autonome',
    actions: [
      {
        id: 'workflow_settings.view',
        label: 'Lecture — Consulter unités, modèles & critères',
        hint: 'Accès en lecture au module Réglages des Fonctionnalités & Workflows'
      },
      {
        id: 'workflow_settings.create',
        label: 'Création — Ajouter unités, modèles & critères',
        hint: 'Autorise la création et la duplication de gabarits métier'
      },
      {
        id: 'workflow_settings.edit',
        label: 'Modification — Éditer unités, modèles & critères',
        hint: 'Autorise l’édition des processus et grilles d’évaluation'
      },
      {
        id: 'workflow_settings.delete',
        label: 'Suppression — Supprimer unités, modèles & critères',
        hint: 'Action sensible soumise à confirmation explicite et auditée'
      }
    ]
  },
  modules: {
    label: 'Accès aux modules',
    actions: [
      { id: 'modules.dashboard', label: 'Tableau de bord' },
      { id: 'modules.kanban', label: 'Module Kanban' },
      { id: 'modules.tasks', label: 'Mes opérations' },
      { id: 'modules.calendar', label: 'Module Calendrier' },
      { id: 'modules.analysis', label: 'Analyses & comparaisons' },
      { id: 'modules.workflows', label: 'Exécution des workflows' },
      {
        id: 'modules.workflow_settings',
        label: 'Réglages des Fonctionnalités & Workflows',
        hint: 'Indépendant de l’administration système'
      },
      { id: 'modules.reports', label: 'Module Rapports' },
      {
        id: 'modules.admin',
        label: 'Réglages de l’Application (Admin uniquement)',
        hint: 'Verrouillé au rôle Admin pour prévenir toute élévation de privilèges'
      }
    ]
  },
  tasks: {
    label: 'Gestion des tâches & opérations',
    actions: [
      { id: 'tasks.view', label: 'Voir les tâches' },
      { id: 'tasks.create', label: 'Créer une tâche' },
      { id: 'tasks.edit', label: 'Modifier une tâche' },
      { id: 'tasks.delete', label: 'Supprimer une tâche' },
      { id: 'tasks.delegate', label: 'Déléguer une tâche' },
      { id: 'tasks.assign', label: 'Assigner une tâche' },
      { id: 'tasks.close', label: 'Clôturer une tâche' }
    ]
  },
  workflows: {
    label: 'Exécution des étapes de workflow',
    actions: [
      { id: 'workflows.view', label: 'Voir les workflows' },
      { id: 'workflows.validate', label: 'Valider une étape' },
      { id: 'workflows.comment', label: 'Commenter une étape' },
      { id: 'workflows.edit', label: 'Modifier une séquence en cours' }
    ]
  }
};

const ROLES: Role[] = ['Admin', 'Responsable Global', 'Responsable Local', 'Collaborateur'];
const SCOPES: { id: SiteScope; label: string }[] = [
  { id: 'global', label: 'Accès Global (Toutes usines)' },
  { id: 'multi-site', label: 'Accès Multi-sites' },
  { id: 'site', label: 'Accès Site Uniquement' },
  { id: 'own', label: 'Ses tâches uniquement' }
];

export function PermissionsSettings() {
  const { currentUser, users, permissions, scopes, updatePermission, updateScope, saveRbacPolicy, showToast } = useStore();
  const [activeTab, setActiveTab] = useState<'matrix' | 'audit'>('matrix');
  const [activeGroup, setActiveGroup] = useState<string>('all');
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // XL Modal Role Configurator state
  const [configuringRole, setConfiguringRole] = useState<Role | null>(null);
  const [draftRolePerms, setDraftRolePerms] = useState<Record<PermissionAction, boolean> | null>(null);
  const [draftRoleScope, setDraftRoleScope] = useState<SiteScope>('own');
  const [confirmRoleModalSaveOpen, setConfirmRoleModalSaveOpen] = useState(false);

  const openRoleConfigurator = (role: Role) => {
    setConfiguringRole(role);
    setDraftRolePerms({ ...permissions[role] });
    setDraftRoleScope(scopes[role]);
  };

  const roleModalDirty = useMemo(() => {
    if (!configuringRole || !draftRolePerms) return false;
    return (
      draftRoleScope !== scopes[configuringRole] ||
      JSON.stringify(draftRolePerms) !== JSON.stringify(permissions[configuringRole])
    );
  }, [configuringRole, draftRolePerms, draftRoleScope, permissions, scopes]);

  const usersInConfiguringRole = useMemo(() => {
    if (!configuringRole) return [];
    return (users || []).filter((u) => u.role === configuringRole);
  }, [users, configuringRole]);

  const executeSaveRbac = async () => {
    setIsSaving(true);
    setSaveError('');
    const res = await saveRbacPolicy();
    setIsSaving(false);
    if (!res.ok) {
      setSaveError(res.error || 'Échec de la sauvegarde RBAC');
      return;
    }
    setShowSuccess(true);
    showToast({ message: 'Politique RBAC appliquée côté serveur', type: 'success' });
    setTimeout(() => setShowSuccess(false), 3000);
  };

  const applyToggleWithCoherence = (
    role: Role,
    action: PermissionAction,
    nextValue: boolean,
    applyFn: (act: PermissionAction, val: boolean) => void
  ) => {
    if (action === 'modules.admin') return;
    applyFn(action, nextValue);

    // Keep Module B access and granular CRUD rights ergonomically coherent
    if (
      nextValue &&
      (action === 'workflow_settings.create' ||
        action === 'workflow_settings.edit' ||
        action === 'workflow_settings.delete')
    ) {
      applyFn('workflow_settings.view', true);
      applyFn('modules.workflow_settings', true);
    } else if (nextValue && action === 'workflow_settings.view') {
      applyFn('modules.workflow_settings', true);
    } else if (nextValue && action === 'modules.workflow_settings') {
      applyFn('workflow_settings.view', true);
    } else if (!nextValue && (action === 'modules.workflow_settings' || action === 'workflow_settings.view')) {
      applyFn('modules.workflow_settings', false);
      applyFn('workflow_settings.view', false);
      applyFn('workflow_settings.create', false);
      applyFn('workflow_settings.edit', false);
      applyFn('workflow_settings.delete', false);
    }
  };

  const handleToggle = (role: Role, action: PermissionAction, currentValue: boolean) => {
    if (!currentUser) return;
    applyToggleWithCoherence(role, action, !currentValue, (act, val) =>
      updatePermission(currentUser.id, currentUser.name, role, act, val)
    );
  };

  const handleDraftRoleToggle = (action: PermissionAction, currentValue: boolean) => {
    if (!configuringRole || !draftRolePerms) return;
    const next = { ...draftRolePerms };
    applyToggleWithCoherence(configuringRole, action, !currentValue, (act, val) => {
      next[act] = val;
    });
    setDraftRolePerms(next);
  };

  const executeRoleModalSave = async () => {
    if (!currentUser || !configuringRole || !draftRolePerms) return;
    if (configuringRole !== 'Admin' && draftRoleScope !== scopes[configuringRole]) {
      updateScope(currentUser.id, currentUser.name, configuringRole, draftRoleScope);
    }
    for (const [act, val] of Object.entries(draftRolePerms) as Array<[PermissionAction, boolean]>) {
      if (act !== 'modules.admin' && permissions[configuringRole]?.[act] !== val) {
        updatePermission(currentUser.id, currentUser.name, configuringRole, act, val);
      }
    }
    await executeSaveRbac();
    setConfiguringRole(null);
    setDraftRolePerms(null);
  };

  const handleScopeChange = (role: Role, scope: SiteScope) => {
    if (!currentUser) return;
    updateScope(currentUser.id, currentUser.name, role, scope);
  };

  return (
    <div className="space-y-4">
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Shield className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[var(--foreground)]">Sécurité RBAC & Journal d’audit</h2>
            <p className="text-xs text-slate-400">
              Matrice granulaire incluant le module autonome « Réglages des Fonctionnalités & Workflows »
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="liquid-pill inline-flex rounded-xl p-1">
            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`min-h-[32px] cursor-pointer rounded-lg px-3.5 py-1 text-xs font-medium transition-colors ${
                activeTab === 'matrix'
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Matrice RBAC
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`min-h-[32px] cursor-pointer rounded-lg px-3.5 py-1 text-xs font-medium transition-colors ${
                activeTab === 'audit'
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Journal d’audit
            </button>
          </div>

          {activeTab === 'matrix' && (
            <Button type="button" size="sm" onClick={() => setConfirmSaveOpen(true)} disabled={isSaving}>
              <Save className="h-3.5 w-3.5" aria-hidden="true" />
              {isSaving ? 'Application…' : 'Enregistrer RBAC'}
            </Button>
          )}
        </div>
      </div>

      {activeTab === 'matrix' && (
        <div className="space-y-4">
          {showSuccess && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              Les permissions ont été sauvegardées et appliquées côté serveur.
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600">
              <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              {saveError}
            </div>
          )}

          {/* Role Cards with Scope + "Configurer" XL Modal trigger */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {ROLES.map((role) => {
              const roleUsersCount = (users || []).filter((u) => u.role === role).length;
              const wfRead = permissions[role]?.['workflow_settings.view'];
              const wfCrudCount = [
                permissions[role]?.['workflow_settings.view'],
                permissions[role]?.['workflow_settings.create'],
                permissions[role]?.['workflow_settings.edit'],
                permissions[role]?.['workflow_settings.delete']
              ].filter(Boolean).length;

              return (
                <Card key={`scope-${role}`}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-50">{role}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          {roleUsersCount} compte{roleUsersCount > 1 ? 's' : ''} · Module B :{' '}
                          <span className={wfRead ? 'font-medium text-emerald-600' : 'text-slate-400'}>
                            {wfCrudCount}/4 droits
                          </span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Configurer le rôle ${role}`}
                        className="h-8 px-2.5 text-[11px]"
                        onClick={() => openRoleConfigurator(role)}
                      >
                        <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                        Configurer
                      </Button>
                    </div>
                    <select
                      title={`Périmètre pour ${role}`}
                      value={scopes[role]}
                      disabled={role === 'Admin'}
                      onChange={(e) => handleScopeChange(role, e.target.value as SiteScope)}
                      className="liquid-input min-h-[36px] w-full cursor-pointer rounded-xl px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {SCOPES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* Group Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveGroup('all')}
              className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                activeGroup === 'all'
                  ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30'
                  : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-slate-100'
              }`}
            >
              Toutes les catégories
            </button>
            {Object.entries(PERMISSION_GROUPS).map(([key, group]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveGroup(key)}
                className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  activeGroup === key
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30'
                    : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-slate-100'
                }`}
              >
                {group.label}
              </button>
            ))}
          </div>

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                    <th className="sticky left-0 z-20 w-2/5 min-w-[260px] bg-[var(--surface-glass-strong)] px-4 py-3 text-xs font-semibold text-slate-300">
                      Permission / Action
                    </th>
                    {ROLES.map((role) => (
                      <th
                        key={`header-${role}`}
                        className="min-w-[130px] border-l border-[var(--surface-hairline)] px-4 py-3 text-center text-xs font-semibold text-slate-300"
                      >
                        {role}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(PERMISSION_GROUPS)
                    .filter(([key]) => activeGroup === 'all' || activeGroup === key)
                    .map(([key, group]) => (
                      <React.Fragment key={key}>
                        <tr className="border-b border-[var(--surface-hairline)] bg-emerald-500/[0.06]">
                          <td
                            colSpan={5}
                            className="sticky left-0 z-10 px-4 py-2 text-xs font-semibold uppercase tracking-wider text-emerald-700"
                          >
                            <div className="flex items-center gap-2">
                              <span>{group.label}</span>
                              {group.badge && (
                                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold normal-case text-emerald-700">
                                  {group.badge}
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                        {group.actions.map((action) => (
                          <tr
                            key={action.id}
                            className="group border-b border-[var(--surface-hairline)] transition-colors hover:bg-[var(--surface-subtle)]"
                          >
                            <td className="sticky left-0 z-10 border-r border-[var(--surface-hairline)] bg-inherit px-4 py-3 text-xs font-medium text-slate-100">
                              <div>{action.label}</div>
                              <div className="mt-0.5 flex items-center gap-2">
                                <span className="font-mono text-[10px] text-slate-400">{action.id}</span>
                                {action.hint && (
                                  <span className="hidden text-[10px] text-slate-400/80 xl:inline">· {action.hint}</span>
                                )}
                              </div>
                            </td>
                            {ROLES.map((role) => {
                              const isGranted = permissions[role]?.[action.id] ?? false;
                              const disabled = action.id === 'modules.admin';
                              return (
                                <td
                                  key={`cell-${role}-${action.id}`}
                                  className="border-l border-[var(--surface-hairline)] px-4 py-3 text-center"
                                >
                                  <input
                                    type="checkbox"
                                    title={`${action.label} — ${role}`}
                                    aria-label={`${action.label} — ${role}`}
                                    checked={isGranted}
                                    onChange={() => handleToggle(role, action.id, isGranted)}
                                    disabled={disabled}
                                    className="h-4 w-4 cursor-pointer accent-emerald-600 disabled:cursor-not-allowed disabled:opacity-45"
                                  />
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {activeTab === 'audit' && <AuditLogsViewer />}

      {/* XL Full-Screen Role Configuration Modal */}
      <Modal
        isOpen={Boolean(configuringRole && draftRolePerms)}
        onClose={() => {
          setConfiguringRole(null);
          setDraftRolePerms(null);
        }}
        size="full"
        testId="role-config-modal"
        hasUnsavedChanges={roleModalDirty}
        preventClose={isSaving}
        headerLeft={
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Shield className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title={configuringRole ? `Configurer le rôle — ${configuringRole}` : 'Configurer le rôle'}
        subtitle="Réglages de l’Application · Sécurité RBAC & Audit"
        headerRight={
          configuringRole ? (
            <div className="hidden items-center gap-2 sm:flex">
              <Badge variant="outline" className="tabular-nums">
                {usersInConfiguringRole.length} utilisateur{usersInConfiguringRole.length > 1 ? 's' : ''}
              </Badge>
              <Badge variant="secondary">{SCOPES.find((s) => s.id === draftRoleScope)?.label}</Badge>
            </div>
          ) : undefined
        }
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setConfiguringRole(null);
                setDraftRolePerms(null);
              }}
              disabled={isSaving}
            >
              Annuler
            </Button>
            <Button
              type="button"
              onClick={() => setConfirmRoleModalSaveOpen(true)}
              disabled={isSaving || !roleModalDirty}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Enregistrer
            </Button>
          </div>
        }
        bodyClassName="p-6"
      >
        {configuringRole && draftRolePerms && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Left Column: Scope + Module B Granular Rights + Modules */}
            <div className="space-y-4">
              <div className="liquid-glass space-y-3 rounded-2xl p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Périmètre multi-sites (Scope)
                </h3>
                <select
                  aria-label="Périmètre du rôle"
                  value={draftRoleScope}
                  disabled={configuringRole === 'Admin'}
                  onChange={(e) => setDraftRoleScope(e.target.value as SiteScope)}
                  className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {SCOPES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="liquid-glass space-y-3 rounded-2xl p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                    {PERMISSION_GROUPS.workflow_settings.label}
                  </h3>
                  <Badge variant="success" className="text-[10px]">
                    Indépendant Admin
                  </Badge>
                </div>
                <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                  {PERMISSION_GROUPS.workflow_settings.actions.map((act) => {
                    const checked = draftRolePerms[act.id] ?? false;
                    return (
                      <label
                        key={act.id}
                        className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--surface-glass)]"
                      >
                        <div>
                          <span className="block text-xs font-semibold text-slate-100">{act.label}</span>
                          {act.hint && <span className="text-[11px] text-slate-400">{act.hint}</span>}
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleDraftRoleToggle(act.id, checked)}
                          className="h-4 w-4 shrink-0 accent-emerald-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="liquid-glass space-y-3 rounded-2xl p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  {PERMISSION_GROUPS.modules.label}
                </h3>
                <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                  {PERMISSION_GROUPS.modules.actions.map((act) => {
                    const checked = draftRolePerms[act.id] ?? false;
                    const disabled = act.id === 'modules.admin';
                    return (
                      <label
                        key={act.id}
                        className={`flex items-center justify-between gap-3 px-4 py-2.5 ${
                          disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer hover:bg-[var(--surface-glass)]'
                        }`}
                      >
                        <span className="text-xs font-medium text-slate-100">{act.label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={() => handleDraftRoleToggle(act.id, checked)}
                          className="h-4 w-4 shrink-0 accent-emerald-600"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Tasks + Workflow Execution + Impacted Users SmartDrawer */}
            <div className="space-y-4">
              {(['tasks', 'workflows'] as const).map((groupKey) => (
                <div key={groupKey} className="liquid-glass space-y-3 rounded-2xl p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {PERMISSION_GROUPS[groupKey].label}
                  </h3>
                  <div className="divide-y divide-[var(--surface-hairline)] overflow-hidden rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                    {PERMISSION_GROUPS[groupKey].actions.map((act) => {
                      const checked = draftRolePerms[act.id] ?? false;
                      return (
                        <label
                          key={act.id}
                          className="flex cursor-pointer items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--surface-glass)]"
                        >
                          <span className="text-xs font-medium text-slate-100">{act.label}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleDraftRoleToggle(act.id, checked)}
                            className="h-4 w-4 shrink-0 accent-emerald-600"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}

              <SmartDrawerGroup>
                <SmartDrawer
                  id={`role-users-${configuringRole}`}
                  title={`Comptes impactés (${configuringRole})`}
                  icon={<Users className="h-3.5 w-3.5" />}
                  hasChange={usersInConfiguringRole.length > 0}
                  lastStep={
                    usersInConfiguringRole.length > 0
                      ? usersInConfiguringRole.slice(0, 3).map((u) => u.name).join(', ')
                      : 'Aucun compte rattaché à ce rôle'
                  }
                  totalItems={usersInConfiguringRole.length}
                >
                  {usersInConfiguringRole.length === 0 ? (
                    <p className="text-xs text-slate-400">Aucun compte utilisateur n’est actuellement rattaché à ce rôle.</p>
                  ) : (
                    <ul className="divide-y divide-[var(--surface-hairline)] text-xs">
                      {usersInConfiguringRole.map((u) => (
                        <li key={u.id} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                          <span className="font-medium text-slate-100">{u.name}</span>
                          <span className="text-slate-400">{u.email}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </SmartDrawer>
              </SmartDrawerGroup>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={executeSaveRbac}
        isLoading={isSaving}
        title="Appliquer la nouvelle matrice RBAC ?"
        description="Les modifications de permissions et de périmètres (scopes) prennent effet immédiatement pour tous les utilisateurs connectés et sont journalisées dans l’audit sécurité."
        variant="warning"
        requireCheckboxLabel="Je confirme l’application immédiate de ces droits d’accès."
        confirmLabel="Appliquer la matrice RBAC"
      />

      <ConfirmDialog
        isOpen={confirmRoleModalSaveOpen}
        onClose={() => setConfirmRoleModalSaveOpen(false)}
        onConfirm={executeRoleModalSave}
        isLoading={isSaving}
        title={configuringRole ? `Appliquer les droits du rôle « ${configuringRole} » ?` : 'Appliquer les droits ?'}
        description={`Ces permissions s’appliqueront immédiatement aux ${usersInConfiguringRole.length} compte(s) rattaché(s) et seront consignées dans le journal d’audit.`}
        variant="warning"
        requireCheckboxLabel="Je confirme la modification de ce rôle RBAC."
        confirmLabel="Appliquer et enregistrer"
      />
    </div>
  );
}

interface ServerAuditEntry {
  id: string;
  timestamp: string;
  correlationId: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  actorId: string | null;
  actorEmail: string | null;
  actorRole: string | null;
  ip: string | null;
  targetType: string | null;
  targetId: string | null;
  status: 'success' | 'failure' | 'denied';
  details: Record<string, unknown> | null;
}

const EVENT_TYPE_OPTIONS = [
  'all',
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'LOGIN_RATE_LIMITED',
  'BREAKGLASS_LOGIN',
  'LOGOUT',
  'TOKEN_REFRESH_FAILURE',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'USER_CREATED',
  'USER_UPDATED',
  'ROLE_CHANGED',
  'USER_DEACTIVATED',
  'RBAC_UPDATED',
  'AUDIT_LOG_EXPORTED',
  'LDAP_CONFIG_UPDATED',
  'LDAP_PLAINTEXT_WARNING',
  'LDAP_SYNC_EXECUTED',
  'SMTP_CONFIG_UPDATED',
  'EMAIL_SENT',
  'EMAIL_FAILED',
  'SITE_CREATED',
  'SITE_ARCHIVED',
  'SITE_RESTORED',
  'TASK_DELETED',
  'WORKFLOW_CREATED',
  'WORKFLOW_UPDATED',
  'WORKFLOW_DELETED',
  'OPERATIONAL_UNIT_CREATED',
  'OPERATIONAL_UNIT_UPDATED',
  'OPERATIONAL_UNIT_DELETED',
  'ANALYSIS_SETTINGS_UPDATED',
  'SETTINGS_UPDATED',
  'ACCESS_DENIED'
];

function AuditLogsViewer() {
  const [logs, setLogs] = useState<ServerAuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [eventTypeFilter, setEventTypeFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [exporting, setExporting] = useState<'csv' | 'json' | null>(null);

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (eventTypeFilter !== 'all') params.set('eventType', eventTypeFilter);
    if (severityFilter !== 'all') params.set('severity', severityFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    return params;
  }, [eventTypeFilter, severityFilter, statusFilter, searchTerm]);

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = buildFilterParams();
      params.set('limit', '100');

      const res = await api.get<{ total: number; logs: ServerAuditEntry[] }>(
        `/admin/audit-logs?${params.toString()}`
      );
      setLogs(res.logs || []);
      setTotal(res.total || 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger le journal d'audit serveur");
    } finally {
      setLoading(false);
    }
  }, [buildFilterParams]);

  const handleExport = async (format: 'csv' | 'json') => {
    setExporting(format);
    setError('');
    try {
      const params = buildFilterParams();
      params.set('format', format);
      const token = getAccessToken();
      const res = await fetch(`/api/admin/audit-logs/export?${params.toString()}`, {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (!res.ok) {
        throw new Error("Échec de l'export du journal d'audit");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `puma-audit-logs-${new Date().toISOString().slice(0, 10)}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      fetchLogs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'export");
    } finally {
      setExporting(null);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const params = buildFilterParams();
    params.set('limit', '100');

    api
      .get<{ total: number; logs: ServerAuditEntry[] }>(`/admin/audit-logs?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setLogs(res.logs || []);
        setTotal(res.total || 0);
        setError('');
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Impossible de charger le journal d'audit serveur");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [buildFilterParams]);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="space-y-3 border-b border-[var(--surface-hairline)]">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4.5 w-4.5 text-emerald-500" aria-hidden="true" /> Journal d’audit sécurité serveur
            </CardTitle>
            <CardDescription className="text-xs tabular-nums">
              Journal horodaté en ajout seul (rétention 12 mois) — {total} événement(s) correspondant(s)
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => handleExport('csv')} disabled={exporting !== null}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting === 'csv' ? 'Export…' : 'CSV'}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => handleExport('json')} disabled={exporting !== null}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {exporting === 'json' ? 'Export…' : 'JSON'}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={fetchLogs} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Actualiser
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              placeholder="E-mail, cible, détails…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="liquid-input min-h-[38px] w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
            />
          </div>

          <select
            title="Filtrer par type d'événement"
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            className="liquid-input min-h-[38px] cursor-pointer rounded-xl px-3 text-xs"
          >
            {EVENT_TYPE_OPTIONS.map((ev) => (
              <option key={ev} value={ev}>
                {ev === 'all' ? 'Tous les événements' : ev}
              </option>
            ))}
          </select>

          <select
            title="Filtrer par sévérité"
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="liquid-input min-h-[38px] cursor-pointer rounded-xl px-3 text-xs"
          >
            <option value="all">Toutes sévérités</option>
            <option value="critical">Critique</option>
            <option value="warning">Avertissement</option>
            <option value="info">Information</option>
          </select>

          <select
            title="Filtrer par statut"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="liquid-input min-h-[38px] cursor-pointer rounded-xl px-3 text-xs"
          >
            <option value="all">Tous statuts</option>
            <option value="success">Succès</option>
            <option value="failure">Échec</option>
            <option value="denied">Refusé</option>
          </select>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Date & heure</th>
                <th className="px-4 py-3 font-semibold">Événement</th>
                <th className="px-4 py-3 font-semibold">Sévérité</th>
                <th className="px-4 py-3 font-semibold">Acteur / IP</th>
                <th className="px-4 py-3 font-semibold">Cible & détails</th>
                <th className="px-4 py-3 text-right font-semibold">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--surface-hairline)]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                    Chargement du journal d’audit sécurité…
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                    Aucun événement de sécurité enregistré pour ces critères.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-400 tabular-nums">
                      {new Date(log.timestamp).toLocaleString('fr-FR')}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono font-semibold text-slate-100">
                      {log.eventType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      <Badge
                        variant={
                          log.severity === 'critical'
                            ? 'destructive'
                            : log.severity === 'warning'
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {log.severity}
                      </Badge>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-emerald-600">
                        {log.actorEmail || log.actorId || 'Système'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {log.actorRole ? `${log.actorRole} · ` : ''}
                        {log.ip || 'interne'}
                      </div>
                    </td>
                    <td className="max-w-md px-4 py-2.5 text-slate-400">
                      {log.targetType && (
                        <span className="mr-2 inline-block rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                          {log.targetType}
                          {log.targetId ? `:${log.targetId}` : ''}
                        </span>
                      )}
                      {log.details && (
                        <span className="break-all font-mono text-[10px] text-slate-400">
                          {JSON.stringify(log.details)}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <Badge
                        variant={
                          log.status === 'success' ? 'success' : log.status === 'denied' ? 'destructive' : 'warning'
                        }
                      >
                        {log.status}
                      </Badge>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
