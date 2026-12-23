import type Database from 'better-sqlite3';
import {
  resolveBudgetMatchConfig,
  resolveBusinessRulesConfig,
  resolveComexConfig,
  resolveSupplierGovernanceConfig,
  type BudgetMatchConfigServer,
  type BusinessRulesConfigServer,
  type ComexConfigServer,
  type SupplierGovernanceConfigServer
} from './businessConfig.js';
import {
  buildBusinessHoursOptions,
  computeBusinessElapsedMs,
  resolveActiveDelegate,
  type InterimDelegationRecord
} from './businessHoursSla.js';
import { dispatchServerNotification } from './notifications.js';
import { enqueueNotificationEmail } from './smtpService.js';
import { recordSecurityAudit } from './auditLog.js';
import type { SSEBroker } from './sse.js';
import { resolveInputGovernanceConfig, type InputGovernanceConfig } from './textNormalization.js';
import {
  buildClonedTaskRecord,
  computeNextOccurrenceDate,
  type GenericTaskRecord
} from './recurrenceEngine.js';

export interface SchedulerSweepSummary {
  checkedTasks: number;
  escalatedTasks: number;
  warningAlerts: number;
  zombieThirdPartyAlerts: number;
  kycExpiryAlerts: number;
  contractExpiryAlerts: number;
  comexAlerts: number;
  retentionAlerts: number;
  rfqReminderAlerts: number;
  generatedRecurringTasks: number;
  digestsQueued: number;
}

interface StoredTask {
  id: string;
  title: string;
  siteId: string;
  department: string;
  assigneeId: string;
  managerId: string;
  status: string;
  healthStatus?: string;
  dueDate?: string;
  workflowTemplateId?: string;
  blocks?: Array<{
    id: string;
    title: string;
    status: string;
    tasks: Array<{
      id: string;
      title: string;
      status: string;
      startDate?: string;
      dueDate?: string;
      slaHours?: number;
      slaPausedAt?: string;
      waitingThirdParty?: 'Banque' | 'Douane' | 'Fournisseur';
      category?: string;
      stepData?: {
        offerDeadlineDate?: string;
        legalExpiryDate?: string;
      };
    }>;
  }>;
  comexData?: {
    portArrivalDate?: string;
    freePortDays?: number;
    reExportDeadline?: string;
    bankClearanceStatus?: string;
    domiciliationDate?: string;
  };
  retentionGuarantee?: {
    enabled: boolean;
    releaseDueDate?: string;
    status: string;
  };
  auditLog?: Array<{
    id: string;
    timestamp: string;
    userId: string;
    userName: string;
    action: string;
    details: string;
  }>;
}

function readSettingJson<T>(db: Database.Database, id: string): Partial<T> | null {
  const row = db.prepare(`SELECT data FROM settings WHERE id = ?`).get(id) as { data: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.data) as Partial<T>;
  } catch {
    return null;
  }
}

function resolveScopeFromTask(task: StoredTask): 'ACHATS LOCAUX' | 'COMEX' | 'TRANSVERSAL' {
  const tpl = (task.workflowTemplateId || '').toLowerCase();
  if (tpl.includes('cmx_')) return 'COMEX';
  if (tpl.includes('trv_')) return 'TRANSVERSAL';
  if ((task.department || '').toUpperCase().includes('COMEX')) return 'COMEX';
  return 'ACHATS LOCAUX';
}

function hasRecentNotification(
  db: Database.Database,
  userId: string,
  relatedTaskId: string,
  titlePrefix: string,
  withinHours = 20
): boolean {
  const cutoffIso = new Date(Date.now() - withinHours * 3_600_000).toISOString();
  const rows = db.prepare(`SELECT data FROM notifications WHERE userId = ?`).all(userId) as Array<{ data: string }>;
  for (const r of rows) {
    try {
      const n = JSON.parse(r.data) as { relatedTaskId?: string; title?: string; createdAt?: string };
      if (
        n.relatedTaskId === relatedTaskId &&
        typeof n.title === 'string' &&
        n.title.startsWith(titlePrefix) &&
        typeof n.createdAt === 'string' &&
        n.createdAt >= cutoffIso
      ) {
        return true;
      }
    } catch {
      // ignore malformed notification
    }
  }
  return false;
}

function loadActiveDelegations(db: Database.Database): InterimDelegationRecord[] {
  try {
    const rows = db.prepare(`SELECT data FROM delegations WHERE isActive = 1`).all() as Array<{ data: string }>;
    return rows
      .map((r) => {
        try {
          return JSON.parse(r.data) as InterimDelegationRecord;
        } catch {
          return null;
        }
      })
      .filter((d): d is InterimDelegationRecord => d !== null);
  } catch {
    return [];
  }
}

function getManagersAndAdmins(db: Database.Database): Array<{ id: string; role: string; name: string }> {
  const rows = db
    .prepare(`SELECT id, role, name FROM users WHERE isActive = 1 AND role IN ('Admin', 'Responsable Global')`)
    .all() as Array<{ id: string; role: string; name: string }>;
  return rows;
}

/**
 * Proactive Business Automation Sweep (Lots A, B, C):
 * - Business-hours SLA warning & overdue escalation (respecting Interim Delegations)
 * - Zombie third-party pause reminders (Banque / Douane / Fournisseur)
 * - Expiring Supplier KYC documents
 * - Expiring Framework Contracts
 * - COMEX Demurrage / Temporary Admission / Bank Clearance alerts
 * - Retention Guarantee release alerts
 * - Optional SMTP Digest queuing
 */
export function runBusinessAutomationSweep(
  db: Database.Database,
  sse: SSEBroker,
  options?: { nowMs?: number; forceDigest?: boolean }
): SchedulerSweepSummary {
  const nowMs = options?.nowMs ?? Date.now();
  const businessCfg: BusinessRulesConfigServer = resolveBusinessRulesConfig(
    readSettingJson(db, 'business_rules_config')
  );
  const supplierCfg: SupplierGovernanceConfigServer = resolveSupplierGovernanceConfig(
    readSettingJson(db, 'supplier_governance_config')
  );
  const comexCfg: ComexConfigServer = resolveComexConfig(readSettingJson(db, 'comex_config'));
  const budgetCfg: BudgetMatchConfigServer = resolveBudgetMatchConfig(readSettingJson(db, 'budget_match_config'));

  const bhOpts = buildBusinessHoursOptions(businessCfg);
  const delegations = businessCfg.interimDelegationEnabled ? loadActiveDelegations(db) : [];
  const globalAdmins = getManagersAndAdmins(db);

  const summary: SchedulerSweepSummary = {
    checkedTasks: 0,
    escalatedTasks: 0,
    warningAlerts: 0,
    zombieThirdPartyAlerts: 0,
    kycExpiryAlerts: 0,
    contractExpiryAlerts: 0,
    comexAlerts: 0,
    retentionAlerts: 0,
    rfqReminderAlerts: 0,
    generatedRecurringTasks: 0,
    digestsQueued: 0
  };

  // 0. Process due automated / recurring operations first (server-side authoritative)
  summary.generatedRecurringTasks = processRecurringTasks(db, sse, nowMs);

  const taskRows = db
    .prepare(`SELECT id, status, data FROM tasks WHERE status NOT IN ('Terminé', 'Annulé')`)
    .all() as Array<{ id: string; status: string; data: string }>;

  const updateTaskStmt = db.prepare(`UPDATE tasks SET status = ?, healthStatus = ?, data = ? WHERE id = ?`);

  for (const row of taskRows) {
    let task: StoredTask;
    try {
      task = JSON.parse(row.data) as StoredTask;
    } catch {
      continue;
    }
    summary.checkedTasks += 1;

    const scope = resolveScopeFromTask(task);
    const allSteps = (task.blocks || []).flatMap((b) => b.tasks || []);
    const activeStep = allSteps.find((s) => s.status !== 'Validé');

    // Resolve manager (redirecting to active Interim Delegate if configured)
    const activeDelegate = task.managerId
      ? resolveActiveDelegate(task.managerId, scope, delegations, nowMs)
      : null;
    const effectiveManagerId = activeDelegate ? activeDelegate.delegateId : task.managerId;

    // 1. Third-party zombie pause check
    if (businessCfg.zombieThirdPartyAlertEnabled && activeStep?.status === 'En attente tiers' && activeStep.slaPausedAt) {
      const party = activeStep.waitingThirdParty || 'Fournisseur';
      const maxDays = businessCfg.zombieMaxDaysByParty[party] ?? 5;
      const pausedSinceMs = new Date(activeStep.slaPausedAt).getTime();
      if (Number.isFinite(pausedSinceMs)) {
        const pausedDays = (nowMs - pausedSinceMs) / 86_400_000;
        if (pausedDays >= maxDays) {
          const recipients = new Set([task.assigneeId, effectiveManagerId].filter(Boolean));
          for (const uid of recipients) {
            if (!hasRecentNotification(db, uid, task.id, 'Relance tiers requise', 24)) {
              dispatchServerNotification(db, sse, {
                userId: uid,
                type: 'BUSINESS_ALERT',
                title: `Relance tiers requise (${party})`,
                message: `Le dossier "${task.title}" est en pause « Attente ${party} » depuis ${Math.floor(pausedDays)} jour(s) (seuil configuré : ${maxDays}j).`,
                relatedTaskId: task.id
              });
              summary.zombieThirdPartyAlerts += 1;
            }
          }
        }
      }
    }

    // 2. Business-hours SLA warning & escalation
    if (businessCfg.escalationEnabled && activeStep && activeStep.status !== 'En attente tiers' && activeStep.dueDate) {
      const dueMs = new Date(activeStep.dueDate).getTime();
      const startMs = activeStep.startDate ? new Date(activeStep.startDate).getTime() : NaN;
      const slaHours = typeof activeStep.slaHours === 'number' && activeStep.slaHours > 0 ? activeStep.slaHours : 24;
      const windowMs =
        Number.isFinite(startMs) && Number.isFinite(dueMs) && dueMs > startMs
          ? Math.max(60_000, computeBusinessElapsedMs(startMs, dueMs, bhOpts))
          : slaHours * 3_600_000;

      if (Number.isFinite(dueMs)) {
        const remainingBusinessMs = computeBusinessElapsedMs(nowMs, dueMs, bhOpts);
        const consumedPct = Math.round(((windowMs - remainingBusinessMs) / windowMs) * 100);

        if (remainingBusinessMs < 0) {
          const overdueHours = Math.abs(remainingBusinessMs) / 3_600_000;
          if (overdueHours >= businessCfg.escalationDelayHours) {
            const targetRecipients = new Set<string>();
            if (effectiveManagerId) targetRecipients.add(effectiveManagerId);
            if (task.assigneeId) targetRecipients.add(task.assigneeId);

            if (overdueHours >= businessCfg.escalateToGlobalAfterHours) {
              for (const g of globalAdmins) targetRecipients.add(g.id);
            }

            let notifiedAny = false;
            for (const uid of targetRecipients) {
              if (!hasRecentNotification(db, uid, task.id, 'Escalade SLA', 12)) {
                dispatchServerNotification(db, sse, {
                  userId: uid,
                  type: 'SLA_ESCALATION',
                  title: `Escalade SLA — ${task.title.slice(0, 60)}`,
                  message: `L'étape « ${activeStep.title} » dépasse le SLA ouvré de ${Math.round(overdueHours)}h.${activeDelegate ? ' (Redirigé via intérim actif)' : ''}`,
                  relatedTaskId: task.id
                });
                notifiedAny = true;
              }
            }

            if (task.status !== 'En retard' || task.healthStatus !== 'Critique') {
              task.status = 'En retard';
              task.healthStatus = 'Critique';
              task.auditLog = [
                {
                  id: `aud_esc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  timestamp: new Date(nowMs).toISOString(),
                  userId: 'system',
                  userName: 'Smart Watcher SLA',
                  action: 'ESCALATION_SLA',
                  details: `Escalade automatique SLA ouvré (+${Math.round(overdueHours)}h sur "${activeStep.title}")`
                },
                ...(task.auditLog || [])
              ].slice(0, 1000);
              updateTaskStmt.run(task.status, task.healthStatus, JSON.stringify(task), task.id);
              sse.broadcastTaskEvent(db, 'TASKS_UPDATED', task);
              summary.escalatedTasks += 1;
            } else if (notifiedAny) {
              summary.escalatedTasks += 1;
            }
          }
        } else if (consumedPct >= businessCfg.slaWarningPct && task.assigneeId) {
          if (!hasRecentNotification(db, task.assigneeId, task.id, 'Alerte préventive SLA', 12)) {
            dispatchServerNotification(db, sse, {
              userId: task.assigneeId,
              type: 'SLA_ESCALATION',
              title: `Alerte préventive SLA (${consumedPct}%)`,
              message: `L'étape « ${activeStep.title} » du dossier "${task.title}" approche de son échéance SLA.`,
              relatedTaskId: task.id
            });
            summary.warningAlerts += 1;
          }
        }
      }
    }

    // 3. COMEX Demurrage, Temporary Admission & Bank Clearance alerts
    if (comexCfg.comexModuleEnabled && scope === 'COMEX' && task.comexData) {
      const recipients = new Set([task.assigneeId, effectiveManagerId].filter(Boolean));
      if (comexCfg.demurrageAlertEnabled && task.comexData.portArrivalDate) {
        const arrivalMs = new Date(task.comexData.portArrivalDate).getTime();
        const freeDays = task.comexData.freePortDays ?? comexCfg.defaultFreePortDays;
        if (Number.isFinite(arrivalMs)) {
          const daysAtPort = Math.floor((nowMs - arrivalMs) / 86_400_000);
          const remainingFree = freeDays - daysAtPort;
          if (remainingFree <= comexCfg.demurrageWarningDaysBefore) {
            for (const uid of recipients) {
              if (!hasRecentNotification(db, uid, task.id, 'Alerte surestaries COMEX', 24)) {
                dispatchServerNotification(db, sse, {
                  userId: uid,
                  type: 'BUSINESS_ALERT',
                  title: 'Alerte surestaries COMEX',
                  message:
                    remainingFree < 0
                      ? `Le dossier "${task.title}" dépasse la franchise portuaire de ${Math.abs(remainingFree)} jour(s) !`
                      : `Plus que ${remainingFree} jour(s) de franchise portuaire sur "${task.title}".`,
                  relatedTaskId: task.id
                });
                summary.comexAlerts += 1;
              }
            }
          }
        }
      }

      if (task.comexData.reExportDeadline) {
        const deadlineMs = new Date(task.comexData.reExportDeadline).getTime();
        const maxAlertDay = Math.max(7, ...(comexCfg.tempAdmissionAlertDays || [30]));
        if (Number.isFinite(deadlineMs)) {
          const daysLeft = Math.ceil((deadlineMs - nowMs) / 86_400_000);
          if (daysLeft <= maxAlertDay) {
            for (const uid of recipients) {
              if (!hasRecentNotification(db, uid, task.id, 'Échéance réexportation', 48)) {
                dispatchServerNotification(db, sse, {
                  userId: uid,
                  type: 'BUSINESS_ALERT',
                  title: 'Échéance réexportation / Caution',
                  message: `Admission temporaire "${task.title}" : échéance légale dans ${daysLeft} jour(s).`,
                  relatedTaskId: task.id
                });
                summary.comexAlerts += 1;
              }
            }
          }
        }
      }
    }

    // 4. Retention Guarantee Release reminders
    if (
      budgetCfg.threeWayMatchEnabled &&
      task.retentionGuarantee?.enabled &&
      task.retentionGuarantee.status !== 'Libérée' &&
      task.retentionGuarantee.releaseDueDate
    ) {
      const releaseMs = new Date(task.retentionGuarantee.releaseDueDate).getTime();
      if (Number.isFinite(releaseMs)) {
        const daysLeft = Math.ceil((releaseMs - nowMs) / 86_400_000);
        if (daysLeft <= budgetCfg.retentionAlertDaysBefore && effectiveManagerId) {
          if (!hasRecentNotification(db, effectiveManagerId, task.id, 'Échéance retenue de garantie', 72)) {
            dispatchServerNotification(db, sse, {
              userId: effectiveManagerId,
              type: 'BUSINESS_ALERT',
              title: 'Échéance retenue de garantie',
              message: `La levée de retenue de garantie pour "${task.title}" arrive à échéance dans ${daysLeft} jour(s).`,
              relatedTaskId: task.id
            });
            summary.retentionAlerts += 1;
          }
        }
      }
    }
    // 4b. Sourcing RFQ J-1 automatic reminder & Conformité J-30 legal expiry alert from stepData
    const nowDateObj = new Date(nowMs);
    const todayUtcStart = Date.UTC(
      nowDateObj.getUTCFullYear(),
      nowDateObj.getUTCMonth(),
      nowDateObj.getUTCDate()
    );
    const calendarDaysUntil = (isoDate: string): number => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
      if (!m) return NaN;
      const targetUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      return Math.round((targetUtc - todayUtcStart) / 86_400_000);
    };

    for (const st of allSteps) {
      if (st.status === 'Validé') continue;
      if (st.stepData?.offerDeadlineDate) {
        const daysLeft = calendarDaysUntil(st.stepData.offerDeadlineDate);
        if (Number.isFinite(daysLeft) && daysLeft <= 1 && daysLeft >= 0 && task.assigneeId) {
          if (!hasRecentNotification(db, task.assigneeId, task.id, 'Rappel RFQ J-1', 24)) {
            dispatchServerNotification(db, sse, {
              userId: task.assigneeId,
              type: 'BUSINESS_ALERT',
              title: 'Rappel RFQ J-1 — Relance fournisseurs',
              message: `La date limite de remise des offres (${st.stepData.offerDeadlineDate}) sur "${task.title}" arrive à échéance ${daysLeft === 0 ? "aujourd'hui" : 'demain'}. Relancez les fournisseurs consultés.`,
              relatedTaskId: task.id
            });
            summary.rfqReminderAlerts += 1;
          }
        }
      }

      if (st.stepData?.legalExpiryDate) {
        const daysLeft = calendarDaysUntil(st.stepData.legalExpiryDate);
        if (Number.isFinite(daysLeft) && daysLeft <= 30) {
          const recipients = new Set([task.assigneeId, effectiveManagerId].filter(Boolean));
          for (const uid of recipients) {
            if (!hasRecentNotification(db, uid, task.id, 'Échéance légale J-30', 48)) {
              dispatchServerNotification(db, sse, {
                userId: uid,
                type: 'BUSINESS_ALERT',
                title: 'Échéance légale J-30 (Conformité / Admission Temp.)',
                message: `L'échéance réglementaire (${st.stepData.legalExpiryDate}) de "${task.title}" expire dans ${daysLeft} jour(s).`,
                relatedTaskId: task.id
              });
              summary.comexAlerts += 1;
            }
          }
        }
      }
    }
  }
  if (supplierCfg.suppliersModuleEnabled) {
    try {
      const supRows = db.prepare(`SELECT id, data FROM suppliers WHERE status != 'Suspendu'`).all() as Array<{
        id: string;
        data: string;
      }>;
      for (const sRow of supRows) {
        const sup = JSON.parse(sRow.data) as {
          id: string;
          name: string;
          kycDocs?: Array<{ docType: string; expiresAt?: string }>;
        };
        const expiringDocs = (sup.kycDocs || []).filter((doc) => {
          if (!doc.expiresAt) return false;
          const expMs = new Date(doc.expiresAt).getTime();
          return Number.isFinite(expMs) && (expMs - nowMs) / 86_400_000 <= supplierCfg.kycExpiryAlertDays;
        });
        if (expiringDocs.length > 0) {
          for (const mgr of globalAdmins) {
            if (!hasRecentNotification(db, mgr.id, sup.id, 'KYC fournisseur', 72)) {
              dispatchServerNotification(db, sse, {
                userId: mgr.id,
                type: 'BUSINESS_ALERT',
                title: `KYC fournisseur à renouveler — ${sup.name}`,
                message: `${expiringDocs.length} document(s) KYC arrivent à échéance (${expiringDocs.map((d) => d.docType).join(', ')}).`,
                relatedTaskId: sup.id
              });
              summary.kycExpiryAlerts += 1;
            }
          }
        }
      }
    } catch {
      // suppliers table may not exist on legacy minimal DB
    }
  }

  // 6. Framework Contracts expiry alerts
  if (budgetCfg.budgetControlEnabled) {
    try {
      const cRows = db
        .prepare(`SELECT id, data FROM framework_contracts WHERE status IN ('Actif', 'En renouvellement')`)
        .all() as Array<{ id: string; data: string }>;
      for (const cRow of cRows) {
        const contract = JSON.parse(cRow.data) as { id: string; reference: string; title: string; endDate: string };
        const endMs = new Date(contract.endDate).getTime();
        if (Number.isFinite(endMs) && (endMs - nowMs) / 86_400_000 <= budgetCfg.frameworkContractAlertDays) {
          for (const mgr of globalAdmins) {
            if (!hasRecentNotification(db, mgr.id, contract.id, 'Échéance contrat-cadre', 72)) {
              dispatchServerNotification(db, sse, {
                userId: mgr.id,
                type: 'BUSINESS_ALERT',
                title: `Échéance contrat-cadre ${contract.reference}`,
                message: `Le contrat-cadre "${contract.title}" expire le ${contract.endDate}.`,
                relatedTaskId: contract.id
              });
              summary.contractExpiryAlerts += 1;
            }
          }
        }
      }
    } catch {
      // ignore if table missing
    }
  }

  // 7. Optional SMTP Digest
  if (businessCfg.digestEnabled || options?.forceDigest) {
    const nowDate = new Date(nowMs);
    const shouldSendNow =
      Boolean(options?.forceDigest) ||
      (nowDate.getHours() === businessCfg.digestSendHour &&
        (businessCfg.digestFrequency === 'daily' || nowDate.getDay() === 0));

    if (shouldSendNow) {
      const lastDigestRow = db
        .prepare(`SELECT data FROM settings WHERE id = 'last_digest_sent_at'`)
        .get() as { data: string } | undefined;
      const lastSentMs = lastDigestRow ? Number(lastDigestRow.data) : 0;
      const minGapMs = businessCfg.digestFrequency === 'weekly' ? 6 * 86_400_000 : 20 * 3_600_000;

      if (options?.forceDigest || nowMs - lastSentMs >= minGapMs) {
        const activeManagers = db
          .prepare(`SELECT id, name, email FROM users WHERE isActive = 1 AND role IN ('Admin', 'Responsable Global', 'Responsable Local')`)
          .all() as Array<{ id: string; name: string; email: string }>;

        const overdueCount = taskRows.filter((r) => r.status === 'En retard').length;
        const validationCount = taskRows.filter((r) => r.status === 'En validation').length;

        for (const mgr of activeManagers) {
          enqueueNotificationEmail(db, {
            recipientUserId: mgr.id,
            type: 'TASK_OVERDUE',
            subject: `[PUMA] Synthèse ${businessCfg.digestFrequency === 'weekly' ? 'hebdomadaire' : 'quotidienne'} — ${overdueCount} retard(s), ${validationCount} validation(s)`,
            bodyText: `Bonjour ${mgr.name},\n\nVoici votre synthèse opérationnelle PUMA :\n- Opérations actives suivies : ${taskRows.length}\n- Dossiers en retard SLA : ${overdueCount}\n- Dossiers en attente de validation : ${validationCount}\n- Escalades déclenchées sur ce cycle : ${summary.escalatedTasks}\n- Alertes COMEX / KYC / Contrats : ${summary.comexAlerts + summary.kycExpiryAlerts + summary.contractExpiryAlerts}\n\nConnectez-vous à PUMA pour agir.\n— PUMA Industrial Task Management`
          });
          summary.digestsQueued += 1;
        }

        db.prepare(`INSERT OR REPLACE INTO settings (id, data) VALUES ('last_digest_sent_at', ?)`).run(String(nowMs));
        recordSecurityAudit(db, {
          eventType: 'BUSINESS_DIGEST_QUEUED',
          severity: 'info',
          status: 'success',
          actorId: 'system',
          actorEmail: null,
          actorRole: 'System',
          ip: null,
          targetType: 'digest',
          targetId: businessCfg.digestFrequency,
          details: summary as unknown as Record<string, unknown>
        });
      }
    }
  }

  return summary;
}

export interface TriggerRecurrenceResult {
  parentTask: GenericTaskRecord;
  generatedTask: GenericTaskRecord;
}

/**
 * Atomically generates a single recurring occurrence from `sourceTaskId`, advances
 * `nextGenerationDate` & `generatedCount` on the source task, broadcasts SSE events,
 * dispatches notifications, and writes the security audit record.
 * Used by both the automatic 15-minute scheduler and the manual "Générer maintenant" endpoint.
 */
export function executeRecurrenceForTask(
  db: Database.Database,
  sse: SSEBroker,
  sourceTaskId: string,
  options?: {
    nowMs?: number;
    force?: boolean;
    actor?: { id: string; name: string; email?: string | null; role?: string | null; ip?: string | null };
  }
): TriggerRecurrenceResult | null {
  const nowMs = options?.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const actor = options?.actor ?? {
    id: 'system',
    name: 'Planificateur Automatique PUMA',
    email: null,
    role: 'System',
    ip: null
  };

  const govCfg: InputGovernanceConfig = resolveInputGovernanceConfig(
    readSettingJson<InputGovernanceConfig>(db, 'input_governance')
  );
  const businessCfg: BusinessRulesConfigServer = resolveBusinessRulesConfig(
    readSettingJson<BusinessRulesConfigServer>(db, 'business_rules_config')
  );

  const insertTaskStmt = db.prepare(
    `INSERT INTO tasks (id, title, siteId, department, assigneeId, priority, status, type, healthStatus, riskLevel, startDate, dueDate, createdAt, searchTitle, searchText, data)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const updateParentStmt = db.prepare(`UPDATE tasks SET data = ? WHERE id = ?`);

  const runAtomic = db.transaction((): { outcome: 'generated'; parentTask: GenericTaskRecord; generatedTask: GenericTaskRecord } | { outcome: 'deactivated'; parentTask: GenericTaskRecord } | null => {
    const row = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(sourceTaskId) as { data: string } | undefined;
    if (!row) return null;

    let source: GenericTaskRecord;
    try {
      source = JSON.parse(row.data) as GenericTaskRecord;
    } catch {
      return null;
    }

    if (source.status === 'Annulé' || !source.recurrence) return null;
    const rec = source.recurrence;
    if (!options?.force && !rec.isActive) return null;

    const currentCount = rec.generatedCount || 0;
    const endMs = rec.endDate ? new Date(`${rec.endDate.slice(0, 10)}T23:59:59.999Z`).getTime() : NaN;
    const nextMs = rec.nextGenerationDate ? new Date(rec.nextGenerationDate).getTime() : NaN;

    if (!options?.force) {
      if (!Number.isFinite(nextMs) || nextMs > nowMs) {
        return null;
      }
      const reachedMax = typeof rec.maxOccurrences === 'number' && currentCount >= rec.maxOccurrences;
      const pastEnd = Number.isFinite(endMs) && nextMs > endMs;
      if (reachedMax || pastEnd) {
        const deactivatedParent: GenericTaskRecord = {
          ...source,
          recurrence: { ...rec, isActive: false },
          auditLog: [
            ...(source.auditLog || []),
            {
              id: `log_rec_end_${nowMs}`,
              timestamp: nowIso,
              userId: actor.id,
              userName: actor.name,
              action: 'RECURRENCE_TERMINEE',
              details: reachedMax
                ? `Automatisation clôturée : limite de ${rec.maxOccurrences} occurrence(s) atteinte.`
                : `Automatisation clôturée : date de fin (${rec.endDate}) dépassée.`
            }
          ].slice(-1000)
        };
        updateParentStmt.run(JSON.stringify(deactivatedParent), source.id);
        return { outcome: 'deactivated', parentTask: deactivatedParent };
      }
    }

    const scheduledDateIso = options?.force ? nowIso : Number.isFinite(nextMs) ? new Date(nextMs).toISOString() : nowIso;

    const { task: generatedTask, searchTitle, searchText } = buildClonedTaskRecord({
      source,
      mode: 'recurrence',
      nowMs,
      actor: { id: actor.id, name: actor.name },
      govCfg,
      businessCfg,
      scheduledDateIso
    });

    const nextCount = currentCount + 1;
    const nextGenIso = computeNextOccurrenceDate(rec, nowMs, {
      fromAnchorIso: options?.force ? nowIso : rec.nextGenerationDate
    });
    const nextGenMs = new Date(nextGenIso).getTime();
    const shouldStayActive =
      rec.isActive &&
      !(typeof rec.maxOccurrences === 'number' && nextCount >= rec.maxOccurrences) &&
      !(Number.isFinite(endMs) && Number.isFinite(nextGenMs) && nextGenMs > endMs);

    const updatedParent: GenericTaskRecord = {
      ...source,
      recurrence: {
        ...rec,
        lastGeneratedDate: nowIso,
        nextGenerationDate: nextGenIso,
        generatedCount: nextCount,
        isActive: shouldStayActive
      },
      auditLog: [
        ...(source.auditLog || []),
        {
          id: `log_rec_gen_${nowMs}`,
          timestamp: nowIso,
          userId: actor.id,
          userName: actor.name,
          action: 'RECURRENCE_EXECUTEE',
          details: `Occurrence #${nextCount} générée : « ${generatedTask.title} » (#${generatedTask.id.slice(-6).toUpperCase()})${
            shouldStayActive ? '' : ' — fin de planification atteinte'
          }`
        }
      ].slice(-1000)
    };

    insertTaskStmt.run(
      generatedTask.id,
      generatedTask.title,
      generatedTask.siteId,
      generatedTask.department,
      generatedTask.assigneeId,
      generatedTask.priority,
      generatedTask.status,
      generatedTask.type,
      generatedTask.healthStatus,
      generatedTask.riskLevel,
      generatedTask.startDate,
      generatedTask.dueDate,
      generatedTask.createdAt,
      searchTitle,
      searchText,
      JSON.stringify(generatedTask)
    );
    updateParentStmt.run(JSON.stringify(updatedParent), source.id);

    return { outcome: 'generated', parentTask: updatedParent, generatedTask };
  });

  const txResult = runAtomic();
  if (!txResult) return null;

  if (txResult.outcome === 'deactivated') {
    sse.broadcastTaskEvent(db, 'TASKS_UPDATED', txResult.parentTask);
    return null;
  }

  const { parentTask, generatedTask } = txResult;
  sse.broadcastTaskEvent(db, 'TASKS_CREATED', generatedTask);
  sse.broadcastTaskEvent(db, 'TASKS_UPDATED', parentTask);

  const recipients = new Set([generatedTask.assigneeId, generatedTask.managerId].filter(Boolean));
  for (const uid of recipients) {
    if (options?.force && uid === actor.id) continue;
    dispatchServerNotification(db, sse, {
      userId: uid,
      type: 'TASK_ASSIGNED',
      title: 'Opération automatisée lancée',
      message: `L'opération récurrente « ${generatedTask.title} » vient d'être créée automatiquement.`,
      relatedTaskId: generatedTask.id
    });
  }

  recordSecurityAudit(db, {
    eventType: 'TASK_RECURRENCE_GENERATED',
    severity: 'info',
    status: 'success',
    actorId: actor.id,
    actorEmail: actor.email ?? null,
    actorRole: actor.role ?? 'System',
    ip: actor.ip ?? null,
    targetType: 'task',
    targetId: generatedTask.id,
    details: {
      sourceTaskId: parentTask.id,
      frequency: parentTask.recurrence?.frequency,
      occurrenceNumber: parentTask.recurrence?.generatedCount,
      nextGenerationDate: parentTask.recurrence?.nextGenerationDate,
      manualTrigger: Boolean(options?.force)
    }
  });

  return { parentTask, generatedTask };
}

/**
 * Scans all non-cancelled tasks with an active recurrence rule whose `nextGenerationDate <= nowMs`
 * and atomically spawns their scheduled occurrence.
 */
export function processRecurringTasks(
  db: Database.Database,
  sse: SSEBroker,
  nowMs: number = Date.now()
): number {
  const rows = db
    .prepare(`SELECT id, data FROM tasks WHERE status != 'Annulé'`)
    .all() as Array<{ id: string; data: string }>;

  let generatedCount = 0;
  for (const row of rows) {
    // Quick pre-filter before entering transaction
    if (!row.data.includes('"recurrence"')) continue;
    let parsed: { recurrence?: { isActive?: boolean; nextGenerationDate?: string } } | null = null;
    try {
      parsed = JSON.parse(row.data);
    } catch {
      continue;
    }
    if (!parsed?.recurrence?.isActive) continue;
    const nextMs = parsed.recurrence.nextGenerationDate ? new Date(parsed.recurrence.nextGenerationDate).getTime() : NaN;
    if (!Number.isFinite(nextMs) || nextMs > nowMs) continue;

    const result = executeRecurrenceForTask(db, sse, row.id, { nowMs, force: false });
    if (result) {
      generatedCount += 1;
    }
  }

  return generatedCount;
}
