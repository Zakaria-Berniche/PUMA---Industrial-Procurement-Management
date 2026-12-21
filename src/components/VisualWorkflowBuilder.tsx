import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store/useStore';
import { WorkflowTemplate, WorkflowTemplateStep, FunctionalBlock, ObjectiveType, Role } from '../types';
import {
  X,
  Trash2,
  ChevronRight,
  AlertTriangle,
  ShieldCheck,
  Clock,
  Zap,
  Layout,
  Settings,
  Search,
  Send,
  BarChart2,
  MessageSquare,
  CheckCircle,
  FileText,
  Truck,
  Package,
  PlayCircle,
  Save,
  MousePointer2,
  ShieldAlert,
  PenTool,
  Database
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { lintWorkflow } from '../utils/workflowLinter';

interface VisualWorkflowBuilderProps {
  isOpen: boolean;
  onClose: () => void;
  templateToEdit?: WorkflowTemplate | null;
}

const ICON_MAP: Record<string, React.ElementType> = {
  Search,
  Send,
  BarChart2,
  MessageSquare,
  CheckCircle,
  FileText,
  Truck,
  Package,
  ShieldCheck,
  ShieldAlert,
  PenTool,
  Database
};

export function VisualWorkflowBuilder({ isOpen, onClose, templateToEdit }: VisualWorkflowBuilderProps) {
  const { functionalBlocks, addWorkflowTemplate, updateWorkflowTemplate } = useStore();

  const [name, setName] = useState(templateToEdit?.name || '');
  const [description, setDescription] = useState(templateToEdit?.description || '');
  const [type, setType] = useState<ObjectiveType>(templateToEdit?.type || 'Achat Standard');
  const [steps, setSteps] = useState<WorkflowTemplateStep[]>(templateToEdit?.steps || []);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [blockToConfigure, setBlockToConfigure] = useState<FunctionalBlock | null>(null);
  const [selectedTaskIndices, setSelectedTaskIndices] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (blockToConfigure) setBlockToConfigure(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, blockToConfigure, onClose]);

  const metrics = useMemo(() => {
    const totalSla = steps.reduce((acc, s) => acc + (s.slaHours || 0), 0);
    const validations = steps.filter((s) => s.isValidationRequired).length;

    let complexity: 'Simple' | 'Moyen' | 'Complexe' = 'Simple';
    if (steps.length > 8 || validations > 3) complexity = 'Complexe';
    else if (steps.length > 4 || validations > 1) complexity = 'Moyen';

    const lintIssues = lintWorkflow({
      id: '',
      name,
      description,
      type,
      steps,
      complexity
    });

    return { totalSla, validations, complexity, lintIssues };
  }, [steps, name, description, type]);

  const errorCount = metrics.lintIssues.filter((i) => i.type === 'error').length;
  const warningCount = metrics.lintIssues.filter((i) => i.type === 'warning').length;

  if (!isOpen) return null;

  const handleAddBlockClick = (block: FunctionalBlock) => {
    setBlockToConfigure(block);
    setSelectedTaskIndices(new Set(block.defaultTasks.map((_, i) => i)));
  };

  const confirmAddBlock = () => {
    if (!blockToConfigure) return;

    const tasksToAdd = blockToConfigure.defaultTasks.filter((_, i) => selectedTaskIndices.has(i));
    const newSteps: WorkflowTemplateStep[] = tasksToAdd.map((task, idx) => ({
      id: `step_${Date.now()}_${idx}`,
      title: task.title || blockToConfigure.name,
      type: blockToConfigure.type,
      isValidationRequired: task.isValidationRequired || false,
      isMandatory: task.isMandatory || true,
      slaHours: task.slaHours || 24,
      order: steps.length + idx + 1,
      microSteps: []
    }));

    setSteps([...steps, ...newSteps]);
    setBlockToConfigure(null);
    setSelectedTaskIndices(new Set());
  };

  const handleRemoveStep = (id: string) => {
    setSteps(steps.filter((s) => s.id !== id).map((s, i) => ({ ...s, order: i + 1 })));
    if (selectedStepId === id) setSelectedStepId(null);
  };

  const handleSave = () => {
    const template: WorkflowTemplate = {
      id: templateToEdit?.id || `wt_${Date.now()}`,
      name,
      description,
      type,
      steps,
      complexity: metrics.complexity,
      estimatedTotalSlaHours: metrics.totalSla,
      updatedAt: new Date().toISOString(),
      version: (templateToEdit?.version || 0) + 1
    };

    if (templateToEdit) updateWorkflowTemplate(template);
    else addWorkflowTemplate(template);

    onClose();
  };

  const selectedStep = steps.find((s) => s.id === selectedStepId);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Éditeur visuel de workflow"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-md animate-in fade-in duration-200 sm:p-6 dark:bg-black/70"
    >
      <div className="liquid-glass-strong flex h-full w-full max-w-[1520px] flex-col overflow-hidden rounded-3xl">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--surface-hairline)] px-6 py-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Layout className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-slate-50">Éditeur de Workflow</h1>
              <p className="text-xs text-slate-400">Conception visuelle des procédures multi-sites</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                errorCount > 0
                  ? 'border-red-500/35 bg-red-500/10 text-red-600 dark:text-red-400'
                  : warningCount > 0
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {errorCount > 0 ? `${errorCount} erreurs` : warningCount > 0 ? `${warningCount} alertes` : 'Conforme'}
              </span>
            </div>

            <div className="liquid-surface flex items-center gap-2.5 rounded-xl px-3.5 py-2">
              <Badge
                variant={
                  metrics.complexity === 'Simple' ? 'success' : metrics.complexity === 'Moyen' ? 'warning' : 'destructive'
                }
              >
                {metrics.complexity}
              </Badge>
              <span className="h-4 w-px bg-[var(--surface-hairline)]" />
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-200 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {metrics.totalSla}h SLA
              </span>
            </div>

            <button
              type="button"
              title="Fermer l'éditeur (Échap)"
              aria-label="Fermer l'éditeur de workflow"
              onClick={onClose}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-50"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
          {/* Left Panel: Library */}
          <aside className="hidden w-72 shrink-0 overflow-y-auto border-r border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-5 custom-scrollbar md:block">
            <h2 className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Zap className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Bibliothèque de blocs
            </h2>
            <div className="space-y-2.5">
              {functionalBlocks.map((block) => {
                const Icon = ICON_MAP[block.icon] || Layout;
                return (
                  <button
                    key={block.id}
                    type="button"
                    title={`Ajouter le bloc ${block.name}`}
                    onClick={() => handleAddBlockClick(block)}
                    className="liquid-glass group w-full cursor-pointer rounded-2xl p-3.5 text-left transition-all hover:border-emerald-500/40"
                  >
                    <div className="mb-1.5 flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-slate-400 transition-colors group-hover:bg-emerald-500/12 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <span className="text-sm font-semibold text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                        {block.name}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400">{block.description}</p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Central Panel: Canvas */}
          <main className="relative flex-1 overflow-y-auto p-6 custom-scrollbar">
            <div className="mx-auto max-w-3xl space-y-6 pb-16">
              {/* Workflow Info Section */}
              <div className="liquid-glass space-y-4 rounded-2xl p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="wf-name" className="text-xs font-semibold text-slate-300">
                      Nom du processus
                    </label>
                    <input
                      id="wf-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Ex. Achat CAPEX Industriel"
                      className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="wf-type" className="text-xs font-semibold text-slate-300">
                      Type d’opération
                    </label>
                    <select
                      id="wf-type"
                      value={type}
                      onChange={(e) => setType(e.target.value as ObjectiveType)}
                      className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
                    >
                      <option value="Achat Standard">Achat Standard</option>
                      <option value="Achat Urgent">Achat Urgent</option>
                      <option value="Achat Stratégique">Achat Stratégique</option>
                      <option value="Achat Projet">Achat Projet</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="wf-desc" className="text-xs font-semibold text-slate-300">
                    Description stratégique
                  </label>
                  <textarea
                    id="wf-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows={2}
                    className="liquid-input w-full resize-none rounded-xl px-3.5 py-2.5 text-sm placeholder:text-slate-400"
                    placeholder="Quels sont les enjeux de ce processus ?"
                  />
                </div>
              </div>

              {/* Steps Visual Chain */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <PlayCircle className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Séquence opérationnelle
                  </span>
                </div>

                <AnimatePresence mode="popLayout">
                  {steps.map((step, idx) => (
                    <motion.div
                      key={step.id}
                      layout
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -16 }}
                      onClick={() => setSelectedStepId(step.id)}
                      className={`liquid-glass group relative flex cursor-pointer items-center gap-4 rounded-2xl p-4 transition-all ${
                        selectedStepId === step.id
                          ? 'border-emerald-500/60 ring-2 ring-emerald-500/20'
                          : 'hover:border-[var(--surface-hairline-strong)]'
                      }`}
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-xs font-bold text-slate-300 tabular-nums">
                        {idx + 1}
                      </div>

                      <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-semibold text-slate-50">{step.title}</h3>
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <Badge variant={step.customType ? 'success' : 'secondary'} className="text-[10px]">
                              {step.customType || step.type}
                            </Badge>
                            <span className="flex items-center gap-1 text-xs text-slate-400 tabular-nums">
                              <Clock className="h-3 w-3" aria-hidden="true" /> {step.slaHours}h
                            </span>
                            {step.isValidationRequired && <Badge variant="default">Validation</Badge>}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            title="Supprimer cette étape"
                            aria-label={`Supprimer l'étape ${step.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveStep(step.id);
                            }}
                            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-slate-400 opacity-0 transition-all hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>

                {steps.length === 0 && (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-16 text-center">
                    <MousePointer2 className="mb-3 h-8 w-8 text-slate-400" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-300">
                      Cliquez sur un bloc dans la bibliothèque pour construire le workflow
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Smart Injector Overlay */}
            <AnimatePresence>
              {blockToConfigure && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 p-6 backdrop-blur-md dark:bg-black/65"
                >
                  <div className="liquid-glass-strong flex w-full max-w-xl flex-col overflow-hidden rounded-3xl">
                    <div className="flex items-center justify-between border-b border-[var(--surface-hairline)] p-5">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                          {React.createElement(ICON_MAP[blockToConfigure.icon] || Layout, { className: 'h-5 w-5' })}
                        </div>
                        <div>
                          <h3 className="text-base font-semibold text-slate-50">Ajouter : {blockToConfigure.name}</h3>
                          <p className="text-xs text-slate-400">Sélectionnez les étapes à inclure</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        title="Fermer"
                        onClick={() => setBlockToConfigure(null)}
                        className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
                      >
                        <X className="h-5 w-5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="max-h-[50vh] space-y-2.5 overflow-y-auto p-5 custom-scrollbar">
                      {blockToConfigure.defaultTasks.map((task, idx) => {
                        const checked = selectedTaskIndices.has(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              const next = new Set(selectedTaskIndices);
                              if (next.has(idx)) next.delete(idx);
                              else next.add(idx);
                              setSelectedTaskIndices(next);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between rounded-2xl border p-4 text-left transition-all ${
                              checked
                                ? 'border-emerald-500/35 bg-emerald-500/[0.08]'
                                : 'liquid-surface opacity-65'
                            }`}
                          >
                            <div className="flex items-center gap-3">
                              <span
                                className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                                  checked ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-[var(--surface-hairline-strong)]'
                                }`}
                              >
                                {checked && <CheckCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                              </span>
                              <div>
                                <p className="text-sm font-medium text-slate-50">{task.title}</p>
                                <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-400">
                                  <span className="flex items-center gap-1 tabular-nums">
                                    <Clock className="h-3 w-3" aria-hidden="true" /> {task.slaHours}h
                                  </span>
                                  {task.isValidationRequired && (
                                    <span className="text-blue-600 dark:text-blue-400">Validation requise</span>
                                  )}
                                </div>
                              </div>
                            </div>
                            {task.isMandatory && <Badge variant="warning">Critique</Badge>}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-5">
                      <span className="text-xs text-slate-400 tabular-nums">
                        <strong className="text-slate-100">{selectedTaskIndices.size}</strong> /{' '}
                        {blockToConfigure.defaultTasks.length} sélectionnées
                      </span>
                      <div className="flex items-center gap-2.5">
                        <Button type="button" variant="ghost" onClick={() => setBlockToConfigure(null)}>
                          Annuler
                        </Button>
                        <Button type="button" onClick={confirmAddBlock} disabled={selectedTaskIndices.size === 0}>
                          Injecter la sélection
                        </Button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          {/* Right Panel: Inspector & Linter */}
          <aside className="hidden w-80 shrink-0 flex-col overflow-hidden border-l border-[var(--surface-hairline)] bg-[var(--surface-subtle)] lg:flex">
            <div className="flex-1 space-y-6 overflow-y-auto p-6 custom-scrollbar">
              {selectedStep ? (
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <Settings className="h-3.5 w-3.5" aria-hidden="true" /> Paramètres de l’étape
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSelectedStepId(null)}
                      className="cursor-pointer text-xs text-slate-400 hover:text-slate-100"
                    >
                      Fermer
                    </button>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <label htmlFor="step-title" className="text-xs font-semibold text-slate-300">
                        Titre
                      </label>
                      <input
                        id="step-title"
                        type="text"
                        value={selectedStep.title}
                        onChange={(e) =>
                          setSteps(steps.map((s) => (s.id === selectedStep.id ? { ...s, title: e.target.value } : s)))
                        }
                        className="liquid-input min-h-[40px] w-full rounded-xl px-3 text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label htmlFor="step-sla" className="text-xs font-semibold text-slate-300">
                          SLA (h)
                        </label>
                        <input
                          id="step-sla"
                          type="number"
                          value={selectedStep.slaHours}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) =>
                                s.id === selectedStep.id ? { ...s, slaHours: parseInt(e.target.value, 10) || 0 } : s
                              )
                            )
                          }
                          className="liquid-input min-h-[40px] w-full rounded-xl px-3 text-sm tabular-nums"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="step-role" className="text-xs font-semibold text-slate-300">
                          Rôle
                        </label>
                        <select
                          id="step-role"
                          value={selectedStep.role}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) => (s.id === selectedStep.id ? { ...s, role: e.target.value as Role } : s))
                            )
                          }
                          className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-2.5 text-xs"
                        >
                          <option value="Collaborateur">Collaborateur</option>
                          <option value="Responsable Local">Responsable Local</option>
                          <option value="Responsable Global">Responsable Global</option>
                          <option value="Admin">Admin</option>
                        </select>
                      </div>
                    </div>

                    <div className="liquid-glass space-y-3 rounded-2xl p-4">
                      <label className="flex cursor-pointer items-center justify-between gap-3">
                        <div>
                          <span className="block text-xs font-semibold text-slate-100">Validation requise</span>
                          <span className="text-[11px] text-slate-400">Approbation hiérarchique</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={selectedStep.isValidationRequired}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) =>
                                s.id === selectedStep.id ? { ...s, isValidationRequired: e.target.checked } : s
                              )
                            )
                          }
                          className="h-4 w-4 accent-emerald-600"
                        />
                      </label>

                      <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--surface-hairline)] pt-3">
                        <div>
                          <span className="block text-xs font-semibold text-slate-100">Étape critique</span>
                          <span className="text-[11px] text-slate-400">Surveillance SLA accrue</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={selectedStep.isCritical}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) => (s.id === selectedStep.id ? { ...s, isCritical: e.target.checked } : s))
                            )
                          }
                          className="h-4 w-4 accent-red-600"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Rapport de conformité
                  </h2>

                  {metrics.lintIssues.length > 0 ? (
                    <div className="space-y-3">
                      {metrics.lintIssues.map((issue) => (
                        <div
                          key={issue.id}
                          className={`rounded-2xl border p-3.5 ${
                            issue.type === 'error'
                              ? 'border-red-500/30 bg-red-500/[0.07]'
                              : issue.type === 'warning'
                                ? 'border-amber-500/30 bg-amber-500/[0.07]'
                                : 'border-blue-500/30 bg-blue-500/[0.07]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <AlertTriangle
                              className={`mt-0.5 h-4 w-4 shrink-0 ${
                                issue.type === 'error'
                                  ? 'text-red-500'
                                  : issue.type === 'warning'
                                    ? 'text-amber-500'
                                    : 'text-blue-500'
                              }`}
                              aria-hidden="true"
                            />
                            <div>
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                {issue.category}
                              </span>
                              <p className="mt-0.5 text-xs leading-relaxed text-slate-200">{issue.message}</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-6 text-center">
                      <ShieldCheck className="mx-auto mb-2.5 h-8 w-8 text-emerald-500" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">Processus conforme</h3>
                      <p className="mt-1 text-xs text-slate-400">
                        Ce workflow respecte tous les standards industriels configurés.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        </div>

        {/* Footer Actions */}
        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-6 py-4">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-slate-400">Estimation de charge</span>
            <span
              className={`text-sm font-semibold ${
                metrics.complexity === 'Simple'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : metrics.complexity === 'Moyen'
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-red-600 dark:text-red-400'
              }`}
            >
              {metrics.complexity === 'Simple' ? 'Faible' : metrics.complexity === 'Moyen' ? 'Modérée' : 'Élevée'} (
              {metrics.validations} validations)
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Button type="button" variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={!name || steps.length === 0 || errorCount > 0}
              title={errorCount > 0 ? 'Corrigez les erreurs de conformité pour sauvegarder' : 'Sauvegarder le workflow'}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {errorCount > 0 ? `${errorCount} erreurs de conformité` : 'Sauvegarder le workflow'}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
