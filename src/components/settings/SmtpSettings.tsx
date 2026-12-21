import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Badge } from '../ui/badge';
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
      <Card className="bg-slate-900/50 border-slate-800">
        <CardContent className="p-8 text-center text-slate-400 text-sm">
          Chargement de la configuration du relais SMTP central...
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
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-50 flex items-center gap-2">
            <Mail className="w-6 h-6 text-blue-400" />
            Relais SMTP Central & Notifications Email
          </h2>
          <p className="text-sm text-slate-400 mt-1">
            Un seul relais d'entreprise sécurisé (SMTPS/STARTTLS). Les destinataires proviennent exclusivement des fiches utilisateurs / AD.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing || !config.host}
            className="flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 border border-slate-700"
          >
            {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            Email de test (Admin)
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white"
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

      <Card className="bg-slate-900/50 border-slate-800">
        <CardHeader className="border-b border-slate-800/50">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base text-slate-50 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" /> Serveur Relais Entreprise
              </CardTitle>
              <CardDescription>Vérification stricte du certificat TLS 1.2+ toujours activée.</CardDescription>
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <span className="text-xs font-semibold text-slate-300">Activer l'envoi d'emails</span>
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-700 text-blue-500 bg-slate-950"
              />
            </label>
          </div>
        </CardHeader>
        <CardContent className="pt-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Hôte SMTP (SMTP_HOST)</label>
              <input
                type="text"
                value={config.host}
                onChange={(e) => setConfig({ ...config, host: e.target.value })}
                placeholder="smtp.grupopuma-dz.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100 font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={config.port}
                onChange={(e) => setConfig({ ...config, port: Number(e.target.value) || 587 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Chiffrement obligatoire</label>
              <select
                title="Mode TLS SMTP"
                value={config.security}
                onChange={(e) => setConfig({ ...config, security: e.target.value as 'smtps' | 'starttls' })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              >
                <option value="starttls">STARTTLS (port 587)</option>
                <option value="smtps">SMTPS / TLS implicite (port 465)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Adresse expéditeur fixe (From)</label>
              <input
                type="email"
                value={config.fromAddress}
                onChange={(e) => setConfig({ ...config, fromAddress: e.target.value })}
                placeholder="no-reply@grupopuma-dz.com"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Nom d'expéditeur</label>
              <input
                type="text"
                value={config.fromName}
                onChange={(e) => setConfig({ ...config, fromName: e.target.value })}
                placeholder="PUMA Notifications"
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300">
              <input
                type="checkbox"
                checked={config.authEnabled}
                onChange={(e) => setConfig({ ...config, authEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-700 text-blue-500 bg-slate-950"
              />
              Authentification compte de service requise (décocher pour un connecteur Exchange filtré par IP)
            </label>

            {config.authEnabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-400">Utilisateur SMTP</label>
                  <input
                    type="text"
                    value={config.user}
                    onChange={(e) => setConfig({ ...config, user: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-slate-400">Mot de passe SMTP (écriture seule)</label>
                    {config.hasPassword && (
                      <Badge variant="outline" className="text-[10px] text-emerald-400 border-emerald-500/30">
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
                    className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Quota max emails / destinataire / heure</label>
              <input
                type="number"
                min={1}
                max={500}
                value={config.maxEmailsPerHourPerUser}
                onChange={(e) => setConfig({ ...config, maxEmailsPerHourPerUser: Number(e.target.value) || 30 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-400">Tentatives max en file d'attente</label>
              <input
                type="number"
                min={1}
                max={5}
                value={config.maxRetries}
                onChange={(e) => setConfig({ ...config, maxRetries: Number(e.target.value) || 3 })}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-3 py-2 text-xs text-slate-100"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Delivery Log */}
      <Card className="bg-slate-900/50 border-slate-800">
        <CardHeader className="border-b border-slate-800/50">
          <CardTitle className="text-base text-slate-50 flex items-center gap-2">
            <History className="w-4 h-4 text-slate-400" /> Journal des envois récents
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Destinataire</th>
                  <th className="px-4 py-3">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      Aucun email envoyé pour le moment.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-2.5 text-slate-400 whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString('fr-FR')}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-300">{log.type}</td>
                      <td className="px-4 py-2.5 text-slate-200">{log.recipientEmail}</td>
                      <td className="px-4 py-2.5">
                        <Badge
                          variant="outline"
                          className={
                            log.status === 'sent'
                              ? 'text-emerald-400 border-emerald-500/30'
                              : log.status === 'retry_scheduled'
                                ? 'text-amber-400 border-amber-500/30'
                                : 'text-red-400 border-red-500/30'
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
    </div>
  );
}
