import React, { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Shield, Save, CheckCircle2, History, XCircle, Search, RefreshCw, AlertTriangle, Download } from 'lucide-react';
import { Role, PermissionAction, SiteScope } from '../../types';
import { api, getAccessToken } from '../../lib/api';
import { ConfirmDialog } from '../ui/ConfirmDialog';

const PERMISSION_GROUPS: Record<string, { label: string; actions: { id: PermissionAction; label: string }[] }> = {
  tasks: {
    label: 'Gestion des tâches',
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
    label: 'Gestion des workflows',
    actions: [
      { id: 'workflows.view', label: 'Voir les workflows' },
      { id: 'workflows.validate', label: 'Valider une étape' },
      { id: 'workflows.comment', label: 'Commenter une étape' },
      { id: 'workflows.edit', label: 'Modifier un workflow' }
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
      { id: 'modules.workflows', label: 'Module Workflows' },
      { id: 'modules.reports', label: 'Module Rapports' },
      { id: 'modules.admin', label: 'Administration' }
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
  const { currentUser, permissions, scopes, updatePermission, updateScope, saveRbacPolicy, showToast } = useStore();
  const [activeTab, setActiveTab] = useState<'matrix' | 'audit'>('matrix');
  const [activeGroup, setActiveGroup] = useState<string>('all');
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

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

  const handleToggle = (role: Role, action: PermissionAction, currentValue: boolean) => {
    if (!currentUser) return;
    updatePermission(currentUser.id, currentUser.name, role, action, !currentValue);
  };

  const handleScopeChange = (role: Role, scope: SiteScope) => {
    if (!currentUser) return;
    updateScope(currentUser.id, currentUser.name, role, scope);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-50">
            <Shield className="h-5 w-5 text-emerald-500" aria-hidden="true" />
            Rôles, permissions & journal d’audit
          </h2>
          <p className="mt-1 text-sm text-slate-400">Matrice RBAC dynamique et traçabilité serveur protégée</p>
        </div>
        <div className="liquid-pill inline-flex rounded-xl p-1">
          <button
            type="button"
            onClick={() => setActiveTab('matrix')}
            className={`min-h-[36px] cursor-pointer rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'matrix'
                ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs dark:text-emerald-300'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Matrice RBAC
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`min-h-[36px] cursor-pointer rounded-lg px-4 py-1.5 text-xs font-medium transition-colors ${
              activeTab === 'audit'
                ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs dark:text-emerald-300'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Journal d’audit
          </button>
        </div>
      </div>

      {activeTab === 'matrix' && (
        <div className="space-y-6">
          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Restrictions multi-sites (Scopes)
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                {ROLES.map((role) => (
                  <div key={`scope-${role}`} className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300">{role}</label>
                    <select
                      title={`Périmètre pour ${role}`}
                      value={scopes[role]}
                      disabled={role === 'Admin'}
                      onChange={(e) => handleScopeChange(role, e.target.value as SiteScope)}
                      className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {SCOPES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="liquid-glass flex flex-col items-center justify-between gap-4 rounded-2xl p-4 sm:flex-row">
            <div className="flex w-full items-center gap-2 overflow-x-auto pb-1 no-scrollbar sm:pb-0">
              <button
                type="button"
                onClick={() => setActiveGroup('all')}
                className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  activeGroup === 'all'
                    ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300'
                    : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-slate-100'
                }`}
              >
                Tous les modules
              </button>
              {Object.entries(PERMISSION_GROUPS).map(([key, group]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveGroup(key)}
                  className={`cursor-pointer whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    activeGroup === key
                      ? 'bg-emerald-500/15 text-emerald-700 ring-1 ring-emerald-500/30 dark:text-emerald-300'
                      : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {group.label}
                </button>
              ))}
            </div>

            <Button
              type="button"
              onClick={() => setConfirmSaveOpen(true)}
              disabled={isSaving}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {isSaving ? 'Application…' : 'Sauvegarder'}
            </Button>
          </div>

          {showSuccess && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              Les permissions ont été sauvegardées et appliquées côté serveur.
            </div>
          )}
          {saveError && (
            <div className="flex items-center gap-2 rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-300">
              <XCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              {saveError}
            </div>
          )}

          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                    <th className="sticky left-0 z-20 w-1/3 min-w-[200px] bg-[var(--surface-glass-strong)] p-4 text-xs font-semibold text-slate-300">
                      Permission / Action
                    </th>
                    {ROLES.map((role) => (
                      <th
                        key={`header-${role}`}
                        className="min-w-[140px] border-l border-[var(--surface-hairline)] p-4 text-center text-xs font-semibold text-slate-300"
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
                            className="sticky left-0 z-10 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400"
                          >
                            {group.label}
                          </td>
                        </tr>
                        {group.actions.map((action) => (
                          <tr
                            key={action.id}
                            className="group border-b border-[var(--surface-hairline)] transition-colors hover:bg-[var(--surface-subtle)]"
                          >
                            <td className="sticky left-0 z-10 border-r border-[var(--surface-hairline)] bg-inherit p-4 text-sm font-medium text-slate-100">
                              {action.label}
                              <div className="mt-0.5 font-mono text-[10px] text-slate-400 opacity-0 transition-opacity group-hover:opacity-100">
                                {action.id}
                              </div>
                            </td>
                            {ROLES.map((role) => {
                              const isGranted = permissions[role]?.[action.id] ?? false;
                              const disabled = action.id === 'modules.admin';
                              return (
                                <td
                                  key={`cell-${role}-${action.id}`}
                                  className="border-l border-[var(--surface-hairline)] p-4 text-center"
                                >
                                  <input
                                    type="checkbox"
                                    title={`${action.label} — ${role}`}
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
  'WORKFLOW_DELETED',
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
    fetchLogs();
  }, [fetchLogs]);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="space-y-4 border-b border-[var(--surface-hairline)]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <History className="h-5 w-5 text-emerald-500" aria-hidden="true" /> Journal d’audit sécurité serveur
            </CardTitle>
            <CardDescription className="tabular-nums">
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              className="liquid-input min-h-[40px] w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
            />
          </div>

          <select
            title="Filtrer par type d'événement"
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            className="liquid-input min-h-[40px] cursor-pointer rounded-xl px-3 text-xs"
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
            className="liquid-input min-h-[40px] cursor-pointer rounded-xl px-3 text-xs"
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
            className="liquid-input min-h-[40px] cursor-pointer rounded-xl px-3 text-xs"
          >
            <option value="all">Tous statuts</option>
            <option value="success">Succès</option>
            <option value="failure">Échec</option>
            <option value="denied">Refusé</option>
          </select>
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-300">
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
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-slate-400 tabular-nums">
                      {new Date(log.timestamp).toLocaleString('fr-FR')}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-100">
                      {log.eventType}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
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
                    <td className="px-4 py-3">
                      <div className="font-medium text-emerald-600 dark:text-emerald-400">
                        {log.actorEmail || log.actorId || 'Système'}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {log.actorRole ? `${log.actorRole} · ` : ''}
                        {log.ip || 'interne'}
                      </div>
                    </td>
                    <td className="max-w-md px-4 py-3 text-slate-400">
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
                    <td className="whitespace-nowrap px-4 py-3 text-right">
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
