import React, { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, ClipboardList, Inbox, Plus, Send, XCircle } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { getVisibleSites } from '../../lib/scope';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import type { NeedRequest, Priority } from '../../types';

interface NeedRequestsPortalModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: 'submit' | 'inbox';
  onConvertToOperation: (need: NeedRequest) => void;
}

export function NeedRequestsPortalModal({
  isOpen,
  onClose,
  initialMode = 'inbox',
  onConvertToOperation
}: NeedRequestsPortalModalProps) {
  const {
    needRequests,
    sites,
    users,
    globalRules,
    currentUser,
    getScope,
    hasPermission,
    addNeedRequest,
    updateNeedRequest,
    showToast
  } = useStore();

  const [tab, setTab] = useState<'inbox' | 'submit'>(initialMode);
  const userScope = getScope(currentUser);
  const visibleSites = useMemo(() => getVisibleSites(sites, currentUser, userScope), [sites, currentUser, userScope]);
  const siteMap = useMemo(() => new Map((sites || []).map((s) => [s.id, s.name])), [sites]);
  const userMap = useMemo(() => new Map((users || []).map((u) => [u.id, u.name])), [users]);
  const departments = globalRules?.departments?.length
    ? globalRules.departments
    : ['Production', 'Maintenance', 'Logistique', 'Qualité', 'Achat', 'IT / DSI'];

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [siteId, setSiteId] = useState(currentUser?.siteId || visibleSites[0]?.id || '');
  const [department, setDepartment] = useState(currentUser?.department || departments[0] || 'Maintenance');
  const [priority, setPriority] = useState<Priority>('Normale');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('Unité');
  const [estimatedAmountDZD, setEstimatedAmountDZD] = useState('');
  const [desiredDate, setDesiredDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const canConvert = hasPermission(currentUser, 'tasks.create');
  const canModerate = hasPermission(currentUser, 'tasks.edit');

  const pendingCount = useMemo(
    () => (needRequests || []).filter((n) => n.status === 'Soumise' || n.status === 'En qualification').length,
    [needRequests]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !siteId) return;
    setSubmitting(true);
    const res = await addNeedRequest({
      title: title.trim(),
      description: description.trim(),
      siteId,
      department,
      priority,
      quantity: Math.max(0.01, Number(quantity) || 1),
      unit: unit.trim() || 'Unité',
      estimatedAmountDZD: estimatedAmountDZD ? Number(estimatedAmountDZD) : undefined,
      desiredDate: desiredDate || undefined
    });
    setSubmitting(false);
    if (res.ok) {
      showToast({ message: `Demande de besoin ${res.item?.reference || ''} soumise aux Achats`, type: 'success' });
      setTitle('');
      setDescription('');
      setQuantity('1');
      setEstimatedAmountDZD('');
      setDesiredDate('');
      setTab('inbox');
    } else {
      showToast({ message: res.error || 'Échec de soumission', type: 'error' });
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Portail Demandes de Besoin Terrain"
      subtitle="Soumission simplifiée par les sites/ateliers et qualification en 1 clic vers une opération PUMA"
      size="xl"
      testId="need-requests-portal-modal"
      headerRight={
        <div className="liquid-pill inline-flex rounded-xl p-1">
          <button
            type="button"
            onClick={() => setTab('inbox')}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
              tab === 'inbox' ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs' : 'text-slate-400'
            }`}
          >
            <Inbox className="h-3.5 w-3.5" /> File ({pendingCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('submit')}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium ${
              tab === 'submit' ? 'bg-[var(--surface-glass-strong)] text-emerald-700 shadow-xs' : 'text-slate-400'
            }`}
          >
            <Plus className="h-3.5 w-3.5" /> Soumettre un besoin
          </button>
        </div>
      }
    >
      <div className="p-6">
        {tab === 'submit' ? (
          <form onSubmit={handleSubmit} className="mx-auto max-w-2xl space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">Désignation du besoin *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Roulements SKF 6312 pour broyeur ligne 2"
                  className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Site concerné *</label>
                <select
                  required
                  value={siteId}
                  onChange={(e) => setSiteId(e.target.value)}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  {visibleSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Service / Atelier</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  {departments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Urgence</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as Priority)}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                >
                  <option value="Faible">Faible</option>
                  <option value="Normale">Normale</option>
                  <option value="Haute">Haute</option>
                  <option value="Urgent">Urgent (Arrêt ligne / HSE)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Quantité</label>
                  <input
                    type="number"
                    min={0.01}
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="liquid-input h-10 w-full rounded-xl px-3 text-right text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Unité</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="Pièce, Kg, Lot…"
                    className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Estimation budget (DZD, optionnel)</label>
                <input
                  type="number"
                  min={0}
                  value={estimatedAmountDZD}
                  onChange={(e) => setEstimatedAmountDZD(e.target.value)}
                  placeholder="0"
                  className="liquid-input h-10 w-full rounded-xl px-3 text-right text-sm tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Date souhaitée</label>
                <input
                  type="date"
                  value={desiredDate}
                  onChange={(e) => setDesiredDate(e.target.value)}
                  className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">Précisions techniques / Référence pièce</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Spécifications techniques, machine concernée, impact opérationnel…"
                  className="liquid-input w-full rounded-xl p-3 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setTab('inbox')}>
                Voir la file
              </Button>
              <Button type="submit" disabled={submitting}>
                <Send className="h-4 w-4" /> Transmettre aux Achats
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            {(needRequests || []).length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-12 text-center">
                <ClipboardList className="mx-auto mb-2 h-8 w-8 text-slate-400 opacity-60" />
                <p className="text-sm font-medium text-[var(--foreground)]">Aucune demande de besoin en attente</p>
                <p className="mt-1 text-xs text-slate-400">
                  Les sites et ateliers peuvent soumettre leurs besoins ici avant qualification Achats.
                </p>
                <Button type="button" size="sm" className="mt-4" onClick={() => setTab('submit')}>
                  <Plus className="h-3.5 w-3.5" /> Soumettre un besoin
                </Button>
              </div>
            ) : (
              (needRequests || []).map((nr) => (
                <div
                  key={nr.id}
                  className="liquid-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                        {nr.reference}
                      </span>
                      <Badge
                        variant={
                          nr.status === 'Convertie'
                            ? 'success'
                            : nr.status === 'Rejetée'
                              ? 'destructive'
                              : nr.status === 'En qualification'
                                ? 'warning'
                                : 'default'
                        }
                      >
                        {nr.status}
                      </Badge>
                      <Badge variant={nr.priority === 'Urgent' ? 'destructive' : 'secondary'}>{nr.priority}</Badge>
                      <span className="text-[11px] text-slate-400">
                        {siteMap.get(nr.siteId) || nr.siteId} · {nr.department}
                      </span>
                    </div>
                    <h4 className="text-sm font-semibold text-[var(--foreground)]">{nr.title}</h4>
                    <p className="text-slate-400">
                      Qté : <strong>{nr.quantity} {nr.unit}</strong>
                      {nr.estimatedAmountDZD ? ` · Estimé ${nr.estimatedAmountDZD.toLocaleString('fr-FR')} DZD` : ''} · Demandé par{' '}
                      {userMap.get(nr.requesterId) || nr.requesterId}
                    </p>
                    {nr.description && <p className="text-[11px] text-slate-400">{nr.description}</p>}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {nr.status !== 'Convertie' && nr.status !== 'Rejetée' && canConvert && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => {
                          onClose();
                          onConvertToOperation(nr);
                        }}
                      >
                        Convertir en opération <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {nr.status === 'Soumise' && canModerate && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => updateNeedRequest(nr.id, { status: 'En qualification' })}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Qualifier
                      </Button>
                    )}
                    {nr.status !== 'Convertie' && nr.status !== 'Rejetée' && canModerate && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          updateNeedRequest(nr.id, { status: 'Rejetée', rejectionReason: 'Non retenue en qualification' })
                        }
                      >
                        <XCircle className="h-3.5 w-3.5 text-red-500" /> Rejeter
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
