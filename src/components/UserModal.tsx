import React, { useMemo, useState } from 'react';
import { KeyRound, Save, UserCog } from 'lucide-react';
import { User, PermissionAction } from '../types';
import { useStore } from '../store/useStore';
import { normalizeShortText } from '../lib/textNormalization';
import { Modal } from './ui/Modal';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { ConfirmDialog } from './ui/ConfirmDialog';
import { SmartDrawer, SmartDrawerGroup } from './ui/SmartDrawer';

interface UserModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: User | null;
}

const AVAILABLE_MODULES: Array<{ id: PermissionAction; label: string; description: string }> = [
  { id: 'modules.dashboard', label: 'Tableau de Bord', description: "Vue d'ensemble des KPI et statuts" },
  { id: 'modules.kanban', label: 'Tableau Kanban', description: 'Planification visuelle des tâches par étapes' },
  { id: 'modules.tasks', label: 'Mes Opérations', description: 'Liste tabulaire complète et filtres avancés' },
  { id: 'modules.calendar', label: 'Calendrier', description: 'Planification et jalons temporels' },
  { id: 'modules.analysis', label: 'Analyse & Comparaison', description: 'Matrice de notation des offres et KPI SLA' },
  {
    id: 'modules.workflow_settings',
    label: 'Réglages des Fonctionnalités & Workflows',
    description: 'Configuration métier : unités opérationnelles, modèles de workflows et critères d’analyses'
  },
  {
    id: 'modules.admin',
    label: 'Réglages de l’Application',
    description: 'Administration système, utilisateurs, AD/LDAP, SMTP et RBAC (Admin uniquement)'
  }
];

const DEFAULT_BASE_MODULES: PermissionAction[] = [
  'modules.dashboard',
  'modules.kanban',
  'modules.tasks',
  'modules.calendar',
  'modules.analysis'
];

function resolveDefaultModulesForRole(role: User['role']): PermissionAction[] {
  if (role === 'Admin') {
    return [...DEFAULT_BASE_MODULES, 'modules.workflow_settings', 'modules.admin'];
  }
  if (role === 'Responsable Global') {
    return [...DEFAULT_BASE_MODULES, 'modules.workflow_settings'];
  }
  return [...DEFAULT_BASE_MODULES];
}

function buildInitialForm(user?: User | null): Partial<User> {
  if (user) {
    return {
      ...user,
      siteId: user.siteId || '',
      siteIds: user.siteIds || [],
      isActive: user.isActive ?? true,
      allowedModules: user.allowedModules || resolveDefaultModulesForRole(user.role)
    };
  }
  return {
    name: '',
    email: '',
    role: 'Collaborateur',
    department: '',
    siteId: '',
    siteIds: [],
    avatar: '',
    isActive: true,
    allowedModules: resolveDefaultModulesForRole('Collaborateur')
  };
}

export function UserModal({ isOpen, onClose, user }: UserModalProps) {
  const { addUser, updateUser, resetUserPassword, sites, globalRules, inputGovernance, showToast } = useStore();

  const [initialSnapshot, setInitialSnapshot] = useState<Partial<User>>(() => buildInitialForm(user));
  const [formData, setFormData] = useState<Partial<User>>(() => buildInitialForm(user));
  const [initialPassword, setInitialPassword] = useState('');
  const [resetPassword, setResetPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [resetMessage, setResetMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmRoleChangeOpen, setConfirmRoleChangeOpen] = useState(false);

  const [prevKey, setPrevKey] = useState<string>(`${isOpen}-${user?.id ?? 'new'}`);
  const currentKey = `${isOpen}-${user?.id ?? 'new'}`;

  if (currentKey !== prevKey) {
    setPrevKey(currentKey);
    const next = buildInitialForm(user);
    setInitialSnapshot(next);
    setFormData(next);
    setFormError('');
    setResetMessage('');
    setInitialPassword('');
    setResetPassword('');
    setConfirmRoleChangeOpen(false);
  }

  const hasUnsavedChanges = useMemo(() => {
    if (!isOpen) return false;
    return (
      JSON.stringify(formData) !== JSON.stringify(initialSnapshot) ||
      initialPassword.length > 0 ||
      resetPassword.length > 0
    );
  }, [isOpen, formData, initialSnapshot, initialPassword, resetPassword]);

  if (!isOpen) return null;

  const activeSites = sites.filter((s) => !s.isArchived);
  const departments = globalRules?.departments || [];
  const isAdManaged = Boolean(user && user.isLocal === false);

  const handleRoleChange = (newRole: User['role']) => {
    setFormData({
      ...formData,
      role: newRole,
      allowedModules: resolveDefaultModulesForRole(newRole)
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
    showToast({ message: `Mot de passe réinitialisé pour ${user.name}`, type: 'success' });
  };

  const executePersist = async () => {
    const resolvedModules =
      formData.allowedModules || resolveDefaultModulesForRole(formData.role || 'Collaborateur');
    const filteredModules = Array.from(
      new Set(resolvedModules.filter((m) => m !== 'modules.admin' || formData.role === 'Admin'))
    );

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
        isActive: formData.isActive ?? true,
        allowedModules: filteredModules
      };
      const res = await updateUser(payload);
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error || 'Erreur lors de la mise à jour.');
        return;
      }
      showToast({ message: `Compte « ${payload.name} » mis à jour`, type: 'success' });
    } else {
      const res = await addUser({
        id: `u_${Date.now()}`,
        name: formData.name || '',
        email: formData.email || '',
        role: formData.role || 'Collaborateur',
        department: formData.department || '',
        siteId: formData.siteId || undefined,
        siteIds: formData.siteIds || [],
        avatar: formData.avatar || '',
        isActive: formData.isActive ?? true,
        allowedModules: filteredModules,
        password: initialPassword
      });
      setIsSubmitting(false);
      if (!res.ok) {
        setFormError(res.error || 'Erreur lors de la création.');
        return;
      }
      showToast({ message: `Compte « ${formData.name} » créé`, type: 'success' });
    }

    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!user && initialPassword.length < 12) {
      setFormError('Le mot de passe initial doit contenir au moins 12 caractères.');
      return;
    }

    if (user && formData.role && formData.role !== user.role) {
      setConfirmRoleChangeOpen(true);
      return;
    }

    await executePersist();
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        size="full"
        testId="user-modal"
        hasUnsavedChanges={hasUnsavedChanges}
        preventClose={isSubmitting}
        headerLeft={
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <UserCog className="h-5 w-5" aria-hidden="true" />
          </div>
        }
        title={user ? `Éditer l’utilisateur — ${user.name}` : 'Nouvel utilisateur'}
        subtitle="Réglages de l’Application · Utilisateurs & Rôles"
        headerRight={
          <div className="hidden items-center gap-2 sm:flex">
            <Badge variant={formData.role === 'Admin' ? 'destructive' : 'secondary'}>
              {formData.role || 'Collaborateur'}
            </Badge>
            <Badge variant={formData.isActive !== false ? 'success' : 'destructive'}>
              {formData.isActive !== false ? 'Actif' : 'Désactivé'}
            </Badge>
            <Badge variant="outline">{user?.isLocal === false ? 'AD / LDAP' : 'Local'}</Badge>
          </div>
        }
        footer={
          <div className="flex items-center justify-between gap-3">
            <Button type="button" variant="ghost" onClick={onClose} disabled={isSubmitting}>
              Annuler
            </Button>
            <Button type="submit" form="user-modal-form" disabled={isSubmitting}>
              <Save className="h-4 w-4" aria-hidden="true" />
              {user ? 'Enregistrer' : 'Créer l’utilisateur'}
            </Button>
          </div>
        }
        bodyClassName="p-6"
      >
        <form id="user-modal-form" onSubmit={handleSubmit} className="space-y-5">
          {formError && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Left column: Identity, Role & Password */}
            <div className="space-y-4">
              <div className="liquid-glass space-y-4 rounded-2xl p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Identité & Profil d’accès
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="user-name" className="text-xs font-semibold text-slate-300">
                      Nom complet
                    </label>
                    <input
                      id="user-name"
                      type="text"
                      required
                      value={formData.name || ''}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      onBlur={(e) => {
                        const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                        if (res.changed) setFormData((prev) => ({ ...prev, name: res.value }));
                      }}
                      className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                      placeholder="Jean Dupont"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="user-email" className="text-xs font-semibold text-slate-300">
                      Email professionnel {isAdManaged && <span className="font-normal text-slate-400">(piloté par AD)</span>}
                    </label>
                    <input
                      id="user-email"
                      type="email"
                      required
                      disabled={isAdManaged}
                      value={formData.email || ''}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className={`liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400 ${
                        isAdManaged ? 'cursor-not-allowed opacity-60' : ''
                      }`}
                      placeholder="utilisateur@grupopuma-dz.com"
                    />
                  </div>
                </div>

                {!user && (
                  <div className="space-y-1.5">
                    <label htmlFor="user-init-pwd" className="text-xs font-semibold text-slate-300">
                      Mot de passe initial (≥ 12 caractères)
                    </label>
                    <input
                      id="user-init-pwd"
                      type="password"
                      required
                      minLength={12}
                      value={initialPassword}
                      onChange={(e) => setInitialPassword(e.target.value)}
                      className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400"
                      placeholder="Mot de passe temporaire fort"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="user-role" className="text-xs font-semibold text-slate-300">
                      Rôle RBAC {isAdManaged && <span className="font-normal text-slate-400">(groupes AD)</span>}
                    </label>
                    <select
                      id="user-role"
                      title="Rôle de l'utilisateur"
                      disabled={isAdManaged}
                      value={formData.role || 'Collaborateur'}
                      onChange={(e) => handleRoleChange(e.target.value as User['role'])}
                      className={`liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm ${
                        isAdManaged ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                      }`}
                    >
                      <option value="Collaborateur">Collaborateur</option>
                      <option value="Responsable Local">Responsable Local</option>
                      <option value="Responsable Global">Responsable Global</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="user-department" className="text-xs font-semibold text-slate-300">
                      Département / Service {isAdManaged && <span className="font-normal text-slate-400">(piloté par AD)</span>}
                    </label>
                    <input
                      id="user-department"
                      type="text"
                      list="puma-departments-list"
                      required
                      disabled={isAdManaged}
                      value={formData.department || ''}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      onBlur={(e) => {
                        const res = normalizeShortText(e.target.value, inputGovernance, { stripTrailingPeriod: true });
                        if (res.changed) setFormData((prev) => ({ ...prev, department: res.value }));
                      }}
                      className={`liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-sm placeholder:text-slate-400 ${
                        isAdManaged ? 'cursor-not-allowed opacity-60' : ''
                      }`}
                      placeholder="Ex. IT, Achat, COMEX…"
                    />
                    <datalist id="puma-departments-list">
                      {departments.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                </div>

                {user && (
                  <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl px-4 py-3">
                    <div>
                      <span className="block text-xs font-semibold text-slate-100">Compte actif</span>
                      <span className="text-[11px] text-slate-400">
                        Désactiver révoque immédiatement les jetons de session
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={formData.isActive ?? true}
                      onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                      className="h-4 w-4 accent-emerald-600"
                    />
                  </label>
                )}
              </div>

              {user && user.isLocal !== false && (
                <SmartDrawerGroup>
                  <SmartDrawer
                    id={`user-pwd-reset-${user.id}`}
                    title="Réinitialiser le mot de passe local"
                    icon={<KeyRound className="h-3.5 w-3.5" />}
                    lastStep="Définir un mot de passe temporaire (≥ 12 car.)"
                    hasChange={Boolean(resetMessage)}
                  >
                    <div className="space-y-2.5">
                      <div className="flex gap-2">
                        <input
                          type="password"
                          value={resetPassword}
                          onChange={(e) => setResetPassword(e.target.value)}
                          placeholder="Nouveau mot de passe (≥ 12 car.)"
                          className="liquid-input min-h-[38px] flex-1 rounded-xl px-3 text-xs placeholder:text-slate-400"
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={handleResetPassword}
                          className="bg-amber-600 text-white hover:bg-amber-500"
                        >
                          Définir
                        </Button>
                      </div>
                      {resetMessage && <p className="text-xs text-emerald-600">{resetMessage}</p>}
                    </div>
                  </SmartDrawer>
                </SmartDrawerGroup>
              )}
            </div>

            {/* Right column: Multi-site scope & Module access */}
            <div className="space-y-4">
              <div className="liquid-glass space-y-3 rounded-2xl p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Périmètre des sites (Multi-site)
                </h3>
                <div className="liquid-surface max-h-40 space-y-2 overflow-y-auto rounded-xl p-3.5 custom-scrollbar">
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
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Site actif par défaut
                    </label>
                    <select
                      title="Site actif par défaut"
                      value={formData.siteId || ''}
                      onChange={(e) => setFormData({ ...formData, siteId: e.target.value })}
                      className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-3 text-xs"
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

              <div className="liquid-glass space-y-3 rounded-2xl p-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Accès aux modules autorisés
                </h3>
                <div className="liquid-surface space-y-2.5 rounded-xl p-3.5">
                  {AVAILABLE_MODULES.map((mod) => {
                    const isChecked = formData.allowedModules
                      ? formData.allowedModules.includes(mod.id)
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
                              ? Array.from(new Set([...currentModules, mod.id]))
                              : currentModules.filter((m) => m !== mod.id);
                            setFormData({ ...formData, allowedModules: newModules });
                          }}
                          className="mt-0.5 h-4 w-4 accent-emerald-600"
                        />
                        <div className="flex flex-col">
                          <span className="text-xs font-semibold text-slate-100 transition-colors group-hover:text-emerald-600">
                            {mod.label}
                          </span>
                          <span className="text-[11px] leading-normal text-slate-400">{mod.description}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmRoleChangeOpen}
        onClose={() => setConfirmRoleChangeOpen(false)}
        onConfirm={executePersist}
        isLoading={isSubmitting}
        title={`Confirmer le changement de rôle pour « ${user?.name} » ?`}
        description={`Le rôle passera de « ${user?.role} » à « ${formData.role} ». Ce changement de privilèges est journalisé en sévérité critique dans l’audit sécurité.`}
        variant="warning"
        requireCheckboxLabel="Je confirme la modification du rôle d’accès de cet utilisateur."
        confirmLabel="Confirmer et enregistrer"
      />
    </>
  );
}
