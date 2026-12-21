import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/ConfirmDialog';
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-50">
            <Mail className="h-5 w-5 text-blue-500" aria-hidden="true" />
            Relais SMTP central & notifications e-mail
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            Relais d’entreprise chiffré (SMTPS / STARTTLS). Les destinataires proviennent exclusivement des comptes PUMA / AD.
          </p>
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
          className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300'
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
        <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-3.5 text-xs text-blue-700 dark:text-blue-300">
          Variables d’environnement actives (prioritaires) :{' '}
          <span className="font-mono">{config.envOverrides.join(', ')}</span>
        </div>
      )}

      <Card>
        <CardHeader className="border-b border-[var(--surface-hairline)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" /> Serveur relais entreprise
              </CardTitle>
              <CardDescription>Vérification stricte du certificat TLS 1.2+ toujours activée.</CardDescription>
            </div>
            <label className="liquid-surface flex cursor-pointer items-center gap-2.5 rounded-xl px-3.5 py-2">
              <span className="text-xs font-semibold text-slate-200">Activer l’envoi d’e-mails</span>
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 pt-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Hôte SMTP (SMTP_HOST)</label>
              <input
                type="text"
                value={config.host}
                onChange={(e) => setConfig({ ...config, host: e.target.value })}
                placeholder="smtp.grupopuma-dz.com"
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 font-mono text-xs placeholder:text-slate-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={config.port}
                onChange={(e) => setConfig({ ...config, port: Number(e.target.value) || 587 })}
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Chiffrement obligatoire</label>
              <select
                title="Mode TLS SMTP"
                value={config.security}
                onChange={(e) => setConfig({ ...config, security: e.target.value as 'smtps' | 'starttls' })}
                className="liquid-input min-h-[40px] w-full cursor-pointer rounded-xl px-3 text-xs"
              >
                <option value="starttls">STARTTLS (port 587)</option>
                <option value="smtps">SMTPS / TLS implicite (port 465)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Adresse expéditeur fixe (From)</label>
              <input
                type="email"
                value={config.fromAddress}
                onChange={(e) => setConfig({ ...config, fromAddress: e.target.value })}
                placeholder="no-reply@grupopuma-dz.com"
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs placeholder:text-slate-400"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Nom d’expéditeur</label>
              <input
                type="text"
                value={config.fromName}
                onChange={(e) => setConfig({ ...config, fromName: e.target.value })}
                placeholder="PUMA Notifications"
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs placeholder:text-slate-400"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-[var(--surface-hairline)] pt-4">
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-200">
              <input
                type="checkbox"
                checked={config.authEnabled}
                onChange={(e) => setConfig({ ...config, authEnabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
              Authentification compte de service requise (décocher pour un connecteur Exchange filtré par IP)
            </label>

            {config.authEnabled && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-300">Utilisateur SMTP</label>
                  <input
                    type="text"
                    value={config.user}
                    onChange={(e) => setConfig({ ...config, user: e.target.value })}
                    className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-300">Mot de passe SMTP (écriture seule)</label>
                    {config.hasPassword && (
                      <Badge variant="success" className="text-[10px]">
                        {config.passwordSource === 'env' ? 'Env / Secret Docker' : 'Chiffré AES-256-GCM'}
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
                    placeholder={config.hasPassword ? 'Laisser vide pour conserver le secret actuel' : 'Mot de passe SMTP'}
                    className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs placeholder:text-slate-400"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-[var(--surface-hairline)] pt-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Quota max e-mails / destinataire / heure</label>
              <input
                type="number"
                min={1}
                max={500}
                value={config.maxEmailsPerHourPerUser}
                onChange={(e) => setConfig({ ...config, maxEmailsPerHourPerUser: Number(e.target.value) || 30 })}
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-300">Tentatives max en file d’attente</label>
              <input
                type="number"
                min={1}
                max={5}
                value={config.maxRetries}
                onChange={(e) => setConfig({ ...config, maxRetries: Number(e.target.value) || 3 })}
                className="liquid-input min-h-[40px] w-full rounded-xl px-3.5 text-xs tabular-nums"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--surface-hairline)]">
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-slate-400" aria-hidden="true" /> Journal des envois récents
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--surface-hairline)] bg-[var(--surface-subtle)] uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Destinataire</th>
                  <th className="px-4 py-3 font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--surface-hairline)]">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      Aucun e-mail envoyé pour le moment.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="transition-colors hover:bg-[var(--surface-subtle)]">
                      <td className="whitespace-nowrap px-4 py-3 text-slate-400 tabular-nums">
                        {new Date(log.createdAt).toLocaleString('fr-FR')}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-200">{log.type}</td>
                      <td className="px-4 py-3 text-slate-100">{log.recipientEmail}</td>
                      <td className="px-4 py-3">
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
        </CardContent>
      </Card>

      <ConfirmDialog
        isOpen={confirmSaveOpen}
        onClose={() => setConfirmSaveOpen(false)}
        onConfirm={handleSave}
        isLoading={saving}
        title="Enregistrer les paramètres du relais SMTP central ?"
        description="Tous les e-mails de notification (retards SLA, validations, assignations) utiliseront immédiatement ce serveur relais chiffré."
        variant="warning"
        confirmLabel="Appliquer la configuration SMTP"
      />
    </div>
  );
}
