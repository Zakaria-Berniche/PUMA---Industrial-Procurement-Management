import express, { type NextFunction, type Response } from 'express';
import crypto from 'crypto';
import type Database from 'better-sqlite3';
import {
  budgetEnvelopeSchema,
  frameworkContractSchema,
  interimDelegationSchema,
  needRequestPatchSchema,
  needRequestSchema,
  schedulerRunSchema,
  supplierSchema
} from './businessConfig.js';
import {
  erpConfigUpdateSchema,
  getPublicErpConfig,
  getRecentErpSyncLogs,
  pushTaskToErp,
  saveErpConfig,
  testErpConnection
} from './erpService.js';
import { runBusinessAutomationSweep } from './slaScheduler.js';
import { dispatchServerNotification } from './notifications.js';
import {
  canAccessTask,
  getRbacPolicy,
  getUserAllowedSites,
  getUserScope,
  hasPermission,
  type PermissionAction,
  type SafeUser
} from './rbac.js';
import { sanitizeUserRow, type UserDbRow } from './db.js';
import { recordSecurityAudit } from './auditLog.js';
import type { SSEBroker } from './sse.js';

export interface BusinessAuthenticatedRequest extends express.Request {
  user?: SafeUser;
}

export function registerBusinessRoutes(
  app: express.Express,
  deps: {
    db: Database.Database;
    sse: SSEBroker;
    jwtSecret: string;
    requireAdmin: (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => void;
    requirePermission: (
      action: PermissionAction
    ) => (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => void;
  }
): void {
  const { db, sse, jwtSecret, requireAdmin, requirePermission } = deps;

  const hasBusinessWriteRight = (user: SafeUser | undefined, perm: PermissionAction): boolean => {
    if (!user) return false;
    if (user.role === 'Admin') return true;
    const policy = getRbacPolicy(db);
    return hasPermission(policy, user, perm);
  };

  const parseJsonRows = <T>(rows: Array<{ data: string }>): T[] =>
    rows
      .map((r) => {
        try {
          return JSON.parse(r.data) as T;
        } catch {
          return null;
        }
      })
      .filter((x): x is T => x !== null);

  const canAccessSite = (user: SafeUser, siteId: string): boolean => {
    const policy = getRbacPolicy(db);
    const scope = getUserScope(policy, user);
    if (scope === 'global') return true;
    const allowedSites = getUserAllowedSites(user);
    if (allowedSites.length === 0) return false;
    return allowedSites.includes(siteId);
  };

  const canAccessNeedRequest = (user: SafeUser, nr: { siteId: string; requesterId: string }): boolean => {
    const policy = getRbacPolicy(db);
    const scope = getUserScope(policy, user);
    if (scope === 'global') return true;
    const allowedSites = getUserAllowedSites(user);
    if (scope === 'own') {
      if (nr.requesterId !== user.id) return false;
      return allowedSites.length === 0 || allowedSites.includes(nr.siteId);
    }
    return allowedSites.length === 0 ? nr.requesterId === user.id : allowedSites.includes(nr.siteId);
  };

  // ============================================================================
  // SUPPLIERS (Lot B — Référentiel Fournisseurs, KYC & Scoring)
  // ============================================================================
  app.get('/api/suppliers', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const includeArchived = req.user!.role === 'Admin' && req.query.includeArchived === 'true';
      const rows = db.prepare(`SELECT data FROM suppliers ORDER BY name ASC`).all() as Array<{ data: string }>;
      const all = parseJsonRows<{ isArchived?: boolean }>(rows);
      res.json(includeArchived ? all : all.filter((s) => !s.isArchived));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/suppliers', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.create')) {
        return res.status(403).json({ error: 'Permission insuffisante pour créer un fournisseur' });
      }
      const parsed = supplierSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données fournisseur invalides' });
      }
      const now = new Date().toISOString();
      const supplier = {
        ...parsed.data,
        createdAt: parsed.data.createdAt || now,
        updatedAt: now
      };
      db.prepare(`INSERT INTO suppliers (id, name, status, isForeign, data) VALUES (?, ?, ?, ?, ?)`).run(
        supplier.id,
        supplier.name,
        supplier.status,
        supplier.isForeign ? 1 : 0,
        JSON.stringify(supplier)
      );
      recordSecurityAudit(db, {
        eventType: 'SUPPLIER_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'supplier',
        targetId: supplier.id,
        details: { name: supplier.name, status: supplier.status }
      });
      sse.broadcastAuthenticated(db, 'SUPPLIERS_CREATED', supplier);
      res.status(201).json(supplier);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/suppliers/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.edit')) {
        return res.status(403).json({ error: 'Permission insuffisante pour modifier un fournisseur' });
      }
      const parsed = supplierSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données fournisseur invalides' });
      }
      const existing = db.prepare(`SELECT data FROM suppliers WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Fournisseur introuvable' });
      const prev = JSON.parse(existing.data) as { createdAt?: string };
      const supplier = {
        ...parsed.data,
        createdAt: prev.createdAt || parsed.data.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      db.prepare(`UPDATE suppliers SET name = ?, status = ?, isForeign = ?, data = ? WHERE id = ?`).run(
        supplier.name,
        supplier.status,
        supplier.isForeign ? 1 : 0,
        JSON.stringify(supplier),
        supplier.id
      );
      recordSecurityAudit(db, {
        eventType: 'SUPPLIER_UPDATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'supplier',
        targetId: supplier.id,
        details: { name: supplier.name, status: supplier.status }
      });
      sse.broadcastAuthenticated(db, 'SUPPLIERS_UPDATED', supplier);
      res.json(supplier);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/suppliers/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.delete')) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'supplier',
          targetId: req.params.id,
          details: { method: 'DELETE', required: 'workflow_settings.delete' }
        });
        return res.status(403).json({ error: 'Permission insuffisante pour archiver un fournisseur' });
      }
      const existing = db.prepare(`SELECT data FROM suppliers WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Fournisseur introuvable' });
      // C5: Logical archiving instead of destructive physical deletion
      const parsed = JSON.parse(existing.data) as Record<string, unknown>;
      const archived = {
        ...parsed,
        status: 'Suspendu',
        isArchived: true,
        archivedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      db.prepare(`UPDATE suppliers SET status = 'Suspendu', data = ? WHERE id = ?`).run(
        JSON.stringify(archived),
        req.params.id
      );
      recordSecurityAudit(db, {
        eventType: 'SUPPLIER_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'supplier',
        targetId: req.params.id,
        details: { archived: true, name: typeof parsed.name === 'string' ? parsed.name : null }
      });
      sse.broadcastAuthenticated(db, 'SUPPLIERS_DELETED', { id: req.params.id });
      res.json({ success: true, isArchived: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // BUDGETS (Lot C — Enveloppes Budgétaires Site × Département × OPEX/CAPEX)
  // ============================================================================
  app.get('/api/budgets', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db.prepare(`SELECT data FROM budgets ORDER BY fiscalYear DESC, department ASC`).all() as Array<{
        data: string;
      }>;
      const all = parseJsonRows<{ siteId: string }>(rows);
      res.json(all.filter((b) => canAccessSite(req.user!, b.siteId)));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/budgets', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.create')) {
        return res.status(403).json({ error: 'Permission insuffisante pour créer une enveloppe budgétaire' });
      }
      const parsed = budgetEnvelopeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données budget invalides' });
      }
      if (!canAccessSite(req.user!, parsed.data.siteId)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'budget',
          targetId: parsed.data.id,
          details: { method: 'POST', siteId: parsed.data.siteId }
        });
        return res.status(403).json({ error: 'Enveloppe budgétaire hors de votre périmètre site' });
      }
      const budget = { ...parsed.data, updatedAt: new Date().toISOString() };
      db.prepare(
        `INSERT INTO budgets (id, siteId, department, fiscalYear, category, data) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(budget.id, budget.siteId, budget.department, budget.fiscalYear, budget.category, JSON.stringify(budget));
      recordSecurityAudit(db, {
        eventType: 'BUDGET_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'budget',
        targetId: budget.id,
        details: { siteId: budget.siteId, department: budget.department, allocatedAmountDZD: budget.allocatedAmountDZD }
      });
      sse.broadcastSiteEvent(db, 'BUDGETS_CREATED', budget.siteId, budget);
      res.status(201).json(budget);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/budgets/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.edit')) {
        return res.status(403).json({ error: 'Permission insuffisante pour modifier une enveloppe budgétaire' });
      }
      const existingRow = db.prepare(`SELECT siteId FROM budgets WHERE id = ?`).get(req.params.id) as
        | { siteId: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Enveloppe budgétaire introuvable' });
      if (!canAccessSite(req.user!, existingRow.siteId)) {
        return res.status(403).json({ error: 'Enveloppe budgétaire hors de votre périmètre site' });
      }
      const parsed = budgetEnvelopeSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données budget invalides' });
      }
      if (!canAccessSite(req.user!, parsed.data.siteId)) {
        return res.status(403).json({ error: 'Impossible de déplacer le budget hors de votre périmètre site' });
      }
      const budget = { ...parsed.data, updatedAt: new Date().toISOString() };
      db.prepare(`UPDATE budgets SET siteId = ?, department = ?, fiscalYear = ?, category = ?, data = ? WHERE id = ?`).run(
        budget.siteId,
        budget.department,
        budget.fiscalYear,
        budget.category,
        JSON.stringify(budget),
        budget.id
      );
      recordSecurityAudit(db, {
        eventType: 'BUDGET_UPDATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'budget',
        targetId: budget.id,
        details: { allocatedAmountDZD: budget.allocatedAmountDZD }
      });
      sse.broadcastSiteEvent(db, 'BUDGETS_UPDATED', budget.siteId, budget);
      res.json(budget);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/budgets/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.delete')) {
        return res.status(403).json({ error: 'Permission insuffisante pour supprimer une enveloppe budgétaire' });
      }
      const existingRow = db.prepare(`SELECT siteId FROM budgets WHERE id = ?`).get(req.params.id) as
        | { siteId: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Enveloppe budgétaire introuvable' });
      if (!canAccessSite(req.user!, existingRow.siteId)) {
        return res.status(403).json({ error: 'Enveloppe budgétaire hors de votre périmètre site' });
      }
      db.prepare(`DELETE FROM budgets WHERE id = ?`).run(req.params.id);
      recordSecurityAudit(db, {
        eventType: 'BUDGET_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'budget',
        targetId: req.params.id,
        details: { siteId: existingRow.siteId }
      });
      sse.broadcastSiteEvent(db, 'BUDGETS_DELETED', existingRow.siteId, { id: req.params.id });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // FRAMEWORK CONTRACTS (Lot C — Contrats-Cadres Annuels)
  // ============================================================================
  app.get('/api/framework_contracts', (_req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db.prepare(`SELECT data FROM framework_contracts`).all() as Array<{ data: string }>;
      res.json(parseJsonRows(rows));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/framework_contracts', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.create')) {
        return res.status(403).json({ error: 'Permission insuffisante pour créer un contrat-cadre' });
      }
      const parsed = frameworkContractSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données contrat-cadre invalides' });
      }
      const contract = { ...parsed.data, updatedAt: new Date().toISOString() };
      db.prepare(`INSERT INTO framework_contracts (id, supplierId, status, data) VALUES (?, ?, ?, ?)`).run(
        contract.id,
        contract.supplierId,
        contract.status,
        JSON.stringify(contract)
      );
      recordSecurityAudit(db, {
        eventType: 'CONTRACT_CREATED',
        severity: 'info',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'framework_contract',
        targetId: contract.id,
        details: { reference: contract.reference, annualCeilingDZD: contract.annualCeilingDZD }
      });
      sse.broadcastAuthenticated(db, 'CONTRACTS_CREATED', contract);
      res.status(201).json(contract);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/framework_contracts/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.edit')) {
        return res.status(403).json({ error: 'Permission insuffisante pour modifier un contrat-cadre' });
      }
      const parsed = frameworkContractSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données contrat-cadre invalides' });
      }
      const contract = { ...parsed.data, updatedAt: new Date().toISOString() };
      const resUpdate = db
        .prepare(`UPDATE framework_contracts SET supplierId = ?, status = ?, data = ? WHERE id = ?`)
        .run(contract.supplierId, contract.status, JSON.stringify(contract), contract.id);
      if (resUpdate.changes === 0) return res.status(404).json({ error: 'Contrat-cadre introuvable' });
      sse.broadcastAuthenticated(db, 'CONTRACTS_UPDATED', contract);
      res.json(contract);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/framework_contracts/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.delete')) {
        return res.status(403).json({ error: 'Permission insuffisante pour supprimer un contrat-cadre' });
      }
      const existingRow = db.prepare(`SELECT data FROM framework_contracts WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Contrat-cadre introuvable' });
      const prev = JSON.parse(existingRow.data) as { reference?: string };
      db.prepare(`DELETE FROM framework_contracts WHERE id = ?`).run(req.params.id);
      recordSecurityAudit(db, {
        eventType: 'CONTRACT_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'framework_contract',
        targetId: req.params.id,
        details: { reference: prev.reference ?? null }
      });
      sse.broadcastAuthenticated(db, 'CONTRACTS_DELETED', { id: req.params.id });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // INTERIM DELEGATIONS (Lot A — Absences / Intérim de validation)
  // ============================================================================
  app.get('/api/delegations', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db.prepare(`SELECT data FROM delegations`).all() as Array<{ data: string }>;
      const all = parseJsonRows<{ delegatorId: string; delegateId: string }>(rows);
      if (req.user!.role === 'Admin' || req.user!.role === 'Responsable Global') {
        return res.json(all);
      }
      res.json(all.filter((d) => d.delegatorId === req.user!.id || d.delegateId === req.user!.id));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/delegations', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = getRbacPolicy(db);
      const canManage =
        req.user?.role === 'Admin' ||
        hasPermission(policy, req.user ?? null, 'workflow_settings.edit') ||
        hasPermission(policy, req.user ?? null, 'tasks.delegate');
      if (!canManage) {
        return res.status(403).json({ error: 'Permission insuffisante pour configurer une délégation d’intérim' });
      }
      const parsed = interimDelegationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données intérim invalides' });
      }
      // Non-admin/global can only delegate their own authority
      if (
        req.user!.role !== 'Admin' &&
        req.user!.role !== 'Responsable Global' &&
        parsed.data.delegatorId !== req.user!.id
      ) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'delegation',
          targetId: parsed.data.id,
          details: { method: 'POST', attemptedDelegatorId: parsed.data.delegatorId }
        });
        return res.status(403).json({ error: 'Vous ne pouvez déléguer que vos propres validations' });
      }
      const delegation = {
        ...parsed.data,
        createdAt: parsed.data.createdAt || new Date().toISOString()
      };
      db.prepare(`INSERT INTO delegations (id, delegatorId, delegateId, isActive, data) VALUES (?, ?, ?, ?, ?)`).run(
        delegation.id,
        delegation.delegatorId,
        delegation.delegateId,
        delegation.isActive ? 1 : 0,
        JSON.stringify(delegation)
      );
      recordSecurityAudit(db, {
        eventType: 'INTERIM_DELEGATION_CREATED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'delegation',
        targetId: delegation.id,
        details: {
          delegatorId: delegation.delegatorId,
          delegateId: delegation.delegateId,
          startDate: delegation.startDate,
          endDate: delegation.endDate
        }
      });
      dispatchServerNotification(db, sse, {
        userId: delegation.delegateId,
        type: 'BUSINESS_ALERT',
        title: 'Délégation d’intérim activée',
        message: `${req.user!.name} vous a désigné suppléant de validation du ${delegation.startDate} au ${delegation.endDate} (${delegation.reason}).`
      });
      sse.broadcastDelegationEvent(db, 'DELEGATIONS_CREATED', delegation);
      res.status(201).json(delegation);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/delegations/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = getRbacPolicy(db);
      const canManage =
        req.user?.role === 'Admin' ||
        hasPermission(policy, req.user ?? null, 'workflow_settings.edit') ||
        hasPermission(policy, req.user ?? null, 'tasks.delegate');
      if (!canManage) {
        return res.status(403).json({ error: 'Permission insuffisante pour modifier cette délégation' });
      }
      const existingRow = db.prepare(`SELECT delegatorId, delegateId FROM delegations WHERE id = ?`).get(req.params.id) as
        | { delegatorId: string; delegateId: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Délégation introuvable' });

      const isElevated = req.user!.role === 'Admin' || req.user!.role === 'Responsable Global';
      if (!isElevated && existingRow.delegatorId !== req.user!.id) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'delegation',
          targetId: req.params.id,
          details: { method: 'PUT', ownerDelegatorId: existingRow.delegatorId }
        });
        return res.status(403).json({ error: 'Vous ne pouvez modifier que vos propres délégations d’intérim' });
      }

      const parsed = interimDelegationSchema.safeParse({ ...req.body, id: req.params.id });
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données intérim invalides' });
      }
      if (!isElevated && parsed.data.delegatorId !== req.user!.id) {
        return res.status(403).json({ error: 'Vous ne pouvez déléguer que vos propres validations' });
      }
      const delegation = { ...parsed.data, createdAt: parsed.data.createdAt || new Date().toISOString() };
      db.prepare(`UPDATE delegations SET delegatorId = ?, delegateId = ?, isActive = ?, data = ? WHERE id = ?`).run(
        delegation.delegatorId,
        delegation.delegateId,
        delegation.isActive ? 1 : 0,
        JSON.stringify(delegation),
        delegation.id
      );
      sse.broadcastDelegationEvent(db, 'DELEGATIONS_UPDATED', delegation);
      res.json(delegation);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/delegations/:id', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const policy = getRbacPolicy(db);
      const canManage =
        req.user?.role === 'Admin' ||
        hasPermission(policy, req.user ?? null, 'workflow_settings.delete') ||
        hasPermission(policy, req.user ?? null, 'workflow_settings.edit') ||
        hasPermission(policy, req.user ?? null, 'tasks.delegate');
      if (!canManage) {
        return res.status(403).json({ error: 'Permission insuffisante pour supprimer cette délégation' });
      }
      const existingRow = db.prepare(`SELECT delegatorId, delegateId FROM delegations WHERE id = ?`).get(req.params.id) as
        | { delegatorId: string; delegateId: string }
        | undefined;
      if (!existingRow) return res.status(404).json({ error: 'Délégation introuvable' });

      const isElevated = req.user!.role === 'Admin' || req.user!.role === 'Responsable Global';
      if (!isElevated && existingRow.delegatorId !== req.user!.id) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'delegation',
          targetId: req.params.id,
          details: { method: 'DELETE', ownerDelegatorId: existingRow.delegatorId }
        });
        return res.status(403).json({ error: 'Vous ne pouvez supprimer que vos propres délégations d’intérim' });
      }

      db.prepare(`DELETE FROM delegations WHERE id = ?`).run(req.params.id);
      recordSecurityAudit(db, {
        eventType: 'INTERIM_DELEGATION_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'delegation',
        targetId: req.params.id,
        details: { delegatorId: existingRow.delegatorId, delegateId: existingRow.delegateId }
      });
      sse.broadcastDelegationEvent(
        db,
        'DELEGATIONS_DELETED',
        { id: req.params.id, delegatorId: existingRow.delegatorId, delegateId: existingRow.delegateId },
        { id: req.params.id }
      );
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // NEED REQUESTS PORTAL (Lot C — Portail Demandes de Besoin Sites / Usines)
  // ============================================================================
  app.get('/api/need_requests', requirePermission('tasks.view'), (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const rows = db.prepare(`SELECT data FROM need_requests ORDER BY createdAt DESC`).all() as Array<{ data: string }>;
      const all = parseJsonRows<{ id: string; siteId: string; requesterId: string }>(rows);
      const visible = all.filter((nr) => canAccessNeedRequest(req.user!, nr));
      res.json(visible);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/need_requests', requirePermission('tasks.view'), (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const parsed = needRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Demande de besoin invalide' });
      }
      // C10: Prevent cross-site creation for site-restricted users
      const policy = getRbacPolicy(db);
      const scope = getUserScope(policy, req.user!);
      const allowedSites = getUserAllowedSites(req.user!);
      if (scope !== 'global' && allowedSites.length > 0 && !allowedSites.includes(parsed.data.siteId)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'need_request',
          details: { method: 'POST', siteId: parsed.data.siteId }
        });
        return res.status(403).json({ error: 'Impossible de soumettre une demande de besoin hors de votre site' });
      }

      const now = new Date().toISOString();
      const id = parsed.data.id || `nr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
      const reference =
        parsed.data.reference || `DB-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
      const item = {
        ...parsed.data,
        id,
        reference,
        requesterId: req.user!.id,
        status: 'Soumise' as const,
        createdAt: now,
        updatedAt: now
      };
      db.prepare(
        `INSERT INTO need_requests (id, siteId, requesterId, status, createdAt, data) VALUES (?, ?, ?, ?, ?, ?)`
      ).run(item.id, item.siteId, item.requesterId, item.status, item.createdAt, JSON.stringify(item));

      // §4.3 & C10: Notify Admin / Global managers + ONLY Responsable Local assigned to item.siteId
      const managerRows = db
        .prepare(`SELECT * FROM users WHERE isActive = 1 AND role IN ('Admin', 'Responsable Global', 'Responsable Local')`)
        .all() as UserDbRow[];
      for (const row of managerRows) {
        if (row.id === req.user!.id) continue;
        const mgr = sanitizeUserRow(row);
        if (mgr.role === 'Responsable Local') {
          const mgrSites = getUserAllowedSites(mgr);
          if (!mgrSites.includes(item.siteId)) continue;
        }
        dispatchServerNotification(db, sse, {
          userId: mgr.id,
          type: 'NEED_REQUEST',
          title: `Nouvelle demande de besoin (${item.reference})`,
          message: `${req.user!.name} a soumis : "${item.title}" (${item.quantity} ${item.unit}).`,
          replyToEmail: req.user!.email
        });
      }

      sse.broadcastNeedRequestEvent(db, 'NEED_REQUESTS_CREATED', item);
      res.status(201).json(item);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/need_requests/:id', requirePermission('tasks.edit'), (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existing = db.prepare(`SELECT data FROM need_requests WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Demande de besoin introuvable' });
      const prev = JSON.parse(existing.data) as {
        id: string;
        reference: string;
        requesterId: string;
        siteId: string;
        status?: string;
        createdAt?: string;
        [key: string]: unknown;
      };

      // C10: Enforce site / ownership scope before allowing edits
      if (!canAccessNeedRequest(req.user!, prev)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'need_request',
          targetId: req.params.id,
          details: { method: 'PUT', siteId: prev.siteId }
        });
        return res.status(403).json({ error: 'Demande de besoin hors de votre périmètre' });
      }

      // N4: Strict patch schema rejecting immutable server fields (requesterId, createdAt, reference, id)
      const parsedPatch = needRequestPatchSchema.safeParse(req.body);
      if (!parsedPatch.success) {
        return res.status(400).json({ error: parsedPatch.error.issues[0]?.message || 'Mise à jour demande invalide' });
      }

      if (parsedPatch.data.siteId && parsedPatch.data.siteId !== prev.siteId) {
        if (!canAccessNeedRequest(req.user!, { siteId: parsedPatch.data.siteId, requesterId: prev.requesterId })) {
          return res.status(403).json({ error: 'Impossible de déplacer la demande hors de votre périmètre site' });
        }
      }

      const nextItem = {
        ...prev,
        ...parsedPatch.data,
        id: req.params.id,
        reference: prev.reference,
        requesterId: prev.requesterId,
        createdAt: prev.createdAt,
        updatedAt: new Date().toISOString()
      };
      db.prepare(`UPDATE need_requests SET siteId = ?, status = ?, data = ? WHERE id = ?`).run(
        nextItem.siteId,
        nextItem.status || 'Soumise',
        JSON.stringify(nextItem),
        req.params.id
      );
      sse.broadcastNeedRequestEvent(db, 'NEED_REQUESTS_UPDATED', nextItem);
      res.json(nextItem);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/need_requests/:id', requirePermission('tasks.delete'), (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const existing = db.prepare(`SELECT data FROM need_requests WHERE id = ?`).get(req.params.id) as
        | { data: string }
        | undefined;
      if (!existing) return res.status(404).json({ error: 'Demande de besoin introuvable' });
      const prev = JSON.parse(existing.data) as { id: string; siteId: string; requesterId: string; reference?: string };
      if (!canAccessNeedRequest(req.user!, prev)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'need_request',
          targetId: req.params.id,
          details: { method: 'DELETE', siteId: prev.siteId }
        });
        return res.status(403).json({ error: 'Demande de besoin hors de votre périmètre' });
      }
      db.prepare(`DELETE FROM need_requests WHERE id = ?`).run(req.params.id);
      recordSecurityAudit(db, {
        eventType: 'NEED_REQUEST_DELETED',
        severity: 'warning',
        status: 'success',
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        ip: req.ip ?? null,
        targetType: 'need_request',
        targetId: req.params.id,
        details: { siteId: prev.siteId, reference: prev.reference ?? null }
      });
      sse.broadcastNeedRequestEvent(db, 'NEED_REQUESTS_DELETED', prev, { id: req.params.id });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // ERP CONNECTOR (Lot C — Odoo / Webhook / CSV, Admin-only credentials)
  // ============================================================================
  app.get('/api/erp/status', (_req: BusinessAuthenticatedRequest, res: Response) => {
    const pub = getPublicErpConfig(db);
    res.json({
      enabled: pub.enabled,
      provider: pub.provider,
      autoPushOnBcStep: pub.autoPushOnBcStep,
      lastSyncAt: pub.lastSyncAt,
      lastSyncStatus: pub.lastSyncStatus
    });
  });

  app.get('/api/admin/config/erp', requireAdmin, (_req: BusinessAuthenticatedRequest, res: Response) => {
    res.json({
      config: getPublicErpConfig(db),
      logs: getRecentErpSyncLogs(db, 50)
    });
  });

  app.put('/api/admin/config/erp', requireAdmin, (req: BusinessAuthenticatedRequest, res: Response) => {
    const parsed = erpConfigUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Configuration ERP invalide' });
    }
    const saved = saveErpConfig(db, parsed.data, jwtSecret, {
      id: req.user!.id,
      email: req.user!.email,
      role: req.user!.role,
      ip: req.ip ?? null
    });
    sse.broadcastAuthenticated(db, 'ERP_CONFIG_UPDATED', {
      enabled: saved.enabled,
      provider: saved.provider,
      autoPushOnBcStep: saved.autoPushOnBcStep
    });
    res.json({ config: saved });
  });

  app.post('/api/admin/config/erp/test', requireAdmin, async (_req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await testErpConnection(db, jwtSecret);
      res.json({ ...result, logs: getRecentErpSyncLogs(db, 30) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/erp/push/:taskId', requirePermission('tasks.edit'), async (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const row = db.prepare(`SELECT data FROM tasks WHERE id = ?`).get(req.params.taskId) as
        | { data: string }
        | undefined;
      if (!row) return res.status(404).json({ error: 'Opération introuvable' });
      const task = JSON.parse(row.data) as {
        id: string;
        title: string;
        internalReference?: string;
        supplierName?: string;
        quoteAmount?: number;
        currency?: string;
        siteId: string;
        assigneeId?: string;
        managerId?: string;
        department: string;
        erpSync?: Record<string, unknown>;
      };

      // C10: Strictly verify task access scope before pushing to ERP or returning task data
      const policy = getRbacPolicy(db);
      if (!canAccessTask(policy, req.user!, task)) {
        recordSecurityAudit(db, {
          eventType: 'ACCESS_DENIED',
          severity: 'warning',
          status: 'denied',
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          actorRole: req.user!.role,
          ip: req.ip ?? null,
          targetType: 'task',
          targetId: req.params.taskId,
          details: { method: 'POST', path: req.path, taskSiteId: task.siteId }
        });
        return res.status(403).json({ error: 'Opération hors de votre périmètre' });
      }

      const result = await pushTaskToErp(db, jwtSecret, task);
      task.erpSync = {
        ...(task.erpSync || {}),
        externalPoNumber: result.externalRef,
        lastSyncedAt: new Date().toISOString()
      };
      db.prepare(`UPDATE tasks SET data = ? WHERE id = ?`).run(JSON.stringify(task), task.id);
      // N1: Broadcast only to authorized site/role recipients
      sse.broadcastTaskEvent(db, 'TASKS_UPDATED', task);
      res.json({ ...result, task });
    } catch (err) {
      next(err);
    }
  });

  // ============================================================================
  // BUSINESS SCHEDULER ON-DEMAND SWEEP (Lot A/B/C)
  // ============================================================================
  app.post('/api/business/scheduler/run', (req: BusinessAuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!hasBusinessWriteRight(req.user, 'workflow_settings.edit')) {
        return res.status(403).json({ error: 'Permission insuffisante pour déclencher le cycle Smart Watcher' });
      }
      const parsed = schedulerRunSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Paramètres de déclenchement invalides' });
      }
      const forceDigest = Boolean(parsed.data.forceDigest);
      const summary = runBusinessAutomationSweep(db, sse, { forceDigest });
      res.json({ ok: true, summary });
    } catch (err) {
      next(err);
    }
  });
}
