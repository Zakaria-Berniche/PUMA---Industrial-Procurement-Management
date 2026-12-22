import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { SmartDrawer, SmartDrawerGroup, SmartDrawerToolbar } from '../ui/SmartDrawer';
import { Mail, Save, RefreshCw, Send, CheckCircle2, AlertCircle, ShieldCheck, History } from 'lucide-react';

interface SmtpPublicConfig {
  enabled: boolean;
  host: string;
  port: number;
  security: 'smtps' | 'starttls';
  caFile: string;
  caPem: string;
  authEnabled: boolean;
  user: string;
  fromAddress: string;
  fromName: string;
  maxEmailsPerHourPerUser: number;
  maxRetries: number;
  hasPassword: boolean;
  passwordSource: 'env' | 'db' | 'none';
  envOverrides: string[];
}

interface EmailLogRow {
  id: string;
  type: string;
  recipientEmail: string;
  status: string;
  errorCode: string | null;
  createdAt: string;
}

export function SmtpSettings() {
  const [config, setConfig] = useState<SmtpPublicConfig | null>(null);
  const [logs, setLogs] = useState<EmailLogRow[]>([]);
  const [password, setPassword] = useState('');
  const [clearPassword, setClearPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    api
      .get<{ config: SmtpPublicConfig; logs: EmailLogRow[] }>('/admin/config/smtp')
      .then((data) => {
        setConfig(data.config);
        setLogs(data.logs || []);
      })
      .catch((err) => setFeedback({ type: 'error', message: err.message }))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !config) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-slate-400">
          Chargement de la configuration du relais SMTP central…
        </CardContent>
      </Card>
    );
  }

  const buildPayload = () => ({
    enabled: config.enabled,
    host: config.host,
    port: config.port,
    security: config.security,
    caFile: config.caFile,
    caPem: config.caPem,
    authEnabled: config.authEnabled,
    user: config.user,
    ...(password ? { password } : {}),
    ...(clearPassword ? { clearPassword: true } : {}),
    fromAddress: config.fromAddress,
    fromName: config.fromName,
    maxEmailsPerHourPerUser: config.maxEmailsPerHourPerUser,
    maxRetries: config.maxRetries
  });

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await api.put<{ config: SmtpPublicConfig; logs: EmailLogRow[] }>(
        '/admin/config/smtp',
        buildPayload()
      );
      setConfig(res.config);
      setLogs(res.logs || []);
      setPassword('');
      setClearPassword(false);
      setFeedback({ type: 'success', message: 'Relais SMTP central sauvegardé (secret chiffré AES-256-GCM).' });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Erreur lors de la sauvegarde SMTP' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setFeedback(null);
    try {
      const res = await api.post<{ ok: boolean; message: string; logs: EmailLogRow[] }>(
        '/admin/config/smtp/test',
        buildPayload()
      );
      setLogs(res.logs || []);
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : 'Échec du test SMTP' });
    } finally {
      setTesting(false);
    }
  };

  const latestLog = logs[0] || null;
  const hasDeliveryFailure = Boolean(latestLog && latestLog.status !== 'sent' && latestLog.status !== 'retry_scheduled');

  return (
    <div className="space-y-4">
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/12 text-blue-600">
            <Mail className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-[var(--foreground)]">Relais SMTP central</h2>
              <Badge variant={config.enabled ? 'success' : 'secondary'}>
                {config.enabled ? 'Actif' : 'Désactivé'}
              </Badge>
            </div>
            <p className="text-xs text-slate-400">
              Serveur d’envoi chiffré (SMTPS / STARTTLS) avec journalisation des expéditions
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing || !config.host}>
            {testing ? <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
            E-mail de test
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
        <Card>
          <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Serveur relais & authentification
                </CardTitle>
                <CardDescription className="text-xs">Vérification stricte TLS 1.2+ toujours activée.</CardDescription>
              </div>
              <label className="liquid-surface flex cursor-pointer items-center gap-2 rounded-xl px-3 py-1.5">
                <span className="text-xs font-semibold text-slate-200">Activer l’envoi</span>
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
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">Hôte SMTP (SMTP_HOST)</label>
                <input
                  type="text"
                  value={config.host}
                  onChange={(e) => setConfig({ ...config, host: e.target.value })}
                  placeholder="smtp.grupopuma-dz.com"
                  className="liquid-input min-h-[38px] w-full rounded-xl px-3 font-mono text-xs placeholder:text-slate-400"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Port</label>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={config.port}
                  onChange={(e) => setConfig({ ...config, port: Number(e.target.value) || 587 })}
                  className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-300">Chiffrement obligatoire</label>
              <select
                title="Mode TLS SMTP"
                value={config.security}
                onChange={(e) => setConfig({ ...config, security: e.target.value as 'smtps' | 'starttls' })}
                className="liquid-input min-h-[38px] w-full cursor-pointer rounded-xl px-3 text-xs"
              >
                <option value="starttls">STARTTLS (port 587)</option>
                <option value="smtps">SMTPS / TLS implicite (port 465)</option>
              </select>
            </div>

            <div className="space-y-3 border-t border-[var(--surface-hairline)] pt-3">
              <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={config.authEnabled}
                  onChange={(e) => setConfig({ ...config, authEnabled: e.target.checked })}
                  className="h-4 w-4 accent-emerald-600"
                />
                Authentification compte de service requise
              </label>

              {config.authEnabled && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-300">Utilisateur SMTP</label>
                    <input
                      type="text"
                      value={config.user}
                      onChange={(e) => setConfig({ ...config, user: e.target.value })}
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-300">Mot de passe</label>
                      {config.hasPassword && (
                        <Badge variant="success" className="text-[10px]">
                          {config.passwordSource === 'env' ? 'Env' : 'AES-256-GCM'}
                        </Badge>
                      )}
                    </div>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setClearPassword(false);
                      }}
                      placeholder={config.hasPassword ? 'Laisser vide pour conserver' : 'Mot de passe SMTP'}
                      className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs placeholder:text-slate-400"
                    />
                  </div>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="border-b border-[var(--surface-hairline)] pb-3">
              <CardTitle className="text-base">Expéditeur & quotas anti-saturation</CardTitle>
              <CardDescription className="text-xs">
                Les destinataires proviennent exclusivement des comptes PUMA / Active Directory.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Adresse expéditeur (From)</label>
                  <input
                    type="email"
                    value={config.fromAddress}
                    onChange={(e) => setConfig({ ...config, fromAddress: e.target.value })}
                    placeholder="no-reply@grupopuma-dz.com"
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs placeholder:text-slate-400"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Nom d’expéditeur</label>
                  <input
                    type="text"
                    value={config.fromName}
                    onChange={(e) => setConfig({ ...config, fromName: e.target.value })}
                    placeholder="PUMA Notifications"
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 border-t border-[var(--surface-hairline)] pt-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Quota max / destinataire / heure</label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={config.maxEmailsPerHourPerUser}
                    onChange={(e) => setConfig({ ...config, maxEmailsPerHourPerUser: Number(e.target.value) || 30 })}
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-300">Tentatives max file d’attente</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={config.maxRetries}
                    onChange={(e) => setConfig({ ...config, maxRetries: Number(e.target.value) || 3 })}
                    className="liquid-input min-h-[38px] w-full rounded-xl px-3 text-xs tabular-nums"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* State-Driven SmartDrawer for Email Delivery History (Latest valid info only when closed) */}
          <SmartDrawerGroup className="overflow-hidden rounded-2xl border border-[var(--surface-hairline)] bg-[var(--surface-glass)]">
            <SmartDrawerToolbar />
            <div className="p-3">
              <SmartDrawer
                id="smtp-email-logs"
                title="Journal des envois récents"
                icon={<History className="h-3.5 w-3.5" />}
                hasAlert={hasDeliveryFailure}
                alertLabel="Échec d’envoi"
                hasChange={logs.length > 0}
                seenKey="settings:smtp-logs"
                changeFingerprint={latestLog ? `${latestLog.id}-${logs.length}` : 'empty'}
                lastStep={
                  latestLog
                    ? `${latestLog.type} → ${latestLog.recipientEmail} (${latestLog.status})`
                    : 'Aucun e-mail envoyé pour le moment'
                }
                updatedAt={latestLog?.createdAt || null}
                totalItems={logs.length}
                heavy
                bodyClassName="p-0"
              >
                <div className="max-h-72 overflow-auto custom-scrollbar">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 border-b border-[var(--surface-hairline)] bg-[var(--surface-glass-strong)] uppercase text-slate-400">
                      <tr>
                        <th className="px-4 py-2.5 font-semibold">Date</th>
                        <th className="px-4 py-2.5 font-semibold">Type</th>
                        <th className="px-4 py-2.5 font-semibold">Destinataire</th>
                        <th className="px-4 py-2.5 font-semibold">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--surface-hairline)]">
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                            Aucun e-mail envoyé pour le moment.
                          </td>
                        </tr>
                      ) : (
                        logs.map((log) => (
                          <tr key={log.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                            <td className="whitespace-nowrap px-4 py-2.5 text-slate-400 tabular-nums">
                              {new Date(log.createdAt).toLocaleString('fr-FR')}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-200">{log.type}</td>
                            <td className="px-4 py-2.5 text-slate-100">{log.recipientEmail}</td>
                            <td className="px-4 py-2.5">
                              <Badge
                                variant={
                                  log.status === 'sent'
                                    ? 'success'
                                    : log.status === 'retry_scheduled'
                                      ? 'warning'
                                      : 'destructive'
                                }
                              >
                                {log.status}
                                {log.errorCode ? ` (${log.errorCode})` : ''}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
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
        title="Enregistrer les paramètres du relais SMTP central ?"
        description="Tous les e-mails de notification (retards SLA, validations, assignations) utiliseront immédiatement ce serveur relais chiffré."
        variant="warning"
        requireCheckboxLabel="Je confirme la mise à jour du relais SMTP central."
        confirmLabel="Appliquer la configuration SMTP"
      />
    </div>
  );
}
