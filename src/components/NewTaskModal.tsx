import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store/useStore';
import { generateDefaultWorkflowBlocks } from '../store/slices/createTaskSlice';
import {
  Objective,
  Priority,
  ObjectiveType,
  ObjectiveStatus,
  HealthStatus,
  WorkflowBlock,
  FunctionalBlock,
  WorkflowTemplate
} from '../types';
import {
  Users,
  DollarSign,
  Info,
  Settings2,
  Zap,
  X,
  Plus,
  Trash2,
  Clock,
  ShieldCheck,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Layers,
  CheckCircle2,
  ChevronRight,
  BookCopy,
  ListChecks
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useForm, FormProvider, Resolver, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { motion, AnimatePresence } from 'framer-motion';

import { TaskGeneralInfo } from './task-form/TaskGeneralInfo';
import { TaskOrganization } from './task-form/TaskOrganization';
import { TaskFinancials } from './task-form/TaskFinancials';
import { TaskExtraData } from './task-form/TaskExtraData';
import { TemplateLibraryModal } from './TemplateLibraryModal';
import { getVisibleSites } from '../lib/scope';
import { computeSequentialStepSchedule } from '../lib/slaUtils';
import {
  computeBudgetConsumption,
  computeSupplierMetrics,
  convertAmountToDZD,
  injectDoaStepsIntoBlocks
} from '../lib/businessLogic';
import type { NeedRequest, WorkflowScope } from '../types';
import {
  normalizeDescription,
  normalizeOperationTitle,
  normalizeShortText,
  resolveInputGovernanceConfig,
  validateOperationDescription,
  validateOperationTitle
} from '../lib/textNormalization';
import type { InputGovernanceConfig } from '../types';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { isTopModalLayer, pushModalLayer } from './ui/modalStack';

function buildObjectiveSchema(rawConfig?: Partial<InputGovernanceConfig> | null) {
  const cfg = resolveInputGovernanceConfig(rawConfig);
  return z
    .object({
      title: z.string().superRefine((val, ctx) => {
        const normalized = normalizeOperationTitle(val, cfg);
        const check = validateOperationTitle(normalized.value, cfg);
        if (!check.valid) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: check.error || 'Le titre est invalide'
          });
        }
      }),
      description: z.string().superRefine((val, ctx) => {
        const normalized = normalizeDescription(val, cfg);
        const check = validateOperationDescription(normalized.value, cfg);
        if (!check.valid) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: check.error || 'La description est invalide'
          });
        }
      }),
      objectiveType: z.string().min(1, "Le type d'opération est requis"),
      siteId: z.string().min(1, 'Le site est requis'),
      department: z.string().min(1, 'Le département est requis'),
      assigneeId: z.string().min(1, "Le porteur de l'opération est requis"),
      managerId: z.string().min(1, "Le donneur d'ordre est requis"),
      delegateId: z.string().optional(),
      observerIds: z.array(z.string()).optional(),
      priority: z.enum(['Faible', 'Normale', 'Haute', 'Urgent']),
      startDate: z.string().min(1, 'La date de début est requise'),
      dueDate: z.string().min(1, 'La date limite est requise'),
      supplierId: z.string().optional(),
      supplierName: z.string().optional(),
      quoteNumber: z.string().optional(),
      initialEstimateAmount: z.string().optional(),
      quoteAmount: z.string().optional(),
      currency: z.string(),
      internalReference: z.string().optional(),
      frameworkContractId: z.string().optional(),
      budgetCategory: z.enum(['OPEX', 'CAPEX']).optional(),
      initialComment: z.string().optional()
    })
    .refine((data) => new Date(data.dueDate) >= new Date(data.startDate), {
      message: "La date d'échéance doit être postérieure ou égale à la date de début",
      path: ['dueDate']
    });
}

type ObjectiveFormValues = z.infer<ReturnType<typeof buildObjectiveSchema>>;

interface NewTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultStatus?: ObjectiveStatus;
  defaultDueDate?: string;
  initialTemplateId?: string;
  initialNeedRequest?: NeedRequest | null;
}

const TABS = [
  { id: 'general', label: 'Informations', icon: Info, color: 'text-emerald-500' },
  { id: 'organization', label: 'Équipe & Site', icon: Users, color: 'text-blue-500' },
  { id: 'financials', label: 'Finance', icon: DollarSign, color: 'text-amber-500' },
  { id: 'extras', label: 'Tags & Champs', icon: Settings2, color: 'text-purple-500' }
] as const;

type TabId = (typeof TABS)[number]['id'];

const getInitialDates = () => {
  const now = new Date();
  const future = new Date(now.getTime() + 86400000 * 7);
  return {
    start: now.toISOString().split('T')[0],
    due: future.toISOString().split('T')[0]
  };
};

const generateId = (prefix: string) => `${prefix}${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

/**
 * Fullscreen Workflow Builder Modal for "Nouvelle opération industrielle".
 * Left studio pane: structured operation parameters with live onBlur validation.
 * Right studio pane: interactive visual Workflow Builder (templates, functional blocks,
 * inline SLA/validation editing, reordering, and live complexity metrics).
 */
export function NewTaskModal({
  isOpen,
  onClose,
  defaultStatus = 'Nouveau',
  defaultDueDate,
  initialTemplateId,
  initialNeedRequest = null
}: NewTaskModalProps) {
  const {
    users,
    sites,
    workflowTemplates,
    taskConfigurations,
    functionalBlocks,
    globalRules,
    inputGovernance,
    businessRulesConfig,
    supplierGovernanceConfig,
    comexConfig,
    budgetMatchConfig,
    suppliers,
    budgets,
    objectives,
    addObjective,
    deleteObjective,
    updateNeedRequest,
    currentUser,
    getScope,
    showToast
  } = useStore();

  const [activeTab, setActiveTab] = useState<TabId>('general');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(initialTemplateId || '');
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [customBlocks, setCustomBlocks] = useState<WorkflowBlock[] | null>(null);
  const [blockPickerOpen, setBlockPickerOpen] = useState(false);
  const [newStepDraft, setNewStepDraft] = useState<Record<string, string>>({});
  const dialogRef = useRef<HTMLDivElement>(null);

  const userScope = getScope(currentUser);
  const allowedSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);
  const defaultSiteId = useMemo(() => {
    if (currentUser?.siteId && allowedSites.some((s) => s.id === currentUser.siteId)) {
      return currentUser.siteId;
    }
    return allowedSites[0]?.id || '';
  }, [currentUser, allowedSites]);

  const dates = getInitialDates();
  const objectiveSchema = useMemo(() => buildObjectiveSchema(inputGovernance), [inputGovernance]);

  const methods = useForm<ObjectiveFormValues>({
    mode: 'onBlur',
    resolver: zodResolver(objectiveSchema) as unknown as Resolver<ObjectiveFormValues>,
    defaultValues: {
      title: '',
      description: '',
      objectiveType: 'Achat Standard',
      siteId: defaultSiteId,
      department: currentUser?.department || globalRules.departments?.[0] || 'Achat',
      assigneeId: currentUser?.id || (users || [])[0]?.id || '',
      managerId: currentUser?.id || (users || [])[0]?.id || '',
      delegateId: '',
      observerIds: [],
      priority: 'Normale',
      startDate: dates.start,
      dueDate: defaultDueDate || dates.due,
      supplierId: '',
      supplierName: '',
      quoteNumber: '',
      initialEstimateAmount: '',
      quoteAmount: '',
      currency: globalRules.defaultCurrency || 'DZD',
      internalReference: '',
      frameworkContractId: '',
      budgetCategory: 'OPEX',
      initialComment: ''
    }
  });

  const {
    handleSubmit,
    reset,
    setValue,
    control,
    formState: { errors }
  } = methods;

  const watchedType = useWatch({ control, name: 'objectiveType' });
  const watchedPriority = useWatch({ control, name: 'priority' });
  const watchedQuoteAmount = useWatch({ control, name: 'quoteAmount' });
  const watchedCurrency = useWatch({ control, name: 'currency' });
  const watchedDepartment = useWatch({ control, name: 'department' });
  const watchedStartDate = useWatch({ control, name: 'startDate' });

  const [tags, setTags] = useState<string[]>([]);
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>([]);

  const effectiveTemplateId = selectedTemplateId || initialTemplateId || '';
  const selectedTemplate = useMemo(
    () => workflowTemplates.find((t) => t.id === effectiveTemplateId) || null,
    [workflowTemplates, effectiveTemplateId]
  );

  useEffect(() => {
    if (!isOpen) return;
    if (defaultSiteId) setValue('siteId', defaultSiteId);
    if (defaultDueDate) setValue('dueDate', defaultDueDate);
    if (initialTemplateId) {
      const tpl = workflowTemplates.find((t) => t.id === initialTemplateId);
      if (tpl) {
        setValue('objectiveType', tpl.type);
        if (tpl.scope === 'COMEX') setValue('department', 'COMEX');
        else if (tpl.scope === 'ACHATS LOCAUX') setValue('department', 'Achat');
        const totalHours =
          tpl.estimatedTotalSlaHours ?? (tpl.steps || []).reduce((acc, s) => acc + (s.slaHours || 24), 0);
        if (!defaultDueDate) {
          const computedDue = new Date(Date.now() + totalHours * 3_600_000);
          setValue('dueDate', computedDue.toISOString().split('T')[0]);
        }
      }
    }
    if (initialNeedRequest) {
      setValue('title', initialNeedRequest.title);
      setValue('description', initialNeedRequest.description || `Besoin terrain (${initialNeedRequest.quantity} ${initialNeedRequest.unit})`);
      setValue('siteId', initialNeedRequest.siteId);
      setValue('department', initialNeedRequest.department);
      setValue('priority', initialNeedRequest.priority);
      if (initialNeedRequest.estimatedAmountDZD) {
        setValue('initialEstimateAmount', String(initialNeedRequest.estimatedAmountDZD));
        setValue('quoteAmount', String(initialNeedRequest.estimatedAmountDZD));
      }
      if (initialNeedRequest.desiredDate) {
        setValue('dueDate', initialNeedRequest.desiredDate);
      }
      setValue('internalReference', initialNeedRequest.reference);
    }
  }, [isOpen, defaultSiteId, defaultDueDate, initialTemplateId, initialNeedRequest, workflowTemplates, setValue]);

  // Escape dismissal & basic focus trap inside fullscreen studio modal
  useEffect(() => {
    if (!isOpen) return;
    const layerId = Symbol('new-task-modal');
    const releaseLayer = pushModalLayer(layerId);
    const prevActive = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModalLayer(layerId)) return;
      if (e.key === 'Escape') {
        if (templateModalOpen) setTemplateModalOpen(false);
        else if (blockPickerOpen) setBlockPickerOpen(false);
        else {
          reset();
          onClose();
        }
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      releaseLayer();
      prevActive?.focus?.();
    };
  }, [isOpen, blockPickerOpen, templateModalOpen, onClose, reset]);

  // Auto-computed workflow blocks based on current form inputs, selected template, DoA & business-hours rules
  const autoBlocks = useMemo(() => {
    const parsedAmount = watchedQuoteAmount ? parseFloat(watchedQuoteAmount) : undefined;
    const base = generateDefaultWorkflowBlocks(
      {
        type: watchedType || 'Achat Standard',
        priority: watchedPriority || 'Normale',
        quoteAmount: Number.isFinite(parsedAmount) ? parsedAmount : undefined,
        workflowTemplateId: effectiveTemplateId || undefined,
        startDate: watchedStartDate ? new Date(watchedStartDate).toISOString() : undefined
      },
      globalRules,
      taskConfigurations,
      workflowTemplates
    );
    const scopeForDoa: WorkflowScope =
      selectedTemplate?.scope ||
      ((watchedDepartment || '').toUpperCase().includes('COMEX') ? 'COMEX' : 'ACHATS LOCAUX');
    const amountDZD = convertAmountToDZD(
      Number.isFinite(parsedAmount) ? parsedAmount : 0,
      watchedCurrency,
      comexConfig
    );
    return injectDoaStepsIntoBlocks(base, amountDZD, scopeForDoa, businessRulesConfig);
  }, [
    watchedType,
    watchedPriority,
    watchedQuoteAmount,
    watchedCurrency,
    watchedDepartment,
    watchedStartDate,
    effectiveTemplateId,
    selectedTemplate,
    globalRules,
    taskConfigurations,
    workflowTemplates,
    businessRulesConfig,
    comexConfig
  ]);

  const activeBlocks = useMemo(() => {
    const base = customBlocks ?? autoBlocks;
    return computeSequentialStepSchedule(
      base,
      watchedStartDate ? new Date(watchedStartDate).toISOString() : undefined,
      businessRulesConfig
    ).blocks;
  }, [customBlocks, autoBlocks, watchedStartDate, businessRulesConfig]);

  const handleCloneTemplate = (tpl: WorkflowTemplate) => {
    setSelectedTemplateId(tpl.id);
    setCustomBlocks(null);
    setValue('objectiveType', tpl.type);
    if (tpl.scope === 'COMEX') {
      setValue('department', 'COMEX');
    } else if (tpl.scope === 'ACHATS LOCAUX') {
      setValue('department', 'Achat');
    }
    const startMs = watchedStartDate ? new Date(watchedStartDate).getTime() : Date.now();
    const totalHours =
      tpl.estimatedTotalSlaHours ?? (tpl.steps || []).reduce((acc, s) => acc + (s.slaHours || 24), 0);
    const computedDue = new Date((Number.isFinite(startMs) ? startMs : Date.now()) + totalHours * 3_600_000);
    setValue('dueDate', computedDue.toISOString().split('T')[0]);
    if (tpl.code === 'LOC-URG-03' || tpl.code === 'CMX-AIR-08') {
      setValue('priority', 'Urgent');
    }
    showToast({
      message: `Modèle ${tpl.code || tpl.name} cloné (${tpl.steps.length} unités · échéances calculées automatiquement)`,
      type: 'success'
    });
  };

  const workflowMetrics = useMemo(() => {
    const allTasks = activeBlocks.flatMap((b) => b.tasks);
    const totalSla = allTasks.reduce((acc, t) => acc + (t.slaHours || 0), 0);
    const validations = allTasks.filter((t) => t.isValidationRequired).length;
    const complexity: 'Simple' | 'Moyen' | 'Complexe' | 'Critique' =
      allTasks.length > 10 || validations > 3
        ? 'Complexe'
        : allTasks.length > 5 || validations > 1
          ? 'Moyen'
          : 'Simple';
    return {
      blockCount: activeBlocks.length,
      stepCount: allTasks.length,
      totalSla,
      validations,
      complexity
    };
  }, [activeBlocks]);

  if (!isOpen) return null;

  const ensureEditableBlocks = (): WorkflowBlock[] => (customBlocks ? [...customBlocks] : autoBlocks.map((b) => ({ ...b, tasks: [...b.tasks] })));

  const handleAddFunctionalBlock = (fb: FunctionalBlock) => {
    const current = ensureEditableBlocks();
    const newBlock: WorkflowBlock = {
      id: generateId('block_'),
      title: fb.name.toUpperCase(),
      type: fb.type,
      status: current.length === 0 ? 'Active' : 'Locked',
      order: current.length,
      slaHours: fb.suggestedSlaHours,
      tasks: fb.defaultTasks.map((t, idx) => ({
        id: generateId(`task_${idx}_`),
        title: t.title || fb.name,
        type: fb.type,
        status: 'Non démarré',
        isValidationRequired: Boolean(t.isValidationRequired || fb.type === 'Validation'),
        isMandatory: t.isMandatory ?? true,
        slaHours: t.slaHours || globalRules.slaMatrix[fb.type] || 24,
        microSteps: [],
        order: idx
      }))
    };
    setCustomBlocks([...current, newBlock]);
    setBlockPickerOpen(false);
  };

  const handleMoveBlock = (index: number, delta: -1 | 1) => {
    const current = ensureEditableBlocks();
    const target = index + delta;
    if (target < 0 || target >= current.length) return;
    const [moved] = current.splice(index, 1);
    current.splice(target, 0, moved);
    setCustomBlocks(current.map((b, idx) => ({ ...b, order: idx, status: (idx === 0 ? 'Active' : 'Locked') as WorkflowBlock['status'] })));
  };

  const handleDeleteBlock = (blockId: string) => {
    const next = ensureEditableBlocks()
      .filter((b) => b.id !== blockId)
      .map((b, idx) => ({ ...b, order: idx, status: (idx === 0 ? 'Active' : 'Locked') as WorkflowBlock['status'] }));
    setCustomBlocks(next);
  };

  const handleAddStepToBlock = (blockId: string) => {
    const title = normalizeShortText(newStepDraft[blockId] || '', inputGovernance, {
      stripTrailingPeriod: true,
      filterSpecialChars: false
    }).value;
    if (!title) return;
    const next = ensureEditableBlocks().map((b) => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        tasks: [
          ...b.tasks,
          {
            id: generateId('task_'),
            title,
            type: b.type,
            status: 'Non démarré' as const,
            isValidationRequired: b.type === 'Validation',
            isMandatory: true,
            slaHours: globalRules.slaMatrix[b.type] || 24,
            microSteps: [],
            order: b.tasks.length
          }
        ]
      };
    });
    setCustomBlocks(next);
    setNewStepDraft((prev) => ({ ...prev, [blockId]: '' }));
  };

  const handleUpdateStep = (blockId: string, stepId: string, patch: { slaHours?: number; isValidationRequired?: boolean; title?: string }) => {
    const next = ensureEditableBlocks().map((b) => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        tasks: b.tasks.map((t) => (t.id === stepId ? { ...t, ...patch } : t))
      };
    });
    setCustomBlocks(next);
  };

  const handleDeleteStep = (blockId: string, stepId: string) => {
    const next = ensureEditableBlocks().map((b) => {
      if (b.id !== blockId) return b;
      return {
        ...b,
        tasks: b.tasks.filter((t) => t.id !== stepId).map((t, idx) => ({ ...t, order: idx }))
      };
    });
    setCustomBlocks(next);
  };

  const onSubmit = async (formData: ObjectiveFormValues) => {
    const normalizedTitle = normalizeOperationTitle(formData.title, inputGovernance).value;
    const normalizedDescription = normalizeDescription(formData.description, inputGovernance).value;
    const normalizedSupplier = formData.supplierName
      ? normalizeShortText(formData.supplierName, inputGovernance, { stripTrailingPeriod: false }).value || undefined
      : undefined;
    const normalizedInitialComment = formData.initialComment
      ? normalizeDescription(formData.initialComment, inputGovernance).value || undefined
      : undefined;
    const normalizedTags = Array.from(
      new Set(
        tags
          .map((t) => normalizeShortText(t, inputGovernance, { stripTrailingPeriod: true, filterSpecialChars: true }).value)
          .filter(Boolean)
      )
    );

    const customFieldsRecord: Record<string, string> = {};
    customFields.forEach((f) => {
      const cleanKey = normalizeShortText(f.key, inputGovernance, { stripTrailingPeriod: true }).value;
      const cleanVal = normalizeShortText(f.value, inputGovernance, { stripTrailingPeriod: false }).value;
      if (cleanKey) {
        customFieldsRecord[cleanKey] = cleanVal;
      }
    });

    // Configurable Governance Guards (Supplier KYC + Budget Envelope)
    const parsedQuoteAmount = formData.quoteAmount ? parseFloat(formData.quoteAmount) : undefined;
    const parsedEstimateAmount = formData.initialEstimateAmount ? parseFloat(formData.initialEstimateAmount) : undefined;
    const selectedSup = formData.supplierId ? suppliers.find((s) => s.id === formData.supplierId) : undefined;

    if (supplierGovernanceConfig.suppliersModuleEnabled && selectedSup) {
      if (supplierGovernanceConfig.enforceApprovedSupplier && selectedSup.status !== 'Agréé') {
        showToast({
          message: `Blocage gouvernance : le fournisseur « ${selectedSup.name} » n’a pas le statut Agréé (${selectedSup.status}).`,
          type: 'error'
        });
        return;
      }
      if (supplierGovernanceConfig.blockExpiredKyc) {
        const metrics = computeSupplierMetrics(selectedSup, objectives, supplierGovernanceConfig, comexConfig);
        if (metrics.expiredKycDocs.length > 0) {
          showToast({
            message: `Blocage KYC : pièces expirées pour « ${selectedSup.name} » (${metrics.expiredKycDocs.join(', ')}).`,
            type: 'error'
          });
          return;
        }
      }
    }

    if (budgetMatchConfig.budgetControlEnabled && budgetMatchConfig.budgetBlockOnExceed && parsedQuoteAmount) {
      const year = new Date().getFullYear();
      const cat = formData.budgetCategory || (formData.objectiveType === 'Achat Projet' ? 'CAPEX' : 'OPEX');
      const env = budgets.find(
        (b) =>
          b.siteId === formData.siteId &&
          b.department.toLowerCase() === formData.department.toLowerCase() &&
          b.fiscalYear === year &&
          b.category === cat
      );
      if (env) {
        const stats = computeBudgetConsumption(env, objectives, comexConfig);
        const amtDZD = convertAmountToDZD(parsedQuoteAmount, formData.currency, comexConfig);
        if (stats.availableDZD - amtDZD < 0) {
          showToast({
            message: `Blocage budgétaire : le montant dépasse l’enveloppe ${env.department} (${env.category}) disponible (${stats.availableDZD.toLocaleString('fr-FR')} DZD).`,
            type: 'error'
          });
          return;
        }
      }
    }

    const newId = generateId('obj');

    const newObjective: Objective = {
      id: newId,
      title: normalizedTitle,
      description: normalizedDescription,
      type: formData.objectiveType as ObjectiveType,
      siteId: formData.siteId,
      department: formData.department,
      assigneeId: formData.assigneeId,
      managerId: formData.managerId,
      validatorId: formData.managerId,
      delegateId: formData.delegateId || undefined,
      observerIds: formData.observerIds && formData.observerIds.length > 0 ? formData.observerIds : undefined,
      priority: formData.priority as Priority,
      status: defaultStatus,
      healthStatus: 'Stable' as HealthStatus,
      riskScore: 0,
      riskLevel: 'Faible',
      complexityScore: workflowMetrics.complexity,
      totalSlaHours: workflowMetrics.totalSla,
      workflowTemplateId: effectiveTemplateId || undefined,
      templateCode: selectedTemplate?.code || undefined,
      startDate: new Date(formData.startDate).toISOString(),
      dueDate: new Date(formData.dueDate).toISOString(),
      createdAt: new Date().toISOString(),
      blocks: activeBlocks,
      workflow: activeBlocks.flatMap((b) => b.tasks),
      supplierId: formData.supplierId || undefined,
      supplierName: normalizedSupplier,
      quoteNumber: formData.quoteNumber?.trim() || undefined,
      initialEstimateAmount: Number.isFinite(parsedEstimateAmount) ? parsedEstimateAmount : undefined,
      quoteAmount: Number.isFinite(parsedQuoteAmount) ? parsedQuoteAmount : undefined,
      currency: Number.isFinite(parsedQuoteAmount) ? formData.currency : undefined,
      internalReference: formData.internalReference?.trim() || undefined,
      frameworkContractId: formData.frameworkContractId || undefined,
      budgetCategory: formData.budgetCategory || (formData.objectiveType === 'Achat Projet' ? 'CAPEX' : 'OPEX'),
      tags: normalizedTags.length > 0 ? normalizedTags : undefined,
      initialComment: normalizedInitialComment,
      customFields: customFieldsRecord,
      comments: [],
      auditLog: [],
      attachments: [],
      dependencies: []
    };

    const createdOk = await addObjective(newObjective);
    if (!createdOk) return;
    if (initialNeedRequest) {
      await updateNeedRequest(initialNeedRequest.id, {
        status: 'Convertie',
        convertedObjectiveId: newId
      });
    }
    showToast({
      message: `Opération « ${normalizedTitle} » lancée (${workflowMetrics.stepCount} étapes · ${workflowMetrics.totalSla}h SLA)`,
      type: 'success',
      undoLabel: 'Annuler',
      durationMs: (globalRules.undoDurationSec ?? 6.5) * 1000,
      onUndo: () => {
        deleteObjective(newId);
      }
    });
    reset();
    setTags([]);
    setCustomFields([]);
    setCustomBlocks(null);
    setSelectedTemplateId('');
    onClose();
  };

  const hasTabError = (tabId: TabId) => {
    if (tabId === 'general') return !!(errors.title || errors.description || errors.objectiveType || errors.startDate || errors.dueDate);
    if (tabId === 'organization') return !!(errors.siteId || errors.department || errors.assigneeId || errors.managerId);
    return false;
  };

  const handleClose = () => {
    reset();
    setCustomBlocks(null);
    onClose();
  };

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nouvelle opération industrielle — Workflow Builder"
      onClick={(e) => {
        if (e.target === e.currentTarget && !templateModalOpen) {
          handleClose();
        }
      }}
      className="liquid-scrim fixed inset-0 z-[70] flex items-center justify-center px-5 pb-4 pt-14 backdrop-blur-md animate-in fade-in duration-150"
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        className="liquid-modal flex h-full max-h-[92vh] w-[95vw] max-w-7xl flex-col overflow-hidden rounded-2xl animate-in zoom-in-98 duration-150"
      >
        {/* Sticky Top Studio Bar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/14 text-emerald-600">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-semibold tracking-tight text-slate-50">
                Nouvelle opération industrielle
              </h2>
              <p className="truncate text-xs text-slate-400">
                Configurez la fiche à gauche et ajustez librement les blocs du workflow en temps réel à droite
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Workflow Telemetry */}
            <div className="liquid-surface hidden items-center gap-3 rounded-xl px-3.5 py-2 text-xs tabular-nums xl:flex">
              <span className="flex items-center gap-1.5 text-slate-300">
                <Layers className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                <strong>{workflowMetrics.blockCount}</strong> blocs
              </span>
              <span className="h-3.5 w-px bg-[var(--surface-hairline)]" />
              <span className="flex items-center gap-1.5 text-slate-300">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                <strong>{workflowMetrics.stepCount}</strong> étapes
              </span>
              <span className="h-3.5 w-px bg-[var(--surface-hairline)]" />
              <span className="flex items-center gap-1.5 text-slate-300">
                <Clock className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                <strong>{workflowMetrics.totalSla}h</strong> SLA
              </span>
              <Badge
                variant={
                  workflowMetrics.complexity === 'Simple'
                    ? 'success'
                    : workflowMetrics.complexity === 'Moyen'
                      ? 'warning'
                      : 'destructive'
                }
              >
                {workflowMetrics.complexity}
              </Badge>
            </div>

            <button
              type="button"
              onClick={handleClose}
              aria-label="Fermer (Échap)"
              title="Fermer (Échap)"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Fullscreen 2-Pane Workflow Builder Workspace */}
        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-[var(--surface-hairline)] overflow-hidden lg:grid-cols-12 lg:divide-x lg:divide-y-0">
          {/* LEFT PANE: Structured Operation Parameters */}
          <section className="flex min-h-0 flex-col lg:col-span-5">
            <div className="flex shrink-0 gap-1.5 overflow-x-auto border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-5 py-2.5">
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                const hasError = hasTabError(tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex min-h-[38px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--surface-glass-strong)] text-slate-50 shadow-sm'
                        : 'text-slate-400 hover:bg-[var(--surface-glass)] hover:text-slate-100'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${isActive ? tab.color : 'text-slate-400'}`} aria-hidden="true" />
                    <span>{tab.label}</span>
                    {hasError && <span className="h-2 w-2 rounded-full bg-red-500" aria-label="Erreur dans cet onglet" />}
                  </button>
                );
              })}
            </div>

            <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
              <FormProvider {...methods}>
                <form id="new-objective-form" onSubmit={handleSubmit(onSubmit)}>
                  <AnimatePresence mode="wait">
                    <motion.div
                      key={activeTab}
                      initial={{ opacity: 0, x: 6 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -6 }}
                      transition={{ duration: 0.14 }}
                    >
                      {activeTab === 'general' && <TaskGeneralInfo onNavigateToDuplicate={handleClose} />}
                      {activeTab === 'organization' && (
                        <TaskOrganization sites={allowedSites} users={users} workflowTemplates={workflowTemplates} />
                      )}
                      {activeTab === 'financials' && <TaskFinancials />}
                      {activeTab === 'extras' && (
                        <TaskExtraData
                          tags={tags}
                          setTags={setTags}
                          customFields={customFields}
                          setCustomFields={setCustomFields}
                        />
                      )}
                    </motion.div>
                  </AnimatePresence>
                </form>
              </FormProvider>
            </div>
          </section>

          {/* RIGHT PANE: Interactive Live Workflow Builder Canvas */}
          <section className="flex min-h-0 flex-col bg-[var(--surface-subtle)]/40 lg:col-span-7">
            {/* Builder Toolbar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass)] px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Pipeline de workflow
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setTemplateModalOpen(true)}
                  className="h-9"
                >
                  <BookCopy className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  {selectedTemplate ? (
                    <span>
                      Modèle : <strong>{selectedTemplate.code || selectedTemplate.name}</strong>
                    </span>
                  ) : (
                    <span>Nouveau depuis un modèle ({workflowTemplates.length})</span>
                  )}
                </Button>
                {selectedTemplate && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedTemplateId('');
                      setCustomBlocks(null);
                    }}
                    title="Revenir au moteur automatique"
                    className="cursor-pointer rounded-lg px-2 py-1 text-[11px] font-medium text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-100"
                  >
                    Mode auto
                  </button>
                )}
                {customBlocks && (
                  <Badge variant="warning" className="text-[10px]">
                    Personnalisé
                  </Badge>
                )}
              </div>

              <div className="flex items-center gap-2">
                {customBlocks && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCustomBlocks(null)}
                    title="Revenir au pipeline généré automatiquement"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Auto
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBlockPickerOpen((o) => !o)}
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  Ajouter un bloc
                </Button>
              </div>
            </div>

            {/* Functional Blocks Picker Panel */}
            {blockPickerOpen && (
              <div className="shrink-0 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] p-4 animate-in fade-in duration-150">
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-100">
                    Bibliothèque de blocs fonctionnels (cliquez pour ajouter à la séquence)
                  </p>
                  <button
                    type="button"
                    onClick={() => setBlockPickerOpen(false)}
                    aria-label="Fermer la bibliothèque de blocs"
                    className="rounded-lg p-1 text-slate-400 hover:text-slate-100"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
                  {functionalBlocks.map((fb) => (
                    <button
                      key={fb.id}
                      type="button"
                      onClick={() => handleAddFunctionalBlock(fb)}
                      className="liquid-surface flex cursor-pointer flex-col items-start rounded-xl p-2.5 text-left transition-colors hover:border-emerald-500/40"
                    >
                      <span className="text-xs font-semibold text-slate-50">{fb.name}</span>
                      <span className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                        {fb.defaultTasks.length} étapes · {fb.suggestedSlaHours}h
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Interactive Flow Canvas */}
            <div className="flex-1 overflow-y-auto p-5 custom-scrollbar">
              {activeBlocks.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] p-10 text-center">
                  <Layers className="mb-3 h-8 w-8 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-medium text-slate-200">Aucun bloc dans ce workflow</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Ajoutez un bloc fonctionnel ou réinitialisez le moteur automatique.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {activeBlocks.map((block, bIdx) => {
                    const blockSla = block.tasks.reduce((s, t) => s + (t.slaHours || 0), 0);
                    return (
                      <div key={block.id} className="space-y-2">
                        <div className="liquid-glass rounded-2xl p-4">
                          {/* Block Header */}
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-hairline)] pb-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-600 tabular-nums">
                                {bIdx + 1}
                              </span>
                              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-50">
                                {block.title}
                              </h3>
                              <Badge variant="secondary" className="text-[10px]">
                                {block.type}
                              </Badge>
                              <span className="text-[11px] text-slate-400 tabular-nums">{blockSla}h SLA</span>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={bIdx === 0}
                                onClick={() => handleMoveBlock(bIdx, -1)}
                                aria-label={`Monter le bloc ${block.title}`}
                                title="Monter"
                                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50 disabled:opacity-30"
                              >
                                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                disabled={bIdx === activeBlocks.length - 1}
                                onClick={() => handleMoveBlock(bIdx, 1)}
                                aria-label={`Descendre le bloc ${block.title}`}
                                title="Descendre"
                                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50 disabled:opacity-30"
                              >
                                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteBlock(block.id)}
                                aria-label={`Supprimer le bloc ${block.title}`}
                                title="Supprimer ce bloc"
                                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {/* Steps inside block */}
                          <div className="space-y-2">
                            {block.tasks.map((step) => (
                              <div
                                key={step.id}
                                className="liquid-surface flex flex-col gap-1.5 rounded-xl px-3 py-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <input
                                    type="text"
                                    value={step.title}
                                    aria-label={`Titre de l'étape ${step.title}`}
                                    onChange={(e) => handleUpdateStep(block.id, step.id, { title: e.target.value })}
                                    onBlur={(e) => {
                                      const normalized = normalizeShortText(e.target.value, inputGovernance, {
                                        stripTrailingPeriod: true,
                                        filterSpecialChars: false
                                      });
                                      if (normalized.changed && normalized.value) {
                                        handleUpdateStep(block.id, step.id, { title: normalized.value });
                                      }
                                    }}
                                    className="min-w-[160px] flex-1 bg-transparent text-xs font-medium text-slate-100 focus:outline-none"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateStep(block.id, step.id, {
                                          isValidationRequired: !step.isValidationRequired
                                        })
                                      }
                                      title="Validation hiérarchique obligatoire"
                                      className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors ${
                                        step.isValidationRequired
                                          ? 'bg-amber-500/15 text-amber-600'
                                          : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                      {step.isValidationRequired ? 'Validation' : 'Standard'}
                                    </button>

                                    <div className="flex items-center gap-1 rounded-lg border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5">
                                      <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                                      <input
                                        type="number"
                                        min={0}
                                        max={9999}
                                        aria-label={`SLA en heures pour ${step.title}`}
                                        value={step.slaHours ?? 24}
                                        onChange={(e) =>
                                          handleUpdateStep(block.id, step.id, {
                                            slaHours: Math.max(0, parseInt(e.target.value, 10) || 0)
                                          })
                                        }
                                        className="w-11 bg-transparent text-right text-xs font-semibold text-slate-100 tabular-nums focus:outline-none"
                                      />
                                      <span className="text-[10px] text-slate-400">h</span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleDeleteStep(block.id, step.id)}
                                      aria-label={`Retirer l'étape ${step.title}`}
                                      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                                    >
                                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                </div>

                                {(step.serviceRole || step.customType || (step.microSteps?.length || 0) > 0 || step.dueDate) && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {step.serviceRole && (
                                        <span className="rounded bg-blue-500/10 px-1.5 py-0.5 font-medium text-blue-700">
                                          {step.serviceRole}
                                        </span>
                                      )}
                                      {step.customType && (
                                        <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5">
                                          {step.customType}
                                        </span>
                                      )}
                                      {(step.microSteps?.length || 0) > 0 && (
                                        <span className="inline-flex items-center gap-1 tabular-nums">
                                          <ListChecks className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                                          {step.microSteps.length} micro-étapes
                                        </span>
                                      )}
                                    </div>
                                    {step.dueDate && (
                                      <span className="tabular-nums text-slate-400">
                                        Éch. {format(new Date(step.dueDate), 'dd MMM · HH:mm', { locale: fr })}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}

                            {/* Inline quick add step inside block */}
                            <div className="flex items-center gap-2 pt-1">
                              <input
                                type="text"
                                value={newStepDraft[block.id] || ''}
                                onChange={(e) =>
                                  setNewStepDraft((prev) => ({ ...prev, [block.id]: e.target.value }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddStepToBlock(block.id);
                                  }
                                }}
                                placeholder="+ Ajouter une étape dans ce bloc (Entrée)…"
                                className="liquid-input h-8 flex-1 rounded-lg px-3 text-xs placeholder:text-slate-400"
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-8 px-2.5 text-xs"
                                onClick={() => handleAddStepToBlock(block.id)}
                              >
                                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                Ajouter
                              </Button>
                            </div>
                          </div>
                        </div>

                        {/* Flow Connector */}
                        {bIdx < activeBlocks.length - 1 && (
                          <div className="flex justify-center" aria-hidden="true">
                            <ChevronRight className="h-4 w-4 rotate-90 text-slate-500" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Sticky Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3">
          <div className="flex items-center gap-3 text-xs text-slate-400 tabular-nums">
            <span>
              <strong className="font-semibold text-slate-100">{workflowMetrics.stepCount}</strong> étapes configurées
            </span>
            <span className="h-3.5 w-px bg-[var(--surface-hairline-strong)]" aria-hidden="true" />
            <span>
              SLA total : <strong className="font-semibold text-slate-100">{workflowMetrics.totalSla}h</strong>
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={handleClose}>
              Fermer
            </Button>
            <Button type="submit" form="new-objective-form" size="sm">
              <Zap className="h-4 w-4" aria-hidden="true" />
              Lancer l’opération
            </Button>
          </div>
        </footer>
      </div>

      <TemplateLibraryModal
        isOpen={templateModalOpen}
        onClose={() => setTemplateModalOpen(false)}
        templates={workflowTemplates}
        selectedTemplateId={effectiveTemplateId}
        startDateIso={watchedStartDate ? new Date(watchedStartDate).toISOString() : undefined}
        onSelectTemplate={handleCloneTemplate}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
