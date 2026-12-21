import React, { useState, useMemo } from 'react';
import { useStore } from '../store/useStore';
import { BarChart3, Plus, Search, Calendar, FileText, ChevronRight, Trash2 } from 'lucide-react';
import { ComparisonMatrixModule } from '../components/analysis/ComparisonMatrix';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import { InfoTooltip } from '../components/ui/InfoTooltip';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { useSearchParams } from 'react-router-dom';

export default function Analysis() {
  const { comparisonMatrices, deleteComparisonMatrix, objectives } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMatrixId, setSelectedMatrixId] = useState<string | null>(searchParams.get('id'));
  const [isCreating, setIsCreating] = useState(searchParams.get('new') === 'true');

  const filteredMatrices = useMemo(() => {
    return comparisonMatrices.filter(
      (m) =>
        m.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.taskId?.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [comparisonMatrices, searchQuery]);

  const selectedMatrix = useMemo(() => {
    return comparisonMatrices.find((m) => m.id === selectedMatrixId);
  }, [comparisonMatrices, selectedMatrixId]);

  const handleCreate = () => {
    setIsCreating(true);
    setSelectedMatrixId(null);
  };

  const handleCloseEditor = () => {
    setIsCreating(false);
    setSelectedMatrixId(null);
    setSearchParams({});
  };

  if (isCreating || selectedMatrixId) {
    return (
      <div className="h-full min-h-[600px] animate-in fade-in duration-300">
        <ComparisonMatrixModule
          taskId={searchParams.get('taskId') || undefined}
          initialMatrix={selectedMatrix}
          onClose={handleCloseEditor}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Analyses & Comparaisons</h1>
            <Badge variant="secondary" className="tabular-nums">
              {filteredMatrices.length}
            </Badge>
            <InfoTooltip
              title="Matrices multicritères"
              definition="Outil d'évaluation objective pour comparer plusieurs fournisseurs ou scénarios techniques."
              howTo="Créez une matrice, saisissez les valeurs chiffrées par critère puis exportez le rapport PDF."
              impact="Standardise les décisions d'achat et justifie le choix final auprès de la Direction."
            />
          </div>
          <p className="mt-1 text-sm text-slate-400">Matrices multicritères pour l’aide à la décision industrielle</p>
        </div>

        <div data-tour="analysis-new">
          <Button onClick={handleCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouvelle analyse
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-lg">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          placeholder="Rechercher une matrice ou une opération liée..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] pl-10 pr-4 text-sm text-slate-50 placeholder:text-slate-400 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
        />
      </div>

      {/* Grid */}
      <div data-tour="analysis-grid" className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filteredMatrices.map((matrix) => {
          const linkedTask = objectives.find((o) => o.id === matrix.taskId);
          return (
            <div
              key={matrix.id}
              onClick={() => setSelectedMatrixId(matrix.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelectedMatrixId(matrix.id);
                }
              }}
              className="liquid-glass group flex cursor-pointer flex-col justify-between rounded-2xl p-5 transition-all hover:border-[var(--surface-hairline-strong)]"
            >
              <div>
                <div className="mb-4 flex items-start justify-between gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600 dark:text-blue-400">
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteComparisonMatrix(matrix.id);
                    }}
                    aria-label={`Supprimer ${matrix.title}`}
                    title="Supprimer"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <h3 className="text-base font-semibold text-slate-50 transition-colors group-hover:text-emerald-500">
                  {matrix.title}
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-400 tabular-nums">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  Créé le {format(new Date(matrix.createdAt), 'dd MMM yyyy', { locale: fr })}
                </p>

                <div className="mt-4 flex flex-wrap gap-2">
                  <Badge variant="secondary" className="tabular-nums">
                    {matrix.options.length} options
                  </Badge>
                  <Badge variant="secondary" className="tabular-nums">
                    {matrix.criteria.length} critères
                  </Badge>
                  {linkedTask ? (
                    <Badge variant="default" className="max-w-full truncate">
                      {linkedTask.title}
                    </Badge>
                  ) : (
                    <Badge variant="outline">Autonome</Badge>
                  )}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-[var(--surface-hairline)] pt-3.5">
                <div className="flex -space-x-1.5">
                  {matrix.options.slice(0, 3).map((opt) => (
                    <div
                      key={opt.id}
                      className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass-strong)] text-[11px] font-semibold text-slate-300"
                    >
                      {opt.name.charAt(0).toUpperCase()}
                    </div>
                  ))}
                  {matrix.options.length > 3 && (
                    <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] text-[10px] font-medium text-slate-400 tabular-nums">
                      +{matrix.options.length - 3}
                    </div>
                  )}
                </div>
                <span className="flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Ouvrir
                  <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          );
        })}

        {filteredMatrices.length === 0 && (
          <div className="liquid-glass col-span-full flex flex-col items-center justify-center rounded-2xl px-8 py-16 text-center">
            <BarChart3 className="mb-3 h-10 w-10 text-slate-400/50" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-100">Aucune analyse trouvée</h3>
            <p className="mt-1 max-w-sm text-sm text-slate-400">
              Créez une matrice multicritères pour comparer des offres techniques ou financières.
            </p>
            <Button onClick={handleCreate} className="mt-5">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Créer la première analyse
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
