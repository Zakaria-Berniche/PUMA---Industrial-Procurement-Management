import type { Response } from 'express';
import type Database from 'better-sqlite3';
import { canAccessTask, getRbacPolicy, type SafeUser } from './rbac.js';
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
