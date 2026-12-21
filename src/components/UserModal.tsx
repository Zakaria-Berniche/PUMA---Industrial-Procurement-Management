import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { User, PermissionAction } from '../types';
import { useStore } from '../store/useStore';
import { Drawer } from './ui/Drawer';
import { Button } from './ui/button';

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: User | null;
}

const AVAILABLE_MODULES = [
  { id: 'modules.dashboard', label: 'Tableau de Bord', description: "Vue d'ensemble des KPI et statuts" },
  { id: 'modules.kanban', label: 'Tableau Kanban', description: 'Planification visuelle des tâches par étapes' },
  { id: 'modules.tasks', label: 'Mes Opérations', description: 'Liste tabulaire complète et filtres avancés' },
  { id: 'modules.calendar', label: 'Calendrier', description: 'Planification et jalons temporels' },
  { id: 'modules.analysis', label: 'Analyse & Comparaison', description: 'Matrice de notation des offres' },
  { id: 'modules.admin', label: 'Administration', description: 'Configuration globale de la plateforme (Admin uniquement)' }
];

const DEFAULT_NON_ADMIN_MODULES: PermissionAction[] = [
  'modules.dashboard',
  'modules.kanban',
  'modules.tasks',
  'modules.calendar',
  'modules.analysis'
];

export function UserModal({ isOpen, onClose, user }: UserModalProps) {
  const { addUser, updateUser, resetUserPassword, sites } = useStore();

  const [formData, setFormData] = useState<Partial<User>>({
    name: '',
    email: '',
    role: 'Collaborateur',
    department: '',
    siteId: '',
    siteIds: [],
    avatar: '',
    isActive: true,
    allowedModules: DEFAULT_NON_ADMIN_MODULES
  });

  const [initialPassword, setInitialPassword] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [prevUser, setPrevUser] = useState<User | null | undefined>(undefined);

  if (user !== prevUser) {
    setPrevUser(user);
    setFormError('');
    setResetMessage('');
    setInitialPassword('');
    setResetPassword('');

    if (user) {
      setFormData({
        ...user,
        isActive: user.isActive ?? true,
        allowedModules:
          user.allowedModules ||
          (user.role === 'Admin' ? [...DEFAULT_NON_ADMIN_MODULES, 'modules.admin'] : DEFAULT_NON_ADMIN_MODULES)
      });
    } else {
      setFormData({
        name: '',
        email: '',
        role: 'Collaborateur',
        department: '',
        siteId: '',
        siteIds: [],
        avatar: '',
        isActive: true,
        allowedModules: DEFAULT_NON_ADMIN_MODULES
      });
    }
  }

  if (!isOpen) return null;

  const activeSites = sites.filter((s) => !s.isArchived);

  const handleRoleChange = (newRole: User['role']) => {
    const defaultModules: PermissionAction[] = [...DEFAULT_NON_ADMIN_MODULES];
    if (newRole === 'Admin') {
      defaultModules.push('modules.admin');
    }
    setFormData({
      ...formData,
      role: newRole,
      allowedModules: defaultModules
    });
  };

  const handleResetPassword = async () => {
    if (!user) return;
    setFormError('');
    setResetMessage('');
    if (resetPassword.length < 12) {
      setFormError('Le nouveau mot de passe doit contenir au moins 12 caractères.');
      return;
    }
    const res = await resetUserPassword(user.id, resetPassword);
    if (!res.ok) {
      setFormError(res.error || 'Échec de la réinitialisation.');
      return;
    }
    setResetPassword('');
    setResetMessage('Mot de passe réinitialisé avec succès (changement requis à la prochaine connexion).');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!user && initialPassword.length < 12) {
      setFormError('Le mot de passe initial doit contenir au moins 12 caractères.');
      return;
    }

    const resolvedModules =
      formData.allowedModules ||
      (formData.role === 'Admin' ? [...DEFAULT_NON_ADMIN_MODULES, 'modules.admin'] : DEFAULT_NON_ADMIN_MODULES);

    const filteredModules = resolvedModules.filter((m) => m !== 'modules.admin' || formData.role === 'Admin');

    setIsSubmitting(true);

    if (user) {
      const payload: User = {
        id: user.id,
        name: formData.name || user.name,
        email: formData.email || user.email,
        role: formData.role || user.role,
        department: formData.department || user.department,
        siteId: formData.siteId || undefined,
        siteIds: formData.siteIds || [],
        avatar: formData.avatar,
        phone: formData.phone,
        position: formData.position,
        themePreference: formData.themePreference,
        isActive: formData.isActive ?? true,
        allowedModules: filteredModules
      };
      const res = await updateUser(payload);
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error || 'Erreur lors de la mise à jour.');
        return;
      }
    } else {
      const res = await addUser({
        id: `u_${Date.now()}`,
        name: formData.name || '',
        email: formData.email || '',
        role: formData.role || 'Collaborateur',
        department: formData.department || '',
        siteId: formData.siteId || undefined,
        siteIds: formData.siteIds || [],
        avatar:
          formData.avatar ||
          `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(formData.name || 'Puma')}`,
        isActive: formData.isActive ?? true,
        allowedModules: filteredModules,
        password: initialPassword
      });
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error || 'Erreur lors de la création.');
        return;
      }
    }

    onClose();
  };

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      title={user ? "Modifier l'utilisateur" : 'Nouvel utilisateur'}
      subtitle={user ? user.email : 'Compte local sécurisé (bcryptjs)'}
      footer={
        <div className="flex justify-end gap-3">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" form="user-drawer-form" disabled={isSubmitting}>
            {user ? 'Enregistrer' : "Créer l'utilisateur"}
          </Button>
        </div>
      }
      bodyClassName="p-6"
    >
      <form id="user-drawer-form" onSubmit={handleSubmit} className="space-y-4">
        {formError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
            {formError}
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Nom complet</label>
          <input
            type="text"
            required
            value={formData.name || ''}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
            placeholder="Jean Dupont"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-slate-300">Email</label>
          <input
            type="email"
            required
            value={formData.email || ''}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
            placeholder="utilisateur@grupopuma-dz.com"
          />
        </div>

        {!user && (
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Mot de passe initial (≥ 12 caractères)</label>
            <input
              type="password"
              required
              minLength={12}
              value={initialPassword}
              onChange={(e) => setInitialPassword(e.target.value)}
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              placeholder="Mot de passe temporaire fort"
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Rôle</label>
            <select
              title="Rôle de l'utilisateur"
              value={formData.role || 'Collaborateur'}
              onChange={(e) => handleRoleChange(e.target.value as User['role'])}
              className="liquid-input min-h-[42px] w-full cursor-pointer rounded-xl px-3.5 text-sm"
            >
              <option value="Collaborateur">Collaborateur</option>
              <option value="Responsable Local">Responsable Local</option>
              <option value="Responsable Global">Responsable Global</option>
              <option value="Admin">Admin</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-300">Département</label>
            <input
              type="text"
              required
              value={formData.department || ''}
              onChange={(e) => setFormData({ ...formData, department: e.target.value })}
              className="liquid-input min-h-[42px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
              placeholder="Ex. IT, Achat…"
            />
          </div>
        </div>

        {user && (
          <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl px-4 py-3">
            <span className="text-xs font-medium text-slate-200">Compte actif</span>
            <input
              type="checkbox"
              checked={formData.isActive ?? true}
              onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              className="h-4 w-4 accent-emerald-600"
            />
          </label>
        )}

        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-300">Périmètre des sites (Multi-site)</label>
          <div className="liquid-surface max-h-36 space-y-2 overflow-y-auto rounded-xl p-3.5 custom-scrollbar">
            {activeSites.map((site) => (
              <label key={site.id} className="group flex cursor-pointer items-center gap-3">
                <input
                  type="checkbox"
                  checked={formData.siteIds?.includes(site.id) || false}
                  onChange={(e) => {
                    const currentIds = formData.siteIds || [];
                    const newIds = e.target.checked
                      ? [...currentIds, site.id]
                      : currentIds.filter((id) => id !== site.id);
                    setFormData({
                      ...formData,
                      siteIds: newIds,
                      siteId: newIds.includes(formData.siteId || '') ? formData.siteId : newIds[0] || ''
                    });
                  }}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span className="text-xs text-slate-300 transition-colors group-hover:text-slate-50">{site.name}</span>
              </label>
            ))}
            {activeSites.length === 0 && <p className="text-xs italic text-slate-400">Aucun site actif</p>}
          </div>

          {formData.siteIds && formData.siteIds.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Site actif par défaut
              </label>
              <select
                title="Site actif par défaut"
                value={formData.siteId || ''}
                onChange={(e) => setFormData({ ...formData, siteId: e.target.value })}
                className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-xs"
              >
                {activeSites
                  .filter((s) => formData.siteIds?.includes(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
              </select>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <label className="text-xs font-semibold text-slate-300">Accès aux modules</label>
          <div className="liquid-surface max-h-48 space-y-3 overflow-y-auto rounded-xl p-3.5 custom-scrollbar">
            {AVAILABLE_MODULES.map((mod) => {
              const isChecked = formData.allowedModules
                ? formData.allowedModules.includes(mod.id as PermissionAction)
                : true;
              const isDisabled = mod.id === 'modules.admin' && formData.role !== 'Admin';

              return (
                <label
                  key={mod.id}
                  className={`group flex items-start gap-3 ${isDisabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer'}`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked && !isDisabled}
                    disabled={isDisabled}
                    onChange={(e) => {
                      const currentModules = formData.allowedModules || [];
                      const newModules = e.target.checked
                        ? [...currentModules, mod.id as PermissionAction]
                        : currentModules.filter((m) => m !== mod.id);
                      setFormData({ ...formData, allowedModules: newModules });
                    }}
                    className="mt-0.5 h-4 w-4 accent-emerald-600"
                  />
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-slate-100 transition-colors group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
                      {mod.label}
                    </span>
                    <span className="text-[11px] leading-normal text-slate-400">{mod.description}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {user && (
          <div className="liquid-surface space-y-2.5 rounded-xl p-3.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-200">
              <KeyRound className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              Réinitialiser le mot de passe local
            </label>
            <div className="flex gap-2">
              <input
                type="password"
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                placeholder="Nouveau mot de passe (≥ 12 car.)"
                className="liquid-input min-h-[38px] flex-1 rounded-xl px-3 text-xs placeholder:text-slate-400"
              />
              <Button type="button" size="sm" onClick={handleResetPassword} className="bg-amber-600 hover:bg-amber-500 text-white">
                Définir
              </Button>
            </div>
            {resetMessage && <p className="text-xs text-emerald-600 dark:text-emerald-400">{resetMessage}</p>}
          </div>
        )}
      </form>
    </Drawer>
  );
}
