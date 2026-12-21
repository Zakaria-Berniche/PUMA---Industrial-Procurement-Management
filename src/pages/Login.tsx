import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Lock,
  User,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  Workflow,
  Building2,
  FileCheck2,
  KeyRound
} from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/button';
import { ThemeToggle } from '../components/ThemeToggle';

const PLATFORM_PILLARS = [
  {
    icon: Workflow,
    title: 'Workflows & SLA temps réel',
    description: 'Séquences industrielles configurables, validations hiérarchiques et détection précoce des retards.',
    accent: 'bg-emerald-500/14 text-emerald-600 dark:text-emerald-400'
  },
  {
    icon: Building2,
    title: 'Gouvernance multi-sites & RBAC',
    description: 'Cloisonnement précis des opérations par usine, dépôt, carrière ou périmètre de direction.',
    accent: 'bg-blue-500/14 text-blue-600 dark:text-blue-400'
  },
  {
    icon: FileCheck2,
    title: 'Rapports PDF & audit sécurité',
    description: 'Synthèses COMEX et analyses N vs N-1 en un clic, adossées à une traçabilité serveur complète.',
    accent: 'bg-amber-500/14 text-amber-600 dark:text-amber-400'
  }
];

export function Login() {
  const navigate = useNavigate();
  const { login, companyInfo, isAuthenticated, authMode } = useStore();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/');
    }
  }, [isAuthenticated, navigate]);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handlePasswordKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!identifier.trim() || !password) {
      setError('Veuillez renseigner votre identifiant et votre mot de passe.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await login(identifier.trim(), password);
      if (result.ok) {
        navigate('/');
      } else {
        setError(result.error || 'Identifiants invalides');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="liquid-canvas relative flex min-h-dvh w-full items-center justify-center overflow-hidden px-4 py-8 sm:px-6 lg:px-10">
      {/* Ambient Liquid Glass Light Refraction */}
      <div className="pointer-events-none absolute -top-28 -left-24 h-96 w-96 rounded-full bg-emerald-500/12 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -bottom-28 -right-24 h-96 w-96 rounded-full bg-blue-500/12 blur-3xl" aria-hidden="true" />

      {/* Floating Theme Switcher */}
      <div className="fixed right-4 top-4 z-20 sm:right-6 sm:top-6">
        <div className="liquid-glass rounded-2xl p-1">
          <ThemeToggle />
        </div>
      </div>

      {/* Main Responsive Split Container */}
      <div className="relative z-10 grid w-full max-w-5xl grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial Brand Showcase (Desktop) */}
        <section className="hidden flex-col justify-between space-y-8 lg:col-span-6 lg:flex" aria-label="Présentation PUMA">
          <div className="space-y-5">
            <div className="liquid-glass inline-flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-200">
              <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              <span>{companyInfo.name || 'PUMA'} · Plateforme de pilotage industriel</span>
            </div>

            <h1 className="text-4xl font-semibold leading-[1.12] tracking-tight text-slate-50">
              Pilotez vos opérations avec{' '}
              <span className="text-emerald-600 dark:text-emerald-400">clarté et maîtrise</span>.
            </h1>

            <p className="max-w-md text-sm leading-relaxed text-slate-400">
              {companyInfo.sector ||
                'Centralisez vos dossiers industriels, vos validations hiérarchiques et vos indicateurs multi-sites dans une interface conçue pour la vitesse.'}
            </p>
          </div>

          <div className="space-y-3">
            {PLATFORM_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="liquid-glass liquid-card-interactive flex items-start gap-3.5 rounded-2xl p-4"
                >
                  <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${pillar.accent}`}>
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-slate-50">{pillar.title}</h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{pillar.description}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              Chiffrement AES-256-GCM
            </span>
            <span className="inline-flex items-center gap-1.5">
              <KeyRound className="h-4 w-4 text-blue-500" aria-hidden="true" />
              {authMode === 'ldap' ? 'Active Directory / LDAP' : 'JWT + Cookie HttpOnly'}
            </span>
          </div>
        </section>

        {/* Right Liquid Glass Auth Card */}
        <section className="mx-auto w-full max-w-[430px] lg:col-span-6 lg:max-w-none">
          <div className="liquid-glass-strong overflow-hidden rounded-3xl">
            <div className="p-7 sm:p-9">
              <div className="mb-7 flex flex-col items-center text-center">
                {companyInfo.logo ? (
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-glass)] p-2 shadow-sm">
                    <img src={companyInfo.logo} alt={companyInfo.name} className="h-full w-full object-contain" />
                  </div>
                ) : (
                  <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-7 w-7" aria-hidden="true" />
                  </div>
                )}

                <h2 className="text-2xl font-semibold tracking-tight text-slate-50">
                  Connexion à {companyInfo.name || 'PUMA'}
                </h2>
                <p className="mt-1.5 text-sm text-slate-400">
                  {authMode === 'ldap'
                    ? 'Utilisez vos identifiants Active Directory d’entreprise'
                    : 'Accédez à votre cockpit opérationnel sécurisé'}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-500/30 bg-red-500/10 px-3.5 py-3 text-sm text-red-700 dark:text-red-300 animate-in fade-in slide-in-from-top-1 duration-150"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{error}</p>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="login-identifier" className="block text-xs font-semibold text-slate-200">
                    {authMode === 'ldap' ? 'Identifiant Windows (AD) ou Email' : 'Adresse email'}
                  </label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-identifier"
                      type="text"
                      autoComplete="username"
                      autoFocus
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="liquid-input h-12 w-full rounded-xl pl-10 pr-3.5 text-sm placeholder:text-slate-400"
                      placeholder={authMode === 'ldap' ? 'prenom.nom ou utilisateur@domaine' : 'admin@grupopuma-dz.com'}
                      disabled={isLoading}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label htmlFor="login-password" className="block text-xs font-semibold text-slate-200">
                      Mot de passe
                    </label>
                    {capsLockOn && (
                      <span role="status" className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Verr. Maj activé
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={handlePasswordKeyEvent}
                      onKeyDown={handlePasswordKeyEvent}
                      className="liquid-input h-12 w-full rounded-xl pl-10 pr-12 text-sm placeholder:text-slate-400"
                      placeholder="••••••••••••"
                      disabled={isLoading}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      title={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center rounded-xl text-slate-400 transition-colors hover:bg-[var(--surface-subtle)] hover:text-slate-100"
                      onClick={() => setShowPassword((v) => !v)}
                      disabled={isLoading}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  variant="neon"
                  className="mt-2 h-12 w-full rounded-xl text-sm font-semibold"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  ) : (
                    <>
                      Se connecter
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>

                <p className="pt-2 text-center text-xs leading-relaxed text-slate-400">
                  {authMode === 'ldap'
                    ? "En cas d'oubli ou de verrouillage, utilisez la procédure Active Directory de votre entreprise."
                    : 'Pour réinitialiser un mot de passe oublié, contactez votre administrateur PUMA.'}
                </p>
              </form>
            </div>

            <div className="flex items-center justify-center gap-2 border-t border-[var(--surface-hairline)] bg-[var(--surface-subtle)] px-6 py-3.5 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              <span>
                {authMode === 'ldap' ? 'Authentification AD / LDAP sécurisée' : 'Session protégée JWT + Cookie HttpOnly'}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
