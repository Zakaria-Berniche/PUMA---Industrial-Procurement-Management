import React, { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Building2, User, MapPin, Plus, Archive, RotateCcw, Search, Edit2 } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { SiteModal } from '../SiteModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Site } from '../../types';

export function SitesSettings() {
  const { sites, users, objectives, deleteSite, restoreSite, showToast } = useStore();
  const [isSiteModalOpen, setIsSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [siteToArchive, setSiteToArchive] = useState<Site | null>(null);
  const [query, setQuery] = useState('');
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'active' | 'archived'>('all');

  const taskCountsBySite = useMemo(() => {
    const counts = new Map<string, number>();
    for (const obj of objectives || []) {
      if (obj.status !== 'Terminé' && obj.status !== 'Annulé') {
        counts.set(obj.siteId, (counts.get(obj.siteId) || 0) + 1);
      }
    }
    return counts;
  }, [objectives]);

  const filteredSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sites.filter((s) => {
      if (archiveFilter === 'active' && s.isArchived) return false;
      if (archiveFilter === 'archived' && !s.isArchived) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.type.toLowerCase().includes(q);
    });
  }, [sites, query, archiveFilter]);

  return (
    <>
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col gap-3 border-b border-[var(--surface-hairline)] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base">Sites & infrastructures ({filteredSites.length})</CardTitle>
            <CardDescription className="text-xs">
              Topologie physique et logique des usines, dépôts, carrières et showrooms du groupe.
            </CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setEditingSite(null);
              setIsSiteModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Ajouter un site
          </Button>
        </CardHeader>
        <CardContent className="space-y-4 pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrer par nom ou type (Usine, Dépôt…)"
                aria-label="Rechercher un site"
                className="liquid-input h-9 w-full rounded-xl pl-9 pr-3 text-xs placeholder:text-slate-400"
              />
            </div>
            <select
              aria-label="Filtrer par état d'archivage"
              value={archiveFilter}
              onChange={(e) => setArchiveFilter(e.target.value as 'all' | 'active' | 'archived')}
              className="liquid-input h-9 cursor-pointer rounded-xl px-3 text-xs font-medium"
            >
              <option value="all">Tous ({sites.length})</option>
              <option value="active">Actifs</option>
              <option value="archived">Archivés</option>
            </select>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-[var(--surface-hairline)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  <th className="px-4 py-3">Site</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Coordonnées GPS</th>
                  <th className="px-4 py-3">Responsable</th>
                  <th className="px-4 py-3">Dossiers actifs</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {filteredSites.map((site: Site) => {
                  const manager = users.find((u) => u.id === site.managerId);
                  const activeTasks = taskCountsBySite.get(site.id) || 0;
                  return (
                    <tr key={site.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                            <Building2 className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-50">{site.name}</span>
                            {site.isArchived && <Badge variant="warning">Archivé</Badge>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant="secondary">{site.type}</Badge>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                          {site.location.lat.toFixed(2)}, {site.location.lng.toFixed(2)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        <span className="inline-flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          {manager?.name || 'Non assigné'}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 font-semibold text-slate-200">
                          {activeTasks}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setEditingSite(site);
                              setIsSiteModalOpen(true);
                            }}
                          >
                            <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Éditer
                          </Button>
                          {site.isArchived ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-emerald-600 hover:bg-emerald-500/10"
                              onClick={async () => {
                                await restoreSite(site.id);
                                showToast({ message: `Site « ${site.name} » restauré`, type: 'success' });
                              }}
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                              Restaurer
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-amber-600 hover:bg-amber-500/10"
                              onClick={() => setSiteToArchive(site)}
                            >
                              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                              Archiver
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredSites.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                      Aucun site ne correspond à votre filtre.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <SiteModal
        isOpen={isSiteModalOpen}
        onClose={() => {
          setIsSiteModalOpen(false);
          setEditingSite(null);
        }}
        site={editingSite}
      />

      <ConfirmDialog
        isOpen={!!siteToArchive}
        onClose={() => setSiteToArchive(null)}
        onConfirm={async () => {
          if (siteToArchive) {
            await deleteSite(siteToArchive.id);
            showToast({ message: `Site « ${siteToArchive.name} » archivé`, type: 'info' });
          }
        }}
        title={siteToArchive ? `Archiver « ${siteToArchive.name} » ?` : 'Archiver ce site ?'}
        description="Les opérations existantes restent consultables mais aucune nouvelle opération ne pourra être rattachée à ce site."
        variant="warning"
        requireCheckboxLabel="Je confirme l’archivage de ce site."
        confirmLabel="Archiver le site"
      />
    </>
  );
}
