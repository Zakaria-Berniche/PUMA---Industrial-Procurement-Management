import React, { useState, useMemo } from 'react';
import { useStore } from '../store/useStore';
import {
  WorkflowTemplate,
  WorkflowTemplateStep,
  WorkflowScope,
  FunctionalBlock,
  ObjectiveType,
  OperationalUnitType,
  CanonicalUnitCategory,
  Role
} from '../types';
import {
  X,
  Trash2,
  ChevronRight,
  ChevronUp,
  ChevronDown,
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
  Database,
  Link2
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Modal } from './ui/Modal';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { lintWorkflow } from '../utils/workflowLinter';
import { normalizeDescription, normalizeShortText } from '../lib/textNormalization';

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

const CANONICAL_STEP_CATEGORIES: CanonicalUnitCategory[] = [
  'Demande',
  'Approbation',
  'Sourcing',
  'Décision',
  'Contractualisation',
  'Conformité',
  'Logistique',
  'Finance',
  'Clôture'
];

const OPERATIONAL_UNIT_TYPES: OperationalUnitType[] = [
  'Analyse',
  'Consultation',
  'Négociation',
  'Validation',
  'Contrôle',
  'Logistique',
  'Finance',
  'Administratif'
];

export function VisualWorkflowBuilder({ isOpen, onClose, templateToEdit }: VisualWorkflowBuilderProps) {
  const { functionalBlocks, objectives, addWorkflowTemplate, updateWorkflowTemplate, showToast } = useStore();

  const [name, setName] = useState(templateToEdit?.name || '');
  const [code, setCode] = useState(templateToEdit?.code || '');
  const [scope, setScope] = useState<WorkflowScope>(templateToEdit?.scope || 'ACHATS LOCAUX');
  const [description, setDescription] = useState(templateToEdit?.description || '');
  const [type, setType] = useState<ObjectiveType>(templateToEdit?.type || 'Achat Standard');
  const [steps, setSteps] = useState<WorkflowTemplateStep[]>(templateToEdit?.steps || []);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [blockToConfigure, setBlockToConfigure] = useState<FunctionalBlock | null>(null);
  const [selectedTaskIndices, setSelectedTaskIndices] = useState<Set<number>>(new Set());
  const [confirmInUseSaveOpen, setConfirmInUseSaveOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const inUseStats = useMemo(() => {
    if (!templateToEdit) return { total: 0, active: 0 };
    const matched = (objectives || []).filter((o) => o.workflowTemplateId === templateToEdit.id);
    return {
      total: matched.length,
      active: matched.filter((o) => o.status !== 'Terminé' && o.status !== 'Annulé').length
    };
  }, [objectives, templateToEdit]);

  const hasUnsavedChanges = useMemo(() => {
    if (!isOpen) return false;
    if (!templateToEdit) {
      return Boolean(name.trim() || code.trim() || description.trim() || steps.length > 0);
    }
    return (
      name !== templateToEdit.name ||
      code !== (templateToEdit.code || '') ||
      scope !== (templateToEdit.scope || 'ACHATS LOCAUX') ||
      description !== templateToEdit.description ||
      type !== templateToEdit.type ||
      JSON.stringify(steps) !== JSON.stringify(templateToEdit.steps)
    );
  }, [isOpen, templateToEdit, name, code, scope, description, type, steps]);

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

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= steps.length) return;
    const copy = [...steps];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIndex, 0, moved);
    setSteps(copy.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const executeSave = async () => {
    const template: WorkflowTemplate = {
      id: templateToEdit?.id || `wt_${Date.now()}`,
      code: code.trim() || undefined,
      scope,
      name: name.trim(),
      description,
      type,
      steps,
      complexity: metrics.complexity,
      estimatedTotalSlaHours: metrics.totalSla,
      updatedAt: new Date().toISOString(),
      version: (templateToEdit?.version || 0) + 1
    };

    setIsSaving(true);
    const res = templateToEdit
      ? await updateWorkflowTemplate(template)
      : await addWorkflowTemplate(template);
    setIsSaving(false);

    if (!res.ok) {
      showToast({ message: res.error || 'Erreur lors de la sauvegarde du modèle', type: 'error' });
      return;
    }

    showToast({
      message: templateToEdit
        ? `Modèle « ${template.name} » mis à jour (v${template.version})`
        : `Modèle « ${template.name} » créé`,
      type: 'success'
    });
    onClose();
  };

  const handleRequestSave = () => {
    if (templateToEdit && inUseStats.total > 0) {
      setConfirmInUseSaveOpen(true);
      return;
    }
    executeSave();
  };

  const selectedStep = steps.find((s) => s.id === selectedStepId);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="full"
        testId="workflow-builder-modal"
        hasUnsavedChanges={hasUnsavedChanges}
        preventClose={isSaving || Boolean(blockToConfigure)}
        headerLeft={
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Layout className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title={templateToEdit ? `Éditer le modèle — ${templateToEdit.name}` : 'Nouveau modèle de workflow'}
        subtitle="Réglages des Fonctionnalités & Workflows · Conception & règles de transition"
        headerRight={
          <div className="hidden flex-wrap items-center gap-2 md:flex">
            {inUseStats.total > 0 && (
              <span className="inline-flex items-center gap-1 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-xs font-semibold text-amber-700 tabular-nums">
                <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                Utilisé par {inUseStats.total} dossier{inUseStats.total > 1 ? 's' : ''}
              </span>
            )}
            <div
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                errorCount > 0
                  ? 'border-red-500/35 bg-red-500/10 text-red-600'
                  : warningCount > 0
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-700'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {errorCount > 0 ? `${errorCount} erreurs` : warningCount > 0 ? `${warningCount} alertes` : 'Conforme'}
              </span>
            </div>

            <div className="liquid-surface flex items-center gap-2 rounded-xl px-3 py-1.5">
              <Badge
                variant={
                  metrics.complexity === 'Simple' ? 'success' : metrics.complexity === 'Moyen' ? 'warning' : 'destructive'
                }
              >
                {metrics.complexity}
              </Badge>
              <span className="h-3.5 w-px bg-[var(--surface-hairline)]" />
              <span className="flex items-center gap-1 text-xs font-semibold text-slate-200 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                {metrics.totalSla}h SLA
              </span>
            </div>
          </div>
        }
        bodyClassName="relative flex flex-1 flex-col overflow-hidden p-0"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Button type="button" variant="ghost" onClick={onClose} disabled={isSaving}>
                Annuler
              </Button>
              <div className="hidden h-5 w-px bg-[var(--surface-hairline)] sm:block" />
              <div className="hidden flex-col sm:flex">
                <span className="text-[10px] font-medium text-slate-400">Estimation de charge</span>
                <span
                  className={`text-xs font-semibold ${
                    metrics.complexity === 'Simple'
                      ? 'text-emerald-600'
                      : metrics.complexity === 'Moyen'
                        ? 'text-amber-600'
                        : 'text-red-600'
                  }`}
                >
                  {metrics.complexity === 'Simple' ? 'Faible' : metrics.complexity === 'Moyen' ? 'Modérée' : 'Élevée'} (
                  {metrics.validations} validation{metrics.validations > 1 ? 's' : ''})
                </span>
              </div>
            </div>

            <Button
              type="button"
              onClick={handleRequestSave}
              disabled={isSaving || !name.trim() || steps.length === 0 || errorCount > 0}
              title={errorCount > 0 ? 'Corrigez les erreurs de conformité pour enregistrer' : 'Enregistrer le modèle'}
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {errorCount > 0 ? `${errorCount} erreurs de conformité` : 'Enregistrer le modèle'}
            </Button>
          </div>
        }
      >
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Panel: Block Library */}
          <aside className="w-68 shrink-0 overflow-y-auto border-r border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-4 custom-scrollbar">
            <h2 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Zap className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Bibliothèque de blocs
            </h2>
            <div className="space-y-2">
              {functionalBlocks.map((block) => {
                const Icon = ICON_MAP[block.icon] || Layout;
                return (
                  <button
                    key={block.id}
                    type="button"
                    title={`Ajouter le bloc ${block.name}`}
                    onClick={() => handleAddBlockClick(block)}
                    className="liquid-glass group w-full cursor-pointer rounded-xl p-3 text-left transition-all hover:border-emerald-500/40"
                  >
                    <div className="mb-1 flex items-center gap-2.5">
                      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-slate-400 transition-colors group-hover:bg-emerald-500/12 group-hover:text-emerald-600">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </div>
                      <span className="text-xs font-semibold text-slate-100 group-hover:text-emerald-600">
                        {block.name}
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-slate-400">{block.description}</p>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Central Panel: Metadata + Operational Sequence */}
          <main className="relative flex-1 overflow-y-auto p-5 custom-scrollbar">
            <div className="space-y-5 pb-6">
              <div className="liquid-glass space-y-3.5 rounded-2xl p-5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="wf-name" className="text-xs font-semibold text-slate-300">
                      Nom du modèle
                    </label>
                    <input
                      id="wf-name"
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      onBlur={(e) => {
                        const res = normalizeShortText(e.target.value, useStore.getState().inputGovernance, {
                          stripTrailingPeriod: true
                        });
                        if (res.changed) setName(res.value);
                      }}
                      placeholder="Ex. Achat CAPEX Industriel"
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-sm placeholder:text-slate-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="wf-code" className="text-xs font-semibold text-slate-300">
                      Code gabarit
                    </label>
                    <input
                      id="wf-code"
                      type="text"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="LOC-STD-01"
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor="wf-scope" className="text-xs font-semibold text-slate-300">
                      Périmètre
                    </label>
                    <select
                      id="wf-scope"
                      value={scope}
                      onChange={(e) => setScope(e.target.value as WorkflowScope)}
                      className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-2.5 text-xs"
                    >
                      <option value="ACHATS LOCAUX">Achats Locaux</option>
                      <option value="COMEX">COMEX</option>
                      <option value="TRANSVERSAL">Transversal</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label htmlFor="wf-type" className="text-xs font-semibold text-slate-300">
                      Type d’opération
                    </label>
                    <select
                      id="wf-type"
                      value={type}
                      onChange={(e) => setType(e.target.value as ObjectiveType)}
                      className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-3 text-xs"
                    >
                      <option value="Achat Standard">Achat Standard</option>
                      <option value="Achat Urgent">Achat Urgent</option>
                      <option value="Achat Stratégique">Achat Stratégique</option>
                      <option value="Achat Maintenance">Achat Maintenance</option>
                      <option value="Achat Projet">Achat Projet</option>
                      <option value="Audit Sécurité">Audit Sécurité</option>
                      <option value="Maintenance Préventive">Maintenance Préventive</option>
                    </select>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label htmlFor="wf-desc" className="text-xs font-semibold text-slate-300">
                      Description stratégique
                    </label>
                    <input
                      id="wf-desc"
                      type="text"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      onBlur={(e) => {
                        const res = normalizeDescription(e.target.value, useStore.getState().inputGovernance);
                        if (res.changed) setDescription(res.value);
                      }}
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs placeholder:text-slate-400"
                      placeholder="Quels sont les enjeux et règles de ce processus ?"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <PlayCircle className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Séquence opérationnelle ({steps.length} étape{steps.length > 1 ? 's' : ''})
                  </span>
                </div>

                <AnimatePresence mode="popLayout">
                  {steps.map((step, idx) => (
                    <motion.div
                      key={step.id}
                      layout
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, x: -12 }}
                      onClick={() => setSelectedStepId(step.id)}
                      className={`liquid-glass group relative flex cursor-pointer items-center gap-3 rounded-2xl p-3.5 transition-all ${
                        selectedStepId === step.id
                          ? 'border-emerald-500/60 ring-2 ring-emerald-500/20'
                          : 'hover:border-[var(--surface-hairline-strong)]'
                      }`}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-subtle)] text-xs font-bold text-slate-300 tabular-nums">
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
                            {step.microSteps && step.microSteps.length > 0 && (
                              <span className="text-[11px] text-slate-400 tabular-nums">
                                {step.microSteps.length} contrôle{step.microSteps.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            title="Monter cette étape"
                            aria-label={`Monter ${step.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveStep(idx, -1);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === steps.length - 1}
                            title="Descendre cette étape"
                            aria-label={`Descendre ${step.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveStep(idx, 1);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50 disabled:cursor-not-allowed disabled:opacity-30"
                          >
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            title="Supprimer cette étape"
                            aria-label={`Supprimer l'étape ${step.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveStep(step.id);
                            }}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>

                {steps.length === 0 && (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-14 text-center">
                    <MousePointer2 className="mb-3 h-8 w-8 text-slate-400" aria-hidden="true" />
                    <p className="text-sm font-medium text-slate-300">
                      Cliquez sur un bloc dans la bibliothèque de gauche pour assembler votre workflow
                    </p>
                  </div>
                )}
              </div>
            </div>
          </main>

          {/* Right Panel: Step Inspector & Linter */}
          <aside className="flex w-80 shrink-0 flex-col overflow-hidden border-l border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
            <div className="flex-1 space-y-5 overflow-y-auto p-5 custom-scrollbar">
              {selectedStep ? (
                <div className="space-y-4">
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

                  <div className="space-y-3.5">
                    <div className="space-y-1">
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
                        className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="step-category" className="text-xs font-semibold text-slate-300">
                          Catégorie canonique
                        </label>
                        <select
                          id="step-category"
                          value={selectedStep.category || 'Demande'}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) =>
                                s.id === selectedStep.id ? { ...s, category: e.target.value } : s
                              )
                            )
                          }
                          className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-2.5 text-xs"
                        >
                          {CANONICAL_STEP_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="step-type-metier" className="text-xs font-semibold text-slate-300">
                          Type métier
                        </label>
                        <select
                          id="step-type-metier"
                          value={selectedStep.type || 'Administratif'}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) =>
                                s.id === selectedStep.id
                                  ? { ...s, type: e.target.value as OperationalUnitType }
                                  : s
                              )
                            )
                          }
                          className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-2.5 text-xs"
                        >
                          {OPERATIONAL_UNIT_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label htmlFor="step-sla" className="text-xs font-semibold text-slate-300">
                          SLA (h)
                        </label>
                        <input
                          id="step-sla"
                          type="number"
                          min={0}
                          value={selectedStep.slaHours ?? 0}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) =>
                                s.id === selectedStep.id ? { ...s, slaHours: parseInt(e.target.value, 10) || 0 } : s
                              )
                            )
                          }
                          className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs tabular-nums"
                        />
                      </div>
                      <div className="space-y-1">
                        <label htmlFor="step-role" className="text-xs font-semibold text-slate-300">
                          Rôle
                        </label>
                        <select
                          id="step-role"
                          value={selectedStep.role || 'Collaborateur'}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) => (s.id === selectedStep.id ? { ...s, role: e.target.value as Role } : s))
                            )
                          }
                          className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-2.5 text-xs"
                        >
                          <option value="Collaborateur">Collaborateur</option>
                          <option value="Responsable Local">Responsable Local</option>
                          <option value="Responsable Global">Responsable Global</option>
                          <option value="Admin">Admin</option>
                        </select>
                      </div>
                    </div>

                    <div className="liquid-glass space-y-2.5 rounded-2xl p-3.5">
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

                      <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--surface-hairline)] pt-2.5">
                        <div>
                          <span className="block text-xs font-semibold text-slate-100">Étape critique</span>
                          <span className="text-[11px] text-slate-400">Surveillance SLA accrue</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedStep.isCritical)}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) => (s.id === selectedStep.id ? { ...s, isCritical: e.target.checked } : s))
                            )
                          }
                          className="h-4 w-4 accent-red-600"
                        />
                      </label>

                      <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--surface-hairline)] pt-2.5">
                        <div>
                          <span className="block text-xs font-semibold text-slate-100">Preuve Note requise</span>
                          <span className="text-[11px] text-slate-400">Justificatif / référence obligatoire (D10, SWIFT, facture…)</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedStep.requireNote)}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) => (s.id === selectedStep.id ? { ...s, requireNote: e.target.checked } : s))
                            )
                          }
                          className="h-4 w-4 accent-blue-600"
                        />
                      </label>

                      <label className="flex cursor-pointer items-center justify-between gap-3 border-t border-[var(--surface-hairline)] pt-2.5">
                        <div>
                          <span className="block text-xs font-semibold text-slate-100">Preuve Photo requise</span>
                          <span className="text-[11px] text-slate-400">Photo équipement / constat obligatoire</span>
                        </div>
                        <input
                          type="checkbox"
                          checked={Boolean(selectedStep.requirePhoto)}
                          onChange={(e) =>
                            setSteps(
                              steps.map((s) => (s.id === selectedStep.id ? { ...s, requirePhoto: e.target.checked } : s))
                            )
                          }
                          className="h-4 w-4 accent-emerald-600"
                        />
                      </label>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="step-micro" className="text-xs font-semibold text-slate-300">
                        Micro-étapes (1 par ligne)
                      </label>
                      <textarea
                        id="step-micro"
                        rows={4}
                        value={(selectedStep.microSteps || []).join('\n')}
                        onChange={(e) =>
                          setSteps(
                            steps.map((s) =>
                              s.id === selectedStep.id
                                ? {
                                    ...s,
                                    microSteps: e.target.value
                                      .split('\n')
                                      .map((line) => line.trim())
                                      .filter(Boolean)
                                  }
                                : s
                            )
                          )
                        }
                        placeholder="Contrôle #1&#10;Contrôle #2"
                        className="liquid-input w-full rounded-xl p-2.5 text-xs placeholder:text-slate-400"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Rapport de conformité
                  </h2>

                  {metrics.lintIssues.length > 0 ? (
                    <div className="space-y-2.5">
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
                    <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-5 text-center">
                      <ShieldCheck className="mx-auto mb-2 h-7 w-7 text-emerald-500" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-emerald-700">Processus conforme</h3>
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

        {/* Smart Injector Overlay */}
        <AnimatePresence>
          {blockToConfigure && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setBlockToConfigure(null)}
              className="liquid-scrim-strong absolute inset-0 z-40 flex items-center justify-center p-6 backdrop-blur-md"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="liquid-modal flex w-full max-w-xl flex-col overflow-hidden rounded-3xl"
              >
                <div className="flex items-center justify-between border-b border-[var(--surface-hairline)] p-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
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
                    aria-label="Fermer le sélecteur d'étapes"
                    onClick={() => setBlockToConfigure(null)}
                    className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl text-slate-400 hover:bg-[var(--surface-subtle)] hover:text-slate-50"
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
                          checked ? 'border-emerald-500/35 bg-emerald-500/[0.08]' : 'liquid-surface opacity-65'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                              checked
                                ? 'border-emerald-500 bg-emerald-500 text-white'
                                : 'border-[var(--surface-hairline-strong)]'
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
                                <span className="text-blue-600">Validation requise</span>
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
      </Modal>

      <ConfirmDialog
        isOpen={confirmInUseSaveOpen}
        onClose={() => setConfirmInUseSaveOpen(false)}
        onConfirm={executeSave}
        isLoading={isSaving}
        title={`Modifier le modèle actif « ${templateToEdit?.name} » ?`}
        description={`Ce modèle est actuellement référencé par ${inUseStats.total} dossier(s) (dont ${inUseStats.active} en cours). Les opérations déjà lancées conservent leur séquence figée, et les nouvelles opérations utiliseront cette nouvelle version (v${(templateToEdit?.version || 0) + 1}). L’action sera journalisée.`}
        variant="warning"
        requireCheckboxLabel="Je confirme la mise à jour de ce modèle de workflow déjà utilisé."
        confirmLabel="Enregistrer la nouvelle version"
      />
    </>
  );
}
