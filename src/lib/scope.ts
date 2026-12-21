import type { Objective, Site, SiteScope, User } from '../types';

export function getUserAllowedSiteIds(user: User | null): string[] {
  if (!user) return [];
  const ids = new Set<string>();
  if (Array.isArray(user.siteIds)) {
    for (const id of user.siteIds) {
      if (typeof id === 'string' && id.trim()) ids.add(id);
    }
  }
  if (typeof user.siteId === 'string' && user.siteId.trim()) {
    ids.add(user.siteId);
  }
  return Array.from(ids);
}

/**
 * Returns active (non-archived) sites visible to the user according to their RBAC scope (C10).
 */
export function getVisibleSites(sites: Site[] | undefined, user: User | null, scope: SiteScope): Site[] {
  const activeSites = (sites || []).filter((s) => !s.isArchived);
  if (!user) return [];
  if (scope === 'global' || user.role === 'Admin') {
    return activeSites;
  }
  const allowed = getUserAllowedSiteIds(user);
  if (allowed.length === 0) return activeSites;
  return activeSites.filter((s) => allowed.includes(s.id));
}

/**
 * Mirrors server/rbac.ts canAccessTask for strict UI alignment with backend site isolation (C10).
 */
export function canViewObjective(
  objective: Pick<Objective, 'siteId' | 'assigneeId' | 'managerId'>,
  user: User | null,
  scope: SiteScope
): boolean {
  if (!user) return false;
  if (scope === 'global' || user.role === 'Admin') return true;

  const allowedSites = getUserAllowedSiteIds(user);

  if (scope === 'own') {
    const isOwner = objective.assigneeId === user.id || objective.managerId === user.id;
    if (!isOwner) return false;
    if (allowedSites.length > 0 && objective.siteId && !allowedSites.includes(objective.siteId)) {
      return false;
    }
    return true;
  }

  // 'site' or 'multi-site'
  if (allowedSites.length === 0) {
    return objective.assigneeId === user.id || objective.managerId === user.id;
  }
  return Boolean(objective.siteId && allowedSites.includes(objective.siteId));
}
