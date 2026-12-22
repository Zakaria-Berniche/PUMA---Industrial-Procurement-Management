import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import {
  Edit2,
  Trash2,
  Plus,
  Zap,
  Layout,
  Clock,
  Library,
  Copy,
  Search,
  Play,
  ListChecks
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { WorkflowTemplate, TaskConfiguration, WorkflowScope } from '../../types';
import { VisualWorkflowBuilder } from '../VisualWorkflowBuilder';
import { NewTaskModal } from '../NewTaskModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';

type ScopeFilter = 'ALL' | WorkflowScope;

function buildDuplicatedTemplate(tpl: WorkflowTemplate): WorkflowTemplate {
  return {
    ...tpl,
    id: `wt_${Date.now()}`,
    code: tpl.code ? `${tpl.code}-COPY` : undefined,
    name: `${tpl.name} (copie)`,
    updatedAt: new Date().toISOString(),
    version: 1
  };
}

export function WorkflowSettings() {
  const { workflowTemplates, addWorkflowTemplate, deleteWorkflowTemplate, taskConfigurations, showToast } = useStore();
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WorkflowTemplate | null>(null);
  const [cloneTemplateId, setCloneTemplateId] = useState<string | null>(null);
  const [templateToDelete, setTemplateToDelete] = useState<WorkflowTemplate | null>(null);
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const scopeCounts = useMemo(
    () => ({
      ALL: workflowTemplates.length,
      'ACHATS LOCAUX': workflowTemplates.filter((t) => t.scope === 'ACHATS LOCAUX').length,
      COMEX: workflowTemplates.filter((t) => t.scope === 'COMEX').length,
      TRANSVERSAL: workflowTemplates.filter((t) => t.scope === 'TRANSVERSAL').length
    }),
    [workflowTemplates]
  );

  const filteredTemplates = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return workflowTemplates.filter((t) => {
      if (scopeFilter !== 'ALL' && t.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.code || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
      );
    });
  }, [workflowTemplates, scopeFilter, searchTerm]);

  const handleDuplicate = async (tpl: WorkflowTemplate) => {
    const copy = buildDuplicatedTemplate(tpl);
    await addWorkflowTemplate(copy);
    showToast({ message: `Modèle « ${copy.name} » créé`, type: 'success' });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Bibliothèque de Modèles (Achats Locaux & COMEX)</CardTitle>
              <CardDescription>
                Gabarits pré-configurés avec SLA, catégories métier et checklists clonables en 1 clic
              </CardDescription>
            </div>
          </div>
          <Button
            onClick={() => {
              setEditingTemplate(null);
              setIsWorkflowModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouveau modèle
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Scope Filter Tabs + Search */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="liquid-pill inline-flex flex-wrap rounded-xl p-1" role="group" aria-label="Filtrer par périmètre">
              {(
                [
                  { id: 'ALL', label: 'Tous' },
                  { id: 'ACHATS LOCAUX', label: 'Achats Locaux' },
                  { id: 'COMEX', label: 'COMEX' },
                  { id: 'TRANSVERSAL', label: 'Transversal' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScopeFilter(tab.id)}
                  className={`min-h-[34px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                    scopeFilter === tab.id
                      ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label} ({scopeCounts[tab.id]})
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Rechercher par code ou nom…"
                aria-label="Rechercher un modèle"
                className="liquid-input h-9 w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredTemplates.map((template: WorkflowTemplate) => {
              const microCount = template.steps.reduce((acc, s) => acc + (s.microSteps?.length || 0), 0);
              return (
                <div
                  key={template.id}
                  className="liquid-surface group flex items-start justify-between gap-4 rounded-2xl p-5 transition-colors hover:border-emerald-500/35"
                >
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {template.code && (
                        <span className="rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                          {template.code}
                        </span>
                      )}
                      {template.scope && (
                        <Badge
                          variant={
                            template.scope === 'COMEX'
                              ? 'default'
                              : template.scope === 'ACHATS LOCAUX'
                                ? 'success'
                                : 'warning'
                          }
                          className="text-[10px]"
                        >
                          {template.scope}
                        </Badge>
                      )}
                      <Badge
                        variant={
                          template.complexity === 'Simple'
                            ? 'success'
                            : template.complexity === 'Moyen'
                              ? 'warning'
                              : 'destructive'
                        }
                        className="text-[10px]"
                      >
                        {template.complexity || 'Standard'}
                      </Badge>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-50 transition-colors group-hover:text-emerald-600">
                      {template.name}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">{template.description}</p>
                    <div className="flex flex-wrap items-center gap-3.5 text-xs text-slate-400 tabular-nums">
                      <span className="flex items-center gap-1.5">
                        <Layout className="h-3.5 w-3.5" aria-hidden="true" /> {template.steps.length} unités
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {template.estimatedTotalSlaHours}h SLA
                      </span>
                      <span className="flex items-center gap-1.5">
                        <ListChecks className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> {microCount} contrôles
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1.5">
                    <button
                      type="button"
                      aria-label={`Cloner ${template.name} en opération`}
                      title="Cloner en opération active"
                      onClick={() => setCloneTemplateId(template.id)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 transition-colors hover:bg-emerald-600 hover:text-white"
                    >
                      <Play className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Modifier ${template.name}`}
                      title="Modifier le modèle"
                      onClick={() => {
                        setEditingTemplate(template);
                        setIsWorkflowModalOpen(true);
                      }}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-emerald-500/12 hover:text-emerald-600"
                    >
                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Dupliquer ${template.name}`}
                      title="Dupliquer le modèle"
                      onClick={() => handleDuplicate(template)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-blue-500/12 hover:text-blue-500"
                    >
                      <Copy className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Supprimer ${template.name}`}
                      title="Supprimer le modèle"
                      onClick={() => setTemplateToDelete(template)}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/12 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
              <Library className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">
                Bibliothèque des unités opérationnelles ({(taskConfigurations || []).length})
              </CardTitle>
              <CardDescription>Référentiel utilisé lors de l’assemblage des workflows</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="max-h-[420px] overflow-auto custom-scrollbar">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[var(--surface-glass-strong)]">
                <tr className="border-b border-[var(--surface-hairline)] text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3.5">Titre</th>
                  <th className="px-5 py-3.5">Catégorie</th>
                  <th className="px-5 py-3.5">SLA standard</th>
                  <th className="px-5 py-3.5">Micro-étapes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {(taskConfigurations || []).map((config: TaskConfiguration) => (
                  <tr key={config.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                    <td className="px-5 py-3.5 text-sm font-medium text-slate-100">{config.title}</td>
                    <td className="px-5 py-3.5">
                      <Badge variant="secondary">{config.category || config.type}</Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 tabular-nums">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {config.defaultSlaHours}h
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400 tabular-nums">
                      {config.defaultMicroSteps.length} points de contrôle
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {isWorkflowModalOpen && (
        <VisualWorkflowBuilder
          isOpen={isWorkflowModalOpen}
          onClose={() => setIsWorkflowModalOpen(false)}
          templateToEdit={editingTemplate}
        />
      )}

      {cloneTemplateId && (
        <NewTaskModal
          key={cloneTemplateId}
          isOpen
          initialTemplateId={cloneTemplateId}
          onClose={() => setCloneTemplateId(null)}
        />
      )}

      <ConfirmDialog
        isOpen={!!templateToDelete}
        onClose={() => setTemplateToDelete(null)}
        onConfirm={() => {
          if (templateToDelete) {
            deleteWorkflowTemplate(templateToDelete.id);
            showToast({ message: `Modèle « ${templateToDelete.name} » supprimé`, type: 'info' });
          }
        }}
        title={templateToDelete ? `Supprimer le modèle « ${templateToDelete.name} » ?` : 'Supprimer ce modèle ?'}
        description="Ce modèle sera supprimé définitivement. Les opérations déjà en cours conservent leur propre séquence d’étapes."
        variant="destructive"
        confirmTextMatch={templateToDelete?.name}
        confirmLabel="Supprimer définitivement"
      />
    </div>
  );
}
