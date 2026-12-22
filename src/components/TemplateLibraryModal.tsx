import React, { useMemo, useState } from 'react';
import {
  BookCopy,
  CheckCircle2,
  Clock,
  Globe2,
  Layers,
  ListChecks,
  Search,
  ShoppingCart,
  ShieldCheck,
  Briefcase
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { WorkflowScope, WorkflowTemplate } from '../types';
import { Modal } from './ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from './ui/SmartDrawer';
import { Button } from './ui/button';
import { Badge } from './ui/badge';

interface TemplateLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  templates: WorkflowTemplate[];
  selectedTemplateId?: string;
  startDateIso?: string;
  onSelectTemplate: (template: WorkflowTemplate) => void;
}

type ScopeFilter = 'ALL' | WorkflowScope;

const SCOPE_OPTIONS: Array<{ id: ScopeFilter; label: string }> = [
  { id: 'ALL', label: 'Tous' },
  { id: 'ACHATS LOCAUX', label: 'Achats Locaux' },
  { id: 'COMEX', label: 'COMEX' },
  { id: 'TRANSVERSAL', label: 'Transversal' }
];

function formatSlaDays(hours: number): string {
  if (hours < 24) return `${hours}h`;
  const days = Math.round((hours / 24) * 10) / 10;
  return `${hours}h (~${days}j)`;
}

function getScopeBadgeVariant(scope?: WorkflowScope): 'default' | 'success' | 'warning' | 'secondary' {
  if (scope === 'COMEX') return 'default';
  if (scope === 'ACHATS LOCAUX') return 'success';
  if (scope === 'TRANSVERSAL') return 'warning';
  return 'secondary';
}

export function TemplateLibraryModal({
  isOpen,
  onClose,
  templates,
  selectedTemplateId,
  startDateIso,
  onSelectTemplate
}: TemplateLibraryModalProps) {
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('ALL');
  const [search, setSearch] = useState('');
  const [previewId, setPreviewId] = useState<string | null>(selectedTemplateId || null);
  const [fallbackStartMs] = useState<number>(() => Date.now());

  const scopeCounts = useMemo(() => {
    const list = templates || [];
    return {
      ALL: list.length,
      'ACHATS LOCAUX': list.filter((t) => t.scope === 'ACHATS LOCAUX').length,
      COMEX: list.filter((t) => t.scope === 'COMEX').length,
      TRANSVERSAL: list.filter((t) => t.scope === 'TRANSVERSAL').length
    };
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (templates || []).filter((tpl) => {
      if (scopeFilter !== 'ALL' && tpl.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        (tpl.code || '').toLowerCase().includes(q) ||
        (tpl.description || '').toLowerCase().includes(q) ||
        (tpl.steps || []).some(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            (s.category || '').toLowerCase().includes(q) ||
            (s.serviceRole || '').toLowerCase().includes(q) ||
            (s.customType || '').toLowerCase().includes(q)
        )
      );
    });
  }, [templates, scopeFilter, search]);

  const activePreview = useMemo(() => {
    if (previewId) {
      const found = filteredTemplates.find((t) => t.id === previewId);
      if (found) return found;
    }
    return filteredTemplates[0] || null;
  }, [filteredTemplates, previewId]);

  // Pre-calculate cumulative deadlines for the previewed template from startDateIso
  const previewUnitsWithSchedule = useMemo(() => {
    if (!activePreview) return [];
    const parsedMs = startDateIso ? new Date(startDateIso).getTime() : NaN;
    let cursorMs = Number.isFinite(parsedMs) ? parsedMs : fallbackStartMs;
    return (activePreview.steps || [])
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((step, idx) => {
        const hours = step.slaHours || 24;
        const dueMs = cursorMs + hours * 3_600_000;
        cursorMs = dueMs;
        return {
          ...step,
          displayOrder: idx + 1,
          slaHours: hours,
          computedDueDate: new Date(dueMs)
        };
      });
  }, [activePreview, startDateIso, fallbackStartMs]);

  const activeTotalSla = useMemo(() => {
    if (!activePreview) return 0;
    return (
      activePreview.estimatedTotalSlaHours ??
      (activePreview.steps || []).reduce((acc, s) => acc + (s.slaHours || 0), 0)
    );
  }, [activePreview]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      zIndexClass="z-[90]"
      testId="template-library-modal"
      headerLeft={
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-500/14 text-emerald-600">
          <BookCopy className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Bibliothèque de modèles (Achats Locaux & COMEX)"
      subtitle="Filtrez par périmètre, prévisualisez les unités, SLA et checklists, puis clonez en workflow actif"
      bodyClassName="flex flex-col p-0 overflow-hidden"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-400">
            {activePreview ? (
              <span>
                Sélection : <strong className="text-slate-100">{activePreview.code || activePreview.name}</strong> ·{' '}
                <span className="tabular-nums">{activePreview.steps.length}</span> unités ·{' '}
                <span className="tabular-nums">{formatSlaDays(activeTotalSla)}</span> SLA cumulé
              </span>
            ) : (
              <span>Sélectionnez un modèle à cloner</span>
            )}
          </div>
          <Button
            type="button"
            disabled={!activePreview}
            onClick={() => {
              if (!activePreview) return;
              onSelectTemplate(activePreview);
              onClose();
            }}
          >
            <BookCopy className="h-4 w-4" aria-hidden="true" />
            Cloner ce modèle
          </Button>
        </div>
      }
    >
      {/* Top Filter & Search Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-6 py-3">
        <div className="liquid-pill inline-flex flex-wrap rounded-xl p-1" role="group" aria-label="Filtrer par périmètre">
          {SCOPE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setScopeFilter(opt.id)}
              className={`min-h-[34px] cursor-pointer rounded-lg px-3 text-xs font-medium transition-colors ${
                scopeFilter === opt.id
                  ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {opt.label}{' '}
              <span className="ml-1 text-[11px] opacity-75 tabular-nums">({scopeCounts[opt.id]})</span>
            </button>
          ))}
        </div>

        <div className="relative w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Code (CMX-IMP-07), titre, étape…"
            aria-label="Rechercher un modèle de workflow"
            className="liquid-input h-9 w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
          />
        </div>
      </div>

      {/* Master-Detail Split Body */}
      <div className="grid min-h-0 flex-1 grid-cols-12 divide-x divide-[var(--surface-hairline)] overflow-hidden">
        {/* Left List of Models */}
        <div className="col-span-5 overflow-y-auto p-4 custom-scrollbar">
          {filteredTemplates.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-12 text-center text-xs text-slate-400">
              Aucun modèle ne correspond à votre filtre.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTemplates.map((tpl) => {
                const isSelected = activePreview?.id === tpl.id;
                const ScopeIcon =
                  tpl.scope === 'COMEX' ? Globe2 : tpl.scope === 'ACHATS LOCAUX' ? ShoppingCart : Layers;
                const totalSla =
                  tpl.estimatedTotalSlaHours ?? (tpl.steps || []).reduce((acc, s) => acc + (s.slaHours || 0), 0);

                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setPreviewId(tpl.id)}
                    className={`w-full cursor-pointer rounded-2xl border p-3.5 text-left transition-all ${
                      isSelected
                        ? 'border-emerald-500/45 bg-emerald-500/[0.08] shadow-xs'
                        : 'liquid-surface hover:border-[var(--surface-hairline-strong)]'
                    }`}
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        {tpl.code && (
                          <span className="rounded-md bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                            {tpl.code}
                          </span>
                        )}
                        {tpl.scope && (
                          <Badge variant={getScopeBadgeVariant(tpl.scope)} className="gap-1 text-[10px]">
                            <ScopeIcon className="h-2.5 w-2.5" aria-hidden="true" />
                            {tpl.scope}
                          </Badge>
                        )}
                      </div>
                      <span className="text-[11px] font-semibold text-slate-400 tabular-nums">{totalSla}h</span>
                    </div>

                    <p className="text-sm font-semibold leading-snug text-slate-50">{tpl.name}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-400">{tpl.description}</p>

                    <div className="mt-2.5 flex items-center gap-3 text-[11px] text-slate-400 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Layers className="h-3 w-3" aria-hidden="true" />
                        {tpl.steps.length} unités
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ListChecks className="h-3 w-3" aria-hidden="true" />
                        {tpl.steps.reduce((acc, s) => acc + (s.microSteps?.length || 0), 0)} micro-étapes
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Detailed Preview of Units, SLA & Checklists (State-Driven SmartDrawers) */}
        <div className="col-span-7 flex min-h-0 flex-col overflow-hidden bg-[var(--surface-subtle)]/40">
          {!activePreview ? (
            <div className="flex h-full items-center justify-center p-5 text-sm text-slate-400">
              Choisissez un modèle dans la liste de gauche pour voir ses unités opérationnelles.
            </div>
          ) : (
            <SmartDrawerGroup
              key={activePreview.id}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <SmartDrawerToolbar
                leftSlot={
                  <span className="truncate text-[11px] font-medium text-slate-300 tabular-nums">
                    {activePreview.code || activePreview.name} · {previewUnitsWithSchedule.length} unités ·{' '}
                    {formatSlaDays(activeTotalSla)}
                  </span>
                }
              />

              <div className="flex-1 space-y-3 overflow-y-auto p-5 custom-scrollbar">
                <div className="liquid-glass rounded-2xl p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {activePreview.code && (
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {activePreview.code}
                      </Badge>
                    )}
                    {activePreview.scope && (
                      <Badge variant={getScopeBadgeVariant(activePreview.scope)}>{activePreview.scope}</Badge>
                    )}
                    <Badge variant="secondary" className="tabular-nums">
                      <Clock className="mr-1 h-3 w-3" aria-hidden="true" />
                      {formatSlaDays(activeTotalSla)}
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-slate-50">{activePreview.name}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">{activePreview.description}</p>
                </div>

                <div className="space-y-2">
                  {previewUnitsWithSchedule.map((unit) => {
                    const microCount = unit.microSteps?.length || 0;
                    const unitMetaSummary = [
                      unit.category,
                      unit.serviceRole,
                      `${unit.slaHours}h SLA`
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    return (
                      <SmartDrawer
                        key={unit.id}
                        id={`tpl-unit-${unit.id}`}
                        title={unit.title}
                        icon={<span className="text-[11px] font-bold tabular-nums">{unit.displayOrder}</span>}
                        hasChange={microCount > 0 || Boolean(unit.isValidationRequired)}
                        lastStep={unitMetaSummary}
                        updatedAt={format(unit.computedDueDate, 'dd MMM · HH:mm', { locale: fr })}
                        totalItems={microCount}
                        bodyClassName="space-y-3 p-4"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {unit.category && (
                            <Badge variant="secondary" className="text-[10px]">
                              {unit.category}
                            </Badge>
                          )}
                          {unit.serviceRole && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-blue-500/10 px-2 py-0.5 text-[10px] font-medium text-blue-700">
                              <Briefcase className="h-2.5 w-2.5" aria-hidden="true" />
                              {unit.serviceRole}
                            </span>
                          )}
                          {unit.customType && (
                            <span className="rounded-full bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] font-medium text-slate-400">
                              {unit.customType}
                            </span>
                          )}
                          {unit.isValidationRequired && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                              <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
                              Validation requise
                            </span>
                          )}
                          <span className="ml-auto text-xs font-semibold text-emerald-700 tabular-nums">
                            {unit.slaHours}h SLA · Éch. {format(unit.computedDueDate, 'dd MMM · HH:mm', { locale: fr })}
                          </span>
                        </div>

                        {unit.microSteps && unit.microSteps.length > 0 ? (
                          <ul className="space-y-1.5 border-t border-[var(--surface-hairline)] pt-2.5">
                            {unit.microSteps.map((ms, mIdx) => (
                              <li key={mIdx} className="flex items-start gap-2 text-xs text-slate-300">
                                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500/70" aria-hidden="true" />
                                <span>{ms}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-400">Aucune micro-étape prédéfinie pour cette unité.</p>
                        )}
                      </SmartDrawer>
                    );
                  })}
                </div>
              </div>
            </SmartDrawerGroup>
          )}
        </div>
      </div>
    </Modal>
  );
}
