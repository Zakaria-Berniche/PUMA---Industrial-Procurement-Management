import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, Download, PlugZap, RefreshCw, Save, ShieldCheck, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { useStore } from '../../store/useStore';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import type { ErpConnectorPublicConfig, ErpSyncLog } from '../../types';

export function ErpConnectorSettings() {
  const { objectives, showToast } = useStore();
  const [config, setConfig] = useState<ErpConnectorPublicConfig>({
    enabled: false,
    provider: 'odoo',
    baseUrl: '',
    database: '',
    username: '',
    hasApiKey: false,
    syncPurchaseOrders: true,
    syncStockCheck: true,
    syncInvoices: true,
    autoPushOnBcStep: false,
    syncIntervalMinutes: 60,
    lastSyncStatus: 'never'
  });
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [clearApiKey, setClearApiKey] = useState(false);
  const [logs, setLogs] = useState<ErpSyncLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ config: ErpConnectorPublicConfig; logs: ErpSyncLog[] }>('/admin/config/erp')
      .then((data) => {
        if (cancelled) return;
        if (data?.config) setConfig(data.config);
        if (Array.isArray(data?.logs)) setLogs(data.logs);
      })
      .catch((err) => {
        if (cancelled) return;
        showToast({ message: err instanceof Error ? err.message : 'Erreur chargement config ERP', type: 'error' });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await api.put<{ config: ErpConnectorPublicConfig }>('/admin/config/erp', {
        enabled: config.enabled,
        provider: config.provider,
        baseUrl: config.baseUrl,
        database: config.database,
        username: config.username,
        ...(apiKeyInput.trim() ? { apiKey: apiKeyInput.trim() } : {}),
        ...(clearApiKey ? { clearApiKey: true } : {}),
        syncPurchaseOrders: config.syncPurchaseOrders,
        syncStockCheck: config.syncStockCheck,
        syncInvoices: config.syncInvoices,
        autoPushOnBcStep: config.autoPushOnBcStep,
        syncIntervalMinutes: config.syncIntervalMinutes
      });
      if (res?.config) setConfig(res.config);
      setApiKeyInput('');
      setClearApiKey(false);
      showToast({ message: 'Configuration Connecteur ERP (Odoo) enregistrée et chiffrée', type: 'success' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Erreur sauvegarde ERP', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await api.post<{ ok: boolean; message: string; logs?: ErpSyncLog[] }>('/admin/config/erp/test', {});
      if (Array.isArray(res.logs)) setLogs(res.logs);
      showToast({ message: res.message, type: res.ok ? 'success' : 'error' });
    } catch (err) {
      showToast({ message: err instanceof Error ? err.message : 'Échec test ERP', type: 'error' });
    } finally {
      setTesting(false);
    }
  };

  const handleExportErpCsv = () => {
    const headers = ['ID_PUMA', 'Ref_Interne', 'Ref_ERP_PO', 'Titre', 'Fournisseur', 'Montant', 'Devise', 'Statut'];
    const rows = (objectives || []).map((o) => [
      o.id,
      o.internalReference || '',
      o.erpSync?.externalPoNumber || o.threeWayMatch?.poNumber || '',
      o.title,
      o.supplierName || '',
      String(o.quoteAmount ?? 0),
      o.currency || 'DZD',
      o.status
    ]);
    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
      .join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `puma_export_erp_odoo_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast({ message: 'Export CSV compatible Odoo généré', type: 'success' });
  };

  if (loading) {
    return (
      <div className="liquid-glass rounded-2xl p-8 text-center text-xs text-slate-400">
        Chargement de la configuration Connecteur ERP…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="liquid-glass-strong sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[var(--foreground)]">Connecteur ERP (Odoo / Webhook / CSV)</h2>
            <Badge variant={config.enabled ? 'success' : 'secondary'}>
              {config.enabled ? `Actif · ${config.provider.toUpperCase()}` : 'Désactivé'}
            </Badge>
          </div>
          <p className="text-xs text-slate-400">
            Synchronisation des Bons de Commande (BC), vérifications stock, factures et identifiants chiffrés AES-256-GCM
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleExportErpCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV Odoo
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={handleTest} disabled={testing}>
            <PlugZap className={`h-3.5 w-3.5 ${testing ? 'animate-pulse' : ''}`} /> Tester la connexion
          </Button>
          <Button type="button" size="sm" onClick={handleSave} disabled={saving}>
            {saving ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Enregistrer
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <Database className="h-4.5 w-4.5" />
              </div>
              <div>
                <CardTitle className="text-base">Paramètres de Connexion ERP</CardTitle>
                <CardDescription className="text-xs">
                  Protocole JSON-RPC Odoo, Webhook REST sécurisé ou passerelle CSV locale
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-3 text-xs font-semibold text-[var(--foreground)]">
              <span>Activer le connecteur ERP</span>
              <input
                type="checkbox"
                checked={config.enabled}
                onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
                className="h-4 w-4 accent-emerald-600"
              />
            </label>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Mode connecteur</label>
                <select
                  value={config.provider}
                  onChange={(e) => setConfig({ ...config, provider: e.target.value as 'odoo' | 'webhook' | 'csv' })}
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                >
                  <option value="odoo">Odoo ERP (JSON-RPC)</option>
                  <option value="webhook">Webhook REST générique</option>
                  <option value="csv">Passerelle CSV / Export structuré</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Intervalle synchro (min)</label>
                <input
                  type="number"
                  min={5}
                  max={1440}
                  value={config.syncIntervalMinutes}
                  onChange={(e) => setConfig({ ...config, syncIntervalMinutes: Number(e.target.value) || 60 })}
                  className="liquid-input h-9 w-full rounded-xl px-3 text-right text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-300">URL Serveur ERP</label>
                <input
                  type="url"
                  value={config.baseUrl}
                  onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
                  placeholder="https://erp.grupopuma-dz.com"
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Base de données (Odoo DB)</label>
                <input
                  type="text"
                  value={config.database}
                  onChange={(e) => setConfig({ ...config, database: e.target.value })}
                  placeholder="grupopuma_prod"
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300">Compte technique</label>
                <input
                  type="text"
                  value={config.username}
                  onChange={(e) => setConfig({ ...config, username: e.target.value })}
                  placeholder="api-puma@grupopuma-dz.com"
                  className="liquid-input h-9 w-full rounded-xl px-3 text-xs"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-300">Clé API / Token (chiffré en base)</label>
                  {config.hasApiKey && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                      <ShieldCheck className="h-3 w-3" /> Secret chiffré enregistré
                    </span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => {
                      setApiKeyInput(e.target.value);
                      setClearApiKey(false);
                    }}
                    placeholder={config.hasApiKey ? '•••••••••••• (laisser vide pour conserver)' : 'Saisir la clé API…'}
                    className="liquid-input h-9 flex-1 rounded-xl px-3 text-xs"
                  />
                  {config.hasApiKey && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setClearApiKey(!clearApiKey)}>
                      {clearApiKey ? 'Annuler effacement' : 'Effacer clé'}
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  ['syncPurchaseOrders', 'Synchroniser Bons de Commande (BC)'],
                  ['syncStockCheck', 'Vérification stock ERP'],
                  ['syncInvoices', 'Synchroniser statuts factures'],
                  ['autoPushOnBcStep', 'Push auto à l’étape Émission BC']
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="liquid-surface flex cursor-pointer items-center justify-between rounded-xl p-2.5 text-xs text-[var(--foreground)]"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(config[key])}
                    onChange={(e) => setConfig({ ...config, [key]: e.target.checked })}
                    className="h-4 w-4 accent-emerald-600"
                  />
                </label>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Journal de Synchronisation ERP ({logs.length})</CardTitle>
            <CardDescription className="text-xs">
              Historique des tests, exports et synchronisations de dossiers vers l’ERP
            </CardDescription>
          </CardHeader>
          <CardContent>
            {logs.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--surface-hairline-strong)] py-10 text-center text-xs text-slate-400">
                Aucune synchronisation enregistrée pour le moment.
              </div>
            ) : (
              <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1 custom-scrollbar">
                {logs.map((log) => (
                  <div key={log.id} className="liquid-surface flex items-start justify-between gap-2 rounded-xl p-3 text-xs">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {log.status === 'error' ? (
                          <XCircle className="h-3.5 w-3.5 text-red-500" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                        <span className="font-mono text-[10px] font-bold uppercase text-slate-300">
                          {log.direction} · {log.entityType}
                        </span>
                        {log.externalRef && (
                          <Badge variant="default" className="text-[10px]">
                            {log.externalRef}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-1 text-[var(--foreground)]">{log.message}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-400">
                      {new Date(log.timestamp).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
