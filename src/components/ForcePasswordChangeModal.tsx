import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lock, AlertCircle, CheckCircle2, LogOut, ShieldCheck } from 'lucide-react';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';
import { Button } from './ui/button';
import { pushModalLayer } from './ui/modalStack';

/**
 * Lot 2: Enforces mandatory password change on first login or after an Admin password reset
 * for local accounts (AD/LDAP accounts are excluded since AD manages their passwords).
 */
export function ForcePasswordChangeModal() {
  const { isAuthenticated, currentUser, setCurrentUser, logout } = useStore();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isVisible = Boolean(
    isAuthenticated && currentUser && currentUser.isLocal !== false && currentUser.mustChangePassword
  );

  useEffect(() => {
    if (!isVisible) return;
    return pushModalLayer(Symbol('force-password-change'));
  }, [isVisible]);

  if (!isVisible || !currentUser) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Veuillez remplir tous les champs.');
      return;
    }
    if (newPassword.length < 12) {
      setError('Le nouveau mot de passe doit contenir au moins 12 caractères.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Le nouveau mot de passe doit être différent du mot de passe temporaire.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Les deux saisies du nouveau mot de passe ne correspondent pas.');
      return;
    }

    setIsSubmitting(true);
    try {
      await api.post('/me/password', { currentPassword, newPassword });
      setCurrentUser({ ...currentUser, mustChangePassword: false });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour du mot de passe.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const modalContent = (
    <div
      className="liquid-scrim-strong fixed inset-0 z-[90] flex items-center justify-center p-4 backdrop-blur-md animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-pwd-title"
    >
      <div className="liquid-modal w-full max-w-md overflow-hidden rounded-3xl animate-in zoom-in-95 duration-150">
        <div className="border-b border-[var(--surface-hairline)] px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-500">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="force-pwd-title" className="text-base font-semibold text-slate-50">
                Changement de mot de passe requis
              </h2>
              <p className="text-xs text-slate-400">
                Définissez votre mot de passe personnel pour accéder à PUMA
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-xs text-red-500"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="force-current-pwd" className="block text-xs font-medium text-slate-300">
              Mot de passe actuel / temporaire
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
              <input
                id="force-current-pwd"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••••••"
                className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] pl-9 pr-3 text-sm text-slate-50 focus:border-emerald-500/50 focus:outline-none"
                disabled={isSubmitting}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="force-new-pwd" className="block text-xs font-medium text-slate-300">
              Nouveau mot de passe (12 caractères minimum)
            </label>
            <input
              id="force-new-pwd"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="••••••••••••"
              className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm text-slate-50 focus:border-emerald-500/50 focus:outline-none"
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="force-confirm-pwd" className="block text-xs font-medium text-slate-300">
              Confirmer le nouveau mot de passe
            </label>
            <input
              id="force-confirm-pwd"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••••••"
              className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] px-3.5 text-sm text-slate-50 focus:border-emerald-500/50 focus:outline-none"
              disabled={isSubmitting}
            />
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${newPassword.length >= 12 ? 'text-emerald-500' : 'text-slate-500'}`}
              aria-hidden="true"
            />
            <span>Au moins 12 caractères et différent du mot de passe temporaire</span>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => logout()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Déconnexion
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Validation...' : 'Enregistrer et continuer'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
