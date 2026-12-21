import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, User, AlertCircle, ArrowRight, ShieldCheck } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/button';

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
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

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
    <div className="liquid-canvas relative flex min-h-dvh w-full items-center justify-center overflow-hidden px-4 py-8">
      <div className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 -right-24 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />

      <div className="liquid-glass-strong relative z-10 w-full max-w-[420px] overflow-hidden rounded-3xl">
        <div className="p-7 sm:p-9">
          <div className="mb-8 flex flex-col items-center text-center">
            {companyInfo.logo ? (
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)] p-2 shadow-sm">
                <img src={companyInfo.logo} alt={companyInfo.name} className="h-full w-full object-contain" />
              </div>
            ) : (
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="h-7 w-7" aria-hidden="true" />
              </div>
            )}
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50">{companyInfo.name}</h1>
            <p className="mt-1.5 text-sm text-slate-400">
              {authMode === 'ldap'
                ? 'Authentification Active Directory'
                : 'Connexion à votre espace de pilotage'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-sm text-red-600 dark:text-red-400 animate-in fade-in slide-in-from-top-1"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="login-identifier" className="block text-sm font-medium text-slate-200">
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
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] pl-10 pr-3.5 text-sm text-slate-50 placeholder:text-slate-400 transition-colors focus:border-emerald-500/50 focus:bg-[var(--surface-glass-strong)] focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  placeholder={authMode === 'ldap' ? 'prenom.nom ou utilisateur@domaine' : 'admin@grupopuma-dz.com'}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-sm font-medium text-slate-200">
                Mot de passe
              </label>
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
                  className="h-11 w-full rounded-xl border border-[var(--surface-hairline-strong)] bg-[var(--surface-subtle)] pl-10 pr-12 text-sm text-slate-50 placeholder:text-slate-400 transition-colors focus:border-emerald-500/50 focus:bg-[var(--surface-glass-strong)] focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  placeholder="••••••••••••"
                  disabled={isLoading}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  title={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-0.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-slate-100"
                  onClick={() => setShowPassword(!showPassword)}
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
              className="mt-2 w-full rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 shadow-[0_8px_20px_-8px_rgba(16,185,129,0.55)]"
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
            {authMode === 'ldap' ? 'Authentification AD / LDAP sécurisée' : 'Session courte JWT + Cookie HttpOnly'}
          </span>
        </div>
      </div>
    </div>
  );
}
