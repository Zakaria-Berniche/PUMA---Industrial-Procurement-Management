import React, { useState, useRef } from 'react';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
import { Button } from '../components/ui/button';
import { Badge } from '../components/ui/badge';
import {
  Camera,
  Save,
  Lock,
  User,
  Shield,
  Smartphone,
  Mail,
  Building,
  Briefcase,
  Calendar,
  Clock,
  Palette,
  Bell,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';

export function Profile() {
  const { currentUser, updateSelfProfile, sites, showToast } = useStore();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    phone: currentUser?.phone || '',
    position: currentUser?.position || '',
    themePreference: currentUser?.themePreference || 'system',
    avatar: currentUser?.avatar || ''
  });

  const [passwords, setPasswords] = useState({
    current: '',
    new: '',
    confirm: ''
  });

  const [notifications, setNotifications] = useState({
    email: currentUser?.notificationPreferences?.email ?? true,
    push: currentUser?.notificationPreferences?.push ?? true
  });

  const [avatarError, setAvatarError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [profileError, setProfileError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [showPwdFields, setShowPwdFields] = useState(false);

  if (!currentUser) return null;

  const currentSite = sites.find((s) => s.id === currentUser.siteId);
  const initials = (currentUser.name || 'U')
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const pwdChecks = [
    { label: '12 caractères min.', ok: passwords.new.length >= 12 },
    { label: 'Majuscule', ok: /[A-Z]/.test(passwords.new) },
    { label: 'Chiffre', ok: /\d/.test(passwords.new) },
    { label: 'Symbole', ok: /[^A-Za-z0-9]/.test(passwords.new) }
  ];
  const pwdStrengthCount = pwdChecks.filter((c) => c.ok).length;
  const pwdBarWidthClass =
    pwdStrengthCount === 0
      ? 'w-p-0'
      : pwdStrengthCount === 1
        ? 'w-p-25'
        : pwdStrengthCount === 2
          ? 'w-p-50'
          : pwdStrengthCount === 3
            ? 'w-p-75'
            : 'w-p-100';

  const handleAvatarClick = () => fileInputRef.current?.click();

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError('');

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setAvatarError('Format non supporté. Utilisez JPG, PNG ou WebP.');
      return;
    }

    if (file.size > 40 * 1024) {
      setAvatarError("L'image ne doit pas dépasser 40 Ko.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormData((prev) => ({ ...prev, avatar: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setProfileError('');

    const result = await updateSelfProfile({
      phone: formData.phone,
      position: formData.position,
      themePreference: formData.themePreference as 'light' | 'dark' | 'system',
      avatar: formData.avatar,
      notificationPreferences: {
        ...(currentUser.notificationPreferences || {}),
        email: notifications.email,
        push: notifications.push
      }
    });

    setIsSaving(false);

    if (!result.ok) {
      setProfileError(result.error || 'Impossible de mettre à jour le profil.');
      return;
    }

    setShowSuccess(true);
    showToast({ message: 'Préférences de profil enregistrées', type: 'success' });
    setTimeout(() => setShowSuccess(false), 3000);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!passwords.current || !passwords.new || !passwords.confirm) {
      setPasswordError('Veuillez remplir tous les champs de mot de passe.');
      return;
    }
    if (passwords.new !== passwords.confirm) {
      setPasswordError('Les mots de passe ne correspondent pas.');
      return;
    }
    if (passwords.new.length < 12) {
      setPasswordError('Le nouveau mot de passe doit contenir au moins 12 caractères.');
      return;
    }

    setIsChangingPassword(true);
    try {
      await api.post('/me/password', {
        currentPassword: passwords.current,
        newPassword: passwords.new
      });
      setPasswords({ current: '', new: '', confirm: '' });
      setPasswordSuccess('Mot de passe mis à jour avec succès.');
      showToast({ message: 'Mot de passe mis à jour avec succès', type: 'success' });
      setTimeout(() => setPasswordSuccess(''), 4000);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Erreur lors du changement de mot de passe.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 pb-8 animate-in fade-in duration-300">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">Mon Profil</h1>
          <p className="mt-1 text-sm text-slate-400">Gérez vos coordonnées, préférences d'affichage et sécurité du compte</p>
        </div>
        <Button onClick={handleSubmit} disabled={isSaving}>
          <Save className="h-4 w-4" aria-hidden="true" />
          {isSaving ? 'Enregistrement...' : 'Enregistrer les préférences'}
        </Button>
      </div>

      {showSuccess && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400"
        >
          <CheckCircle2 className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          Votre profil a été mis à jour.
        </div>
      )}

      {profileError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400"
        >
          <AlertCircle className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          {profileError}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Identity Column */}
        <div data-tour="profile-card" className="space-y-5 lg:col-span-4">
          <Card className="overflow-hidden text-center">
            <CardContent className="flex flex-col items-center px-6 py-7">
              <button
                type="button"
                onClick={handleAvatarClick}
                aria-label="Changer votre photo de profil"
                className="group relative mb-4 flex h-28 w-28 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-emerald-500/15 text-2xl font-bold text-emerald-700 ring-2 ring-[var(--surface-hairline-strong)] dark:text-emerald-300"
              >
                {formData.avatar ? (
                  <img src={formData.avatar} alt={currentUser.name} className="h-full w-full object-cover" />
                ) : (
                  <span aria-hidden="true">{initials}</span>
                )}
                <span className="absolute inset-0 flex flex-col items-center justify-center bg-black/55 text-white opacity-0 transition-opacity group-hover:opacity-100">
                  <Camera className="mb-1 h-5 w-5" aria-hidden="true" />
                  <span className="text-xs font-medium">Modifier</span>
                </span>
              </button>
              <input
                type="file"
                title="Télécharger un avatar"
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
                accept="image/jpeg, image/png, image/webp"
              />
              {avatarError && <p className="mb-2 text-xs text-red-500">{avatarError}</p>}

              <h2 className="text-lg font-semibold text-slate-50">{currentUser.name}</h2>
              <Badge variant="success" className="mt-1.5">
                {currentUser.role}
              </Badge>
              <p className="mt-3 text-[11px] text-slate-400">JPG, PNG ou WebP · 40 Ko max</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Shield className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                Informations système
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 pt-0 text-sm">
              <div className="flex items-center gap-3">
                <Building className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-400">Périmètre site</p>
                  <p className="font-medium text-slate-100">{currentSite?.name || 'Accès global'}</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-400">Membre depuis</p>
                  <p className="font-medium tabular-nums text-slate-100">
                    {currentUser.createdAt
                      ? format(new Date(currentUser.createdAt), 'dd MMM yyyy', { locale: fr })
                      : '—'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Clock className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                <div>
                  <p className="text-xs text-slate-400">Dernière connexion</p>
                  <p className="font-medium tabular-nums text-slate-100">
                    {currentUser.lastLogin
                      ? format(new Date(currentUser.lastLogin), 'dd MMM yyyy · HH:mm', { locale: fr })
                      : '—'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Settings Column */}
        <div className="space-y-5 lg:col-span-8">
          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-4">
              <CardTitle className="flex items-center gap-2">
                <User className="h-4.5 w-4.5 text-emerald-500" aria-hidden="true" />
                Informations personnelles
              </CardTitle>
              <CardDescription>
                Le nom, l'email, le rôle et le département sont gérés par l'administration ou Active Directory.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 pt-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Nom complet</label>
                <div className="relative opacity-70">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="text"
                    value={currentUser.name}
                    disabled
                    className="h-10 w-full cursor-not-allowed rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] pl-9 pr-9 text-sm text-slate-300"
                  />
                  <Lock className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">Email professionnel</label>
                <div className="relative opacity-70">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    type="email"
                    value={currentUser.email}
                    disabled
                    className="h-10 w-full cursor-not-allowed rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] pl-9 pr-9 text-sm text-slate-300"
                  />
                  <Lock className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-phone" className="text-xs font-medium text-slate-300">
                  Téléphone
                </label>
                <div className="relative">
                  <Smartphone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    id="profile-phone"
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+213 5 00 00 00 00"
                    className="h-10 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] pl-9 pr-3 text-sm text-slate-50 focus:border-emerald-500/50 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="profile-position" className="text-xs font-medium text-slate-300">
                  Poste / Fonction
                </label>
                <div className="relative">
                  <Briefcase className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                  <input
                    id="profile-position"
                    type="text"
                    value={formData.position}
                    placeholder="Votre fonction actuelle"
                    onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                    className="h-10 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] pl-9 pr-3 text-sm text-slate-50 focus:border-emerald-500/50 focus:outline-none"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-4">
              <CardTitle className="flex items-center gap-2">
                <Palette className="h-4.5 w-4.5 text-emerald-500" aria-hidden="true" />
                Apparence & Notifications
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-100">Thème préféré</p>
                  <p className="text-xs text-slate-400">Synchronisé avec votre profil utilisateur</p>
                </div>
                <div className="liquid-pill inline-flex self-start rounded-xl p-1">
                  {(
                    [
                      { id: 'light', label: 'Clair' },
                      { id: 'dark', label: 'Sombre' },
                      { id: 'system', label: 'Système' }
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, themePreference: t.id })}
                      className={`min-h-[36px] rounded-lg px-3 text-xs font-medium transition-colors ${
                        formData.themePreference === t.id
                          ? 'bg-[var(--surface-glass-strong)] text-emerald-600 dark:text-emerald-400 shadow-sm'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-[var(--surface-hairline)] pt-4">
                <p className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-400">
                  <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  Canaux de notification
                </p>

                <div className="flex min-h-[48px] items-center justify-between gap-4 rounded-xl px-2 py-1.5">
                  <div>
                    <p className="text-sm font-medium text-slate-100">Notifications par email</p>
                    <p className="text-xs text-slate-400">Envoi via le relais SMTP d'entreprise</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notifications.email}
                    aria-label="Activer les notifications par email"
                    onClick={() => setNotifications({ ...notifications, email: !notifications.email })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      notifications.email ? 'bg-emerald-600' : 'bg-slate-600/50'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        notifications.email ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex min-h-[48px] items-center justify-between gap-4 rounded-xl px-2 py-1.5">
                  <div>
                    <p className="text-sm font-medium text-slate-100">Alertes temps réel (in-app)</p>
                    <p className="text-xs text-slate-400">Flux sécurisé SSE sur vos opérations</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notifications.push}
                    aria-label="Activer les alertes temps réel"
                    onClick={() => setNotifications({ ...notifications, push: !notifications.push })}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      notifications.push ? 'bg-emerald-600' : 'bg-slate-600/50'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        notifications.push ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </CardContent>
          </Card>

          {currentUser.isLocal === false ? (
            <Card data-tour="profile-security" className="border-blue-500/25">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Lock className="h-4.5 w-4.5 text-blue-500" aria-hidden="true" />
                  Compte géré par Active Directory
                </CardTitle>
                <CardDescription>
                  Votre mot de passe, rôle, service et email sont synchronisés depuis Active Directory. Utilisez votre poste Windows ou le portail DSI pour modifier votre mot de passe.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <Card data-tour="profile-security">
              <CardHeader className="border-b border-[var(--surface-hairline)] pb-4">
                <CardTitle className="flex items-center gap-2">
                  <Lock className="h-4.5 w-4.5 text-amber-500" aria-hidden="true" />
                  Mot de passe local
                </CardTitle>
                <CardDescription>Minimum 12 caractères recommandés (compte local / break-glass).</CardDescription>
              </CardHeader>
              <CardContent className="pt-5">
                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <label htmlFor="pwd-current" className="text-xs font-medium text-slate-300">
                          Mot de passe actuel
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowPwdFields((v) => !v)}
                          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-100"
                        >
                          {showPwdFields ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> Masquer
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Afficher
                            </>
                          )}
                        </button>
                      </div>
                      <input
                        id="pwd-current"
                        type={showPwdFields ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={passwords.current}
                        onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                        placeholder="••••••••••••"
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="pwd-new" className="text-xs font-medium text-slate-300">
                        Nouveau mot de passe (≥ 12 car.)
                      </label>
                      <input
                        id="pwd-new"
                        type={showPwdFields ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={passwords.new}
                        onChange={(e) => setPasswords({ ...passwords, new: e.target.value })}
                        placeholder="••••••••••••"
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label htmlFor="pwd-confirm" className="text-xs font-medium text-slate-300">
                        Confirmer le mot de passe
                      </label>
                      <input
                        id="pwd-confirm"
                        type={showPwdFields ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={passwords.confirm}
                        onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                        placeholder="••••••••••••"
                        className="liquid-input h-10 w-full rounded-xl px-3 text-sm"
                      />
                    </div>
                  </div>
                  {passwords.new.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-[var(--surface-hairline)] bg-[var(--surface-subtle)] p-3">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-hairline)]">
                        <div
                          className={`h-full rounded-full transition-all duration-200 ${pwdBarWidthClass} ${
                            pwdStrengthCount <= 1
                              ? 'bg-red-500'
                              : pwdStrengthCount <= 2
                                ? 'bg-amber-500'
                                : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
                        {pwdChecks.map((chk) => (
                          <span
                            key={chk.label}
                            className={chk.ok ? 'font-medium text-emerald-600 dark:text-emerald-400' : 'text-slate-400'}
                          >
                            {chk.ok ? '✓' : '○'} {chk.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {passwordError && <p className="text-xs text-red-500">{passwordError}</p>}
                  {passwordSuccess && <p className="text-xs text-emerald-500">{passwordSuccess}</p>}
                  <div className="flex justify-end">
                    <Button type="submit" variant="outline" disabled={isChangingPassword}>
                      {isChangingPassword ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
