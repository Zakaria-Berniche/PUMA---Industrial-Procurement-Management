import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store/useStore';
import {
  Check,
  Calendar,
  Clock,
  FileText,
  History,
  Paperclip,
  Activity,
  UserCheck,
  Upload,
  LayoutGrid,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Lock,
  BarChart3,
  MessageSquare,
  ThumbsUp,
  AlertCircle,
  CheckCircle,
  PauseCircle,
  PlayCircle,
  Briefcase,
  ListChecks,
  Send
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { ObjectiveAttachment, WaitingThirdPartyType } from '../types';
import { generateObjectivePDF } from '../lib/pdfGenerator';
import { GanttChart } from './GanttChart';
import { InfoTooltip } from './ui/InfoTooltip';
import { Drawer } from './ui/Drawer';
import { Button } from './ui/button';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { isObjectiveLaunched, isObjectiveLockedTerminal } from '../lib/workflowStateMachine';
import { evaluateStepSla, resolveObjectiveScope } from '../lib/slaUtils';

interface TaskDetailsModalProps {
  taskId: string | null;
  isOpen: boolean;
  onClose: () => void;
}

type TabType = 'overview' | 'audit' | 'binder' | 'timeline';

export function TaskDetailsModal({ taskId, isOpen, onClose }: TaskDetailsModalProps) {
  const navigate = useNavigate();
  const {
    objectives,
    sites,
    users,
    workflowTemplates,
    currentUser,
    addAttachment,
    addComment,
    toggleMicroStep,
    pauseStepForThirdParty,
    resumeStepFromThirdParty,
    cancelObjective,
    deleteObjective,
    reportConfig,
    companyInfo
  } = useStore();

  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const [uploadingStepId, setUploadingStepId] = useState<string | null>(null);
  const [lastActionedStepId, setLastActionedStepId] = useState<string | null>(null);
  const [pausePickerStepId, setPausePickerStepId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'cancel' | 'delete' | null>(null);
  const [notePromptStep, setNotePromptStep] = useState<{ stepId: string; clearLastActioned: boolean } | null>(null);
  const [newGlobalComment, setNewGlobalComment] = useState('');
  const [nowRefMs] = useState(() => Date.now());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const objective = (objectives || []).find((o) => o.id === taskId);
  const [expandedBlockId, setExpandedBlockId] = useState<string | null>(
    objective?.blocks?.find((b) => b.status === 'Active' || b.status === 'Partial')?.id ||
      objective?.blocks?.[0]?.id ||
      null
  );

  if (!isOpen || !taskId || !objective) return null;

  const isManager =
    currentUser?.role === 'Admin' ||
    currentUser?.role === 'Responsable Global' ||
    currentUser?.role === 'Responsable Local';
  const isAdmin = currentUser?.role === 'Admin';

  const isLaunched = isObjectiveLaunched(objective.status);
  const isTerminalLocked = isObjectiveLockedTerminal(objective.status);

  const site = (sites || []).find((s) => s.id === objective.siteId);
  const assignee = (users || []).find((u) => u.id === objective.assigneeId);
  const manager = (users || []).find((u) => u.id === objective.managerId);
  const objectiveScope = resolveObjectiveScope(objective, workflowTemplates);
  const allComments = objective.comments || [];

  const allTasksFlattened = (objective.blocks || []).flatMap((b) => b.tasks);

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'Urgent':
        return 'destructive' as const;
      case 'Haute':
        return 'warning' as const;
      case 'Normale':
        return 'secondary' as const;
      default:
        return 'outline' as const;
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const newAttachment: Omit<ObjectiveAttachment, 'id'> = {
      name: file.name,
      url: '#',
      type: file.type.split('/')[1]?.toUpperCase() || 'FILE',
      uploadedBy: currentUser?.name || 'Inconnu',
      uploadedAt: new Date().toISOString(),
      size: file.size,
      stepId: uploadingStepId || undefined
    };

    addAttachment(objective.id, newAttachment);
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      size="2xl"
      headerLeft={
        <div
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
            objective.healthStatus === 'Critique'
              ? 'border-red-500/30 bg-red-500/12 text-red-500'
              : objective.healthStatus === 'Attention'
                ? 'border-amber-500/30 bg-amber-500/12 text-amber-500'
                : 'border-emerald-500/30 bg-emerald-500/12 text-emerald-500'
          }`}
        >
          <Activity className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title={objective.title}
      subtitle={
        <span className="inline-flex flex-wrap items-center gap-1.5 pt-1">
          <span className="font-mono text-[11px] text-slate-400">#{objective.id.toUpperCase()}</span>
          <Badge variant="secondary" className="text-[10px]">
            {objectiveScope === 'COMEX'
              ? 'COMEX'
              : objectiveScope === 'TRANSVERSAL'
                ? 'Transversal'
                : 'Achats Locaux'}
          </Badge>
          <Badge variant="outline" className="text-[10px]">
            {objective.type}
          </Badge>
          <Badge variant={objective.status === 'Terminé' ? 'success' : objective.status === 'Bloqué' ? 'destructive' : 'default'}>
            {objective.status}
          </Badge>
          {isLaunched && (
            <Badge
              variant={isTerminalLocked ? 'success' : 'secondary'}
              className="gap-1 text-[10px]"
              title={
                isTerminalLocked
                  ? 'Opération clôturée et verrouillée définitivement'
                  : 'Opération engagée : workflow à sens unique'
              }
            >
              <Lock className="h-2.5 w-2.5" aria-hidden="true" />
              {isTerminalLocked ? 'Verrouillée' : 'Engagée · sens unique'}
            </Badge>
          )}
          <Badge variant={getPriorityColor(objective.priority)}>{objective.priority}</Badge>
        </span>
      }
      headerRight={
        <div className="mr-1 hidden flex-col items-end sm:flex">
          <span className="flex items-center text-[11px] font-medium text-slate-400">
            Risque
            <InfoTooltip
              title="Probabilité de retard"
              definition="Calculé automatiquement selon les délais SLA et la complexité."
              impact="Un score élevé nécessite une surveillance accrue du responsable."
            />
          </span>
          <div className="flex items-center gap-2">
            <span
              className={`text-sm font-semibold tabular-nums ${
                objective.riskScore > 70
                  ? 'text-red-500'
                  : objective.riskScore > 40
                    ? 'text-amber-500'
                    : 'text-emerald-500'
              }`}
            >
              {objective.riskScore}%
            </span>
            <div className="h-1.5 w-14 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
              <motion.div
                className={`h-full rounded-full ${
                  objective.riskScore > 70
                    ? 'bg-red-500'
                    : objective.riskScore > 40
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                animate={{ width: `${objective.riskScore}%` }}
                transition={{ duration: 0.6 }}
              />
            </div>
          </div>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => generateObjectivePDF(objective, site, assignee, manager, users, reportConfig, companyInfo)}
            >
              <FileText className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              Rapport PDF
            </Button>

            {isManager && objective.status !== 'Annulé' && objective.status !== 'Terminé' && (
              <Button
                variant="outline"
                size="sm"
                className="border-amber-500/30 text-amber-600 hover:bg-amber-500/10"
                onClick={() => setConfirmAction('cancel')}
              >
                Annuler l’opération
              </Button>
            )}

            {isAdmin && (
              <Button
                variant="outline"
                size="sm"
                className="border-red-500/30 text-red-600 hover:bg-red-500/10"
                onClick={() => setConfirmAction('delete')}
              >
                Supprimer
              </Button>
            )}
          </div>
        </div>
      }
      bodyClassName="flex flex-col p-0"
    >
      {/* Hidden shared file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        className="hidden"
        title="Sélectionner un fichier"
        aria-label="Sélectionner un fichier"
      />

      {/* Tabs Navigation */}
      <div className="flex shrink-0 overflow-x-auto border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-4 sm:px-6 no-scrollbar">
        {[
          { id: 'overview', label: "Plan d'action", icon: LayoutGrid },
          {
            id: 'audit',
            label: allComments.length > 0 ? `Journal (${allComments.length})` : 'Journal',
            icon: History
          },
          { id: 'binder', label: 'Pièces jointes', icon: Paperclip },
          { id: 'timeline', label: 'Gantt', icon: Calendar }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as TabType)}
            className={`relative flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap px-4 py-3 text-xs font-medium transition-colors ${
              activeTab === tab.id ? 'text-emerald-600' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            <tab.icon className="h-4 w-4" aria-hidden="true" />
            {tab.label}
            {activeTab === tab.id && <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-emerald-500" />}
          </button>
        ))}
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto custom-scrollbar">
        {activeTab === 'overview' && (
          <div className="grid h-full grid-cols-1 divide-y divide-[var(--surface-hairline)] lg:grid-cols-3 lg:divide-x lg:divide-y-0">
            {/* Vertical Timeline */}
            <div className="space-y-6 p-6 lg:col-span-2">
              <div className="flex items-center justify-between">
                <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Clock className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Traitement par blocs
                </h3>
              </div>

              <div className="relative pl-7">
                <div className="absolute bottom-4 left-[13px] top-4 w-0.5 bg-[var(--surface-hairline-strong)]" />
                <motion.div
                  className="absolute left-[13px] top-4 w-0.5 bg-emerald-500"
                  animate={{
                    height: `${Math.round(
                      (objective.workflow.filter((t) => t.status === 'Validé').length / (objective.workflow.length || 1)) *
                        100
                    )}%`
                  }}
                  transition={{ duration: 0.7 }}
                />

                {(objective.blocks || []).map((block, blockIdx) => {
                  const isExpanded = expandedBlockId === block.id;
                  const completedTasks = block.tasks.filter((t) => t.status === 'Validé').length;
                  const totalTasks = block.tasks.length;
                  const isBlockCompleted = completedTasks === totalTasks && totalTasks > 0;
                  const isBlockLocked =
                    blockIdx > 0 && objective.blocks![blockIdx - 1].tasks.some((t) => t.status !== 'Validé');

                  return (
                    <div key={block.id} className={`mb-5 last:mb-0 transition-opacity ${isBlockLocked ? 'opacity-60' : ''}`}>
                      <button
                        type="button"
                        onClick={() => setExpandedBlockId(isExpanded ? null : block.id)}
                        className={`sticky top-0 z-20 mb-3 flex w-full cursor-pointer items-center gap-3.5 rounded-2xl border px-4 py-3 text-left transition-all ${
                          isBlockCompleted
                            ? 'border-emerald-500/30 bg-emerald-500/10'
                            : isExpanded
                              ? 'liquid-glass-strong border-[var(--surface-hairline-strong)]'
                              : 'liquid-surface hover:border-[var(--surface-hairline-strong)]'
                        }`}
                      >
                        <div
                          className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                            isBlockCompleted
                              ? 'bg-emerald-600 text-white'
                              : isBlockLocked
                                ? 'bg-[var(--surface-subtle)] text-slate-400'
                                : 'bg-blue-600 text-white'
                          }`}
                        >
                          {isBlockCompleted ? (
                            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          ) : isBlockLocked ? (
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            blockIdx + 1
                          )}
                        </div>
                        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <h4
                            className={`truncate text-xs font-semibold uppercase tracking-wider ${
                              isBlockCompleted
                                ? 'text-emerald-700'
                                : isExpanded
                                  ? 'text-slate-50'
                                  : 'text-slate-300'
                            }`}
                          >
                            {block.title}
                          </h4>
                          <div className="flex shrink-0 items-center gap-2 text-xs text-slate-400">
                            <span className="tabular-nums">
                              {completedTasks}/{totalTasks}
                            </span>
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>
                        </div>
                      </button>

                      <AnimatePresence>
                        {isExpanded && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.25 }}
                            className="ml-3 space-y-3 overflow-hidden border-l border-[var(--surface-hairline)] pl-4"
                          >
                            {block.tasks.map((step) => {
                              const stepGlobalIdx = allTasksFlattened.findIndex((t) => t.id === step.id);
                              const isActive = objective.workflow.find((t) => t.status !== 'Validé')?.id === step.id;
                              const isDone = step.status === 'Validé';
                              const isPausedThirdParty = step.status === 'En attente tiers';
                              const isPendingValidation = step.status === 'Fait' || step.status === 'Bloqué';
                              const isTaskLocked =
                                stepGlobalIdx > 0 && allTasksFlattened[stepGlobalIdx - 1].status !== 'Validé';
                              const slaEval = evaluateStepSla(step, nowRefMs);
                              const completedMicro = (step.microSteps || []).filter((m) => m.isCompleted).length;
                              const totalMicro = (step.microSteps || []).length;
                              const stepComments = allComments.filter((c) => c.stepId === step.id);

                              const slaPillClass =
                                slaEval.level === 'paused'
                                  ? 'bg-blue-500/14 text-blue-700 border border-blue-500/25'
                                  : slaEval.level === 'red'
                                    ? 'bg-red-500/14 text-red-700 border border-red-500/25'
                                    : slaEval.level === 'orange'
                                      ? 'bg-amber-500/16 text-amber-700 border border-amber-500/30'
                                      : slaEval.level === 'green'
                                        ? 'bg-emerald-500/12 text-emerald-700 border border-emerald-500/25'
                                        : 'bg-[var(--surface-subtle)] text-slate-400 border border-[var(--surface-hairline)]';

                              return (
                                <div key={step.id} className={`relative transition-opacity ${isTaskLocked ? 'opacity-55' : ''}`}>
                                  <span
                                    aria-hidden="true"
                                    className={`absolute -left-[22px] top-5 h-2.5 w-2.5 rounded-full border-2 ${
                                      isDone
                                        ? 'border-emerald-500 bg-emerald-500'
                                        : isPausedThirdParty
                                          ? 'border-blue-500 bg-blue-500'
                                          : isPendingValidation
                                            ? 'border-amber-500 bg-amber-500'
                                            : isActive
                                              ? 'border-blue-500 bg-blue-500'
                                              : 'border-[var(--surface-hairline-strong)] bg-[var(--card)]'
                                    }`}
                                  />

                                  <div
                                    className={`rounded-2xl border p-4 transition-all ${
                                      isPausedThirdParty
                                        ? 'border-blue-500/35 bg-blue-500/[0.06]'
                                        : isPendingValidation
                                          ? 'border-amber-500/40 bg-amber-500/[0.06]'
                                          : isActive
                                            ? 'border-blue-500/35 bg-blue-500/[0.05]'
                                            : isDone
                                              ? 'border-emerald-500/20 bg-emerald-500/[0.04]'
                                              : 'liquid-surface'
                                    }`}
                                  >
                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                      <div className="min-w-0 flex-1">
                                        <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                                          <Badge variant="secondary" className="text-[10px]">
                                            {step.category || step.type}
                                          </Badge>
                                          {step.serviceRole && (
                                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                                              <Briefcase className="h-2.5 w-2.5" aria-hidden="true" />
                                              {step.serviceRole}
                                            </span>
                                          )}
                                          {step.customType && (
                                            <Badge variant="outline" className="text-[10px]">
                                              {step.customType}
                                            </Badge>
                                          )}
                                          {isActive && !isPausedThirdParty && step.status !== 'Fait' && step.status !== 'Bloqué' && (
                                            <Badge variant="default" className="text-[10px]">
                                              Actif
                                            </Badge>
                                          )}
                                          {isPausedThirdParty && (
                                            <Badge variant="default" className="gap-1 text-[10px]">
                                              <PauseCircle className="h-3 w-3" aria-hidden="true" />
                                              En attente tiers ({step.waitingThirdParty || 'Externe'})
                                            </Badge>
                                          )}
                                          {step.status === 'Fait' && (
                                            <Badge variant="warning" className="text-[10px]">
                                              En revue
                                            </Badge>
                                          )}
                                          {step.status === 'Bloqué' && (
                                            <Badge variant="destructive" className="text-[10px]">
                                              Bloqué
                                            </Badge>
                                          )}
                                        </div>
                                        <h4 className={`text-sm font-semibold ${isDone ? 'text-slate-400 line-through' : 'text-slate-50'}`}>
                                          {step.title}
                                        </h4>
                                        {/* Real-time SLA Indicator + Computed Unit Due Date */}
                                        {!isDone && (
                                          <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] tabular-nums">
                                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${slaPillClass}`}>
                                              {slaEval.level === 'paused' ? (
                                                <PauseCircle className="h-3 w-3" aria-hidden="true" />
                                              ) : (
                                                <Clock className="h-3 w-3" aria-hidden="true" />
                                              )}
                                              {slaEval.label}
                                            </span>
                                            {step.dueDate && (
                                              <span className="text-slate-400">
                                                Échéance : {format(new Date(step.dueDate), 'dd MMM · HH:mm', { locale: fr })}
                                              </span>
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      <div className="flex items-center gap-2">
                                        {isDone ? (
                                          <span
                                            title="Étape validée et verrouillée"
                                            className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                                          >
                                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                            Validée
                                          </span>
                                        ) : isTaskLocked || isTerminalLocked ? (
                                          <div className="rounded-lg border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-1.5 text-slate-400">
                                            <Lock className="h-4 w-4" aria-hidden="true" />
                                          </div>
                                        ) : (
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            {isPausedThirdParty ? (
                                              <>
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  onClick={() => resumeStepFromThirdParty(objective.id, step.id)}
                                                >
                                                  <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" /> Reprendre SLA
                                                </Button>
                                                <Button
                                                  type="button"
                                                  variant="outline"
                                                  size="sm"
                                                  className="border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                                                  onClick={() => {
                                                    useStore.getState().updateWorkflowStep(objective.id, step.id, { status: 'Fait' });
                                                    setLastActionedStepId(step.id);
                                                  }}
                                                >
                                                  <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /> Fait
                                                </Button>
                                              </>
                                            ) : (
                                              (!isManager || step.status === 'Non démarré' || step.status === 'En traitement') &&
                                              step.status !== 'Fait' &&
                                              step.status !== 'Bloqué' && (
                                                <>
                                                  {step.type === 'Analyse' && (
                                                    <Button
                                                      type="button"
                                                      variant="outline"
                                                      size="sm"
                                                      onClick={() => {
                                                        onClose();
                                                        navigate(`/analysis?new=true&taskId=${objective.id}&stepId=${step.id}`);
                                                      }}
                                                    >
                                                      <BarChart3 className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" /> Analyser
                                                    </Button>
                                                  )}
                                                  <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-blue-500/30 text-blue-700 hover:bg-blue-500/10"
                                                    onClick={() =>
                                                      setPausePickerStepId((curr) => (curr === step.id ? null : step.id))
                                                    }
                                                    title="Suspendre le chrono SLA en attente d'un tiers externe (Banque / Douane / Fournisseur)"
                                                  >
                                                    <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" /> Attente tiers
                                                  </Button>
                                                  <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                                                    onClick={() => {
                                                      setPausePickerStepId(null);
                                                      useStore.getState().updateWorkflowStep(objective.id, step.id, { status: 'Fait' });
                                                      setLastActionedStepId(step.id);
                                                    }}
                                                  >
                                                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" /> Fait
                                                  </Button>
                                                  <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="border-red-500/30 text-red-600 hover:bg-red-500/10"
                                                    onClick={() => {
                                                      setPausePickerStepId(null);
                                                      useStore.getState().updateWorkflowStep(objective.id, step.id, { status: 'Bloqué' });
                                                      setLastActionedStepId(step.id);
                                                    }}
                                                  >
                                                    <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" /> Bloqué
                                                  </Button>
                                                </>
                                              )
                                            )}

                                            {isManager && (step.status === 'Fait' || step.status === 'Bloqué') && (
                                              <Button
                                                type="button"
                                                size="sm"
                                                className="bg-blue-600 text-white hover:bg-blue-500"
                                                onClick={() =>
                                                  useStore.getState().updateWorkflowStep(objective.id, step.id, {
                                                    status: 'Validé',
                                                    completedAt: new Date().toISOString()
                                                  })
                                                }
                                              >
                                                <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" /> Valider
                                              </Button>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    {/* Third-Party Wait Selector (Suspends SLA Clock for Banque / Douane / Fournisseur) */}
                                    {pausePickerStepId === step.id && !isPausedThirdParty && !isDone && (
                                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/25 bg-blue-500/[0.07] p-3">
                                        <span className="text-xs font-semibold text-blue-700">
                                          Suspendre le décompte SLA — En attente de :
                                        </span>
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          {(['Banque', 'Douane', 'Fournisseur'] as WaitingThirdPartyType[]).map((party) => (
                                            <Button
                                              key={party}
                                              type="button"
                                              size="sm"
                                              variant="outline"
                                              onClick={() => {
                                                pauseStepForThirdParty(objective.id, step.id, party);
                                                setPausePickerStepId(null);
                                              }}
                                            >
                                              {party}
                                            </Button>
                                          ))}
                                        </div>
                                      </div>
                                    )}

                                    <AnimatePresence>
                                      {lastActionedStepId === step.id && (
                                        <motion.div
                                          initial={{ opacity: 0, y: -6 }}
                                          animate={{ opacity: 1, y: 0 }}
                                          className="mt-3 rounded-xl border border-blue-500/25 bg-blue-500/[0.07] p-3"
                                        >
                                          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-blue-600">
                                            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                                            {step.requireNote || step.requirePhoto
                                              ? 'Justificatifs obligatoires'
                                              : 'Action enregistrée — ajouter un justificatif ?'}
                                          </p>
                                          <div className="flex flex-wrap gap-2">
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant={step.requireNote ? 'default' : 'outline'}
                                              onClick={() =>
                                                setNotePromptStep({ stepId: step.id, clearLastActioned: !step.requirePhoto })
                                              }
                                            >
                                              + Note {step.requireNote && '(Requis)'}
                                            </Button>
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant={step.requirePhoto ? 'default' : 'outline'}
                                              onClick={() => {
                                                setUploadingStepId(step.id);
                                                fileInputRef.current?.click();
                                                if (!step.requireNote) setLastActionedStepId(null);
                                              }}
                                            >
                                              + Photo {step.requirePhoto && '(Requis)'}
                                            </Button>
                                            {!step.requireNote && !step.requirePhoto && (
                                              <Button
                                                type="button"
                                                size="sm"
                                                variant="ghost"
                                                onClick={() => setLastActionedStepId(null)}
                                              >
                                                Passer
                                              </Button>
                                            )}
                                          </div>
                                        </motion.div>
                                      )}
                                    </AnimatePresence>

                                    {isManager && (step.status === 'Fait' || step.status === 'Bloqué') && (
                                      <div className="mt-3 space-y-1.5">
                                        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                                          <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /> Remarque responsable
                                        </span>
                                        <textarea
                                          placeholder="Ajouter une consigne ou un commentaire de revue…"
                                          className="liquid-input min-h-[60px] w-full rounded-xl p-2.5 text-xs placeholder:text-slate-400"
                                          onBlur={(e) => {
                                            if (e.target.value.trim()) {
                                              addComment(objective.id, `[REMARQUE RESPONSABLE] ${e.target.value.trim()}`, step.id);
                                              e.target.value = '';
                                            }
                                          }}
                                        />
                                      </div>
                                    )}

                                    {(step.microSteps || []).length > 0 && (
                                      <div
                                        className={`mt-3 space-y-2 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-3 ${
                                          isTaskLocked || isDone || isTerminalLocked ? 'pointer-events-none opacity-55' : ''
                                        }`}
                                      >
                                        <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-400 tabular-nums">
                                          <span className="inline-flex items-center gap-1.5">
                                            <ListChecks className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                                            Checklist opérationnelle
                                          </span>
                                          <span>
                                            {completedMicro}/{totalMicro}
                                          </span>
                                        </div>
                                        {(step.microSteps || []).map((ms) => (
                                          <button
                                            key={ms.id}
                                            type="button"
                                            disabled={isTaskLocked}
                                            className="flex w-full cursor-pointer items-center gap-2.5 text-left"
                                            onClick={() => !isTaskLocked && toggleMicroStep(objective.id, step.id, ms.id)}
                                          >
                                            <span
                                              className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                                                ms.isCompleted
                                                  ? 'border-emerald-500 bg-emerald-500 text-white'
                                                  : 'border-[var(--surface-hairline-strong)]'
                                              }`}
                                            >
                                              {ms.isCompleted && <Check className="h-3 w-3" aria-hidden="true" />}
                                            </span>
                                            <span
                                              className={`text-xs font-medium ${
                                                ms.isCompleted ? 'text-slate-400 line-through' : 'text-slate-200'
                                              }`}
                                            >
                                              {ms.title}
                                            </span>
                                          </button>
                                        ))}
                                      </div>
                                    )}

                                    {stepComments.length > 0 && (
                                      <div className="mt-3 space-y-2 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)] p-3">
                                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400">
                                          <MessageSquare className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                                          Notes d’étape ({stepComments.length})
                                        </div>
                                        <div className="space-y-2">
                                          {stepComments.map((comment) => {
                                            const authorName =
                                              (users || []).find((u) => u.id === comment.userId)?.name || 'Utilisateur';
                                            return (
                                              <div
                                                key={comment.id}
                                                className="rounded-lg bg-[var(--surface-subtle)] px-2.5 py-2 text-xs"
                                              >
                                                <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                                  <span className="font-semibold text-slate-200">{authorName}</span>
                                                  <span className="font-mono tabular-nums">
                                                    {format(new Date(comment.createdAt), 'dd/MM HH:mm')}
                                                  </span>
                                                </div>
                                                <p className="mt-1 whitespace-pre-wrap text-slate-300">{comment.content}</p>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}

                                    <div className="mt-3.5 flex items-center justify-between border-t border-[var(--surface-hairline)] pt-3">
                                      <div className={`flex items-center gap-3 ${isTaskLocked ? 'pointer-events-none opacity-50' : ''}`}>
                                        <button
                                          type="button"
                                          disabled={isTaskLocked}
                                          onClick={() => setNotePromptStep({ stepId: step.id, clearLastActioned: false })}
                                          className="cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-blue-500 disabled:cursor-not-allowed"
                                        >
                                          + Note
                                        </button>
                                        <button
                                          type="button"
                                          disabled={isTaskLocked}
                                          onClick={() => {
                                            setUploadingStepId(step.id);
                                            fileInputRef.current?.click();
                                          }}
                                          className="cursor-pointer text-xs font-medium text-slate-400 transition-colors hover:text-emerald-500 disabled:cursor-not-allowed"
                                        >
                                          + Photo
                                        </button>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <Avatar className="h-5 w-5 border border-[var(--surface-hairline)]">
                                          <AvatarImage src={users.find((u) => u.id === step.assigneeId)?.avatar} />
                                          <AvatarFallback className="text-[9px]">?</AvatarFallback>
                                        </Avatar>
                                        <span className="text-xs font-medium text-slate-400">
                                          {users.find((u) => u.id === step.assigneeId)?.name.split(' ')[0]}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sidebar Info */}
            <div className="space-y-6 bg-[var(--surface-subtle)] p-6">
              <div className="space-y-3">
                <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <UserCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Responsabilités
                </h4>
                <div className="liquid-glass flex items-center gap-3 rounded-xl p-3">
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={manager?.avatar} />
                    <AvatarFallback>{manager?.name?.charAt(0) || 'M'}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-slate-400">Donneur d’ordre</p>
                    <p className="truncate text-sm font-semibold text-slate-50">{manager?.name || 'Non assigné'}</p>
                  </div>
                </div>
                <div className="liquid-glass flex items-center gap-3 rounded-xl border-emerald-500/25 p-3">
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={assignee?.avatar} />
                    <AvatarFallback>{assignee?.name?.charAt(0) || 'R'}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-emerald-600">Porteur</p>
                    <p className="truncate text-sm font-semibold text-slate-50">{assignee?.name || 'Non assigné'}</p>
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--surface-hairline)] pt-5">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">Dates clés</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="liquid-glass rounded-xl p-3">
                    <p className="text-[11px] text-slate-400">Début</p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-100 tabular-nums">
                      {format(new Date(objective.startDate), 'dd MMM yyyy')}
                    </p>
                  </div>
                  <div className="liquid-glass rounded-xl p-3">
                    <p className="text-[11px] text-slate-400">Échéance</p>
                    <p
                      className={`mt-0.5 text-xs font-semibold tabular-nums ${
                        new Date(objective.dueDate).getTime() < nowRefMs && objective.status !== 'Terminé'
                          ? 'text-red-500'
                          : 'text-emerald-600'
                      }`}
                    >
                      {format(new Date(objective.dueDate), 'dd MMM yyyy')}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'audit' && (
          <div className="space-y-6 p-6">
            {/* Global Discussions & Step Notes */}
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <MessageSquare className="h-4 w-4 text-blue-500" aria-hidden="true" /> Discussions & notes (
                {allComments.length})
              </h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const trimmed = newGlobalComment.trim();
                  if (!trimmed) return;
                  addComment(objective.id, trimmed);
                  setNewGlobalComment('');
                }}
                className="flex flex-col gap-2 sm:flex-row"
              >
                <input
                  type="text"
                  value={newGlobalComment}
                  onChange={(e) => setNewGlobalComment(e.target.value)}
                  placeholder="Ajouter un commentaire ou une consigne sur cette opération…"
                  aria-label="Nouveau commentaire"
                  className="liquid-input h-10 flex-1 rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                />
                <Button type="submit" size="sm" disabled={!newGlobalComment.trim()} className="h-10 shrink-0">
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  Publier
                </Button>
              </form>

              {allComments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-6 text-center text-xs text-slate-400">
                  Aucune note ou discussion enregistrée pour le moment.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {[...allComments]
                    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
                    .map((comment) => {
                      const linkedStep = comment.stepId
                        ? allTasksFlattened.find((t) => t.id === comment.stepId)
                        : null;
                      const authorName =
                        (users || []).find((u) => u.id === comment.userId)?.name || 'Utilisateur';
                      return (
                        <div key={comment.id} className="liquid-surface rounded-2xl p-3.5">
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <span className="text-xs font-semibold text-slate-50">{authorName}</span>
                            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {format(new Date(comment.createdAt), 'dd/MM HH:mm')}
                            </span>
                            {linkedStep && (
                              <Badge variant="secondary" className="text-[10px]">
                                Étape : {linkedStep.title}
                              </Badge>
                            )}
                          </div>
                          <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                            {comment.content}
                          </p>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Activity Audit Trail */}
            <div className="space-y-3 border-t border-[var(--surface-hairline)] pt-5">
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <History className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Journal d’activité
              </h3>
              {(objective.auditLog || []).length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-10 text-center text-sm text-slate-400">
                  Aucun événement enregistré pour le moment.
                </div>
              ) : (
                (objective.auditLog || []).map((log) => (
                  <div key={log.id} className="liquid-surface flex gap-3.5 rounded-2xl p-4">
                    <Activity className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-50">{log.userName}</span>
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                          {format(new Date(log.timestamp), 'dd/MM HH:mm')}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {log.action}
                        </Badge>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300">{log.details}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === 'binder' && (
          <div className="p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                <Paperclip className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Pièces jointes
              </h3>
              <Button type="button" size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-4 w-4" aria-hidden="true" /> Ajouter un fichier
              </Button>
            </div>
            {(objective.attachments || []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-12 text-center text-sm text-slate-400">
                Aucune pièce jointe associée à cette opération.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {(objective.attachments || []).map((file) => (
                  <div
                    key={file.id}
                    className="liquid-surface flex items-center gap-3.5 rounded-2xl p-4 transition-colors hover:border-emerald-500/35"
                  >
                    <div className="flex h-11 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-glass-strong)] text-slate-400">
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-100">{file.name}</p>
                      <p className="mt-1 text-[11px] text-slate-400 tabular-nums">
                        {file.type} · {(file.size / 1024).toFixed(0)} Ko
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'timeline' && (
          <div className="h-full p-6">
            <GanttChart blocks={objective.blocks} startDate={objective.startDate} dueDate={objective.dueDate} />
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmAction === 'cancel'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          cancelObjective(objective.id);
          onClose();
        }}
        title="Annuler cette opération ?"
        description="Le statut passera à Annulé et les intervenants seront notifiés."
        variant="warning"
        requireCheckboxLabel="Je confirme l’annulation de cette opération."
        confirmLabel="Confirmer l'annulation"
      />
      <ConfirmDialog
        isOpen={confirmAction === 'delete'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          deleteObjective(objective.id);
          onClose();
        }}
        title="Supprimer définitivement cette opération ?"
        description="Cette action est irréversible et sera enregistrée dans le journal d'audit sécurité."
        variant="destructive"
        confirmTextMatch={objective.title}
        confirmLabel="Supprimer définitivement"
      />
      <ConfirmDialog
        isOpen={!!notePromptStep}
        onClose={() => setNotePromptStep(null)}
        onConfirm={(note) => {
          if (notePromptStep && note) {
            addComment(objective.id, note, notePromptStep.stepId);
            if (notePromptStep.clearLastActioned) setLastActionedStepId(null);
          }
        }}
        title="Ajouter une note d'étape"
        inputLabel="Commentaire"
        inputPlaceholder="Saisissez votre observation…"
        requireInput
        confirmLabel="Enregistrer la note"
      />
    </Drawer>
  );
}
