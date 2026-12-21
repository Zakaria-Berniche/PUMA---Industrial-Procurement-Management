import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Edit2, Trash2, Plus, Zap, Layout, Clock, Library, Copy } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { WorkflowTemplate, TaskConfiguration } from '../../types';
import { VisualWorkflowBuilder } from '../VisualWorkflowBuilder';
import { ConfirmDialog } from '../ui/ConfirmDialog';

function buildDuplicatedTemplate(tpl: WorkflowTemplate): WorkflowTemplate {
  return {
    ...tpl,
    id: `wt_${Date.now()}`,
    name: `${tpl.name} (copie)`,
    updatedAt: new Date().toISOString(),
    version: 1
  };
}

export function WorkflowSettings() {
  const { workflowTemplates, addWorkflowTemplate, deleteWorkflowTemplate, taskConfigurations, showToast } = useStore();
  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WorkflowTemplate | null>(null);
  const [templateToDelete, setTemplateToDelete] = useState<WorkflowTemplate | null>(null);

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
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-lg">Éditeur de Workflows</CardTitle>
              <CardDescription>Conception visuelle des standards opérationnels et délais SLA</CardDescription>
            </div>
          </div>
          <Button
            onClick={() => {
              setEditingTemplate(null);
              setIsWorkflowModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouveau workflow
          </Button>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {workflowTemplates.map((template: WorkflowTemplate) => (
              <div
                key={template.id}
                className="liquid-surface group flex items-start justify-between gap-4 rounded-2xl p-5 transition-colors hover:border-emerald-500/35"
              >
                <div className="min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-50 transition-colors group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                      {template.name}
                    </h3>
                    <Badge
                      variant={
                        template.complexity === 'Simple'
                          ? 'success'
                          : template.complexity === 'Moyen'
                            ? 'warning'
                            : 'destructive'
                      }
                    >
                      {template.complexity || 'Standard'}
                    </Badge>
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">{template.description}</p>
                  <div className="flex items-center gap-4 text-xs text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1.5">
                      <Layout className="h-3.5 w-3.5" aria-hidden="true" /> {template.steps.length} étapes
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {template.estimatedTotalSlaHours}h SLA
                    </span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1.5">
                  <button
                    type="button"
                    aria-label={`Modifier ${template.name}`}
                    title="Modifier le workflow"
                    onClick={() => {
                      setEditingTemplate(template);
                      setIsWorkflowModalOpen(true);
                    }}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-emerald-500/12 hover:text-emerald-600 dark:hover:text-emerald-400"
                  >
                    <Edit2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Dupliquer ${template.name}`}
                    title="Dupliquer le workflow"
                    onClick={() => handleDuplicate(template)}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-blue-500/12 hover:text-blue-500"
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Supprimer ${template.name}`}
                    title="Supprimer le workflow"
                    onClick={() => setTemplateToDelete(template)}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/12 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
              <Library className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">Bibliothèque des tâches dynamiques</CardTitle>
              <CardDescription>Référentiel utilisé lors de l’assemblage des workflows</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-5 py-3.5">Titre</th>
                  <th className="px-5 py-3.5">Unité</th>
                  <th className="px-5 py-3.5">SLA standard</th>
                  <th className="px-5 py-3.5">Micro-étapes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {(taskConfigurations || []).map((config: TaskConfiguration) => (
                  <tr key={config.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                    <td className="px-5 py-3.5 text-sm font-medium text-slate-100">{config.title}</td>
                    <td className="px-5 py-3.5">
                      <Badge variant="secondary">{config.type}</Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-600 tabular-nums dark:text-amber-400">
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

      <ConfirmDialog
        isOpen={!!templateToDelete}
        onClose={() => setTemplateToDelete(null)}
        onConfirm={() => {
          if (templateToDelete) {
            deleteWorkflowTemplate(templateToDelete.id);
            showToast({ message: `Workflow « ${templateToDelete.name} » supprimé`, type: 'info' });
          }
        }}
        title={templateToDelete ? `Supprimer le workflow « ${templateToDelete.name} » ?` : 'Supprimer ce workflow ?'}
        description="Ce modèle sera supprimé définitivement. Les opérations déjà en cours conservent leur propre séquence d’étapes."
        variant="destructive"
        confirmTextMatch={templateToDelete?.name}
        confirmLabel="Supprimer définitivement"
      />
    </div>
  );
}
