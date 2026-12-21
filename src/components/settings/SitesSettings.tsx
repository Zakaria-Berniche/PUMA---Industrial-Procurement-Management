import React, { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Building2, User, MapPin, Plus, Archive, RotateCcw } from 'lucide-react';
import { useStore } from '../../store/useStore';
import { SiteModal } from '../SiteModal';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Site } from '../../types';

export function SitesSettings() {
  const { sites, users, deleteSite, restoreSite } = useStore();
  const [isSiteModalOpen, setIsSiteModalOpen] = useState(false);
  const [editingSite, setEditingSite] = useState<Site | null>(null);
  const [siteToArchive, setSiteToArchive] = useState<Site | null>(null);

  return (
    <>
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-lg">Sites & infrastructures</CardTitle>
            <CardDescription>Gérez les usines, dépôts, carrières et showrooms du groupe.</CardDescription>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setEditingSite(null);
              setIsSiteModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nouveau site
          </Button>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {sites.map((site: Site) => {
              const manager = users.find((u) => u.id === site.managerId);
              return (
                <div
                  key={site.id}
                  className="liquid-surface flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 transition-colors hover:border-[var(--surface-hairline-strong)]"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
                      <Building2 className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-slate-50">{site.name}</p>
                        <Badge variant="secondary">{site.type}</Badge>
                        {site.isArchived && <Badge variant="warning">Archivé</Badge>}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-400">
                        <span className="flex items-center gap-1 tabular-nums">
                          <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> {site.location.lat.toFixed(2)},{' '}
                          {site.location.lng.toFixed(2)}
                        </span>
                        <span className="flex items-center gap-1">
                          <User className="h-3.5 w-3.5" aria-hidden="true" /> {manager?.name || 'Non assigné'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setEditingSite(site);
                        setIsSiteModalOpen(true);
                      }}
                    >
                      Éditer
                    </Button>
                    {site.isArchived ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400"
                        onClick={() => restoreSite(site.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Restaurer
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-amber-600 hover:bg-amber-500/10 dark:text-amber-400"
                        onClick={() => setSiteToArchive(site)}
                      >
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                        Archiver
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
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
        onConfirm={() => {
          if (siteToArchive) deleteSite(siteToArchive.id);
        }}
        title={siteToArchive ? `Archiver « ${siteToArchive.name} » ?` : 'Archiver ce site ?'}
        description="Les opérations déjà liées à ce site resteront conservées dans l’historique."
        variant="warning"
        confirmLabel="Archiver le site"
      />
    </>
  );
}
