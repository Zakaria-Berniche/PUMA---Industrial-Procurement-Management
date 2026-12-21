import React, { useState } from 'react';
import { Site } from '../types';
import { useStore } from '../store/useStore';
import { Button } from './ui/button';
import { Drawer } from './ui/Drawer';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

interface SiteModalProps {
  isOpen: boolean;
  onClose: () => void;
  site?: Site | null;
}

export const SiteModal: React.FC<SiteModalProps> = ({ isOpen, onClose, site }) => {
  const { users, addSite, updateSite } = useStore();

  const [name, setName] = useState('');
  const [type, setType] = useState<'Usine' | 'Showroom' | 'Dépôt' | 'Carrière'>('Usine');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [managerId, setManagerId] = useState('');

  const [prevSite, setPrevSite] = useState(site);

  if (site !== prevSite) {
    setPrevSite(site);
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

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const newSite: Site = {
      id: site ? site.id : `s${Date.now()}`,
      name,
      type,
      location: {
        lat: parseFloat(lat) || 0,
        lng: parseFloat(lng) || 0
      },
      managerId
    };

    if (site) {
      updateSite(newSite);
    } else {
      addSite(newSite);
    }

    onClose();
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={site ? 'Éditer le site' : 'Nouveau site'}
      subtitle="Configuration d'un site industriel ou logistique"
      footer={
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="site-form">
            {site ? 'Enregistrer' : 'Créer le site'}
          </Button>
        </div>
      }
      bodyClassName="p-6"
    >
      <form id="site-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nom du site</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Usine Nord"
                required
                className="bg-slate-950 border-slate-800"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="type">Type</Label>
              <Select value={type} onValueChange={(val: 'Usine' | 'Showroom' | 'Dépôt' | 'Carrière') => setType(val)}>
                <SelectTrigger className="bg-slate-950 border-slate-800">
                  <SelectValue placeholder="Sélectionner un type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Usine">Usine</SelectItem>
                  <SelectItem value="Showroom">Showroom</SelectItem>
                  <SelectItem value="Dépôt">Dépôt</SelectItem>
                  <SelectItem value="Carrière">Carrière</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="lat">Latitude</Label>
                <Input
                  id="lat"
                  type="number"
                  step="any"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                  placeholder="48.8566"
                  required
                  className="bg-slate-950 border-slate-800"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lng">Longitude</Label>
                <Input
                  id="lng"
                  type="number"
                  step="any"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                  placeholder="2.3522"
                  required
                  className="bg-slate-950 border-slate-800"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="manager">Responsable</Label>
              <Select value={managerId} onValueChange={setManagerId}>
                <SelectTrigger className="bg-slate-950 border-slate-800">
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
      </form>
    </Drawer>
  );
};
