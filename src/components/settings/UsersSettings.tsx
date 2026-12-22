import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { Badge } from '../ui/badge';
import {
  Mail,
  Briefcase,
  LayoutDashboard,
  KanbanSquare,
  CheckSquare,
  Calendar,
  BarChart3,
  Workflow,
  Settings,
  Plus,
  Search,
  UserX,
  UserCheck,
  Edit2
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { UserModal } from '../UserModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { User } from '../../types';

const AVAILABLE_SHORTCUTS = [
  { id: 'modules.dashboard' as const, label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'modules.kanban' as const, label: 'Kanban', icon: KanbanSquare },
  { id: 'modules.tasks' as const, label: 'Opérations', icon: CheckSquare },
  { id: 'modules.calendar' as const, label: 'Calendrier', icon: Calendar },
  { id: 'modules.analysis' as const, label: 'Analyses', icon: BarChart3 },
  { id: 'modules.workflow_settings' as const, label: 'Fonctionnalités & Workflows', icon: Workflow },
  { id: 'modules.admin' as const, label: 'Réglages Application', icon: Settings }
];

export function UsersSettings() {
  const { users, currentUser, authMode, sites, deleteUser, updateUser, showToast } = useStore();
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [userToToggle, setUserToToggle] = useState<User | null>(null);
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s.name])), [sites]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && u.isActive === false) return false;
      if (statusFilter === 'inactive' && u.isActive !== false) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
      );
    });
  }, [users, query, roleFilter, statusFilter]);

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col gap-3 border-b border-[var(--surface-hairline)] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Utilisateurs & rôles ({filteredUsers.length})</CardTitle>
            <CardDescription className="text-xs">
              {authMode === 'ldap'
                ? 'Comptes et rôles synchronisés depuis Active Directory (onglet AD / LDAP).'
                : 'Gestion des comptes locaux, périmètres de sites, accès par module et réinitialisations.'}
            </CardDescription>
          </div>
          {authMode !== 'ldap' && (
            <Button
              size="sm"
              onClick={() => {
                setEditingUser(null);
                setIsUserModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Ajouter un utilisateur
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-4 pt-4">
          {/* Inline Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher par nom, email ou service…"
                aria-label="Rechercher un utilisateur"
                className="liquid-input h-9 w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
              />
            </div>
            <select
              aria-label="Filtrer par rôle"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">Tous les rôles</option>
              <option value="Admin">Admin</option>
              <option value="Responsable Global">Responsable Global</option>
              <option value="Responsable Local">Responsable Local</option>
              <option value="Collaborateur">Collaborateur</option>
            </select>
            <select
              aria-label="Filtrer par statut de compte"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">Tous statuts</option>
              <option value="active">Actifs uniquement</option>
              <option value="inactive">Désactivés uniquement</option>
            </select>
          </div>

          {/* High-Density Full-Width Table */}
          <div className="overflow-x-auto rounded-2xl border border-[var(--surface-hairline)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Utilisateur</th>
                  <th className="px-4 py-3">Service & Périmètre</th>
                  <th className="px-4 py-3">Rôle & Source</th>
                  <th className="px-4 py-3">Accès modules</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {filteredUsers.map((user: User) => {
                  const isSelf = user.id === currentUser?.id;
                  const isActive = user.isActive !== false;
                  const siteLabels = (user.siteIds?.length ? user.siteIds : user.siteId ? [user.siteId] : [])
                    .map((id) => siteMap.get(id))
                    .filter(Boolean);

                  return (
                    <tr key={user.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9 border border-[var(--surface-hairline-strong)]">
                            <AvatarImage src={user.avatar} />
                            <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="truncate font-semibold text-slate-50">{user.name}</span>
                              {!isActive && <Badge variant="destructive">Désactivé</Badge>}
                            </div>
                            <span className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400">
                              <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="truncate">{user.email}</span>
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 font-medium text-slate-200">
                          <Briefcase className="h-3 w-3 text-slate-400" aria-hidden="true" />
                          {user.department || '—'}
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-400">
                          {siteLabels.length > 0 ? siteLabels.join(', ') : user.role === 'Admin' ? 'Tous sites' : 'Non assigné'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              user.role === 'Admin'
                                ? 'destructive'
                                : user.role.includes('Responsable')
                                  ? 'warning'
                                  : 'secondary'
                            }
                          >
                            {user.role}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {user.isLocal === false ? 'AD / LDAP' : 'Local'}
                          </Badge>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {AVAILABLE_SHORTCUTS.map((shortcut) => {
                            const hasAccess = user.allowedModules
                              ? user.allowedModules.includes(shortcut.id)
                              : shortcut.id === 'modules.admin'
                                ? user.role === 'Admin'
                                : shortcut.id === 'modules.workflow_settings'
                                  ? user.role === 'Admin' || user.role === 'Responsable Global'
                                  : true;

                            const Icon = shortcut.icon;
                            return (
                              <div
                                key={shortcut.id}
                                title={`${shortcut.label} : ${hasAccess ? 'Autorisé' : 'Interdit'}`}
                                className={`rounded-lg border p-1.5 transition-colors ${
                                  hasAccess
                                    ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600'
                                    : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-400 opacity-35'
                                }`}
                              >
                                <Icon className="h-3 w-3" aria-hidden="true" />
                              </div>
                            );
                          })}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingUser(user);
                              setIsUserModalOpen(true);
                            }}
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Éditer
                          </Button>
                          {!isSelf && authMode !== 'ldap' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className={
                                isActive
                                  ? 'text-red-500 hover:bg-red-500/10'
                                  : 'text-emerald-600 hover:bg-emerald-500/10'
                              }
                              onClick={() => setUserToToggle(user)}
                            >
                              {isActive ? (
                                <>
                                  <UserX className="h-3.5 w-3.5" aria-hidden="true" /> Désactiver
                                </>
                              ) : (
                                <>
                                  <UserCheck className="h-3.5 w-3.5" aria-hidden="true" /> Réactiver
                                </>
                              )}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-10 text-center text-xs text-slate-400">
                      Aucun utilisateur ne correspond aux filtres actifs.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <UserModal
        isOpen={isUserModalOpen}
        onClose={() => {
          setIsUserModalOpen(false);
          setEditingUser(null);
        }}
        user={editingUser}
      />

      <ConfirmDialog
        isOpen={!!userToToggle}
        onClose={() => setUserToToggle(null)}
        onConfirm={async () => {
          if (!userToToggle) return;
          if (userToToggle.isActive !== false) {
            const res = await deleteUser(userToToggle.id);
            showToast({
              message: res.ok ? `Compte « ${userToToggle.name} » désactivé` : res.error || 'Échec désactivation',
              type: res.ok ? 'info' : 'error'
            });
          } else {
            const res = await updateUser({ ...userToToggle, isActive: true });
            showToast({
              message: res.ok ? `Compte « ${userToToggle.name} » réactivé` : res.error || 'Échec réactivation',
              type: res.ok ? 'success' : 'error'
            });
          }
        }}
        title={
          userToToggle?.isActive !== false
            ? `Désactiver le compte « ${userToToggle?.name} » ?`
            : `Réactiver le compte « ${userToToggle?.name} » ?`
        }
        description={
          userToToggle?.isActive !== false
            ? "L'utilisateur ne pourra plus se connecter et ses sessions actives seront révoquées. Son historique d'opérations reste préservé."
            : "L'utilisateur retrouvera immédiatement son accès selon son rôle et son périmètre de sites."
        }
        variant={userToToggle?.isActive !== false ? 'destructive' : 'warning'}
        requireCheckboxLabel={
          userToToggle?.isActive !== false ? 'Je confirme la désactivation immédiate de cet accès.' : undefined
        }
        confirmLabel={userToToggle?.isActive !== false ? 'Désactiver le compte' : 'Réactiver le compte'}
      />
    </>
  );
}
