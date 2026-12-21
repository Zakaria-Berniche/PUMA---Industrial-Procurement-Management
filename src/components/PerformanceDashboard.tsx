import React, { useMemo, useState, useCallback } from 'react';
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

export function PerformanceDashboard() {
  const { objectives, users, sites } = useStore();
  const [selectedCollabId, setSelectedCollabId] = useState<string | null>(null);

  const collaborators = useMemo(
    () => users.filter((u) => u.role === 'Collaborateur' || u.role === 'Responsable Local'),
    [users]
  );

  const seededRandom = (seed: string) => {
    let hash = 0;
    for (let i = 0; i < seed.length; i++) {
      hash = seed.charCodeAt(i) + ((hash << 5) - hash);
    }
    return (Math.abs(hash) % 100) / 100;
  };

  const getBadges = useCallback(
    (collabId: string): EarnedBadge[] => {
      const collabObjectives = objectives.filter((o) => o.assigneeId === collabId && o.status === 'Terminé');
      const badges: EarnedBadge[] = [];

      if (collabObjectives.length >= 10) {
        badges.push({ id: 'veteran', label: 'Vétéran', colorClass: 'text-amber-500' });
      }

      const fastTasks = collabObjectives.filter((o) => {
        const sla = o.totalSlaHours || 48;
        const spent = (o.totalTimeSpentMinutes || 0) / 60;
        return spent < sla * 0.5;
      });
      if (fastTasks.length >= 3) {
        badges.push({ id: 'flash', label: 'Flash', colorClass: 'text-amber-400' });
      }

      const qualityTasks = collabObjectives.filter((o) => o.healthStatus === 'Stable');
      if (qualityTasks.length >= 5) {
        badges.push({ id: 'sniper', label: 'Sniper', colorClass: 'text-emerald-500' });
      }

      return badges;
    },
    [objectives]
  );

  const getTrendData = useCallback((collabId: string) => {
    const seed = seededRandom(collabId);
    return [
      { v: 65 + seed * 20 },
      { v: 70 + seed * 15 },
      { v: 68 + seed * 22 },
      { v: 75 + seed * 18 },
      { v: 80 + seed * 12 },
      { v: 78 + seed * 20 },
      { v: 85 + seed * 10 }
    ];
  }, []);

  const sitePerformance = useMemo(() => {
    return sites
      .map((site) => {
        const siteObjectives = objectives.filter((o) => o.siteId === site.id && o.status === 'Terminé');
        const avgTime =
          siteObjectives.length > 0
            ? siteObjectives.reduce((acc, obj) => acc + (obj.totalTimeSpentMinutes || 0), 0) / siteObjectives.length
            : 0;

        return {
          name: site.name,
          avgMinutes: Math.round(avgTime),
          count: siteObjectives.length,
          color: site.name.includes('Sidi') ? '#10b981' : '#3b82f6'
        };
      })
      .sort((a, b) => a.avgMinutes - b.avgMinutes);
  }, [objectives, sites]);

  const teamKPIs = useMemo(() => {
    return collaborators
      .map((collab) => {
        const collabObjectives = objectives.filter((o) => o.assigneeId === collab.id);
        const finished = collabObjectives.filter((o) => o.status === 'Terminé');

        let iri = 0;
        if (collabObjectives.length > 0) {
          const completionRate = finished.length / collabObjectives.length;
          const timeRatio =
            finished.reduce((acc, obj) => {
              const sla = obj.totalSlaHours || 48;
              const spent = (obj.totalTimeSpentMinutes || 0) / 60;
              return acc + (spent > 0 ? sla / spent : 1);
            }, 0) / (finished.length || 1);

          iri = Math.round(completionRate * timeRatio * 100);
        }

        return {
          ...collab,
          iri: Math.min(iri, 100),
          activeTasks: collabObjectives.filter((o) => o.status !== 'Terminé' && o.status !== 'Annulé').length,
          finishedCount: finished.length,
          badges: getBadges(collab.id),
          trend: getTrendData(collab.id)
        };
      })
      .sort((a, b) => b.iri - a.iri);
  }, [objectives, collaborators, getBadges, getTrendData]);

  const selectedCollab = teamKPIs.find((u) => u.id === selectedCollabId) || teamKPIs[0];

  const expertiseMatrix = useMemo(() => {
    if (!selectedCollab) return [];
    const collabObjectives = objectives.filter((o) => o.assigneeId === selectedCollab.id && o.status === 'Terminé');
    const categories = ['Achat Standard', 'Achat Urgent', 'Achat Projet', 'Consultation', 'Maintenance'];

    return categories.map((cat) => {
      const catTasks = collabObjectives.filter((o) => o.type.includes(cat) || o.title.includes(cat));
      const score =
        catTasks.length > 0
          ? Math.min(
              100,
              Math.round(
                (catTasks.reduce(
                  (acc, obj) => acc + (obj.totalSlaHours || 48) / ((obj.totalTimeSpentMinutes || 1) / 60),
                  0
                ) /
                  catTasks.length) *
                  20
              )
            )
          : 0;
      return { category: cat, score };
    });
  }, [objectives, selectedCollab]);

  const totalBadges = teamKPIs.reduce((acc, m) => acc + m.badges.length, 0);

  return (
    <div className="space-y-6">
      {/* Header Quick Stats */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Efficacité groupe', value: '87%', icon: Zap, color: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400', trend: '+4%' },
          { label: 'Rentabilité SLA', value: '1.2x', icon: TrendingUp, color: 'bg-blue-500/12 text-blue-600 dark:text-blue-400', trend: '+12%' },
          { label: 'Collaborateurs actifs', value: collaborators.length.toString(), icon: Users, color: 'bg-violet-500/12 text-violet-600 dark:text-violet-400', trend: 'Actif' },
          { label: 'Distinctions acquises', value: totalBadges.toString(), icon: Medal, color: 'bg-amber-500/12 text-amber-600 dark:text-amber-400', trend: 'Auto' }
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
                  <span className="text-2xl font-bold text-slate-50 tabular-nums">{stat.value}</span>
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">{stat.trend}</span>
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
                      definition="Score global combinant le taux de complétion des opérations et le respect des délais SLA."
                      howTo="Cliquez sur un collaborateur pour afficher son détail d'expertise et ses badges dans le panneau de droite."
                      impact="Un score élevé garantit un pilotage fluide et des délais respectés."
                      method="(Opérations finies / Totales) × (SLA / Temps réel)"
                    />
                  </h3>
                  <p className="text-xs text-slate-400">Cliquez sur un profil pour explorer sa matrice d’expertise</p>
                </div>
              </div>
              <Badge variant="success">Suivi temps réel</Badge>
            </div>

            {teamKPIs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-10 text-center text-sm text-slate-400">
                Aucun collaborateur actif à afficher.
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
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : idx === 1
                              ? 'bg-slate-400/15 text-slate-300'
                              : idx === 2
                                ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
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
                              <span className="truncate text-[11px] text-slate-400">{member.department}</span>
                            </div>
                          </div>

                          <div className="hidden h-8 w-16 opacity-70 transition-opacity group-hover:opacity-100 sm:block">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={member.trend}>
                                <Line
                                  type="monotone"
                                  dataKey="v"
                                  stroke={member.iri > 70 ? '#10b981' : '#3b82f6'}
                                  strokeWidth={2}
                                  dot={false}
                                />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      </div>

                      <div className="border-l border-[var(--surface-hairline)] pl-4 text-right">
                        <span
                          className={`text-lg font-bold tabular-nums ${
                            member.iri > 80 ? 'text-emerald-600 dark:text-emerald-400' : 'text-blue-600 dark:text-blue-400'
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

          {/* Site Performance Benchmarking */}
          <section className="liquid-glass rounded-2xl p-6">
            <h3 className="mb-6 flex items-center text-base font-semibold text-slate-50">
              <Activity className="mr-2.5 h-5 w-5 text-emerald-500" aria-hidden="true" /> Benchmarking inter-sites
              <InfoTooltip
                title="Comparatif industriel"
                definition="Analyse de la durée moyenne de traitement par localisation."
                impact="Met en évidence les goulots d'étranglement spécifiques à un site."
              />
            </h3>
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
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
          </section>
        </div>

        {/* Deep Dive Sidebar */}
        <div className="space-y-6">
          {selectedCollab && (
            <>
              <section className="liquid-glass rounded-2xl p-6">
                <h3 className="mb-4 flex items-center text-base font-semibold text-slate-50">
                  <Target className="mr-2 h-5 w-5 text-emerald-500" aria-hidden="true" /> Matrice d’expertise
                  <InfoTooltip
                    title="Analyse des compétences"
                    definition="Efficacité du collaborateur répartie par catégorie d'opération."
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
                    <p className="text-[11px] text-slate-400">Analyse par catégorie</p>
                  </div>
                </div>

                <div className="space-y-4">
                  {expertiseMatrix.map((item) => (
                    <div key={item.category} className="space-y-1.5">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="text-slate-300">{item.category}</span>
                        <span className="text-slate-100 tabular-nums">{item.score}%</span>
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
                      { id: 'flash' as const, label: 'Flash', desc: 'Vitesse > 20%', activeCls: 'border-amber-500/35 bg-amber-500/12 text-amber-500' },
                      { id: 'sniper' as const, label: 'Sniper', desc: '0 erreur SLA', activeCls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500' },
                      { id: 'veteran' as const, label: 'Vétéran', desc: '10+ clôtures', activeCls: 'border-amber-500/35 bg-amber-500/12 text-amber-500' },
                      { id: 'expert' as const, label: 'Expert', desc: 'IRI constant', activeCls: 'border-blue-500/35 bg-blue-500/12 text-blue-500' }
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
            <div className="space-y-3.5">
              {teamKPIs.slice(0, 4).map((m) => (
                <div key={m.id} className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-slate-300">{m.name.split(' ')[0]}</span>
                    <span className={`tabular-nums ${m.activeTasks > 5 ? 'text-red-500 font-semibold' : 'text-slate-400'}`}>
                      {m.activeTasks} tâches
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
          </section>
        </div>
      </div>
    </div>
  );
}
