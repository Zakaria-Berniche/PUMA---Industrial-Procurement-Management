import type { Response } from 'express';
import type Database from 'better-sqlite3';
import { canAccessTask, getRbacPolicy, getUserAllowedSites, getUserScope, type SafeUser } from './rbac.js';
import { sanitizeUserRow, type UserDbRow } from './db.js';

const FORBIDDEN_SSE_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'smtpSettings',
  'bindPassword',
  'bindPasswordEncrypted',
  'passwordEncrypted',
  'tokenHash'
]);

export interface SSEClient {
  userId: string;
  res: Response;
}

/**
 * N1: Scoped SSE Broker.
 * Never broadcasts secrets and always filters events by target user, role, and site scope.
 */
export class SSEBroker {
  private clients = new Set<SSEClient>();

  addClient(userId: string, res: Response): SSEClient {
    const client: SSEClient = { userId, res };
    this.clients.add(client);
    return client;
  }

  removeClient(client: SSEClient): void {
    this.clients.delete(client);
  }

  getClientCount(): number {
    return this.clients.size;
  }

  closeAll(): void {
    for (const client of this.clients) {
      try {
        client.res.end();
      } catch {
        // Ignore already-closed stream
      }
    }
    this.clients.clear();
  }

  private writeSafe(client: SSEClient, event: string, data: unknown): void {
    try {
      const payload = JSON.stringify({ event, data }, (key, value) =>
        FORBIDDEN_SSE_KEYS.has(key) ? undefined : value
      );
      client.res.write(`data: ${payload}\n\n`);
    } catch {
      this.clients.delete(client);
    }
  }

  private loadActiveUser(db: Database.Database, userId: string): SafeUser | null {
    const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserDbRow | undefined;
    if (!row || row.isActive === 0) return null;
    return sanitizeUserRow(row);
  }

  sendToUser(userId: string, event: string, data: unknown): void {
    for (const client of this.clients) {
      if (client.userId === userId) {
        this.writeSafe(client, event, data);
      }
    }
  }

  broadcastTaskEvent(
    db: Database.Database,
    event: 'TASKS_CREATED' | 'TASKS_UPDATED' | 'TASKS_DELETED',
    task: { id: string; siteId?: string; assigneeId?: string; managerId?: string },
    payload?: unknown
  ): void {
    const policy = getRbacPolicy(db);
    for (const client of this.clients) {
      const user = this.loadActiveUser(db, client.userId);
      if (!user) continue;
      if (canAccessTask(policy, user, task)) {
        this.writeSafe(client, event, payload ?? task);
      }
    }
  }

  /**
   * N1: Site-scoped SSE broadcast (e.g., budgets) — global users receive all; site-scoped users only their allowed sites.
   */
  broadcastSiteEvent(
    db: Database.Database,
    event: string,
    siteId: string | undefined,
    payload: unknown
  ): void {
    const policy = getRbacPolicy(db);
    for (const client of this.clients) {
      const user = this.loadActiveUser(db, client.userId);
      if (!user) continue;
      const scope = getUserScope(policy, user);
      if (scope === 'global') {
        this.writeSafe(client, event, payload);
        continue;
      }
      const allowedSites = getUserAllowedSites(user);
      if (siteId && allowedSites.includes(siteId)) {
        this.writeSafe(client, event, payload);
      }
    }
  }

  /**
   * N1: Need-request scoped SSE broadcast — mirrors GET /api/need_requests RBAC & site isolation.
   */
  broadcastNeedRequestEvent(
    db: Database.Database,
    event: 'NEED_REQUESTS_CREATED' | 'NEED_REQUESTS_UPDATED' | 'NEED_REQUESTS_DELETED',
    needRequest: { id: string; siteId?: string; requesterId?: string },
    payload?: unknown
  ): void {
    const policy = getRbacPolicy(db);
    for (const client of this.clients) {
      const user = this.loadActiveUser(db, client.userId);
      if (!user) continue;
      const scope = getUserScope(policy, user);
      const allowedSites = getUserAllowedSites(user);
      const canSee =
        scope === 'global' ||
        (scope === 'own'
          ? needRequest.requesterId === user.id &&
            (allowedSites.length === 0 || !needRequest.siteId || allowedSites.includes(needRequest.siteId))
          : allowedSites.length === 0
            ? needRequest.requesterId === user.id
            : Boolean(needRequest.siteId && allowedSites.includes(needRequest.siteId)));
      if (canSee) {
        this.writeSafe(client, event, payload ?? needRequest);
      }
    }
  }

  /**
   * N1: Delegation scoped SSE broadcast — only Admin, Responsable Global, delegator and delegate receive updates.
   */
  broadcastDelegationEvent(
    db: Database.Database,
    event: 'DELEGATIONS_CREATED' | 'DELEGATIONS_UPDATED' | 'DELEGATIONS_DELETED',
    delegation: { id: string; delegatorId?: string; delegateId?: string },
    payload?: unknown
  ): void {
    for (const client of this.clients) {
      const user = this.loadActiveUser(db, client.userId);
      if (!user) continue;
      if (
        user.role === 'Admin' ||
        user.role === 'Responsable Global' ||
        user.id === delegation.delegatorId ||
        user.id === delegation.delegateId
      ) {
        this.writeSafe(client, event, payload ?? delegation);
      }
    }
  }

  broadcastUserEvent(
    db: Database.Database,
    event: 'USERS_CREATED' | 'USERS_UPDATED' | 'USERS_DELETED',
    targetUserId: string,
    sanitizedPayload: unknown
  ): void {
    for (const client of this.clients) {
      const viewer = this.loadActiveUser(db, client.userId);
      if (!viewer) continue;
      // Only Admins and the user themselves receive user update events; payload is already stripped of secrets
      if (viewer.role === 'Admin' || viewer.id === targetUserId) {
        this.writeSafe(client, event, sanitizedPayload);
      }
    }
  }

  broadcastToAdmins(db: Database.Database, event: string, data: unknown): void {
    for (const client of this.clients) {
      const viewer = this.loadActiveUser(db, client.userId);
      if (viewer && viewer.role === 'Admin') {
        this.writeSafe(client, event, data);
      }
    }
  }

  broadcastAuthenticated(db: Database.Database, event: string, data: unknown): void {
    for (const client of this.clients) {
      const viewer = this.loadActiveUser(db, client.userId);
      if (viewer) {
        this.writeSafe(client, event, data);
      }
    }
  }
}
