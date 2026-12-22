import React, { useMemo, useState, useCallback } from 'react';
import { subDays } from 'date-fns';
import { useStore } from '../store/useStore';
import {
  Users,
  TrendingUp,
  Zap,
  Target,
  Award,
  Medal,
  ChevronRight,
  Activity,
  Timer,
  Trophy,
  Brain
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  LineChart,
  Line
} from 'recharts';
import { motion } from 'framer-motion';
import { Badge } from './ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { InfoTooltip } from './ui/InfoTooltip';
import { canViewObjective, getVisibleSites } from '../lib/scope';
import { resolveObjectiveScope } from '../lib/slaUtils';

type BadgeId = 'veteran' | 'flash' | 'sniper' | 'expert';

interface EarnedBadge {
  id: BadgeId;
  label: string;
  colorClass: string;
}

const BADGE_ICON_MAP: Record<BadgeId, React.ElementType> = {
  veteran: Trophy,
  flash: Zap,
  sniper: Target,
  expert: Brain
};

const SITE_PALETTE = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#0ea5e9', '#ec4899'];

export function PerformanceDashboard() {
  const { objectives, users, sites, workflowTemplates, currentUser, getScope, privacyMode } = useStore();
  const [selectedCollabId, setSelectedCollabId] = useState<string | null>(null);
  const [nowRefMs] = useState<number>(() => Date.now());

  const userScope = getScope(currentUser);
  const maskClass = privacyMode ? 'privacy-mask' : '';

  const visibleSites = useMemo(
    () => getVisibleSites(sites || [], currentUser, userScope),
    [sites, currentUser, userScope]
  );

  const visibleSiteIdSet = useMemo(() => new Set(visibleSites.map((s) => s.id)), [visibleSites]);

  const scopedObjectives = useMemo(() => {
    return (objectives || []).filter(
      (o) => o.type !== 'Consultation Fournisseur' && canViewObjective(o, currentUser, userScope)
    );
  }, [objectives, currentUser, userScope]);

  const collaborators = useMemo(() => {
    const assigneeIds = new Set(scopedObjectives.map((o) => o.assigneeId));
    return (users || []).filter((u) => {
      if (u.role !== 'Collaborateur' && u.role !== 'Responsable Local') return false;
      if (userScope === 'global') return true;
      return (u.siteId && visibleSiteIdSet.has(u.siteId)) || assigneeIds.has(u.id);
    });
  }, [users, scopedObjectives, userScope, visibleSiteIdSet]);

  const getBadges = useCallback(
    (collabId: string): EarnedBadge[] => {
      const collabObjectives = scopedObjectives.filter((o) => o.assigneeId === collabId && o.status === 'Terminé');
      const badges: EarnedBadge[] = [];

      if (collabObjectives.length >= 10) {
        badges.push({ id: 'veteran', label: 'Vétéran', colorClass: 'text-amber-500' });
      }

      const fastTasks = collabObjectives.filter((o) => {
        const sla = o.totalSlaHours || 48;
        const spent = (o.totalTimeSpentMinutes || 0) / 60;
        return spent > 0 && spent < sla * 0.5;
      });
      if (fastTasks.length >= 3) {
        badges.push({ id: 'flash', label: 'Flash', colorClass: 'text-amber-500' });
      }

      const qualityTasks = collabObjectives.filter((o) => o.healthStatus === 'Stable');
      if (qualityTasks.length >= 5) {
        badges.push({ id: 'sniper', label: 'Sniper', colorClass: 'text-emerald-600' });
      }

      if (collabObjectives.length >= 3 && qualityTasks.length === collabObjectives.length) {
        badges.push({ id: 'expert', label: 'Expert', colorClass: 'text-blue-600' });
      }

      return badges;
    },
    [scopedObjectives]
  );

  // Real 6-bucket activity & completion sparkline (last 30 days, 5 days per bucket)
  const getRealTrendData = useCallback(
    (collabId: string) => {
      const now = new Date(nowRefMs);
      const mine = scopedObjectives.filter((o) => o.assigneeId === collabId);
      return Array.from({ length: 6 }, (_, i) => {
        const end = subDays(now, (5 - i) * 5);
        const start = subDays(end, 5);
        const bucketItems = mine.filter((o) => {
          const ref = new Date(o.completedAt || o.createdAt || o.startDate);
          return ref >= start && ref <= end;
        });
        const done = bucketItems.filter((o) => o.status === 'Terminé').length;
        const stable = bucketItems.filter((o) => o.healthStatus === 'Stable').length;
        const score = bucketItems.length > 0 ? Math.round(((done + stable) / (bucketItems.length * 2)) * 100) : 0;
        return { v: score };
      });
    },
    [scopedObjectives, nowRefMs]
  );

  const sitePerformance = useMemo(() => {
    return visibleSites
      .map((site, idx) => {
        const siteObjectives = scopedObjectives.filter((o) => o.siteId === site.id && o.status === 'Terminé');
        const avgTime =
          siteObjectives.length > 0
            ? siteObjectives.reduce((acc, obj) => {
                if (obj.totalTimeSpentMinutes && obj.totalTimeSpentMinutes > 0) {
                  return acc + obj.totalTimeSpentMinutes;
                }
                if (obj.completedAt && obj.createdAt) {
                  const diffMin = Math.max(
                    0,
                    (new Date(obj.completedAt).getTime() - new Date(obj.createdAt).getTime()) / 60_000
                  );
                  return acc + diffMin;
                }
                return acc;
              }, 0) / siteObjectives.length
            : 0;

        return {
          name: site.name,
          avgMinutes: Math.round(avgTime),
          count: siteObjectives.length,
          color: SITE_PALETTE[idx % SITE_PALETTE.length]
        };
      })
      .sort((a, b) => a.avgMinutes - b.avgMinutes);
  }, [scopedObjectives, visibleSites]);

  const teamKPIs = useMemo(() => {
    return collaborators
      .map((collab) => {
        const collabObjectives = scopedObjectives.filter((o) => o.assigneeId === collab.id);
        const finished = collabObjectives.filter((o) => o.status === 'Terminé');

        let iri = 0;
        if (collabObjectives.length > 0) {
          const completionRate = finished.length / collabObjectives.length;
          const timeRatio =
            finished.length > 0
              ? finished.reduce((acc, obj) => {
                  const sla = obj.totalSlaHours || 48;
                  const spent = (obj.totalTimeSpentMinutes || 0) / 60;
                  return acc + (spent > 0 ? Math.min(1.5, sla / spent) : obj.healthStatus === 'Stable' ? 1 : 0.7);
                }, 0) / finished.length
              : 0;

          iri = Math.round(completionRate * timeRatio * 100);
        }

        return {
          ...collab,
          iri: Math.min(iri, 100),
          activeTasks: collabObjectives.filter((o) => o.status !== 'Terminé' && o.status !== 'Annulé').length,
          finishedCount: finished.length,
          badges: getBadges(collab.id),
          trend: getRealTrendData(collab.id)
        };
      })
      .sort((a, b) => b.iri - a.iri);
  }, [scopedObjectives, collaborators, getBadges, getRealTrendData]);

  const selectedCollab = teamKPIs.find((u) => u.id === selectedCollabId) || teamKPIs[0];

  // Real expertise breakdown aligned with Achats Locaux / COMEX / Urgences / CAPEX / Transversal
  const expertiseMatrix = useMemo(() => {
    if (!selectedCollab) return [];
    const collabObjectives = scopedObjectives.filter((o) => o.assigneeId === selectedCollab.id);
    const buckets: Array<{ label: string; match: (o: (typeof collabObjectives)[number]) => boolean }> = [
      {
        label: 'Achats Locaux',
        match: (o) => resolveObjectiveScope(o, workflowTemplates) === 'ACHATS LOCAUX'
      },
      {
        label: 'COMEX (Import / Export)',
        match: (o) => resolveObjectiveScope(o, workflowTemplates) === 'COMEX'
      },
      {
        label: 'Urgences / Fast-Track',
        match: (o) => o.priority === 'Urgent' || o.type === 'Achat Urgent'
      },
      {
        label: 'CAPEX & Projets',
        match: (o) => o.type === 'Achat Projet' || o.type === 'Achat Stratégique'
      },
      {
        label: 'Transversal (KYC / Litiges)',
        match: (o) => resolveObjectiveScope(o, workflowTemplates) === 'TRANSVERSAL'
      }
    ];

    return buckets.map((b) => {
      const subset = collabObjectives.filter(b.match);
      if (subset.length === 0) return { category: b.label, score: 0, count: 0 };
      const doneOrStable = subset.filter((o) => o.status === 'Terminé' || o.healthStatus === 'Stable').length;
      return {
        category: b.label,
        score: Math.round((doneOrStable / subset.length) * 100),
        count: subset.length
      };
    });
  }, [scopedObjectives, selectedCollab, workflowTemplates]);

  // Real top-level group stats (zero hardcoded numbers)
  const groupStats = useMemo(() => {
    const total = scopedObjectives.length;
    const stableCount = scopedObjectives.filter((o) => o.healthStatus === 'Stable').length;
    const efficiencyPct = total > 0 ? Math.round((stableCount / total) * 100) : 100;

    const completed = scopedObjectives.filter((o) => o.status === 'Terminé');
    const withLoggedTime = completed.filter((o) => (o.totalTimeSpentMinutes || 0) > 0 && (o.totalSlaHours || 0) > 0);
    const avgSlaRatio =
      withLoggedTime.length > 0
        ? withLoggedTime.reduce((acc, o) => acc + (o.totalSlaHours || 24) / ((o.totalTimeSpentMinutes || 60) / 60), 0) /
          withLoggedTime.length
        : completed.length > 0
          ? completed.filter((o) => o.healthStatus === 'Stable').length / completed.length
          : 0;

    const totalBadges = teamKPIs.reduce((acc, m) => acc + m.badges.length, 0);

    return {
      efficiencyLabel: `${efficiencyPct}%`,
      efficiencySub: total > 0 ? `${stableCount}/${total} stables` : 'Aucune op.',
      slaRatioLabel: withLoggedTime.length > 0 ? `${avgSlaRatio.toFixed(1)}x` : `${Math.round(avgSlaRatio * 100)}%`,
      slaRatioSub: withLoggedTime.length > 0 ? 'SLA / Réel' : `${completed.length} clôturées`,
      activeCollabs: String(collaborators.length),
      totalBadges: String(totalBadges)
    };
  }, [scopedObjectives, teamKPIs, collaborators.length]);

  return (
    <div className="space-y-6">
      {/* Header Quick Stats — 100% Real Scoped Metrics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: 'Efficacité périmètre',
            value: groupStats.efficiencyLabel,
            icon: Zap,
            color: 'bg-emerald-500/12 text-emerald-600',
            sub: groupStats.efficiencySub
          },
          {
            label: 'Rentabilité SLA',
            value: groupStats.slaRatioLabel,
            icon: TrendingUp,
            color: 'bg-blue-500/12 text-blue-600',
            sub: groupStats.slaRatioSub
          },
          {
            label: 'Collaborateurs actifs',
            value: groupStats.activeCollabs,
            icon: Users,
            color: 'bg-violet-500/12 text-violet-600',
            sub: `${visibleSites.length} site(s)`
          },
          {
            label: 'Distinctions acquises',
            value: groupStats.totalBadges,
            icon: Medal,
            color: 'bg-amber-500/12 text-amber-600',
            sub: 'Calcul temps réel'
          }
        ].map((stat, i) => (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            key={stat.label}
            className="liquid-glass rounded-2xl p-5"
          >
            <div className="flex items-center gap-4">
              <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${stat.color}`}>
                <stat.icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-400">{stat.label}</p>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className={`text-2xl font-bold text-slate-50 tabular-nums ${maskClass}`}>{stat.value}</span>
                  <span className="truncate text-xs font-medium text-emerald-600 tabular-nums">{stat.sub}</span>
                </div>
              </div>
            </div>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <section className="liquid-glass rounded-2xl p-6">
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/12 text-amber-500">
                  <Award className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="flex items-center text-base font-semibold text-slate-50">
                    Classement rentabilité (IRI)
                    <InfoTooltip
                      title="Indice de Rentabilité (IRI)"
                      definition="Score réel combinant le taux de clôture des opérations et le respect des délais SLA sur votre périmètre."
                      howTo="Cliquez sur un collaborateur pour explorer sa matrice d'expertise Achats Locaux / COMEX."
                      impact="Met en lumière la performance réelle sans données estimées."
                      method="(Opérations finies / Totales) × Ratio SLA réel"
                    />
                  </h3>
                  <p className="text-xs text-slate-400">Cliquez sur un profil pour explorer sa matrice d’expertise</p>
                </div>
              </div>
              <Badge variant="success">Données réelles</Badge>
            </div>

            {teamKPIs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-10 text-center text-sm text-slate-400">
                Aucun collaborateur actif sur votre périmètre.
              </div>
            ) : (
              <div className="space-y-2.5">
                {teamKPIs.slice(0, 6).map((member, idx) => {
                  const isSelected = selectedCollab?.id === member.id;
                  return (
                    <button
                      type="button"
                      key={member.id}
                      onClick={() => setSelectedCollabId(member.id)}
                      className={`group flex w-full cursor-pointer items-center gap-4 rounded-2xl border p-3.5 text-left transition-all ${
                        isSelected
                          ? 'border-emerald-500/40 bg-emerald-500/[0.08]'
                          : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] hover:border-[var(--surface-hairline-strong)]'
                      }`}
                    >
                      <div
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold tabular-nums ${
                          idx === 0
                            ? 'bg-amber-500/15 text-amber-600'
                            : idx === 1
                              ? 'bg-slate-400/15 text-slate-300'
                              : idx === 2
                                ? 'bg-orange-500/15 text-orange-600'
                                : 'text-slate-400'
                        }`}
                      >
                        #{idx + 1}
                      </div>

                      <Avatar className="h-10 w-10 border border-[var(--surface-hairline-strong)]">
                        <AvatarImage src={member.avatar} />
                        <AvatarFallback>{member.name.charAt(0)}</AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="truncate text-sm font-semibold text-slate-50">{member.name}</h4>
                            <div className="mt-0.5 flex items-center gap-2">
                              {member.badges.map((b) => {
                                const IconComp = BADGE_ICON_MAP[b.id];
                                return (
                                  <span key={b.id} title={b.label} className={b.colorClass}>
                                    <IconComp className="h-3.5 w-3.5" aria-hidden="true" />
                                  </span>
                                );
                              })}
                              <span className="truncate text-[11px] text-slate-400">
                                {member.department} · {member.finishedCount} clôturée(s)
                              </span>
                            </div>
                          </div>

                          <div className="h-8 w-16 opacity-75 transition-opacity group-hover:opacity-100">
                            <ResponsiveContainer width="100%" height={32} minWidth={0}>
                              <LineChart data={member.trend}>
                                <Line
                                  type="monotone"
                                  dataKey="v"
                                  stroke={member.iri > 70 ? '#10b981' : '#3b82f6'}
                                  strokeWidth={2}
                                  dot={false}
                                  isAnimationActive={false}
                                />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      </div>

                      <div className="border-l border-[var(--surface-hairline)] pl-4 text-right">
                        <span
                          className={`text-lg font-bold tabular-nums ${maskClass} ${
                            member.iri > 80 ? 'text-emerald-600' : 'text-blue-600'
                          }`}
                        >
                          {member.iri}
                        </span>
                        <p className="text-[10px] font-medium text-slate-400">IRI</p>
                      </div>

                      <ChevronRight
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                          isSelected ? 'translate-x-0.5 text-emerald-500' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Site Performance Benchmarking (Strictly Scoped to visibleSites) */}
          <section className="liquid-glass rounded-2xl p-6">
            <h3 className="mb-6 flex items-center text-base font-semibold text-slate-50">
              <Activity className="mr-2.5 h-5 w-5 text-emerald-500" aria-hidden="true" /> Benchmarking inter-sites
              <InfoTooltip
                title="Comparatif industriel"
                definition="Durée moyenne réelle de traitement par site autorisé dans votre périmètre."
                impact="Met en évidence les goulots d'étranglement spécifiques à un site."
              />
            </h3>
            {sitePerformance.length === 0 ? (
              <div className="flex h-[240px] items-center justify-center text-sm text-slate-400">
                Aucun site visible dans votre périmètre.
              </div>
            ) : (
              <>
                <div className="h-[240px]">
                  <ResponsiveContainer width="100%" height={240} minWidth={0}>
                    <BarChart data={sitePerformance}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-hairline)" vertical={false} />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} />
                      <YAxis stroke="#94a3b8" fontSize={11} axisLine={false} tickLine={false} tickFormatter={(v) => `${v}m`} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card)',
                          border: '1px solid var(--surface-hairline-strong)',
                          borderRadius: '12px',
                          color: 'var(--foreground)'
                        }}
                      />
                      <Bar dataKey="avgMinutes" radius={[8, 8, 0, 0]} barSize={38} name="Temps moyen (min)">
                        {sitePerformance.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--surface-hairline)] pt-3">
                  {sitePerformance.map((entry) => (
                    <Badge key={entry.name} variant="outline" className="gap-1.5 text-[11px] tabular-nums">
                      <span>{entry.name}</span>
                      <span className="text-slate-400">· {entry.count} clôturée(s)</span>
                    </Badge>
                  ))}
                </div>
              </>
            )}
          </section>
        </div>

        {/* Deep Dive Column */}
        <div className="space-y-6">
          {selectedCollab && (
            <>
              <section className="liquid-glass rounded-2xl p-6">
                <h3 className="mb-4 flex items-center text-base font-semibold text-slate-50">
                  <Target className="mr-2 h-5 w-5 text-emerald-500" aria-hidden="true" /> Matrice d’expertise
                  <InfoTooltip
                    title="Analyse des compétences"
                    definition="Efficacité du collaborateur répartie entre Achats Locaux, COMEX, Urgences, CAPEX et Transversal."
                    impact="Aide à affecter chaque mission au meilleur profil."
                  />
                </h3>
                <div className="liquid-surface mb-5 flex items-center gap-3 rounded-xl p-3">
                  <Avatar className="h-9 w-9 border border-[var(--surface-hairline-strong)]">
                    <AvatarImage src={selectedCollab.avatar} />
                    <AvatarFallback>{selectedCollab.name.charAt(0)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-50">{selectedCollab.name}</p>
                    <p className="text-[11px] text-slate-400">Périmètres Achats & COMEX</p>
                  </div>
                </div>

                <div className="space-y-4">
                  {expertiseMatrix.map((item) => (
                    <div key={item.category} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="text-slate-300">{item.category}</span>
                        <span className="text-slate-100 tabular-nums">
                          {item.count > 0 ? `${item.score}% (${item.count})` : '—'}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${item.score}%` }}
                          className={`h-full rounded-full ${item.score > 70 ? 'bg-emerald-500' : 'bg-blue-500'}`}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="liquid-glass rounded-2xl p-6">
                <h3 className="mb-4 flex items-center text-base font-semibold text-slate-50">
                  <Medal className="mr-2 h-5 w-5 text-amber-500" aria-hidden="true" /> Badges industriels
                  <InfoTooltip
                    title="Reconnaissance opérationnelle"
                    definition="Badges attribués automatiquement selon la rapidité, la qualité SLA et le volume clôturé."
                    impact="Valorise la régularité et l'excellence des équipes."
                  />
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { id: 'flash' as const, label: 'Flash', desc: 'Temps < 50% SLA', activeCls: 'border-amber-500/35 bg-amber-500/12 text-amber-600' },
                      { id: 'sniper' as const, label: 'Sniper', desc: '5+ stables', activeCls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600' },
                      { id: 'veteran' as const, label: 'Vétéran', desc: '10+ clôtures', activeCls: 'border-amber-500/35 bg-amber-500/12 text-amber-600' },
                      { id: 'expert' as const, label: 'Expert', desc: '100% SLA stable', activeCls: 'border-blue-500/35 bg-blue-500/12 text-blue-600' }
                    ] as const
                  ).map((b) => {
                    const hasIt = selectedCollab.badges.some((mb) => mb.id === b.id);
                    const IconComp = BADGE_ICON_MAP[b.id];
                    return (
                      <div
                        key={b.id}
                        className={`rounded-xl border p-3.5 transition-all ${
                          hasIt ? b.activeCls : 'border-[var(--surface-hairline)] bg-[var(--surface-subtle)] opacity-45'
                        }`}
                      >
                        <IconComp className="mb-2 h-5 w-5" aria-hidden="true" />
                        <p className="text-xs font-semibold text-slate-50">{b.label}</p>
                        <p className="mt-0.5 text-[11px] text-slate-400">{b.desc}</p>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          <section className="liquid-glass rounded-2xl p-6">
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-50">
              <Timer className="h-5 w-5 text-violet-500" aria-hidden="true" /> Charge de travail
            </h3>
            {teamKPIs.length === 0 ? (
              <p className="text-xs text-slate-400">Aucune charge en cours sur votre périmètre.</p>
            ) : (
              <div className="space-y-3.5">
                {teamKPIs.slice(0, 4).map((m) => (
                  <div key={m.id} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-medium">
                      <span className="text-slate-300">{m.name.split(' ')[0]}</span>
                      <span className={`tabular-nums ${m.activeTasks > 5 ? 'font-semibold text-red-500' : 'text-slate-400'}`}>
                        {m.activeTasks} tâche{m.activeTasks > 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                      <div
                        className={`h-full rounded-full ${m.activeTasks > 5 ? 'bg-red-500' : 'bg-emerald-500'} w-p-${Math.min(
                          100,
                          Math.round(((m.activeTasks / 10) * 100) / 5) * 5
                        )}`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
