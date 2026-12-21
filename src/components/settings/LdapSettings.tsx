import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import {
  Server,
  ShieldAlert,
  ShieldCheck,
  Save,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Lock,
  Users,
  KeyRound
} from 'lucide-react';

interface LdapPublicConfig {
  enabled: boolean;
  url: string;
  allowPlaintext: boolean;
  plaintextExceptionReason: string;
  plaintextExceptionExpiresAt: string;
  startTls: boolean;
  caFile: string;
  caPem: string;
  bindDn: string;
  baseDn: string;
  loginAttributes: ('sAMAccountName' | 'userPrincipalName' | 'mail')[];
  groupMappings: {
    admin: string;
    global: string;
    local: string;
    user: string;
  };
  attributeMappings: {
    guid: string;
    email: string;
    displayName: string;
    department: string;
    site: string;
    phone: string;
    title: string;
    memberOf: string;
  };
  timeoutMs: number;
  syncIntervalHours: number;
  breakglassEnabled: boolean;
  breakglassEmail: string;
  lastSyncAt?: string | null;
  lastSyncSummary?: string | null;
  hasBindPassword: boolean;
  bindPasswordSource: 'env' | 'db' | 'none';
  envOverrides: string[];
}

export function LdapSettings() {
  const { fetchAuthMode } = useStore();
  const [config, setConfig] = useState<LdapPublicConfig | null>(null);
  const [bindPassword, setBindPassword] = useState('');
  const [clearBindPassword, setClearBindPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  useEffect(() => {
    api
      .get<LdapPublicConfig>('/admin/config/ldap')
      .then((data) => setConfig(data))
      .catch((err) => setFeedback({ type: 'error', message: err.message }))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !config) {
    return (
      <Card className="bg-slate-900/50 border-slate-800">
        <CardContent className="p-8 text-center text-slate-400 text-sm">Chargement de la configuration LDAP / AD...</CardContent>
      </Card>
    );
  }

  const isPlaintextMode = config.url.startsWith('ldap://') && !config.startTls;

  const buildPayload = () => ({
    enabled: config.enabled,
    url: config.url,
    allowPlaintext: config.allowPlaintext,
    plaintextExceptionReason: config.plaintextExceptionReason,
    plaintextExceptionExpiresAt: config.plaintextExceptionExpiresAt,
    startTls: config.startTls,
    caFile: config.caFile,
    caPem: config.caPem,
    bindDn: config.bindDn,
    ...(bindPassword ? { bindPassword } : {}),
    ...(clearBindPassword ? { clearBindPassword: true } : {}),
    baseDn: config.baseDn,
    loginAttributes: config.loginAttributes,
    groupMappings: config.groupMappings,
    attributeMappings: config.attributeMappings,
    timeoutMs: config.timeoutMs,
    syncIntervalHours: config.syncIntervalHours,
    breakglassEnabled: config.breakglassEnabled,
    breakglassEmail: config.breakglassEmail
  });

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.put<{ config: LdapPublicConfig; plaintextWarning?: string }>(
        '/admin/config/ldap',
        buildPayload()
      );
      setConfig(res.config);
      setBindPassword('');
      setClearBindPassword(false);
      await fetchAuthMode();
      setFeedback({
        type: res.plaintextWarning ? 'warning' : 'success',
        message: res.plaintextWarning
          ? `Configuration sauvegardée avec avertissement L1 : ${res.plaintextWarning}`
          : 'Configuration Active Directory / LDAP sauvegardée et chiffrée (AES-256-GCM).'
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Erreur de sauvegarde' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await api.post<{ ok: boolean; message: string; plaintextWarning?: string }>(
        '/admin/config/ldap/test',
        buildPayload()
      );
      setFeedback({
        type: res.ok ? (res.plaintextWarning ? 'warning' : 'success') : 'error',
        message: res.message
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Échec du test LDAP' });
    } finally {
      setTesting(false);
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await api.post<{ checked: number; updated: number; deactivated: number }>(
        '/admin/config/ldap/sync',
        {}
      );
      const fresh = await api.get<LdapPublicConfig>('/admin/config/ldap');
      setConfig(fresh);
      setFeedback({
        type: 'success',
        message: `Synchronisation AD terminée : ${res.checked} vérifié(s), ${res.updated} mis à jour, ${res.deactivated} désactivé(s).`
      });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Échec de la synchronisation AD' });
    } finally {
      setSyncing(false);
    }
  };

  const toggleLoginAttr = (attr: 'sAMAccountName' | 'userPrincipalName' | 'mail') => {
    const exists = config.loginAttributes.includes(attr);
    if (exists && config.loginAttributes.length === 1) return;
    setConfig({
      ...config,
      loginAttributes: exists
        ? config.loginAttributes.filter((a) => a !== attr)
        : [...config.loginAttributes, attr]
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-50 flex items-center gap-2">
            <Server className="w-6 h-6 text-emerald-500" />
            Annuaire Active Directory / LDAP
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Paramétrez la connexion AD, le mapping des groupes/attributs et le compte local de secours.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || !config.url}
            className="flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700"
          >
            {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
            Tester la connexion
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white"
          >
            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Sauvegarder
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-lg border flex items-start gap-3 text-sm ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : feedback.type === 'warning'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <p>{feedback.message}</p>
        </div>
      )}

      {config.envOverrides.length > 0 && (
        <div className="p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg text-xs text-blue-300">
          Variables d'environnement actives (prioritaires) :{' '}
          <span className="font-mono">{config.envOverrides.join(', ')}</span>
        </div>
      )}

      {/* Activation & Transport */}
      <Card className="bg-slate-900/50 border-slate-800">
        <CardHeader className="border-b border-slate-800/50">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base text-slate-50">Connexion & Sécurité Transport</CardTitle>
              <CardDescription>LDAPS (port 636) ou StartTLS recommandés. Certificat serveur vérifié.</CardDescription>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="text-xs font-semibold text-slate-300">Activer LDAP / AD</span>
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-700 text-emerald-500 bg-slate-950"
              />
            </label>
          </div>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">URL du Contrôleur de Domaine (LDAP_URL)</label>
              <input
                type="text"
                value={config.url}
                onChange={(e) => setConfig({ ...config, url: e.target.value })}
                placeholder="ldaps://dc01.grupopuma-dz.local:636"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100 font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Timeout connexion (ms)</label>
              <input
                type="number"
                min={1000}
                max={30000}
                value={config.timeoutMs}
                onChange={(e) => setConfig({ ...config, timeoutMs: Number(e.target.value) || 5000 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-6 pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
              <input
                type="checkbox"
                checked={config.startTls}
                onChange={(e) => setConfig({ ...config, startTls: e.target.checked })}
                className="w-4 h-4 rounded border-slate-700 text-emerald-500 bg-slate-950"
              />
              Activer StartTLS (sur ldap://:389)
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-xs text-amber-300">
              <input
                type="checkbox"
                checked={config.allowPlaintext}
                onChange={(e) => setConfig({ ...config, allowPlaintext: e.target.checked })}
                className="w-4 h-4 rounded border-amber-700 text-amber-500 bg-slate-950"
              />
              Exception transitoire L1 : autoriser LDAP non chiffré (port 389)
            </label>
          </div>

          {isPlaintextMode && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-3">
              <div className="flex items-start gap-2 text-xs text-amber-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Exception L1 (port 389 en clair)</strong> : le flux doit être strictement limité par pare-feu au seul trajet serveur PUMA → contrôleur de domaine sur segment interne dédié. Un avertissement est journalisé à chaque démarrage.
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={config.plaintextExceptionReason}
                  onChange={(e) => setConfig({ ...config, plaintextExceptionReason: e.target.value })}
                  placeholder="Motif / référence validation sécurité"
                  className="bg-slate-950 border border-amber-500/30 rounded-md px-3 py-1.5 text-xs text-slate-100"
                />
                <input
                  type="date"
                  title="Date d'échéance passage LDAPS"
                  value={config.plaintextExceptionExpiresAt}
                  onChange={(e) => setConfig({ ...config, plaintextExceptionExpiresAt: e.target.value })}
                  className="bg-slate-950 border border-amber-500/30 rounded-md px-3 py-1.5 text-xs text-slate-100"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Chemin certificat CA (LDAP_CA_FILE)</label>
              <input
                type="text"
                value={config.caFile}
                onChange={(e) => setConfig({ ...config, caFile: e.target.value })}
                placeholder="/run/secrets/ldap_ca.pem"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Ou certificat CA PEM (optionnel)</label>
              <textarea
                rows={2}
                value={config.caPem}
                onChange={(e) => setConfig({ ...config, caPem: e.target.value })}
                placeholder="-----BEGIN CERTIFICATE-----"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-1.5 text-xs text-slate-100 font-mono"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Service Account & Base DN */}
      <Card className="bg-slate-900/50 border-slate-800">
        <CardHeader className="border-b border-slate-800/50">
          <CardTitle className="text-base text-slate-50 flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-400" /> Compte de service (lecture seule) & Base DN
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Bind DN (compte de service)</label>
              <input
                type="text"
                value={config.bindDn}
                onChange={(e) => setConfig({ ...config, bindDn: e.target.value })}
                placeholder="CN=svc-puma,OU=Services,DC=grupopuma-dz,DC=local"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-400">Mot de passe Bind (écriture seule)</label>
                {config.hasBindPassword && (
                  <Badge variant="outline" className="text-[10px] text-emerald-400 border-emerald-500/30">
                    {config.bindPasswordSource === 'env' ? 'Env / Secret Docker' : 'Chiffré AES-256-GCM'}
                  </Badge>
                )}
              </div>
              <input
                type="password"
                value={bindPassword}
                onChange={(e) => {
                  setBindPassword(e.target.value);
                  setClearBindPassword(false);
                }}
                placeholder={config.hasBindPassword ? 'Laisser vide pour conserver le secret actuel' : 'Mot de passe du compte de service'}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="space-y-1.5 md:col-span-2">
              <label className="text-xs font-medium text-slate-400">Base DN de recherche (OU PUMA)</label>
              <input
                type="text"
                value={config.baseDn}
                onChange={(e) => setConfig({ ...config, baseDn: e.target.value })}
                placeholder="OU=Utilisateurs,DC=grupopuma-dz,DC=local"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 font-mono"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-slate-400 block">Attributs d'identifiant acceptés au login (filtres EqualityFilter ldapts)</label>
            <div className="flex flex-wrap gap-4">
              {(['sAMAccountName', 'userPrincipalName', 'mail'] as const).map((attr) => (
                <label key={attr} className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.loginAttributes.includes(attr)}
                    onChange={() => toggleLoginAttr(attr)}
                    className="w-4 h-4 rounded border-slate-700 text-emerald-500 bg-slate-950"
                  />
                  <span className="font-mono">{attr}</span>
                </label>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Group Mappings & Attribute Mappings */}
      <Card className="bg-slate-900/50 border-slate-800">
        <CardHeader className="border-b border-slate-800/50">
          <CardTitle className="text-base text-slate-50 flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" /> Mapping des Groupes AD & Attributs Utilisateur
          </CardTitle>
          <CardDescription>
            Définissez librement les DN des groupes Active Directory et les noms d'attributs pour le site, le service et l'email.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                ['admin', 'Groupe AD → Admin'],
                ['global', 'Groupe AD → Responsable Global'],
                ['local', 'Groupe AD → Responsable Local'],
                ['user', 'Groupe AD → Collaborateur']
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400">{label}</label>
                <input
                  type="text"
                  value={config.groupMappings[key]}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      groupMappings: { ...config.groupMappings, [key]: e.target.value }
                    })
                  }
                  placeholder={`CN=PUMA-${key},OU=Groups,DC=grupopuma-dz,DC=local`}
                  className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 font-mono"
                />
              </div>
            ))}
          </div>

          <div className="h-px bg-slate-800" />

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {(
              [
                ['guid', 'Identifiant stable (GUID)'],
                ['email', 'Email (mail)'],
                ['displayName', 'Nom affiché'],
                ['department', 'Service / Département'],
                ['site', 'Site / Usine'],
                ['phone', 'Téléphone'],
                ['title', 'Fonction / Poste'],
                ['memberOf', 'Groupes (memberOf)']
              ] as const
            ).map(([key, label]) => (
              <div key={key} className="space-y-1">
                <label className="text-[11px] font-medium text-slate-400">{label}</label>
                <input
                  type="text"
                  value={config.attributeMappings[key]}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      attributeMappings: { ...config.attributeMappings, [key]: e.target.value }
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1.5 text-xs text-slate-100 font-mono"
                />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Break-glass & Sync */}
      <Card className="bg-slate-900/50 border-slate-800">
        <CardHeader className="border-b border-slate-800/50">
          <CardTitle className="text-base text-slate-50 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-amber-400" /> Compte Local de Secours (Break-Glass) & Synchronisation
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 pb-2">
              <input
                type="checkbox"
                checked={config.breakglassEnabled}
                onChange={(e) => setConfig({ ...config, breakglassEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-700 text-amber-500 bg-slate-950"
              />
              Autoriser le compte Admin local de secours
            </label>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-400">Email Admin de secours</label>
              <input
                type="email"
                value={config.breakglassEmail}
                onChange={(e) => setConfig({ ...config, breakglassEmail: e.target.value })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-400">Resynchronisation AD (heures)</label>
              <input
                type="number"
                min={1}
                max={168}
                value={config.syncIntervalHours}
                onChange={(e) => setConfig({ ...config, syncIntervalHours: Number(e.target.value) || 24 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
            <div className="text-xs text-slate-400">
              {config.lastSyncAt ? (
                <span>
                  Dernière synchro : <strong>{new Date(config.lastSyncAt).toLocaleString('fr-FR')}</strong> —{' '}
                  {config.lastSyncSummary}
                </span>
              ) : (
                <span>Aucune synchronisation AD exécutée pour le moment.</span>
              )}
            </div>
            <button
              type="button"
              onClick={handleSyncNow}
              disabled={syncing || !config.enabled}
              className="flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-emerald-400 border border-slate-700"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Synchroniser AD maintenant
            </button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
