import type Database from 'better-sqlite3';
import crypto from 'crypto';
import { sanitizeUserRow, type UserDbRow } from './db.js';
import type { SSEBroker } from './sse.js';
import { enqueueNotificationEmail } from './smtpService.js';

export type ServerNotificationType =
  | 'TASK_ASSIGNED'
  | 'WORKFLOW_STEP_COMPLETED'
  | 'VALIDATION_REQUIRED'
  | 'TASK_OVERDUE'
  | 'NEW_COMMENT'
  | 'TASK_COMPLETED'
  | 'SLA_ESCALATION'
  | 'BUSINESS_ALERT'
  | 'NEED_REQUEST';

export interface ServerNotification {
  id: string;
  userId: string;
  type: ServerNotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  relatedTaskId?: string;
}

const PREF_KEY_BY_TYPE: Record<ServerNotificationType, keyof NonNullable<ReturnType<typeof sanitizeUserRow>['notificationPreferences']>> = {
  TASK_ASSIGNED: 'taskAssigned',
  WORKFLOW_STEP_COMPLETED: 'workflowStepCompleted',
  VALIDATION_REQUIRED: 'validationRequired',
  TASK_OVERDUE: 'taskOverdue',
  NEW_COMMENT: 'newComment',
  TASK_COMPLETED: 'taskCompleted',
  SLA_ESCALATION: 'taskOverdue',
  BUSINESS_ALERT: 'validationRequired',
  NEED_REQUEST: 'taskAssigned'
};

/**
 * N2: Server-side-only notification dispatcher.
 * Respects user notification preferences and only delivers to the authorized recipient via SSE.
 */
export function dispatchServerNotification(
  db: Database.Database,
  sse: SSEBroker,
  params: {
    userId: string;
    type: ServerNotificationType;
    title: string;
    message: string;
    relatedTaskId?: string;
    replyToEmail?: string;
  }
): ServerNotification | null {
  if (!params.userId) return null;

  const userRow = db.prepare(`SELECT * FROM users WHERE id = ?`).get(params.userId) as UserDbRow | undefined;
  if (!userRow || userRow.isActive === 0) return null;

  const targetUser = sanitizeUserRow(userRow);
  const prefs = targetUser.notificationPreferences;
  const prefKey = PREF_KEY_BY_TYPE[params.type];

  // Respect server-side event preference
  if (prefs && prefs[prefKey] === false) {
    return null;
  }

  // Enqueue central SMTP notification email if enabled (never includes tokens in links)
  if (!prefs || prefs.email !== false) {
    const cleanSubject = `[PUMA] ${params.title}`.replace(/[\r\n]+/g, ' ').slice(0, 180);
    enqueueNotificationEmail(db, {
      recipientUserId: targetUser.id,
      replyToEmail: params.replyToEmail,
      type: params.type,
      subject: cleanSubject,
      bodyText: `Bonjour ${targetUser.name},\n\n${params.message}\n\nConnectez-vous à la plateforme PUMA pour consulter le détail.\n\n— PUMA Industrial Task Management`,
      relatedTaskId: params.relatedTaskId
    });
  }

  if (prefs && prefs.push === false) return null;

  const notification: ServerNotification = {
    id: `n_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    userId: targetUser.id,
    type: params.type,
    title: params.title,
    message: params.message,
    isRead: false,
    createdAt: new Date().toISOString(),
    relatedTaskId: params.relatedTaskId
  };

  db.prepare(`INSERT INTO notifications (id, userId, data) VALUES (?, ?, ?)`).run(
    notification.id,
    notification.userId,
    JSON.stringify(notification)
  );

  sse.sendToUser(notification.userId, 'NOTIFICATIONS_CREATED', notification);
  return notification;
}

interface TaskSnapshot {
  id: string;
  title: string;
  status: string;
  assigneeId: string;
  managerId?: string;
  comments?: Array<{ id: string; userId: string }>;
  workflow?: Array<{ id: string; title: string; status: string }>;
}

export function handleTaskCreatedNotifications(
  db: Database.Database,
  sse: SSEBroker,
  task: TaskSnapshot,
  actorId: string,
  actorName: string,
  actorEmail?: string
): void {
  if (task.assigneeId && task.assigneeId !== actorId) {
    dispatchServerNotification(db, sse, {
      userId: task.assigneeId,
      type: 'TASK_ASSIGNED',
      title: 'Nouvelle opération assignée',
      message: `${actorName} vous a assigné l'opération : "${task.title}"`,
      relatedTaskId: task.id,
      replyToEmail: actorEmail
    });
  }
}

export function handleTaskUpdatedNotifications(
  db: Database.Database,
  sse: SSEBroker,
  oldTask: TaskSnapshot | null,
  newTask: TaskSnapshot,
  actorId: string,
  actorName: string,
  actorEmail?: string
): void {
  if (!oldTask) return;

  // 1. Re-assignment
  if (newTask.assigneeId && newTask.assigneeId !== oldTask.assigneeId && newTask.assigneeId !== actorId) {
    dispatchServerNotification(db, sse, {
      userId: newTask.assigneeId,
      type: 'TASK_ASSIGNED',
      title: 'Opération réassignée',
      message: `${actorName} vous a assigné l'opération : "${newTask.title}"`,
      relatedTaskId: newTask.id,
      replyToEmail: actorEmail
    });
  }

  // 2. Task completed -> notify manager
  if (oldTask.status !== 'Terminé' && newTask.status === 'Terminé' && newTask.managerId && newTask.managerId !== actorId) {
    dispatchServerNotification(db, sse, {
      userId: newTask.managerId,
      type: 'TASK_COMPLETED',
      title: 'Objectif atteint',
      message: `${actorName} a terminé l'opération : "${newTask.title}"`,
      relatedTaskId: newTask.id,
      replyToEmail: actorEmail
    });
  }

  // 3. Validation required -> notify manager
  if (oldTask.status !== 'En validation' && newTask.status === 'En validation' && newTask.managerId && newTask.managerId !== actorId) {
    dispatchServerNotification(db, sse, {
      userId: newTask.managerId,
      type: 'VALIDATION_REQUIRED',
      title: 'Validation requise',
      message: `L'opération "${newTask.title}" attend votre validation.`,
      relatedTaskId: newTask.id,
      replyToEmail: actorEmail
    });
  }

  // 4. Overdue -> notify assignee and manager
  if (oldTask.status !== 'En retard' && newTask.status === 'En retard') {
    const recipients = new Set([newTask.assigneeId, newTask.managerId].filter((id): id is string => Boolean(id)));
    for (const userId of recipients) {
      dispatchServerNotification(db, sse, {
        userId,
        type: 'TASK_OVERDUE',
        title: 'Opération en retard',
        message: `L'opération "${newTask.title}" a dépassé son échéance SLA.`,
        relatedTaskId: newTask.id,
        replyToEmail: actorEmail
      });
    }
  }

  // 5. New comment -> notify assignee and manager (excluding author)
  const oldCount = oldTask.comments?.length ?? 0;
  const newCount = newTask.comments?.length ?? 0;
  if (newCount > oldCount) {
    const recipients = new Set(
      [newTask.assigneeId, newTask.managerId].filter((id): id is string => Boolean(id) && id !== actorId)
    );
    for (const userId of recipients) {
      dispatchServerNotification(db, sse, {
        userId,
        type: 'NEW_COMMENT',
        title: 'Nouveau commentaire',
        message: `${actorName} a commenté l'opération "${newTask.title}".`,
        relatedTaskId: newTask.id,
        replyToEmail: actorEmail
      });
    }
  }
}
