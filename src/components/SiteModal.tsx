import React, { useMemo, useState } from 'react';
import { Building2, MapPin, Save, Users, Briefcase } from 'lucide-react';
import { Site } from '../types';
import { useStore } from '../store/useStore';
import { normalizeShortText } from '../lib/textNormalization';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Modal } from './ui/Modal';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from './ui/SmartDrawer';

interface SiteModalProps {
  isOpen: boolean;
  onClose: () => void;
  site?: Site | null;
}

export const SiteModal: React.FC<SiteModalProps> = ({ isOpen, onClose, site }) => {
  const { users, objectives, addSite, updateSite, inputGovernance, showToast } = useStore();

  const [name, setName] = useState(site?.name || '');
  const [type, setType] = useState<'Siège' | 'Usine' | 'Showroom' | 'Dépôt' | 'Carrière'>(site?.type || 'Usine');
  const [lat, setLat] = useState(site ? site.location.lat.toString() : '');
  const [lng, setLng] = useState(site ? site.location.lng.toString() : '');
  const [managerId, setManagerId] = useState(site?.managerId || '');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [prevKey, setPrevKey] = useState(`${isOpen}-${site?.id ?? 'new'}`);
  const currentKey = `${isOpen}-${site?.id ?? 'new'}`;

  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    if (site) {
      setName(site.name);
      setType(site.type);
      setLat(site.location.lat.toString());
      setLng(site.location.lng.toString());
      setManagerId(site.managerId);
    } else {
      setName('');
      setType('Usine');
      setLat('');
      setLng('');
      setManagerId('');
    }
  }

  const hasUnsavedChanges = useMemo(() => {
    if (!isOpen) return false;
    if (!site) {
      return Boolean(name.trim() || lat.trim() || lng.trim() || managerId);
    }
    return (
      name !== site.name ||
      type !== site.type ||
      lat !== site.location.lat.toString() ||
      lng !== site.location.lng.toString() ||
      managerId !== site.managerId
    );
  }, [isOpen, site, name, type, lat, lng, managerId]);

  const attachedUsers = useMemo(() => {
    if (!site) return [];
    return (users || []).filter((u) => u.siteId === site.id || u.siteIds?.includes(site.id));
  }, [users, site]);

  const attachedObjectives = useMemo(() => {
    if (!site) return [];
    return (objectives || []).filter((o) => o.siteId === site.id);
  }, [objectives, site]);

  const overdueCount = useMemo(
    () =>
      attachedObjectives.filter(
        (o) => o.status !== 'Terminé' && o.status !== 'Annulé' && (o.status === 'En retard' || o.healthStatus === 'Critique')
      ).length,
    [attachedObjectives]
  );

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = normalizeShortText(name, inputGovernance, { stripTrailingPeriod: true }).value || name.trim();

    const newSite: Site = {
      id: site ? site.id : `s${Date.now()}`,
      name: cleanName,
      type,
      location: {
        lat: parseFloat(lat) || 0,
        lng: parseFloat(lng) || 0
      },
      managerId
    };

    setIsSubmitting(true);
    try {
      if (site) {
        await updateSite(newSite);
        showToast({ message: `Site « ${newSite.name} » mis à jour`, type: 'success' });
      } else {
        await addSite(newSite);
        showToast({ message: `Site « ${newSite.name} » créé`, type: 'success' });
      }
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="full"
      testId="site-modal"
      hasUnsavedChanges={hasUnsavedChanges}
      preventClose={isSubmitting}
      headerLeft={
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
          <Building2 className="h-5 w-5" aria-hidden="true" />
        </div>
      }
      title={site ? `Éditer le site — ${site.name}` : 'Nouveau site industriel'}
      subtitle="Réglages de l’Application · Sites & Infrastructures"
      headerRight={
        <div className="hidden items-center gap-2 sm:flex">
          <Badge variant="secondary">{type}</Badge>
          {site && (
            <Badge variant={site.isArchived ? 'warning' : 'success'}>
              {site.isArchived ? 'Archivé' : 'Actif'}
            </Badge>
          )}
        </div>
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
            Annuler
          </Button>
          <Button type="submit" form="site-form" disabled={isSubmitting || !name.trim()}>
            <Save className="h-4 w-4" aria-hidden="true" />
            {site ? 'Enregistrer' : 'Créer le site'}
          </Button>
        </div>
      }
      bodyClassName="p-6"
    >
      <form id="site-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left Column: Core Configuration */}
        <div className="liquid-glass space-y-4 rounded-2xl p-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Identification & Responsabilité
          </h3>

          <div className="space-y-1.5">
            <Label htmlFor="name">Nom du site</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={(e) => {
                const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                if (res.changed) setName(res.value);
              }}
              placeholder="Ex. Usine Nord — Oran"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="type">Type d’infrastructure</Label>
              <Select value={type} onValueChange={(val: 'Siège' | 'Usine' | 'Showroom' | 'Dépôt' | 'Carrière') => setType(val)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Sélectionner un type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Siège">Siège</SelectItem>
                  <SelectItem value="Usine">Usine</SelectItem>
                  <SelectItem value="Showroom">Showroom</SelectItem>
                  <SelectItem value="Dépôt">Dépôt</SelectItem>
                  <SelectItem value="Carrière">Carrière</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manager">Responsable principal</Label>
              <Select value={managerId} onValueChange={setManagerId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Sélectionner un responsable" />
                </SelectTrigger>
                <SelectContent>
                  {users.map((user) => (
                    <SelectItem key={user.id} value={user.id}>
                      {user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="border-t border-[var(--surface-hairline)] pt-4">
            <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <MapPin className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" /> Coordonnées géographiques
            </p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="lat">Latitude</Label>
                <Input
                  id="lat"
                  type="number"
                  step="any"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="36.7538"
                  required
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lng">Longitude</Label>
                <Input
                  id="lng"
                  type="number"
                  step="any"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="3.0588"
                  required
                  className="tabular-nums"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Perimeter Impact & SmartDrawers */}
        <div className="space-y-4">
          <div className="liquid-glass rounded-2xl p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Synthèse du périmètre
            </h3>
            <div className="mt-3 grid grid-cols-3 gap-3">
              <div className="liquid-surface rounded-xl p-3 text-center">
                <p className="text-[11px] text-slate-400">Utilisateurs</p>
                <p className="mt-0.5 text-xl font-bold text-[var(--foreground)] tabular-nums">{attachedUsers.length}</p>
              </div>
              <div className="liquid-surface rounded-xl p-3 text-center">
                <p className="text-[11px] text-slate-400">Opérations</p>
                <p className="mt-0.5 text-xl font-bold text-emerald-600 tabular-nums">{attachedObjectives.length}</p>
              </div>
              <div className="liquid-surface rounded-xl p-3 text-center">
                <p className="text-[11px] text-slate-400">Alertes SLA</p>
                <p className={`mt-0.5 text-xl font-bold tabular-nums ${overdueCount > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                  {overdueCount}
                </p>
              </div>
            </div>
          </div>

          <SmartDrawerGroup className="overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)]">
            <SmartDrawerToolbar />
            <div className="space-y-2 p-3">
              <SmartDrawer
                id={`site-users-${site?.id || 'new'}`}
                title="Utilisateurs affectés"
                icon={<Users className="h-3.5 w-3.5" />}
                hasChange={attachedUsers.length > 0}
                lastStep={
                  attachedUsers.length > 0
                    ? attachedUsers.slice(0, 2).map((u) => u.name).join(', ')
                    : 'Aucun utilisateur rattaché'
                }
                totalItems={attachedUsers.length}
              >
                {attachedUsers.length === 0 ? (
                  <p className="text-xs text-slate-400">Aucun utilisateur rattaché à ce site pour le moment.</p>
                ) : (
                  <ul className="divide-y divide-[var(--surface-hairline)] text-xs">
                    {attachedUsers.map((u) => (
                      <li key={u.id} className="flex items-center justify-between py-2 first:pt-0 last:pb-0">
                        <span className="font-medium text-slate-100">{u.name}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {u.role}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </SmartDrawer>

              <SmartDrawer
                id={`site-ops-${site?.id || 'new'}`}
                title="Dossiers rattachés au site"
                icon={<Briefcase className="h-3.5 w-3.5" />}
                hasAlert={overdueCount > 0}
                alertLabel={`${overdueCount} critique${overdueCount > 1 ? 's' : ''}`}
                hasChange={attachedObjectives.length > 0}
                lastStep={
                  attachedObjectives.length > 0
                    ? attachedObjectives[0].title
                    : 'Aucune opération enregistrée'
                }
                totalItems={attachedObjectives.length}
                heavy
              >
                {attachedObjectives.length === 0 ? (
                  <p className="text-xs text-slate-400">Aucune opération rattachée à ce site.</p>
                ) : (
                  <ul className="max-h-56 divide-y divide-[var(--surface-hairline)] overflow-y-auto text-xs custom-scrollbar">
                    {attachedObjectives.slice(0, 20).map((obj) => (
                      <li key={obj.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                        <span className="truncate font-medium text-slate-100">{obj.title}</span>
                        <Badge
                          variant={
                            obj.status === 'En retard' || obj.healthStatus === 'Critique'
                              ? 'destructive'
                              : obj.status === 'Terminé'
                                ? 'success'
                                : 'secondary'
                          }
                          className="shrink-0 text-[10px]"
                        >
                          {obj.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </SmartDrawer>
            </div>
          </SmartDrawerGroup>
        </div>
      </form>
    </Modal>
  );
};
