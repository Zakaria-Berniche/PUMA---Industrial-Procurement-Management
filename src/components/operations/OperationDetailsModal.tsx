import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { format, parseISO } from 'date-fns';
import { fr } from 'date-fns/locale';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  History,
  ListChecks,
  Lock,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  PauseCircle,
  Play,
  PlayCircle,
  Repeat,
  Save,
  Send,
  ShieldAlert,
  Tag,
  Trash2,
  Upload,
  UserCheck,
  Wrench,
  X
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import {
  SmartDrawer,
  SmartDrawerGroup,
  SmartDrawerToolbar,
  type SmartDrawerGroupHandle
} from '../ui/SmartDrawer';
import { CollapsibleSidePane, type CollapsibleSidePaneRailItem } from '../ui/CollapsibleSidePane';
import { isTopModalLayer, pushModalLayer } from '../ui/modalStack';
import { GanttChart } from '../GanttChart';
import { evaluateStepSla, formatDurationCompact, formatHoursHuman, resolveObjectiveScope } from '../../lib/slaUtils';
import {
  evaluateComexBundleCompleteness,
  evaluateThreeQuotesCompliance,
  resolveActiveDelegateClient
} from '../../lib/businessLogic';
import { OperationBusinessDrawers } from './OperationBusinessDrawers';
import { OperationalUnitForm } from './OperationalUnitForm';
import { RecurrenceConfigPanel } from './RecurrenceConfigPanel';
import { DuplicateOperationModal } from './DuplicateOperationModal';
import {
  computeOperationDurationDaysClient,
  formatRecurrenceSummaryFr
} from '../../lib/recurrenceUtils';
import {
  ALL_DOC_TYPES,
  ALLOWED_ATTACHMENT_ACCEPT,
  buildNormalizedAttachmentName,
  hydrateAndPropagateObjective,
  isAllowedAttachmentFile,
  resolveOperationContext,
  resolveStepCategory,
  validateStepFormForCompletion
} from '../../lib/operationalUnitEngine';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../../lib/workflowStateMachine';
import { normalizeDescription } from '../../lib/textNormalization';
import { getObjectiveSteps } from '../dashboard/dashboardHelpers';
import {
  buildCompactOperationTimeline,
  computeOperationProgress,
  formatOperationSlaDisplay,
  getFlowBadgeMeta,
  resolveForwardFooterAction
} from './operationsHelpers';
import { OperationModalSkeleton } from './OperationsSkeleton';
import { validateCalendarReschedule } from '../calendar/calendarHelpers';
import type {
  BlockingReason,
  Objective,
  ObjectiveAttachment,
  OperationRecurrence,
  OperationalUnitFormData,
  WaitingThirdPartyType,
  WorkflowBlock,
  WorkflowStep
} from '../../types';

interface OperationDetailsModalProps {
  taskId: string | null;
  isOpen: boolean;
  onClose: () => void;
  onSelectTask?: (taskId: string) => void;
  onDuplicateInEditor?: (source: Objective) => void;
}

const THIRD_PARTIES: WaitingThirdPartyType[] = ['Fournisseur', 'Banque', 'Douane'];

const BLOCKING_REASONS: BlockingReason[] = [
  'Attente Validation',
  'Devis Manquant',
  'Fournisseur Indisponible',
  'Budget Insuffisant',
  'Problème Technique',
  'Rupture Stock',
  'Force Majeure'
];

/**
 * Module 2 — Zone C: Full-width XL Modal with backdrop-blur, Sticky Header,
 * full-width Progression & Micro-steps workspace + sliding CollapsibleSidePane ("Informations")
 * collapsed by default into a quick-access right rail, Sticky Footer with forward-only advancement,
 * and z-[70] below Help (z-[115]/z-[125]).
 */
export function OperationDetailsModal({
  taskId,
  isOpen,
  onClose,
  onSelectTask,
  onDuplicateInEditor
}: OperationDetailsModalProps) {
  if (!isOpen || !taskId) return null;
  return (
    <OperationDetailsModalContent
      key={taskId}
      taskId={taskId}
      onClose={onClose}
      onSelectTask={onSelectTask}
      onDuplicateInEditor={onDuplicateInEditor}
    />
  );
}

function OperationDetailsModalContent({
  taskId,
  onClose,
  onSelectTask,
  onDuplicateInEditor
}: {
  taskId: string;
  onClose: () => void;
  onSelectTask?: (taskId: string) => void;
  onDuplicateInEditor?: (source: Objective) => void;
}) {
  const navigate = useNavigate();
  const {
    objectives,
    sites,
    users,
    workflowTemplates,
    currentUser,
    hasPermission,
    privacyMode,
    helpModalOpen,
    isInitialDataLoading,
    reportConfig,
    companyInfo,
    inputGovernance,
    businessRulesConfig,
    comexConfig,
    suppliers,
    frameworkContracts,
    comparisonMatrices,
    delegations,
    seenDrawerVersions,
    addAttachment,
    addComment,
    toggleMicroStep,
    pauseStepForThirdParty,
    resumeStepFromThirdParty,
    setStepBlocking,
    updateWorkflowStep,
    addObjective,
    updateObjective,
    updateObjectiveStatus,
    updateObjectiveRecurrence,
    triggerObjectiveRecurrence,
    cancelObjective,
    deleteObjective,
    showToast
  } = useStore();

  const dialogRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const drawerGroupRef = useRef<SmartDrawerGroupHandle | null>(null);
  const [nowRefMs] = useState(() => Date.now());
  const [isInfoPaneOpen, setIsInfoPaneOpen] = useState(false);
  const [requestedRightDrawer, setRequestedRightDrawer] = useState<{
    id: 'metadata' | 'automation' | 'journal' | 'attachments';
    seq: number;
  } | null>(null);
  const [uploadingStepId, setUploadingStepId] = useState<string | null>(null);
  const [globalDocType, setGlobalDocType] = useState<string>('PIECE');
  const [isGlobalDragging, setIsGlobalDragging] = useState(false);
  const [newNoteText, setNewNoteText] = useState('');
  const [stepNotePrompt, setStepNotePrompt] = useState<string | null>(null);

  // Third-party SLA pause state (mandatory reason)
  const [showThirdPartyForm, setShowThirdPartyForm] = useState(false);
  const [selectedThirdParty, setSelectedThirdParty] = useState<WaitingThirdPartyType>('Fournisseur');
  const [thirdPartyReason, setThirdPartyReason] = useState('');
  const [thirdPartyReasonError, setThirdPartyReasonError] = useState(false);

  // Internal blocking form state
  const [showInternalBlockForm, setShowInternalBlockForm] = useState(false);
  const [blockingReason, setBlockingReason] = useState<BlockingReason>('Attente Validation');
  const [blockingComment, setBlockingComment] = useState('');

  // Guarded irreversible confirmations
  const [confirmAction, setConfirmAction] = useState<'close_final' | 'cancel' | 'delete' | null>(null);
  const [pendingFinalStep, setPendingFinalStep] = useState<WorkflowStep | null>(null);

  // Duplication & Automation state
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
  const [recurrenceDraft, setRecurrenceDraft] = useState<OperationRecurrence | null | undefined>(undefined);
  const [isSavingRecurrence, setIsSavingRecurrence] = useState(false);
  const [isTriggeringRecurrence, setIsTriggeringRecurrence] = useState(false);

  // Inline traced rescheduling state (SLA coherence & audit trail)
  const [showRescheduleForm, setShowRescheduleForm] = useState(false);
  const [rescheduleDateDraft, setRescheduleDateDraft] = useState('');
  const [rescheduleReasonDraft, setRescheduleReasonDraft] = useState('');
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const rawObjective = useMemo(() => (objectives || []).find((o) => o.id === taskId) || null, [objectives, taskId]);
  const objective = useMemo(
    () => (rawObjective ? hydrateAndPropagateObjective(rawObjective, workflowTemplates) : null),
    [rawObjective, workflowTemplates]
  );
  const opContext = useMemo(
    () => (objective ? resolveOperationContext(objective, workflowTemplates) : null),
    [objective, workflowTemplates]
  );

  const normalizedBlocks: WorkflowBlock[] = useMemo(() => {
    if (!objective) return [];
    if (objective.blocks && objective.blocks.length > 0) return objective.blocks;
    if (objective.workflow && objective.workflow.length > 0) {
      return [
        {
          id: 'default-block',
          title: 'ÉTAPES DU PROCESSUS',
          type: objective.workflow[0]?.type || 'Analyse',
          status: 'Active',
          order: 0,
          tasks: objective.workflow
        }
      ];
    }
    return [];
  }, [objective]);

  // Ensure direct-access rail clicks open the requested SmartDrawer cleanly
  useEffect(() => {
    if (!isInfoPaneOpen || !requestedRightDrawer) return;
    drawerGroupRef.current?.openDrawer(requestedRightDrawer.id);
  }, [isInfoPaneOpen, requestedRightDrawer]);

  const openInfoPaneSection = (drawerId?: 'metadata' | 'automation' | 'journal' | 'attachments') => {
    setIsInfoPaneOpen(true);
    if (drawerId) {
      setRequestedRightDrawer({ id: drawerId, seq: Date.now() });
    }
  };

  // Escape dismissal & keyboard focus trap (yields cleanly to ConfirmDialog & HelpCenterModal)
  useEffect(() => {
    const layerId = Symbol('operation-details-modal');
    const releaseLayer = pushModalLayer(layerId);
    const prevFocused = document.activeElement as HTMLElement | null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!isTopModalLayer(layerId) || confirmAction || stepNotePrompt || helpModalOpen || isDuplicateModalOpen) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        if (isInfoPaneOpen && typeof window !== 'undefined' && window.innerWidth < 1280) {
          setIsInfoPaneOpen(false);
          setRequestedRightDrawer(null);
          return;
        }
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const nodes = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => !el.closest('[inert], [aria-hidden="true"]'));
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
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
      prevFocused?.focus?.();
    };
  }, [onClose, confirmAction, stepNotePrompt, helpModalOpen, isDuplicateModalOpen, isInfoPaneOpen]);

  const allSteps = useMemo(() => (objective ? getObjectiveSteps(objective) : []), [objective]);
  const activeStep = useMemo(() => allSteps.find((s) => s.status !== 'Validé') || null, [allSteps]);
  const activeStepIndex = useMemo(
    () => (activeStep ? allSteps.findIndex((s) => s.id === activeStep.id) : -1),
    [allSteps, activeStep]
  );
  const otherSteps = useMemo(
    () => (activeStep && !isObjectiveLockedTerminal(objective?.status || 'Nouveau')
      ? allSteps.filter((s) => s.id !== activeStep.id)
      : allSteps),
    [allSteps, activeStep, objective?.status]
  );

  const timeline = useMemo(
    () => (objective ? buildCompactOperationTimeline(objective, users || []) : []),
    [objective, users]
  );

  const objectiveScope = useMemo(
    () => (objective ? resolveObjectiveScope(objective, workflowTemplates) : 'ACHATS LOCAUX'),
    [objective, workflowTemplates]
  );

  const activeInterimDelegation = useMemo(
    () =>
      objective
        ? resolveActiveDelegateClient(objective.managerId, objectiveScope, delegations, businessRulesConfig)
        : null,
    [objective, objectiveScope, delegations, businessRulesConfig]
  );

  const isInterimValidator = Boolean(
    (activeInterimDelegation && currentUser?.id && activeInterimDelegation.delegateId === currentUser.id) ||
      (objective?.delegateId && currentUser?.id && objective.delegateId === currentUser.id)
  );

  const isManager =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Responsable Global' ||
    currentUser?.role === 'Responsable Local' ||
    isInterimValidator;
  const isAdmin = currentUser?.role === 'Admin';
  const canCreate = hasPermission?.(currentUser, 'tasks.create') ?? false;
  const canEdit = hasPermission?.(currentUser, 'tasks.edit') ?? false;
  const canAutomate = canCreate && canEdit && objective?.status !== 'Annulé';
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const effectiveRecurrenceDraft =
    recurrenceDraft !== undefined ? recurrenceDraft : objective?.recurrence ?? null;

  const generatedOccurrences = useMemo(() => {
    if (!objective) return [];
    return (objectives || [])
      .filter((o) => o.recurrenceSourceId === objective.id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [objectives, objective]);

  const recurrenceSourceOp = useMemo(() => {
    if (!objective?.recurrenceSourceId) return null;
    return (objectives || []).find((o) => o.id === objective.recurrenceSourceId) || null;
  }, [objectives, objective]);

  const openLinkedOperation = (targetId: string) => {
    if (onSelectTask) {
      onSelectTask(targetId);
    } else {
      onClose();
      navigate(`/tasks?taskId=${encodeURIComponent(targetId)}`);
    }
  };

  const handleSaveRecurrence = async (nextRule: OperationRecurrence | null) => {
    if (!objective || !canAutomate) return;
    setIsSavingRecurrence(true);
    const updated = await updateObjectiveRecurrence(objective.id, nextRule);
    setIsSavingRecurrence(false);
    if (updated) {
      setRecurrenceDraft(undefined);
      showToast({
        message: !nextRule
          ? 'Automatisation supprimée sur cette opération'
          : nextRule.isActive
            ? `Automatisation enregistrée : ${formatRecurrenceSummaryFr(nextRule)}`
            : 'Automatisation mise en pause',
        type: 'success',
        durationMs: 5500
      });
    }
  };

  const handleTriggerRecurrenceNow = async () => {
    if (!objective || !canAutomate || !objective.recurrence) return;
    setIsTriggeringRecurrence(true);
    const res = await triggerObjectiveRecurrence(objective.id);
    setIsTriggeringRecurrence(false);
    if (res?.generatedTask) {
      setRecurrenceDraft(undefined);
      showToast({
        message: `Occurrence générée : « ${res.generatedTask.title} »`,
        type: 'success',
        durationMs: 6000
      });
    }
  };

  const site = objective ? (sites || []).find((s) => s.id === objective.siteId) : undefined;
  const assignee = objective ? (users || []).find((u) => u.id === objective.assigneeId) : undefined;
  const manager = objective ? (users || []).find((u) => u.id === objective.managerId) : undefined;

  const isLaunched = objective ? isObjectiveLaunched(objective.status) : false;
  const hasFinalClosureStamp = allSteps.some((s) => Boolean(s.stepData?.finalClosedAt));
  const isTerminalLocked = objective ? isObjectiveLockedTerminal(objective.status) || hasFinalClosureStamp : false;
  const flowMeta = objective ? getFlowBadgeMeta(objective, workflowTemplates) : null;
  const progress = objective ? computeOperationProgress(objective) : null;
  const slaDisplay = objective ? formatOperationSlaDisplay(objective, nowRefMs) : null;
  const footerAction = objective ? resolveForwardFooterAction(objective, isManager, canEdit) : null;

  const totalPausedMs = allSteps.reduce((acc, st) => {
    let paused = st.slaPausedTotalMs || 0;
    if (st.status === 'En attente tiers' && st.slaPausedAt) {
      const started = new Date(st.slaPausedAt).getTime();
      if (Number.isFinite(started)) paused += Math.max(0, nowRefMs - started);
    }
    return acc + paused;
  }, 0);

  const latestTimelineEntry = timeline[0] || null;
  const attachments = objective?.attachments || [];
  const latestAttachment = attachments[attachments.length - 1] || null;
  const metadataLastStep = objective
    ? [
        site?.name,
        assignee?.name,
        typeof objective.quoteAmount === 'number'
          ? `${objective.quoteAmount.toLocaleString('fr-FR')} ${objective.currency || 'DZD'}`
          : null
      ]
        .filter(Boolean)
        .join(' · ') || objective.department
    : '';

  const metaHasChange = Boolean(
    objective && (objective.description || objective.supplierName || objective.quoteAmount)
  );
  const metaFingerprint = objective
    ? `${objective.status}:${objective.supplierName || ''}:${objective.quoteAmount || ''}:${objective.assigneeId}`
    : '';
  const metaUnseen = Boolean(
    objective && metaHasChange && seenDrawerVersions[`op:${objective.id}:meta`] !== metaFingerprint
  );

  const automationActive = Boolean(objective?.recurrence?.isActive);
  const automationFingerprint = objective?.recurrence
    ? `${objective.recurrence.isActive}:${objective.recurrence.frequency}:${objective.recurrence.nextGenerationDate}:${objective.recurrence.generatedCount || 0}`
    : 'none';

  const journalFingerprint = `${timeline.length}:${latestTimelineEntry?.id || 'empty'}`;
  const journalUnseen = Boolean(
    objective && timeline.length > 0 && seenDrawerVersions[`op:${objective.id}:journal`] !== journalFingerprint
  );

  const attachmentsFingerprint = `${attachments.length}:${latestAttachment?.id || 'empty'}`;
  const attachmentsUnseen = Boolean(
    objective &&
      attachments.length > 0 &&
      seenDrawerVersions[`op:${objective.id}:attachments`] !== attachmentsFingerprint
  );

  const infoRailItems: CollapsibleSidePaneRailItem[] = objective
    ? [
        {
          id: 'metadata',
          label: 'Informations & personnes',
          icon: <FileText className="h-4 w-4" aria-hidden="true" />,
          indicatorTone: metaUnseen ? 'emerald' : null,
          onClick: () => openInfoPaneSection('metadata'),
          testId: 'operation-info-rail-metadata'
        },
        {
          id: 'automation',
          label: 'Répétition automatique',
          icon: <Repeat className="h-4 w-4" aria-hidden="true" />,
          badgeCount: generatedOccurrences.length > 0 ? generatedOccurrences.length : undefined,
          indicatorTone: automationActive ? 'emerald' : null,
          onClick: () => openInfoPaneSection('automation'),
          testId: 'operation-info-rail-automation'
        },
        {
          id: 'journal',
          label: 'Commentaires & Historique',
          icon: <History className="h-4 w-4" aria-hidden="true" />,
          badgeCount: timeline.length > 0 ? timeline.length : undefined,
          indicatorTone: journalUnseen ? 'emerald' : null,
          onClick: () => openInfoPaneSection('journal'),
          testId: 'operation-info-rail-journal'
        },
        {
          id: 'attachments',
          label: 'Documents',
          icon: <Paperclip className="h-4 w-4" aria-hidden="true" />,
          badgeCount: attachments.length > 0 ? attachments.length : undefined,
          indicatorTone: attachmentsUnseen ? 'emerald' : null,
          onClick: () => openInfoPaneSection('attachments'),
          testId: 'operation-info-rail-attachments'
        }
      ]
    : [];

  const uploadFilesWithNormalization = async (
    fileList: FileList | null,
    targetStepId?: string,
    explicitDocType?: string
  ) => {
    if (!objective || !fileList || fileList.length === 0) return;
    const targetStep = targetStepId ? allSteps.find((s) => s.id === targetStepId) : undefined;
    const stepCat = targetStep ? resolveStepCategory(targetStep) : undefined;
    const docTag = explicitDocType || globalDocType || 'PIECE';
    const refCode = objective.internalReference || opContext?.templateCode || objective.id.slice(-6);

    for (const file of Array.from(fileList)) {
      if (!isAllowedAttachmentFile(file.name, file.type)) {
        showToast({
          message: `Format refusé pour « ${file.name} » (formats acceptés : PDF, XLSX, JPG, PNG).`,
          type: 'error'
        });
        continue;
      }
      const normalizedName = buildNormalizedAttachmentName(file.name, docTag, refCode, stepCat);
      const ext = file.name.split('.').pop()?.toUpperCase() || 'FILE';
      const newAttachment: Omit<ObjectiveAttachment, 'id'> = {
        name: normalizedName,
        originalName: file.name,
        url: '#',
        type: ext,
        uploadedBy: currentUser?.name || 'Inconnu',
        uploadedAt: new Date().toISOString(),
        size: file.size,
        stepId: targetStepId || undefined,
        docType: docTag !== 'PIECE' ? docTag : undefined
      };
      await addAttachment(objective.id, newAttachment);
      showToast({
        message: `Pièce jointe normalisée « ${normalizedName} » ajoutée`,
        type: 'success',
        durationMs: 5000
      });
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    void uploadFilesWithNormalization(e.target.files, uploadingStepId || undefined);
    e.target.value = '';
    setUploadingStepId(null);
  };

  const handleSaveStepData = async (
    stepId: string,
    nextData: OperationalUnitFormData,
    stepPatch?: Partial<Pick<WorkflowStep, 'assigneeId' | 'validatorId' | 'delegateId' | 'type'>>,
    objectiveSiteId?: string
  ): Promise<boolean> => {
    if (!objective || !rawObjective) return false;
    const baseBlocks = normalizedBlocks.map((b) => ({
      ...b,
      tasks: b.tasks.map((t) =>
        t.id === stepId
          ? {
              ...t,
              ...(stepPatch || {}),
              stepData: { ...(t.stepData || {}), ...nextData }
            }
          : t
      )
    }));
    const propagated = hydrateAndPropagateObjective(
      {
        ...rawObjective,
        ...(objectiveSiteId && objectiveSiteId !== rawObjective.siteId ? { siteId: objectiveSiteId } : {}),
        blocks: baseBlocks,
        workflow: baseBlocks.flatMap((b) => b.tasks)
      },
      workflowTemplates,
      { updatedStepId: stepId }
    );
    return updateObjective(propagated);
  };

  const handleUploadStepAttachment = async (
    _stepId: string,
    attachment: Omit<ObjectiveAttachment, 'id'>
  ) => {
    if (!objective) return;
    await addAttachment(objective.id, attachment);
  };

  const handleCreateCorrectiveTask = async (sourceStep?: WorkflowStep) => {
    if (!objective) return;
    const nowIso = new Date().toISOString();
    const corrId = `obj_corr_${Date.now()}`;
    const corrObj: Objective = {
      id: corrId,
      title: `Action corrective — ${sourceStep ? `${sourceStep.title} · ` : ''}${objective.title}`.slice(0, 140),
      description: `Tâche corrective créée sans retour arrière suite au dossier ${objective.internalReference || objective.id}${sourceStep ? ` (étape « ${sourceStep.title} »)` : ''}.`,
      siteId: objective.siteId,
      department: objective.department,
      assigneeId: sourceStep?.assigneeId || objective.assigneeId,
      managerId: objective.managerId,
      validatorId: objective.validatorId,
      delegateId: objective.delegateId,
      observerIds: objective.observerIds,
      priority: 'Haute',
      status: 'Nouveau',
      type: objective.type,
      healthStatus: 'Attention',
      riskScore: 30,
      riskLevel: 'Modéré',
      complexityScore: 'Simple',
      startDate: nowIso,
      dueDate: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      createdAt: nowIso,
      parentObjectiveId: objective.id,
      blocks: [],
      workflow: [],
      customFields: {
        dossierOrigine: objective.internalReference || objective.id,
        etapeOrigine: sourceStep?.title || 'Dossier global'
      },
      comments: [],
      auditLog: [],
      attachments: [],
      dependencies: [objective.id]
    };
    const ok = await addObjective(corrObj);
    if (ok) {
      await addComment(
        objective.id,
        `Tâche corrective créée (${corrObj.title}) — correction tracée sans retour arrière.`,
        sourceStep?.id
      );
      showToast({
        message: `Tâche corrective créée et liée au dossier (${corrId.slice(-6).toUpperCase()})`,
        type: 'success',
        durationMs: 5500
      });
    }
  };

  const handleAddNoteWithUndo = async (content: string, stepId?: string) => {
    if (!objective) return;
    const normalized = normalizeDescription(content, inputGovernance);
    const trimmed = normalized.value;
    if (!trimmed) return;
    const prevCommentIds = new Set((objective.comments || []).map((c) => c.id));
    await addComment(objective.id, trimmed, stepId);
    showToast({
      message: stepId ? 'Note ajoutée sur l’étape' : 'Note ajoutée au journal du dossier',
      type: 'info',
      durationMs: 6500,
      undoLabel: 'Annuler',
      onUndo: () => {
        const latest = useStore.getState().objectives.find((o) => o.id === objective.id);
        if (latest) {
          const kept = (latest.comments || []).filter((c) => prevCommentIds.has(c.id));
          void updateObjective({ ...latest, comments: kept });
        }
      }
    });
  };

  const handleConfirmThirdPartyPause = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective || !activeStep) return;
    const reason = normalizeDescription(thirdPartyReason, inputGovernance).value;
    if (!reason) {
      setThirdPartyReasonError(true);
      return;
    }
    const ok = await pauseStepForThirdParty(objective.id, activeStep.id, selectedThirdParty, reason);
    if (ok) {
      setShowThirdPartyForm(false);
      setThirdPartyReason('');
      setThirdPartyReasonError(false);
      showToast({
        message: `Pause enregistrée (en attente ${selectedThirdParty})`,
        type: 'info',
        durationMs: 6500,
        undoLabel: 'Reprendre',
        onUndo: () => {
          void resumeStepFromThirdParty(objective.id, activeStep.id);
        }
      });
    }
  };

  const handleConfirmInternalBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective || !activeStep) return;
    const comment = normalizeDescription(blockingComment, inputGovernance).value;
    if (!comment.trim()) {
      showToast({
        message: 'Un motif détaillé est obligatoire pour déclarer un blocage.',
        type: 'error'
      });
      return;
    }
    const ok = await setStepBlocking(objective.id, activeStep.id, blockingReason, comment);
    if (ok) {
      setShowInternalBlockForm(false);
      setBlockingComment('');
      showToast({
        message: `Blocage signalé (${blockingReason}) sur « ${activeStep.title} »`,
        type: 'warning',
        durationMs: 5500
      });
    }
  };

  const handlePrimaryAdvance = async () => {
    if (!objective || !footerAction) return;

    if (footerAction.kind === 'validate_step' || footerAction.kind === 'submit_step') {
      const rawStep = rawObjective
        ? (rawObjective.blocks || []).flatMap((b) => b.tasks || []).find((s) => s.id === footerAction.step.id)
        : undefined;
      const hasInitializedFormData = Boolean(rawStep?.stepData && Object.keys(rawStep.stepData).length > 0);
      const stepCheck = validateStepFormForCompletion(footerAction.step, objective, workflowTemplates);

      // Hard semantic blockers always apply (Rejeté, invalid dates)
      const isRejected = footerAction.step.stepData?.approvalDecision === 'Rejeté';
      if (isRejected) {
        showToast({
          message: 'Impossible de valider : la décision est « Rejeté ». Créez une tâche corrective ou annulez le dossier.',
          type: 'error',
          durationMs: 6500
        });
        return;
      }

      if (hasInitializedFormData && !stepCheck.valid) {
        showToast({
          message: `Champs obligatoires manquants (${stepCheck.category}) : ${stepCheck.missingFields.slice(0, 3).join(', ')}${stepCheck.missingFields.length > 3 ? '…' : ''}`,
          type: 'error',
          durationMs: 7000
        });
        return;
      }
    }

    if (footerAction.kind === 'validate_step') {
      // Configurable 3-Devis / Waiver compliance guard on Decision/Negotiation steps
      const stepIsDecision =
        footerAction.step.type === 'Négociation' ||
        (footerAction.step.category || '').toLowerCase().includes('décision') ||
        footerAction.step.title.toLowerCase().includes('comparative');
      if (stepIsDecision) {
        const quotesCheck = evaluateThreeQuotesCompliance(
          objective,
          comparisonMatrices,
          businessRulesConfig,
          comexConfig
        );
        if (quotesCheck.applicable && !quotesCheck.compliant) {
          showToast({
            message: `Validation bloquée (règle 3 devis) : ${quotesCheck.message}`,
            type: 'error'
          });
          return;
        }
      }

      if (footerAction.willCloseObjective) {
        if (objectiveScope === 'COMEX' && comexConfig.comexModuleEnabled && comexConfig.enforceDocumentBundleOnClose) {
          const bundle = evaluateComexBundleCompleteness(objective, comexConfig);
          if (!bundle.isComplete) {
            showToast({
              message: `Clôture COMEX bloquée : liasse documentaire incomplète (${bundle.receivedCount}/${bundle.totalRequired}).`,
              type: 'error'
            });
            return;
          }
        }
        setPendingFinalStep(footerAction.step);
        setConfirmAction('close_final');
        return;
      }
      const stepCat = resolveStepCategory(footerAction.step);
      const stepUpdates: Partial<WorkflowStep> = {
        status: 'Validé',
        completedAt: new Date().toISOString()
      };
      if (stepCat === 'Approbation') {
        stepUpdates.stepData = {
          ...(footerAction.step.stepData || {}),
          validatorRole:
            footerAction.step.stepData?.validatorRole || currentUser?.position || currentUser?.role || footerAction.step.serviceRole,
          signedAt: footerAction.step.stepData?.signedAt || new Date().toISOString()
        };
      }
      const ok = await updateWorkflowStep(objective.id, footerAction.step.id, stepUpdates);
      if (ok) {
        showToast({
          message: `Étape « ${footerAction.step.title} » terminée`,
          type: 'success',
          durationMs: 5000
        });
      }
      return;
    }

    if (footerAction.kind === 'submit_step') {
      const ok = await updateWorkflowStep(objective.id, footerAction.step.id, { status: 'Fait' });
      if (ok) {
        showToast({
          message: `Étape « ${footerAction.step.title} » envoyée pour validation`,
          type: 'info',
          durationMs: 5000
        });
      }
      return;
    }

    if (footerAction.kind === 'advance_status') {
      if (footerAction.nextStatus === 'En cours' && !objective.assigneeId) {
        showToast({
          message: 'Veuillez désigner un responsable avant de démarrer l’opération.',
          type: 'error',
          durationMs: 6000
        });
        return;
      }
      if (footerAction.requiresConfirmation) {
        setPendingFinalStep(null);
        setConfirmAction('close_final');
        return;
      }
      const ok = await updateObjectiveStatus(objective.id, footerAction.nextStatus);
      if (ok) {
        showToast({
          message: `Statut mis à jour : ${footerAction.nextStatus}`,
          type: 'success',
          durationMs: 5000
        });
      }
    }
  };

  const handleConfirmFinalClosure = async () => {
    if (!objective) return;
    if (pendingFinalStep) {
      const stepOk = await updateWorkflowStep(objective.id, pendingFinalStep.id, {
        status: 'Validé',
        completedAt: new Date().toISOString()
      });
      if (!stepOk) return;
      const latest = useStore.getState().objectives.find((o) => o.id === objective.id);
      if (latest && latest.status !== 'Terminé') {
        await updateObjectiveStatus(objective.id, 'Terminé');
      }
    } else {
      await updateObjectiveStatus(objective.id, 'Terminé');
    }
    showToast({
      message: `Opération « ${objective.title} » terminée`,
      type: 'success',
      durationMs: 5500
    });
    setPendingFinalStep(null);
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!objective || !canEdit || isTerminalLocked) return;
    const target = parseISO(rescheduleDateDraft);
    const check = validateCalendarReschedule(objective, target, Date.now());
    if (!check.allowed || !check.normalizedIso) {
      setRescheduleError(check.error || 'Date non autorisée pour ce dossier.');
      return;
    }
    if (check.unchanged) {
      setShowRescheduleForm(false);
      setRescheduleError(null);
      return;
    }

    const prevDueDate = objective.dueDate;
    const reason = normalizeDescription(rescheduleReasonDraft, inputGovernance).value;
    const oldLabel = format(new Date(prevDueDate), 'dd MMM yyyy', { locale: fr });
    const newLabel = format(new Date(check.normalizedIso), 'dd MMM yyyy', { locale: fr });
    const auditLog = reason
      ? [
          ...(objective.auditLog || []),
          {
            id: `log_replan_${Date.now()}`,
            timestamp: new Date().toISOString(),
            userId: currentUser?.id || 'system',
            userName: currentUser?.name || 'Système',
            action: 'REPLANIFICATION',
            details: `Échéance replanifiée du ${oldLabel} au ${newLabel} — ${reason}`,
            oldValue: prevDueDate,
            newValue: check.normalizedIso
          }
        ]
      : objective.auditLog;

    const ok = await updateObjective({
      ...objective,
      dueDate: check.normalizedIso,
      auditLog
    });

    if (ok) {
      setShowRescheduleForm(false);
      setRescheduleReasonDraft('');
      setRescheduleError(null);
      showToast({
        message: `Échéance replanifiée au ${newLabel}`,
        type: 'success',
        durationMs: 6500,
        undoLabel: 'Annuler',
        onUndo: () => {
          const latest = useStore.getState().objectives.find((o) => o.id === objective.id);
          if (latest) {
            void updateObjective({ ...latest, dueDate: prevDueDate });
          }
        }
      });
    }
  };

  const refLabel = objective?.internalReference
    ? `${objective.internalReference} · #${objective.id.slice(-6).toUpperCase()}`
    : objective
      ? `#${objective.id.slice(-6).toUpperCase()}`
      : '';

  const renderStepContent = (step: WorkflowStep, globalIdx: number, isFeatured: boolean) => {
    if (!objective) return null;
    const isDone = step.status === 'Validé';
    const isSubmitted = step.status === 'Fait';
    const isTaskLocked = globalIdx > 0 && allSteps[globalIdx - 1]?.status !== 'Validé';
    const isMicroStepInteractionLocked = isDone || isSubmitted || isTaskLocked || isTerminalLocked || !canEdit;
    const stepCategory = resolveStepCategory(step);
    const stepPausedHours = step.slaPausedTotalMs
      ? Math.round((step.slaPausedTotalMs / 3_600_000) * 10) / 10
      : 0;
    const microSteps = step.microSteps || [];
    const microDone = isDone ? microSteps.length : microSteps.filter((m) => m.isCompleted).length;

    return (
      <div className="space-y-3">
        {/* Points à vérifier (Checklist) */}
        {microSteps.length > 0 && (
          <div className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-2.5">
            <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] font-semibold text-slate-400 tabular-nums">
              <span className="inline-flex items-center gap-1.5">
                <ListChecks className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Points à vérifier
              </span>
              <span>
                {microDone}/{microSteps.length}
              </span>
            </div>
            <div className="divide-y divide-[var(--surface-hairline)]/60">
              {microSteps.map((ms) => {
                const checked = isDone || ms.isCompleted;
                return (
                  <button
                    key={ms.id}
                    type="button"
                    disabled={isMicroStepInteractionLocked}
                    title={
                      isDone || isSubmitted
                        ? 'Étape terminée — non modifiable'
                        : isTaskLocked
                          ? 'Terminez l’étape précédente d’abord'
                          : checked
                            ? 'Point vérifié'
                            : 'Cliquer pour cocher'
                    }
                    onClick={() => {
                      if (!isMicroStepInteractionLocked) {
                        void toggleMicroStep(objective.id, step.id, ms.id);
                      }
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                      isMicroStepInteractionLocked
                        ? 'cursor-not-allowed opacity-75'
                        : 'cursor-pointer hover:bg-[var(--surface-glass)]'
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        checked
                          ? 'border-emerald-500 bg-emerald-500 text-white'
                          : 'border-[var(--surface-hairline-strong)] bg-white'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" aria-hidden="true" />}
                    </span>
                    <span
                      className={`min-w-0 flex-1 text-xs leading-snug ${
                        checked ? 'text-slate-400 line-through' : 'font-medium text-[var(--foreground)]'
                      }`}
                    >
                      {ms.title}
                    </span>
                    {checked && ms.completedAt && !Number.isNaN(new Date(ms.completedAt).getTime()) && (
                      <time
                        title={ms.completedBy ? `Coché par ${ms.completedBy}` : 'Date de validation'}
                        className="shrink-0 font-mono text-[10px] text-emerald-700 tabular-nums"
                      >
                        {format(new Date(ms.completedAt), 'dd/MM HH:mm')}
                      </time>
                    )}
                    {(isDone || isSubmitted) && checked && (
                      <Lock className="h-3 w-3 shrink-0 text-slate-400" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Formulaire de l'étape directement intégré (zéro tiroir imbriqué) */}
        <OperationalUnitForm
          objective={objective}
          step={step}
          readOnly={isDone || isTaskLocked || isTerminalLocked || !canEdit}
          onSaveStepData={handleSaveStepData}
          onUploadStepAttachment={handleUploadStepAttachment}
        />

        {/* Barre d'actions compacte de l'étape */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] pt-2.5 text-[11px] text-slate-400">
          <div className="flex flex-wrap items-center gap-3">
            {step.dueDate && !Number.isNaN(new Date(step.dueDate).getTime()) && (
              <span className="tabular-nums">
                Date limite : {format(new Date(step.dueDate), 'dd MMM', { locale: fr })}
              </span>
            )}
            {typeof step.slaHours === 'number' && step.slaHours > 0 && (
              <span className="tabular-nums">Durée prévue : {formatHoursHuman(step.slaHours)}</span>
            )}
            {stepPausedHours > 0 && (
              <span className="rounded bg-blue-500/10 px-1.5 py-0.5 font-medium text-blue-700 tabular-nums">
                Pause : {stepPausedHours}h
              </span>
            )}
            {!isTaskLocked && !isTerminalLocked && !isDone && (
              <>
                <button
                  type="button"
                  onClick={() => setStepNotePrompt(step.id)}
                  className="cursor-pointer font-medium text-slate-400 transition-colors hover:text-blue-600"
                >
                  + Note
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUploadingStepId(step.id);
                    fileInputRef.current?.click();
                  }}
                  className="cursor-pointer font-medium text-slate-400 transition-colors hover:text-emerald-600"
                >
                  + Document
                </button>
                {(step.type === 'Analyse' || stepCategory === 'Décision') && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(`/analysis?new=true&taskId=${objective.id}&stepId=${step.id}`);
                    }}
                    className="inline-flex cursor-pointer items-center gap-1 font-medium text-blue-600 hover:underline"
                  >
                    <BarChart3 className="h-3 w-3" aria-hidden="true" />
                    Comparer les offres
                  </button>
                )}
              </>
            )}
            {(isDone || isTerminalLocked) && canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setStepNotePrompt(step.id)}
                  className="cursor-pointer font-medium text-slate-400 transition-colors hover:text-blue-600"
                >
                  + Ajouter une note
                </button>
                <button
                  type="button"
                  onClick={() => void handleCreateCorrectiveTask(step)}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-amber-700 transition-colors hover:underline"
                >
                  <Wrench className="h-3 w-3" aria-hidden="true" />
                  Action corrective
                </button>
              </>
            )}
          </div>

          {!isFeatured && step.assigneeId && (
            <span className="inline-flex items-center gap-1.5">
              <Avatar className="h-4 w-4">
                <AvatarImage src={users.find((u) => u.id === step.assigneeId)?.avatar || undefined} />
                <AvatarFallback className="text-[8px]">
                  {users.find((u) => u.id === step.assigneeId)?.name?.charAt(0) || '?'}
                </AvatarFallback>
              </Avatar>
              <span className="max-w-[110px] truncate">{users.find((u) => u.id === step.assigneeId)?.name}</span>
            </span>
          )}
        </div>
      </div>
    );
  };

  const modalContent = (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="operation-xl-modal-title"
        data-testid="operation-xl-modal-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget && !confirmAction && !stepNotePrompt) {
            onClose();
          }
        }}
        className="liquid-scrim fixed inset-0 z-[70] flex items-end justify-center px-0 pb-0 pt-14 backdrop-blur-md animate-in fade-in duration-150"
      >
      <div
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
        className="liquid-modal flex h-full w-screen max-w-[100vw] flex-col overflow-hidden rounded-t-2xl animate-in zoom-in-98 duration-150"
      >
        {/* Hidden shared file input */}
        <input
          type="file"
          accept={ALLOWED_ATTACHMENT_ACCEPT}
          multiple
          ref={fileInputRef}
          onChange={handleFileUpload}
          className="hidden"
          title="Sélectionner un fichier"
          aria-label="Sélectionner un fichier"
        />

        {!objective || isInitialDataLoading ? (
          <>
            <header className="flex shrink-0 items-center justify-between border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3.5">
              <div className="text-sm font-semibold text-slate-300">Chargement de la fiche…</div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer la fiche"
                className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>
            <OperationModalSkeleton />
          </>
        ) : (
          <>
            {/* =================================================================
                STICKY HEADER — Clean & Focused (Status, Type, Site, Title, Delay, Actions)
               ================================================================= */}
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                    slaDisplay?.tone === 'red'
                      ? 'border-red-500/30 bg-red-500/12 text-red-600'
                      : slaDisplay?.tone === 'blue'
                        ? 'border-blue-500/30 bg-blue-500/12 text-blue-600'
                        : slaDisplay?.tone === 'amber'
                          ? 'border-amber-500/30 bg-amber-500/12 text-amber-700'
                          : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-600'
                  }`}
                >
                  {slaDisplay?.isPausedThirdParty ? (
                    <PauseCircle className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <Activity className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                    <Badge
                      variant={
                        objective.status === 'Terminé'
                          ? 'success'
                          : objective.status === 'Bloqué' || objective.status === 'En retard'
                            ? 'destructive'
                            : objective.status === 'En validation'
                              ? 'warning'
                              : 'secondary'
                      }
                      className="px-2 py-0.5 text-[10px]"
                    >
                      {objective.status}
                    </Badge>
                    {flowMeta && (
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${flowMeta.className}`}
                      >
                        {flowMeta.label}
                      </span>
                    )}
                    {site && <span className="truncate font-medium text-slate-300">{site.name}</span>}
                    {assignee && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{assignee.name}</span>
                      </>
                    )}
                    {opContext?.templateCode && (
                      <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.25 font-mono text-[10px] font-semibold text-slate-400">
                        {opContext.templateCode}
                      </span>
                    )}
                    {objective.recurrence?.isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.25 text-[10px] font-medium text-emerald-700">
                        <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                        {formatRecurrenceSummaryFr(objective.recurrence)}
                      </span>
                    )}
                    {objective.recurrenceSourceId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (recurrenceSourceOp) openLinkedOperation(recurrenceSourceOp.id);
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.25 text-[10px] font-medium text-blue-700 hover:bg-blue-500/18"
                      >
                        <Repeat className="h-2.5 w-2.5" aria-hidden="true" />
                        Créée auto.
                      </button>
                    )}
                  </div>
                  <h2
                    id="operation-xl-modal-title"
                    className="mt-0.5 truncate text-base font-semibold tracking-tight text-[var(--foreground)] sm:text-lg"
                  >
                    {objective.title}
                  </h2>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {slaDisplay && (
                  <div
                    title={slaDisplay.tooltip}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold tabular-nums ${slaDisplay.badgeClass}`}
                  >
                    {slaDisplay.isPausedThirdParty ? (
                      <PauseCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : slaDisplay.tone === 'red' ? (
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span>{slaDisplay.label}</span>
                  </div>
                )}

                {canCreate && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setIsDuplicateModalOpen(true)}
                    title="Dupliquer cette opération"
                    className="h-9"
                  >
                    <Copy className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                    Dupliquer
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  title="Générer le briefing opérationnel & achat (PDF Direction)"
                  onClick={() => {
                    void import('../../lib/pdfGenerator').then(({ generateObjectivePDF }) => {
                      generateObjectivePDF(objective, site, assignee, manager, users, reportConfig, companyInfo, {
                        workflowTemplates,
                        comexConfig,
                        sites,
                        suppliers,
                        frameworkContracts,
                        comparisonMatrices
                      });
                    });
                  }}
                  className="h-9"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                  Briefing PDF
                </Button>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Fermer la fiche"
                  title="Fermer (Échap)"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* =================================================================
                GUIDED WORKSPACE — Progress Toolbar + Full-Width Body + Sliding Info Pane
               ================================================================= */}
            <SmartDrawerGroup groupRef={drawerGroupRef} className="flex min-h-0 flex-1 flex-col overflow-hidden">
              <SmartDrawerToolbar
                leftSlot={
                  progress ? (
                    <div className="flex items-center gap-3 text-[11px] tabular-nums">
                      <span className="inline-flex items-center gap-1.5 font-medium text-slate-300">
                        <ListChecks className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        {progress.completedSteps}/{progress.totalSteps} étapes terminées
                      </span>
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-glass-strong)]">
                        <div
                          className={`h-full rounded-full transition-all duration-300 w-p-${progress.pctStep} ${
                            slaDisplay?.tone === 'red'
                              ? 'bg-red-500'
                              : slaDisplay?.tone === 'blue'
                                ? 'bg-blue-500'
                                : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                      <span className="font-semibold text-emerald-700">{progress.pct}%</span>
                    </div>
                  ) : undefined
                }
                rightSlot={
                  <button
                    type="button"
                    onClick={() => {
                      setIsInfoPaneOpen((prev) => {
                        const next = !prev;
                        if (!next) setRequestedRightDrawer(null);
                        return next;
                      });
                    }}
                    aria-expanded={isInfoPaneOpen}
                    data-testid="operation-info-toolbar-toggle"
                    title={isInfoPaneOpen ? 'Replier le volet Informations' : 'Ouvrir le volet Informations'}
                    className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium transition-colors ${
                      isInfoPaneOpen
                        ? 'bg-emerald-500/12 text-emerald-700'
                        : 'text-slate-400 hover:bg-[var(--surface-glass-strong)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {isInfoPaneOpen ? (
                      <PanelRightClose className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Informations</span>
                    {!isInfoPaneOpen && (metaUnseen || journalUnseen || attachmentsUnseen || automationActive) && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                    )}
                  </button>
                }
              />

              <div className="relative flex min-h-0 flex-1 overflow-hidden">
                {/* -------------------------------------------------------------
                    MAIN COLUMN (Full width when info pane is collapsed)
                   ------------------------------------------------------------- */}
                <section
                  aria-label="Suivi des étapes"
                  className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto p-5 custom-scrollbar"
                >
                  {/* 1. FEATURED ACTIVE STEP CARD — "À faire maintenant" */}
                  {activeStep && !isTerminalLocked && (() => {
                    const activeStepSla = evaluateStepSla(activeStep, nowRefMs);
                    const isPausedActive = activeStep.status === 'En attente tiers';
                    const isBlockedActive = activeStep.status === 'Bloqué';
                    const isSubmittedActive = activeStep.status === 'Fait';
                    const stepSlaBadgeClass =
                      activeStepSla.level === 'paused'
                        ? 'border-blue-500/25 bg-blue-500/12 text-blue-700'
                        : activeStepSla.level === 'red'
                          ? 'border-red-500/25 bg-red-500/12 text-red-700'
                          : activeStepSla.level === 'orange'
                            ? 'border-amber-500/30 bg-amber-500/14 text-amber-800'
                            : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700';

                    return (
                      <div
                        data-testid="active-step-focus-card"
                        className={`liquid-glass rounded-2xl border p-4 shadow-xs ${
                          isPausedActive
                            ? 'border-blue-500/40 border-l-[4px] border-l-blue-500'
                            : isBlockedActive
                              ? 'border-red-500/40 border-l-[4px] border-l-red-500'
                              : 'border-emerald-500/35 border-l-[4px] border-l-emerald-500'
                        }`}
                      >
                        {/* Active Step Header */}
                        <div className="mb-3 flex flex-wrap items-start justify-between gap-2.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              <span className="rounded-full bg-emerald-500/14 px-2 py-0.5 font-semibold text-emerald-700 tabular-nums">
                                Étape {activeStepIndex + 1} sur {allSteps.length}
                              </span>
                              {activeStep.serviceRole && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 font-medium text-blue-700">
                                  <Briefcase className="h-2.5 w-2.5" aria-hidden="true" />
                                  {activeStep.serviceRole}
                                </span>
                              )}
                              {isSubmittedActive && (
                                <Badge variant="warning" className="px-2 py-0.5 text-[10px]">
                                  En attente de validation
                                </Badge>
                              )}
                            </div>
                            <h3 className="mt-1 text-base font-semibold text-[var(--foreground)]">
                              {activeStep.title}
                            </h3>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${stepSlaBadgeClass}`}
                            >
                              {isPausedActive ? (
                                <PauseCircle className="h-3 w-3" aria-hidden="true" />
                              ) : (
                                <Clock className="h-3 w-3" aria-hidden="true" />
                              )}
                              {activeStepSla.label}
                            </span>

                            {canEdit && !isPausedActive && (
                              <Button
                                type="button"
                                variant={showThirdPartyForm ? 'default' : 'outline'}
                                size="sm"
                                className={`h-7 px-2 text-[11px] ${
                                  showThirdPartyForm
                                    ? 'bg-blue-600 text-white hover:bg-blue-700'
                                    : 'border-blue-500/30 text-blue-700 hover:bg-blue-500/10'
                                }`}
                                onClick={() => {
                                  setShowThirdPartyForm((prev) => !prev);
                                  setShowInternalBlockForm(false);
                                  setThirdPartyReasonError(false);
                                }}
                              >
                                <PauseCircle className="h-3 w-3" aria-hidden="true" />
                                Mettre en pause
                              </Button>
                            )}

                            {canEdit && !isBlockedActive && !isSubmittedActive && !isPausedActive && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 border-red-500/30 px-2 text-[11px] text-red-700 hover:bg-red-500/10"
                                onClick={() => {
                                  setShowInternalBlockForm((prev) => !prev);
                                  setShowThirdPartyForm(false);
                                }}
                              >
                                <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                                Bloquer
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Active Pause Banner */}
                        {isPausedActive && (
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-500/30 bg-blue-500/[0.08] p-3">
                            <div className="min-w-0 flex-1 text-xs">
                              <p className="font-semibold text-blue-700">
                                En attente : {activeStep.waitingThirdParty || 'Externe'}
                                {activeStep.slaPausedAt && (
                                  <span className="ml-2 font-normal text-slate-400 tabular-nums">
                                    (depuis le {format(new Date(activeStep.slaPausedAt), 'dd MMM à HH:mm', { locale: fr })})
                                  </span>
                                )}
                              </p>
                              {activeStep.blockingComment && (
                                <p className="mt-1 text-[var(--foreground)]">{activeStep.blockingComment}</p>
                              )}
                            </div>
                            {canEdit && (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => resumeStepFromThirdParty(objective.id, activeStep.id)}
                              >
                                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                                Reprendre
                              </Button>
                            )}
                          </div>
                        )}

                        {/* Active Blocked Banner */}
                        {isBlockedActive && (
                          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/[0.08] p-3">
                            <div className="min-w-0 flex-1 text-xs">
                              <p className="font-semibold text-red-700">
                                Blocage : {activeStep.blockingReason || 'Problème signalé'}
                              </p>
                              {activeStep.blockingComment && (
                                <p className="mt-1 text-[var(--foreground)]">{activeStep.blockingComment}</p>
                              )}
                            </div>
                            {canEdit && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setStepBlocking(objective.id, activeStep.id, null)}
                              >
                                <PlayCircle className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                                Lever le blocage
                              </Button>
                            )}
                          </div>
                        )}

                        {/* Inline Pause Form (opens only when user clicks "Mettre en pause") */}
                        {showThirdPartyForm && canEdit && !isPausedActive && (
                          <form
                            onSubmit={handleConfirmThirdPartyPause}
                            className="mb-3 space-y-2.5 rounded-xl border border-blue-500/25 bg-blue-500/[0.05] p-3 animate-in fade-in duration-150"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-blue-700">En attente de :</span>
                              <div className="inline-flex items-center gap-1.5" role="group" aria-label="Attente externe">
                                {THIRD_PARTIES.map((party) => (
                                  <button
                                    key={party}
                                    type="button"
                                    aria-pressed={selectedThirdParty === party}
                                    onClick={() => setSelectedThirdParty(party)}
                                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                      selectedThirdParty === party
                                        ? 'border-blue-600 bg-blue-600 text-white'
                                        : 'border-blue-500/25 bg-white/80 text-blue-700 hover:bg-blue-500/10'
                                    }`}
                                  >
                                    {party}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <label
                                htmlFor="third-party-pause-reason"
                                className="block text-[11px] font-semibold text-[var(--foreground)]"
                              >
                                Motif de la pause <span className="text-red-500">*</span>
                              </label>
                              <input
                                id="third-party-pause-reason"
                                type="text"
                                required
                                value={thirdPartyReason}
                                onChange={(e) => {
                                  setThirdPartyReason(e.target.value);
                                  if (e.target.value.trim()) setThirdPartyReasonError(false);
                                }}
                                onBlur={(e) => {
                                  const res = normalizeDescription(e.target.value, inputGovernance);
                                  if (res.changed) setThirdPartyReason(res.value);
                                }}
                                placeholder="Ex. En attente du devis fournisseur ou de la banque…"
                                className={`liquid-input h-9 w-full rounded-xl px-3 text-xs ${
                                  thirdPartyReasonError ? 'border-red-500 ring-2 ring-red-500/20' : ''
                                }`}
                              />
                              {thirdPartyReasonError && (
                                <p className="text-[11px] font-medium text-red-600">Indiquez le motif de la pause.</p>
                              )}
                            </div>

                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-[32px]"
                                onClick={() => {
                                  setShowThirdPartyForm(false);
                                  setThirdPartyReasonError(false);
                                }}
                              >
                                Annuler
                              </Button>
                              <Button
                                type="submit"
                                size="sm"
                                disabled={!thirdPartyReason.trim()}
                                className="min-h-[32px] bg-blue-600 text-white hover:bg-blue-700"
                              >
                                <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
                                Confirmer la pause
                              </Button>
                            </div>
                          </form>
                        )}

                        {/* Inline Internal Blocking Form */}
                        {showInternalBlockForm && canEdit && !isBlockedActive && (
                          <form
                            onSubmit={handleConfirmInternalBlock}
                            className="mb-3 space-y-2.5 rounded-xl border border-red-500/25 bg-red-500/[0.05] p-3 animate-in fade-in duration-150"
                          >
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <div>
                                <label
                                  htmlFor="internal-block-reason"
                                  className="mb-1 block text-[11px] font-semibold text-[var(--foreground)]"
                                >
                                  Raison du blocage
                                </label>
                                <select
                                  id="internal-block-reason"
                                  value={blockingReason}
                                  onChange={(e) => setBlockingReason(e.target.value as BlockingReason)}
                                  className="liquid-input h-9 w-full cursor-pointer rounded-xl px-2.5 text-xs"
                                >
                                  {BLOCKING_REASONS.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div>
                                <label
                                  htmlFor="internal-block-comment"
                                  className="mb-1 block text-[11px] font-semibold text-[var(--foreground)]"
                                >
                                  Explication <span className="text-red-500">*</span>
                                </label>
                                <input
                                  id="internal-block-comment"
                                  type="text"
                                  required
                                  value={blockingComment}
                                  onChange={(e) => setBlockingComment(e.target.value)}
                                  onBlur={(e) => {
                                    const res = normalizeDescription(e.target.value, inputGovernance);
                                    if (res.changed) setBlockingComment(res.value);
                                  }}
                                  placeholder="Expliquez ce qui bloque…"
                                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                                />
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-[32px]"
                                onClick={() => setShowInternalBlockForm(false)}
                              >
                                Annuler
                              </Button>
                              <Button
                                type="submit"
                                variant="destructive"
                                size="sm"
                                disabled={!blockingComment.trim()}
                                className="min-h-[32px]"
                              >
                                Confirmer le blocage
                              </Button>
                            </div>
                          </form>
                        )}

                        {/* Checklist + Direct Form + Quick Links */}
                        {renderStepContent(activeStep, activeStepIndex, true)}
                      </div>
                    );
                  })()}

                  {/* 2. OTHER STEPS AS COMPACT SMART DRAWERS (Zero nested drawers) */}
                  {allSteps.length === 0 ? (
                    <div className="liquid-surface rounded-xl p-4 text-xs text-slate-400">
                      Utilisez le bouton en bas à droite pour faire avancer cette opération.
                    </div>
                  ) : otherSteps.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {activeStep && !isTerminalLocked ? 'Autres étapes' : 'Étapes de l’opération'} ({otherSteps.length})
                      </p>
                      {otherSteps.map((step) => {
                        const globalIdx = allSteps.findIndex((s) => s.id === step.id);
                        const isDone = step.status === 'Validé';
                        const isUpcoming = !isDone;
                        const microSteps = step.microSteps || [];
                        const microDone = isDone ? microSteps.length : microSteps.filter((m) => m.isCompleted).length;

                        return (
                          <SmartDrawer
                            key={step.id}
                            id={`step-${step.id}`}
                            title={`${globalIdx + 1}. ${step.title}`}
                            icon={
                              isDone ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Lock className="h-3.5 w-3.5" />
                              )
                            }
                            lastStep={
                              isDone
                                ? microSteps.length > 0
                                  ? `Terminée · ${microDone}/${microSteps.length} vérifiés`
                                  : 'Terminée'
                                : isUpcoming
                                  ? step.serviceRole
                                    ? `À venir · ${step.serviceRole}`
                                    : 'À venir'
                                  : step.status
                            }
                            updatedAt={step.completedAt || step.dueDate}
                            bodyClassName="p-3.5"
                          >
                            {renderStepContent(step, globalIdx, false)}
                          </SmartDrawer>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* 3. Business SmartDrawers (Validations & Devis, Import, Livraisons & Facture) */}
                  <OperationBusinessDrawers
                    objective={objective}
                    canEdit={canEdit}
                    isTerminalLocked={isTerminalLocked}
                    onNavigateToMatrix={() => {
                      onClose();
                      navigate(`/analysis?new=true&taskId=${objective.id}`);
                    }}
                  />

                  {/* 4. Heavy Gantt Timeline SmartDrawer */}
                  <SmartDrawer
                    id="gantt"
                    title="Calendrier des étapes (Gantt)"
                    heavy
                    icon={<Calendar className="h-3.5 w-3.5" />}
                    lastStep={`Du ${format(new Date(objective.startDate), 'dd MMM', { locale: fr })} au ${format(new Date(objective.dueDate), 'dd MMM yyyy', { locale: fr })}`}
                    totalItems={allSteps.length}
                    updatedAt={objective.dueDate}
                    bodyClassName="p-4"
                  >
                    <GanttChart blocks={normalizedBlocks} startDate={objective.startDate} dueDate={objective.dueDate} />
                  </SmartDrawer>
                </section>

                {/* -------------------------------------------------------------
                    RIGHT PANE — Sliding CollapsibleSidePane (Collapsed by default with 4 quick-access rail icons)
                   ------------------------------------------------------------- */}
                <CollapsibleSidePane
                  isOpen={isInfoPaneOpen}
                  onOpenChange={(next) => {
                    setIsInfoPaneOpen(next);
                    if (!next) setRequestedRightDrawer(null);
                  }}
                  title="Informations"
                  ariaLabel="Détails complets et traçabilité"
                  railItems={infoRailItems}
                  expandedWidthClassName="xl:w-[420px] 2xl:w-[460px]"
                  paneClassName="bg-[var(--surface-subtle)]"
                  bodyClassName="flex flex-col gap-3 p-4"
                  testId="operation-info-pane"
                  headerContent={
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                        Informations & traçabilité
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">{refLabel}</span>
                    </div>
                  }
                >
                  {/* 1. Informations & Personnes SmartDrawer */}
                  <SmartDrawer
                    id="metadata"
                    title="Informations"
                    icon={<FileText className="h-3.5 w-3.5" />}
                    hasChange={metaHasChange}
                    defaultOpen={requestedRightDrawer?.id === 'metadata' ? true : undefined}
                    lastStep={metadataLastStep}
                    updatedAt={objective.dueDate}
                    seenKey={`op:${objective.id}:meta`}
                    changeFingerprint={metaFingerprint}
                    testId="operation-metadata-smart-drawer"
                    bodyClassName="space-y-3.5 p-4"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-slate-400">{refLabel}</span>
                      <Badge
                        variant={
                          objective.priority === 'Urgent'
                            ? 'destructive'
                            : objective.priority === 'Haute'
                              ? 'warning'
                              : 'secondary'
                        }
                        className="px-2 py-0.5 text-[10px]"
                      >
                        {objective.priority}
                      </Badge>
                    </div>

                    {objective.description && (
                      <p className="text-xs leading-relaxed text-slate-300">{objective.description}</p>
                    )}

                    <dl className="grid grid-cols-2 gap-2.5 border-t border-[var(--surface-hairline)] pt-3 text-xs">
                      <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                        <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Service & Type
                        </dt>
                        <dd className="mt-0.5 truncate font-semibold text-slate-100" title={`${objective.department} · ${objective.type}`}>
                          {objective.customType || objective.type}
                        </dd>
                        <dd className="truncate text-[11px] text-slate-400">{objective.department}</dd>
                      </div>

                      <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                        <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">
                          Durée prévue
                        </dt>
                        <dd className="mt-0.5 font-semibold text-slate-100 tabular-nums">
                          {objective.totalSlaHours ? formatHoursHuman(objective.totalSlaHours) : 'Standard'}
                        </dd>
                        {totalPausedMs > 0 && (
                          <dd className="truncate text-[11px] text-slate-400 tabular-nums">
                            Pause : {formatDurationCompact(totalPausedMs)}
                          </dd>
                        )}
                      </div>

                      <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                        <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Début</dt>
                        <dd className="mt-0.5 font-semibold text-slate-100 tabular-nums">
                          {format(new Date(objective.startDate), 'dd MMM yyyy', { locale: fr })}
                        </dd>
                      </div>

                      <div className="rounded-xl bg-[var(--surface-subtle)] p-2.5">
                        <div className="flex items-center justify-between gap-1">
                          <dt className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Date limite</dt>
                          {canEdit && !isTerminalLocked && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowRescheduleForm((prev) => !prev);
                                const curr = new Date(objective.dueDate);
                                setRescheduleDateDraft(
                                  Number.isNaN(curr.getTime()) ? '' : format(curr, 'yyyy-MM-dd')
                                );
                                setRescheduleError(null);
                              }}
                              title="Replanifier l'échéance (tracé au journal)"
                              className="cursor-pointer text-[10px] font-semibold text-emerald-700 hover:underline"
                            >
                              {showRescheduleForm ? 'Fermer' : 'Modifier'}
                            </button>
                          )}
                        </div>
                        <dd
                          className={`mt-0.5 font-semibold tabular-nums ${
                            slaDisplay?.tone === 'red' ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {format(new Date(objective.dueDate), 'dd MMM yyyy', { locale: fr })}
                        </dd>
                      </div>

                      {showRescheduleForm && canEdit && !isTerminalLocked && (
                        <form
                          onSubmit={(e) => void handleConfirmReschedule(e)}
                          className="col-span-2 space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.04] p-2.5 animate-in fade-in duration-150"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="op-modal-reschedule-date"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--foreground)]"
                            >
                              <CalendarClock className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              Nouvelle date cible
                            </label>
                            {isLaunched && (
                              <span className="text-[10px] text-slate-400">Statut verrouillé</span>
                            )}
                          </div>
                          <input
                            id="op-modal-reschedule-date"
                            type="date"
                            required
                            value={rescheduleDateDraft}
                            onChange={(e) => {
                              setRescheduleDateDraft(e.target.value);
                              setRescheduleError(null);
                            }}
                            className="liquid-input h-8 w-full rounded-lg px-2.5 text-xs tabular-nums"
                          />
                          <input
                            type="text"
                            value={rescheduleReasonDraft}
                            onChange={(e) => setRescheduleReasonDraft(e.target.value)}
                            onBlur={(e) => {
                              const res = normalizeDescription(e.target.value, inputGovernance);
                              if (res.changed) setRescheduleReasonDraft(res.value);
                            }}
                            placeholder="Motif de replanification (optionnel)…"
                            aria-label="Motif de replanification"
                            className="liquid-input h-8 w-full rounded-lg px-2.5 text-xs placeholder:text-slate-400"
                          />
                          {rescheduleError && (
                            <p role="alert" className="text-[11px] font-medium text-red-600">
                              {rescheduleError}
                            </p>
                          )}
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 min-h-[28px] px-2 text-[11px]"
                              onClick={() => {
                                setShowRescheduleForm(false);
                                setRescheduleError(null);
                              }}
                            >
                              Annuler
                            </Button>
                            <Button type="submit" size="sm" className="h-7 min-h-[28px] px-2.5 text-[11px]">
                              Enregistrer l’échéance
                            </Button>
                          </div>
                        </form>
                      )}

                      {site && (
                        <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-2.5 py-2">
                          <dt className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Site d’exploitation
                          </dt>
                          <dd className="truncate font-semibold text-slate-100">{site.name}</dd>
                        </div>
                      )}

                      {objective.supplierName && (
                        <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-2.5 py-2">
                          <dt className="text-[11px] text-slate-400">Fournisseur</dt>
                          <dd className="truncate font-semibold text-slate-100">{objective.supplierName}</dd>
                        </div>
                      )}

                      {(objective.quoteAmount || objective.quoteNumber) && (
                        <div className="col-span-2 flex items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-2.5 py-2">
                          <dt className="text-[11px] text-slate-400">
                            Devis {objective.quoteNumber ? `· ${objective.quoteNumber}` : ''}
                          </dt>
                          <dd className={`font-semibold text-slate-100 tabular-nums ${maskClass}`}>
                            {typeof objective.quoteAmount === 'number'
                              ? `${objective.quoteAmount.toLocaleString('fr-FR')} ${objective.currency || 'DZD'}`
                              : '—'}
                          </dd>
                        </div>
                      )}
                    </dl>

                    {objective.tags && objective.tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Tag className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        {objective.tags.map((t) => (
                          <span
                            key={t}
                            className="rounded-md border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-slate-300"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="space-y-2 border-t border-[var(--surface-hairline)] pt-3">
                      <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                        Personnes impliquées
                      </h4>
                      <div className="grid grid-cols-1 gap-2">
                        <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] px-2.5 py-2">
                          <Avatar className="h-7 w-7 shrink-0">
                            <AvatarImage src={assignee?.avatar || undefined} />
                            <AvatarFallback className="text-[10px]">
                              {assignee?.name?.charAt(0) || 'P'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="text-[10px] font-semibold text-emerald-700">Responsable</p>
                            <p className="truncate text-xs font-semibold text-slate-50">
                              {assignee?.name || 'Non assigné'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2.5 py-2">
                          <Avatar className="h-7 w-7 shrink-0">
                            <AvatarImage src={manager?.avatar || undefined} />
                            <AvatarFallback className="text-[10px]">
                              {manager?.name?.charAt(0) || 'R'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="text-[10px] font-medium text-slate-400">Validateur</p>
                            <p className="truncate text-xs font-semibold text-slate-100">
                              {manager?.name || 'Non assigné'}
                            </p>
                          </div>
                        </div>

                        {/* Remplaçant */}
                        <div className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2.5 py-2">
                          <label className="block text-[10px] font-medium text-slate-400">
                            Remplaçant
                          </label>
                          <select
                            disabled={!canEdit || isTerminalLocked}
                            value={objective.delegateId || ''}
                            onChange={(e) => {
                              if (!rawObjective) return;
                              void updateObjective({
                                ...rawObjective,
                                delegateId: e.target.value || undefined
                              });
                            }}
                            className="liquid-input mt-1 h-7.5 w-full rounded-lg px-2 text-xs text-[var(--foreground)]"
                          >
                            <option value="">Aucun</option>
                            {(users || []).map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Personnes en copie */}
                        <div className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-2.5 py-2">
                          <p className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            En copie ({(objective.observerIds || []).length})
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {(users || []).map((u) => {
                              const active = (objective.observerIds || []).includes(u.id);
                              if (!canEdit || isTerminalLocked) {
                                if (!active) return null;
                                return (
                                  <span
                                    key={u.id}
                                    className="rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-[var(--foreground)]"
                                  >
                                    {u.name}
                                  </span>
                                );
                              }
                              return (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => {
                                    if (!rawObjective) return;
                                    const current = rawObjective.observerIds || [];
                                    const next = current.includes(u.id)
                                      ? current.filter((id) => id !== u.id)
                                      : [...current, u.id];
                                    void updateObjective({
                                      ...rawObjective,
                                      observerIds: next.length > 0 ? next : undefined
                                    });
                                  }}
                                  className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                                    active
                                      ? 'border-emerald-600 bg-emerald-600 text-white'
                                      : 'border-[var(--surface-hairline)] bg-white text-slate-400 hover:text-[var(--foreground)]'
                                  }`}
                                >
                                  {u.name}
                                </button>
                              );
                            })}
                            {(!canEdit || isTerminalLocked) && (objective.observerIds || []).length === 0 && (
                              <span className="text-[11px] text-slate-400">Aucun observateur</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </SmartDrawer>

                  {/* 1b. Répétition automatique SmartDrawer */}
                  <SmartDrawer
                    id="automation"
                    title="Répétition automatique"
                    icon={<Repeat className="h-3.5 w-3.5" />}
                    hasChange={automationActive}
                    defaultOpen={requestedRightDrawer?.id === 'automation' ? true : undefined}
                    lastStep={
                      objective.recurrence
                        ? objective.recurrence.isActive
                          ? `${formatRecurrenceSummaryFr(objective.recurrence)} · Prochaine : ${
                              objective.recurrence.nextGenerationDate &&
                              !Number.isNaN(new Date(objective.recurrence.nextGenerationDate).getTime())
                                ? format(new Date(objective.recurrence.nextGenerationDate), 'dd MMM yyyy', { locale: fr })
                                : '—'
                            }`
                          : `En pause · ${formatRecurrenceSummaryFr(objective.recurrence)}`
                        : 'Aucune répétition'
                    }
                    updatedAt={objective.recurrence?.lastGeneratedDate || objective.recurrence?.nextGenerationDate}
                    totalItems={generatedOccurrences.length > 0 ? generatedOccurrences.length : undefined}
                    seenKey={`op:${objective.id}:automation`}
                    changeFingerprint={automationFingerprint}
                    testId="operation-automation-smart-drawer"
                    bodyClassName="space-y-3 p-4"
                  >
                    <RecurrenceConfigPanel
                      value={effectiveRecurrenceDraft}
                      onChange={(next) => setRecurrenceDraft(next)}
                      operationTitle={objective.title}
                      defaultDurationDays={computeOperationDurationDaysClient(objective)}
                      disabled={!canAutomate || isSavingRecurrence}
                      compact
                    />

                    {canAutomate && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--surface-hairline)] pt-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {objective.recurrence && (
                            <>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isSavingRecurrence || isTriggeringRecurrence}
                                onClick={() =>
                                  void handleSaveRecurrence({
                                    ...objective.recurrence!,
                                    isActive: !objective.recurrence!.isActive
                                  })
                                }
                                className="h-8 min-h-[32px] px-2.5 text-[11px]"
                              >
                                {objective.recurrence.isActive ? (
                                  <>
                                    <PauseCircle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                                    Mettre en pause
                                  </>
                                ) : (
                                  <>
                                    <Play className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                                    Reprendre
                                  </>
                                )}
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isSavingRecurrence || isTriggeringRecurrence}
                                onClick={() => void handleTriggerRecurrenceNow()}
                                title="Générer immédiatement une nouvelle occurrence maintenant"
                                className="h-8 min-h-[32px] px-2.5 text-[11px]"
                              >
                                <Repeat className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                                {isTriggeringRecurrence ? 'Génération…' : 'Générer maintenant'}
                              </Button>
                            </>
                          )}
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          disabled={
                            isSavingRecurrence ||
                            (recurrenceDraft === undefined &&
                              JSON.stringify(effectiveRecurrenceDraft) === JSON.stringify(objective.recurrence ?? null))
                          }
                          onClick={() => void handleSaveRecurrence(effectiveRecurrenceDraft)}
                          className="h-8 min-h-[32px] px-3 text-[11px]"
                        >
                          <Save className="h-3.5 w-3.5" aria-hidden="true" />
                          {isSavingRecurrence ? 'Enregistrement…' : 'Enregistrer'}
                        </Button>
                      </div>
                    )}

                    {objective.recurrence && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-subtle)] px-3 py-2 text-[11px] text-slate-400 tabular-nums">
                        <span>
                          Occurrences générées :{' '}
                          <strong className="font-semibold text-[var(--foreground)]">
                            {objective.recurrence.generatedCount ?? generatedOccurrences.length}
                            {objective.recurrence.maxOccurrences ? ` / ${objective.recurrence.maxOccurrences}` : ''}
                          </strong>
                        </span>
                        {objective.recurrence.lastGeneratedDate && (
                          <span>
                            Dernière :{' '}
                            {format(new Date(objective.recurrence.lastGeneratedDate), 'dd MMM yyyy', { locale: fr })}
                          </span>
                        )}
                      </div>
                    )}

                    {generatedOccurrences.length > 0 && (
                      <div className="space-y-1.5 border-t border-[var(--surface-hairline)] pt-2.5">
                        <p className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">
                          Dernières occurrences créées ({generatedOccurrences.length})
                        </p>
                        <div className="space-y-1">
                          {generatedOccurrences.slice(0, 5).map((occ) => (
                            <button
                              key={occ.id}
                              type="button"
                              onClick={() => openLinkedOperation(occ.id)}
                              className="liquid-surface flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-[11px] transition-colors hover:border-emerald-500/40"
                            >
                              <span className="truncate font-medium text-[var(--foreground)]">{occ.title}</span>
                              <span className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                                {occ.status} · {format(new Date(occ.createdAt), 'dd/MM/yy')}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </SmartDrawer>

                  {/* 2. Commentaires & Historique SmartDrawer */}
                  <SmartDrawer
                    id="journal"
                    title="Commentaires & Historique"
                    heavy
                    icon={<History className="h-3.5 w-3.5" />}
                    hasChange={timeline.length > 0}
                    defaultOpen={requestedRightDrawer?.id === 'journal' ? true : undefined}
                    lastStep={
                      latestTimelineEntry
                        ? `${latestTimelineEntry.actorName} — ${latestTimelineEntry.detail}`
                        : 'Aucun commentaire'
                    }
                    updatedAt={latestTimelineEntry?.timestamp}
                    totalItems={timeline.length}
                    seenKey={`op:${objective.id}:journal`}
                    changeFingerprint={journalFingerprint}
                    testId="operation-journal-smart-drawer"
                    bodyClassName="space-y-3 p-4"
                  >
                    {/* Quick Note Composer (with Undo Toast) */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newNoteText.trim()) return;
                        void handleAddNoteWithUndo(newNoteText);
                        setNewNoteText('');
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={newNoteText}
                        onChange={(e) => setNewNoteText(e.target.value)}
                        onBlur={(e) => {
                          const res = normalizeDescription(e.target.value, inputGovernance);
                          if (res.changed) setNewNoteText(res.value);
                        }}
                        placeholder="Ajouter une note ou observation…"
                        aria-label="Ajouter une note au journal"
                        className="liquid-input h-8.5 min-w-0 flex-1 rounded-xl px-3 text-xs placeholder:text-slate-400"
                      />
                      <Button
                        type="submit"
                        size="sm"
                        disabled={!newNoteText.trim()}
                        aria-label="Publier la note"
                        className="h-8.5 min-h-[34px] shrink-0 px-2.5"
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </form>

                    {timeline.length === 0 ? (
                      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--surface-hairline-strong)] py-6 text-center text-xs text-slate-400">
                        <MessageSquare className="mb-1.5 h-4 w-4 opacity-45" aria-hidden="true" />
                        Aucune trace ou note enregistrée.
                      </div>
                    ) : (
                      <ol className="space-y-2">
                        {timeline.slice(0, 25).map((item) => {
                          const dotColor =
                            item.tone === 'emerald'
                              ? 'bg-emerald-500'
                              : item.tone === 'blue'
                                ? 'bg-blue-500'
                                : item.tone === 'red'
                                  ? 'bg-red-500'
                                  : item.tone === 'amber'
                                    ? 'bg-amber-500'
                                    : 'bg-slate-400';

                          return (
                            <li
                              key={item.id}
                              className="rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} aria-hidden="true" />
                                  <span className="truncate font-semibold text-slate-100">{item.actorName}</span>
                                  <span className="shrink-0 rounded bg-[var(--surface-glass-strong)] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                                    {item.badge}
                                  </span>
                                </div>
                                <time className="shrink-0 font-mono text-[10px] text-slate-400 tabular-nums">
                                  {format(new Date(item.timestamp), 'dd/MM HH:mm')}
                                </time>
                              </div>
                              {item.stepTitle && (
                                <p className="mt-1 truncate text-[10px] font-medium text-blue-700">
                                  Étape : {item.stepTitle}
                                </p>
                              )}
                              <p className="mt-1 whitespace-pre-wrap leading-snug text-slate-300">{item.detail}</p>
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </SmartDrawer>

                  {/* 3. Documents SmartDrawer */}
                  <SmartDrawer
                    id="attachments"
                    title="Documents"
                    icon={<Paperclip className="h-3.5 w-3.5" />}
                    hasChange={attachments.length > 0}
                    defaultOpen={requestedRightDrawer?.id === 'attachments' ? true : undefined}
                    lastStep={latestAttachment ? latestAttachment.name : 'Aucun document'}
                    updatedAt={latestAttachment?.uploadedAt}
                    totalItems={attachments.length}
                    seenKey={`op:${objective.id}:attachments`}
                    changeFingerprint={attachmentsFingerprint}
                    testId="operation-attachments-smart-drawer"
                    bodyClassName="space-y-3 p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <select
                          aria-label="Tag de type de document"
                          value={globalDocType}
                          onChange={(e) => setGlobalDocType(e.target.value)}
                          className="liquid-input h-8 min-w-0 flex-1 rounded-lg px-2 text-[11px]"
                        >
                          <option value="PIECE">Type de document…</option>
                          {ALL_DOC_TYPES.map((d) => (
                            <option key={d.code} value={d.code}>
                              [{d.code}] {d.label}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!canEdit || isTerminalLocked}
                          onClick={() => {
                            setUploadingStepId(null);
                            fileInputRef.current?.click();
                          }}
                        >
                          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          Ajouter
                        </Button>
                      </div>

                      {canEdit && !isTerminalLocked && (
                        <div
                          onDragOver={(e) => {
                            e.preventDefault();
                            setIsGlobalDragging(true);
                          }}
                          onDragLeave={() => setIsGlobalDragging(false)}
                          onDrop={(e) => {
                            e.preventDefault();
                            setIsGlobalDragging(false);
                            void uploadFilesWithNormalization(e.dataTransfer.files, undefined, globalDocType);
                          }}
                          onClick={() => {
                            setUploadingStepId(null);
                            fileInputRef.current?.click();
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setUploadingStepId(null);
                              fileInputRef.current?.click();
                            }
                          }}
                          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-3 py-3 text-center text-[11px] transition-colors ${
                            isGlobalDragging
                              ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700'
                              : 'border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)]/50 text-slate-400 hover:border-emerald-500/40'
                          }`}
                        >
                          <Upload className="mb-1 h-4 w-4 text-emerald-600" aria-hidden="true" />
                          <span>Glisser un fichier ici ou cliquer</span>
                          <span className="text-[10px] opacity-75">PDF, Excel ou image</span>
                        </div>
                      )}
                    </div>

                    {attachments.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[var(--surface-hairline-strong)] py-4 text-center text-xs text-slate-400">
                        Aucune pièce jointe associée à cette opération.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {attachments.map((file) => (
                          <div
                            key={file.id}
                            title={file.originalName ? `Fichier original : ${file.originalName}` : file.name}
                            className="liquid-surface flex items-center gap-2.5 rounded-xl p-2.5 transition-colors hover:border-emerald-500/35"
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-glass-strong)] text-slate-400">
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                {file.docType && (
                                  <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.25 font-mono text-[9px] font-bold text-emerald-700">
                                    {file.docType}
                                  </span>
                                )}
                                <p className="truncate text-xs font-medium text-slate-100">{file.name}</p>
                              </div>
                              <p className="truncate text-[10px] text-slate-400 tabular-nums">
                                {file.type} · {(file.size / 1024).toFixed(0)} Ko · {file.uploadedBy}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </SmartDrawer>
                </CollapsibleSidePane>
              </div>
            </SmartDrawerGroup>

            {/* =================================================================
                STICKY FOOTER — Strictly forward-only CTA + critical management actions
               ================================================================= */}
            <footer className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] px-5 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {isManager && !isTerminalLocked && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-amber-500/30 text-amber-700 hover:bg-amber-500/10"
                    onClick={() => setConfirmAction('cancel')}
                  >
                    Annuler l’opération
                  </Button>
                )}

                {isAdmin && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:bg-red-500/10 hover:text-red-700"
                    onClick={() => setConfirmAction('delete')}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Supprimer
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  Fermer
                </Button>

                {footerAction &&
                  (footerAction.kind === 'locked' || footerAction.kind === 'awaiting_manager' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled
                      title={footerAction.tooltip}
                      className="cursor-not-allowed opacity-70"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {footerAction.label}
                    </Button>
                  ) : (
                    <Button type="button" size="sm" onClick={handlePrimaryAdvance}>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      {footerAction.label}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  ))}
              </div>
            </footer>
          </>
        )}
      </div>
      </div>

      {/* Dedicated Confirmations for Irreversible Actions (z-[85] > Modal z-[70], < Help z-[115]) */}
      {objective && (
        <>
          <ConfirmDialog
            isOpen={confirmAction === 'close_final'}
            onClose={() => {
              setConfirmAction(null);
              setPendingFinalStep(null);
            }}
            onConfirm={handleConfirmFinalClosure}
            title="Terminer cette opération ?"
            description={`« ${objective.title} » passera en Terminé et ne pourra plus être modifiée.`}
            variant="default"
            requireCheckboxLabel="Je confirme vouloir terminer cette opération."
            confirmLabel="Terminer"
          />

          <ConfirmDialog
            isOpen={confirmAction === 'cancel'}
            onClose={() => setConfirmAction(null)}
            onConfirm={() => {
              void cancelObjective(objective.id);
              onClose();
            }}
            title="Annuler cette opération ?"
            description="Elle sera marquée comme annulée et les personnes concernées seront prévenues."
            variant="warning"
            requireCheckboxLabel="Je confirme l’annulation de cette opération."
            confirmLabel="Confirmer l’annulation"
          />

          <ConfirmDialog
            isOpen={confirmAction === 'delete'}
            onClose={() => setConfirmAction(null)}
            onConfirm={() => {
              void deleteObjective(objective.id);
              onClose();
            }}
            title="Supprimer cette opération ?"
            description="Cette suppression est définitive."
            variant="destructive"
            confirmTextMatch={objective.title}
            confirmLabel="Supprimer"
          />

          <ConfirmDialog
            isOpen={!!stepNotePrompt}
            onClose={() => setStepNotePrompt(null)}
            onConfirm={(note) => {
              if (stepNotePrompt && note) {
                void handleAddNoteWithUndo(note, stepNotePrompt);
              }
            }}
            title="Ajouter une note"
            inputLabel="Note"
            inputPlaceholder="Écrivez votre note…"
            requireInput
            confirmLabel="Enregistrer"
          />

          <DuplicateOperationModal
            source={objective}
            isOpen={isDuplicateModalOpen}
            onClose={() => setIsDuplicateModalOpen(false)}
            zIndexClass="z-[80]"
            onDuplicated={(created, openCreated) => {
              if (openCreated) {
                openLinkedOperation(created.id);
              }
            }}
            onOpenFullEditor={
              onDuplicateInEditor
                ? (src) => {
                    onClose();
                    onDuplicateInEditor(src);
                  }
                : undefined
            }
          />
        </>
      )}
    </>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
