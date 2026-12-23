import React, { useMemo, useState } from 'react';
import { addDays, format } from 'date-fns';
import { Copy, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { getVisibleSites } from '../../lib/scope';
import { computeOperationDurationDaysClient } from '../../lib/recurrenceUtils';
import { normalizeOperationTitle } from '../../lib/textNormalization';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/button';
import type { Objective, Priority } from '../../types';

interface DuplicateOperationModalProps {
  source: Objective | null;
  isOpen: boolean;
  onClose: () => void;
  onDuplicated?: (created: Objective, openCreated: boolean) => void;
  onOpenFullEditor?: (source: Objective) => void;
  zIndexClass?: string;
}

const PRIORITIES: Priority[] = ['Faible', 'Normale', 'Haute', 'Urgent'];

function buildInitialDuplicateTitle(sourceTitle: string, maxLen: number): string {
  const cleanBase = sourceTitle.replace(/\s*\(Copie(?:\s+\d+)?\)\s*$/i, '').trim();
  const suffix = ' (Copie)';
  const limit = Math.max(20, maxLen || 120);
  const clipped = cleanBase.length > limit - suffix.length ? cleanBase.slice(0, limit - suffix.length).trimEnd() : cleanBase;
  return `${clipped}${suffix}`;
}

export function DuplicateOperationModal({
  source,
  isOpen,
  onClose,
  onDuplicated,
  onOpenFullEditor,
  zIndexClass = 'z-[80]'
}: DuplicateOperationModalProps) {
  if (!isOpen || !source) return null;
  return (
    <DuplicateOperationModalContent
      key={source.id}
      source={source}
      onClose={onClose}
      onDuplicated={onDuplicated}
      onOpenFullEditor={onOpenFullEditor}
      zIndexClass={zIndexClass}
    />
  );
}

function DuplicateOperationModalContent({
  source,
  onClose,
  onDuplicated,
  onOpenFullEditor,
  zIndexClass
}: {
  source: Objective;
  onClose: () => void;
  onDuplicated?: (created: Objective, openCreated: boolean) => void;
  onOpenFullEditor?: (source: Objective) => void;
  zIndexClass: string;
}) {
  const {
    sites,
    users,
    currentUser,
    getScope,
    inputGovernance,
    duplicateObjective,
    deleteObjective,
    showToast
  } = useStore();

  const userScope = getScope(currentUser);
  const allowedSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);
  const durationDays = useMemo(() => computeOperationDurationDaysClient(source), [source]);

  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const defaultDueStr = format(addDays(new Date(), durationDays), 'yyyy-MM-dd');

  const [title, setTitle] = useState(() =>
    buildInitialDuplicateTitle(source.title, inputGovernance?.titleMaxLength || 120)
  );
  const [startDate, setStartDate] = useState(todayStr);
  const [dueDate, setDueDate] = useState(defaultDueStr);
  const [siteId, setSiteId] = useState(() =>
    allowedSites.some((s) => s.id === source.siteId) ? source.siteId : allowedSites[0]?.id || source.siteId
  );
  const [assigneeId, setAssigneeId] = useState(source.assigneeId);
  const [priority, setPriority] = useState<Priority>(source.priority);
  const [includeWorkflow, setIncludeWorkflow] = useState(true);
  const [includeFinancials, setIncludeFinancials] = useState(true);
  const [includeTags, setIncludeTags] = useState(true);
  const [includeCustomFields, setIncludeCustomFields] = useState(true);
  const [openAfterCreate, setOpenAfterCreate] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stepCount = useMemo(
    () => (source.blocks || []).reduce((acc, b) => acc + (b.tasks || []).length, 0),
    [source.blocks]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeOperationTitle(title, inputGovernance).value;
    if (!normalized || normalized.length < (inputGovernance?.titleMinLength || 3)) {
      setErrorMsg(`Le titre doit contenir au moins ${inputGovernance?.titleMinLength || 3} caractères.`);
      return;
    }
    if (dueDate && startDate && new Date(dueDate) < new Date(startDate)) {
      setErrorMsg("La date d'échéance doit être postérieure ou égale à la date d'ouverture.");
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    const created = await duplicateObjective(source.id, {
      title: normalized,
      startDate: new Date(`${startDate}T08:00:00.000Z`).toISOString(),
      dueDate: new Date(`${dueDate}T17:00:00.000Z`).toISOString(),
      siteId,
      assigneeId,
      priority,
      includeWorkflow,
      includeFinancials,
      includeTags,
      includeCustomFields
    });
    setIsSubmitting(false);

    if (!created) return;

    showToast({
      message: `Opération dupliquée : « ${created.title} »`,
      type: 'success',
      durationMs: 6500,
      undoLabel: 'Supprimer la copie',
      onUndo: () => {
        void deleteObjective(created.id);
      }
    });
    onClose();
    onDuplicated?.(created, openAfterCreate);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="md"
      zIndexClass={zIndexClass}
      preventClose={isSubmitting}
      testId="duplicate-operation-modal"
      headerLeft={
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/14 text-emerald-700">
          <Copy className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title="Dupliquer l’opération"
      subtitle={`Copie de « ${source.title} »`}
      bodyClassName="p-6"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {onOpenFullEditor ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isSubmitting}
              onClick={() => {
                onClose();
                onOpenFullEditor(source);
              }}
              className="text-slate-300 hover:text-[var(--foreground)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Modifier dans l’éditeur complet
            </Button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={isSubmitting} onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" form="duplicate-operation-form" size="sm" disabled={isSubmitting}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {isSubmitting ? 'Duplication…' : 'Dupliquer l’opération'}
            </Button>
          </div>
        </div>
      }
    >
      <form id="duplicate-operation-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Title */}
        <div className="space-y-1.5">
          <label htmlFor="duplicate-op-title" className="block text-xs font-semibold text-slate-300">
            Titre de la nouvelle opération <span className="text-emerald-600">*</span>
          </label>
          <input
            id="duplicate-op-title"
            type="text"
            required
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setErrorMsg(null);
            }}
            onBlur={(e) => {
              const res = normalizeOperationTitle(e.target.value, inputGovernance);
              if (res.changed) setTitle(res.value);
            }}
            className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm text-[var(--foreground)]"
          />
        </div>

        {/* Dates */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="duplicate-op-start" className="block text-xs font-semibold text-slate-300">
              Date de début
            </label>
            <input
              id="duplicate-op-start"
              type="date"
              required
              value={startDate}
              onChange={(e) => {
                const nextStart = e.target.value;
                setStartDate(nextStart);
                if (nextStart) {
                  setDueDate(format(addDays(new Date(`${nextStart}T08:00:00Z`), durationDays), 'yyyy-MM-dd'));
                }
              }}
              className="liquid-input h-9.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)]"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="duplicate-op-due" className="block text-xs font-semibold text-slate-300">
              Date limite
            </label>
            <input
              id="duplicate-op-due"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="liquid-input h-9.5 w-full rounded-xl px-3 text-xs tabular-nums text-[var(--foreground)]"
            />
          </div>
        </div>

        {/* Site, Assignee, Priority */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="duplicate-op-site" className="block text-xs font-semibold text-slate-300">
              Site
            </label>
            <select
              id="duplicate-op-site"
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
              className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-2.5 text-xs text-[var(--foreground)]"
            >
              {allowedSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="duplicate-op-assignee" className="block text-xs font-semibold text-slate-300">
              Responsable
            </label>
            <select
              id="duplicate-op-assignee"
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-2.5 text-xs text-[var(--foreground)]"
            >
              {(users || []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="duplicate-op-priority" className="block text-xs font-semibold text-slate-300">
              Priorité
            </label>
            <select
              id="duplicate-op-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className="liquid-input h-9.5 w-full cursor-pointer rounded-xl px-2.5 text-xs text-[var(--foreground)]"
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Elements to copy */}
        <div className="liquid-surface space-y-2.5 rounded-2xl p-4">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            <Sparkles className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            Éléments à reprendre sur la copie
          </p>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={includeWorkflow}
              onChange={(e) => setIncludeWorkflow(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-emerald-600"
            />
            <span>
              Étapes à suivre ({stepCount} étape{stepCount > 1 ? 's' : ''} remises à zéro)
            </span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={includeFinancials}
              onChange={(e) => setIncludeFinancials(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-emerald-600"
            />
            <span>Fournisseur, budget et montants</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={includeTags}
              onChange={(e) => setIncludeTags(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-emerald-600"
            />
            <span>Mots-clés ({(source.tags || []).length})</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={includeCustomFields}
              onChange={(e) => setIncludeCustomFields(e.target.checked)}
              className="h-4 w-4 cursor-pointer accent-emerald-600"
            />
            <span>Champs libres ({Object.keys(source.customFields || {}).length})</span>
          </label>

          <p className="border-t border-[var(--surface-hairline)] pt-2 text-[11px] text-slate-400">
            Les commentaires, documents et l’historique ne sont pas copiés.
          </p>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--foreground)]">
          <input
            type="checkbox"
            checked={openAfterCreate}
            onChange={(e) => setOpenAfterCreate(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-emerald-600"
          />
          <span>Ouvrir la nouvelle opération immédiatement après duplication</span>
        </label>

        {errorMsg && (
          <p role="alert" className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700">
            {errorMsg}
          </p>
        )}
      </form>
    </Modal>
  );
}
