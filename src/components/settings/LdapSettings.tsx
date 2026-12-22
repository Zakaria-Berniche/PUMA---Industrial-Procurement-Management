import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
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
  KeyRound,
  FileKey2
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
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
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
      <Card>
        <CardContent className="p-8 text-center text-sm text-slate-400">
          Chargement de la configuration LDAP / AD…
        </CardContent>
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
    <div className="space-y-4">
      {/* Sticky Single Action Header */}
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
            <Server className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">Annuaire Active Directory / LDAP</h2>
              <Badge variant={config.enabled ? 'success' : 'secondary'}>
                {config.enabled ? 'AD Actif' : 'Mode Local'}
              </Badge>
            </div>
            <p className="text-xs text-slate-400">
              Synchronisation, mapping de groupes/attributs et authentification centralisée chiffrée
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing || !config.url}>
            {testing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
            Tester la connexion
          </Button>
          <Button type="button" size="sm" onClick={() => setConfirmSaveOpen(true)} disabled={saving}>
            {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
            Enregistrer
          </Button>
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-start gap-3 rounded-2xl border p-3.5 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700'
              : feedback.type === 'warning'
                ? 'border-amber-500/30 bg-amber-500/10 text-amber-700'
                : 'border-red-500/30 bg-red-500/10 text-red-600'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          <p>{feedback.message}</p>
        </div>
      )}

      {config.envOverrides.length > 0 && (
        <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3 text-xs text-blue-700">
          Variables d’environnement actives (prioritaires) :{' '}
          <span className="font-mono">{config.envOverrides.join(', ')}</span>
        </div>
      )}

      {/* Full-Width 2-Column Layout */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Left Column: Transport + Service Account */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Connexion & sécurité transport</CardTitle>
                  <CardDescription className="text-xs">LDAPS (636) ou StartTLS recommandés. Certificat vérifié.</CardDescription>
                </div>
                <label className="liquid-surface flex cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5">
                  <span className="text-xs font-semibold text-slate-200">Activer LDAP / AD</span>
                  <input
                    type="checkbox"
                    checked={config.enabled}
                    onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-300">URL du contrôleur (LDAP_URL)</label>
                  <input
                    type="text"
                    value={config.url}
                    onChange={(e) => setConfig({ ...config, url: e.target.value })}
                    placeholder="ldaps://dc01.grupopuma-dz.local:636"
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Timeout (ms)</label>
                  <input
                    type="number"
                    min={1000}
                    max={30000}
                    value={config.timeoutMs}
                    onChange={(e) => setConfig({ ...config, timeoutMs: Number(e.target.value) || 5000 })}
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-5">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.startTls}
                    onChange={(e) => setConfig({ ...config, startTls: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  StartTLS (sur ldap://:389)
                </label>

                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-amber-700">
                  <input
                    type="checkbox"
                    checked={config.allowPlaintext}
                    onChange={(e) => setConfig({ ...config, allowPlaintext: e.target.checked })}
                    className="h-4 w-4 accent-amber-600"
                  />
                  Exception L1 : LDAP non chiffré (port 389)
                </label>
              </div>

              {isPlaintextMode && (
                <div className="space-y-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5">
                  <div className="flex items-start gap-2 text-xs text-amber-800">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      <strong>Exception L1 (port 389 en clair)</strong> : flux à restreindre par pare-feu. Journalisé à chaque démarrage.
                    </span>
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <input
                      type="text"
                      value={config.plaintextExceptionReason}
                      onChange={(e) => setConfig({ ...config, plaintextExceptionReason: e.target.value })}
                      placeholder="Motif / référence sécurité"
                      className="liquid-input min-h-[36px] rounded-xl px-3 text-xs placeholder:text-slate-400"
                    />
                    <input
                      type="date"
                      title="Date d'échéance passage LDAPS"
                      value={config.plaintextExceptionExpiresAt}
                      onChange={(e) => setConfig({ ...config, plaintextExceptionExpiresAt: e.target.value })}
                      className="liquid-input min-h-[36px] rounded-xl px-3 text-xs tabular-nums"
                    />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Lock className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Compte de service & Base DN
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Bind DN (lecture seule)</label>
                  <input
                    type="text"
                    value={config.bindDn}
                    onChange={(e) => setConfig({ ...config, bindDn: e.target.value })}
                    placeholder="CN=svc-puma,OU=Services,DC=grupopuma-dz,DC=local"
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-300">Mot de passe Bind</label>
                    {config.hasBindPassword && (
                      <Badge variant="success" className="text-[10px]">
                        {config.bindPasswordSource === 'env' ? 'Env / Secret' : 'AES-256-GCM'}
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
                    placeholder={
                      config.hasBindPassword ? 'Laisser vide pour conserver le secret' : 'Mot de passe Bind'
                    }
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300">Base DN de recherche (OU PUMA)</label>
                <input
                  type="text"
                  value={config.baseDn}
                  onChange={(e) => setConfig({ ...config, baseDn: e.target.value })}
                  placeholder="OU=Utilisateurs,DC=grupopuma-dz,DC=local"
                  className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Attributs d’identifiant acceptés au login
                </label>
                <div className="flex flex-wrap gap-4">
                  {(['sAMAccountName', 'userPrincipalName', 'mail'] as const).map((attr) => (
                    <label key={attr} className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                      <input
                        type="checkbox"
                        checked={config.loginAttributes.includes(attr)}
                        onChange={() => toggleLoginAttr(attr)}
                        className="h-4 w-4 accent-emerald-600"
                      />
                      <span className="font-mono">{attr}</span>
                    </label>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Group Mappings + Break-Glass + SmartDrawers for CA & Attributes */}
        <div className="space-y-4">
          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Mapping des groupes Active Directory
              </CardTitle>
              <CardDescription className="text-xs">
                Correspondance entre groupes AD et rôles RBAC PUMA
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2">
              {(
                [
                  ['admin', 'Groupe AD → Admin'],
                  ['global', 'Groupe AD → Responsable Global'],
                  ['local', 'Groupe AD → Responsable Local'],
                  ['user', 'Groupe AD → Collaborateur']
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">{label}</label>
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
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                  />
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <KeyRound className="h-4 w-4 text-amber-500" aria-hidden="true" /> Secours local (Break-Glass) & Synchro
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3.5 pt-4">
              <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
                <label className="flex cursor-pointer items-center gap-2 pb-2 text-xs font-medium text-slate-200">
                  <input
                    type="checkbox"
                    checked={config.breakglassEnabled}
                    onChange={(e) => setConfig({ ...config, breakglassEnabled: e.target.checked })}
                    className="h-4 w-4 accent-amber-600"
                  />
                  Compte Admin secours
                </label>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">E-mail de secours</label>
                  <input
                    type="email"
                    value={config.breakglassEmail}
                    onChange={(e) => setConfig({ ...config, breakglassEmail: e.target.value })}
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Cycle synchro (h)</label>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={config.syncIntervalHours}
                    onChange={(e) => setConfig({ ...config, syncIntervalHours: Number(e.target.value) || 24 })}
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--surface-hairline)] pt-3">
                <div className="text-xs text-slate-400">
                  {config.lastSyncAt ? (
                    <span>
                      Dernière synchro :{' '}
                      <strong className="text-slate-200">{new Date(config.lastSyncAt).toLocaleString('fr-FR')}</strong> —{' '}
                      {config.lastSyncSummary}
                    </span>
                  ) : (
                    <span>Aucune synchronisation AD exécutée.</span>
                  )}
                </div>
                <Button type="button" variant="outline" size="sm" onClick={handleSyncNow} disabled={syncing || !config.enabled}>
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                  Synchroniser AD
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Secondary / Advanced LDAP Options in State-Driven SmartDrawers */}
          <SmartDrawerGroup className="overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)]">
            <SmartDrawerToolbar />
            <div className="space-y-2 p-3">
              <SmartDrawer
                id="ldap-ca-certs"
                title="Certificats CA personnalisés (LDAPS / StartTLS)"
                icon={<FileKey2 className="h-3.5 w-3.5" />}
                hasChange={Boolean(config.caFile || config.caPem)}
                lastStep={config.caFile || (config.caPem ? 'Certificat PEM inline configuré' : 'Magasin CA système par défaut')}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Chemin certificat CA (LDAP_CA_FILE)</label>
                    <input
                      type="text"
                      value={config.caFile}
                      onChange={(e) => setConfig({ ...config, caFile: e.target.value })}
                      placeholder="/run/secrets/ldap_ca.pem"
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Certificat CA PEM (optionnel)</label>
                    <textarea
                      rows={2}
                      value={config.caPem}
                      onChange={(e) => setConfig({ ...config, caPem: e.target.value })}
                      placeholder="-----BEGIN CERTIFICATE-----"
                      className="liquid-input w-full rounded-xl px-3 py-2 font-mono text-xs placeholder:text-slate-400"
                    />
                  </div>
                </div>
              </SmartDrawer>

              <SmartDrawer
                id="ldap-attr-mappings"
                title="Mapping avancé des attributs annuaire"
                icon={<Users className="h-3.5 w-3.5" />}
                lastStep={`${config.attributeMappings.guid} · ${config.attributeMappings.email} · ${config.attributeMappings.memberOf}`}
                totalItems={8}
              >
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(
                    [
                      ['guid', 'Identifiant (GUID)'],
                      ['email', 'E-mail'],
                      ['displayName', 'Nom affiché'],
                      ['department', 'Service'],
                      ['site', 'Site / Usine'],
                      ['phone', 'Téléphone'],
                      ['title', 'Fonction'],
                      ['memberOf', 'Groupes']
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
                        className="liquid-input min-h-[34px] w-full rounded-xl px-2.5 font-mono text-xs"
                      />
                    </div>
                  ))}
                </div>
              </SmartDrawer>
            </div>
          </SmartDrawerGroup>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={handleSave}
        isLoading={saving}
        title="Enregistrer la configuration Active Directory / LDAP ?"
        description={
          config.enabled
            ? "L’authentification Active Directory sera active immédiatement. Vérifiez que le compte local de secours (break-glass) ou les groupes AD sont correctement renseignés."
            : "La configuration LDAP sera sauvegardée en base chiffrée (AES-256-GCM) et l’authentification restera en mode local."
        }
        variant="warning"
        requireCheckboxLabel="Je confirme l’enregistrement de ces paramètres d’authentification."
        confirmLabel="Enregistrer LDAP / AD"
      />
    </div>
  );
}
