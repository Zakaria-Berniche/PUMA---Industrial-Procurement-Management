import { StateCreator } from 'zustand';
import { Role, PermissionAction, SiteScope, AuditLog, User } from '../../types';
import { api } from '../../lib/api';

export interface PermissionsSlice {
  permissions: Record<Role, Record<PermissionAction, boolean>>;
  scopes: Record<Role, SiteScope>;
  auditLogs: AuditLog[];
  effectivePermissions: Record<PermissionAction, boolean> | null;
  effectiveScope: SiteScope | null;

  hasPermission: (user: User | null, action: PermissionAction) => boolean;
  getScope: (user: User | null) => SiteScope;
  updatePermission: (adminId: string, adminName: string, role: Role, action: PermissionAction, value: boolean) => void;
  updateScope: (adminId: string, adminName: string, role: Role, scope: SiteScope) => void;
  loadRbacPolicy: (isAdmin: boolean) => Promise<void>;
  saveRbacPolicy: () => Promise<{ ok: boolean; error?: string }>;
}

const DEFAULT_PERMISSIONS: Record<Role, Record<PermissionAction, boolean>> = {
  Admin: {
    'tasks.view': true,
    'tasks.create': true,
    'tasks.edit': true,
    'tasks.delete': true,
    'tasks.delegate': true,
    'tasks.assign': true,
    'tasks.close': true,
    'workflows.view': true,
    'workflows.validate': true,
    'workflows.comment': true,
    'workflows.edit': true,
    'modules.dashboard': true,
    'modules.kanban': true,
    'modules.tasks': true,
    'modules.calendar': true,
    'modules.analysis': true,
    'modules.workflows': true,
    'modules.workflow_settings': true,
    'modules.reports': true,
    'modules.admin': true,
    'workflow_settings.view': true,
    'workflow_settings.create': true,
    'workflow_settings.edit': true,
    'workflow_settings.delete': true
  },
  'Responsable Global': {
    'tasks.view': true,
    'tasks.create': true,
    'tasks.edit': true,
    'tasks.delete': true,
    'tasks.delegate': true,
    'tasks.assign': true,
    'tasks.close': true,
    'workflows.view': true,
    'workflows.validate': true,
    'workflows.comment': true,
    'workflows.edit': true,
    'modules.dashboard': true,
    'modules.kanban': true,
    'modules.tasks': true,
    'modules.calendar': true,
    'modules.analysis': true,
    'modules.workflows': true,
    'modules.workflow_settings': true,
    'modules.reports': true,
    'modules.admin': false,
    'workflow_settings.view': true,
    'workflow_settings.create': true,
    'workflow_settings.edit': true,
    'workflow_settings.delete': false
  },
  'Responsable Local': {
    'tasks.view': true,
    'tasks.create': true,
    'tasks.edit': true,
    'tasks.delete': false,
    'tasks.delegate': true,
    'tasks.assign': true,
    'tasks.close': true,
    'workflows.view': true,
    'workflows.validate': true,
    'workflows.comment': true,
    'workflows.edit': false,
    'modules.dashboard': true,
    'modules.kanban': true,
    'modules.tasks': true,
    'modules.calendar': true,
    'modules.analysis': true,
    'modules.workflows': false,
    'modules.workflow_settings': false,
    'modules.reports': true,
    'modules.admin': false,
    'workflow_settings.view': false,
    'workflow_settings.create': false,
    'workflow_settings.edit': false,
    'workflow_settings.delete': false
  },
  Collaborateur: {
    'tasks.view': true,
    'tasks.create': true,
    'tasks.edit': true,
    'tasks.delete': false,
    'tasks.delegate': false,
    'tasks.assign': false,
    'tasks.close': false,
    'workflows.view': true,
    'workflows.validate': false,
    'workflows.comment': true,
    'workflows.edit': false,
    'modules.dashboard': true,
    'modules.kanban': true,
    'modules.tasks': true,
    'modules.calendar': true,
    'modules.analysis': true,
    'modules.workflows': false,
    'modules.workflow_settings': false,
    'modules.reports': false,
    'modules.admin': false,
    'workflow_settings.view': false,
    'workflow_settings.create': false,
    'workflow_settings.edit': false,
    'workflow_settings.delete': false
  }
};

const DEFAULT_SCOPES: Record<Role, SiteScope> = {
  Admin: 'global',
  'Responsable Global': 'global',
  'Responsable Local': 'site',
  Collaborateur: 'own'
};

export const createPermissionsSlice: StateCreator<PermissionsSlice, [], [], PermissionsSlice> = (set, get) => ({
  permissions: DEFAULT_PERMISSIONS,
  scopes: DEFAULT_SCOPES,
  auditLogs: [],
  effectivePermissions: null,
  effectiveScope: null,

  hasPermission: (user: User | null, action: PermissionAction) => {
    if (!user) return false;
    if (action === 'modules.admin') return user.role === 'Admin';

    const effective = get().effectivePermissions;
    if (effective && typeof effective[action] === 'boolean') {
      return effective[action];
    }

    if (action.startsWith('modules.') && user.allowedModules) {
      return user.allowedModules.includes(action);
    }

    return get().permissions[user.role]?.[action] ?? false;
  },

  getScope: (user: User | null) => {
    if (!user) return 'own';
    if (user.role === 'Admin') return 'global';
    const effectiveScope = get().effectiveScope;
    if (effectiveScope) return effectiveScope;
    return get().scopes[user.role] ?? 'own';
  },

  updatePermission: (adminId, adminName, role, action, value) => {
    // Mirror server invariants in UI
    if (action === 'modules.admin') return;
    set((state) => {
      const newLog: AuditLog = {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        adminId,
        adminName,
        roleModified: role,
        permissionModified: action,
        newValue: value
      };

      return {
        permissions: {
          ...state.permissions,
          [role]: {
            ...state.permissions[role],
            [action]: value
          }
        },
        auditLogs: [newLog, ...state.auditLogs]
      };
    });
  },

  updateScope: (adminId, adminName, role, scope) => {
    // Mirror server invariant: Admin always stays global
    if (role === 'Admin') return;
    set((state) => {
      const newLog: AuditLog = {
        id: `log_${Date.now()}`,
        timestamp: new Date().toISOString(),
        adminId,
        adminName,
        roleModified: role,
        permissionModified: 'scope',
        newValue: scope
      };

      return {
        scopes: {
          ...state.scopes,
          [role]: scope
        },
        auditLogs: [newLog, ...state.auditLogs]
      };
    });
  },

  loadRbacPolicy: async (isAdmin: boolean) => {
    try {
      const mePolicy = await api.get<{
        permissions: Record<PermissionAction, boolean>;
        scope: SiteScope;
      }>('/rbac/me');
      set({
        effectivePermissions: mePolicy.permissions,
        effectiveScope: mePolicy.scope
      });

      if (isAdmin) {
        const full = await api.get<{
          permissions: Record<Role, Record<PermissionAction, boolean>>;
          scopes: Record<Role, SiteScope>;
          auditLogs: AuditLog[];
        }>('/admin/rbac');
        set({
          permissions: full.permissions,
          scopes: full.scopes,
          auditLogs: full.auditLogs || []
        });
      }
    } catch (err) {
      console.error('Failed to load RBAC policy:', err);
    }
  },

  saveRbacPolicy: async () => {
    try {
      const { permissions, scopes } = get();
      const saved = await api.put<{
        permissions: Record<Role, Record<PermissionAction, boolean>>;
        scopes: Record<Role, SiteScope>;
        auditLogs: AuditLog[];
      }>('/admin/rbac', { permissions, scopes });
      const mePolicy = await api
        .get<{ permissions: Record<PermissionAction, boolean>; scope: SiteScope }>('/rbac/me')
        .catch(() => null);
      set({
        permissions: saved.permissions,
        scopes: saved.scopes,
        auditLogs: saved.auditLogs || [],
        ...(mePolicy ? { effectivePermissions: mePolicy.permissions, effectiveScope: mePolicy.scope } : {})
      });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde RBAC' };
    }
  }
});
