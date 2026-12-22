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
  Copy,
  Search,
  Play,
  ListChecks,
  Sliders,
  Link2
} from 'lucide-react';
import { useStore } from '../../store/useStore';
import { WorkflowTemplate, WorkflowScope } from '../../types';
import { VisualWorkflowBuilder } from '../VisualWorkflowBuilder';
import { NewTaskModal } from '../NewTaskModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { matchesNormalizedSearch } from '../../lib/textNormalization';

type ScopeFilter = 'ALL' | WorkflowScope;

export interface WorkflowSettingsProps {
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onOpenOperationalUnits?: () => void;
}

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

export function WorkflowSettings({
  canCreate: canCreateProp,
  canEdit: canEditProp,
  canDelete: canDeleteProp,
  onOpenOperationalUnits
}: WorkflowSettingsProps = {}) {
  const {
    currentUser,
    hasPermission,
    objectives,
    workflowTemplates,
    taskConfigurations,
    addWorkflowTemplate,
    deleteWorkflowTemplate,
    showToast
  } = useStore();

  const canCreate = canCreateProp ?? hasPermission(currentUser, 'workflow_settings.create');
  const canEdit = canEditProp ?? hasPermission(currentUser, 'workflow_settings.edit');
  const canDelete = canDeleteProp ?? hasPermission(currentUser, 'workflow_settings.delete');
  const canCreateTask = hasPermission(currentUser, 'tasks.create');

  const [isWorkflowModalOpen, setIsWorkflowModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<WorkflowTemplate | null>(null);
  const [cloneTemplateId, setCloneTemplateId] = useState<string | null>(null);
  const [templateToDelete, setTemplateToDelete] = useState<WorkflowTemplate | null>(null);
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');

  const usageByTemplateId = useMemo(() => {
    const map = new Map<string, { total: number; active: number }>();
    for (const obj of objectives || []) {
      if (!obj.workflowTemplateId) continue;
      const prev = map.get(obj.workflowTemplateId) || { total: 0, active: 0 };
      prev.total += 1;
      if (obj.status !== 'Terminé' && obj.status !== 'Annulé') {
        prev.active += 1;
      }
      map.set(obj.workflowTemplateId, prev);
    }
    return map;
  }, [objectives]);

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
    const q = searchTerm.trim();
    return workflowTemplates.filter((t) => {
      if (scopeFilter !== 'ALL' && t.scope !== scopeFilter) return false;
      if (!q) return true;
      return matchesNormalizedSearch(`${t.name} ${t.code || ''} ${t.description || ''}`, q);
    });
  }, [workflowTemplates, scopeFilter, searchTerm]);

  const handleDuplicate = async (tpl: WorkflowTemplate) => {
    if (!canCreate) return;
    const copy = buildDuplicatedTemplate(tpl);
    const res = await addWorkflowTemplate(copy);
    showToast({
      message: res.ok ? `Modèle « ${copy.name} » créé` : res.error || 'Échec de la duplication',
      type: res.ok ? 'success' : 'error'
    });
  };

  const deleteUsage = templateToDelete ? usageByTemplateId.get(templateToDelete.id) : undefined;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 border-b border-[var(--surface-hairline)] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
              <Zap className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <CardTitle className="text-base">Modèles de workflows ({filteredTemplates.length})</CardTitle>
              <CardDescription className="text-xs">
                Conception, règles de transition, automatisation des flux Achats Locaux & COMEX et clonage en 1 clic
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenOperationalUnits && (
              <Button type="button" variant="outline" size="sm" onClick={onOpenOperationalUnits}>
                <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                Unités ({(taskConfigurations || []).filter((c) => !c.isArchived).length})
              </Button>
            )}
            {canCreate && (
              <Button
                size="sm"
                onClick={() => {
                  setEditingTemplate(null);
                  setIsWorkflowModalOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Ajouter un modèle
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-4">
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
                  className={`min-h-[32px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                    scopeFilter === tab.id
                      ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label} ({scopeCounts[tab.id]})
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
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

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-3">
            {filteredTemplates.map((template: WorkflowTemplate) => {
              const microCount = template.steps.reduce((acc, s) => acc + (s.microSteps?.length || 0), 0);
              const usage = usageByTemplateId.get(template.id);
              return (
                <div
                  key={template.id}
                  className="liquid-surface group flex items-start justify-between gap-3 rounded-2xl p-4 transition-colors hover:border-emerald-500/35"
                >
                  <div className="min-w-0 flex-1 space-y-2">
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
                      {usage && usage.total > 0 && (
                        <span
                          className="inline-flex items-center gap-1 rounded-full bg-blue-500/12 px-2 py-0.5 text-[10px] font-semibold text-blue-700 tabular-nums"
                          title={`${usage.active} opération(s) active(s) sur ${usage.total} au total`}
                        >
                          <Link2 className="h-2.5 w-2.5" aria-hidden="true" />
                          {usage.total} dossier{usage.total > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-slate-50 transition-colors group-hover:text-emerald-600">
                      {template.name}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-relaxed text-slate-400">{template.description}</p>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 tabular-nums">
                      <span className="flex items-center gap-1">
                        <Layout className="h-3.5 w-3.5" aria-hidden="true" /> {template.steps.length} unités
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {template.estimatedTotalSlaHours || 0}h SLA
                      </span>
                      <span className="flex items-center gap-1">
                        <ListChecks className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> {microCount} contrôles
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col gap-1">
                    {canCreateTask && (
                      <button
                        type="button"
                        aria-label={`Cloner ${template.name} en opération`}
                        title="Cloner en opération active"
                        onClick={() => setCloneTemplateId(template.id)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 transition-colors hover:bg-emerald-600 hover:text-white"
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        aria-label={`Éditer ${template.name}`}
                        title="Éditer le modèle"
                        onClick={() => {
                          setEditingTemplate(template);
                          setIsWorkflowModalOpen(true);
                        }}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-emerald-500/12 hover:text-emerald-600"
                      >
                        <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {canCreate && (
                      <button
                        type="button"
                        aria-label={`Dupliquer ${template.name}`}
                        title="Dupliquer le modèle"
                        onClick={() => handleDuplicate(template)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-blue-500/12 hover:text-blue-500"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Supprimer ${template.name}`}
                        title="Supprimer le modèle"
                        onClick={() => setTemplateToDelete(template)}
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/12 hover:text-red-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {filteredTemplates.length === 0 && (
              <div className="col-span-full rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-12 text-center text-xs text-slate-400">
                Aucun modèle de workflow ne correspond à vos filtres.
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {isWorkflowModalOpen && (
        <VisualWorkflowBuilder
          key={editingTemplate?.id || 'new-workflow'}
          isOpen={isWorkflowModalOpen}
          onClose={() => {
            setIsWorkflowModalOpen(false);
            setEditingTemplate(null);
          }}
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
        onConfirm={async () => {
          if (templateToDelete) {
            const res = await deleteWorkflowTemplate(templateToDelete.id);
            showToast({
              message: res.ok
                ? `Modèle « ${templateToDelete.name} » supprimé`
                : res.error || 'Échec de la suppression du modèle',
              type: res.ok ? 'info' : 'error'
            });
          }
        }}
        title={templateToDelete ? `Supprimer le modèle « ${templateToDelete.name} » ?` : 'Supprimer ce modèle ?'}
        description={
          deleteUsage && deleteUsage.total > 0
            ? `Attention : ce modèle est référencé par ${deleteUsage.total} dossier(s) (dont ${deleteUsage.active} actif(s)). Les opérations déjà créées conserveront leur séquence, mais ce modèle sera définitivement supprimé et journalisé.`
            : 'Ce modèle sera supprimé définitivement et l’opération sera consignée dans le journal d’audit.'
        }
        variant="destructive"
        confirmTextMatch={templateToDelete?.name}
        confirmLabel="Supprimer définitivement"
      />
    </div>
  );
}
