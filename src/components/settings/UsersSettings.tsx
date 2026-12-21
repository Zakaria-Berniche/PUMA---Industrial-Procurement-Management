import React, { useState } from 'react';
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
  Settings,
  Plus
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { UserModal } from '../UserModal';
import { User } from '../../types';

const AVAILABLE_SHORTCUTS = [
  { id: 'modules.dashboard' as const, label: 'Tableau de bord', icon: LayoutDashboard },
  { id: 'modules.kanban' as const, label: 'Kanban', icon: KanbanSquare },
  { id: 'modules.tasks' as const, label: 'Opérations', icon: CheckSquare },
  { id: 'modules.calendar' as const, label: 'Calendrier', icon: Calendar },
  { id: 'modules.analysis' as const, label: 'Analyses', icon: BarChart3 },
  { id: 'modules.admin' as const, label: 'Administration', icon: Settings }
];

export function UsersSettings() {
  const { users, authMode } = useStore();
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Utilisateurs & rôles</CardTitle>
            <CardDescription>
              {authMode === 'ldap'
                ? 'Les comptes et rôles sont synchronisés depuis Active Directory (onglet Annuaire LDAP / AD).'
                : 'Gérez les comptes locaux, périmètres de sites et accès par module.'}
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
              Nouvel utilisateur
            </Button>
          )}
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {users.map((user: User) => (
              <div
                key={user.id}
                className="liquid-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 transition-colors hover:border-[var(--surface-hairline-strong)]"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <Avatar className="h-10 w-10 border border-[var(--surface-hairline-strong)]">
                    <AvatarImage src={user.avatar} />
                    <AvatarFallback>{user.name.charAt(0)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-slate-50">{user.name}</p>
                      <Badge variant="outline" className="text-[10px]">
                        {user.isLocal === false ? 'AD / LDAP' : 'Local'}
                      </Badge>
                      {user.isActive === false && <Badge variant="destructive">Désactivé</Badge>}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                      <span className="flex items-center gap-1">
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {user.email}
                      </span>
                      <span className="flex items-center gap-1">
                        <Briefcase className="h-3.5 w-3.5" aria-hidden="true" /> {user.department}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {AVAILABLE_SHORTCUTS.map((shortcut) => {
                        const hasAccess = user.allowedModules
                          ? user.allowedModules.includes(shortcut.id)
                          : user.role === 'Admin' || shortcut.id !== 'modules.admin';

                        const Icon = shortcut.icon;
                        return (
                          <div
                            key={shortcut.id}
                            title={`${shortcut.label} : ${hasAccess ? 'Autorisé' : 'Interdit'}`}
                            className={`rounded-lg border p-1.5 transition-colors ${
                              hasAccess
                                ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                                : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-slate-400 opacity-35'
                            }`}
                          >
                            <Icon className="h-3 w-3" aria-hidden="true" />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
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
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingUser(user);
                      setIsUserModalOpen(true);
                    }}
                  >
                    Éditer
                  </Button>
                </div>
              </div>
            ))}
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
    </>
  );
}
