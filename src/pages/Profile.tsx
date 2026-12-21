import React, { useState, useRef } from 'react';
import { useStore } from '../store/useStore';
import { api } from '../lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '../components/ui/card';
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
  AlertCircle
} from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';

export function Profile() {
  const { currentUser, updateSelfProfile, sites } = useStore();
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

  if (!currentUser) return null;

  const currentSite = sites.find((s) => s.id === currentUser.siteId);

  const handleAvatarClick = () => {
    fileInputRef.current?.click();
  };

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
      setPasswordError('Le nouveau mot de passe doit faire au moins 12 caractères.');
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
      setTimeout(() => setPasswordSuccess(''), 4000);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Erreur lors du changement de mot de passe.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-50">Mon Profil</h1>
          <p className="text-slate-400 mt-1">Gérez vos préférences et la sécurité de votre compte</p>
        </div>
        <button
          onClick={handleSubmit}
          disabled={isSaving}
          className="flex items-center gap-2 bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-50 px-4 py-2 rounded-md font-semibold transition-colors shadow-[0_0_15px_rgba(16,185,129,0.3)]"
        >
          {isSaving ? (
            <span className="animate-pulse">Sauvegarde...</span>
          ) : (
            <>
              <Save className="w-4 h-4" /> Enregistrer
            </>
          )}
        </button>
      </div>

      {showSuccess && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-4 py-3 rounded-md flex items-center gap-2 animate-in slide-in-from-top-2">
          <Shield className="w-5 h-5" />
          Votre profil a été mis à jour avec succès.
        </div>
      )}

      {profileError && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-400 px-4 py-3 rounded-md flex items-center gap-2">
          <AlertCircle className="w-5 h-5" />
          {profileError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Left Column: Avatar & System Info */}
        <div className="space-y-6">
          <Card className="bg-slate-900/50 border-slate-800 text-center relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-24 bg-gradient-to-br from-emerald-500/20 to-slate-900/0"></div>
            <CardContent className="pt-8 pb-6 px-6 relative z-10 flex flex-col items-center">
              <div className="relative w-32 h-32 rounded-full mb-4 group cursor-pointer" onClick={handleAvatarClick}>
                <img
                  src={
                    formData.avatar ||
                    `https://ui-avatars.com/api/?name=${encodeURIComponent(currentUser.name)}&background=10b981&color=fff`
                  }
                  alt="Avatar"
                  className="w-full h-full rounded-full object-cover border-4 border-slate-950 shadow-xl"
                />
                <div className="absolute inset-0 bg-black/50 rounded-full opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white">
                  <Camera className="w-6 h-6 mb-1" />
                  <span className="text-xs font-semibold">Modifier</span>
                </div>
              </div>
              <input
                type="file"
                title="Télécharger un avatar"
                ref={fileInputRef}
                onChange={handleFileChange}
                className="hidden"
                accept="image/jpeg, image/png, image/webp"
              />
              {avatarError && <p className="text-red-400 text-xs mt-2">{avatarError}</p>}

              <h2 className="text-xl font-bold text-slate-50">{currentUser.name}</h2>
              <p className="text-emerald-400 text-sm font-medium">{currentUser.role}</p>

              <div className="mt-4 inline-block bg-slate-950 px-3 py-1 rounded-full text-xs text-slate-400 border border-slate-800">
                Taille max: 40 Ko (JPG, PNG, WebP)
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900/50 border-slate-800">
            <CardHeader className="pb-3 border-b border-slate-800/50">
              <CardTitle className="text-sm font-medium text-slate-400 uppercase tracking-wider flex items-center gap-2">
                <Shield className="w-4 h-4" /> Infos Système
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-4 space-y-4">
              <div className="flex items-center gap-3 text-sm">
                <div className="w-8 h-8 rounded-md bg-slate-950 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <p className="text-slate-500 text-xs">Rôle Utilisateur</p>
                  <p className="text-slate-200">{currentUser.role}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <div className="w-8 h-8 rounded-md bg-slate-950 flex items-center justify-center shrink-0">
                  <Building className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <p className="text-slate-500 text-xs">Accès Site</p>
                  <p className="text-slate-200">{currentSite?.name || 'Accès Global'}</p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <div className="w-8 h-8 rounded-md bg-slate-950 flex items-center justify-center shrink-0">
                  <Calendar className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <p className="text-slate-500 text-xs">Membre depuis</p>
                  <p className="text-slate-200">
                    {currentUser.createdAt
                      ? format(new Date(currentUser.createdAt), 'dd MMM yyyy', { locale: fr })
                      : 'Inconnu'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <div className="w-8 h-8 rounded-md bg-slate-950 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 text-slate-400" />
                </div>
                <div>
                  <p className="text-slate-500 text-xs">Dernière connexion</p>
                  <p className="text-slate-200">
                    {currentUser.lastLogin
                      ? format(new Date(currentUser.lastLogin), 'dd MMM yyyy à HH:mm', { locale: fr })
                      : 'Inconnu'}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Editing Forms */}
        <div className="md:col-span-2 space-y-6">
          <Card className="bg-slate-900/50 border-slate-800">
            <CardHeader className="border-b border-slate-800/50">
              <CardTitle className="text-lg text-slate-50 flex items-center gap-2">
                <User className="w-5 h-5 text-emerald-500" /> Informations Personnelles
              </CardTitle>
              <CardDescription className="text-slate-400">
                Le nom, l'email, le rôle, le site et le département sont gérés par l'administration.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-6 grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">Nom complet (verrouillé)</label>
                <div className="relative opacity-70 cursor-not-allowed">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="text"
                    value={currentUser.name}
                    disabled
                    title="Nom complet"
                    className="w-full bg-slate-950 border border-slate-800 rounded-md py-2 pl-9 pr-8 text-sm text-slate-400 cursor-not-allowed"
                  />
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">Email (verrouillé)</label>
                <div className="relative opacity-70 cursor-not-allowed">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="email"
                    value={currentUser.email}
                    disabled
                    title="Email"
                    className="w-full bg-slate-950 border border-slate-800 rounded-md py-2 pl-9 pr-8 text-sm text-slate-400 cursor-not-allowed"
                  />
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">Téléphone</label>
                <div className="relative">
                  <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="tel"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+213 5 00 00 00 00"
                    className="w-full bg-slate-950 border border-slate-800 rounded-md py-2 pl-9 pr-3 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-400">Poste / Fonction</label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="text"
                    value={formData.position}
                    placeholder="Votre poste actuel"
                    onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-md py-2 pl-9 pr-3 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                  />
                </div>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-medium text-slate-400">
                  Département (Verrouillé par l'administration)
                </label>
                <div className="relative opacity-70 cursor-not-allowed">
                  <Building className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input
                    type="text"
                    value={currentUser.department}
                    disabled
                    title="Département"
                    className="w-full bg-slate-950 border border-slate-800 rounded-md py-2 pl-9 pr-3 text-sm text-slate-50 cursor-not-allowed"
                  />
                  <Lock className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-600" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-slate-900/50 border-slate-800">
            <CardHeader className="border-b border-slate-800/50">
              <CardTitle className="text-lg text-slate-50 flex items-center gap-2">
                <Palette className="w-5 h-5 text-emerald-500" /> Préférences Utilisateur
              </CardTitle>
            </CardHeader>
            <CardContent className="pt-6 space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-medium text-slate-200">Thème de l'application</h4>
                  <p className="text-xs text-slate-400 mt-1">Choisissez votre apparence préférée.</p>
                </div>
                <div className="flex bg-slate-950 rounded-lg p-1 border border-slate-800">
                  {(['light', 'dark', 'system'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setFormData({ ...formData, themePreference: t })}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${formData.themePreference === t ? 'bg-slate-800 text-emerald-400' : 'text-slate-400 hover:text-slate-300'}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="h-px bg-slate-800"></div>

              <div>
                <h4 className="text-sm font-medium text-slate-200 mb-4 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-slate-400" /> Notifications globales
                </h4>
                <div className="space-y-4">
                  <label className="flex items-center justify-between cursor-pointer group">
                    <div>
                      <span className="block text-sm text-slate-300 group-hover:text-slate-200">
                        Notifications par Email
                      </span>
                      <span className="block text-xs text-slate-500">
                        Recevoir les notifications sur votre adresse professionnelle
                      </span>
                    </div>
                    <div
                      className={`w-10 h-5 rounded-full relative transition-colors ${notifications.email ? 'bg-emerald-500' : 'bg-slate-700'}`}
                      onClick={() => setNotifications({ ...notifications, email: !notifications.email })}
                    >
                      <div
                        className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-transform ${notifications.email ? 'translate-x-6' : 'translate-x-1'}`}
                      ></div>
                    </div>
                  </label>

                  <label className="flex items-center justify-between cursor-pointer group">
                    <div>
                      <span className="block text-sm text-slate-300 group-hover:text-slate-200">
                        Notifications Push
                      </span>
                      <span className="block text-xs text-slate-500">Alertes en temps réel dans l'application</span>
                    </div>
                    <div
                      className={`w-10 h-5 rounded-full relative transition-colors ${notifications.push ? 'bg-emerald-500' : 'bg-slate-700'}`}
                      onClick={() => setNotifications({ ...notifications, push: !notifications.push })}
                    >
                      <div
                        className={`w-3 h-3 bg-white rounded-full absolute top-1 transition-transform ${notifications.push ? 'translate-x-6' : 'translate-x-1'}`}
                      ></div>
                    </div>
                  </label>
                </div>
              </div>
            </CardContent>
          </Card>

          {currentUser.isLocal === false ? (
            <Card className="bg-slate-900/50 border-slate-800 border-l-4 border-l-blue-500/50">
              <CardHeader className="border-b border-slate-800/50">
                <CardTitle className="text-lg text-slate-50 flex items-center gap-2">
                  <Lock className="w-5 h-5 text-blue-400" /> Compte géré par Active Directory
                </CardTitle>
                <CardDescription className="text-slate-400">
                  Votre mot de passe, votre rôle, votre service et votre email sont synchronisés depuis l'annuaire Active Directory de l'entreprise. Pour changer votre mot de passe, utilisez votre poste Windows ou le portail DSI.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <Card className="bg-slate-900/50 border-slate-800 border-l-4 border-l-orange-500/50">
              <CardHeader className="border-b border-slate-800/50">
                <CardTitle className="text-lg text-slate-50 flex items-center gap-2">
                  <Lock className="w-5 h-5 text-orange-500" /> Sécurité du compte
                </CardTitle>
                <CardDescription className="text-slate-400">
                  Modifiez votre mot de passe local (12 caractères minimum).
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-6">
                <form onSubmit={handleChangePassword} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-medium text-slate-400">Mot de passe actuel</label>
                      <input
                        type="password"
                        value={passwords.current}
                        onChange={(e) => setPasswords({ ...passwords, current: e.target.value })}
                        placeholder="••••••••••••"
                        className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-400">Nouveau mot de passe (≥ 12 car.)</label>
                      <input
                        type="password"
                        value={passwords.new}
                        onChange={(e) => setPasswords({ ...passwords, new: e.target.value })}
                        placeholder="••••••••••••"
                        className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-400">Confirmer le nouveau mot de passe</label>
                      <input
                        type="password"
                        value={passwords.confirm}
                        onChange={(e) => setPasswords({ ...passwords, confirm: e.target.value })}
                        placeholder="••••••••••••"
                        className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-50 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                      />
                    </div>
                  </div>
                  {passwordError && <p className="text-red-400 text-xs">{passwordError}</p>}
                  {passwordSuccess && <p className="text-emerald-400 text-xs">{passwordSuccess}</p>}
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={isChangingPassword}
                      className="px-4 py-2 text-xs font-semibold bg-orange-600 hover:bg-orange-500 disabled:opacity-50 text-white rounded-md transition-colors"
                    >
                      {isChangingPassword ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
                    </button>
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
