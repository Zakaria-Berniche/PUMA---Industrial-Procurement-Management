import React, { useState } from 'react';
import { X, KeyRound } from 'lucide-react';
import { User, PermissionAction } from '../types';
import { useStore } from '../store/useStore';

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
    setResetMessage('Mot de passe réinitialisé avec succès.');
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
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className="bg-slate-900 border border-slate-800 rounded-xl w-full max-w-md shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between p-4 border-b border-slate-800 bg-slate-950/50 shrink-0">
          <h2 className="text-lg font-semibold text-slate-50">
            {user ? "Modifier l'utilisateur" : 'Nouvel utilisateur'}
          </h2>
          <button onClick={onClose} title="Fermer" className="text-slate-400 hover:text-slate-200 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 custom-scrollbar">
          {formError && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-md text-xs text-red-400">{formError}</div>
          )}

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-300">Nom complet</label>
            <input
              type="text"
              required
              value={formData.name || ''}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              placeholder="Jean Dupont"
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-slate-300">Email</label>
            <input
              type="email"
              required
              value={formData.email || ''}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              placeholder="utilisateur@grupopuma-dz.com"
            />
          </div>

          {!user && (
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">Mot de passe initial (≥ 12 caractères)</label>
              <input
                type="password"
                required
                minLength={12}
                value={initialPassword}
                onChange={(e) => setInitialPassword(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                placeholder="Mot de passe fort"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">Rôle</label>
              <select
                title="Rôle de l'utilisateur"
                value={formData.role || 'Collaborateur'}
                onChange={(e) => handleRoleChange(e.target.value as User['role'])}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
              >
                <option value="Collaborateur">Collaborateur</option>
                <option value="Responsable Local">Responsable Local</option>
                <option value="Responsable Global">Responsable Global</option>
                <option value="Admin">Admin</option>
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-slate-300">Département</label>
              <input
                type="text"
                required
                value={formData.department || ''}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                placeholder="Ex: IT, Achat..."
              />
            </div>
          </div>

          {user && (
            <label className="flex items-center justify-between p-3 bg-slate-950 border border-slate-800 rounded-lg cursor-pointer">
              <span className="text-xs font-medium text-slate-300">Compte actif</span>
              <input
                type="checkbox"
                checked={formData.isActive ?? true}
                onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                className="w-4 h-4 rounded border-slate-700 text-emerald-500 bg-slate-900"
              />
            </label>
          )}

          <div className="space-y-3">
            <label className="text-sm font-medium text-slate-300">Périmètre des Sites (Multi-Site)</label>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 max-h-36 overflow-y-auto space-y-2 custom-scrollbar">
              {activeSites.map((site) => (
                <label key={site.id} className="flex items-center gap-3 cursor-pointer group">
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
                    className="w-4 h-4 rounded border-slate-700 text-emerald-500 focus:ring-emerald-500/50 bg-slate-900"
                  />
                  <span className="text-xs text-slate-400 group-hover:text-slate-200 transition-colors">
                    {site.name}
                  </span>
                </label>
              ))}
              {activeSites.length === 0 && <p className="text-[10px] text-slate-600 italic">Aucun site actif</p>}
            </div>
            {formData.siteIds && formData.siteIds.length > 0 && (
              <div className="mt-2 space-y-2">
                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">
                  Site Actif par Défaut
                </label>
                <select
                  title="Site actif par défaut"
                  value={formData.siteId || ''}
                  onChange={(e) => setFormData({ ...formData, siteId: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-300 focus:outline-none"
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

          <div className="space-y-3">
            <label className="text-sm font-medium text-slate-300">Accès aux Modules</label>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 max-h-48 overflow-y-auto space-y-3 custom-scrollbar">
              {AVAILABLE_MODULES.map((mod) => {
                const isChecked = formData.allowedModules
                  ? formData.allowedModules.includes(mod.id as PermissionAction)
                  : true;

                const isDisabled = mod.id === 'modules.admin' && formData.role !== 'Admin';

                return (
                  <label
                    key={mod.id}
                    className={`flex items-start gap-3 cursor-pointer group ${isDisabled ? 'opacity-40 cursor-not-allowed' : ''}`}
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
                      className="mt-0.5 w-4 h-4 rounded border-slate-700 text-emerald-500 focus:ring-emerald-500/50 bg-slate-900"
                    />
                    <div className="flex flex-col">
                      <span className="text-xs font-semibold text-slate-200 group-hover:text-emerald-400 transition-colors">
                        {mod.label}
                      </span>
                      <span className="text-[10px] text-slate-500 leading-normal">{mod.description}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {user && (
            <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
              <label className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                Réinitialiser le mot de passe local (route dédiée)
              </label>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="Nouveau mot de passe (≥ 12 car.)"
                  className="flex-1 bg-slate-900 border border-slate-800 rounded-md px-3 py-1.5 text-xs text-slate-50"
                />
                <button
                  type="button"
                  onClick={handleResetPassword}
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-500 text-white rounded-md"
                >
                  Définir
                </button>
              </div>
              {resetMessage && <p className="text-[11px] text-emerald-400">{resetMessage}</p>}
            </div>
          )}

          <div className="pt-4 flex justify-end gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-300 hover:text-slate-50 transition-colors"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-sm font-medium bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-50 rounded-md transition-colors shadow-[0_0_15px_rgba(16,185,129,0.3)]"
            >
              {user ? 'Enregistrer' : "Créer l'utilisateur"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
