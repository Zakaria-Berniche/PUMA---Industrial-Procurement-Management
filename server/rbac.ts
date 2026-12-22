import type Database from 'better-sqlite3';

export const VALID_ROLES = [
  'Admin',
  'Responsable Global',
  'Responsable Local',
  'Collaborateur'
] as const;

export type Role = (typeof VALID_ROLES)[number];

export const VALID_SCOPES = ['global', 'multi-site', 'site', 'own'] as const;
export type SiteScope = (typeof VALID_SCOPES)[number];

export const VALID_PERMISSION_ACTIONS = [
  'tasks.view',
  'tasks.create',
  'tasks.edit',
  'tasks.delete',
  'tasks.delegate',
  'tasks.assign',
  'tasks.close',
  'workflows.view',
  'workflows.validate',
  'workflows.comment',
  'workflows.edit',
  'modules.dashboard',
  'modules.kanban',
  'modules.tasks',
  'modules.calendar',
  'modules.analysis',
  'modules.workflows',
  'modules.workflow_settings',
  'modules.reports',
  'modules.admin',
  'workflow_settings.view',
  'workflow_settings.create',
  'workflow_settings.edit',
  'workflow_settings.delete'
] as const;

export type PermissionAction = (typeof VALID_PERMISSION_ACTIONS)[number];

export interface RbacAuditLog {
  id: string;
  timestamp: string;
  adminId: string;
  adminName: string;
  roleModified: Role;
  permissionModified: PermissionAction | 'scope';
  newValue: boolean | SiteScope;
}

export interface RbacPolicy {
  permissions: Record<Role, Record<PermissionAction, boolean>>;
  scopes: Record<Role, SiteScope>;
  auditLogs: RbacAuditLog[];
}

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  siteId?: string | null;
  siteIds?: string[];
  department: string;
  avatar?: string;
  phone?: string;
  position?: string;
  themePreference?: 'light' | 'dark' | 'system';
  createdAt?: string;
  lastLogin?: string;
  isActive: boolean;
  isLocal?: boolean;
  mustChangePassword?: boolean;
  allowedModules?: PermissionAction[];
  dashboardWidgetOrder?: string[];
  notificationPreferences?: {
    email?: boolean;
    push?: boolean;
    taskAssigned?: boolean;
    workflowStepCompleted?: boolean;
    validationRequired?: boolean;
    taskOverdue?: boolean;
    newComment?: boolean;
    taskCompleted?: boolean;
  };
}

export const DEFAULT_PERMISSIONS: Record<Role, Record<PermissionAction, boolean>> = {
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

export const DEFAULT_SCOPES: Record<Role, SiteScope> = {
  Admin: 'global',
  'Responsable Global': 'global',
  'Responsable Local': 'site',
  Collaborateur: 'own'
};

export function createDefaultRbacPolicy(): RbacPolicy {
  return {
    permissions: {
      Admin: { ...DEFAULT_PERMISSIONS.Admin },
      'Responsable Global': { ...DEFAULT_PERMISSIONS['Responsable Global'] },
      'Responsable Local': { ...DEFAULT_PERMISSIONS['Responsable Local'] },
      Collaborateur: { ...DEFAULT_PERMISSIONS.Collaborateur }
    },
    scopes: { ...DEFAULT_SCOPES },
    auditLogs: []
  };
}

export interface RbacPolicyInput {
  permissions?: Partial<Record<Role, Partial<Record<PermissionAction, boolean>>>>;
  scopes?: Partial<Record<Role, SiteScope>>;
  auditLogs?: RbacAuditLog[];
}

/**
 * Hard security invariants that cannot be weakened even via Admin UI misconfiguration.
 */
export function enforceRbacInvariants(policy: RbacPolicyInput): RbacPolicy {
  const normalized = createDefaultRbacPolicy();

  for (const role of VALID_ROLES) {
    const incomingRolePerms = policy.permissions?.[role] || {};
    for (const action of VALID_PERMISSION_ACTIONS) {
      if (typeof incomingRolePerms[action] === 'boolean') {
        normalized.permissions[role][action] = incomingRolePerms[action];
      }
    }
    const incomingScope = policy.scopes?.[role];
    if (incomingScope && (VALID_SCOPES as readonly string[]).includes(incomingScope)) {
      normalized.scopes[role] = incomingScope;
    }
  }

  // Invariant 1: Admin always retains modules.admin and global scope (prevents lockout)
  normalized.permissions.Admin['modules.admin'] = true;
  normalized.scopes.Admin = 'global';

  // Invariant 2: Non-Admin roles can never receive modules.admin
  normalized.permissions['Responsable Global']['modules.admin'] = false;
  normalized.permissions['Responsable Local']['modules.admin'] = false;
  normalized.permissions.Collaborateur['modules.admin'] = false;

  normalized.auditLogs = Array.isArray(policy.auditLogs) ? policy.auditLogs.slice(0, 500) : [];
  return normalized;
}

export function getRbacPolicy(db: Database.Database): RbacPolicy {
  const row = db.prepare(`SELECT data FROM settings WHERE id = 'rbac_policy'`).get() as { data: string } | undefined;
  if (!row) {
    return createDefaultRbacPolicy();
  }
  try {
    const parsed = JSON.parse(row.data) as RbacPolicyInput;
    return enforceRbacInvariants(parsed);
  } catch {
    return createDefaultRbacPolicy();
  }
}

export function saveRbacPolicy(
  db: Database.Database,
  nextInput: { permissions: Record<Role, Partial<Record<PermissionAction, boolean>>>; scopes: Record<Role, SiteScope> },
  actor: { id: string; name: string }
): RbacPolicy {
  const current = getRbacPolicy(db);
  const candidate = enforceRbacInvariants({
    permissions: nextInput.permissions,
    scopes: nextInput.scopes,
    auditLogs: current.auditLogs
  });

  const newLogs: RbacAuditLog[] = [];
  const now = new Date().toISOString();

  for (const role of VALID_ROLES) {
    if (current.scopes[role] !== candidate.scopes[role]) {
      newLogs.push({
        id: `rbac_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        timestamp: now,
        adminId: actor.id,
        adminName: actor.name,
        roleModified: role,
        permissionModified: 'scope',
        newValue: candidate.scopes[role]
      });
    }
    for (const action of VALID_PERMISSION_ACTIONS) {
      if (current.permissions[role][action] !== candidate.permissions[role][action]) {
        newLogs.push({
          id: `rbac_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          timestamp: now,
          adminId: actor.id,
          adminName: actor.name,
          roleModified: role,
          permissionModified: action,
          newValue: candidate.permissions[role][action]
        });
      }
    }
  }

  candidate.auditLogs = [...newLogs, ...current.auditLogs].slice(0, 500);

  db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('rbac_policy', ?)`).run(JSON.stringify(candidate));
  return candidate;
}

export function hasPermission(policy: RbacPolicy, user: SafeUser | null, action: PermissionAction): boolean {
  if (!user || !user.isActive) return false;
  if (action === 'modules.admin') {
    return user.role === 'Admin';
  }
  if (action.startsWith('modules.') && Array.isArray(user.allowedModules)) {
    return user.allowedModules.includes(action);
  }
  return policy.permissions[user.role]?.[action] ?? false;
}

export function getUserScope(policy: RbacPolicy, user: SafeUser | null): SiteScope {
  if (!user) return 'own';
  if (user.role === 'Admin') return 'global';
  return policy.scopes[user.role] ?? 'own';
}

export function getEffectivePermissions(policy: RbacPolicy, user: SafeUser): Record<PermissionAction, boolean> {
  const result = {} as Record<PermissionAction, boolean>;
  for (const action of VALID_PERMISSION_ACTIONS) {
    result[action] = hasPermission(policy, user, action);
  }
  return result;
}

export function getUserAllowedSites(user: SafeUser): string[] {
  const sites = new Set<string>();
  if (Array.isArray(user.siteIds)) {
    for (const id of user.siteIds) {
      if (typeof id === 'string' && id.trim()) sites.add(id);
    }
  }
  if (typeof user.siteId === 'string' && user.siteId.trim()) {
    sites.add(user.siteId);
  }
  return Array.from(sites);
}

export function canAccessTask(
  policy: RbacPolicy,
  user: SafeUser,
  task: { siteId?: string; assigneeId?: string; managerId?: string }
): boolean {
  if (!user.isActive) return false;
  const scope = getUserScope(policy, user);

  if (scope === 'global') return true;
  if (scope === 'own') {
    const isOwner = task.assigneeId === user.id || task.managerId === user.id;
    if (!isOwner) return false;
    const allowedSites = getUserAllowedSites(user);
    if (allowedSites.length > 0 && task.siteId && !allowedSites.includes(task.siteId)) {
      return false;
    }
    return true;
  }

  // 'site' or 'multi-site'
  const allowedSites = getUserAllowedSites(user);
  if (allowedSites.length === 0) {
    return task.assigneeId === user.id || task.managerId === user.id;
  }
  return Boolean(task.siteId && allowedSites.includes(task.siteId));
}
