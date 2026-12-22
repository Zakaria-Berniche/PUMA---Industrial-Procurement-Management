import React from 'react';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Clock, TrendingUp, AlertTriangle, CheckCircle2, BarChart3 } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line } from 'recharts';
import { differenceInDays } from 'date-fns';
import { canViewObjective, getVisibleSites } from '../../lib/scope';

export function PerformanceInsights() {
  const { objectives, sites, currentUser, getScope } = useStore();
  const userScope = getScope(currentUser);

  const visibleSites = React.useMemo(
    () => getVisibleSites(sites || [], currentUser, userScope),
    [sites, currentUser, userScope]
  );

  const scopedObjectives = React.useMemo(
    () =>
      (objectives || []).filter(
        (o) => o.type !== 'Consultation Fournisseur' && canViewObjective(o, currentUser, userScope)
      ),
    [objectives, currentUser, userScope]
  );

  const leadTimeData = React.useMemo(() => {
    const completed = scopedObjectives.filter((o) => o.status === 'Terminé' && o.completedAt);
    return visibleSites.map((site) => {
      const siteObjectives = completed.filter((o) => o.siteId === site.id);
      const avgLeadTime =
        siteObjectives.length > 0
          ? siteObjectives.reduce((acc, o) => acc + differenceInDays(new Date(o.completedAt!), new Date(o.createdAt)), 0) /
            siteObjectives.length
          : 0;
      return { name: site.name, days: Math.round(avgLeadTime * 10) / 10 };
    });
  }, [scopedObjectives, visibleSites]);

  const slaPerformance = React.useMemo(() => {
    return scopedObjectives.slice(-10).map((o) => ({
      name: o.title.length > 12 ? `${o.title.substring(0, 12)}…` : o.title,
      time: Math.round((o.totalTimeSpentMinutes || 0) / 60),
      sla: o.totalSlaHours || 0
    }));
  }, [scopedObjectives]);

  const totalRisky = scopedObjectives.filter((o) => o.riskScore > 50).length;
  const avgCycleDays =
    leadTimeData.length > 0
      ? (leadTimeData.reduce((acc, d) => acc + d.days, 0) / leadTimeData.length).toFixed(1)
      : '0.0';
  const slaEfficiency =
    scopedObjectives.length > 0
      ? Math.round(
          (scopedObjectives.filter((o) => (o.totalTimeSpentMinutes || 0) / 60 <= (o.totalSlaHours || 999)).length /
            scopedObjectives.length) *
            100
        )
      : 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <Clock className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" /> Temps de cycle moyen
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-slate-50 tabular-nums">{avgCycleDays} j</div>
            <p className="mt-1 text-xs text-slate-400">De la création à la clôture</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" /> Indice de risque global
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-amber-600 tabular-nums">
              {totalRisky} <span className="text-sm font-medium text-slate-400">opérations</span>
            </div>
            <p className="mt-1 text-xs text-slate-400">Score de risque supérieur à 50 %</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Efficacité SLA
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-emerald-600 tabular-nums">{slaEfficiency}%</div>
            <p className="mt-1 text-xs text-slate-400">Respect des délais théoriques</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-slate-50">
              <TrendingUp className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Lead Time par site (jours)
            </CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            <ResponsiveContainer width="100%" height={268} minWidth={0}>
              <BarChart data={leadTimeData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-hairline)" vertical={false} />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--card)',
                    border: '1px solid var(--surface-hairline-strong)',
                    borderRadius: '12px',
                    color: 'var(--foreground)'
                  }}
                />
                <Bar dataKey="days" fill="#10b981" radius={[8, 8, 0, 0]} barSize={36} name="Jours" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-slate-50">
              <BarChart3 className="h-4 w-4 text-blue-500" aria-hidden="true" /> Réel vs SLA (dernières opérations)
            </CardTitle>
          </CardHeader>
          <CardContent className="h-[300px]">
            <ResponsiveContainer width="100%" height={268} minWidth={0}>
              <LineChart data={slaPerformance}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--surface-hairline)" vertical={false} />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#94a3b8" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--card)',
                    border: '1px solid var(--surface-hairline-strong)',
                    borderRadius: '12px',
                    color: 'var(--foreground)'
                  }}
                />
                <Line type="monotone" dataKey="time" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3.5 }} name="Réel (h)" />
                <Line type="monotone" dataKey="sla" stroke="#f59e0b" strokeWidth={2} strokeDasharray="5 5" dot={false} name="SLA (h)" />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
