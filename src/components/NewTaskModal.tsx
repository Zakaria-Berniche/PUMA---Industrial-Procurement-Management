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
  WorkflowTemplate,
  OperationRecurrence
} from '../types';
import {
  Users,
  DollarSign,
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
  ListChecks,
  Repeat,
  Copy,
  SlidersHorizontal,
  PanelRightOpen,
  PanelRightClose
} from 'lucide-react';
import { addDays, format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useForm, FormProvider, Resolver, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';

import { TaskGeneralInfo } from './task-form/TaskGeneralInfo';
import { TaskOrganization } from './task-form/TaskOrganization';
import { TaskFinancials } from './task-form/TaskFinancials';
import { TaskExtraData } from './task-form/TaskExtraData';
import { RecurrenceConfigPanel } from './operations/RecurrenceConfigPanel';
import { TemplateLibraryModal } from './TemplateLibraryModal';
import {
  cloneWorkflowBlocksFresh,
  computeOperationDurationDaysClient,
  formatRecurrenceSummaryFr
} from '../lib/recurrenceUtils';
import { getVisibleSites } from '../lib/scope';
import { computeSequentialStepSchedule, formatHoursHuman } from '../lib/slaUtils';
import {
  computeBudgetConsumption,
  computeSupplierMetrics,
  convertAmountToDZD,
  injectDoaStepsIntoBlocks
} from '../lib/businessLogic';
import type { NeedRequest, WorkflowScope, InputGovernanceConfig } from '../types';
import {
  normalizeDescription,
  normalizeOperationTitle,
  normalizeShortText,
  resolveInputGovernanceConfig,
  validateOperationDescription,
  validateOperationTitle
} from '../lib/textNormalization';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { SmartDrawer, SmartDrawerGroup } from './ui/SmartDrawer';
import { CollapsibleSidePane } from './ui/CollapsibleSidePane';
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
      objectiveType: z.string().min(1, 'Choisissez un modèle d’opération'),
      siteId: z.string().min(1, 'Choisissez un site'),
      department: z.string().min(1, 'Choisissez un service'),
      assigneeId: z.string().min(1, 'Choisissez un responsable'),
      managerId: z.string().min(1, 'Choisissez un validateur'),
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
      message: 'La date limite doit être après la date de début',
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
  initialDuplicateSource?: Objective | null;
}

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
 * Full-width XL Modal for fast & approachable operation creation.
 * Main pane: Centered 1-screen essential fields + collapsed SmartDrawers for optional settings.
 * Right pane: Sliding CollapsibleSidePane ("Étapes prévues"), collapsed by default into a right rail,
 * with on-demand "Personnaliser" editor.
 */
export function NewTaskModal(props: NewTaskModalProps) {
  if (!props.isOpen) return null;
  const instanceKey = [
    props.initialDuplicateSource?.id || '',
    props.initialNeedRequest?.id || '',
    props.initialTemplateId || '',
    props.defaultDueDate || ''
  ].join('|');
  return <NewTaskModalContent key={instanceKey} {...props} />;
}

function NewTaskModalContent({
  isOpen,
  onClose,
  defaultStatus = 'Nouveau',
  defaultDueDate,
  initialTemplateId,
  initialNeedRequest = null,
  initialDuplicateSource = null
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

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    () => initialDuplicateSource?.workflowTemplateId || initialTemplateId || workflowTemplates[0]?.id || ''
  );
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [isStepsPaneOpen, setIsStepsPaneOpen] = useState(false);
  const [isCustomizingSteps, setIsCustomizingSteps] = useState(false);
  const [customBlocks, setCustomBlocks] = useState<WorkflowBlock[] | null>(() => {
    if (initialDuplicateSource?.blocks && initialDuplicateSource.blocks.length > 0) {
      return cloneWorkflowBlocksFresh(initialDuplicateSource.blocks, new Date().toISOString(), businessRulesConfig);
    }
    return null;
  });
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

  const initialFormDefaults = useMemo<ObjectiveFormValues>(() => {
    if (initialDuplicateSource) {
      const todayStr = new Date().toISOString().split('T')[0];
      const durDays = computeOperationDurationDaysClient(initialDuplicateSource);
      const dueStr = format(addDays(new Date(), durDays), 'yyyy-MM-dd');
      const maxLen = inputGovernance?.titleMaxLength || 120;
      const cleanBase = initialDuplicateSource.title.replace(/\s*\(Copie(?:\s+\d+)?\)\s*$/i, '').trim();
      const dupSuffix = ' (Copie)';
      const dupTitle =
        cleanBase.length > maxLen - dupSuffix.length
          ? `${cleanBase.slice(0, maxLen - dupSuffix.length).trimEnd()}${dupSuffix}`
          : `${cleanBase}${dupSuffix}`;

      return {
        title: dupTitle,
        description: initialDuplicateSource.description || '',
        objectiveType: initialDuplicateSource.type,
        siteId: allowedSites.some((s) => s.id === initialDuplicateSource.siteId)
          ? initialDuplicateSource.siteId
          : defaultSiteId,
        department: initialDuplicateSource.department,
        assigneeId: initialDuplicateSource.assigneeId,
        managerId: initialDuplicateSource.managerId || currentUser?.id || (users || [])[0]?.id || '',
        delegateId: initialDuplicateSource.delegateId || '',
        observerIds: initialDuplicateSource.observerIds || [],
        priority: initialDuplicateSource.priority,
        startDate: todayStr,
        dueDate: dueStr,
        supplierId: initialDuplicateSource.supplierId || '',
        supplierName: initialDuplicateSource.supplierName || '',
        quoteNumber: '',
        initialEstimateAmount:
          typeof initialDuplicateSource.initialEstimateAmount === 'number'
            ? String(initialDuplicateSource.initialEstimateAmount)
            : '',
        quoteAmount:
          typeof initialDuplicateSource.quoteAmount === 'number' ? String(initialDuplicateSource.quoteAmount) : '',
        currency: initialDuplicateSource.currency || globalRules.defaultCurrency || 'DZD',
        internalReference: '',
        frameworkContractId: initialDuplicateSource.frameworkContractId || '',
        budgetCategory: initialDuplicateSource.budgetCategory || 'OPEX',
        initialComment: initialDuplicateSource.initialComment || ''
      };
    }

    const initialTpl =
      workflowTemplates.find((t) => t.id === initialTemplateId) || workflowTemplates[0] || null;
    const initialTplHours = initialTpl
      ? initialTpl.estimatedTotalSlaHours ?? (initialTpl.steps || []).reduce((acc, s) => acc + (s.slaHours || 24), 0)
      : 168;
    const computedDueStr =
      initialNeedRequest?.desiredDate ||
      defaultDueDate ||
      format(addDays(new Date(`${dates.start}T12:00:00`), Math.max(1, Math.ceil(initialTplHours / 24))), 'yyyy-MM-dd') ||
      dates.due;

    return {
      title: initialNeedRequest?.title || '',
      description: initialNeedRequest
        ? initialNeedRequest.description || `Besoin (${initialNeedRequest.quantity} ${initialNeedRequest.unit})`
        : '',
      objectiveType: initialTpl?.type || 'Achat Standard',
      siteId: initialNeedRequest?.siteId || defaultSiteId,
      department:
        initialNeedRequest?.department ||
        (initialTpl?.scope === 'COMEX'
          ? 'COMEX'
          : currentUser?.department || globalRules.departments?.[0] || 'Achat'),
      assigneeId: currentUser?.id || (users || [])[0]?.id || '',
      managerId: currentUser?.id || (users || [])[0]?.id || '',
      delegateId: '',
      observerIds: [],
      priority: initialNeedRequest?.priority || 'Normale',
      startDate: dates.start,
      dueDate: computedDueStr,
      supplierId: '',
      supplierName: '',
      quoteNumber: '',
      initialEstimateAmount: initialNeedRequest?.estimatedAmountDZD ? String(initialNeedRequest.estimatedAmountDZD) : '',
      quoteAmount: initialNeedRequest?.estimatedAmountDZD ? String(initialNeedRequest.estimatedAmountDZD) : '',
      currency: globalRules.defaultCurrency || 'DZD',
      internalReference: initialNeedRequest?.reference || '',
      frameworkContractId: '',
      budgetCategory: 'OPEX',
      initialComment: ''
    };
  }, [
    initialDuplicateSource,
    initialNeedRequest,
    initialTemplateId,
    workflowTemplates,
    allowedSites,
    defaultSiteId,
    currentUser?.id,
    currentUser?.department,
    users,
    globalRules.departments,
    globalRules.defaultCurrency,
    inputGovernance?.titleMaxLength,
    dates.start,
    dates.due,
    defaultDueDate
  ]);

  const methods = useForm<ObjectiveFormValues>({
    mode: 'onBlur',
    shouldUnregister: false,
    resolver: zodResolver(objectiveSchema) as unknown as Resolver<ObjectiveFormValues>,
    defaultValues: initialFormDefaults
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
  const watchedDueDate = useWatch({ control, name: 'dueDate' });
  const watchedTitle = useWatch({ control, name: 'title' });
  const watchedSupplierName = useWatch({ control, name: 'supplierName' });
  const watchedManagerId = useWatch({ control, name: 'managerId' });
  const watchedObserverIds = (useWatch({ control, name: 'observerIds' }) as string[] | undefined) || [];
  const watchedInitialComment = useWatch({ control, name: 'initialComment' });

  const [tags, setTags] = useState<string[]>(() =>
    initialDuplicateSource?.tags ? [...initialDuplicateSource.tags] : []
  );
  const [customFields, setCustomFields] = useState<{ key: string; value: string }[]>(() =>
    initialDuplicateSource?.customFields
      ? Object.entries(initialDuplicateSource.customFields).map(([key, value]) => ({ key, value }))
      : []
  );
  const [recurrence, setRecurrence] = useState<OperationRecurrence | null>(null);

  const computedDurationDays = useMemo(() => {
    const s = watchedStartDate ? new Date(watchedStartDate).getTime() : NaN;
    const d = watchedDueDate ? new Date(watchedDueDate).getTime() : NaN;
    if (Number.isFinite(s) && Number.isFinite(d) && d > s) {
      return Math.max(1, Math.round((d - s) / 86_400_000));
    }
    return 7;
  }, [watchedStartDate, watchedDueDate]);

  const effectiveTemplateId = selectedTemplateId || initialTemplateId || '';
  const selectedTemplate = useMemo(
    () => workflowTemplates.find((t) => t.id === effectiveTemplateId) || null,
    [workflowTemplates, effectiveTemplateId]
  );

  useEffect(() => {
    if (!isOpen || initialDuplicateSource) return;
    if (defaultSiteId && !initialNeedRequest?.siteId) setValue('siteId', defaultSiteId);
    if (defaultDueDate && !initialNeedRequest?.desiredDate) setValue('dueDate', defaultDueDate);
  }, [isOpen, defaultSiteId, defaultDueDate, initialNeedRequest, initialDuplicateSource, setValue]);

  // Escape dismissal & focus trap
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
        else if (isStepsPaneOpen && typeof window !== 'undefined' && window.innerWidth < 1280) {
          setIsStepsPaneOpen(false);
        } else {
          reset();
          onClose();
        }
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => !el.closest('[inert], [aria-hidden="true"]'));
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
  }, [isOpen, blockPickerOpen, templateModalOpen, isStepsPaneOpen, onClose, reset]);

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

  const flatPreviewSteps = useMemo(
    () =>
      activeBlocks.flatMap((b) =>
        b.tasks.map((t) => ({
          ...t,
          blockTitle: b.title
        }))
      ),
    [activeBlocks]
  );

  const handleApplyTemplate = (tpl: WorkflowTemplate | null, announce = false) => {
    if (!tpl) {
      setSelectedTemplateId('');
      setCustomBlocks(null);
      return;
    }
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
    if (announce) {
      showToast({
        message: `Modèle « ${tpl.name} » appliqué (${tpl.steps.length} étapes)`,
        type: 'success'
      });
    }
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

  const ensureEditableBlocks = (): WorkflowBlock[] =>
    customBlocks ? [...customBlocks] : autoBlocks.map((b) => ({ ...b, tasks: [...b.tasks] }));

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
    setCustomBlocks(
      current.map((b, idx) => ({ ...b, order: idx, status: (idx === 0 ? 'Active' : 'Locked') as WorkflowBlock['status'] }))
    );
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

  const handleUpdateStep = (
    blockId: string,
    stepId: string,
    patch: { slaHours?: number; isValidationRequired?: boolean; title?: string }
  ) => {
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

    const parsedQuoteAmount = formData.quoteAmount ? parseFloat(formData.quoteAmount) : undefined;
    const parsedEstimateAmount = formData.initialEstimateAmount ? parseFloat(formData.initialEstimateAmount) : undefined;
    const selectedSup = formData.supplierId ? suppliers.find((s) => s.id === formData.supplierId) : undefined;

    if (supplierGovernanceConfig.suppliersModuleEnabled && selectedSup) {
      if (supplierGovernanceConfig.enforceApprovedSupplier && selectedSup.status !== 'Agréé') {
        showToast({
          message: `Le fournisseur « ${selectedSup.name} » doit être au statut Agréé (actuellement : ${selectedSup.status}).`,
          type: 'error'
        });
        return;
      }
      if (supplierGovernanceConfig.blockExpiredKyc) {
        const metrics = computeSupplierMetrics(selectedSup, objectives, supplierGovernanceConfig, comexConfig);
        if (metrics.expiredKycDocs.length > 0) {
          showToast({
            message: `Documents fournisseur expirés pour « ${selectedSup.name} » (${metrics.expiredKycDocs.join(', ')}).`,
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
            message: `Budget insuffisant pour ${env.department} (${stats.availableDZD.toLocaleString('fr-FR')} DZD disponibles).`,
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
      parentObjectiveId: initialDuplicateSource?.id,
      comments: [],
      auditLog: initialDuplicateSource
        ? [
            {
              id: generateId('log_dup_'),
              timestamp: new Date().toISOString(),
              userId: currentUser?.id || 'system',
              userName: currentUser?.name || 'Système',
              action: 'DUPLICATION',
              details: `Copiée depuis « ${initialDuplicateSource.title} »`
            }
          ]
        : [],
      attachments: [],
      dependencies: [],
      recurrence: recurrence
        ? {
            ...recurrence,
            durationDays: recurrence.durationDays || computedDurationDays
          }
        : undefined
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
      message: recurrence?.isActive
        ? `Opération « ${normalizedTitle} » créée (${formatRecurrenceSummaryFr(recurrence)})`
        : `Opération « ${normalizedTitle} » créée`,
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
    setRecurrence(null);
    setIsCustomizingSteps(false);
    setIsStepsPaneOpen(false);
    onClose();
  };

  const handleClose = () => {
    reset();
    setCustomBlocks(null);
    setRecurrence(null);
    setIsCustomizingSteps(false);
    setIsStepsPaneOpen(false);
    onClose();
  };

  const managerName = users.find((u) => u.id === watchedManagerId)?.name || 'Non défini';
  const hasFinancialData = Boolean(watchedSupplierName || watchedQuoteAmount);
  const financialSummary = hasFinancialData
    ? [
        watchedSupplierName,
        watchedQuoteAmount ? `${Number(watchedQuoteAmount).toLocaleString('fr-FR')} ${watchedCurrency}` : null
      ]
        .filter(Boolean)
        .join(' · ')
    : 'Optionnel';
  const orgSummary = [
    watchedDepartment,
    `Validateur : ${managerName}`,
    watchedObserverIds.length > 0 ? `${watchedObserverIds.length} en copie` : null
  ]
    .filter(Boolean)
    .join(' · ');
  const extrasSummary =
    tags.length > 0 || customFields.length > 0 || watchedInitialComment
      ? [
          tags.length > 0 ? `${tags.length} mot${tags.length > 1 ? 's' : ''}-clé${tags.length > 1 ? 's' : ''}` : null,
          watchedInitialComment ? 'Note ajoutée' : null,
          customFields.length > 0 ? `${customFields.length} champ${customFields.length > 1 ? 's' : ''}` : null
        ]
          .filter(Boolean)
          .join(' · ')
      : 'Optionnel';

  const formattedDueFooter =
    watchedDueDate && !Number.isNaN(new Date(watchedDueDate).getTime())
      ? format(new Date(watchedDueDate), 'dd MMM yyyy', { locale: fr })
      : '';

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nouvelle opération"
      onClick={(e) => {
        if (e.target === e.currentTarget && !templateModalOpen) {
          handleClose();
        }
      }}
      className="liquid-scrim fixed inset-0 z-[70] flex items-end justify-center px-0 pb-0 pt-14 backdrop-blur-md animate-in fade-in duration-150"
    >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        className="liquid-modal flex h-full w-screen max-w-[100vw] flex-col overflow-hidden rounded-t-2xl animate-in zoom-in-98 duration-150"
      >
        {/* Minimal Fixed Header */}
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/14 text-emerald-600">
              {initialDuplicateSource ? (
                <Copy className="h-4.5 w-4.5" aria-hidden="true" />
              ) : (
                <Zap className="h-4.5 w-4.5" aria-hidden="true" />
              )}
            </div>
            <h2 className="truncate text-lg font-semibold tracking-tight text-[var(--foreground)]">
              {initialDuplicateSource ? 'Dupliquer l’opération' : 'Nouvelle opération'}
            </h2>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsStepsPaneOpen((v) => !v)}
              aria-expanded={isStepsPaneOpen}
              data-testid="new-task-steps-header-toggle"
              title={isStepsPaneOpen ? 'Replier les étapes prévues' : 'Afficher les étapes prévues'}
              className={`hidden h-9 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs font-medium tabular-nums transition-colors sm:inline-flex ${
                isStepsPaneOpen
                  ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700'
                  : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-slate-300 hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)]'
              }`}
            >
              {isStepsPaneOpen ? (
                <PanelRightClose className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <PanelRightOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {workflowMetrics.stepCount} étapes · ~{formatHoursHuman(workflowMetrics.totalSla)}
              </span>
              {customBlocks && <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Fermer (Échap)"
              title="Fermer (Échap)"
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Full-Width Workspace: Centered Form + Collapsible Sliding Right Pane ("Étapes prévues") */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          {/* MAIN PANE: Essential fields + Optional collapsed SmartDrawers */}
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex-1 overflow-y-auto px-6 py-6 custom-scrollbar sm:px-8">
              <div
                className={`mx-auto w-full transition-[max-width] duration-200 ${
                  isStepsPaneOpen ? 'max-w-4xl' : 'max-w-5xl'
                }`}
              >
                <FormProvider {...methods}>
                  <form id="new-objective-form" onSubmit={handleSubmit(onSubmit)} className="space-y-5">
                    <TaskGeneralInfo
                      sites={allowedSites}
                      users={users}
                      selectedTemplateId={effectiveTemplateId}
                      onSelectTemplate={(tpl) => handleApplyTemplate(tpl, false)}
                      onOpenTemplateLibrary={() => setTemplateModalOpen(true)}
                      onNavigateToDuplicate={handleClose}
                    />

                    {/* Optional settings collapsed as State-Driven SmartDrawers */}
                    <div className="space-y-2 border-t border-[var(--surface-hairline)] pt-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Options complémentaires
                      </p>
                      <SmartDrawerGroup className="space-y-2">
                        <SmartDrawer
                          id="new-financials"
                          title="Fournisseur & Budget"
                          icon={<DollarSign className="h-3.5 w-3.5" />}
                          hasChange={hasFinancialData}
                          lastStep={financialSummary}
                          bodyClassName="p-4"
                        >
                          <TaskFinancials />
                        </SmartDrawer>

                        <SmartDrawer
                          id="new-organization"
                          title="Validateur, service & copies"
                          icon={<Users className="h-3.5 w-3.5" />}
                          hasAlert={Boolean(errors.department || errors.managerId || errors.startDate)}
                          alertLabel="À vérifier"
                          hasChange={watchedObserverIds.length > 0}
                          lastStep={orgSummary}
                          bodyClassName="p-4"
                        >
                          <TaskOrganization users={users} />
                        </SmartDrawer>

                        <SmartDrawer
                          id="new-automation"
                          title="Répétition automatique"
                          icon={<Repeat className="h-3.5 w-3.5" />}
                          hasChange={Boolean(recurrence?.isActive)}
                          lastStep={recurrence?.isActive ? formatRecurrenceSummaryFr(recurrence) : 'Aucune répétition'}
                          testId="new-task-automation-drawer"
                          bodyClassName="p-4"
                        >
                          <RecurrenceConfigPanel
                            value={recurrence}
                            onChange={setRecurrence}
                            operationTitle={watchedTitle || ''}
                            defaultDurationDays={computedDurationDays}
                            compact
                          />
                        </SmartDrawer>

                        <SmartDrawer
                          id="new-extras"
                          title="Mots-clés & Notes"
                          icon={<Settings2 className="h-3.5 w-3.5" />}
                          hasChange={tags.length > 0 || customFields.length > 0 || Boolean(watchedInitialComment)}
                          lastStep={extrasSummary}
                          bodyClassName="p-4"
                        >
                          <TaskExtraData
                            tags={tags}
                            setTags={setTags}
                            customFields={customFields}
                            setCustomFields={setCustomFields}
                          />
                        </SmartDrawer>
                      </SmartDrawerGroup>
                    </div>
                  </form>
                </FormProvider>
              </div>
            </div>
          </section>

          {/* RIGHT PANE: Sliding Collapsible Steps Preview (Collapsed by default, Customizable on demand) */}
          <CollapsibleSidePane
            isOpen={isStepsPaneOpen}
            onOpenChange={(next) => {
              setIsStepsPaneOpen(next);
              if (!next) setBlockPickerOpen(false);
            }}
            title="Étapes prévues"
            ariaLabel="Étapes prévues de l’opération"
            badgeCount={workflowMetrics.stepCount}
            collapsedMeta={`~${formatHoursHuman(workflowMetrics.totalSla)}`}
            railIndicatorTone={customBlocks ? 'amber' : null}
            expandedWidthClassName="xl:w-[480px] 2xl:w-[560px]"
            paneClassName="bg-[var(--surface-subtle)]/40"
            bodyClassName="p-5"
            testId="new-task-steps-pane"
            headerContent={
              <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-[var(--foreground)]">Étapes prévues</span>
                  <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[11px] font-medium text-slate-300 tabular-nums">
                    {workflowMetrics.stepCount}
                  </span>
                  {customBlocks && (
                    <Badge variant="warning" className="text-[10px]">
                      Personnalisé
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {customBlocks && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 px-2 text-xs"
                      onClick={() => setCustomBlocks(null)}
                      title="Revenir aux étapes du modèle"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Réinitialiser
                    </Button>
                  )}
                  {isCustomizingSteps && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 px-2.5 text-xs"
                      onClick={() => setBlockPickerOpen((o) => !o)}
                    >
                      <Plus className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      Ajouter un groupe
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={isCustomizingSteps ? 'default' : 'outline'}
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => {
                      setIsCustomizingSteps((v) => !v);
                      setBlockPickerOpen(false);
                    }}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    {isCustomizingSteps ? 'Terminer l’édition' : 'Personnaliser'}
                  </Button>
                </div>
              </div>
            }
            subHeader={
              isCustomizingSteps && blockPickerOpen ? (
                <div className="shrink-0 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] p-4 animate-in fade-in duration-150">
                  <div className="mb-2.5 flex items-center justify-between">
                    <p className="text-xs font-semibold text-[var(--foreground)]">Choisir un groupe d’étapes à ajouter</p>
                    <button
                      type="button"
                      onClick={() => setBlockPickerOpen(false)}
                      aria-label="Fermer"
                      className="cursor-pointer rounded-lg p-1 text-slate-400 hover:text-[var(--foreground)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {functionalBlocks.map((fb) => (
                      <button
                        key={fb.id}
                        type="button"
                        onClick={() => handleAddFunctionalBlock(fb)}
                        className="liquid-surface flex cursor-pointer flex-col items-start rounded-xl p-2.5 text-left transition-colors hover:border-emerald-500/40"
                      >
                        <span className="text-xs font-semibold text-[var(--foreground)]">{fb.name}</span>
                        <span className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                          {fb.defaultTasks.length} étape{fb.defaultTasks.length > 1 ? 's' : ''} · {formatHoursHuman(fb.suggestedSlaHours)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : undefined
            }
          >
            {flatPreviewSteps.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] p-8 text-center">
                  <Layers className="mb-2.5 h-7 w-7 text-slate-400" aria-hidden="true" />
                  <p className="text-sm font-medium text-[var(--foreground)]">Aucune étape prévue</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Choisissez un modèle à gauche ou cliquez sur « Personnaliser ».
                  </p>
                </div>
              ) : !isCustomizingSteps ? (
                /* SIMPLE MODE: Scannable numbered list */
                <ol className="space-y-2">
                  {flatPreviewSteps.map((step, idx) => (
                    <li
                      key={step.id}
                      className="liquid-glass flex items-start gap-3 rounded-xl px-3.5 py-2.5"
                    >
                      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500/14 text-xs font-bold text-emerald-700 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-[var(--foreground)]">{step.title}</p>
                          <span className="shrink-0 text-xs font-medium text-slate-400 tabular-nums">
                            {formatHoursHuman(step.slaHours || 24)}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          {step.serviceRole && (
                            <span className="rounded bg-blue-500/10 px-1.5 py-0.25 font-medium text-blue-700">
                              {step.serviceRole}
                            </span>
                          )}
                          {step.isValidationRequired && (
                            <span className="inline-flex items-center gap-1 rounded bg-amber-500/12 px-1.5 py-0.25 font-medium text-amber-700">
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              Validation requise
                            </span>
                          )}
                          {(step.microSteps?.length || 0) > 0 && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <ListChecks className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                              {step.microSteps.length} point{step.microSteps.length > 1 ? 's' : ''} à vérifier
                            </span>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                /* CUSTOMIZE MODE: Full interactive block & step editor */
                <div className="space-y-3">
                  {activeBlocks.map((block, bIdx) => {
                    const blockSla = block.tasks.reduce((s, t) => s + (t.slaHours || 0), 0);
                    return (
                      <div key={block.id} className="liquid-glass rounded-2xl p-4">
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--surface-hairline)] pb-2.5">
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-600 tabular-nums">
                              {bIdx + 1}
                            </span>
                            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--foreground)]">
                              {block.title}
                            </h3>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              ~{formatHoursHuman(blockSla)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={bIdx === 0}
                              onClick={() => handleMoveBlock(bIdx, -1)}
                              aria-label={`Monter ${block.title}`}
                              title="Monter"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={bIdx === activeBlocks.length - 1}
                              onClick={() => handleMoveBlock(bIdx, 1)}
                              aria-label={`Descendre ${block.title}`}
                              title="Descendre"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)] disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBlock(block.id)}
                              aria-label={`Supprimer ${block.title}`}
                              title="Supprimer ce groupe"
                              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-red-500/12 hover:text-red-500"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          {block.tasks.map((step) => (
                            <div
                              key={step.id}
                              className="liquid-surface flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2"
                            >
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
                                className="min-w-[140px] flex-1 bg-transparent text-xs font-medium text-[var(--foreground)] focus:outline-none"
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateStep(block.id, step.id, {
                                      isValidationRequired: !step.isValidationRequired
                                    })
                                  }
                                  title="Validation obligatoire par un responsable"
                                  className={`inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg px-2 text-[11px] font-medium transition-colors ${
                                    step.isValidationRequired
                                      ? 'bg-amber-500/15 text-amber-700'
                                      : 'bg-[var(--surface-subtle)] text-slate-400 hover:text-[var(--foreground)]'
                                  }`}
                                >
                                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                                  {step.isValidationRequired ? 'Validation' : 'Simple'}
                                </button>

                                <div className="flex items-center gap-1 rounded-lg border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2 py-0.5">
                                  <Clock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                                  <input
                                    type="number"
                                    min={0}
                                    max={9999}
                                    aria-label={`Durée en heures pour ${step.title}`}
                                    value={step.slaHours ?? 24}
                                    onChange={(e) =>
                                      handleUpdateStep(block.id, step.id, {
                                        slaHours: Math.max(0, parseInt(e.target.value, 10) || 0)
                                      })
                                    }
                                    className="w-10 bg-transparent text-right text-xs font-semibold text-[var(--foreground)] tabular-nums focus:outline-none"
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
                          ))}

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
                              placeholder="+ Ajouter une étape…"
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
                    );
                  })}
                </div>
              )}
          </CollapsibleSidePane>
        </div>

        {/* Sticky Footer */}
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3">
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 tabular-nums">
            <button
              type="button"
              onClick={() => setIsStepsPaneOpen((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-1.5 py-0.5 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
              title={isStepsPaneOpen ? 'Replier le volet Étapes prévues' : 'Voir les étapes prévues'}
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <strong className="font-semibold text-[var(--foreground)]">{workflowMetrics.stepCount}</strong> étapes
            </button>
            {formattedDueFooter && (
              <>
                <span className="h-3.5 w-px bg-[var(--surface-hairline-strong)]" aria-hidden="true" />
                <span>
                  Fin prévue : <strong className="font-semibold text-[var(--foreground)]">{formattedDueFooter}</strong>
                </span>
              </>
            )}
            {recurrence?.isActive && (
              <>
                <span className="h-3.5 w-px bg-[var(--surface-hairline-strong)]" aria-hidden="true" />
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                  {formatRecurrenceSummaryFr(recurrence)}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" size="sm" onClick={handleClose}>
              Annuler
            </Button>
            <Button type="submit" form="new-objective-form" size="sm">
              <Zap className="h-4 w-4" aria-hidden="true" />
              Créer l’opération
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
        onSelectTemplate={(tpl) => handleApplyTemplate(tpl, true)}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
