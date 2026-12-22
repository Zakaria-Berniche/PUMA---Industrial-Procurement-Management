import React, { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ComparisonMatrix, ComparisonOption } from '../../types';
import { useStore } from '../../store/useStore';
import { Plus, Trash2, Download, CheckCircle2, BarChart3, Save, Info, Lightbulb, Award } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Modal } from '../ui/Modal';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import { presentPdf } from '../../lib/pdfUtils';
import { normalizeShortText } from '../../lib/textNormalization';

interface ComparisonMatrixProps {
  isOpen?: boolean;
  taskId?: string;
  initialMatrix?: ComparisonMatrix;
  onClose: () => void;
}

function snapPct(v: number): number {
  return Math.round(Math.max(0, Math.min(100, v)) / 5) * 5;
}

export function ComparisonMatrixModule({ isOpen = true, taskId: initialTaskId, initialMatrix, onClose }: ComparisonMatrixProps) {
  const {
    addComparisonMatrix,
    updateComparisonMatrix,
    updateObjective,
    objectives,
    analysisSettings,
    reportConfig,
    currentUser,
    hasPermission,
    inputGovernance,
    showToast
  } = useStore();
  const [searchParams] = useSearchParams();
  const taskId = initialTaskId || searchParams.get('taskId');

  const linkedTask = useMemo(() => objectives.find((o) => o.id === taskId), [objectives, taskId]);
  const canEditTask = hasPermission(currentUser, 'tasks.edit');

  const [matrix, setMatrix] = useState<ComparisonMatrix>(
    () =>
      initialMatrix || {
        id: `matrix_${Date.now()}`,
        taskId,
        title: 'Analyse & Comparaison',
        productName: '',
        criteria: analysisSettings.defaultCriteria,
        options: [
          { id: 'o1', name: 'Fournisseur A', values: {}, score: 0, pros: [], cons: [] },
          { id: 'o2', name: 'Fournisseur B', values: {}, score: 0, pros: [], cons: [] }
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }
  );

  const matrixWithScores = useMemo(() => {
    const updatedOptions = matrix.options.map((opt) => {
      let totalWeightedScore = 0;
      let totalPossibleWeight = 0;

      matrix.criteria.forEach((crit) => {
        const value = parseFloat(opt.values[crit.id] as string) || 0;
        let score: number;

        if (crit.type === 'numeric') {
          const allValues = matrix.options.map((o) => parseFloat(o.values[crit.id] as string) || 0);
          const minVal = Math.min(...allValues);
          const maxVal = Math.max(...allValues);

          if (crit.betterDirection === 'lower') {
            score = value === 0 ? 0 : (minVal / value) * 10;
          } else {
            score = maxVal === 0 ? 0 : (value / maxVal) * 10;
          }
        } else {
          score = value;
        }

        totalWeightedScore += score * crit.weight;
        totalPossibleWeight += 10 * crit.weight;
      });

      const finalScore = totalPossibleWeight > 0 ? Math.round((totalWeightedScore / totalPossibleWeight) * 100) : 0;

      return { ...opt, score: finalScore };
    });

    return { ...matrix, options: updatedOptions };
  }, [matrix]);

  const handleAddOption = () => {
    const newOpt: ComparisonOption = {
      id: `o_${Date.now()}`,
      name: `Fournisseur ${String.fromCharCode(65 + matrix.options.length)}`,
      values: {},
      score: 0,
      pros: [],
      cons: []
    };
    setMatrix({ ...matrix, options: [...matrix.options, newOpt] });
  };

  const updateOptionValue = (optId: string, critId: string, value: string) => {
    setMatrix({
      ...matrix,
      options: matrix.options.map((o) =>
        o.id === optId ? { ...o, values: { ...o.values, [critId]: value } } : o
      )
    });
  };

  const winnerOption = useMemo(() => {
    const sorted = [...matrixWithScores.options].sort((a, b) => b.score - a.score);
    return sorted[0] || null;
  }, [matrixWithScores.options]);

  const detectedWinnerPrice = useMemo(() => {
    if (!winnerOption) return null;
    const priceCrit = matrix.criteria.find(
      (c) =>
        /prix|co[uû]t|montant|tarif|budget|tco/i.test(c.label) ||
        /dzd|da|eur|€|usd|\$/i.test(c.unit || '')
    );
    if (!priceCrit) return null;
    const parsed = parseFloat(String(winnerOption.values[priceCrit.id] || ''));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }, [winnerOption, matrix.criteria]);

  const handleApplyWinnerToObjective = async () => {
    if (!linkedTask || !winnerOption || !canEditTask) return;
    if (initialMatrix) {
      await updateComparisonMatrix(matrixWithScores);
    } else {
      await addComparisonMatrix(matrixWithScores);
    }
    await updateObjective({
      ...linkedTask,
      supplierName: winnerOption.name,
      ...(detectedWinnerPrice ? { quoteAmount: detectedWinnerPrice } : {})
    });
    showToast({
      message: `Fournisseur retenu « ${winnerOption.name} » appliqué à « ${linkedTask.title} »`,
      type: 'success'
    });
    onClose();
  };

  const handleSave = async () => {
    if (initialMatrix) {
      await updateComparisonMatrix(matrixWithScores);
    } else {
      await addComparisonMatrix(matrixWithScores);
    }
    onClose();
  };

  const exportPDF = () => {
    const doc = new jsPDF('p', 'mm', reportConfig?.pageSize || 'a4');
    const docWithAutoTable = doc as jsPDF & {
      lastAutoTable?: { finalY: number };
    };

    doc.setFillColor(30, 41, 59);
    doc.rect(0, 0, 210, 45, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.text("RAPPORT D'ANALYSE & COMPARAISON", 20, 24);

    doc.setFontSize(10);
    doc.text(`Produit : ${matrix.productName || 'Non spécifié'}`, 20, 35);
    doc.text(`Généré le : ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 145, 35);

    const head = [['CRITÈRES', ...matrixWithScores.options.map((o) => o.name.toUpperCase())]];
    const body = matrix.criteria.map((crit) => [
      `${crit.label} (${crit.unit || 'unit'})`,
      ...matrixWithScores.options.map((o) => `${o.values[crit.id] || '0'} ${crit.unit || ''}`)
    ]);
    body.push(['SCORE FINAL (%)', ...matrixWithScores.options.map((o) => `${o.score}%`)]);

    autoTable(doc, {
      startY: 50,
      head,
      body,
      theme: 'grid',
      headStyles: { fillColor: [51, 65, 85], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 4 },
      columnStyles: { 0: { fontStyle: 'bold', fillColor: [248, 250, 252] } }
    });

    const winner = [...matrixWithScores.options].sort((a, b) => b.score - a.score)[0];
    const currentY = (docWithAutoTable.lastAutoTable?.finalY || 100) + 20;

    if (winner) {
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(13);
      doc.text('RECOMMANDATION FINALE', 20, currentY + 10);
      doc.setFontSize(11);
      doc.text(`Solution recommandée : ${winner.name}`, 20, currentY + 20);
      doc.text(`Score pondéré : ${winner.score}%`, 20, currentY + 28);
    }

    presentPdf(doc, `Comparaison_${taskId || matrix.id}.pdf`, reportConfig?.openMode ?? 'new_tab');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      testId="comparison-matrix-modal"
      headerLeft={
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-blue-500/12 text-blue-600">
          <BarChart3 className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title={matrix.title}
      subtitle={
        <span className="mt-1 flex flex-wrap items-center gap-2">
          {linkedTask && <Badge variant="default">Lié à : {linkedTask.title}</Badge>}
          <input
            value={matrix.productName || ''}
            title="Nom du produit ou service"
            placeholder="Objet / produit comparé…"
            onChange={(e) => setMatrix({ ...matrix, productName: e.target.value })}
            onBlur={(e) => {
              const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
              if (res.changed) setMatrix((prev) => ({ ...prev, productName: res.value }));
            }}
            className="liquid-input h-8 w-56 rounded-lg px-2.5 text-xs placeholder:text-slate-400"
          />
        </span>
      }
      headerRight={
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={exportPDF}>
            <Download className="h-4 w-4" aria-hidden="true" /> Ouvrir PDF
          </Button>
          <Button type="button" size="sm" onClick={handleSave}>
            <Save className="h-4 w-4" aria-hidden="true" /> Enregistrer
          </Button>
        </div>
      }
      bodyClassName="flex flex-col p-0 overflow-hidden"
    >
      <SmartDrawerGroup className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <SmartDrawerToolbar />

        <div className="flex-1 space-y-3 overflow-y-auto p-6 custom-scrollbar">
          {/* 1. Heavy Comparison Table SmartDrawer */}
          <SmartDrawer
            id="matrix-table"
            title="Tableau comparatif pondéré"
            icon={<BarChart3 className="h-3.5 w-3.5" />}
            heavy
            hasChange
            defaultOpen={!initialMatrix}
            lastStep={
              winnerOption && winnerOption.score > 0
                ? `En tête : ${winnerOption.name} (${winnerOption.score}%)`
                : `${matrixWithScores.options.length} options · ${matrix.criteria.length} critères`
            }
            updatedAt={matrix.updatedAt}
            totalItems={matrixWithScores.options.length}
            seenKey={`matrix:${matrix.id}:table`}
            changeFingerprint={`${matrix.updatedAt}:${matrixWithScores.options.length}:${winnerOption?.score || 0}`}
            bodyClassName="space-y-4 p-4"
          >
            <div className="flex flex-wrap items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMatrix({ ...matrix, criteria: analysisSettings.defaultCriteria })}
              >
                <Lightbulb className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" /> Réinitialiser les critères
              </Button>
            </div>

            <div className="liquid-glass overflow-x-auto rounded-2xl">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)]">
                    <th className="w-64 border-r border-[var(--surface-hairline)] p-4 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Critères standards
                    </th>
                    {matrixWithScores.options.map((opt) => (
                      <th
                        key={opt.id}
                        className="group relative min-w-[200px] border-r border-[var(--surface-hairline)] p-4"
                        title={opt.name}
                      >
                        <div className="flex flex-col gap-2">
                          <input
                            value={opt.name}
                            title="Nom de l'option"
                            onChange={(e) =>
                              setMatrix({
                                ...matrix,
                                options: matrix.options.map((o) =>
                                  o.id === opt.id ? { ...o, name: e.target.value } : o
                                )
                              })
                            }
                            className="w-full border-none bg-transparent text-xs font-semibold text-slate-50 focus:outline-none"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    opt.score > 70 ? 'bg-emerald-500' : opt.score > 40 ? 'bg-amber-500' : 'bg-red-500'
                                  } w-p-${snapPct(opt.score)}`}
                                />
                              </div>
                              <span
                                className={`text-xs font-semibold tabular-nums ${
                                  opt.score > 70 ? 'text-emerald-600' : 'text-slate-400'
                                }`}
                              >
                                {opt.score}%
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setMatrix({
                                  ...matrix,
                                  options: matrix.options.filter((o) => o.id !== opt.id)
                                })
                              }
                              aria-label={`Supprimer ${opt.name}`}
                              title="Supprimer cette option"
                              className="cursor-pointer rounded-lg p-1 text-slate-400 opacity-0 transition-all hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </th>
                    ))}
                    <th className="w-14 p-3 text-center">
                      <button
                        type="button"
                        onClick={handleAddOption}
                        aria-label="Ajouter une option à comparer"
                        title="Ajouter une colonne"
                        className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-emerald-500/14 text-emerald-600 transition-colors hover:bg-emerald-600 hover:text-white"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--surface-hairline)]">
                  {matrix.criteria.map((crit) => (
                    <tr key={crit.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                      <td className="border-r border-[var(--surface-hairline)] p-4">
                        <div className="flex flex-col gap-0.5">
                          <span className="text-xs font-semibold text-slate-100">{crit.label}</span>
                          <span className="text-[11px] text-slate-400 tabular-nums">
                            Unité : {crit.unit || '—'} · Poids ×{crit.weight}
                          </span>
                        </div>
                      </td>
                      {matrixWithScores.options.map((opt) => (
                        <td key={opt.id} className="border-r border-[var(--surface-hairline)] p-3">
                          <div className="relative">
                            <input
                              type="number"
                              value={String(opt.values[crit.id] || '')}
                              title={`Valeur pour ${crit.label}`}
                              onChange={(e) => updateOptionValue(opt.id, crit.id, e.target.value)}
                              className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 pr-12 text-sm font-semibold tabular-nums"
                            />
                            {crit.unit && (
                              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-medium text-slate-400">
                                {crit.unit}
                              </span>
                            )}
                          </div>
                        </td>
                      ))}
                      <td className="p-3" />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SmartDrawer>

          {/* 2. Weighted Ranking SmartDrawer */}
          <SmartDrawer
            id="matrix-ranking"
            title="Classement pondéré"
            icon={<Info className="h-3.5 w-3.5" />}
            hasChange={Boolean(winnerOption && winnerOption.score > 0)}
            lastStep={
              winnerOption && winnerOption.score > 0
                ? `#1 ${winnerOption.name} — ${winnerOption.score}%`
                : 'En attente de saisie chiffrée'
            }
            updatedAt={matrix.updatedAt}
            totalItems={matrixWithScores.options.length}
            seenKey={`matrix:${matrix.id}:ranking`}
            changeFingerprint={`${winnerOption?.id || ''}:${winnerOption?.score || 0}`}
            bodyClassName="space-y-3 p-4"
          >
            {[...matrixWithScores.options]
              .sort((a, b) => b.score - a.score)
              .map((opt, i) => (
                <div
                  key={opt.id}
                  className="liquid-surface flex items-center justify-between rounded-xl px-4 py-3"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--surface-glass-strong)] text-xs font-bold text-slate-300 tabular-nums">
                      #{i + 1}
                    </span>
                    <span className="text-xs font-semibold text-slate-100">{opt.name}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className={`h-full rounded-full bg-emerald-500 transition-all w-p-${snapPct(opt.score)}`}
                      />
                    </div>
                    <span className="text-xs font-semibold text-slate-200 tabular-nums">{opt.score}%</span>
                  </div>
                </div>
              ))}
          </SmartDrawer>

          {/* 3. Decision Aid & Apply Winner SmartDrawer */}
          <SmartDrawer
            id="matrix-decision"
            title="Aide à la décision & Application"
            icon={<Lightbulb className="h-3.5 w-3.5" />}
            hasAlert={Boolean(linkedTask && winnerOption && winnerOption.score > 0 && canEditTask)}
            alertLabel="Gagnant prêt"
            lastStep={
              linkedTask && winnerOption && winnerOption.score > 0
                ? `Meilleure offre : ${winnerOption.name} (${winnerOption.score}%)`
                : 'Pondération centralisée et export direction'
            }
            bodyClassName="space-y-3 p-4 text-xs leading-relaxed text-slate-300"
          >
            <p>
              Le moteur compare les valeurs saisies et calcule automatiquement un score pondéré sur 100 %. Plus le
              score est élevé, plus l’option est alignée avec vos critères.
            </p>
            <ul className="space-y-2">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                Comparaison objective sur données chiffrées réelles.
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                Pondération centralisée définie dans les paramètres d’analyse.
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
                Export PDF prêt pour archivage et validation direction.
              </li>
            </ul>
            {linkedTask && winnerOption && winnerOption.score > 0 && canEditTask && (
              <div className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-3.5">
                <p className="text-xs font-semibold text-emerald-700">
                  Meilleure offre : {winnerOption.name} ({winnerOption.score}%)
                  {detectedWinnerPrice
                    ? ` · ${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(detectedWinnerPrice)} ${linkedTask.currency || 'DZD'}`
                    : ''}
                </p>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyWinnerToObjective}
                  className="mt-2.5 w-full"
                >
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  Appliquer le gagnant à l’opération
                </Button>
              </div>
            )}
          </SmartDrawer>
        </div>
      </SmartDrawerGroup>
    </Modal>
  );
}
